import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { VisualChanges, VisualScreen, VisualValue } from '@/lib/whatsapp/leads/visual-editor'
import { builderTypes, choiceType, type BuilderEdits, type BuilderForm, type BuilderQuestion, type BuilderType } from '@/lib/whatsapp/leads/visual-builder'

type Props = {
  screens: VisualScreen[]
  changes: VisualChanges
  builders: BuilderForm[]
  edits: BuilderEdits
  onChange: (id: string, value: string | boolean) => void
  onQuestions: (id: string, questions: BuilderQuestion[]) => void
}

const typeNames: Record<BuilderType, string> = {
  text: 'Short text', email: 'Email', phone: 'Phone number', number: 'Number', long_text: 'Long text',
  dropdown: 'Dropdown choice', radio: 'Single choice', checkbox: 'Multiple choice', date: 'Date',
}
const newId = () => 'new_' + crypto.randomUUID()
const newOptions = () => [{ id: newId(), title: 'Option 1' }, { id: newId(), title: 'Option 2' }]
const newQuestion = (): BuilderQuestion => ({ id: newId(), label: '', type: 'text', required: true, options: [] })

function QuestionsEditor({ questions, onChange }: {
  questions: BuilderQuestion[]
  onChange: (questions: BuilderQuestion[]) => void
}) {
  const update = (index: number, patch: Partial<BuilderQuestion>) =>
    onChange(questions.map((q, i) => i === index ? { ...q, ...patch } : q))
  function move(index: number, offset: number) {
    const next = [...questions]
    ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
    onChange(next)
  }
  return <div className="space-y-3">
    {questions.map((q, index) => <div key={q.id} className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Question {index + 1}</span>
        <div className="flex gap-1">
          <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => move(index, -1)}>Up</Button>
          <Button type="button" size="sm" variant="outline" disabled={index === questions.length - 1} onClick={() => move(index, 1)}>Down</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(questions.filter((_, i) => i !== index))}>Remove</Button>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm">Question label
        <Input value={q.label} maxLength={80} onChange={e => update(index, { label: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">Answer type
        <select className="rounded-md border bg-background px-3 py-2" value={q.type} onChange={e => {
          const type = e.target.value as BuilderType
          update(index, { type, options: choiceType(type) && q.options.length < 2 ? newOptions() : q.options })
        }}>{builderTypes.map(t => <option key={t} value={t}>{typeNames[t]}</option>)}</select>
      </label>
      {choiceType(q.type) && <div className="space-y-2">
        {q.options.map((option, n) => <div key={option.id} className="flex items-end gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm">Option {n + 1}
            <Input value={option.title} maxLength={80} onChange={e => update(index, {
              options: q.options.map((o, i) => i === n ? { ...o, title: e.target.value } : o),
            })} />
          </label>
          <Button type="button" size="sm" variant="ghost" disabled={q.options.length <= 2}
            onClick={() => update(index, { options: q.options.filter((_, i) => i !== n) })}>Remove</Button>
        </div>)}
        <Button type="button" size="sm" variant="outline" disabled={q.options.length >= 100}
          onClick={() => update(index, { options: [...q.options, { id: newId(), title: '' }] })}>Add option</Button>
      </div>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={q.required} onChange={e => update(index, { required: e.target.checked })} />Required
      </label>
    </div>)}
    <Button type="button" variant="outline" disabled={questions.length >= 50}
      onClick={() => onChange([...questions, newQuestion()])}>Add question</Button>
  </div>
}

export function VisualFormEditor({ screens, changes, builders, edits, onChange, onQuestions }: Props) {
  const text = (v: VisualValue<string>) => typeof changes[v.id] === 'string' ? changes[v.id] as string : v.value
  const checked = (v: VisualValue<boolean>) => typeof changes[v.id] === 'boolean' ? changes[v.id] as boolean : v.value
  const builderIds = new Set(builders.flatMap(f => f.questions.map(q => q.id)))
  const renderItem = (item: VisualScreen['items'][number]) => <div key={item.id} className="space-y-2 rounded-md border p-3">
    <label className="flex flex-col gap-1 text-sm font-medium">{item.caption}
      {item.kind === 'text' ? <textarea className="min-h-20 rounded-md border bg-background p-2 font-normal"
        value={text(item.text)} maxLength={4096} onChange={e => onChange(item.text.id, e.target.value)} />
        : <Input value={text(item.text)} maxLength={80} onChange={e => onChange(item.text.id, e.target.value)} />}
    </label>
    {item.required && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked(item.required)} onChange={e => onChange(item.required!.id, e.target.checked)} />Required
    </label>}
    {item.options?.map((option, n) => <label key={option.id} className="flex flex-col gap-1 text-sm">Option {n + 1}
      <Input value={text(option)} maxLength={80} onChange={e => onChange(option.id, e.target.value)} />
    </label>)}
  </div>
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">Edit questions and content screen by screen. Changes to questions can affect later screens, so review the draft in Meta before publishing.</p>
    {screens.map((screen, index) => <details key={screen.id} open={index === 0} className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">Screen {index + 1}{screen.title ? ' · ' + text(screen.title) : ''}</summary>
      <div className="mt-3 space-y-3">
        {screen.title && <label className="flex flex-col gap-1 text-sm">Screen title
          <Input value={text(screen.title)} maxLength={80} onChange={e => onChange(screen.title!.id, e.target.value)} />
        </label>}
        {screen.items.filter(item => item.kind !== 'button' && !builderIds.has(item.id)).map(renderItem)}
        {builders.filter(f => f.screen === index).map(form => <QuestionsEditor key={form.id}
          questions={edits[form.id] ?? form.questions} onChange={questions => onQuestions(form.id, questions)} />)}
        {screen.items.filter(item => item.kind === 'button').map(renderItem)}
      </div>
    </details>)}
  </div>
}
