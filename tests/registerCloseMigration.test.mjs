import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("prepared register-close migration adds replay and audit while the gateway stays blocked", async () => {
  const sql = await fs.readFile(new URL("../supabase/phase-8d/017_register_close_idempotency_audit.sql", import.meta.url), "utf8");
  const gateway = await fs.readFile(new URL("../lib/server/trustedRpc.js", import.meta.url), "utf8");
  assert.match(sql, /trusted_reserve_operation\(v_operation, 'register\.close'/);
  assert.match(sql, /trusted_record_audit[\s\S]*'register_close'/);
  assert.match(sql, /trusted_complete_operation/);
  assert.match(sql, /trusted_manage_staff\(jsonb\).*prerequisites are missing/s);
  assert.match(sql, /jsonb_typeof\(p_request\) <> 'object'/);
  assert.match(sql, /jsonb_object_keys\(p_request\)/);
  assert.match(sql, /invalid_text_representation[\s\S]*errcode = '22023'/);
  assert.match(sql, /'opened_by',v_session\.opened_by,'closed_by',v_actor/);
  assert.match(sql, /revoke all on function public\.trusted_close_register\(uuid,uuid,numeric,text\)/);
  assert.match(sql, /trusted_close_register\(jsonb\) from public, anon, authenticated, service_role/);
  assert.match(sql, /grant execute on function public\.trusted_close_register\(jsonb\) to authenticated/);
  assert.match(gateway, /featureFlag: "POS_REGISTER_CLOSE_ENABLED"/);
  assert.match(gateway, /blockedReason: "Register closing is disabled until isolated operational acceptance/);
});

test("register-close acceptance assets cover replay, conflict, authorization and concurrency", async () => {
  const assertions = await fs.readFile(new URL("../supabase/testing/phase8d3_register_close_017_assertions.sql", import.meta.url), "utf8");
  const runner = await fs.readFile(new URL("../scripts/phase8d3-accept-register-close-017.ps1", import.meta.url), "utf8");
  assert.match(assertions, /identical retry changed its stored result/);
  assert.match(assertions, /conflicting register close retry unexpectedly succeeded/);
  assert.match(assertions, /cashier register close unexpectedly succeeded/);
  assert.match(assertions, /legacy positional register close remains executable/);
  assert.match(runner, /pg_blocking_pids/);
  assert.match(runner, /55P03|40P01/);
  assert.match(runner, /trusted_close_register\(jsonb\)'\) is not null[\s\S]*postgres\|true\|false/);
  assert.match(runner, /pg_dump','-Fc','--no-owner','--no-privileges'[\s\S]*'-n','public'/);
  assert.match(runner, /pg_dump','-Fc','--no-owner','--no-privileges'[\s\S]*'-t','auth\.users'/);
  assert.match(runner, /createdb','-T','template0'/);
  assert.match(runner, /pg_restore','--exit-on-error','--no-owner','--no-privileges'/);
  assert.doesNotMatch(runner, /dropdb|DROP DATABASE|db reset/i);
});
