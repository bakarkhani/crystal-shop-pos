<#
.SYNOPSIS
Runs the remaining Phase 8D.2D scenarios against the fixed local concurrency database.
.DESCRIPTION
The default `all` mode runs every named scenario and stops on the first failure.
No migrations, resets or destructive cleanup are performed. Use an individual
scenario to resume only an unconsumed scenario.
.EXAMPLE
.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario all
.EXAMPLE
.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario all -ResumeFrom returns
.EXAMPLE
.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario all -ResumeFrom conflict -PrepareConflictRetry
.EXAMPLE
.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario payments
.EXAMPLE
.\scripts\phase8d2d-remaining-concurrency.ps1 -Scenario replay-verify
#>
param(
  [ValidateSet('all','replay','replay-retry','replay-verify','conflict','actor','returns','payments','purchase','register-open','register-close-cash','multi-product')]
  [string]$Scenario = 'all',
  [switch]$Prepare,
  [switch]$PrepareReplayRetry,
  [switch]$PrepareConflictRetry,
  [ValidateSet('replay-verify','conflict','actor','returns','payments','purchase','register-open','register-close-cash','multi-product')]
  [string]$ResumeFrom
)
$ErrorActionPreference='Stop'
$db='supabase_db_crystal-pos-db-concurrency'
$root='C:\projects\crystal-pos-db-concurrency'
$source='C:\projects\crystal-shop-pos\supabase\testing'
$stage=Join-Path $root 'sql'
. (Join-Path $PSScriptRoot 'phase8d2d-runner-helpers.ps1')

function Db([string]$sql) {
  $o=& docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -At -c $sql 2>&1
  if($LASTEXITCODE -ne 0){throw "Database command failed: $($o -join "`n")"}
  return ($o -join "`n").Trim()
}
function Require-Sql([string]$sql,[string]$message) {
  $value=Db $sql
  if($value -ne '1'){throw "$message (observed: $value)"}
}
function Assert-ConsumedConflictCheckout([string]$op,[string]$variant,[string]$label) {
  $sale="sale-$op"
  $summary=Db "select jsonb_build_object(
    'idempotency',(select count(*) from public.operation_idempotency where operation_id='$op' and status='completed' and actor='40000000-0000-0000-0000-000000000002'),
    'sale',(select count(*) from public.sales where id='$sale' and total=10),
    'line',(select count(*) from public.sale_lines where sale_id='$sale' and product_variant_id='$variant' and quantity=1 and cogs=10),
    'payment',(select count(*) from public.sale_payments where sale_id='$sale' and payment_method='digital' and amount=10),
    'movement',(select count(*) from public.inventory_movements where source_id='$sale' and product_variant_id='$variant' and sealed_pack_delta=-1),
    'audit',(select count(*) from public.audit_events where operation_id='$op' and event_type='checkout'),
    'cash',(select count(*) from public.cash_movements where source_id='$sale'),
    'stock',(select sealed_packs from public.inventory_balances where product_variant_id='$variant'),
    'cost_quantity',(select known_quantity from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack'),
    'cost_value',(select known_value from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack'))::text"
  Write-Host "Read-only consumed conflict $label evidence: $summary"
  Require-Sql "select case when
    (select count(*) from public.operation_idempotency where operation_id='$op' and status='completed' and actor='40000000-0000-0000-0000-000000000002')=1
    and (select count(*) from public.sales where id='$sale' and total=10)=1
    and (select count(*) from public.sale_lines where sale_id='$sale' and product_variant_id='$variant' and quantity=1 and cogs=10)=1
    and (select count(*) from public.sale_payments where sale_id='$sale' and payment_method='digital' and amount=10)=1
    and (select count(*) from public.inventory_movements where source_id='$sale' and product_variant_id='$variant' and sealed_pack_delta=-1)=1
    and (select count(*) from public.audit_events where operation_id='$op' and event_type='checkout')=1
    and (select count(*) from public.cash_movements where source_id='$sale')=0
    and (select sealed_packs from public.inventory_balances where product_variant_id='$variant')=0
    and (select known_quantity from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack')=0
    and (select known_value from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack')=0
    then '1' else '0' end" "consumed conflict operation $label is not the expected single committed holder mutation"
}
function Output-Text($value) {
  return Convert-Phase8D2DOutputToText $value
}
function Receive-Session($job) {
  $items=@(Receive-Job $job -Keep -ErrorAction SilentlyContinue)
  $result=@($items | Where-Object { $_.PSObject.Properties.Name -contains 'ExitCode' }) | Select-Object -Last 1
  if($null -eq $result) {
    return [pscustomobject]@{ExitCode=999;Output=$items;Command='unavailable'}
  }
  return $result
}
function Print-SessionEvidence([string]$label,$result) {
  Write-Host "--- $label ---"
  Write-Host "Native exit code: $($result.ExitCode)"
  Write-Host "Command: $($result.Command)"
  Write-Host "Complete stdout/stderr:"
  Write-Host (Output-Text $result.Output)
}
function Wait-SessionMarker($job,[string]$marker,[string]$label) {
  for($i=0;$i -lt 75;$i++) {
    $items=@(Receive-Job $job -Keep -ErrorAction SilentlyContinue)
    if((Output-Text $items) -match [regex]::Escape($marker)){ return }
    if($job.State -in @('Completed','Failed','Stopped')) {
      $result=Receive-Session $job
      Print-SessionEvidence $label $result
      throw "$label ended before readiness marker '$marker'"
    }
    Start-Sleep -Milliseconds 200
  }
  $result=Receive-Session $job
  Print-SessionEvidence $label $result
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  throw "$label did not emit readiness marker '$marker'"
}
function Wait-HolderLock([string]$operationId,$job) {
  $application="crystal-pos-8d2d-holder-$operationId"
  for($i=0;$i -lt 75;$i++) {
    $row=Db "select a.pid||'|'||count(*) from pg_stat_activity as a join pg_locks as l on l.pid=a.pid where a.application_name='$application' and l.locktype='advisory' and l.granted group by a.pid"
    if($row -match '^(\d+)\|1$'){ Write-Host "Verified live holder PID $($Matches[1]) owns a granted advisory lock for operation $operationId"; return $Matches[1] }
    if($job.State -in @('Completed','Failed','Stopped')) {
      $result=Receive-Session $job
      Print-SessionEvidence "Holder for $operationId" $result
      if($result.ExitCode -ne 0){throw "holder SQL failure before live-lock readiness for operation $operationId (native code $($result.ExitCode))"}
      throw "holder ended before exposing a live granted advisory lock for operation $operationId"
    }
    Start-Sleep -Milliseconds 200
  }
  $result=Receive-Session $job
  Print-SessionEvidence "Holder for $operationId" $result
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  throw "holder did not expose a live granted advisory lock for operation $operationId within the bounded wait"
}
$sessionContracts=@{
  'phase8d2d_checkout_session.sql'=@('operation_id','actor_id','payment_method','variant_id')
  'phase8d2d_dual_checkout_session.sql'=@('operation_id','actor_id','payment_method','variant_id_1','variant_id_2')
  'phase8d2d_operation_lock_holder.sql'=@('operation_id','actor_id','payment_method','variant_id')
  'phase8d2d_return_session.sql'=@('operation_id','actor_id','sale_id','sale_line_id','quantity')
  'phase8d2d_return_lock_holder.sql'=@('operation_id','actor_id','sale_id','sale_line_id','variant_id','quantity')
  'phase8d2d_supplier_payment_session.sql'=@('operation_id','actor_id','purchase_id','amount')
  'phase8d2d_supplier_payment_lock_holder.sql'=@('operation_id','actor_id','purchase_id','amount')
  'phase8d2d_purchase_finalize_session.sql'=@('operation_id','actor_id','supplier_id','variant_id')
  'phase8d2d_purchase_lock_holder.sql'=@('operation_id','actor_id','supplier_id','variant_id')
  'phase8d2d_register_open_session.sql'=@('operation_id','actor_id','register_reference','opening_cash')
  'phase8d2d_register_open_lock_holder.sql'=@('operation_id','actor_id','register_reference','opening_cash')
  'phase8d2d_cash_adjustment_session.sql'=@('operation_id','actor_id','session_id','movement_type','amount')
  'phase8d2d_cash_adjustment_lock_holder.sql'=@('operation_id','actor_id','session_id')
  'phase8d2d_close_register_session.sql'=@('operation_id','actor_id','session_id','counted_cash','reason')
  'phase8d2d_close_register_lock_holder.sql'=@('operation_id','actor_id','session_id','counted_cash','reason')
  'phase8d2d_multi_product_lock_holder.sql'=@('operation_id','actor_id','lock_variant_id','variant_id_1','variant_id_2')
}
function Session([string]$file,[hashtable]$vars) {
  if(-not $sessionContracts.ContainsKey($file)){throw "no scalar parameter contract is registered for $file"}
  $required=@($sessionContracts[$file])
  $missing=@($required | Where-Object {-not $vars.ContainsKey($_) -or [string]::IsNullOrWhiteSpace([string]$vars[$_])})
  $unexpected=@($vars.Keys | Where-Object {$_ -notin $required})
  if($missing.Count -gt 0 -or $unexpected.Count -gt 0){
    throw "invalid scalar parameters for $file; missing=[$($missing -join ',')]; unexpected=[$($unexpected -join ',')]"
  }
  $a=@('exec',$db,'psql','-X','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose')
  foreach($k in $vars.Keys){$a+=@('-v',("{0}={1}" -f $k,$vars[$k]))}
  $a+=@('-U','postgres','-d','postgres','-f',("/tmp/crystal-pos-8d2d/{0}" -f $file))
  Start-Job -ArgumentList (,($a)) -ScriptBlock { param($argv) $o=@(& docker --context desktop-linux @argv 2>&1); [pscustomobject]@{ExitCode=$LASTEXITCODE;Output=$o;Command=($argv -join ' ')} }
}
function Pid($out) { return ([regex]::Match(($out -join "`n"),'backend_pid\s*\r?\n[-\s]+\r?\n\s*(\d+)')).Groups[1].Value }
function Pair($one,$two,[string]$label='pair',[string]$expectedBlockerPid='') {
  $observed=''
  for($i=0;$i -lt 75;$i++){
    $blockerFilter=if([string]::IsNullOrWhiteSpace($expectedBlockerPid)){''}else{" and b.pid=$expectedBlockerPid"}
    $observed=Db "select a.pid||'|'||b.pid from pg_stat_activity as a cross join lateral unnest(pg_blocking_pids(a.pid)) as b(pid) where a.pid<>pg_backend_pid() and a.state='active' and a.query ilike '%trusted_%'$blockerFilter limit 1"
    if($observed -match '^\d+\|\d+$'){break}
    Start-Sleep -Milliseconds 200
  }
  if($observed -notmatch '^\d+\|\d+$'){
    $a=Receive-Session $one
    $b=Receive-Session $two
    Write-Host "No blocking pair observed for $label. Job states: $($one.State), $($two.State)"
    Print-SessionEvidence 'Session A' $a
    Print-SessionEvidence 'Session B' $b
    Stop-Job $one,$two -ErrorAction SilentlyContinue
    Remove-Job $one,$two -Force -ErrorAction SilentlyContinue
    if($a.ExitCode -ne 0 -or $b.ExitCode -ne 0){throw "session SQL failure before contention for $label (A=$($a.ExitCode), B=$($b.ExitCode))"}
    throw "no actual pg_blocking_pids contention observed for $label"
  }
  $done=@(Wait-Job $one,$two -Timeout 75)
  if($done.Count -ne 2){
    Write-Host "Bounded concurrency timeout for $label. Job states: $($one.State), $($two.State)"
    Print-SessionEvidence 'Session A' (Receive-Session $one)
    Print-SessionEvidence 'Session B' (Receive-Session $two)
    Stop-Job $one,$two -ErrorAction SilentlyContinue
    Remove-Job $one,$two -Force -ErrorAction SilentlyContinue
    throw "bounded concurrency timeout for $label"
  }
  $a=Receive-Session $one; $b=Receive-Session $two; Remove-Job $one,$two -Force
  Print-SessionEvidence 'Session A' $a
  Print-SessionEvidence 'Session B' $b
  $text=(Output-Text $a.Output)+[Environment]::NewLine+(Output-Text $b.Output)
  if($text -match '55P03|deadlock detected|connection refused|statement timeout'){throw 'unexpected timeout, deadlock or connection failure'}
  if($text -notmatch 'backend_pid'){throw 'both sessions must report backend PIDs'}
  $ap=Pid $a.Output; $bp=Pid $b.Output
  if([string]::IsNullOrWhiteSpace($ap) -or [string]::IsNullOrWhiteSpace($bp) -or $ap -eq $bp -or $observed -ne "$bp|$ap" -and $observed -ne "$ap|$bp"){throw "blocking evidence did not match participating sessions: observed=$observed a=$ap b=$bp"}
  Write-Host "Observed PostgreSQL blocker pair $observed (session PIDs $ap and $bp)"
  return [pscustomobject]@{A=$a;B=$b;Text=$text;BlockingPair=$observed}
}
function Run-CloseOrder([string]$reference,[string]$openOp,[string]$firstOp,[string]$secondOp,[bool]$closeFirst) {
  if([int](Db "select count(*) from public.register_sessions where register_reference='$reference'") -gt 0){throw "register close fixture $reference already exists; refusing to reuse it"}
  & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -v operation_id=$openOp -v register_reference=$reference -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_register_close_fixture.sql
  if($LASTEXITCODE -ne 0){throw "register fixture failed: $reference"}
  $sid=Db "select id from public.register_sessions where register_reference='$reference' and status='open'"
  if([string]::IsNullOrWhiteSpace($sid)){throw "open register fixture missing: $reference"}
  if($closeFirst){
    $a=Session 'phase8d2d_close_register_lock_holder.sql' @{operation_id=$firstOp;actor_id='40000000-0000-0000-0000-000000000001';session_id=$sid;counted_cash=20;reason='8D2D close-first race'}
    $holderPid=Wait-HolderLock $firstOp $a
    $b=Session 'phase8d2d_cash_adjustment_session.sql' @{operation_id=$secondOp;actor_id='40000000-0000-0000-0000-000000000002';session_id=$sid;movement_type='withdrawal';amount=1}
    $e=Pair $a $b 'register close-first' $holderPid; if($e.A.ExitCode -ne 0 -or $e.B.ExitCode -eq 0 -or $e.Text -notmatch '55000' -or $e.Text -notmatch 'register session is not open'){throw 'close-first order did not reject the post-close cash movement'}
    Require-Sql "select case when
      (select count(*) from public.register_reconciliations where operation_id='$firstOp' and session_id='$sid' and expected_cash=20 and counted_cash=20 and discrepancy=0)=1
      and (select count(*) from public.cash_movements where operation_id='$secondOp')=0
      and (select count(*) from public.operation_idempotency where operation_id='$secondOp')=0
      then '1' else '0' end" "close-first committed-state assertion failed: $reference"
  } else {
    $a=Session 'phase8d2d_cash_adjustment_lock_holder.sql' @{operation_id=$firstOp;actor_id='40000000-0000-0000-0000-000000000002';session_id=$sid}
    $holderPid=Wait-HolderLock $firstOp $a
    $b=Session 'phase8d2d_close_register_session.sql' @{operation_id=$secondOp;actor_id='40000000-0000-0000-0000-000000000001';session_id=$sid;counted_cash=19;reason='8D2D cash-first race'}
    $e=Pair $a $b 'register cash-first' $holderPid; if($e.A.ExitCode -ne 0 -or $e.B.ExitCode -ne 0){throw 'cash-first order did not commit both serialized operations'}
    Require-Sql "select case when
      (select count(*) from public.cash_movements where operation_id='$firstOp' and session_id='$sid' and movement_type='withdrawal' and signed_amount=-1)=1
      and (select count(*) from public.register_reconciliations where operation_id='$secondOp' and session_id='$sid' and expected_cash=19 and counted_cash=19 and discrepancy=0)=1
      then '1' else '0' end" "cash-first committed-state assertion failed: $reference"
  }
  Require-Sql "select case when count(*)=1 and (select count(*) from public.register_reconciliations rr where rr.session_id=(select id from public.register_sessions where register_reference='$reference'))=1 then '1' else '0' end from public.register_sessions where register_reference='$reference' and status='closed'" "register close reconciliation failed: $reference"
  return $e
}
function Require-OneSuccessOneFailure($result,[string]$sqlState,[string]$message) {
  $codes=@($result.A.ExitCode,$result.B.ExitCode)
  if((@($codes | Where-Object {$_ -eq 0})).Count -ne 1 -or (@($codes | Where-Object {$_ -ne 0})).Count -ne 1){throw 'expected exactly one successful and one rejected session'}
  if($result.Text -notmatch $sqlState -or $result.Text -notmatch [regex]::Escape($message)){throw "expected exact SQLSTATE/message not found: $sqlState / $message"}
}

if($Scenario -eq 'all'){
  if($Prepare){throw 'remaining batch fixtures are already committed; do not use -Prepare'}
  if($PrepareConflictRetry -and $ResumeFrom -and $ResumeFrom -ne 'conflict'){throw '-PrepareConflictRetry requires -ResumeFrom conflict when used with all'}
  $batch=@('replay-verify','conflict','actor','returns','payments','purchase','register-open','register-close-cash','multi-product'); $summary=@(); $failed=$false
  if($ResumeFrom){$start=[array]::IndexOf($batch,$ResumeFrom); if($start -lt 0){throw "invalid resume scenario '$ResumeFrom'"}; $batch=@($batch[$start..($batch.Count-1)])}
  for($index=0;$index -lt $batch.Count;$index++){
    $item=$batch[$index]
    Write-Host "=== Phase 8D.2D $item ==="
    $child=@('-NoProfile','-ExecutionPolicy','Bypass','-File',$MyInvocation.MyCommand.Path,'-Scenario',$item)
    if($item -eq 'conflict' -and $PrepareConflictRetry){$child += '-PrepareConflictRetry'}
    & powershell.exe @child; $code=$LASTEXITCODE
    $summary += [pscustomobject]@{Scenario=$item;Status=if($code -eq 0){'PASS'}else{'FAIL'};ExitCode=$code}
    if($code -ne 0){
      $failed=$true
      for($pending=$index+1;$pending -lt $batch.Count;$pending++){$summary += [pscustomobject]@{Scenario=$batch[$pending];Status='NOT_EXECUTED';ExitCode=$null}}
      break
    }
  }
  Write-Host '--- Phase 8D.2D batch summary ---'; $summary | Format-Table -AutoSize | Out-Host
  if($failed -or $summary.Count -ne $batch.Count -or @($summary | Where-Object Status -ne 'PASS').Count -gt 0){exit 1}
  Write-Host 'PHASE 8D.2D REMAINING BATCH: PASS'; exit 0
}
if($ResumeFrom){throw '-ResumeFrom is valid only with -Scenario all'}
if($PrepareConflictRetry -and $Scenario -notin @('all','conflict')){throw '-PrepareConflictRetry is valid only with -Scenario all or conflict'}
if((Db "select case when current_database()='postgres' and to_regprocedure('public.trusted_checkout(jsonb)') is not null then 'ok' else 'bad' end") -ne 'ok'){throw 'unexpected database identity or missing trusted checkout'}
if($Scenario -eq 'replay-verify'){
  if($Prepare -or $PrepareReplayRetry){throw 'replay-verify is read-only and does not accept preparation switches'}
  $operation='40000000-0000-0000-0000-000000000701'
  $sale='sale-40000000-0000-0000-0000-000000000701'
  $variant='40000000-0000-0000-0000-000000000041'
  $stored=Db "select result::text from public.operation_idempotency where operation_id='$operation' and status='completed'"
  Write-Host "Stored replay result: $stored"
  $summary=Db "select jsonb_build_object(
    'idempotency_count',(select count(*) from public.operation_idempotency where operation_id='$operation'),
    'result_match_count',(select count(*) from public.operation_idempotency where operation_id='$operation' and operation_type='checkout' and status='completed' and result_id='$sale' and result=jsonb_build_object('sale_id','$sale','total',10.00,'change',0,'payment_method','digital')),
    'sale_count',(select count(*) from public.sales where id='$sale' and total=10.00 and change=0),
    'sale_line_count',(select count(*) from public.sale_lines where sale_id='$sale'),
    'sale_line_match_count',(select count(*) from public.sale_lines where sale_id='$sale' and product_variant_id='$variant' and selling_unit='pack' and quantity=1 and purchase_cost_snapshot=10 and cogs=10 and cost_complete),
    'sale_payment_count',(select count(*) from public.sale_payments where sale_id='$sale'),
    'sale_payment_match_count',(select count(*) from public.sale_payments where sale_id='$sale' and payment_method='digital' and amount=10.00),
    'movement_count',(select count(*) from public.inventory_movements where source_type='sale' and source_id='$sale'),
    'movement_match_count',(select count(*) from public.inventory_movements where source_type='sale' and source_id='$sale' and product_variant_id='$variant' and movement_type='sale' and sealed_pack_delta=-1 and loose_piece_delta=0 and individual_unit_delta=0),
    'balance_match_count',(select count(*) from public.inventory_balances where product_variant_id='$variant' and sealed_packs=0 and loose_pieces=0 and individual_units=0 and confirmation_status='confirmed'),
    'cost_pool_match_count',(select count(*) from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack' and known_quantity=0 and unknown_quantity=0 and known_value=0),
    'cash_movement_count',(select count(*) from public.cash_movements where source_type='sale' and source_id='$sale'),
    'audit_count',(select count(*) from public.audit_events where operation_id='$operation'),
    'audit_match_count',(select count(*) from public.audit_events where operation_id='$operation' and event_type='checkout' and entity_type='sale' and entity_id='$sale'))::text"
  Write-Host "Replay final-state summary: $summary"
  Assert-Phase8D2DReplayStateSummary $summary | Out-Null
  Write-Output 'PHASE 8D.2D replay-verify: PASS'
  exit 0
}
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$files=@('phase8d2d_remaining_fixture.sql','phase8d2d_remaining_setup.sql','phase8d2d_replay_retry_fixture.sql','phase8d2d_conflict_retry_fixture.sql','phase8d2d_conflict_retry2_fixture.sql','phase8d2d_checkout_session.sql','phase8d2d_dual_checkout_session.sql','phase8d2d_operation_lock_holder.sql','phase8d2d_return_session.sql','phase8d2d_return_lock_holder.sql','phase8d2d_supplier_payment_session.sql','phase8d2d_supplier_payment_lock_holder.sql','phase8d2d_purchase_finalize_session.sql','phase8d2d_purchase_lock_holder.sql','phase8d2d_register_open_session.sql','phase8d2d_register_open_lock_holder.sql','phase8d2d_cash_adjustment_session.sql','phase8d2d_cash_adjustment_lock_holder.sql','phase8d2d_close_register_session.sql','phase8d2d_close_register_lock_holder.sql','phase8d2d_register_close_fixture.sql','phase8d2d_register_close_assertions.sql','phase8d2d_multi_product_lock_holder.sql','phase8d2d_multi_product_assertions.sql','phase8d2d_remaining_assertions.sql')
foreach($f in $files){Copy-Item -LiteralPath (Join-Path $source $f) -Destination (Join-Path $stage $f) -Force -ErrorAction Stop}
docker --context desktop-linux cp "$stage\." "$db`:/tmp/crystal-pos-8d2d"; if($LASTEXITCODE -ne 0){throw 'SQL staging failed'}
if($Prepare){
  $used=[int](Db "select count(*) from public.operation_idempotency where operation_id in ('40000000-0000-0000-0000-000000000401','40000000-0000-0000-0000-000000000402','40000000-0000-0000-0000-000000000501','40000000-0000-0000-0000-000000000502','40000000-0000-0000-0000-000000000503','40000000-0000-0000-0000-000000000504','40000000-0000-0000-0000-000000000505','40000000-0000-0000-0000-000000000506','40000000-0000-0000-0000-000000000507','40000000-0000-0000-0000-000000000508','40000000-0000-0000-0000-000000000509','40000000-0000-0000-0000-000000000510','40000000-0000-0000-0000-000000000511','40000000-0000-0000-0000-000000000512','40000000-0000-0000-0000-000000000513','40000000-0000-0000-0000-000000000514','40000000-0000-0000-0000-000000000515','40000000-0000-0000-0000-000000000516','40000000-0000-0000-0000-000000000601','40000000-0000-0000-0000-000000000602','40000000-0000-0000-0000-000000000614')")
  if($used -ne 0){throw 'scenario identifiers already exist; refusing to rerun committed setup'}
  & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_remaining_fixture.sql; if($LASTEXITCODE -ne 0){throw 'fixture failed'}
  & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_remaining_setup.sql; if($LASTEXITCODE -ne 0){throw 'setup failed'}
}
elseif([int](Db "select count(*) from public.product_variants where id='40000000-0000-0000-0000-000000000050'") -eq 0 -and -not $PrepareReplayRetry){throw 'batch fixtures are absent; first run -Scenario all -Prepare'}

if($PrepareReplayRetry){
  if($Scenario -ne 'replay-retry'){throw '-PrepareReplayRetry is valid only with -Scenario replay-retry'}
  $prior=Db "select 'idempotency='||coalesce((select count(*) from public.operation_idempotency where operation_id='40000000-0000-0000-0000-000000000501'),'0')||';sale='||coalesce((select count(*) from public.sales where id='sale-40000000-0000-0000-0000-000000000501'),'0')||';movements='||coalesce((select count(*) from public.inventory_movements where source_id='sale-40000000-0000-0000-0000-000000000501'),'0')||';audit='||coalesce((select count(*) from public.audit_events where operation_id='40000000-0000-0000-0000-000000000501'),'0')||';sealed='||coalesce((select sealed_packs::text from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-000000000050'),'missing')||';cost='||coalesce((select known_quantity::text||'/'||known_value::text from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000050' and selling_unit='pack'),'missing')"
  Write-Host "Read-only consumed replay evidence for operation/sale 0501: $prior"
  if([int](Db "select count(*) from public.operation_idempotency where operation_id='40000000-0000-0000-0000-000000000701'") -ne 0){throw 'replay retry operation 0701 already exists; refusing to reuse it'}
  & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_replay_retry_fixture.sql
  if($LASTEXITCODE -ne 0){throw 'replay retry fixture failed'}
}

if($PrepareConflictRetry){
  Assert-ConsumedConflictCheckout '40000000-0000-0000-0000-000000000502' '40000000-0000-0000-0000-000000000060' '0502'
  Assert-ConsumedConflictCheckout '40000000-0000-0000-0000-000000000611' '40000000-0000-0000-0000-000000000061' '0611'
  if([int](Db "select count(*) from public.operation_idempotency where operation_id='40000000-0000-0000-0000-000000000612'") -ne 0){throw 'second conflict retry operation 0612 is consumed; refusing to replay it'}
  $fixtureCount=[int](Db "select
    (select count(*) from public.items where id='8d2d-conflict-retry2-item')+
    (select count(*) from public.product_variants where id='40000000-0000-0000-0000-000000000062')+
    (select count(*) from public.product_prices where product_variant_id='40000000-0000-0000-0000-000000000062')+
    (select count(*) from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-000000000062')+
    (select count(*) from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000062' and selling_unit='pack')")
  if($fixtureCount -eq 0){
    & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_conflict_retry2_fixture.sql
    if($LASTEXITCODE -ne 0){throw 'second conflict retry fixture failed'}
  } elseif($fixtureCount -ne 5){throw "second conflict retry fixture is partial (observed components: $fixtureCount); refusing mutation"}
  Require-Sql "select case when (select sealed_packs from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-000000000062')=1 and (select known_quantity from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000062' and selling_unit='pack')=1 and (select known_value from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000062' and selling_unit='pack')=10 then '1' else '0' end" 'second conflict retry fixture state invalid'
}

$scenarioOperationIds=@{
  replay=@('40000000-0000-0000-0000-000000000501'); 'replay-retry'=@('40000000-0000-0000-0000-000000000701'); conflict=@('40000000-0000-0000-0000-000000000612'); actor=@('40000000-0000-0000-0000-000000000503');
  returns=@('40000000-0000-0000-0000-000000000509','40000000-0000-0000-0000-000000000510'); payments=@('40000000-0000-0000-0000-000000000504','40000000-0000-0000-0000-000000000505');
  purchase=@('40000000-0000-0000-0000-000000000506','40000000-0000-0000-0000-000000000614'); 'register-open'=@('40000000-0000-0000-0000-000000000507','40000000-0000-0000-0000-000000000508');
  'register-close-cash'=@('40000000-0000-0000-0000-000000000511','40000000-0000-0000-0000-000000000512','40000000-0000-0000-0000-000000000513','40000000-0000-0000-0000-000000000514','40000000-0000-0000-0000-000000000515','40000000-0000-0000-0000-000000000516'); 'multi-product'=@('40000000-0000-0000-0000-000000000601','40000000-0000-0000-0000-000000000602')
}
if($scenarioOperationIds.ContainsKey($Scenario) -and -not $Prepare){
  $quoted=($scenarioOperationIds[$Scenario] | ForEach-Object {"'$_'"}) -join ','
  if([int](Db "select count(*) from public.operation_idempotency where operation_id in ($quoted)") -gt 0){throw "scenario '$Scenario' has consumed operation IDs; refusing to replay committed fixtures; prepare a new suffix"}
}

switch($Scenario){
 'replay' { $v=@{operation_id='40000000-0000-0000-0000-000000000501';actor_id='40000000-0000-0000-0000-000000000001';payment_method='digital';variant_id='40000000-0000-0000-0000-000000000050'}; $x=Session 'phase8d2d_operation_lock_holder.sql' $v; $holderPid=Wait-HolderLock $v.operation_id $x; $y=Session 'phase8d2d_checkout_session.sql' $v; $r=Pair $x $y 'identical replay' $holderPid; if($r.A.ExitCode -ne 0 -or $r.B.ExitCode -ne 0){throw 'identical replay did not succeed twice'}; $parsed=Assert-Phase8D2DEquivalentCheckoutResults $r.A.Output $r.B.Output; if($parsed.sale_id -ne 'sale-40000000-0000-0000-0000-000000000501'){throw 'identical replay returned an unexpected sale ID'}; Require-Sql "select case when count(*)=1 and (select count(*) from public.inventory_movements where source_id='sale-40000000-0000-0000-0000-000000000501')=1 and (select count(*) from public.operation_idempotency where operation_id='40000000-0000-0000-0000-000000000501')=1 then '1' else '0' end from public.sales where id='sale-40000000-0000-0000-0000-000000000501'" 'identical replay mutation/result count failed' }
 'replay-retry' { $v=@{operation_id='40000000-0000-0000-0000-000000000701';actor_id='40000000-0000-0000-0000-000000000001';payment_method='digital';variant_id='40000000-0000-0000-0000-000000000041'}; $x=Session 'phase8d2d_operation_lock_holder.sql' $v; $holderPid=Wait-HolderLock $v.operation_id $x; $y=Session 'phase8d2d_checkout_session.sql' $v; $r=Pair $x $y 'identical replay retry' $holderPid; if($r.A.ExitCode -ne 0 -or $r.B.ExitCode -ne 0){throw 'identical replay retry did not succeed twice'}; $parsed=Assert-Phase8D2DEquivalentCheckoutResults $r.A.Output $r.B.Output; if($parsed.sale_id -ne 'sale-40000000-0000-0000-0000-000000000701'){throw 'identical replay retry returned an unexpected sale ID'}; Require-Sql "select case when count(*)=1 and (select count(*) from public.inventory_movements where source_id='sale-40000000-0000-0000-0000-000000000701')=1 and (select count(*) from public.operation_idempotency where operation_id='40000000-0000-0000-0000-000000000701')=1 then '1' else '0' end from public.sales where id='sale-40000000-0000-0000-0000-000000000701'" 'identical replay retry mutation/result count failed' }
 'conflict' {
   Assert-ConsumedConflictCheckout '40000000-0000-0000-0000-000000000502' '40000000-0000-0000-0000-000000000060' '0502'
   Assert-ConsumedConflictCheckout '40000000-0000-0000-0000-000000000611' '40000000-0000-0000-0000-000000000061' '0611'
   $op='40000000-0000-0000-0000-000000000612'; $variant='40000000-0000-0000-0000-000000000062'
   $x=Session 'phase8d2d_operation_lock_holder.sql' @{operation_id=$op;actor_id='40000000-0000-0000-0000-000000000002';payment_method='digital';variant_id=$variant}; $holderPid=Wait-HolderLock $op $x
   $y=Session 'phase8d2d_checkout_session.sql' @{operation_id=$op;actor_id='40000000-0000-0000-0000-000000000002';payment_method='bank';variant_id=$variant}
   $r=Pair $x $y 'conflicting idempotency payload' $holderPid; Require-OneSuccessOneFailure $r '23505' 'operation ID was reused with a different request'
   Require-Sql "select case when (select count(*) from public.operation_idempotency where operation_id='$op' and status='completed' and actor='40000000-0000-0000-0000-000000000002')=1 and (select count(*) from public.sales where id='sale-$op')=1 and (select count(*) from public.inventory_movements where source_id='sale-$op')=1 and (select count(*) from public.sale_payments where sale_id='sale-$op')=1 and (select count(*) from public.audit_events where operation_id='$op')=1 then '1' else '0' end" 'conflicting payload final-state assertion failed'
 }
 'actor' {
   $op='40000000-0000-0000-0000-000000000503'; $variant='40000000-0000-0000-0000-000000000070'
   $x=Session 'phase8d2d_operation_lock_holder.sql' @{operation_id=$op;actor_id='40000000-0000-0000-0000-000000000001';payment_method='digital';variant_id=$variant}; $holderPid=Wait-HolderLock $op $x
   $y=Session 'phase8d2d_checkout_session.sql' @{operation_id=$op;actor_id='40000000-0000-0000-0000-000000000002';payment_method='digital';variant_id=$variant}
   $r=Pair $x $y 'cross-actor operation protection' $holderPid; Require-OneSuccessOneFailure $r '42501' 'operation is not available'
   Require-Sql "select case when (select count(*) from public.operation_idempotency where operation_id='$op' and status='completed' and actor='40000000-0000-0000-0000-000000000001')=1 and (select count(*) from public.sales where id='sale-$op')=1 and (select count(*) from public.inventory_movements where source_id='sale-$op')=1 and (select count(*) from public.audit_events where operation_id='$op')=1 then '1' else '0' end" 'cross-actor final-state assertion failed'
 }
 'returns' {
   $sid='sale-40000000-0000-0000-0000-000000000401'; $lid=Db "select id from public.sale_lines where sale_id='$sid' limit 1"; $first='40000000-0000-0000-0000-000000000509'; $second='40000000-0000-0000-0000-000000000510'
   $x=Session 'phase8d2d_return_lock_holder.sql' @{operation_id=$first;actor_id='40000000-0000-0000-0000-000000000001';sale_id=$sid;sale_line_id=$lid;variant_id='40000000-0000-0000-0000-000000000080';quantity=2}; $holderPid=Wait-HolderLock $first $x
   $y=Session 'phase8d2d_return_session.sql' @{operation_id=$second;actor_id='40000000-0000-0000-0000-000000000002';sale_id=$sid;sale_line_id=$lid;quantity=2}
   $r=Pair $x $y 'concurrent partial returns' $holderPid; Require-OneSuccessOneFailure $r '23514' 'return quantity exceeds sold quantity'
   Require-Sql "select case when (select count(*) from public.customer_returns where operation_id='$first' and sale_id='$sid' and refund_total=20)=1 and (select count(*) from public.return_lines where return_id=(select id from public.customer_returns where operation_id='$first') and sale_line_id='$lid' and quantity=2 and refund_amount=20)=1 and (select count(*) from public.refunds where operation_id='$first' and amount=20)=1 and (select count(*) from public.inventory_movements where source_type='return' and source_id=(select id::text from public.customer_returns where operation_id='$first') and product_variant_id='40000000-0000-0000-0000-000000000080' and sealed_pack_delta=2)=1 and (select count(*) from public.audit_events where operation_id='$first' and event_type='return')=1 and (select count(*) from public.cash_movements where source_id=(select id::text from public.customer_returns where operation_id='$first'))=0 and (select count(*) from public.customer_returns where operation_id='$second')=0 and (select count(*) from public.operation_idempotency where operation_id='$second')=0 and (select sealed_packs from public.inventory_balances where product_variant_id='40000000-0000-0000-0000-000000000080')=2 and (select known_quantity from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-000000000080' and selling_unit='pack')=2 then '1' else '0' end" 'concurrent return final-state assertion failed'
 }
 'payments' {
   $p=Db "select id from public.purchase_invoices where operation_id='40000000-0000-0000-0000-000000000402'"; $first='40000000-0000-0000-0000-000000000504'; $second='40000000-0000-0000-0000-000000000505'
   $x=Session 'phase8d2d_supplier_payment_lock_holder.sql' @{operation_id=$first;actor_id='40000000-0000-0000-0000-000000000001';purchase_id=$p;amount=7}; $holderPid=Wait-HolderLock $first $x
   $y=Session 'phase8d2d_supplier_payment_session.sql' @{operation_id=$second;actor_id='40000000-0000-0000-0000-000000000002';purchase_id=$p;amount=7}
   $r=Pair $x $y 'concurrent supplier payments' $holderPid; Require-OneSuccessOneFailure $r '23514' 'payment exceeds outstanding balance'
   Require-Sql "select case when (select count(*) from public.supplier_payments where purchase_id='$p')=1 and (select count(*) from public.supplier_payments where purchase_id='$p' and operation_id='$first' and amount=7 and payment_method='digital')=1 and (select count(*) from public.supplier_payments where operation_id='$second')=0 and (select count(*) from public.operation_idempotency where operation_id='$second')=0 and (select amount_paid from public.purchase_invoices where id='$p')=7 and (select outstanding from public.purchase_invoices where id='$p')=3 and (select count(*) from public.cash_movements where source_id='$p')=0 and (select count(*) from public.audit_events where operation_id='$first' and event_type='supplier_payment')=1 then '1' else '0' end" 'supplier payment final-state assertion failed'
 }
 'purchase' {
   $supplier='40000000-0000-0000-0000-000000000090'; $variant='40000000-0000-0000-0000-000000000090'; $first='40000000-0000-0000-0000-000000000506'; $second='40000000-0000-0000-0000-000000000614'
   $x=Session 'phase8d2d_purchase_lock_holder.sql' @{operation_id=$first;actor_id='40000000-0000-0000-0000-000000000001';supplier_id=$supplier;variant_id=$variant}; $holderPid=Wait-HolderLock $first $x
   $y=Session 'phase8d2d_purchase_finalize_session.sql' @{operation_id=$second;actor_id='40000000-0000-0000-0000-000000000002';supplier_id=$supplier;variant_id=$variant}
   $r=Pair $x $y 'independent purchase finalizations' $holderPid; if($r.A.ExitCode -ne 0 -or $r.B.ExitCode -ne 0){throw 'serialized independent purchase finalizations did not both commit'}
   Require-Sql "select case when (select count(*) from public.purchase_invoices where operation_id in ('$first','$second') and total=10 and amount_paid=0 and outstanding=10 and status='finalized' and receiving_status='received')=2 and (select count(*) from public.purchase_invoice_lines where purchase_id in (select id from public.purchase_invoices where operation_id in ('$first','$second')) and quantity=1 and allocated_cost=10 and received_quantity=1)=2 and (select count(*) from public.inventory_movements where source_id in (select id::text from public.purchase_invoices where operation_id in ('$first','$second')) and movement_type='received')=2 and (select sealed_packs from public.inventory_balances where product_variant_id='$variant')=4 and (select known_quantity from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack')=4 and (select known_value from public.inventory_cost_pools where product_variant_id='$variant' and selling_unit='pack')=40 and (select count(*) from public.audit_events where operation_id in ('$first','$second') and event_type='purchase_finalized')=2 then '1' else '0' end" 'independent purchase finalization final-state assertion failed'
   Write-Host 'Contract limitation: trusted_finalize_purchase(jsonb) creates a new invoice and accepts no draft purchase ID; same-draft finalization cannot be represented. This scenario verifies two independent operations serialize safely.'
 }
 'register-open' {
   $first='40000000-0000-0000-0000-000000000507'; $second='40000000-0000-0000-0000-000000000508'; $reference='8d2d-register-race'
   $x=Session 'phase8d2d_register_open_lock_holder.sql' @{operation_id=$first;actor_id='40000000-0000-0000-0000-000000000001';register_reference=$reference;opening_cash=20}; $holderPid=Wait-HolderLock $first $x
   $y=Session 'phase8d2d_register_open_session.sql' @{operation_id=$second;actor_id='40000000-0000-0000-0000-000000000002';register_reference=$reference;opening_cash=20}
   $r=Pair $x $y 'concurrent register opening' $holderPid; Require-OneSuccessOneFailure $r '23505' 'active register session already exists'
   Require-Sql "select case when (select count(*) from public.register_sessions where register_reference='$reference' and status='open' and opening_cash=20)=1 and (select count(*) from public.cash_movements where operation_id='$first' and movement_type='opening' and amount=20)=1 and (select count(*) from public.cash_movements where operation_id='$second')=0 and (select count(*) from public.audit_events where operation_id='$first' and event_type='register_open')=1 then '1' else '0' end" 'register opening final-state assertion failed'
 }
 'register-close-cash' { $a=Run-CloseOrder '8d2d-register-close-a' '40000000-0000-0000-0000-000000000511' '40000000-0000-0000-0000-000000000512' '40000000-0000-0000-0000-000000000513' $true; $b=Run-CloseOrder '8d2d-register-close-b' '40000000-0000-0000-0000-000000000514' '40000000-0000-0000-0000-000000000515' '40000000-0000-0000-0000-000000000516' $false; $r=$b }
 'multi-product' {
   $first='40000000-0000-0000-0000-000000000601'; $second='40000000-0000-0000-0000-000000000602'; $variantA='40000000-0000-0000-0000-0000000000a0'; $variantB='40000000-0000-0000-0000-0000000000b0'
   $x=Session 'phase8d2d_multi_product_lock_holder.sql' @{operation_id=$first;actor_id='40000000-0000-0000-0000-000000000001';lock_variant_id=$variantA;variant_id_1=$variantA;variant_id_2=$variantB}; $holderPid=Wait-HolderLock $first $x
   $y=Session 'phase8d2d_dual_checkout_session.sql' @{operation_id=$second;actor_id='40000000-0000-0000-0000-000000000002';payment_method='digital';variant_id_1=$variantB;variant_id_2=$variantA}
   $r=Pair $x $y 'reversed multi-product checkout' $holderPid; Require-OneSuccessOneFailure $r '23514' 'insufficient inventory'
   & docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_multi_product_assertions.sql; if($LASTEXITCODE -ne 0){throw 'multi-product assertions failed'}
   Require-Sql "select case when (select count(*) from public.sale_lines where sale_id='sale-$first')=2 and (select count(*) from public.inventory_movements where source_id='sale-$first')=2 and (select count(*) from public.sale_payments where sale_id='sale-$first' and amount=20)=1 and (select count(*) from public.audit_events where operation_id='$first')=1 and (select count(*) from public.operation_idempotency where operation_id='$second')=0 and (select known_quantity from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-0000000000a0' and selling_unit='pack')=0 and (select known_quantity from public.inventory_cost_pools where product_variant_id='40000000-0000-0000-0000-0000000000b0' and selling_unit='pack')=0 then '1' else '0' end" 'multi-product cost/final-state assertion failed'
 }
 default { throw "scenario '$Scenario' was not executed" }
}
& docker --context desktop-linux exec $db psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f /tmp/crystal-pos-8d2d/phase8d2d_remaining_assertions.sql; if($LASTEXITCODE -ne 0){throw 'remaining scenario assertions failed'}
Write-Output ("PHASE 8D.2D {0}: PASS" -f $Scenario)
