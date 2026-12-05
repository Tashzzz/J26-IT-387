// C4 Fix-it: a simple 2D person moving from the WRONG position to the RIGHT one, then holding the right one,
// so a school bowler sees what the tip means. One animation per body part:
//   lower_back_lean   seen from the front: leaning far to the side -> head and chest up over the front leg
//   front_knee        seen from the side: front leg locked straight -> knee bent a little and firm
//   lower_back_twist  seen from above: chest pointing a different way from the back foot -> both the same way
// It is an EXAMPLE of the tip (a drawn person, not the bowler's body); the knee and twist start from the
// bowler's own numbers. Plays once, holds the right position with green labels, then can be replayed.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { Line, type Pt } from './SkeletonView';
import { colors } from './theme';

export type FixKind = 'lower_back_lean' | 'front_knee' | 'lower_back_twist';

const H = 300;
const HOLD_WRONG = 1100, MOVE = 1700, HOLD_RIGHT = 2600;
const TOTAL = HOLD_WRONG + MOVE + HOLD_RIGHT;
const SKIN = '#8FA3D9';
const WRONG = colors.danger;
const RIGHT = colors.ok;

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Thick rounded limb between two points (screen px). */
const limb = (key: string, a: Pt, b: Pt, color = SKIN, width = 14) => <Line key={key} a={a} b={b} color={color} width={width} />;
const dot = (key: string, p: Pt, size: number, color: string, ring = false) => (
  <View key={key} pointerEvents="none" style={{
    position: 'absolute', left: p.x - size / 2, top: p.y - size / 2, width: size, height: size, borderRadius: size / 2,
    backgroundColor: ring ? 'transparent' : color, borderWidth: ring ? 3 : 0, borderColor: color,
  }} />
);
const label = (key: string, p: Pt, text: string, color: string, align: 'left' | 'right' = 'left') => (
  <Text key={key} pointerEvents="none" style={[s.tag, { color, top: p.y - 9 }, align === 'left' ? { left: p.x } : { right: p.x }]}>{text}</Text>
);

/** Front view at ball release. `lean` > 0 = trunk falling away from the front leg; < 0 = towards it. */
function leanFigure(w: number, lean: number, t: number): ReactNode[] {
  const u = Math.min(w * 0.33, 108);                              // 1 unit = body scale in px (whole figure fits in H)
  const o: Pt = { x: w / 2 + 0.1 * u, y: 30 + 1.3 * u };          // mid-hip: raised hand stays inside the box
  const P = (x: number, y: number): Pt => ({ x: o.x + x * u, y: o.y - y * u });
  const frontFoot = P(-0.22, -0.95);
  const a = rad(lean);
  const along = (len: number, side = 0) => P(Math.sin(a) * len + Math.cos(a) * side, Math.cos(a) * len - Math.sin(a) * side);
  const neck = along(0.62), head = along(0.84), lSh = along(0.6, -0.21), rSh = along(0.6, 0.21);
  const rEl = along(0.95, 0.27), rHand = along(1.28, 0.27);         // bowling arm up
  const lEl = along(0.36, -0.42), lHand = along(0.1, -0.36);        // front arm pulled down
  const done = t >= 1;
  const tone = mix(WRONG, RIGHT, t);
  const n: ReactNode[] = [];
  n.push(<View key="ground" style={[s.ground, { top: frontFoot.y + 10 }]} />);
  // guide: straight up from the front foot (where head and chest should be)
  n.push(<Line key="guide" a={frontFoot} b={{ x: frontFoot.x, y: o.y - 1.1 * u }} color={done ? RIGHT : colors.muted} width={2} dashed />);
  n.push(limb('lthigh', P(-0.12, 0), P(-0.18, -0.48)), limb('lshin', P(-0.18, -0.48), frontFoot));
  n.push(limb('rthigh', P(0.12, 0), P(0.38, -0.38)), limb('rshin', P(0.38, -0.38), P(0.6, -0.78)));
  n.push(limb('hips', P(-0.14, 0), P(0.14, 0), SKIN, 18));
  n.push(limb('trunk', P(0, 0), neck, tone, 30));
  n.push(limb('shoulders', lSh, rSh, tone, 14));
  n.push(limb('rua', rSh, rEl), limb('rfa', rEl, rHand), limb('lua', lSh, lEl), limb('lfa', lEl, lHand));
  n.push(dot('head', head, 40, tone));
  n.push(label('lh', { x: head.x - 66, y: head.y - 4 }, 'Head', tone));
  n.push(label('lc', { x: (neck.x + o.x) / 2 + 22, y: (neck.y + o.y) / 2 + 10 }, 'Chest', tone));
  n.push(label('lf', { x: frontFoot.x - 76, y: frontFoot.y - 14 }, 'Front leg', done ? RIGHT : colors.muted));
  return n;
}

/** Side view at front-foot landing. `flex` = how much the front knee bends (0 = locked straight). */
function kneeFigure(w: number, flex: number, t: number): ReactNode[] {
  const u = Math.min(w * 0.36, 118);
  const hip: Pt = { x: w / 2 - 0.25 * u, y: 40 + 0.95 * u };
  const thighDir = rad(18);                                        // thigh slopes forward a little
  const knee: Pt = { x: hip.x + Math.sin(thighDir) * 0.5 * u, y: hip.y + Math.cos(thighDir) * 0.5 * u };
  const shinDir = thighDir - rad(flex);                            // bending moves the shin back under the knee
  const ankle: Pt = { x: knee.x + Math.sin(shinDir) * 0.5 * u, y: knee.y + Math.cos(shinDir) * 0.5 * u };
  const toe: Pt = { x: ankle.x + 0.16 * u, y: ankle.y + 0.02 * u };
  const neck: Pt = { x: hip.x - 0.08 * u, y: hip.y - 0.62 * u };
  const head: Pt = { x: neck.x - 0.04 * u, y: neck.y - 0.22 * u };
  const backKnee: Pt = { x: hip.x - 0.3 * u, y: hip.y + 0.3 * u }, backFoot: Pt = { x: hip.x - 0.62 * u, y: hip.y + 0.5 * u };
  const tone = mix(WRONG, RIGHT, t);
  const n: ReactNode[] = [];
  n.push(<View key="ground" style={[s.ground, { top: Math.max(ankle.y, toe.y) + 8 }]} />);
  n.push(limb('bthigh', hip, backKnee, '#6B7DB3'), limb('bshin', backKnee, backFoot, '#6B7DB3'));
  n.push(limb('trunk', hip, neck, SKIN, 30), dot('head', head, 40, SKIN));
  n.push(limb('arm1', { x: neck.x, y: neck.y + 6 }, { x: neck.x + 0.35 * u, y: neck.y - 0.25 * u }));
  n.push(limb('arm2', { x: neck.x, y: neck.y + 6 }, { x: neck.x - 0.3 * u, y: neck.y + 0.35 * u }));
  n.push(limb('fthigh', hip, knee, tone, 16), limb('fshin', knee, ankle, tone, 16), limb('ffoot', ankle, toe, tone, 12));
  n.push(dot('knee', knee, 26, tone, true));
  // dashed "locked straight" line: the thigh carried on past the knee
  const straight: Pt = { x: knee.x + Math.sin(thighDir) * 0.5 * u, y: knee.y + Math.cos(thighDir) * 0.5 * u };
  n.push(<Line key="straight" a={knee} b={straight} color={colors.muted} width={2} dashed />);
  n.push(label('lk', { x: knee.x + 22, y: knee.y }, t >= 1 ? 'Knee bent a little, firm' : 'Front knee', tone));
  n.push(label('ls', { x: straight.x + 8, y: straight.y - 22 }, 'locked straight', colors.muted));
  return n;
}

/** Seen from above: back foot (fixed) and chest (turns). `apart` = angle between where they point. */
function twistFigure(w: number, apart: number, t: number): ReactNode[] {
  const c: Pt = { x: w / 2 - 20, y: H * 0.56 };
  const footDir = rad(-90);                                        // back foot points up the screen
  const chestDir = footDir + rad(apart);
  const r = Math.min(w * 0.24, 80);
  const tone = mix(WRONG, RIGHT, t);
  const n: ReactNode[] = [];
  // back foot: a long rounded shape and its arrow
  const heel: Pt = { x: c.x - Math.cos(footDir) * 18, y: c.y + 46 - Math.sin(footDir) * 18 };
  const toes: Pt = { x: c.x + Math.cos(footDir) * 30, y: c.y + 46 + Math.sin(footDir) * 30 };
  n.push(limb('foot', heel, toes, '#B9C6EE', 26));
  n.push(<Line key="footArrow" a={toes} b={{ x: toes.x + Math.cos(footDir) * r * 0.55, y: toes.y + Math.sin(footDir) * r * 0.55 }} color={RIGHT} width={4} />);
  n.push(label('lfoot', { x: c.x + 26, y: c.y + 62 }, 'Back foot points this way', RIGHT));
  // chest: shoulders bar across the chest direction, head in the middle, arrow where the chest faces
  const across = chestDir + Math.PI / 2;
  const sh = r * 0.62;
  n.push(limb('shoulders', { x: c.x - Math.cos(across) * sh, y: c.y - 30 - Math.sin(across) * sh },
    { x: c.x + Math.cos(across) * sh, y: c.y - 30 + Math.sin(across) * sh }, tone, 26));
  n.push(dot('head', { x: c.x, y: c.y - 30 }, 34, SKIN));
  const tip: Pt = { x: c.x + Math.cos(chestDir) * r, y: c.y - 30 + Math.sin(chestDir) * r };
  n.push(<Line key="chestArrow" a={{ x: c.x, y: c.y - 30 }} b={tip} color={tone} width={5} />);
  n.push(label('lchest', { x: tip.x + 8, y: tip.y }, t >= 1 ? 'Chest faces the same way ✓' : 'Chest faces this way', tone));
  return n;
}

export function FixAnimation({ kind, from, to }: { kind: FixKind; from: number | null; to: number | null }) {
  const [w, setW] = useState(0);
  const [ms, setMs] = useState(0);
  const [run, setRun] = useState(0);                               // 0 = not started: wrong pose + Play button
  const start = useRef<number | null>(null);

  // Plays only when the bowler taps Play (so it is never missed while scrolled away). The bowler asked for it,
  // so it also plays when the phone's "reduce motion" setting is on. A timer drives it, which works everywhere.
  useEffect(() => {
    if (run === 0) { setMs(0); return; }
    start.current = Date.now();
    setMs(0);
    const id = setInterval(() => {
      const e = Date.now() - (start.current ?? Date.now());
      setMs(Math.min(e, TOTAL));
      if (e >= TOTAL) clearInterval(id);
    }, 33);
    return () => clearInterval(id);
  }, [run, kind]);

  const t = ms <= HOLD_WRONG ? 0 : ease(Math.min(1, (ms - HOLD_WRONG) / MOVE));
  const finished = run > 0 && ms >= HOLD_WRONG + MOVE;
  const idle = run === 0;

  // start and end positions: the knee and twist start from the bowler's numbers; the lean shows the tip
  let nodes: ReactNode[] = [];
  let title = '';
  if (w > 0) {
    if (kind === 'lower_back_lean') {
      const wrong = clamp(from ?? 40, 30, 55);
      nodes = leanFigure(w, wrong + (-12 - wrong) * t, finished ? 1 : t);
      title = finished ? 'Head and chest up over the front leg' : 'Leaning away to the side';
    } else if (kind === 'front_knee') {
      const wrong = clamp(from ?? 10, 0, 25), right = clamp(to ?? 30, wrong + 10, 45);
      nodes = kneeFigure(w, wrong + (right - wrong) * t, finished ? 1 : t);
      title = finished ? 'Knee bent a little and firm' : 'Front leg locked straight';
    } else {
      const wrong = clamp(from ?? 35, 20, 60);
      nodes = twistFigure(w, wrong * (1 - t), finished ? 1 : t);
      title = finished ? 'Foot and chest the same way' : 'Foot and chest point different ways';
    }
  }
  const view = kind === 'lower_back_lean' ? 'Seen from the front' : kind === 'front_knee' ? 'Seen from the side' : 'Seen from above';

  return (
    <View style={{ gap: 8 }}>
      <View style={[s.canvas, finished && { borderColor: RIGHT }]} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={`Animation: ${title}`}>
        {nodes}
        <View style={[s.badge, { backgroundColor: finished ? RIGHT : t > 0 ? colors.cardAlt : WRONG }]}>
          <Ionicons name={finished ? 'checkmark' : t > 0 ? 'arrow-forward' : 'close'} size={14} color={finished || t === 0 ? '#04212A' : colors.text} />
          <Text style={[s.badgeText, { color: finished || t === 0 ? '#04212A' : colors.text }]}>{finished ? 'Right' : t > 0 ? 'Changing…' : 'Now'}</Text>
        </View>
        <Text style={s.view}>{view}</Text>
        {idle && (
          <Pressable onPress={() => setRun(1)} accessibilityRole="button" accessibilityLabel="Play: watch the change" style={s.playWrap}>
            <View style={s.play}>
              <Ionicons name="play" size={22} color="#04212A" />
              <Text style={s.playText}>Play: watch the change</Text>
            </View>
          </Pressable>
        )}
        {finished && (
          <Pressable onPress={() => setRun((r) => r + 1)} accessibilityRole="button" accessibilityLabel="Play the animation again" style={s.replay}>
            <Ionicons name="refresh" size={16} color={colors.text} />
            <Text style={s.replayText}>Play again</Text>
          </Pressable>
        )}
      </View>
      <Text style={[s.caption, { color: finished ? RIGHT : t > 0 ? colors.text : WRONG }]}>{title}</Text>
      <Text style={s.small}>Example drawing of the tip, not your body.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  canvas: { height: H, backgroundColor: colors.bg, borderRadius: 14, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent' },
  ground: { position: 'absolute', left: 16, right: 16, height: 3, borderRadius: 2, backgroundColor: '#2A3557' },
  tag: { position: 'absolute', fontSize: 13, fontWeight: '800' },
  badge: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 13, fontWeight: '800' },
  view: { position: 'absolute', right: 12, top: 12, color: colors.muted, fontSize: 11, fontWeight: '700' },
  replay: { position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  playWrap: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' },
  play: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accent, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
  playText: { color: '#04212A', fontWeight: '800', fontSize: 15 },
  replayText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  caption: { fontSize: 16, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12 },
});
