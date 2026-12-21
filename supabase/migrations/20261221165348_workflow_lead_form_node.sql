-- Allow published WhatsApp lead forms to be sent from visual flows.
ALTER TABLE public.flow_nodes DROP CONSTRAINT IF EXISTS flow_nodes_node_type_check;
ALTER TABLE public.flow_nodes ADD CONSTRAINT flow_nodes_node_type_check CHECK (node_type IN (
  'start', 'send_buttons', 'send_list', 'send_message', 'send_media', 'send_lead_form',
  'collect_input', 'condition', 'set_tag', 'handoff', 'http_fetch', 'end'
));
