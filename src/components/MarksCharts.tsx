/**
 * Marks charts: internals per subject against the target, what each final needs, averages per
 * assessment (IA1 vs IA2…) and per semester. Every bar carries its number as text.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import type { CollegeState } from '@/lib/college';
import { marksByAssessment, marksBySemester, marksBySubject, marksOverview, type FinalStatus } from '@/lib/marksStats';
import { radius } from '@/theme/colors';

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: theme.muted }]}>{title.toUpperCase()}</Text>
        {sub ? <Text style={{ color: theme.muted, fontSize: 12 }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);

/** Vertical bars with values on top and labels below; tap a bar to read it out. */
function Columns({ items, target, color }: { items: { label: string; value: number; detail?: string; strong?: boolean }[]; target?: number; color: string }) {
  const theme = useTheme();
  const H = 96;
  const [sel, setSel] = useState<number | null>(null);
  const s = sel !== null ? items[sel] : null;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: H + 16, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        {target !== undefined ? <View pointerEvents="none" style={[styles.targetLine, { bottom: (target / 100) * H, borderColor: theme.muted }]} /> : null}
        {items.map((it, i) => (
          <Pressable key={`${it.label}-${i}`} onPress={() => setSel(sel === i ? null : i)} style={styles.col} accessibilityRole="button" accessibilityLabel={`${it.label}: ${Math.round(it.value)} percent`}>
            <Text style={{ color: theme.muted, fontSize: 11 }}>{pct(it.value)}</Text>
            <View style={{ width: '64%', height: Math.max(3, (Math.min(100, it.value) / 100) * H), borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: color, opacity: it.strong || sel === i || sel === null ? 1 : 0.5 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {items.map((it, i) => (
          <Text key={`${it.label}-l${i}`} style={[styles.colLabel, { color: it.strong ? theme.text : theme.muted, fontWeight: it.strong ? '700' : '500' }]} numberOfLines={1}>
            {it.label}
          </Text>
        ))}
      </View>
      {s?.detail ? <Text style={{ color: theme.muted, fontSize: 12 }}>{s.detail}</Text> : null}
    </View>
  );
}

export function MarksCharts({ college }: { college: CollegeState }) {
  const theme = useTheme();
  const g = college.grade;
  const rows = marksBySubject(college);
  const withMarks = rows.filter((r) => r.percent !== null);
  const o = marksOverview(rows);
  const assessments = marksByAssessment(college.marks);
  const semesters = marksBySemester(college);
  if (!withMarks.length) return null;

  const statusColor = (s: FinalStatus) => (s === 'impossible' ? theme.danger : s === 'hard' ? theme.warn : theme.accent);
  const statusText = (r: (typeof rows)[number]) =>
    r.status === 'covered' ? 'covered' : r.status === 'impossible' ? 'out of reach' : `${r.neededInFinal}/${g.finalMax}`;

  return (
    <View style={{ gap: 10 }}>
      {/* Overview */}
      <View style={[styles.panel, styles.overview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View>
          <Text style={[styles.big, { color: o.percent !== null && o.percent < g.target ? theme.danger : theme.text }]}>{pct(o.percent)}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>internals overall</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {o.best ? (
            <Text style={{ color: theme.text }}>
              Best: <Text style={{ fontWeight: '700' }}>{o.best.subject.short}</Text> {pct(o.best.percent)}
            </Text>
          ) : null}
          {o.weakest ? (
            <Text style={{ color: theme.text }}>
              Weakest: <Text style={{ fontWeight: '700' }}>{o.weakest.subject.short}</Text> {pct(o.weakest.percent)}
            </Text>
          ) : null}
          <Text style={{ color: o.atRisk ? theme.danger : theme.muted, fontSize: 13 }}>
            {o.atRisk ? `${o.atRisk} ${o.atRisk === 1 ? 'subject needs' : 'subjects need'} a big final for ${g.target}%` : `On course for ${g.target}% in every subject with marks`}
          </Text>
        </View>
      </View>

      {/* Internals by subject */}
      <Panel title="Internals by subject" sub={`target ${g.target}%`}>
        {withMarks
          .slice()
          .sort((a, b) => b.percent! - a.percent!)
          .map((r) => (
            <View key={r.subject.id} style={styles.hRow} accessible accessibilityLabel={`${r.subject.name}: ${Math.round(r.percent!)} percent, ${r.scored} of ${r.outOf}`}>
              <Text style={[styles.hLabel, { color: theme.text }]} numberOfLines={1}>
                {r.subject.short}
              </Text>
              <View style={[styles.track, { backgroundColor: theme.raised }]}>
                <View style={{ width: `${Math.min(100, r.percent!)}%`, height: '100%', borderRadius: 5, backgroundColor: r.subject.color }} />
                <View style={[styles.tick, { left: `${g.target}%`, backgroundColor: theme.text }]} />
              </View>
              <Text style={[styles.hValue, { color: r.percent! < g.target ? theme.danger : theme.muted }]}>
                {pct(r.percent)} · {r.scored}/{r.outOf}
              </Text>
            </View>
          ))}
      </Panel>

      {/* Final needed */}
      <Panel title="Needed in the final" sub={`for ${g.target}% overall`}>
        {withMarks
          .slice()
          .sort((a, b) => (b.neededPct ?? 0) - (a.neededPct ?? 0))
          .map((r) => (
            <View key={r.subject.id} style={styles.hRow} accessible accessibilityLabel={`${r.subject.name}: ${r.status === 'covered' ? 'already covered by internals' : r.status === 'impossible' ? 'not reachable' : `needs ${r.neededInFinal} of ${g.finalMax}`}`}>
              <Text style={[styles.hLabel, { color: theme.text }]} numberOfLines={1}>
                {r.subject.short}
              </Text>
              <View style={[styles.track, { backgroundColor: theme.raised }]}>
                {r.status === 'covered' ? null : <View style={{ width: `${Math.min(100, r.neededPct ?? 0)}%`, height: '100%', borderRadius: 5, backgroundColor: statusColor(r.status) }} />}
              </View>
              <Text style={[styles.hValue, { color: r.status === 'ok' || r.status === 'covered' ? theme.muted : statusColor(r.status), fontWeight: r.status === 'impossible' || r.status === 'hard' ? '700' : '400' }]}>{statusText(r)}</Text>
            </View>
          ))}
        <Text style={{ color: theme.muted, fontSize: 12 }}>Green: comfortable · amber: needs over 80% · red: not reachable even with full marks.</Text>
      </Panel>

      {/* By assessment */}
      {assessments.length > 1 ? (
        <Panel title="By assessment" sub="average across subjects">
          <Columns items={assessments.map((a) => ({ label: a.label, value: a.percent, detail: `${a.label}: ${Math.round(a.percent)}% average over ${a.count} ${a.count === 1 ? 'subject' : 'subjects'}` }))} target={g.target} color={theme.text} />
          {(() => {
            const first = assessments[0];
            const last = assessments[assessments.length - 1];
            const diff = Math.round(last.percent - first.percent);
            return diff ? (
              <Text style={{ color: diff > 0 ? theme.accent : theme.danger, fontSize: 13 }}>
                {diff > 0 ? `Up ${diff} points` : `Down ${-diff} points`} from {first.label} to {last.label}
              </Text>
            ) : null;
          })()}
        </Panel>
      ) : null}

      {/* By semester */}
      {semesters.length > 1 ? (
        <Panel title="By semester" sub="internals overall">
          <Columns items={semesters.map((s) => ({ label: s.name, value: s.percent, strong: s.current, detail: `${s.name}: ${Math.round(s.percent)}%` }))} target={g.target} color={theme.text} />
        </Panel>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  overview: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  big: { fontSize: 36, fontWeight: '800' },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hLabel: { width: 64, fontWeight: '600' },
  track: { flex: 1, height: 10, borderRadius: 5, justifyContent: 'center' },
  tick: { position: 'absolute', width: 2, height: 16, top: -3, borderRadius: 1 },
  hValue: { width: 92, textAlign: 'right', fontSize: 12 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, height: '100%' },
  colLabel: { flex: 1, fontSize: 11, textAlign: 'center' },
  targetLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
});
