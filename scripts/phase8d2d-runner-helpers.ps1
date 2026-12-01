function Convert-Phase8D2DOutputToText($value) {
  if($null -eq $value){ return '' }
  return ((@($value) | ForEach-Object {
    if($_ -is [System.Management.Automation.ErrorRecord]) { $_.ToString() }
    else { [string]$_ }
  }) -join [Environment]::NewLine)
}

function Get-Phase8D2DCheckoutResult($sessionOutput) {
  $text=Convert-Phase8D2DOutputToText $sessionOutput
  $matches=[regex]::Matches($text,'(?s)\{[^{}]*"sale_id"\s*:[^{}]*\}')
  if($matches.Count -eq 0){throw 'trusted_checkout JSON result is missing'}

  $parsed=@()
  foreach($match in $matches){
    try {
      $candidate=$match.Value | ConvertFrom-Json -ErrorAction Stop
    } catch {
      throw "trusted_checkout JSON result is malformed: $($match.Value)"
    }
    $names=@($candidate.PSObject.Properties.Name)
    if($names -contains 'sale_id' -and $names -contains 'total' -and
       $names -contains 'change' -and $names -contains 'payment_method'){
      $parsed += $candidate
    }
  }
  if($parsed.Count -ne 1){throw "expected exactly one trusted_checkout JSON result; observed $($parsed.Count)"}
  return $parsed[0]
}

function Assert-Phase8D2DEquivalentCheckoutResults($left,$right) {
  $leftResult=Get-Phase8D2DCheckoutResult $left
  $rightResult=Get-Phase8D2DCheckoutResult $right
  $leftCanonical=[ordered]@{
    sale_id=[string]$leftResult.sale_id
    total=[decimal]$leftResult.total
    change=[decimal]$leftResult.change
    payment_method=[string]$leftResult.payment_method
  }
  $rightCanonical=[ordered]@{
    sale_id=[string]$rightResult.sale_id
    total=[decimal]$rightResult.total
    change=[decimal]$rightResult.change
    payment_method=[string]$rightResult.payment_method
  }
  if($leftCanonical.sale_id -ne $rightCanonical.sale_id -or
     $leftCanonical.total -ne $rightCanonical.total -or
     $leftCanonical.change -ne $rightCanonical.change -or
     $leftCanonical.payment_method -ne $rightCanonical.payment_method){
    throw "replay checkout results differ: left=$($leftCanonical | ConvertTo-Json -Compress) right=$($rightCanonical | ConvertTo-Json -Compress)"
  }
  return [pscustomobject]$leftCanonical
}

function Assert-Phase8D2DReplayStateSummary($summaryJson) {
  try { $summary=([string]$summaryJson | ConvertFrom-Json -ErrorAction Stop) }
  catch { throw 'replay final-state summary is malformed' }
  $expected=[ordered]@{
    idempotency_count=1
    result_match_count=1
    sale_count=1
    sale_line_count=1
    sale_line_match_count=1
    sale_payment_count=1
    sale_payment_match_count=1
    movement_count=1
    movement_match_count=1
    balance_match_count=1
    cost_pool_match_count=1
    cash_movement_count=0
    audit_count=1
    audit_match_count=1
  }
  foreach($name in $expected.Keys){
    if($null -eq $summary.PSObject.Properties[$name]){throw "replay final-state summary is missing $name"}
    if([int64]$summary.$name -ne [int64]$expected[$name]){
      throw "replay final-state assertion failed for $name`: expected $($expected[$name]), observed $($summary.$name)"
    }
  }
  return $summary
}
