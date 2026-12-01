<# Phase 8B.1 disposable local verification. #>
[CmdletBinding()]
param([switch]$DiagnoseOnly, [switch]$SelfTest, [switch]$InitOnly, [switch]$HarnessTest, [switch]$VerifyAll)

$ErrorActionPreference = 'Stop'
$scriptVersion = '8B.1-local-verify-2.7'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$oldLocation = (Get-Location).Path
$dockerContext = 'desktop-linux'
$oldDockerContext = $env:DOCKER_CONTEXT
$projectRoot = $null
$work = $null
$report = $null
$failed = $false
$npx = $null
$stackAttempted = $false
$dockerCommand = $null
$projectId = 'crystal-pos-' + ([guid]::NewGuid().ToString('N').Substring(0, 12))
$dbContainerId = $null
$supabaseConfig = $null
$migrations = $null
$repoConfigSnapshotBefore = $null
$repoConfigSnapshotAfter = $null
$currentStage = 'bootstrap'
$logSync = New-Object System.Object
$fallbackReport = $null

function Write-LogLine {
    param([Parameter(Mandatory = $true)][string]$Message)
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), (Protect-OutputLine $Message)
    Write-Host $line
    if (-not $script:report) { return }
    $written = $false
    [System.Threading.Monitor]::Enter($script:logSync)
    try {
        for ($attempt = 1; $attempt -le 5 -and -not $written; $attempt++) {
            try {
                $stream = [System.IO.File]::Open($script:report, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
                try {
                    $stream.Seek(0, [System.IO.SeekOrigin]::End) | Out-Null
                    $writer = New-Object System.IO.StreamWriter($stream, (New-Object System.Text.UTF8Encoding($false)))
                    try { $writer.WriteLine($line); $writer.Flush(); $written = $true }
                    finally { $writer.Dispose() }
                } finally { $stream.Dispose() }
            } catch {
                if ($attempt -lt 5) { Start-Sleep -Milliseconds 150 }
            }
        }
        if (-not $written) {
            if (-not $script:fallbackReport) { $script:fallbackReport = $script:report + '.fallback.log' }
            try { [System.IO.File]::AppendAllText($script:fallbackReport, $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false))) }
            catch { Write-Warning "Could not write verification log or fallback log: $($_.Exception.Message)" }
        }
    } finally { [System.Threading.Monitor]::Exit($script:logSync) }
}
function Write-Log {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-LogLine $Message
}
function Fail([string]$Message) { Write-Log "ERROR: $Message"; throw $Message }
function Get-Native([string]$Name) {
    $cmd = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $cmd) { Fail "Required command '$Name' was not found on PATH." }
    $cmd.Source
}
function Protect-OutputLine([string]$Line) {
    $safe = $Line
    $secretPattern = '(?i)(\b(?:JWT_SECRET|SECRET_KEY|SERVICE_ROLE_KEY|ANON_KEY|S3_ACCESS_KEY|S3_SECRET_KEY|DB_PASSWORD|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|TOKEN|API_KEY|DATABASE_URL)\b\s*[=:]\s*)[^,\s}]+'
    $safe = $safe -replace $secretPattern, '$1[REDACTED]'
    $jsonSecretPattern = '(?i)("(?:JWT_SECRET|SECRET_KEY|SERVICE_ROLE_KEY|ANON_KEY|S3_ACCESS_KEY|S3_SECRET_KEY|DB_PASSWORD|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|TOKEN|API_KEY|DATABASE_URL)"\s*:\s*")[^"]*(")'
    $safe = $safe -replace $jsonSecretPattern, '$1[REDACTED]$2'
    $tablePattern = '(?i)((?:\||\u2502)\s*(?:JWT_SECRET|SECRET_KEY|SERVICE_ROLE_KEY|ANON_KEY|S3_ACCESS_KEY|S3_SECRET_KEY|DB_PASSWORD|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|TOKEN|API_KEY|DATABASE_URL)\s*(?:\||\u2502)\s*)[^|\u2502]+(?=\s*(?:\||\u2502))'
    $safe = $safe -replace $tablePattern, '$1[REDACTED]'
    $safe = $safe -replace '(?i)(postgres(?:ql)?://[^:\s]+:)[^@\s]+(@)', '$1[REDACTED]$2'
    $safe
}
function Quote-NativeArgument([string]$Value) {
    if ($null -eq $Value -or $Value -notmatch '[\s"]') { return $Value }
    return '"' + ($Value -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
}
function Invoke-Native {
    param([string]$FilePath, [string[]]$Arguments, [string]$Description, [string]$WorkingDirectory, [int]$TimeoutMilliseconds = 300000, [switch]$PrivateOutput)
    Write-Log "BEGIN: $Description"
    Write-Log ("COMMAND: {0} {1}" -f $FilePath, (($Arguments | ForEach-Object { Quote-NativeArgument $_ }) -join ' '))
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    if ([string]::IsNullOrWhiteSpace($WorkingDirectory)) { $WorkingDirectory = $oldLocation }
    if (-not (Test-Path -LiteralPath $WorkingDirectory -PathType Container)) { throw "Native working directory does not exist: $WorkingDirectory" }
    $startInfo.WorkingDirectory = (Resolve-Path -LiteralPath $WorkingDirectory).ProviderPath
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.RedirectStandardInput = $true
    $startInfo.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $startInfo.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)
    $isCmd = $FilePath -match '(?i)\.(cmd|bat)$'
    if ($isCmd) {
        $startInfo.FileName = (Get-Command cmd.exe -CommandType Application).Source
        $commandLine = (($Arguments | ForEach-Object { Quote-NativeArgument $_ }) -join ' ')
        $startInfo.Arguments = '/d /s /c ""' + $FilePath + '" ' + $commandLine + '"'
    } else {
        $startInfo.FileName = $FilePath
        $startInfo.Arguments = (($Arguments | ForEach-Object { Quote-NativeArgument $_ }) -join ' ')
    }
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo
    try {
        if (-not $process.Start()) { throw "Process could not be started: $FilePath" }
        $process.StandardInput.Close()
        # Read both redirected streams concurrently. This is PowerShell 5.1
        # safe and avoids the deadlock caused by reading one stream at a time.
        $stdoutTask = $process.StandardOutput.ReadToEndAsync()
        $stderrTask = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit($TimeoutMilliseconds)) {
            try { $process.Kill() } catch { }
            throw "Native command timed out after $TimeoutMilliseconds ms: $Description"
        }
        $stdoutText = $stdoutTask.Result
        $stderrText = $stderrTask.Result
        $exitCode = $process.ExitCode
    } catch {
        Write-Log "FAILED TO INVOKE: $($_.Exception.Message)"
        throw
    } finally { $process.Dispose() }
    $stdout = @()
    $stderr = @()
    if ($stdoutText.Length -gt 0) { $stdout = @($stdoutText -split "\r?\n") }
    if ($stderrText.Length -gt 0) { $stderr = @($stderrText -split "\r?\n") }
    if (-not $PrivateOutput) {
        foreach ($line in $stdout) { Write-LogLine ('STDOUT: ' + (Protect-OutputLine $line)) }
        foreach ($line in $stderr) { Write-LogLine ('STDERR: ' + (Protect-OutputLine $line)) }
    }
    if ($exitCode -ne 0) {
        Write-Log "FAILED: $Description (exit code $exitCode)"
        throw "Native command failed: $Description (exit code $exitCode). See $script:report"
    }
    Write-Log "PASS: $Description (exit code 0)"
    [pscustomobject]@{ StdOut = $stdout; StdErr = $stderr; ExitCode = $exitCode }
}
if ($SelfTest) {
    $samples = @(
        'JWT_SECRET: synthetic-jwt-secret',
        'SERVICE_ROLE_KEY=synthetic-service-role',
        '{"ANON_KEY":"synthetic-anon","S3_SECRET_KEY":"synthetic-s3-secret"}',
        'postgresql://postgres:synthetic-db-password@127.0.0.1:54322/postgres',
        (([string][char]0x2502) + ' JWT_SECRET ' + ([string][char]0x2502) + ' synthetic-unicode-jwt ' + ([string][char]0x2502)),
        (([string][char]0x2502) + ' S3_ACCESS_KEY ' + ([string][char]0x2502) + ' synthetic-unicode-access ' + ([string][char]0x2502) + ' S3_SECRET_KEY ' + ([string][char]0x2502) + ' synthetic-unicode-secret ' + ([string][char]0x2502))
    )
    foreach ($sample in $samples) {
        $redacted = Protect-OutputLine $sample
        if ($redacted -match 'synthetic-(?:jwt-secret|service-role|anon|s3-secret|db-password|unicode-jwt|unicode-access|unicode-secret)') { throw 'Credential redaction self-test failed.' }
        if ($redacted -notmatch '\[REDACTED\]') { throw 'Credential redaction self-test did not redact a synthetic secret.' }
    }
    $powershell = (Get-Command powershell.exe -CommandType Application).Source
    $fixture = Invoke-Native $powershell @('-NoLogo', '-NoProfile', '-Command', '[Console]::WriteLine(''{"ok":true}''); [Console]::Error.WriteLine(''Stopped services: vector'')') 'Separate stdout/stderr JSON fixture' -PrivateOutput
    if (-not ((($fixture.StdOut -join "`n") | ConvertFrom-Json).ok)) { throw 'Separate stdout/stderr self-test did not preserve JSON stdout.' }
    if (($fixture.StdErr -join "`n") -notmatch 'Stopped services') { throw 'Separate stdout/stderr self-test did not preserve diagnostic stderr.' }
    $childWork = Join-Path ([System.IO.Path]::GetTempPath()) ('phase8b1 child space-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $childWork -Force | Out-Null
    try {
        $cmd = (Get-Command cmd.exe -CommandType Application).Source
        $cwdResult = Invoke-Native $cmd @('/d', '/c', 'cd') 'CMD working-directory fixture' $childWork -PrivateOutput
        if (($cwdResult.StdOut -join "`n").Trim() -ne $childWork) { throw 'CMD working-directory self-test failed.' }
        $npxSelfTest = Get-Native 'npx'
        $npxResult = Invoke-Native $npxSelfTest @('--version') 'npx working-directory fixture' $childWork -PrivateOutput
        if (($npxResult.StdOut -join "`n").Trim() -notmatch '^\d+\.\d+\.\d+') { throw 'npx working-directory self-test failed.' }
    } finally { if (Test-Path -LiteralPath $childWork) { Remove-Item -LiteralPath $childWork -Recurse -Force } }
    $nonZeroCaught = $false
    try { Invoke-Native $powershell @('-NoLogo', '-NoProfile', '-Command', 'exit 7') 'Native nonzero fixture' -PrivateOutput | Out-Null } catch { $nonZeroCaught = $true }
    if (-not $nonZeroCaught) { throw 'Native nonzero exit self-test failed.' }
    Write-Host 'CREDENTIAL REDACTION SELF-TEST: PASS'
    exit 0
}
function Write-StatusAllowlist {
    param([Parameter(Mandatory = $true)][object]$Node, [string]$Path = 'status')
    if ($null -eq $Node) { return }
    if ($Node -is [System.Management.Automation.PSCustomObject]) {
        foreach ($property in $Node.PSObject.Properties) {
            $name = [string]$property.Name
            $value = $property.Value
            if ($name -match '^(?i:host|port|database|database_name|project_id)$' -and $value -isnot [System.Management.Automation.PSCustomObject]) {
                Write-Log "LOCAL TARGET $Path.$name = $value"
            } elseif ($name -notmatch '(?i:key|secret|password|token|url|jwt|connection|credential)' -and $value -is [System.Management.Automation.PSCustomObject]) {
                Write-StatusAllowlist $value "$Path.$name"
            }
        }
    }
}
function Assert-File([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Fail "Required file is missing: $Path" }
    if ((Get-Item -LiteralPath $Path).Length -eq 0) { Fail "Required file is empty: $Path" }
    Write-Log "REQUIRED FILE: $Path"
}
function Get-RepoConfigSnapshot {
    $path = Join-Path $projectRoot 'supabase/config.toml'
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        return [pscustomobject]@{ Exists = $false; Path = $path; Hash = $null; LastWriteTimeUtc = $null; Length = $null }
    }
    $item = Get-Item -LiteralPath $path
    return [pscustomobject]@{ Exists = $true; Path = $path; Hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash; LastWriteTimeUtc = $item.LastWriteTimeUtc; Length = $item.Length }
}
function Assert-RepoConfigUnchanged {
    $script:repoConfigSnapshotAfter = Get-RepoConfigSnapshot
    $before = ($script:repoConfigSnapshotBefore | ConvertTo-Json -Compress)
    $after = ($script:repoConfigSnapshotAfter | ConvertTo-Json -Compress)
    if ($before -ne $after) { Fail "Repository Supabase config changed during disposable initialization: $($script:repoConfigSnapshotAfter.Path)" }
    Write-Log ("REPOSITORY CONFIG UNCHANGED: {0}; exists={1}; SHA256={2}; LastWriteTimeUtc={3}" -f $script:repoConfigSnapshotAfter.Path, $script:repoConfigSnapshotAfter.Exists, $script:repoConfigSnapshotAfter.Hash, $script:repoConfigSnapshotAfter.LastWriteTimeUtc)
}
function Resolve-DisposableSupabaseFiles {
    $candidates = @(Get-ChildItem -LiteralPath $work -Filter 'config.toml' -File -Recurse | Where-Object { $_.FullName.StartsWith($work, [System.StringComparison]::OrdinalIgnoreCase) })
    if ($candidates.Count -ne 1) { Fail "Expected exactly one config.toml inside disposable workspace $work; found $($candidates.Count)." }
    $script:supabaseConfig = $candidates[0].FullName
    $script:migrations = Join-Path $candidates[0].Directory.FullName 'migrations'
    if (-not $script:supabaseConfig.StartsWith($work, [System.StringComparison]::OrdinalIgnoreCase)) { Fail "Resolved Supabase config escaped disposable workspace: $script:supabaseConfig" }
    if (-not (Test-Path -LiteralPath $script:migrations -PathType Container)) { New-Item -ItemType Directory -Path $script:migrations -Force | Out-Null }
    Write-Log "DISPOSABLE CONFIG: $script:supabaseConfig"
    Write-Log "DISPOSABLE MIGRATIONS: $script:migrations"
}
function Test-ConfiguredPorts {
    $config = $supabaseConfig
    if (-not (Test-Path -LiteralPath $config -PathType Leaf)) { Fail "Supabase init did not create $config" }
    $ports = @()
    foreach ($match in (Select-String -LiteralPath $config -Pattern '^\s*port\s*=\s*(\d+)')) {
        $ports += [int]$match.Matches[0].Groups[1].Value
    }
    foreach ($port in @($ports | Sort-Object -Unique)) {
        $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
        try { $listener.Start(); $listener.Stop() }
        catch { Fail "Configured Supabase port $port is unavailable. A unique directory does not prevent port conflicts; stop the conflicting local service or edit $config." }
    }
    Write-Log ("PORT PREFLIGHT: all configured ports are available ({0})" -f (($ports | Sort-Object -Unique) -join ', '))
}
function Capture-UnhealthyContainers {
    if (-not $script:dockerCommand) { return }
    try {
        $rows = (Invoke-Native $script:dockerCommand @('--context', $dockerContext, 'ps', '-a', '--filter', ('label=com.supabase.cli.project=' + $projectId), '--filter', 'health=unhealthy', '--format', '{{.ID}}|{{.Names}}') 'Capture unhealthy container list').StdOut
        foreach ($row in $rows) {
            $parts = ([string]$row).Split('|', 2)
            if ($parts.Count -eq 2 -and $parts[0]) {
                try { $null = Invoke-Native $script:dockerCommand @('--context', $dockerContext, 'logs', '--tail', '100', $parts[0]) ("Capture logs for unhealthy container {0}" -f $parts[1]) }
                catch { Write-Log "UNHEALTHY LOG WARNING: $($_.Exception.Message)" }
            }
        }
    } catch { Write-Log "UNHEALTHY CONTAINER CHECK WARNING: $($_.Exception.Message)" }
}
function Normalize-ContainerIds {
    param([object[]]$Lines)
    $ids = New-Object System.Collections.Generic.List[string]
    foreach ($line in @($Lines)) {
        if ($null -eq $line) { continue }
        foreach ($part in ([string]$line -split "`r?`n")) {
            $id = $part.Trim()
            if ([string]::IsNullOrWhiteSpace($id)) { continue }
            if ($id -notmatch '^[0-9a-fA-F]{12,64}$') { Fail "Malformed Docker container ID in listing: [$id]" }
            if (-not $ids.Contains($id)) { [void]$ids.Add($id) }
        }
    }
    return @($ids.ToArray())
}
function Set-ProjectIdentity {
    $config = $supabaseConfig
    $text = [System.IO.File]::ReadAllText($config)
    if ($text -notmatch '(?m)^\s*project_id\s*=') { Fail "Supabase config has no project_id: $config" }
    $text = [regex]::Replace($text, '(?m)^\s*project_id\s*=.*$', "project_id = '$projectId'")
    [System.IO.File]::WriteAllText($config, $text, (New-Object System.Text.UTF8Encoding($false)))
    Write-Log "DISPOSABLE PROJECT ID: $projectId"
}
function Get-DisposableDbContainer {
    $rawListing = (Invoke-Native $script:dockerCommand @('--context', $dockerContext, 'ps', '-a', '--format', '{{.ID}}') 'List Docker containers for disposable project').StdOut
    return Get-DisposableDbContainerFromListing -Lines $rawListing -InspectProvider {
        param([string]$id)
        Invoke-Native $script:dockerCommand @('--context', $dockerContext, 'inspect', '--format', '{{json .}}', $id) ("Inspect Docker container {0}" -f $id) -PrivateOutput
    }
}
function Get-DisposableDbContainerFromListing {
    param([object[]]$Lines, [scriptblock]$InspectProvider)
    $ids = Normalize-ContainerIds -Lines $Lines
    $inspections = New-Object System.Collections.Generic.List[object]
    foreach ($id in $ids) {
        $inspectResult = @(& $InspectProvider $id)
        if ($inspectResult.Count -ne 1 -or $null -eq $inspectResult[0]) { Fail "Docker inspection returned no single result for container ID $id." }
        $inspect = $inspectResult[0]
        if ($inspect -isnot [pscustomobject] -or $inspect.PSObject.Properties.Name -notcontains 'StdOut') { Fail "Docker inspection result type was unexpected for container ID $id." }
        try { $container = (($inspect.StdOut -join "`n") | ConvertFrom-Json) } catch { Fail "Malformed Docker inspection JSON for container ID ${id}: $($_.Exception.Message)" }
        if ($null -eq $container) { Fail "Docker inspection returned null JSON for container ID $id." }
        [void]$inspections.Add($container)
    }
    return Select-DisposableDbContainer -Containers $inspections
}
function Select-DisposableDbContainer {
    param([Parameter(Mandatory = $true)][object[]]$Containers)
    $candidates = New-Object System.Collections.Generic.List[object]
    foreach ($container in @($Containers)) {
        if ($null -eq $container) { continue }
        $labels = $container.Config.Labels
        $projectLabel = '<none>'
        $labelMatch = $false
        if ($labels) { foreach ($property in $labels.PSObject.Properties) { if ([string]$property.Value -eq $projectId) { $labelMatch = $true; $projectLabel = [string]$property.Value } } }
        $image = [string]$container.Config.Image
        $repository = $image
        $atIndex = $repository.IndexOf('@')
        if ($atIndex -ge 0) { $repository = $repository.Substring(0, $atIndex) }
        $lastSlash = $repository.LastIndexOf('/')
        $lastColon = $repository.LastIndexOf(':')
        if ($lastColon -gt $lastSlash) { $repository = $repository.Substring(0, $lastColon) }
        $repository = $repository.ToLowerInvariant()
        $imageMatch = @('supabase/postgres', 'public.ecr.aws/supabase/postgres') -contains $repository
        $name = ([string]$container.Name).TrimStart('/')
        $expectedName = 'supabase_db_' + $projectId
        $nameMatch = ($name -eq $expectedName -or $name.StartsWith($expectedName + '_'))
        $running = [bool]$container.State.Running
        $health = '<none>'
        if ($container.State.Health -and $container.State.Health.Status) { $health = [string]$container.State.Health.Status }
        $healthMatch = ($health -eq '<none>' -or $health -eq 'healthy')
        $reasons = New-Object System.Collections.Generic.List[string]
        if (-not $labelMatch) { [void]$reasons.Add('project label mismatch') }
        if (-not $imageMatch) { [void]$reasons.Add("unsupported image repository: $repository") }
        if (-not $nameMatch) { [void]$reasons.Add("unexpected database name: $name") }
        if (-not $running) { [void]$reasons.Add('container stopped') }
        if (-not $healthMatch) { [void]$reasons.Add("health is $health") }
        $qualified = ($labelMatch -and $imageMatch -and $nameMatch -and $running -and $healthMatch)
        $reasonText = if ($qualified) { 'qualified database candidate' } else { $reasons -join '; ' }
        Write-Log ("CONTAINER CANDIDATE: ID={0}; Name={1}; ImageRepository={2}; Image={3}; ProjectLabel={4}; Running={5}; Health={6}; Qualified={7}; Reason={8}" -f $container.Id, $name, $repository, $image, $projectLabel, $running, $health, $qualified, $reasonText)
        if ($qualified) { [void]$candidates.Add($container) }
    }
    if ($candidates.Count -ne 1) { Fail "Expected exactly one disposable PostgreSQL container for project $projectId; found $($candidates.Count)." }
    $db = $candidates[0]
    if (-not $db.State.Running) { Fail "Disposable PostgreSQL container $($db.Id) is not running." }
    if ($db.State.Health -and $db.State.Health.Status -and $db.State.Health.Status -ne 'healthy') { Fail "Disposable PostgreSQL container health is $($db.State.Health.Status)." }
    Write-Log ("DISPOSABLE DATABASE CONTAINER: {0}; IMAGE: {1}; STATUS: running; project label matched" -f $db.Id, $db.Config.Image)
    return [string]$db.Id
}
function Get-ContainerSqlCommands {
    param([string]$ContainerId, [string]$HostSqlPath, [string]$Name, [string]$Description)
    $containerPath = '/tmp/' + $Name
    @(
        [pscustomobject]@{ Arguments = @('--context', $dockerContext, 'cp', $HostSqlPath, ($ContainerId + ':' + $containerPath)); Description = "Transfer UTF-8 SQL file $Name" },
        [pscustomobject]@{ Arguments = @('--context', $dockerContext, 'exec', '--env', 'PGCLIENTENCODING=UTF8', $ContainerId, 'test', '-s', $containerPath); Description = "Validate SQL file inside disposable container: $Name" },
        [pscustomobject]@{ Arguments = @('--context', $dockerContext, 'exec', '--env', 'PGCLIENTENCODING=UTF8', $ContainerId, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres', '-f', $containerPath); Description = $Description }
    )
}
function Invoke-ContainerSql {
    param([string]$ContainerId, [string]$HostSqlPath, [string]$Name, [string]$Description)
    Assert-File $HostSqlPath
    foreach ($command in (Get-ContainerSqlCommands $ContainerId $HostSqlPath $Name $Description)) {
        Invoke-Native $script:dockerCommand $command.Arguments $command.Description $oldLocation | Out-Null
    }
}
if ($HarnessTest) {
    $valid = [pscustomobject]@{
        Id = 'db-valid-001'
        Name = 'supabase_db_' + $projectId
        Config = [pscustomobject]@{ Labels = [pscustomobject]@{ 'com.supabase.cli.project' = $projectId }; Image = 'public.ecr.aws/supabase/postgres:17.12.0.000' }
        State = [pscustomobject]@{ Running = $true; Health = [pscustomobject]@{ Status = 'healthy' } }
    }
    $selected = Select-DisposableDbContainer -Containers @($valid)
    if ($selected -ne 'db-valid-001') { throw 'Container selection self-test returned the wrong database ID.' }
    $digest = $valid.PSObject.Copy(); $digest.Config = [pscustomobject]@{ Labels = [pscustomobject]@{ 'com.supabase.cli.project' = $projectId }; Image = 'public.ecr.aws/supabase/postgres@sha256:0123456789abcdef' }
    if ((Select-DisposableDbContainer -Containers @($digest)) -ne 'db-valid-001') { throw 'Digest-form PostgreSQL image self-test failed.' }
    $wrongName = $valid.PSObject.Copy(); $wrongName.Name = 'supabase_db_other-project'
    $unrelated = $valid.PSObject.Copy(); $unrelated.Name = 'supabase_db_other-project'; $unrelated.Config = [pscustomobject]@{ Labels = [pscustomobject]@{ 'com.supabase.cli.project' = 'other-project' }; Image = 'postgres:15' }
    $service = $valid.PSObject.Copy(); $service.Name = 'supabase_kong_' + $projectId; $service.Config = [pscustomobject]@{ Labels = [pscustomobject]@{ 'com.supabase.cli.project' = $projectId }; Image = 'supabase/kong:2' }
    $missingLabel = $valid.PSObject.Copy(); $missingLabel.Name = 'supabase_db_' + $projectId; $missingLabel.Config = [pscustomobject]@{ Labels = [pscustomobject]@{}; Image = 'public.ecr.aws/supabase/postgres:17.12.0.000' }
    $unhealthy = $valid.PSObject.Copy(); $unhealthy.State = [pscustomobject]@{ Running = $true; Health = [pscustomobject]@{ Status = 'unhealthy' } }
    $stopped = $valid.PSObject.Copy(); $stopped.State = [pscustomobject]@{ Running = $false; Health = [pscustomobject]@{ Status = 'healthy' } }
    $invalidFixtures = @($unrelated, $service, $missingLabel, $wrongName, $unhealthy, $stopped)
    foreach ($fixture in $invalidFixtures) {
        $rejected = $false
        try { Select-DisposableDbContainer -Containers @($fixture) | Out-Null } catch { $rejected = $true }
        if (-not $rejected) { throw 'Container selection self-test accepted an invalid or ambiguous fixture.' }
    }
    foreach ($fixtureSet in @(@($unrelated), @())) {
        $rejected = $false
        try { Select-DisposableDbContainer -Containers $fixtureSet | Out-Null } catch { $rejected = $true }
        if (-not $rejected) { throw 'Container selection self-test accepted a zero-candidate fixture.' }
    }
    $rejected = $false
    try { Select-DisposableDbContainer -Containers @($valid, $valid.PSObject.Copy()) | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'Container selection self-test accepted multiple matching databases.' }
    $malformedRejected = $false
    try { '{not-json}' | ConvertFrom-Json | Out-Null } catch { $malformedRejected = $true }
    if (-not $malformedRejected) { throw 'Malformed inspection JSON self-test was not rejected.' }
    $listingIds = @('aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc', 'dddddddddddd', 'eeeeeeeeeeee', 'ffffffffffff', '111111111111', '222222222222')
    $serviceNames = @('supabase_db_', 'supabase_pg_meta_', 'supabase_postgrest_', 'supabase_auth_', 'supabase_kong_', 'supabase_realtime_', 'supabase_storage_', 'supabase_edge_runtime_')
    $serviceImages = @('public.ecr.aws/supabase/postgres:17.12.0.000', 'public.ecr.aws/supabase/postgres-meta:v0.100.0', 'public.ecr.aws/supabase/postgrest:v16.5', 'public.ecr.aws/supabase/gotrue:v2', 'public.ecr.aws/supabase/kong:2', 'public.ecr.aws/supabase/realtime:v2', 'public.ecr.aws/supabase/storage-api:v1', 'public.ecr.aws/supabase/edge-runtime:v1')
    $fixtureMap = @{}
    foreach ($listingId in $listingIds) {
        $fixtureMap[$listingId] = [pscustomobject]@{ Id = $listingId; Name = $serviceNames[$listingIds.IndexOf($listingId)] + $projectId; Config = [pscustomobject]@{ Labels = [pscustomobject]@{ 'com.supabase.cli.project' = $projectId }; Image = $serviceImages[$listingIds.IndexOf($listingId)] }; State = [pscustomobject]@{ Running = $true; Health = [pscustomobject]@{ Status = 'healthy' } } }
    }
    $inspectedIds = New-Object System.Collections.Generic.List[string]
    $inspectFixtureProvider = {
        param([string]$id)
        [void]$inspectedIds.Add($id)
        [pscustomobject]@{ StdOut = @($fixtureMap[$id] | ConvertTo-Json -Compress -Depth 8); StdErr = @(); ExitCode = 0 }
    }
    $listingWithBlanks = (($listingIds -join "`r`n") + "`r`n`r`n")
    $discovered = Get-DisposableDbContainerFromListing -Lines @($listingWithBlanks) -InspectProvider $inspectFixtureProvider
    if ($discovered -ne $listingIds[0] -or $inspectedIds.Count -ne 8 -or ($inspectedIds -contains '')) { throw 'End-to-end container listing normalization self-test failed.' }
    $inspectedIds.Clear()
    $deduped = Get-DisposableDbContainerFromListing -Lines @($listingIds[0], $listingIds[0], '') -InspectProvider $inspectFixtureProvider
    if ($deduped -ne $listingIds[0] -or $inspectedIds.Count -ne 1) { throw 'Container ID deduplication self-test failed.' }
    $invalidListingRejected = $false
    try { Get-DisposableDbContainerFromListing -Lines @($listingIds[0], 'not-a-container-id', '') -InspectProvider $inspectFixtureProvider | Out-Null } catch { $invalidListingRejected = $true }
    if (-not $invalidListingRejected -or $inspectedIds.Count -ne 1) { throw 'Invalid container ID normalization self-test failed.' }
    $malformedInspectionRejected = $false
    try { Get-DisposableDbContainerFromListing -Lines @($listingIds[0]) -InspectProvider { param($id) [pscustomobject]@{ StdOut = @('{bad-json}'); StdErr = @(); ExitCode = 0 } } | Out-Null } catch { $malformedInspectionRejected = $true }
    if (-not $malformedInspectionRejected) { throw 'Malformed inspection boundary self-test failed.' }
    $sqlCommands = @(Get-ContainerSqlCommands 'db-valid-001' 'C:\temp space\verification.sql' 'verification.sql' 'Run verification SQL')
    if ($sqlCommands.Count -ne 3) { throw 'Native SQL command self-test returned an unexpected command count.' }
    $psqlArgs = $sqlCommands[2].Arguments -join ' '
    if ($psqlArgs -notmatch 'psql' -or $psqlArgs -notmatch 'ON_ERROR_STOP=1' -or $psqlArgs -notmatch '/tmp/verification.sql') { throw 'Native SQL command self-test did not construct the required psql invocation.' }
    Write-Host 'CONTAINER AND NATIVE SQL HARNESS SELF-TEST: PASS'
    exit 0
}
if ($VerifyAll) {
    $publicScript = Join-Path $PSScriptRoot 'phase8b1-local-verify.ps1'
    $hostPowerShell = (Get-Command powershell.exe -CommandType Application).Source
    $stages = @('-HarnessTest', '-SelfTest', '-InitOnly', $null)
    foreach ($stage in $stages) {
        if ($stage) { $stageLabel = $stage.TrimStart('-'); Write-Host "VERIFY-ALL: BEGIN $stageLabel"; $stageArgs = @($stage) } else { $stageLabel = 'FULL DATABASE VERIFICATION'; Write-Host "VERIFY-ALL: BEGIN $stageLabel"; $stageArgs = @() }
        & $hostPowerShell -NoLogo -NoProfile -ExecutionPolicy Bypass -File $publicScript @stageArgs
        $stageExit = $LASTEXITCODE
        if ($stageExit -ne 0) {
            Write-Host "VERIFY-ALL: FAILED $stageLabel with exit code $stageExit"
            exit $stageExit
        }
        Write-Host "VERIFY-ALL: PASS $stageLabel"
    }
    $reports = @(Get-ChildItem -LiteralPath ([System.IO.Path]::GetTempPath()) -Filter 'verification.log' -File -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match 'crystal-pos-phase8b1-' } | Sort-Object LastWriteTime -Descending)
    if ($reports.Count -gt 0) { Write-Host "VERIFY-ALL: SANITIZED VERIFICATION LOG $($reports[0].FullName)" }
    Write-Host 'VERIFY-ALL: OVERALL VERIFICATION STATUS: PASS'
    exit 0
}

try {
    $oldConsoleEncoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $projectRoot = (Resolve-Path -LiteralPath (Join-Path -Path $PSScriptRoot -ChildPath '..')).ProviderPath
    $required = @(
        (Join-Path $projectRoot 'supabase/phase-8a/001_schema.sql'),
        (Join-Path $projectRoot 'supabase/phase-8a/004_domain_completion.sql'),
        (Join-Path $projectRoot 'supabase/phase-8a/002_security.sql'),
        (Join-Path $projectRoot 'supabase/phase-8a/003_verification.sql')
    )
    $work = Join-Path ([System.IO.Path]::GetTempPath()) ('crystal-pos-phase8b1-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    $report = Join-Path $work 'verification.log'
    New-Item -ItemType File -Path $report -Force | Out-Null

    Write-Log "SCRIPT VERSION: $scriptVersion"
    Write-Log "CURRENT DIRECTORY: $oldLocation"
    Write-Log "SCRIPT DIRECTORY: $PSScriptRoot"
    Write-Log "RESOLVED PROJECT ROOT: $projectRoot"
    Write-Log "TEMPORARY WORKSPACE: $work"
    Write-Log "POWERSHELL: $($PSVersionTable.PSVersion) ($($PSVersionTable.PSEdition))"
    foreach ($path in $required) { Assert-File $path }
    $repoConfigSnapshotBefore = Get-RepoConfigSnapshot
    Write-Log ("REPOSITORY CONFIG BEFORE: {0}; exists={1}; SHA256={2}; LastWriteTimeUtc={3}" -f $repoConfigSnapshotBefore.Path, $repoConfigSnapshotBefore.Exists, $repoConfigSnapshotBefore.Hash, $repoConfigSnapshotBefore.LastWriteTimeUtc)

    $npx = Get-Native 'npx'
    if ($InitOnly) {
        # Supabase init prompts when run without --force and no interactive
        # stdin is attached. Force is safe here because $work is new and disposable.
        $null = Invoke-Native $npx @('--yes', 'supabase', 'init', '--workdir', $work, '--force') 'Initialize disposable Supabase project (InitOnly)' $work
        Resolve-DisposableSupabaseFiles
        Set-ProjectIdentity
        if (-not $supabaseConfig.StartsWith($work, [System.StringComparison]::OrdinalIgnoreCase)) { Fail "InitOnly config escaped temporary workspace: $supabaseConfig" }
        Assert-File $supabaseConfig
        if (-not (Test-Path -LiteralPath $migrations -PathType Container)) { Fail "InitOnly migration directory is missing: $migrations" }
        Assert-RepoConfigUnchanged
        Write-Log 'INIT-ONLY: no Docker connectivity check, containers, database reset, or SQL execution performed.'
        Write-Log 'FINAL VERIFICATION STATUS: INIT-ONLY PASS'
        exit 0
    }

    $docker = Get-Native 'docker'
    $dockerCommand = $docker
    $currentStage = 'Docker connectivity'
    $dockerVersion = (Invoke-Native $docker @('--context', $dockerContext, 'version', '--format', '{{.Server.Version}}') 'Docker daemon connectivity and version' $oldLocation).StdOut
    Write-Log ("DOCKER CONTEXT: {0}; SERVER VERSION: {1}" -f $dockerContext, (($dockerVersion -join ' ').Trim()))
    $supabaseVersion = (Invoke-Native $npx @('--yes', 'supabase', '--version') 'Supabase CLI version' $oldLocation).StdOut
    Write-Log ("SUPABASE CLI: {0}" -f (($supabaseVersion -join ' ').Trim()))

    if ($DiagnoseOnly) {
        Write-Log 'DIAGNOSTIC-ONLY: no project was initialized, no containers were started, and no SQL was executed.'
        Write-Log 'FINAL VERIFICATION STATUS: DIAGNOSTIC PASS'
        exit 0
    }

    $env:DOCKER_CONTEXT = $dockerContext
    Push-Location -LiteralPath $work
    try {
        $currentStage = 'Supabase initialization'
        $null = Invoke-Native $npx @('--yes', 'supabase', 'init', '--workdir', $work, '--force') 'Initialize disposable Supabase project' $work
        $currentStage = 'Disposable configuration discovery'
        Resolve-DisposableSupabaseFiles
        Set-ProjectIdentity
        $currentStage = 'Port preflight'
        Test-ConfiguredPorts
        $baseline = Join-Path $migrations '20260101000000_legacy_synthetic.sql'
        @'
create extension if not exists pgcrypto;
create table if not exists public.items(id text primary key,name text not null,brand text,category text,size text,price numeric not null default 0,note text,updated_at timestamptz default now(),active boolean not null default true);
create table if not exists public.sales(id text primary key,date_iso timestamptz not null default now(),lines jsonb not null,total numeric not null,amount_received numeric,change numeric,created_at timestamptz default now(),created_by uuid);
create table if not exists public.staff(user_id uuid primary key,display_name text not null,role text not null check(role in ('owner','staff')),active boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
alter table public.items enable row level security; alter table public.sales enable row level security; alter table public.staff enable row level security;
revoke all on all tables in schema public from anon,authenticated;
create or replace function public.is_active_staff() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active); $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active and role='owner'); $$;
grant execute on function public.is_active_staff() to authenticated; grant execute on function public.is_owner() to authenticated;
insert into public.items(id,name,price,active) values('legacy-synthetic','Synthetic Legacy Product',100,true) on conflict do nothing;
insert into public.sales(id,lines,total) values('legacy-sale-synthetic','[]'::jsonb,100) on conflict do nothing;
create or replace function public.get_public_price_list()
returns table (name text, brand text, category text, size text, note text, price numeric)
language sql stable security definer set search_path=public as $$
  select i.name, i.brand, i.category, i.size, i.note, i.price
  from public.items i where i.active order by i.name;
$$;
revoke all on function public.get_public_price_list() from public, anon, authenticated;
grant execute on function public.get_public_price_list() to anon, authenticated;
'@ | Set-Content -LiteralPath $baseline -Encoding UTF8
        Copy-Item -LiteralPath (Join-Path $projectRoot 'supabase/phase-8a/001_schema.sql') -Destination (Join-Path $migrations '20260101000001_phase8a_schema.sql') -Force
        Copy-Item -LiteralPath (Join-Path $projectRoot 'supabase/phase-8a/004_domain_completion.sql') -Destination (Join-Path $migrations '20260101000002_phase8a_domain.sql') -Force
        Copy-Item -LiteralPath (Join-Path $projectRoot 'supabase/phase-8a/002_security.sql') -Destination (Join-Path $migrations '20260101000003_phase8a_security.sql') -Force
        Write-Log 'MIGRATIONS: synthetic baseline, 001_schema.sql, 004_domain_completion.sql, then 002_security.sql staged.'
        $currentStage = 'Supabase startup'
        $stackAttempted = $true
        $null = Invoke-Native $npx @('--yes', 'supabase', 'start', '--workdir', $work, '-x', 'studio,mailpit,logflare,vector') 'Start disposable local Supabase stack' $work -PrivateOutput
        Write-Log 'SUPABASE STARTUP: lifecycle completed; credential-bearing startup output withheld.'
        $currentStage = 'Disposable PostgreSQL container discovery'
        $dbContainerId = Get-DisposableDbContainer
        Write-Log 'DATABASE SCENARIO: startup-applied staged migrations; no redundant database reset performed.'
        $checks = Join-Path $projectRoot 'supabase/phase-8a/003_verification.sql'
        $currentStage = '003 verification SQL'
        Invoke-ContainerSql $dbContainerId $checks '003_verification.sql' 'Execute 003_verification.sql with native PostgreSQL psql'
        Write-Log 'DATABASE TESTS: verification SQL completed without native or SQL errors.'
        $rlsChecks = Join-Path $work 'rls-behavior-verification.sql'
        @'
begin;
-- Positive-control fixtures are disposable and rolled back at the end.
insert into public.staff(user_id, display_name, role, active) values
  ('00000000-0000-0000-0000-000000000001', 'Synthetic Cashier', 'staff', true),
  ('00000000-0000-0000-0000-000000000002', 'Synthetic Owner', 'owner', true),
  ('00000000-0000-0000-0000-000000000003', 'Synthetic Disabled', 'staff', false)
on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, active = excluded.active;
insert into public.product_variants(id, item_id, approval_status, active, pieces_per_pack)
values ('00000000-0000-0000-0000-000000000010', 'legacy-synthetic', 'approved', true, 10)
on conflict (id) do nothing;
insert into public.product_prices(product_variant_id, regular_pack, minimum_pack, approved)
values ('00000000-0000-0000-0000-000000000010', 100, 90, true)
on conflict (product_variant_id) do nothing;
insert into public.inventory_balances(product_variant_id, sealed_packs, confirmation_status)
values ('00000000-0000-0000-0000-000000000010', 5, 'confirmed')
on conflict (product_variant_id) do nothing;
insert into public.inventory_cost_pools(product_variant_id, selling_unit, known_quantity, known_value)
values ('00000000-0000-0000-0000-000000000010', 'pack', 5, 250)
on conflict (product_variant_id, selling_unit) do nothing;
insert into public.suppliers(id, name) values ('00000000-0000-0000-0000-000000000020', 'Synthetic Supplier') on conflict (id) do nothing;
insert into public.expense_categories(id, name) values ('00000000-0000-0000-0000-000000000030', 'Synthetic Expense') on conflict (id) do nothing;

-- Anonymous access: only the explicitly granted price-list function works.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  if (select count(*) from public.get_public_price_list()) <> 1 then raise exception 'RLS failure: public price list positive control failed'; end if;
  begin perform 1 from public.items; raise exception 'RLS failure: anon can read items directly'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.product_prices; raise exception 'RLS failure: anon can read product prices'; exception when insufficient_privilege then null; end;
end $$;

-- Unauthenticated and non-staff identities cannot see business records.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.items; if n <> 0 then raise exception 'RLS failure: unauthorized authenticated identity can read items'; end if;
  select count(*) into n from public.sales; if n <> 0 then raise exception 'RLS failure: unauthorized authenticated identity can read sales'; end if;
end $$;

-- Active cashier: catalog access only; confidential and owner-only paths remain hidden.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.items; if n <> 1 then raise exception 'RLS failure: cashier catalog fixture missing'; end if;
  select count(*) into n from public.product_variants; if n <> 1 then raise exception 'RLS failure: cashier approved catalog access incorrect'; end if;
  select count(*) into n from public.product_prices; if n <> 1 then raise exception 'RLS failure: cashier approved price access incorrect'; end if;
  select count(*) into n from public.inventory_cost_pools; if n <> 0 then raise exception 'RLS failure: cashier can read confidential costs'; end if;
  select count(*) into n from public.suppliers; if n <> 0 then raise exception 'RLS failure: cashier can read suppliers'; end if;
  select count(*) into n from public.expense_categories; if n <> 0 then raise exception 'RLS failure: cashier can read owner financial categories'; end if;
end $$;
do $$ begin
  begin insert into public.items(id, name, price) values ('unauthorized-insert', 'Unauthorized', 1); raise exception 'RLS failure: cashier insert unexpectedly succeeded'; exception when insufficient_privilege then null; end;
  begin update public.items set price = 999 where id = 'legacy-synthetic'; raise exception 'RLS failure: cashier update unexpectedly succeeded'; exception when insufficient_privilege then null; end;
  begin delete from public.items where id = 'legacy-synthetic'; raise exception 'RLS failure: cashier delete unexpectedly succeeded'; exception when insufficient_privilege then null; end;
end $$;

-- Disabled staff has no retained access.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
do $$ declare n integer; begin select count(*) into n from public.items; if n <> 0 then raise exception 'RLS failure: disabled staff retained access'; end if; end $$;

-- Active owner can read explicitly permitted owner data, but direct writes remain denied.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.inventory_cost_pools; if n <> 1 then raise exception 'RLS failure: owner cost access missing'; end if;
  select count(*) into n from public.suppliers; if n <> 1 then raise exception 'RLS failure: owner supplier access missing'; end if;
  select count(*) into n from public.expense_categories; if n <> 1 then raise exception 'RLS failure: owner financial access missing'; end if;
end $$;
do $$ begin
  begin delete from public.suppliers where id = '00000000-0000-0000-0000-000000000020'; raise exception 'RLS failure: owner direct delete unexpectedly succeeded'; exception when insufficient_privilege then null; end;
end $$;

-- Constraints and legacy preservation are asserted with positive controls.
reset role;
do $$ begin
  begin insert into public.product_variants(item_id, pieces_per_pack) values ('legacy-synthetic', 10); raise exception 'Constraint failure: duplicate variant allowed'; exception when unique_violation then null; end;
  begin update public.inventory_balances set sealed_packs = -1 where product_variant_id = '00000000-0000-0000-0000-000000000010'; raise exception 'Constraint failure: negative inventory allowed'; exception when check_violation then null; end;
  if not exists (select 1 from public.items where id = 'legacy-synthetic' and price = 100) then raise exception 'Legacy data failure: synthetic item changed'; end if;
  if not exists (select 1 from public.sales where id = 'legacy-sale-synthetic' and total = 100) then raise exception 'Legacy data failure: synthetic sale changed'; end if;
end $$;
rollback;
'@ | Set-Content -LiteralPath $rlsChecks -Encoding UTF8
        $currentStage = 'RLS and security assertion SQL'
        Invoke-ContainerSql $dbContainerId $rlsChecks 'rls-behavior-verification.sql' 'Validate nonprivileged RLS behavior with native PostgreSQL psql'
        Write-Log 'SECURITY ASSERTIONS: anonymous public-price-list boundary, unauthorized/cashier/disabled/owner visibility, direct write denial, constraints, and legacy preservation passed.'
        Write-Log 'FINAL VERIFICATION STATUS: PASS'
    } finally { Pop-Location }
} catch {
    $failed = $true
    $invocation = $_.InvocationInfo
    $functionName = if ($invocation.MyCommand -and $invocation.MyCommand.Name) { $invocation.MyCommand.Name } else { '<unknown>' }
    $scriptName = if ($invocation.ScriptName) { $invocation.ScriptName } else { $PSCommandPath }
    $lineNumber = if ($invocation.ScriptLineNumber) { $invocation.ScriptLineNumber } else { '<unknown>' }
    if ($report) { Write-Log ("FAILURE DIAGNOSTICS: Type={0}; Script={1}; Line={2}; Function={3}; Stage={4}; Stack={5}" -f $_.Exception.GetType().FullName, $scriptName, $lineNumber, $functionName, $currentStage, $_.ScriptStackTrace) }
    if ($stackAttempted) { Capture-UnhealthyContainers }
    if ($report) { Write-Log 'FINAL VERIFICATION STATUS: FAIL'; Write-Log "FAILURE: $($_.Exception.Message)" }
    else { Write-Error $_ }
} finally {
    if ($repoConfigSnapshotBefore) {
        try { Assert-RepoConfigUnchanged } catch { $failed = $true; if ($report) { Write-Log "REPOSITORY PROTECTION FAILURE: $($_.Exception.Message)" } }
    }
    if ($work -and (Test-Path -LiteralPath $work)) {
        try {
            Push-Location -LiteralPath $work
            if (-not $DiagnoseOnly -and $npx -and $stackAttempted) {
                $null = Invoke-Native $npx @('--yes', 'supabase', 'stop', '--workdir', $work, '--no-backup') 'Stop disposable local Supabase stack' $work -PrivateOutput
            }
        } catch { if ($report) { Write-Log "CLEANUP WARNING: $($_.Exception.Message)" } }
        finally { Pop-Location }
    }
    if ($oldDockerContext) { $env:DOCKER_CONTEXT = $oldDockerContext } else { Remove-Item Env:DOCKER_CONTEXT -ErrorAction SilentlyContinue }
    if ($oldConsoleEncoding) { [Console]::OutputEncoding = $oldConsoleEncoding }
    if ($report) { Write-Host "VERIFICATION LOG: $report"; if ($fallbackReport) { Write-Host "FALLBACK LOG: $fallbackReport" } }
}
if ($failed) { exit 1 }



