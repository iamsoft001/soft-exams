-- Track one-off New Year 2027 email delivery per registered account.
CREATE TABLE IF NOT EXISTS public.email_campaign_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sent','failed')),
  resend_email_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (campaign_key, user_id)
);

ALTER TABLE public.email_campaign_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_campaign_deliveries FROM anon, authenticated;
