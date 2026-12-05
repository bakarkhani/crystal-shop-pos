[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$container = "supabase_db_crystal-pos-db-integration"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$stamp = Get-Date -Format "yyyyMMddHHmmss"
$database = "crystal_pos_migration_rehearsal_$stamp"
$stage = "/tmp/crystal-pos-migration-rehearsal-$stamp"

$health = docker --context desktop-linux inspect $container --format "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}"
if ($LASTEXITCODE -ne 0 -or $health -ne "healthy") { throw "Approved isolated integration database is unavailable." }

docker --context desktop-linux exec $container mkdir -p $stage
docker --context desktop-linux exec $container createdb -T template0 -U postgres $database
if ($LASTEXITCODE -ne 0) { throw "Could not create disposable rehearsal database." }

$createAuth = "create schema auth; create or replace function auth.uid() returns uuid language sql stable as `$$ select coalesce(nullif(current_setting(''request.jwt.claim.sub'',true),''''),(nullif(current_setting(''request.jwt.claims'',true),'''' )::jsonb->>''sub''))::uuid `$$;"
docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d $database -c $createAuth
if ($LASTEXITCODE -ne 0) { throw "Could not initialize disposable auth compatibility." }

$files = @(
  "supabase/testing/legacy_synthetic_baseline.sql",
  "supabase/phase-8a/001_schema.sql",
  "supabase/phase-8a/004_domain_completion.sql",
  "supabase/phase-8a/002_security.sql",
  "supabase/phase-8d/005_trusted_infrastructure.sql",
  "supabase/phase-8d/006_trusted_inventory_checkout.sql",
  "supabase/phase-8d/007_trusted_returns.sql",
  "supabase/phase-8d/008_trusted_purchases.sql",
  "supabase/phase-8d/009_trusted_finance.sql",
  "supabase/phase-8d/010_trusted_rpc_permissions.sql",
  "supabase/phase-8d/011_security_hardening.sql",
  "supabase/phase-8d/012_cashier_catalog_boundary.sql",
  "supabase/phase-8d/013_transaction_financial_integrity.sql",
  "supabase/phase-8d/014_acquisition_precision_normalization.sql",
  "supabase/phase-8d/015_monetary_validation_consistency.sql",
  "supabase/phase-8d/016_trusted_staff_administration.sql",
  "supabase/phase-8d/017_register_close_idempotency_audit.sql",
  "supabase/phase-8d/018_current_register_read_model.sql",
  "supabase/phase-8d/019_register_opening_staff_projection.sql",
  "supabase/phase-8d/020_trusted_product_administration.sql"
)

foreach ($file in $files) {
  $hostFile = Join-Path $repo ($file -replace '/', '\')
  $name = [IO.Path]::GetFileName($hostFile)
  docker --context desktop-linux cp $hostFile "${container}:$stage/$name"
  if ($LASTEXITCODE -ne 0) { throw "Could not stage $file." }
  docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d $database -f "$stage/$name"
  if ($LASTEXITCODE -ne 0) { throw "Migration rehearsal failed at $file." }
  Write-Host "PASS $file"
}

$state = docker --context desktop-linux exec $container psql -X -U postgres -d $database -Atc "select current_database()||'|'||(to_regprocedure('public.trusted_checkout(jsonb)') is not null)::text||'|'||(to_regprocedure('public.trusted_manage_product(jsonb)') is not null)::text||'|'||(to_regprocedure('public.get_current_register_projection()') is not null)::text||'|'||(to_regprocedure('public.trusted_manage_staff(jsonb)') is not null)::text"
if ($state -notin @("$database|true|true|true|true", "$database|t|t|t|t")) { throw "Core rehearsal RPC state is incomplete: $state" }

Write-Host "MIGRATION REHEARSAL PASS"
Write-Host "Disposable database: $database"
