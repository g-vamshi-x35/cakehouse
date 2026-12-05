-- The live database never got migration 0003's rating sync: product star
-- ratings and review counts were not updated when reviews were added,
-- changed or removed. Re-create it (idempotent) and recalculate every product.

create or replace function public.refresh_product_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_product_id uuid;
begin
  target_product_id := coalesce(new.product_id, old.product_id);

  update products
  set
    avg_rating = coalesce((select round(avg(rating)::numeric, 2) from reviews where product_id = target_product_id), 0),
    review_count = (select count(*) from reviews where product_id = target_product_id)
  where id = target_product_id;

  return coalesce(new, old);
end;
$$;
revoke execute on function public.refresh_product_rating() from public, anon, authenticated;

drop trigger if exists reviews_refresh_product_rating on reviews;
create trigger reviews_refresh_product_rating
  after insert or update or delete on reviews
  for each row execute function public.refresh_product_rating();

-- Bring every product's rating up to date.
update products p
set
  avg_rating = coalesce((select round(avg(r.rating)::numeric, 2) from reviews r where r.product_id = p.id), 0),
  review_count = (select count(*) from reviews r where r.product_id = p.id)
where p.avg_rating is distinct from coalesce((select round(avg(r.rating)::numeric, 2) from reviews r where r.product_id = p.id), 0)
   or p.review_count is distinct from (select count(*) from reviews r where r.product_id = p.id);
