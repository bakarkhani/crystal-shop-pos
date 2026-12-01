import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const runner = fs.readFileSync("scripts/phase8d3-register-close-e2e.ps1", "utf8");
const browser = fs.readFileSync("tests/browser/registerClosing.real.acceptance.mjs", "utf8");

test("real close acceptance targets only its dedicated local Supabase stack", () => {
  assert.match(runner, /crystal-pos-db-register-close-e2e/);
  assert.match(runner, /57421/); assert.match(runner, /57422/);
  assert.doesNotMatch(runner, /db reset|drop database|volume rm/i);
  assert.match(runner, /Refusing unexpected disposable project identity/);
});

test("real browser close aborts only the first network request then reaches the gateway", () => {
  assert.match(browser, /route\.abort\("connectionfailed"\)/);
  assert.match(browser, /return route\.continue\(\)/);
  assert.doesNotMatch(browser, /route\.fulfill/);
  assert.match(browser, /replay\.status, 200/);
  assert.match(browser, /conflict\.body\.code, "23505"/);
  assert.match(browser, /denied\.status, 403/);
});

test("consumed acceptance evidence resumes read-only and checks exact persisted effects", () => {
  assert.match(runner, /\$resumeEvidence/);
  assert.match(runner, /pre-register-close-e2e-\*\.dump/);
  assert.match(runner, /1\|1\|1\|1\|0\|1\|1/);
  assert.match(runner, /movement_type='opening'.*signed_amount=20/);
});
