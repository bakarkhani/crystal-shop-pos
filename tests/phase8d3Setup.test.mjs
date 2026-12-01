import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("real local Supabase setup preserves Auth ownership and disables optional Windows analytics", async () => {
  const setup = await fs.readFile(new URL("../scripts/phase8d3-create-local-integration.ps1", import.meta.url), "utf8");
  const prerequisite = await fs.readFile(new URL("../supabase/testing/phase8d3_local_supabase_prerequisite.sql", import.meta.url), "utf8");
  assert.match(setup, /phase8d3_local_supabase_prerequisite\.sql/);
  assert.match(setup, /Set-SectionBoolean \$actualConfig 'analytics' 'enabled' \$false/);
  assert.match(setup, /Set-SectionBoolean \$actualConfig 'auth' 'enable_signup' \$false/);
  assert.match(setup, /\$env:DOCKER_CONTEXT = 'desktop-linux'/);
  assert.match(setup, /\$startOutput = @\(& \$supabaseCli supabase start 2>&1\)/);
  assert.doesNotMatch(prerequisite, /create\s+(table|schema).*auth\./i);
  assert.doesNotMatch(prerequisite, /create\s+or\s+replace\s+function\s+auth\./i);
  assert.match(prerequisite, /to_regclass\('auth\.users'\)/);
});

test("signed Auth smoke never sends a request body with GET under Windows PowerShell 5.1", async () => {
  const smoke = await fs.readFile(new URL("../scripts/phase8d3-auth-gateway-smoke.ps1", import.meta.url), "utf8");
  assert.match(smoke, /\$env:DOCKER_CONTEXT = 'desktop-linux'/);
  assert.match(smoke, /if \(\$Method -eq 'POST'\) \{ \$request\.Body = \$Body \}/);
  assert.match(smoke, /Invoke-WebRequest @request/);
  assert.doesNotMatch(smoke, /Invoke-WebRequest[^\r\n]+-Body \$Body/);
});
