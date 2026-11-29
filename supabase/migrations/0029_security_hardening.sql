-- Security hardening (database side):
--
-- 1. Functions that must never be called directly through the public API
--    (/rest/v1/rpc/...) lose their EXECUTE grant. Triggers keep working:
--    a trigger doesn't need the caller to have EXECUTE.
--      * increment_coupon_usage: anyone could use up a coupon's uses.
--      * place_cart_order: not used by the website.
--      * all trigger functions.
-- 2. Fixed search_path on the two functions the Supabase linter flagged.
-- 3. Forms submitted without staff rights (custom cake requests, contact
--    messages, orders): server-side length limits, safe defaults that can't
--    be overridden (status, quoted price...), only our own storage URLs for
--    photos, and rate limits per phone/email so the shop can't be flooded.
-- 4. The public "uploads" bucket only accepts images up to 10 MB.

-- 1. -------------------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.increment_coupon_usage(uuid)',
    'public.handle_new_user()',
    'public.notify_staff_new_order()',
    'public.notify_staff_new_custom_cake()',
    'public.set_review_verification()',
    'public.guard_delivery_order_update()',
    'public.prevent_role_self_escalation()',
    'public.generate_order_number()',
    'public.generate_product_sku()',
    'public.place_cart_order(jsonb, text, text, text, text, date, time, text, text, numeric)'
  ]
  loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end
$$;

-- 2. -------------------------------------------------------------------------
alter function public.generate_order_number() set search_path = public;
alter function public.generate_product_sku() set search_path = public;

-- 3. -------------------------------------------------------------------------
-- True when the current request comes from a website visitor (signed in or
-- not) who is not staff. The service role and direct SQL are not limited.
create or replace function public.is_public_caller()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_staff();
$$;
revoke execute on function public.is_public_caller() from public, anon, authenticated;

create or replace function public.guard_custom_cake_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  if not public.is_public_caller() then
    return new;
  end if;

  -- Fields only the shop may set.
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

drop trigger if exists custom_cake_guard_insert on custom_cake_requests;
create trigger custom_cake_guard_insert
  before insert on custom_cake_requests
  for each row execute function public.guard_custom_cake_insert();

create or replace function public.guard_contact_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_public_caller() then
    return new;
  end if;

  new.is_read := false;
  new.created_at := now();

  if length(coalesce(new.email, '')) not between 3 and 254
     or new.email !~ '^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$'
     or length(coalesce(new.name, '')) > 80
     or length(coalesce(new.phone, '')) > 20
     or length(coalesce(new.subject, '')) not between 1 and 150
     or length(coalesce(new.message, '')) not between 1 and 5000 then
    raise exception 'Please check the form and try again.';
  end if;

  if (select count(*) from contact_messages
      where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from contact_messages where created_at > now() - interval '1 hour') >= 100 then
    raise exception 'Too many messages right now. Please try again later or WhatsApp us.';
  end if;

  return new;
end;
$$;
revoke execute on function public.guard_contact_insert() from public, anon, authenticated;

drop trigger if exists contact_guard_insert on contact_messages;
create trigger contact_guard_insert
  before insert on contact_messages
  for each row execute function public.guard_contact_insert();

-- Orders are only created through place_quick_order (SECURITY DEFINER), but
-- auth.role() still reports the visitor, so the limit applies to them.
create or replace function public.guard_order_flood()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digits text;
begin
  if not public.is_public_caller() then
    return new;
  end if;

  v_digits := right(regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g'), 10);
  if (select count(*) from orders
      where right(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g'), 10) = v_digits
        and created_at > now() - interval '10 minutes') >= 10
     or (select count(*) from orders where created_at > now() - interval '10 minutes') >= 200 then
    raise exception 'Too many orders from this number in a few minutes. Please wait a little or WhatsApp us.';
  end if;

  if length(coalesce(new.customer_name, '')) > 80
     or length(coalesce(new.customer_phone, '')) > 20
     or length(coalesce(new.delivery_address, '')) > 300
     or length(coalesce(new.delivery_instructions, '')) > 500 then
    raise exception 'Please check the form and try again.';
  end if;

  return new;
end;
$$;
revoke execute on function public.guard_order_flood() from public, anon, authenticated;

drop trigger if exists orders_guard_flood on orders;
create trigger orders_guard_flood
  before insert on orders
  for each row execute function public.guard_order_flood();

-- 4. -------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 10 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']
where id = 'uploads';
