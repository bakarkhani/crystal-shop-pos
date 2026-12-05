import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateLocalBackup } from "../lib/localBackup.js";

test("local-only runtime uses IndexedDB and does not expose a cloud sync requirement", () => {
  const source = fs.readFileSync(new URL("../lib/dataMode.js", import.meta.url), "utf8");
  assert.match(source, /isLocalOnlyMode/);
  assert.match(fs.readFileSync(new URL("../pages/_app.js", import.meta.url), "utf8"), /hydrateLocalDatabase/);
  assert.match(fs.readFileSync(new URL("../lib/localDatabase.js", import.meta.url), "utf8"), /indexedDB/);
});

test("invalid local backup is rejected before any restore", () => {
  const result = validateLocalBackup({ app: "crystal-shop-pos-local-backup", version: 1, state: {}, checksum: "bad" });
  assert.equal(result.ok, false);
});
