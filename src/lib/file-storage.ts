import os from "os";
import path from "path";
import { createReadStream } from "fs";
import { mkdir, stat, writeFile, unlink } from "fs/promises";
import { Readable } from "stream";
import { put, get, del } from "@vercel/blob";

export const MAX_PRIVATE_UPLOAD_BYTES = Math.floor(4.5 * 1024 * 1024); // 4,5 MB
export const MAX_LMS_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (aman di bawah batas 4,5 MB HTTP body Vercel Serverless)
export const MAX_MADING_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB

export const MADING_IMAGE_MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export const LMS_ALLOWED_MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

export function getMimeTypeForFileName(fileName: string): string {
  const ext = path.extname(String(fileName || "")).toLowerCase();
  return (
    LMS_ALLOWED_MIME_BY_EXT[ext] ||
    MADING_IMAGE_MIME_BY_EXT[ext] ||
    "application/octet-stream"
  );
}

export function isInlinePreviewableMime(contentType: string): boolean {
  const clean = String(contentType || "").toLowerCase().split(";")[0].trim();
  return (
    clean === "application/pdf" ||
    clean === "image/jpeg" ||
    clean === "image/png" ||
    clean === "image/webp"
  );
}

export function isMadingImageMime(contentType: string): boolean {
  const clean = String(contentType || "").toLowerCase().split(";")[0].trim();
  return (
    clean === "image/jpeg" ||
    clean === "image/png" ||
    clean === "image/webp"
  );
}

export type StorageModuleName = "library" | "lms" | "mading";

export interface StoredFileResult {
  pathname: string;
  url: string;
  storageProvider: "BLOB_PRIVATE" | "LOCAL";
  fileName: string;
  size: number;
}

const IS_SERVERLESS_RO_FS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

const LOCAL_UPLOAD_ROOT = IS_SERVERLESS_RO_FS
  ? path.resolve(/*turbopackIgnore: true*/ os.tmpdir(), "simesa-private-uploads")
  : path.resolve(/*turbopackIgnore: true*/ process.cwd(), ".data", "private-uploads");

const LEGACY_PUBLIC_UPLOAD_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  "public",
  "uploads"
);

const BUNDLED_LIBRARY_EBOOKS_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  "src",
  "data",
  "library-ebooks"
);

const BUNDLED_LMS_SAMPLES_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  "src",
  "data",
  "lms-samples"
);

const BUNDLED_MADING_SAMPLES_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  "src",
  "data",
  "mading-samples"
);

/**
 * Membersihkan nama berkas agar aman dari karakter ilegal dan path traversal.
 */
export function sanitizeFileName(rawName: string): string {
  const base = path.basename(String(rawName || "dokumen.pdf").trim());
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  return cleaned.slice(0, 120) || `dokumen-${Date.now()}.pdf`;
}

/**
 * Memastikan jalur relatif berkas berada di dalam folder modul yang sah tanpa traversal.
 */
export function assertSafeRelativePathname(rawPathname: string): string {
  const normalized = String(rawPathname || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("\0") ||
    !/^(library|lms|mading)\/[a-zA-Z0-9._/-]+$/.test(normalized)
  ) {
    throw new Error("Jalur berkas tidak valid");
  }
  return normalized;
}

/**
 * Memvalidasi unggahan berkas PDF (ukuran maks 4,5 MB, ekstensi, MIME, dan magic bytes %PDF-).
 */
export async function validatePdfUpload(
  file: File,
  maxBytes: number = MAX_PRIVATE_UPLOAD_BYTES
): Promise<{ buffer: Buffer; sanitizedName: string }> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Berkas PDF tidak ditemukan");
  }
  if (file.size <= 0) {
    throw new Error("Berkas PDF kosong");
  }
  if (file.size > maxBytes) {
    throw new Error("Ukuran berkas PDF maksimal 4,5 MB");
  }

  const sanitizedName = sanitizeFileName(file.name);
  const lowerName = sanitizedName.toLowerCase();
  if (!lowerName.endsWith(".pdf")) {
    throw new Error("Hanya berkas berformat PDF (.pdf) yang diperbolehkan");
  }

  if (file.type && file.type !== "application/pdf" && file.type !== "application/octet-stream") {
    throw new Error("Tipe berkas harus berupa dokumen PDF");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Isi berkas bukan dokumen PDF yang sah");
  }

  return {
    buffer,
    sanitizedName: lowerName.endsWith(".pdf") ? sanitizedName : `${sanitizedName}.pdf`,
  };
}

function hasValidMagicBytesForExt(ext: string, buffer: Buffer): boolean {
  if (ext === ".pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (ext === ".docx" || ext === ".pptx" || ext === ".xlsx") {
    // ZIP archive signature (PK\x03\x04, PK\x05\x06, atau PK\x07\x08)
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
        (buffer[2] === 0x05 && buffer[3] === 0x06) ||
        (buffer[2] === 0x07 && buffer[3] === 0x08))
    );
  }
  if (ext === ".doc" || ext === ".ppt" || ext === ".xls") {
    // OLE2 Compound Binary File signature (D0 CF 11 E0 A1 B1 1A E1)
    return (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    );
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }
  if (ext === ".png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (ext === ".webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

/**
 * Memvalidasi unggahan gambar sampul Mading (JPG, PNG, WebP; maks 2 MB;
 * pemeriksaan ekstensi, MIME klien, dan magic bytes isi gambar).
 */
export async function validateMadingImageUpload(
  file: File,
  maxBytes: number = MAX_MADING_IMAGE_BYTES
): Promise<{
  buffer: Buffer;
  sanitizedName: string;
  contentType: string;
  extension: string;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Berkas gambar sampul tidak ditemukan");
  }
  if (file.size <= 0) {
    throw new Error("Berkas gambar sampul tidak boleh kosong");
  }
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    throw new Error(`Ukuran gambar sampul maksimal ${maxMb} MB`);
  }

  const sanitizedName = sanitizeFileName(file.name);
  const ext = path.extname(sanitizedName).toLowerCase();
  const expectedMime = MADING_IMAGE_MIME_BY_EXT[ext];
  if (!expectedMime) {
    throw new Error("Format gambar sampul harus JPG, PNG, atau WebP");
  }

  const allowedClientMimes = new Set([
    "",
    "application/octet-stream",
    expectedMime,
    ...(ext === ".jpg" || ext === ".jpeg" ? ["image/jpg", "image/pjpeg"] : []),
  ]);
  const clientMime = String(file.type || "").toLowerCase().trim();
  if (!allowedClientMimes.has(clientMime)) {
    throw new Error("Tipe gambar tidak sesuai dengan ekstensi berkas");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!hasValidMagicBytesForExt(ext, buffer)) {
    throw new Error("Isi berkas bukan gambar JPG, PNG, atau WebP yang sah");
  }

  return {
    buffer,
    sanitizedName,
    contentType: expectedMime,
    extension: ext,
  };
}

/**
 * Memvalidasi unggahan berkas LMS (PDF, Office, JPG, PNG; maksimal 4 MB;
 * pemeriksaan ekstensi, MIME, dan magic bytes isi berkas).
 */
export async function validateLmsUpload(
  file: File,
  maxBytes: number = MAX_LMS_UPLOAD_BYTES
): Promise<{
  buffer: Buffer;
  sanitizedName: string;
  contentType: string;
  extension: string;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Berkas lampiran tidak ditemukan");
  }
  if (file.size <= 0) {
    throw new Error("Berkas lampiran tidak boleh kosong");
  }
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    throw new Error(`Ukuran berkas maksimal ${maxMb} MB`);
  }

  const sanitizedName = sanitizeFileName(file.name);
  const ext = path.extname(sanitizedName).toLowerCase();
  const expectedMime = LMS_ALLOWED_MIME_BY_EXT[ext];
  if (!expectedMime) {
    throw new Error(
      "Format berkas tidak didukung. Gunakan PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPG, atau PNG"
    );
  }

  const allowedClientMimes = new Set([
    "",
    "application/octet-stream",
    expectedMime,
    ...(ext === ".jpg" || ext === ".jpeg" ? ["image/jpg", "image/pjpeg"] : []),
    ...(ext === ".docx" || ext === ".pptx" || ext === ".xlsx"
      ? ["application/zip", "application/x-zip-compressed"]
      : []),
  ]);
  const clientMime = String(file.type || "").toLowerCase().trim();
  if (!allowedClientMimes.has(clientMime)) {
    throw new Error("Tipe berkas tidak sesuai dengan ekstensi yang dipilih");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!hasValidMagicBytesForExt(ext, buffer)) {
    throw new Error(
      "Isi berkas tidak valid atau tidak sesuai dengan format dokumen yang diizinkan"
    );
  }

  return {
    buffer,
    sanitizedName,
    contentType: expectedMime,
    extension: ext,
  };
}

function hasVercelBlobToken(): boolean {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN &&
      process.env.BLOB_READ_WRITE_TOKEN.trim() !== ""
  );
}

/**
 * Menyimpan berkas privat ke Vercel Blob Private Store jika token tersedia,
 * atau otomatis fallback ke folder privat lokal `.data/private-uploads/` di luar `public/` saat offline.
 */
export async function storePrivateFile(params: {
  module: StorageModuleName;
  fileName: string;
  buffer: Buffer;
  contentType: string;
  apiBasePath?: string;
  subFolder?: string;
}): Promise<StoredFileResult> {
  const safeName = sanitizeFileName(params.fileName);
  const uniquePrefix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const cleanSubFolder = params.subFolder
    ? String(params.subFolder)
        .replace(/[^a-zA-Z0-9_-]+/g, "")
        .slice(0, 64)
    : "";
  const relativePathname = assertSafeRelativePathname(
    cleanSubFolder
      ? `${params.module}/${cleanSubFolder}/${uniquePrefix}-${safeName}`
      : `${params.module}/${uniquePrefix}-${safeName}`
  );
  const apiBase = params.apiBasePath || `/api/${params.module}/files`;

  if (hasVercelBlobToken()) {
    const result = await put(relativePathname, params.buffer, {
      access: "private",
      contentType: params.contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return {
      pathname: result.pathname,
      url: `${apiBase}/${result.pathname}`,
      storageProvider: "BLOB_PRIVATE",
      fileName: safeName,
      size: params.buffer.length,
    };
  }

  const targetPath = path.resolve(/*turbopackIgnore: true*/ LOCAL_UPLOAD_ROOT, relativePathname);
  if (!targetPath.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    throw new Error("Lokasi penyimpanan lokal tidak valid");
  }
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, params.buffer);

  return {
    pathname: relativePathname,
    url: `${apiBase}/${relativePathname}`,
    storageProvider: "LOCAL",
    fileName: safeName,
    size: params.buffer.length,
  };
}

/**
 * Membaca stream berkas privat dari Vercel Blob, direktori unggahan lokal,
 * atau koleksi PDF resmi bawaan sekolah (`src/data/library-ebooks/`) secara streaming.
 */
export async function readPrivateFile(rawPathname: string): Promise<{
  stream: ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>;
  contentType: string;
  fileName: string;
  contentLength?: number;
} | null> {
  const safePathname = assertSafeRelativePathname(rawPathname);
  const fileName = path.basename(safePathname);

  if (hasVercelBlobToken()) {
    try {
      const blobRes = await get(safePathname, { access: "private" });
      if (blobRes && blobRes.statusCode === 200 && blobRes.stream) {
        return {
          stream: blobRes.stream,
          contentType:
            blobRes.blob.contentType || getMimeTypeForFileName(fileName),
          fileName,
          contentLength:
            typeof blobRes.blob.size === "number" && blobRes.blob.size > 0
              ? blobRes.blob.size
              : undefined,
        };
      }
    } catch {
      // Lanjutkan ke pengecekan fallback lokal & koleksi bawaan apabila berkas tidak ada di Blob
    }
  }

  const candidatePaths: Array<{ root: string; fullPath: string }> = [];
  const writableRoots = IS_SERVERLESS_RO_FS
    ? [LOCAL_UPLOAD_ROOT]
    : [LOCAL_UPLOAD_ROOT, LEGACY_PUBLIC_UPLOAD_ROOT];

  for (const root of writableRoots) {
    candidatePaths.push({
      root,
      fullPath: path.resolve(/*turbopackIgnore: true*/ root, safePathname),
    });
  }

  // Fallback read-only koleksi PDF asli bawaan sekolah di src/data/library-ebooks/
  if (safePathname.startsWith("library/") && !safePathname.slice("library/".length).includes("/")) {
    candidatePaths.push({
      root: BUNDLED_LIBRARY_EBOOKS_ROOT,
      fullPath: path.resolve(/*turbopackIgnore: true*/ BUNDLED_LIBRARY_EBOOKS_ROOT, fileName),
    });
  }

  // Fallback read-only berkas sampel LMS bawaan di src/data/lms-samples/
  if (
    safePathname.startsWith("lms/samples/") &&
    !safePathname.slice("lms/samples/".length).includes("/")
  ) {
    candidatePaths.push({
      root: BUNDLED_LMS_SAMPLES_ROOT,
      fullPath: path.resolve(/*turbopackIgnore: true*/ BUNDLED_LMS_SAMPLES_ROOT, fileName),
    });
  }

  // Fallback read-only gambar sampul Mading bawaan di src/data/mading-samples/
  if (
    safePathname.startsWith("mading/samples/") &&
    !safePathname.slice("mading/samples/".length).includes("/")
  ) {
    candidatePaths.push({
      root: BUNDLED_MADING_SAMPLES_ROOT,
      fullPath: path.resolve(/*turbopackIgnore: true*/ BUNDLED_MADING_SAMPLES_ROOT, fileName),
    });
  }

  for (const { root, fullPath } of candidatePaths) {
    if (!fullPath.startsWith(root + path.sep)) {
      throw new Error("Jalur berkas lokal tidak diizinkan");
    }
    try {
      const fileStat = await stat(fullPath);
      if (!fileStat.isFile()) continue;
      const nodeStream = createReadStream(fullPath);
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
      return {
        stream: webStream,
        contentType: getMimeTypeForFileName(fileName),
        fileName,
        contentLength: fileStat.size,
      };
    } catch {
      // Coba direktori berikutnya
    }
  }
  return null;
}

export async function removeLocalPrivateFileIfExists(
  rawUrlOrPathname?: string | null
): Promise<void> {
  if (!rawUrlOrPathname) return;
  const cleaned = rawUrlOrPathname
    .replace(/^\/api\/(library|lms|mading)\/files\//, "")
    .trim();
  try {
    const safePathname = assertSafeRelativePathname(cleaned);
    const roots = IS_SERVERLESS_RO_FS
      ? [LOCAL_UPLOAD_ROOT]
      : [LOCAL_UPLOAD_ROOT, LEGACY_PUBLIC_UPLOAD_ROOT];
    for (const root of roots) {
      const targetPath = path.resolve(/*turbopackIgnore: true*/ root, safePathname);
      if (targetPath.startsWith(root + path.sep)) {
        await unlink(targetPath).catch(() => {});
      }
    }
  } catch {
    // Abaikan jika bukan berkas lokal
  }
}

/**
 * Menghapus berkas privat dari Vercel Blob Private Store maupun direktori lokal.
 */
export async function removePrivateFileIfExists(
  rawUrlOrPathname?: string | null,
  storageProvider?: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null
): Promise<void> {
  if (!rawUrlOrPathname || storageProvider === "EXTERNAL") return;
  const cleaned = rawUrlOrPathname
    .replace(/^\/api\/(library|lms|mading)\/files\//, "")
    .trim();
  let safePathname: string;
  try {
    safePathname = assertSafeRelativePathname(cleaned);
  } catch {
    return;
  }

  if (
    hasVercelBlobToken() &&
    (storageProvider === "BLOB_PRIVATE" || !storageProvider)
  ) {
    await del(safePathname).catch(() => {});
  }
  await removeLocalPrivateFileIfExists(safePathname);
}
