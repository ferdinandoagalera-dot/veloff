#Requires -Version 5.1
<#
  Gera build.json (versão atual) e history.json (histórico de alterações) a partir do git.
  Uso:
    .\gen-build-info.ps1 -OutDir .            # desenvolvimento (arquivos ignorados pelo git)
    .\gen-build-info.ps1 -OutDir <pasta>      # usado pelo deploy.ps1
  Versão = número de commits do projeto. Cada commit é uma entrada do histórico.
#>
param(
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding $false

$raw = & git -C $root log --date=iso-strict --pretty=format:'%h%x1f%ad%x1f%s%x1f%b%x1e' 2>$null
$records = @(([string]::Join("`n", @($raw))) -split [char]0x1e | Where-Object { $_.Trim() })
$total = $records.Count

$history = @()
for ($i = 0; $i -lt $records.Count; $i++) {
  $parts = $records[$i].Trim([char]10, [char]13, ' ') -split [char]0x1f
  $history += [ordered]@{
    version = $total - $i
    hash    = $parts[0].Trim()
    date    = if ($parts.Count -gt 1) { $parts[1].Trim() } else { '' }
    subject = if ($parts.Count -gt 2) { $parts[2].Trim() } else { '' }
    body    = if ($parts.Count -gt 3) { $parts[3].Trim() } else { '' }
  }
}

$head = (& git -C $root rev-parse --short HEAD 2>$null)
$dirty = [bool](& git -C $root status --porcelain 2>$null)
$build = [ordered]@{
  version     = $total
  commit      = if ($head) { $head.Trim() } else { 'desconhecido' }
  uncommitted = $dirty
  deployedAt  = (Get-Date).ToString('dd/MM/yyyy HH:mm')
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
[System.IO.File]::WriteAllText((Join-Path $OutDir 'build.json'), ($build | ConvertTo-Json), $utf8)
# ConvertTo-Json com lista de um item vira objeto; força array.
$historyJson = if ($history.Count -eq 1) { '[' + ($history[0] | ConvertTo-Json) + ']' } else { $history | ConvertTo-Json }
[System.IO.File]::WriteAllText((Join-Path $OutDir 'history.json'), $historyJson, $utf8)
Write-Host "Versão $total ($($build.commit)) · $($history.Count) entradas no histórico"
