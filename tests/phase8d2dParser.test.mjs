import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('Phase 8D.2D parser handles host psql output and fails closed', () => {
  const harness = fileURLToPath(new URL('./phase8d2dParserHarness.ps1', import.meta.url));
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', harness],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /replay parser harness: PASS/);
});
