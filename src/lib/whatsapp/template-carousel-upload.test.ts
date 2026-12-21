import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TemplatePayload } from './template-validators'

const mocks = vi.hoisted(() => ({
  upload: vi.fn(), fetch: vi.fn(), deliverable: vi.fn(), resolve: vi.fn(),
}))
vi.mock('@/lib/whatsapp/meta-api', () => ({ uploadResumableMedia: mocks.upload }))
vi.mock('@/lib/webhooks/pinned-fetch', () => ({ pinnedFetch: mocks.fetch }))
vi.mock('@/lib/webhooks/ssrf', () => ({ isDeliverableUrl: mocks.deliverable }))
vi.mock('@/lib/storage/media-access', () => ({ resolveMetaMediaLink: mocks.resolve }))
import { ensureCarouselMediaHandles } from './template-header-handle'

function payload(): TemplatePayload {
  return {
    name: 'offers', category: 'Marketing', language: 'en_US', body_text: 'Offers',
    carousel_cards: ['a', 'b'].map(n => ({
      media_type: 'image', media_url: `https://example.com/${n}.jpg`,
      body_text: n, buttons: [],
    })),
  }
}
beforeEach(() => {
  vi.stubEnv('META_APP_ID', '123456')
  mocks.resolve.mockImplementation(async (url: string) => url)
  mocks.deliverable.mockResolvedValue(true)
  mocks.fetch.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'content-type': 'image/jpeg' },
  }))
  mocks.upload.mockImplementation(async ({ fileName }: { fileName: string }) => ({ handle: fileName }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('carousel media upload', () => {
  it('generates a handle for each card using the configured app', async () => {
    const p = payload()
    await ensureCarouselMediaHandles(p, 'token', 'account')
    expect(p.carousel_cards?.map(c => c.media_handle)).toEqual(['header.jpg', 'header.jpg'])
    expect(mocks.upload).toHaveBeenCalledTimes(2)
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ appId: '123456', accessToken: 'token', mimeType: 'image/jpeg' }))
  })
  it('requires the app ID before fetching', async () => {
    vi.stubEnv('META_APP_ID', '')
    await expect(ensureCarouselMediaHandles(payload(), 'token', 'account')).rejects.toThrow()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('blocks private or otherwise unsafe media destinations', async () => {
    mocks.deliverable.mockResolvedValue(false)
    await expect(ensureCarouselMediaHandles(payload(), 'token', 'account')).rejects.toThrow()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('rejects the wrong media type', async () => {
    mocks.fetch.mockResolvedValue(new Response('not an image', { headers: { 'content-type': 'text/plain' } }))
    await expect(ensureCarouselMediaHandles(payload(), 'token', 'account')).rejects.toThrow()
    expect(mocks.upload).not.toHaveBeenCalled()
  })
  it('rejects empty media', async () => {
    mocks.fetch.mockResolvedValue(new Response(new Uint8Array(), { headers: { 'content-type': 'image/jpeg' } }))
    await expect(ensureCarouselMediaHandles(payload(), 'token', 'account')).rejects.toThrow()
  })
  it('does nothing for standard templates', async () => {
    await ensureCarouselMediaHandles({ ...payload(), carousel_cards: undefined }, 'token', 'account')
    expect(mocks.upload).not.toHaveBeenCalled()
  })
})
