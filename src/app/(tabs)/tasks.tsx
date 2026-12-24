import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { EmptyText, KeyboardScroll, SectionTitle, shortDate } from '@/components/ui';
import { useCollege } from '@/hooks/useCollege';
import { useHabits } from '@/hooks/useHabits';
import { useNow } from '@/hooks/useNow';
import { useTheme } from '@/hooks/useTheme';
import { toDateKey } from '@/lib/dates';
import { allTodos, setTodoDone } from '@/lib/todos';
import type { Todo } from '@/lib/types';
import type { Assignment } from '@/lib/college';

export default function AssignmentsScreen() {
  const theme = useTheme();
  const c = useCollege();
  const h = useHabits();
  const today = toDateKey(useNow());
  const todos = allTodos(h.state, today);
  const open = c.college.assignments.filter((a) => !a.done).sort((a, b) => a.due.localeCompare(b.due));
  const done = c.college.assignments.filter((a) => a.done).sort((a, b) => b.due.localeCompare(a.due));

  const row = (a: Assignment) => {
    const subject = c.college.subjects.find((s) => s.id === a.subjectId);
    const overdue = !a.done && a.due < today;
    return (
      <View key={a.id} style={[styles.row, { backgroundColor: theme.surface, borderColor: overdue ? theme.danger : theme.border }]}>
        <Pressable
          onPress={() => c.toggleAssignment(a.id)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: a.done }}
          accessibilityLabel={a.title}
          style={[styles.check, { borderColor: theme.primary, backgroundColor: a.done ? theme.primary : 'transparent' }]}
        >
          {a.done ? <Ionicons name="checkmark" size={16} color={theme.onPrimary} /> : null}
        </Pressable>
        <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/college/assignment/[id]', params: { id: a.id } })} accessibilityRole="button" accessibilityHint="Edit assignment">
          <Text style={[styles.title, { color: a.done ? theme.muted : theme.text }, a.done && styles.strike]}>{a.title}</Text>
          <Text style={{ color: overdue ? theme.danger : theme.muted }}>
            {overdue ? 'Overdue · ' : ''}Due {shortDate(a.due)}
            {subject ? ` · ${subject.short}` : ''}
          </Text>
        </Pressable>
      </View>
    );
  };

  // To-dos (from the calendar, quick add or the Claude connector), not just assignments.
  const todoRow = (t: Todo, overdue: boolean) => {
    const when = `${t.date === today ? 'Today' : shortDate(t.date)}${t.time ? ` · ${t.time}` : ''}`;
    return (
      <View key={t.id} style={[styles.row, { backgroundColor: theme.surface, borderColor: overdue ? theme.danger : theme.border }]}>
        <Pressable
          onPress={() => h.apply((s) => setTodoDone(s, t.id, !t.done, Date.now()))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: t.done }}
          accessibilityLabel={t.title}
          style={[styles.check, { borderRadius: 13, borderColor: theme.accent, backgroundColor: t.done ? theme.accent : 'transparent' }]}
        >
          {t.done ? <Ionicons name="checkmark" size={16} color={theme.background} /> : null}
        </Pressable>
        <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/task/[id]', params: { id: t.id } })} accessibilityRole="button" accessibilityHint="Edit task">
          <Text style={[styles.title, { color: t.done ? theme.muted : theme.text }, t.done && styles.strike]}>{t.title}</Text>
          <Text style={{ color: overdue ? theme.danger : theme.muted }}>
            {overdue ? 'Overdue · ' : ''}
            {when}
          </Text>
        </Pressable>
      </View>
    );
  };

  return (
    <KeyboardScroll style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <SectionTitle>{`To-dos · ${todos.open.length}`}</SectionTitle>
      {todos.open.length === 0 ? <EmptyText>No open to-dos.</EmptyText> : todos.open.map(({ todo, overdue }) => todoRow(todo, overdue))}
      <Button title="Add task" variant="plain" onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new' } })} />

      <SectionTitle>{`Assignments · ${open.length}`}</SectionTitle>
      {open.length === 0 ? <EmptyText>No open assignments.</EmptyText> : open.map(row)}
      <Button title="Add assignment" onPress={() => router.push({ pathname: '/college/assignment/[id]', params: { id: 'new' } })} />
      {done.length || todos.recentlyDone.length ? <SectionTitle>Done</SectionTitle> : null}
      {todos.recentlyDone.map((t) => todoRow(t, false))}
      {done.map(row)}
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  check: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '600' },
  strike: { textDecorationLine: 'line-through' },
});
