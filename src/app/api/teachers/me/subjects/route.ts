import { NextResponse } from "next/server";
import { db } from "@/db";
import { classes, teachers, subjects as mapelSubjects } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getPortalForRole } from "@/lib/rbac";
import { getHomeroomClassesForUser, getRequestAuth } from "@/lib/rbac-server";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const portal = getPortalForRole(authCtx.primaryRole);
  if (portal !== "/guru" && portal !== "/admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isGuruPiket = authCtx.allRoles.includes("GURU_PIKET");
  const isFullClassScope =
    authCtx.access.isAdmin ||
    authCtx.access.isExecutiveReadOnly ||
    isGuruPiket;

  const [[teacherProfile], waliClasses, allClassesRows] = await Promise.all([
    db
      .select()
      .from(teachers)
      .where(eq(teachers.userId, authCtx.userId))
      .limit(1),
    getHomeroomClassesForUser(authCtx.userId),
    isFullClassScope
      ? db.select({ namaKelas: classes.namaKelas }).from(classes).all()
      : Promise.resolve<Array<{ namaKelas: string }>>([]),
  ]);

  if (!teacherProfile && waliClasses.length === 0 && !isFullClassScope) {
    return NextResponse.json(
      { error: "Teacher profile not found" },
      { status: 404 }
    );
  }

  // Get explicitly assigned curriculum subjects and classes (deduplicated by namaMapel)
  const mySubjects = teacherProfile
    ? await db
        .select({
          namaMapel: mapelSubjects.namaMapel,
          kelas: mapelSubjects.kelasDiampu,
        })
        .from(mapelSubjects)
        .where(eq(mapelSubjects.teacherId, teacherProfile.id))
        .all()
    : [];

  const subjectClassMap = new Map<string, Set<string>>();
  const assignedClasses = new Set<string>();

  for (const s of mySubjects) {
    if (!s.namaMapel || s.namaMapel === "Umum") continue;

    let classSet = subjectClassMap.get(s.namaMapel);
    if (!classSet) {
      classSet = new Set<string>();
      subjectClassMap.set(s.namaMapel, classSet);
    }

    if (s.kelas) {
      s.kelas.split(",").forEach((k) => {
        const trimmed = k.trim();
        if (trimmed) {
          classSet!.add(trimmed);
          assignedClasses.add(trimmed);
        }
      });
    }
  }

  const teachingClasses = Array.from(assignedClasses);
  const allSchoolClassNames = allClassesRows.map((c) => c.namaKelas);

  // Kelas yang boleh diakses di Absensi & Rekap:
  // - Guru Piket / Admin / Kepsek: seluruh kelas sekolah (untuk Absen Pagi "Umum" + mapel yg diampu)
  // - Wali Kelas / Guru: gabungan kelas perwalian + kelas mengajar
  const attendanceClasses = isFullClassScope
    ? Array.from(
        new Set([...allSchoolClassNames, ...waliClasses, ...teachingClasses])
      )
    : Array.from(new Set([...waliClasses, ...teachingClasses]));

  const subjects = Array.from(subjectClassMap.entries()).map(
    ([namaMapel, kelasSet]) => ({
      namaMapel,
      kelas: Array.from(kelasSet),
    })
  );

  return NextResponse.json({
    waliClasses,
    isWaliKelas: waliClasses.length > 0,
    isGuruPiket,
    canTakeHomeroomAttendanceAllClasses: isFullClassScope,
    classes: attendanceClasses,
    attendanceClasses,
    teachingClasses,
    subjects,
  });
}
