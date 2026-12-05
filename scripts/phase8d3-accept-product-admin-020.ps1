<#
.SYNOPSIS
Applies migration 020 to a new disposable clone and runs product-admin assertions.
.DESCRIPTION
The verified integration database is read-only. This script validates the exact
local project/container, clones only public plus auth.users into a new database,
applies only migration 020, runs rollback-only assertions, and never drops a DB.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$context = 'desktop-linux'
$container = 'supabase_db_crystal-pos-db-integration'
$workspace = 'C:\projects\crystal-pos-db-integration'
$sourceDb = 'postgres'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$config = Join-Path $workspace 'supabase\config.toml'
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$acceptanceDb = "crystal_pos_product_020_$stamp"
$stage = "/tmp/crystal-pos-product-020-$stamp"

function Invoke-Docker([string[]]$Arguments) {
  & docker --context $context @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Docker command failed with exit code $LASTEXITCODE." }
}
function Query([string]$Database,[string]$Sql) {
  $value = & docker --context $context exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d $Database -Atc $Sql
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL identity/state query failed.' }
  return ($value | Out-String).Trim()
}

if (-not (Test-Path -LiteralPath $config)) { throw 'Integration Supabase configuration is missing.' }
$configText = Get-Content -LiteralPath $config -Raw
if ($configText -notmatch 'project_id\s*=\s*"crystal-pos-db-integration"' -or $configText -notmatch '(?m)^port\s*=\s*56422\s*$') { throw 'Refusing unexpected project identity or PostgreSQL port.' }
$name = (& docker --context $context inspect $container --format '{{.Name}}').TrimStart('/')
$health = (& docker --context $context inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}').Trim()
if ($LASTEXITCODE -ne 0 -or $name -ne $container -or $health -ne 'healthy') { throw 'Verified local integration container is unavailable or unhealthy.' }
$sourceState = Query $sourceDb "select current_database()||'|'||(to_regprocedure('public.get_current_register_projection()') is not null)::text||'|'||(to_regprocedure('public.trusted_manage_product(jsonb)') is not null)::text"
if ($sourceState -notin @('postgres|true|false','postgres|t|f')) { throw "Refusing source migration state: $sourceState" }
if ((Query $sourceDb "select count(*) from pg_database where datname='$acceptanceDb'") -ne '0') { throw 'Generated acceptance database name unexpectedly exists.' }
$sourceCounts = Query $sourceDb "select count(*)||'|'||(select count(*) from public.product_variants)||'|'||(select count(*) from public.inventory_balances)||'|'||(select count(*) from public.sales) from public.items"

Invoke-Docker @('exec',$container,'mkdir','-p',$stage)
Invoke-Docker @('exec',$container,'pg_dump','-Fc','--no-owner','--no-privileges','-U','postgres','-d',$sourceDb,'-n','public','-f',"$stage/public.dump")
Invoke-Docker @('exec',$container,'pg_dump','-Fc','--no-owner','--no-privileges','-U','postgres','-d',$sourceDb,'-t','auth.users','-f',"$stage/auth-users.dump")
Invoke-Docker @('exec',$container,'createdb','-T','template0','-U','postgres',$acceptanceDb)
Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d',$acceptanceDb,'-c',"drop schema public cascade; create schema auth; create or replace function auth.uid() returns uuid language sql stable as `$`$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'))::uuid `$`$;")
Invoke-Docker @('exec',$container,'pg_restore','--exit-on-error','--no-owner','--no-privileges','-U','postgres','-d',$acceptanceDb,"$stage/auth-users.dump")
Invoke-Docker @('exec',$container,'pg_restore','--exit-on-error','--no-owner','--no-privileges','-U','postgres','-d',$acceptanceDb,"$stage/public.dump")
Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d',$acceptanceDb,'-c','grant usage on schema public to public, anon, authenticated, service_role; grant usage on schema auth to anon, authenticated, service_role;')

$assets = @('supabase/phase-8d/020_trusted_product_administration.sql','supabase/testing/phase8d3_product_admin_020_assertions.sql')
foreach ($asset in $assets) {
  $source = Join-Path $projectRoot ($asset -replace '/', '\')
  if (-not (Test-Path -LiteralPath $source)) { throw "Missing acceptance asset: $asset" }
  Invoke-Docker @('cp',$source,"${container}:$stage/$([IO.Path]::GetFileName($source))")
}
foreach ($file in @('020_trusted_product_administration.sql','phase8d3_product_admin_020_assertions.sql')) {
  Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-U','postgres','-d',$acceptanceDb,'-f',"$stage/$file")
}
if ((Query $acceptanceDb "select (to_regprocedure('public.trusted_manage_product(jsonb)') is not null)::text") -notin @('true','t')) { throw 'Migration 020 was not installed in the disposable database.' }
if ((Query $sourceDb "select (to_regprocedure('public.trusted_manage_product(jsonb)') is not null)::text") -notin @('false','f')) { throw 'Source database was unexpectedly migrated.' }
if ((Query $sourceDb "select count(*)||'|'||(select count(*) from public.product_variants)||'|'||(select count(*) from public.inventory_balances)||'|'||(select count(*) from public.sales) from public.items") -ne $sourceCounts) { throw 'Source database counts changed unexpectedly.' }

Write-Host 'PHASE 8D.3 PRODUCT ADMIN 020 ACCEPTANCE: PASS'
Write-Host "Disposable evidence database: $acceptanceDb"
Write-Host 'Source integration database was not migrated or mutated.'
