-- Native WhatsApp Flow forms and completed responses. Chatbot flows are separate.
CREATE TABLE IF NOT EXISTS whatsapp_lead_forms (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  meta_flow_id text NOT NULL CHECK (meta_flow_id ~ '^[0-9]+$'),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT',
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  template_names text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, meta_flow_id)
);

CREATE TABLE IF NOT EXISTS whatsapp_lead_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  message_id text NOT NULL,
  form_key text NOT NULL DEFAULT 'unassigned',
  source_template_name text,
  sender_phone text,
  sender_user_id text,
  sender_name text,
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
  received_at timestamptz NOT NULL,
  UNIQUE (account_id, message_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_leads_account_form_time
  ON whatsapp_lead_submissions(account_id, form_key, received_at DESC, id);

ALTER TABLE whatsapp_lead_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_lead_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lead_forms_read ON whatsapp_lead_forms;
CREATE POLICY lead_forms_read ON whatsapp_lead_forms FOR SELECT TO authenticated
  USING (is_account_member(account_id));
DROP POLICY IF EXISTS lead_forms_admin ON whatsapp_lead_forms;
CREATE POLICY lead_forms_admin ON whatsapp_lead_forms FOR ALL TO authenticated
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));
DROP POLICY IF EXISTS lead_submissions_read ON whatsapp_lead_submissions;
CREATE POLICY lead_submissions_read ON whatsapp_lead_submissions FOR SELECT TO authenticated
  USING (is_account_member(account_id));
DROP POLICY IF EXISTS lead_submissions_assign ON whatsapp_lead_submissions;
CREATE POLICY lead_submissions_assign ON whatsapp_lead_submissions FOR UPDATE TO authenticated
  USING (is_account_member(account_id, 'agent'))
  WITH CHECK (is_account_member(account_id, 'agent'));

REVOKE ALL ON whatsapp_lead_forms, whatsapp_lead_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON whatsapp_lead_forms TO authenticated;
GRANT SELECT ON whatsapp_lead_submissions TO authenticated;
REVOKE UPDATE ON whatsapp_lead_submissions FROM authenticated;
GRANT UPDATE (form_key) ON whatsapp_lead_submissions TO authenticated;
GRANT ALL ON whatsapp_lead_forms, whatsapp_lead_submissions TO service_role;

CREATE OR REPLACE FUNCTION whatsapp_lead_form_counts(target_account uuid)
RETURNS TABLE(form_key text, total bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT s.form_key, count(*) FROM whatsapp_lead_submissions s
  WHERE s.account_id = target_account GROUP BY s.form_key;
$$;
REVOKE ALL ON FUNCTION whatsapp_lead_form_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION whatsapp_lead_form_counts(uuid) TO authenticated, service_role;

-- Protect lead data when redeeming an invitation into another account.
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_lead_forms WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_lead_submissions WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;

ALTER FUNCTION public.redeem_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
