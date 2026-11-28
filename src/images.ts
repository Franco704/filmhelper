// Achica una foto en el dispositivo antes de guardarla: viaja dentro del registro y funciona sin conexión.
// shortcut: las fotos van como data URL en la base (≈100 KB cada una); si el proyecto pasa de unos miles, moverlas a Supabase Storage.
export async function photoToDataUrl(file: Blob, max = 1024, quality = 0.75): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) })
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvas.toDataURL('image/jpeg', quality)
}
