<#
.SYNOPSIS
Runs genuine browser-to-PostgreSQL register-close acceptance in a new local Supabase stack.
.DESCRIPTION
Creates or resumes only crystal-pos-db-register-close-e2e on ports 57421-57424.
It refuses partial/unknown targets, installs migrations 001-017 once on a fresh
target, provisions synthetic local Auth users, snapshots before financial
fixtures, and preserves all evidence. Existing integration databases are read-only.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$context = 'desktop-linux'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$workspace = 'C:\projects\crystal-pos-db-register-close-e2e'
$projectId = 'crystal-pos-db-register-close-e2e'
$container = "supabase_db_$projectId"
$config = Join-Path $workspace 'supabase\config.toml'
$credentialsPath = Join-Path $workspace '.local-test-credentials.json'
$evidencePath = Join-Path $workspace 'register-close-evidence.json'
$npx = 'C:\Program Files\nodejs\npx.cmd'

function Invoke-Docker([string[]]$Arguments) { & docker --context $context @Arguments; if ($LASTEXITCODE -ne 0) { throw "Docker failed ($LASTEXITCODE)." } }
function Query([string]$Sql) { $v = & docker --context $context exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -Atc $Sql; if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL query failed.' }; return ($v | Out-String).Trim() }
function Set-Bool([string]$Text,[string]$Section,[string]$Key,[bool]$Value) { $p="(?ms)(^\[$([regex]::Escape($Section))\]\s*.*?^$([regex]::Escape($Key))\s*=\s*)(true|false)"; $r=if($Value){'true'}else{'false'}; $u=[regex]::Replace($Text,$p,"`${1}$r",1); if($u -eq $Text -and $Text -notmatch $p){throw "Missing [$Section] $Key"}; return $u }

if (-not (Test-Path -LiteralPath $config)) {
  New-Item -ItemType Directory -Path (Split-Path $config) -Force | Out-Null
  $source = Get-Content 'C:\projects\crystal-pos-db-integration\supabase\config.toml' -Raw
  $source = $source.Replace('crystal-pos-db-integration',$projectId)
  for ($port=56420; $port -le 56429; $port++) { $source=$source.Replace([string]$port,[string]($port+1000)) }
  $source=Set-Bool $source 'analytics' 'enabled' $false; $source=Set-Bool $source 'storage.vector' 'enabled' $false; $source=Set-Bool $source 'db.seed' 'enabled' $false
  Set-Content -LiteralPath $config -Value $source -Encoding UTF8
}
$configText=Get-Content $config -Raw
if($configText -notmatch 'project_id\s*=\s*"crystal-pos-db-register-close-e2e"' -or $configText -notmatch '(?m)^port\s*=\s*57422\s*$'){throw 'Refusing unexpected disposable project identity.'}
$requiredRunning=$true
foreach($required in @($container,"supabase_auth_$projectId","supabase_kong_$projectId","supabase_rest_$projectId")){
  $running=(& docker --context $context inspect $required --format '{{.State.Running}}' 2>$null | Out-String).Trim()
  if($LASTEXITCODE -ne 0 -or $running -ne 'true'){$requiredRunning=$false;break}
}
if(-not $requiredRunning){Push-Location $workspace; try { $null=@(& $npx supabase start 2>&1); if($LASTEXITCODE -ne 0){throw 'Disposable Supabase stack failed to start.'} } finally { Pop-Location }}
$name=(& docker --context $context inspect $container --format '{{.Name}}').TrimStart('/'); $health=(& docker --context $context inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}').Trim()
if($name -ne $container -or $health -ne 'healthy'){throw 'Disposable database identity/health failed.'}

$hasBase=Query "select (to_regclass('public.operation_idempotency') is not null)::text"; $has017=Query "select (to_regprocedure('public.trusted_close_register(jsonb)') is not null)::text"
if($hasBase -in @('false','f')){
  if($has017 -notin @('false','f')){throw 'Partial disposable schema detected.'}
  $stage='/tmp/register-close-e2e-install'; Invoke-Docker @('exec',$container,'mkdir','-p',$stage)
  $files=@('supabase/testing/phase8d3_local_supabase_prerequisite.sql','supabase/phase-8a/001_schema.sql','supabase/phase-8a/004_domain_completion.sql','supabase/phase-8a/002_security.sql','supabase/phase-8d/005_trusted_infrastructure.sql','supabase/phase-8d/006_trusted_inventory_checkout.sql','supabase/phase-8d/007_trusted_returns.sql','supabase/phase-8d/008_trusted_purchases.sql','supabase/phase-8d/009_trusted_finance.sql','supabase/phase-8d/010_trusted_rpc_permissions.sql','supabase/phase-8d/011_security_hardening.sql','supabase/phase-8d/012_cashier_catalog_boundary.sql','supabase/phase-8d/013_transaction_financial_integrity.sql','supabase/phase-8d/014_acquisition_precision_normalization.sql','supabase/phase-8d/015_monetary_validation_consistency.sql','supabase/phase-8d/016_trusted_staff_administration.sql','supabase/phase-8d/017_register_close_idempotency_audit.sql')
  foreach($f in $files){$src=Join-Path $projectRoot ($f -replace '/','\'); Invoke-Docker @('cp',$src,"${container}:$stage/$([IO.Path]::GetFileName($src))")}
  foreach($f in $files){Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-f',"$stage/$([IO.Path]::GetFileName($f))")}
} elseif($has017 -notin @('true','t')) { throw 'Partially migrated disposable target; refusing repair.' }
if((Query "select current_database()||'|'||(to_regprocedure('public.trusted_manage_staff(jsonb)') is not null)::text||'|'||(to_regprocedure('public.trusted_close_register(jsonb)') is not null)::text") -notin @('postgres|true|true','postgres|t|t')){throw 'Disposable migration prerequisites failed.'}

Push-Location $workspace; try{$status=@(& $npx supabase status -o env);if($LASTEXITCODE -ne 0){throw 'Cannot inspect disposable Supabase status.'}}finally{Pop-Location}
$local=@{};foreach($line in $status){if($line -match '^([^=]+)="?(.*?)"?$'){$local[$matches[1]]=$matches[2].TrimEnd('"')}}
$api=$local['API_URL'];$anon=if($local['ANON_KEY']){$local['ANON_KEY']}else{$local['PUBLISHABLE_KEY']};$service=if($local['SERVICE_ROLE_KEY']){$local['SERVICE_ROLE_KEY']}else{$local['SECRET_KEY']}
if($api -ne 'http://127.0.0.1:57421' -or -not $anon -or -not $service){throw 'Unexpected disposable API identity.'}
function New-Password{$b=New-Object byte[] 18;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);return([Convert]::ToBase64String($b)+'Aa1!')}
if(Test-Path $credentialsPath){$credentials=Get-Content $credentialsPath -Raw|ConvertFrom-Json}else{$credentials=[pscustomobject]@{ownerEmail='close-owner@local.invalid';ownerPassword=New-Password;cashierEmail='close-cashier@local.invalid';cashierPassword=New-Password};$credentials|ConvertTo-Json|Set-Content $credentialsPath -Encoding UTF8}
function Ensure-User($Email,$Password){$h=@{apikey=$service;Authorization="Bearer $service"};$users=Invoke-RestMethod -Method Get -Uri "$api/auth/v1/admin/users?page=1&per_page=1000" -Headers $h;$found=@($users.users|Where-Object email -eq $Email);if($found.Count -gt 1){throw 'Duplicate synthetic Auth identity.'};if($found.Count -eq 1){return [string]$found[0].id};$body=@{email=$Email;password=$Password;email_confirm=$true}|ConvertTo-Json;return [string](Invoke-RestMethod -Method Post -Uri "$api/auth/v1/admin/users" -Headers $h -ContentType 'application/json' -Body $body).id}
$ownerId=Ensure-User $credentials.ownerEmail $credentials.ownerPassword;$cashierId=Ensure-User $credentials.cashierEmail $credentials.cashierPassword
$sql="insert into public.staff(user_id,display_name,role,active) values('$ownerId'::uuid,'E2E Owner','owner',true),('$cashierId'::uuid,'E2E Cashier','staff',true) on conflict(user_id) do nothing;"
Invoke-Docker @('exec',$container,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-c',$sql)
$sessionCount=Query "select count(*) from public.register_sessions"
if((Query "select count(*) from public.sales") -ne '0'){throw 'Unexpected sale data in disposable register-close target.'}
$resumeEvidence=$sessionCount -eq '1' -and (Test-Path -LiteralPath $evidencePath)
if($sessionCount -ne '0' -and -not $resumeEvidence){throw 'Disposable fixture target is partially or unexpectedly consumed; preserving it for diagnosis.'}

function Start-App([bool]$Enabled){$out=Join-Path $workspace "next-$Enabled.out.log";$err=Join-Path $workspace "next-$Enabled.err.log";$env:NEXT_PUBLIC_SUPABASE_URL=$api;$env:NEXT_PUBLIC_SUPABASE_ANON_KEY=$anon;$env:NEXT_PUBLIC_ALLOW_REMOTE_SUPABASE='false';$env:ALLOW_REMOTE_SUPABASE='false';$env:NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED='true';$env:NEXT_PUBLIC_POS_REGISTER_CLOSE_ENABLED='true';$env:POS_TRUSTED_WRITES_ENABLED=$(if($Enabled){'true'}else{'false'});$env:POS_REGISTER_CLOSE_ENABLED=$(if($Enabled){'true'}else{'false'});return Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' -ArgumentList @('node_modules/next/dist/bin/next','dev','-p','3100') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err}
function Wait-App{for($i=0;$i -lt 90;$i++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3100/login' -TimeoutSec 2;if($r.StatusCode -eq 200){return}}catch{};Start-Sleep -Milliseconds 500};throw 'Acceptance application did not become ready.'}
function Run-Browser($Mode,$OutputPath){$env:POS_E2E_BASE_URL='http://127.0.0.1:3100';$env:POS_E2E_CREDENTIALS=$credentialsPath;$env:POS_E2E_EVIDENCE=$OutputPath;& node (Join-Path $projectRoot 'tests/browser/registerClosing.real.acceptance.mjs') $Mode;if($LASTEXITCODE -ne 0){throw "Browser acceptance failed in $Mode mode."}}

if(-not $resumeEvidence){
  $backupDir=Join-Path $workspace 'backups';New-Item -ItemType Directory -Path $backupDir -Force|Out-Null;$stamp=Get-Date -Format 'yyyyMMddHHmmss';$inside="/tmp/pre-register-close-e2e-$stamp.dump";$backup=Join-Path $backupDir "pre-register-close-e2e-$stamp.dump"
  Invoke-Docker @('exec',$container,'pg_dump','-Fc','-U','postgres','-d','postgres','-f',$inside);Invoke-Docker @('cp',"${container}:$inside",$backup);Invoke-Docker @('exec',$container,'pg_restore','-l',$inside)
  $app=$null;try{$app=Start-App $false;Wait-App;Run-Browser 'disabled' (Join-Path $workspace 'disabled-gate-evidence.json')}finally{if($app -and -not $app.HasExited){Stop-Process -Id $app.Id -Force};Start-Sleep -Seconds 1}
  $app=$null;try{$app=Start-App $true;Wait-App;Run-Browser 'close' $evidencePath}finally{if($app -and -not $app.HasExited){Stop-Process -Id $app.Id -Force}}
} else {
  $backup=(Get-ChildItem (Join-Path $workspace 'backups') -Filter 'pre-register-close-e2e-*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
  if(-not $backup -or -not (Select-String -Path (Join-Path $workspace 'next-False.out.log') -Pattern 'POST /api/transactions/close-register 503' -Quiet)){throw 'Consumed evidence lacks the verified backup or disabled-gate trace.'}
}
$evidence=Get-Content $evidencePath -Raw|ConvertFrom-Json;$op=[string]$evidence.operationId;$session=[string]$evidence.sessionId
$dbEvidence=Query "select (select count(*) from public.register_sessions where id='$session'::uuid and status='closed')||'|'||(select count(*) from public.register_reconciliations where operation_id='$op'::uuid and expected_cash=20 and counted_cash=19 and discrepancy=-1)||'|'||(select count(*) from public.audit_events where operation_id='$op'::uuid and event_type='register_close' and actor='$ownerId'::uuid)||'|'||(select count(*) from public.operation_idempotency where operation_id='$op'::uuid and actor='$ownerId'::uuid and completed_at is not null)||'|'||(select count(*) from public.sales)||'|'||(select count(*) from public.cash_movements where session_id='$session'::uuid and movement_type='opening' and amount=20 and signed_amount=20)||'|'||(select count(*) from public.operation_idempotency where operation_type='register.open' and status='completed')"
if($dbEvidence -ne '1|1|1|1|0|1|1'){throw "Persisted evidence mismatch: $dbEvidence"}
$summary=[ordered]@{project=$projectId;container=$container;database='postgres';api=$api;backup=$backup;operationId=$op;sessionId=$session;databaseEvidence=$dbEvidence;disabledGate=503;replay=200;conflictSqlstate='23505';closedAgainSqlstate='55000';cashier=403;trustedWritesPersistentIntegration='unchanged'}
$summary|ConvertTo-Json|Set-Content (Join-Path $workspace 'acceptance-summary.json') -Encoding UTF8
Write-Host 'PHASE 8D.3 REAL REGISTER CLOSE E2E: PASS'
Write-Host "Disposable target: $projectId / postgres"
Write-Host "Database evidence: $dbEvidence"
