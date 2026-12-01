<#
.SYNOPSIS
Obtains genuine local tokens in memory and verifies the Phase 8D.3 boundary.

.DESCRIPTION
Reads synthetic credentials and local Supabase status from the dedicated
crystal-pos-db-integration workspace. Tokens and passwords are never printed.
The trusted write gate must remain disabled, so this test is non-mutating.
#>
[CmdletBinding()]
param([string]$BaseUrl = 'http://127.0.0.1:3000')
$ErrorActionPreference = 'Stop'
$env:DOCKER_CONTEXT = 'desktop-linux'
$workspace = 'C:\projects\crystal-pos-db-integration'
$credentialsPath = Join-Path $workspace '.local-test-credentials.json'
$supabaseCli = 'C:\Program Files\nodejs\npx.cmd'
if (-not (Test-Path -LiteralPath $credentialsPath)) { throw 'Run phase8d3-create-local-integration.ps1 first.' }
$credentials = Get-Content -LiteralPath $credentialsPath -Raw | ConvertFrom-Json

Push-Location $workspace
try { $statusLines = @(& $supabaseCli supabase status -o env); if ($LASTEXITCODE -ne 0) { throw 'Local Supabase integration stack is unavailable.' } }
finally { Pop-Location }
$local = @{}
foreach ($line in $statusLines) { if ($line -match '^([^=]+)="?(.*?)"?$') { $local[$matches[1]] = $matches[2].TrimEnd('"') } }
$apiUrl = $local['API_URL']
$anonKey = if ($local['ANON_KEY']) { $local['ANON_KEY'] } else { $local['PUBLISHABLE_KEY'] }
$jwtSecret = $local['JWT_SECRET']
if ($apiUrl -ne 'http://127.0.0.1:56421' -or -not $anonKey -or -not $jwtSecret) { throw 'Unexpected local Supabase identity.' }

function Sign-In([string]$Email, [string]$Password) {
  $body = @{ email = $Email; password = $Password } | ConvertTo-Json
  return Invoke-RestMethod -Method Post -Uri "$apiUrl/auth/v1/token?grant_type=password" -Headers @{ apikey = $anonKey } -ContentType 'application/json' -Body $body
}
function To-Base64Url([byte[]]$Bytes) { return [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+','-').Replace('/','_') }
function New-ExpiredToken([string]$ValidToken) {
  $parts = $ValidToken.Split('.'); if ($parts.Length -ne 3) { throw 'Unexpected local access-token format.' }
  $padding = '=' * ((4 - ($parts[1].Length % 4)) % 4)
  $payload = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($parts[1] + $padding).Replace('-','+').Replace('_','/'))) | ConvertFrom-Json
  $payload.exp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - 120
  $payload.iat = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - 360
  $header = To-Base64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
  $body = To-Base64Url ([Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Compress)))
  $hmac = New-Object Security.Cryptography.HMACSHA256
  $hmac.Key = [Text.Encoding]::UTF8.GetBytes($jwtSecret)
  $signature = To-Base64Url ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$header.$body")))
  return "$header.$body.$signature"
}
function Invoke-Probe([string]$Path, [string]$Token, [string]$Method = 'GET', [string]$Body = '') {
  $headers = @{}; if ($Token) { $headers.Authorization = "Bearer $Token" }; if ($Method -eq 'POST') { $headers['Content-Type'] = 'application/json' }
  $request = @{ UseBasicParsing = $true; Uri = ($BaseUrl.TrimEnd('/') + $Path); Method = $Method; Headers = $headers }
  if ($Method -eq 'POST') { $request.Body = $Body }
  try {
    $response = Invoke-WebRequest @request
    return [pscustomobject]@{ Status = [int]$response.StatusCode; Body = ($response.Content | ConvertFrom-Json) }
  } catch {
    if (-not $_.Exception.Response) { throw }
    $status = [int]$_.Exception.Response.StatusCode
    $reader = New-Object IO.StreamReader($_.Exception.Response.GetResponseStream()); $content = $reader.ReadToEnd(); $reader.Dispose()
    return [pscustomobject]@{ Status = $status; Body = if ($content) { $content | ConvertFrom-Json } else { $null } }
  }
}
function Require-Status([string]$Name, $Result, [int]$Expected) { if ($Result.Status -ne $Expected) { throw "$Name expected HTTP $Expected but received $($Result.Status)" } }

$ownerToken = (Sign-In $credentials.ownerEmail $credentials.ownerPassword).access_token
$cashierToken = (Sign-In $credentials.cashierEmail $credentials.cashierPassword).access_token
$outsiderToken = (Sign-In $credentials.outsiderEmail $credentials.outsiderPassword).access_token
$inactiveToken = (Sign-In $credentials.inactiveEmail $credentials.inactivePassword).access_token
$expiredToken = New-ExpiredToken $ownerToken
try { $null = Sign-In $credentials.ownerEmail ($credentials.ownerPassword + '-wrong'); throw 'Invalid credentials unexpectedly succeeded.' } catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -notin @(400,401)) { throw } }

Require-Status 'missing bearer' (Invoke-Probe '/api/auth/profile' '') 401
Require-Status 'malformed bearer' (Invoke-Probe '/api/auth/profile' 'invalid.token.signature') 401
Require-Status 'expired signed bearer' (Invoke-Probe '/api/auth/profile' $expiredToken) 401
$owner = Invoke-Probe '/api/auth/profile' $ownerToken; Require-Status 'owner profile' $owner 200
if ($owner.Body.profile.role -ne 'owner') { throw 'Owner membership mismatch.' }
$cashier = Invoke-Probe '/api/auth/profile' $cashierToken; Require-Status 'cashier profile' $cashier 200
if ($cashier.Body.profile.role -ne 'staff') { throw 'Cashier membership mismatch.' }
Require-Status 'nonstaff account' (Invoke-Probe '/api/auth/profile' $outsiderToken) 403
Require-Status 'inactive staff' (Invoke-Probe '/api/auth/profile' $inactiveToken) 403
Require-Status 'owner management catalog' (Invoke-Probe '/api/catalog' $ownerToken) 200
Require-Status 'cashier management catalog' (Invoke-Probe '/api/catalog' $cashierToken) 403
Require-Status 'owner staff listing' (Invoke-Probe '/api/staff' $ownerToken) 200
Require-Status 'cashier staff listing' (Invoke-Probe '/api/staff' $cashierToken) 403
Require-Status 'cashier safe checkout catalog' (Invoke-Probe '/api/catalog/checkout' $cashierToken) 200
$mutationBody = '{"request":{"operation_id":"40000000-0000-0000-0000-000000000903","lines":[]}}'
Require-Status 'disabled owner mutation' (Invoke-Probe '/api/transactions/checkout' $ownerToken 'POST' $mutationBody) 503
Require-Status 'disabled cashier mutation' (Invoke-Probe '/api/transactions/checkout' $cashierToken 'POST' $mutationBody) 503
Write-Host 'PHASE 8D.3 signed Auth/PostgREST/default-off gateway smoke: PASS'
