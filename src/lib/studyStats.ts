/** Numbers behind the Study tab's charts. Study sessions are focus sessions with a subjectId. */
import { addDays, atTime, toDateKey } from './dates';
import type { ProjectsState } from './projects';
import type { DateKey } from './types';

const study = (p: ProjectsState, fromMs: number, toMs: number) => p.focus.filter((s) => s.subjectId && s.start >= fromMs && s.start < toMs);
const dayStart = (d: DateKey) => atTime(d, '00:00').getTime();

/** Study minutes per day from `from` to `to` (inclusive); days without study are left out. */
export function studyDayMap(p: ProjectsState, from: DateKey, to: DateKey): Map<DateKey, number> {
  const out = new Map<DateKey, number>();
  for (const s of study(p, dayStart(from), dayStart(addDays(to, 1)))) {
    const d = toDateKey(new Date(s.start));
    out.set(d, (out.get(d) ?? 0) + s.minutes);
  }
  return out;
}

/** Minutes per Monday-start week, oldest first, ending with this week. */
export function weeklyStudy(p: ProjectsState, today: DateKey, weeks = 8): { start: DateKey; minutes: number }[] {
  const monday = addDays(today, -((new Date(dayStart(today)).getDay() + 6) % 7));
  return Array.from({ length: weeks }, (_, i) => {
    const start = addDays(monday, -7 * (weeks - 1 - i));
    const minutes = study(p, dayStart(start), dayStart(addDays(start, 7))).reduce((a, s) => a + s.minutes, 0);
    return { start, minutes };
  });
}

export const DAY_PARTS = [
  { key: 'night', label: 'Night', range: '12–6 AM', from: 0, to: 6 },
  { key: 'morning', label: 'Morning', range: '6 AM–12', from: 6, to: 12 },
  { key: 'afternoon', label: 'Afternoon', range: '12–6 PM', from: 12, to: 18 },
  { key: 'evening', label: 'Evening', range: '6 PM–12', from: 18, to: 24 },
] as const;

/** Minutes started in each part of the day. */
export function studyByDayPart(p: ProjectsState, fromMs: number, toMs: number): number[] {
  const out = [0, 0, 0, 0];
  for (const s of study(p, fromMs, toMs)) out[Math.floor(new Date(s.start).getHours() / 6)] += s.minutes;
  return out;
}

export interface SessionStats {
  sessions: number;
  totalMin: number;
  avgMin: number;
  longestMin: number;
  bestDay: { day: DateKey; minutes: number } | null;
  /** Days with any study in the range. */
  activeDays: number;
}

export function studySessionStats(p: ProjectsState, fromMs: number, toMs: number): SessionStats {
  const list = study(p, fromMs, toMs);
  const total = list.reduce((a, s) => a + s.minutes, 0);
  const byDay = new Map<DateKey, number>();
  for (const s of list) {
    const d = toDateKey(new Date(s.start));
    byDay.set(d, (byDay.get(d) ?? 0) + s.minutes);
  }
  let bestDay: SessionStats['bestDay'] = null;
  for (const [day, minutes] of byDay) if (!bestDay || minutes > bestDay.minutes) bestDay = { day, minutes };
  return {
    sessions: list.length,
    totalMin: total,
    avgMin: list.length ? Math.round(total / list.length) : 0,
    longestMin: list.reduce((a, s) => Math.max(a, s.minutes), 0),
    bestDay,
    activeDays: byDay.size,
  };
}

/** Heatmap shade for a day's minutes: 0 none, 1 under 30, 2 under 60, 3 under 120, 4 two hours+. */
export function studyLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes < 30) return 1;
  if (minutes < 60) return 2;
  if (minutes < 120) return 3;
  return 4;
}
