<#
.SYNOPSIS
Applies migration 017 to a new disposable clone and runs register-close acceptance.

.DESCRIPTION
The verified integration database is read only. The script refuses unexpected
container/project/migration state, creates a uniquely named database in the same
local PostgreSQL container, restores a pg_dump clone, applies only migration 017,
and runs sequential and two-session contention assertions. It never drops a DB.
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
$acceptanceDb = "crystal_pos_close_017_$stamp"
$stage = "/tmp/crystal-pos-close-017-$stamp"
$publicDump = "$stage/public.dump"
$authUsersDump = "$stage/auth-users.dump"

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
$state = Query $sourceDb "select current_database()||'|'||(to_regprocedure('public.trusted_manage_staff(jsonb)') is not null)::text||'|'||(to_regprocedure('public.trusted_close_register(jsonb)') is not null)::text"
if ($state -notin @('postgres|true|false','postgres|t|f')) { throw "Refusing source migration state: $state" }
if ((Query $sourceDb "select count(*) from pg_database where datname='$acceptanceDb'") -ne '0') { throw 'Generated acceptance database name unexpectedly exists.' }

Invoke-Docker @('exec',$container,'mkdir','-p',$stage)
# Clone only the application schema and its Auth identity FK target. Restoring
# unrelated Realtime/Storage platform schemas requires privileged internal roles
# and is unnecessary for register-close acceptance.
Invoke-Docker @('exec',$container,'pg_dump','-Fc','--no-owner','--no-privileges','-U','postgres','-d',$sourceDb,'-n','public','-f',$publicDump)
Invoke-Docker @('exec',$container,'pg_dump','-Fc','--no-owner','--no-privileges','-U','postgres','-d',$sourceDb,'-t','auth.users','-f',$authUsersDump)
Invoke-Docker @('exec',$container,'createdb','-T','template0','-U','postgres',$acceptanceDb)
# This database was created by the immediately preceding command and has no
# user data. Replacing its default empty public schema cannot affect the source.
Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d',$acceptanceDb,'-c',"drop schema public cascade; create schema auth; create or replace function auth.uid() returns uuid language sql stable as `$`$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'))::uuid `$`$;")
Invoke-Docker @('exec',$container,'pg_restore','--exit-on-error','--no-owner','--no-privileges','-U','postgres','-d',$acceptanceDb,$authUsersDump)
Invoke-Docker @('exec',$container,'pg_restore','--exit-on-error','--no-owner','--no-privileges','-U','postgres','-d',$acceptanceDb,$publicDump)
# Reproduce only the source database's baseline schema visibility. Object-level
# RPC permissions are deliberately not replayed; migration 017 must establish
# and pass its own exact function ACL assertions.
Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d',$acceptanceDb,'-c','grant usage on schema public to public, anon, authenticated, service_role; grant usage on schema auth to anon, authenticated, service_role;')

$assets = @(
  'supabase/phase-8d/017_register_close_idempotency_audit.sql',
  'supabase/testing/phase8d3_register_close_017_assertions.sql',
  'supabase/testing/phase8d3_register_close_017_concurrency_fixture.sql',
  'supabase/testing/phase8d3_register_close_017_concurrency_holder.sql',
  'supabase/testing/phase8d3_register_close_017_concurrency_contender.sql',
  'supabase/testing/phase8d3_register_close_017_concurrency_assertions.sql'
)
foreach ($asset in $assets) {
  $source = Join-Path $projectRoot ($asset -replace '/', '\')
  if (-not (Test-Path -LiteralPath $source)) { throw "Missing acceptance asset: $asset" }
  Invoke-Docker @('cp',$source,"${container}:$stage/$([IO.Path]::GetFileName($source))")
}
function PsqlFile([string]$File) { Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-U','postgres','-d',$acceptanceDb,'-f',"$stage/$File") }

PsqlFile '017_register_close_idempotency_audit.sql'
if ((Query $acceptanceDb "select (to_regprocedure('public.trusted_close_register(jsonb)') is not null)::text") -notin @('true','t')) { throw 'Migration 017 did not install in the disposable database.' }
PsqlFile 'phase8d3_register_close_017_assertions.sql'
PsqlFile 'phase8d3_register_close_017_concurrency_fixture.sql'

$common = @('--context',$context,'exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-U','postgres','-d',$acceptanceDb)
function Start-DockerSession([string]$File) {
  $info = New-Object System.Diagnostics.ProcessStartInfo
  $info.FileName = 'docker.exe'
  $info.Arguments = (($common + @('-f',"$stage/$File")) -join ' ')
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $info
  if (-not $process.Start()) { throw "Unable to start database session $File." }
  return [pscustomobject]@{
    Process = $process
    Stdout = $process.StandardOutput.ReadToEndAsync()
    Stderr = $process.StandardError.ReadToEndAsync()
  }
}
$holder = Start-DockerSession 'phase8d3_register_close_017_concurrency_holder.sql'
$holderPid = $null
for ($i=0; $i -lt 50 -and -not $holderPid; $i++) {
  Start-Sleep -Milliseconds 100
  $candidate = Query $acceptanceDb "select pid from pg_stat_activity where datname='$acceptanceDb' and application_name='phase8d3-close-holder' and state='active' limit 1"
  if ($candidate -match '^\d+$') {
    $held = Query $acceptanceDb "select exists(select 1 from pg_locks where pid=$candidate and locktype='advisory' and granted)::text"
    if ($held -in @('true','t')) { $holderPid = [int]$candidate }
  }
}
if (-not $holderPid) { throw 'Holder did not expose the expected live advisory lock.' }
$contender = Start-DockerSession 'phase8d3_register_close_017_concurrency_contender.sql'
$contenderPid = $null; $blocked = $false
for ($i=0; $i -lt 60 -and -not $blocked; $i++) {
  Start-Sleep -Milliseconds 100
  $candidate = Query $acceptanceDb "select pid from pg_stat_activity where datname='$acceptanceDb' and application_name='phase8d3-close-contender' limit 1"
  if ($candidate -match '^\d+$') {
    $contenderPid = [int]$candidate
    $pair = Query $acceptanceDb "select '$contenderPid|'||unnest(pg_blocking_pids($contenderPid))"
    if ($pair -eq "$contenderPid|$holderPid") { $blocked = $true }
  }
}
if (-not $blocked) { throw 'No matching pg_blocking_pids contention was observed.' }
$holderDone = $holder.Process.WaitForExit(30000)
$contenderDone = $contender.Process.WaitForExit(30000)
if (-not $holderDone -or -not $contenderDone) {
  Query $acceptanceDb "select pg_terminate_backend(pid) from pg_stat_activity where datname='$acceptanceDb' and application_name like 'phase8d3-close-%'" | Out-Null
  throw 'Register-close sessions exceeded the bounded completion timeout.'
}
$holderText = $holder.Stdout.Result + $holder.Stderr.Result
$contenderText = $contender.Stdout.Result + $contender.Stderr.Result
if ($holder.Process.ExitCode -ne 0) { throw "Holder failed:`n$holderText" }
if ($contender.Process.ExitCode -eq 0 -or $contenderText -notmatch '55000' -or $contenderText -notmatch 'register session is not open') { throw "Contender did not produce the expected 55000 business rejection:`n$contenderText" }
if ($contenderText -match '55P03|40P01|statement timeout|lock timeout') { throw "Unexpected timeout/deadlock:`n$contenderText" }
PsqlFile 'phase8d3_register_close_017_concurrency_assertions.sql'

Write-Host "PHASE 8D.3 MIGRATION 017 ACCEPTANCE: PASS"
Write-Host "Disposable evidence database: $acceptanceDb"
Write-Host "Observed blocker pair: $contenderPid|$holderPid"
Write-Host 'Source integration database was not migrated or mutated.'
