// Shared 3D figure for the C4 illustrations (Bowler3D, ActionDemo): a GENERIC bowler, not anyone's body.
export type V3 = [number, number, number];   // metres: x towards the batter, y up, z to the bowler's left

// Generic right-arm bowler at back-foot contact, side-on, hips centred at (0, 1, 0).
// Shoulders start in line with the hips (no twist); the twist is applied below.
export const BODY: Record<string, V3> = {
  head: [0, 1.74, 0], neck: [0, 1.55, 0],
  lSh: [0.19, 1.5, 0], rSh: [-0.19, 1.5, 0],
  lEl: [0.38, 1.66, 0.04], lWr: [0.52, 1.84, 0.04],           // front arm up, towards the batter
  rEl: [-0.42, 1.38, -0.03], rWr: [-0.62, 1.24, -0.03],       // bowling arm back
  lHip: [0.13, 1.0, 0], rHip: [-0.13, 1.0, 0], mid: [0, 1.0, 0],
  lKn: [0.36, 0.78, 0.03], lAn: [0.31, 0.38, 0.03], lToe: [0.43, 0.33, 0.04],   // front leg lifting
  rKn: [-0.16, 0.55, -0.02], rAn: [-0.18, 0.08, -0.02], rToe: [-0.05, 0.03, -0.02], // back leg on the ground
};
export const UPPER = new Set(['head', 'neck', 'lSh', 'rSh', 'lEl', 'lWr', 'rEl', 'rWr']);
export const LIMBS: [string, string][] = [
  ['lSh', 'lEl'], ['lEl', 'lWr'], ['rSh', 'rEl'], ['rEl', 'rWr'], ['neck', 'mid'],
  ['lHip', 'lKn'], ['lKn', 'lAn'], ['lAn', 'lToe'], ['rHip', 'rKn'], ['rKn', 'rAn'], ['rAn', 'rToe'],
];

/** Turn the upper body about the vertical axis through the hips by `deg` (shoulders away from the batter). */
export function twisted(deg: number): Record<string, V3> {
  const a = (deg * Math.PI) / 180;
  const out: Record<string, V3> = {};
  for (const [k, [x, y, z]] of Object.entries(BODY)) {
    out[k] = UPPER.has(k) ? [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)] : [x, y, z];
  }
  return out;
}

/** Camera: turn the world by yaw about the vertical, tilt by pitch, look along -z. Returns screen x, y and depth. */
export function project(p: V3, yawDeg: number, pitchDeg: number): { x: number; y: number; d: number } {
  const yw = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180;
  const [x0, y0, z0] = [p[0], p[1] - 1.0, p[2]];             // centre on the hips
  const x1 = x0 * Math.cos(yw) - z0 * Math.sin(yw);
  const z1 = x0 * Math.sin(yw) + z0 * Math.cos(yw);
  const y2 = y0 * Math.cos(pt) - z1 * Math.sin(pt);
  const z2 = y0 * Math.sin(pt) + z1 * Math.cos(pt);
  return { x: x1, y: -y2, d: z2 };
}

export function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}


/** Whole body turned by `hipDeg` about the vertical through the hips, upper body by `shoulderDeg` (both from side-on). */
export function posed(hipDeg: number, shoulderDeg: number): Record<string, V3> {
  const rot = (p: V3, deg: number): V3 => {
    const a = (deg * Math.PI) / 180;
    return [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)];
  };
  const out: Record<string, V3> = {};
  for (const [k, p] of Object.entries(BODY)) out[k] = rot(p, UPPER.has(k) ? shoulderDeg : hipDeg);
  return out;
}
