import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadWabaCredentials } from '@/lib/whatsapp/template-route-helpers'
import { graphRequest } from '@/lib/whatsapp/leads/forms'

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const body = await request.json().catch(() => null)
    const id = body?.id
    if (typeof id !== 'string' || !/^\d+$/.test(id))
      return Response.json({ error: 'Invalid form ID' }, { status: 400 })
    const { data, error } = await supabase.from('whatsapp_lead_forms').select('status')
      .eq('account_id', accountId).eq('meta_flow_id', id).maybeSingle()
    if (error) throw error
    if (!data) return Response.json({ error: 'Form not found' }, { status: 404 })
    if (data.status !== 'DRAFT') return Response.json({ error: 'Only drafts can be published' }, { status: 400 })
    const creds = await loadWabaCredentials(supabase, accountId)
    if (!creds.ok) return creds.response
    await graphRequest(id + '/publish', creds.accessToken, new FormData())
    const saved = await supabase.from('whatsapp_lead_forms').update({ status: 'PUBLISHED', updated_at: new Date().toISOString() })
      .eq('account_id', accountId).eq('meta_flow_id', id)
    if (saved.error) throw saved.error
    return Response.json({ ok: true })
  } catch (err) {
    if (err instanceof Error && !['UnauthorizedError', 'ForbiddenError'].includes(err.name))
      return Response.json({ error: err.message }, { status: 502 })
    return toErrorResponse(err)
  }
}
