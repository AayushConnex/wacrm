import { createHash } from 'node:crypto'
import { buildFlowJson, graphRequest, type LeadField } from './forms'

type JsonObject = Record<string, unknown>
const MAX_FLOW_BYTES = 1_000_000
const object = (v: unknown): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v)

export function flowRevision(json: unknown): string {
  return createHash('sha256').update(JSON.stringify(json)).digest('hex')
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (object(v)) return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  return JSON.stringify(v)
}

/** Only use the visual editor when rebuilding the JSON is lossless. */
export function fieldsFromFlow(json: unknown): LeadField[] | null {
  if (!object(json) || !Array.isArray(json.screens) || json.screens.length !== 1) return null
  const screen = json.screens[0]
  const layout = object(screen) && object(screen.layout) ? screen.layout : null
  const form = layout && Array.isArray(layout.children) ? layout.children[0] : null
  if (!object(form) || !Array.isArray(form.children)) return null
  const fields: LeadField[] = []
  for (const child of form.children) {
    if (!object(child)) return null
    if (child.type === 'Footer') continue
    if (typeof child.name !== 'string' || typeof child.label !== 'string') return null
    if (child.type === 'Dropdown' && Array.isArray(child['data-source'])) {
      const options = child['data-source'].map(v => object(v) && typeof v.title === 'string' ? v.title : '')
      fields.push({ key: child.name, label: child.label, type: 'choice', required: child.required !== false, options })
    } else if (child.type === 'TextInput') {
      const type = child['input-type']
      if (type !== 'text' && type !== 'email' && type !== 'phone' && type !== 'number') return null
      fields.push({ key: child.name, label: child.label, type, required: child.required !== false })
    } else return null
  }
  if (!fields.length || fields.some((f, i) => f.key !== 'field_' + (i + 1)) ||
    canonical(buildFlowJson(fields)) !== canonical(json)) return null
  return fields
}

export function validFlowJson(value: unknown): value is JsonObject {
  if (!object(value) || typeof value.version !== 'string' || !Array.isArray(value.screens) ||
    !value.screens.length || value.screens.some(s => !object(s) || typeof s.id !== 'string')) return false
  return new TextEncoder().encode(JSON.stringify(value)).length <= MAX_FLOW_BYTES
}

export function isMetaAssetUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['facebook.com', 'fbcdn.net', 'fbsbx.com', 'whatsapp.net'].some(
        host => url.hostname === host || url.hostname.endsWith('.' + host),
      )
  } catch { return false }
}

export async function readFlowJson(id: string, token: string): Promise<JsonObject> {
  const assets = await graphRequest(id + '/assets', token)
  const asset = Array.isArray(assets.data)
    ? assets.data.find((a: unknown) => object(a) && a.asset_type === 'FLOW_JSON') : null
  if (!object(asset) || !isMetaAssetUrl(asset.download_url)) throw new Error('Could not retrieve the form definition from Meta.')
  const res = await fetch(asset.download_url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!res.ok || !res.body) throw new Error('Could not download the form definition from Meta.')
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_FLOW_BYTES) { await reader.cancel(); throw new Error('Form definition is too large to edit.') }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  const json: unknown = JSON.parse(new TextDecoder().decode(bytes))
  if (!validFlowJson(json)) throw new Error('Meta returned an unsupported form definition.')
  return json
}

export async function uploadFlowJson(id: string, token: string, json: JsonObject) {
  const asset = new FormData()
  asset.set('name', 'flow.json')
  asset.set('asset_type', 'FLOW_JSON')
  asset.set('file', new Blob([JSON.stringify(json)], { type: 'application/json' }), 'flow.json')
  const result = await graphRequest(id + '/assets', token, asset)
  if (Array.isArray(result.validation_errors) && result.validation_errors.length)
    throw new Error('Meta rejected the form definition. Check the questions or JSON and try again.')
}
