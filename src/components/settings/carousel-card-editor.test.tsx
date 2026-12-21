import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import messages from '../../../messages/en.json'
import { CarouselCardEditor, newCarouselCard } from './carousel-card-editor'

describe('carousel editor', () => {
  it('renders labeled uploads and a preview for each card', () => {
    const markup = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <CarouselCardEditor cards={[newCarouselCard(), newCarouselCard()]}
          onChange={() => {}} busy={false} onBusyChange={() => {}} />
      </NextIntlClientProvider>
    )
    expect(markup).toContain('Carousel cards')
    expect(markup).toContain('Upload media for card 1')
    expect(markup).toContain('Upload media for card 2')
    expect(markup).toContain('Preview')
    expect(markup).toContain('Add card')
  })
  it('creates cards with the selected media format and button layout', () => {
    expect(newCarouselCard('video', 'reply_url')).toEqual({
      media_type: 'video', body_text: '', buttons: [
        { type: 'QUICK_REPLY', text: '' }, { type: 'URL', text: '', url: '' },
      ],
    })
  })
})
