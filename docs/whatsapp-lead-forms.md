# WhatsApp lead forms

Open **Lead Forms** in the dashboard. Administrators can sync native WhatsApp Flows from the connected WhatsApp Business Account, create a draft with text, email, phone, number or choice questions, and publish it to Meta. Publishing is subject to Meta's validation and account eligibility.

A published form can be sent from Lead Forms to a WhatsApp number during the customer service window. For business-initiated messages outside that window, create and use an approved Meta message template with a Flow button. Use **Link templates** to associate the exact template name with a form. Link templates before sending where possible. When the webhook contains no Flow ID and the original sent template cannot be found in WACRM, the response appears as Unassigned and can be assigned from its details.

Completed native form responses arrive through the existing signed WhatsApp messages webhook. The application stores the response before acknowledging Meta, and deduplicates by account and message ID. The dashboard supports filtering and Excel export. Export is limited to 20,000 rows and 1,000 distinct answer columns per download.

## Setup

- Apply the Supabase migration before deploying the application.
- Configure the existing WhatsApp Business Account, system user token and phone number in WACRM.
- Subscribe the Meta app to the WhatsApp `messages` webhook field and configure the app secret used for signature verification.
- Sync forms from Meta as an admin. Existing forms built in WhatsApp Manager can be used without recreating them.
- Submit a real test form from a consenting test contact and verify it appears in Lead Forms and the Excel download.

The feature handles WhatsApp Flow submissions. Facebook and Instagram Instant Forms (Lead Ads) use a separate `leadgen` webhook and are not included.
