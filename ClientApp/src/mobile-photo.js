export const PHOTO_ACCEPT = ".jpg,.jpeg,.jfif,.jpe,.png,.webp,.avif,.heic,.heif,.bmp,.gif,image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/heic-sequence,image/heif-sequence,image/bmp,image/gif";
export const MAX_PHOTO_BYTES = 40 * 1024 * 1024;
const extensions = /\.(jpe?g|jfif|jpe|png|webp|avif|heic|heif|bmp|gif)$/i;
export const supportedPhotoMime = type => /^image\/(jpeg|jpg|pjpeg|png|x-png|webp|avif|heic|heif|heic-sequence|heif-sequence|bmp|x-ms-bmp|gif)$/i.test(type || "");
export const isSupportedPhoto = file => !!file && (supportedPhotoMime(file.type) || extensions.test(file.name || ""));
const normalized = new WeakSet();

export function photoKind(bytes) {
  const ascii = (start, length) => String.fromCharCode(...bytes.slice(start, start + length));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (bytes[0] === 137 && ascii(1, 7) === "PNG\r\n\x1a\n") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "webp";
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return "gif";
  if (ascii(0, 2) === "BM") return "bmp";
  if (ascii(4, 4) === "ftyp") {
    const brands = [ascii(8, 4)];
    for (let i = 16; i + 4 <= Math.min(bytes.length, 256); i += 4) brands.push(ascii(i, 4));
    if (brands.some(brand => ["avif", "avis"].includes(brand))) return "avif";
    if (brands.some(brand => ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].includes(brand))) return "heif";
  }
  return null;
}

export function normalizedSize(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width * height > 80_000_000)
    throw new Error("La foto es demasiado grande o está dañada. Usa el tamaño normal de la cámara.");
  const scale = Math.min(1, 2000 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decodePhoto(file) {
  if (typeof createImageBitmap === "function") try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "default" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch { /* Some mobile browsers only decode these files through an image element. */ }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("La foto tardó demasiado en abrirse.")), 30000);
      image.onload = () => { clearTimeout(timer); resolve(); };
      image.onerror = () => { clearTimeout(timer); reject(new Error("El navegador no pudo abrir esta foto.")); };
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => { image.src = ""; URL.revokeObjectURL(url); } };
  } catch (error) { image.src = ""; URL.revokeObjectURL(url); throw error; }
}

async function convertHeif(file) {
  const { heicTo } = await import("heic-to/csp");
  let timer;
  try {
    return await Promise.race([
      heicTo({ blob: file, type: "image/png" }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("La conversión HEIC tardó demasiado.")), 60000); }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function normalizeMobilePhoto(file) {
  if (normalized.has(file)) return file;
  if (!file.size || file.size > MAX_PHOTO_BYTES) throw new Error("La foto debe ocupar entre 1 byte y 40 MB.");
  const kind = photoKind(new Uint8Array(await file.slice(0, 256).arrayBuffer()));
  if (!kind) throw new Error("Formato de imagen no reconocido. Usa JPG, PNG, HEIC/HEIF, WebP o AVIF.");
  let decoded;
  try { decoded = await decodePhoto(file); }
  catch {
    if (kind !== "heif") throw new Error("No se pudo abrir la foto. Puede estar dañada o usar una variante no compatible.");
    try { decoded = await decodePhoto(await convertHeif(file)); }
    catch { throw new Error("No se pudo convertir esta foto HEIC/HEIF. Prueba exportarla como JPG desde la galería."); }
  }
  const canvas = document.createElement("canvas");
  try {
    const size = normalizedSize(decoded.width, decoded.height);
    canvas.width = size.width; canvas.height = size.height;
    const ctx = canvas.getContext("2d", { alpha: false, colorSpace: "srgb" });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size.width, size.height);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    // Rasterize orientation and color into an ordinary image, like a screenshot.
    const encode = (type, quality) => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("No se pudo preparar la foto.")), type, quality));
    let blob = await encode("image/png");
    if (blob.size > 7.5 * 1024 * 1024) blob = await encode("image/jpeg", .96);
    if (blob.size > 8 * 1024 * 1024) throw new Error("La imagen preparada es demasiado grande. Recorta el cuadro de scores.");
    const result = new File([blob], file.name || "Foto", { type: blob.type, lastModified: file.lastModified || Date.now() });
    normalized.add(result);
    return result;
  } finally { decoded.close(); canvas.width = canvas.height = 1; }
}
