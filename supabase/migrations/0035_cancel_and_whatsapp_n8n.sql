-- 1. Customers can cancel their own order while it hasn't started baking.
-- 2. WhatsApp messages through n8n: the database sends an event to the
--    owner's n8n webhook when an order is placed or cancelled, and every
--    morning for customers whose birthday is today. n8n sends the WhatsApp.
--    Nothing is sent until the owner saves the webhook URL and switches it on
--    (Owner dashboard → Phone Alerts → WhatsApp messages).

-- ---------- Settings (owner-only, same table as the phone alerts) ----------
alter table public.shop_alert_settings
  add column if not exists n8n_webhook_url text,
  add column if not exists n8n_secret text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  add column if not exists whatsapp_enabled boolean not null default false;

alter table public.shop_alert_settings drop constraint if exists shop_alert_settings_n8n_url_https;
alter table public.shop_alert_settings add constraint shop_alert_settings_n8n_url_https
  check (n8n_webhook_url is null or n8n_webhook_url ~ '^https://');

-- ---------- Sending one event to n8n ----------
create or replace function public.send_n8n_event(p_event text, p_payload jsonb, p_force boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s shop_alert_settings%rowtype;
begin
  select * into s from shop_alert_settings where id = 1;
  if not found or s.n8n_webhook_url is null or (not s.whatsapp_enabled and not p_force) then
    return false;
  end if;
  perform net.http_post(
    url := s.n8n_webhook_url,
    body := jsonb_build_object('event', p_event, 'sent_at', now()) || p_payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Cakehouse-Secret', s.n8n_secret)
  );
  return true;
exception when others then
  -- A WhatsApp problem must never stop an order from being saved.
  raise warning 'send_n8n_event failed: %', sqlerrm;
  return false;
end;
$$;
revoke all on function public.send_n8n_event(text, jsonb, boolean) from public, anon, authenticated;

-- Common customer/order fields for the WhatsApp message.
create or replace function public.n8n_order_payload(o public.orders)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_site text;
  v_items text;
  v_when text;
begin
  select coalesce(site_url, 'https://cakehousekmp.in') into v_site from shop_alert_settings where id = 1;
  select string_agg(
           oi.quantity || ' × ' || oi.product_name || coalesce(' (' || oi.weight_label || ')', ''),
           E'\n' order by oi.product_name)
    into v_items
    from order_items oi where oi.order_id = o.id;
  v_when := coalesce(to_char(o.event_date, 'DD Mon YYYY') || coalesce(', ' || to_char(o.event_time, 'HH12:MI AM'), ''), 'as soon as possible');
  return jsonb_build_object(
    'order_id', o.id,
    'order_number', o.order_number,
    'customer_name', o.customer_name,
    'first_name', split_part(btrim(o.customer_name), ' ', 1),
    'phone', o.customer_phone,
    'whatsapp_to', '91' || o.customer_phone,
    'total', o.total,
    'advance_amount', o.advance_amount,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'delivery_when', v_when,
    'delivery_address', o.delivery_address,
    'items', coalesce(v_items, ''),
    'track_url', coalesce(v_site, 'https://cakehousekmp.in') || '/checkout/success/' || o.id
  );
end;
$$;
revoke all on function public.n8n_order_payload(public.orders) from public, anon, authenticated;

-- ---------- Order placed ----------
-- A deferred trigger runs at the end of the transaction, after the order's
-- items are saved, so the message can list them.
create or replace function public.n8n_order_placed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p jsonb;
  v_pay text;
begin
  if new.customer_phone !~ '^[6-9][0-9]{9}$' then
    return null;
  end if;
  p := public.n8n_order_payload(new);
  v_pay := case
    when new.payment_method = 'cod' then 'Pay ₹' || new.total || ' on delivery.'
    else 'Please pay the ₹' || new.advance_amount || ' advance to confirm; the rest on delivery.'
  end;
  perform public.send_n8n_event('order_placed', p || jsonb_build_object(
    'message',
    'Hi ' || (p->>'first_name') || '! 🎂 Thank you for your order at Cake House.' || E'\n\n' ||
    'Order #' || new.order_number || E'\n' || (p->>'items') || E'\n' ||
    'Total: ₹' || new.total || E'\n' || v_pay || E'\n' ||
    'Delivery: ' || (p->>'delivery_when') || E'\n\n' ||
    'Track your order: ' || (p->>'track_url')
  ));
  return null;
end;
$$;

drop trigger if exists orders_n8n_placed on public.orders;
create constraint trigger orders_n8n_placed
  after insert on public.orders
  deferrable initially deferred
  for each row execute function public.n8n_order_placed();

-- ---------- Order cancelled (by the customer or the shop) ----------
create or replace function public.n8n_order_cancelled()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p jsonb;
  v_refund text := '';
begin
  if new.order_status <> 'cancelled' or old.order_status = 'cancelled'
     or new.customer_phone !~ '^[6-9][0-9]{9}$' then
    return new;
  end if;
  p := public.n8n_order_payload(new);
  if new.payment_status in ('advance_paid', 'paid_full') then
    v_refund := E'\n' || 'Your payment will be refunded by the shop.';
  end if;
  perform public.send_n8n_event('order_cancelled', p || jsonb_build_object(
    'cancelled_by', case when auth.uid() is not null and auth.uid() = new.customer_id then 'customer' else 'shop' end,
    'message',
    'Hi ' || (p->>'first_name') || ', your Cake House order #' || new.order_number || ' has been cancelled.' ||
    v_refund || E'\n' || 'Questions? Reply here or call us.'
  ));
  return new;
end;
$$;

drop trigger if exists orders_n8n_cancelled on public.orders;
create trigger orders_n8n_cancelled
  after update of order_status on public.orders
  for each row execute function public.n8n_order_cancelled();

-- ---------- Customer cancels their own order ----------
-- The delivery guard (0021) blocks non-staff order edits. cancel_my_order
-- sets a transaction-local flag so only its own update gets through.
create or replace function public.guard_delivery_order_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  allowed constant text[] := array['order_status','cash_collected','delivery_rating','delivery_notes','updated_at'];
begin
  -- Staff (owner/employee) and the server's service role are unrestricted.
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.is_staff() then
    return new;
  end if;

  -- A customer's own cancellation through cancel_my_order (checked there).
  if current_setting('cakehouse.customer_cancel', true) = new.id::text
     and new.order_status = 'cancelled'
     and (to_jsonb(new) - array['order_status','notes','updated_at']) is not distinct from (to_jsonb(old) - array['order_status','notes','updated_at']) then
    return new;
  end if;

  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Delivery staff can only update delivery status, cash collected and delivery notes';
  end if;

  if new.order_status is distinct from old.order_status
     and new.order_status not in ('out_for_delivery', 'delivered', 'cancelled') then
    raise exception 'Delivery staff can only set an order to out for delivery, delivered or cancelled';
  end if;

  return new;
end;
$$;
create or replace function public.cancel_my_order(p_order_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o orders%rowtype;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 300), '');
begin
  if auth.uid() is null then
    raise exception 'Please log in to cancel your order.' using errcode = '42501';
  end if;
  select * into o from orders where id = p_order_id for update;
  if not found or o.customer_id is distinct from auth.uid() then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if o.order_status = 'cancelled' then
    return;
  end if;
  if o.order_status not in ('pending', 'confirmed') then
    raise exception 'This order is already being prepared and can''t be cancelled here. Please call or WhatsApp the shop.'
      using errcode = '22023';
  end if;

  perform set_config('cakehouse.customer_cancel', p_order_id::text, true);
  update orders
     set order_status = 'cancelled',
         notes = concat_ws(E'\n', nullif(notes, ''), 'Cancelled by customer' || coalesce(': ' || v_reason, '')),
         updated_at = now()
   where id = p_order_id;

  insert into notifications (user_id, title, body, type, entity_id)
  select p.id, 'Order #' || o.order_number || ' cancelled',
         o.customer_name || ' cancelled their order' || coalesce(' — ' || v_reason, '') ||
         case when o.payment_status in ('advance_paid', 'paid_full') then ' · refund needed' else '' end,
         'order', o.id
    from profiles p where p.role in ('owner', 'employee');

  perform public.send_shop_alert(
    '❌ Order #' || o.order_number || ' cancelled by customer',
    o.customer_name || coalesce(' — ' || v_reason, '') ||
      case when o.payment_status in ('advance_paid', 'paid_full') then ' · refund needed' else '' end,
    null
  );
end;
$$;
revoke all on function public.cancel_my_order(uuid, text) from public, anon;
grant execute on function public.cancel_my_order(uuid, text) to authenticated;

-- ---------- Birthday wishes ----------
create or replace function public.send_birthday_whatsapp()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_count integer := 0;
  r record;
begin
  for r in
    select p.full_name, p.phone
      from profiles p
     where p.role = 'customer'
       and p.birthday is not null
       and p.phone ~ '^[6-9][0-9]{9}$'
       and (
         to_char(p.birthday, 'MM-DD') = to_char(v_today, 'MM-DD')
         -- 29 Feb birthdays are wished on 28 Feb in other years.
         or (to_char(p.birthday, 'MM-DD') = '02-29' and to_char(v_today, 'MM-DD') = '02-28'
             and extract(day from (date_trunc('year', v_today) + interval '1 month 28 days')) <> 29)
       )
  loop
    if public.send_n8n_event('birthday', jsonb_build_object(
      'customer_name', r.full_name,
      'first_name', split_part(btrim(coalesce(r.full_name, '')), ' ', 1),
      'phone', r.phone,
      'whatsapp_to', '91' || r.phone,
      'message',
      'Happy Birthday, ' || coalesce(nullif(split_part(btrim(coalesce(r.full_name, '')), ' ', 1), ''), 'friend') ||
      '! 🎉🎂' || E'\n' || 'Wishing you a sweet year ahead from all of us at Cake House.'
    )) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.send_birthday_whatsapp() from public, anon, authenticated;

-- Every day at 9:00 AM India time (03:30 UTC).
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'cakehouse-birthday-whatsapp') then
    perform cron.unschedule('cakehouse-birthday-whatsapp');
  end if;
  perform cron.schedule('cakehouse-birthday-whatsapp', '30 3 * * *', 'select public.send_birthday_whatsapp()');
end;
$$;

-- ---------- Owner: test message ----------
create or replace function public.owner_send_test_whatsapp(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.normalize_in_mobile(p_phone);
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'owner') then
    raise exception 'Only the owner can send a test message.' using errcode = '42501';
  end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Please enter a valid 10-digit mobile number.' using errcode = '22023';
  end if;
  return public.send_n8n_event('test', jsonb_build_object(
    'customer_name', 'Test', 'first_name', 'Test', 'phone', v_phone, 'whatsapp_to', '91' || v_phone,
    'message', 'This is a test message from Cake House. WhatsApp messages are working ✅'
  ), true);
end;
$$;
revoke all on function public.owner_send_test_whatsapp(text) from public, anon;
grant execute on function public.owner_send_test_whatsapp(text) to authenticated;
