import { seedCollege, seedProjects } from '@/lib/__fixtures__/demo';

import { applyInbox, buildAgentSnapshot, matchSubject, parseInbox } from './agentSync';
import { emptyState } from './habits';

const NOW = new Date(2026, 10, 16, 10, 0); // Mon 16 Nov 2026
const TODAY = '2026-11-16';

const sources = () => ({ college: seedCollege(), habits: emptyState(), projects: seedProjects(), projectsLabel: 'Game dev', now: NOW });

describe('buildAgentSnapshot', () => {
  it('includes the worked-out answers Claude needs', () => {
    const s = buildAgentSnapshot(sources());
    expect(s.today).toBe(TODAY);
    expect(s.weekday).toBe('Mon');
    expect(s.projectsTabName).toBe('Game dev');
    expect(s.subjects.length).toBeGreaterThan(0);
    // Today's classes are in the resolved timetable, with attendance state.
    const todays = s.timetable.filter((c) => c.date === TODAY);
    expect(todays.length).toBeGreaterThan(0);
    expect(todays[0]).toHaveProperty('attendance');
    // Attendance per subject carries "can miss" numbers, not just raw counts.
    expect(s.attendance.subjects[0]).toHaveProperty('canMissNow');
    expect(s.attendance.target).toBe(seedCollege().attendanceTarget);
    // Only upcoming exams, soonest first, with readiness.
    expect(s.exams.every((e) => e.date >= TODAY)).toBe(true);
    for (let i = 1; i < s.exams.length; i++) expect(s.exams[i - 1].date <= s.exams[i].date).toBe(true);
    expect(s.exams[0]?.readiness).toBeDefined();
    // Survives a JSON round trip (that's how it travels).
    expect(JSON.parse(JSON.stringify(s)).today).toBe(TODAY);
  });

  it('covers a week back and two weeks ahead', () => {
    const s = buildAgentSnapshot(sources());
    const dates = s.timetable.map((c) => c.date).sort();
    expect(dates[0] >= '2026-11-09').toBe(true);
    expect(dates[dates.length - 1] <= '2026-11-30').toBe(true);
  });

  it('leaves out finished assignments and tasks', () => {
    const src = sources();
    src.college.assignments = [
      { id: 'a1', title: 'Open', due: '2026-11-20', done: false },
      { id: 'a2', title: 'Done', due: '2026-11-18', done: true },
    ];
    src.habits = { ...emptyState(), todos: [
      { id: 't1', title: 'Open task', date: TODAY, done: false },
      { id: 't2', title: 'Done task', date: TODAY, done: true },
    ] };
    const s = buildAgentSnapshot(src);
    expect(s.assignments.map((a) => a.title)).toEqual(['Open']);
    expect(s.tasks.map((t) => t.title)).toEqual(['Open task']);
  });
});

describe('parseInbox', () => {
  it('keeps well-formed items and drops junk', () => {
    const items = parseInbox([
      { id: '1', kind: 'task', title: 'Call lab TA', date: '2026-11-17' },
      { id: '2', kind: 'assignment', title: 'Lab record', due: '2026-11-20', subject: 'DSA' },
      { id: '3', kind: 'exam', series: 'IA2', date: '2026-12-01', subject: 'DSA', start: '09:30' },
      { id: '4', kind: 'idea', text: 'Rhythm game about trains' },
      { id: '5', kind: 'task' },
      { kind: 'idea', text: 'no id' },
      { id: '6', kind: 'delete-everything' },
      null,
    ]);
    expect(items.map((i) => i.id)).toEqual(['1', '2', '3', '4']);
    expect(parseInbox('nope')).toEqual([]);
  });
});

describe('matchSubject', () => {
  const subjects = seedCollege().subjects;
  it('matches name, short name or code, case-insensitively', () => {
    const s = subjects[0];
    expect(matchSubject(subjects, s.short.toLowerCase())?.id).toBe(s.id);
    expect(matchSubject(subjects, s.name.toUpperCase())?.id).toBe(s.id);
    if (s.code) expect(matchSubject(subjects, s.code)?.id).toBe(s.id);
    expect(matchSubject(subjects, 'Underwater basket weaving')).toBeUndefined();
    expect(matchSubject(subjects, '')).toBeUndefined();
  });
});

describe('applyInbox', () => {
  const state = () => ({ college: seedCollege(), habits: emptyState(), projects: seedProjects() });
  const subject = seedCollege().subjects[0];

  it('adds tasks, assignments, exams and ideas', () => {
    const items = parseInbox([
      { id: 'a', kind: 'task', title: 'Buy graph paper' },
      { id: 'b', kind: 'task', title: 'Viva prep', date: '2026-11-18', time: '17:00' },
      { id: 'c', kind: 'assignment', title: 'Problem set 4', due: '2026-11-21', subject: subject.short },
      { id: 'd', kind: 'exam', series: 'IA2', date: '2026-12-02', subject: subject.name, start: '10:00', end: '11:30' },
      { id: 'e', kind: 'idea', text: 'Puzzle game with mirrors' },
    ]);
    const r = applyInbox(state(), items, TODAY);
    expect(r.added).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(r.rejected).toEqual([]);
    const todos = r.habits.todos ?? [];
    expect(todos.find((t) => t.title === 'Buy graph paper')?.date).toBe(TODAY);
    expect(todos.find((t) => t.title === 'Viva prep')).toMatchObject({ date: '2026-11-18', time: '17:00', done: false });
    expect(r.college.assignments.find((a) => a.title === 'Problem set 4')?.subjectId).toBe(subject.id);
    expect(r.college.exams.find((e) => e.series === 'IA2' && e.date === '2026-12-02')).toMatchObject({ subjectId: subject.id, start: '10:00', end: '11:30' });
    expect(r.projects.ideas[0].text).toBe('Puzzle game with mirrors');
  });

  it('adds projects with their dates as devlog entries', () => {
    const items = parseInbox([
      { id: 'p', kind: 'project', name: 'ClassForge', summary: 'UE5 plugin', status: 'done', start: '2026-12-05', end: '2026-12-16', notes: 'Plugins/ClassForge' },
      { id: 'q', kind: 'project', name: 'Portfolio', status: 'active', end: '2026-12-16' },
      { id: 'r', kind: 'project', name: 'Odd status', status: 'whatever' },
      { id: 's', kind: 'project', name: 'Bad', start: '2026-13-01' },
    ]);
    const r = applyInbox(state(), items, TODAY);
    expect(r.added).toEqual(['p', 'q', 'r']);
    expect(r.rejected.map((x) => x.id)).toEqual(['s']);
    const p = r.projects.projects.find((x) => x.name === 'ClassForge')!;
    expect(p).toMatchObject({ id: 'claude-p', status: 'done', summary: 'UE5 plugin', notes: 'Plugins/ClassForge' });
    expect(p.log.map((l) => [l.date, l.text])).toEqual([['2026-12-05', 'Started'], ['2026-12-16', 'Finished']]);
    const q = r.projects.projects.find((x) => x.name === 'Portfolio')!;
    expect(q.status).toBe('active');
    expect(q.log.map((l) => [l.date, l.text])).toEqual([['2026-12-16', 'Worked on']]);
    expect(r.projects.projects.find((x) => x.name === 'Odd status')!.status).toBe('done');
    const again = applyInbox({ ...state(), projects: r.projects }, items.slice(0, 1), TODAY);
    expect(again.projects.projects.filter((x) => x.name === 'ClassForge')).toHaveLength(1);
  });

  it('adds each item once, even if it is delivered twice', () => {
    const items = parseInbox([{ id: 'x', kind: 'task', title: 'Once' }]);
    const first = applyInbox(state(), items, TODAY);
    const second = applyInbox({ college: first.college, habits: first.habits, projects: first.projects }, items, TODAY);
    expect((second.habits.todos ?? []).filter((t) => t.title === 'Once')).toHaveLength(1);
    expect(second.handled).toEqual(['x']);
    expect(second.added).toEqual([]);
  });

  it('rejects bad dates and times but still marks them handled', () => {
    const items = parseInbox([
      { id: 'p', kind: 'task', title: 'Bad date', date: '2026-02-30' },
      { id: 'q', kind: 'exam', series: 'IA2', date: '2026-12-01', start: '9am' },
    ]);
    const r = applyInbox(state(), items, TODAY);
    expect(r.rejected.map((x) => x.id)).toEqual(['p', 'q']);
    expect(r.handled).toEqual(['p', 'q']);
    expect(r.added).toEqual([]);
  });

  it('keeps an unknown subject in the notes instead of guessing', () => {
    const r = applyInbox(state(), parseInbox([{ id: 'u', kind: 'assignment', title: 'Essay', due: '2026-11-25', subject: 'Philosophy' }]), TODAY);
    const a = r.college.assignments.find((x) => x.title === 'Essay');
    expect(a?.subjectId).toBeUndefined();
    expect(a?.notes).toContain('Philosophy');
  });
});

describe('applyInbox: complete, edit and delete', () => {
  const base = () => {
    const s = sources();
    const added = applyInbox(
      s,
      parseInbox([
        { id: 't1', kind: 'task', title: 'Societal Project Review 2', date: '2026-11-12', time: '17:00' },
        { id: 'a1', kind: 'assignment', title: 'Lab record', due: '2026-11-14' },
        { id: 'i1', kind: 'idea', text: 'Grappling hook' },
      ]),
      TODAY,
    );
    return { college: added.college, habits: added.habits, projects: added.projects };
  };
  const run = (items: unknown[]) => applyInbox(base(), parseInbox(items), TODAY, NOW.getTime());

  it('marks tasks and assignments done, and can undo it', () => {
    const r = run([
      { id: 'c1', kind: 'complete', target: 'task', targetId: 'claude-t1' },
      { id: 'c2', kind: 'complete', target: 'assignment', targetId: 'claude-a1' },
    ]);
    expect(r.rejected).toEqual([]);
    expect(r.habits.todos?.find((t) => t.id === 'claude-t1')?.done).toBe(true);
    expect(r.college.assignments.find((a) => a.id === 'claude-a1')?.done).toBe(true);
    const undone = applyInbox(r, parseInbox([{ id: 'c3', kind: 'complete', target: 'task', targetId: 'claude-t1', done: false }]), TODAY);
    expect(undone.habits.todos?.find((t) => t.id === 'claude-t1')?.done).toBe(false);
  });

  it('edits only the fields given, and "" clears an optional one', () => {
    const r = run([
      { id: 'u1', kind: 'update', target: 'task', targetId: 'claude-t1', changes: { title: 'Societal Project Review 2 (final)', date: '2026-12-17', time: '' } },
      { id: 'u2', kind: 'update', target: 'idea', targetId: 'claude-i1', changes: { text: 'Grappling hook with swing' } },
      { id: 'u3', kind: 'update', target: 'task', targetId: 'claude-t1', changes: { nonsense: 'x' } },
    ]);
    const t = r.habits.todos?.find((x) => x.id === 'claude-t1');
    expect(t).toMatchObject({ title: 'Societal Project Review 2 (final)', date: '2026-12-17' });
    expect(t?.time).toBeUndefined();
    expect(t?.minutes).toBeUndefined();
    expect(r.projects.ideas.find((i) => i.id === 'claude-i1')?.text).toBe('Grappling hook with swing');
    // An update with no allowed fields never reaches the app.
    expect(r.handled).toEqual(['u1', 'u2']);
  });

  it('deletes items, including ones the user made in the app', () => {
    const s = base();
    const ownExam = s.college.exams[0];
    const r = applyInbox(
      s,
      parseInbox([
        { id: 'd1', kind: 'delete', target: 'task', targetId: 'claude-t1' },
        { id: 'd2', kind: 'delete', target: 'exam', targetId: ownExam.id },
      ]),
      TODAY,
    );
    expect(r.rejected).toEqual([]);
    expect(r.habits.todos?.some((t) => t.id === 'claude-t1')).toBe(false);
    expect(r.college.exams.some((e) => e.id === ownExam.id)).toBe(false);
  });

  it('rejects unknown ids and bad values, with a reason', () => {
    const r = run([
      { id: 'x1', kind: 'complete', target: 'task', targetId: 'nope' },
      { id: 'x2', kind: 'update', target: 'assignment', targetId: 'claude-a1', changes: { due: '2026-13-40' } },
      { id: 'x3', kind: 'update', target: 'assignment', targetId: 'claude-a1', changes: { subject: 'Underwater basket weaving' } },
    ]);
    expect(r.rejected.map((x) => x.id)).toEqual(['x1', 'x2', 'x3']);
    expect(r.rejected[0].reason).toMatch(/no task/);
    // Nothing changed.
    expect(r.college.assignments.find((a) => a.id === 'claude-a1')?.due).toBe('2026-11-14');
  });
});

describe('applyInbox: attendance, marks and IPCC', () => {
  const state = () => ({ college: seedCollege(), habits: emptyState(), projects: seedProjects() });
  const run = (items: unknown[]) => applyInbox(state(), parseInbox(items), TODAY);
  const portal = (subjects: unknown[]) => ({ generated_on: '2026-11-15', subjects });

  it('sets official attendance from the portal format', () => {
    const r = run([{ id: 'p1', kind: 'attendance', portal: portal([{ subject_code: 'CS305', subject_name: 'DSA', classes_conducted: 40, classes_present: 34, absent_records: [{ date: '2026-11-10', time: '09:00' }] }]) }]);
    expect(r.rejected).toEqual([]);
    expect(r.college.attendanceBaseline?.dsa).toMatchObject({ present: 34, total: 40, asOf: '2026-11-15' });
    expect(r.college.attendanceSyncedAt).toBe('2026-11-15');
  });

  it('never creates subjects from attendance: an unknown one rejects the whole update', () => {
    const before = state().college;
    const r = run([
      {
        id: 'p2',
        kind: 'attendance',
        portal: portal([
          { subject_code: 'CS305', subject_name: 'DSA', classes_conducted: 40, classes_present: 34 },
          { subject_code: 'XX999', subject_name: 'Underwater Basket Weaving', classes_conducted: 10, classes_present: 9 },
        ]),
      },
    ]);
    expect(r.rejected[0].reason).toMatch(/XX999/);
    expect(r.college.subjects).toHaveLength(before.subjects.length);
    expect(r.college.attendanceBaseline).toEqual(before.attendanceBaseline);
  });

  it('adds a mark, then updates the same one by subject and label', () => {
    const r = run([
      { id: 'm1', kind: 'mark', subject: 'DSA', label: 'IA2', scored: 31, outOf: 40 },
      { id: 'm2', kind: 'mark', subject: 'cs305', label: 'ia2', scored: 33, outOf: 40 },
      { id: 'm3', kind: 'mark', subject: 'DSA', label: 'IA3', scored: 45, outOf: 40 },
    ]);
    const ia2 = r.college.marks.filter((m) => m.subjectId === 'dsa' && m.label.toLowerCase() === 'ia2');
    expect(ia2).toHaveLength(1);
    expect(ia2[0].scored).toBe(33);
    expect(r.rejected.map((x) => x.id)).toEqual(['m3']);
  });

  it('merges IPCC marks, null puts one back to pending, and checks the ranges', () => {
    const r = run([
      { id: 'i1', kind: 'ipcc', subject: 'Java', marks: { ia1: 32, labExp: [25, 27] } },
      { id: 'i2', kind: 'ipcc', subject: 'Java', marks: { ia2: 30, ia1: null } },
      { id: 'i3', kind: 'ipcc', subject: 'Java', marks: { seeTheory: 95 } },
    ]);
    expect(r.college.ipcc?.java).toMatchObject({ ia1: null, ia2: 30, labExp: [25, 27] });
    expect(r.rejected.map((x) => x.id)).toEqual(['i3']);
    // Claude sees the worked-out IPCC result.
    const snap = buildAgentSnapshot({ ...sources(), college: r.college });
    expect(snap.ipcc[0]).toMatchObject({ subject: 'OOPS with Java' });
    expect(snap.ipcc[0]).toHaveProperty('status');
  });
});
