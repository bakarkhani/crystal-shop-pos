-- Phase 8D.2D synthetic legacy-preservation assertions.
-- Run on a separately migrated legacy target, not the existing persistent DB.
begin;
do $$
declare
  v_item_count integer;
  v_sale_count integer;
  v_total numeric;
  v_received numeric;
  v_change numeric;
  v_date timestamptz;
  v_created timestamptz;
  v_review_status text;
begin
  select count(*) into v_item_count from public.items as i where i.id='legacy-synthetic';
  if v_item_count <> 1 then raise exception 'legacy product identifier was not preserved; observed %',v_item_count; end if;
  if not exists(select 1 from public.items as i where i.id='legacy-synthetic' and i.name='Synthetic Legacy Product' and i.price=100 and i.active and i.updated_at='2024-01-02T03:04:05Z') then
    raise exception 'legacy product values/timestamp were not preserved';
  end if;
  if not exists(select 1 from public.items as i where i.id='legacy-synthetic-archived' and i.name='Synthetic Archived Legacy Product' and i.price=75 and not i.active and i.updated_at='2023-06-07T08:09:10Z') then
    raise exception 'archived legacy product was changed or reactivated';
  end if;
  if not exists(select 1 from public.items as i where i.id='legacy-synthetic-incomplete' and i.name='Synthetic Incomplete Legacy Product' and i.brand is null and i.category is null and i.size is null and i.price=0 and i.note is null and not i.active and i.updated_at='2022-05-06T07:08:09Z') then
    raise exception 'incomplete inactive legacy product was discarded, filled or activated';
  end if;
  select count(*),max(s.total),max(s.amount_received),max(s.change),max(s.date_iso),max(s.created_at)
  into v_sale_count,v_total,v_received,v_change,v_date,v_created
  from public.sales as s where s.id='legacy-sale-synthetic';
  if v_sale_count <> 1 or v_total <> 100 or v_received <> 120 or v_change <> 20 or v_date <> '2024-02-03T04:05:06Z' or v_created <> '2024-02-03T04:05:07Z' then
    raise exception 'legacy sale history was not preserved; count %, total %, received %, change %, date %, created %',v_sale_count,v_total,v_received,v_change,v_date,v_created;
  end if;
  if (select s.lines from public.sales as s where s.id='legacy-sale-synthetic') <> '[{"product_id":"legacy-synthetic","name":"Synthetic Legacy Product","quantity":1,"unit_price":100}]'::jsonb then
    raise exception 'legacy sale source reference/line snapshot was changed';
  end if;
  if exists(select 1 from public.product_variants as pv where pv.item_id in ('legacy-synthetic','legacy-synthetic-archived','legacy-synthetic-incomplete')) then
    raise exception 'legacy products were silently converted to approved inventory variants';
  end if;
  if exists(select 1 from public.inventory_balances as ib join public.product_variants as pv on pv.id=ib.product_variant_id where pv.item_id='legacy-synthetic' and (ib.sealed_packs<>0 or ib.loose_pieces<>0 or ib.individual_units<>0)) then
    raise exception 'legacy migration fabricated opening stock';
  end if;
  select lim.review_status into v_review_status
  from public.legacy_id_mappings as lim
  where lim.legacy_type='item' and lim.legacy_id='legacy-synthetic';
  if v_review_status is not null and v_review_status='approved' then raise exception 'legacy product was silently treated as approved'; end if;
  if exists(select 1 from public.inventory_movements as im where im.source_id='legacy-sale-synthetic') then raise exception 'legacy sale created an inventory movement'; end if;
  if exists(select 1 from public.cash_movements as cm where cm.source_id='legacy-sale-synthetic') then raise exception 'legacy sale created a cash movement'; end if;
  if exists(select 1 from public.sale_lines as sl where sl.sale_id='legacy-sale-synthetic') then raise exception 'legacy sale generated trusted sale lines'; end if;
  if exists(select 1 from public.sale_payments as sp where sp.sale_id='legacy-sale-synthetic') then raise exception 'legacy sale generated a payment record'; end if;
  if exists(select 1 from public.audit_events as ae where ae.entity_id in ('legacy-sale-synthetic','legacy-synthetic','legacy-synthetic-archived','legacy-synthetic-incomplete')) then raise exception 'legacy history generated audit effects'; end if;
  if exists(select 1 from public.operation_idempotency as oi where oi.result_id='legacy-sale-synthetic') then raise exception 'legacy sale was replayed as a trusted operation'; end if;
  if exists(select 1 from public.inventory_cost_pools as cp join public.product_variants as pv on pv.id=cp.product_variant_id where pv.item_id in ('legacy-synthetic','legacy-synthetic-archived','legacy-synthetic-incomplete')) then raise exception 'legacy migration fabricated acquisition cost'; end if;
end $$;
rollback;
