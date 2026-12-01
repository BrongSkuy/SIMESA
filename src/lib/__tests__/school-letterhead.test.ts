import { describe, it, expect } from "vitest";
import {
  SCHOOL_IDENTITY,
  escapeLetterHtml,
  formatLetterDateIndonesia,
  buildOfficialLetterheadHtml,
} from "../school-letterhead";

describe("school-letterhead helpers", () => {
  it("exposes official SMK Penerbangan Dirghantara identity and officials", () => {
    expect(SCHOOL_IDENTITY.yayasan).toBe("YAYASAN DIRGANTARA");
    expect(SCHOOL_IDENTITY.namaSekolah).toBe("SMK PENERBANGAN DIRGHANTARA");
    expect(SCHOOL_IDENTITY.nss).toBe("402280306003");
    expect(SCHOOL_IDENTITY.npsn).toBe("20607840");
    expect(SCHOOL_IDENTITY.logoYayasanPath).toBe("/logo-yayasan.png");
    expect(SCHOOL_IDENTITY.logoPath).toBe("/logo.png");
    expect(SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama).toBe("Eva Sulastri, ST.,M.Pd");
    expect(SCHOOL_IDENTITY.pejabat.wksKesiswaan.nama).toBe("Muhammad Cholil, S.Pd");
  });

  it("escapes HTML special characters safely to prevent print-window injection", () => {
    expect(escapeLetterHtml('<script>alert("xss")</script> & \'test\'')).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;"
    );
    expect(escapeLetterHtml(null)).toBe("");
    expect(escapeLetterHtml(undefined)).toBe("");
  });

  it("formats ISO dates to Indonesian long date without slash", () => {
    expect(formatLetterDateIndonesia("2026-12-01")).toBe("1 Desember 2026");
    expect(formatLetterDateIndonesia("2026-02-15")).toBe("15 Februari 2026");
    expect(formatLetterDateIndonesia("")).toBe("");
  });

  it("renders official letterhead HTML with dual logos, NSS, NPSN, blue email, and thick-thin rule", () => {
    const html = buildOfficialLetterheadHtml();
    expect(html).toContain('src="/logo-yayasan.png"');
    expect(html).toContain('src="/logo.png"');
    expect(html).toContain("YAYASAN DIRGANTARA");
    expect(html).toContain("SMK PENERBANGAN DIRGHANTARA");
    expect(html).toContain("402280306003");
    expect(html).toContain("20607840");
    expect(html).toContain('class="kop-email">smkpdirghantara2005@gmail.com</span>');
    expect(html).toContain("( 021 ) 5985778");
    expect(html).toContain('class="kop-rule"');
  });
});
