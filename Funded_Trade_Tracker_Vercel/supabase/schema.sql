-- Run in SQL Editor on your Supabase project before deploying.
begin;
create table if not exists public.funded_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  purchased_on date not null,
  starting_balance numeric(18,2) not null check (starting_balance > 0),
  max_loss_value numeric(18,2) not null check (max_loss_value > 0),
  max_loss_mode text not null check (max_loss_mode in ('percent','usd')),
  daily_loss_value numeric(18,2) not null check (daily_loss_value > 0),
  daily_loss_mode text not null check (daily_loss_mode in ('percent','usd')),
  reset_offset integer not null default 0 check (reset_offset between -720 and 840),
  created_at timestamptz not null default now(),
  check ((max_loss_mode='percent' and max_loss_value<=100) or (max_loss_mode='usd' and max_loss_value<=starting_balance)),
  check ((daily_loss_mode='percent' and daily_loss_value<=100) or (daily_loss_mode='usd' and daily_loss_value<=starting_balance)),
  check ((case when daily_loss_mode='percent' then starting_balance*daily_loss_value/100 else daily_loss_value end)
    <= (case when max_loss_mode='percent' then starting_balance*max_loss_value/100 else max_loss_value end))
);
-- Upgrade existing rows without deleting or overwriting their trade history.
alter table public.funded_accounts add column if not exists status text not null default 'active';
alter table public.funded_accounts add column if not exists breached_at timestamptz;
alter table public.funded_accounts drop constraint if exists funded_account_lifecycle_check;
alter table public.funded_accounts add constraint funded_account_lifecycle_check
  check ((status='active' and breached_at is null) or (status='breached' and breached_at is not null));
create table if not exists public.funded_trades (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.funded_accounts(id) on delete cascade,
  symbol text not null check (char_length(symbol) between 1 and 24),
  direction text not null check (direction in ('BUY','SELL')),
  entry numeric not null check (entry>0),
  stop numeric not null check (stop>0),
  target numeric check (target>0),
  requested_risk numeric(18,2) not null check (requested_risk>0),
  lot numeric not null check (lot>0),
  planned_loss numeric(18,2) not null check (planned_loss>=0),
  pip_distance numeric not null check (pip_distance>0),
  contract_size numeric not null check (contract_size>0),
  pip_size numeric not null check (pip_size>0),
  quote_currency text not null,
  quote_rate numeric not null check (quote_rate>0),
  opened_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open','sl','tp','manual')),
  closed_at timestamptz,
  exit_price numeric check (exit_price>0),
  realized_pnl numeric(18,2),
  pnl_source text check (pnl_source in ('estimated','actual')),
  check ((direction='BUY' and stop<entry and (target is null or target>entry)) or
         (direction='SELL' and stop>entry and (target is null or target<entry))),
  check ((status='open' and closed_at is null and realized_pnl is null and exit_price is null and pnl_source is null)
      or (status<>'open' and closed_at is not null and realized_pnl is not null and pnl_source is not null
          and closed_at>=opened_at and (pnl_source='actual' or exit_price is not null)))
);
create index if not exists funded_accounts_owner_idx on public.funded_accounts(user_id);
create index if not exists funded_trades_account_idx on public.funded_trades(account_id, opened_at desc);
alter table public.funded_accounts enable row level security;
alter table public.funded_trades enable row level security;
revoke all on public.funded_accounts, public.funded_trades from anon, public;
grant select, insert, update, delete on public.funded_accounts, public.funded_trades to authenticated;
drop policy if exists own_funded_accounts on public.funded_accounts;
create policy own_funded_accounts on public.funded_accounts for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists own_funded_trades on public.funded_trades;
create policy own_funded_trades on public.funded_trades for all to authenticated
  using (exists (select 1 from public.funded_accounts a where a.id=account_id and a.user_id=(select auth.uid())))
  with check (exists (select 1 from public.funded_accounts a where a.id=account_id and a.user_id=(select auth.uid())));
-- Enforce no new trades (or reopened trades) on a breached account even
-- when another browser still has stale account data. Closing existing trades is allowed.
create or replace function public.funded_require_active_account()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare account_status text;
begin
  if TG_OP = 'UPDATE' then
    if new.account_id = old.account_id and (new.status <> 'open' or old.status = 'open') then
      return new;
    end if;
  end if;
  select a.status into account_status
    from public.funded_accounts a where a.id=new.account_id for share;
  if account_status is distinct from 'active' then
    raise exception 'New or reopened trades require an active account.';
  end if;
  return new;
end;
$$;
drop trigger if exists funded_trade_requires_active_account on public.funded_trades;
create trigger funded_trade_requires_active_account
  before insert or update of account_id, status on public.funded_trades
  for each row execute function public.funded_require_active_account();
commit;
