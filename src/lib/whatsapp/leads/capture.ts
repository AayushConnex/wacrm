import type { SupabaseClient } from '@supabase/supabase-js'
import { leadFormKey, parseLeadResponse } from './response'

export interface LeadWebhookMessage {
  id: string
  type: string
  timestamp: string
  from?: string
  from_user_id?: string
  interactive?: unknown
  context?: { id?: string }
}

/** Persist before acknowledging Meta. A failed write returns a retryable
 * response; the account/message unique key makes webhook retries safe. */
export async function captureLead(
  db: SupabaseClient,
  accountId: string,
  message: LeadWebhookMessage,
  senderName?: string
): Promise<void> {
  if (message.type !== 'interactive') return
  const parsed = parseLeadResponse(message.interactive)
  if (!parsed) return
  if (!message.id) throw new Error('Missing lead message ID')
  let formKey = leadFormKey(parsed.flowId, null)
  let templateName: string | null = null
  if (!parsed.flowId && message.context?.id) {
    // A template's Meta message ID identifies the form even when Meta omits
    // the Flow ID in the response. Scope the lookup to this account.
    const { data: parent, error } = await db.from('messages')
      .select('template_name, conversations!inner(account_id)')
      .eq('message_id', message.context.id)
      .eq('conversations.account_id', accountId)
      .limit(1).maybeSingle()
    if (error) throw new Error('Could not resolve lead message context')
    if (parent?.template_name) {
      templateName = parent.template_name
      const { data: forms, error: formsError } = await db.from('whatsapp_lead_forms')
        .select('meta_flow_id').eq('account_id', accountId)
        .contains('template_names', [parent.template_name]).limit(2)
      if (formsError) throw new Error('Could not resolve lead form')
      formKey = forms?.length === 1
        ? leadFormKey(forms[0].meta_flow_id, null)
        : leadFormKey(null, parent.template_name)
    }
  }
  const seconds = Number(message.timestamp)
  const date = new Date(seconds * 1000)
  if (!Number.isFinite(seconds) || !Number.isFinite(date.getTime()))
    throw new Error('Invalid lead timestamp')
  const { error } = await db.from('whatsapp_lead_submissions').upsert({
    account_id: accountId, message_id: message.id, form_key: formKey, source_template_name: templateName,
    sender_phone: message.from || null, sender_user_id: message.from_user_id || null,
    sender_name: senderName || null, answers: parsed.answers, received_at: date.toISOString(),
  }, { onConflict: 'account_id,message_id', ignoreDuplicates: true })
  if (error) throw new Error('Could not save lead response')
}
