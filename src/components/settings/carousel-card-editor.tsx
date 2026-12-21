'use client'

import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { uploadAccountMedia } from '@/lib/storage/upload-media'
import { MEDIA_HEADER_SPECS } from '@/lib/whatsapp/media-header-types'
import type { CarouselButton, TemplateCarouselCard } from '@/types'

const layouts = ['none', 'reply', 'url', 'reply_reply', 'reply_url'] as const
type Layout = (typeof layouts)[number]

function buttonsFor(layout: Layout): CarouselButton[] {
  const reply = (): CarouselButton => ({ type: 'QUICK_REPLY', text: '' })
  const url = (): CarouselButton => ({ type: 'URL', text: '', url: '' })
  switch (layout) {
    case 'reply': return [reply()]
    case 'url': return [url()]
    case 'reply_reply': return [reply(), reply()]
    case 'reply_url': return [reply(), url()]
    default: return []
  }
}

function layoutFor(buttons: CarouselButton[]): Layout {
  if (!buttons.length) return 'none'
  if (buttons.length === 1) return buttons[0].type === 'URL' ? 'url' : 'reply'
  return buttons[1].type === 'URL' ? 'reply_url' : 'reply_reply'
}

export function newCarouselCard(
  media_type: TemplateCarouselCard['media_type'] = 'image',
  layout: Layout = 'none',
): TemplateCarouselCard {
  return { media_type, body_text: '', buttons: buttonsFor(layout) }
}

export function CarouselCardEditor({ cards, onChange, busy, onBusyChange }: {
  cards: TemplateCarouselCard[]
  onChange: (cards: TemplateCarouselCard[]) => void
  busy: boolean
  onBusyChange: (busy: boolean) => void
}) {
  const t = useTranslations('Settings.templates')
  const kind = cards[0]?.media_type ?? 'image'
  const layout = layoutFor(cards[0]?.buttons ?? [])
  const layoutLabels = {
    none: t('carouselNone'), reply: t('carouselReply'), url: t('carouselUrl'),
    reply_reply: t('carouselReplies'), reply_url: t('carouselReplyUrl'),
  }
  function update(index: number, patch: Partial<TemplateCarouselCard>) {
    onChange(cards.map((card, i) => i === index ? { ...card, ...patch } : card))
  }
  async function upload(index: number, file: File) {
    const spec = MEDIA_HEADER_SPECS[kind]
    if (!spec.mimeTypes.includes(file.type) || file.size > spec.maxBytes) {
      toast.error(t('carouselInvalidFile', { formats: spec.formats, size: spec.maxBytes / 1024 / 1024 }))
      return
    }
    onBusyChange(true)
    try {
      const { mediaUrl } = await uploadAccountMedia('chat-media', file)
      update(index, { media_url: mediaUrl, media_handle: undefined })
      toast.success(t('carouselUploaded'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('carouselUploadFailed'))
    } finally {
      onBusyChange(false)
    }
  }

  return <fieldset disabled={busy} className="space-y-4 rounded-lg border border-border p-3">
    <legend className="px-1 text-sm font-medium">{t('carouselCardsTitle')}</legend>
    <p className="text-xs text-muted-foreground">{t('carouselHint')}</p>
    <div className="grid grid-cols-2 gap-3">
      <label className="space-y-1 text-sm">{t('carouselMediaFormat')}
        <select className="block w-full rounded border bg-background p-2" value={kind}
          onChange={(e) => onChange(cards.map((c) => ({
            ...c, media_type: e.target.value as 'image' | 'video',
            media_url: undefined, media_handle: undefined,
          })))}>
          <option value="image">{t('carouselImage')}</option>
          <option value="video">{t('carouselVideo')}</option>
        </select>
      </label>
      <label className="space-y-1 text-sm">{t('carouselButtons')}
        <select className="block w-full rounded border bg-background p-2" value={layout}
          onChange={(e) => onChange(cards.map((c) => ({
            ...c, buttons: buttonsFor(e.target.value as Layout).map((b, i) =>
              c.buttons[i]?.type === b.type ? c.buttons[i] : b),
          })))}>
          {layouts.map((l) => <option key={l} value={l}>{layoutLabels[l]}</option>)}
        </select>
      </label>
    </div>
    <details className="rounded border border-border p-2">
      <summary className="cursor-pointer text-sm">{t('carouselPreview')}</summary>
      <div className="mt-2 flex gap-3 overflow-x-auto pb-2">
        {cards.map((card, i) => <div key={i} className="w-40 shrink-0 space-y-2 rounded-lg border border-border p-2">
          {card.media_url && (card.media_type === 'image'
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={card.media_url} alt="" className="h-24 w-full rounded object-cover" />
            : <video src={card.media_url} controls className="h-24 w-full rounded object-cover" />)}
          <p className="break-words text-xs">{card.body_text || t('carouselText')}</p>
          {card.buttons.map((b, j) => <div key={j} className="rounded border p-1 text-center text-xs">
            {b.text || t(b.type === 'URL' ? 'carouselUrlLabel' : 'carouselReplyLabel')}
          </div>)}
        </div>)}
      </div>
    </details>
    {cards.map((card, index) => <div key={index} className="space-y-2 rounded border border-border p-3">
      <div className="flex items-center justify-between">
        <Label>{t('carouselCard', { number: index + 1 })}</Label>
        <Button type="button" variant="ghost" size="sm" disabled={cards.length <= 2}
          onClick={() => onChange(cards.filter((_, i) => i !== index))}>{t('carouselRemove')}</Button>
      </div>
      <label className="block space-y-1 text-xs text-muted-foreground">
        {t('carouselUpload', { number: index + 1 })}
        <Input type="file" accept={MEDIA_HEADER_SPECS[kind].mimeTypes.join(',')}
          onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(index, file); e.target.value = '' }} />
      </label>
      <Input placeholder={t('carouselMediaUrl')} aria-label={t('carouselMediaUrl')} value={card.media_url ?? ''}
        onChange={(e) => update(index, { media_url: e.target.value, media_handle: undefined })} />
      {card.media_type === 'image' && card.media_url &&
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.media_url} alt={t('carouselCard', { number: index + 1 })} className="max-h-28 rounded object-contain" />}
      <Textarea placeholder={t('carouselText')} aria-label={t('carouselText')} maxLength={160} value={card.body_text}
        onChange={(e) => update(index, { body_text: e.target.value })} />
      {card.buttons.map((button, bi) => <div key={bi} className="space-y-1">
        <Input placeholder={t(button.type === 'URL' ? 'carouselUrlLabel' : 'carouselReplyLabel')}
          aria-label={t(button.type === 'URL' ? 'carouselUrlLabel' : 'carouselReplyLabel')}
          maxLength={20} value={button.text} onChange={(e) => {
            const buttons = card.buttons.map((b, i) => i === bi ? { ...b, text: e.target.value } : b)
            update(index, { buttons })
          }} />
        {button.type === 'URL' && <Input placeholder="https://example.com" aria-label="Website URL"
          value={button.url} onChange={(e) => {
            const buttons = card.buttons.map((b, i) =>
              i === bi && b.type === 'URL' ? { ...b, url: e.target.value } : b)
            update(index, { buttons })
          }} />}
      </div>)}
    </div>)}
    <Button type="button" variant="outline" disabled={cards.length >= 10}
      onClick={() => onChange([...cards, newCarouselCard(kind, layout)])}>{t('carouselAdd')}</Button>
  </fieldset>
}
