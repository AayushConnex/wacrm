type Obj = Record<string, unknown>
type Path = (string | number)[]
const obj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

export type VisualValue<T> = { id: string; value: T }
export type VisualItem = {
  id: string
  kind: 'text' | 'question' | 'button'
  caption: string
  text: VisualValue<string>
  required?: VisualValue<boolean>
  options?: VisualValue<string>[]
}
export type VisualScreen = { id: string; title?: VisualValue<string>; items: VisualItem[] }
export type VisualChanges = Record<string, string | boolean>

const texts = new Set(['TextHeading', 'TextSubheading', 'TextBody', 'TextCaption', 'RichText'])
const questions = new Set(['TextInput', 'TextArea', 'Dropdown', 'RadioButtonsGroup', 'CheckboxGroup',
  'DatePicker', 'CalendarPicker', 'OptIn', 'PhotoPicker', 'DocumentPicker'])
const captions: Record<string, string> = {
  TextHeading: 'Heading', TextSubheading: 'Subheading', TextBody: 'Description', TextCaption: 'Caption',
  RichText: 'Text', TextInput: 'Text question', TextArea: 'Long answer', Dropdown: 'Dropdown',
  RadioButtonsGroup: 'Single choice', CheckboxGroup: 'Multiple choice', DatePicker: 'Date',
  CalendarPicker: 'Calendar', OptIn: 'Consent', PhotoPicker: 'Photo upload', DocumentPicker: 'Document upload',
}
const literal = (v: unknown): v is string => typeof v === 'string' && !v.includes('${')
const key = (path: Path) => JSON.stringify(path)
const value = <T,>(path: Path, v: T): VisualValue<T> => ({ id: key(path), value: v })

// Only expose visible, literal values. Navigation, IDs, expressions and payloads stay untouched.
export function visualScreens(json: unknown): VisualScreen[] {
  if (!obj(json) || !Array.isArray(json.screens)) return []
  return json.screens.flatMap((screen, index) => {
    if (!obj(screen) || !obj(screen.layout)) return []
    const base: Path = ['screens', index]
    const items: VisualItem[] = []
    function walk(nodes: unknown, path: Path, depth: number) {
      if (!Array.isArray(nodes) || depth > 20) return
      nodes.forEach((node, i) => {
        if (!obj(node)) return
        const p = [...path, i]
        const type = String(node.type)
        const prop = texts.has(type) ? 'text' : 'label'
        const kind = texts.has(type) ? 'text' : questions.has(type) ? 'question' : type === 'Footer' ? 'button' : null
        if (kind && literal(node[prop])) {
          const item: VisualItem = { id: key(p), kind, caption: type === 'Footer' ? 'Button' : captions[type] || type,
            text: value([...p, prop], node[prop]) }
          if (kind === 'question') {
            if (typeof node.required === 'boolean') item.required = value([...p, 'required'], node.required)
            if (Array.isArray(node['data-source'])) {
              item.options = node['data-source'].flatMap((option, n) =>
                obj(option) && literal(option.title) ? [value([...p, 'data-source', n, 'title'], option.title)] : [])
            }
          }
          items.push(item)
        }
        for (const branch of ['children', 'then', 'else']) walk(node[branch], [...p, branch], depth + 1)
      })
    }
    walk(screen.layout.children, [...base, 'layout', 'children'], 0)
    return [{ id: String(index + 1), ...(literal(screen.title) ? { title: value([...base, 'title'], screen.title) } : {}), items }]
  })
}

export function applyVisualChanges(original: unknown, changes: unknown): unknown {
  if (!obj(changes)) throw new Error('Invalid form changes.')
  const allowed = new Map<string, string | boolean>()
  for (const screen of visualScreens(original)) {
    if (screen.title) allowed.set(screen.title.id, screen.title.value)
    for (const item of screen.items) {
      allowed.set(item.text.id, item.text.value)
      if (item.required) allowed.set(item.required.id, item.required.value)
      for (const option of item.options ?? []) allowed.set(option.id, option.value)
    }
  }
  const entries = Object.entries(changes)
  if (entries.length > 1000) throw new Error('Too many form changes.')
  const copy = structuredClone(original)
  for (const [id, next] of entries) {
    const previous = allowed.get(id)
    if (!allowed.has(id) || typeof next !== typeof previous ||
      (typeof next === 'string' && (!next.trim() || next.length > 4096 || next.includes('${'))))
      throw new Error('Invalid form field change.')
    const path = JSON.parse(id) as Path
    let target = copy as Record<string | number, unknown>
    for (const segment of path.slice(0, -1)) target = target[segment] as Record<string | number, unknown>
    target[path[path.length - 1]] = next
  }
  return copy
}
