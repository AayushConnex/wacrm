import { describe, expect, it, vi } from 'vitest'
import { inflateRawSync } from 'node:zlib'
import { parseLeadResponse, leadFormKey, displayAnswer } from './response'
import { buildFlowJson, validateForm } from './forms'
import { exportRows, type LeadRow, type LeadForm } from './export'
import { leadWorkbook } from './xlsx'
import { captureLead } from './capture'

const interactive = (payload: unknown) => ({
  type: 'nfm_reply', nfm_reply: { name: 'flow', response_json: JSON.stringify(payload) },
})
const form: LeadForm = {
  meta_flow_id: '123', name: 'Creators', status: 'PUBLISHED', template_names: [],
  fields: [{ key: 'field_1', label: 'Name', type: 'text', required: true },
    { key: 'field_2', label: 'Tier', type: 'choice', required: true, options: ['Micro', 'Large'] }],
}
const lead: LeadRow = { id: 'a', form_key: 'meta:123', sender_name: 'A', sender_phone: '123',
  sender_user_id: null, received_at: '2026-12-21T00:00:00Z', answers: { field_1: '=1+1', field_2: '0' } }

describe('WhatsApp form responses', () => {
  it('preserves arbitrary answers and strips correlation metadata', () => {
    expect(parseLeadResponse(interactive({ flow_token: 'wacrm:123:abc-123',
      name: 'A', interests: ['x', 'y'], agree: false })))
      .toEqual({ flowId: '123', answers: { name: 'A', interests: ['x', 'y'], agree: false } })
    expect(parseLeadResponse(interactive({ wa_flow_response_params: { flow_id: '456' }, age: 25 })))
      .toEqual({ flowId: '456', answers: { age: 25 } })
  })
  it('does not infer a form ID from arbitrary tokens or treat address replies as leads', () => {
    expect(parseLeadResponse(interactive({ flow_token: '123', name: 'A' }))?.flowId).toBeNull()
    expect(parseLeadResponse({ type: 'nfm_reply', nfm_reply: { name: 'address_message', response_json: '{}' } })).toBeNull()
    expect(parseLeadResponse({ type: 'nfm_reply', nfm_reply: { response_json: 'bad' } })).toBeNull()
    expect(parseLeadResponse({ type: 'button_reply' })).toBeNull()
    expect(leadFormKey(null, 'signup')).toBe('template:signup')
    expect(leadFormKey(null, null)).toBe('unassigned')
    expect(displayAnswer([false, 0, 'x'])).toBe('false, 0, x')
  })
  it('stores a replay-safe account-scoped submission before acknowledging', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const db = { from: vi.fn(() => ({ upsert })) }
    await captureLead(db as never, 'account', { id: 'wamid', type: 'interactive', timestamp: '123',
      from: '12345', interactive: interactive({ flow_token: 'wacrm:123:abc', name: 'A' }) }, 'A')
    expect(db.from).toHaveBeenCalledWith('whatsapp_lead_submissions')
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      account_id: 'account', message_id: 'wamid', form_key: 'meta:123', answers: { name: 'A' },
    }), { onConflict: 'account_id,message_id', ignoreDuplicates: true })
  })
  it('propagates failed writes so Meta can retry', async () => {
    const db = { from: () => ({ upsert: async () => ({ error: { message: 'failure' } }) }) }
    await expect(captureLead(db as never, 'account', { id: 'wamid', type: 'interactive',
      timestamp: '123', interactive: interactive({ name: 'A' }) })).rejects.toThrow('Could not save')
  })
})

describe('form builder', () => {
  it('generates a terminal form with stable response keys', () => {
    const parsed = validateForm({ name: 'Creators', fields: form.fields })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const json = buildFlowJson(parsed.fields)
    const children = json.screens[0].layout.children[0].children
    expect(children[0]).toMatchObject({ type: 'TextInput', name: 'field_1' })
    expect(children[1]).toMatchObject({ type: 'Dropdown', 'data-source': [{ id: '0', title: 'Micro' }, { id: '1', title: 'Large' }] })
    expect(children[2]).toMatchObject({ type: 'Footer', 'on-click-action': {
      name: 'complete', payload: { field_1: '${form.field_1}', field_2: '${form.field_2}' },
    } })
  })
  it('rejects invalid names, empty fields and duplicate choices', () => {
    expect(validateForm({ name: '', fields: [] }).ok).toBe(false)
    expect(validateForm({ name: 'X', fields: [{ label: 'Choice', type: 'choice', options: ['A', 'A'] }] }).ok).toBe(false)
    expect(validateForm({ name: 'X', fields: [{ label: 'x'.repeat(21), type: 'text' }] }).ok).toBe(false)
  })
})

function unzip(buffer: Buffer): Map<string, string> {
  const result = new Map<string, string>()
  let offset = 0
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18), length = buffer.readUInt16LE(offset + 26)
    const extra = buffer.readUInt16LE(offset + 28)
    const name = buffer.subarray(offset + 30, offset + 30 + length).toString()
    const start = offset + 30 + length + extra
    result.set(name, inflateRawSync(buffer.subarray(start, start + size)).toString())
    offset = start + size
  }
  return result
}
describe('Excel export', () => {
  it('keeps different form fields separate and translates choices', () => {
    const other = { ...form, meta_flow_id: '456', name: 'Events', fields: [{ ...form.fields[0], label: 'City' }] }
    const rows = exportRows([lead, { ...lead, form_key: 'meta:456', answers: { field_1: 'Mumbai' } }], [form, other])
    expect(rows[0]).toContain('Creators · Name')
    expect(rows[0]).toContain('Events · City')
    expect(rows[1]).toContain('Micro')
    expect(rows[2]).toContain('Mumbai')
  })
  it('produces an OOXML workbook with literal, escaped cells', () => {
    const files = unzip(leadWorkbook([['=1+1', '<script>&', '\u0001hello']]))
    const sheet = files.get('xl/worksheets/sheet1.xml')!
    expect(files.has('xl/workbook.xml')).toBe(true)
    expect(sheet).toContain('t="inlineStr"')
    expect(sheet).toContain('=1+1')
    expect(sheet).not.toContain('<f>')
    expect(sheet).toContain('&lt;script&gt;&amp;')
    expect(sheet).not.toContain('\u0001')
  })
})
