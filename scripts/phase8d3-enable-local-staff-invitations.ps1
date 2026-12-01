<#
.SYNOPSIS
Configures the already-verified local integration stack for staff invitations.

.DESCRIPTION
Reads the local Supabase administrative key into the untracked .env.local file
without printing it. Refuses remote, concurrency, legacy, unhealthy or
unmigrated targets. This does not enable POS financial writes.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$env:DOCKER_CONTEXT = 'desktop-linux'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workspace = 'C:\projects\crystal-pos-db-integration'
$container = 'supabase_db_crystal-pos-db-integration'
$configPath = Join-Path $workspace 'supabase\config.toml'
$envPath = Join-Path $projectRoot '.env.local'
$supabaseCli = 'C:\Program Files\nodejs\npx.cmd'

if (-not (Test-Path -LiteralPath $configPath) -or -not (Test-Path -LiteralPath $envPath)) { throw 'Verified local integration configuration is missing.' }
$config = Get-Content -LiteralPath $configPath -Raw
if ($config -notmatch 'project_id\s*=\s*"crystal-pos-db-integration"' -or $config -notmatch '(?m)^port\s*=\s*56421\s*$') { throw 'Refusing unexpected Supabase project or API port.' }
$name = (& docker --context desktop-linux inspect $container --format '{{.Name}}').TrimStart('/')
$image = (& docker --context desktop-linux inspect $container --format '{{.Config.Image}}').Trim()
$health = (& docker --context desktop-linux inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}').Trim()
if ($name -ne $container -or $image -ne 'public.ecr.aws/supabase/postgres:17.12.0.002' -or $health -ne 'healthy') { throw 'Local integration database identity or health verification failed.' }
$state = (& docker --context desktop-linux exec $container psql -X -U postgres -d postgres -Atc "select (to_regprocedure('public.trusted_manage_staff(jsonb)') is not null)::text || '|' || (to_regprocedure('public.trusted_close_register(jsonb)') is not null)::text").Trim()
if ($state -ne 'true|false' -and $state -ne 't|f') { throw 'Migration 016 is required and migration 017 must remain absent.' }

Push-Location $workspace
try {
  $oldPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $status = @(& $supabaseCli supabase status -o env 2>$null)
  $exit = $LASTEXITCODE
  $ErrorActionPreference = $oldPreference
  if ($exit -ne 0) { throw 'Unable to read local Supabase status.' }
} finally { Pop-Location }
$values = @{}
foreach ($line in $status) { if ($line -match '^([^=]+)="?(.*?)"?$') { $values[$matches[1]] = $matches[2].TrimEnd('"') } }
if ($values.API_URL -ne 'http://127.0.0.1:56421' -or -not $values.SERVICE_ROLE_KEY) { throw 'Unexpected local API identity or missing administrative setup key.' }

$lines = @(Get-Content -LiteralPath $envPath | Where-Object { $_ -notmatch '^(SUPABASE_SERVICE_ROLE_KEY|POS_STAFF_ADMIN_ENABLED|NEXT_PUBLIC_STAFF_ADMIN_ENABLED|POS_AUTH_REDIRECT_URL)=' })
$trusted = $lines | Where-Object { $_ -match '^(POS_TRUSTED_WRITES_ENABLED|NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED)=' }
if (@($trusted | Where-Object { $_ -notmatch '=false$' }).Count -gt 0) { throw 'Refusing to configure invitations while trusted financial writes are enabled.' }
$lines += "SUPABASE_SERVICE_ROLE_KEY=$($values.SERVICE_ROLE_KEY)", 'POS_STAFF_ADMIN_ENABLED=true', 'NEXT_PUBLIC_STAFF_ADMIN_ENABLED=true', 'POS_AUTH_REDIRECT_URL=http://127.0.0.1:3000/login?recovery=1'
Set-Content -LiteralPath $envPath -Value $lines -Encoding UTF8
Write-Host 'PHASE 8D.3 local staff invitation configuration: PASS (financial writes remain disabled)'
