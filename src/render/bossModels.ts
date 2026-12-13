import { box, cone, cyl, flat, sph, wedge, type Channel, type ModelDef, type Prim, type SegDef, type V3 } from './ModelKit';

/**
 * Dreadforge bosses: ten original giant designs. Models are authored ~4–5 units tall and
 * scaled up ×2–2.6 in-game. Glowing parts double as the visible weak points (see data/bosses.ts).
 */
const H = Math.PI / 2;
const PI = Math.PI;

interface Pal {
  main: number;
  dark: number;
  trim: number;
  glow: number;
}

// ---------------------------------------------------------------------------------- biped kit
interface BipedOpts {
  P: Pal;
  legLen: number;
  legW: number;
  hipW: number;
  torso: V3;
  shoulderW: number;
  armLen: number;
  armW: number;
  head: Prim[];
  torsoExtra?: Prim[];
  armL?: Prim[];
  armR?: Prim[];
}

function biped(o: BipedOpts): ModelDef {
  const { P, legLen: L, legW: W } = o;
  const [tw, th, td] = o.torso;
  const leg = (side: number): SegDef => ({
    name: 'leg' + side,
    prims: [
      box([W, L * 0.5, W * 1.1], [0, -L * 0.25, 0], P.dark),
      box([W * 1.2, L * 0.55, W * 1.3], [0, -L * 0.7, 0.04], P.main),
      box([W * 1.0, 0.3, W * 0.4], [0, -L * 0.48, W * 0.62], P.trim),
      box([W * 1.4, 0.28, W * 1.9], [0, -L + 0.14, 0.2], P.dark),
      box([0.1, L * 0.3, 0.08], [side * W * 0.3, -L * 0.72, W * 0.7], P.glow, 2),
    ],
    robot: { p: [side * o.hipW, L, 0] },
    ch: side > 0 ? 'legL' : 'legR',
  });
  const arm = (side: number, extra: Prim[] = []): SegDef => ({
    name: 'arm' + side,
    prims: [
      box([o.armW * 1.5, o.armW * 1.1, o.armW * 1.5], [side * 0.15, 0.05, 0], P.trim),
      box([o.armW, o.armLen * 0.5, o.armW], [side * 0.1, -o.armLen * 0.3, 0], P.dark),
      box([o.armW * 1.25, o.armLen * 0.5, o.armW * 1.25], [side * 0.1, -o.armLen * 0.75, 0.05], P.main),
      ...extra,
    ],
    robot: { p: [side * o.shoulderW, L + th + 0.1, 0] },
    ch: side > 0 ? 'armL' : 'armR',
    upper: true,
  });
  return {
    height: L + th + 1.2,
    segs: [
      leg(1),
      leg(-1),
      {
        name: 'torso',
        prims: [
          box([tw * 0.75, 0.5, td * 0.8], [0, 0.1, 0], P.dark),
          box([tw, th, td], [0, th / 2 + 0.3, 0], P.main),
          box([tw * 1.1, 0.35, td * 1.05], [0, th + 0.25, 0], P.trim),
          ...(o.torsoExtra ?? []),
        ],
        robot: { p: [0, L, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: o.head,
        robot: { p: [0, L + th + 0.45, 0.05] },
        ch: 'head',
        upper: true,
      },
      arm(1, o.armL),
      arm(-1, o.armR),
    ],
  };
}

// ---------------------------------------------------------------------------------- 1. Scrapjaw
export function scrapjawModel(): ModelDef {
  const P = { main: 0xa8703c, dark: 0x3e3832, trim: 0x7c8088, glow: 0xff3a20 };
  const claw = (side: number): Prim[] => [
    box([0.9, 0.7, 0.9], [side * 0.1, -2.05, 0.1], P.dark),
    box([0.25, 0.9, 0.9], [side * 0.45, -2.6, 0.25], P.trim, undefined, [0.3, 0, 0]),
    box([0.25, 0.9, 0.9], [side * -0.25, -2.6, 0.25], P.trim, undefined, [0.3, 0, 0]),
    box([0.5, 0.1, 0.1], [side * 0.1, -2.05, 0.56], P.glow, 2.4),
  ];
  return biped({
    P,
    legLen: 1.4,
    legW: 0.75,
    hipW: 0.75,
    torso: [2.6, 1.5, 1.6],
    shoulderW: 1.75,
    armLen: 2.0,
    armW: 0.7,
    torsoExtra: [
      // back reactor (weak point)
      cyl([0.45, 0.45, 0.35], [0, 1.15, -0.92], 0x111111, undefined, [H, 0, 0], 10),
      cyl([0.32, 0.32, 0.1], [0, 1.15, -1.1], P.glow, 3, [H, 0, 0], 10),
      box([0.3, 1.0, 0.3], [0.8, 1.9, -0.5], P.dark),
      box([0.3, 1.3, 0.3], [-0.8, 2.0, -0.5], P.dark),
      box([2.2, 0.12, 0.08], [0, 1.0, 0.82], P.glow, 1.6),
    ],
    head: [
      box([1.0, 0.55, 0.9], [0, 0.25, 0.1], P.trim),
      box([1.1, 0.35, 0.8], [0, -0.15, 0.45], P.dark),
      ...[-0.35, -0.12, 0.12, 0.35].map((x) => cone(0.08, 0.28, [x, 0.07, 0.85], 0xd8d2c0, undefined, [Math.PI, 0, 0], 4)),
      box([0.7, 0.1, 0.06], [0, 0.32, 0.56], P.glow, 3),
    ],
    armL: claw(1),
    armR: claw(-1),
  });
}

// ---------------------------------------------------------------------------------- 2. Dune Reaver (scorpion)
export function duneReaverModel(): ModelDef {
  const P = { main: 0xb8863b, dark: 0x3d2b18, trim: 0x6e5a3c, glow: 0xff7a1a };
  const segs: SegDef[] = [
    {
      name: 'body',
      prims: [
        box([2.2, 0.9, 2.6], [0, 0, 0.3], P.main),
        box([1.9, 0.5, 2.2], [0, 0.6, 0.2], P.trim),
        box([1.6, 0.7, 1.4], [0, -0.05, -1.4], P.main),
        box([1.3, 0.6, 1.0], [0, 0, -2.3], P.trim),
        box([1.2, 0.5, 0.8], [0, 0.2, 1.75], P.dark),
        box([0.8, 0.12, 0.08], [0, 0.3, 2.16], P.glow, 3),
        box([0.2, 0.12, 0.08], [0.45, 0.45, 2.12], P.glow, 3),
        box([0.2, 0.12, 0.08], [-0.45, 0.45, 2.12], P.glow, 3),
      ],
      robot: { p: [0, 1.5, 0] },
      upper: true,
    },
  ];
  for (const side of [1, -1])
    for (let i = 0; i < 3; i++) {
      const ch: Channel = (i % 2 === 0) === side > 0 ? 'legL' : 'legR';
      segs.push({
        name: `leg${side}${i}`,
        prims: [
          box([1.4, 0.3, 0.3], [side * 0.7, 0.25, 0], P.dark, undefined, [0, 0, side * 0.35]),
          box([0.3, 1.6, 0.3], [side * 1.4, -0.35, 0], P.main, undefined, [0, 0, side * -0.25]),
          cone(0.15, 0.4, [side * 1.6, -1.25, 0], P.dark, undefined, [Math.PI, 0, 0], 4),
        ],
        robot: { p: [side * 1.0, 1.4, 0.9 - i * 1.0] },
        joint: [side * 1.0, 1.4, 0.9 - i * 1.0],
        ch,
      });
    }
  for (const side of [1, -1])
    segs.push({
      name: 'claw' + side,
      prims: [
        box([0.4, 0.4, 1.5], [0, 0, 0.7], P.trim),
        box([0.9, 0.7, 1.1], [0, 0, 1.8], P.main),
        box([0.3, 0.45, 1.1], [side * 0.3, 0, 2.7], P.dark, undefined, [0, side * -0.25, 0]),
        box([0.3, 0.45, 1.0], [side * -0.3, 0, 2.65], P.dark, undefined, [0, side * 0.3, 0]),
      ],
      robot: { p: [side * 1.2, 1.6, 1.4], r: [0, side * -0.25, 0] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
    });
  // tail: arcs up and over, stinger is the weak point
  segs.push({
    name: 'tail',
    prims: [
      box([0.8, 0.6, 0.9], [0, 0.3, -0.3], P.main, undefined, [0.5, 0, 0]),
      box([0.7, 0.6, 0.9], [0, 1.0, -0.7], P.trim, undefined, [1.0, 0, 0]),
      box([0.65, 0.6, 0.9], [0, 1.85, -0.75], P.main, undefined, [1.6, 0, 0]),
      box([0.6, 0.55, 0.85], [0, 2.6, -0.35], P.trim, undefined, [2.3, 0, 0]),
      box([0.7, 0.6, 0.8], [0, 2.95, 0.3], P.dark),
      sph(0.38, [0, 2.95, 0.55], P.glow, 2.6, 1),
      cone(0.16, 0.8, [0, 2.55, 0.85], 0xe8dcc0, undefined, [2.4, 0, 0], 5),
    ],
    robot: { p: [0, 1.75, -2.6] },
    joint: [0, 1.75, -2.6],
    ch: 'head',
    upper: true,
  });
  return { segs, height: 4.8 };
}

// ---------------------------------------------------------------------------------- 3. Cryo Colossus
export function cryoColossusModel(): ModelDef {
  const P = { main: 0x9fb8cf, dark: 0x2c3a4a, trim: 0xdfeefa, glow: 0x4ff0ff };
  const crystal = (x: number, y: number, z: number, s = 1, tilt = 0): Prim => cone(0.22 * s, 1.1 * s, [x, y, z], 0x9ff4ff, 0.7, [0, 0, tilt], 5);
  return biped({
    P,
    legLen: 1.7,
    legW: 0.8,
    hipW: 0.7,
    torso: [2.3, 1.6, 1.5],
    shoulderW: 1.6,
    armLen: 2.1,
    armW: 0.75,
    torsoExtra: [
      // chest core (weak point, front)
      box([0.9, 0.9, 0.2], [0, 1.1, 0.78], P.dark),
      sph(0.38, [0, 1.1, 0.86], P.glow, 2.6, 1),
      crystal(0.6, 2.4, -0.5, 1.1, -0.3),
      crystal(-0.5, 2.5, -0.4, 1.3, 0.25),
      crystal(0, 2.6, -0.65, 0.9),
    ],
    head: [
      box([0.8, 0.7, 0.8], [0, 0.3, 0.05], P.trim),
      box([0.6, 0.12, 0.06], [0, 0.38, 0.47], P.glow, 3),
      crystal(0.25, 0.95, 0, 0.6, -0.3),
      crystal(-0.25, 0.95, 0, 0.6, 0.3),
    ],
    armL: [crystal(0.3, 0.55, 0, 1.1, -0.5), box([1.0, 0.8, 1.0], [0.1, -2.15, 0.05], P.trim)],
    armR: [crystal(-0.3, 0.55, 0, 1.1, 0.5), box([1.0, 0.8, 1.0], [-0.1, -2.15, 0.05], P.trim)],
  });
}

// ---------------------------------------------------------------------------------- 4. Magmaw
export function magmawModel(): ModelDef {
  const P = { main: 0x3a2420, dark: 0x1a1210, trim: 0x5a3a2a, glow: 0xff5a10 };
  const segs: SegDef[] = [
    {
      name: 'body',
      prims: [
        box([3.4, 1.6, 3.6], [0, 0.4, -0.6], P.main),
        box([3.0, 0.7, 3.0], [0, 1.4, -0.8], P.trim),
        // back vents (weak points)
        box([0.6, 0.4, 0.6], [0.8, 1.9, -1.4], P.dark),
        box([0.45, 0.1, 0.45], [0.8, 2.12, -1.4], P.glow, 3),
        box([0.6, 0.4, 0.6], [-0.8, 1.9, -1.4], P.dark),
        box([0.45, 0.1, 0.45], [-0.8, 2.12, -1.4], P.glow, 3),
        ...[-1.2, 0, 1.2].map((x) => cone(0.25, 0.8, [x, 2.1, -0.2], P.dark, undefined, [0, 0, 0], 4)),
        // molten belly core seen inside the maw
        box([2.2, 1.0, 0.3], [0, 0.4, 1.1], P.glow, 1.8),
      ],
      robot: { p: [0, 1.3, 0] },
      upper: true,
    },
    {
      name: 'upperJaw',
      prims: [
        box([3.0, 0.7, 2.0], [0, 0.35, 1.0], P.main),
        ...[-1.1, -0.55, 0, 0.55, 1.1].map((x) => cone(0.14, 0.5, [x, -0.15, 1.85], 0xe0c8a0, undefined, [Math.PI, 0, 0], 4)),
        box([0.35, 0.18, 0.1], [0.75, 0.6, 1.98], P.glow, 3),
        box([0.35, 0.18, 0.1], [-0.75, 0.6, 1.98], P.glow, 3),
      ],
      robot: { p: [0, 2.0, 0.6] },
      joint: [0, 2.0, 0.6],
      ch: 'head',
      upper: true,
    },
    {
      name: 'lowerJaw',
      prims: [
        box([2.9, 0.5, 2.0], [0, -0.25, 1.0], P.trim),
        ...[-1.0, -0.33, 0.33, 1.0].map((x) => cone(0.13, 0.45, [x, 0.15, 1.85], 0xe0c8a0, undefined, [0, 0, 0], 4)),
      ],
      robot: { p: [0, 0.95, 0.6] },
      joint: [0, 0.95, 0.6],
      ch: 'torso',
    },
  ];
  for (const [x, z, ch] of [
    [1.6, 0.6, 'legL'],
    [-1.6, 0.6, 'legR'],
    [1.6, -1.9, 'legR'],
    [-1.6, -1.9, 'legL'],
  ] as [number, number, Channel][])
    segs.push({
      name: 'leg' + x + z,
      prims: [box([0.9, 1.4, 1.0], [Math.sign(x) * 0.3, -0.5, 0], P.dark), box([1.1, 0.35, 1.4], [Math.sign(x) * 0.35, -1.15, 0.2], P.main), box([0.1, 0.8, 0.1], [Math.sign(x) * 0.8, -0.5, 0.5], P.glow, 2)],
      robot: { p: [x, 1.3, z] },
      ch,
    });
  return { segs, height: 3.5 };
}

// ---------------------------------------------------------------------------------- 5. Orbital Overseer (flying)
export function overseerModel(): ModelDef {
  const P = { main: 0x8a8fa8, dark: 0x22243a, trim: 0xc8ccdc, glow: 0xb04dff };
  const ring = (r: number, n: number, c: number): Prim[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return box([0.35, 0.25, (Math.PI * 2 * r) / n - 0.08], [Math.cos(a) * r, 0, Math.sin(a) * r], i % 3 === 0 ? c : P.trim, i % 3 === 0 ? 2 : undefined, [0, -a, 0]);
    });
  const segs: SegDef[] = [
    {
      name: 'core',
      prims: [
        sph(1.4, [0, 0, 0], P.main, undefined, 1),
        box([1.9, 0.5, 1.9], [0, 0, 0], P.dark),
        box([0.6, 0.9, 0.6], [0, 1.35, 0], P.trim),
        box([0.7, 0.7, 0.7], [0, -1.35, 0], P.dark),
        // the eye (weak point)
        cyl([0.75, 0.85, 0.4], [0, 0, 1.2], P.dark, undefined, [H, 0, 0], 12),
        sph(0.55, [0, 0, 1.35], P.glow, 3, 1),
      ],
      robot: { p: [0, 3.4, 0] },
      upper: true,
    },
    { name: 'ringA', prims: ring(2.4, 18, P.glow), robot: { p: [0, 3.4, 0] }, ch: 'armL' },
    { name: 'ringB', prims: ring(3.0, 22, 0x4ff0ff), robot: { p: [0, 3.4, 0], r: [0.5, 0, 0.3] }, ch: 'armR' },
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    segs.push({
      name: 'tendril' + i,
      prims: [box([0.3, 1.6, 0.3], [0, -0.8, 0], P.dark), box([0.22, 1.3, 0.22], [0, -2.2, 0], P.trim), cone(0.18, 0.5, [0, -3.1, 0], P.glow, 2, [Math.PI, 0, 0], 4)],
      robot: { p: [Math.cos(a) * 0.9, 2.4, Math.sin(a) * 0.9] },
      ch: i % 2 ? 'legL' : 'legR',
    });
  }
  return { segs, height: 5 };
}

// ---------------------------------------------------------------------------------- 6. Hydra Bastion (stationary fortress)
export function hydraModel(): ModelDef {
  const P = { main: 0x4a4e58, dark: 0x1d1f25, trim: 0x8e1426, glow: 0xff2a3a };
  const neck = (name: string, x: number, ch: Channel, tilt: number): SegDef => ({
    name,
    prims: [
      box([0.6, 1.6, 0.6], [0, 0.8, 0], P.dark),
      box([0.55, 1.4, 0.55], [0, 2.1, 0.35], P.main, undefined, [0.5, 0, 0]),
      box([1.0, 0.8, 1.4], [0, 2.9, 0.9], P.trim),
      box([0.7, 0.5, 0.7], [0, 2.75, 1.7], P.dark),
      cyl([0.2, 0.2, 0.9], [0, 2.75, 2.1], P.dark, undefined, [H, 0, 0], 8),
      cyl([0.13, 0.13, 0.05], [0, 2.75, 2.57], P.glow, 3, [H, 0, 0], 8),
      box([0.3, 0.12, 0.06], [0.28, 3.12, 1.62], P.glow, 3),
      box([0.3, 0.12, 0.06], [-0.28, 3.12, 1.62], P.glow, 3),
    ],
    robot: { p: [x, 2.6, 0.2], r: [0, tilt, 0] },
    ch,
    upper: true,
  });
  return {
    height: 5.5,
    segs: [
      {
        name: 'base',
        prims: [
          box([5.0, 1.4, 4.0], [0, 0.7, 0], P.dark),
          box([4.4, 1.2, 3.4], [0, 1.95, -0.1], P.main),
          ...[-2.2, 2.2].flatMap((x) => [box([1.0, 3.2, 1.0], [x, 1.6, -1.4], P.main), box([1.2, 0.3, 1.2], [x, 3.3, -1.4], P.trim), box([0.3, 0.3, 0.06], [x, 2.6, -0.88], P.glow, 2)]),
          box([4.6, 0.15, 0.06], [0, 1.4, 1.72], P.glow, 1.6),
          ...[-1.6, -0.5, 0.5, 1.6].map((x) => box([0.5, 0.4, 0.5], [x, 2.75, 1.2], P.trim)),
        ],
        robot: { p: [0, 0, 0] },
      },
      neck('neckC', 0, 'head', 0),
      neck('neckL', 1.5, 'armL', 0.35),
      neck('neckR', -1.5, 'armR', -0.35),
    ],
  };
}

// ---------------------------------------------------------------------------------- 7. Sandstorm Titan
export function sandstormModel(): ModelDef {
  const P = { main: 0xc9a46a, dark: 0x3a2e22, trim: 0x8a6a44, glow: 0xffd24a };
  const blade = (side: number): Prim[] => [
    box([0.12, 2.6, 0.7], [side * 0.55, -1.6, 0.1], 0xe8d8b0, undefined, [0, 0, side * 0.15]),
    box([0.14, 2.2, 0.08], [side * 0.62, -1.6, 0.46], P.glow, 1.8, [0, 0, side * 0.15]),
  ];
  return biped({
    P,
    legLen: 2.2,
    legW: 0.6,
    hipW: 0.6,
    torso: [1.9, 1.5, 1.2],
    shoulderW: 1.35,
    armLen: 2.1,
    armW: 0.55,
    torsoExtra: [
      // back turbine (weak point)
      cyl([0.75, 0.75, 0.6], [0, 1.1, -0.85], P.dark, undefined, [H, 0, 0], 12),
      cyl([0.55, 0.55, 0.1], [0, 1.1, -1.18], P.glow, 2.8, [H, 0, 0], 12),
      box([1.3, 0.12, 0.12], [0, 1.1, -1.22], P.dark, undefined, [0, 0, 0.6]),
      box([1.3, 0.12, 0.12], [0, 1.1, -1.22], P.dark, undefined, [0, 0, -0.6]),
      box([1.4, 0.1, 0.06], [0, 0.9, 0.62], P.glow, 1.8),
    ],
    head: [
      box([0.7, 0.8, 0.7], [0, 0.4, 0], P.main),
      box([0.9, 0.2, 0.9], [0, 0.85, 0], P.trim),
      cone(0.15, 0.9, [0, 1.35, -0.1], P.trim, undefined, [-0.3, 0, 0], 4),
      box([0.55, 0.1, 0.06], [0, 0.45, 0.36], P.glow, 3),
    ],
    armL: blade(1),
    armR: blade(-1),
  });
}

// ---------------------------------------------------------------------------------- 8. Frostbite Wyrm (quadruped drake)
export function wyrmModel(): ModelDef {
  const P = { main: 0x5d86a8, dark: 0x1e2c3c, trim: 0xd8ecff, glow: 0x6ff8ff };
  const segs: SegDef[] = [
    {
      name: 'body',
      prims: [
        box([2.0, 1.4, 3.8], [0, 0, 0], P.main),
        box([1.6, 0.4, 3.2], [0, 0.85, 0], P.trim),
        ...[-1.2, 0, 1.2].map((z) => cone(0.25, 0.9, [0, 1.3, z], 0x9ff4ff, 0.7, [0, 0, 0], 4)),
        box([0.7, 0.5, 0.7], [0, 0.95, -1.6], P.dark),
        box([0.45, 0.12, 0.45], [0, 1.22, -1.6], P.glow, 3),
      ],
      robot: { p: [0, 2.2, 0] },
      upper: true,
    },
    {
      name: 'neck',
      prims: [
        box([0.8, 0.8, 1.6], [0, 0.6, 0.7], P.main, undefined, [-0.6, 0, 0]),
        box([1.0, 0.8, 1.5], [0, 1.4, 1.6], P.trim),
        box([0.8, 0.4, 1.0], [0, 1.05, 2.4], P.dark),
        box([0.5, 0.12, 0.06], [0, 1.25, 2.92], P.glow, 3),
        box([0.2, 0.15, 0.06], [0.3, 1.65, 2.36], P.glow, 3),
        box([0.2, 0.15, 0.06], [-0.3, 1.65, 2.36], P.glow, 3),
        cone(0.12, 0.7, [0.35, 2.0, 1.1], 0x9ff4ff, 0.6, [-0.6, 0, 0], 4),
        cone(0.12, 0.7, [-0.35, 2.0, 1.1], 0x9ff4ff, 0.6, [-0.6, 0, 0], 4),
      ],
      robot: { p: [0, 2.6, 1.8] },
      joint: [0, 2.6, 1.8],
      ch: 'head',
      upper: true,
    },
    {
      name: 'tail',
      prims: [box([0.9, 0.8, 1.6], [0, 0, -0.8], P.main), box([0.6, 0.6, 1.6], [0, -0.2, -2.3], P.trim), box([0.35, 0.4, 1.5], [0, -0.4, -3.7], P.main), cone(0.25, 0.8, [0, -0.45, -4.7], 0x9ff4ff, 0.8, [-H, 0, 0], 4)],
      robot: { p: [0, 2.2, -1.9] },
      joint: [0, 2.2, -1.9],
      ch: 'torso',
    },
  ];
  for (const side of [1, -1])
    segs.push({
      name: 'wing' + side,
      prims: [box([2.6, 0.12, 1.4], [side * 1.3, 0, 0], P.dark), box([2.4, 0.08, 0.1], [side * 1.3, 0.06, 0.7], P.glow, 1.4), box([1.8, 0.1, 1.0], [side * 2.4, 0.1, -0.6], P.main, undefined, [0, side * 0.4, 0])],
      robot: { p: [side * 0.9, 3.0, 0.3], r: [0, 0, side * 0.45] },
      ch: side > 0 ? 'armL' : 'armR',
      upper: true,
    });
  for (const [x, z, ch] of [
    [0.9, 1.3, 'legL'],
    [-0.9, 1.3, 'legR'],
    [0.9, -1.3, 'legR'],
    [-0.9, -1.3, 'legL'],
  ] as [number, number, Channel][])
    segs.push({
      name: 'leg' + x + z,
      prims: [box([0.6, 1.2, 0.7], [0, -0.5, 0], P.dark), box([0.55, 1.1, 0.6], [0, -1.5, 0.15], P.main), box([0.8, 0.25, 1.0], [0, -2.05, 0.35], P.dark)],
      robot: { p: [x, 2.2, z] },
      ch,
    });
  return { segs, height: 4.5 };
}

// ---------------------------------------------------------------------------------- 9. Inferno Forgemaster
export function forgemasterModel(): ModelDef {
  const P = { main: 0x4a3028, dark: 0x1e1614, trim: 0x8a8278, glow: 0xff7a1a };
  return biped({
    P,
    legLen: 1.5,
    legW: 0.85,
    hipW: 0.8,
    torso: [2.6, 1.8, 1.8],
    shoulderW: 1.8,
    armLen: 2.0,
    armW: 0.75,
    torsoExtra: [
      // furnace belly (weak point, front)
      box([1.3, 1.0, 0.2], [0, 0.95, 0.92], P.dark),
      box([1.0, 0.7, 0.1], [0, 0.95, 1.0], P.glow, 2.4),
      ...[-0.3, 0, 0.3].map((x) => box([0.08, 0.8, 0.08], [x, 0.95, 1.06], P.dark)),
      cyl([0.25, 0.3, 1.4], [0.7, 2.6, -0.6], P.dark, undefined, undefined, 8),
      cyl([0.25, 0.3, 1.1], [-0.7, 2.45, -0.6], P.dark, undefined, undefined, 8),
      cyl([0.18, 0.18, 0.06], [0.7, 3.32, -0.6], P.glow, 2, undefined, 8),
      cyl([0.18, 0.18, 0.06], [-0.7, 3.02, -0.6], P.glow, 2, undefined, 8),
    ],
    head: [box([0.9, 0.7, 0.9], [0, 0.3, 0], P.trim), box([1.0, 0.3, 0.3], [0, 0.25, 0.45], P.dark), box([0.65, 0.08, 0.06], [0, 0.3, 0.62], P.glow, 3), box([1.1, 0.2, 1.1], [0, 0.72, 0], P.dark)],
    // anvil shield
    armL: [box([0.6, 1.0, 1.6], [0.45, -2.0, 0.3], P.trim), box([0.62, 0.3, 2.0], [0.45, -1.45, 0.3], P.dark)],
    // forge hammer
    armR: [
      cyl([0.1, 0.1, 2.6], [-0.1, -2.2, 0.9], P.dark, undefined, [H, 0, 0], 6),
      box([1.1, 1.0, 1.4], [-0.1, -2.2, 2.3], P.trim),
      box([1.14, 0.3, 1.44], [-0.1, -2.2, 2.3], P.glow, 2),
    ],
  });
}

// ---------------------------------------------------------------------------------- 10. Warlord Vexor

// ---------------------------------------------------------------------------------- 10. Warlord Vexor
/**
 * Silver-and-crimson siege tyrant. Hunched, asymmetric: a battering-ram arm (left) and a
 * triple-barrel cannon (right), a low forward-horned crest, crimson reactor core and rear exhaust fins.
 * Vehicle form: a long siege crawler on four tread blocks with the cannon as its turret.
 */
export function vexorModel(): ModelDef {
  const SV = 0xc4c9d2, DK = 0x1b1c22, CR = 0x9c1028, ST = 0x6e737d, GL = 0xff2d55;
  const HIDE = 0.001;
  const leg = (side: number): SegDef => ({
    name: 'leg' + side,
    prims: [
      box([0.62, 0.5, 0.62], [0, -0.22, 0], DK),
      box([0.78, 0.62, 0.8], [0, -0.66, 0.06], SV),
      wedge([0.7, 0.4, 0.3], [0, -0.62, 0.5], CR, 0.6),
      box([0.6, 0.5, 0.62], [0, -1.08, -0.04], ST),
      box([0.96, 0.26, 1.3], [0, -1.38, 0.18], DK),
      cone(0.12, 0.3, [side * 0.28, -1.38, 0.9], SV, undefined, [H, 0, 0], 4),
      cone(0.12, 0.3, [-side * 0.12, -1.38, 0.9], SV, undefined, [H, 0, 0], 4),
      flat([0.06, 0.5, 0.06], [side * 0.4, -0.66, 0.38], GL, 2.4),
    ],
    robot: { p: [side * 0.58, 1.5, 0] },
    vehicle: { p: [side * 1.0, 0.45, -1.2], r: [H, 0, 0] },
    ch: side > 0 ? 'legL' : 'legR',
    delay: 0.05,
  });
  return {
    height: 4.1,
    segs: [
      leg(1),
      leg(-1),
      {
        name: 'torso',
        prims: [
          box([1.2, 0.4, 0.8], [0, 0.12, 0], DK),
          box([2.0, 1.1, 1.2], [0, 0.85, 0], SV),
          wedge([1.7, 0.7, 0.3], [0, 0.95, 0.66], CR, 0.55),
          cyl([0.3, 0.3, 0.14], [0, 0.85, 0.82], DK, undefined, [H, 0, 0], 8),
          cyl([0.2, 0.2, 0.16], [0, 0.85, 0.86], GL, 3, [H, 0, 0], 8),
          box([2.3, 0.3, 1.25], [0, 1.48, -0.05], ST),
          flat([2.0, 0.06, 0.06], [0, 1.3, 0.62], GL, 2),
          // rear exhaust fins
          wedge([0.14, 1.0, 0.7], [0.55, 1.6, -0.75], CR, 0.2, -0.25),
          wedge([0.14, 1.0, 0.7], [-0.55, 1.6, -0.75], CR, 0.2, -0.25),
          cyl([0.14, 0.18, 0.7], [0.3, 1.4, -0.8], DK, undefined, undefined, 6),
          cyl([0.14, 0.18, 0.7], [-0.3, 1.4, -0.8], DK, undefined, undefined, 6),
          flat([0.1, 0.06, 0.1], [0.3, 1.77, -0.8], GL, 3),
          flat([0.1, 0.06, 0.1], [-0.3, 1.77, -0.8], GL, 3),
        ],
        robot: { p: [0, 1.5, 0] },
        vehicle: { p: [0, 1.0, 0.2], r: [-H, 0, 0], s: 1.1 },
        upper: true,
        delay: 0.1,
      },
      {
        name: 'head',
        prims: [
          box([0.62, 0.42, 0.6], [0, 0.12, 0.12], SV),
          wedge([0.56, 0.22, 0.2], [0, 0.0, 0.44], DK, 0.5),
          flat([0.46, 0.06, 0.06], [0, 0.16, 0.43], GL, 3.2),
          // forward-swept horn crest
          cone(0.1, 0.7, [0.3, 0.42, 0.42], CR, undefined, [1.1, 0, -0.35], 4),
          cone(0.1, 0.7, [-0.3, 0.42, 0.42], CR, undefined, [1.1, 0, 0.35], 4),
          wedge([0.12, 0.26, 0.64], [0, 0.42, 0.02], CR, 0.3, 0.12),
        ],
        robot: { p: [0, 2.85, 0.32] },
        vehicle: { p: [0, 1.25, 2.1], s: HIDE },
        ch: 'head',
        upper: true,
      },
      {
        // battering-ram arm
        name: 'armL',
        prims: [
          wedge([1.0, 0.6, 1.1], [0.2, 0.25, 0], CR, 0.55, 0, [0, 0, -0.25]),
          cone(0.16, 0.5, [0.55, 0.5, 0], SV, undefined, [0, 0, -0.6], 4),
          box([0.5, 0.7, 0.55], [0.15, -0.4, 0], DK),
          box([0.7, 0.8, 0.7], [0.15, -1.1, 0.04], SV),
          cyl([0.42, 0.42, 0.6], [0.15, -1.75, 0.04], ST, undefined, undefined, 8),
          cyl([0.5, 0.5, 0.14], [0.15, -2.1, 0.04], CR, undefined, undefined, 8),
          cone(0.12, 0.3, [0.4, -2.2, 0.04], SV, undefined, [PI, 0, 0], 4),
          cone(0.12, 0.3, [-0.1, -2.2, 0.04], SV, undefined, [PI, 0, 0], 4),
          cone(0.12, 0.3, [0.15, -2.2, 0.29], SV, undefined, [PI, 0, 0], 4),
          flat([0.06, 0.6, 0.06], [0.52, -1.1, 0.3], GL, 2.4),
        ],
        robot: { p: [1.2, 2.6, 0] },
        vehicle: { p: [0, 0.9, 2.0], r: [-H, 0, 0] },
        ch: 'armL',
        upper: true,
        delay: 0.18,
      },
      {
        // triple-barrel siege cannon
        name: 'armR',
        prims: [
          wedge([0.9, 0.5, 1.0], [-0.15, 0.22, 0], SV, 0.6, 0, [0, 0, 0.2]),
          box([0.5, 0.6, 0.55], [-0.12, -0.35, 0], DK),
          box([0.72, 0.8, 0.74], [-0.12, -1.0, 0.0], CR),
          cyl([0.12, 0.12, 1.1], [-0.12, -1.8, 0.14], ST, undefined, undefined, 6),
          cyl([0.12, 0.12, 1.1], [0.0, -1.8, -0.08], ST, undefined, undefined, 6),
          cyl([0.12, 0.12, 1.1], [-0.24, -1.8, -0.08], ST, undefined, undefined, 6),
          cyl([0.36, 0.36, 0.14], [-0.12, -1.4, 0.0], DK, undefined, undefined, 8),
          flat([0.1, 0.08, 0.1], [-0.12, -2.37, 0.14], GL, 3),
          flat([0.1, 0.08, 0.1], [0.0, -2.37, -0.08], GL, 3),
          flat([0.1, 0.08, 0.1], [-0.24, -2.37, -0.08], GL, 3),
        ],
        robot: { p: [-1.2, 2.6, 0] },
        vehicle: { p: [0, 2.15, 0.2], r: [-H, 0, 0] },
        ch: 'armR',
        upper: true,
        delay: 0.2,
      },
    ],
  };
}
