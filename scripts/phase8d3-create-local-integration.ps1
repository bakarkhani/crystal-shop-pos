<#
.SYNOPSIS
Creates the isolated Phase 8D.3 local stack and synthetic owner/cashier logins.

.DESCRIPTION
Never targets the verified testing or concurrency containers. Installs the
empty prerequisite plus migrations 001-015 once, provisions Auth users through
the local Admin API, and inserts matching staff membership as setup-only work.
Credentials are generated into the untracked integration workspace and are
never printed.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$env:DOCKER_CONTEXT = 'desktop-linux'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workspace = 'C:\projects\crystal-pos-db-integration'
$projectId = 'crystal-pos-db-integration'
$container = 'supabase_db_crystal-pos-db-integration'
$sourceConfig = 'C:\projects\crystal-pos-db-concurrency\supabase\config.toml'
$credentialsPath = Join-Path $workspace '.local-test-credentials.json'
$supabaseCli = 'C:\Program Files\nodejs\npx.cmd'
if (-not (Test-Path -LiteralPath $supabaseCli)) { throw 'Existing npx Supabase CLI launcher was not found.' }

if (-not (Test-Path -LiteralPath $workspace)) { New-Item -ItemType Directory -Path $workspace | Out-Null }
$supabaseDir = Join-Path $workspace 'supabase'
if (-not (Test-Path -LiteralPath $supabaseDir)) {
  New-Item -ItemType Directory -Path $supabaseDir | Out-Null
  Copy-Item -LiteralPath $sourceConfig -Destination (Join-Path $supabaseDir 'config.toml')
  $config = Get-Content -LiteralPath (Join-Path $supabaseDir 'config.toml') -Raw
  $config = $config.Replace('crystal-pos-db-concurrency', $projectId)
  for ($port = 55420; $port -le 55429; $port++) { $config = $config.Replace([string]$port, [string]($port + 1000)) }
  Set-Content -LiteralPath (Join-Path $supabaseDir 'config.toml') -Value $config -Encoding UTF8
}
$actualConfig = Get-Content -LiteralPath (Join-Path $supabaseDir 'config.toml') -Raw
if ($actualConfig -notmatch 'project_id\s*=\s*"crystal-pos-db-integration"') { throw 'Refusing unexpected integration project identity.' }

# Phase 8D.3 needs PostgreSQL, Kong, Auth and PostgREST. Disable optional local
# services that are unrelated to acceptance and, on Windows, make Vector try an
# insecure Docker TCP endpoint. A missing seed file is also not an error here;
# the schema is installed explicitly below in a tracked order.
function Set-SectionBoolean([string]$Text, [string]$Section, [string]$Key, [bool]$Value) {
  $replacement = if ($Value) { 'true' } else { 'false' }
  $pattern = "(?ms)(^\[$([regex]::Escape($Section))\]\s*.*?^$([regex]::Escape($Key))\s*=\s*)(true|false)"
  $updated = [regex]::Replace($Text, $pattern, "`${1}$replacement", 1)
  if ($updated -eq $Text -and $Text -notmatch $pattern) { throw "Missing [$Section] $Key setting in integration config." }
  return $updated
}
$actualConfig = Set-SectionBoolean $actualConfig 'db.seed' 'enabled' $false
$actualConfig = Set-SectionBoolean $actualConfig 'analytics' 'enabled' $false
$actualConfig = Set-SectionBoolean $actualConfig 'storage.vector' 'enabled' $false
$actualConfig = Set-SectionBoolean $actualConfig 'auth' 'enable_signup' $false
Set-Content -LiteralPath (Join-Path $supabaseDir 'config.toml') -Value $actualConfig -Encoding UTF8

Push-Location $workspace
try {
  # CLI start output contains local signing and administrative keys. Capture it
  # rather than writing credentials to the terminal or agent log.
  $startOutput = @(& $supabaseCli supabase start 2>&1)
  if ($LASTEXITCODE -ne 0) { throw 'Supabase integration stack failed to start. Inspect local container logs.' }
}
finally { Pop-Location }

$name = (& docker --context desktop-linux inspect $container --format '{{.Name}}').TrimStart('/')
$image = (& docker --context desktop-linux inspect $container --format '{{.Config.Image}}').Trim()
$health = (& docker --context desktop-linux inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}').Trim()
if ($name -ne $container -or $image -ne 'public.ecr.aws/supabase/postgres:17.12.0.002' -or $health -ne 'healthy') { throw 'Integration database identity or health check failed.' }

$installed = (& docker --context desktop-linux exec $container psql -X -U postgres -d postgres -Atc "select to_regclass('public.operation_idempotency') is not null").Trim()
if ($installed -ne 't') {
  $stage = '/tmp/crystal-pos-integration'
  & docker --context desktop-linux exec $container mkdir -p $stage
  $files = @(
    'supabase/testing/phase8d3_local_supabase_prerequisite.sql',
    'supabase/phase-8a/001_schema.sql', 'supabase/phase-8a/004_domain_completion.sql', 'supabase/phase-8a/002_security.sql',
    'supabase/phase-8d/005_trusted_infrastructure.sql', 'supabase/phase-8d/006_trusted_inventory_checkout.sql',
    'supabase/phase-8d/007_trusted_returns.sql', 'supabase/phase-8d/008_trusted_purchases.sql',
    'supabase/phase-8d/009_trusted_finance.sql', 'supabase/phase-8d/010_trusted_rpc_permissions.sql',
    'supabase/phase-8d/011_security_hardening.sql', 'supabase/phase-8d/012_cashier_catalog_boundary.sql',
    'supabase/phase-8d/013_transaction_financial_integrity.sql', 'supabase/phase-8d/014_acquisition_precision_normalization.sql',
    'supabase/phase-8d/015_monetary_validation_consistency.sql'
  )
  foreach ($relative in $files) {
    $source = Join-Path $projectRoot $relative
    & docker --context desktop-linux cp $source "${container}:${stage}/$([IO.Path]::GetFileName($source))"
    if ($LASTEXITCODE -ne 0) { throw "Failed to stage $relative" }
  }
  foreach ($relative in $files) {
    $nameOnly = [IO.Path]::GetFileName($relative)
    & docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f "$stage/$nameOnly"
    if ($LASTEXITCODE -ne 0) { throw "Migration failed: $nameOnly" }
  }
} else {
  $required = (& docker --context desktop-linux exec $container psql -X -U postgres -d postgres -Atc "select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('trusted_checkout','trusted_return','trusted_finalize_purchase','get_cashier_catalog')").Trim()
  if ($required -ne '4') { throw 'Partially installed integration database detected; refusing automatic repair.' }
}

Push-Location $workspace
try { $statusLines = @(& $supabaseCli supabase status -o env); if ($LASTEXITCODE -ne 0) { throw 'Unable to read local Supabase status.' } }
finally { Pop-Location }
$local = @{}
foreach ($line in $statusLines) { if ($line -match '^([^=]+)="?(.*?)"?$') { $local[$matches[1]] = $matches[2].TrimEnd('"') } }
$apiUrl = $local['API_URL']
$anonKey = if ($local['ANON_KEY']) { $local['ANON_KEY'] } else { $local['PUBLISHABLE_KEY'] }
$serviceKey = if ($local['SERVICE_ROLE_KEY']) { $local['SERVICE_ROLE_KEY'] } else { $local['SECRET_KEY'] }
if ($apiUrl -notmatch '^http://127\.0\.0\.1:56421$' -or -not $anonKey -or -not $serviceKey) { throw 'Unexpected local API identity or missing local setup credentials.' }

function New-Password {
  $bytes = New-Object byte[] 18; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return ([Convert]::ToBase64String($bytes) + 'Aa1!')
}
function Ensure-AuthUser([string]$Email, [string]$Password) {
  $headers = @{ apikey = $serviceKey; Authorization = "Bearer $serviceKey" }
  $list = Invoke-RestMethod -Method Get -Uri "$apiUrl/auth/v1/admin/users?page=1&per_page=1000" -Headers $headers
  $existing = @($list.users | Where-Object { $_.email -eq $Email })
  if ($existing.Count -gt 1) { throw "Duplicate local Auth users for $Email" }
  if ($existing.Count -eq 1) { return [string]$existing[0].id }
  $body = @{ email = $Email; password = $Password; email_confirm = $true } | ConvertTo-Json
  return [string](Invoke-RestMethod -Method Post -Uri "$apiUrl/auth/v1/admin/users" -Headers $headers -ContentType 'application/json' -Body $body).id
}

if (Test-Path -LiteralPath $credentialsPath) {
  $credentials = Get-Content -LiteralPath $credentialsPath -Raw | ConvertFrom-Json
} else {
  $credentials = [pscustomobject]@{
    ownerEmail = 'pos-owner@local.invalid'; ownerPassword = New-Password
    cashierEmail = 'pos-cashier@local.invalid'; cashierPassword = New-Password
    outsiderEmail = 'pos-outsider@local.invalid'; outsiderPassword = New-Password
    inactiveEmail = 'pos-inactive@local.invalid'; inactivePassword = New-Password
  }
  $credentials | ConvertTo-Json | Set-Content -LiteralPath $credentialsPath -Encoding UTF8
}
$ownerId = Ensure-AuthUser $credentials.ownerEmail $credentials.ownerPassword
$cashierId = Ensure-AuthUser $credentials.cashierEmail $credentials.cashierPassword
$null = Ensure-AuthUser $credentials.outsiderEmail $credentials.outsiderPassword
$inactiveId = Ensure-AuthUser $credentials.inactiveEmail $credentials.inactivePassword
$membershipSql = "do `$`$ begin if exists(select 1 from public.staff where user_id='$ownerId'::uuid and (role<>'owner' or not active)) or exists(select 1 from public.staff where user_id='$cashierId'::uuid and (role<>'staff' or not active)) or exists(select 1 from public.staff where user_id='$inactiveId'::uuid and (role<>'staff' or active)) then raise exception 'existing_staff_mismatch'; end if; insert into public.staff(user_id,display_name,role,active) values('$ownerId','Local Test Owner','owner',true) on conflict(user_id) do nothing; insert into public.staff(user_id,display_name,role,active) values('$cashierId','Local Test Cashier','staff',true) on conflict(user_id) do nothing; insert into public.staff(user_id,display_name,role,active) values('$inactiveId','Local Inactive Staff','staff',false) on conflict(user_id) do nothing; end `$`$;"
& docker --context desktop-linux exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c $membershipSql
if ($LASTEXITCODE -ne 0) { throw 'Local staff membership setup failed.' }

$envFile = Join-Path $projectRoot '.env.local'
$lines = if (Test-Path $envFile) { @(Get-Content $envFile | Where-Object { $_ -notmatch '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_ANON_KEY|NEXT_PUBLIC_ALLOW_REMOTE_SUPABASE|ALLOW_REMOTE_SUPABASE|POS_TRUSTED_WRITES_ENABLED|NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED|POS_STAFF_ADMIN_ENABLED|NEXT_PUBLIC_STAFF_ADMIN_ENABLED|SUPABASE_SERVICE_ROLE_KEY|POS_AUTH_REDIRECT_URL|ECOMMERCE_CATALOG_PATH)=' }) } else { @() }
$approvedCatalog = Join-Path $projectRoot 'data\catalog\baby-care-approved.json'
$lines += "NEXT_PUBLIC_SUPABASE_URL=$apiUrl", "NEXT_PUBLIC_SUPABASE_ANON_KEY=$anonKey", 'NEXT_PUBLIC_ALLOW_REMOTE_SUPABASE=false', 'ALLOW_REMOTE_SUPABASE=false', 'POS_TRUSTED_WRITES_ENABLED=false', 'NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED=false', 'POS_STAFF_ADMIN_ENABLED=false', 'NEXT_PUBLIC_STAFF_ADMIN_ENABLED=false', "SUPABASE_SERVICE_ROLE_KEY=$serviceKey", 'POS_AUTH_REDIRECT_URL=http://127.0.0.1:3000/login?recovery=1', "ECOMMERCE_CATALOG_PATH=$approvedCatalog"
Set-Content -LiteralPath $envFile -Value $lines -Encoding UTF8
Write-Host "PHASE 8D.3 isolated local Auth setup: PASS (credentials saved only in $credentialsPath)"
