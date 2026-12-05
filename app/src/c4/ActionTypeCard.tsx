// C4 technique view: the bowler's action TYPE in plain words ("Mixed action") instead of degrees.
// Two small pictures seen from above show what "matched" and "mixed" mean (illustrations of the two
// types, not the bowler's body); the bowler's type is highlighted. Coach mode adds the two angles,
// the Portus (2001) rule, the confidence and what is not told apart.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { ActionDemo } from './ActionDemo';
import { colors } from './theme';
import type { ActionType } from './types';
import { Banner, Body, Label, Small } from './ui';

const HIPS = colors.warn;
const SH = colors.accent;

/** A tiny top view: hips bar and shoulders bar, turned `deg` against each other, with a batter arrow. */
function TopIcon({ deg, label, active, tone }: { deg: number; label: string; active: boolean; tone: string }) {
  return (
    <View style={[s.icon, active && { borderColor: tone, backgroundColor: `${tone}14` }]}>
      <View style={s.iconArea}>
        <View style={[s.bar, { backgroundColor: HIPS }]} />
        {/* drawn a little apart so both bars show when they point the same way */}
        <View style={[s.bar, { backgroundColor: SH, position: 'absolute', transform: [{ translateY: -10 }, { rotate: `${-deg}deg` }] }]} />
        <View style={s.dot} />
        <Text style={s.batter}>Batter →</Text>
        <Text style={[s.barLabel, { top: 4, color: SH }]}>Shoulders</Text>
        <Text style={[s.barLabel, { bottom: 18, color: HIPS }]}>Hips</Text>
      </View>
      <Text style={[s.iconLabel, active && { color: tone }]}>{label}</Text>
      {active && <Text style={[s.you, { color: tone }]}>You</Text>}
    </View>
  );
}

export function ActionTypeCard({ action, mode }: { action: ActionType; mode: 'bowler' | 'coach' }) {
  const tone = action.type === 'mixed' ? colors.warn : action.type === 'not_mixed' ? colors.ok : colors.muted;
  const icon = action.type === 'mixed' ? 'swap-horizontal' : action.type === 'not_mixed' ? 'checkmark-circle' : 'help-circle';
  return (
    <View style={[s.card, { borderColor: tone }]}>
      <View style={s.head}>
        <Ionicons name={icon} size={22} color={tone} />
        <View style={{ flex: 1 }}>
          <Text style={s.overline}>Your bowling action</Text>
          <Text style={[s.title, { color: tone }]}>{action.title}</Text>
        </View>
      </View>
      <Body>{action.summary}</Body>

      {action.type !== 'unknown' && (
        <View style={s.icons}>
          <TopIcon deg={0} label="Matched: hips and shoulders the same way" active={action.type === 'not_mixed'} tone={colors.ok} />
          <TopIcon deg={40} label="Mixed: they point different ways" active={action.type === 'mixed'} tone={colors.warn} />
        </View>
      )}
      {action.type !== 'unknown' && <Small>Pictures seen from above, to explain the two types. Not drawn from your video.</Small>}
      {mode === 'coach' && action.type !== 'unknown' && <ActionDemo yours={action.type} />}

      <View style={s.target}>
        <Ionicons name="flag" size={16} color={colors.ok} />
        <Text style={s.targetText}>{action.target}</Text>
      </View>
      {action.cue && (
        <View style={s.target}>
          <Ionicons name="bulb" size={16} color={colors.warn} />
          <Text style={s.targetText}>{action.cue}</Text>
        </View>
      )}
      {action.drill && (
        <View style={s.target}>
          <Ionicons name="football-outline" size={16} color={colors.accent} />
          <Text style={s.targetText}><Text style={{ fontWeight: '800' }}>{action.drill.name}: </Text>{action.drill.dose}</Text>
        </View>
      )}

      {mode === 'bowler' && action.type !== 'unknown' && (
        <Small>This is an estimate from one phone video. Check it with your coach.</Small>
      )}
      {mode === 'coach' && (
        <View style={{ gap: 8 }}>
          {action.because.length > 0 && (
            <View style={{ gap: 4 }}>
              <Label>Why (angles from the joint-angle check, C2)</Label>
              {action.because.map((b) => (
                <Text key={b.feature} style={[s.row, { color: b.over ? colors.warn : colors.muted }]}>
                  {b.over ? '● ' : '○ '}{b.label}: {Math.round(b.value)}° (mixed at {Math.round(b.limit)}° or more)
                </Text>
              ))}
            </View>
          )}
          {action.type !== 'unknown' && (
            <Banner tone="warn" icon="eye-off-outline" title="Low-confidence estimate"><Body muted>{action.confidence_note}</Body></Banner>
          )}
          <Small>{action.subtype_note}</Small>
          <Small>Rule: {action.source}{action.video_id ? ` · video ${action.video_id}` : ''}</Small>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1.5, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  overline: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  title: { fontSize: 22, fontWeight: '800' },
  icons: { flexDirection: 'row', gap: 10 },
  icon: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, gap: 6, alignItems: 'center' },
  iconArea: { width: '100%', height: 90, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 92, height: 9, borderRadius: 5 },
  dot: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#5B6B9A' },
  batter: { position: 'absolute', right: 0, bottom: 0, color: colors.accent, fontSize: 10, fontWeight: '800' },
  barLabel: { position: 'absolute', left: 0, fontSize: 10, fontWeight: '800' },
  iconLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  you: { fontSize: 11, fontWeight: '800' },
  target: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  targetText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  row: { fontSize: 13, fontWeight: '600' },
});
