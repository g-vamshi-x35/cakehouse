-- PhonePe Payment Gateway (Standard Checkout v2).
-- Each "Pay online" attempt creates one payments row with a unique
-- gateway_order_id (our merchantOrderId sent to PhonePe). The website server
-- (service role) writes these rows; customers never touch them directly.

alter type public.payment_method add value if not exists 'phonepe';

alter table public.payments
  add column if not exists gateway_order_id text,
  add column if not exists gateway_payment_id text;

create unique index if not exists payments_gateway_order_id_key
  on public.payments (gateway_order_id)
  where gateway_order_id is not null;
