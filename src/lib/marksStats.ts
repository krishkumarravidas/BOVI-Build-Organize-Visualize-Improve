/** Numbers behind the marks charts. */
import { subjectMarks } from './collegeStats';
import type { CollegeState, MarkEntry, Subject } from './college';

export type FinalStatus = 'none' | 'covered' | 'ok' | 'hard' | 'impossible';

export interface SubjectMarkRow {
  subject: Subject;
  percent: number | null;
  scored: number;
  outOf: number;
  entries: number;
  neededInFinal: number | null;
  /** Needed final marks as % of the final paper. */
  neededPct: number | null;
  status: FinalStatus;
}

/** "hard" when the final needs more than this share of the paper. */
export const HARD_FINAL_PCT = 80;

export function marksBySubject(college: CollegeState): SubjectMarkRow[] {
  const g = college.grade;
  return college.subjects.map((subject) => {
    const entries = college.marks.filter((m) => m.subjectId === subject.id);
    const m = subjectMarks(entries, g);
    const neededPct = m.neededInFinal === null ? null : (m.neededInFinal / g.finalMax) * 100;
    const status: FinalStatus =
      m.neededInFinal === null ? 'none' : m.neededInFinal === 0 ? 'covered' : m.neededInFinal > g.finalMax ? 'impossible' : neededPct! > HARD_FINAL_PCT ? 'hard' : 'ok';
    return { subject, percent: m.percent, scored: m.scored, outOf: m.outOf, entries: entries.length, neededInFinal: m.neededInFinal, neededPct, status };
  });
}

/** Internal % over every mark (weighted by marks), best and weakest subject. */
export function marksOverview(rows: readonly SubjectMarkRow[]) {
  const withMarks = rows.filter((r) => r.percent !== null);
  const scored = withMarks.reduce((a, r) => a + r.scored, 0);
  const outOf = withMarks.reduce((a, r) => a + r.outOf, 0);
  const sorted = [...withMarks].sort((a, b) => b.percent! - a.percent!);
  return {
    percent: outOf ? (scored / outOf) * 100 : null,
    best: sorted[0] ?? null,
    weakest: sorted.length > 1 ? sorted[sorted.length - 1] : null,
    subjectsWithMarks: withMarks.length,
    atRisk: rows.filter((r) => r.status === 'hard' || r.status === 'impossible').length,
  };
}

/** Average % per assessment label ("IA1", "IA 1" and "ia1" count as one), in the order first seen. */
export function marksByAssessment(marks: readonly MarkEntry[]): { label: string; percent: number; count: number }[] {
  const groups = new Map<string, { label: string; scored: number; outOf: number; count: number }>();
  for (const m of marks) {
    const key = m.label.replace(/\s+/g, '').toLowerCase();
    if (!key || m.outOf <= 0) continue;
    const g = groups.get(key) ?? { label: m.label.trim(), scored: 0, outOf: 0, count: 0 };
    // Each entry counts equally, whatever it's out of.
    g.scored += m.scored / m.outOf;
    g.outOf += 1;
    g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ label: g.label, percent: (g.scored / g.outOf) * 100, count: g.count }));
}

/** Overall internal % per semester that has marks, oldest first, current last. */
export function marksBySemester(college: CollegeState): { name: string; percent: number; current: boolean }[] {
  const pct = (marks: readonly MarkEntry[]) => {
    const outOf = marks.reduce((a, m) => a + m.outOf, 0);
    return outOf ? (marks.reduce((a, m) => a + m.scored, 0) / outOf) * 100 : null;
  };
  const out: { name: string; percent: number; current: boolean }[] = [];
  for (const s of [...(college.pastSemesters ?? [])].reverse()) {
    const p = pct(s.data.marks);
    if (p !== null) out.push({ name: s.name, percent: p, current: false });
  }
  const cur = pct(college.marks);
  if (cur !== null) out.push({ name: college.semester?.name ?? 'This semester', percent: cur, current: true });
  return out;
}
