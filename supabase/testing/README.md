# Persistent local database testing

This is the simple Phase 8D persistent local workflow. It uses synthetic data,
never links a remote project, and deliberately keeps prepared SQL outside
Supabase's `migrations` directory so startup cannot apply it a second time.

- Workspace: `C:\projects\crystal-pos-db-testing`
- Project ID: `crystal-pos-db-testing`
- Database container: `supabase_db_crystal-pos-db-testing`
- Docker context: `desktop-linux`

The frozen Phase 8B.1 PowerShell verifier is not used.

## One-time setup

Run in ordinary Windows PowerShell. This initializes only when configuration is
absent and stages SQL under `sql`, not `supabase\migrations`.

```powershell
$root = 'C:\projects\crystal-pos-db-testing'
New-Item -ItemType Directory -Force -Path $root | Out-Null
if (-not (Test-Path -LiteralPath "$root\supabase\config.toml")) {
  npx --yes supabase init --workdir $root
  if ($LASTEXITCODE -ne 0) { throw 'Supabase initialization failed.' }
}
$config = "$root\supabase\config.toml"
$text = Get-Content -Raw -LiteralPath $config
$text = [regex]::Replace($text, '(?m)^\s*project_id\s*=.*$', 'project_id = "crystal-pos-db-testing"')
[IO.File]::WriteAllText($config, $text, (New-Object Text.UTF8Encoding($false)))
$sql = "$root\sql"
New-Item -ItemType Directory -Force -Path $sql | Out-Null
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\legacy_synthetic_baseline.sql' "$sql\000_legacy_synthetic_baseline.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8a\001_schema.sql' "$sql\001_schema.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8a\004_domain_completion.sql' "$sql\004_domain_completion.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8a\002_security.sql' "$sql\002_security.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\005_trusted_infrastructure.sql' "$sql\005_trusted_infrastructure.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\006_trusted_inventory_checkout.sql' "$sql\006_trusted_inventory_checkout.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\007_trusted_returns.sql' "$sql\007_trusted_returns.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\008_trusted_purchases.sql' "$sql\008_trusted_purchases.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\009_trusted_finance.sql' "$sql\009_trusted_finance.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\010_trusted_rpc_permissions.sql' "$sql\010_trusted_rpc_permissions.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8a\003_verification.sql' "$sql\900_schema_verification.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2a_migration_smoke.sql' "$sql\901_phase8d2a_migration_smoke.sql" -Force
```

## Start and verify identity

```powershell
npx --yes supabase start --workdir 'C:\projects\crystal-pos-db-testing' -x studio,mailpit,logflare,vector
docker --context desktop-linux inspect 'supabase_db_crystal-pos-db-testing' --format '{{.Id}} {{.Name}} {{.Config.Image}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}} {{index .Config.Labels "com.supabase.cli.project"}}'
```

Expected identity is one running, healthy container named
`supabase_db_crystal-pos-db-testing`, with project label
`crystal-pos-db-testing` and a Supabase PostgreSQL image. Stop if it differs.

Copy the staged SQL once:

```powershell
docker --context desktop-linux cp 'C:\projects\crystal-pos-db-testing\sql\.' 'supabase_db_crystal-pos-db-testing:/tmp/crystal-pos-sql'
```

## Execute migrations by checkpoint

Each file uses `ON_ERROR_STOP`; stop immediately if any command returns nonzero.
Do not run a later group after a failure.

### Group A — schema foundation

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/000_legacy_synthetic_baseline.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/001_schema.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/004_domain_completion.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/002_security.sql
```

### Group B — shared infrastructure

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/005_trusted_infrastructure.sql
```

### Group C — business functions

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/006_trusted_inventory_checkout.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/007_trusted_returns.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/008_trusted_purchases.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/009_trusted_finance.sql
```

### Group D — RPC permissions

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/010_trusted_rpc_permissions.sql
```

## Phase 8D.2A smoke verification

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/900_schema_verification.sql
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/901_phase8d2a_migration_smoke.sql
```

If a command fails, leave the stack running and share that command's complete
PostgreSQL output. Every prepared migration except the synthetic baseline has
its own transaction, so a failed migration should roll back as a unit.

## Restart and normal shutdown

```powershell
npx --yes supabase start --workdir 'C:\projects\crystal-pos-db-testing' -x studio,mailpit,logflare,vector
npx --yes supabase stop --workdir 'C:\projects\crystal-pos-db-testing'
```

Normal shutdown preserves the local database. Do not use `--no-backup`, prune
Docker resources, or place these SQL files under `supabase\migrations` after
manual execution.

## Phase 8D.2B additive security checkpoint

Do not repeat 000–010. Stage the additive migration and assertions, then copy
the existing SQL directory into the fixed container:

```powershell
$sql = 'C:\projects\crystal-pos-db-testing\sql'
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\011_security_hardening.sql' "$sql\011_security_hardening.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\012_cashier_catalog_boundary.sql' "$sql\012_cashier_catalog_boundary.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2b_security_assertions.sql' "$sql\902_phase8d2b_security_assertions.sql" -Force
docker --context desktop-linux cp "$sql\." 'supabase_db_crystal-pos-db-testing:/tmp/crystal-pos-sql'
```

For the current persistent database, where 011 has already committed, apply
only migration 012:

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/012_cashier_catalog_boundary.sql
```

Run the rollback-safe role-simulation assertions:

```powershell
docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-sql/902_phase8d2b_security_assertions.sql
```

The assertion file must finish with `ROLLBACK`. It uses real PostgreSQL
`anon`/`authenticated` roles and synthetic JWT claims, but it does not verify
the Supabase REST gateway or a signed client token.

## Phase 8D.2C business-transaction checkpoints

Migrations 000-014 are already applied; do not repeat them. Stage migration 015
and the corrected assertion files, then copy them to the fixed container:

```powershell
$sql = 'C:\projects\crystal-pos-db-testing\sql'
Copy-Item 'C:\projects\crystal-shop-pos\supabase\phase-8d\015_monetary_validation_consistency.sql' "$sql\015_monetary_validation_consistency.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d1a_infrastructure_assertions.sql' "$sql\903_phase8d2c_infrastructure.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d1b_business_assertions.sql' "$sql\904_phase8d2c_business.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d1b_cross_module_workflow.sql' "$sql\905_phase8d2c_cross_module.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2c_rollback_idempotency_assertions.sql' "$sql\906_phase8d2c_rollback_idempotency.sql" -Force
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2b_security_assertions.sql' "$sql\902_phase8d2b_security_assertions.sql" -Force
docker --context desktop-linux cp "$sql\." 'supabase_db_crystal-pos-db-testing:/tmp/crystal-pos-sql'
```

Run in order and stop on the first failure. Each fixture transaction ends in
an intentional rollback:

```powershell
$files = @(
  '015_monetary_validation_consistency.sql',
  '905_phase8d2c_cross_module.sql',
  '906_phase8d2c_rollback_idempotency.sql',
  '903_phase8d2c_infrastructure.sql',
  '904_phase8d2c_business.sql',
  '902_phase8d2b_security_assertions.sql'
)
foreach ($file in $files) {
  & docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 supabase_db_crystal-pos-db-testing psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f "/tmp/crystal-pos-sql/$file"
  if ($LASTEXITCODE -ne 0) { throw "PostgreSQL checkpoint failed: $file (exit $LASTEXITCODE)" }
}
```

These are sequential tests. Independent-session races remain Phase 8D.2D;
signed REST/Auth verification also remains separate.

## Phase 8D.2D concurrency and legacy verification

Phase 8D.2C is complete based on host execution of checkpoints 905, 906, 903,
904 and 902. Phase 8D.2D uses a separate isolated local target because its
fixtures must commit and be visible to independent sessions. Do not run the
fixture setup below against `crystal-pos-db-testing`.

## Phase 8D.2D isolated database setup

Use a separate Supabase container/project, not a second database inside
`supabase_db_crystal-pos-db-testing`. A separate container isolates PostgreSQL
roles, RLS state, auth fixtures, ports, volumes and committed contention data.
It reuses downloaded images; the tradeoff is additional local disk and memory.
Do not run this setup against the completed 8D.2C workspace.

The following one-time setup uses project ID `crystal-pos-db-concurrency` and
ports 55421/55422, avoiding the normal local ports:

```powershell
$root='C:\projects\crystal-pos-db-concurrency'
if(Test-Path -LiteralPath "$root\supabase\config.toml"){throw 'Concurrency workspace is already initialized; inspect it instead of reapplying setup.'}
New-Item -ItemType Directory -Force -Path $root -ErrorAction Stop | Out-Null
npx --yes supabase init --workdir $root *> $null
if($LASTEXITCODE -ne 0){throw 'Supabase initialization failed'}
$config="$root\supabase\config.toml"
$text=Get-Content -Raw -LiteralPath $config -ErrorAction Stop
$text=[regex]::Replace($text,'(?m)^project_id\s*=.*$','project_id = "crystal-pos-db-concurrency"')
$text=$text.Replace('port = 54321','port = 55421').Replace('port = 54322','port = 55422').Replace('port = 54323','port = 55423').Replace('port = 54324','port = 55424').Replace('shadow_port = 54320','shadow_port = 55420').Replace('port = 54327','port = 55427').Replace('port = 54329','port = 55429')
[IO.File]::WriteAllText($config,$text,(New-Object Text.UTF8Encoding($false)))
$declared=@([regex]::Matches($text,'(?m)^\s*(?:port|shadow_port)\s*=\s*(\d+)') | ForEach-Object {[int]$_.Groups[1].Value})
if($declared.Count -eq 0 -or ($declared | Where-Object {$_ -ge 54320 -and $_ -le 54329}).Count -gt 0){throw 'Generated Supabase configuration still contains a conflicting default port'}
foreach($port in ($declared | Select-Object -Unique)){if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port is already in use"}}
$sql="$root\sql"; New-Item -ItemType Directory -Force -Path $sql -ErrorAction Stop | Out-Null
$repo='C:\projects\crystal-shop-pos'
Copy-Item "$repo\supabase\testing\legacy_synthetic_baseline.sql" "$sql\000_legacy_synthetic_baseline.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\testing\phase8d2d_empty_prerequisite.sql" "$sql\000_empty_prerequisite.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8a\001_schema.sql" "$sql\001_schema.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8a\004_domain_completion.sql" "$sql\004_domain_completion.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8a\002_security.sql" "$sql\002_security.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\005_trusted_infrastructure.sql" "$sql\005_trusted_infrastructure.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\006_trusted_inventory_checkout.sql" "$sql\006_trusted_inventory_checkout.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\007_trusted_returns.sql" "$sql\007_trusted_returns.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\008_trusted_purchases.sql" "$sql\008_trusted_purchases.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\009_trusted_finance.sql" "$sql\009_trusted_finance.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\010_trusted_rpc_permissions.sql" "$sql\010_trusted_rpc_permissions.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\011_security_hardening.sql" "$sql\011_security_hardening.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\012_cashier_catalog_boundary.sql" "$sql\012_cashier_catalog_boundary.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\013_transaction_financial_integrity.sql" "$sql\013_transaction_financial_integrity.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\014_acquisition_precision_normalization.sql" "$sql\014_acquisition_precision_normalization.sql" -Force -ErrorAction Stop
Copy-Item "$repo\supabase\phase-8d\015_monetary_validation_consistency.sql" "$sql\015_monetary_validation_consistency.sql" -Force -ErrorAction Stop
New-Item -ItemType Directory -Force -Path "$root\supabase\migrations" -ErrorAction Stop | Out-Null
if((docker --context desktop-linux inspect 'supabase_db_crystal-pos-db-concurrency' 2>$null) -ne $null){throw 'Concurrency container already exists; inspect it instead of starting a new target'}
$null = npx --yes supabase start --workdir $root -x studio,mailpit,logflare,vector 2>&1
if($LASTEXITCODE -ne 0){throw 'Concurrency Supabase start failed'}
function Read-DockerValue([string]$format){$value=& docker --context desktop-linux inspect 'supabase_db_crystal-pos-db-concurrency' --format $format 2>$null;if($LASTEXITCODE -ne 0){throw "Docker identity inspection failed: $format"};return ($value -join "`n").Trim()}
$name=Read-DockerValue '{{.Name}}'; $image=Read-DockerValue '{{.Config.Image}}'; $state=Read-DockerValue '{{.State.Status}}'; $health=Read-DockerValue '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-health{{end}}'; $labelsJson=Read-DockerValue '{{json .Config.Labels}}'
$labels=$labelsJson | ConvertFrom-Json
if($name -ne '/supabase_db_crystal-pos-db-concurrency' -or $labels.'com.supabase.cli.project' -ne 'crystal-pos-db-concurrency' -or $state -ne 'running' -or $health -ne 'healthy' -or $image -notmatch 'supabase/postgres'){throw "Unexpected concurrency identity: name=$name image=$image state=$state health=$health project=$($labels.'com.supabase.cli.project')"}
Write-Output "Verified name=$name image=$image state=$state health=$health project=$($labels.'com.supabase.cli.project')"
docker --context desktop-linux cp "$sql\." 'supabase_db_crystal-pos-db-concurrency:/tmp/crystal-pos-sql'
if($LASTEXITCODE -ne 0){throw 'SQL staging transfer failed'}
```

Execute the isolated migration sequence once, stopping at the first error:

```powershell
$db='supabase_db_crystal-pos-db-concurrency'
$files=@('000_legacy_synthetic_baseline.sql','001_schema.sql','004_domain_completion.sql','002_security.sql','005_trusted_infrastructure.sql','006_trusted_inventory_checkout.sql','007_trusted_returns.sql','008_trusted_purchases.sql','009_trusted_finance.sql','010_trusted_rpc_permissions.sql','011_security_hardening.sql','012_cashier_catalog_boundary.sql','013_transaction_financial_integrity.sql','014_acquisition_precision_normalization.sql','015_monetary_validation_consistency.sql')
foreach($file in $files){
  docker --context desktop-linux exec --env PGCLIENTENCODING=UTF8 $db psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f "/tmp/crystal-pos-sql/$file"
  if($LASTEXITCODE -ne 0){throw "Migration failed: $file"}
}
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "select current_database(), current_user, version();"
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c 'do $$ begin if to_regclass(''public.inventory_balances'') is null or to_regclass(''public.operation_idempotency'') is null or to_regprocedure(''public.trusted_checkout(jsonb)'') is null or to_regprocedure(''public.trusted_finalize_purchase(jsonb)'') is null then raise exception ''required 8D.2D installation object missing''; end if; end $$;'
```

Applying 000-015 here is expected because this is a new isolated target. Do
not apply them again to `crystal-pos-db-testing`.

For the retry checkpoint, use new synthetic identifiers. The original fixture
and committed sale remain untouched. The holder sleeps for 8 seconds, while
the contender allows 20 seconds for lock acquisition and 30 seconds for the
statement; the coordinator verifies the actual `pg_blocking_pids()` pair before
waiting for completion:

```powershell
$ErrorActionPreference='Stop'; $root='C:\projects\crystal-pos-db-concurrency'; $db='supabase_db_crystal-pos-db-concurrency'; $sql="$root\sql"
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_retry_fixture.sql' "$sql\phase8d2d_retry_fixture.sql" -Force -ErrorAction Stop
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_checkout_session.sql' "$sql\phase8d2d_checkout_session.sql" -Force -ErrorAction Stop
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_checkout_lock_holder.sql' "$sql\phase8d2d_checkout_lock_holder.sql" -Force -ErrorAction Stop
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_retry_assertions.sql' "$sql\phase8d2d_retry_assertions.sql" -Force -ErrorAction Stop
docker --context desktop-linux cp "$sql\." "$db`:/tmp/crystal-pos-8d2d"
if($LASTEXITCODE -ne 0){throw 'Retry SQL staging transfer failed'}
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_retry_fixture.sql
if($LASTEXITCODE -ne 0){throw 'Retry fixture preparation failed'}
$holder=Start-Job { $o=docker --context desktop-linux exec supabase_db_crystal-pos-db-concurrency psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -v operation_id=40000000-0000-0000-0000-000000000301 -v actor_id=40000000-0000-0000-0000-000000000001 -v variant_id=40000000-0000-0000-0000-000000000040 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_checkout_lock_holder.sql 2>&1; [pscustomobject]@{ExitCode=$LASTEXITCODE;Output=$o} }
$ready=$false
for($i=0;$i -lt 50;$i++){ $n=docker --context desktop-linux exec $db psql -X -At -U postgres -d postgres -c "select count(*) from pg_locks where locktype='advisory' and granted" 2>$null; if($LASTEXITCODE -eq 0 -and [int]$n -ge 2){$ready=$true;break}; Start-Sleep -Milliseconds 200 }
if(-not $ready){Stop-Job $holder -Force -ErrorAction SilentlyContinue; Remove-Job $holder -Force -ErrorAction SilentlyContinue; throw 'Lock holder did not establish both advisory locks'}
$contender=Start-Job { $o=docker --context desktop-linux exec supabase_db_crystal-pos-db-concurrency psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -v operation_id=40000000-0000-0000-0000-000000000302 -v actor_id=40000000-0000-0000-0000-000000000002 -v variant_id=40000000-0000-0000-0000-000000000040 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_checkout_session.sql 2>&1; [pscustomobject]@{ExitCode=$LASTEXITCODE;Output=$o} }
$waiting=$false
for($i=0;$i -lt 50;$i++){ $pair=docker --context desktop-linux exec $db psql -X -At -U postgres -d postgres -c "select a.pid||'|'||b.pid from pg_stat_activity as a cross join lateral unnest(pg_blocking_pids(a.pid)) as b(pid) where a.pid<>pg_backend_pid() and a.state='active' and a.query ilike '%trusted_checkout%' limit 1" 2>$null; if($LASTEXITCODE -eq 0 -and $pair -match '^\d+\|\d+$'){$waiting=$true;break}; Start-Sleep -Milliseconds 200 }
if(-not $waiting){Stop-Job $holder,$contender -Force -ErrorAction SilentlyContinue; Remove-Job $holder,$contender -Force -ErrorAction SilentlyContinue; throw 'Contender was not observed blocked by a specific holder'}
$done=@(Wait-Job $holder,$contender -Timeout 45); if($done.Count -ne 2){Stop-Job $holder,$contender -Force -ErrorAction SilentlyContinue; Remove-Job $holder,$contender -Force -ErrorAction SilentlyContinue; throw 'Concurrency sessions timed out'}
$ho=Receive-Job $holder -Keep; $co=Receive-Job $contender -Keep; Remove-Job $holder,$contender -Force
$ho; $co
$holderText=$ho.Output -join "`n"; $contenderText=$co.Output -join "`n"
$holderPid=([regex]::Match($holderText,'backend_pid\s*\r?\n[-\s]+\r?\n\s*(\d+)')).Groups[1].Value; $contenderPid=([regex]::Match($contenderText,'backend_pid\s*\r?\n[-\s]+\r?\n\s*(\d+)')).Groups[1].Value
if([string]::IsNullOrWhiteSpace($holderPid) -or [string]::IsNullOrWhiteSpace($contenderPid) -or $holderPid -eq $contenderPid -or $pair -ne "$contenderPid|$holderPid"){throw "Backend/blocking evidence invalid: observed=$pair holder=$holderPid contender=$contenderPid"}
if($ho.ExitCode -ne 0 -or $co.ExitCode -eq 0 -or $contenderText -notmatch '23514:\s*insufficient inventory' -or $contenderText -match '55P03|lock timeout|57014|statement timeout'){throw 'Expected holder success and contender SQLSTATE 23514 insufficient inventory'}
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_retry_assertions.sql
if($LASTEXITCODE -ne 0){throw 'Checkout final-state assertions failed'}
Write-Output 'PHASE 8D.2D CHECKOUT CONTENTION: PASS'
```

The first checkpoint must show different backend PIDs, one successful checkout,
one insufficient-stock rejection, one sale movement, zero sealed stock and a
depleted pack cost pool. A timeout, deadlock, both-success or both-failure
result is a failure.

Host evidence: the completed retry used holder PID 8346, contender PID 8367
and blocker pair `8367|8346`; the holder committed sale `sale-...301` for
`10.00`, while the contender exited 3 with `23514 / insufficient inventory`.
The pack checkpoint used holder PID 8596, contender PID 8624 and blocker pair
`8624|8596`; variant `...0030` converted one pack into ten pieces and the
contender received the same expected rejection. Both final-state assertions
passed. These are scenario-specific passes, not universal deadlock proof.

The pack-conversion lock-order probe uses a distinct variant fixture, so it
does not delete or reset the checkout scenario's history. Copy
`phase8d2d_pack_fixture.sql`, `phase8d2d_open_pack_lock_holder.sql` and
`phase8d2d_pack_checkout_assertions.sql` into the same SQL staging directory.
Run the fixture, launch the open-pack holder with operation
`40000000-0000-0000-0000-000000000201`, wait until its three advisory locks are
visible, then launch the checkout session with operation
`40000000-0000-0000-0000-000000000202` and variant `40000000-0000-0000-0000-000000000030`.
Require an observed ungranted advisory lock, distinct backend PIDs, holder exit
code 0, contender SQLSTATE `23514` with message `insufficient inventory`, and
then run `phase8d2d_pack_checkout_assertions.sql`. The complete bounded command
block is included in the repository test plan. This does not justify migration
016 without runtime evidence.

Pack checkpoint command block:

```powershell
$ErrorActionPreference='Stop'
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_pack_fixture.sql' "$sql\phase8d2d_pack_fixture.sql" -Force -ErrorAction Stop
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_open_pack_lock_holder.sql' "$sql\phase8d2d_open_pack_lock_holder.sql" -Force -ErrorAction Stop
Copy-Item 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_pack_checkout_assertions.sql' "$sql\phase8d2d_pack_checkout_assertions.sql" -Force -ErrorAction Stop
docker --context desktop-linux cp "$sql\." "$db`:/tmp/crystal-pos-8d2d"
if($LASTEXITCODE -ne 0){throw 'Pack SQL staging transfer failed'}
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_pack_fixture.sql
if($LASTEXITCODE -ne 0){throw 'Pack fixture preparation failed'}
$holder=Start-Job { $o=docker --context desktop-linux exec supabase_db_crystal-pos-db-concurrency psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -v operation_id=40000000-0000-0000-0000-000000000201 -v actor_id=40000000-0000-0000-0000-000000000001 -v variant_id=40000000-0000-0000-0000-000000000030 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_open_pack_lock_holder.sql 2>&1; [pscustomobject]@{ExitCode=$LASTEXITCODE;Output=$o} }
$ready=$false; for($i=0;$i -lt 50;$i++){ $n=docker --context desktop-linux exec $db psql -X -At -U postgres -d postgres -c "select count(*) from pg_locks where locktype='advisory' and granted" 2>$null; if($LASTEXITCODE -eq 0 -and [int]$n -ge 3){$ready=$true;break}; Start-Sleep -Milliseconds 200 }
if(-not $ready){Stop-Job $holder -Force -ErrorAction SilentlyContinue; Remove-Job $holder -Force -ErrorAction SilentlyContinue; throw 'Pack lock holder did not establish advisory locks'}
$contender=Start-Job { $o=docker --context desktop-linux exec supabase_db_crystal-pos-db-concurrency psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_checkout_session.sql -v operation_id=40000000-0000-0000-0000-000000000202 -v actor_id=40000000-0000-0000-0000-000000000002 -v variant_id=40000000-0000-0000-0000-000000000030 2>&1; [pscustomobject]@{ExitCode=$LASTEXITCODE;Output=$o} }
$waiting=$false; for($i=0;$i -lt 50;$i++){ $pair=docker --context desktop-linux exec $db psql -X -At -U postgres -d postgres -c "select a.pid||'|'||b.pid from pg_stat_activity as a cross join lateral unnest(pg_blocking_pids(a.pid)) as b(pid) where a.pid<>pg_backend_pid() and a.state='active' and a.query ilike '%trusted_checkout%' limit 1" 2>$null; if($LASTEXITCODE -eq 0 -and $pair -match '^\d+\|\d+$'){$waiting=$true;break}; Start-Sleep -Milliseconds 200 }
if(-not $waiting){Stop-Job $holder,$contender -Force -ErrorAction SilentlyContinue; Remove-Job $holder,$contender -Force -ErrorAction SilentlyContinue; throw 'Pack checkout was not observed blocked by a specific holder'}
$done=@(Wait-Job $holder,$contender -Timeout 45); if($done.Count -ne 2){Stop-Job $holder,$contender -Force -ErrorAction SilentlyContinue; Remove-Job $holder,$contender -Force -ErrorAction SilentlyContinue; throw 'Pack contention timed out'}
$ho=Receive-Job $holder -Keep; $co=Receive-Job $contender -Keep; Remove-Job $holder,$contender -Force; $ho; $co
$holderText=$ho.Output -join "`n"; $contenderText=$co.Output -join "`n"; $holderPid=([regex]::Match($holderText,'backend_pid\s*\r?\n[-\s]+\r?\n\s*(\d+)')).Groups[1].Value; $contenderPid=([regex]::Match($contenderText,'backend_pid\s*\r?\n[-\s]+\r?\n\s*(\d+)')).Groups[1].Value
if([string]::IsNullOrWhiteSpace($holderPid) -or [string]::IsNullOrWhiteSpace($contenderPid) -or $holderPid -eq $contenderPid -or $pair -ne "$contenderPid|$holderPid"){throw "Pack backend/blocking evidence invalid: observed=$pair holder=$holderPid contender=$contenderPid"}
if($ho.ExitCode -ne 0 -or $co.ExitCode -eq 0 -or $contenderText -notmatch '23514:\s*insufficient inventory' -or $contenderText -match '55P03|lock timeout|57014|statement timeout'){throw 'Expected pack conversion success and checkout SQLSTATE 23514 insufficient inventory'}
docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_pack_checkout_assertions.sql
if($LASTEXITCODE -ne 0){throw 'Pack final-state assertions failed'}
Write-Output 'PHASE 8D.2D PACK/ CHECKOUT CONTENTION: PASS'
```

## Phase 8D.2D legacy targets

Fresh installation is the isolated migration sequence above with no legacy
baseline: first execute `phase8d2d_empty_prerequisite.sql`, then omit 000 and
apply 001-015, followed by schema/security smoke assertions. The prerequisite
is required because 001 depends on the existing `items`, `sales`, `staff`,
`is_active_staff()` and `is_owner()` foundation; omitting 000 without it is
not a valid fresh installation. For populated synthetic legacy verification, use a third dedicated
workspace/container, stage `legacy_synthetic_baseline.sql` as 000, apply 001-015
once, copy `phase8d2d_legacy_assertions.sql`, and execute it as `postgres`:

```powershell
docker --context desktop-linux cp 'C:\projects\crystal-pos-db-legacy\sql\phase8d2d_legacy_assertions.sql' 'supabase_db_crystal-pos-db-legacy:/tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql'
docker --context desktop-linux exec supabase_db_crystal-pos-db-legacy psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql
```

The legacy assertions verify preserved product/sale IDs and amount, no
fabricated stock or cash, no silent approval, and no legacy-sale replay.
Incomplete or archived legacy records must remain pending/quarantined rather
than being silently activated. Keep every isolated target running after a
failure for inspection; normal shutdown is `npx --yes supabase stop --workdir
<workspace>`. Do not reset, broadly truncate, prune Docker resources or use
`--no-backup`.

## Historical first-time batch setup (already completed)

The fixture-preparation instructions in this section are retained only as a
record of how the isolated concurrency target was created. **Do not run
`-Prepare` now.** The fixture and setup transactions have committed, replay
`...0701` is verified, and the authoritative continuation command appears at
the end of this file.

The two initial lock-holder checkpoints are actual host passes. Do not rerun
their consumed fixtures. The remaining committed-fixture batch uses
`scripts/phase8d2d-remaining-concurrency.ps1`, which validates the local
container, stages only test assets, refuses already-used operation IDs and
never applies migrations. Run from ordinary Windows PowerShell, stopping at
the first failure:

```powershell
# Historical only; do not execute against the current concurrency database.
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -Prepare
```

For a safe resume after a completed scenario, omit `-Prepare` and select one
unconsumed scenario explicitly. The runner refuses missing or partially
prepared fixtures and never reuses consumed operation IDs. A parameterless
invocation is equivalent to `-Scenario all` but requires fixtures already to
exist; first-time setup should use the explicit command above.

The `purchase` scenario now uses a supplier-lock holder and verifies two
serialized independent finalizations. The deployed SQL contract for
`trusted_finalize_purchase(jsonb)` creates a new invoice and does not accept an
existing draft purchase identifier, so same-draft finalization remains a
documented contract limitation. The register close/cash scenario uses fresh
per-order references and executes both close-first and cash-first orderings.
Neither limitation is converted into a PASS.

The first batch attempt committed its setup but replay sessions completed too
quickly to produce an observable `pg_blocking_pids()` pair. This was a runner
coordination defect, not a database failure. The corrected runner starts an
explicit lock-holder transaction, verifies the actual blocker/waiter pair,
collects session diagnostics on failure, and then checks the business result.
Resume the committed setup without `-Prepare`:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all
```

Expected outcomes are: identical replay succeeds twice with one mutation;
conflicting replay returns `23505` or the documented authorization conflict;
cross-actor reuse returns `42501`; overlapping returns reject with
`23514 / return quantity exceeds sold quantity`; competing payments reject
overpayment with `23514`; register opening rejects the loser with `23505`;
and reversed multi-product checkout commits one sale without negative stock.
The register close race accepts either serialized order, then asserts exactly
one immutable reconciliation. Unexpected timeouts, deadlocks and connection
failures stop the runner.

## Legacy verification

The populated legacy assertions must run on a separate synthetic legacy target
because the concurrency database contains committed race evidence. Use the
existing `legacy_synthetic_baseline.sql` plus migrations 001, 004, 002 and
005-015 once on that dedicated target, then run:

```powershell
docker --context desktop-linux cp 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_legacy_assertions.sql' 'supabase_db_crystal-pos-db-legacy:/tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql'
docker --context desktop-linux exec supabase_db_crystal-pos-db-legacy psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql
```

The current legacy assertion file is scoped to the synthetic legacy IDs and
does not require empty transaction tables. After staging it, it may therefore
also be run read-only/rollback-safe against the existing concurrency target to
confirm preservation alongside committed race evidence:

```powershell
docker --context desktop-linux cp 'C:\projects\crystal-shop-pos\supabase\testing\phase8d2d_legacy_assertions.sql' 'supabase_db_crystal-pos-db-concurrency:/tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql'
docker --context desktop-linux exec supabase_db_crystal-pos-db-concurrency psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_legacy_assertions.sql
```

For fresh installation, use a separately isolated target, apply
`phase8d2d_empty_prerequisite.sql`, then 001, 004, 002 and 005-015; do not
apply the empty prerequisite to the populated concurrency database. Run
`phase8d2d_legacy_fresh_assertions.sql` after installation. These checks cover
identifier and historical-value preservation, no fabricated stock/cost or
cash movements, no silent approval, archived records and no legacy-sale
replay. Migration 000 is required only for the populated legacy target.
### Corrected remaining-batch resume

The first batch attempt committed setup but replay sessions were too fast to
produce an observable `pg_blocking_pids()` pair. This was a runner coordination
defect, not a database failure. The corrected runner uses explicit operation and
supplier lock-holder sessions, validates blocker/waiter PIDs, captures session
evidence on failure, and runs register close/movement in both orders. The
deployed purchase-finalize RPC has no draft purchase input; its executable race
therefore covers independent serialized finalizations, while same-draft
finalization remains a contract limitation.

Resume without `-Prepare`:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all
```
### Replay failure diagnosis and retry

If replay reports native session failures, the runner now prints the complete
stdout/stderr for both SQL sessions before cleanup and reports the SQL failure
before any generic contention message. Replay uses scalar `variant_id` input and
constructs the checkout JSON inside SQL. Execute it independently first on the
already prepared environment:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario replay
```

Do not use `-Prepare` again. If the operation identifier is already committed,
stop and use a new synthetic retry suffix rather than deleting historical test
records.
### Replay readiness retry

The holder readiness check is database-observable rather than buffered-output
based. The runner verifies the live holder PID and its granted advisory lock,
then requires `pg_blocking_pids()` to show the contender waiting on that PID.
Historical instruction only: operation `...0701` has now also been consumed by
the successful host concurrency run. **Do not run this command again:**

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario replay-retry -PrepareReplayRetry
```

This creates only variant `...0041` and operation `...0701`; it does not repeat
migrations, reuse `0501`, delete history or reset the database.

The runner reports holder SQL failures before generic contention failures and
verifies readiness from live PostgreSQL lock state rather than buffered
PowerShell output. A holder-only checkout is not replay evidence: the retry
passes only when two sessions block on the same operation lock, both return the
same result, and final assertions show one sale, one inventory movement and one
idempotency record.

### Read-only verification of committed replay 0701

Host execution verified two independent successful sessions (PIDs 67780 and
67801) with blocker pair `67801|67780`. Both returned the same checkout result,
but the old runner failed while counting result text. Operation `...0701` must
not be executed again. Verify only its committed state:

```powershell
& 'C:\projects\crystal-shop-pos\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario replay-verify
```

This path performs database reads only. It checks one completed idempotency
record, one sale, one sale line and payment, one stock movement, depleted stock
and acquisition pool, no cash movement for the digital payment, one audit
event, and the stored canonical result. It rejects `-Prepare` and
`-PrepareReplayRetry`.

## Authoritative remaining Phase 8D.2D execution

Replay `...0701` is host-verified, including its read-only final state. Do not
run replay or either preparation switch again. The corrected remaining batch
uses deterministic database-observable holders and scenario-specific committed
state assertions:

```powershell
Set-Location 'C:\projects\crystal-shop-pos'
& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all
```

On failure, the summary marks the failed scenario and every later scenario as
`NOT_EXECUTED`. After correcting the cause, resume from the first unexecuted
name, for example:

```powershell
& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -ResumeFrom returns
```

Do not resume from a scenario that already committed. The runner refuses
consumed operation IDs. Purchase verification covers two independent
finalizations serialized on shared supplier/inventory resources; the deployed
RPC has no draft identifier and cannot represent same-draft finalization.

Legacy verification must use isolated fresh targets. The populated fixture now
includes fixed timestamps/payment values and an archived product. It verifies
no fabricated variants, stock, acquisition cost, sale lines/payments, cash,
audit or replay effects. The fresh assertion verifies objects, trusted RPCs,
RLS, ACLs and an empty business state. The current legacy schema contains no
supplier/purchase source model, so historical supplier/purchase migration
remains an explicit pre-integration gap.
## Historical conflict correction (completed; do not rerun)

Host execution committed holder operation `...0502`, but its contender failed
with `22P02` because a full JSON array was passed through Windows PowerShell,
Docker and `psql -v`. Operation `...0502` is evidence of one holder checkout,
not a passed conflict race, and must not be rerun or cleaned up.

The first scalar retry holder `...0611` also committed, but PostgreSQL planned
an empty `variant_id_2` UUID cast in the optional dual-line CASE and rejected
the contender with `22P02`. It is preserved and verified read-only. Single-line
sessions now have a strict one-variant contract; dual-line sessions require two
nonempty variants. The following command produced the recorded host PASS and is
retained only as history; **do not run it again**:

```powershell
Set-Location 'C:\projects\crystal-shop-pos'
& '.\scripts\phase8d2d-remaining-concurrency.ps1' -Scenario all -ResumeFrom conflict -PrepareConflictRetry
```

The switch verified `...0502` and `...0611` read-only, created retry fixture
`...0062`, and completed operation `...0612`. All are now consumed evidence.
## Current authoritative Phase 8D.2D status

Actual host PostgreSQL execution passed every concurrency checkpoint, including
the final eight-scenario batch (`PHASE 8D.2D REMAINING BATCH: PASS`, exit code
0 for every row). All concurrency fixtures are consumed. **Do not rerun the
remaining-concurrency runner, its preparation switches, or migrations.**

Only the two isolated legacy checks remain:

```powershell
Set-Location 'C:\projects\crystal-shop-pos'
& '.\scripts\phase8d2d-legacy-verify.ps1' -Target fresh
& '.\scripts\phase8d2d-legacy-verify.ps1' -Target populated
```

The script verifies the fixed concurrency container identity, refuses an
existing target, and creates separate databases `crystal_pos_fresh_8d2d` and
`crystal_pos_legacy_8d2d`. It applies migrations only to those databases and
retains a failed database for inspection. It never resets or migrates the
existing `postgres` database.

Fresh verification uses `phase8d2d_empty_prerequisite.sql`, migrations 001,
004, 002 and 005-015, then fresh assertions. Populated verification uses
`legacy_synthetic_baseline.sql`, the same migrations, then preservation
assertions. The populated fixture covers active, archived and incomplete
products plus a historical sale with fixed IDs, line reference, amounts and
timestamps. Historical supplier/purchase preservation is not claimed because
the source schema contains no such model.
## Phase 8D.2D final host status (authoritative, 2026-11-23)

Phase 8D.2D is **COMPLETE** based on actual Windows-host PostgreSQL execution.
All planned concurrency scenarios passed, including both register close/cash
orders and reversed multi-product locking. Fresh installation database
`crystal_pos_fresh_8d2d` and populated legacy database
`crystal_pos_legacy_8d2d` passed their assertions. Preserve these databases and
all committed synthetic evidence. The setup and execution commands elsewhere
in this file are historical/fresh-target-only instructions and must not be
rerun against the verified databases.

The populated legacy source contains historical products and sales but no
historical supplier/purchase model. That absence is a source-model limitation,
not a failed mapping. The purchase concurrency checkpoint used independent
purchase finalizations sharing resources; the current RPC does not accept an
existing draft ID, so same-draft finalization is not claimed.
## Phase 8D.3 isolated Auth target

Phase 8D.3 must not provision users in the verified concurrency/testing
databases. `scripts/phase8d3-create-local-integration.ps1` targets only
`C:\projects\crystal-pos-db-integration`, project/container identity
`crystal-pos-db-integration`, and ports 56420-56429. It installs the empty
prerequisite plus migrations 001-015 once, provisions synthetic owner,
cashier, nonstaff and inactive identities through the local Auth Admin API,
and stores generated passwords only in the untracked integration workspace.

The initial run stopped during missing image downloads before any integration
container or migration existed. Resume the same command; do not alter the
verified 8D.2D databases. After it passes, run the signed smoke with the write
gate false. The smoke signs in through GoTrue, creates a genuinely expired
signed local JWT in memory, tests staff/RLS boundaries and never prints tokens.

### Recovered Phase 8D.3 status

Use `phase8d3_local_supabase_prerequisite.sql` for genuine local Supabase. It
does not create or replace `auth.users` or `auth.uid()`. Setup installed
migrations 001-015 once and provisioned synthetic owner, cashier, inactive and
nonstaff identities. Optional analytics/vector collection is disabled and CLI
start output is captured so local keys are not printed.

Signed Auth is not yet a PASS. The Windows PowerShell GET-body bug is fixed,
but the latest run could not reach Docker Desktop's Linux engine. Once Docker
is healthy, start the POS and run only the smoke script; do not rerun migrations.
