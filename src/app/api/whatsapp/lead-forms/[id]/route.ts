import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadWabaCredentials } from '@/lib/whatsapp/template-route-helpers'
import { graphRequest, validateForm } from '@/lib/whatsapp/leads/forms'
import { fieldsFromFlow, flowRevision, readFlowJson, uploadFlowJson, validFlowJson } from '@/lib/whatsapp/leads/edit'
import { applyEditableFields, editableFields } from '@/lib/whatsapp/leads/edit-fields'
import { applyVisualChanges, visualScreens } from '@/lib/whatsapp/leads/visual-editor'
import { applyBuilderEdits, builderForms } from '@/lib/whatsapp/leads/visual-builder'

type Context = { params: Promise<{ id: string }> }

async function access(context: Context) {
  const { id } = await context.params
  if (!/^\d+$/.test(id)) return { ok: false, response: Response.json({ error: 'Invalid form ID' }, { status: 400 }) } as const
  const { supabase, accountId } = await requireRole('admin')
  const { data, error } = await supabase.from('whatsapp_lead_forms').select('meta_flow_id,name,status')
    .eq('account_id', accountId).eq('meta_flow_id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return { ok: false, response: Response.json({ error: 'Form not found' }, { status: 404 }) } as const
  const creds = await loadWabaCredentials(supabase, accountId)
  if (!creds.ok) return { ok: false, response: creds.response } as const
  // Check Meta's current status, since the local copy may be stale.
  const remote = await graphRequest(id + '?fields=id,name,status,categories', creds.accessToken)
  return { ok: true, id, supabase, accountId, creds, remote } as const
}

function failure(err: unknown) {
  if (err instanceof Error && ['UnauthorizedError', 'ForbiddenError'].includes(err.name)) return toErrorResponse(err)
  return Response.json({ error: err instanceof Error ? err.message : 'Could not edit form' }, { status: 502 })
}

export async function GET(_request: Request, context: Context) {
  try {
    const ctx = await access(context)
    if (!ctx.ok) return ctx.response
    if (!['DRAFT', 'PUBLISHED'].includes(String(ctx.remote.status)))
      return Response.json({ error: 'Only draft and published forms can be edited.' }, { status: 400 })
    const json = await readFlowJson(ctx.id, ctx.creds.accessToken)
    return Response.json({ name: ctx.remote.name, status: ctx.remote.status, fields: editableFields(json),
      visual: visualScreens(json), builders: builderForms(json), revision: flowRevision(json) })
  } catch (err) { return failure(err) }
}

export async function POST(request: Request, context: Context) {
  try {
    const ctx = await access(context)
    if (!ctx.ok) return ctx.response
    const status = String(ctx.remote.status)
    if (!['DRAFT', 'PUBLISHED'].includes(status))
      return Response.json({ error: 'Only draft and published forms can be edited.' }, { status: 400 })
    const body = await request.json().catch(() => null)
    if (!body || typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 80)
      return Response.json({ error: 'Enter a form name (up to 80 characters).' }, { status: 400 })
    const name = body.name.trim()
    let json: Record<string, unknown>
    let fields
    if (body.builders !== undefined) {
      const original = await readFlowJson(ctx.id, ctx.creds.accessToken)
      if (body.revision !== flowRevision(original))
        return Response.json({ error: 'This form changed while you were editing. Reopen it and try again.' }, { status: 409 })
      try {
        const updated = applyBuilderEdits(applyVisualChanges(original, body.changes ?? {}), body.builders)
        if (!validFlowJson(updated)) throw new Error('Invalid form definition.')
        json = updated
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : 'Invalid form changes.' }, { status: 400 })
      }
      fields = editableFields(json) ?? []
    } else if (body.changes !== undefined) {
      const original = await readFlowJson(ctx.id, ctx.creds.accessToken)
      try {
        const updated = applyVisualChanges(original, body.changes)
        if (!validFlowJson(updated)) throw new Error('Invalid form definition.')
        json = updated
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : 'Invalid form changes.' }, { status: 400 })
      }
      fields = editableFields(json) ?? []
    } else if (body.json !== undefined) {
      if (!validFlowJson(body.json)) return Response.json({ error: 'Invalid flow JSON.' }, { status: 400 })
      json = body.json
      fields = fieldsFromFlow(json) ?? []
    } else {
      const parsed = validateForm({ name, fields: body.fields })
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 })
      const original = await readFlowJson(ctx.id, ctx.creds.accessToken)
      if (!editableFields(original)) return Response.json({ error: 'This form has changed. Reopen the editor and try again.' }, { status: 400 })
      fields = parsed.fields.map((f, i) => ({ ...f, key: typeof body.fields[i]?.key === 'string' ? body.fields[i].key : '' }))
      const updated = applyEditableFields(original, fields)
      if (!validFlowJson(updated)) return Response.json({ error: 'Invalid form definition.' }, { status: 400 })
      json = updated
      fields = editableFields(json) ?? parsed.fields
    }

    let target = ctx.id
    if (status === 'PUBLISHED') {
      const clone = new FormData()
      clone.set('name', name)
      clone.set('categories', JSON.stringify(Array.isArray(ctx.remote.categories) && ctx.remote.categories.length
        ? ctx.remote.categories : ['LEAD_GENERATION']))
      clone.set('clone_flow_id', ctx.id)
      const created = await graphRequest(ctx.creds.wabaId + '/flows', ctx.creds.accessToken, clone)
      if (typeof created.id !== 'string' || !/^\d+$/.test(created.id)) throw new Error('Meta did not return a draft ID.')
      target = created.id
      const saved = await ctx.supabase.from('whatsapp_lead_forms').insert({
        account_id: ctx.accountId, meta_flow_id: target, name, status: 'DRAFT', fields,
      })
      if (saved.error) return Response.json({ error: 'Draft created in Meta but local save failed. Sync forms to recover.', flow_id: target }, { status: 502 })
    }

    try {
      await uploadFlowJson(target, ctx.creds.accessToken, json)
      if (status === 'DRAFT' && name !== ctx.remote.name) {
        const metadata = new FormData()
        metadata.set('name', name)
        await graphRequest(target, ctx.creds.accessToken, metadata)
      }
    } catch (err) {
      return Response.json({ error: (err instanceof Error ? err.message : 'Could not update form') +
        (status === 'PUBLISHED' ? ' A draft copy was created; check it before retrying.' : ' Check the draft in Meta before retrying.'),
        flow_id: target }, { status: 502 })
    }
    const saved = await ctx.supabase.from('whatsapp_lead_forms').update({
      name, status: 'DRAFT', fields, updated_at: new Date().toISOString(),
    }).eq('account_id', ctx.accountId).eq('meta_flow_id', target)
    if (saved.error) return Response.json({ error: 'Meta saved the draft but local save failed. Sync forms to recover.', flow_id: target }, { status: 502 })
    return Response.json({ id: target, cloned: status === 'PUBLISHED' })
  } catch (err) { return failure(err) }
}
