-- 1. Custom cake requests: delivery time, next to the existing date.
alter table public.custom_cake_requests add column if not exists event_time time;

-- 2. Tell the shop about every new order / custom cake request: a row in
--    notifications for each owner and employee (shown on their dashboard
--    Notifications page; the dashboard also rings a bell). Done with
--    triggers so it works for orders from the website, the app or anywhere.
create or replace function public.notify_staff_new_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into notifications (user_id, title, body, type)
  select p.id,
         'New order #' || new.order_number,
         new.customer_name || ' · ₹' || new.total ||
           coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), ''),
         'order'
  from profiles p
  where p.role in ('owner', 'employee');
  return new;
end;
$$;

drop trigger if exists orders_notify_staff on orders;
create trigger orders_notify_staff
  after insert on orders
  for each row execute function public.notify_staff_new_order();

create or replace function public.notify_staff_new_custom_cake()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into notifications (user_id, title, body, type)
  select p.id,
         'New custom cake request',
         new.customer_name || ' · ' || new.customer_phone ||
           coalesce(' · for ' || to_char(new.event_date, 'DD Mon') || coalesce(' ' || to_char(new.event_time, 'HH12:MI AM'), ''), ''),
         'custom_cake'
  from profiles p
  where p.role in ('owner', 'employee');
  return new;
end;
$$;

drop trigger if exists custom_cake_notify_staff on custom_cake_requests;
create trigger custom_cake_notify_staff
  after insert on custom_cake_requests
  for each row execute function public.notify_staff_new_custom_cake();
