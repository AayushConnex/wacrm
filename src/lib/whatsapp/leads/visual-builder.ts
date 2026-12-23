type Obj = Record<string, unknown>
type Path = (string | number)[]
const obj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const literal = (v: unknown): v is string => typeof v === 'string' && !v.includes('${')
const pathKey = (p: Path) => JSON.stringify(p)
const types = ['text', 'email', 'phone', 'number', 'long_text', 'dropdown', 'radio', 'checkbox', 'date'] as const
export type BuilderType = typeof types[number]
export type BuilderOption = { id: string; title: string }
export type BuilderQuestion = { id: string; label: string; type: BuilderType; required: boolean; options: BuilderOption[] }
export type BuilderForm = { id: string; screen: number; questions: BuilderQuestion[] }
export type BuilderEdits = Record<string, BuilderQuestion[]>
export const builderTypes: readonly BuilderType[] = types
export const choiceType = (t: BuilderType) => ['dropdown', 'radio', 'checkbox'].includes(t)

function questionType(node: Obj): BuilderType | null {
  if (node.type === 'TextInput') {
    const t = node['input-type'] ?? 'text'
    return t === 'text' || t === 'email' || t === 'phone' || t === 'number' ? t : null
  }
  if (node.type === 'TextArea') return 'long_text'
  if (node.type === 'DatePicker') return 'date'
  const type = node.type === 'Dropdown' ? 'dropdown' : node.type === 'RadioButtonsGroup' ? 'radio'
    : node.type === 'CheckboxGroup' ? 'checkbox' : null
  if (!type || !Array.isArray(node['data-source']) || node['data-source'].some(o =>
    !obj(o) || !literal(o.id) || !literal(o.title))) return null
  return type
}

function formParts(json: unknown) {
  if (!obj(json) || !Array.isArray(json.screens)) return []
  return json.screens.flatMap((screen, screenIndex) => {
    if (!obj(screen) || !obj(screen.layout) || !Array.isArray(screen.layout.children)) return []
    const layout = screen.layout
    const candidates = (layout.children as unknown[]).flatMap((form, formIndex) =>
      obj(form) && form.type === 'Form' && typeof form.name === 'string' &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(form.name) && Array.isArray(form.children)
        ? [{ form, path: ['screens', screenIndex, 'layout', 'children', formIndex] as Path, binding: form.name }] : [])
    // Modern flows can place questions and the footer directly in the layout.
    if (!candidates.length && !(layout.children as unknown[]).some(c => obj(c) && c.type === 'Form'))
      candidates.push({ form: layout, path: ['screens', screenIndex, 'layout'], binding: 'form' })
    return candidates.flatMap(({ form, path, binding }) => {
      if (!Array.isArray(form.children)) return []
      const footers = form.children.filter(c => obj(c) && c.type === 'Footer') as Obj[]
      if (footers.length !== 1 || !obj(footers[0]['on-click-action'])) return []
      const action = footers[0]['on-click-action']
      if (action.name !== 'complete' && action.name !== 'navigate' && action.name !== 'data_exchange') return []
      if (action.payload !== undefined && !obj(action.payload)) return []
      const questions: BuilderQuestion[] = []
      form.children.forEach((node, index) => {
        if (!obj(node) || !literal(node.label) || typeof node.name !== 'string' ||
          !/^[A-Za-z_][A-Za-z0-9_]*$/.test(node.name)) return
        const type = questionType(node)
        if (!type) return
        questions.push({ id: pathKey([...path, 'children', index]), label: node.label, type,
          required: node.required !== false, options: choiceType(type)
            ? (node['data-source'] as Obj[]).map(o => ({ id: String(o.id), title: String(o.title) })) : [] })
      })
      return [{ path, form, action, binding, screen: screenIndex, questions }]
    })
  })
}

export function builderForms(json: unknown): BuilderForm[] {
  return formParts(json).map(p => ({ id: pathKey(p.path), screen: p.screen, questions: p.questions }))
}

function at(root: unknown, path: Path): Obj {
  let current = root as Record<string | number, unknown>
  for (const segment of path) current = current[segment] as Record<string | number, unknown>
  return current as Obj
}

function makeNode(q: BuilderQuestion, name: string, old?: Obj): Obj {
  const oldType = old ? questionType(old) : null
  const node: Obj = old && oldType === q.type ? { ...old } : {}
  const component = q.type === 'long_text' ? 'TextArea' : q.type === 'date' ? 'DatePicker'
    : q.type === 'dropdown' ? 'Dropdown' : q.type === 'radio' ? 'RadioButtonsGroup'
    : q.type === 'checkbox' ? 'CheckboxGroup' : 'TextInput'
  Object.assign(node, { type: component, name, label: q.label, required: q.required })
  if (component === 'TextInput') node['input-type'] = q.type
  if (choiceType(q.type)) {
    const previous = old && Array.isArray(old['data-source']) ? (old['data-source'] as unknown[]).filter(obj) : []
    const reserved = new Set(previous.map(o => String(o.id)))
    const used = new Set<string>()
    node['data-source'] = q.options.map(option => {
      const existing = previous.find(o => o.id === option.id && !used.has(option.id))
      if (existing) { used.add(option.id); return { ...existing, title: option.title } }
      let n = 0
      while (reserved.has(String(n)) || used.has(String(n))) n++
      used.add(String(n))
      return { id: String(n), title: option.title }
    })
  }
  return node
}

/** Apply only changes to forms and questions identified from the current Meta definition. */
export function applyBuilderEdits(json: unknown, edits: unknown): unknown {
  if (!obj(edits)) throw new Error('Invalid form questions.')
  const parts = formParts(json)
  const copy = structuredClone(json)
  const known = new Map(parts.map(p => [pathKey(p.path), p]))
  for (const [formId, submitted] of Object.entries(edits)) {
    const p = known.get(formId)
    if (!p || !Array.isArray(submitted) || submitted.length > 50) throw new Error('Invalid form questions.')
    const form = at(copy, p.path)
    const children = form.children as Obj[]
    const action = (children.find(c => obj(c) && c.type === 'Footer') as Obj)['on-click-action'] as Obj
    const payload: Obj = obj(action.payload) ? { ...action.payload } : {}
    const original = new Map(p.questions.map(q => [q.id, q]))
    const used = new Set<string>()
    const names = new Set(children.filter(obj).map(c => String(c.name ?? '')))
    const replacement: Obj[] = []
    for (const q of submitted) {
      if (!obj(q) || typeof q.id !== 'string' || used.has(q.id) || typeof q.label !== 'string' ||
        !q.label.trim() || q.label.length > 80 || typeof q.required !== 'boolean' ||
        !types.includes(q.type as BuilderType) || !Array.isArray(q.options)) throw new Error('Check the question details.')
      used.add(q.id)
      const type = q.type as BuilderType
      if (choiceType(type) && (q.options.length < 2 || q.options.length > 100 ||
        q.options.some(o => !obj(o) || typeof o.id !== 'string' || typeof o.title !== 'string' ||
          !o.title.trim() || o.title.length > 80) ||
        new Set(q.options.map(o => o.title)).size !== q.options.length)) throw new Error('Add at least two unique choices.')
      const existing = original.get(q.id)
      if (!existing && !/^new_[A-Za-z0-9_-]+$/.test(q.id)) throw new Error('Unknown question.')
      const old = existing ? at(copy, JSON.parse(q.id) as Path) : undefined
      let name = old ? String(old.name) : ''
      if (!name) {
        let n = 1
        while (names.has('field_' + n) || Object.hasOwn(payload, 'field_' + n)) n++
        name = 'field_' + n
        names.add(name)
        payload[name] = '${' + p.binding + '.' + name + '}'
      }
      replacement.push(makeNode({ id: q.id, label: q.label.trim(), type, required: q.required,
        options: q.options as BuilderOption[] }, name, old))
    }
    for (const [id] of original) {
      if (used.has(id)) continue
      const old = at(copy, JSON.parse(id) as Path)
      const expression = '${' + p.binding + '.' + String(old.name) + '}'
      for (const [k, v] of Object.entries(payload)) if (v === expression) delete payload[k]
    }
    let index = 0
    const questionIndexes = new Set(p.questions.map(q => (JSON.parse(q.id) as Path).at(-1) as number))
    const result: Obj[] = []
    children.forEach((child, i) => {
      if (questionIndexes.has(i)) { if (index < replacement.length) result.push(replacement[index++]); return }
      if (obj(child) && child.type === 'Footer') while (index < replacement.length) result.push(replacement[index++])
      result.push(child)
    })
    form.children = result
    action.payload = payload
  }
  return copy
}
