import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  assertActiveLibraryReader,
  getLibraryBookById,
} from "@/lib/library-server";
import { readPrivateFile, sanitizeFileName } from "@/lib/file-storage";
import { logActivity } from "@/lib/audit-server";
import { DEFAULT_SAMPLE_LIBRARY_BOOKS } from "@/lib/library";
import { buildSampleSchoolModulePdf } from "@/lib/sample-ebook-pdf";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Verifikasi real-time status aktif keanggotaan sekolah (akun lulus/keluar/banned langsung diblokir)
  const activeCheck = await assertActiveLibraryReader(authCtx.userId);
  if (!activeCheck.ok) {
    return NextResponse.json({ error: activeCheck.reason }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const isDownload = searchParams.get("download") === "1";

  if (isDownload && !authCtx.access.canDownloadLibraryEbook) {
    return NextResponse.json(
      {
        error:
          "Unduh berkas PDF E-Book hanya diizinkan untuk Superadmin, Admin, Staf Perpustakaan, dan Kepala Sekolah.",
      },
      { status: 403 }
    );
  }

  // Untuk role non-pengunduh (Siswa, Guru, Staf Sarpras), tolak buka tautan langsung di tab baru
  if (!authCtx.access.canDownloadLibraryEbook) {
    const fetchMode = request.headers.get("sec-fetch-mode")?.toLowerCase();
    const fetchDest = request.headers.get("sec-fetch-dest")?.toLowerCase();
    const readerHeader = request.headers.get("x-library-reader");
    if (
      fetchMode === "navigate" ||
      fetchDest === "document" ||
      readerHeader !== "1"
    ) {
      return NextResponse.json(
        {
          error:
            "E-Book sekolah hanya dapat dibaca melalui pembaca internal aplikasi SIMESA dan tidak dapat diunduh langsung.",
        },
        { status: 403 }
      );
    }
  }

  const { id } = await params;
  const book = await getLibraryBookById(id);
  const canSeeAllStatuses =
    authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;

  if (
    !book ||
    (!canSeeAllStatuses && book.status !== "Tersedia") ||
    book.jenisBuku === "Fisik" ||
    !book.ebookUrl ||
    !book.ebookUrl.startsWith("/api/library/files/library/")
  ) {
    return NextResponse.json(
      { error: "Berkas E-Book internal tidak tersedia untuk koleksi ini" },
      { status: 404 }
    );
  }

  const relativePath = book.ebookUrl.replace(/^\/api\/library\/files\//, "");

  try {
    let body: BodyInit | null = null;
    const found = await readPrivateFile(relativePath);
    if (found) {
      body = found.stream;
    } else {
      // Fallback in-memory untuk koleksi modul contoh bawaan pada serverless tanpa Blob token
      const sampleSpec = DEFAULT_SAMPLE_LIBRARY_BOOKS.find(
        (s) =>
          s.kodeBuku.toUpperCase() === book.kodeBuku.toUpperCase() &&
          s.sampleChapters &&
          s.sampleChapters.length > 0
      );
      if (sampleSpec && sampleSpec.sampleChapters) {
        const generated = buildSampleSchoolModulePdf({
          kodeBuku: sampleSpec.kodeBuku,
          judul: book.judul,
          penulis: book.penulis,
          penerbit: book.penerbit || sampleSpec.penerbit,
          tahunTerbit: book.tahunTerbit || sampleSpec.tahunTerbit,
          kategori: book.kategori,
          deskripsi: book.deskripsi || sampleSpec.deskripsi,
          chapters: sampleSpec.sampleChapters,
        });
        body = new Uint8Array(generated);
      }
    }

    if (!body) {
      return NextResponse.json(
        { error: "Berkas E-Book tidak ditemukan di penyimpanan sekolah" },
        { status: 404 }
      );
    }

    const downloadFileName = sanitizeFileName(
      book.ebookFileName || `${book.kodeBuku}-${book.judul}.pdf`
    );
    const safePdfName = downloadFileName.toLowerCase().endsWith(".pdf")
      ? downloadFileName
      : `${downloadFileName}.pdf`;

    if (isDownload) {
      await logActivity({
        userId: authCtx.userId,
        userName: authCtx.session.user.name || "Pengguna",
        userRole: authCtx.primaryRole.toLowerCase(),
        action: "EXPORT",
        module: "PERPUSTAKAAN",
        targetId: book.id,
        targetName: `${book.kodeBuku} · ${book.judul}`,
        description: `Mengunduh berkas PDF E-Book "${book.judul}" (${book.kodeBuku})`,
        details: { kodeBuku: book.kodeBuku, fileName: safePdfName },
        ipAddress: getRequestIp(authCtx.reqHeaders),
      });
    }

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": isDownload
          ? `attachment; filename="${safePdfName}"`
          : "inline",
        "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat berkas E-Book";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
