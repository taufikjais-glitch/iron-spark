import { box, cone, cyl, type ModelDef, type Prim, type SegDef, type V3 } from './ModelKit';

/**
 * Original hero designs. Models face +Z, robot height ≈ 3.3 units.
 * Each segment has a robot pose and a vehicle pose (see ModelKit).
 */
const PI = Math.PI;
const H = PI / 2;
const HIDE = 0.001;

interface Pal {
  pri: number;
  sec: number;
  dark: number;
  chrome: number;
  glow: number;
  glass: number;
}

function legPrims(side: number, b: number, P: Pal, extra: Prim[] = []): Prim[] {
  return [
    box([0.5 * b, 0.75, 0.55 * b], [0, -0.38, 0], P.sec),
    box([0.58 * b, 0.25, 0.64 * b], [0, -0.78, 0.05], P.dark),
    box([0.62 * b, 0.7, 0.7 * b], [0, -1.12, 0.02], P.pri),
    box([0.66 * b, 0.18, 1.0 * b], [0, -1.41, 0.14], P.dark),
    box([0.07, 0.42, 0.07], [side * 0.22 * b, -1.1, 0.36 * b], P.glow, 2.2),
    ...extra,
  ];
}
function armPrims(side: number, b: number, P: Pal, extra: Prim[] = []): Prim[] {
  const o = side * 0.12;
  return [
    box([0.66 * b, 0.42, 0.76 * b], [o, 0.02, 0], P.pri),
    box([0.36 * b, 0.6, 0.42 * b], [o, -0.45, 0], P.dark),
    box([0.5 * b, 0.7, 0.56 * b], [o, -1.0, 0.02], P.pri),
    box([0.38 * b, 0.32, 0.4 * b], [o, -1.45, 0.04], P.dark),
    box([0.06, 0.45, 0.24], [o + side * 0.26 * b, -1.0, 0], P.glow, 2.2),
    ...extra,
  ];
}
function wheelPrims(r: number, w: number, P: Pal): Prim[] {
  return [
    cyl([r, r, w], [0, 0, 0], P.dark, undefined, [0, 0, H], 10),
    cyl([r * 0.48, r * 0.48, w + 0.04], [0, 0, 0], P.chrome, undefined, [0, 0, H], 6),
    cyl([r * 0.18, r * 0.18, w + 0.08], [0, 0, 0], P.glow, 1.8, [0, 0, H], 6),
  ];
}

/** Standard 4 wheels: front pair rides on the shoulders, rear pair on the calves in robot mode. */
function wheels(P: Pal, r: number, w: number, b: number, vFront: V3, vRear: V3): SegDef[] {
  const out: SegDef[] = [];
  for (const side of [1, -1]) {
    out.push({
      name: 'wheelF' + side,
      prims: wheelPrims(r, w, P),
      robot: { p: [side * 1.12 * b, 2.25, -0.45] },
      vehicle: { p: [side * vFront[0], vFront[1], vFront[2]] },
      ch: side > 0 ? 'armL' : 'armR',
      joint: [side * 0.95 * b, 2.55, 0],
      upper: true,
      wheel: true,
      delay: 0.3,
    });
    out.push({
      name: 'wheelR' + side,
      prims: wheelPrims(r, w, P),
      robot: { p: [side * 0.82 * b, 0.62, -0.05] },
      vehicle: { p: [side * vRear[0], vRear[1], vRear[2]] },
      ch: side > 0 ? 'legL' : 'legR',
      joint: [side * 0.45 * b, 1.5, 0],
      wheel: true,
      delay: 0.25,
    });
  }
  return out;
}

function head(P: Pal, extra: Prim[], vehicle: V3, visor = P.glow): SegDef {
  return {
    name: 'head',
    prims: [
      box([0.5, 0.5, 0.5], [0, 0.25, 0], P.sec),
      box([0.56, 0.2, 0.56], [0, 0.05, 0], P.dark),
      box([0.42, 0.1, 0.06], [0, 0.3, 0.26], visor, 2.6),
      ...extra,
    ],
    robot: { p: [0, 2.85, 0] },
    vehicle: { p: vehicle, s: HIDE },
    ch: 'head',
    upper: true,
    delay: 0.0,
  };
}

// ----------------------------------------------------------------------------------------------
// 1. TITAN PRIME — Vanguard leader. Red/blue heavy truck. Energy axe.
// ----------------------------------------------------------------------------------------------
export function titanModel(): ModelDef {
  const P: Pal = { pri: 0xc8202a, sec: 0x1f4fbf, dark: 0x2a2d35, chrome: 0xb8c0cc, glow: 0x55e6ff, glass: 0x9fd8ff };
  const b = 1.05;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        box([0.95 * b, 0.35, 0.6 * b], [0, 0.1, 0], P.dark),
        box([0.7 * b, 0.4, 0.5 * b], [0, 0.42, 0], P.chrome),
        box([1.6 * b, 0.85, 0.9 * b], [0, 0.95, 0.02], P.pri),
        box([0.62, 0.36, 0.05], [0.38, 1.05, 0.5], P.glass, 1.5),
        box([0.62, 0.36, 0.05], [-0.38, 1.05, 0.5], P.glass, 1.5),
        box([0.6, 0.26, 0.06], [0, 0.66, 0.5], P.chrome),
        box([0.16, 0.16, 0.06], [0, 1.31, 0.5], 0xffb020, 2.5),
        cyl([0.09, 0.09, 0.95], [0.72, 1.6, -0.32], P.chrome),
        cyl([0.09, 0.09, 0.95], [-0.72, 1.6, -0.32], P.chrome),
        box([1.2 * b, 0.5, 0.25], [0, 0.95, -0.5], P.sec),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.42, 1.0] },
      upper: true,
      delay: 0.1,
    },
    head(P, [box([0.08, 0.26, 0.36], [0, 0.56, 0], P.chrome), cyl([0.035, 0.035, 0.4], [0.3, 0.5, 0], P.chrome), cyl([0.035, 0.035, 0.4], [-0.3, 0.5, 0], P.chrome)], [0, 1.0, 0.9]),
    ...[1, -1].map((side): SegDef => ({
      name: 'arm' + side,
      prims: armPrims(side, b, P, side > 0 ? [] : [box([0.42, 0.18, 0.5], [side * 0.12, -1.62, 0.04], P.chrome)]),
      robot: { p: [side * 0.95 * b, 2.55, 0] },
      vehicle: { p: [side * 0.62, 0.95, 1.2], r: [-H, 0, 0] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
      delay: 0.18,
    })),
    {
      name: 'axe',
      prims: [
        cyl([0.06, 0.06, 1.6], [-0.12, -1.48, 0.5], P.dark, undefined, [H, 0, 0]),
        box([0.1, 0.8, 0.55], [-0.12, -1.48, 1.2], 0x66d9ff, 2.4),
        box([0.14, 0.2, 0.3], [-0.12, -1.48, 0.95], P.chrome),
        cone(0.08, 0.35, [-0.12, -1.48, -0.38], P.chrome, undefined, [-H, 0, 0]),
      ],
      robot: { p: [-0.95 * b, 2.55, 0] },
      vehicle: { p: [-0.5, 1.2, 0.6], s: HIDE },
      ch: 'armR',
      upper: true,
      delay: 0.0,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'leg' + side,
      prims: legPrims(side, b, P),
      robot: { p: [side * 0.45 * b, 1.5, 0] },
      vehicle: { p: [side * 0.55, 0.85, 0.35], r: [H, 0, 0] },
      ch: side > 0 ? 'legL' : 'legR',
      delay: 0.08,
    })),
    ...wheels(P, 0.48, 0.38, b, [1.02, 0.48, 1.95], [1.02, 0.48, -0.75]),
  ];
  return { segs, height: 3.4 };
}

// ----------------------------------------------------------------------------------------------
// 2. VOLT RUNNER — scout. Yellow sports car. Twin blasters.
// ----------------------------------------------------------------------------------------------
export function voltModel(): ModelDef {
  const P: Pal = { pri: 0xf2c014, sec: 0x22252e, dark: 0x16181e, chrome: 0xc9ced6, glow: 0x4dc3ff, glass: 0x3a6a9a };
  const b = 0.86;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        box([0.95 * b, 0.35, 0.6 * b], [0, 0.1, 0], P.dark),
        box([0.7 * b, 0.4, 0.5 * b], [0, 0.42, 0], P.sec),
        box([1.6 * b, 0.8, 0.86 * b], [0, 0.95, 0.02], P.pri),
        box([1.1 * b, 0.42, 0.06], [0, 1.05, 0.4], P.glass, 1.3),
        box([0.08, 0.7, 0.07], [0, 0.95, 0.42], 0x111111),
        box([0.9 * b, 0.1, 0.06], [0, 0.62, 0.42], P.glow, 2.5),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.62, 0.95], r: [-H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    head(P, [box([0.12, 0.3, 0.12], [0.24, 0.5, 0], P.pri), box([0.12, 0.3, 0.12], [-0.24, 0.5, 0], P.pri)], [0, 0.6, 0.6], 0x7cffd0),
    ...[1, -1].map((side): SegDef => ({
      name: 'arm' + side,
      prims: armPrims(side, b, P),
      robot: { p: [side * 0.95 * b, 2.5, 0] },
      vehicle: { p: [side * 0.52, 0.5, 0.42], r: [-H, 0, 0] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
      delay: 0.2,
    })),
    ...[1, -1].map((side): SegDef => ({
      name: 'blaster' + side,
      prims: [
        box([0.22, 0.22, 0.75], [side * 0.12, -1.35, 0.42], P.sec),
        cyl([0.06, 0.06, 0.3], [side * 0.12, -1.35, 0.9], P.chrome, undefined, [H, 0, 0], 6),
        box([0.1, 0.1, 0.08], [side * 0.12, -1.35, 1.06], P.glow, 3),
      ],
      robot: { p: [side * 0.95 * b, 2.5, 0] },
      vehicle: { p: [side * 0.4, 0.4, 0.8], s: HIDE },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
      delay: 0.0,
    })),
    {
      name: 'spoiler',
      prims: [
        box([1.7, 0.07, 0.42], [0, 0.35, 0], P.dark),
        box([0.07, 0.35, 0.2], [0.55, 0.17, 0], P.sec),
        box([0.07, 0.35, 0.2], [-0.55, 0.17, 0], P.sec),
        box([1.5, 0.04, 0.06], [0, 0.4, -0.2], 0xff3355, 2.5),
      ],
      robot: { p: [0, 2.15, -0.5], r: [-0.4, 0, 0] },
      vehicle: { p: [0, 0.72, -1.75] },
      upper: true,
      delay: 0.3,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'leg' + side,
      prims: legPrims(side, b, P),
      robot: { p: [side * 0.45 * b, 1.5, 0] },
      vehicle: { p: [side * 0.5, 0.55, -0.3], r: [H, 0, 0] },
      ch: side > 0 ? 'legL' : 'legR',
      delay: 0.06,
    })),
    ...wheels(P, 0.4, 0.34, b, [0.95, 0.4, 1.35], [0.95, 0.4, -1.3]),
  ];
  return { segs, height: 3.2 };
}

// ----------------------------------------------------------------------------------------------
// 3. SKYHAWK — aerial striker. Grey/white jet. Missiles.
// ----------------------------------------------------------------------------------------------
export function skyhawkModel(): ModelDef {
  const P: Pal = { pri: 0xe4e8ee, sec: 0x8c95a1, dark: 0x2b3038, chrome: 0xc2c8d0, glow: 0xff7a30, glass: 0x40c8ff };
  const b = 0.9;
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        box([0.95 * b, 0.35, 0.6 * b], [0, 0.1, 0], P.dark),
        box([0.7 * b, 0.4, 0.5 * b], [0, 0.42, 0], P.sec),
        box([1.5 * b, 0.85, 0.85 * b], [0, 0.95, 0.02], P.pri),
        box([0.5, 0.6, 0.12], [0, 1.0, -0.42], P.glass, 1.6),
        box([1.2 * b, 0.08, 0.06], [0, 0.66, 0.4], 0xff3344, 2.2),
        box([0.18, 0.18, 0.06], [0, 1.05, 0.42], P.glass, 2.4),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 1.0, 0.15], r: [H, 0, 0] },
      upper: true,
      delay: 0.1,
    },
    head(P, [box([0.07, 0.3, 0.45], [0, 0.55, -0.05], 0xff3344)], [0, 1.0, 0.6], P.glass),
    {
      name: 'nose',
      prims: [cone(0.36, 1.5, [0, 0.75, 0], P.pri, undefined, undefined, 8), cone(0.12, 0.3, [0, 1.42, 0], P.dark)],
      robot: { p: [0, 2.0, -0.62], r: [-0.25, 0, 0] },
      vehicle: { p: [0, 0.98, 1.95], r: [H, 0, 0] },
      upper: true,
      delay: 0.25,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'arm' + side,
      prims: armPrims(side, b, P, [
        box([0.07, 1.4, 1.0], [side * 0.18, -0.8, -0.45], P.sec),
        box([0.08, 1.3, 0.07], [side * 0.18, -0.8, -0.95], P.glow, 2),
        box([0.3, 0.25, 0.7], [side * 0.12, 0.28, 0], P.dark),
        cone(0.08, 0.2, [side * 0.12, 0.28, 0.42], 0xff3344, 2, [H, 0, 0], 6),
      ]),
      robot: { p: [side * 0.95 * b, 2.52, 0] },
      vehicle: { p: [side * 0.55, 1.02, 0.4], r: [0, 0, side * H] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
      delay: 0.15,
    })),
    {
      name: 'tail',
      prims: [
        box([0.07, 0.85, 0.65], [0.35, 0.35, 0], P.sec, undefined, [0, 0, 0.35]),
        box([0.07, 0.85, 0.65], [-0.35, 0.35, 0], P.sec, undefined, [0, 0, -0.35]),
        box([0.07, 0.15, 0.6], [0.5, 0.72, 0], 0xff3344, 2, [0, 0, 0.35]),
        box([0.07, 0.15, 0.6], [-0.5, 0.72, 0], 0xff3344, 2, [0, 0, -0.35]),
      ],
      robot: { p: [0, 2.15, -0.55] },
      vehicle: { p: [0, 1.15, -1.35] },
      upper: true,
      delay: 0.3,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'leg' + side,
      prims: legPrims(side, b, P, [box([0.4, 0.07, 0.5], [0, -1.52, 0.1], P.glow, 2.6), cyl([0.25, 0.3, 0.3], [0, -1.35, -0.1], P.dark)]),
      robot: { p: [side * 0.45 * b, 1.5, 0] },
      vehicle: { p: [side * 0.34, 1.0, 0.0], r: [H, 0, 0] },
      ch: side > 0 ? 'legL' : 'legR',
      delay: 0.06,
    })),
  ];
  return { segs, height: 3.3 };
}

// ----------------------------------------------------------------------------------------------
// 4. GRANITE (and the silver Warlord tank) — heavy tank template.
// ----------------------------------------------------------------------------------------------
interface TankOpts {
  P: Pal;
  b: number;
  spikes?: boolean;
  crown?: boolean;
}
function tankTemplate(o: TankOpts): ModelDef {
  const { P, b } = o;
  const tread = (side: number): Prim[] => [
    box([0.5, 1.75, 0.85], [side * 0.14, -0.95, 0.0], P.dark),
    box([0.1, 1.5, 0.06], [side * 0.14, -0.95, 0.44], P.glow, 1.6),
    ...[0, 1, 2, 3].map((i) => cyl([0.2, 0.2, 0.56], [side * 0.14, -0.35 - i * 0.42, -0.28], P.chrome, undefined, [0, 0, H], 6)),
  ];
  const segs: SegDef[] = [
    {
      name: 'torso',
      prims: [
        box([1.05 * b, 0.4, 0.7 * b], [0, 0.12, 0], P.dark),
        box([0.8 * b, 0.4, 0.55 * b], [0, 0.45, 0], P.sec),
        box([1.7 * b, 0.9, 1.0 * b], [0, 0.98, 0], P.pri),
        box([1.2 * b, 0.3, 0.06], [0, 1.15, 0.5 * b + 0.02], P.glow, 2),
        box([0.5 * b, 0.4, 0.4], [0, 0.85, -0.6 * b], P.sec),
        ...(o.spikes
          ? [cone(0.12, 0.6, [0.75 * b, 1.55, 0], P.chrome), cone(0.12, 0.6, [-0.75 * b, 1.55, 0], P.chrome), cone(0.1, 0.45, [0, 1.5, -0.3], P.chrome)]
          : []),
      ],
      robot: { p: [0, 1.5, 0] },
      vehicle: { p: [0, 0.45, -0.15] },
      upper: true,
      delay: 0.12,
    },
    head(
      P,
      o.crown
        ? [cone(0.08, 0.4, [0.2, 0.62, 0], P.chrome), cone(0.08, 0.5, [0, 0.66, 0], P.chrome), cone(0.08, 0.4, [-0.2, 0.62, 0], P.chrome), box([0.6, 0.1, 0.1], [0, 0.42, 0.22], P.glow, 2)]
        : [box([0.6, 0.12, 0.6], [0, 0.52, 0], P.pri)],
      [0, 1.3, 0],
    ),
    {
      name: 'cannon',
      prims: [
        box([0.55, 0.45, 0.9], [0, 0, -0.1], P.sec),
        cyl([0.15, 0.17, 2.1], [0, 0, 1.2], P.dark, undefined, [H, 0, 0], 8),
        cyl([0.2, 0.2, 0.3], [0, 0, 2.2], P.chrome, undefined, [H, 0, 0], 8),
        cyl([0.1, 0.1, 0.05], [0, 0, 2.36], P.glow, 3, [H, 0, 0], 8),
      ],
      robot: { p: [-0.62 * b, 3.05, -0.1] },
      vehicle: { p: [0, 1.6, 0.5] },
      upper: true,
      delay: 0.22,
    },
    ...[1, -1].map((side): SegDef => ({
      name: 'arm' + side,
      prims: armPrims(side, b, P, [box([0.75 * b, 0.2, 0.85 * b], [side * 0.12, 0.28, 0], P.sec)]),
      robot: { p: [side * 1.0 * b, 2.55, 0] },
      vehicle: { p: [side * 0.62, 0.62, -1.05], r: [-H, 0, 0] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
      delay: 0.18,
    })),
    ...[1, -1].map((side): SegDef => ({
      name: 'leg' + side,
      prims: legPrims(side, b, P, tread(side)),
      robot: { p: [side * 0.5 * b, 1.5, 0] },
      vehicle: { p: [side * 0.95, 0.55, 1.35], r: [H, 0, 0] },
      ch: side > 0 ? 'legL' : 'legR',
      delay: 0.05,
    })),
  ];
  return { segs, height: 3.6 };
}

export function graniteModel(): ModelDef {
  return tankTemplate({ P: { pri: 0x4d6b2e, sec: 0x8a8f5a, dark: 0x262a22, chrome: 0xa9ad96, glow: 0x9dff3a, glass: 0x9dff3a }, b: 1.15 });
}

export function vexorModel(): ModelDef {
  return tankTemplate({ P: { pri: 0xc9ced6, sec: 0x6b7079, dark: 0x1d1f25, chrome: 0xeef1f5, glow: 0xff2d55, glass: 0xff2d55 }, b: 1.2, spikes: true, crown: true });
}
