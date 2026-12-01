$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\phase8d2d-runner-helpers.ps1')

$sessionA=@'
SET
BEGIN
SET
 backend_pid
-------------
       67780
(1 row)

 trusted_checkout
------------------
 {"total":10.00,"change":0,"sale_id":"sale-40000000-0000-0000-0000-000000000701","payment_method":"digital"}
(1 row)

COMMIT
'@

$sessionB=@'
 backend_pid
-------------
       67801
(1 row)

 trusted_checkout
------------------
 {"payment_method":"digital",
  "sale_id":"sale-40000000-0000-0000-0000-000000000701",
  "change":0,
  "total":10.000}
(1 row)

COMMIT
'@

$equal=Assert-Phase8D2DEquivalentCheckoutResults $sessionA $sessionB
if($equal.sale_id -ne 'sale-40000000-0000-0000-0000-000000000701' -or $equal.total -ne 10){throw 'equal replay payload parsing failed'}

$unequal=$sessionB.Replace('10.000','11.000')
try { Assert-Phase8D2DEquivalentCheckoutResults $sessionA $unequal | Out-Null; throw 'unequal replay payload was accepted' }
catch { if($_.Exception.Message -eq 'unequal replay payload was accepted'){throw} }

try { Get-Phase8D2DCheckoutResult 'COMMIT' | Out-Null; throw 'missing replay payload was accepted' }
catch { if($_.Exception.Message -eq 'missing replay payload was accepted'){throw} }

$malformed='{"sale_id":"sale-x","total":nope,"change":0,"payment_method":"digital"}'
try { Get-Phase8D2DCheckoutResult $malformed | Out-Null; throw 'malformed replay payload was accepted' }
catch { if($_.Exception.Message -eq 'malformed replay payload was accepted'){throw} }

$validState='{"idempotency_count":1,"result_match_count":1,"sale_count":1,"sale_line_count":1,"sale_line_match_count":1,"sale_payment_count":1,"sale_payment_match_count":1,"movement_count":1,"movement_match_count":1,"balance_match_count":1,"cost_pool_match_count":1,"cash_movement_count":0,"audit_count":1,"audit_match_count":1}'
Assert-Phase8D2DReplayStateSummary $validState | Out-Null

$duplicateState=$validState.Replace('"movement_count":1','"movement_count":2')
try { Assert-Phase8D2DReplayStateSummary $duplicateState | Out-Null; throw 'duplicate business mutation was accepted' }
catch { if($_.Exception.Message -eq 'duplicate business mutation was accepted'){throw} }

$failedState=$validState.Replace('"audit_count":1','"audit_count":0')
try { Assert-Phase8D2DReplayStateSummary $failedState | Out-Null; throw 'failed final state was accepted' }
catch { if($_.Exception.Message -eq 'failed final state was accepted'){throw} }

Write-Output 'Phase 8D.2D replay parser harness: PASS'
