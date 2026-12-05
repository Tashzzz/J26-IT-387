// C4 technique view: a 3D illustration of a twist (shoulder counter-rotation, hip-shoulder separation).
//
// A GENERIC bowler at back-foot contact (not the bowler's body: one phone camera cannot measure a twist
// well). The shoulders and everything above them turn about the vertical axis against the hips by the
// bowler's own C2 numbers, animated from now (red) to the target (green) and back. The figure can be
// viewed from any side, so a school bowler can see what "shoulders twisting away from the hips" means.
// Drawn with the same line renderer as the skeleton view (no 3D library): 3D points -> camera -> 2D.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { Line, progressAt, type Pt } from './SkeletonView';
import { colors } from './theme';
import type { TopView } from './types';

type V3 = [number, number, number];   // metres: x towards the batter, y up, z to the bowler's left

// Generic right-arm bowler at back-foot contact, side-on, hips centred at (0, 1, 0).
// Shoulders start in line with the hips (no twist); the twist is applied below.
const BODY: Record<string, V3> = {
  head: [0, 1.74, 0], neck: [0, 1.55, 0],
  lSh: [0.19, 1.5, 0], rSh: [-0.19, 1.5, 0],
  lEl: [0.38, 1.66, 0.04], lWr: [0.52, 1.84, 0.04],           // front arm up, towards the batter
  rEl: [-0.42, 1.38, -0.03], rWr: [-0.62, 1.24, -0.03],       // bowling arm back
  lHip: [0.13, 1.0, 0], rHip: [-0.13, 1.0, 0], mid: [0, 1.0, 0],
  lKn: [0.36, 0.78, 0.03], lAn: [0.31, 0.38, 0.03], lToe: [0.43, 0.33, 0.04],   // front leg lifting
  rKn: [-0.16, 0.55, -0.02], rAn: [-0.18, 0.08, -0.02], rToe: [-0.05, 0.03, -0.02], // back leg on the ground
};
const UPPER = new Set(['head', 'neck', 'lSh', 'rSh', 'lEl', 'lWr', 'rEl', 'rWr']);
const LIMBS: [string, string][] = [
  ['lSh', 'lEl'], ['lEl', 'lWr'], ['rSh', 'rEl'], ['rEl', 'rWr'], ['neck', 'mid'],
  ['lHip', 'lKn'], ['lKn', 'lAn'], ['lAn', 'lToe'], ['rHip', 'rKn'], ['rKn', 'rAn'], ['rAn', 'rToe'],
];
const VIEWS = [
  { key: '3/4', label: '3/4', yaw: 35, pitch: 18 },
  { key: 'above', label: 'From above', yaw: 0, pitch: 88 },
  { key: 'behind', label: 'From behind', yaw: 90, pitch: 10 },
  { key: 'side', label: 'From the side', yaw: 0, pitch: 5 },
] as const;

const HIPS = colors.warn;
const NOW = colors.danger;
const TARGET = colors.ok;
const LIMB = '#5B6B9A';
const H = 300;

/** Turn the upper body about the vertical axis through the hips by `deg` (shoulders away from the batter). */
function twisted(deg: number): Record<string, V3> {
  const a = (deg * Math.PI) / 180;
  const out: Record<string, V3> = {};
  for (const [k, [x, y, z]] of Object.entries(BODY)) {
    out[k] = UPPER.has(k) ? [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)] : [x, y, z];
  }
  return out;
}

/** Camera: turn the world by yaw about the vertical, tilt by pitch, look along -z. Returns screen x, y and depth. */
function project(p: V3, yawDeg: number, pitchDeg: number): { x: number; y: number; d: number } {
  const yw = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180;
  const [x0, y0, z0] = [p[0], p[1] - 1.0, p[2]];             // centre on the hips
  const x1 = x0 * Math.cos(yw) - z0 * Math.sin(yw);
  const z1 = x0 * Math.sin(yw) + z0 * Math.cos(yw);
  const y2 = y0 * Math.cos(pt) - z1 * Math.sin(pt);
  const z2 = y0 * Math.sin(pt) + z1 * Math.cos(pt);
  return { x: x1, y: -y2, d: z2 };
}

function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

export function Bowler3D({ view }: { view: TopView }) {
  const [w, setW] = useState(0);
  const [cam, setCam] = useState<{ yaw: number; pitch: number }>({ yaw: VIEWS[0].yaw, pitch: VIEWS[0].pitch });
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const clock = useRef(0);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((r) => { if (r) setPlaying(false); }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      if (last != null) clock.current += Math.min(now - last, 100);
      last = now;
      setT(progressAt(clock.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const deg = view.now_deg + (view.target_deg - view.now_deg) * t;
  const live = mix(NOW, TARGET, t);
  const fromAbove = cam.pitch > 50;
  // the figure is about 1.9 m tall; from above only the trunk matters, so zoom in on the hips and shoulders
  const scale = ((H * 0.7) / 1.9) * (fromAbove ? 1.7 : 1);
  const centre: Pt = { x: w / 2, y: fromAbove ? H * 0.5 : H * 0.44 };
  const toScreen = (p: V3) => {
    const q = project(p, cam.yaw, cam.pitch);
    return { pt: { x: centre.x + q.x * scale, y: centre.y + q.y * scale }, d: q.d };
  };

  const nodes: ReactNode[] = [];
  if (w > 0) {
    const pose = twisted(deg);
    type Seg = { key: string; a: V3; b: V3; color: string; width: number; dashed?: boolean };
    const segs: Seg[] = [];
    // the "now" shoulders stay as a dashed reference while the figure turns to the target
    if (t > 0.02) {
      const ghost = twisted(view.now_deg);
      segs.push({ key: 'ghost', a: ghost.lSh, b: ghost.rSh, color: NOW, width: 3, dashed: true });
    }
    for (const [a, b] of LIMBS) segs.push({ key: `${a}-${b}`, a: pose[a], b: pose[b], color: LIMB, width: 7 });
    segs.push({ key: 'hips', a: pose.lHip, b: pose.rHip, color: HIPS, width: 9 });
    segs.push({ key: 'sh', a: pose.lSh, b: pose.rSh, color: live, width: 9 });
    // far segments first, so near ones are drawn on top (simple painter's order)
    const drawn = segs.map((sg) => {
      const A = toScreen(sg.a), B = toScreen(sg.b);
      return { sg, A, B, depth: (A.d + B.d) / 2 };
    }).sort((p, q) => p.depth - q.depth);
    for (const { sg, A, B, depth } of drawn) {
      const near = Math.max(0.55, Math.min(1, 0.8 + depth));                 // nearer = brighter and thicker
      nodes.push(<Line key={sg.key} a={A.pt} b={B.pt} color={sg.color} width={sg.width * near} dashed={sg.dashed} />);
    }
    const head = toScreen(pose.head);
    // from above the head would hide the hips and shoulders, so it becomes a small outline
    nodes.unshift(<View key="head" style={[fromAbove ? s.headRing : s.head, fromAbove
      ? { left: head.pt.x - 11, top: head.pt.y - 11 } : { left: head.pt.x - 15, top: head.pt.y - 15 }]} />);

    // ground arrow towards the batter + labels on the two lines
    const g0 = toScreen([0.2, 0, 0]).pt, g1 = toScreen([0.75, 0, 0]).pt;
    nodes.push(<Line key="bat" a={g0} b={g1} color={colors.accent} width={3} />);
    nodes.push(<Text key="batl" style={[s.tag, { left: g1.x - 20, top: g1.y + 6, color: colors.accent }]}>Batter →</Text>);
    const hl = toScreen(pose.lHip).pt, sl = toScreen(pose.lSh).pt;
    nodes.push(<Text key="hl" style={[s.tag, { left: hl.x + 10, top: hl.y - 8, color: HIPS }]}>Hips</Text>);
    nodes.push(<Text key="sl" style={[s.tag, { left: sl.x + 10, top: sl.y - 18, color: live }]}>Shoulders</Text>);
  }

  const turn = (d: number) => setCam((c) => ({ ...c, yaw: (c.yaw + d + 360) % 360 }));

  return (
    <View style={{ gap: 10 }}>
      <View style={s.note}>
        <Ionicons name="information-circle-outline" size={14} color={colors.muted} />
        <Text style={s.small}>Illustration using your numbers. It is not your body from the video.</Text>
      </View>
      <View style={s.canvas} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`3D illustration of a bowler. Shoulders turned ${Math.round(view.now_deg)} degrees from the hips now, target ${Math.round(view.target_deg)} degrees.`}>
        {nodes}
        <View style={s.angle} pointerEvents="none"><Text style={[s.angleText, { color: live }]}>{Math.round(deg)}°</Text></View>
        <Pressable onPress={() => setPlaying((p) => !p)} accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause animation' : 'Play animation'} style={s.play}>
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color={colors.text} />
        </Pressable>
        <Pressable onPress={() => turn(-30)} accessibilityRole="button" accessibilityLabel="Turn the figure left" style={[s.rot, { left: 10 }]}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Pressable onPress={() => turn(30)} accessibilityRole="button" accessibilityLabel="Turn the figure right" style={[s.rot, { right: 10 }]}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </View>
      <View style={s.views}>
        {VIEWS.map((v) => {
          const active = cam.yaw === v.yaw && cam.pitch === v.pitch;
          return (
            <Pressable key={v.key} onPress={() => setCam({ yaw: v.yaw, pitch: v.pitch })} accessibilityRole="button"
              accessibilityState={{ selected: active }} style={[s.chip, active && s.chipOn]}>
              <Text style={[s.chipText, active && { color: colors.accent }]}>{v.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.legend}>
        <Key color={HIPS} text="Hips" />
        <Key color={NOW} dashed text={`Shoulders now · ${Math.round(view.now_deg)}°`} />
        <Key color={TARGET} text={`Target · ${Math.round(view.target_deg)}°`} />
      </View>
      <Text style={s.small}>Watch the shoulders turn back towards the hips. Try “From above” to see the twist clearly, and
        “From the side” to see why a phone filming from the side can’t measure it well.</Text>
    </View>
  );
}

function Key({ color, text, dashed }: { color: string; text: string; dashed?: boolean }) {
  return (
    <View style={s.key}>
      <View style={[s.swatch, dashed ? { borderTopWidth: 3, borderStyle: 'dashed', borderColor: color, height: 0 } : { backgroundColor: color }]} />
      <Text style={s.keyText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  canvas: { height: H, backgroundColor: colors.bg, borderRadius: 14, overflow: 'hidden' },
  head: { position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: LIMB },
  headRing: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: LIMB },
  tag: { position: 'absolute', fontSize: 12, fontWeight: '800' },
  angle: { position: 'absolute', left: 12, top: 10, backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  angleText: { fontSize: 20, fontWeight: '800' },
  play: { position: 'absolute', right: 10, top: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  rot: { position: 'absolute', bottom: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  views: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentDim },
  chipText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  keyText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12, flexShrink: 1 },
});
