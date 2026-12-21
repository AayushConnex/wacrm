import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadWabaCredentials } from '@/lib/whatsapp/template-route-helpers'
import { buildFlowJson, graphRequest, validateForm } from '@/lib/whatsapp/leads/forms'

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const parsed = validateForm(await request.json().catch(() => null))
    if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 })
    const creds = await loadWabaCredentials(supabase, accountId)
    if (!creds.ok) return creds.response
    const body = new FormData()
    body.set('name', parsed.name)
    body.set('categories', JSON.stringify(['LEAD_GENERATION']))
    const created = await graphRequest(creds.wabaId + '/flows', creds.accessToken, body)
    const id = created.id
    if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error('Meta did not return a flow ID')
    // Record the draft before uploading so a failed upload can be found in
    // WhatsApp Manager and the user does not accidentally create duplicates.
    const { error } = await supabase.from('whatsapp_lead_forms').insert({
      account_id: accountId, meta_flow_id: id, name: parsed.name, status: 'DRAFT', fields: parsed.fields,
    })
    if (error) return Response.json({ error: 'Meta draft created but local save failed. Sync forms to recover.', flow_id: id }, { status: 500 })
    const asset = new FormData()
    asset.set('name', 'flow.json')
    asset.set('asset_type', 'FLOW_JSON')
    asset.set('file', new Blob([JSON.stringify(buildFlowJson(parsed.fields))], { type: 'application/json' }), 'flow.json')
    try {
      const result = await graphRequest(id + '/assets', creds.accessToken, asset)
      if (Array.isArray(result.validation_errors) && result.validation_errors.length)
        return Response.json({ error: 'Meta rejected the form JSON. Edit the draft in WhatsApp Manager.', flow_id: id }, { status: 422 })
    } catch (err) {
      return Response.json({ error: 'Draft created, but upload failed. Edit it in WhatsApp Manager. ' +
        (err instanceof Error ? err.message : ''), flow_id: id }, { status: 502 })
    }
    return Response.json({ id }, { status: 201 })
  } catch (err) {
    if (err instanceof Error && !['UnauthorizedError', 'ForbiddenError'].includes(err.name))
      return Response.json({ error: err.message }, { status: 502 })
    return toErrorResponse(err)
  }
}
