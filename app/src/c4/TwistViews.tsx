// C4 technique view for twists about the vertical axis (shoulder counter-rotation, hip-shoulder separation).
// One phone camera cannot measure these well (C2 rates them "poor" from every view), so they are NOT drawn on
// the bowler's body. The 3D illustration is in Bowler3D.tsx. This file has
//   EvidenceFrames  the bowler's REAL skeleton at back-foot and front-foot contact, unchanged, with the shoulder
//                   line and hip line highlighted, so a coach can check the twist by eye (front / rear camera only).
import { useState, type ReactNode } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { fitter, Line } from './SkeletonView';
import { colors } from './theme';
import type { EvidenceFrame } from './types';

const SHOULDERS = colors.accent;
const HIPS = colors.warn;
const BODY = '#4A5680';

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

function Key({ color, text, dashed }: { color: string; text: string; dashed?: boolean }) {
  return (
    <View style={s.key}>
      <View style={[s.swatch, dashed ? { borderTopWidth: 3, borderStyle: 'dashed', borderColor: color, height: 0 } : { backgroundColor: color }]} />
      <Text style={s.keyText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  frame: { height: 200, backgroundColor: colors.bg, borderRadius: 12, overflow: 'hidden' },
  frameLabel: { color: colors.text, fontWeight: '700', fontSize: 13 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 22, height: 4, borderRadius: 2 },
  keyText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  small: { color: colors.muted, fontSize: 12, flexShrink: 1 },
});
