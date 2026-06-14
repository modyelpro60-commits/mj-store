-- ─── Support Tickets System ───────────────────────────────────────────────────
-- Separate from order chat. Handles: technical, refund, payment,
-- account, and general support requests.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. support_tickets ────────────────────────────────────────────────────────
create table if not exists public.support_tickets (
  id          bigint      primary key generated always as identity,
  ticket_ref  text        not null unique default upper('TKT-' || substr(gen_random_uuid()::text, 1, 8)),
  user_id     uuid        not null references auth.users(id) on delete cascade,
  category    text        not null check (category in ('technical','refund','payment','account','general')),
  priority    text        not null default 'medium' check (priority in ('low','medium','high','urgent')),
  status      text        not null default 'open'   check (status   in ('open','waiting_customer','waiting_staff','in_progress','resolved','closed')),
  subject     text        not null check (char_length(subject) between 3 and 200),
  assigned_to uuid        references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── 2. ticket_messages ────────────────────────────────────────────────────────
create table if not exists public.ticket_messages (
  id          bigint      primary key generated always as identity,
  ticket_id   bigint      not null references public.support_tickets(id) on delete cascade,
  sender_id   uuid        references auth.users(id) on delete set null,
  body        text        not null check (char_length(body) between 1 and 5000),
  is_internal boolean     not null default false,   -- staff-only internal notes
  created_at  timestamptz not null default now()
);

-- ── 3. Indexes ────────────────────────────────────────────────────────────────
create index if not exists idx_support_tickets_user     on public.support_tickets(user_id, created_at desc);
create index if not exists idx_support_tickets_status   on public.support_tickets(status, updated_at desc);
create index if not exists idx_ticket_messages_ticket   on public.ticket_messages(ticket_id, created_at);

-- ── 4. Auto-update updated_at ────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_tickets_updated_at on public.support_tickets;
create trigger trg_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.touch_updated_at();

-- ── 5. RLS ───────────────────────────────────────────────────────────────────
alter table public.support_tickets  enable row level security;
alter table public.ticket_messages  enable row level security;

-- Tickets: user reads own; staff reads all
create policy "tickets_user_select"  on public.support_tickets for select
  using (auth.uid() = user_id or exists (
    select 1 from public.profiles where id = auth.uid() and role in ('owner','admin','moderator','helper')
  ));

-- Tickets: user creates own
create policy "tickets_user_insert"  on public.support_tickets for insert
  with check (auth.uid() = user_id);

-- Tickets: staff can update status/priority/assignment
create policy "tickets_staff_update" on public.support_tickets for update
  using (exists (
    select 1 from public.profiles where id = auth.uid() and role in ('owner','admin','moderator','helper')
  ));

-- Messages: user reads own ticket; staff reads all (excluding internal for customers)
create policy "tmsg_select" on public.ticket_messages for select
  using (
    (is_internal = false and ticket_id in (
      select id from public.support_tickets where user_id = auth.uid()
    ))
    or exists (
      select 1 from public.profiles where id = auth.uid() and role in ('owner','admin','moderator','helper')
    )
  );

-- Messages: user inserts on own ticket; staff inserts on any
create policy "tmsg_insert" on public.ticket_messages for insert
  with check (
    sender_id = auth.uid()
    and (
      ticket_id in (select id from public.support_tickets where user_id = auth.uid())
      or exists (
        select 1 from public.profiles where id = auth.uid() and role in ('owner','admin','moderator','helper')
      )
    )
  );

-- ── 6. Extend notifications type check ──────────────────────────────────────
alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check
  check (type in (
    'order_approved', 'order_rejected',
    'new_message',
    'review_reply',
    'support_reply',
    'role_changed',
    'status_changed',
    'new_order',
    'payment_confirmed',
    'payment_rejected',
    'order_delivered',
    'account_verified',
    -- new for support tickets
    'new_ticket',
    'ticket_reply'
  ));

commit;
