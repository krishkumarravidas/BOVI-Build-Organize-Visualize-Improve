import { emptyCollege, type CollegeState } from './college';
import { emptyProjects, type ProjectsState } from './projects';
import { studyMinutesByDay, studyStreak, studySuggestions } from './study';

const college = (): CollegeState => ({
  ...emptyCollege(),
  subjects: [
    { id: 'dsa', name: 'DSA', short: 'DSA', color: '#000' },
    { id: 'ai', name: 'AI', short: 'AI', color: '#000' },
    { id: 'java', name: 'Java', short: 'Java', color: '#000' },
  ],
  exams: [
    { id: 'e-ai', series: 'IA2', subjectId: 'ai', date: '2026-12-08' },
    { id: 'e-dsa', series: 'IA2', subjectId: 'dsa', date: '2026-12-03', topics: [{ id: 't1', title: 'Graphs', done: false }, { id: 't2', title: 'Trees', done: true }, { id: 't3', title: 'DP', done: false }] },
    { id: 'e-dsa2', series: 'Final', subjectId: 'dsa', date: '2026-12-20' },
    { id: 'e-java', series: 'Final', subjectId: 'java', date: '2027-02-01' },
    { id: 'e-old', series: 'IA1', subjectId: 'ai', date: '2026-11-20' },
  ],
});

describe('studySuggestions', () => {
  it('suggests each subject once, soonest exam first, with unrevised topics', () => {
    const s = studySuggestions(college(), '2026-12-01');
    expect(s.map((x) => `${x.subjectId}:${x.examId}`)).toEqual(['dsa:e-dsa', 'ai:e-ai']);
    expect(s[0].reason).toBe('IA2 in 2 days');
    expect(s[0].topics.map((t) => t.title)).toEqual(['Graphs', 'DP']);
  });

  it('says today / tomorrow', () => {
    expect(studySuggestions(college(), '2026-12-03')[0].reason).toBe('IA2 today');
    expect(studySuggestions(college(), '2026-12-02')[0].reason).toBe('IA2 tomorrow');
  });
});

const session = (y: number, m: number, d: number, h: number, minutes: number, subjectId?: string) => ({ id: `${d}${h}`, start: new Date(y, m, d, h).getTime(), minutes, ...(subjectId ? { subjectId } : { projectId: 'p' }) });

describe('study streak and daily minutes', () => {
  const projects = (): ProjectsState => ({
    ...emptyProjects(),
    focus: [session(2026, 10, 29, 10, 25, 'dsa'), session(2026, 10, 30, 22, 50, 'ai'), session(2026, 11, 1, 9, 25, 'dsa'), session(2026, 11, 1, 18, 25, 'dsa'), session(2026, 11, 1, 20, 90)],
  });

  it('counts study days in a row (project focus does not count)', () => {
    expect(studyStreak(projects(), '2026-12-01')).toBe(3);
    // Nothing yet today: the streak still stands from yesterday.
    expect(studyStreak(projects(), '2026-12-02')).toBe(3);
    expect(studyStreak(projects(), '2026-12-04')).toBe(0);
  });

  it('sums study minutes per day', () => {
    expect(studyMinutesByDay(projects(), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])).toEqual([25, 50, 50, 0]);
  });
});
