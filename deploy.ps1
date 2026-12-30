#Requires -Version 5.1
<#
  Deploy do VELOFF para producao.

  Uso:
    npm run deploy            # envia os arquivos para o servidor
    .\deploy.ps1 -DryRun      # so lista o que seria enviado (nao acessa o servidor)

  As credenciais ficam em .env.deploy (ignorado pelo git).
  Usa o OpenSSH (ssh/scp) com a chave configurada para o usuario do deploy.
#>
param(
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Read-EnvFile([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) {
    throw "Arquivo de configuracao ausente: $file"
  }
  $values = @{}
  foreach ($line in Get-Content -LiteralPath $file) {
    $trim = $line.Trim()
    if (-not $trim -or $trim.StartsWith('#')) { continue }
    $idx = $trim.IndexOf('=')
    if ($idx -lt 1) { continue }
    $values[$trim.Substring(0, $idx).Trim()] = $trim.Substring($idx + 1).Trim()
  }
  return $values
}

$config = Read-EnvFile (Join-Path $root '.env.deploy')
foreach ($key in 'DEPLOY_HOST', 'DEPLOY_PORT', 'DEPLOY_USER', 'DEPLOY_PATH') {
  if (-not $config[$key]) { throw "Variavel $key ausente em .env.deploy" }
}

$hostName  = $config['DEPLOY_HOST']
$port      = $config['DEPLOY_PORT']
$user      = $config['DEPLOY_USER']
$remoteDir = $config['DEPLOY_PATH']
$target    = "${user}@${hostName}"

# Arquivos e pastas que compoem a copia de producao.
$items = @(
  '.htaccess',
  'index.html', 'styles.css', 'app.js', 'admin.html', 'admin.js',
  'live.html', 'live.js', 'live.css',
  'sw.js', 'manifest.webmanifest',
  'js', 'icons', 'vendor', 'fonts',
  'server', 'server.js', 'package.json', 'README.md', 'site', 'demo'
)

$missing = @($items | Where-Object { -not (Test-Path -LiteralPath (Join-Path $root $_)) })
if ($missing.Count) {
  throw "Itens ausentes no projeto: $($missing -join ', ')"
}

if ($DryRun) {
  Write-Host "Destino: $target`:$remoteDir"
  Write-Host "Itens: $($items -join ', ')"
  exit 0
}

foreach ($tool in 'ssh', 'scp', 'tar.exe') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool nao encontrado no PATH."
  }
}

$stage = Join-Path $env:TEMP ("veloff-deploy-" + [guid]::NewGuid().ToString('N'))
$archive = Join-Path $env:TEMP ("veloff-deploy-" + [guid]::NewGuid().ToString('N') + '.tar.gz')
$remoteArchive = '/tmp/veloff-deploy-' + [guid]::NewGuid().ToString('N') + '.tar.gz'

try {
  New-Item -ItemType Directory -Path $stage -Force | Out-Null
  foreach ($item in $items) {
    Copy-Item -LiteralPath (Join-Path $root $item) -Destination (Join-Path $stage $item) -Recurse
  }

  # Versão publicada (build.json) e histórico de alterações (history.json), gerados a partir do git.
  & (Join-Path $root 'gen-build-info.ps1') -OutDir $stage
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar build.json/history.json' }

  # Cenários de fundo do velocímetro: lista dos GIFs em site/assets/gif (aparece na galeria de aparência).
  $gifDir = Join-Path $stage 'site\assets\gif'
  $scenarios = @()
  if (Test-Path -LiteralPath $gifDir) {
    $scenarios = @(Get-ChildItem -LiteralPath $gifDir -Filter '*.webp' -File | Sort-Object Name | ForEach-Object { $_.Name })
  }
  $scenarioJson = if ($scenarios.Count -gt 0) { ConvertTo-Json -InputObject $scenarios } else { '[]' }
  [System.IO.File]::WriteAllText((Join-Path $gifDir 'scenarios.json'), $scenarioJson, (New-Object System.Text.UTF8Encoding $false))

  & tar.exe -czf $archive -C $stage .
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar arquivo tar.gz' }

  Write-Host "Enviando para $target`:$remoteDir ..."
  & ssh.exe -o BatchMode=yes -p $port $target "mkdir -p '$remoteDir'"
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao conectar/criar diretorio no servidor' }

  & scp.exe -o BatchMode=yes -P $port $archive "${target}:$remoteArchive"
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao enviar o pacote' }

  & ssh.exe -o BatchMode=yes -p $port $target "tar -xzf '$remoteArchive' -C '$remoteDir' && rm -f '$remoteArchive'"
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao extrair o pacote no servidor' }

  # Reinicia o Node: sem isso o servidor segue com o código antigo.
  & ssh.exe -o BatchMode=yes -p $port $target "systemctl restart veloff.service"
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao reiniciar o veloff.service' }

  Write-Host "Deploy concluido em $remoteDir"
} finally {
  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
}
