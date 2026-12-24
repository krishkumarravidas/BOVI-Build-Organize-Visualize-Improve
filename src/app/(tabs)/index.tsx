import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CalendarAccessNotice } from '@/components/CalendarAccessNotice';
import { MonthCalendar } from '@/components/MonthCalendar';
import { PhoneUseCard } from '@/components/PhoneUseCard';
import { KeyboardScroll } from '@/components/ui';
import { useCalendarEvents } from '@/hooks/useCalendarEvents';
import { newId, useCollege } from '@/hooks/useCollege';
import { useHabits } from '@/hooks/useHabits';
import { useHourlyScreenTime } from '@/hooks/useHourlyScreenTime';
import { useNow } from '@/hooks/useNow';
import { useProjects } from '@/hooks/useProjects';
import { useSettings } from '@/hooks/useSettings';
import { useTheme } from '@/hooks/useTheme';
import { dayMarks, type DayMark } from '@/lib/calendarMonth';
import { countdownLabel, upcomingExams } from '@/lib/college';
import { markSession } from '@/lib/courses';
import { addDays, fromDateKey, toDateKey } from '@/lib/dates';
import { gamedevDueOn, setLaunchItem } from '@/lib/gamedev';
import { habitsForDay, isCompleted } from '@/lib/habits';
import { buildTimeline, type TimelineItem } from '@/lib/timeline';
import { timelinePress } from '@/lib/timelineNav';
import { setTodoDone, untimedTodos, upsertTodo } from '@/lib/todos';
import type { DateKey } from '@/lib/types';
import { mix } from '@/theme/contrast';

const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export default function CalendarScreen() {
  const theme = useTheme();
  // Re-renders on focus, on returning to the app and at midnight, so "today" moves on by itself.
  const nowDate = useNow();
  const today = toDateKey(nowDate);
  // The shown day follows today until you pick another one; picking today follows again.
  const [dayPicked, setDayPicked] = useState<DateKey | null>(null);
  const day = dayPicked ?? today;
  const setDay = (next: DateKey) => setDayPicked(next === today ? null : next);
  // The month shown follows the picked day; the arrows move it without changing the day.
  const [monthOffset, setMonthOffset] = useState<{ base: DateKey; delta: number } | null>(null);
  const dayDate = fromDateKey(day);
  const delta = monthOffset && monthOffset.base === day ? monthOffset.delta : 0;
  const shown = new Date(dayDate.getFullYear(), dayDate.getMonth() + delta, 1);
  const year = shown.getFullYear();
  const month = shown.getMonth();
  const gridStart = toDateKey(new Date(year, month, 1));
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const { state, toggle, apply: applyHabits } = useHabits();
  const { college, toggleStudy, toggleAssignment } = useCollege();
  const projects = useProjects();
  // Events for the whole month shown, and for the picked day if it's outside it.
  const calendar = useCalendarEvents(daysInMonth, gridStart);
  const dayCalendar = useCalendarEvents(1, day);
  const hourly = useHourlyScreenTime(day);
  const { settings } = useSettings();

  // (The React Compiler memoises these.)
  const sources = { events: calendar.events, blocks: state.blocks, habitState: state, college, courses: projects.state.courses };
  const timeline = buildTimeline(day, { ...sources, events: dayCalendar.events });
  const monthMarks = new Map<DateKey, DayMark[]>();
  for (let i = 0; i < daysInMonth; i++) {
    const d = addDays(gridStart, i);
    monthMarks.set(d, dayMarks(buildTimeline(d, sources), state, d));
  }
  const marksFor = (d: DateKey) => monthMarks.get(d) ?? [];

  const toggleTask = (id: string, done: boolean) => applyHabits((s) => setTodoDone(s, id, done, Date.now()));
  const applyProjects = projects.apply;
  const toggleCourse = (courseId: string, slotId: string, date: DateKey, done: boolean) =>
    applyProjects((s) => ({ ...s, courses: (s.courses ?? []).map((c) => (c.id === courseId ? markSession(c, date, slotId, done ? 'done' : null) : c)) }));
  const press = (item: TimelineItem) => {
    const itemDay = toDateKey(item.start);
    if (item.kind === 'habit') toggle(item.habitId, itemDay, !item.done);
    else if (item.kind === 'study') toggleStudy(item.studyId);
    else if (item.kind === 'task') toggleTask(item.taskId, !item.done);
    else if (item.kind === 'course') toggleCourse(item.courseId, item.slotId, itemDay, !item.done);
    else timelinePress(item, itemDay)?.();
  };

  const [quickTask, setQuickTask] = useState('');
  const addQuickTask = () => {
    const title = quickTask.trim();
    if (!title) return;
    applyHabits((s) => upsertTodo(s, { id: newId(), title, date: day, done: false }));
    setQuickTask('');
  };

  const untimedHabits = habitsForDay(state, day).filter((h) => !h.reminderTime);
  const todos = untimedTodos(state, day, today);
  const due = college.assignments.filter((a) => a.due === day);
  const allDayEvents = timeline.allDay.filter((e) => !e.id.startsWith('assignment:'));
  const gamedev = gamedevDueOn(projects.state, day);
  const soonExam = day === today ? upcomingExams(college, today).find((e) => e.daysAway <= 3) : undefined;
  const nowMs = nowDate.getTime();

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardScroll contentContainerStyle={styles.scroll}>
        <MonthCalendar
          year={year}
          month={month}
          selected={day}
          today={today}
          marks={marksFor}
          onSelect={(d) => {
            setDay(d);
            setMonthOffset(null);
          }}
          onMonth={(d) => setMonthOffset({ base: day, delta: delta + d })}
        />

        <View style={styles.dayHead}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.dayTitle, { color: theme.text }]}>
              {day === today ? 'Today' : dayDate.toLocaleDateString(undefined, { weekday: 'long' })}
            </Text>
            <Text style={{ color: theme.muted }}>{dayDate.toLocaleDateString(undefined, { weekday: day === today ? 'long' : undefined, day: 'numeric', month: 'long', year: dayDate.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}</Text>
          </View>
          {day !== today || delta !== 0 ? (
            <Pressable
              onPress={() => {
                setDay(today);
                setMonthOffset(null);
              }}
              accessibilityRole="button"
              style={[styles.todayBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
            >
              <Text style={{ color: theme.text, fontWeight: '700' }}>Today</Text>
            </Pressable>
          ) : null}
        </View>

        {soonExam ? (
          <Pressable
            onPress={() => router.push({ pathname: '/college/exam/[id]', params: { id: soonExam.exam.id } })}
            accessibilityRole="button"
            style={[styles.banner, { backgroundColor: mix(theme.background, theme.danger, 0.13) }]}
          >
            <Ionicons name="alert-circle" size={18} color={theme.danger} />
            <Text style={{ color: theme.text, flex: 1 }} numberOfLines={2}>
              {soonExam.exam.series} {soonExam.title}: {countdownLabel(soonExam.daysAway).toLowerCase()}
              {soonExam.exam.start ? ` at ${soonExam.exam.start}` : ''}
              {soonExam.clashes.length ? ` · clashes with ${soonExam.clashes.join(', ')}` : ''}
            </Text>
          </Pressable>
        ) : null}

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.muted }]}>
            SCHEDULE · {timeline.items.length} {timeline.items.length === 1 ? 'ITEM' : 'ITEMS'}
          </Text>
          {allDayEvents.map((e) => (
            <View key={e.id} style={styles.itemRow}>
              <Text style={[styles.timeCol, { color: theme.muted }]}>All day</Text>
              <View style={[styles.bar, { backgroundColor: e.id.startsWith('exam:') ? theme.danger : theme.primary }]} />
              <Text style={{ flex: 1, color: theme.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>
                {e.title}
              </Text>
            </View>
          ))}
          {timeline.items.length === 0 && !allDayEvents.length ? <Text style={{ color: theme.muted }}>Nothing scheduled.</Text> : null}
          {timeline.items.map((item) => (
            <ItemRow
              key={item.key}
              item={item}
              now={day === today && item.start.getTime() <= nowMs && item.kind !== 'habit' && item.end.getTime() > nowMs}
              onPress={() => press(item)}
              onLongPress={item.kind === 'task' ? () => router.push({ pathname: '/task/[id]', params: { id: item.taskId } }) : undefined}
            />
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.muted }]}>TO DO</Text>
          {todos.map(({ todo, overdue }) => (
            <CheckRow
              key={todo.id}
              label={todo.title}
              hint={overdue ? `from ${fromDateKey(todo.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Task'}
              done={todo.done}
              danger={overdue}
              onPress={() => toggleTask(todo.id, !todo.done)}
              onLongPress={() => router.push({ pathname: '/task/[id]', params: { id: todo.id } })}
            />
          ))}
          {untimedHabits.map((h) => {
            const isDone = isCompleted(state, h.id, day);
            return <CheckRow key={h.id} label={h.name} hint="Habit" done={isDone} onPress={() => toggle(h.id, day, !isDone)} />;
          })}
          {due.map((a) => (
            <CheckRow key={a.id} label={a.title} hint="Due" done={a.done} onPress={() => toggleAssignment(a.id)} danger />
          ))}
          {gamedev.map((g) =>
            g.kind === 'jam' ? (
              <Text key={g.key} style={{ color: theme.text, fontWeight: '600' }} numberOfLines={1} onPress={() => router.push('/gamedev/jams')}>
                <Text style={{ color: theme.accent }}>● </Text>
                {g.title} <Text style={{ color: theme.muted, fontWeight: '400' }}>· jam starts {fmtTime(new Date(g.start))}</Text>
              </Text>
            ) : (
              <CheckRow
                key={g.key}
                label={g.title}
                hint={`${g.project} · ${g.kind === 'milestone' ? 'milestone' : 'Steam launch'}`}
                done={g.done}
                onPress={() =>
                  g.kind === 'milestone'
                    ? projects.toggleMilestone(g.projectId, g.id)
                    : projects.apply((s) => setLaunchItem(s, g.projectId, g.id, { done: !g.done }, Date.now()))
                }
              />
            ),
          )}
          {!todos.length && !untimedHabits.length && !due.length && !gamedev.length ? <Text style={{ color: theme.muted }}>Nothing to do yet. Add a task below.</Text> : null}
          <View style={styles.quickRow}>
            <TextInput
              value={quickTask}
              onChangeText={setQuickTask}
              onSubmitEditing={addQuickTask}
              placeholder="+ Add a task"
              placeholderTextColor={theme.muted}
              accessibilityLabel="Add a task"
              returnKeyType="done"
              style={[styles.quickInput, { color: theme.text, borderColor: theme.border }]}
            />
            <Pressable
              onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new', date: day } })}
              accessibilityRole="button"
              accessibilityLabel="Add a task with a time"
              hitSlop={8}
            >
              <Ionicons name="time-outline" size={22} color={theme.primary} />
            </Pressable>
          </View>
        </View>

        <CalendarAccessNotice access={calendar.access} onRequest={calendar.requestAccess} />
        <PhoneUseCard data={hourly} isToday={day === today} limitMin={settings.screenTimeLimitMin} />
      </KeyboardScroll>

      <Pressable
        onPress={() => router.push({ pathname: '/add', params: { date: day } })}
        accessibilityRole="button"
        accessibilityLabel="Add"
        style={[styles.fab, { backgroundColor: theme.primary }]}
      >
        <Ionicons name="add" size={30} color={theme.onPrimary} />
      </Pressable>
    </View>
  );
}

function ItemRow({ item, now, onPress, onLongPress }: { item: TimelineItem; now: boolean; onPress: () => void; onLongPress?: () => void }) {
  const theme = useTheme();
  const color =
    item.kind === 'class' ? item.color || theme.primary : item.kind === 'course' ? item.color : item.kind === 'exam' ? theme.danger : item.kind === 'event' ? theme.primary : theme.accent;
  const kind =
    item.kind === 'class' ? item.room || 'Class' : item.kind === 'exam' ? 'Exam' : item.kind === 'event' ? item.location || 'Calendar' : item.kind === 'study' ? 'Revision' : item.kind === 'course' ? 'Course' : item.kind === 'habit' ? 'Habit' : item.kind === 'task' ? 'Task' : 'Schedule';
  const checkable = item.kind === 'habit' || item.kind === 'study' || item.kind === 'task' || item.kind === 'course';
  const done = checkable && item.done;
  const endLabel = item.kind === 'habit' ? '' : fmtTime(item.end);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${fmtTime(item.start)}${endLabel ? ` to ${endLabel}` : ''}, ${kind}${done ? ', done' : ''}${now ? ', now' : ''}`}
      style={[styles.itemRow, now && { backgroundColor: mix(theme.surface, theme.accent, 0.1), borderRadius: 10, marginHorizontal: -6, paddingHorizontal: 6 }]}
    >
      <View style={styles.timeColWrap}>
        <Text style={[styles.timeCol, { color: theme.text }]}>{fmtTime(item.start)}</Text>
        {endLabel ? <Text style={[styles.timeCol, { color: theme.muted, fontWeight: '400' }]}>{endLabel}</Text> : null}
      </View>
      <View style={[styles.bar, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={[{ color: done ? theme.muted : theme.text, fontWeight: '600', fontSize: 15 }, done && styles.strike]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>
          {now ? 'Now · ' : ''}
          {kind}
          {item.kind !== 'habit' && item.conflict ? ' · overlaps' : ''}
        </Text>
      </View>
      {checkable ? <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={done ? theme.accent : theme.muted} /> : null}
    </Pressable>
  );
}

function CheckRow({ label, hint, done, onPress, onLongPress, danger }: { label: string; hint: string; done: boolean; onPress: () => void; onLongPress?: () => void; danger?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`${label}, ${hint}`} style={styles.itemRow}>
      <View style={[styles.check, { borderColor: danger ? theme.danger : theme.primary, backgroundColor: done ? (danger ? theme.danger : theme.primary) : 'transparent' }]}>
        {done ? <Ionicons name="checkmark" size={16} color={theme.background} /> : null}
      </View>
      <Text style={[{ flex: 1, color: done ? theme.muted : theme.text, fontSize: 15 }, done && styles.strike]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ color: danger && !done ? theme.danger : theme.muted, fontSize: 12 }}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 12, paddingBottom: 96, gap: 12 },
  dayHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, marginTop: 2 },
  dayTitle: { fontSize: 24, fontWeight: '800' },
  todayBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  cardTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 2 },
  timeColWrap: { width: 62 },
  timeCol: { fontSize: 12, fontWeight: '700', width: 62 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, minHeight: 30 },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  quickInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  strike: { textDecorationLine: 'line-through' },
  fab: { position: 'absolute', right: 18, bottom: 18, width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});
