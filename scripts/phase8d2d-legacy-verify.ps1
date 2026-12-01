<#
.SYNOPSIS
Installs and verifies one isolated Phase 8D.2D legacy target database.
.DESCRIPTION
Creates a new database inside the verified local concurrency PostgreSQL
container. It never drops, resets, or migrates the existing postgres database.
Run each target once. A failed target is retained for inspection and is not
automatically retried.
.EXAMPLE
.\scripts\phase8d2d-legacy-verify.ps1 -Target fresh
.EXAMPLE
.\scripts\phase8d2d-legacy-verify.ps1 -Target populated
#>
param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('fresh','populated')]
  [string]$Target
)

$ErrorActionPreference='Stop'
$container='supabase_db_crystal-pos-db-concurrency'
$project='crystal-pos-db-concurrency'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$database=if($Target -eq 'fresh'){'crystal_pos_fresh_8d2d'}else{'crystal_pos_legacy_8d2d'}
$remote='/tmp/crystal-pos-legacy-verification'

function Docker-Value([string]$format) {
  $value=@(& docker --context desktop-linux inspect $container --format $format 2>&1)
  if($LASTEXITCODE -ne 0){throw "Docker inspection failed: $($value -join [Environment]::NewLine)"}
  return ($value -join '').Trim()
}
function Copy-Sql([string]$source,[string]$name) {
  if(-not (Test-Path -LiteralPath $source)){throw "Required SQL file is missing: $source"}
  & docker --context desktop-linux cp $source "$container`:$remote/$name"
  if($LASTEXITCODE -ne 0){throw "Failed to stage $name"}
}
function Invoke-Sql([string]$name) {
  Write-Host "[$Target] applying $name"
  & docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d $database -f "$remote/$name"
  if($LASTEXITCODE -ne 0){throw "[$Target] SQL failed at $name; database $database was retained for inspection"}
}

$name=Docker-Value '{{.Name}}'
$image=Docker-Value '{{.Config.Image}}'
$running=Docker-Value '{{.State.Running}}'
$health=Docker-Value '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}'
$labelsJson=Docker-Value '{{json .Config.Labels}}'
$labels=$labelsJson | ConvertFrom-Json
if($name -ne "/$container" -or $image -notmatch 'supabase/postgres' -or $running -ne 'true' -or $health -ne 'healthy' -or $labels.'com.supabase.cli.project' -ne $project){
  throw "Unexpected database identity: name=$name image=$image running=$running health=$health project=$($labels.'com.supabase.cli.project')"
}

$exists=@(& docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -At -c "select count(*) from pg_database where datname='$database'" 2>&1)
if($LASTEXITCODE -ne 0){throw "Database preflight failed: $($exists -join [Environment]::NewLine)"}
if(($exists -join '').Trim() -ne '0'){throw "Database $database already exists; refusing to reapply migrations or overwrite evidence"}

& docker --context desktop-linux exec $container mkdir -p $remote
if($LASTEXITCODE -ne 0){throw 'Failed to create SQL staging directory'}

$files=[ordered]@{
  '001_schema.sql'=(Join-Path $repo 'supabase\phase-8a\001_schema.sql')
  '004_domain_completion.sql'=(Join-Path $repo 'supabase\phase-8a\004_domain_completion.sql')
  '002_security.sql'=(Join-Path $repo 'supabase\phase-8a\002_security.sql')
  '005_trusted_infrastructure.sql'=(Join-Path $repo 'supabase\phase-8d\005_trusted_infrastructure.sql')
  '006_trusted_inventory_checkout.sql'=(Join-Path $repo 'supabase\phase-8d\006_trusted_inventory_checkout.sql')
  '007_trusted_returns.sql'=(Join-Path $repo 'supabase\phase-8d\007_trusted_returns.sql')
  '008_trusted_purchases.sql'=(Join-Path $repo 'supabase\phase-8d\008_trusted_purchases.sql')
  '009_trusted_finance.sql'=(Join-Path $repo 'supabase\phase-8d\009_trusted_finance.sql')
  '010_trusted_rpc_permissions.sql'=(Join-Path $repo 'supabase\phase-8d\010_trusted_rpc_permissions.sql')
  '011_security_hardening.sql'=(Join-Path $repo 'supabase\phase-8d\011_security_hardening.sql')
  '012_cashier_catalog_boundary.sql'=(Join-Path $repo 'supabase\phase-8d\012_cashier_catalog_boundary.sql')
  '013_transaction_financial_integrity.sql'=(Join-Path $repo 'supabase\phase-8d\013_transaction_financial_integrity.sql')
  '014_acquisition_precision_normalization.sql'=(Join-Path $repo 'supabase\phase-8d\014_acquisition_precision_normalization.sql')
  '015_monetary_validation_consistency.sql'=(Join-Path $repo 'supabase\phase-8d\015_monetary_validation_consistency.sql')
}
$prerequisite=if($Target -eq 'fresh'){'phase8d2d_empty_prerequisite.sql'}else{'legacy_synthetic_baseline.sql'}
$assertion=if($Target -eq 'fresh'){'phase8d2d_legacy_fresh_assertions.sql'}else{'phase8d2d_legacy_assertions.sql'}
Copy-Sql (Join-Path $repo "supabase\testing\$prerequisite") $prerequisite
foreach($entry in $files.GetEnumerator()){Copy-Sql $entry.Value $entry.Key}
Copy-Sql (Join-Path $repo "supabase\testing\$assertion") $assertion

& docker --context desktop-linux exec $container createdb -U postgres $database
if($LASTEXITCODE -ne 0){throw "Failed to create isolated database $database"}

Invoke-Sql $prerequisite
foreach($name in $files.Keys){Invoke-Sql $name}
Invoke-Sql $assertion
Write-Output "PHASE 8D.2D LEGACY $($Target.ToUpperInvariant()): PASS ($database)"
