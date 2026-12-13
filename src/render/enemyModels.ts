import { box, cone, cyl, sph, type ModelDef, type Prim, type SegDef } from './ModelKit';

/** Dreadforge army — original villain designs. Gunmetal bodies, crimson/violet glow. */
const H = Math.PI / 2;
const GM = 0x3a3d45;
const DK = 0x1c1d22;
const CR = 0x8e1426;
const RED = 0xff2a3a;
const VIO = 0xb04dff;
const AMB = 0xffa020;

function leg(side: number, b: number, len: number, col = GM): SegDef {
  return {
    name: 'leg' + side,
    prims: [
      box([0.45 * b, len * 0.5, 0.5 * b], [0, -len * 0.25, 0], DK),
      box([0.55 * b, len * 0.5, 0.6 * b], [0, -len * 0.72, 0.02], col),
      box([0.6 * b, 0.16, 0.85 * b], [0, -len + 0.08, 0.12], DK),
      box([0.06, len * 0.3, 0.06], [side * 0.2 * b, -len * 0.7, 0.32 * b], RED, 2),
    ],
    robot: { p: [side * 0.42 * b, len, 0] },
    ch: side > 0 ? 'legL' : 'legR',
  };
}
function arm(side: number, b: number, len: number, y: number, x: number, extra: Prim[] = [], col = GM): SegDef {
  return {
    name: 'arm' + side,
    prims: [
      box([0.55 * b, 0.38, 0.6 * b], [side * 0.1, 0, 0], CR),
      box([0.34 * b, len * 0.45, 0.38 * b], [side * 0.1, -len * 0.3, 0], DK),
      box([0.45 * b, len * 0.45, 0.5 * b], [side * 0.1, -len * 0.72, 0.02], col),
      ...extra,
    ],
    robot: { p: [side * x, y, 0] },
    ch: side > 0 ? 'armL' : 'armR',
    upper: true,
  };
}

export function gruntModel(): ModelDef {
  return {
    height: 2.4,
    segs: [
      {
        name: 'body',
        prims: [
          box([1.2, 0.95, 1.1], [0, 1.45, 0], GM),
          box([1.3, 0.25, 1.2], [0, 1.98, -0.05], CR),
          box([0.7, 0.16, 0.08], [0, 1.55, 0.56], RED, 2.6),
          cone(0.45, 0.7, [0, 0.75, 0], DK, undefined, [Math.PI, 0, 0], 6),
          cone(0.25, 0.4, [0, 0.35, 0], RED, 2.2, [Math.PI, 0, 0], 6),
          box([0.12, 0.5, 0.12], [0.4, 2.25, -0.3], DK),
        ],
        robot: { p: [0, 0, 0] },
        ch: 'torso',
        upper: true,
      },
      arm(1, 0.8, 1.0, 1.55, 0.72, [cone(0.12, 0.35, [0.1, -1.05, 0.1], RED, 1.8, [Math.PI, 0, 0], 4)]),
      arm(-1, 0.8, 1.0, 1.55, 0.72, [cone(0.12, 0.35, [-0.1, -1.05, 0.1], RED, 1.8, [Math.PI, 0, 0], 4)]),
    ],
  };
}

export function sniperModel(): ModelDef {
  const b = 0.75;
  return {
    height: 3.2,
    segs: [
      leg(1, b, 1.6),
      leg(-1, b, 1.6),
      {
        name: 'torso',
        prims: [box([0.8, 0.9, 0.55], [0, 0.55, 0], GM), box([0.5, 0.35, 0.4], [0, 0.05, 0], DK), box([0.9, 0.2, 0.6], [0, 1.05, 0], CR)],
        robot: { p: [0, 1.6, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [box([0.35, 0.3, 0.45], [0, 0.15, 0], DK), box([0.08, 0.08, 0.3], [0.08, 0.18, 0.3], RED, 3), cone(0.05, 0.5, [-0.12, 0.45, -0.1], CR)],
        robot: { p: [0, 2.75, 0] },
        ch: 'head',
        upper: true,
      },
      arm(1, b, 1.1, 2.55, 0.55),
      arm(-1, b, 1.1, 2.55, 0.55, [
        box([0.16, 0.2, 2.2], [-0.1, -0.85, 0.85], DK),
        box([0.22, 0.3, 0.6], [-0.1, -0.85, 0.2], GM),
        box([0.1, 0.1, 0.1], [-0.1, -0.85, 1.98], RED, 3),
        cyl([0.07, 0.07, 0.35], [-0.1, -0.62, 0.6], CR, undefined, [H, 0, 0], 6),
      ]),
    ],
  };
}

export function swarmModel(): ModelDef {
  return {
    height: 1,
    segs: [
      {
        name: 'body',
        prims: [
          sph(0.42, [0, 0.5, 0], GM, undefined, 0),
          box([1.3, 0.06, 0.4], [0, 0.55, -0.1], CR),
          box([0.22, 0.12, 0.1], [0, 0.55, 0.38], VIO, 3),
          cone(0.15, 0.3, [0, 0.2, 0], VIO, 2, [Math.PI, 0, 0], 5),
        ],
        robot: { p: [0, 0, 0] },
        ch: 'torso',
      },
    ],
  };
}

export function bruteModel(): ModelDef {
  const b = 1.35;
  return {
    height: 3.8,
    segs: [
      leg(1, b, 1.5),
      leg(-1, b, 1.5),
      {
        name: 'torso',
        prims: [
          box([1.4 * b, 1.1, 1.0 * b], [0, 0.85, 0], GM),
          box([1.7 * b, 0.4, 1.1 * b], [0, 1.45, -0.05], CR),
          box([0.6, 0.3, 0.08], [0, 0.85, 0.7], RED, 2),
          box([0.7, 0.5, 0.5], [0, 1.85, -0.2], DK),
        ],
        robot: { p: [0, 1.5, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [box([0.5, 0.4, 0.5], [0, 0.2, 0.15], DK), box([0.42, 0.08, 0.06], [0, 0.24, 0.42], RED, 3)],
        robot: { p: [0, 3.0, 0.1] },
        ch: 'head',
        upper: true,
      },
      arm(1, b, 1.5, 2.75, 1.25, [
        box([0.25, 2.2, 1.9], [0.25, -0.9, 0.95], 0x2a2f3c),
        box([0.27, 2.0, 0.08], [0.25, -0.9, 1.88], VIO, 2.2),
        box([0.27, 0.08, 1.7], [0.25, 0.15, 0.95], VIO, 2.2),
      ]),
      arm(-1, b, 1.5, 2.75, 1.25, [box([0.6, 0.6, 0.6], [-0.1, -1.4, 0.05], DK), cone(0.1, 0.3, [-0.1, -1.4, 0.4], RED, 1.6, [H, 0, 0], 4)]),
    ],
  };
}

export function bomberModel(): ModelDef {
  const b = 1.1;
  return {
    height: 2.8,
    segs: [
      leg(1, b, 1.1),
      leg(-1, b, 1.1),
      {
        name: 'torso',
        prims: [
          box([1.5, 0.9, 1.2], [0, 0.5, 0], GM),
          box([1.6, 0.2, 1.3], [0, 1.0, 0], CR),
          cyl([0.35, 0.4, 1.6], [0, 1.6, -0.4], DK, undefined, [-0.5, 0, 0], 8),
          cyl([0.24, 0.24, 0.1], [0, 2.3, -0.05], AMB, 2.5, [-0.5, 0, 0], 8),
          box([0.6, 0.15, 0.06], [0, 0.6, 0.61], AMB, 2.4),
        ],
        robot: { p: [0, 1.1, 0] },
        upper: true,
      },
      arm(1, b * 0.8, 0.9, 1.9, 0.95),
      arm(-1, b * 0.8, 0.9, 1.9, 0.95),
    ],
  };
}

export function stalkerModel(): ModelDef {
  const b = 0.8;
  const blade = (side: number): Prim[] => [box([0.06, 0.12, 1.5], [side * 0.1, -0.95, 0.65], VIO, 2.6), box([0.2, 0.2, 0.3], [side * 0.1, -0.95, 0.0], DK)];
  return {
    height: 3,
    segs: [
      leg(1, b, 1.5, DK),
      leg(-1, b, 1.5, DK),
      {
        name: 'torso',
        prims: [box([0.85, 0.8, 0.6], [0, 0.5, -0.05], DK), box([0.95, 0.15, 0.65], [0, 0.95, -0.05], 0x3b1a52), box([0.08, 0.6, 0.06], [0, 0.5, 0.27], VIO, 2)],
        robot: { p: [0, 1.5, 0], r: [0.25, 0, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [cone(0.28, 0.6, [0, 0.2, 0.15], DK, undefined, [H, 0, 0], 4), box([0.3, 0.06, 0.06], [0, 0.2, 0.32], VIO, 3)],
        robot: { p: [0, 2.6, 0.25] },
        ch: 'head',
        upper: true,
      },
      arm(1, b, 1.0, 2.4, 0.55, blade(1), DK),
      arm(-1, b, 1.0, 2.4, 0.55, blade(-1), DK),
    ],
  };
}

export function wardenModel(): ModelDef {
  return {
    height: 3.4,
    segs: [
      {
        name: 'core',
        prims: [
          cyl([0.35, 0.6, 2.2], [0, 1.6, 0], GM, undefined, undefined, 6),
          cone(0.45, 0.7, [0, 3.05, 0], CR, undefined, undefined, 6),
          sph(0.32, [0, 2.0, 0.32], 0x66ffd0, 2.4, 0),
          cone(0.4, 0.5, [0, 0.35, 0], DK, undefined, [Math.PI, 0, 0], 6),
        ],
        robot: { p: [0, 0, 0] },
        ch: 'torso',
      },
      {
        name: 'ring',
        prims: [0, 1, 2, 3, 4, 5].map((i) => box([0.3, 0.12, 0.3], [Math.cos((i / 6) * Math.PI * 2) * 1.1, 0, Math.sin((i / 6) * Math.PI * 2) * 1.1], 0x66ffd0, 2.2)),
        robot: { p: [0, 1.9, 0] },
        ch: 'head',
      },
    ],
  };
}

export function juggernautModel(): ModelDef {
  const b = 1.6;
  return {
    height: 4.5,
    segs: [
      leg(1, b, 1.8),
      leg(-1, b, 1.8),
      {
        name: 'torso',
        prims: [
          box([1.5 * b, 1.3, 1.1 * b], [0, 1.0, 0], GM),
          box([1.7 * b, 0.4, 1.2 * b], [0, 1.75, 0], CR),
          cyl([0.45, 0.45, 0.3], [0, 1.0, 0.9], DK, undefined, [H, 0, 0], 8),
          cyl([0.3, 0.3, 0.1], [0, 1.0, 1.06], RED, 3, [H, 0, 0], 8),
          box([0.6, 0.9, 0.6], [0.7, 2.1, -0.4], DK),
          box([0.6, 0.9, 0.6], [-0.7, 2.1, -0.4], DK),
        ],
        robot: { p: [0, 1.8, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [box([0.6, 0.45, 0.55], [0, 0.2, 0.2], DK), box([0.5, 0.08, 0.06], [0, 0.25, 0.48], RED, 3)],
        robot: { p: [0, 3.75, 0.1] },
        ch: 'head',
        upper: true,
      },
      arm(1, b, 1.8, 3.3, 1.45),
      arm(-1, b, 1.8, 3.3, 1.45),
    ],
  };
}
