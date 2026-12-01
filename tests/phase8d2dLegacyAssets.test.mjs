import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (name) => fs.readFileSync(new URL(`../supabase/testing/${name}`, import.meta.url), 'utf8');
const runner = fs.readFileSync(new URL('../scripts/phase8d2d-legacy-verify.ps1', import.meta.url), 'utf8');

test('populated legacy fixture preserves active, archived and historical payment data', () => {
  const fixture = read('legacy_synthetic_baseline.sql');
  const assertions = read('phase8d2d_legacy_assertions.sql');
  assert.match(fixture, /legacy-synthetic-archived/);
  assert.match(fixture, /2024-02-03T04:05:06Z/);
  assert.match(fixture, /100,120,20/);
  assert.match(assertions, /archived legacy product was changed or reactivated/);
  assert.match(assertions, /legacy sale history was not preserved/);
  assert.match(assertions, /legacy sale generated a payment record/);
  assert.match(assertions, /legacy migration fabricated acquisition cost/);
  assert.match(assertions, /rollback;/i);
});

test('legacy fixtures provide isolated auth prerequisites and incomplete history', () => {
  for (const name of ['phase8d2d_empty_prerequisite.sql', 'legacy_synthetic_baseline.sql']) {
    const sql = read(name);
    assert.match(sql, /create schema if not exists auth/);
    assert.match(sql, /create table if not exists auth\.users/);
    assert.match(sql, /create or replace function auth\.uid\(\)/);
  }
  const baseline = read('legacy_synthetic_baseline.sql');
  const assertions = read('phase8d2d_legacy_assertions.sql');
  assert.match(baseline, /legacy-synthetic-incomplete/);
  assert.match(assertions, /incomplete inactive legacy product/);
  assert.match(assertions, /legacy sale source reference\/line snapshot was changed/);
});

test('legacy runner targets only new isolated databases and applies 001-015 once', () => {
  assert.match(runner, /ValidateSet\('fresh','populated'\)/);
  assert.match(runner, /crystal_pos_fresh_8d2d/);
  assert.match(runner, /crystal_pos_legacy_8d2d/);
  assert.match(runner, /Database \$database already exists; refusing to reapply migrations/);
  for (const migration of ['001_schema','004_domain_completion','002_security','005_trusted_infrastructure','006_trusted_inventory_checkout','007_trusted_returns','008_trusted_purchases','009_trusted_finance','010_trusted_rpc_permissions','011_security_hardening','012_cashier_catalog_boundary','013_transaction_financial_integrity','014_acquisition_precision_normalization','015_monetary_validation_consistency']) {
    assert.match(runner, new RegExp(`${migration}\\.sql`));
  }
  assert.doesNotMatch(runner, /dropdb|DROP DATABASE|Remove-Item|TRUNCATE/);
});

test('fresh target assertions verify functions, RLS, ACLs and empty state', () => {
  const sql = read('phase8d2d_legacy_fresh_assertions.sql');
  assert.match(sql, /trusted_finalize_purchase\(jsonb\)/);
  assert.match(sql, /relrowsecurity/);
  assert.match(sql, /has_table_privilege/);
  assert.match(sql, /has_function_privilege/);
  assert.match(sql, /fresh target contains fabricated business or financial rows/);
  assert.match(sql, /rollback;/i);
});
