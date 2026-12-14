const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const MAX_INPUT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Compresses an image file in the browser using HTML Canvas.
 * Returns a lightweight data URL (JPEG ~25-45KB).
 */
export function compressImage(
  file: File,
  maxSize = 360,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      reject(new Error("Hanya gambar berformat JPG, PNG, atau WebP yang diperbolehkan"));
      return;
    }
    if (file.size > MAX_INPUT_IMAGE_BYTES) {
      reject(new Error("Ukuran file gambar maksimal 10 MB"));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Peramban tidak mendukung pemrosesan gambar"));
          return;
        }
        // Isi latar putih agar gambar PNG/WebP transparan tidak berubah menjadi latar hitam saat dikonversi ke JPEG
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Gagal membaca file gambar"));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Gagal memuat file gambar"));
    reader.readAsDataURL(file);
  });
}

