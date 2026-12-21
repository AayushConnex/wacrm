import { describe, expect, it } from 'vitest'
import type { MessageTemplate, TemplateCarouselCard } from '@/types'
import { validateTemplatePayload, type TemplatePayload } from './template-validators'
import { buildMetaTemplatePayload } from './template-components'
import { buildSendComponents } from './template-send-builder'

function card(overrides: Partial<TemplateCarouselCard> = {}): TemplateCarouselCard {
  return {
    media_type: 'image', media_url: 'https://example.com/a.jpg', media_handle: 'handle-a',
    body_text: 'First offer', buttons: [
      { type: 'QUICK_REPLY', text: 'Interested' },
      { type: 'URL', text: 'Visit', url: 'https://example.com/offer' },
    ], ...overrides,
  }
}
function payload(overrides: Partial<TemplatePayload> = {}): TemplatePayload {
  return {
    name: 'offers', category: 'Marketing', language: 'en_US', body_text: 'Our offers',
    carousel_cards: [card(), card({ media_url: 'https://example.com/b.jpg', media_handle: 'handle-b' })],
    ...overrides,
  }
}
function row(p: TemplatePayload): MessageTemplate {
  return { ...p, id: '1', user_id: 'u', created_at: '2026-01-01' }
}

describe('carousel validation', () => {
  it.each([2, 3, 10])('accepts %i cards', (n) => {
    expect(() => validateTemplatePayload(payload({ carousel_cards: Array.from({ length: n }, () => card()) }))).not.toThrow()
  })
  it.each([0, 1, 11])('rejects %i cards', (n) => {
    expect(() => validateTemplatePayload(payload({ carousel_cards: Array.from({ length: n }, () => card()) }))).toThrow(/2–10/)
  })
  it.each([
    ['utility', { category: 'Utility' as const }],
    ['main header', { header_type: 'text' as const, header_content: 'Hello' }],
    ['footer', { footer_text: 'Footer' }],
    ['main buttons', { buttons: [{ type: 'QUICK_REPLY' as const, text: 'Hi' }] }],
  ])('rejects %s', (_name, overrides) => {
    expect(() => validateTemplatePayload(payload(overrides))).toThrow()
  })
  it.each([
    ['missing media', { media_url: undefined }],
    ['http media', { media_url: 'http://example.com/a.jpg' }],
    ['bad media', { media_url: 'not a URL' }],
    ['empty text', { body_text: '  ' }],
    ['long text', { body_text: 'a'.repeat(161) }],
    ['variable text', { body_text: 'Hello {{1}}' }],
    ['different media', { media_type: 'video' as const }],
    ['different buttons', { buttons: [] }],
    ['long label', { buttons: [{ type: 'QUICK_REPLY' as const, text: 'a'.repeat(21) }, { type: 'URL' as const, text: 'Visit', url: 'https://example.com' }] }],
    ['dynamic URL', { buttons: [{ type: 'QUICK_REPLY' as const, text: 'Yes' }, { type: 'URL' as const, text: 'Visit', url: 'https://example.com/{{1}}' }] }],
    ['insecure URL', { buttons: [{ type: 'QUICK_REPLY' as const, text: 'Yes' }, { type: 'URL' as const, text: 'Visit', url: 'http://example.com' }] }],
  ])('rejects %s on a card', (_name, overrides) => {
    expect(() => validateTemplatePayload(payload({ carousel_cards: [card(), card(overrides)] }))).toThrow()
  })
  it('accepts account media proxy references', () => {
    const media_url = '/api/media/chat-media/account-12345678-1234-1234-1234-123456789012/file.jpg'
    expect(() => validateTemplatePayload(payload({ carousel_cards: [card({ media_url }), card()] }))).not.toThrow()
  })
  it('still accepts ordinary templates', () => {
    expect(() => validateTemplatePayload(payload({ carousel_cards: undefined }))).not.toThrow()
  })
})

describe('carousel Meta components', () => {
  it('creates headers with upload handles, bodies and ordered buttons', () => {
    const components = buildMetaTemplatePayload(payload()).components
    expect(components.map(c => c.type)).toEqual(['BODY', 'CAROUSEL'])
    expect(components[1].cards?.[0].components).toEqual([
      { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['handle-a'] } },
      { type: 'BODY', text: 'First offer' },
      { type: 'BUTTONS', buttons: [
        { type: 'QUICK_REPLY', text: 'Interested' },
        { type: 'URL', text: 'Visit', url: 'https://example.com/offer' },
      ] },
    ])
    expect(components[1].cards?.[1].components[0].example?.header_handle).toEqual(['handle-b'])
  })
  it('refuses to submit without upload handles', () => {
    expect(() => buildMetaTemplatePayload(payload({ carousel_cards: [card({ media_handle: undefined }), card()] }))).toThrow(/handle/)
  })
  it('sends zero-indexed cards with media links and quick reply payloads', () => {
    const result = buildSendComponents(row(payload()))
    expect(result).toEqual([{ type: 'carousel', cards: [
      { card_index: 0, components: [
        { type: 'header', parameters: [{ type: 'image', image: { link: 'https://example.com/a.jpg' } }] },
        { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'Interested' }] },
      ] },
      { card_index: 1, components: [
        { type: 'header', parameters: [{ type: 'image', image: { link: 'https://example.com/b.jpg' } }] },
        { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'Interested' }] },
      ] },
    ] }])
  })
  it('supports video cards without buttons', () => {
    const video = card({ media_type: 'video', media_url: 'https://example.com/v.mp4', buttons: [] })
    const p = payload({ carousel_cards: [video, video] })
    expect(() => validateTemplatePayload(p)).not.toThrow()
    expect(buildMetaTemplatePayload(p).components[1].cards?.[0].components[0].format).toBe('VIDEO')
    expect(buildSendComponents(row(p))).toMatchObject([{ type: 'carousel', cards: [
      { card_index: 0, components: [{ type: 'header', parameters: [{ type: 'video', video: { link: video.media_url } }] }] },
      { card_index: 1 },
    ] }])
  })
  it('refuses to send a card without a media URL', () => {
    expect(() => buildSendComponents(row(payload({ carousel_cards: [card({ media_url: undefined }), card()] })))).toThrow(/sendable media URL/)
  })
  it('preserves top-level body variable parameters', () => {
    const p = payload({ body_text: 'Hello {{1}}', sample_values: { body: ['Sam'] } })
    expect(buildMetaTemplatePayload(p).components[0].example).toEqual({ body_text: [['Sam']] })
    expect(buildSendComponents(row(p), { body: ['Sam'] })[0]).toEqual({
      type: 'body', parameters: [{ type: 'text', text: 'Sam' }],
    })
  })
})
