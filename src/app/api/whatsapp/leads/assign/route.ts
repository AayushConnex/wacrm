import { requireRole, toErrorResponse } from '@/lib/auth/account'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body.flowId !== 'string' || !/^\d+$/.test(body.flowId))
      return Response.json({ error: 'Select a form' }, { status: 400 })
    const mapping = Array.isArray(body.templates)
    const { supabase, accountId } = await requireRole(mapping ? 'admin' : 'agent')
    const { data: form, error } = await supabase.from('whatsapp_lead_forms').select('meta_flow_id,template_names')
      .eq('account_id', accountId).eq('meta_flow_id', body.flowId).maybeSingle()
    if (error) throw error
    if (!form) return Response.json({ error: 'Form not found' }, { status: 404 })
    if (mapping) {
      const names: string[] = [...new Set<string>(body.templates)]
      if (names.length > 30 || names.some(n => typeof n !== 'string' || !/^[a-z0-9_]{1,512}$/.test(n)))
        return Response.json({ error: 'Use comma-separated Meta template names' }, { status: 400 })
      const { data: other, error: lookup } = await supabase.from('whatsapp_lead_forms')
        .select('meta_flow_id,template_names').eq('account_id', accountId).neq('meta_flow_id', body.flowId)
        .overlaps('template_names', names)
      if (lookup) throw lookup
      if (other?.length) return Response.json({ error: 'A template is already linked to another form' }, { status: 409 })
      const update = await supabase.from('whatsapp_lead_forms').update({ template_names: names })
        .eq('account_id', accountId).eq('meta_flow_id', body.flowId)
      if (update.error) throw update.error
      // Restore the template grouping when a link is removed, then link
      // past and future responses for the selected templates.
      for (const name of (form.template_names as string[]).filter(n => !names.includes(n))) {
        const restored = await supabase.from('whatsapp_lead_submissions').update({ form_key: 'template:' + name })
          .eq('account_id', accountId).eq('form_key', 'meta:' + body.flowId).eq('source_template_name', name)
        if (restored.error) throw restored.error
      }
      for (const name of names) {
        const moved = await supabase.from('whatsapp_lead_submissions').update({ form_key: 'meta:' + body.flowId })
          .eq('account_id', accountId).eq('source_template_name', name).eq('form_key', 'template:' + name)
        if (moved.error) throw moved.error
      }
    } else {
      if (typeof body.leadId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.leadId))
        return Response.json({ error: 'Invalid lead' }, { status: 400 })
      const update = await supabase.from('whatsapp_lead_submissions').update({ form_key: 'meta:' + body.flowId })
        .eq('account_id', accountId).eq('id', body.leadId).select('id').maybeSingle()
      if (update.error) throw update.error
      if (!update.data) return Response.json({ error: 'Lead not found' }, { status: 404 })
    }
    return Response.json({ ok: true })
  } catch (err) { return toErrorResponse(err) }
}
