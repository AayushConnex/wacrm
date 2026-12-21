import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { fetchPagesUpTo } from '@/lib/supabase/paged-query'
import { exportRows, type LeadForm, type LeadRow } from '@/lib/whatsapp/leads/export'
import { leadWorkbook } from '@/lib/whatsapp/leads/xlsx'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer')
    const key = new URL(request.url).searchParams.get('form')
    if (key && key.length > 300) return Response.json({ error: 'Invalid form' }, { status: 400 })
    const limit = 20000
    const leads = await fetchPagesUpTo<LeadRow>((from, to) => {
      let query = supabase.from('whatsapp_lead_submissions').select('*').eq('account_id', accountId)
      if (key) query = query.eq('form_key', key)
      return query.order('received_at', { ascending: false }).order('id').range(from, to)
    }, limit + 1)
    if (leads.length > limit)
      return Response.json({ error: 'More than 20,000 leads. Select a specific form to export.' }, { status: 413 })
    const forms = await fetchPagesUpTo<LeadForm>((from, to) => supabase.from('whatsapp_lead_forms')
      .select('meta_flow_id,name,status,fields,template_names').eq('account_id', accountId)
      .order('meta_flow_id').range(from, to), 100000)
    let rows: unknown[][]
    try { rows = exportRows(leads, forms) }
    catch (err) {
      if (err instanceof RangeError) return Response.json({ error: err.message }, { status: 413 })
      throw err
    }
    const workbook = leadWorkbook(rows)
    return new Response(new Uint8Array(workbook), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="whatsapp-leads.xlsx"',
      'Cache-Control': 'private, no-store',
    } })
  } catch (err) { return toErrorResponse(err) }
}
