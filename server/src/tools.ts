/**
 * The tools Claude sees. Read tools answer from the latest snapshot the BOVI app synced. Add,
 * complete, edit and delete tools queue a change that the app applies the next time it syncs; the
 * app checks each one against its own data and reports back (see bovi_pending).
 */
import { describe, type InboxItem, type Snapshot, type StoreLogic } from './store.ts';

type Json = Record<string, unknown>;
type Arr = Json[];

export interface ToolResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  annotations: Json;
  run(args: Json, ctx: Ctx): Promise<ToolResult>;
}

interface Ctx {
  store: StoreLogic;
  now: number;
  newId: () => string;
}

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const CHANGE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
const STALE_HOURS = 12;

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });
const json = (header: string, data: unknown): ToolResult => text(`${header}\n\n${JSON.stringify(data, null, 1)}`);
const arr = (v: unknown): Arr => (Array.isArray(v) ? (v as Arr) : []);
const s = (v: unknown) => (typeof v === 'string' ? v : '');

// ---------- helpers ----------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isRealDate(v: string): boolean {
  if (!DATE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** "H:mm", "HH:mm" → "HH:mm"; anything else → null. */
export function normTime(v: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  return TIME.test(t) ? t : null;
}

function freshness(syncedAt: number | null, now: number): string {
  if (!syncedAt) return 'BOVI has not synced yet.';
  const mins = Math.round((now - syncedAt) / 60_000);
  const ago = mins < 2 ? 'just now' : mins < 120 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
  const stale = mins > STALE_HOURS * 60 ? ` This may be out of date: ask the user to open BOVI so it syncs.` : '';
  return `Data from BOVI, last synced ${ago} (${new Date(syncedAt).toISOString()}).${stale}`;
}

async function snapshotOr(ctx: Ctx): Promise<{ snap: Snapshot; header: string } | ToolResult> {
  const { snapshot, syncedAt } = await ctx.store.read();
  if (!snapshot) return text('No data yet. In the BOVI app open Settings → Claude connector, enter this server and the key, and tap "Sync now".', true);
  return { snap: snapshot, header: freshness(syncedAt, ctx.now) };
}
const isResult = (v: unknown): v is ToolResult => !!v && typeof v === 'object' && 'content' in v;

/** Matches a subject by name / short name / code against the snapshot (case-insensitive). */
function findSubject(snap: Snapshot | null, q: string): { name: string } | null | 'unknown' {
  if (!snap) return null;
  const subjects = arr(snap.subjects);
  if (!subjects.length) return null;
  const k = q.trim().toLowerCase();
  const hit =
    subjects.find((x) => [x.name, x.short, x.code].some((v) => typeof v === 'string' && v.toLowerCase() === k)) ??
    (() => {
      const partial = subjects.filter((x) => s(x.name).toLowerCase().includes(k));
      return partial.length === 1 ? partial[0] : undefined;
    })();
  return hit ? { name: s(hit.name) } : 'unknown';
}

const subjectList = (snap: Snapshot | null) =>
  arr(snap?.subjects)
    .map((x) => `${s(x.name)}${x.short ? ` (${s(x.short)})` : ''}`)
    .join(', ');

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

// ---------- read tools ----------

const overview: Tool = {
  name: 'bovi_overview',
  title: 'Today in BOVI',
  description:
    "The user's day at a glance from their BOVI planner: the current semester (name, dates, week), today's classes (with attendance marked so far), tasks due today or overdue, assignments due within 7 days, exams within 14 days with readiness, today's habits, and subjects below the attendance target. Start here for questions like \"what's on today?\" or \"what should I focus on?\".",
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    const { snap } = r;
    const today = s(snap.today);
    const in7 = addDays(today, 7);
    const in14 = addDays(today, 14);
    const att = (snap.attendance ?? {}) as Json;
    const target = Number(att.target ?? 75);
    return json(r.header, {
      today,
      weekday: snap.weekday,
      timeZone: snap.timeZone,
      semester: snap.semester ?? null,
      classesToday: arr(snap.timetable).filter((c) => c.date === today),
      tasks: arr(snap.tasks).filter((t) => s(t.date) <= today),
      assignmentsDueSoon: arr(snap.assignments).filter((a) => s(a.due) <= in7),
      examsSoon: arr(snap.exams).filter((e) => s(e.date) <= in14),
      habitsToday: snap.habitsToday,
      belowAttendanceTarget: arr(att.subjects).filter((x) => typeof x.percent === 'number' && (x.percent as number) < target),
      attendanceTarget: target,
    });
  },
};

const timetable: Tool = {
  name: 'bovi_timetable',
  title: 'Class timetable',
  description:
    "Classes between two dates (inclusive) with one-off changes applied (cancelled, moved, extra classes) and attendance marks. Synced data covers 7 days back to 14 days ahead; outside that, the weekly timetable is returned so you can work out regular classes. Defaults to the next 7 days.",
  inputSchema: {
    type: 'object',
    properties: {
      from: { type: 'string', description: 'Start date, YYYY-MM-DD (default: today)' },
      to: { type: 'string', description: 'End date, YYYY-MM-DD (default: 6 days after from)' },
    },
    additionalProperties: false,
  },
  annotations: READ,
  async run(a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    const from = s(a.from) || s(r.snap.today);
    const to = s(a.to) || addDays(from, 6);
    if (!isRealDate(from) || !isRealDate(to)) return text('Use dates like 2026-11-23.', true);
    return json(r.header, {
      from,
      to,
      classes: arr(r.snap.timetable).filter((c) => s(c.date) >= from && s(c.date) <= to),
      weeklyTimetable: r.snap.weeklyTimetable,
      events: arr(r.snap.events).filter((e) => s(e.endDate) >= from && s(e.startDate) <= to),
    });
  },
};

const attendance: Tool = {
  name: 'bovi_attendance',
  title: 'Attendance',
  description:
    'Attendance per subject against the user\'s target: present/total, percent, how many classes they can miss right now and stay at the target (canMissNow), how many in a row they must attend to get back to it, and, when the semester\'s remaining classes are known, how many of those they can still miss. Use for "can I skip X?" questions.',
  inputSchema: {
    type: 'object',
    properties: { subject: { type: 'string', description: 'Optional subject name, short name or code to filter' } },
    additionalProperties: false,
  },
  annotations: READ,
  async run(a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    const att = (r.snap.attendance ?? {}) as Json;
    let subjects = arr(att.subjects);
    if (s(a.subject)) {
      const q = s(a.subject).trim().toLowerCase();
      const codeOf = (name: unknown) => s(arr(r.snap.subjects).find((x) => x.name === name)?.code).toLowerCase();
      const exact = subjects.filter((x) => [s(x.subject).toLowerCase(), s(x.short).toLowerCase(), codeOf(x.subject)].includes(q));
      subjects = exact.length ? exact : subjects.filter((x) => [x.subject, x.short].some((v) => s(v).toLowerCase().includes(q)));
      if (!subjects.length) return text(`No subject matches "${s(a.subject)}". Subjects: ${subjectList(r.snap)}`, true);
    }
    return json(r.header, { target: att.target, overall: att.overall, subjects });
  },
};

const exams: Tool = {
  name: 'bovi_exams',
  title: 'Upcoming exams',
  description: 'Upcoming exams, soonest first: date, time, room, days left, syllabus, revision topics not done yet, readiness score with a tip, and planned study sessions.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    return json(r.header, { exams: r.snap.exams, studySessions: r.snap.studySessions, marks: r.snap.marks, ipcc: r.snap.ipcc ?? [] });
  },
};

const tasks: Tool = {
  name: 'bovi_tasks',
  title: 'Tasks and assignments',
  description: "The user's open tasks (to-dos, with date and optional time) and open college assignments with due dates, oldest first. Overdue items are flagged.",
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    return json(r.header, { tasks: r.snap.tasks, assignments: r.snap.assignments, habitsToday: r.snap.habitsToday });
  },
};

const projects: Tool = {
  name: 'bovi_projects',
  title: 'Projects and ideas',
  description:
    "The user's side projects from BOVI's second tab (named by the user, e.g. \"Projects\" or \"Game dev\"): status, next step, open milestones and tasks, deadline, last devlog date, focus minutes in the last 7 days; the self-paced courses they follow (lessons done, next lesson, study times, pace vs finish date, sessions kept); and their ideas inbox.",
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    return json(r.header, { tabName: r.snap.projectsTabName, projects: r.snap.projects, courses: r.snap.courses ?? [], ideas: r.snap.ideas });
  },
};

const everything: Tool = {
  name: 'bovi_snapshot',
  title: 'Everything BOVI synced',
  description: 'The full snapshot the BOVI app synced (all sections). Use when the other tools don\'t cover a question, e.g. marks, college events or the weekly timetable together.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const r = await snapshotOr(ctx);
    if (isResult(r)) return r;
    return json(r.header, r.snap);
  },
};

const pending: Tool = {
  name: 'bovi_pending',
  title: 'Waiting to sync, and what happened',
  description:
    'Changes made through this connector that the BOVI app has not picked up yet (it picks them up the next time it is opened), and receipts for the last ones it did pick up: applied, or rejected with the reason. Use it to confirm an addition, edit or deletion arrived.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: READ,
  async run(_a, ctx) {
    const [list, receipts, { syncedAt }] = await Promise.all([ctx.store.inbox(), ctx.store.receipts(), ctx.store.read()]);
    const head = list.length
      ? `${list.length} change(s) waiting for the BOVI app. ${freshness(syncedAt, ctx.now)}`
      : `Nothing waiting: every change has reached the BOVI app. ${freshness(syncedAt, ctx.now)}`;
    return json(head, {
      waiting: list.map((i) => ({ id: i.id, what: describe(i), queuedAt: new Date(i.createdAt).toISOString() })),
      recent: receipts.slice(0, 20).map((r) => ({ id: r.id, what: r.what, status: r.status, ...(r.reason ? { reason: r.reason } : {}), at: new Date(r.at).toISOString() })),
    });
  },
};

// ---------- add tools ----------

async function queue(ctx: Ctx, item: Omit<InboxItem, 'id' | 'createdAt'>, summary: string, note = ''): Promise<ToolResult> {
  const id = ctx.newId();
  const res = await ctx.store.enqueue({ ...item, id, createdAt: ctx.now } as InboxItem);
  if (!res.ok) return text(res.error, true);
  return text(
    `Queued: ${summary} (id ${id}). BOVI applies it the next time the app syncs (when the user opens it); bovi_pending then shows whether it was applied. ${res.waiting} change(s) waiting.${note}`,
  );
}

const strProp = (description: string) => ({ type: 'string', description });

const addTask: Tool = {
  name: 'bovi_add_task',
  title: 'Add a task',
  description: 'Adds a task to the user\'s BOVI to-do list. With a time it also shows on their calendar dial (30 min); without one it sits in that day\'s to-do list.',
  inputSchema: {
    type: 'object',
    properties: {
      title: strProp('What to do, short'),
      date: strProp('Day, YYYY-MM-DD (default: today in the user\'s time zone)'),
      time: strProp('Optional start time, 24-hour HH:mm'),
      notes: strProp('Optional details'),
    },
    required: ['title'],
    additionalProperties: false,
  },
  annotations: ADD,
  async run(a, ctx) {
    const title = s(a.title).trim();
    if (!title) return text('A task needs a title.', true);
    const date = s(a.date).trim();
    if (date && !isRealDate(date)) return text(`"${date}" isn't a date; use YYYY-MM-DD.`, true);
    let time: string | null = null;
    if (s(a.time)) {
      time = normTime(s(a.time));
      if (!time) return text(`"${s(a.time)}" isn't a time; use 24-hour HH:mm, e.g. 17:30.`, true);
    }
    return queue(ctx, { kind: 'task', title: title.slice(0, 500), ...(date ? { date } : {}), ...(time ? { time } : {}), ...(s(a.notes) ? { notes: s(a.notes).slice(0, 2000) } : {}) }, `task "${title}"${date ? ` on ${date}` : ''}${time ? ` at ${time}` : ''}`);
  },
};

const addAssignment: Tool = {
  name: 'bovi_add_assignment',
  title: 'Add an assignment',
  description: 'Adds a college assignment with a due date to BOVI. Pass the subject as it appears in BOVI (name, short name or code); bovi_overview or bovi_snapshot lists them.',
  inputSchema: {
    type: 'object',
    properties: { title: strProp('Assignment title'), due: strProp('Due date, YYYY-MM-DD'), subject: strProp('Optional subject'), notes: strProp('Optional details') },
    required: ['title', 'due'],
    additionalProperties: false,
  },
  annotations: ADD,
  async run(a, ctx) {
    const title = s(a.title).trim();
    const due = s(a.due).trim();
    if (!title) return text('An assignment needs a title.', true);
    if (!isRealDate(due)) return text(`"${due}" isn't a date; use YYYY-MM-DD.`, true);
    const { snapshot } = await ctx.store.read();
    let subject: string | undefined;
    if (s(a.subject)) {
      const m = findSubject(snapshot, s(a.subject));
      if (m === 'unknown') return text(`BOVI has no subject "${s(a.subject)}". Subjects: ${subjectList(snapshot)}. Use one of these, or leave subject out.`, true);
      subject = m?.name ?? s(a.subject);
    }
    return queue(ctx, { kind: 'assignment', title: title.slice(0, 500), due, ...(subject ? { subject } : {}), ...(s(a.notes) ? { notes: s(a.notes).slice(0, 2000) } : {}) }, `assignment "${title}" due ${due}${subject ? ` (${subject})` : ''}`);
  },
};

const addExam: Tool = {
  name: 'bovi_add_exam',
  title: 'Add an exam',
  description: 'Adds an exam to BOVI (it gets a countdown, reminders and a readiness score there). "series" is the exam round, e.g. IA1, IA2, Midsem, Final, Quiz 2.',
  inputSchema: {
    type: 'object',
    properties: {
      series: strProp('Exam round, e.g. IA2'),
      date: strProp('Date, YYYY-MM-DD'),
      subject: strProp('Subject as in BOVI (name, short name or code)'),
      title: strProp('Optional title when it is not a single subject'),
      start: strProp('Optional start time, 24-hour HH:mm'),
      end: strProp('Optional end time, 24-hour HH:mm'),
      room: strProp('Optional room'),
      syllabus: strProp('Optional syllabus / portions'),
    },
    required: ['series', 'date'],
    additionalProperties: false,
  },
  annotations: ADD,
  async run(a, ctx) {
    const series = s(a.series).trim();
    const date = s(a.date).trim();
    if (!series) return text('Give the exam round as "series", e.g. IA2.', true);
    if (!isRealDate(date)) return text(`"${date}" isn't a date; use YYYY-MM-DD.`, true);
    const times: Record<string, string> = {};
    for (const k of ['start', 'end'] as const) {
      if (!s(a[k])) continue;
      const t = normTime(s(a[k]));
      if (!t) return text(`"${s(a[k])}" isn't a time; use 24-hour HH:mm.`, true);
      times[k] = t;
    }
    if (times.start && times.end && times.end <= times.start) return text('The end time must be after the start time.', true);
    const { snapshot } = await ctx.store.read();
    let subject: string | undefined;
    if (s(a.subject)) {
      const m = findSubject(snapshot, s(a.subject));
      if (m === 'unknown' && !s(a.title)) return text(`BOVI has no subject "${s(a.subject)}". Subjects: ${subjectList(snapshot)}. Use one of these, or pass a title instead.`, true);
      subject = m && m !== 'unknown' ? m.name : s(a.subject);
    }
    const item: Json = { kind: 'exam', series: series.slice(0, 60), date, ...times };
    if (subject) item.subject = subject;
    for (const k of ['title', 'room', 'syllabus'] as const) if (s(a[k])) item[k] = s(a[k]).slice(0, k === 'syllabus' ? 4000 : 200);
    return queue(ctx, item as Omit<InboxItem, 'id' | 'createdAt'>, `${subject ?? s(a.title)} ${series} on ${date}${times.start ? ` at ${times.start}` : ''}`.trim());
  },
};

const addIdea: Tool = {
  name: 'bovi_add_idea',
  title: 'Save an idea',
  description: "Saves an idea to the ideas inbox in BOVI's projects tab, to look at later.",
  inputSchema: { type: 'object', properties: { text: strProp('The idea') }, required: ['text'], additionalProperties: false },
  annotations: ADD,
  async run(a, ctx) {
    const t = s(a.text).trim();
    if (!t) return text('The idea is empty.', true);
    return queue(ctx, { kind: 'idea', text: t.slice(0, 1000) }, `idea "${t.slice(0, 60)}${t.length > 60 ? '…' : ''}"`);
  },
};

const PROJECT_STATUSES = ['active', 'long-term', 'planned', 'concept', 'paused', 'parked', 'decide', 'done'] as const;

const addProject: Tool = {
  name: 'bovi_add_project',
  title: 'Add a project',
  description:
    "Adds a side project to BOVI's projects tab (the user's second tab, e.g. \"Game dev\"). Good for recording past work: give the dates it was worked on as start and end, and they become dated devlog entries on the project. status defaults to \"done\".",
  inputSchema: {
    type: 'object',
    properties: {
      name: strProp('Project name'),
      status: { type: 'string', enum: [...PROJECT_STATUSES], description: 'Optional status (default: done)' },
      summary: strProp('Optional one-line description, e.g. "UE5 editor plugin"'),
      start: strProp('Optional first day worked on it, YYYY-MM-DD'),
      end: strProp('Optional last day worked on it, YYYY-MM-DD'),
      notes: strProp('Optional details, e.g. where the files or repo are'),
    },
    required: ['name'],
    additionalProperties: false,
  },
  annotations: ADD,
  async run(a, ctx) {
    const name = s(a.name).trim();
    if (!name) return text('A project needs a name.', true);
    const status = s(a.status).trim() || 'done';
    if (!(PROJECT_STATUSES as readonly string[]).includes(status)) return text(`"${status}" isn't a status. Use one of: ${PROJECT_STATUSES.join(', ')}.`, true);
    const dates: Record<string, string> = {};
    for (const k of ['start', 'end'] as const) {
      const v = s(a[k]).trim();
      if (!v) continue;
      if (!isRealDate(v)) return text(`"${v}" isn't a date; use YYYY-MM-DD.`, true);
      dates[k] = v;
    }
    if (dates.start && dates.end && dates.end < dates.start) return text('The end date must not be before the start date.', true);
    const item: Json = { kind: 'project', name: name.slice(0, 120), status, ...dates };
    if (s(a.summary).trim()) item.summary = s(a.summary).trim().slice(0, 200);
    if (s(a.notes).trim()) item.notes = s(a.notes).trim().slice(0, 2000);
    const span = dates.start && dates.end && dates.start !== dates.end ? ` (${dates.start} to ${dates.end})` : dates.start || dates.end ? ` (${dates.start ?? dates.end})` : '';
    return queue(ctx, item as Omit<InboxItem, 'id' | 'createdAt'>, `project "${name}"${span}`);
  },
};

// ---------- complete, edit, delete ----------

type Target = 'task' | 'assignment' | 'exam' | 'idea';
const TARGETS: Target[] = ['task', 'assignment', 'exam', 'idea'];
const SNAPSHOT_LIST: Record<Target, string> = { task: 'tasks', assignment: 'assignments', exam: 'exams', idea: 'ideas' };
const ID_HELP = 'The item\'s id from bovi_tasks, bovi_exams or bovi_projects (ideas), or the id an add tool returned for an item still waiting to sync.';

/**
 * Works out what an id points at. An item Claude added gets the id `claude-<queued id>` in the app,
 * so a queued id is translated; an item still waiting in the queue is reported as such.
 */
async function resolveTarget(ctx: Ctx, target: Target, rawId: string): Promise<{ appId: string; queued: InboxItem | null; note: string }> {
  const id = rawId.trim();
  const inbox = await ctx.store.inbox();
  const queuedId = id.startsWith('claude-') ? id.slice(7) : id;
  const queued = inbox.find((i) => i.id === queuedId && i.kind === target) ?? null;
  if (queued) return { appId: `claude-${queued.id}`, queued, note: '' };
  const { snapshot } = await ctx.store.read();
  const list = arr(snapshot?.[SNAPSHOT_LIST[target]]);
  const hit = list.find((x) => x.id === id) ?? (id.startsWith('claude-') ? null : list.find((x) => x.id === `claude-${id}`));
  if (hit) return { appId: s(hit.id), queued: null, note: '' };
  return {
    appId: id,
    queued: null,
    note: ` Note: no open ${target} with id ${id} is in the last data BOVI synced, so the app may reject this; bovi_pending will say.`,
  };
}

function labelOf(snapshot: Snapshot | null, target: Target, appId: string): string {
  const hit = arr(snapshot?.[SNAPSHOT_LIST[target]]).find((x) => x.id === appId);
  const name = hit ? s(hit.title) || s(hit.text) || [s(hit.series), s(hit.subject)].filter(Boolean).join(' ') : '';
  return name ? `${target} "${name}"` : `${target} ${appId}`;
}

const complete: Tool = {
  name: 'bovi_complete',
  title: 'Mark a task or assignment done',
  description: 'Marks a task (to-do) or college assignment done in BOVI, so it stops showing as open or overdue. Pass done: false to reopen one.',
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['task', 'assignment'], description: 'What it is' },
      id: strProp(ID_HELP),
      done: { type: 'boolean', description: 'true (default) to mark done, false to reopen' },
    },
    required: ['type', 'id'],
    additionalProperties: false,
  },
  annotations: CHANGE,
  async run(a, ctx) {
    const target = s(a.type) as Target;
    if (target !== 'task' && target !== 'assignment') return text('type must be "task" or "assignment".', true);
    if (!s(a.id).trim()) return text('Give the id of the item (from bovi_tasks).', true);
    const r = await resolveTarget(ctx, target, s(a.id));
    const done = a.done !== false;
    const { snapshot } = await ctx.store.read();
    return queue(ctx, { kind: 'complete', target, targetId: r.appId, done }, `mark ${labelOf(snapshot, target, r.appId)} ${done ? 'done' : 'not done'}`, r.note);
  },
};

const FIELDS: Record<Target, Record<string, string>> = {
  task: { title: 'New title', date: 'New day, YYYY-MM-DD', time: 'New start time, 24-hour HH:mm; "" makes it untimed', notes: 'New notes; "" clears them' },
  assignment: { title: 'New title', due: 'New due date, YYYY-MM-DD', subject: 'Subject name, short name or code; "" clears it', notes: 'New notes; "" clears them' },
  exam: {
    series: 'Series, e.g. IA2 or SEE',
    title: 'Title; "" clears it',
    date: 'New day, YYYY-MM-DD',
    start: 'Start time HH:mm; "" clears it',
    end: 'End time HH:mm; "" clears it',
    room: 'Room; "" clears it',
    syllabus: 'Syllabus; "" clears it',
    subject: 'Subject name, short name or code; "" clears it',
  },
  idea: { text: 'New text' },
};
const ALL_FIELDS = [...new Set(Object.values(FIELDS).flatMap((f) => Object.keys(f)))];

const update: Tool = {
  name: 'bovi_update',
  title: 'Edit a task, assignment, exam or idea',
  description:
    'Changes fields of an existing item in BOVI: rename it, move it to another day or time, change notes, subject, room and so on. Only the fields you pass change; pass "" to clear an optional field. ' +
    'Fields: task: title, date, time, notes. assignment: title, due, subject, notes. exam: series, title, date, start, end, room, syllabus, subject. idea: text.',
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: TARGETS, description: 'What it is' },
      id: strProp(ID_HELP),
      ...Object.fromEntries(ALL_FIELDS.map((f) => [f, strProp(Object.values(FIELDS).find((x) => x[f])![f])])),
    },
    required: ['type', 'id'],
    additionalProperties: false,
  },
  annotations: CHANGE,
  async run(a, ctx) {
    const target = s(a.type) as Target;
    if (!TARGETS.includes(target)) return text(`type must be one of ${TARGETS.join(', ')}.`, true);
    if (!s(a.id).trim()) return text('Give the id of the item.', true);
    const changes: Record<string, string> = {};
    const wrong: string[] = [];
    for (const f of ALL_FIELDS) {
      if (typeof a[f] !== 'string') continue;
      if (!(f in FIELDS[target])) wrong.push(f);
      else changes[f] = (a[f] as string).trim();
    }
    if (wrong.length) return text(`A ${target} has no ${wrong.join(', ')} field. It has: ${Object.keys(FIELDS[target]).join(', ')}.`, true);
    if (!Object.keys(changes).length) return text(`Nothing to change. A ${target} has: ${Object.keys(FIELDS[target]).join(', ')}.`, true);
    for (const f of ['date', 'due']) if (changes[f] && !isRealDate(changes[f])) return text(`"${changes[f]}" isn't a date; use YYYY-MM-DD.`, true);
    for (const f of ['time', 'start', 'end']) {
      if (!changes[f]) continue;
      const t = normTime(changes[f]);
      if (!t) return text(`"${changes[f]}" isn't a time; use 24-hour HH:mm.`, true);
      changes[f] = t;
    }
    for (const f of ['title', 'text', 'series', 'date', 'due']) if (changes[f] === '') return text(`${f} can't be empty.`, true);
    const r = await resolveTarget(ctx, target, s(a.id));
    if (r.queued) {
      // Still waiting: change the queued addition itself.
      const ok = await ctx.store.patch(r.queued.id, changes);
      if (ok) return text(`Changed ${describe(r.queued)} (still waiting to sync): ${Object.entries(changes).map(([k, v]) => `${k} → ${v || '(cleared)'}`).join(', ')}.`);
    }
    const { snapshot } = await ctx.store.read();
    const what = Object.entries(changes).map(([k, v]) => `${k} → ${v || '(cleared)'}`).join(', ');
    return queue(ctx, { kind: 'update', target, targetId: r.appId, changes }, `edit ${labelOf(snapshot, target, r.appId)}: ${what}`, r.note);
  },
};

const remove: Tool = {
  name: 'bovi_delete',
  title: 'Delete a task, assignment, exam or idea',
  description:
    'Deletes an item from BOVI for good (deleting an exam also deletes its planned revision sessions). Works for items the user made in the app too, so only delete what the user asked to delete. To finish a task or assignment, use bovi_complete instead.',
  inputSchema: {
    type: 'object',
    properties: { type: { type: 'string', enum: TARGETS, description: 'What it is' }, id: strProp(ID_HELP) },
    required: ['type', 'id'],
    additionalProperties: false,
  },
  annotations: DELETE,
  async run(a, ctx) {
    const target = s(a.type) as Target;
    if (!TARGETS.includes(target)) return text(`type must be one of ${TARGETS.join(', ')}.`, true);
    if (!s(a.id).trim()) return text('Give the id of the item.', true);
    const r = await resolveTarget(ctx, target, s(a.id));
    if (r.queued && (await ctx.store.cancel(r.queued.id))) return text(`Took back ${describe(r.queued)}: it hadn't reached BOVI yet, so nothing was added.`);
    const { snapshot } = await ctx.store.read();
    return queue(ctx, { kind: 'delete', target, targetId: r.appId }, `delete ${labelOf(snapshot, target, r.appId)}`, r.note);
  },
};

// ---------- college records ----------

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Checks a subject against the last snapshot so typos fail now rather than on sync. */
function subjectError(snap: Snapshot | null, q: string): string | null {
  const hit = findSubject(snap, q);
  return hit === 'unknown' ? `No subject "${q}" in BOVI. Subjects: ${subjectList(snap)}.` : null;
}

const setAttendance: Tool = {
  name: 'bovi_set_attendance',
  title: 'Update attendance from the college portal',
  description:
    "Sets the user's official attendance per subject, as read from their college portal (e.g. from a screenshot they share). Same format as BOVI's portal import: generated_on is the date the figures are valid for; for each subject give the code and/or name, classes conducted and present, and optionally the absent dates. " +
    "Subjects must already exist in BOVI (matched by code, then name); if one doesn't match, nothing is changed. Classes the user marks in BOVI after generated_on add on top.",
  inputSchema: {
    type: 'object',
    properties: {
      generated_on: strProp('Date the portal figures are valid for, YYYY-MM-DD'),
      subjects: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            subject_code: strProp('Course code, e.g. BCS301'),
            subject_name: strProp('Subject name'),
            classes_conducted: { type: 'integer', minimum: 0 },
            classes_present: { type: 'integer', minimum: 0 },
            classes_remaining: { type: 'integer', minimum: 0, description: 'Optional' },
            faculty: strProp('Optional'),
            absent_records: { type: 'array', description: 'Optional list of absences', items: { type: 'object', properties: { date: strProp('YYYY-MM-DD'), time: strProp('Class time, optional') }, required: ['date'] } },
          },
          required: ['classes_conducted', 'classes_present'],
        },
      },
    },
    required: ['generated_on', 'subjects'],
    additionalProperties: false,
  },
  annotations: CHANGE,
  async run(a, ctx) {
    const asOf = s(a.generated_on).trim();
    if (!isRealDate(asOf)) return text(`"${asOf}" isn't a date; use YYYY-MM-DD.`, true);
    const subjects = arr(a.subjects);
    if (!subjects.length) return text('Give at least one subject.', true);
    for (const x of subjects) {
      const label = s(x.subject_code) || s(x.subject_name);
      if (!label) return text('Each subject needs a subject_code or subject_name.', true);
      if (!num(x.classes_conducted) || !num(x.classes_present)) return text(`${label}: classes_conducted and classes_present must be numbers.`, true);
      if ((x.classes_present as number) > (x.classes_conducted as number)) return text(`${label}: present (${x.classes_present}) is more than conducted (${x.classes_conducted}).`, true);
      for (const r of arr(x.absent_records)) if (!isRealDate(s(r.date))) return text(`${label}: absence date "${s(r.date)}" isn't YYYY-MM-DD.`, true);
    }
    const portal = { generated_on: asOf, source: 'Claude', subjects };
    const summary = subjects.map((x) => `${s(x.subject_code) || s(x.subject_name)} ${x.classes_present}/${x.classes_conducted}`).join(', ');
    return queue(ctx, { kind: 'attendance', portal }, `attendance as of ${asOf}: ${summary}`);
  },
};

const setMark: Tool = {
  name: 'bovi_set_mark',
  title: 'Record a marks entry',
  description:
    'Records an internal-assessment mark for a subject in BOVI (shown in the Study tab marks and charts), e.g. IA1 31/40 or Lab record 18/20. If the subject already has an entry with that label, it is updated. For IPCC subjects (BMSIT 2025 scheme calculator) use bovi_set_ipcc instead.',
  inputSchema: {
    type: 'object',
    properties: {
      subject: strProp('Subject name, short name or code as in BOVI'),
      label: strProp('What it is, e.g. IA1, IA2, Quiz 1, Lab record'),
      scored: { type: 'number', minimum: 0 },
      outOf: { type: 'number', exclusiveMinimum: 0 },
    },
    required: ['subject', 'label', 'scored', 'outOf'],
    additionalProperties: false,
  },
  annotations: CHANGE,
  async run(a, ctx) {
    const subject = s(a.subject).trim();
    const label = s(a.label).trim();
    if (!subject || !label) return text('Give the subject and a label like IA1.', true);
    if (!num(a.scored) || !num(a.outOf) || (a.outOf as number) <= 0) return text('scored and outOf must be numbers, outOf above 0.', true);
    if ((a.scored as number) < 0 || (a.scored as number) > (a.outOf as number)) return text(`scored must be between 0 and ${a.outOf}.`, true);
    const { snapshot } = await ctx.store.read();
    const err = subjectError(snapshot, subject);
    if (err) return text(err, true);
    return queue(ctx, { kind: 'mark', subject, label: label.slice(0, 60), scored: a.scored, outOf: a.outOf }, `${label} ${a.scored}/${a.outOf} for ${subject}`);
  },
};

const IPCC_FIELDS: Record<string, [number, string]> = {
  ia1: [40, 'IA test 1, out of 40'],
  ia2: [40, 'IA test 2, out of 40'],
  labTest: [50, 'Lab test, out of 50'],
  seeTheory: [80, 'Semester-end theory exam, out of 80'],
  seeLab: [50, 'Semester-end lab exam, out of 50'],
};

const setIpcc: Tool = {
  name: 'bovi_set_ipcc',
  title: 'Update IPCC marks',
  description:
    "Sets marks in BOVI's IPCC calculator (BMSIT 2025 scheme, integrated theory + lab subjects) for one subject. Only the fields you pass change; pass null to set one back to pending. labExp replaces the whole list of lab experiment scores (each out of 30). BOVI then works out CIE, SEE, total, pass/fail and the SEE theory marks needed; bovi_exams shows them.",
  inputSchema: {
    type: 'object',
    properties: {
      subject: strProp('Subject name, short name or code as in BOVI'),
      ...Object.fromEntries(Object.entries(IPCC_FIELDS).map(([k, [max, d]]) => [k, { type: ['number', 'null'], minimum: 0, maximum: max, description: d }])),
      labExp: { type: 'array', items: { type: 'number', minimum: 0, maximum: 30 }, description: 'Every lab experiment score so far, each out of 30' },
    },
    required: ['subject'],
    additionalProperties: false,
  },
  annotations: CHANGE,
  async run(a, ctx) {
    const subject = s(a.subject).trim();
    if (!subject) return text('Give the subject.', true);
    const marks: Json = {};
    for (const [k, [max]] of Object.entries(IPCC_FIELDS)) {
      if (!(k in a)) continue;
      if (a[k] === null) marks[k] = null;
      else if (!num(a[k]) || (a[k] as number) < 0 || (a[k] as number) > max) return text(`${k} must be a number from 0 to ${max}, or null.`, true);
      else marks[k] = a[k];
    }
    if ('labExp' in a) {
      if (!Array.isArray(a.labExp) || a.labExp.some((x) => !num(x) || x < 0 || x > 30)) return text('labExp must be a list of numbers from 0 to 30.', true);
      marks.labExp = a.labExp;
    }
    if (!Object.keys(marks).length) return text(`Nothing to set. Fields: ${[...Object.keys(IPCC_FIELDS), 'labExp'].join(', ')}.`, true);
    const { snapshot } = await ctx.store.read();
    const err = subjectError(snapshot, subject);
    if (err) return text(err, true);
    const what = Object.entries(marks).map(([k, v]) => `${k} ${v === null ? 'pending' : Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join(', ');
    return queue(ctx, { kind: 'ipcc', subject, marks }, `IPCC marks for ${subject}: ${what}`);
  },
};

export const TOOLS: Tool[] = [overview, timetable, attendance, exams, tasks, projects, everything, pending, addTask, addAssignment, addExam, addIdea, addProject, complete, update, remove, setAttendance, setMark, setIpcc];

export function listTools() {
  return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } }));
}

export async function callTool(name: string, args: unknown, ctx: Ctx): Promise<ToolResult | null> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  const a = args && typeof args === 'object' && !Array.isArray(args) ? (args as Json) : {};
  try {
    return await tool.run(a, ctx);
  } catch (e) {
    return text(`Something went wrong: ${e instanceof Error ? e.message : String(e)}`, true);
  }
}
