import { box, cone, cyl, flat, sph, wedge, type ModelDef, type Prim, type SegDef, type V3 } from './ModelKit';

/**
 * The Vanguard: eight original heroes. Models face +Z and stand ≈3.3 units tall.
 * Every segment has a robot pose and a vehicle pose (see ModelKit); armour is built from chamfered
 * plates, tapered wedges, glowing seams and emissive visors — no plain boxes.
 *
 * Conventions: +X is the robot's LEFT side (armL / legL), −X its right. A segment's prims are in
 * pivot space; arm pivots are at the shoulder, leg pivots at the hip.
 */
const PI = Math.PI;
const H = PI / 2;
const HIDE = 0.001;

export interface Pal {
  pri: number;
  sec: number;
  dark: number;
  chrome: number;
  glow: number;
  visor: number;
  glass: number;
}

type Hand = 'fist' | 'open' | 'claw' | 'gauntlet';
type Foot = 'boot' | 'heavy' | 'talon' | 'hover' | 'tread' | 'blade';

// ------------------------------------------------------------------------------------ limb kits
function legKit(side: number, w: number, P: Pal, foot: Foot, extra: Prim[] = []): Prim[] {
  const f: Prim[] = [];
  switch (foot) {
    case 'boot':
      f.push(box([0.6 * w, 0.2, 0.92 * w], [0, -1.44, 0.12], P.dark), wedge([0.5 * w, 0.14, 0.3], [0, -1.31, 0.42 * w], P.sec, 0.6, -0.04));
      break;
    case 'heavy':
      f.push(box([0.8 * w, 0.26, 1.05 * w], [0, -1.42, 0.12], P.dark), box([0.7 * w, 0.12, 0.3], [0, -1.26, 0.5 * w], P.chrome), flat([0.5 * w, 0.05, 0.05], [0, -1.36, 0.66 * w], P.glow, 2));
      break;
    case 'talon':
      f.push(box([0.38 * w, 0.2, 0.46 * w], [0, -1.42, 0], P.dark));
      for (const dx of [-0.15, 0, 0.15]) f.push(cone(0.07, 0.46, [dx * w, -1.47, 0.42 * w], P.chrome, undefined, [H, 0, 0], 5));
      f.push(cone(0.06, 0.34, [0, -1.47, -0.34 * w], P.chrome, undefined, [-H, 0, 0], 5));
      break;
    case 'hover':
      f.push(cyl([0.3, 0.2, 0.18], [0, -1.38, 0.04], P.dark, undefined, undefined, 10), cyl([0.21, 0.21, 0.05], [0, -1.49, 0.04], P.glow, 2.8, undefined, 10), wedge([0.3, 0.16, 0.3], [0, -1.24, 0.16], P.sec, 0.5, -0.05));
      break;
    case 'tread':
      f.push(box([0.7 * w, 0.42, 1.3 * w], [0, -1.3, 0.05], P.dark), flat([0.06, 0.08, 1.1 * w], [side * 0.36 * w, -1.3, 0.05], P.glow, 1.8));
      for (const z of [-0.45, 0, 0.45]) f.push(cyl([0.16, 0.16, 0.74 * w], [0, -1.3, z * w], P.chrome, undefined, [0, 0, H], 8));
      break;
    case 'blade':
      f.push(box([0.42 * w, 0.18, 0.7 * w], [0, -1.44, 0.08], P.dark), wedge([0.36 * w, 0.12, 0.42], [0, -1.42, 0.5 * w], P.sec, 0.2, 0.12));
      break;
  }
  return [
    box([0.44 * w, 0.62, 0.5 * w], [0, -0.36, 0], P.dark),
    box([0.2 * w, 0.55, 0.54 * w], [side * 0.18 * w, -0.36, 0], P.pri),
    cyl([0.17, 0.17, 0.5 * w], [0, -0.76, 0], P.chrome, undefined, [0, 0, H], 8),
    wedge([0.5 * w, 0.3, 0.22], [0, -0.79, 0.24 * w], P.sec, 0.7, 0.04),
    box([0.56 * w, 0.68, 0.6 * w], [0, -1.1, 0], P.pri),
    wedge([0.46 * w, 0.5, 0.14], [0, -1.05, 0.33 * w], P.sec, 1.25),
    flat([0.05, 0.4, 0.05], [side * 0.29 * w, -1.1, 0.2 * w], P.glow, 2.2),
    ...f,
    ...extra,
  ];
}

function armKit(side: number, w: number, P: Pal, hand: Hand, extra: Prim[] = []): Prim[] {
  const o = side * 0.1;
  const hp: Prim[] = [];
  switch (hand) {
    case 'fist':
      hp.push(box([0.32, 0.3, 0.36], [o, -1.5, 0.04], P.dark), flat([0.3, 0.07, 0.06], [o, -1.46, 0.23], P.chrome));
      break;
    case 'gauntlet':
      hp.push(box([0.42, 0.36, 0.44], [o, -1.52, 0.04], P.dark), wedge([0.44, 0.18, 0.46], [o, -1.3, 0.04], P.sec, 0.8), flat([0.38, 0.07, 0.06], [o, -1.5, 0.28], P.glow, 2));
      break;
    case 'open':
      hp.push(box([0.3, 0.24, 0.3], [o, -1.47, 0.03], P.dark));
      for (const dz of [-0.09, 0, 0.09]) hp.push(flat([0.07, 0.26, 0.07], [o, -1.71, dz + 0.04], P.chrome));
      hp.push(flat([0.07, 0.2, 0.07], [o - side * 0.15, -1.6, 0.12], P.chrome, undefined, [0, 0, side * 0.4]));
      hp.push(cyl([0.08, 0.08, 0.04], [o, -1.47, 0.19], P.glow, 2.6, [H, 0, 0], 8));
      break;
    case 'claw':
      hp.push(box([0.34, 0.26, 0.34], [o, -1.48, 0.03], P.dark));
      for (const dz of [-0.11, 0.11]) hp.push(cone(0.07, 0.4, [o, -1.78, dz + 0.05], P.chrome, undefined, [PI, 0, 0], 5));
      hp.push(cone(0.06, 0.3, [o - side * 0.16, -1.68, 0.05], P.chrome, undefined, [PI, 0, side * 0.5], 5));
      break;
  }
  return [
    box([0.34 * w, 0.55, 0.38 * w], [o, -0.42, 0], P.dark),
    box([0.16 * w, 0.46, 0.4 * w], [o + side * 0.16 * w, -0.42, 0], P.pri),
    cyl([0.15, 0.15, 0.42 * w], [o, -0.74, 0], P.chrome, undefined, [0, 0, H], 8),
    box([0.48 * w, 0.66, 0.52 * w], [o, -1.06, 0.02], P.pri),
    wedge([0.16, 0.56, 0.5 * w], [o + side * 0.27 * w, -1.04, 0.02], P.sec, 0.55),
    flat([0.05, 0.42, 0.05], [o + side * 0.25 * w, -1.06, 0.27 * w], P.glow, 2.2),
    ...hp,
    ...extra,
  ];
}

function wheelPrims(r: number, w: number, P: Pal, axis: 'x' | 'z' = 'x'): Prim[] {
  const rot: V3 = axis === 'x' ? [0, 0, H] : [H, 0, 0];
  return [
    cyl([r, r, w], [0, 0, 0], P.dark, undefined, rot, 12),
    cyl([r * 0.62, r * 0.62, w + 0.03], [0, 0, 0], P.chrome, undefined, rot, 6),
    cyl([r * 0.22, r * 0.22, w + 0.07], [0, 0, 0], P.glow, 2, rot, 6),
  ];
}

function wheelSeg(name: string, P: Pal, r: number, w: number, robot: V3, vehicle: V3, ch: SegDef['ch'], joint: V3, upper = false, axis: 'x' | 'z' = 'x', robotR?: V3): SegDef {
  return { name, prims: wheelPrims(r, w, P, axis), robot: { p: robot, r: robotR }, vehicle: { p: vehicle }, ch, joint, upper, wheel: true, delay: 0.28 };
}

function arms(P: Pal, w: number, x: number, y: number, hand: [Hand, Hand], extra: (side: number) => Prim[], veh: (side: number) => { p: V3; r?: V3; s?: number }): SegDef[] {
  return [1, -1].map((side): SegDef => ({
    name: 'arm' + side,
    prims: armKit(side, w, P, side > 0 ? hand[0] : hand[1], extra(side)),
    robot: { p: [side * x, y, 0] },
    vehicle: veh(side),
    ch: side > 0 ? 'armL' : 'armR',
    upper: true,
    delay: 0.16,
  }));
}

function legs(P: Pal, w: number, x: number, foot: Foot, extra: (side: number) => Prim[], veh: (side: number) => { p: V3; r?: V3; s?: number }): SegDef[] {
  return [1, -1].map((side): SegDef => ({
    name: 'leg' + side,
    prims: legKit(side, w, P, foot, extra(side)),
    robot: { p: [side * x, 1.5, 0] },
    vehicle: veh(side),
    ch: side > 0 ? 'legL' : 'legR',
    delay: 0.06,
  }));
}

/** Pelvis + waist shared by most torsos (pivot at hip height). */
const hips = (w: number, P: Pal): Prim[] => [
  box([0.95 * w, 0.34, 0.62 * w], [0, 0.08, 0], P.dark),
  wedge([0.5 * w, 0.3, 0.2], [0, 0.02, 0.3 * w], P.sec, 1.5),
  box([0.62 * w, 0.4, 0.48 * w], [0, 0.42, 0], P.chrome),
  flat([0.5 * w, 0.05, 0.05], [0, 0.42, 0.25 * w], P.glow, 2),
];

// ==============================================================================================
// 1. BASTION — leader. Cab-over hauler in teal and amber. Tall shield + hammer.
// ==============================================================================================
export function bastionModel(P: Pal): ModelDef {
  const w = 1.08;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        box([1.5 * w, 0.9, 0.92 * w], [0, 0.98, 0], P.pri),
        wedge([1.2 * w, 0.66, 0.16], [0, 0.98, 0.5 * w], P.sec, 1.2),
        cyl([0.22, 0.22, 0.1], [0, 1.02, 0.6 * w], P.dark, undefined, [H, 0, 0], 6),
        cyl([0.15, 0.15, 0.12], [0, 1.02, 0.62 * w], P.glow, 2.6, [H, 0, 0], 6),
        flat([0.05, 0.5, 0.05], [0.62 * w, 0.98, 0.48 * w], P.glow, 2),
        flat([0.05, 0.5, 0.05], [-0.62 * w, 0.98, 0.48 * w], P.glow, 2),
        box([0.9, 0.18, 0.62], [0, 1.47, 0], P.dark),
        box([1.3 * w, 0.6, 0.2], [0, 0.95, -0.52 * w], P.dark),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.62, 0.85], r: [-H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.24, 0.16, 0.24], [0, 0.04, 0], P.dark),
        box([0.5, 0.42, 0.48], [0, 0.3, 0], P.pri),
        wedge([0.36, 0.2, 0.12], [0, 0.14, 0.24], P.chrome, 0.55),
        flat([0.4, 0.08, 0.06], [0, 0.32, 0.25], P.visor, 2.8),
        wedge([0.08, 0.3, 0.44], [0, 0.58, -0.02], P.sec, 0.3, -0.08),
        box([0.08, 0.32, 0.38], [0.27, 0.24, 0], P.dark),
        box([0.08, 0.32, 0.38], [-0.27, 0.24, 0], P.dark),
      ],
      robot: { p: [0, 2.86, 0] },
      vehicle: { p: [0, 0.9, 0.5], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      // the cab rides on the back as a backpack (windows facing backwards) and swings to the front
      name: 'cab',
      prims: [
        box([1.55, 1.15, 1.0], [0, 0, 0], P.pri),
        flat([0.66, 0.42, 0.05], [0.37, 0.14, 0.51], P.glass, 1.4),
        flat([0.66, 0.42, 0.05], [-0.37, 0.14, 0.51], P.glass, 1.4),
        box([1.3, 0.3, 0.08], [0, -0.33, 0.52], P.chrome),
        box([1.62, 0.18, 0.2], [0, -0.52, 0.48], P.dark),
        flat([0.18, 0.1, 0.05], [0.62, -0.32, 0.57], 0xfff2c0, 3),
        flat([0.18, 0.1, 0.05], [-0.62, -0.32, 0.57], 0xfff2c0, 3),
        flat([1.1, 0.07, 0.12], [0, 0.6, 0.38], P.glow, 2.4),
        wedge([1.5, 0.2, 0.9], [0, 0.66, -0.04], P.sec, 0.9, -0.05),
      ],
      robot: { p: [0, 2.32, -0.78], r: [0.15, PI, 0], s: 0.7 },
      vehicle: { p: [0, 1.05, 1.75] },
      upper: true,
      delay: 0.22,
    },
    ...arms(
      P,
      w,
      0.98 * w,
      2.56,
      ['fist', 'fist'],
      (side) => [
        wedge([0.76, 0.34, 0.98], [side * 0.16, 0.3, 0], P.sec, 0.62, 0, [0, 0, side * -0.32]),
        flat([0.05, 0.07, 0.9], [side * 0.5, 0.22, 0], P.glow, 2, [0, 0, side * -0.32]),
        box([0.46, 0.4, 0.56], [side * 0.1, 0.0, 0], P.dark),
      ],
      (side) => ({ p: [side * 0.78, 0.95, 0.05], r: [H, 0, 0] }),
    ),
    {
      name: 'shield',
      prims: [
        box([0.12, 1.95, 1.02], [0.46, -1.05, 0.12], P.pri),
        box([0.1, 1.75, 0.82], [0.53, -1.05, 0.12], P.sec),
        flat([0.06, 1.6, 0.05], [0.59, -1.05, 0.12], P.glow, 2.2),
        cone(0.24, 0.12, [0.6, -0.85, 0.12], P.glow, 2.4, [0, 0, -H], 4),
        wedge([0.12, 0.3, 1.02], [0.46, -2.18, 0.12], P.dark, 1, 0, [PI, 0, 0]),
      ],
      robot: { p: [0.98 * w, 2.56, 0] },
      vehicle: { p: [0, 2.2, -0.9], r: [0, 0, H], s: HIDE },
      ch: 'armL',
      upper: true,
    },
    {
      name: 'hammer',
      prims: [
        cyl([0.06, 0.06, 1.9], [-0.1, -1.5, 0.55], P.dark, undefined, [H, 0, 0], 6),
        box([0.52, 0.56, 0.74], [-0.1, -1.5, 1.45], P.chrome),
        flat([0.56, 0.6, 0.08], [-0.1, -1.5, 1.84], P.glow, 2.4),
        flat([0.56, 0.6, 0.08], [-0.1, -1.5, 1.06], P.sec),
        cone(0.08, 0.3, [-0.1, -1.5, -0.45], P.sec, undefined, [-H, 0, 0], 6),
      ],
      robot: { p: [-0.98 * w, 2.56, 0] },
      vehicle: { p: [0, 1, 0], s: HIDE },
      ch: 'armR',
      upper: true,
    },
    ...legs(P, w, 0.47 * w, 'heavy', () => [], (side) => ({ p: [side * 0.55, 0.9, -0.55], r: [H, 0, 0] })),
    wheelSeg('wf1', P, 0.46, 0.36, [1.18 * w, 2.4, -0.42], [1.0, 0.46, 1.55], 'armL', [0.98 * w, 2.56, 0], true),
    wheelSeg('wf2', P, 0.46, 0.36, [-1.18 * w, 2.4, -0.42], [-1.0, 0.46, 1.55], 'armR', [-0.98 * w, 2.56, 0], true),
    wheelSeg('wm1', P, 0.46, 0.36, [0.82 * w, 0.95, -0.25], [1.0, 0.46, -0.85], 'legL', [0.47 * w, 1.5, 0]),
    wheelSeg('wm2', P, 0.46, 0.36, [-0.82 * w, 0.95, -0.25], [-1.0, 0.46, -0.85], 'legR', [-0.47 * w, 1.5, 0]),
    wheelSeg('wr1', P, 0.46, 0.36, [0.8 * w, 0.38, -0.3], [1.0, 0.46, -1.85], 'legL', [0.47 * w, 1.5, 0]),
    wheelSeg('wr2', P, 0.46, 0.36, [-0.8 * w, 0.38, -0.3], [-1.0, 0.46, -1.85], 'legR', [-0.47 * w, 1.5, 0]),
  ];
  return { segs, height: 3.5 };
}

// ==============================================================================================
// 2. DASH — scout. Low coupe in lime and black. Twin wrist blades.
// ==============================================================================================
export function dashModel(P: Pal): ModelDef {
  const w = 0.84;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        wedge([1.45 * w, 0.82, 0.84 * w], [0, 0.98, 0], P.pri, 1.15),
        wedge([1.0 * w, 0.5, 0.12], [0, 1.02, 0.44 * w], P.dark, 1.3, 0.04),
        flat([0.9 * w, 0.06, 0.06], [0, 0.72, 0.43 * w], P.glow, 2.6),
        flat([0.2, 0.06, 0.06], [0.3, 1.3, 0.44 * w], P.visor, 2.4),
        flat([0.2, 0.06, 0.06], [-0.3, 1.3, 0.44 * w], P.visor, 2.4),
        box([0.8, 0.16, 0.5], [0, 1.45, 0], P.dark),
      ],
      robot: { p: [0, 1.48, 0] },
      vehicle: { p: [0, 0.58, 0.8], r: [-H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.2, 0.14, 0.2], [0, 0.04, 0], P.dark),
        box([0.42, 0.38, 0.42], [0, 0.28, 0], P.sec),
        wedge([0.44, 0.16, 0.44], [0, 0.52, -0.02], P.pri, 0.7, -0.06),
        flat([0.36, 0.08, 0.06], [0, 0.3, 0.22], P.visor, 3),
        wedge([0.06, 0.12, 0.42], [0.24, 0.46, -0.12], P.pri, 0.4, -0.16, [0, 0, -0.5]),
        wedge([0.06, 0.12, 0.42], [-0.24, 0.46, -0.12], P.pri, 0.4, -0.16, [0, 0, 0.5]),
      ],
      robot: { p: [0, 2.8, 0] },
      vehicle: { p: [0, 0.6, 0.4], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      name: 'canopy',
      prims: [
        wedge([1.3, 0.42, 1.4], [0, 0, 0], P.dark, 0.85, -0.1),
        flat([1.0, 0.32, 0.04], [0, 0.04, 0.6], P.glass, 1.4, [-0.6, 0, 0]),
        flat([0.06, 0.06, 1.2], [0.6, 0.18, -0.05], P.glow, 2.2),
        flat([0.06, 0.06, 1.2], [-0.6, 0.18, -0.05], P.glow, 2.2),
      ],
      robot: { p: [0, 2.35, -0.55], r: [-1.2, 0, 0], s: 0.7 },
      vehicle: { p: [0, 0.96, -0.35] },
      upper: true,
      delay: 0.24,
    },
    {
      name: 'spoiler',
      prims: [box([1.6, 0.06, 0.36], [0, 0.34, 0], P.dark), box([0.06, 0.32, 0.18], [0.5, 0.16, 0], P.pri), box([0.06, 0.32, 0.18], [-0.5, 0.16, 0], P.pri), flat([1.4, 0.04, 0.05], [0, 0.39, -0.17], P.glow, 2.6)],
      robot: { p: [0, 1.7, -0.45], r: [-0.5, 0, 0], s: 0.75 },
      vehicle: { p: [0, 0.78, -1.85] },
      upper: true,
      delay: 0.3,
    },
    ...arms(
      P,
      w,
      0.92 * w,
      2.48,
      ['fist', 'fist'],
      (side) => [wedge([0.46, 0.26, 0.6], [side * 0.14, 0.24, 0], P.pri, 0.5, 0, [0, 0, side * -0.4]), wedge([0.1, 0.22, 0.5], [side * 0.3, 0.38, -0.05], P.dark, 0.3, -0.2)],
      (side) => ({ p: [side * 0.6, 0.48, 0.25], r: [-H, 0, 0] }),
    ),
    ...[1, -1].map((side): SegDef => ({
      name: 'blade' + side,
      prims: [box([0.12, 0.2, 0.4], [side * 0.36, -1.2, 0.1], P.dark), flat([0.04, 0.16, 1.15], [side * 0.36, -1.24, 0.72], P.glow, 2.6), flat([0.05, 0.05, 1.0], [side * 0.36, -1.15, 0.66], P.chrome)],
      robot: { p: [side * 0.92 * w, 2.48, 0] },
      vehicle: { p: [side * 0.6, 0.48, 0.25], s: HIDE },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
    })),
    ...legs(P, w, 0.44 * w, 'boot', (side) => [wedge([0.08, 0.36, 0.36], [side * 0.3, -1.0, -0.2], P.pri, 0.3, -0.12)], (side) => ({ p: [side * 0.45, 0.58, -0.55], r: [H, 0, 0] })),
    wheelSeg('wf1', P, 0.38, 0.3, [0.98 * w, 2.18, -0.4], [0.92, 0.38, 1.3], 'armL', [0.92 * w, 2.48, 0], true),
    wheelSeg('wf2', P, 0.38, 0.3, [-0.98 * w, 2.18, -0.4], [-0.92, 0.38, 1.3], 'armR', [-0.92 * w, 2.48, 0], true),
    wheelSeg('wr1', P, 0.38, 0.3, [0.7 * w, 0.55, -0.1], [0.92, 0.38, -1.45], 'legL', [0.44 * w, 1.5, 0]),
    wheelSeg('wr2', P, 0.38, 0.3, [-0.7 * w, 0.55, -0.1], [-0.92, 0.38, -1.45], 'legR', [-0.44 * w, 1.5, 0]),
  ];
  return { segs, height: 3.2 };
}

// ==============================================================================================
// 3. TALON — stealth jet in graphite and violet. Swept wings fold into a cape. Missile volleys.
// ==============================================================================================
export function talonModel(P: Pal): ModelDef {
  const w = 0.9;
  const wing = (side: number): Prim[] => [
    wedge([1.0, 2.1, 0.08], [side * 0.5, -1.05, 0], P.pri, 0.35, 0, [0, 0, 0]),
    wedge([0.7, 1.7, 0.1], [side * 0.42, -0.95, -0.04], P.dark, 0.3),
    flat([0.05, 1.9, 0.1], [side * 0.97, -1.0, 0.01], P.glow, 2.2, [0, 0, side * 0.24]),
    flat([0.6, 0.05, 0.1], [side * 0.45, -0.25, 0.02], P.sec, 1.6),
  ];
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        wedge([1.4 * w, 0.9, 0.82 * w], [0, 0.98, 0], P.pri, 1.3),
        wedge([0.9 * w, 0.5, 0.14], [0, 1.0, 0.42 * w], P.dark, 1.4, 0.03),
        cone(0.16, 0.08, [0, 1.02, 0.52 * w], P.sec, 2.4, [H, 0, 0], 4),
        flat([0.06, 0.5, 0.06], [0.5, 0.95, 0.42 * w], P.glow, 2.2),
        flat([0.06, 0.5, 0.06], [-0.5, 0.95, 0.42 * w], P.glow, 2.2),
        box([0.8, 0.16, 0.55], [0, 1.46, 0], P.dark),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 1.0, 0.1], r: [H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.2, 0.14, 0.2], [0, 0.04, 0], P.dark),
        wedge([0.42, 0.42, 0.46], [0, 0.28, 0], P.pri, 0.55, -0.05),
        wedge([0.3, 0.14, 0.2], [0, 0.18, 0.22], P.dark, 0.3, 0.06),
        flat([0.34, 0.05, 0.05], [0, 0.32, 0.2], P.visor, 3, [0.25, 0, 0]),
        wedge([0.06, 0.3, 0.5], [0, 0.5, -0.12], P.sec, 0.3, -0.2),
      ],
      robot: { p: [0, 2.84, 0] },
      vehicle: { p: [0, 1, 0.8], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      name: 'nose',
      prims: [cone(0.4, 1.6, [0, 0.8, 0], P.pri, undefined, undefined, 4), cone(0.14, 0.3, [0, 1.6, 0], P.dark, undefined, undefined, 4), flat([0.5, 0.2, 0.05], [0, 0.6, 0.2], P.glass, 1.6, [-0.25, 0, 0])],
      robot: { p: [0, 1.95, -0.55], r: [-0.12, 0, 0], s: 0.6 },
      vehicle: { p: [0, 1.0, 1.85], r: [H, 0, 0] },
      upper: true,
      delay: 0.24,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'cape' + side,
      prims: wing(side),
      robot: { p: [side * 0.2, 2.75, -0.58], r: [0.12, 0, side * 0.1] },
      vehicle: { p: [side * 0.35, 1.0, -0.2], r: [-H, side * 0.45, side * H] },
      upper: true,
      delay: 0.3,
    })),
    ...arms(
      P,
      w,
      0.94 * w,
      2.52,
      ['claw', 'claw'],
      (side) => [
        wedge([0.5, 0.3, 0.7], [side * 0.14, 0.26, 0], P.dark, 0.4, 0, [0, 0, side * -0.5]),
        box([0.26, 0.24, 0.62], [side * 0.36, -0.95, 0.05], P.dark),
        ...[-0.07, 0.07].map((dy) => cone(0.05, 0.16, [side * 0.36, -0.95 + dy, 0.42], P.sec, 2.2, [H, 0, 0], 6)),
      ],
      (side) => ({ p: [side * 0.6, 0.98, 0.6], r: [H, 0, 0] }),
    ),
    ...legs(P, w, 0.44 * w, 'talon', () => [cyl([0.22, 0.28, 0.34], [0, -1.2, -0.28], P.dark, undefined, [H, 0, 0], 8)], (side) => ({ p: [side * 0.36, 1.0, -0.45], r: [H, 0, 0] })),
  ];
  return { segs, height: 3.3 };
}

// ==============================================================================================
// 4. GRANITE — tracked siege tank in olive and bronze. Rotating shoulder cannon.
// ==============================================================================================
export function graniteModel(P: Pal): ModelDef {
  const w = 1.15;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        box([1.65 * w, 0.95, 1.0 * w], [0, 0.98, 0], P.pri),
        wedge([1.3 * w, 0.5, 0.2], [0, 0.82, 0.55 * w], P.sec, 1.1, 0.05),
        flat([1.0 * w, 0.08, 0.06], [0, 1.15, 0.53 * w], P.glow, 2.2),
        ...[-0.4, 0, 0.4].map((x) => flat([0.08, 0.2, 0.05], [x * w, 0.68, 0.66 * w], P.dark)),
        box([0.55 * w, 0.42, 0.4], [0, 0.85, -0.6 * w], P.sec),
        box([0.95, 0.2, 0.7], [0, 1.48, 0], P.dark),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.78, 0.75], r: [-H, 0, 0] },
      upper: true,
      delay: 0.12,
    },
    {
      name: 'head',
      prims: [
        box([0.26, 0.14, 0.26], [0, 0.04, 0], P.dark),
        box([0.56, 0.38, 0.5], [0, 0.26, 0], P.sec),
        box([0.62, 0.14, 0.56], [0, 0.48, 0], P.pri),
        flat([0.44, 0.07, 0.06], [0, 0.28, 0.26], P.visor, 2.8),
        box([0.4, 0.16, 0.1], [0, 0.12, 0.26], P.chrome),
      ],
      robot: { p: [0, 2.88, 0] },
      vehicle: { p: [0, 1.2, 0], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      name: 'cannon',
      prims: [
        box([0.62, 0.48, 0.95], [0, 0, -0.1], P.sec),
        wedge([0.62, 0.2, 0.95], [0, 0.34, -0.1], P.pri, 0.7),
        cyl([0.15, 0.18, 2.1], [0, 0, 1.2], P.dark, undefined, [H, 0, 0], 8),
        cyl([0.21, 0.21, 0.32], [0, 0, 2.2], P.chrome, undefined, [H, 0, 0], 8),
        cyl([0.11, 0.11, 0.05], [0, 0, 2.37], P.glow, 3, [H, 0, 0], 8),
        flat([0.05, 0.05, 0.8], [0.32, 0.1, -0.1], P.glow, 2),
      ],
      robot: { p: [-0.62 * w, 3.08, -0.12] },
      vehicle: { p: [0, 1.65, 0.35] },
      ch: 'head',
      joint: [-0.62 * w, 3.08, -0.12],
      upper: true,
      delay: 0.22,
    },
    ...arms(
      P,
      w,
      1.0 * w,
      2.56,
      ['gauntlet', 'gauntlet'],
      (side) => [box([0.8 * w, 0.24, 0.88 * w], [side * 0.12, 0.3, 0], P.sec), flat([0.7 * w, 0.05, 0.05], [side * 0.12, 0.22, 0.45 * w], P.glow, 2)],
      (side) => ({ p: [side * 0.65, 1.0, -0.55], r: [H, 0, 0] }),
    ),
    ...legs(P, w, 0.5 * w, 'tread', (side) => [box([0.18, 1.5, 0.9], [side * 0.36, -0.75, 0], P.dark), ...[0, 1, 2].map((i) => cyl([0.19, 0.19, 0.2], [side * 0.46, -0.3 - i * 0.45, -0.25], P.chrome, undefined, [0, 0, H], 8))], (side) => ({
      p: [side * 1.02, 0.5, 1.15],
      r: [H, 0, 0],
    })),
  ];
  return { segs, height: 3.7 };
}

// ==============================================================================================
// 5. EMBER — fire-support rescue vehicle in orange and white. Shoulder nozzle turret.
// ==============================================================================================
export function emberModel(P: Pal): ModelDef {
  const w = 1.0;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        box([1.5 * w, 0.9, 0.9 * w], [0, 0.98, 0], P.sec),
        wedge([1.2 * w, 0.3, 0.14], [0, 1.25, 0.48 * w], P.pri, 1.15),
        wedge([1.2 * w, 0.3, 0.14], [0, 0.75, 0.48 * w], P.pri, 0.85),
        cyl([0.17, 0.17, 0.1], [0, 1.0, 0.52 * w], P.glow, 2.6, [H, 0, 0], 6),
        flat([1.25 * w, 0.06, 0.06], [0, 1.0, 0.5 * w], P.pri),
        box([0.9, 0.18, 0.6], [0, 1.47, 0], P.dark),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.72, 0.95], r: [-H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.24, 0.14, 0.24], [0, 0.04, 0], P.dark),
        box([0.46, 0.42, 0.46], [0, 0.28, 0], P.sec),
        wedge([0.48, 0.12, 0.48], [0, 0.54, 0], P.pri, 0.8),
        flat([0.38, 0.08, 0.06], [0, 0.3, 0.24], P.visor, 2.8),
        flat([0.16, 0.08, 0.12], [0.12, 0.63, 0], 0xff3030, 3),
        flat([0.16, 0.08, 0.12], [-0.12, 0.63, 0], 0x40a0ff, 3),
        box([0.32, 0.12, 0.08], [0, 0.12, 0.24], P.chrome),
      ],
      robot: { p: [0, 2.86, 0] },
      vehicle: { p: [0, 1, 0.5], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      name: 'tank',
      prims: [
        box([1.5, 1.1, 1.5], [0, 0, 0], P.pri),
        flat([1.52, 0.1, 1.52], [0, 0.2, 0], P.sec),
        flat([0.06, 0.8, 1.2], [0.77, 0, 0], P.glow, 1.6),
        flat([0.06, 0.8, 1.2], [-0.77, 0, 0], P.glow, 1.6),
        box([1.0, 0.16, 0.4], [0, 0.62, 0.3], P.dark),
        flat([0.9, 0.08, 0.1], [0, 0.72, 0.5], 0xff3030, 2.6),
      ],
      robot: { p: [0, 2.2, -0.72], s: 0.62 },
      vehicle: { p: [0, 1.15, -0.75] },
      upper: true,
      delay: 0.24,
    },
    {
      name: 'nozzle',
      prims: [
        cyl([0.3, 0.34, 0.3], [0, 0, 0], P.dark, undefined, undefined, 10),
        box([0.32, 0.3, 0.5], [0, 0.24, 0.05], P.sec),
        cyl([0.09, 0.13, 1.1], [0, 0.26, 0.75], P.chrome, undefined, [H, 0, 0], 8),
        cyl([0.07, 0.07, 0.06], [0, 0.26, 1.32], P.glow, 3, [H, 0, 0], 8),
      ],
      robot: { p: [0.72 * w, 3.08, -0.1] },
      vehicle: { p: [0, 1.95, 0.2] },
      ch: 'head',
      joint: [0.72 * w, 3.08, -0.1],
      upper: true,
      delay: 0.2,
    },
    ...arms(
      P,
      w,
      0.96 * w,
      2.55,
      ['open', 'fist'],
      (side) => [box([0.62, 0.32, 0.72], [side * 0.14, 0.24, 0], P.pri), flat([0.6, 0.06, 0.06], [side * 0.14, 0.42, 0.33], P.glow, 2)],
      (side) => ({ p: [side * 0.72, 0.9, 0.95], r: [-H, 0, 0] }),
    ),
    ...legs(P, w, 0.46 * w, 'boot', () => [], (side) => ({ p: [side * 0.55, 0.9, -0.4], r: [H, 0, 0] })),
    wheelSeg('wf1', P, 0.44, 0.34, [1.12 * w, 2.35, -0.4], [0.98, 0.44, 1.5], 'armL', [0.96 * w, 2.55, 0], true),
    wheelSeg('wf2', P, 0.44, 0.34, [-1.12 * w, 2.35, -0.4], [-0.98, 0.44, 1.5], 'armR', [-0.96 * w, 2.55, 0], true),
    wheelSeg('wr1', P, 0.44, 0.34, [0.78 * w, 0.42, -0.25], [0.98, 0.44, -1.1], 'legL', [0.46 * w, 1.5, 0]),
    wheelSeg('wr2', P, 0.44, 0.34, [-0.78 * w, 0.42, -0.25], [-0.98, 0.44, -1.1], 'legR', [-0.46 * w, 1.5, 0]),
  ];
  return { segs, height: 3.5 };
}

// ==============================================================================================
// 6. WRAITH — sniper in black and cyan. Sleek motorbike. Long rifle, invisibility.
// ==============================================================================================
export function wraithModel(P: Pal): ModelDef {
  const w = 0.8;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        wedge([1.3 * w, 0.92, 0.78 * w], [0, 1.0, 0], P.pri, 1.35),
        wedge([0.5, 0.7, 0.1], [0.22, 1.0, 0.4 * w], P.dark, 1.2, 0, [0, 0.25, 0]),
        wedge([0.5, 0.7, 0.1], [-0.22, 1.0, 0.4 * w], P.dark, 1.2, 0, [0, -0.25, 0]),
        flat([0.05, 0.75, 0.05], [0, 1.0, 0.44 * w], P.glow, 2.6),
        box([0.7, 0.16, 0.5], [0, 1.48, 0], P.dark),
      ],
      robot: { p: [0, 1.58, 0] },
      vehicle: { p: [0, 0.85, 0.55], r: [-H, 0, 0], s: 0.62 },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.18, 0.18, 0.18], [0, 0.05, 0], P.dark),
        wedge([0.36, 0.44, 0.44], [0, 0.3, -0.02], P.pri, 0.7, -0.06),
        wedge([0.4, 0.36, 0.2], [0, 0.32, -0.2], P.dark, 0.5, -0.1),
        flat([0.32, 0.04, 0.05], [0, 0.32, 0.2], P.visor, 3.2),
        flat([0.06, 0.06, 0.05], [0.08, 0.16, 0.2], P.visor, 2.6),
      ],
      robot: { p: [0, 2.98, 0] },
      vehicle: { p: [0, 0.9, 0.6], s: HIDE },
      ch: 'head',
      upper: true,
    },
    ...arms(
      P,
      w,
      0.9 * w,
      2.66,
      ['fist', 'fist'],
      (side) => [wedge([0.42, 0.24, 0.56], [side * 0.12, 0.22, 0], P.pri, 0.4, 0, [0, 0, side * -0.45])],
      (side) => ({ p: [side * 0.32, 1.12, 1.05], r: [-1.2, 0, 0], s: 0.6 }),
    ),
    {
      name: 'rifle',
      prims: [
        box([0.14, 0.24, 1.0], [-0.1, -1.46, 0.45], P.dark),
        cyl([0.05, 0.05, 1.7], [-0.1, -1.4, 1.75], P.chrome, undefined, [H, 0, 0], 6),
        cyl([0.07, 0.07, 0.2], [-0.1, -1.4, 2.62], P.dark, undefined, [H, 0, 0], 6),
        cyl([0.08, 0.08, 0.5], [-0.1, -1.23, 0.65], P.dark, undefined, [H, 0, 0], 8),
        flat([0.06, 0.06, 0.05], [-0.1, -1.23, 0.91], P.glow, 3),
        flat([0.04, 0.05, 1.4], [-0.02, -1.38, 1.6], P.glow, 2.2),
        wedge([0.12, 0.3, 0.42], [-0.1, -1.55, -0.2], P.pri, 0.5, 0.1),
      ],
      robot: { p: [-0.9 * w, 2.66, 0] },
      vehicle: { p: [-0.32, 2.15, -0.6] },
      ch: 'armR',
      upper: true,
    },
    wheelSeg('wfront', P, 0.46, 0.22, [0, 2.45, -0.55], [0, 0.46, 1.35], 'torso', [0, 1.58, 0], true),
    wheelSeg('wrear', P, 0.46, 0.22, [0, 1.25, -0.45], [0, 0.46, -1.15], 'torso', [0, 1.58, 0]),
    ...legs(P, w, 0.42 * w, 'blade', (side) => [wedge([0.08, 0.4, 0.4], [side * 0.28, -1.0, -0.22], P.pri, 0.3, -0.12)], (side) => ({ p: [side * 0.22, 0.85, -0.05], r: [H, 0, 0], s: 0.65 })),
  ];
  return { segs, height: 3.5 };
}

// ==============================================================================================
// 7. COLOSSUS — mining-rig brawler in grey and gold. Huge drill fist, armour aura.
// ==============================================================================================
export function colossusModel(P: Pal): ModelDef {
  const w = 1.25;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w * 0.85, P),
        box([1.8 * w, 1.0, 1.05 * w], [0, 1.0, 0.08], P.pri),
        wedge([1.4 * w, 0.62, 0.22], [0, 1.08, 0.64 * w], P.sec, 1.15, 0.04),
        ...[-0.45, 0, 0.45].map((x) => flat([0.12, 0.4, 0.06], [x * w, 1.05, 0.76 * w], P.dark)),
        flat([1.2 * w, 0.06, 0.06], [0, 0.76, 0.74 * w], P.glow, 2.2),
        cyl([0.18, 0.18, 0.9], [0.5, 1.7, -0.45], P.chrome, undefined, undefined, 6),
        cyl([0.18, 0.18, 0.9], [-0.5, 1.7, -0.45], P.chrome, undefined, undefined, 6),
        flat([0.2, 0.05, 0.2], [0.5, 2.16, -0.45], P.glow, 2.4),
        flat([0.2, 0.05, 0.2], [-0.5, 2.16, -0.45], P.glow, 2.4),
      ],
      robot: { p: [0, 1.4, 0] },
      vehicle: { p: [0, 0.85, 0.5], r: [-H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.5, 0.34, 0.46], [0, 0.18, 0], P.sec),
        wedge([0.56, 0.16, 0.5], [0, 0.4, 0], P.pri, 0.6),
        flat([0.4, 0.06, 0.06], [0, 0.2, 0.24], P.visor, 2.8),
        box([0.44, 0.14, 0.12], [0, 0.04, 0.22], P.chrome),
      ],
      robot: { p: [0, 2.72, 0.35] },
      vehicle: { p: [0, 1, 0], s: HIDE },
      ch: 'head',
      upper: true,
    },
    ...arms(
      P,
      w,
      1.12 * w,
      2.62,
      ['claw', 'gauntlet'],
      (side) => [
        wedge([0.95, 0.5, 1.05], [side * 0.2, 0.3, 0], P.sec, 0.55, 0, [0, 0, side * -0.25]),
        flat([0.06, 0.06, 1.0], [side * 0.62, 0.26, 0], P.glow, 2, [0, 0, side * -0.25]),
        box([0.62, 0.7, 0.7], [side * 0.1, -1.06, 0.02], P.pri),
      ],
      (side) => ({ p: [side * 0.85, 1.05, -0.8], r: [H, 0, 0] }),
    ),
    {
      name: 'drill',
      prims: [
        cyl([0.42, 0.42, 0.3], [-0.12, -1.62, 0.04], P.dark, undefined, undefined, 10),
        cone(0.4, 1.25, [-0.12, -2.38, 0.04], P.sec, undefined, [PI, 0, 0], 8),
        ...[0, 1, 2].map((i) => cyl([0.36 - i * 0.1, 0.36 - i * 0.1, 0.05], [-0.12, -2.0 - i * 0.28, 0.04], P.chrome, undefined, undefined, 8)),
        cyl([0.43, 0.43, 0.05], [-0.12, -1.48, 0.04], P.glow, 2.4, undefined, 10),
      ],
      robot: { p: [-1.12 * w, 2.62, 0] },
      vehicle: { p: [0, 2.7, 1.1], r: [-H, 0, 0] },
      ch: 'armR',
      upper: true,
      delay: 0.2,
    },
    ...legs(P, w, 0.5 * w, 'tread', (side) => [box([0.2, 1.4, 1.0], [side * 0.4, -0.75, 0], P.dark)], (side) => ({ p: [side * 1.1, 0.5, 1.0], r: [H, 0, 0] })),
  ];
  return { segs, height: 3.4 };
}

// ==============================================================================================
// 8. NOVA — speedy hover-craft support in pearl and magenta. Halo emitter, energy beams.
// ==============================================================================================
export function novaModel(P: Pal): ModelDef {
  const w = 0.86;
  const halo: Prim[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    halo.push(flat([0.2, 0.06, 0.06], [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0], P.glow, 2.6, [0, 0, a + H]));
  }
  halo.push(cyl([0.12, 0.12, 0.1], [0, 0, 0.04], P.chrome, undefined, [H, 0, 0], 8));
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        ...hips(w, P),
        wedge([1.3 * w, 0.85, 0.8 * w], [0, 0.98, 0], P.pri, 1.2),
        sph(0.24, [0, 1.0, 0.36 * w], P.glass, 1.8, 1),
        wedge([1.1 * w, 0.24, 0.12], [0, 1.35, 0.42 * w], P.sec, 1.2),
        wedge([0.8 * w, 0.2, 0.12], [0, 0.66, 0.4 * w], P.sec, 0.7),
        box([0.76, 0.16, 0.5], [0, 1.45, 0], P.dark),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.75, 0.55], r: [-H, 0, 0], s: 0.8 },
      upper: true,
      delay: 0.1,
    },
    {
      name: 'head',
      prims: [
        box([0.2, 0.14, 0.2], [0, 0.04, 0], P.dark),
        sph(0.25, [0, 0.3, 0], P.pri, undefined, 1),
        flat([0.34, 0.07, 0.08], [0, 0.31, 0.2], P.visor, 3),
        wedge([0.32, 0.12, 0.3], [0, 0.53, -0.04], P.sec, 0.4, -0.06),
      ],
      robot: { p: [0, 2.82, 0] },
      vehicle: { p: [0, 0.9, 0.5], s: HIDE },
      ch: 'head',
      upper: true,
    },
    {
      name: 'halo',
      prims: halo,
      robot: { p: [0, 3.2, -0.42] },
      vehicle: { p: [0, 1.2, -1.4], r: [0, 0, 0], s: 0.9 },
      ch: 'head',
      joint: [0, 2.82, 0],
      upper: true,
      delay: 0.25,
    },
    {
      name: 'skirt',
      prims: [
        cyl([1.0, 1.25, 0.34], [0, 0, 0], P.sec, undefined, undefined, 12),
        cyl([1.27, 1.27, 0.06], [0, -0.17, 0], P.glow, 2.2, undefined, 12),
        cyl([0.8, 0.8, 0.2], [0, 0.2, 0], P.pri, undefined, undefined, 12),
      ],
      robot: { p: [0, 1.38, 0], s: 0.42 },
      vehicle: { p: [0, 0.42, 0], r: [0, 0, 0], s: 1.15 },
      upper: true,
      delay: 0.2,
    },
    ...arms(
      P,
      w,
      0.92 * w,
      2.5,
      ['open', 'open'],
      (side) => [sph(0.26, [side * 0.12, 0.1, 0], P.sec, undefined, 1), flat([0.05, 0.05, 0.4], [side * 0.3, 0.12, 0], P.glow, 2.4)],
      (side) => ({ p: [side * 0.95, 0.75, 0.3], r: [-H, 0, 0], s: 0.7 }),
    ),
    ...legs(P, w, 0.4 * w, 'hover', () => [], (side) => ({ p: [side * 0.55, 0.95, -0.5], r: [H, 0, 0], s: 0.75 })),
  ];
  return { segs, height: 3.3 };
}

/** Faction emblems, drawn in SVG (original designs). */
export const VANGUARD_STAR_SVG = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 4 L92 28 L92 72 L50 96 L8 72 L8 28 Z" fill="none" stroke="currentColor" stroke-width="6"/><path d="M50 18 L58 42 L82 50 L58 58 L50 82 L42 58 L18 50 L42 42 Z" fill="currentColor"/><circle cx="50" cy="50" r="7" fill="#05070d"/></svg>`;
export const FORGE_FANG_SVG = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M14 16 H86 L74 34 H26 Z" fill="currentColor"/><path d="M26 40 H74 L62 58 L56 90 L50 70 L44 90 L38 58 Z" fill="currentColor"/><path d="M8 16 L14 16 L20 26 Z M92 16 L86 16 L80 26 Z" fill="currentColor"/><rect x="44" y="44" width="12" height="6" fill="#05070d"/></svg>`;
