# Crea build/icon.png y build/icon.ico: solo la orbita del logo (sin las letras), blanca sobre el rojo de la marca.
param([string]$Color = "#dc2626")
Add-Type -AssemblyName System.Drawing
$desktop = Split-Path $PSScriptRoot -Parent
$logo = [System.Drawing.Image]::FromFile((Join-Path $desktop "..\public\orbix-logo.png"))
# Se borra la letra "O" (queda debajo de la punta de la flecha) y se recorta solo la orbita.
$logo = New-Object System.Drawing.Bitmap($logo)
$borrador = [System.Drawing.Graphics]::FromImage($logo)
$borrador.CompositingMode = 'SourceCopy'
$borrador.FillRectangle([System.Drawing.Brushes]::Transparent, 296, 82, $logo.Width - 296, 110)
$borrador.Dispose()
$orbita = New-Object System.Drawing.Rectangle(8, 8, 304, 237)

function New-IconPng([int]$size) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml($Color))
  $width = [int]($size * $(if ($size -le 48) { 0.96 } else { 0.88 }))
  $height = [int]($width * $orbita.Height / $orbita.Width)
  $g.PixelOffsetMode = 'HighQuality'
  $destino = New-Object System.Drawing.Rectangle([int](($size - $width) / 2), [int](($size - $height) / 2), $width, $height)
  $g.DrawImage($logo, $destino, $orbita, [System.Drawing.GraphicsUnit]::Pixel)
  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bitmap.Dispose()
  return ,$stream.ToArray()
}

[System.IO.File]::WriteAllBytes((Join-Path $desktop "build\icon.png"), (New-IconPng 512))

$sizes = 16, 20, 24, 32, 40, 48, 64, 96, 128, 256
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
