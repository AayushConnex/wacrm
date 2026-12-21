import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { fetchAllPages } from '@/lib/supabase/paged-query'

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer')
    const url = new URL(request.url)
    if (url.searchParams.get('options') === '1') {
      const forms = await fetchAllPages((from, to) => supabase.from('whatsapp_lead_forms')
        .select('meta_flow_id,name,status').eq('account_id', accountId).eq('status', 'PUBLISHED')
        .order('name').order('meta_flow_id').range(from, to))
      return Response.json({ forms })
    }
    const key = url.searchParams.get('form')
    const page = Number(url.searchParams.get('page') || '0')
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000 || (key && key.length > 300))
      return Response.json({ error: 'Invalid filter' }, { status: 400 })
    const [forms, counts, leads] = await Promise.all([
      fetchAllPages((from, to) => supabase.from('whatsapp_lead_forms').select('*')
        .eq('account_id', accountId).order('meta_flow_id').range(from, to)),
      supabase.rpc('whatsapp_lead_form_counts', { target_account: accountId }),
      (() => {
        let query = supabase.from('whatsapp_lead_submissions').select('*', { count: 'exact' })
          .eq('account_id', accountId)
        if (key) query = query.eq('form_key', key)
        return query.order('received_at', { ascending: false }).order('id')
          .range(page * 25, page * 25 + 24)
      })(),
    ])
    if (counts.error || leads.error) throw new Error('Could not load leads')
    return Response.json({ forms, counts: counts.data ?? [], leads: leads.data ?? [], total: leads.count ?? 0 })
  } catch (err) { return toErrorResponse(err) }
}
