/** What the month calendar marks on each day: a dot per kind, so a busy month reads at a glance. */
import type { DayTimeline } from './timeline';
import type { DateKey, HabitState } from './types';

/** exam: an exam that day. due: an assignment due or an open task. event: a calendar event, revision or course session. */
export type DayMark = 'exam' | 'due' | 'event';

export function dayMarks(t: DayTimeline, state: HabitState, day: DateKey): DayMark[] {
  const marks = new Set<DayMark>();
  for (const e of t.allDay) {
    if (e.id.startsWith('exam:')) marks.add('exam');
    else if (e.id.startsWith('assignment:')) marks.add('due');
    else marks.add('event');
  }
  for (const i of t.items) {
    if (i.kind === 'exam') marks.add('exam');
    else if (i.kind === 'event' || i.kind === 'study' || i.kind === 'course') marks.add('event');
  }
  // Classes and habits repeat every week, so they get no dot. Tasks, timed or not, do.
  if ((state.todos ?? []).some((x) => x.date === day && !x.done)) marks.add('due');
  return (['exam', 'due', 'event'] as const).filter((m) => marks.has(m));
}
