// C4 technique view: the technique actions of the model check shown on the bowler's own body.
// Red = how the bowler moved in the analysed video, green = the same moment with the angle changed
// to the what-if target (e.g. trunk side-bend 52° -> 35°). Only the joint the advice is about moves.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { c4 } from '../src/api/c4';
import { SkeletonView } from '../src/c4/SkeletonView';
import type { TechniqueItem, TechniqueViewResult } from '../src/c4/types';
import { useApp } from '../src/state/AppContext';
import { Badge, Banner, Body, Button, Card, EmptyState, Loading, Screen, Section, Small } from '../src/ui/components';
import { colors, radius, type as t } from '../src/ui/theme';

const MOMENT: Record<string, string> = {
  release: 'ball release', ffc: 'front-foot contact', bfc: 'back-foot contact', bfc_to_ffc: 'back-foot to front-foot contact',
};
const deg = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v)}°`);

export default function TechniqueScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ demo?: string }>();
  const { athlete } = useApp();
  const [demo, setDemo] = useState(params.demo === '1');
  const [data, setData] = useState<TechniqueViewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (!athlete && !demo) {
    return <Screen><EmptyState icon="body-outline" title="Choose a bowler first" text="The technique view uses the bowler’s analysed videos." action="See a demo" onAction={() => setDemo(true)} /></Screen>;
  }
  if (loading && !data) return <Screen><Loading text="Drawing the technique change…" /></Screen>;
  if (!data) {
    return (
      <Screen footer={<Button title="Try again" icon="refresh" onPress={load} />}>
        <Banner tone="warn" icon="body-outline" title="Technique view not available"><Body muted>{error ?? 'No answer from the server.'}</Body></Banner>
      </Screen>
    );
  }

  const drawn = data.items.filter((i) => i.drawable).length;
  const footer = demo
    ? athlete ? <Button title={`Back to ${athlete.bowler_id}`} variant="secondary" icon="person-outline" onPress={() => { setData(null); setDemo(false); }} /> : undefined
    : <Button title="See a demo with sample videos" variant="secondary" icon="flask-outline" onPress={() => { setData(null); setDemo(true); }} />;

  return (
    <Screen footer={footer}>
      <Card>
        <Text style={t.overline}>How to read it</Text>
        <Body>The <Text style={{ color: colors.danger, fontWeight: '700' }}>red</Text> lines are how the bowler moved in the video. The <Text style={{ color: colors.ok, fontWeight: '700' }}>green</Text> lines are the same moment with the angle changed to the target the model check tested. The animation moves only that part of the body, from red to green and back.</Body>
      </Card>

      {data.synthetic && (
        <Banner tone="info" icon="flask-outline" title="Sample deliveries">
          <Body muted>Two made-up deliveries with known angles: one filmed from the front, one from the side. Real videos come from the Analyse tab.</Body>
        </Banner>
      )}

      {data.message && <Card><Body muted>{data.message}</Body></Card>}
      {!data.message && data.items.length > 0 && drawn === 0 && (
        <Banner tone="warn" icon="videocam-outline" title="Nothing could be drawn">
          <Body muted>The reasons are under each angle. The numbers still apply.</Body>
        </Banner>
      )}

      {data.items.map((it) => <ItemCard key={`${it.video_id ?? ''}-${it.feature}`} item={it} bones={data.bones} />)}

      <Section title="Read this carefully">
        <Card>{data.notes.map((n) => <Small key={n}>• {n}</Small>)}</Card>
      </Section>

      {!demo && (
        <Button title="Open the model check" variant="ghost" icon="flask-outline" onPress={() => router.push('/whatif')} />
      )}
    </Screen>
  );
}

function ItemCard({ item, bones }: { item: TechniqueItem; bones: [number, number][] }) {
  const [details, setDetails] = useState(false);
  const moment = item.event ? MOMENT[item.event] ?? item.event : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[t.heading, { flex: 1 }]}>{item.action}</Text>
        <Badge text={`${deg(item.value)} → ${deg(item.target)}`} tone={item.drawable ? 'ok' : 'neutral'} />
      </View>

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
            <Small>The arc shows the angle: the dashed blue line is “{item.guide.reference_label}”, the closer the line gets to it, the smaller the angle.</Small>
          )}
          {item.drawn_before != null && item.value != null && Math.abs(item.drawn_before - item.value) >= 1 && (
            <Small>On this single frame the angle reads {deg(item.drawn_before)} (the measured value {deg(item.value)} is smoothed over several frames), so the drawing applies the same change of {deg(Math.abs((item.target ?? 0) - item.value))}.</Small>
          )}
        </>
      ) : (
        <Banner tone="info" icon="information-circle-outline" title="No drawing for this one">
          <Body muted>{item.reason ?? 'This angle cannot be drawn.'}</Body>
        </Banner>
      )}

      {item.practice.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={t.overline}>Practise it (with your coach)</Text>
          {item.practice.map((d) => <Drill key={d.name} icon="football-outline" name={d.name} dose={d.dose} />)}
        </View>
      )}
      {item.exercises.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={t.overline}>Strength exercises</Text>
          {item.exercise_plan && <Small>{item.exercise_plan}</Small>}
          {item.exercises.map((e) => <Drill key={e.id} icon="barbell-outline" name={e.name} dose={e.dose ?? ''} />)}
        </View>
      )}

      <Pressable onPress={() => setDetails((d) => !d)} accessibilityRole="button" style={st.more}>
        <Text style={st.moreText}>{details ? 'Hide details' : 'More details'}</Text>
        <Ionicons name={details ? 'chevron-up' : 'chevron-down'} size={14} color={colors.primary} />
      </Pressable>
      {details && (
        <View style={{ gap: 4 }}>
          <Small>
            {item.label}{moment ? ` · at ${moment}` : ''}{item.limit != null ? ` · limit ${deg(item.limit)}` : ''}
            {item.view ? ` · ${item.view} camera` : ''}{item.video_id ? ` · video ${item.video_id}` : ''}
          </Small>
          {item.coach_note && <Small>Coach note{item.rule_id ? ` (${item.rule_id})` : ''}: {item.coach_note}</Small>}
          <Small>Exercise doses are a starting point; adjust them with your coach or physiotherapist.</Small>
        </View>
      )}
    </Card>
  );
}

function CueLine({ icon, color, label, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; text: string }) {
  return (
    <View style={st.cueLine}>
      <Ionicons name={icon} size={18} color={color} style={{ marginTop: 2 }} />
      <Text style={[t.body, { flex: 1, color: colors.text }]}><Text style={{ fontWeight: '800' }}>{label}: </Text>{text}</Text>
    </View>
  );
}

function Drill({ icon, name, dose }: { icon: keyof typeof Ionicons.glyphMap; name: string; dose: string }) {
  return (
    <View style={st.drill}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: colors.text }}>{name}</Text>
        {dose ? <Small>{dose}</Small> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  cue: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 8 },
  cueLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  drill: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  moreText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
});
