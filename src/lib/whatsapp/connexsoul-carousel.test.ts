import { describe, expect, it } from 'vitest'
import { buildConnexSoulCards, connexSoulImages, connexSoulCarousel } from './connexsoul-carousel'
import { validateTemplatePayload } from './template-validators'

describe('ConnexSoul carousel preset', () => {
  it('builds six consistent URL cards with the supplied artwork', () => {
    const cards = buildConnexSoulCards(connexSoulImages.map((name) => '/api/media/chat-media/account-123/' + name))
    expect(cards).toHaveLength(6)
    expect(cards.every((card) => card.media_type === 'image' && card.buttons[0].type === 'URL')).toBe(true)
    expect(cards[0].buttons[0]).toMatchObject({ url: 'https://connexsoul.com' })
    expect(cards[5].buttons[0]).toMatchObject({ url: 'https://join.connexsoul.com/r/VE4qMXdgpPA1' })
    expect(() => validateTemplatePayload({
      name: connexSoulCarousel.name, category: 'Marketing', language: 'en',
      body_text: connexSoulCarousel.body, sample_values: { body: [connexSoulCarousel.sample] },
      carousel_cards: cards.map((card) => ({ ...card, media_url: 'https://example.com/' + card.media_url })),
    })).not.toThrow()
  })
  it('requires an image for each card', () => {
    expect(() => buildConnexSoulCards([])).toThrow()
  })
})
