// C4 technique view: the technique actions of the model check shown on the bowler's own body.
// Red = how the bowler moved in the analysed video, green = the same moment with the angle changed
// to the what-if target (e.g. trunk side-bend 52° -> 35°). Only the joint the advice is about moves.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { c4 } from '../src/api/c4';
import { SkeletonView } from '../src/c4/SkeletonView';
import type { TechniqueItem, TechniqueViewResult } from '../src/c4/types';
import { useApp } from '../src/state/AppContext';
import { Badge, Banner, Body, Button, Card, EmptyState, Loading, Screen, Section, Small } from '../src/ui/components';
import { colors, type as t } from '../src/ui/theme';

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
  const moment = item.event ? MOMENT[item.event] ?? item.event : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[t.heading, { flex: 1 }]}>{item.action}</Text>
        <Badge text={`${deg(item.value)} → ${deg(item.target)}`} tone={item.drawable ? 'ok' : 'neutral'} />
      </View>
      <Small>
        {item.label}{moment ? ` · at ${moment}` : ''}{item.limit != null ? ` · limit ${deg(item.limit)}` : ''}
        {item.view ? ` · ${item.view} camera` : ''}{item.video_id ? ` · ${item.video_id}` : ''}
      </Small>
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
          />
          {item.drawn_before != null && item.value != null && Math.abs(item.drawn_before - item.value) >= 1 && (
            <Small>On this single frame the angle reads {deg(item.drawn_before)} (the measured value {deg(item.value)} is smoothed over several frames), so the drawing applies the same change of {deg(Math.abs((item.target ?? 0) - item.value))}.</Small>
          )}
        </>
      ) : (
        <Banner tone="info" icon="information-circle-outline" title="Not drawn">
          <Body muted>{item.reason ?? 'This angle cannot be drawn.'}</Body>
        </Banner>
      )}
    </Card>
  );
}
