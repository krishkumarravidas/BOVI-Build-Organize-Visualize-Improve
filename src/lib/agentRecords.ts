/**
 * College records Claude can update through the connector: official attendance from the college
 * portal, internal-assessment marks, and IPCC calculator marks. Like the other connector changes
 * they wait in the queue and the app applies them on sync, checking them against its own data.
 */
import { parsePortal, matchSubject as matchPortalSubject, applyImport } from './attendanceImport';
import type { CollegeState, MarkEntry, Subject } from './college';
import { IPCC_MAX, emptyIpcc, type IpccMarks } from './ipcc';

export type RecordItem =
  | { id: string; kind: 'attendance'; portal: unknown }
  | { id: string; kind: 'mark'; subject: string; label: string; scored: number; outOf: number }
  | { id: string; kind: 'ipcc'; subject: string; marks: Partial<Record<'ia1' | 'ia2' | 'labTest' | 'seeTheory' | 'seeLab', number | null>> & { labExp?: number[] } };

const IPCC_NUMS = ['ia1', 'ia2', 'labTest', 'seeTheory', 'seeLab'] as const;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function parseRecord(r: Record<string, unknown>, id: string): RecordItem | null {
  const str = (v: unknown, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  if (r.kind === 'attendance' && r.portal && typeof r.portal === 'object') return { id, kind: 'attendance', portal: r.portal };
  if (r.kind === 'mark' && str(r.subject) && str(r.label, 60) && finite(r.scored) && finite(r.outOf))
    return { id, kind: 'mark', subject: str(r.subject)!, label: str(r.label, 60)!, scored: r.scored, outOf: r.outOf };
  if (r.kind === 'ipcc' && str(r.subject) && r.marks && typeof r.marks === 'object') {
    const m = r.marks as Record<string, unknown>;
    const marks: Extract<RecordItem, { kind: 'ipcc' }>['marks'] = {};
    for (const k of IPCC_NUMS) if (finite(m[k]) || m[k] === null) marks[k] = m[k] as number | null;
    if (Array.isArray(m.labExp)) marks.labExp = m.labExp.filter(finite);
    return Object.keys(marks).length ? { id, kind: 'ipcc', subject: str(r.subject)!, marks } : null;
  }
  return null;
}

type Outcome = { college: CollegeState } | { error: string };
type SubjectMatcher = (subjects: readonly Subject[], q?: string) => Subject | undefined;

const names = (subjects: readonly Subject[]) => subjects.map((s) => s.short || s.name).join(', ');

export function applyRecord(college: CollegeState, item: RecordItem, matchSubject: SubjectMatcher): Outcome {
  if (item.kind === 'attendance') {
    const parsed = parsePortal(item.portal);
    if (!parsed.ok) return { error: parsed.error };
    // Unlike importing a file in the app, Claude can't create subjects: every one must already exist.
    const taken = new Set<string>();
    const unmatched: string[] = [];
    for (const p of parsed.snapshot.subjects) {
      const s = matchPortalSubject(college.subjects, p, taken);
      if (s) taken.add(s.id);
      else unmatched.push(p.code || p.name);
    }
    if (!parsed.snapshot.subjects.length) return { error: 'no subjects with classes_conducted and classes_present' };
    if (unmatched.length) return { error: `no BOVI subject matches ${unmatched.join(', ')} (BOVI has: ${names(college.subjects)}); nothing was changed` };
    return { college: applyImport(college, parsed.snapshot, () => 'unused') };
  }

  const subject = matchSubject(college.subjects, item.subject);
  if (!subject) return { error: `no subject "${item.subject}" in BOVI (it has: ${names(college.subjects)})` };

  if (item.kind === 'mark') {
    if (item.outOf <= 0 || item.outOf > 1000) return { error: `outOf must be between 1 and 1000` };
    if (item.scored < 0 || item.scored > item.outOf) return { error: `scored must be between 0 and ${item.outOf}` };
    const label = item.label.toLowerCase();
    const existing = college.marks.find((m) => m.subjectId === subject.id && m.label.toLowerCase() === label);
    const entry: MarkEntry = { id: existing?.id ?? `claude-${item.id}`, subjectId: subject.id, label: existing?.label ?? item.label, scored: item.scored, outOf: item.outOf };
    return { college: { ...college, marks: existing ? college.marks.map((m) => (m.id === existing.id ? entry : m)) : [...college.marks, entry] } };
  }

  // IPCC: merge the given fields into what's there; null clears one back to "pending".
  const next: IpccMarks = { ...emptyIpcc(), ...(college.ipcc?.[subject.id] ?? {}) };
  for (const k of IPCC_NUMS) {
    const v = item.marks[k];
    if (v === undefined) continue;
    if (v !== null && (v < 0 || v > IPCC_MAX[k])) return { error: `${k} must be between 0 and ${IPCC_MAX[k]}` };
    next[k] = v;
  }
  if (item.marks.labExp) {
    const bad = item.marks.labExp.find((x) => x < 0 || x > IPCC_MAX.labExp);
    if (bad !== undefined) return { error: `each lab experiment is out of ${IPCC_MAX.labExp} (got ${bad})` };
    next.labExp = item.marks.labExp;
  }
  return { college: { ...college, ipcc: { ...(college.ipcc ?? {}), [subject.id]: next } } };
}
