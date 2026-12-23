import { describe, expect, it } from 'vitest'
import { applyBuilderEdits, builderForms, type BuilderQuestion } from './visual-builder'

function flow() {
  return { version: '7.0', screens: [{ id: 'START', title: 'Apply', layout: {
    type: 'SingleColumnLayout', children: [
      { type: 'TextHeading', text: 'Welcome' },
      { type: 'TextInput', name: 'full_name', label: 'Full name', required: true, 'helper-text': 'Your name' },
      { type: 'Dropdown', name: 'role', label: 'Role', required: false,
        'data-source': [{ id: 'student', title: 'Student' }, { id: 'other', title: 'Other' }] },
      { type: 'Footer', label: 'Submit', 'on-click-action': { name: 'complete',
        payload: { full_name: '${form.full_name}', role: '${form.role}', fixed: 'keep' } } },
    ],
  } }] }
}

describe('visual question builder', () => {
  it('supports modern layouts without a Form wrapper', () => {
    const forms = builderForms(flow())
    expect(forms).toHaveLength(1)
    expect(forms[0].questions.map(q => q.type)).toEqual(['text', 'dropdown'])
    expect(forms[0].questions[1].options[0]).toEqual({ id: 'student', title: 'Student' })
  })
  it('adds, removes, reorders and changes types while keeping payloads and IDs', () => {
    const original = flow()
    const form = builderForms(original)[0]
    const added: BuilderQuestion = { id: 'new_abc', label: 'Email', type: 'email', required: false, options: [] }
    const updated = applyBuilderEdits(original, { [form.id]: [
      { ...form.questions[1], type: 'radio', options: [{ id: 'student', title: 'College' },
        { id: 'other', title: 'Other' }, { id: 'new_choice', title: 'Teacher' }] }, added,
    ] }) as ReturnType<typeof flow>
    const serialized = JSON.stringify(updated)
    expect(serialized).toContain('"type":"RadioButtonsGroup"')
    expect(serialized).toContain('"id":"student","title":"College"')
    expect(serialized).toContain('${form.field_1}')
    expect(serialized).not.toContain('${form.full_name}')
    expect(serialized).toContain('"fixed":"keep"')
    expect(JSON.stringify(original)).toContain('${form.full_name}')
  })
  it('preserves custom attributes and wrapped form bindings', () => {
    const original = { version: '6.3', screens: [{ id: 'A', layout: { type: 'SingleColumnLayout', children: [
      { type: 'Form', name: 'application', children: [
        { type: 'TextInput', name: 'name', label: 'Name', required: true, 'helper-text': 'Your name' },
        { type: 'Footer', label: 'Next', 'on-click-action': { name: 'navigate', next: { name: 'B' },
          payload: { name: '${application.name}' } } },
      ] },
    ] } }] }
    const form = builderForms(original)[0]
    const updated = applyBuilderEdits(original, { [form.id]: [
      { ...form.questions[0], label: 'Your name' },
      { id: 'new_x', label: 'Email', type: 'email', required: true, options: [] },
    ] })
    const serialized = JSON.stringify(updated)
    expect(serialized).toContain('"helper-text":"Your name"')
    expect(serialized).toContain('${application.field_1}')
    expect(serialized).toContain('"name":"navigate"')
  })
  it('rejects unknown paths, invalid choices and duplicate questions', () => {
    const original = flow()
    const form = builderForms(original)[0]
    expect(() => applyBuilderEdits(original, { bogus: [] })).toThrow()
    expect(() => applyBuilderEdits(original, { [form.id]: [form.questions[0], form.questions[0]] })).toThrow()
    expect(() => applyBuilderEdits(original, { [form.id]: [{ ...form.questions[0], type: 'dropdown', options: [] }] })).toThrow()
  })
})
