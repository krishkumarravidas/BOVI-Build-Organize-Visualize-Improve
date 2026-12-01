import { atTime } from './dates';
import type { CollegeState } from './college';
import type { ProjectsState } from './projects';
import type { DateKey } from './types';

/** Study minutes per subject id for sessions starting in [fromMs, toMs). */
export function studyBySubject(projects: ProjectsState, fromMs: number, toMs: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of projects.focus) {
    if (!s.subjectId || s.start < fromMs || s.start >= toMs) continue;
    out.set(s.subjectId, (out.get(s.subjectId) ?? 0) + s.minutes);
  }
  return out;
}

export function studyMinutes(projects: ProjectsState, subjectId: string, fromMs: number, toMs: number): number {
  return studyBySubject(projects, fromMs, toMs).get(subjectId) ?? 0;
}

/**
 * After a study session on a subject, ticks off that day's earliest open revision session for one of the
 * subject's exams — if you studied at least half its planned length.
 */
export function tickStudyForFocus(college: CollegeState, subjectId: string, day: DateKey, minutes: number): CollegeState {
  const examIds = new Set(college.exams.filter((e) => e.subjectId === subjectId).map((e) => e.id));
  const candidates = college.study
    .filter((s) => !s.done && s.date === day && s.examId && examIds.has(s.examId))
    .sort((a, b) => a.start.localeCompare(b.start));
  const target = candidates.find((s) => {
    const planned = (atTime(s.date, s.end).getTime() - atTime(s.date, s.start).getTime()) / 60_000;
    return minutes >= Math.max(1, planned / 2);
  });
  if (!target) return college;
  return { ...college, study: college.study.map((s) => (s.id === target.id ? { ...s, done: true } : s)) };
}

// ---------- focus mode for college ----------

export interface StudySuggestion {
  subjectId: string;
  examId: string;
  /** e.g. "IA1 in 2 days" */
  reason: string;
  daysAway: number;
  /** Syllabus topics not revised yet, in order. */
  topics: { id: string; title: string }[];
}

/**
 * What to study next: one suggestion per subject with an exam in the next `withinDays`, soonest exam
 * first. Each carries the exam's unrevised topics so a session can aim at one.
 */
export function studySuggestions(college: CollegeState, today: DateKey, withinDays = 21): StudySuggestion[] {
  const seen = new Set<string>();
  const out: StudySuggestion[] = [];
  const exams = college.exams
    .filter((e) => e.subjectId && e.date >= today && daysBetweenKeys(today, e.date) <= withinDays)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''));
  for (const e of exams) {
    if (seen.has(e.subjectId!) || !college.subjects.some((s) => s.id === e.subjectId)) continue;
    seen.add(e.subjectId!);
    const d = daysBetweenKeys(today, e.date);
    out.push({
      subjectId: e.subjectId!,
      examId: e.id,
      daysAway: d,
      reason: `${e.series} ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}`,
      topics: (e.topics ?? []).filter((t) => !t.done).map((t) => ({ id: t.id, title: t.title })),
    });
  }
  return out;
}

const daysBetweenKeys = (a: DateKey, b: DateKey) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
};

/** Study minutes on each of the given days (local midnight to midnight). */
export function studyMinutesByDay(projects: ProjectsState, days: readonly DateKey[]): number[] {
  return days.map((d) => {
    const from = atTime(d, '00:00').getTime();
    const to = from + 86_400_000;
    return projects.focus.filter((s) => s.subjectId && s.start >= from && s.start < to).reduce((a, s) => a + s.minutes, 0);
  });
}

/** Days in a row with any study, ending today (or yesterday, if nothing yet today). */
export function studyStreak(projects: ProjectsState, today: DateKey): number {
  const studied = new Set(projects.focus.filter((s) => s.subjectId).map((s) => localKey(s.start)));
  let d = studied.has(today) ? today : shift(today, -1);
  let n = 0;
  while (studied.has(d)) {
    n++;
    d = shift(d, -1);
  }
  return n;
}

const localKey = (ms: number) => {
  const t = new Date(ms);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const shift = (d: DateKey, n: number) => {
  const t = atTime(d, '12:00');
  t.setDate(t.getDate() + n);
  return localKey(t.getTime());
};
