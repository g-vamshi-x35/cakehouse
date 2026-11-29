-- The mobile app's checkout calls place_cart_order (multi-item cart).
-- 0029_security_hardening revoked its EXECUTE grant because the website
-- doesn't use it, which broke ordering from the app. Restore it.
--
-- Same security model as place_quick_order (still granted for the website):
-- SECURITY DEFINER, prices and coupons recalculated in the database,
-- customer_id is always auth.uid() (or null for a guest). The flood guard
-- trigger from 0029 (orders_guard_flood) applies to its inserts too.
grant execute on function public.place_cart_order(jsonb, text, text, text, text, date, time, text, text, numeric) to anon, authenticated;
