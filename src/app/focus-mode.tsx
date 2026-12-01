import { Stack, router } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Button } from '@/components/Button';
import { useCollege } from '@/hooks/useCollege';
import { useProjects } from '@/hooks/useProjects';
import { useTheme } from '@/hooks/useTheme';
import { focusRemainingMs } from '@/lib/projects';

const mmss = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Distraction-free view of the running focus/study session: big timer, goal, screen kept awake. */
const KEEP_AWAKE_TAG = 'bovi-focus-mode';

/** Keeps the screen on while this view is open. Best effort: it never breaks the screen if unsupported. */
function useScreenOn() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      Promise.resolve()
        .then(() => deactivateKeepAwake(KEEP_AWAKE_TAG))
        .catch(() => {});
    };
  }, []);
}

export default function FocusModeScreen() {
  useScreenOn();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const p = useProjects();
  const { college } = useCollege();
  const active = p.state.activeFocus;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const size = Math.min(width - 64, 320);
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!active) {
    return (
      <View style={[styles.wrap, { backgroundColor: theme.background, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />
        <Text style={[styles.done, { color: theme.accent }]}>Session finished</Text>
        <Text style={{ color: theme.muted, textAlign: 'center' }}>It’s saved. Go back to add what you covered.</Text>
        <View style={{ alignSelf: 'stretch' }}>
          <Button title="Back" onPress={close} />
        </View>
      </View>
    );
  }

  const total = active.minutes * 60_000;
  const left = focusRemainingMs(active, now);
  const frac = Math.max(0, Math.min(1, 1 - left / total));
  const subject = active.subjectId ? college.subjects.find((x) => x.id === active.subjectId) : undefined;
  const label = subject ? `Studying ${subject.name}` : (p.projects.find((x) => x.id === active.projectId)?.name ?? 'Focus');
  const color = subject?.color ?? theme.text;

  return (
    <View style={[styles.wrap, { backgroundColor: theme.background, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />
      <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Leave full screen (the timer keeps running)" style={styles.closeBtn} hitSlop={12}>
        <Text style={{ color: theme.muted, fontWeight: '600' }}>Minimise</Text>
      </Pressable>

      <Text style={[styles.label, { color: theme.muted }]} numberOfLines={1}>
        {label.toUpperCase()}
      </Text>

      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.raised} strokeWidth={stroke} fill="none" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${frac * circ} ${circ}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={[styles.time, { color: theme.text }]} accessibilityRole="timer" accessibilityLabel={`${mmss(left)} left`}>
            {mmss(left)}
          </Text>
          <Text style={{ color: theme.muted }}>of {active.minutes} min</Text>
        </View>
      </View>

      {active.intent ? (
        <Text style={[styles.goal, { color: theme.text }]} numberOfLines={3}>
          {active.intent}
        </Text>
      ) : (
        <Text style={{ color: theme.muted }}>One thing at a time.</Text>
      )}

      <View style={{ alignSelf: 'stretch', gap: 8 }}>
        <Button title="Stop and save" variant="plain" onPress={() => { p.stopFocus(); close(); }} />
        <Text style={{ color: theme.muted, fontSize: 12, textAlign: 'center' }}>The screen stays on here. The timer keeps running if you leave.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 32, gap: 20 },
  closeBtn: { alignSelf: 'flex-end' },
  label: { fontSize: 13, fontWeight: '700', letterSpacing: 1.2 },
  center: { alignItems: 'center', justifyContent: 'center' },
  time: { fontSize: 64, fontWeight: '800', fontVariant: ['tabular-nums'] },
  goal: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  done: { fontSize: 28, fontWeight: '800' },
});
