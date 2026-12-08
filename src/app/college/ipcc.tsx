import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card, Chip, ChipRow, EmptyText, FormScreen, ScreenHeader, SectionTitle, confirmDestructive } from '@/components/ui';
import { useCollege } from '@/hooks/useCollege';
import { useTheme } from '@/hooks/useTheme';
import { IPCC_MAX, computeIpcc, emptyIpcc, fmtMark, parseMark, type IpccField, type IpccMarks, type RuleStatus } from '@/lib/ipcc';
import { radius } from '@/theme/colors';
import { mix } from '@/theme/contrast';

/** IPCC marks calculator (BMSIT, 2025 scheme, semester 3 onwards). */
export default function IpccScreen() {
  const theme = useTheme();
  const { subject: initial } = useLocalSearchParams<{ subject?: string }>();
  const c = useCollege();
  const { college } = c;
  const [subjectId, setSubjectId] = useState<string | undefined>(initial);
  const subject = college.subjects.find((s) => s.id === (subjectId ?? college.subjects[0]?.id));

  if (!c.ready) return <View style={{ flex: 1, backgroundColor: theme.background }} />;

  return (
    <FormScreen>
      <ScreenHeader title="IPCC calculator" />
      <Text style={{ color: theme.muted }}>BMSIT · 2025 scheme · semester 3 onwards. Leave a mark empty until you have it: it shows as pending, never as 0.</Text>
      {college.subjects.length === 0 ? <EmptyText>Add your subjects first (Classes → Subjects).</EmptyText> : null}
      <ChipRow>
        {college.subjects.map((s) => {
          const st = college.ipcc?.[s.id] ? computeIpcc(college.ipcc[s.id]).status : null;
          return <Chip key={s.id} label={`${s.short}${st === 'pass' ? ' ✓' : st === 'fail' ? ' ✗' : ''}`} color={s.color} selected={subject?.id === s.id} onPress={() => setSubjectId(s.id)} />;
        })}
      </ChipRow>
      {subject ? <SubjectCalc key={subject.id} subjectId={subject.id} name={subject.name} /> : null}
    </FormScreen>
  );
}

function SubjectCalc({ subjectId, name }: { subjectId: string; name: string }) {
  const theme = useTheme();
  const c = useCollege();
  const stored = c.college.ipcc?.[subjectId] ?? emptyIpcc();
  const save = (next: IpccMarks) => c.apply((s) => ({ ...s, ipcc: { ...(s.ipcc ?? {}), [subjectId]: next } }));
  const r = computeIpcc(stored);

  const statusColor = (st: RuleStatus) => (st === 'pass' ? theme.accent : st === 'fail' ? theme.danger : theme.muted);
  const shown = (v: number | null, max: number) => (v === null ? 'pending' : `${fmtMark(v)} / ${max}`);

  return (
    <>
      {/* Result */}
      <Card style={{ gap: 12, borderColor: r.status === 'fail' ? theme.danger : r.status === 'pass' ? theme.accent : theme.border }}>
        <View style={styles.row}>
          <Text style={[styles.subject, { color: theme.text }]} numberOfLines={2}>
            {name}
          </Text>
          <View style={[styles.badge, { backgroundColor: mix(theme.surface, statusColor(r.status), 0.18) }]}>
            <Text style={{ color: statusColor(r.status), fontWeight: '800' }}>{r.status === 'pass' ? 'PASS' : r.status === 'fail' ? `FAIL · ${r.grade}` : 'PENDING'}</Text>
          </View>
        </View>

        <View style={styles.totals}>
          {[
            { label: 'CIE', value: shown(r.cie, 50), sub: r.cie === null && r.cieSoFar > 0 ? `${fmtMark(r.cieSoFar)} so far` : undefined },
            { label: 'SEE', value: shown(r.see, 50) },
            { label: 'Total', value: shown(r.total, 100) },
          ].map((t) => (
            <View key={t.label} style={{ flex: 1 }}>
              <Text style={[styles.overline, { color: theme.muted }]}>{t.label.toUpperCase()}</Text>
              <Text style={[styles.value, { color: t.value === 'pending' ? theme.muted : theme.text }]}>{t.value}</Text>
              {t.sub ? <Text style={{ color: theme.muted, fontSize: 12 }}>{t.sub}</Text> : null}
            </View>
          ))}
        </View>
        {r.ciePending.length && r.ciePending.length < 4 ? <Text style={{ color: theme.muted, fontSize: 13 }}>CIE pending: {r.ciePending.join(', ')}</Text> : null}

        {r.reappearBoth ? (
          <Text style={{ color: theme.danger, fontWeight: '700' }}>Grade F: you reappear for both the theory and the lab SEE.</Text>
        ) : null}

        <View style={{ gap: 6 }}>
          {r.rules.map((rule) => (
            <View key={rule.key} style={styles.row} accessible accessibilityLabel={`${rule.label} ${rule.requirement}: ${rule.status}${rule.value !== null ? `, ${fmtMark(rule.value)}` : ''}`}>
              <Text style={{ color: statusColor(rule.status), fontWeight: '900', width: 18 }}>{rule.status === 'pass' ? '✓' : rule.status === 'fail' ? '✗' : '…'}</Text>
              <Text style={{ color: theme.text, flex: 1 }}>
                {rule.label} <Text style={{ color: theme.muted }}>{rule.requirement}</Text>
              </Text>
              <Text style={{ color: statusColor(rule.status), fontWeight: '600' }}>{rule.value === null ? 'pending' : fmtMark(rule.value)}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.target, { backgroundColor: theme.raised }]}>
          <Text style={[styles.overline, { color: theme.muted }]}>SEE THEORY NEEDED TO PASS</Text>
          {r.seeTheoryNeeded.marks !== null && r.seeTheoryNeeded.possible ? (
            <>
              <Text style={[styles.value, { color: theme.text }]}>{r.seeTheoryNeeded.marks} / 80</Text>
              <Text style={{ color: theme.muted, fontSize: 13 }}>
                {r.seeTheoryNeeded.assumesMinLab
                  ? `Assuming you just pass the SEE lab (${r.seeLabNeeded}/50, i.e. 7/20 scaled). A better lab mark lowers this.`
                  : 'With your SEE lab mark. Passes every rule: theory, SEE and total.'}
              </Text>
            </>
          ) : (
            <Text style={{ color: r.seeTheoryNeeded.possible ? theme.muted : theme.danger }}>{r.seeTheoryNeeded.reason}</Text>
          )}
          <Text style={{ color: theme.muted, fontSize: 13 }}>SEE lab needed: {r.seeLabNeeded} / 50 (7 / 20 scaled).</Text>
        </View>
      </Card>

      {/* Inputs */}
      <SectionTitle>CIE</SectionTitle>
      <View style={styles.inputRow}>
        <MarkInput label="IA 1" field="ia1" value={stored.ia1} onChange={(v) => save({ ...stored, ia1: v })} />
        <MarkInput label="IA 2" field="ia2" value={stored.ia2} onChange={(v) => save({ ...stored, ia2: v })} />
        <MarkInput label="Lab test" field="labTest" value={stored.labTest} onChange={(v) => save({ ...stored, labTest: v })} />
      </View>
      <Text style={[styles.label, { color: theme.muted }]}>
        Lab experiments (each / 30){stored.labExp.length ? ` · average ${fmtMark(stored.labExp.reduce((a, b) => a + b, 0) / stored.labExp.length)}` : ' · pending'}
      </Text>
      <View style={styles.expGrid}>
        {stored.labExp.map((v, i) => (
          <View key={`${i}-${stored.labExp.length}`} style={styles.expCell}>
            <MarkInput
              label={`Exp ${i + 1}`}
              field="labExp"
              value={v}
              onChange={(nv) => save({ ...stored, labExp: nv === null ? stored.labExp.filter((_, j) => j !== i) : stored.labExp.map((x, j) => (j === i ? nv : x)) })}
            />
          </View>
        ))}
        <View style={styles.expCell}>
          <MarkInput label={`Exp ${stored.labExp.length + 1}`} field="labExp" value={null} placeholder="add" onChange={(nv) => (nv === null ? undefined : save({ ...stored, labExp: [...stored.labExp, nv] }))} />
        </View>
      </View>
      <Text style={{ color: theme.muted, fontSize: 12 }}>Type a mark in the empty box to add an experiment; clear a box to remove it.</Text>

      <SectionTitle>SEE</SectionTitle>
      <View style={styles.inputRow}>
        <MarkInput label="Theory" field="seeTheory" value={stored.seeTheory} onChange={(v) => save({ ...stored, seeTheory: v })} />
        <MarkInput label="Lab" field="seeLab" value={stored.seeLab} onChange={(v) => save({ ...stored, seeLab: v })} />
        <View style={{ flex: 1 }} />
      </View>

      <Button
        title="Clear this subject"
        variant="plain"
        onPress={() =>
          confirmDestructive('Clear these marks?', `All IPCC marks for ${name} are removed.`, 'Clear', () =>
            c.apply((s) => {
              const next = { ...(s.ipcc ?? {}) };
              delete next[subjectId];
              return { ...s, ipcc: next };
            }),
          )
        }
      />
      <Text style={{ color: theme.muted, fontSize: 12 }}>
        CIE = (IA1 + IA2) / 80 × 25 + average experiment / 30 × 15 + lab test / 50 × 10. SEE = (theory + lab / 50 × 20) / 2. Pass needs CIE ≥ 20, SEE ≥ 18, theory ≥ 28, scaled lab ≥ 7 and total ≥ 40. No rounding is applied.
      </Text>
    </>
  );
}

/** One mark box. Keeps what you type; saves when it's a valid number in range, or empty (pending). */
function MarkInput({ label, field, value, onChange, placeholder }: { label: string; field: IpccField; value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string }) {
  const theme = useTheme();
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[styles.label, { color: theme.muted }]}>
        {label} <Text style={{ fontWeight: '400' }}>/ {IPCC_MAX[field]}</Text>
      </Text>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          const p = parseMark(t, field);
          if ('error' in p) return setError(p.error);
          setError(null);
          onChange(p.value);
          // The "add experiment" box empties itself once its mark is added.
          if (placeholder && p.value !== null) setText('');
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="decimal-pad"
        placeholder={placeholder ?? 'pending'}
        placeholderTextColor={theme.muted}
        accessibilityLabel={`${label} out of ${IPCC_MAX[field]}`}
        maxLength={5}
        style={[styles.input, { color: theme.text, backgroundColor: theme.raised, borderColor: error ? theme.danger : focused ? theme.primary : 'transparent' }]}
      />
      {error ? <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subject: { flex: 1, fontSize: 18, fontWeight: '700' },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  totals: { flexDirection: 'row', gap: 10 },
  overline: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  value: { fontSize: 20, fontWeight: '800' },
  target: { borderRadius: radius.md, padding: 12, gap: 4 },
  inputRow: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { borderWidth: 1.5, borderRadius: radius.sm + 2, paddingHorizontal: 12, paddingVertical: 10, fontSize: 17, fontWeight: '600' },
  expGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  expCell: { width: '30%' },
});
