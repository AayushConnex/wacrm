import { describe, expect, it } from 'vitest'
import { buildFlowJson } from './forms'
import { applyEditableFields, editableFields } from './edit-fields'

const fields = [
  { key: 'full_name', label: 'Full name', type: 'text' as const, required: true },
  { key: 'role', label: 'Role', type: 'choice' as const, required: false, options: ['Student', 'Other'] },
]
function fixture() {
  const json = buildFlowJson(fields)
  const layout = json.screens[0].layout
  const form = layout.children[0] as unknown as { name: string; children: Record<string, unknown>[] }
  form.children[1]['data-source'] = [{ id: 'student_id', title: 'Student' }, { id: 'other_id', title: 'Other' }]
  form.children.unshift({ type: 'TextHeading', text: 'Apply here' })
  return json
}
describe('preserving imported form layouts', () => {
  it('edits simple imported forms while retaining metadata, static text and option IDs', () => {
    const original = fixture()
    expect(editableFields(original)).toEqual(fields)
    const updated = applyEditableFields(original, [
      { ...fields[0], label: 'Your name' },
      { ...fields[1], options: ['Student', 'Other', 'Teacher'] },
      { key: '', label: 'Email', type: 'email', required: true },
    ])
    expect(editableFields(updated)?.map(f => f.label)).toEqual(['Your name', 'Role', 'Email'])
    const serialized = JSON.stringify(updated)
    expect(serialized).toContain('Apply here')
    expect(serialized).toContain('student_id')
    expect(serialized).toContain('form.field_1')
    expect(editableFields(original)).toEqual(fields)
  })
  it('keeps complex completion logic in the JSON editor', () => {
    const json = fixture()
    const form = json.screens[0].layout.children[0] as unknown as { children: Record<string, unknown>[] }
    form.children.push({ type: 'If' })
    expect(editableFields(json)).toBeNull()
  })
})
