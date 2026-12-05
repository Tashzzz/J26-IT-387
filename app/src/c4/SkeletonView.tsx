// C4 technique view: the bowler's skeleton as recorded (red) and with the what-if change (green),
// drawn on top of each other at the moment the angle was measured. Lines are plain rotated Views,
// so it works the same on Android, iOS and web without an extra drawing library.
import { useState, type ReactNode } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Segmented } from '../ui/components';
import { colors, radius } from '../ui/theme';
import type { Keypoint2D } from './types';

type Show = 'both' | 'now' | 'suggested';

const NOW = colors.danger;        // the part of the body the advice is about, as recorded
const SUGGESTED = colors.ok;      // the same part after the change
const BODY = colors.borderStrong; // everything that does not move
const HEIGHT = 320;
const PAD = 22;

type Pt = { x: number; y: number };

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

function Line({ a, b, color, width, dashed }: { a: Pt; b: Pt; color: string; width: number; dashed?: boolean }) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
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
        borderRadius: width / 2,
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

function Dot({ p, color, size = 7 }: { p: Pt; color: string; size?: number }) {
  return <View pointerEvents="none" style={{ position: 'absolute', left: p.x - size / 2, top: p.y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export function SkeletonView({ actual, suggested, moved, bones, beforeText, afterText }: {
  actual: Keypoint2D[];
  suggested: Keypoint2D[];
  moved: number[];
  bones: [number, number][];
  beforeText: string;
  afterText: string;
}) {
  const [width, setWidth] = useState(0);
  const [show, setShow] = useState<Show>('both');
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const fit = fitter([actual, suggested], width, HEIGHT);
  const isMoved = new Set(moved);
  const touchesMoved = (i: number, j: number) => isMoved.has(i) || isMoved.has(j);

  const lines: ReactNode[] = [];
  if (fit) {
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
  }

  // Head: grey when it does not move, otherwise red (now) and/or green (suggested) like the bones.
  const heads: ReactNode[] = [];
  if (fit) {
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

  return (
    <View style={{ gap: 10 }}>
      <View
        style={s.canvas}
        onLayout={onLayout}
        accessible
        accessibilityLabel={`Skeleton drawing. Now: ${beforeText}. Suggested: ${afterText}.`}>
        {lines}
        {heads}
      </View>
      <View style={s.legend}>
        {show !== 'suggested' && <Key color={NOW} dashed={show === 'both'} text={`Now · ${beforeText}`} />}
        {show !== 'now' && <Key color={SUGGESTED} text={`Suggested · ${afterText}`} />}
      </View>
      <Segmented<Show>
        label="Show"
        options={[{ value: 'both', label: 'Both' }, { value: 'now', label: 'Now' }, { value: 'suggested', label: 'Suggested' }]}
        value={show}
        onChange={setShow}
      />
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
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  keyText: { fontSize: 13, color: colors.textSoft, fontWeight: '600' },
});
