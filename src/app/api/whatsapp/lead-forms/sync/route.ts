import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadWabaCredentials } from '@/lib/whatsapp/template-route-helpers'
import { graphRequest } from '@/lib/whatsapp/leads/forms'

export async function POST() {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const creds = await loadWabaCredentials(supabase, accountId)
    if (!creds.ok) return creds.response
    const rows: { account_id: string; meta_flow_id: string; name: string; status: string; updated_at: string }[] = []
    let cursor: string | undefined
    const seen = new Set<string>()
    do {
      const params = new URLSearchParams({ fields: 'id,name,status', limit: '100' })
      if (cursor) params.set('after', cursor)
      const data = await graphRequest(creds.wabaId + '/flows?' + params, creds.accessToken)
      if (!Array.isArray(data.data)) throw new Error('Invalid Meta response')
      for (const f of data.data) {
        if (typeof f.id === 'string' && /^\d+$/.test(f.id) && typeof f.name === 'string')
          rows.push({ account_id: accountId, meta_flow_id: f.id, name: f.name,
            status: typeof f.status === 'string' ? f.status : 'UNKNOWN', updated_at: new Date().toISOString() })
      }
      const paging = data.paging as { next?: string; cursors?: { after?: string } } | undefined
      cursor = paging?.next ? paging.cursors?.after : undefined
      if (cursor && seen.has(cursor)) throw new Error('Repeated Meta cursor')
      if (cursor) seen.add(cursor)
      if (seen.size > 100) throw new Error('Too many Meta pages')
    } while (cursor)
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await supabase.from('whatsapp_lead_forms')
        .upsert(rows.slice(i, i + 100), { onConflict: 'account_id,meta_flow_id' })
      if (error) throw error
    }
    return Response.json({ synced: rows.length })
  } catch (err) {
    if (err instanceof Error && !['UnauthorizedError', 'ForbiddenError'].includes(err.name))
      return Response.json({ error: err.message }, { status: 502 })
    return toErrorResponse(err)
  }
}
