/**
 * Changes Claude asks for through the connector, beyond adding: mark done, edit, delete. They wait
 * in the same queue as additions and are applied by the app on its next sync. Each names its target
 * by id (ids come from the snapshot, or `claude-<id>` for an item Claude added itself).
 */
import type { CollegeState, Subject } from './college';
import { isValidDateKey } from './dates';
import type { ProjectsState } from './projects';
import { setTodoDone } from './todos';
import type { HabitState } from './types';

export type ChangeTarget = 'task' | 'assignment' | 'exam' | 'idea';

export type ChangeItem =
  | { id: string; kind: 'complete'; target: 'task' | 'assignment'; targetId: string; done: boolean }
  | { id: string; kind: 'update'; target: ChangeTarget; targetId: string; changes: Record<string, string> }
  | { id: string; kind: 'delete'; target: ChangeTarget; targetId: string };

/** Fields each target accepts in an update. An empty string clears an optional field. */
export const UPDATABLE: Record<ChangeTarget, readonly string[]> = {
  task: ['title', 'date', 'time', 'notes'],
  assignment: ['title', 'due', 'subject', 'notes'],
  exam: ['series', 'title', 'date', 'start', 'end', 'room', 'syllabus', 'subject'],
  idea: ['text'],
};
const TARGETS: readonly ChangeTarget[] = ['task', 'assignment', 'exam', 'idea'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseChange(r: Record<string, unknown>, id: string): ChangeItem | null {
  const target = r.target as ChangeTarget;
  const targetId = typeof r.targetId === 'string' && r.targetId.trim() ? r.targetId.trim().slice(0, 120) : null;
  if (!TARGETS.includes(target) || !targetId) return null;
  if (r.kind === 'complete') {
    if (target !== 'task' && target !== 'assignment') return null;
    return { id, kind: 'complete', target, targetId, done: r.done !== false };
  }
  if (r.kind === 'delete') return { id, kind: 'delete', target, targetId };
  if (r.kind === 'update' && r.changes && typeof r.changes === 'object') {
    const changes: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.changes as Record<string, unknown>)) {
      if (UPDATABLE[target].includes(k) && typeof v === 'string') changes[k] = v.trim().slice(0, k === 'syllabus' || k === 'notes' ? 4000 : 500);
    }
    return Object.keys(changes).length ? { id, kind: 'update', target, targetId, changes } : null;
  }
  return null;
}

export interface OpState {
  college: CollegeState;
  habits: HabitState;
  projects: ProjectsState;
}

type Outcome = { state: OpState } | { error: string };

const notFound = (target: ChangeTarget, id: string): Outcome => ({ error: `no ${target} with id ${id} in BOVI (deleted already?)` });

/** Applies one change; returns the new state or why it can't be done. */
export function applyChange(s: OpState, item: ChangeItem, now: number, matchSubject: (subjects: readonly Subject[], q?: string) => Subject | undefined): Outcome {
  const { college, habits, projects } = s;
  const tid = item.targetId;

  if (item.kind === 'complete') {
    if (item.target === 'task') {
      if (!(habits.todos ?? []).some((t) => t.id === tid)) return notFound('task', tid);
      return { state: { ...s, habits: setTodoDone(habits, tid, item.done, now) } };
    }
    if (!college.assignments.some((a) => a.id === tid)) return notFound('assignment', tid);
    return { state: { ...s, college: { ...college, assignments: college.assignments.map((a) => (a.id === tid ? { ...a, done: item.done } : a)) } } };
  }

  if (item.kind === 'delete') {
    switch (item.target) {
      case 'task':
        if (!(habits.todos ?? []).some((t) => t.id === tid)) return notFound('task', tid);
        return { state: { ...s, habits: { ...habits, todos: (habits.todos ?? []).filter((t) => t.id !== tid) } } };
      case 'assignment':
        if (!college.assignments.some((a) => a.id === tid)) return notFound('assignment', tid);
        return { state: { ...s, college: { ...college, assignments: college.assignments.filter((a) => a.id !== tid) } } };
      case 'exam':
        if (!college.exams.some((e) => e.id === tid)) return notFound('exam', tid);
        // Revision sessions planned for that exam go with it.
        return { state: { ...s, college: { ...college, exams: college.exams.filter((e) => e.id !== tid), study: college.study.filter((x) => x.examId !== tid) } } };
      case 'idea':
        if (!projects.ideas.some((i) => i.id === tid)) return notFound('idea', tid);
        return { state: { ...s, projects: { ...projects, ideas: projects.ideas.filter((i) => i.id !== tid) } } };
    }
  }

  // ----- update -----
  const c = item.changes;
  const date = (k: string) => (c[k] !== undefined && c[k] !== '' && !isValidDateKey(c[k]) ? `bad ${k} ${c[k]}` : null);
  const time = (k: string) => (c[k] !== undefined && c[k] !== '' && !HHMM.test(c[k]) ? `bad ${k} ${c[k]} (use 24-hour HH:mm)` : null);
  const opt = (k: string) => (c[k] === undefined ? {} : c[k] === '' ? { [k]: undefined } : { [k]: c[k] });

  switch (item.target) {
    case 'task': {
      const t = (habits.todos ?? []).find((x) => x.id === tid);
      if (!t) return notFound('task', tid);
      const err = date('date') ?? time('time') ?? (c.date === '' ? 'a task needs a date' : null) ?? (c.title === '' ? 'a task needs a title' : null);
      if (err) return { error: err };
      const next = { ...t, ...(c.title ? { title: c.title } : {}), ...(c.date ? { date: c.date } : {}), ...opt('time'), ...opt('notes') };
      if (next.time && !next.minutes) next.minutes = 30;
      if (!next.time) delete next.minutes;
      return { state: { ...s, habits: { ...habits, todos: (habits.todos ?? []).map((x) => (x.id === tid ? stripUndefined(next) : x)) } } };
    }
    case 'assignment': {
      const a = college.assignments.find((x) => x.id === tid);
      if (!a) return notFound('assignment', tid);
      const err = date('due') ?? (c.due === '' ? 'an assignment needs a due date' : null) ?? (c.title === '' ? 'an assignment needs a title' : null);
      if (err) return { error: err };
      let subjectId = a.subjectId;
      if (c.subject !== undefined) {
        if (c.subject === '') subjectId = undefined;
        else {
          const sub = matchSubject(college.subjects, c.subject);
          if (!sub) return { error: `no subject "${c.subject}" in BOVI` };
          subjectId = sub.id;
        }
      }
      const next = stripUndefined({ ...a, ...(c.title ? { title: c.title } : {}), ...(c.due ? { due: c.due } : {}), subjectId, ...opt('notes') });
      return { state: { ...s, college: { ...college, assignments: college.assignments.map((x) => (x.id === tid ? next : x)) } } };
    }
    case 'exam': {
      const e = college.exams.find((x) => x.id === tid);
      if (!e) return notFound('exam', tid);
      const err = date('date') ?? time('start') ?? time('end') ?? (c.date === '' ? 'an exam needs a date' : null) ?? (c.series === '' ? 'an exam needs a series, e.g. IA2' : null);
      if (err) return { error: err };
      let subjectId = e.subjectId;
      if (c.subject !== undefined) {
        if (c.subject === '') subjectId = undefined;
        else {
          const sub = matchSubject(college.subjects, c.subject);
          if (!sub) return { error: `no subject "${c.subject}" in BOVI` };
          subjectId = sub.id;
        }
      }
      const next = stripUndefined({ ...e, ...(c.series ? { series: c.series } : {}), ...(c.date ? { date: c.date } : {}), subjectId, ...opt('title'), ...opt('start'), ...opt('end'), ...opt('room'), ...opt('syllabus') });
      if (next.start && next.end && next.end <= next.start) return { error: 'the end time must be after the start time' };
      return { state: { ...s, college: { ...college, exams: college.exams.map((x) => (x.id === tid ? next : x)) } } };
    }
    case 'idea': {
      const i = projects.ideas.find((x) => x.id === tid);
      if (!i) return notFound('idea', tid);
      if (!c.text) return { error: 'an idea needs text' };
      return { state: { ...s, projects: { ...projects, ideas: projects.ideas.map((x) => (x.id === tid ? { ...x, text: c.text } : x)) } } };
    }
  }
}

function stripUndefined<T extends object>(o: T): T {
  const out = { ...o } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as T;
}
