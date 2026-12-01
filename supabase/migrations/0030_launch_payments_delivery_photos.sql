-- Launch changes:
--   1. Delivery charges managed by the owner (per location + a default),
--      calculated inside the database so the website and the mobile app
--      always charge the same amount and nobody can send their own charge.
--   2. Checkout payment choice: pay the ₹100 advance by UPI QR, or Pay Later
--      (no advance; the whole amount is paid on delivery). A payment is never
--      marked paid automatically — staff confirm UPI payments by hand.
--   3. Premium cakes get an "available to order" switch (off for launch).
--   4. Custom cake reference photos: several photos per request, stored in a
--      PRIVATE bucket that only staff can open.

-- 1. Delivery charges ---------------------------------------------------------
create table if not exists public.delivery_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  aliases text[] not null default '{}',
  charge numeric(8, 2) not null check (charge >= 0 and charge <= 2000),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists delivery_locations_name_key on public.delivery_locations (lower(name));

create table if not exists public.delivery_settings (
  id integer primary key default 1 check (id = 1),
  default_charge numeric(8, 2) not null default 10 check (default_charge >= 0 and default_charge <= 2000),
  updated_at timestamptz not null default now()
);

alter table public.delivery_locations enable row level security;
alter table public.delivery_settings enable row level security;

drop policy if exists "delivery_locations_public_read" on public.delivery_locations;
create policy "delivery_locations_public_read" on public.delivery_locations for select using (is_active or public.is_owner());
drop policy if exists "delivery_locations_owner_write" on public.delivery_locations;
create policy "delivery_locations_owner_write" on public.delivery_locations for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists "delivery_settings_public_read" on public.delivery_settings;
create policy "delivery_settings_public_read" on public.delivery_settings for select using (true);
drop policy if exists "delivery_settings_owner_write" on public.delivery_settings;
create policy "delivery_settings_owner_write" on public.delivery_settings for all
  using (public.is_owner()) with check (public.is_owner());

grant select on public.delivery_locations, public.delivery_settings to anon, authenticated;
grant insert, update, delete on public.delivery_locations to authenticated;
grant update on public.delivery_settings to authenticated;

-- Every location currently costs ₹10 (owner's instruction); the owner can
-- change each one in the dashboard.
insert into public.delivery_settings (id, default_charge) values (1, 10) on conflict (id) do nothing;
insert into public.delivery_locations (name, aliases, charge, sort_order) values
  ('New Kamalapur', array['new kamlapur'], 10, 1),
  ('Kamalapur', array['kamlapur'], 10, 2),
  ('Golabandha', array['golabandh'], 10, 3),
  ('Gopalpur', array[]::text[], 10, 4),
  ('Hatipada', array['hatiapada'], 10, 5),
  ('Boxipalli', array['boxipali', 'baksipalli'], 10, 6),
  ('Korapalli', array['korapali'], 10, 7)
on conflict do nothing;

-- The charge for an address: the longest matching location name/alias wins
-- (so "New Kamalapur" beats "Kamalapur"); otherwise the default charge.
create or replace function public.get_delivery_quote(p_address text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with hit as (
    select l.name, l.charge
    from delivery_locations l
    cross join lateral unnest(array[l.name] || l.aliases) as a(term)
    where l.is_active
      and length(trim(a.term)) >= 3
      and position(lower(trim(a.term)) in lower(coalesce(p_address, ''))) > 0
    order by length(trim(a.term)) desc, l.sort_order
    limit 1
  )
  select coalesce(
    (select jsonb_build_object('charge', charge, 'location', name) from hit),
    jsonb_build_object('charge', coalesce((select default_charge from delivery_settings where id = 1), 10), 'location', null)
  );
$$;
revoke all on function public.get_delivery_quote(text) from public;
grant execute on function public.get_delivery_quote(text) to anon, authenticated;

-- 2. Orders: database-side delivery charge + Pay Later -------------------------
-- Same signature as 0025 so the website and app keep calling it unchanged.
-- p_delivery_charge is now ignored; p_payment_method: 'qr_manual' (₹100
-- advance by UPI, staff confirm it), 'pay_later' (no advance), 'razorpay'.
create or replace function public.place_quick_order(
  p_product_id uuid,
  p_weight_label text,
  p_flavour text,
  p_custom_message text,
  p_qty integer,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_instructions text,
  p_event_date date,
  p_event_time time,
  p_payment_method text,
  p_coupon_code text,
  p_delivery_charge numeric,
  p_distance_km numeric,
  p_lat numeric,
  p_lng numeric
)
returns table (order_id uuid, order_number text, total numeric, advance_amount numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product products%rowtype;
  v_has_weights boolean;
  v_unit numeric;
  v_subtotal numeric;
  v_discount numeric := 0;
  v_coupon coupons%rowtype;
  v_coupon_id uuid;
  v_delivery numeric;
  v_total numeric;
  v_advance numeric;
  v_uid uuid := auth.uid();
  v_email text;
  v_method text := case coalesce(p_payment_method, '')
                     when 'pay_later' then 'cod'
                     when 'cod' then 'cod'
                     when 'razorpay' then 'razorpay'
                     else 'qr_manual'
                   end;
  v_order orders%rowtype;
begin
  if coalesce(trim(p_customer_name), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_address), '') = '' then
    raise exception 'Please fill in your name, phone number and delivery address.';
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 50 then
    raise exception 'Quantity must be between 1 and 50.';
  end if;

  select * into v_product from products where id = p_product_id and is_active;
  if not found then
    raise exception 'This item is no longer available.';
  end if;

  select exists (select 1 from product_weight_options where product_id = v_product.id) into v_has_weights;
  if v_has_weights then
    select w.price into v_unit
    from product_weight_options w
    where w.product_id = v_product.id and w.label = p_weight_label
    limit 1;
    if v_unit is null then
      raise exception 'Please choose a valid size for this item.';
    end if;
  else
    v_unit := coalesce(v_product.price_500, v_product.base_price);
  end if;
  if v_unit is null or v_unit <= 0 then
    raise exception 'This item can''t be ordered online right now.';
  end if;

  v_subtotal := v_unit * p_qty;

  if coalesce(trim(p_coupon_code), '') <> '' then
    select * into v_coupon from coupons where code = upper(trim(p_coupon_code));
    if found
       and v_coupon.active
       and v_subtotal >= v_coupon.min_order_amount
       and (v_coupon.expires_at is null or v_coupon.expires_at > now())
       and (v_coupon.max_uses is null or v_coupon.used_count < v_coupon.max_uses) then
      v_discount := least(
        v_subtotal,
        case when v_coupon.discount_type = 'percent'
          then round(v_subtotal * v_coupon.discount_value / 100)
          else v_coupon.discount_value
        end
      );
      v_coupon_id := v_coupon.id;
    end if;
  end if;

  -- Owner-managed delivery charge (never taken from the caller).
  v_delivery := (public.get_delivery_quote(p_address) ->> 'charge')::numeric;
  v_total := greatest(v_subtotal - v_discount, 0) + v_delivery;
  v_advance := case when v_method = 'cod' then 0 else least(100, v_total) end;

  if v_uid is not null then
    select email into v_email from auth.users where id = v_uid;
  end if;

  insert into orders (
    customer_id, customer_name, customer_phone, customer_email, delivery_address,
    delivery_instructions, event_date, event_time, subtotal, discount, coupon_id,
    total, advance_amount, payment_method, payment_status, order_status,
    delivery_charge, delivery_distance_km, delivery_lat, delivery_lng
  ) values (
    v_uid, trim(p_customer_name), trim(p_phone), v_email, trim(p_address),
    nullif(trim(coalesce(p_instructions, '')), ''), p_event_date, p_event_time,
    v_subtotal, v_discount, v_coupon_id, v_total, v_advance,
    v_method::payment_method,
    (case when v_method = 'qr_manual' then 'advance_pending' else 'unpaid' end)::payment_status,
    'pending',
    v_delivery, p_distance_km, p_lat, p_lng
  )
  returning * into v_order;

  insert into order_items (
    order_id, product_id, product_name, weight_label, flavour, custom_message,
    quantity, unit_price, line_total
  ) values (
    v_order.id, v_product.id, v_product.name, nullif(p_weight_label, ''), nullif(p_flavour, ''),
    nullif(trim(coalesce(p_custom_message, '')), ''), p_qty, v_unit, v_subtotal
  );

  if v_coupon_id is not null then
    update coupons set used_count = used_count + 1 where id = v_coupon_id;
  end if;

  if v_uid is not null then
    insert into notifications (user_id, title, body, type)
    values (
      v_uid,
      'Order #' || v_order.order_number || ' placed',
      'Your order for ₹' || v_total || ' has been received. We''ll keep you posted as it moves along.',
      'order'
    );
  end if;

  return query select v_order.id, v_order.order_number, v_order.total, v_order.advance_amount;
end;
$$;

revoke all on function public.place_quick_order(uuid, text, text, text, integer, text, text, text, text, date, time, text, text, numeric, numeric, numeric, numeric) from public;
grant execute on function public.place_quick_order(uuid, text, text, text, integer, text, text, text, text, date, time, text, text, numeric, numeric, numeric, numeric) to anon, authenticated;

-- The confirmation page also needs the payment method (advance vs pay later).
create or replace function public.get_order_confirmation(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'total', o.total,
    'advance_amount', o.advance_amount,
    'delivery_address', o.delivery_address,
    'delivery_charge', o.delivery_charge,
    'delivery_distance_km', o.delivery_distance_km,
    'event_date', o.event_date,
    'event_time', o.event_time,
    'payment_status', o.payment_status,
    'payment_method', o.payment_method,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name,
        'weight_label', i.weight_label,
        'flavour', i.flavour,
        'quantity', i.quantity
      ))
      from order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from orders o
  where o.id = p_order_id;
$$;
revoke all on function public.get_order_confirmation(uuid) from public;
grant execute on function public.get_order_confirmation(uuid) to anon, authenticated;

-- 3. Premium cakes availability ----------------------------------------------
alter table public.premium_cakes add column if not exists is_available boolean not null default false;

-- 4. Custom cake photos: several per request, in a private bucket ----------------
alter table public.custom_cake_requests add column if not exists photo_paths text[] not null default '{}';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cake-photos', 'cake-photos', false, 10 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone filling in the custom cake form may upload (new files only, under
-- requests/); only staff can view them; only the owner can delete them.
drop policy if exists "cake_photos_upload" on storage.objects;
create policy "cake_photos_upload" on storage.objects for insert
  with check (bucket_id = 'cake-photos' and name ~ '^requests/[A-Za-z0-9._-]+$'
              and coalesce(auth.role(), '') in ('anon', 'authenticated'));
drop policy if exists "cake_photos_staff_read" on storage.objects;
create policy "cake_photos_staff_read" on storage.objects for select
  using (bucket_id = 'cake-photos' and public.is_staff());
drop policy if exists "cake_photos_owner_delete" on storage.objects;
create policy "cake_photos_owner_delete" on storage.objects for delete
  using (bucket_id = 'cake-photos' and public.is_owner());

-- Same guard as 0029, plus checks for the new photo list.
create or replace function public.guard_custom_cake_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
  v_path text;
begin
  if not public.is_public_caller() then
    return new;
  end if;

  new.status := 'pending';
  new.quoted_price := null;
  new.owner_notes := null;
  new.converted_order_id := null;
  new.created_at := now();

  if length(coalesce(new.customer_name, '')) not between 1 and 80
     or length(coalesce(new.customer_phone, '')) not between 7 and 20
     or length(coalesce(new.shape, '')) > 40
     or length(coalesce(new.size, '')) > 40
     or length(coalesce(new.flavour, '')) > 60
     or length(coalesce(new.cream_type, '')) > 60
     or length(coalesce(new.theme, '')) > 120
     or length(coalesce(new.instructions, '')) > 1000
     or coalesce(new.layers, 1) not between 1 and 10 then
    raise exception 'Please check the form and try again.';
  end if;

  if new.inspiration_image_url is not null
     and new.inspiration_image_url !~ '^https?://[^/]+/storage/v1/object/public/uploads/custom-cakes/[A-Za-z0-9._-]+$' then
    raise exception 'Please upload the photo again.';
  end if;

  new.photo_paths := coalesce(new.photo_paths, '{}');
  if cardinality(new.photo_paths) > 6 then
    raise exception 'Please add at most 6 photos.';
  end if;
  foreach v_path in array new.photo_paths loop
    if v_path !~ '^requests/[A-Za-z0-9._-]+$' then
      raise exception 'Please upload the photo again.';
    end if;
  end loop;

  v_digits := right(regexp_replace(new.customer_phone, '\D', '', 'g'), 10);
  if (select count(*) from custom_cake_requests
      where right(regexp_replace(customer_phone, '\D', '', 'g'), 10) = v_digits
        and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from custom_cake_requests where created_at > now() - interval '1 hour') >= 100 then
    raise exception 'Too many requests right now. Please try again later or WhatsApp us.';
  end if;

  return new;
end;
$$;
revoke execute on function public.guard_custom_cake_insert() from public, anon, authenticated;

-- 5. Staff order alerts: link each staff notification to its order/request so
--    the dashboard bell can open it and mark exactly that alert as seen
--    (seen state is stored in the database, so it never rings again on any device).
alter table public.notifications add column if not exists entity_id uuid;
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc) where not is_read;

create or replace function public.notify_staff_new_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_when text := coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), '');
  v_pay text := case when new.payment_method = 'cod' then ' · Pay Later' else ' · ₹' || new.advance_amount || ' advance (check UPI)' end;
  v_site text;
begin
  insert into notifications (user_id, title, body, type, entity_id)
  select p.id, 'New order #' || new.order_number, new.customer_name || ' · ₹' || new.total || v_when || v_pay, 'order', new.id
  from profiles p
  where p.role in ('owner', 'employee');

  select site_url into v_site from shop_alert_settings where id = 1;
  perform public.send_shop_alert(
    '🔔 New order #' || new.order_number,
    '₹' || new.total || v_when || v_pay,
    coalesce(v_site, 'https://cakehousekmp.in') || '/dashboard/employee/orders/' || new.id
  );
  return new;
end;
$$;
revoke execute on function public.notify_staff_new_order() from public, anon, authenticated;

create or replace function public.notify_staff_new_custom_cake()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_when text := coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), '');
  v_photos text := case when cardinality(coalesce(new.photo_paths, '{}')) > 0
                        then ' · ' || cardinality(new.photo_paths) || ' photo(s)' else '' end;
  v_site text;
begin
  insert into notifications (user_id, title, body, type, entity_id)
  select p.id, 'New custom cake request', new.customer_name || ' · ' || new.customer_phone || v_when || v_photos, 'custom_cake', new.id
  from profiles p
  where p.role in ('owner', 'employee');

  select site_url into v_site from shop_alert_settings where id = 1;
  perform public.send_shop_alert(
    '🎂 New custom cake request',
    'Check the dashboard for details' || v_when || v_photos,
    coalesce(v_site, 'https://cakehousekmp.in') || '/dashboard/employee/custom-cakes'
  );
  return new;
end;
$$;
revoke execute on function public.notify_staff_new_custom_cake() from public, anon, authenticated;

-- 6. Cart checkout (used by the mobile app version on the kind-curie branch):
--    same rules as place_quick_order — owner-managed delivery charge from the
--    database (the caller's p_delivery_charge is ignored) and Pay Later support.
create or replace function public.place_cart_order(
  p_items jsonb,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_instructions text,
  p_event_date date,
  p_event_time time,
  p_payment_method text,
  p_coupon_code text,
  p_delivery_charge numeric
)
returns table (order_id uuid, order_number text, total numeric, advance_amount numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_product products%rowtype;
  v_has_weights boolean;
  v_unit numeric;
  v_qty integer;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_coupon coupons%rowtype;
  v_coupon_id uuid;
  v_delivery numeric;
  v_total numeric;
  v_advance numeric;
  v_uid uuid := auth.uid();
  v_email text;
  v_method text := case coalesce(p_payment_method, '')
                     when 'pay_later' then 'cod'
                     when 'cod' then 'cod'
                     else 'qr_manual'
                   end;
  v_order orders%rowtype;
begin
  if coalesce(trim(p_customer_name), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_address), '') = '' then
    raise exception 'Please fill in your name, phone number and delivery address.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;
  if jsonb_array_length(p_items) > 20 then
    raise exception 'Please order at most 20 different items at once.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::integer, 0);
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Quantity must be between 1 and 50.';
    end if;

    select * into v_product from products where id = (v_item->>'product_id')::uuid and is_active;
    if not found then
      raise exception 'This item is no longer available.';
    end if;

    select exists (select 1 from product_weight_options where product_id = v_product.id) into v_has_weights;
    v_unit := null;
    if v_has_weights then
      select w.price into v_unit
      from product_weight_options w
      where w.product_id = v_product.id and w.label = coalesce(v_item->>'weight_label', '')
      limit 1;
      if v_unit is null then
        raise exception 'Please choose a valid size for %.', v_product.name;
      end if;
    else
      v_unit := coalesce(v_product.price_500, v_product.base_price);
    end if;
    if v_unit is null or v_unit <= 0 then
      raise exception 'This item can''t be ordered online right now.';
    end if;

    v_subtotal := v_subtotal + v_unit * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'weight_label', nullif(coalesce(v_item->>'weight_label', ''), ''),
      'flavour', nullif(coalesce(v_item->>'flavour', ''), ''),
      'custom_message', nullif(left(trim(coalesce(v_item->>'custom_message', '')), 120), ''),
      'qty', v_qty,
      'unit', v_unit
    );
  end loop;

  if coalesce(trim(p_coupon_code), '') <> '' then
    select * into v_coupon from coupons where code = upper(trim(p_coupon_code));
    if found
       and v_coupon.active
       and v_subtotal >= v_coupon.min_order_amount
       and (v_coupon.expires_at is null or v_coupon.expires_at > now())
       and (v_coupon.max_uses is null or v_coupon.used_count < v_coupon.max_uses) then
      v_discount := least(
        v_subtotal,
        case when v_coupon.discount_type = 'percent'
          then round(v_subtotal * v_coupon.discount_value / 100)
          else v_coupon.discount_value
        end
      );
      v_coupon_id := v_coupon.id;
    end if;
  end if;

  v_delivery := (public.get_delivery_quote(p_address) ->> 'charge')::numeric;
  v_total := greatest(v_subtotal - v_discount, 0) + v_delivery;
  v_advance := case when v_method = 'cod' then 0 else least(100, v_total) end;

  if v_uid is not null then
    select email into v_email from auth.users where id = v_uid;
  end if;

  insert into orders (
    customer_id, customer_name, customer_phone, customer_email, delivery_address,
    delivery_instructions, event_date, event_time, subtotal, discount, coupon_id,
    total, advance_amount, payment_method, payment_status, order_status, delivery_charge
  ) values (
    v_uid, trim(p_customer_name), trim(p_phone), v_email, trim(p_address),
    nullif(trim(coalesce(p_instructions, '')), ''), p_event_date, p_event_time,
    v_subtotal, v_discount, v_coupon_id, v_total, v_advance,
    v_method::payment_method,
    (case when v_method = 'qr_manual' then 'advance_pending' else 'unpaid' end)::payment_status,
    'pending', v_delivery
  )
  returning * into v_order;

  insert into order_items (
    order_id, product_id, product_name, weight_label, flavour, custom_message,
    quantity, unit_price, line_total
  )
  select v_order.id, (l->>'product_id')::uuid, l->>'product_name', l->>'weight_label', l->>'flavour',
         l->>'custom_message', (l->>'qty')::integer, (l->>'unit')::numeric,
         (l->>'unit')::numeric * (l->>'qty')::integer
  from jsonb_array_elements(v_lines) l;

  if v_coupon_id is not null then
    update coupons set used_count = used_count + 1 where id = v_coupon_id;
  end if;

  if v_uid is not null then
    insert into notifications (user_id, title, body, type)
    values (
      v_uid,
      'Order #' || v_order.order_number || ' placed',
      'Your order for ₹' || v_total || ' has been received. We''ll keep you posted as it moves along.',
      'order'
    );
  end if;

  return query select v_order.id, v_order.order_number, v_order.total, v_order.advance_amount;
end;
$$;

revoke all on function public.place_cart_order(jsonb, text, text, text, text, date, time, text, text, numeric) from public;
grant execute on function public.place_cart_order(jsonb, text, text, text, text, date, time, text, text, numeric) to anon, authenticated;
