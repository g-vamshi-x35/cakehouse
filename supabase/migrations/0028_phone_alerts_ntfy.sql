-- Phone/tablet alerts that ring even when the website is closed.
--
-- When an order or custom cake request is saved, the database itself sends
-- a high-priority push through ntfy (https://ntfy.sh, free, no account) to
-- every phone/tablet subscribed to the shop's secret topic in the ntfy app.
-- Messages contain only the order number, amount and delivery date/time —
-- no customer phone numbers or addresses.

create extension if not exists pg_net with schema extensions;

create table if not exists public.shop_alert_settings (
  id integer primary key default 1 check (id = 1),
  ntfy_topic text not null,
  enabled boolean not null default true,
  site_url text not null default 'https://cakehousekmp.in',
  updated_at timestamptz not null default now()
);

alter table public.shop_alert_settings enable row level security;

-- The topic works like a password: only the owner can see or change it.
drop policy if exists "shop_alert_settings_owner" on public.shop_alert_settings;
create policy "shop_alert_settings_owner" on public.shop_alert_settings for all
  using (public.is_owner())
  with check (public.is_owner());

grant select, update on public.shop_alert_settings to authenticated;

-- A random, hard-to-guess topic is created when this migration runs (it is
-- not stored in the code repository).
insert into public.shop_alert_settings (id, ntfy_topic)
values (1, 'cakehouse-' || replace(gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

create or replace function public.send_shop_alert(p_title text, p_message text, p_click text default null)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s shop_alert_settings%rowtype;
begin
  select * into s from shop_alert_settings where id = 1;
  if not found or not s.enabled then
    return;
  end if;
  perform net.http_post(
    url := 'https://ntfy.sh',
    body := jsonb_build_object(
      'topic', s.ntfy_topic,
      'title', p_title,
      'message', p_message,
      'priority', 5,
      'tags', jsonb_build_array('bell', 'birthday'),
      'click', coalesce(p_click, s.site_url)
    ),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  -- An alert problem must never stop an order from being saved.
  raise warning 'send_shop_alert failed: %', sqlerrm;
end;
$$;

revoke all on function public.send_shop_alert(text, text, text) from public, anon, authenticated;

-- "Send test alert" button in the owner dashboard.
create or replace function public.owner_send_test_alert()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can send a test alert';
  end if;
  perform public.send_shop_alert('🔔 Test alert — Cake House', 'Order alerts are working. New orders will ring like this.', null);
end;
$$;

revoke all on function public.owner_send_test_alert() from public, anon;
grant execute on function public.owner_send_test_alert() to authenticated;

-- Existing staff-notification triggers (0027) now also ring phones.
create or replace function public.notify_staff_new_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_when text := coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), '');
  v_site text;
begin
  insert into notifications (user_id, title, body, type)
  select p.id, 'New order #' || new.order_number, new.customer_name || ' · ₹' || new.total || v_when, 'order'
  from profiles p
  where p.role in ('owner', 'employee');

  select site_url into v_site from shop_alert_settings where id = 1;
  perform public.send_shop_alert(
    '🔔 New order #' || new.order_number,
    '₹' || new.total || v_when,
    coalesce(v_site, 'https://cakehousekmp.in') || '/dashboard/owner/orders/' || new.id
  );
  return new;
end;
$$;

create or replace function public.notify_staff_new_custom_cake()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_when text := coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), '');
  v_site text;
begin
  insert into notifications (user_id, title, body, type)
  select p.id, 'New custom cake request', new.customer_name || ' · ' || new.customer_phone || v_when, 'custom_cake'
  from profiles p
  where p.role in ('owner', 'employee');

  select site_url into v_site from shop_alert_settings where id = 1;
  perform public.send_shop_alert(
    '🎂 New custom cake request',
    'Check the dashboard for details' || v_when,
    coalesce(v_site, 'https://cakehousekmp.in') || '/dashboard/owner/custom-cakes'
  );
  return new;
end;
$$;
