// C4 bowler mode "Fix it": C2 says which body part is at risk -> C4 shows how to fix it.
//   Body map  a simple person with the risky parts in red (from C2's breached angles); tap one.
//   Plan      1 Change (one thing to do + a wrong -> right animation + practice)
//             2 Strengthen (two exercises)   3 Protect (lighter bowling, pain = stop and see a physio)
//             4 Check (a friend films, the bowler answers Yes / No / Not sure; kept on this phone)
// All words come from the knowledge base (technique_cues, action_type_guide, fix_plan): a coach can change them.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getJson, setJson } from '../shell/storage';
import { FixAnimation, type FixKind } from './FixAnimation';
import { colors } from './theme';
import type { ActionType, TechniqueItem } from './types';

type Answer = 'yes' | 'no' | 'unsure';
type CheckLog = { date: string; answer: Answer }[];
export type FixPlanText = { protect?: string | null; pain?: string | null; check_after?: string | null } | null | undefined;

const PARTS: { key: FixKind; label: string; x: number; y: number }[] = [
  // positions on the 200 x 300 body map (front view; the front leg is the figure's left = screen right)
  { key: 'lower_back_lean', label: 'Lower back', x: 100, y: 104 },
  { key: 'lower_back_twist', label: 'Lower back (twist)', x: 100, y: 148 },
  { key: 'front_knee', label: 'Front knee', x: 122, y: 222 },
];

function BodyMap({ risky, selected, onSelect }: { risky: Set<FixKind>; selected: FixKind | null; onSelect: (k: FixKind) => void }) {
  const part = (st: object) => <View style={[m.part, st]} />;
  return (
    <View style={m.wrap}>
      <View style={m.body}>
        <View style={m.head} />
        {part({ left: 72, top: 52, width: 56, height: 108, borderRadius: 18 })}
        {part({ left: 40, top: 58, width: 18, height: 96, borderRadius: 9, transform: [{ rotate: '12deg' }] })}
        {part({ left: 142, top: 58, width: 18, height: 96, borderRadius: 9, transform: [{ rotate: '-12deg' }] })}
        {part({ left: 76, top: 160, width: 22, height: 124, borderRadius: 11 })}
        {part({ left: 102, top: 160, width: 22, height: 124, borderRadius: 11 })}
        {PARTS.map((p) => {
          const red = risky.has(p.key);
          if (!red) return null;
          const on = selected === p.key;
          return (
            <Pressable key={p.key} onPress={() => onSelect(p.key)} accessibilityRole="button" accessibilityLabel={`${p.label}: at risk, show how to fix it`}
              style={[m.spot, { left: p.x - 18, top: p.y - 18 }, on && m.spotOn]}>
              <Text style={m.bang}>!</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        {PARTS.filter((p) => risky.has(p.key)).map((p) => (
          <Pressable key={p.key} onPress={() => onSelect(p.key)} accessibilityRole="button"
            style={[m.row, selected === p.key && { borderColor: colors.danger, backgroundColor: '#3A1D2A' }]}>
            <View style={m.redDot} />
            <Text style={m.rowText}>{p.label}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        ))}
        <Text style={m.hint}>Tap a red part to see how to fix it.</Text>
      </View>
    </View>
  );
}

function Step({ n, title, icon, children }: { n: number; title: string; icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  return (
    <View style={p.step}>
      <View style={p.stepHead}>
        <View style={p.num}><Text style={p.numText}>{n}</Text></View>
        <Ionicons name={icon} size={18} color={colors.accent} />
        <Text style={p.stepTitle}>{title}</Text>
      </View>
      <View style={{ gap: 10 }}>{children}</View>
    </View>
  );
}

export function FixIt({ items, action, fixPlan, athleteId, onFilm }: {
  items: TechniqueItem[]; action: ActionType | null | undefined; fixPlan: FixPlanText; athleteId: number | string | null; onFilm?: () => void;
}) {
  // one entry per body part: the first (worst) item C2 found for it
  const byPart = useMemo(() => {
    const out = new Map<FixKind, TechniqueItem>();
    for (const it of items) {
      const part = (it.body_part ?? null) as FixKind | null;
      if (part && !out.has(part)) out.set(part, it);
    }
    return out;
  }, [items]);
  const risky = new Set(byPart.keys());
  const [selected, setSelected] = useState<FixKind | null>(null);
  useEffect(() => { if (!selected || !risky.has(selected)) setSelected(PARTS.find((x) => risky.has(x.key))?.key ?? null); }, [items]); // eslint-disable-line

  if (!risky.size) {
    return (
      <View style={[p.card, { borderColor: colors.ok }]}>
        <Ionicons name="checkmark-circle" size={36} color={colors.ok} />
        <Text style={[p.big, { color: colors.ok }]}>No risky body part found</Text>
        <Text style={p.text}>Keep bowling the way you do now, and check again after your next video.</Text>
      </View>
    );
  }

  const it = selected ? byPart.get(selected) ?? null : null;
  const twist = selected === 'lower_back_twist';
  const oneThing = twist ? action?.one_thing ?? it?.cue?.do : it?.cue?.do;
  const practice = twist && action?.steps?.length ? action.steps : it?.practice?.[0] ? [`${it.practice[0].name}: ${it.practice[0].dose}`] : [];
  const question = it?.check_question ?? action?.check ?? 'Did it look right on the video?';

  return (
    <View style={{ gap: 12 }}>
      <View style={p.card}>
        <Text style={p.overline}>Where the risk is</Text>
        <BodyMap risky={risky} selected={selected} onSelect={setSelected} />
      </View>

      {it && selected && (
        <View style={[p.card, { borderColor: colors.danger }]}>
          <Text style={p.overline}>How to fix it</Text>
          <Text style={p.big}>{PARTS.find((x) => x.key === selected)?.label}</Text>
          {it.why_plain && <Text style={p.text}>{it.why_plain}</Text>}

          <Step n={1} title="Change" icon="swap-horizontal">
            {oneThing && <Text style={p.one}>{oneThing}</Text>}
            <FixAnimation key={selected} kind={selected} from={it.value} to={it.target} />
            {practice.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={p.sub}>Practise it</Text>
                {practice.map((line, i) => (
                  <View key={line} style={p.line}><Text style={p.bullet}>{i + 1}.</Text><Text style={p.text}>{line}</Text></View>
                ))}
              </View>
            )}
          </Step>

          {it.exercises.length > 0 && (
            <Step n={2} title="Strengthen" icon="barbell-outline">
              {it.exercises.slice(0, 2).map((e) => (
                <View key={e.id} style={p.line}><Text style={p.bullet}>•</Text><Text style={p.text}><Text style={{ fontWeight: '800' }}>{e.name}</Text>{e.dose ? `: ${e.dose}` : ''}</Text></View>
              ))}
              {it.exercise_plan && <Text style={p.small}>{it.exercise_plan}</Text>}
            </Step>
          )}

          <Step n={it.exercises.length > 0 ? 3 : 2} title="Protect" icon="shield-checkmark-outline">
            {fixPlan?.protect && <Text style={p.text}>{fixPlan.protect}</Text>}
            {fixPlan?.pain && (
              <View style={p.pain}><Ionicons name="medkit-outline" size={18} color={colors.danger} /><Text style={[p.text, { flex: 1 }]}>{fixPlan.pain}</Text></View>
            )}
          </Step>

          <Step n={it.exercises.length > 0 ? 4 : 3} title="Check" icon="videocam-outline">
            {fixPlan?.check_after && <Text style={p.small}>{fixPlan.check_after}</Text>}
            <SelfCheck key={`${athleteId}-${selected}`} storageKey={`cricshield.c4.selfcheck.${athleteId ?? 'demo'}.${selected}`} question={question} onFilm={onFilm} />
          </Step>
        </View>
      )}
    </View>
  );
}

/** The bowler watches the friend's video on the phone and answers; kept on this phone, newest first. */
function SelfCheck({ storageKey, question, onFilm }: { storageKey: string; question: string; onFilm?: () => void }) {
  const [log, setLog] = useState<CheckLog>([]);
  const [last, setLast] = useState<Answer | null>(null);
  useEffect(() => { getJson<CheckLog>(storageKey, []).then(setLog); }, [storageKey]);
  const answer = async (a: Answer) => {
    const next = [{ date: new Date().toISOString().slice(0, 10), answer: a }, ...log].slice(0, 10);
    setLog(next); setLast(a);
    await setJson(storageKey, next);
  };
  const reply: Record<Answer, { text: string; color: string }> = {
    yes: { text: 'Great! Keep practising so it stays that way.', color: colors.ok },
    no: { text: 'That is normal at first. Go back to step 1 and practise slowly.', color: colors.warn },
    unsure: { text: 'Show the video to your coach and ask them.', color: colors.accent },
  };
  const word: Record<Answer, string> = { yes: 'Yes', no: 'No', unsure: 'Not sure' };
  return (
    <View style={{ gap: 10 }}>
      <Text style={p.question}>{question}</Text>
      <View style={p.answers}>
        {(['yes', 'no', 'unsure'] as Answer[]).map((a) => (
          <Pressable key={a} onPress={() => answer(a)} accessibilityRole="button"
            style={({ pressed }) => [p.answer, last === a && { borderColor: reply[a].color, backgroundColor: `${reply[a].color}22` }, pressed && { opacity: 0.8 }]}>
            <Ionicons name={a === 'yes' ? 'checkmark-circle' : a === 'no' ? 'close-circle' : 'help-circle'} size={18} color={a === 'yes' ? colors.ok : a === 'no' ? colors.danger : colors.accent} />
            <Text style={p.answerText}>{word[a]}</Text>
          </Pressable>
        ))}
      </View>
      {last && <Text style={[p.text, { color: reply[last].color, fontWeight: '700' }]}>{reply[last].text}</Text>}
      {log.length > 0 && (
        <Text style={p.small}>Your checks: {log.slice(0, 4).map((l) => `${word[l.answer]} (${l.date})`).join(' · ')}. This is your own check, not a measurement.</Text>
      )}
      {onFilm && (
        <Pressable onPress={onFilm} accessibilityRole="button" style={p.film}>
          <Ionicons name="cloud-upload-outline" size={16} color={colors.accent} />
          <Text style={p.filmText}>Or upload the video for the app to measure</Text>
        </Pressable>
      )}
    </View>
  );
}

const m = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  body: { width: 200, height: 300 },
  head: { position: 'absolute', left: 80, top: 4, width: 40, height: 44, borderRadius: 22, backgroundColor: '#3B4A78' },
  part: { position: 'absolute', backgroundColor: '#3B4A78' },
  spot: { position: 'absolute', width: 36, height: 36, borderRadius: 18, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFFFF33' },
  spotOn: { borderColor: '#FFFFFF', transform: [{ scale: 1.15 }] },
  bang: { color: '#FFFFFF', fontWeight: '900', fontSize: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10 },
  redDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.danger },
  rowText: { flex: 1, color: colors.text, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: 12 },
});

const p = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, padding: 16, gap: 14 },
  overline: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  big: { color: colors.text, fontSize: 24, fontWeight: '800' },
  text: { color: colors.text, fontSize: 15, lineHeight: 22, flexShrink: 1 },
  one: { color: colors.text, fontSize: 18, lineHeight: 26, fontWeight: '800' },
  sub: { color: colors.text, fontSize: 14, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  step: { gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#04212A', fontWeight: '800' },
  stepTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  line: { flexDirection: 'row', gap: 8 },
  bullet: { color: colors.accent, fontWeight: '800', width: 18 },
  pain: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: '#3A1D2A', borderRadius: 10, padding: 10 },
  question: { color: colors.text, fontSize: 16, lineHeight: 23, fontWeight: '700' },
  answers: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  answerText: { color: colors.text, fontWeight: '800' },
  film: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  filmText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
});
