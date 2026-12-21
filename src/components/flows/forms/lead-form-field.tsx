'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'

export function LeadFormField({ value, onChange }: {
  value: string; onChange: (id: string) => void
}) {
  const t = useTranslations('Automations.builder.leadForms')
  const [forms, setForms] = useState<{ meta_flow_id: string; name: string; status: string }[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/whatsapp/lead-forms', { cache: 'no-store', signal: controller.signal })
      .then((res) => { if (!res.ok) throw new Error(); return res.json() })
      .then((data) => setForms(data.forms ?? []))
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [])
  const published = forms.filter((form) => form.status === 'PUBLISHED')
  return <label className="block space-y-1 text-sm">
    <span>{t('label')}</span>
    <select className="block w-full rounded border border-border bg-background p-2"
      value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('select')}</option>
      {published.map((form) => <option key={form.meta_flow_id} value={form.meta_flow_id}>{form.name}</option>)}
      {value && !published.some((form) => form.meta_flow_id === value) && <option value={value}>{value}</option>}
    </select>
    {failed && <span className="text-xs text-destructive">{t('loadFailed')}</span>}
  </label>
}
