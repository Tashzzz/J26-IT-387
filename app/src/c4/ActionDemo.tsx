// C4 bowler mode: "Matched vs Mixed" demo, side by side, as an ANIMATION of two example actions
// (no one was available to film real demo videos). Each panel plays a simplified delivery stride from
// back-foot landing to release, seen from behind and above:
//   Matched  hips and shoulders open together (side-on -> front-on)
//   Mixed    hips already open at back-foot landing while the shoulders stay side-on and twist further back,
//            then whip round at release (Portus 2001: separation or counter-rotation of 30 deg or more)
// The shoulder line turns red while hips and shoulders are 30 deg or more apart, so the difference is easy
// to see. Labelled as an animation, not a real bowler and not the bowler's video.
// If real demo clips become available, put their URLs in DEMO_VIDEOS and they are shown instead.
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { LIMBS, posed, project, type V3 } from './figure3d';
import { Line, type Pt } from './SkeletonView';
import { colors } from './theme';

/** Real demo clips (filmed with consent), if the team gets them later. Empty = use the animation. */
export const DEMO_VIDEOS: { matched?: string; mixed?: string } = {};

const CYCLE_MS = 3600;
const MIXED_AT = 30;
const CAM = { yaw: 62, pitch: 38 };        // from behind the bowler and above
const H = 220;
const LIMB = '#5B6B9A';
const HIPS = colors.warn;

type Kind = 'matched' | 'mixed';

const lerp = (a: number, b: number, u: number) => a + (b - a) * Math.max(0, Math.min(1, u));
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** Moment of the stride (0..1) -> hip and shoulder turn in degrees from side-on (0) to front-on (80). */
export function stride(kind: Kind, p: number): { hip: number; shoulder: number; moment: string } {
  const moment = p < 0.2 ? 'Back foot lands' : p < 0.72 ? 'Delivery stride' : 'Release';
  if (kind === 'matched') {
    const turn = lerp(0, 80, ease((p - 0.2) / 0.52));
    return { hip: turn, shoulder: turn, moment };
  }
  const hip = lerp(40, 80, ease((p - 0.2) / 0.52));             // hips already open at back-foot landing
  const shoulder = p < 0.45
    ? lerp(0, -15, ease((p - 0.2) / 0.25))                        // shoulders twist further back (counter-rotation)
    : lerp(-15, 80, ease((p - 0.45) / 0.27));                    // then whip round to release
  return { hip, shoulder, moment };
}

function Panel({ kind, p, you }: { kind: Kind; p: number; you: boolean }) {
  const [w, setW] = useState(0);
  const { hip, shoulder } = stride(kind, p);
  const apart = Math.abs(shoulder - hip);
  const shColor = apart >= MIXED_AT ? colors.danger : colors.ok;
  const nodes: ReactNode[] = [];
  if (w > 0) {
    const pose = posed(hip, shoulder);
    const scale = (H * 0.72) / 1.9;
    const c: Pt = { x: w / 2, y: H * 0.46 };
    const sc = (v: V3) => { const q = project(v, CAM.yaw, CAM.pitch); return { pt: { x: c.x + q.x * scale, y: c.y + q.y * scale }, d: q.d }; };
    const segs = [
      ...LIMBS.map(([a, b]) => ({ k: `${a}-${b}`, a: pose[a], b: pose[b], color: LIMB, width: 6 })),
      { k: 'hips', a: pose.lHip, b: pose.rHip, color: HIPS, width: 9 },
      { k: 'sh', a: pose.lSh, b: pose.rSh, color: shColor, width: 9 },
    ].map((g) => { const A = sc(g.a), B = sc(g.b); return { ...g, A, B, d: (A.d + B.d) / 2 }; }).sort((x, y) => x.d - y.d);
    for (const g of segs) nodes.push(<Line key={g.k} a={g.A.pt} b={g.B.pt} color={g.color} width={g.width} />);
    const head = sc(pose.head).pt;
    nodes.push(<View key="head" style={[s.head, { left: head.x - 12, top: head.y - 12 }]} />);
    const g0 = sc([0.3, 0, 0]).pt, g1 = sc([0.9, 0, 0]).pt;
    nodes.push(<Line key="bat" a={g0} b={g1} color={colors.accent} width={3} />);
    nodes.push(<Text key="batl" style={[s.batter, { left: g1.x - 24, top: g1.y + 4 }]}>Batter →</Text>);
  }
  const good = kind === 'matched';
  return (
    <View style={[s.panel, you && { borderColor: good ? colors.ok : colors.warn }]}>
      <View style={s.canvas} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={good ? 'Animation of a matched action: hips and shoulders turn together'
          : 'Animation of a mixed action: shoulders twist away from the hips, then whip round'}>
        {nodes}
      </View>
      <View style={s.labelRow}>
        <Ionicons name={good ? 'checkmark-circle' : 'close-circle'} size={16} color={good ? colors.ok : colors.danger} />
        <Text style={[s.label, { color: good ? colors.ok : colors.danger }]}>{good ? 'Matched' : 'Mixed'}</Text>
        {you && <Text style={[s.you, { color: good ? colors.ok : colors.warn }]}>You</Text>}
      </View>
      <Text style={s.small}>{good ? 'Hips and shoulders turn together' : 'Shoulders twist away from the hips'}</Text>
    </View>
  );
}

function DemoVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (pl) => { pl.loop = true; pl.muted = true; pl.play(); });
  return <VideoView player={player} style={s.canvas} contentFit="contain" nativeControls={false} />;
}

export function ActionDemo({ yours }: { yours: 'mixed' | 'not_mixed' | 'unknown' }) {
  const [playing, setPlaying] = useState(true);
  const [p, setP] = useState(0);
  const clock = useRef(0);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((r) => { if (r) { setPlaying(false); setP(0.45); } }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      if (last != null) clock.current += Math.min(now - last, 100);
      last = now;
      setP((clock.current % CYCLE_MS) / CYCLE_MS);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  if (DEMO_VIDEOS.matched && DEMO_VIDEOS.mixed) {
    return (
      <View style={s.row}>
        {(['matched', 'mixed'] as const).map((k) => (
          <View key={k} style={s.panel}><DemoVideo uri={DEMO_VIDEOS[k]!} /><Text style={s.label}>{k === 'matched' ? 'Matched' : 'Mixed'}</Text></View>
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={s.top}>
        <Text style={s.moment}>{stride('matched', p).moment}</Text>
        <Pressable onPress={() => setPlaying((v) => !v)} accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause animation' : 'Play animation'} style={s.play}>
          <Ionicons name={playing ? 'pause' : 'play'} size={16} color={colors.text} />
        </Pressable>
      </View>
      <View style={s.row}>
        <Panel kind="matched" p={p} you={yours === 'not_mixed'} />
        <Panel kind="mixed" p={p} you={yours === 'mixed'} />
      </View>
      <View style={s.legend}>
        <Key color={HIPS} text="Hips" />
        <Key color={colors.ok} text="Shoulders with the hips" />
        <Key color={colors.danger} text="Shoulders twisted away" />
      </View>
      <View style={s.note}>
        <Ionicons name="film-outline" size={13} color={colors.muted} />
        <Text style={s.small}>Animation of two example actions, seen from behind. Not a real bowler and not your video.</Text>
      </View>
    </View>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  return (
    <View style={s.key}>
      <View style={[s.swatch, { backgroundColor: color }]} />
      <Text style={s.keyText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  panel: { flex: 1, gap: 4, borderWidth: 1.5, borderColor: 'transparent', borderRadius: 14, padding: 4 },
  canvas: { height: H, backgroundColor: colors.bg, borderRadius: 12, overflow: 'hidden' },
  head: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: LIMB },
  batter: { position: 'absolute', color: colors.accent, fontSize: 10, fontWeight: '800' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  label: { fontSize: 15, fontWeight: '800', color: colors.text },
  you: { marginLeft: 'auto', fontSize: 12, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12, flexShrink: 1, paddingHorizontal: 4 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  moment: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  play: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 18, height: 4, borderRadius: 2 },
  keyText: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
