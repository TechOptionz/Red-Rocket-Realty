-- Record of every website form that was turned into an email: what was sent, who it was for, and whether it went.
-- Written by /api/enquiry with the service role. Optional: the site sends email without this table, but then there
-- is no record of recipients, no copy of an enquiry if the email provider is down, and no per-connection rate limit.

create table if not exists public.enquiries (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  form          text not null check (form in ('property', 'appraisal', 'contact', 'maintenance', 'management')),
  listing       text,                                -- listing slug, property enquiries only
  status        text not null check (status in ('sent', 'failed')),
  error         text,                                -- why it failed
  recipients    text[] not null default '{}',        -- who the email was for
  delivered_to  text[] not null default '{}',        -- where it actually went (the test inbox while MAIL_TEST_INBOX is set)
  test          boolean not null default false,
  provider      text,                                -- resend | sendgrid | smtp
  provider_id   text,                                -- the provider's message id
  reply_to      text,                                -- the visitor's email address
  fields        jsonb not null default '{}',         -- what the visitor entered (photos are not stored)
  ip_hash       text                                 -- salted hash, used only to rate-limit
);

create index if not exists enquiries_created_at_idx on public.enquiries (created_at desc);
create index if not exists enquiries_ip_hash_idx on public.enquiries (ip_hash, created_at desc);

-- Server only: row level security on, no policies, so the anon and authenticated roles can read and write nothing.
alter table public.enquiries enable row level security;
