import { randomUUID } from 'node:crypto'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadWabaCredentials } from '@/lib/whatsapp/template-route-helpers'
import { sendNativeFlow } from '@/lib/whatsapp/meta-api'
import { resolveConversationByPhone } from '@/lib/whatsapp/resolve-conversation'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { applyPendingMessageStatuses } from '@/lib/whatsapp/message-status-sync'

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit('send:' + userId, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)
    const body = await request.json().catch(() => null)
    if (!body || typeof body.flowId !== 'string' || !/^\d+$/.test(body.flowId) ||
      typeof body.phone !== 'string' || !/^\+?[1-9]\d{7,14}$/.test(body.phone.trim()) ||
      typeof body.message !== 'string' || !body.message.trim() || body.message.length > 1024 ||
      typeof body.cta !== 'string' || !body.cta.trim() || body.cta.length > 20)
      return Response.json({ error: 'Enter a valid phone, message and button label (up to 20 characters).' }, { status: 400 })
    const { data: form, error } = await supabase.from('whatsapp_lead_forms').select('status')
      .eq('account_id', accountId).eq('meta_flow_id', body.flowId).maybeSingle()
    if (error) throw error
    if (form?.status !== 'PUBLISHED') return Response.json({ error: 'Select a published form' }, { status: 400 })
    const creds = await loadWabaCredentials(supabase, accountId)
    if (!creds.ok) return creds.response
    const { data: config, error: configError } = await supabase.from('whatsapp_config')
      .select('phone_number_id').eq('account_id', accountId).single()
    if (configError || !config?.phone_number_id)
      return Response.json({ error: 'WhatsApp phone number is not configured' }, { status: 400 })
    const resolved = await resolveConversationByPhone(supabase, accountId, body.phone.trim(), null)
    let sent
    try {
      sent = await sendNativeFlow({
        phoneNumberId: config.phone_number_id, accessToken: creds.accessToken, to: body.phone.trim().replace(/^\+/, ''),
        flowId: body.flowId, token: 'wacrm:' + body.flowId + ':' + randomUUID(),
        body: body.message.trim(), cta: body.cta.trim(),
      })
    } catch (err) {
      return Response.json({ error: 'Meta could not send this form. Free-form forms require an open 24-hour customer service window. ' +
        (err instanceof Error ? err.message : '') }, { status: 502 })
    }
    const saved = await supabase.from('messages').insert({
      conversation_id: resolved.conversationId, sender_type: 'agent', sender_id: userId,
      content_type: 'interactive', content_text: body.message.trim() + ' [Lead form]',
      message_id: sent.messageId, status: 'sent',
    })
    if (saved.error) return Response.json({ error: 'Form was sent, but the inbox record could not be saved. Do not resend automatically.' }, { status: 500 })
    await supabase.from('conversations').update({ last_message_text: body.message.trim() + ' [Lead form]',
      last_message_at: new Date().toISOString() }).eq('account_id', accountId).eq('id', resolved.conversationId)
    await applyPendingMessageStatuses(supabase, accountId, sent.messageId)
    return Response.json({ ok: true })
  } catch (err) { return toErrorResponse(err) }
}
