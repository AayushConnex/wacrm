import { metaApiBase } from '@/lib/whatsapp/meta-version'

export type LeadField = {
  key: string
  label: string
  type: 'text' | 'email' | 'phone' | 'number' | 'choice'
  required: boolean
  options?: string[]
}

export function validateForm(input: unknown):
  | { ok: true; name: string; fields: LeadField[] }
  | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid form' }
  const { name, fields } = input as { name?: unknown; fields?: unknown }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80)
    return { ok: false, error: 'Enter a form name (up to 80 characters).' }
  if (!Array.isArray(fields) || fields.length < 1 || fields.length > 10)
    return { ok: false, error: 'Add between 1 and 10 questions.' }
  const result: LeadField[] = []
  for (const [index, field] of fields.entries()) {
    if (!field || typeof field.label !== 'string' || !field.label.trim() ||
      field.label.trim().length > 20 ||
      !['text', 'email', 'phone', 'number', 'choice'].includes(field.type))
      return { ok: false, error: 'Each question needs a type and a label of up to 20 characters.' }
    const options = field.type === 'choice' && Array.isArray(field.options)
      ? field.options.filter((v: unknown): v is string => typeof v === 'string')
          .map((v: string) => v.trim()).filter(Boolean) : undefined
    if (field.type === 'choice' && (!options || options.length < 2 || options.length > 10 ||
      options.some((v: string) => v.length > 30) || new Set(options).size !== options.length))
      return { ok: false, error: 'Choice questions need 2–10 unique options of up to 30 characters.' }
    result.push({ key: 'field_' + (index + 1), label: field.label.trim(), type: field.type,
      required: field.required !== false, ...(options ? { options } : {}) })
  }
  return { ok: true, name: name.trim(), fields: result }
}

export function buildFlowJson(fields: LeadField[]) {
  const children: Record<string, unknown>[] = fields.map((field) => {
    if (field.type === 'choice') return {
      type: 'Dropdown', label: field.label, name: field.key, required: field.required,
      'data-source': field.options!.map((title, i) => ({ id: String(i), title })),
    }
    return {
      type: 'TextInput', label: field.label, name: field.key, required: field.required,
      'input-type': field.type === 'phone' ? 'phone' : field.type,
    }
  })
  children.push({
    type: 'Footer', label: 'Submit',
    'on-click-action': { name: 'complete', payload: Object.fromEntries(
      fields.map((field) => [field.key, '${form.' + field.key + '}'])
    ) },
  })
  return { version: '6.3', screens: [{
    id: 'LEAD_FORM', title: 'Lead form', terminal: true, success: true,
    layout: { type: 'SingleColumnLayout', children: [{ type: 'Form', name: 'form', children }] },
  }] }
}

export async function graphRequest(
  path: string, token: string, body?: FormData
): Promise<Record<string, unknown>> {
  const res = await fetch(metaApiBase() + '/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token },
    ...(body ? { body } : {}), cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.error) {
    throw new Error(typeof data.error?.message === 'string' ? data.error.message : 'Meta request failed')
  }
  return data
}
