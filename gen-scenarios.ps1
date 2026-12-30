# Cenários de fundo do velocímetro.
# Você coloca os GIFs em site/assets/gif/ (ex.: cenario5.gif). Este script:
#   1. converte cada GIF em WebP animado (site/assets/gif/<nome>.webp);
#   2. gera o thumb estático (site/assets/gif/thumbs/<nome>.webp);
#   3. move o GIF original para media-origem/ (fora do deploy);
#   4. grava site/assets/gif/scenarios.json com a lista dos WebP.
# Roda sozinho no deploy.ps1 e pode ser rodado à mão para ver no localhost.
param([string]$Root = $PSScriptRoot)

$ErrorActionPreference = 'Stop'
$gif = Join-Path $Root 'site\assets\gif'
$thumbs = Join-Path $gif 'thumbs'
$orig = Join-Path $Root 'media-origem'
New-Item -ItemType Directory -Force $gif, $thumbs, $orig | Out-Null

$ff = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
if (-not $ff) {
  $ff = 'C:\Users\Ferdinando Galera\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe'
}

foreach ($f in @(Get-ChildItem -LiteralPath $gif -Filter '*.gif' -File)) {
  $name = [IO.Path]::GetFileNameWithoutExtension($f.Name)
  $webp = Join-Path $gif "$name.webp"
  $thumb = Join-Path $thumbs "$name.webp"
  & $ff -y -v error -i $f.FullName -vf 'fps=15' -c:v libwebp -lossless 0 -q:v 45 -compression_level 6 -loop 0 -an $webp
  if ($LASTEXITCODE -ne 0) { throw "Falha ao converter $($f.Name)" }
  & $ff -y -v error -i $f.FullName -frames:v 1 -vf 'scale=240:-1' -c:v libwebp -q:v 70 $thumb
  if ($LASTEXITCODE -ne 0) { throw "Falha ao gerar thumb de $($f.Name)" }
  Move-Item -LiteralPath $f.FullName -Destination (Join-Path $orig $f.Name) -Force
  Write-Host "$($f.Name) -> $name.webp ($([int]((Get-Item $webp).Length / 1KB)) KB)"
}

$list = @(Get-ChildItem -LiteralPath $gif -Filter '*.webp' -File | Sort-Object Name | ForEach-Object { $_.Name })
$json = if ($list.Count -gt 0) { ConvertTo-Json -InputObject $list } else { '[]' }
[System.IO.File]::WriteAllText((Join-Path $gif 'scenarios.json'), $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host "Cenários: $($list.Count)"
