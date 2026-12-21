import { describe, expect, it } from 'vitest'
import { buildMetaTemplatePayload } from './template-components'
import { validateTemplatePayload, type TemplatePayload } from './template-validators'
import { buildSendComponents } from './template-send-builder'
import { buildConnexSoulCards } from './connexsoul-carousel'
import { parseLeadResponse } from './leads/response'
import type { MessageTemplate } from '@/types'

const base: TemplatePayload = {
  name: 'form_invite', category: 'Marketing', language: 'en_US',
  body_text: 'Please share your details.',
}

describe('template lead form CTAs', () => {
  it('creates and sends a native Flow button with a correlation token', () => {
    const payload: TemplatePayload = { ...base, buttons: [{ type: 'FLOW', text: 'Fill form', flow_id: '123' }] }
    expect(() => validateTemplatePayload(payload)).not.toThrow()
    expect(buildMetaTemplatePayload(payload).components).toContainEqual({
      type: 'BUTTONS', buttons: [{ type: 'FLOW', text: 'Fill form', flow_id: '123' }],
    })
    const template = { ...payload, id: 't', user_id: 'u', created_at: '' } as MessageTemplate
    expect(buildSendComponents(template, { flowToken: 'wacrm:123:abc' })).toContainEqual({
      type: 'button', sub_type: 'flow', index: '0',
      parameters: [{ type: 'action', action: { flow_token: 'wacrm:123:abc' } }],
    })
    expect(() => buildSendComponents(template)).toThrow(/token/)
  })
  it('rejects unselected forms and multiple native form buttons', () => {
    expect(() => validateTemplatePayload({ ...base, buttons: [{ type: 'FLOW', text: 'Form', flow_id: '' }] })).toThrow()
    expect(() => validateTemplatePayload({ ...base, buttons: [
      { type: 'FLOW', text: 'A', flow_id: '123' }, { type: 'FLOW', text: 'B', flow_id: '456' },
    ] })).toThrow()
  })
  it('sends carousel form selection as a quick reply without exposing local metadata to Meta', () => {
    const cards = buildConnexSoulCards(Array(6).fill('https://example.com/image.png'), '123')
      .map((card) => ({ ...card, media_handle: 'handle' }))
    const payload: TemplatePayload = { ...base, carousel_cards: cards }
    expect(() => validateTemplatePayload(payload)).not.toThrow()
    const created = buildMetaTemplatePayload(payload)
    expect(JSON.stringify(created)).not.toContain('lead_form_id')
    const template = { ...payload, id: 't', user_id: 'u', created_at: '' } as MessageTemplate
    const carousel = buildSendComponents(template).find((c) => c.type === 'carousel')
    expect(carousel?.type === 'carousel' && carousel.cards[0].components).toContainEqual({
      type: 'button', sub_type: 'quick_reply', index: '1',
      parameters: [{ type: 'payload', payload: 'wacrm_form:123' }],
    })
  })
  it('captures native template form responses under the selected form', () => {
    expect(parseLeadResponse({ type: 'nfm_reply', nfm_reply: {
      response_json: JSON.stringify({ flow_token: 'wacrm:123:abc-123', name: 'Priya' }),
    } })).toEqual({ flowId: '123', answers: { name: 'Priya' } })
  })
})
