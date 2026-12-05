-- Account deletion requests (public /delete-account page + in-app button).
--
-- How a request is proven to come from the account holder:
--   * Signed-in customers (website or app) request deletion of their OWN
--     account -> the request is "verified" straight away (they proved it by
--     logging in).
--   * Anyone else enters an email on /delete-account -> the request is saved
--     as "pending_verification". The website server (service-role key, server
--     only) then emails a one-time confirmation link; only the hash of that
--     link's token is stored. Clicking it marks the request "verified".
--     Without email set up, the owner confirms the person's identity by
--     phone/WhatsApp before processing.
--
-- Processing is done by the OWNER from the dashboard: the database removes
-- the customer's personal data, anonymizes the orders it must keep for
-- tax/accounting, and deletes the login. Staff accounts can't be deleted here.

create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  user_id uuid,                      -- set when requested by the signed-in account holder
  source text not null default 'web' check (source in ('web', 'signed_in', 'app')),
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'verified', 'completed', 'rejected')),
  token_hash text,                   -- sha256 of the emailed confirmation token (never the token itself)
  token_expires_at timestamptz,
  verification_sent_at timestamptz,
  requested_at timestamptz not null default now(),
  verified_at timestamptz,
  processed_at timestamptz,
  processed_by uuid,
  owner_notes text,
  summary jsonb
);
create index if not exists account_deletion_requests_email_idx on public.account_deletion_requests (lower(email));
create index if not exists account_deletion_requests_status_idx on public.account_deletion_requests (status, requested_at desc);

alter table public.account_deletion_requests enable row level security;

-- Only the owner can read or annotate requests. Nobody can insert/update
-- through the public API directly: inserts go through the functions below,
-- verification through the server (service role).
drop policy if exists "account_deletion_owner_read" on public.account_deletion_requests;
create policy "account_deletion_owner_read" on public.account_deletion_requests for select using (public.is_owner());
revoke all on public.account_deletion_requests from anon, authenticated;
grant select on public.account_deletion_requests to authenticated;

-- 1. Public request by email (no login). Returns nothing that reveals whether
--    the email has an account.
create or replace function public.submit_account_deletion_request(p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid;
begin
  if length(v_email) > 254 or v_email !~ '^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$' then
    raise exception 'Please enter a valid email address.';
  end if;

  -- Flood protection: per email and overall.
  if (select count(*) from account_deletion_requests
      where lower(email) = v_email and requested_at > now() - interval '1 hour') >= 3
     or (select count(*) from account_deletion_requests where requested_at > now() - interval '1 hour') >= 100 then
    raise exception 'Too many requests. Please try again later.';
  end if;

  -- Reuse an open request for the same email instead of piling up duplicates.
  select id into v_id from account_deletion_requests
  where lower(email) = v_email and status in ('pending_verification', 'verified')
  order by requested_at desc limit 1;

  if v_id is null then
    insert into account_deletion_requests (email, source) values (v_email, 'web') returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.submit_account_deletion_request(text) from public;
grant execute on function public.submit_account_deletion_request(text) to anon, authenticated;

-- 2. Signed-in account holder deletes their own account (website or app).
create or replace function public.request_my_account_deletion(p_source text default 'signed_in')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_role user_role;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Please log in first.';
  end if;
  select role into v_role from profiles where id = v_uid;
  if v_role is distinct from 'customer' then
    raise exception 'Staff accounts are removed by the owner from the Employees page.';
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;

  select id into v_id from account_deletion_requests
  where user_id = v_uid and status in ('pending_verification', 'verified')
  order by requested_at desc limit 1;

  if v_id is null then
    insert into account_deletion_requests (email, user_id, source, status, verified_at)
    values (v_email, v_uid, case when p_source = 'app' then 'app' else 'signed_in' end, 'verified', now())
    returning id into v_id;
  else
    update account_deletion_requests set status = 'verified', verified_at = coalesce(verified_at, now()), user_id = v_uid
    where id = v_id;
  end if;

  insert into notifications (user_id, title, body, type)
  select p.id, 'Account deletion request', 'A customer asked to delete their account. Open Account Deletions to process it.', 'general'
  from profiles p where p.role = 'owner';

  return v_id;
end;
$$;
revoke all on function public.request_my_account_deletion(text) from public;
grant execute on function public.request_my_account_deletion(text) to authenticated;

-- 3. Owner view: which requests match a real customer account.
create or replace function public.owner_account_deletion_requests()
returns table (
  id uuid, email text, source text, status text, requested_at timestamptz, verified_at timestamptz,
  processed_at timestamptz, owner_notes text, summary jsonb, verification_sent_at timestamptz,
  account_found boolean, account_role text, customer_name text, customer_phone text,
  active_orders integer, total_orders integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can view deletion requests.';
  end if;
  return query
  select r.id, r.email, r.source, r.status, r.requested_at, r.verified_at, r.processed_at, r.owner_notes, r.summary,
         r.verification_sent_at,
         u.id is not null, p.role::text, p.full_name, p.phone,
         (select count(*)::int from orders o where o.customer_id = u.id
            and o.order_status not in ('delivered', 'cancelled')),
         (select count(*)::int from orders o where o.customer_id = u.id)
  from account_deletion_requests r
  left join auth.users u on u.id = coalesce(r.user_id, (select au.id from auth.users au where lower(au.email) = lower(r.email) limit 1))
  left join profiles p on p.id = u.id
  order by (r.status in ('pending_verification', 'verified')) desc, r.requested_at desc;
end;
$$;
revoke all on function public.owner_account_deletion_requests() from public, anon;
grant execute on function public.owner_account_deletion_requests() to authenticated;

-- 4. Owner: photo files to remove before processing (private cake-photos bucket).
create or replace function public.owner_account_deletion_photo_paths(p_request_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_req account_deletion_requests%rowtype;
  v_uid uuid;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can process deletion requests.';
  end if;
  select * into v_req from account_deletion_requests where id = p_request_id;
  if not found then return '{}'; end if;
  v_uid := coalesce(v_req.user_id, (select id from auth.users where lower(email) = lower(v_req.email) limit 1));
  if v_uid is null then return '{}'; end if;
  return coalesce((select array_agg(distinct p) from custom_cake_requests c, unnest(c.photo_paths) p where c.customer_id = v_uid), '{}');
end;
$$;
revoke all on function public.owner_account_deletion_photo_paths(uuid) from public, anon;
grant execute on function public.owner_account_deletion_photo_paths(uuid) to authenticated;

-- 5. Owner: carry out a verified request.
create or replace function public.owner_process_account_deletion(p_request_id uuid, p_identity_confirmed boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req account_deletion_requests%rowtype;
  v_uid uuid;
  v_email text;
  v_role user_role;
  v_orders int := 0;
  v_cakes int := 0;
  v_reviews int := 0;
  v_messages int := 0;
  v_summary jsonb;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can process deletion requests.';
  end if;

  select * into v_req from account_deletion_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.';
  end if;
  if v_req.status in ('completed', 'rejected') then
    raise exception 'This request is already closed.';
  end if;
  if v_req.status = 'pending_verification' and not p_identity_confirmed then
    raise exception 'This request is not verified yet. Confirm the person''s identity first.';
  end if;

  v_email := lower(v_req.email);
  v_uid := coalesce(v_req.user_id, (select id from auth.users where lower(email) = v_email limit 1));

  if v_uid is not null then
    select role into v_role from profiles where id = v_uid;
    if v_role is distinct from 'customer' then
      raise exception 'This is a staff account. Remove staff from the Employees page instead.';
    end if;
    if exists (select 1 from orders where customer_id = v_uid and order_status not in ('delivered', 'cancelled')) then
      raise exception 'This customer has orders still in progress. Process the request after they are delivered or cancelled.';
    end if;
  end if;

  -- Orders are kept for tax/accounting, but with personal details removed and
  -- no link to the person.
  update orders set
    customer_id = null,
    customer_name = 'Deleted customer',
    customer_phone = 'deleted',
    customer_email = null,
    delivery_address = 'Removed on customer request',
    delivery_instructions = null,
    delivery_lat = null,
    delivery_lng = null,
    delivery_notes = null
  where (v_uid is not null and customer_id = v_uid) or lower(customer_email) = v_email;
  get diagnostics v_orders = row_count;

  if v_uid is not null then
    delete from custom_cake_requests where customer_id = v_uid;
    get diagnostics v_cakes = row_count;
    delete from reviews where customer_id = v_uid;
    get diagnostics v_reviews = row_count;
  end if;
  delete from contact_messages where lower(email) = v_email;
  get diagnostics v_messages = row_count;

  -- Deleting the login removes the profile, saved addresses, wishlist,
  -- notifications and sessions (all cascade).
  if v_uid is not null then
    delete from auth.users where id = v_uid;
  end if;

  v_summary := jsonb_build_object(
    'account_deleted', v_uid is not null,
    'orders_anonymized', v_orders,
    'custom_cake_requests_deleted', v_cakes,
    'reviews_deleted', v_reviews,
    'contact_messages_deleted', v_messages
  );

  update account_deletion_requests set
    status = 'completed',
    verified_at = coalesce(verified_at, now()),
    processed_at = now(),
    processed_by = auth.uid(),
    token_hash = null,
    summary = v_summary,
    owner_notes = case when v_req.status = 'pending_verification' then
      coalesce(owner_notes || E'\n', '') || 'Identity confirmed by owner before processing.' else owner_notes end
  where id = p_request_id;

  insert into activity_log (actor_id, action, entity_type, entity_id)
  values (auth.uid(), 'Processed account deletion request', 'account_deletion', p_request_id);

  return v_summary;
end;
$$;
revoke all on function public.owner_process_account_deletion(uuid, boolean) from public, anon;
grant execute on function public.owner_process_account_deletion(uuid, boolean) to authenticated;

-- 6. Owner: close a request without deleting (e.g. not genuine).
create or replace function public.owner_reject_account_deletion(p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can process deletion requests.';
  end if;
  update account_deletion_requests
  set status = 'rejected', processed_at = now(), processed_by = auth.uid(), token_hash = null,
      owner_notes = left(nullif(trim(coalesce(p_note, '')), ''), 500)
  where id = p_request_id and status in ('pending_verification', 'verified');
end;
$$;
revoke all on function public.owner_reject_account_deletion(uuid, text) from public, anon;
grant execute on function public.owner_reject_account_deletion(uuid, text) to authenticated;

-- 7. The website server (service role only) stores the confirmation token hash
--    and marks a request verified when the emailed link is used.
create or replace function public.set_account_deletion_token(p_request_id uuid, p_token_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only one email per request every 10 minutes.
  update account_deletion_requests
  set token_hash = p_token_hash, token_expires_at = now() + interval '24 hours', verification_sent_at = now()
  where id = p_request_id and status = 'pending_verification'
    and (verification_sent_at is null or verification_sent_at < now() - interval '10 minutes');
  return found;
end;
$$;
revoke all on function public.set_account_deletion_token(uuid, text) from public, anon, authenticated;
grant execute on function public.set_account_deletion_token(uuid, text) to service_role;

create or replace function public.verify_account_deletion_token(p_token_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update account_deletion_requests
  set status = 'verified', verified_at = now(), token_hash = null
  where token_hash = p_token_hash and status = 'pending_verification' and token_expires_at > now()
  returning id into v_id;
  if v_id is null then
    return 'invalid';
  end if;
  insert into notifications (user_id, title, body, type)
  select p.id, 'Account deletion request', 'A customer confirmed their account deletion request. Open Account Deletions to process it.', 'general'
  from profiles p where p.role = 'owner';
  return 'verified';
end;
$$;
revoke all on function public.verify_account_deletion_token(text) from public, anon, authenticated;
grant execute on function public.verify_account_deletion_token(text) to service_role;

-- Whether an email belongs to a customer account (service role only; used to
-- decide whether to send the confirmation email, never shown to the visitor).
create or replace function public.customer_account_exists(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from auth.users u join profiles p on p.id = u.id
    where lower(u.email) = lower(trim(p_email)) and p.role = 'customer'
  );
$$;
revoke all on function public.customer_account_exists(text) from public, anon, authenticated;
grant execute on function public.customer_account_exists(text) to service_role;
