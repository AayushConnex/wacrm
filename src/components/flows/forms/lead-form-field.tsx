'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'

export type LeadFormOption = { meta_flow_id: string; name: string; status: string }

export function usePublishedLeadForms(enabled = true) {
  const [forms, setForms] = useState<LeadFormOption[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    fetch('/api/whatsapp/lead-forms?options=1', { cache: 'no-store', signal: controller.signal })
      .then((res) => { if (!res.ok) throw new Error(); return res.json() })
      .then((data) => setForms(data.forms ?? []))
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [enabled])
  return { forms, failed }
}

export function LeadFormField({ value, onChange, options }: {
  value: string; onChange: (id: string) => void
  options?: { forms: LeadFormOption[]; failed: boolean }
}) {
  const t = useTranslations('Automations.builder.leadForms')
  const local = usePublishedLeadForms(!options)
  const { forms, failed } = options ?? local
  return <label className="block space-y-1 text-sm">
    <span>{t('label')}</span>
    <select className="block w-full rounded border border-border bg-background p-2"
      value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('select')}</option>
      {forms.map((form) => <option key={form.meta_flow_id} value={form.meta_flow_id}>{form.name}</option>)}
      {value && !forms.some((form) => form.meta_flow_id === value) && <option value={value}>{value}</option>}
    </select>
    {failed && <span className="text-xs text-destructive">{t('loadFailed')}</span>}
  </label>
}
