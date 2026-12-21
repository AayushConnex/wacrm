import type { LeadField } from './forms'

export interface LeadRow {
  id: string
  form_key: string
  sender_phone: string | null
  sender_user_id: string | null
  sender_name: string | null
  answers: Record<string, unknown>
  received_at: string
}
export interface LeadForm {
  meta_flow_id: string
  name: string
  status: string
  fields: LeadField[]
  template_names: string[]
}

export function exportRows(leads: LeadRow[], forms: LeadForm[]): unknown[][] {
  const names = new Map(forms.map(f => ['meta:' + f.meta_flow_id, f]))
  const formKeys = new Set(leads.map(l => l.form_key))
  const name = (key: string) => names.get(key)?.name ||
    key.replace(/^template:/, 'Template: ').replace(/^meta:/, 'Flow: ')
  // Field keys are scoped to a form. Different forms can both use field_1
  // for entirely different questions.
  const columns: { form: string; key: string; label: string; field?: LeadField }[] = []
  const seen = new Set<string>()
  for (const lead of leads) {
    for (const key of Object.keys(lead.answers)) {
      const identity = JSON.stringify([lead.form_key, key])
      if (seen.has(identity)) continue
      seen.add(identity)
      const field = names.get(lead.form_key)?.fields?.find(f => f.key === key)
      const label = field?.label || key
      columns.push({ form: lead.form_key, key, field, label: formKeys.size > 1 ? name(lead.form_key) + ' · ' + label : label })
    }
  }
  if (columns.length > 1000) throw new RangeError('Too many answer columns. Export one form at a time.')
  return [
    ['Form', 'Received at (UTC)', 'WhatsApp name', 'WhatsApp phone', 'WhatsApp user ID', ...columns.map(c => c.label)],
    ...leads.map(l => [
      name(l.form_key), l.received_at, l.sender_name, l.sender_phone, l.sender_user_id,
      ...columns.map(c => {
        if (c.form !== l.form_key) return ''
        const value = l.answers[c.key]
        return c.field?.type === 'choice' && c.field.options && typeof value === 'string' && /^\d+$/.test(value)
          ? c.field.options[Number(value)] ?? value : value
      }),
    ]),
  ]
}
