# Crea build/icon.png y build/icon.ico: el logo blanco de ORBIX sobre el rojo de la marca.
param([string]$Color = "#dc2626")
Add-Type -AssemblyName System.Drawing
$desktop = Split-Path $PSScriptRoot -Parent
$logo = [System.Drawing.Image]::FromFile((Join-Path $desktop "..\public\orbix-logo.png"))

function New-IconPng([int]$size) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml($Color))
  $width = [int]($size * 0.9)
  $height = [int]($width * $logo.Height / $logo.Width)
  $g.DrawImage($logo, [int](($size - $width) / 2), [int](($size - $height) / 2), $width, $height)
  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bitmap.Dispose()
  return ,$stream.ToArray()
}

[System.IO.File]::WriteAllBytes((Join-Path $desktop "build\icon.png"), (New-IconPng 512))

$sizes = 16, 32, 48, 64, 128, 256
$images = foreach ($size in $sizes) { ,(New-IconPng $size) }
$ico = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($ico)
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dim = [byte]($sizes[$i] % 256)
  $writer.Write($dim); $writer.Write($dim); $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32)
  $writer.Write([uint32]$images[$i].Length); $writer.Write([uint32]$offset)
  $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write([byte[]]$image) }
[System.IO.File]::WriteAllBytes((Join-Path $desktop "build\icon.ico"), $ico.ToArray())
$logo.Dispose()
