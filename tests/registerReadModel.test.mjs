import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createProtectedReadHandler } from "../lib/server/access.js";
import { parseCurrentRegister } from "../lib/registerRead.js";

const sessionId = "f1000000-0000-4000-8000-000000000001";
const movementId = "f1000000-0000-4000-8000-000000000002";
const timestamp = "2026-12-02T00:00:00.000Z";
const openModel = {
  session: {
    id: sessionId, register_reference: "main", opening_cash: 100, opened_at: timestamp, opened_by_name: "Synthetic Owner", status: "open",
    actual_closing_cash: null, expected_closing_cash: null, discrepancy: null, closed_at: null,
    actor: "must-not-leak",
  },
  expected_cash: 125,
  movements: [{ id: movementId, movement_type: "sale", signed_amount: 25, created_at: timestamp, source_id: "must-not-leak" }],
  reconciliation: null,
};

async function invoke(role = "owner", data = openModel) {
  const calls = [];
  const req = { method: "GET", headers: { authorization: "Bearer synthetic.token.signature", "x-pos-data-mode": "business" } };
  const res = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
  };
  const access = {
    status: 200,
    profile: { role },
    client: { rpc: async (...args) => { calls.push(args); return { data, error: null }; } },
  };
  const authorize = async (_request, options) => {
    calls.push(["authorize", options]);
    return role === "denied" ? { status: 403, body: { ok: false } } : access;
  };
  await createProtectedReadHandler("register", { authorize })(req, res);
  return { res, calls };
}

test("owner and cashier register reads use the caller-bound projection and safe fields", async () => {
  for (const role of ["owner", "staff"]) {
    const { res, calls } = await invoke(role);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls[0], ["authorize", { ownerOnly: false }]);
    assert.deepEqual(calls[1], ["get_current_register_projection"]);
    assert.equal(res.body.session.opening_cash, 100);
    assert.equal(res.body.session.opened_by_name, "Synthetic Owner");
    assert.equal(res.body.expected_cash, 125);
    assert.equal(res.body.session.actor, undefined);
    if (role === "owner") {
      assert.equal(res.body.movements[0].source_id, undefined);
      assert.equal(res.body.movements.length, 1);
    } else {
      assert.deepEqual(res.body.movements, []);
      assert.equal(res.body.reconciliation, null);
    }
    assert.equal(res.headers["Cache-Control"], "private, no-store, max-age=0");
  }
});

test("cashiers cannot receive closed cash totals, movement details or reconciliation", async () => {
  const closedModel = {
    session: { ...openModel.session, status: "closed", actual_closing_cash: 99, expected_closing_cash: 100, discrepancy: -1, closed_at: timestamp },
    expected_cash: 100,
    movements: openModel.movements,
    reconciliation: { expected_cash: 100, counted_cash: 99, discrepancy: -1, reason: "Till short", created_at: timestamp },
  };
  const { res } = await invoke("staff", closedModel);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.expected_cash, null);
  assert.equal(res.body.session.actual_closing_cash, null);
  assert.equal(res.body.session.expected_closing_cash, null);
  assert.equal(res.body.session.discrepancy, null);
  assert.equal(res.body.session.closed_at, null);
  assert.deepEqual(res.body.movements, []);
  assert.equal(res.body.reconciliation, null);
});

test("register read refuses unauthorized, demo and non-GET requests", async () => {
  const { res, calls } = await invoke("denied");
  assert.equal(res.statusCode, 403);
  assert.equal(calls.some(([name]) => name === "get_current_register"), false);

  const handler = createProtectedReadHandler("register", {
    authorize: async () => ({ status: 200, profile: { role: "owner" }, client: { rpc: async () => { throw new Error("must not query"); } } }),
  });
  const demoResponse = { setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ method: "GET", headers: { "x-pos-data-mode": "demo" } }, demoResponse);
  assert.equal(demoResponse.statusCode, 403);
  const methodResponse = { setHeader(name, value) { this[name] = value; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ method: "POST", headers: {} }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.Allow, "GET");
});

test("current register parser rejects missing expected cash and inconsistent reconciliation", () => {
  assert.throws(() => parseCurrentRegister({ ...openModel, expected_cash: null }), /Expected cash is missing/);
  const closed = {
    session: { ...openModel.session, status: "closed" },
    expected_cash: 100,
    movements: [],
    reconciliation: { expected_cash: 100, counted_cash: 99, discrepancy: 0, reason: "Short", created_at: timestamp },
  };
  assert.throws(() => parseCurrentRegister(closed), /Invalid register reconciliation/);
});

test("read migration limits financial detail to owners and exposes no write path", async () => {
  const sql = await fs.readFile(new URL("../supabase/phase-8d/018_current_register_read_model.sql", import.meta.url), "utf8");
  assert.match(sql, /create or replace function public\.get_current_register\(\)/i);
  assert.match(sql, /perform public\.trusted_require_active_staff\(\)/i);
  assert.match(sql, /case when v_owner then v_session\.actual_closing_cash end/i);
  assert.match(sql, /if v_owner then[\s\S]*from public\.register_reconciliations/i);
  assert.match(sql, /revoke all on function public\.get_current_register\(\) from public, anon, authenticated, service_role/i);
  assert.match(sql, /grant execute on function public\.get_current_register\(\) to authenticated/i);
  assert.doesNotMatch(sql, /\b(insert into|update public\.|delete from)\b/i);
  const openerSql = await fs.readFile(new URL("../supabase/phase-8d/019_register_opening_staff_projection.sql", import.meta.url), "utf8");
  assert.match(openerSql, /get_current_register_projection/);
  assert.match(openerSql, /get_current_register\(\)/);
  assert.match(openerSql, /grant execute on function public\.get_current_register_projection\(\) to authenticated/i);
  assert.doesNotMatch(openerSql, /\b(insert into|update public\.|delete from)\b/i);
});
