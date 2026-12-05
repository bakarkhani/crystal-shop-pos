[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$container = "supabase_db_crystal-pos-db-integration"
$sourceDb = "postgres"
$stamp = Get-Date -Format "yyyyMMddHHmmss"
$acceptanceDb = "crystal_pos_backup_restore_$stamp"
$stage = "/tmp/crystal-pos-backup-restore-$stamp"

docker --context desktop-linux inspect $container --format "{{.State.Health.Status}}" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Integration database container is unavailable." }
$name = (docker --context desktop-linux inspect $container --format "{{.Name}}").TrimStart("/")
if ($name -ne $container) { throw "Refusing unexpected database container." }

docker --context desktop-linux exec $container mkdir -p $stage
docker --context desktop-linux exec $container pg_dump -Fc --no-owner --no-privileges -U postgres -d $sourceDb -n public -f "$stage/public.dump"
if ($LASTEXITCODE -ne 0) { throw "Public backup failed." }
docker --context desktop-linux exec $container pg_dump -Fc --no-owner --no-privileges -U postgres -d $sourceDb -t auth.users -f "$stage/auth-users.dump"
if ($LASTEXITCODE -ne 0) { throw "Auth backup failed." }
docker --context desktop-linux exec $container pg_restore --list "$stage/public.dump" | Select-Object -First 5 | Out-Host

$before = docker --context desktop-linux exec $container psql -X -U postgres -d $sourceDb -Atc "select (select count(*) from public.items)||'|'||(select count(*) from public.inventory_balances)||'|'||(select count(*) from public.sales)||'|'||(select count(*) from public.customer_returns)||'|'||(select count(*) from public.expenses)"

docker --context desktop-linux exec $container createdb -T template0 -U postgres $acceptanceDb
docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d $acceptanceDb -c "create schema auth;"
docker --context desktop-linux exec $container pg_restore --exit-on-error --no-owner --no-privileges -U postgres -d $acceptanceDb "$stage/auth-users.dump"
if ($LASTEXITCODE -ne 0) { throw "Auth restore failed." }
docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d $acceptanceDb -c "create or replace function auth.uid() returns uuid language sql stable as 'select coalesce(nullif(current_setting(''request.jwt.claim.sub'',true),''''),(nullif(current_setting(''request.jwt.claims'',true),'''' )::jsonb->>''sub''))::uuid;'"
if ($LASTEXITCODE -ne 0) { throw "Disposable auth.uid compatibility function failed." }
docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d $acceptanceDb -c "drop schema if exists public cascade;"
docker --context desktop-linux exec $container pg_restore --exit-on-error --no-owner --no-privileges -U postgres -d $acceptanceDb "$stage/public.dump"
if ($LASTEXITCODE -ne 0) { throw "Public restore failed." }

$after = docker --context desktop-linux exec $container psql -X -U postgres -d $acceptanceDb -Atc "select (select count(*) from public.items)||'|'||(select count(*) from public.inventory_balances)||'|'||(select count(*) from public.sales)||'|'||(select count(*) from public.customer_returns)||'|'||(select count(*) from public.expenses)"
if ($before -ne $after) { throw "Restored counts do not match source counts." }

Write-Host "BACKUP RESTORE VERIFIED"
Write-Host "Disposable restore database: $acceptanceDb"
Write-Host "Verified source/restored counts: $before"
