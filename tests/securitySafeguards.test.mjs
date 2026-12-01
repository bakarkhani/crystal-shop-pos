import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLOUD_WRITES_ENABLED, upsertCloudItems, insertSalesIgnoringDuplicates, setStaffMember, fetchExistingSaleIds } from "../lib/supabase.js";
import { syncEngine, createSyncEngine } from "../lib/sync.js";

test("application cloud write entry points fail closed before any network operation", async () => {
  assert.equal(CLOUD_WRITES_ENABLED, false);
  for (const r of await Promise.all([upsertCloudItems([]), insertSalesIgnoringDuplicates([]), setStaffMember({}), fetchExistingSaleIds(["synthetic-sale"])])) {
    assert.equal(r.ok, false);
    assert.match(r.reason, /disabled/);
  }
  assert.equal((await syncEngine.syncNow()).ok, false);
});

test("starting an engine never installs automatic replay listeners or timers", () => {
  const engine = createSyncEngine({ enabled: true, getSalesFn: () => [], getAuthState: () => ({}), storage: null });
  engine.start(new Proxy({}, { get() { throw new Error("Automatic replay must not access the browser"); } }));
  engine.stop();
});

test("financial history is owner-only and public rendering omits internal notes", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.match(read("../pages/sales.js"), /RequireAuth role="owner"/);
  assert.ok(!read("../pages/index.js").includes("i.note"));
  assert.match(read("../public/sw.js"), /url.pathname.startsWith\("\/api\/"\)/);
});
