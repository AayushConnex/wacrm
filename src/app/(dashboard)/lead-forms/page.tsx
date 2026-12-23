'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, FileText, Plus, RefreshCw, Send, ChevronLeft, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { useCan } from '@/hooks/use-can'
import type { LeadForm, LeadRow } from '@/lib/whatsapp/leads/export'
import type { LeadField } from '@/lib/whatsapp/leads/forms'
import { displayAnswer } from '@/lib/whatsapp/leads/response'
import type { VisualChanges, VisualScreen } from '@/lib/whatsapp/leads/visual-editor'
import type { BuilderEdits, BuilderForm } from '@/lib/whatsapp/leads/visual-builder'
import { VisualFormEditor } from './visual-form-editor'

type Data = { forms: LeadForm[]; leads: LeadRow[]; total: number; counts: { form_key: string; total: number }[] }
type Modal = 'create' | 'edit' | 'send' | 'mapping' | 'detail' | null
const blank: Data = { forms: [], leads: [], total: 0, counts: [] }
const field = (label = '', type: LeadField['type'] = 'text'): LeadField => ({ key: '', label, type, required: true })
const selectClass = 'rounded-md border border-border bg-background px-3 py-2 text-sm'
const labelClass = 'flex flex-col gap-1.5 text-sm font-medium'

async function post(path: string, data: unknown = {}) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  const json = await res.json()
  if (!res.ok) throw new Error((json.error || 'Request failed') + (json.flow_id ? ' (Flow ID ' + json.flow_id + ')' : ''))
  return json
}

export default function LeadFormsPage() {
  const admin = useCan('edit-settings')
  const agent = useCan('send-messages')
  const [data, setData] = useState<Data>(blank)
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [selected, setSelected] = useState<LeadForm | null>(null)
  const [lead, setLead] = useState<LeadRow | null>(null)
  const [name, setName] = useState('')
  const [fields, setFields] = useState<LeadField[]>([field('Full name'), field('Email', 'email'), field('Mobile number', 'phone')])
  const [editStatus, setEditStatus] = useState('')
  const [screens, setScreens] = useState<VisualScreen[]>([])
  const [changes, setChanges] = useState<VisualChanges>({})
  const [builders, setBuilders] = useState<BuilderForm[]>([])
  const [builderEdits, setBuilderEdits] = useState<BuilderEdits>({})
  const [formRevision, setFormRevision] = useState('')
  const [templates, setTemplates] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('Please complete this form.')
  const [cta, setCta] = useState('Open form')
  const [assignId, setAssignId] = useState('')
  const reload = useCallback(() => setRevision(n => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    const params = new URLSearchParams({ page: String(page) })
    if (filter) params.set('form', filter)
    fetch('/api/whatsapp/lead-forms?' + params, { signal: controller.signal })
      .then(async res => {
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Could not load leads')
        return json as Data
      }).then(setData).catch(err => { if (!controller.signal.aborted) setError(err.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filter, page, revision])

  const formNames = useMemo(() => new Map(data.forms.map(f => ['meta:' + f.meta_flow_id, f.name])), [data.forms])
  function formName(key: string) {
    return formNames.get(key) || (key === 'unassigned' ? 'Unassigned' :
      key.startsWith('template:') ? 'Template: ' + key.slice(9) :
      key.startsWith('meta:') ? 'Flow ' + key.slice(5) : key)
  }
  const filters = [...new Set([...data.forms.map(f => 'meta:' + f.meta_flow_id), ...data.counts.map(c => c.form_key)])]
  const count = (key: string) => Number(data.counts.find(c => c.form_key === key)?.total || 0)
  async function action(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try { await fn() } catch (err) { toast.error(err instanceof Error ? err.message : 'Request failed') }
    finally { setBusy(false) }
  }
  function openCreate() {
    setName(''); setFields([field('Full name'), field('Email', 'email'), field('Mobile number', 'phone')]); setModal('create')
  }
  async function openEdit(form: LeadForm) {
    const res = await fetch('/api/whatsapp/lead-forms/' + form.meta_flow_id, { cache: 'no-store' })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || 'Could not load form')
    setSelected(form)
    setEditStatus(json.status)
    setName(json.status === 'PUBLISHED' ? (String(json.name).slice(0, 75) + ' copy') : String(json.name))
    setScreens(Array.isArray(json.visual) ? json.visual : [])
    setBuilders(Array.isArray(json.builders) ? json.builders : [])
    setBuilderEdits({})
    setFormRevision(String(json.revision))
    setChanges({})
    setFields(Array.isArray(json.fields) ? json.fields : [])
    setModal('edit')
  }
  async function saveEdit() {
    if (!selected) return
    const result = await post('/api/whatsapp/lead-forms/' + selected.meta_flow_id,
      { name, changes, builders: builderEdits, revision: formRevision })
    toast.success(result.cloned ? 'Editable draft copy created' : 'Draft saved')
    setModal(null); reload()
  }
  function updateField(i: number, patch: Partial<LeadField>) {
    setFields(old => old.map((f, index) => index === i ? { ...f, ...patch } : f))
  }
  function download() {
    window.location.href = '/api/whatsapp/leads/export' + (filter ? '?' + new URLSearchParams({ form: filter }) : '')
  }

  return <div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Lead Forms</h2>
        <p className="mt-1 text-sm text-muted-foreground">Create WhatsApp forms and review submissions by form.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {admin && <Button variant="outline" disabled={busy} onClick={() => action(async () => {
          const res = await post('/api/whatsapp/lead-forms/sync'); toast.success('Synced ' + res.synced + ' forms'); reload()
        })}><RefreshCw className="mr-2 size-4" />Sync from Meta</Button>}
        {admin && <Button onClick={openCreate}><Plus className="mr-2 size-4" />Create form</Button>}
      </div>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error} <button className="underline" onClick={reload}>Retry</button></div>}
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">WhatsApp forms</h3>
      {!loading && !data.forms.length && <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
        No forms synced yet. An admin can sync existing WhatsApp forms from Meta or create a new one.
      </div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.forms.map(f => <article key={f.meta_flow_id} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><div className="flex items-center gap-2 font-medium"><FileText className="size-4 shrink-0" />{f.name}</div>
              <p className="text-xs text-muted-foreground">Flow ID {f.meta_flow_id}</p></div>
            <span className="rounded-full border px-2 py-0.5 text-xs">{f.status}</span>
          </div>
          <p className="text-sm text-muted-foreground">{count('meta:' + f.meta_flow_id)} submissions</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { setFilter('meta:' + f.meta_flow_id); setPage(0) }}>View leads</Button>
            {admin && ['DRAFT', 'PUBLISHED'].includes(f.status) && <Button size="sm" variant="outline" disabled={busy}
              onClick={() => action(() => openEdit(f))}>Edit</Button>}
            {admin && <Button size="sm" variant="outline" onClick={() => {
              setSelected(f); setTemplates((f.template_names || []).join(', ')); setModal('mapping')
            }}>Link templates</Button>}
            {admin && f.status === 'DRAFT' && <Button size="sm" disabled={busy} onClick={() => action(async () => {
              await post('/api/whatsapp/lead-forms/publish', { id: f.meta_flow_id }); toast.success('Form published'); reload()
            })}>Publish</Button>}
            {agent && f.status === 'PUBLISHED' && <Button size="sm" variant="outline" onClick={() => {
              setSelected(f); setPhone(''); setMessage('Please complete this form.'); setCta('Open form'); setModal('send')
            }}><Send className="mr-1 size-3" />Send</Button>}
          </div>
        </article>)}
      </div>
    </section>
    <section className="space-y-3 rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-lg font-semibold">Lead submissions</h3>
          <p className="text-sm text-muted-foreground">{data.total} submissions in this view</p></div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filter by form" className={selectClass} value={filter} onChange={e => { setFilter(e.target.value); setPage(0) }}>
            <option value="">All forms</option>
            {filters.map(k => <option key={k} value={k}>{formName(k)} ({count(k)})</option>)}
          </select>
          <Button variant="outline" disabled={loading || !data.total} onClick={download}><Download className="mr-2 size-4" />Export Excel</Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground"><tr>
            <th className="p-2">Form</th><th className="p-2">Contact</th><th className="p-2">Received</th><th className="p-2">Answers</th><th className="p-2"></th>
          </tr></thead>
          <tbody>{data.leads.map(l => <tr key={l.id} className="border-b last:border-0">
            <td className="p-2">{formName(l.form_key)}</td>
            <td className="p-2"><div>{l.sender_name || 'WhatsApp contact'}</div>
              <div className="text-xs text-muted-foreground">{l.sender_phone || l.sender_user_id || '—'}</div></td>
            <td className="whitespace-nowrap p-2">{new Date(l.received_at).toLocaleString()}</td>
            <td className="p-2"><div className="max-w-52 truncate text-muted-foreground">{Object.values(l.answers).map(displayAnswer).join(' · ')}</div></td>
            <td className="p-2"><Button size="sm" variant="outline" onClick={() => { setLead(l); setAssignId(''); setModal('detail') }}>Details</Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {loading ? <p className="py-3 text-sm text-muted-foreground">Loading…</p> :
        !data.leads.length && <p className="py-4 text-sm text-muted-foreground">No submissions yet. Completed WhatsApp forms appear here automatically.</p>}
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}><ChevronLeft className="size-4" />Previous</Button>
        <span className="text-sm">{page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 25 >= data.total || loading} onClick={() => setPage(p => p + 1)}>Next<ChevronRight className="size-4" /></Button>
      </div>
    </section>

    <Dialog open={modal !== null} onOpenChange={open => { if (!open && !busy) setModal(null) }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {(modal === 'create' || modal === 'edit') && <>
          <DialogHeader><DialogTitle>{modal === 'edit' ? 'Edit WhatsApp lead form' : 'Create WhatsApp lead form'}</DialogTitle>
            <DialogDescription>{modal === 'edit' && editStatus === 'PUBLISHED'
              ? 'Saving creates a new draft copy. The published form and its existing links stay unchanged. Publish the copy and update its links when ready.'
              : modal === 'edit' ? 'Update the questions and content below.'
              : 'Build a form with text, contact details and choices. Changes are saved as a draft in Meta.'}</DialogDescription></DialogHeader>
          <label className={labelClass}>Form name<Input value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="Creator registration" /></label>
          {modal === 'edit' ? <VisualFormEditor screens={screens} changes={changes} builders={builders} edits={builderEdits}
            onQuestions={(id, questions) => setBuilderEdits(old => ({ ...old, [id]: questions }))}
            onChange={(id, value) => setChanges(old => ({ ...old, [id]: value }))} /> : <>
          <div className="space-y-3">{fields.map((f, i) => <div key={i} className="space-y-2 rounded-md border p-3">
            <div className="flex justify-between"><span className="text-sm font-medium">Question {i + 1}</span>
              <button className="text-xs text-destructive" disabled={fields.length === 1} onClick={() => setFields(old => old.filter((_, n) => n !== i))}>Remove</button></div>
            <Input aria-label={'Question ' + (i + 1) + ' label'} placeholder="Question label (max 20)" maxLength={20} value={f.label} onChange={e => updateField(i, { label: e.target.value })} />
            <select className={selectClass} aria-label="Question type" value={f.type} onChange={e => updateField(i, { type: e.target.value as LeadField['type'] })}>
              <option value="text">Short text</option><option value="email">Email</option><option value="phone">Phone</option><option value="number">Number</option><option value="choice">Dropdown choice</option>
            </select>
            {f.type === 'choice' && <Input placeholder="Options separated by commas" value={(f.options || []).join(',')} onChange={e => updateField(i, { options: e.target.value.split(',') })} />}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={e => updateField(i, { required: e.target.checked })} />Required</label>
          </div>)}</div>
          <Button variant="outline" disabled={fields.length >= 10} onClick={() => setFields(old => [...old, field()])}>Add question</Button>
          </>}
          <DialogFooter><Button disabled={busy || !name.trim() || (modal === 'create' && fields.some(f => !f.label.trim())) ||
            (modal === 'edit' && (Object.values(changes).some(v => typeof v === 'string' && !v.trim()) ||
              Object.values(builderEdits).some(qs => qs.some(q => !q.label.trim() ||
                (['dropdown', 'radio', 'checkbox'].includes(q.type) && q.options.some(o => !o.title.trim()))))))} onClick={() => action(async () => {
            if (modal === 'edit') await saveEdit()
            else {
              await post('/api/whatsapp/lead-forms/create', { name, fields }); toast.success('Draft created'); setModal(null); reload()
            }
          })}>{modal === 'edit' ? (editStatus === 'PUBLISHED' ? 'Save draft copy' : 'Save draft') : 'Create draft'}</Button></DialogFooter>
        </>}
        {modal === 'mapping' && selected && <>
          <DialogHeader><DialogTitle>Link templates to {selected.name}</DialogTitle><DialogDescription>Enter the exact Meta message template names that open this form, separated by commas. Existing unmatched responses for those templates will be linked.</DialogDescription></DialogHeader>
          <Input value={templates} onChange={e => setTemplates(e.target.value)} placeholder="welcome_form, creator_signup" />
          <DialogFooter><Button disabled={busy} onClick={() => action(async () => {
            await post('/api/whatsapp/leads/assign', { flowId: selected.meta_flow_id, templates: templates.split(',').map(s => s.trim()).filter(Boolean) })
            toast.success('Template links saved'); setModal(null); reload()
          })}>Save links</Button></DialogFooter>
        </>}
        {modal === 'send' && selected && <>
          <DialogHeader><DialogTitle>Send {selected.name}</DialogTitle><DialogDescription>Free-form forms can be sent within the 24-hour customer service window. For other messages, use an approved Meta template.</DialogDescription></DialogHeader>
          <label className={labelClass}>WhatsApp number with country code<Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+919876543210" /></label>
          <label className={labelClass}>Message<Input value={message} maxLength={1024} onChange={e => setMessage(e.target.value)} /></label>
          <label className={labelClass}>Button label<Input value={cta} maxLength={20} onChange={e => setCta(e.target.value)} /></label>
          <DialogFooter><Button disabled={busy || !phone || !message || !cta} onClick={() => action(async () => {
            await post('/api/whatsapp/lead-forms/send', { flowId: selected.meta_flow_id, phone, message, cta })
            toast.success('Form sent'); setModal(null)
          })}>Send form</Button></DialogFooter>
        </>}
        {modal === 'detail' && lead && <>
          <DialogHeader><DialogTitle>Lead details</DialogTitle><DialogDescription>{formName(lead.form_key)} · {new Date(lead.received_at).toLocaleString()}</DialogDescription></DialogHeader>
          <div className="space-y-3"><div><div className="text-xs text-muted-foreground">WhatsApp contact</div>{lead.sender_name || 'Unknown'} · {lead.sender_phone || lead.sender_user_id || '—'}</div>
            {Object.entries(lead.answers).map(([key, value]) => {
              const f = data.forms.find(f => 'meta:' + f.meta_flow_id === lead.form_key)?.fields?.find(f => f.key === key)
              const shown = f?.type === 'choice' && f.options && /^\d+$/.test(String(value)) ? f.options[Number(value)] ?? value : value
              return <div key={key} className="border-t pt-2"><div className="text-xs text-muted-foreground">{f?.label || key}</div><div className="break-words text-sm">{displayAnswer(shown) || '—'}</div></div>
            })}
          </div>
          {agent && <><label className={labelClass}>Assign to form<select className={selectClass} value={assignId} onChange={e => setAssignId(e.target.value)}>
            <option value="">Select form</option>{data.forms.map(f => <option key={f.meta_flow_id} value={f.meta_flow_id}>{f.name}</option>)}
          </select></label><DialogFooter><Button disabled={busy || !assignId} onClick={() => action(async () => {
            await post('/api/whatsapp/leads/assign', { flowId: assignId, leadId: lead.id }); toast.success('Lead assigned'); setModal(null); reload()
          })}>Assign lead</Button></DialogFooter></>}
        </>}
      </DialogContent>
    </Dialog>
  </div>
}
