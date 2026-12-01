/**
 * Study tab charts. Single-series charts use one colour (no legend needed); per-subject bars use
 * each subject's own colour with its name written next to the bar, so nothing is colour-only.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { Chip, ChipRow, shortDate } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import type { CollegeState } from '@/lib/college';
import { addDays, fromDateKey } from '@/lib/dates';
import { heatmapWeeks } from '@/lib/gamedev';
import type { ProjectsState } from '@/lib/projects';
import type { Readiness } from '@/lib/readiness';
import { studyBySubject } from '@/lib/study';
import { DAY_PARTS, studyByDayPart, studyDayMap, studyLevel, studySessionStats, weeklyStudy } from '@/lib/studyStats';
import { hours } from '@/lib/summary';
import type { DateKey } from '@/lib/types';
import { radius } from '@/theme/colors';

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
] as const;

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.panelHead}>
        <Text style={[styles.panelTitle, { color: theme.muted }]}>{title.toUpperCase()}</Text>
        {sub ? <Text style={{ color: theme.muted, fontSize: 12 }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

// ---------- heatmap ----------

export function StudyHeatmap({ projects, today, weeks = 17 }: { projects: ProjectsState; today: DateKey; weeks?: number }) {
  const theme = useTheme();
  const cols = heatmapWeeks(today, weeks);
  const days = studyDayMap(projects, cols[0][0], today);
  const [picked, setPicked] = useState<DateKey | null>(null);
  const shades = [theme.raised, `${theme.accent}40`, `${theme.accent}80`, `${theme.accent}C0`, theme.accent];
  const cell = 14;
  const gap = 3;
  const active = [...days.values()].filter((m) => m > 0).length;
  return (
    <Panel title="Study days" sub={`${active} of ${weeks * 7} days`}>
      <View style={styles.heatWrap}>
        {cols.map((col, x) => (
          <View key={x} style={{ gap }}>
            {col.map((d) => {
              if (d > today) return <View key={d} style={{ width: cell, height: cell }} />;
              const m = days.get(d) ?? 0;
              return (
                <Pressable
                  key={d}
                  onPress={() => setPicked(picked === d ? null : d)}
                  accessibilityRole="button"
                  accessibilityLabel={`${shortDate(d)}: ${m ? hours(m) : 'no study'}`}
                  hitSlop={2}
                  style={{ width: cell, height: cell, borderRadius: 3, backgroundColor: shades[studyLevel(m)], borderWidth: d === today || d === picked ? 1.5 : 0, borderColor: theme.text }}
                />
              );
            })}
          </View>
        ))}
      </View>
      <View style={styles.legendRow}>
        <Text style={{ color: theme.muted, fontSize: 12, flex: 1 }} accessibilityLiveRegion="polite">
          {picked ? `${shortDate(picked)}: ${days.get(picked) ? hours(days.get(picked)!) : 'no study'}` : 'Tap a day'}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 11 }}>0</Text>
        {shades.map((c, i) => (
          <View key={i} style={{ width: 11, height: 11, borderRadius: 2, backgroundColor: c }} />
        ))}
        <Text style={{ color: theme.muted, fontSize: 11 }}>2h+</Text>
      </View>
    </Panel>
  );
}

// ---------- weekly trend ----------

export function WeeklyTrend({ projects, today }: { projects: ProjectsState; today: DateKey }) {
  const theme = useTheme();
  const weeks = weeklyStudy(projects, today, 8);
  const max = Math.max(60, ...weeks.map((w) => w.minutes));
  // Open on this week, or the latest week with study if this week is still empty.
  const latest = weeks.reduce((acc, w, i) => (w.minutes > 0 ? i : acc), weeks.length - 1);
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked ?? (weeks[weeks.length - 1].minutes > 0 ? weeks.length - 1 : latest);
  const setSel = setPicked;
  const H = 96;
  const avg = Math.round(weeks.slice(0, -1).reduce((a, w) => a + w.minutes, 0) / Math.max(1, weeks.length - 1));
  const w = weeks[sel];
  return (
    <Panel title="Hours per week" sub={`avg ${hours(avg)}`}>
      <Text style={{ color: theme.text, fontWeight: '600' }} accessibilityLiveRegion="polite">
        {sel === weeks.length - 1 ? 'This week' : `Week of ${shortDate(w.start)}`}: {hours(w.minutes)}
      </Text>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
        {avg > 0 ? <View pointerEvents="none" style={[styles.avgLine, { bottom: (avg / max) * H, borderColor: theme.muted }]} /> : null}
        {weeks.map((wk, i) => (
          <Pressable key={wk.start} onPress={() => setSel(i)} style={{ flex: 1, height: H, justifyContent: 'flex-end' }} accessibilityRole="button" accessibilityLabel={`Week of ${shortDate(wk.start)}: ${hours(wk.minutes)}`}>
            <View style={{ height: wk.minutes ? Math.max(3, (wk.minutes / max) * H) : 2, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: wk.minutes ? theme.text : theme.border, opacity: i === sel ? 1 : 0.5 }} />
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={{ color: theme.muted, fontSize: 11 }}>{shortDate(weeks[0].start)}</Text>
        <Text style={{ color: theme.muted, fontSize: 11 }}>- - average</Text>
        <Text style={{ color: theme.muted, fontSize: 11 }}>this week</Text>
      </View>
    </Panel>
  );
}

// ---------- range-based panels ----------

export function StudyBreakdown({ projects, college, today }: { projects: ProjectsState; college: CollegeState; today: DateKey }) {
  const theme = useTheme();
  const [range, setRange] = useState<number>(30);
  const toMs = fromDateKey(addDays(today, 1)).getTime();
  const fromMs = fromDateKey(addDays(today, -(range - 1))).getTime();
  const stats = studySessionStats(projects, fromMs, toMs);
  const bySubject = [...studyBySubject(projects, fromMs, toMs).entries()].sort((a, b) => b[1] - a[1]);
  const parts = studyByDayPart(projects, fromMs, toMs);
  const maxPart = Math.max(1, ...parts);
  const topPart = parts.indexOf(Math.max(...parts));
  const subject = (id: string) => college.subjects.find((s) => s.id === id);
  // Subjects you haven't studied in this range at all (worth a nudge).
  const untouched = college.subjects.filter((s) => !bySubject.some(([id]) => id === s.id));

  return (
    <View style={{ gap: 10 }}>
      <ChipRow>
        {RANGES.map((r) => (
          <Chip key={r.days} label={r.label} selected={range === r.days} onPress={() => setRange(r.days)} />
        ))}
      </ChipRow>

      <View style={styles.tiles}>
        {[
          { label: 'Total', value: hours(stats.totalMin), detail: `${stats.activeDays} of ${range} days` },
          { label: 'Sessions', value: String(stats.sessions), detail: stats.sessions ? `avg ${stats.avgMin} min` : 'none yet' },
          { label: 'Longest', value: stats.longestMin ? `${stats.longestMin} min` : '—', detail: 'one session' },
          { label: 'Best day', value: stats.bestDay ? hours(stats.bestDay.minutes) : '—', detail: stats.bestDay ? shortDate(stats.bestDay.day) : '' },
        ].map((t) => (
          <View key={t.label} style={[styles.tile, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.tileLabel, { color: theme.muted }]}>{t.label.toUpperCase()}</Text>
            <Text style={[styles.tileValue, { color: theme.text }]}>{t.value}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{t.detail}</Text>
          </View>
        ))}
      </View>

      <Panel title="By subject" sub={stats.totalMin ? hours(stats.totalMin) : undefined}>
        {bySubject.length === 0 ? <Text style={{ color: theme.muted }}>No study in this range yet.</Text> : null}
        {bySubject.map(([id, m]) => {
          const s = subject(id);
          const share = stats.totalMin ? Math.round((m / stats.totalMin) * 100) : 0;
          return (
            <View key={id} style={styles.hRow} accessible accessibilityLabel={`${s?.name ?? 'Subject'}: ${hours(m)}, ${share} percent`}>
              <Text style={[styles.hLabel, { color: theme.text }]} numberOfLines={1}>
                {s?.short ?? 'Subject'}
              </Text>
              <View style={[styles.hTrack, { backgroundColor: theme.raised }]}>
                <View style={{ width: `${(m / bySubject[0][1]) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: s?.color ?? theme.text }} />
              </View>
              <Text style={[styles.hValue, { color: theme.muted }]}>
                {hours(m)} · {share}%
              </Text>
            </View>
          );
        })}
        {untouched.length && bySubject.length ? (
          <Text style={{ color: theme.muted, fontSize: 12 }}>Not studied in this range: {untouched.map((s) => s.short).join(', ')}</Text>
        ) : null}
      </Panel>

      <Panel title="When you study" sub={stats.totalMin ? `mostly ${DAY_PARTS[topPart].label.toLowerCase()}` : undefined}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end', height: 90 }}>
          {DAY_PARTS.map((part, i) => (
            <View key={part.key} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${part.label}: ${hours(parts[i])}`}>
              <Text style={{ color: theme.muted, fontSize: 11 }}>{parts[i] ? hours(parts[i]) : ''}</Text>
              <View style={{ width: '70%', height: parts[i] ? Math.max(3, (parts[i] / maxPart) * 64) : 2, borderRadius: 4, backgroundColor: parts[i] ? (i === topPart ? theme.text : theme.muted) : theme.border }} />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {DAY_PARTS.map((part) => (
            <View key={part.key} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>{part.label}</Text>
              <Text style={{ color: theme.muted, fontSize: 10 }}>{part.range}</Text>
            </View>
          ))}
        </View>
      </Panel>
    </View>
  );
}

// ---------- exam readiness ----------

export function ReadinessBars({ rows }: { rows: { id: string; label: string; days: number; color: string; readiness: Readiness }[] }) {
  const theme = useTheme();
  if (!rows.length) return null;
  return (
    <Panel title="Exam readiness" sub="next 3 weeks">
      {rows.map((r) => {
        const score = r.readiness.score;
        const tone = r.readiness.verdict === 'ready' ? theme.accent : r.readiness.verdict === 'behind' ? theme.danger : theme.warn;
        return (
          <View key={r.id} style={{ gap: 4 }} accessible accessibilityLabel={`${r.label}: ${score === null ? 'no data yet' : `${score} percent ready`}, in ${r.days} days`}>
            <View style={styles.readyHead}>
              <View style={[styles.dot, { backgroundColor: r.color }]} />
              <Text style={{ color: theme.text, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                {r.label}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{r.days === 0 ? 'today' : r.days === 1 ? 'tomorrow' : `${r.days}d`}</Text>
              <Text style={{ color: score === null ? theme.muted : tone, fontWeight: '800', width: 44, textAlign: 'right' }}>{score === null ? '—' : `${score}%`}</Text>
            </View>
            <Svg height={8} width="100%">
              <Rect x={0} y={0} width="100%" height={8} rx={4} fill={theme.raised} />
              {score !== null ? <Rect x={0} y={0} width={`${Math.max(2, score)}%`} height={8} rx={4} fill={tone} /> : null}
            </Svg>
          </View>
        );
      })}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  panelTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  heatWrap: { flexDirection: 'row', gap: 3, alignSelf: 'center' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  avgLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flex: 1, minWidth: '45%', padding: 12, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  tileLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  tileValue: { fontSize: 22, fontWeight: '800' },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hLabel: { width: 70, fontWeight: '600' },
  hTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  hValue: { width: 90, textAlign: 'right', fontSize: 12 },
  readyHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
