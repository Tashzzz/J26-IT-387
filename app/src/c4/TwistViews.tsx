// C4 technique view for twists about the vertical axis (shoulder counter-rotation, hip-shoulder separation).
// One phone camera cannot measure these well (C2 rates them "poor" from every view), so they are NOT drawn on
// the bowler's body. Instead:
//   EvidenceFrames  the bowler's REAL skeleton at back-foot and front-foot contact, unchanged, with the shoulder
//                   line and hip line highlighted, so a coach can check the twist by eye on the actual frames.
//   TopViewDiagram  a schematic seen from above that explains what the twist is (now -> target), clearly
//                   labelled as a diagram that is not drawn from the video.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { fitter, Line, progressAt, type Pt } from './SkeletonView';
import { colors } from './theme';
import type { EvidenceFrame, TopView } from './types';

const SHOULDERS = colors.accent;
const HIPS = colors.warn;
const BODY = '#4A5680';
const NOW = colors.danger;
const TARGET = colors.ok;

/** Two still frames from the bowler's own video: nothing is moved or added except the two coloured lines. */
export function EvidenceFrames({ frames, bones }: { frames: EvidenceFrame[]; bones: [number, number][] }) {
  if (!frames.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.row}>
        {frames.map((f) => <Frame key={f.event} frame={f} bones={bones} />)}
      </View>
      <View style={s.legend}>
        <Key color={SHOULDERS} text="Shoulder line" />
        <Key color={HIPS} text="Hip line" />
      </View>
      <Text style={s.small}>Your real frames, not changed. From one camera the twist is hard to judge, so check these with your coach.</Text>
    </View>
  );
}

function Frame({ frame, bones }: { frame: EvidenceFrame; bones: [number, number][] }) {
  const [w, setW] = useState(0);
  const H = 200;
  const fit = fitter([frame.points], w, H);
  const nodes: ReactNode[] = [];
  if (fit) {
    const pair = (i: number, j: number) => [fit(frame.points[i]), fit(frame.points[j])] as const;
    bones.forEach(([i, j], n) => {
      const [a, b] = pair(i, j);
      if (a && b) nodes.push(<Line key={`b${n}`} a={a} b={b} color={BODY} width={3} />);
    });
    const [ls, rs] = pair(11, 12);
    const [lh, rh] = pair(23, 24);
    if (ls && rs) nodes.push(<Line key="sh" a={ls} b={rs} color={SHOULDERS} width={5} />);
    if (lh && rh) nodes.push(<Line key="hp" a={lh} b={rh} color={HIPS} width={5} />);
  }
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <View style={s.frame} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`${frame.label}: your skeleton with the shoulder line and hip line`}>
        {nodes}
      </View>
      <Text style={s.frameLabel}>{frame.label}</Text>
      <Text style={s.small}>frame {frame.frame}</Text>
    </View>
  );
}

/** Seen from above: hip line fixed, shoulder line turned by the angle, animated now -> target and back. */
export function TopViewDiagram({ view }: { view: TopView }) {
  const [w, setW] = useState(0);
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

  const H = 220;
  const deg = view.now_deg + (view.target_deg - view.now_deg) * t;
  const color = mix(NOW, TARGET, t);
  const c: Pt = { x: w / 2, y: H / 2 + 6 };
  const half = Math.min(w * 0.32, 110);
  const end = (angleDeg: number, r: number): Pt => {
    const a = (-angleDeg * Math.PI) / 180;                    // turn anticlockwise on screen
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  };
  const opp = (p: Pt): Pt => ({ x: 2 * c.x - p.x, y: 2 * c.y - p.y });

  const nodes: ReactNode[] = [];
  if (w > 0) {
    const hipR = end(0, half * 0.8);
    nodes.push(<Line key="hip" a={opp(hipR)} b={hipR} color={HIPS} width={6} />);
    if (t > 0.02) {                                          // the "now" twist stays as a dashed reference
      const n = end(view.now_deg, half);
      nodes.push(<Line key="ghost" a={opp(n)} b={n} color={NOW} width={3} dashed />);
    }
    const sh = end(deg, half);
    nodes.push(<Line key="sh" a={opp(sh)} b={sh} color={color} width={6} />);
    const r = half * 0.55;                                   // arc between hip line and shoulder line
    const steps = Math.max(3, Math.ceil(deg / 6));
    for (let i = 0; i < steps; i++) {
      nodes.push(<Line key={`arc${i}`} a={end((deg * i) / steps, r)} b={end((deg * (i + 1)) / steps, r)} color={color} width={3} extend={2} />);
    }
    nodes.push(<View key="head" style={[s.head, { left: c.x - 13, top: c.y - 13 }]} />);
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={s.schematicTag}>
        <Ionicons name="information-circle-outline" size={14} color={colors.muted} />
        <Text style={s.small}>Diagram from above to explain the twist. It is not drawn from your video.</Text>
      </View>
      <View style={s.top} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`Diagram from above. Shoulders turned ${Math.round(view.now_deg)} degrees from the hips now, target ${Math.round(view.target_deg)} degrees.`}>
        {nodes}
        <View style={s.angle} pointerEvents="none"><Text style={[s.angleText, { color }]}>{Math.round(deg)}°</Text></View>
        <Text style={s.viewLabel}>Seen from above</Text>
        <Pressable onPress={() => setPlaying((p) => !p)} accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause animation' : 'Play animation'} style={s.play}>
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color={colors.text} />
        </Pressable>
      </View>
      <View style={s.legend}>
        <Key color={HIPS} text="Hips" />
        <Key color={NOW} dashed text={`Shoulders now · ${Math.round(view.now_deg)}°`} />
        <Key color={TARGET} text={`Target · ${Math.round(view.target_deg)}°`} />
      </View>
      <Text style={s.small}>{view.caption}{view.limit_deg != null ? ` (limit ${Math.round(view.limit_deg)}°)` : ''}.</Text>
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

function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  frame: { height: 200, backgroundColor: colors.bg, borderRadius: 12, overflow: 'hidden' },
  frameLabel: { color: colors.text, fontWeight: '700', fontSize: 13 },
  top: { height: 220, backgroundColor: colors.bg, borderRadius: 14, overflow: 'hidden' },
  head: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: '#4A5680' },
  angle: { position: 'absolute', left: 12, top: 10, backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  angleText: { fontSize: 20, fontWeight: '800' },
  viewLabel: { position: 'absolute', left: 12, bottom: 10, color: colors.muted, fontSize: 11, fontWeight: '700' },
  play: { position: 'absolute', right: 10, top: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  schematicTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  keyText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12, flexShrink: 1 },
});
