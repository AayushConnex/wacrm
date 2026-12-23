import { describe, expect, it } from 'vitest'
import { applyVisualChanges, visualScreens } from './visual-editor'

function flow() {
  return { version: '7.0', screens: [
    { id: 'START', title: 'Apply', layout: { type: 'SingleColumnLayout', children: [
      { type: 'TextHeading', text: 'Welcome' },
      { type: 'Form', name: 'application', children: [
        { type: 'TextInput', name: 'full_name', label: 'Full name', required: true },
        { type: 'RadioButtonsGroup', name: 'role', label: 'Role', required: false,
          'data-source': [{ id: 'student', title: 'Student' }, { id: 'other', title: 'Other' }] },
        { type: 'Footer', label: 'Next', 'on-click-action': { name: 'navigate', next: { name: 'END' },
          payload: { name: '${form.full_name}' } } },
      ] },
    ] } },
    { id: 'END', title: 'Done', terminal: true, layout: { type: 'SingleColumnLayout', children: [
      { type: 'TextBody', text: 'Thank you' },
      { type: 'Footer', label: 'Submit', 'on-click-action': { name: 'complete', payload: { name: '${data.name}' } } },
    ] } },
  ] }
}
describe('visual form editor', () => {
  it('shows questions, choice titles and text across multiple screens', () => {
    const screens = visualScreens(flow())
    expect(screens).toHaveLength(2)
    expect(screens[0].items.map(i => i.caption)).toEqual(['Heading', 'Text question', 'Single choice', 'Button'])
    expect(screens[0].items[2].options?.map(o => o.value)).toEqual(['Student', 'Other'])
  })
  it('changes only visible values while retaining IDs, navigation and payloads', () => {
    const original = flow()
    const screen = visualScreens(original)[0]
    const choice = screen.items[2]
    const updated = applyVisualChanges(original, {
      [screen.title!.id]: 'Registration', [choice.text.id]: 'Your role',
      [choice.options![0].id]: 'College student', [choice.required!.id]: true,
    }) as ReturnType<typeof flow>
    expect(updated.screens[0].title).toBe('Registration')
    const serialized = JSON.stringify(updated)
    expect(serialized).toContain('"id":"student","title":"College student"')
    expect(serialized).toContain('"name":"navigate"')
    expect(serialized).toContain('${form.full_name}')
    expect(original).toEqual(flow())
  })
  it('rejects changes to IDs, actions, expressions and invalid values', () => {
    const original = flow()
    const field = visualScreens(original)[0].items[0].text
    for (const changes of [
      { '["screens",0,"id"]': 'OTHER' }, { [field.id]: false },
      { [field.id]: '${data.secret}' }, { [field.id]: '' },
    ]) expect(() => applyVisualChanges(original, changes)).toThrow()
  })
  it('leaves dynamic content and unsupported components untouched', () => {
    const original = { screens: [{ id: 'A', title: '${data.title}', layout: { children: [
      { type: 'TextBody', text: '${data.message}' },
      { type: 'If', then: [{ type: 'TextBody', text: 'Visible' }], else: [{ type: 'TextBody', text: 'Other' }] },
    ] } }] }
    const screen = visualScreens(original)[0]
    expect(screen.title).toBeUndefined()
    expect(screen.items.map(i => i.text.value)).toEqual(['Visible', 'Other'])
    expect(applyVisualChanges(original, {})).toEqual(original)
  })
})
