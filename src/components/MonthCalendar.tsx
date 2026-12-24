import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { monthGrid } from '@/lib/attendanceHistory';
import type { DayMark } from '@/lib/calendarMonth';
import { fromDateKey } from '@/lib/dates';
import type { DateKey } from '@/lib/types';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * A plain month calendar: tap a day to pick it; the arrows change the month.
 * Dots under a day: red for an exam, dark for something due, green for an event or session.
 */
export function MonthCalendar({
  year,
  month,
  selected,
  today,
  marks,
  onSelect,
  onMonth,
}: {
  year: number;
  month: number;
  selected: DateKey;
  today: DateKey;
  marks: (day: DateKey) => DayMark[];
  onSelect: (day: DateKey) => void;
  onMonth: (delta: number) => void;
}) {
  const theme = useTheme();
  const markColor: Record<DayMark, string> = { exam: theme.danger, due: theme.text, event: theme.accent };
  const title = new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          {title}
        </Text>
        <Pressable onPress={() => onMonth(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous month" style={styles.arrow}>
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </Pressable>
        <Pressable onPress={() => onMonth(1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Next month" style={styles.arrow}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </Pressable>
      </View>

      <View style={styles.row}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={[styles.weekday, { color: theme.muted }]}>
            {d}
          </Text>
        ))}
      </View>

      <View>
        {monthGrid(year, month).map((week, wi) => (
          <View key={wi} style={styles.row}>
            {week.map((day, di) => {
              if (!day) return <View key={di} style={styles.cell} />;
              const isSel = day === selected;
              const isToday = day === today;
              const dots = marks(day);
              const n = fromDateKey(day).getDate();
              return (
                <Pressable
                  key={day}
                  onPress={() => onSelect(day)}
                  style={styles.cell}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSel }}
                  accessibilityLabel={`${fromDateKey(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${isToday ? ', today' : ''}${dots.length ? `, ${dots.map((m) => (m === 'exam' ? 'exam' : m === 'due' ? 'something due' : 'event')).join(', ')}` : ''}`}
                >
                  <View
                    style={[
                      styles.num,
                      isSel ? { backgroundColor: theme.primary } : isToday ? { borderWidth: 1.5, borderColor: theme.danger } : null,
                    ]}
                  >
                    <Text style={{ color: isSel ? theme.onPrimary : isToday ? theme.danger : theme.text, fontWeight: isSel || isToday ? '800' : '500', fontSize: 15 }}>{n}</Text>
                  </View>
                  <View style={styles.dots}>
                    {dots.map((m) => (
                      <View key={m} style={[styles.dot, { backgroundColor: markColor[m] }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingTop: 12, paddingBottom: 6 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, marginBottom: 8 },
  title: { flex: 1, fontSize: 20, fontWeight: '800' },
  arrow: { padding: 6, marginLeft: 4 },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, minHeight: 50 },
  num: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 3 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
