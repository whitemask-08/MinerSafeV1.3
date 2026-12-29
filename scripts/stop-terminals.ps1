param(
    [int[]]$Ports = @(5000, 3000, 1883)
)

$ErrorActionPreference = 'SilentlyContinue'

# Ambil seluruh proses aktif beserta ParentProcessId dan CommandLine
$allProcs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue
$byId = @{}
foreach ($p in $allProcs) {
    $byId[[int]$p.ProcessId] = $p
}

# Lindungi proses skrip ini + Control Center (parent) + seluruh rantai leluhurnya
$protected = New-Object System.Collections.Generic.HashSet[int]
$cur = [int]$PID
for ($i = 0; $i -lt 32 -and $cur -gt 0; $i++) {
    if (-not $protected.Add($cur)) { break }
    if ($byId.ContainsKey($cur)) {
        $cur = [int]$byId[$cur].ParentProcessId
    } else {
        break
    }
}

$ideNames = @('code.exe', 'antigravity.exe', 'cursor.exe', 'devenv.exe', 'idea64.exe', 'webstorm64.exe')
function Test-HasIdeAncestor([int]$procId) {
    $p = $procId
    for ($i = 0; $i -lt 24 -and $p -gt 0; $i++) {
        if (-not $byId.ContainsKey($p)) { break }
        $name = ([string]$byId[$p].Name).ToLowerInvariant()
        if ($ideNames -contains $name) { return $true }
        $p = [int]$byId[$p].ParentProcessId
    }
    return $false
}

function Test-IsMinerSafeProcess($procObj) {
    $name = ([string]$procObj.Name).ToLowerInvariant()
    if ($name -eq 'mysqld.exe') { return $false } # MariaDB selalu ditutup lewat graceful shutdown

    $cmd = [string]$procObj.CommandLine
    if (-not $cmd) { return $false }
    if ($cmd -match 'Start_MinerSafe\.bat' -or $cmd -match 'Setup_MinerSafe\.bat' -or $cmd -match 'MinerSafe Control Center') {
        return $false
    }
    return (
        $cmd -match 'MinerSafe Backend' -or
        $cmd -match 'MinerSafe Frontend' -or
        $cmd -match 'Mosquitto Broker' -or
        $cmd -match 'miner_helmets\.py' -or
        $cmd -match 'helm_replika_bridge\.py' -or
        $cmd -match 'react-scripts' -or
        ($cmd -match 'MinerSafe-System' -and ($name -eq 'cmd.exe' -or $name -eq 'powershell.exe' -or $name -eq 'pwsh.exe' -or $name -eq 'node.exe'))
    )
}

$killIds = New-Object System.Collections.Generic.HashSet[int]
$shellNames = @('cmd.exe', 'powershell.exe', 'pwsh.exe')

# 1. Telusuri PID yang membuka port layanan (5000, 3000, 1883) sampai ke terminal induknya (cmd/powershell)
foreach ($port in $Ports) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        $pidVal = [int]$c.OwningProcess
        if ($pidVal -le 4 -or $protected.Contains($pidVal)) { continue }
        [void]$killIds.Add($pidVal)

        $walk = $pidVal
        for ($step = 0; $step -lt 8 -and $walk -gt 0; $step++) {
            if (-not $byId.ContainsKey($walk)) { break }
            $parentId = [int]$byId[$walk].ParentProcessId
            if ($parentId -le 4 -or $protected.Contains($parentId)) { break }
            if (-not $byId.ContainsKey($parentId)) { break }
            $parentName = ([string]$byId[$parentId].Name).ToLowerInvariant()
            if ($shellNames -contains $parentName) {
                [void]$killIds.Add($parentId)
            }
            $walk = $parentId
        }
    }
}

# 2. Tangkap seluruh terminal aktif (cmd/powershell/pwsh) selain Control Center & proses layanan MinerSafe
foreach ($p in $allProcs) {
    $id = [int]$p.ProcessId
    if ($id -le 4 -or $protected.Contains($id)) { continue }

    $name = ([string]$p.Name).ToLowerInvariant()
    $cmd = [string]$p.CommandLine

    if ($cmd -match 'Start_MinerSafe\.bat' -or $cmd -match 'Setup_MinerSafe\.bat' -or $cmd -match 'MinerSafe Control Center') {
        continue
    }

    if (Test-IsMinerSafeProcess $p) {
        [void]$killIds.Add($id)
        continue
    }

    if ($shellNames -contains $name) {
        if (Test-HasIdeAncestor $id) { continue }
        [void]$killIds.Add($id)
    }
}

# 3. Hentikan seluruh target beserta child process-nya
$killedCount = 0
foreach ($targetPid in $killIds) {
    if ($protected.Contains($targetPid)) { continue }
    $exists = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if ($exists) {
        & taskkill.exe /PID $targetPid /T /F 2>$null | Out-Null
        $killedCount++
    }
}

Write-Output "TERMINALS_CLOSED=$killedCount"
