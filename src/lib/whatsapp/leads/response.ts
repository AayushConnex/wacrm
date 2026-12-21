type RecordValue = Record<string, unknown>

function record(value: unknown): value is RecordValue {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export interface ParsedLead {
  answers: RecordValue
  flowId: string | null
}

/** Meta returns response_json as a JSON string. The flow token is correlation
 * metadata, often unique per send, and should never become a lead column. */
export function parseLeadResponse(interactive: unknown): ParsedLead | null {
  if (!record(interactive) || interactive.type !== 'nfm_reply' || !record(interactive.nfm_reply))
    return null
  const reply = interactive.nfm_reply
  if (reply.name === 'address_message' || typeof reply.response_json !== 'string') return null
  let payload: unknown
  try { payload = JSON.parse(reply.response_json) } catch { return null }
  if (!record(payload)) return null
  const meta = record(payload.wa_flow_response_params) ? payload.wa_flow_response_params : {}
  const token = typeof payload.flow_token === 'string' ? payload.flow_token : ''
  const tagged = /^wacrm:([0-9]+):[a-f0-9-]+$/i.exec(token)?.[1]
  const id = typeof meta.flow_id === 'string' && /^\d+$/.test(meta.flow_id) ? meta.flow_id : tagged
  const answers = Object.fromEntries(Object.entries(payload).filter(
    ([key]) => !['flow_token', 'wa_flow_response_params'].includes(key) &&
      !['__proto__', 'constructor', 'prototype'].includes(key)
  ))
  return { answers, flowId: id ?? null }
}

export function leadFormKey(flowId: string | null, templateName: string | null): string {
  if (flowId && /^\d+$/.test(flowId)) return 'meta:' + flowId
  if (templateName) return 'template:' + templateName
  return 'unassigned'
}

export function displayAnswer(value: unknown): string {
  if (value == null) return ''
  if (Array.isArray(value)) return value.map(displayAnswer).join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
