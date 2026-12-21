import type { SupabaseClient } from '@supabase/supabase-js'
import type { TemplatePayload } from './template-validators'

/** Verify every selected form belongs to this account before contacting Meta. */
export async function validateTemplateLeadForms(
  db: SupabaseClient, accountId: string, payload: TemplatePayload,
): Promise<void> {
  const ids = new Set<string>()
  for (const button of payload.buttons ?? [])
    if (button.type === 'FLOW') ids.add(button.flow_id)
  for (const card of payload.carousel_cards ?? [])
    for (const button of card.buttons)
      if (button.type === 'QUICK_REPLY' && button.lead_form_id !== undefined) ids.add(button.lead_form_id)
  if (!ids.size) return
  if ([...ids].some((id) => !/^\d+$/.test(id))) throw new Error('Select a published lead form.')
  const { data, error } = await db.from('whatsapp_lead_forms').select('meta_flow_id')
    .eq('account_id', accountId).eq('status', 'PUBLISHED').in('meta_flow_id', [...ids])
  if (error || new Set((data ?? []).map((row) => row.meta_flow_id)).size !== ids.size)
    throw new Error('Select published lead forms from this account.')
}
