import type { LeadField } from './forms'

type Obj = Record<string, unknown>
const obj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const staticTypes = new Set(['TextHeading', 'TextSubheading', 'TextBody', 'TextCaption', 'RichText'])

// Restrict visual editing to simple forms whose completion payload can be preserved.
function parts(json: unknown) {
  if (!obj(json) || !Array.isArray(json.screens) || json.screens.length !== 1) return null
  const screen = json.screens[0]
  if (!obj(screen) || !obj(screen.layout) || !Array.isArray(screen.layout.children)) return null
  const forms = screen.layout.children.filter(c => obj(c) && c.type === 'Form')
  if (forms.length !== 1 || screen.layout.children.some(c => !obj(c) || (c.type !== 'Form' && !staticTypes.has(String(c.type))))) return null
  const form = forms[0] as Obj
  if (typeof form.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(form.name) || !Array.isArray(form.children)) return null
  const fields: LeadField[] = []
  let footer: Obj | null = null
  for (const child of form.children) {
    if (!obj(child)) return null
    if (staticTypes.has(String(child.type))) continue
    if (child.type === 'Footer') { if (footer) return null; footer = child; continue }
    if (footer || typeof child.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(child.name) ||
      fields.some(f => f.key === child.name) || typeof child.label !== 'string') return null
    if (child.type === 'TextInput') {
      const type = child['input-type'] ?? 'text'
      if (type !== 'text' && type !== 'email' && type !== 'phone' && type !== 'number') return null
      fields.push({ key: child.name, label: child.label, type, required: child.required !== false })
    } else if (child.type === 'Dropdown' && Array.isArray(child['data-source'])) {
      const options = child['data-source']
      if (!options.length || options.some(v => !obj(v) || typeof v.id !== 'string' || typeof v.title !== 'string')) return null
      const titles = options.map(v => (v as Obj).title as string)
      if (new Set(titles).size !== titles.length) return null
      fields.push({ key: child.name, label: child.label, type: 'choice', required: child.required !== false, options: titles })
    } else return null
  }
  if (!fields.length || !footer || !obj(footer['on-click-action'])) return null
  const action = footer['on-click-action']
  if (action.name !== 'complete' || !obj(action.payload)) return null
  const payload = action.payload
  if (Object.keys(payload).length !== fields.length ||
    fields.some(f => payload[f.key] !== '${' + form.name + '.' + f.key + '}')) return null
  return { form, fields, footer, action, payload }
}

export function editableFields(json: unknown): LeadField[] | null {
  return parts(json)?.fields ?? null
}

/** Preserve screen metadata, static content, field attributes and existing option IDs. */
export function applyEditableFields(original: unknown, next: LeadField[]): unknown {
  const p = parts(original)
  if (!p || !obj(original) || !Array.isArray(original.screens)) throw new Error('This form requires the JSON editor.')
  const copy = structuredClone(original)
  const q = parts(copy)!
  const children = q.form.children as Obj[]
  const oldChildren = new Map(children.filter(c => c.type === 'TextInput' || c.type === 'Dropdown').map(c => [String(c.name), c]))
  const used = new Set<string>()
  const replacements = next.map(field => {
    let key = field.key
    if (!key || !oldChildren.has(key) || used.has(key)) {
      let n = 1
      while (oldChildren.has('field_' + n) || used.has('field_' + n)) n++
      key = 'field_' + n
    }
    used.add(key)
    const old = oldChildren.get(key)
    const sameType = old && ((field.type === 'choice' && old.type === 'Dropdown') ||
      (old.type === 'TextInput' && field.type !== 'choice'))
    const child: Obj = sameType ? { ...old } : {}
    Object.assign(child, { type: field.type === 'choice' ? 'Dropdown' : 'TextInput', name: key, label: field.label, required: field.required })
    if (field.type === 'choice') {
      const previous = old && Array.isArray(old['data-source']) ? old['data-source'].filter(obj) : []
      const ids = new Set(previous.map(v => String(v.id)))
      child['data-source'] = (field.options ?? []).map(title => {
        const match = previous.find(v => v.title === title)
        if (match) return match
        let n = 0
        while (ids.has(String(n))) n++
        ids.add(String(n))
        return { id: String(n), title }
      })
    } else child['input-type'] = field.type
    return { key, child }
  })
  let index = 0
  const result: Obj[] = []
  for (const child of children) {
    if (child.type === 'TextInput' || child.type === 'Dropdown') {
      if (index < replacements.length) result.push(replacements[index++].child)
    } else {
      if (child.type === 'Footer') while (index < replacements.length) result.push(replacements[index++].child)
      result.push(child)
    }
  }
  q.form.children = result
  q.action.payload = Object.fromEntries(replacements.map(({ key }) => [key, '${' + q.form.name + '.' + key + '}']))
  return copy
}
