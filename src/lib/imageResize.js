// Verkleinert ein Foto im Browser, bevor es hochgeladen wird:
// quadratischer Ausschnitt aus der Bildmitte, höchstens 512 x 512 Pixel, als JPEG.
// So bleibt der kostenlose Speicher (1 GB) lange ausreichend.
export async function resizeImage(file, size = 512, quality = 0.85) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Dieses Bildformat wird nicht unterstützt. Bitte JPG, PNG oder WebP verwenden.')
  }

  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2
  const target = Math.min(size, side)

  const canvas = document.createElement('canvas')
  canvas.width = target
  canvas.height = target
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, target, target)
  if (bitmap.close) bitmap.close()

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Das Bild konnte nicht verarbeitet werden.'))),
      'image/jpeg',
      quality
    )
  })
}
