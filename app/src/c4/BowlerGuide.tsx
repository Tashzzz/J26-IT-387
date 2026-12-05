// C4 bowler mode: the action type as ONE thing to do, a few practice steps and a self-check, in words
// about two body parts a bowler can see for themselves (back foot and chest). No degrees, no pictures.
// The wording comes from knowledge_base.json -> action_type_guide, so a coach can change it.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';
import type { ActionType } from './types';

export function BowlerGuide({ action }: { action: ActionType }) {
  const tone = action.type === 'mixed' ? colors.warn : action.type === 'not_mixed' ? colors.ok : colors.muted;
  const label = action.type === 'mixed' ? 'Mixed' : action.type === 'not_mixed' ? 'Good: not mixed' : 'Not checked yet';
  return (
    <View style={[s.card, { borderColor: tone }]}>
      <Text style={s.overline}>Your bowling action</Text>
      <Text style={[s.type, { color: tone }]}>{label}</Text>

      {action.one_thing && (
        <View style={s.one}>
          <Text style={s.oneLabel}>The one thing to do</Text>
          <View style={s.oneRow}>
            <Ionicons name="footsteps" size={26} color={colors.accent} />
            <Text style={s.oneText}>{action.one_thing}</Text>
          </View>
        </View>
      )}

      {action.steps.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={s.section}>{action.type === 'mixed' ? 'Practise it' : 'Next'}</Text>
          {action.steps.map((step, i) => (
            <View key={step} style={s.step}>
              <View style={s.num}><Text style={s.numText}>{i + 1}</Text></View>
              <Text style={s.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      )}

      {action.check && (
        <View style={s.check}>
          <Ionicons name="videocam" size={20} color={colors.ok} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.checkLabel}>Check it</Text>
            <Text style={s.stepText}>{action.check}</Text>
          </View>
        </View>
      )}

      {action.type !== 'unknown' && (
        <Text style={s.small}>This comes from one phone video, so ask your coach to check it too.</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1.5, padding: 16, gap: 14 },
  overline: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  type: { fontSize: 28, fontWeight: '800', marginTop: -8 },
  one: { backgroundColor: colors.cardAlt, borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.accent },
  oneLabel: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  oneRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  oneText: { flex: 1, color: colors.text, fontSize: 19, lineHeight: 27, fontWeight: '700' },
  section: { color: colors.text, fontSize: 16, fontWeight: '800' },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#04212A', fontWeight: '800' },
  stepText: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 23 },
  check: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  checkLabel: { color: colors.ok, fontWeight: '800', fontSize: 14 },
  small: { color: colors.muted, fontSize: 12 },
});
