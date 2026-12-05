// C4 Technique view (owner: Rathnayaka R.): the model check's technique actions shown on the bowler's own body.
// C2 finds which joint angle is over its limit and C3 shows how much it pushes the risk up; this screen shows
// the FIX: the same moment of the delivery with that angle changed to the model check's target
// (red = how the bowler moved, green = the target), how to practise it, and the exercises behind it.
// Data: POST /recommend/athletes/{id}/technique-view  (demo: GET /recommend/technique-view/demo)
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { c4 } from '../../src/api/c4';
import { useC4 } from '../../src/c4/C4Context';
import { SkeletonView } from '../../src/c4/SkeletonView';
import { ActionTypeCard } from '../../src/c4/ActionTypeCard';
import { SwipeCards } from '../../src/c4/SwipeCards';
import { Bowler3D } from '../../src/c4/Bowler3D';
import { EvidenceFrames } from '../../src/c4/TwistViews';
import { colors } from '../../src/c4/theme';
import type { Confidence, TechniqueItem, TechniqueViewResult } from '../../src/c4/types';
import { Banner, Body, Button, Card, Chips, H, Label, Loading, Pill, Screen, Small } from '../../src/c4/ui';

const MOMENT: Record<string, string> = {
  release: 'ball release', ffc: 'front-foot contact', bfc: 'back-foot contact', bfc_to_ffc: 'back-foot to front-foot contact',
};
// Twists are explained by the action-type card in bowler mode (no degrees); coach mode shows the detail.
const TWISTS = new Set(['shoulder_counter_rotation_deg', 'hip_shoulder_separation_bfc_deg']);
type Mode = 'bowler' | 'coach';

const deg = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v)}°`);

export default function TechniqueScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ demo?: string }>();
  const { athlete } = useC4();
  const [demo, setDemo] = useState(params.demo === '1');
  const [data, setData] = useState<TechniqueViewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('bowler');

  const load = useCallback(async () => {
    if (!demo && athlete?.id == null) return;
    setLoading(true);
    setError(null);
    try {
      setData(demo ? await c4.techniqueViewDemo() : await c4.techniqueView(athlete!.id));
    } catch (e) {
      setData(null);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [demo, athlete]);

  useEffect(() => { load(); }, [load]);

  const switchTo = (toDemo: boolean) => { setData(null); setDemo(toDemo); };

  if (!athlete && !demo) {
    return (
      <Screen>
        <Card><Body muted>Choose a bowler first. The technique view uses the bowler’s analysed videos.</Body></Card>
        <Button title="See a demo with sample videos" variant="secondary" icon="flask-outline" onPress={() => switchTo(true)} />
      </Screen>
    );
  }
  if (loading && !data) return <Screen><Loading text="Drawing the technique change…" /></Screen>;
  if (!data) {
    return (
      <Screen>
        <Banner tone="warn" icon="body-outline" title="Technique view not available"><Body muted>{error ?? 'No answer from the server.'}</Body></Banner>
        <Button title="Try again" icon="refresh" onPress={load} />
      </Screen>
    );
  }

  const drawn = data.items.filter((i) => i.drawable).length;

  return (
    <Screen>
      <Chips<Mode> options={[{ value: 'bowler', label: 'For the bowler' }, { value: 'coach', label: 'For the coach' }]}
        value={mode} onChange={setMode} />

      {mode === 'bowler' ? (
        <Card>
          <H>What to work on</H>
          <Body>
            <Text style={{ color: colors.danger, fontWeight: '700' }}>Red</Text> is how you bowl now.{' '}
            <Text style={{ color: colors.ok, fontWeight: '700' }}>Green</Text> is the target. Change one thing at a time, with your coach.
          </Body>
        </Card>
      ) : (
        <Card>
          <H>How to read it</H>
          <Body>
            Red is the bowler as recorded, green the model check's target. Drawings are only made for angles one phone
            can measure in its picture (trunk side-bend from the front or behind, knee bend from the side).
          </Body>
          <Small>The joint-angle check (C2) found what is over the limit and the risk check (C3) shows how much it adds.
            This screen shows what to change and how to practise it.</Small>
        </Card>
      )}

      {data.synthetic && (
        <Banner tone="info" icon="flask-outline" title="Sample deliveries">
          <Body muted>Two made-up deliveries with known angles: one filmed from the front, one from the side. Real videos come from Analyse.</Body>
        </Banner>
      )}

      {data.action_type && (mode === 'bowler'
        ? <SwipeCards action={data.action_type} />
        : <ActionTypeCard action={data.action_type} mode={mode} />)}

      {data.message && <Card><Body muted>{data.message}</Body></Card>}
      {mode === 'coach' && !data.message && data.items.length > 0 && drawn === 0 && (
        <Banner tone="warn" icon="videocam-outline" title="Nothing could be drawn">
          <Body muted>The reasons are under each angle. The advice still applies.</Body>
        </Banner>
      )}

      {data.items
        .filter((it) => mode === 'coach' || !TWISTS.has(it.feature))
        .map((it) => mode === 'coach'
          ? <ItemCard key={`${it.video_id ?? ''}-${it.feature}`} item={it} bones={data.bones} onOpen={(path) => router.push(path)} />
          : <BowlerItemCard key={`${it.video_id ?? ''}-${it.feature}`} item={it} bones={data.bones} />)}

      {mode === 'coach' ? (
        <View style={{ gap: 10 }}>
          <H>Read this carefully</H>
          <Card>{data.notes.map((n) => <Small key={n}>• {n}</Small>)}</Card>
        </View>
      ) : (
        <Small>{data.notes[1] ?? ''}</Small>
      )}

      {demo
        ? athlete ? <Button title={`Back to ${athlete.bowler_id}`} variant="secondary" icon="person-outline" onPress={() => switchTo(false)} /> : null
        : <Button title="See a demo with sample videos" variant="secondary" icon="flask-outline" onPress={() => switchTo(true)} />}
    </Screen>
  );
}

/** Bowler mode: what to do, the drawing (if this camera can show it) and one drill. No degrees or warnings. */
function BowlerItemCard({ item, bones }: { item: TechniqueItem; bones: [number, number][] }) {
  return (
    <Card>
      <Text style={st.title}>{item.action}</Text>
      {item.cue && (
        <View style={st.cue}>
          {item.cue.do && <CueLine icon="checkmark-circle" color={colors.ok} label="Do" text={item.cue.do} />}
          {item.cue.feel && <CueLine icon="bulb" color={colors.warn} label="Feel" text={item.cue.feel} />}
        </View>
      )}
      {item.drawable && item.actual && item.suggested ? (
        <SkeletonView
          actual={item.actual}
          suggested={item.suggested}
          moved={item.moved}
          bones={bones}
          pivot={item.pivot}
          turnDeg={item.turn_deg}
          before={item.drawn_before}
          after={item.drawn_after}
          guide={item.guide}
        />
      ) : (
        <Small>No picture from this camera angle. Your coach can see the details in “For the coach”.</Small>
      )}
      {item.practice[0] && (
        <View style={{ gap: 6 }}>
          <Label>Practise it</Label>
          <Drill icon="football-outline" name={item.practice[0].name} dose={item.practice[0].dose} />
        </View>
      )}
    </Card>
  );
}

function ItemCard({ item, bones, onOpen }: {
  item: TechniqueItem; bones: [number, number][]; onOpen: (path: '/insights/thresholds' | '/risk') => void;
}) {
  const [details, setDetails] = useState(false);
  const moment = item.event ? MOMENT[item.event] ?? item.event : null;
  return (
    <Card>
      <View style={st.head}>
        <Text style={st.title}>{item.action}</Text>
        <Pill text={`${deg(item.value)} → ${deg(item.target)}`} tone={item.drawable ? 'ok' : 'neutral'} />
      </View>

      {/* where the problem was found (C2 / C3) - this screen shows the fix */}
      <View style={st.found}>
        <Ionicons name="search-outline" size={14} color={colors.muted} />
        <Text style={st.foundText}>
          Found by the joint-angle check: {deg(item.value)}{item.limit != null ? `, limit ${deg(item.limit)}` : ''}
          {moment ? ` at ${moment}` : ''}.
        </Text>
      </View>
      <View style={st.links}>
        <LinkChip label="Angle limits (C2)" onPress={() => onOpen('/insights/thresholds')} />
        <LinkChip label="Risk factors (C3)" onPress={() => onOpen('/risk')} />
      </View>
      <ConfidenceNote level={item.confidence} note={item.confidence_note} />

      {item.cue && (
        <View style={st.cue}>
          {item.cue.do && <CueLine icon="checkmark-circle" color={colors.ok} label="Do" text={item.cue.do} />}
          {item.cue.avoid && <CueLine icon="close-circle" color={colors.danger} label="Avoid" text={item.cue.avoid} />}
          {item.cue.feel && <CueLine icon="bulb" color={colors.warn} label="Feel" text={item.cue.feel} />}
        </View>
      )}

      {item.drawable && item.actual && item.suggested ? (
        <>
          <SkeletonView
            actual={item.actual}
            suggested={item.suggested}
            moved={item.moved}
            bones={bones}
            pivot={item.pivot}
            turnDeg={item.turn_deg}
            before={item.drawn_before}
            after={item.drawn_after}
            guide={item.guide}
          />
          {item.guide && (
            <Small>The arc shows the angle. The dashed line is “{item.guide.reference_label}”: the closer the body line gets to it, the smaller the angle.</Small>
          )}
          {item.drawn_before != null && item.value != null && Math.abs(item.drawn_before - item.value) >= 1 && (
            <Small>On this single frame the angle reads {deg(item.drawn_before)} (the measured value {deg(item.value)} is smoothed over several frames), so the drawing applies the same change of {deg(Math.abs((item.target ?? 0) - item.value))}.</Small>
          )}
        </>
      ) : (
        <>
          <Banner tone="info" icon="information-circle-outline" title="No drawing on your body for this one">
            <Body muted>{item.reason ?? 'This angle cannot be drawn.'}</Body>
          </Banner>
          {item.top_view && (
            <View style={{ gap: 6 }}>
              <Label>What the twist looks like</Label>
              <Bowler3D view={item.top_view} />
            </View>
          )}
          {item.evidence.length > 0 && (
            <View style={{ gap: 6 }}>
              <Label>For your coach: your real frames</Label>
              <EvidenceFrames frames={item.evidence} bones={bones} />
            </View>
          )}
        </>
      )}

      {item.practice.length > 0 && (
        <View style={{ gap: 6 }}>
          <Label>Practise it (with your coach)</Label>
          {item.practice.map((d) => <Drill key={d.name} icon="football-outline" name={d.name} dose={d.dose} />)}
        </View>
      )}
      {item.exercises.length > 0 && (
        <View style={{ gap: 6 }}>
          <Label>Strength exercises</Label>
          {item.exercise_plan && <Small>{item.exercise_plan}</Small>}
          {item.exercises.map((e) => <Drill key={e.id} icon="barbell-outline" name={e.name} dose={e.dose ?? ''} />)}
        </View>
      )}

      <Pressable onPress={() => setDetails((d) => !d)} accessibilityRole="button" style={st.more}>
        <Text style={st.moreText}>{details ? 'Hide details' : 'More details'}</Text>
        <Ionicons name={details ? 'chevron-up' : 'chevron-down'} size={14} color={colors.accent} />
      </Pressable>
      {details && (
        <View style={{ gap: 4 }}>
          <Small>
            {item.label}{item.view ? ` · ${item.view} camera` : ''}{item.video_id ? ` · video ${item.video_id}` : ''}
          </Small>
          {item.coach_note && <Small>Coach note{item.rule_id ? ` (${item.rule_id})` : ''}: {item.coach_note}</Small>}
          <Small>Exercise doses are a starting point; adjust them with your coach or physiotherapist.</Small>
        </View>
      )}
    </Card>
  );
}

const CONF: Record<Confidence, { icon: keyof typeof Ionicons.glyphMap; color: string; title: string }> = {
  good: { icon: 'checkmark-done-outline', color: colors.ok, title: 'Good measurement' },
  limited: { icon: 'alert-circle-outline', color: colors.warn, title: 'Approximate measurement' },
  low: { icon: 'eye-off-outline', color: colors.warn, title: 'Low-confidence estimate' },
  unknown: { icon: 'help-circle-outline', color: colors.muted, title: 'Accuracy not known' },
};

/** How far to trust the angle (from C2's reliability): a full warning for low confidence, a short line otherwise. */
function ConfidenceNote({ level, note }: { level: Confidence; note: string }) {
  const c = CONF[level] ?? CONF.unknown;
  if (level === 'low') {
    return <Banner tone="warn" icon={c.icon} title={c.title}><Body muted>{note}</Body></Banner>;
  }
  return (
    <View style={st.found}>
      <Ionicons name={c.icon} size={14} color={c.color} />
      <Text style={[st.foundText, { color: c.color }]}>{c.title}. <Text style={{ color: colors.muted }}>{note}</Text></Text>
    </View>
  );
}

function LinkChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ pressed }) => [st.link, pressed && { opacity: 0.7 }]}>
      <Text style={st.linkText}>{label}</Text>
      <Ionicons name="chevron-forward" size={12} color={colors.accent} />
    </Pressable>
  );
}

function CueLine({ icon, color, label, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; text: string }) {
  return (
    <View style={st.cueLine}>
      <Ionicons name={icon} size={18} color={color} style={{ marginTop: 2 }} />
      <Text style={st.cueText}><Text style={{ fontWeight: '800' }}>{label}: </Text>{text}</Text>
    </View>
  );
}

function Drill({ icon, name, dose }: { icon: keyof typeof Ionicons.glyphMap; name: string; dose: string }) {
  return (
    <View style={st.drill}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={st.drillName}>{name}</Text>
        {dose ? <Small>{dose}</Small> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '700' },
  found: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  foundText: { flex: 1, color: colors.muted, fontSize: 13 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  linkText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  cue: { backgroundColor: colors.cardAlt, borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: colors.border },
  cueLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  cueText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  drill: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 },
  drillName: { color: colors.text, fontWeight: '700' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  moreText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
});
