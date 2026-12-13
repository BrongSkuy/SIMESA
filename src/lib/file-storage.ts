import os from "os";
import path from "path";
import { createReadStream } from "fs";
import { mkdir, stat, writeFile, unlink } from "fs/promises";
import { Readable } from "stream";
import { put, get, del } from "@vercel/blob";

export const MAX_PRIVATE_UPLOAD_BYTES = Math.floor(4.5 * 1024 * 1024); // 4,5 MB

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

/**
 * Membersihkan nama berkas agar aman dari karakter ilegal dan path traversal.
 */
export function sanitizeFileName(rawName: string): string {
  const base = path.basename(String(rawName || "dokumen.pdf").trim());
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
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
}): Promise<StoredFileResult> {
  const safeName = sanitizeFileName(params.fileName);
  const uniquePrefix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const relativePathname = assertSafeRelativePathname(
    `${params.module}/${uniquePrefix}-${safeName}`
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
          contentType: blobRes.blob.contentType || "application/pdf",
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
        contentType: "application/pdf",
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
