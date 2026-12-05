// C4 technique view: the bowler's skeleton as recorded and with the what-if change.
//
// "Animate" (default) moves the body part from how the bowler moved (red) to the target (green) and back,
// as the SAME rotation the server used (pivot + turn_deg), in small steps - so the animation shows nothing
// the still drawing does not. "Both / Now / Suggested" are the still views.
// Lines are plain rotated Views, so it works the same on Android, iOS and web without a drawing library.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { Segmented } from '../ui/components';
import { colors, radius } from '../ui/theme';
import type { Keypoint2D, TechniqueGuide } from './types';

type Show = 'animate' | 'both' | 'now' | 'suggested';

const NOW = colors.danger;        // the part of the body the advice is about, as recorded
const SUGGESTED = colors.ok;      // the same part after the change
const BODY = colors.borderStrong; // everything that does not move
const HEIGHT = 320;
const PAD = 22;

// one loop: hold on "now", move, hold on "suggested", move back (milliseconds)
const HOLD_NOW = 700, MOVE = 1400, HOLD_TARGET = 1100;
const CYCLE = HOLD_NOW + MOVE + HOLD_TARGET + MOVE;

type Pt = { x: number; y: number };

/** Smooth start and stop (ease in-out), 0..1 -> 0..1. */
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** Position in the loop (ms) -> how far the change is applied, 0 (now) .. 1 (suggested). */
export function progressAt(ms: number): number {
  const m = ((ms % CYCLE) + CYCLE) % CYCLE;
  if (m < HOLD_NOW) return 0;
  if (m < HOLD_NOW + MOVE) return ease((m - HOLD_NOW) / MOVE);
  if (m < HOLD_NOW + MOVE + HOLD_TARGET) return 1;
  return 1 - ease((m - HOLD_NOW - MOVE - HOLD_TARGET) / MOVE);
}

/** Same rotation as the server (technique_view._rotate, image y pointing down). */
function rotate(p: [number, number], c: [number, number], deg: number): [number, number] {
  const t = (deg * Math.PI) / 180;
  const dx = p[0] - c[0], dy = p[1] - c[1];
  return [c[0] + dx * Math.cos(t) - dy * Math.sin(t), c[1] + dx * Math.sin(t) + dy * Math.cos(t)];
}

/** Skeleton with the change applied by a fraction t (0 = actual, 1 = suggested). */
function poseAt(actual: Keypoint2D[], suggested: Keypoint2D[], moved: Set<number>, pivot: [number, number] | null,
  turn: number | null, t: number): Keypoint2D[] {
  if (t <= 0) return actual;
  if (t >= 1 || !pivot || turn == null) return t >= 0.5 ? suggested : actual;
  return actual.map((p, i) => (p && moved.has(i) ? rotate(p, pivot, turn * t) : p));
}

/** Mix two #RRGGBB colours. */
function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0'));
  return `#${out.join('')}`;
}

/** Fit every keypoint of both skeletons into the box, same scale on x and y (y already points down). */
function fitter(sets: (Keypoint2D[] | null)[], w: number, h: number) {
  const all = sets.flatMap((s) => (s ?? []).filter((p): p is [number, number] => !!p));
  if (!all.length || w <= 0) return null;
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((w - 2 * PAD) / Math.max(maxX - minX, 1e-6), (h - 2 * PAD) / Math.max(maxY - minY, 1e-6));
  const ox = (w - (maxX - minX) * scale) / 2;
  const oy = (h - (maxY - minY) * scale) / 2;
  return (p: Keypoint2D): Pt | null => (p ? { x: ox + (p[0] - minX) * scale, y: oy + (p[1] - minY) * scale } : null);
}

function Line({ a, b, color, width, dashed, extend = 0 }: { a: Pt; b: Pt; color: string; width: number; dashed?: boolean; extend?: number }) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) + extend;   // extend: overlap short arc pieces so the arc has no gaps
  if (len < 0.5) return null;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (a.x + b.x) / 2 - len / 2,
        top: (a.y + b.y) / 2 - width / 2,
        width: len,
        height: dashed ? 0 : width,
        backgroundColor: dashed ? 'transparent' : color,
        borderTopWidth: dashed ? width : 0,
        borderStyle: dashed ? 'dashed' : 'solid',
        borderColor: color,
        borderRadius: dashed ? 0 : width / 2,
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

function Dot({ p, color, size = 7 }: { p: Pt; color: string; size?: number }) {
  return <View pointerEvents="none" style={{ position: 'absolute', left: p.x - size / 2, top: p.y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** Reference line + arc + measured ray for one pose (the arc's angle is the angle the advice is about). */
function guideNodes(key: string, guide: TechniqueGuide, pose: Keypoint2D[], fit: (p: Keypoint2D) => Pt | null,
  color: string, dashed: boolean, showReference: boolean): ReactNode[] {
  const ray = guide.ray.map((k) => pose[k]).filter((p): p is [number, number] => !!p);
  if (!ray.length) return [];
  const endN: [number, number] = [ray.reduce((a, p) => a + p[0], 0) / ray.length, ray.reduce((a, p) => a + p[1], 0) / ray.length];
  const v = fit(guide.vertex), end = fit(endN);
  if (!v || !end) return [];
  const len = Math.hypot(end.x - v.x, end.y - v.y);
  if (len < 4) return [];
  const refAng = Math.atan2(guide.reference_dir[1], guide.reference_dir[0]);   // uniform scale keeps angles
  const rayAng = Math.atan2(end.y - v.y, end.x - v.x);
  let d = rayAng - refAng;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const r = Math.max(22, Math.min(len * 0.6, 70));                               // big enough to see
  const out: ReactNode[] = [];
  if (showReference) {
    const refEnd = { x: v.x + Math.cos(refAng) * len, y: v.y + Math.sin(refAng) * len };
    out.push(<Line key={`${key}ref`} a={v} b={refEnd} color={colors.primary} width={2} dashed />);
    out.push(
      <Text key={`${key}reflabel`} style={[s.refLabel, { left: refEnd.x + Math.cos(refAng) * 12 - 40, top: refEnd.y + Math.sin(refAng) * 14 - 7 }]} numberOfLines={1}>
        {guide.reference_label}
      </Text>,
    );
  }
  out.push(<Line key={`${key}ray`} a={v} b={end} color={color} width={2} dashed={dashed} />);
  const steps = Math.max(3, Math.ceil(Math.abs(d) / (Math.PI / 20)));          // one piece per 9 degrees
  for (let i = 0; i < steps; i++) {
    const a1 = refAng + (d * i) / steps, a2 = refAng + (d * (i + 1)) / steps;
    out.push(
      <Line key={`${key}arc${i}`} color={color} width={4} extend={3}
        a={{ x: v.x + Math.cos(a1) * r, y: v.y + Math.sin(a1) * r }}
        b={{ x: v.x + Math.cos(a2) * r, y: v.y + Math.sin(a2) * r }} />,
    );
  }
  return out;
}

export function SkeletonView({ actual, suggested, moved, bones, pivot, turnDeg, before, after, guide }: {
  guide?: TechniqueGuide | null;
  actual: Keypoint2D[];
  suggested: Keypoint2D[];
  moved: number[];
  bones: [number, number][];
  pivot: [number, number] | null;
  turnDeg: number | null;
  before: number | null;
  after: number | null;
}) {
  const canAnimate = !!pivot && turnDeg != null && turnDeg !== 0;
  const [width, setWidth] = useState(0);
  const [show, setShow] = useState<Show>(canAnimate ? 'animate' : 'both');
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const clock = useRef(0);       // ms into the loop, kept when paused
  const isMoved = new Set(moved);

  // Respect the phone's "reduce motion" setting: start on the still view instead.
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((reduce) => { if (reduce) setShow('both'); }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (show !== 'animate' || !playing || !canAnimate) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      if (last != null) clock.current += Math.min(now - last, 100);   // no jump after the tab was hidden
      last = now;
      setT(progressAt(clock.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [show, playing, canAnimate]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const fit = fitter([actual, suggested], width, HEIGHT);
  const touchesMoved = (i: number, j: number) => isMoved.has(i) || isMoved.has(j);

  const lines: ReactNode[] = [];
  const heads: ReactNode[] = [];
  if (fit) {
    if (show === 'animate') {
      const live = poseAt(actual, suggested, isMoved, pivot, turnDeg, t);
      const liveColor = mix(NOW, SUGGESTED, t);
      bones.forEach(([i, j], n) => {
        if (!touchesMoved(i, j)) {
          const a = fit(actual[i]), b = fit(actual[j]);
          if (a && b) lines.push(<Line key={`b${n}`} a={a} b={b} color={BODY} width={5} />);
          return;
        }
        const ga = fit(actual[i]), gb = fit(actual[j]);       // faint "now" stays as a reference
        if (ga && gb && t > 0.02) lines.push(<Line key={`g${n}`} a={ga} b={gb} color={NOW} width={3} dashed />);
        const a = fit(live[i]), b = fit(live[j]);
        if (a && b) lines.push(<Line key={`l${n}`} a={a} b={b} color={liveColor} width={5} />);
      });
      const h = fit(live[0]);
      if (h) heads.push(<Dot key="h" p={h} color={isMoved.has(0) ? liveColor : BODY} size={14} />);
      if (guide) lines.push(...guideNodes('live', guide, live, fit, liveColor, false, true));
    } else {
      bones.forEach(([i, j], n) => {
        const a = fit(actual[i]), b = fit(actual[j]);
        if (!touchesMoved(i, j)) {                       // unchanged body: drawn once, grey
          if (a && b) lines.push(<Line key={`b${n}`} a={a} b={b} color={BODY} width={5} />);
          return;
        }
        if (show !== 'suggested' && a && b) {
          lines.push(<Line key={`n${n}`} a={a} b={b} color={NOW} width={show === 'both' ? 4 : 5} dashed={show === 'both'} />);
        }
        const c = fit(suggested[i]), d = fit(suggested[j]);
        if (show !== 'now' && c && d) lines.push(<Line key={`s${n}`} a={c} b={d} color={SUGGESTED} width={5} />);
      });
      if (guide && show !== 'suggested') lines.push(...guideNodes('now', guide, actual, fit, NOW, show === 'both', true));
      if (guide && show !== 'now') lines.push(...guideNodes('sug', guide, suggested, fit, SUGGESTED, false, show === 'suggested'));
      // Head: grey when it does not move, otherwise red (now) and/or green (suggested) like the bones.
      if (!isMoved.has(0)) {
        const h = fit(actual[0]);
        if (h) heads.push(<Dot key="h" p={h} color={BODY} size={14} />);
      } else {
        const hn = show !== 'suggested' ? fit(actual[0]) : null;
        const hs = show !== 'now' ? fit(suggested[0]) : null;
        if (hn) heads.push(<Dot key="hn" p={hn} color={NOW} size={show === 'both' ? 10 : 14} />);
        if (hs) heads.push(<Dot key="hs" p={hs} color={SUGGESTED} size={14} />);
      }
    }
  }

  const fmt = (v: number | null) => (v == null ? '–' : `${Math.round(v)}°`);
  const liveAngle = before != null && after != null ? before + (after - before) * t : null;   // the angle changes evenly with the rotation
  const label = show === 'animate' ? fmt(liveAngle) : show === 'now' ? fmt(before) : show === 'suggested' ? fmt(after) : null;

  const options: { value: Show; label: string }[] = [
    ...(canAnimate ? [{ value: 'animate' as Show, label: 'Animate' }] : []),
    { value: 'both', label: 'Both' }, { value: 'now', label: 'Now' }, { value: 'suggested', label: 'Suggested' },
  ];

  return (
    <View style={{ gap: 10 }}>
      <View
        style={s.canvas}
        onLayout={onLayout}
        accessible
        accessibilityLabel={`Skeleton drawing. Now ${fmt(before)}, suggested ${fmt(after)}.`}>
        {lines}
        {heads}
        {label && (
          <View style={s.angle} pointerEvents="none">
            <Text style={[s.angleText, show === 'animate' && { color: mix(NOW, SUGGESTED, t) }]}>{label}</Text>
          </View>
        )}
        {show === 'animate' && (
          <Pressable
            onPress={() => setPlaying((p) => !p)}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause animation' : 'Play animation'}
            style={s.play}>
            <Ionicons name={playing ? 'pause' : 'play'} size={18} color={colors.text} />
          </Pressable>
        )}
      </View>
      <View style={s.legend}>
        {show !== 'suggested' && <Key color={NOW} dashed={show === 'both' || show === 'animate'} text={`Now · ${fmt(before)}`} />}
        {show !== 'now' && <Key color={SUGGESTED} text={`Suggested · ${fmt(after)}`} />}
      </View>
      <Segmented<Show> label="Show" options={options} value={show} onChange={setShow} />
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
  canvas: { height: HEIGHT, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, overflow: 'hidden' },
  angle: { position: 'absolute', left: 12, top: 10, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 },
  angleText: { fontSize: 20, fontWeight: '800', color: colors.text },
  play: { position: 'absolute', right: 10, top: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  keyText: { fontSize: 13, color: colors.textSoft, fontWeight: '600' },
  refLabel: { position: 'absolute', width: 80, textAlign: 'center', fontSize: 11, fontWeight: '700', color: colors.primary },
});
