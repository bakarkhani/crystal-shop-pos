import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../scripts/phase8d2d-remaining-concurrency.ps1', import.meta.url), 'utf8');

test('Phase 8D.2D runner defaults to the explicit all scenario', () => {
  assert.match(source, /ValidateSet\('all','replay','replay-retry','replay-verify','conflict','actor','returns','payments','purchase','register-open','register-close-cash','multi-product'\)/);
  assert.match(source, /\[string\]\$Scenario\s*=\s*'all'/);
});

test('Phase 8D.2D runner cannot PASS an empty or unknown scenario', () => {
  assert.match(source, /default \{ throw "scenario '\$Scenario' was not executed" \}/);
  assert.match(source, /if\(\$Scenario -eq 'all'\)/);
  assert.match(source, /summary\.Count -ne \$batch\.Count/);
});

test('Phase 8D.2D runner executes the corrected purchase and register races', () => {
  assert.match(source, /phase8d2d_purchase_lock_holder\.sql/);
  assert.match(source, /Run-CloseOrder/);
  assert.doesNotMatch(source, /purchase finalization scenario is NOT EXECUTED/);
  assert.doesNotMatch(source, /register close versus cash movement scenario is NOT EXECUTED/);
});

test('Phase 8D.2D remaining scenarios use deterministic holders and valid operation IDs', () => {
  assert.match(source, /phase8d2d_return_lock_holder\.sql/);
  assert.match(source, /phase8d2d_supplier_payment_lock_holder\.sql/);
  assert.match(source, /phase8d2d_register_open_lock_holder\.sql/);
  assert.match(source, /phase8d2d_multi_product_lock_holder\.sql/);
  assert.match(source, /Wait-HolderLock \$first \$x/);
  assert.doesNotMatch(source, /0000000000(?:511|512|513|514|515|516|614)/);
});

test('Phase 8D.2D pair returns expected business rejections for scenario validation', () => {
  assert.doesNotMatch(source, /session SQL failure after contention/);
  assert.match(source, /Require-OneSuccessOneFailure \$r '23505' 'operation ID was reused with a different request'/);
  assert.match(source, /Require-OneSuccessOneFailure \$r '42501' 'operation is not available'/);
  assert.match(source, /Require-OneSuccessOneFailure \$r '23514' 'return quantity exceeds sold quantity'/);
  assert.match(source, /Require-OneSuccessOneFailure \$r '23514' 'payment exceeds outstanding balance'/);
});

test('Phase 8D.2D all mode preserves replay evidence and reports unexecuted scenarios', () => {
  assert.match(source, /\$batch=@\('replay-verify','conflict'/);
  assert.match(source, /Status='NOT_EXECUTED'/);
  assert.match(source, /remaining batch fixtures are already committed; do not use -Prepare/);
  assert.match(source, /\[string\]\$ResumeFrom/);
  assert.match(source, /-ResumeFrom is valid only with -Scenario all/);
});

test('conflict retry preserves 0502 and 0611 and uses scalar SQL arguments for 0612', () => {
  assert.match(source, /Assert-ConsumedConflictCheckout/);
  assert.match(source, /Read-only consumed conflict \$label evidence/);
  assert.match(source, /PrepareConflictRetry/);
  assert.match(source, /000000000502/);
  assert.match(source, /000000000611/);
  assert.match(source, /000000000612/);
  assert.match(source, /000000000062/);
  assert.match(source, /phase8d2d_checkout_session\.sql' @\{operation_id=\$op;actor_id=.*payment_method='bank';variant_id=\$variant/);
  assert.doesNotMatch(source, /lines='\[\{/);
  assert.doesNotMatch(source, /;lines=\$/);
  assert.doesNotMatch(source, /variant_id_2=''/);
});

test('multi-product scenario passes only scalar variant identifiers', () => {
  assert.match(source, /variant_id_1=\$variantA;variant_id_2=\$variantB/);
  assert.match(source, /variant_id_1=\$variantB;variant_id_2=\$variantA/);
  assert.doesNotMatch(source, /lines=\$a/);
  assert.doesNotMatch(source, /lines=\$b/);
});

test('runner enforces explicit nonempty scalar contracts before starting SQL jobs', () => {
  assert.match(source, /\$sessionContracts=@\{/);
  assert.match(source, /phase8d2d_checkout_session\.sql'=@\('operation_id','actor_id','payment_method','variant_id'\)/);
  assert.match(source, /phase8d2d_dual_checkout_session\.sql'=@\('operation_id','actor_id','payment_method','variant_id_1','variant_id_2'\)/);
  assert.match(source, /IsNullOrWhiteSpace/);
  assert.match(source, /invalid scalar parameters for \$file/);
  assert.match(source, /unexpected=/);
});

test('every runner Session invocation supplies its SQL contract names', () => {
  const contracts = {
    'phase8d2d_checkout_session.sql': ['actor_id', 'operation_id', 'payment_method', 'variant_id'],
    'phase8d2d_dual_checkout_session.sql': ['actor_id', 'operation_id', 'payment_method', 'variant_id_1', 'variant_id_2'],
    'phase8d2d_operation_lock_holder.sql': ['actor_id', 'operation_id', 'payment_method', 'variant_id'],
    'phase8d2d_return_session.sql': ['actor_id', 'operation_id', 'quantity', 'sale_id', 'sale_line_id'],
    'phase8d2d_return_lock_holder.sql': ['actor_id', 'operation_id', 'quantity', 'sale_id', 'sale_line_id', 'variant_id'],
    'phase8d2d_supplier_payment_session.sql': ['actor_id', 'amount', 'operation_id', 'purchase_id'],
    'phase8d2d_supplier_payment_lock_holder.sql': ['actor_id', 'amount', 'operation_id', 'purchase_id'],
    'phase8d2d_purchase_finalize_session.sql': ['actor_id', 'operation_id', 'supplier_id', 'variant_id'],
    'phase8d2d_purchase_lock_holder.sql': ['actor_id', 'operation_id', 'supplier_id', 'variant_id'],
    'phase8d2d_register_open_session.sql': ['actor_id', 'opening_cash', 'operation_id', 'register_reference'],
    'phase8d2d_register_open_lock_holder.sql': ['actor_id', 'opening_cash', 'operation_id', 'register_reference'],
    'phase8d2d_cash_adjustment_session.sql': ['actor_id', 'amount', 'movement_type', 'operation_id', 'session_id'],
    'phase8d2d_cash_adjustment_lock_holder.sql': ['actor_id', 'operation_id', 'session_id'],
    'phase8d2d_close_register_session.sql': ['actor_id', 'counted_cash', 'operation_id', 'reason', 'session_id'],
    'phase8d2d_close_register_lock_holder.sql': ['actor_id', 'counted_cash', 'operation_id', 'reason', 'session_id'],
    'phase8d2d_multi_product_lock_holder.sql': ['actor_id', 'lock_variant_id', 'operation_id', 'variant_id_1', 'variant_id_2'],
  };
  const calls = [...source.matchAll(/Session '([^']+)' @\{([^}]+)\}/g)];
  assert.ok(calls.length >= 16, 'expected all remaining holder and contender calls');
  for (const [, file, body] of calls) {
    assert.ok(contracts[file], `unregistered test contract ${file}`);
    const supplied = [...body.matchAll(/([a-zA-Z0-9_]+)=/g)].map((match) => match[1]).sort();
    assert.deepEqual([...new Set(supplied)], contracts[file], `${file} runner parameters differ`);
  }
});

test('Phase 8D.2D runner fails closed when contention evidence is absent', () => {
  assert.match(source, /No blocking pair observed/);
  assert.match(source, /no actual pg_blocking_pids contention observed for/);
  assert.match(source, /Complete stdout\/stderr/);
  assert.match(source, /session SQL failure before contention/);
  assert.match(source, /\$Prepare/);
  assert.match(source, /refusing to replay committed fixtures/);
});

test('Phase 8D.2D replay readiness is database-observable', () => {
  assert.match(source, /Wait-HolderLock/);
  assert.match(source, /pg_stat_activity/);
  assert.match(source, /pg_locks/);
  assert.match(source, /expectedBlockerPid/);
  assert.match(source, /replay-retry/);
  assert.match(source, /PrepareReplayRetry/);
  assert.match(source, /holder SQL failure before live-lock readiness/);
  assert.match(source, /Read-only consumed replay evidence/);
});

test('Phase 8D.2D committed replay verification is read-only and fail closed', () => {
  assert.match(source, /if\(\$Scenario -eq 'replay-verify'\)/);
  assert.match(source, /replay-verify is read-only and does not accept preparation switches/);
  assert.match(source, /Replay final-state summary/);
  assert.match(source, /count\(\*\) from public\.operation_idempotency/);
  assert.match(source, /count\(\*\) from public\.inventory_movements/);
  assert.match(source, /count\(\*\) from public\.sale_payments/);
  assert.match(source, /count\(\*\) from public\.audit_events/);
  assert.match(source, /Assert-Phase8D2DEquivalentCheckoutResults/);
  assert.match(source, /Assert-Phase8D2DReplayStateSummary/);
});
