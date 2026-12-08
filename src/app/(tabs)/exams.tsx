import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { FocusTimer } from '@/components/FocusTimer';
import { BarChart, Stat, StatRow } from '@/components/gamedev/common';
import { ReadinessBars, StudyBreakdown, StudyHeatmap, WeeklyTrend } from '@/components/StudyCharts';
import { EmptyText, KeyboardScroll, ListRow, SectionTitle, shortDate } from '@/components/ui';
import { useCollege } from '@/hooks/useCollege';
import { useProjects } from '@/hooks/useProjects';
import { useNow } from '@/hooks/useNow';
import { useTheme } from '@/hooks/useTheme';
import { countdownLabel, subjectName, upcomingExams } from '@/lib/college';
import { topicProgress } from '@/lib/collegeStats';
import { addDays, fromDateKey, toDateKey } from '@/lib/dates';
import { weekStart } from '@/lib/insights';
import { examReadiness } from '@/lib/readiness';
import { studyBySubject, studyMinutesByDay, studyStreak } from '@/lib/study';
import { hours } from '@/lib/summary';

/** College focus mode: study timer, study time, and exams with readiness. */
export default function StudyTab() {
  const theme = useTheme();
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  const { college } = useCollege();
  const { state: projects } = useProjects();
  const nowDate = useNow();
  const now = nowDate.getTime();
  const today = toDateKey(nowDate);
  const upcoming = upcomingExams(college, today);
  const past = college.exams.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));

  const monday = weekStart(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const perDay = studyMinutesByDay(projects, weekDays);
  const todayMin = studyMinutesByDay(projects, [today])[0];
  const weekMin = perDay.reduce((a, b) => a + b, 0);
  const streak = studyStreak(projects, today);
  const bySubject = studyBySubject(projects, fromDateKey(monday).getTime(), fromDateKey(addDays(monday, 7)).getTime());
  const subjectName_ = (id: string) => college.subjects.find((s) => s.id === id)?.short ?? 'Subject';
  const recent = projects.focus.filter((f) => f.subjectId).sort((a, b) => b.start - a.start).slice(0, 6);

  return (
    <KeyboardScroll style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <FocusTimer kind="study" initialSubjectId={subject} key={subject ?? 'study'} />

      <StatRow>
        <Stat value={hours(todayMin)} label="today" />
        <Stat value={hours(weekMin)} label="this week" />
        <Stat value={`${streak} ${streak === 1 ? 'day' : 'days'}`} label="study streak" color={streak ? theme.accent : undefined} />
      </StatRow>
      {weekMin ? (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <BarChart values={perDay} labels={weekDays.map((d) => fromDateKey(d).toLocaleDateString(undefined, { weekday: 'narrow' }))} format={(v) => (v ? hours(v) : '')} color={theme.text} height={70} />
          {bySubject.size ? (
            <Text style={{ color: theme.muted, fontSize: 13 }}>
              {[...bySubject.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([id, m]) => `${subjectName_(id)} ${hours(m)}`)
                .join(' · ')}
            </Text>
          ) : null}
        </View>
      ) : null}

      <SectionTitle>Your study</SectionTitle>
      <StudyHeatmap projects={projects} today={today} />
      <WeeklyTrend projects={projects} today={today} />
      <StudyBreakdown projects={projects} college={college} today={today} />
      <ReadinessBars
        rows={upcoming
          .filter((u) => u.daysAway <= 21)
          .slice(0, 6)
          .map(({ exam, title, daysAway }) => ({
            id: exam.id,
            label: `${college.subjects.find((s) => s.id === exam.subjectId)?.short ?? title} ${exam.series}`,
            days: daysAway,
            color: college.subjects.find((s) => s.id === exam.subjectId)?.color ?? theme.danger,
            readiness: examReadiness(college, projects, exam, today, now),
          }))}
      />

      <SectionTitle>Upcoming exams</SectionTitle>
      {upcoming.length === 0 ? <EmptyText>No upcoming exams.</EmptyText> : null}
      {upcoming.map(({ exam, title, daysAway, clashes }) => {
        const r = examReadiness(college, projects, exam, today, now);
        return (
          <ListRow
            key={exam.id}
            title={`${title} · ${exam.series}`}
            subtitle={`${countdownLabel(daysAway)} · ${shortDate(exam.date)}${exam.start ? ` · ${exam.start}–${exam.end ?? ''}` : ' · time TBA'}`}
            detail={[
              clashes.length ? `Clashes with ${clashes.join(', ')}` : '',
              topicProgress(exam).total ? `Topics ${topicProgress(exam).done}/${topicProgress(exam).total} revised` : '',
              r.tip ?? '',
            ]
              .filter(Boolean)
              .join('\n')}
            color={college.subjects.find((s) => s.id === exam.subjectId)?.color ?? theme.danger}
            badge={
              clashes.length
                ? { text: 'Clash', tone: 'danger' }
                : r.score !== null
                  ? { text: `${r.score}% ready`, tone: r.verdict === 'ready' ? 'accent' : r.verdict === 'behind' ? 'danger' : 'muted' }
                  : undefined
            }
            onPress={() => router.push({ pathname: '/college/exam/[id]', params: { id: exam.id } })}
          />
        );
      })}
      <Button title="Add exam" onPress={() => router.push({ pathname: '/college/exam/[id]', params: { id: 'new' } })} />
      <ListRow title="Flashcards" subtitle="Review cards due today" color={theme.primary} onPress={() => router.push('/college/cards')} />
      <ListRow title="Marks & grades" subtitle="IA marks and what you need in the final" color={theme.accent} onPress={() => router.push('/college/marks')} />
      <ListRow title="IPCC calculator" subtitle="CIE, SEE, pass/fail and the SEE theory marks you need" color={theme.primary} onPress={() => router.push('/college/ipcc')} />

      {recent.length ? <SectionTitle>Recent study</SectionTitle> : null}
      {recent.map((s) => (
        <Text key={s.id} style={{ color: theme.text }}>
          {shortDate(toDateKey(new Date(s.start)))} · {subjectName_(s.subjectId!)} · {s.minutes} min
          {s.note ? <Text style={{ color: theme.muted }}>{` · ${s.note}`}</Text> : null}
        </Text>
      ))}

      {past.length > 0 ? <SectionTitle>Past exams</SectionTitle> : null}
      {past.map((exam) => (
        <ListRow
          key={exam.id}
          title={`${subjectName(college, exam.subjectId, exam.title)} · ${exam.series}`}
          subtitle={shortDate(exam.date)}
          muted
          color={theme.muted}
          onPress={() => router.push({ pathname: '/college/exam/[id]', params: { id: exam.id } })}
        />
      ))}
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 8 },
});
