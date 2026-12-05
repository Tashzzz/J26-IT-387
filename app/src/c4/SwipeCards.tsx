// C4 bowler mode: the action type as three swipe cards, one idea per screen.
//   1 What's happening   your action type + the Matched vs Mixed animation
//   2 Why it matters     one sentence (a research link, not a promise)
//   3 What to do         target, one cue, one drill, film again in two weeks
// Swipe on a phone; Back / Next buttons and the dots work everywhere (web too).
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';

import { ActionDemo } from './ActionDemo';
import { colors } from './theme';
import type { ActionType } from './types';

export function SwipeCards({ action }: { action: ActionType }) {
  const [w, setW] = useState(0);
  const [page, setPage] = useState(0);
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const tone = action.type === 'mixed' ? colors.warn : action.type === 'not_mixed' ? colors.ok : colors.muted;

  const cards: { key: string; step: string; icon: keyof typeof Ionicons.glyphMap; body: ReactNode }[] = [
    {
      key: 'what', step: "What's happening", icon: 'eye-outline',
      body: (
        <>
          <Text style={[s.big, { color: tone }]}>{action.title}</Text>
          <Text style={s.text}>{action.summary}</Text>
          {action.type !== 'unknown' && <ActionDemo yours={action.type} />}
        </>
      ),
    },
    {
      key: 'why', step: 'Why it matters', icon: 'help-buoy-outline',
      body: (
        <>
          <Ionicons name={action.type === 'mixed' ? 'warning-outline' : 'shield-checkmark-outline'} size={40} color={tone} />
          <Text style={s.textBig}>{action.why}</Text>
          {action.type !== 'unknown' && <Text style={s.small}>This is an estimate from one phone video. Check it with your coach.</Text>}
        </>
      ),
    },
    {
      key: 'do', step: 'What to do', icon: 'flag-outline',
      body: (
        <>
          <Row icon="flag" color={colors.ok} text={action.target} big />
          {action.cue && <Row icon="bulb" color={colors.warn} text={action.cue} />}
          {action.drill && <Row icon="football-outline" color={colors.accent} text={`${action.drill.name}: ${action.drill.dose}`} />}
          <Row icon="videocam-outline" color={colors.muted} text={action.recheck} />
        </>
      ),
    },
  ];

  const go = (i: number) => {
    const n = Math.max(0, Math.min(cards.length - 1, i));
    ref.current?.scrollTo({ x: n * w, animated: true });
    setPage(n);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (w > 0) setPage(Math.round(e.nativeEvent.contentOffset.x / w));
  };

  return (
    <View style={[s.wrap, { borderColor: tone }]} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width - 3)}>
      <Text style={s.overline}>Your bowling action · {page + 1} of {cards.length}</Text>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll} onScroll={onScroll} scrollEventThrottle={64}>
        {cards.map((c) => (
          <View key={c.key} style={[s.page, { width: w || 1 }]} accessibilityLabel={c.step}>
            <View style={s.stepRow}>
              <Ionicons name={c.icon} size={18} color={colors.accent} />
              <Text style={s.step}>{c.step}</Text>
            </View>
            {c.body}
          </View>
        ))}
      </ScrollView>
      <View style={s.nav}>
        <Pressable onPress={() => go(page - 1)} disabled={page === 0} accessibilityRole="button" accessibilityLabel="Previous card"
          style={[s.btn, page === 0 && { opacity: 0.3 }]}>
          <Ionicons name="chevron-back" size={18} color={colors.text} />
          <Text style={s.btnText}>Back</Text>
        </Pressable>
        <View style={s.dots}>
          {cards.map((c, i) => (
            <Pressable key={c.key} onPress={() => go(i)} accessibilityRole="button" accessibilityLabel={`Card ${i + 1}: ${c.step}`}>
              <View style={[s.dot, i === page && { backgroundColor: colors.accent, width: 20 }]} />
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => go(page + 1)} disabled={page === cards.length - 1} accessibilityRole="button" accessibilityLabel="Next card"
          style={[s.btn, s.next, page === cards.length - 1 && { opacity: 0.3 }]}>
          <Text style={[s.btnText, { color: '#04212A' }]}>Next</Text>
          <Ionicons name="chevron-forward" size={18} color="#04212A" />
        </Pressable>
      </View>
    </View>
  );
}

function Row({ icon, color, text, big }: { icon: keyof typeof Ionicons.glyphMap; color: string; text: string; big?: boolean }) {
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={big ? 22 : 18} color={color} style={{ marginTop: 2 }} />
      <Text style={[big ? s.textBig : s.text, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1.5, paddingVertical: 14, gap: 10, overflow: 'hidden' },
  overline: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', paddingHorizontal: 16 },
  page: { paddingHorizontal: 16, gap: 12 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  big: { fontSize: 26, fontWeight: '800' },
  text: { color: colors.text, fontSize: 15, lineHeight: 22 },
  textBig: { color: colors.text, fontSize: 18, lineHeight: 26, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  next: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { color: colors.text, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
});
