import { dayMarks } from './calendarMonth';
import { emptyState } from './habits';
import type { DayTimeline } from './timeline';

const D = '2026-12-24';
const at = (h: number) => new Date(2026, 11, 24, h);

describe('dayMarks', () => {
  it('is empty for a day of only classes and habits', () => {
    const t = {
      allDay: [],
      items: [{ kind: 'class', key: 'c', title: 'DSA', start: at(9), end: at(10), room: '', changed: false, conflict: false }],
    } as unknown as DayTimeline;
    expect(dayMarks(t, emptyState(), D)).toEqual([]);
  });

  it('marks exams, due items and events, once each, in a fixed order', () => {
    const t = {
      allDay: [
        { id: 'assignment:a1', calendarId: 'college', title: 'Due: Lab', start: at(0), end: at(24), allDay: true },
        { id: 'g1', calendarId: 'x', title: 'Holiday', start: at(0), end: at(24), allDay: true },
      ],
      items: [{ kind: 'exam', key: 'e', title: 'IA2', start: at(10), end: at(11), examId: 'e', series: 'IA2', conflict: false }],
    } as unknown as DayTimeline;
    expect(dayMarks(t, emptyState(), D)).toEqual(['exam', 'due', 'event']);
  });

  it('marks a day with an open task, not a finished one', () => {
    const t: DayTimeline = { allDay: [], items: [] };
    const s = { ...emptyState(), todos: [{ id: 't', title: 'Review', date: D, done: false }] };
    expect(dayMarks(t, s, D)).toEqual(['due']);
    expect(dayMarks(t, { ...s, todos: [{ ...s.todos[0], done: true }] }, D)).toEqual([]);
  });
});
