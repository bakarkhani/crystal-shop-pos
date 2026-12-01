import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const asset = (name) => fs.readFileSync(new URL(`../supabase/testing/${name}`, import.meta.url), 'utf8');

test('Phase 8D.2D lock holders expose database-observable session identity', () => {
  for (const name of [
    'phase8d2d_operation_lock_holder.sql',
    'phase8d2d_return_lock_holder.sql',
    'phase8d2d_supplier_payment_lock_holder.sql',
    'phase8d2d_purchase_lock_holder.sql',
    'phase8d2d_register_open_lock_holder.sql',
    'phase8d2d_cash_adjustment_lock_holder.sql',
    'phase8d2d_close_register_lock_holder.sql',
    'phase8d2d_multi_product_lock_holder.sql',
  ]) {
    const sql = asset(name);
    assert.match(sql, /application_name/);
    assert.match(sql, /pg_backend_pid\(\)/);
    assert.match(sql, /pg_advisory_xact_lock/);
    assert.match(sql, /statement_timeout='45s'/);
  }
});

test('multi-product holder executes the real reversed-order checkout contract', () => {
  const sql = asset('phase8d2d_multi_product_lock_holder.sql');
  assert.match(sql, /trusted_checkout/);
  assert.match(sql, /jsonb_build_array/);
  assert.match(sql, /variant_id_1/);
  assert.match(sql, /variant_id_2/);
  assert.doesNotMatch(sql, /\(:'lines'\)::jsonb/);
  assert.match(sql, /lock_variant_id/);
});

test('remaining checkout sessions construct JSON from scalar psql variables', () => {
  for (const name of [
    'phase8d2d_checkout_session.sql',
    'phase8d2d_operation_lock_holder.sql',
    'phase8d2d_dual_checkout_session.sql',
    'phase8d2d_multi_product_lock_holder.sql',
  ]) {
    const sql = asset(name);
    assert.match(sql, /jsonb_build_object/);
    assert.doesNotMatch(sql, /\(:'lines'\)::jsonb/);
  }
  const dual = asset('phase8d2d_dual_checkout_session.sql');
  assert.match(dual, /variant_id_1/);
  assert.match(dual, /variant_id_2/);
  assert.doesNotMatch(dual, /nullif\(:'variant_id_2',''\)/);
  assert.doesNotMatch(dual, /case when/);
  assert.equal((dual.match(/product_variant_id/g) || []).length, 2);
  const single = asset('phase8d2d_checkout_session.sql');
  assert.equal((single.match(/product_variant_id/g) || []).length, 1);
  assert.match(single, /'payment_method',:'payment_method'/);
  assert.doesNotMatch(single, /variant_id_2/);
});

test('conflict retry fixture uses unique unconsumed identifiers and exact cost state', () => {
  const sql = asset('phase8d2d_conflict_retry2_fixture.sql');
  assert.match(sql, /000000000062/);
  assert.match(sql, /8d2d-conflict-retry2-item/);
  assert.match(sql, /known_quantity,unknown_quantity,known_value,average_unit_cost/);
  assert.match(sql, /values \('40000000-0000-0000-0000-000000000062','pack',1,0,10,10\)/);
  assert.doesNotMatch(sql, /000000000061/);
});

test('remaining session SQL declares the scalar variables supplied by the runner', () => {
  const contracts = {
    'phase8d2d_checkout_session.sql': ['operation_id', 'actor_id', 'payment_method', 'variant_id'],
    'phase8d2d_dual_checkout_session.sql': ['operation_id', 'actor_id', 'payment_method', 'variant_id_1', 'variant_id_2'],
    'phase8d2d_return_session.sql': ['operation_id', 'actor_id', 'sale_id', 'sale_line_id', 'quantity'],
    'phase8d2d_supplier_payment_session.sql': ['operation_id', 'actor_id', 'purchase_id', 'amount'],
    'phase8d2d_purchase_finalize_session.sql': ['operation_id', 'actor_id', 'supplier_id', 'variant_id'],
    'phase8d2d_register_open_session.sql': ['operation_id', 'actor_id', 'register_reference', 'opening_cash'],
    'phase8d2d_cash_adjustment_session.sql': ['operation_id', 'actor_id', 'session_id', 'movement_type', 'amount'],
    'phase8d2d_close_register_session.sql': ['operation_id', 'actor_id', 'session_id', 'counted_cash', 'reason'],
  };
  for (const [name, required] of Object.entries(contracts)) {
    const sql = asset(name);
    const variables = new Set([...sql.matchAll(/:'([a-zA-Z0-9_]+)'/g)].map((match) => match[1]));
    assert.deepEqual([...variables].sort(), [...required].sort(), `${name} variable contract changed`);
  }
});

test('remaining lock-holder SQL exposes explicit scalar variable contracts', () => {
  const contracts = {
    'phase8d2d_operation_lock_holder.sql': ['operation_id', 'actor_id', 'payment_method', 'variant_id'],
    'phase8d2d_return_lock_holder.sql': ['operation_id', 'actor_id', 'sale_id', 'sale_line_id', 'variant_id', 'quantity'],
    'phase8d2d_supplier_payment_lock_holder.sql': ['operation_id', 'actor_id', 'purchase_id', 'amount'],
    'phase8d2d_purchase_lock_holder.sql': ['operation_id', 'actor_id', 'supplier_id', 'variant_id'],
    'phase8d2d_register_open_lock_holder.sql': ['operation_id', 'actor_id', 'register_reference', 'opening_cash'],
    'phase8d2d_cash_adjustment_lock_holder.sql': ['operation_id', 'actor_id', 'session_id'],
    'phase8d2d_close_register_lock_holder.sql': ['operation_id', 'actor_id', 'session_id', 'counted_cash', 'reason'],
    'phase8d2d_multi_product_lock_holder.sql': ['operation_id', 'actor_id', 'lock_variant_id', 'variant_id_1', 'variant_id_2'],
  };
  for (const [name, required] of Object.entries(contracts)) {
    const sql = asset(name);
    const variables = new Set([...sql.matchAll(/:'([a-zA-Z0-9_]+)'/g)].map((match) => match[1]));
    assert.deepEqual([...variables].sort(), [...required].sort(), `${name} variable contract changed`);
  }
});
