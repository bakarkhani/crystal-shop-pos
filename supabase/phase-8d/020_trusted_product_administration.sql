-- Phase 8D.3: owner-only, idempotent product/variant/price administration.
-- PREPARED ONLY. Apply after 019 to an approved isolated target first.
begin;

do $$
begin
  if to_regclass('public.items') is null
     or to_regclass('public.product_variants') is null
     or to_regclass('public.product_prices') is null
     or to_regprocedure('public.trusted_reserve_operation(uuid,text,text)') is null
     or to_regprocedure('public.trusted_complete_operation(uuid,jsonb,text,text)') is null then
    raise exception 'migration 020 prerequisites are missing';
  end if;
end $$;

alter table public.product_variants add column if not exists primary_selling_unit text
  check (primary_selling_unit is null or primary_selling_unit in ('pack','loose','unit'));

drop policy if exists items_staff_read on public.items;
create policy items_staff_read on public.items for select to authenticated
  using ((select public.is_owner()) or ((select public.is_active_staff()) and coalesce(active, true)));

drop policy if exists variants_staff_read on public.product_variants;
create policy variants_staff_read on public.product_variants for select to authenticated
  using ((select public.is_owner()) or ((select public.is_active_staff()) and approval_status = 'approved' and active));

create unique index if not exists product_variants_sku_ci_unique
  on public.product_variants (lower(btrim(sku)))
  where sku is not null and btrim(sku) <> '';
create unique index if not exists product_variants_barcode_ci_unique
  on public.product_variants (lower(btrim(barcode)))
  where barcode is not null and btrim(barcode) <> '';

create or replace function public.trusted_manage_product(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_actor uuid:=public.trusted_require_owner();
  v_op uuid;
  v_action text:=p_request->>'action';
  v_item_id text;
  v_variant_id uuid;
  v_item public.items%rowtype;
  v_variant public.product_variants%rowtype;
  v_expected_item timestamptz;
  v_expected_variant timestamptz;
  v_name text:=nullif(trim(p_request->>'name'),'');
  v_category text:=nullif(trim(p_request->>'category'),'');
  v_brand text:=nullif(trim(p_request->>'brand'),'');
  v_size text:=nullif(trim(p_request->>'size'),'');
  v_sku text:=nullif(trim(p_request->>'sku'),'');
  v_barcode text:=nullif(trim(p_request->>'barcode'),'');
  v_pieces integer;
  v_unit text:=p_request->>'selling_unit';
  v_price numeric;
  v_active boolean;
  v_reserved record;
  v_prices public.product_prices%rowtype;
  v_result jsonb;
begin
  if p_request is null or jsonb_typeof(p_request)<>'object'
     or exists(select 1 from jsonb_object_keys(p_request) k where k not in
       ('operation_id','action','item_id','product_variant_id','name','category','brand','size','pieces_per_pack','sku','barcode','selling_unit','selling_price','active','expected_item_updated_at','expected_variant_updated_at'))
     or p_request->>'operation_id' is null or p_request->>'action' is null then
    raise exception 'invalid product administration request' using errcode='22023';
  end if;
  begin
    v_op:=nullif(p_request->>'operation_id','')::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid product administration request' using errcode='22023';
  end;
  begin
    v_pieces:=nullif(p_request->>'pieces_per_pack','')::integer;
    v_price:=public.trusted_money((p_request->>'selling_price')::numeric,true);
    v_active:=coalesce((p_request->>'active')::boolean,true);
  exception when invalid_text_representation or data_exception then
    raise exception 'invalid product administration request' using errcode='22023';
  end;
  if v_op is null or v_action not in ('create','update') or v_name is null or v_category is null
     or length(v_name)>160 or length(v_category)>80 or length(coalesce(v_brand,''))>120 or length(coalesce(v_size,''))>80
     or length(coalesce(v_sku,''))>120 or length(coalesce(v_barcode,''))>120
     or v_unit not in ('pack','loose','unit') or v_price<=0 or (v_unit='pack' and coalesce(v_pieces,0)<=0)
     or (v_pieces is not null and v_pieces<=0) then
    raise exception 'invalid product administration request' using errcode='22023';
  end if;

  select * into v_reserved from public.trusted_reserve_operation(v_op,'product.'||v_action,md5(p_request::text));
  if v_reserved.already_completed then return v_reserved.stored_result; end if;

  -- Advisory keys make case-insensitive SKU/barcode checks safe under concurrent creates/updates.
  perform public.trusted_lock_entities(array[
    'catalog-item:'||coalesce(p_request->>'item_id','new:'||v_op::text),
    'catalog-sku:'||lower(coalesce(v_sku,'')),
    'catalog-barcode:'||lower(coalesce(v_barcode,''))
  ]);

  if v_action='create' then
    if p_request ? 'item_id' or p_request ? 'product_variant_id' then
      raise exception 'new product identifiers are server assigned' using errcode='22023';
    end if;
    v_item_id:='product-'||v_op::text;
    v_variant_id:=v_op;
  else
    v_item_id:=nullif(p_request->>'item_id','');
    v_variant_id:=nullif(p_request->>'product_variant_id','')::uuid;
    if v_item_id is null or v_variant_id is null or not exists(
      select 1 from public.product_variants where id=v_variant_id and item_id=v_item_id
    ) then raise exception 'existing product and variant are required' using errcode='22023'; end if;
    begin
      v_expected_item:=nullif(p_request->>'expected_item_updated_at','')::timestamptz;
      v_expected_variant:=nullif(p_request->>'expected_variant_updated_at','')::timestamptz;
    exception when invalid_text_representation then
      raise exception 'invalid product revision' using errcode='22023';
    end;
    if v_expected_item is null or v_expected_variant is null then
      raise exception 'product revisions are required for updates' using errcode='22023';
    end if;
    select * into v_item from public.items where id=v_item_id for update;
    select * into v_variant from public.product_variants where id=v_variant_id for update;
    if v_item.updated_at <> v_expected_item or v_variant.updated_at <> v_expected_variant then
      raise exception 'product changed by another device' using errcode='40908';
    end if;
    if v_variant.pieces_per_pack is distinct from v_pieces
       and (exists(select 1 from public.inventory_balances where product_variant_id=v_variant_id)
         or exists(select 1 from public.inventory_movements where product_variant_id=v_variant_id)
         or exists(select 1 from public.purchase_invoice_lines where product_variant_id=v_variant_id)
         or exists(select 1 from public.sale_lines where product_variant_id=v_variant_id)) then
      raise exception 'pack quantity cannot change after stock or transaction history exists' using errcode='55000';
    end if;
  end if;

  if v_sku is not null and exists(select 1 from public.product_variants where lower(trim(sku))=lower(v_sku) and id<>v_variant_id) then
    raise exception 'SKU is already assigned' using errcode='23505';
  end if;
  if v_barcode is not null and exists(select 1 from public.product_variants where lower(trim(barcode))=lower(v_barcode) and id<>v_variant_id) then
    raise exception 'barcode is already assigned' using errcode='23505';
  end if;

  if v_action='create' then
    insert into public.items(id,name,brand,category,size,price,note,active,updated_at)
    values(v_item_id,v_name,v_brand,v_category,v_size,v_price,'',v_active,clock_timestamp());
    insert into public.product_variants(id,item_id,brand,diaper_size,pieces_per_pack,sku,barcode,primary_selling_unit,approval_status,active,updated_at)
    values(v_variant_id,v_item_id,v_brand,v_size,v_pieces,v_sku,v_barcode,v_unit,case when v_active then 'approved' else 'archived' end,v_active,clock_timestamp());
    insert into public.product_prices(product_variant_id,regular_pack,regular_loose,regular_unit,approved,updated_at)
    values(v_variant_id,case when v_unit='pack' then v_price end,case when v_unit='loose' then v_price end,case when v_unit='unit' then v_price end,v_active,clock_timestamp());
  else
    select * into v_prices from public.product_prices where product_variant_id=v_variant_id for update;
    if found and ((v_unit='pack' and v_prices.minimum_pack is not null and v_price<v_prices.minimum_pack)
      or (v_unit='loose' and v_prices.minimum_loose is not null and v_price<v_prices.minimum_loose)) then
      raise exception 'selling price is below the configured minimum' using errcode='22023';
    end if;
    update public.items set name=v_name,brand=v_brand,category=v_category,size=v_size,price=v_price,active=v_active,updated_at=clock_timestamp() where id=v_item_id;
    update public.product_variants set brand=v_brand,diaper_size=v_size,pieces_per_pack=v_pieces,sku=v_sku,barcode=v_barcode,primary_selling_unit=v_unit,
      approval_status=case when v_active then 'approved' else 'archived' end,active=v_active,updated_at=clock_timestamp() where id=v_variant_id;
    insert into public.product_prices(product_variant_id,regular_pack,regular_loose,regular_unit,approved,updated_at)
    values(v_variant_id,case when v_unit='pack' then v_price end,case when v_unit='loose' then v_price end,case when v_unit='unit' then v_price end,v_active,clock_timestamp())
    on conflict(product_variant_id) do update set
      regular_pack=case when v_unit='pack' then v_price else public.product_prices.regular_pack end,
      regular_loose=case when v_unit='loose' then v_price else public.product_prices.regular_loose end,
      regular_unit=case when v_unit='unit' then v_price else public.product_prices.regular_unit end,
      approved=v_active,updated_at=clock_timestamp();
  end if;

  v_result:=jsonb_build_object('item_id',v_item_id,'product_variant_id',v_variant_id,'name',v_name,'category',v_category,'brand',v_brand,
    'size',v_size,'pieces_per_pack',v_pieces,'sku',v_sku,'barcode',v_barcode,'selling_unit',v_unit,'selling_price',v_price,'active',v_active);
  perform public.trusted_record_audit(v_op,'product_'||v_action,'product_variant',v_variant_id::text,jsonb_build_object('item_id',v_item_id,'active',v_active));
  perform public.trusted_complete_operation(v_op,v_result,'product_variant',v_variant_id::text);
  return v_result;
end $$;

revoke all on function public.trusted_manage_product(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.trusted_manage_product(jsonb) to authenticated;
comment on function public.trusted_manage_product(jsonb) is 'Owner-only idempotent catalog metadata and approved selling-price management. Never mutates stock or acquisition cost.';

commit;
