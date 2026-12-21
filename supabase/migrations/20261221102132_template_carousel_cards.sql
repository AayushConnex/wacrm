-- Card definitions and account-scoped media references for marketing templates.
ALTER TABLE public.message_templates ADD COLUMN IF NOT EXISTS carousel_cards jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.message_templates'::regclass
      AND conname = 'message_templates_carousel_cards_array'
  ) THEN
    ALTER TABLE public.message_templates ADD CONSTRAINT message_templates_carousel_cards_array
      CHECK (carousel_cards IS NULL OR
        (CASE WHEN jsonb_typeof(carousel_cards) = 'array'
          THEN jsonb_array_length(carousel_cards) BETWEEN 2 AND 10 ELSE FALSE END));
  END IF;
END $$;
