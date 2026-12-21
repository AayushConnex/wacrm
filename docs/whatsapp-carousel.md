# WhatsApp carousel templates

## Setup

1. Apply the Supabase migration `070_template_carousel_cards.sql` before deploying this version.
2. Set `META_APP_ID` in the server environment and redeploy. Use the numeric Meta app ID associated with the WhatsApp integration. The existing WhatsApp configuration must include a WABA ID and an access token with the required permissions.
3. Open Settings → Templates → New Template, select Marketing and enable **Use carousel cards**.

## Create and send

Choose Image or Video for the whole carousel. Add 2–10 cards, upload a file or enter an HTTPS media URL for each, and fill in each card's text. Choose a shared button layout and enter labels and website URLs where applicable. Card text and website URLs are static in this version. Quick replies and website buttons are supported.

Submit for Meta review. After approval, select the template in the existing broadcast or template-send flow. WACRM resolves account media links when sending. Meta may reject a template based on its review or account eligibility.

Imported carousels need sendable media URLs in WACRM. For supported imported templates, edit the template and supply each card's media before resubmitting. Dynamic card text and dynamic website URLs are not imported by this version.
