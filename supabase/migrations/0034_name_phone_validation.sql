-- Name and phone checks at the database, so every way of placing an order or
-- custom cake request (website, app, direct API calls) follows the same rule:
--   * phone: a 10-digit Indian mobile number starting 6-9
--     (+91 / 91 / 0 prefixes, spaces and dashes are stripped first)
--   * name: 2-60 characters, letters (any language), spaces and dots only
--     — no digits or symbols.
-- Only new rows are checked (BEFORE INSERT), so existing orders and the
-- anonymised "deleted" rows written by account deletion are untouched.

create or replace function public.normalize_in_mobile(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d ~ '^\+?91[0-9]{10}$' then right(d, 10)
    when d ~ '^0[0-9]{10}$' then right(d, 10)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '[\s()-]', '', 'g') as d) s;
$$;

create or replace function public.validate_customer_name_phone()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(new.customer_name, ''));
  v_phone text := public.normalize_in_mobile(new.customer_phone);
begin
  if char_length(v_name) < 2 or char_length(v_name) > 60
     or v_name ~ '[0-9!@#$%^&*()_+=\[\]{};:"\\|,<>/?~`''-]' then
    raise exception 'Please enter your name using letters only.' using errcode = '22023';
  end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Please enter a valid 10-digit mobile number.' using errcode = '22023';
  end if;
  new.customer_name := v_name;
  new.customer_phone := v_phone;
  return new;
end;
$$;

drop trigger if exists orders_validate_name_phone on public.orders;
create trigger orders_validate_name_phone
  before insert on public.orders
  for each row execute function public.validate_customer_name_phone();

drop trigger if exists custom_cake_requests_validate_name_phone on public.custom_cake_requests;
create trigger custom_cake_requests_validate_name_phone
  before insert on public.custom_cake_requests
  for each row execute function public.validate_customer_name_phone();
