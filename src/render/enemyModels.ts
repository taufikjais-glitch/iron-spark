import { box, cone, cyl, flat, sph, wedge, type ModelDef, type Prim, type SegDef } from './ModelKit';

/**
 * The Dreadforge army — original villain designs. Gunmetal bodies with crimson armour,
 * anvil-shaped heads and fang-slit visors; each unit has its own accent glow.
 * Models face +Z; enemies never transform, so only robot poses are used.
 */
const PI = Math.PI;
const H = PI / 2;
const GM = 0x3c3f48; // gunmetal
const DK = 0x18191e;
const ST = 0x60646e; // steel
const CR = 0x8e1426; // crimson plate
const RED = 0xff2a3a;
const VIO = 0xb04dff;
const AMB = 0xffa020;
const ICE = 0x7fe8ff;
const LAVA = 0xff5a10;

/** Anvil head with a fang-slit visor — the Dreadforge "face". */
function anvilHead(w: number, glow: number, horn = 0, col = GM): Prim[] {
  const out: Prim[] = [
    box([w * 0.45, 0.14, w * 0.45], [0, 0.04, 0], DK),
    wedge([w, w * 0.5, w * 0.85], [0, 0.32, 0], col, 0.7),
    box([w * 1.15, 0.12, w * 0.7], [0, 0.6, -0.02], CR),
    flat([w * 0.7, 0.06, 0.05], [0, 0.32, w * 0.43], glow, 3),
    cone(0.05, 0.14, [w * 0.12, 0.24, w * 0.43], glow, 3, [PI, 0, 0], 3),
    cone(0.05, 0.14, [-w * 0.12, 0.24, w * 0.43], glow, 3, [PI, 0, 0], 3),
  ];
  if (horn) {
    out.push(cone(0.07, horn, [w * 0.55, 0.62, 0], CR, undefined, [0, 0, -1.2], 4));
    out.push(cone(0.07, horn, [-w * 0.55, 0.62, 0], CR, undefined, [0, 0, 1.2], 4));
  }
  return out;
}

function leg(side: number, b: number, len: number, glow: number, opts: { col?: number; claw?: boolean; knee?: boolean } = {}): SegDef {
  const col = opts.col ?? GM;
  const prims: Prim[] = [
    box([0.42 * b, len * 0.48, 0.48 * b], [0, -len * 0.24, 0], DK),
    box([0.54 * b, len * 0.46, 0.6 * b], [0, -len * 0.7, 0.02], col),
    wedge([0.46 * b, len * 0.22, 0.2 * b], [0, -len * 0.46, 0.32 * b], CR, 0.6),
    flat([0.05, len * 0.3, 0.05], [side * 0.2 * b, -len * 0.7, 0.32 * b], glow, 2.2),
  ];
  if (opts.claw) {
    prims.push(box([0.5 * b, 0.12, 0.3 * b], [0, -len + 0.06, -0.08], DK));
    for (const x of [-0.16, 0.16]) prims.push(cone(0.07 * b, 0.36 * b, [x * b, -len + 0.06, 0.3 * b], ST, undefined, [H, 0, 0], 3));
  } else prims.push(box([0.62 * b, 0.16, 0.9 * b], [0, -len + 0.08, 0.12], DK));
  if (opts.knee) prims.push(cone(0.1, 0.32, [0, -len * 0.46, 0.42 * b], ST, undefined, [H, 0, 0], 4));
  return { name: 'leg' + side, prims, robot: { p: [side * 0.42 * b, len, 0] }, ch: side > 0 ? 'legL' : 'legR' };
}

function arm(side: number, b: number, len: number, y: number, x: number, extra: Prim[] = [], col = GM, spike = true): SegDef {
  const prims: Prim[] = [
    wedge([0.62 * b, 0.4, 0.68 * b], [side * 0.1, 0.06, 0], CR, 0.6, 0, [0, 0, side * -0.25]),
    box([0.32 * b, len * 0.45, 0.36 * b], [side * 0.1, -len * 0.3, 0], DK),
    box([0.44 * b, len * 0.45, 0.5 * b], [side * 0.1, -len * 0.72, 0.02], col),
    ...extra,
  ];
  if (spike) prims.push(cone(0.07, 0.3, [side * (0.4 * b), 0.26, 0], ST, undefined, [0, 0, -side * 1.1], 4));
  return { name: 'arm' + side, prims, robot: { p: [side * x, y, 0] }, ch: side > 0 ? 'armL' : 'armR', upper: true };
}

const claws = (side: number, y: number, glow: number): Prim[] => [
  box([0.3, 0.16, 0.3], [side * 0.1, y, 0.04], DK),
  cone(0.06, 0.32, [side * 0.18, y - 0.2, 0.12], ST, undefined, [PI, 0, 0], 3),
  cone(0.06, 0.32, [side * 0.02, y - 0.2, 0.12], ST, undefined, [PI, 0, 0], 3),
  flat([0.04, 0.04, 0.28], [side * 0.1, y, 0.22], glow, 2.4),
];

// ------------------------------------------------------------------------------- Grunt
/** Hover infantry: anvil torso on a thruster cone, two claw arms. Cheap and numerous. */
export function gruntModel(): ModelDef {
  return {
    height: 2.4,
    segs: [
      {
        name: 'body',
        prims: [
          box([1.1, 0.9, 0.95], [0, 1.45, 0], GM),
          wedge([0.9, 0.5, 0.22], [0, 1.4, 0.5], CR, 0.55),
          flat([0.5, 0.05, 0.05], [0, 1.52, 0.62], RED, 2.6),
          box([1.25, 0.2, 1.05], [0, 1.96, -0.03], ST),
          cone(0.48, 0.7, [0, 0.72, 0], DK, undefined, [PI, 0, 0], 6),
          cyl([0.3, 0.3, 0.12], [0, 0.98, 0], CR, undefined, undefined, 6),
          cone(0.26, 0.42, [0, 0.32, 0], RED, 2.4, [PI, 0, 0], 6),
          cyl([0.05, 0.05, 0.55], [0.36, 2.25, -0.32], DK, undefined, undefined, 4),
          flat([0.08, 0.08, 0.08], [0.36, 2.54, -0.32], RED, 3),
        ],
        robot: { p: [0, 0, 0] },
        ch: 'torso',
        upper: true,
      },
      { name: 'head', prims: anvilHead(0.6, RED), robot: { p: [0, 2.05, 0.08] }, ch: 'head', upper: true },
      arm(1, 0.78, 0.9, 1.65, 0.68, claws(1, -0.98, RED)),
      arm(-1, 0.78, 0.9, 1.65, 0.68, claws(-1, -0.98, RED)),
    ],
  };
}

// ------------------------------------------------------------------------------- Sniper
/** Tall, thin marksman with digitigrade legs, a single long-lens eye and an arm-mounted rail rifle. */
export function sniperModel(): ModelDef {
  return {
    height: 3.2,
    segs: [
      leg(1, 0.62, 1.6, RED, { claw: true, knee: true }),
      leg(-1, 0.62, 1.6, RED, { claw: true, knee: true }),
      {
        name: 'torso',
        prims: [
          box([0.6, 0.3, 0.46], [0, 0.1, 0], DK),
          wedge([0.86, 0.9, 0.6], [0, 0.72, 0], GM, 0.7),
          wedge([0.6, 0.5, 0.16], [0, 0.72, 0.33], CR, 0.5),
          box([0.5, 0.4, 0.3], [0, 0.8, -0.42], DK),
          cyl([0.04, 0.04, 0.9], [0.18, 1.4, -0.45], ST, undefined, undefined, 4),
          flat([0.06, 0.06, 0.06], [0.18, 1.86, -0.45], RED, 3),
        ],
        robot: { p: [0, 1.6, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [
          box([0.4, 0.34, 0.46], [0, 0.18, 0], GM),
          wedge([0.5, 0.1, 0.5], [0, 0.4, -0.02], CR, 0.4),
          cyl([0.11, 0.13, 0.4], [0, 0.2, 0.36], DK, undefined, [H, 0, 0], 8),
          cyl([0.08, 0.08, 0.05], [0, 0.2, 0.57], RED, 3.4, [H, 0, 0], 8),
        ],
        robot: { p: [0, 2.6, 0.05] },
        ch: 'head',
        upper: true,
      },
      arm(1, 0.55, 0.95, 2.45, 0.52, [box([0.2, 0.2, 0.22], [0.08, -1.0, 0.04], DK)]),
      arm(-1, 0.55, 0.95, 2.45, 0.52, [
        box([0.16, 0.2, 1.4], [-0.06, -0.95, 0.5], DK),
        cyl([0.05, 0.05, 0.9], [-0.06, -0.9, 1.5], ST, undefined, [H, 0, 0], 6),
        box([0.1, 0.16, 0.36], [-0.06, -0.76, 0.5], ST),
        flat([0.04, 0.04, 1.2], [0.03, -0.9, 0.6], RED, 2.6),
      ]),
    ],
  };
}

// ------------------------------------------------------------------------------- Drone (swarm)
/** Fist-sized attack drone: armoured disc, three swept fins, crimson eye. */
export function swarmModel(): ModelDef {
  const fins: Prim[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + PI;
    fins.push(wedge([0.08, 0.12, 0.6], [Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55], CR, 1, 0.1, [0, a, 0]));
  }
  return {
    height: 1,
    segs: [
      {
        name: 'torso',
        prims: [
          cyl([0.46, 0.36, 0.26], [0, 0, 0], GM, undefined, undefined, 6),
          cyl([0.3, 0.42, 0.14], [0, -0.18, 0], DK, undefined, undefined, 6),
          sph(0.2, [0, 0.02, 0.34], DK),
          sph(0.12, [0, 0.03, 0.46], RED, 3.2),
          cone(0.12, 0.2, [0, -0.36, 0], VIO, 2.4, [PI, 0, 0], 6),
          ...fins,
        ],
        robot: { p: [0, 1.0, 0] },
        ch: 'torso',
      },
    ],
  };
}

// ------------------------------------------------------------------------------- Brute
/** Hunched shield-bearer: a slab of front armour (blocks frontal hits) and hammer fists. */
export function bruteModel(): ModelDef {
  const fist = (side: number): Prim[] => [
    box([0.72, 0.62, 0.72], [side * 0.1, -1.45, 0.06], DK),
    box([0.78, 0.16, 0.78], [side * 0.1, -1.18, 0.06], CR),
    flat([0.5, 0.06, 0.06], [side * 0.1, -1.45, 0.43], AMB, 2.4),
  ];
  return {
    height: 3.8,
    segs: [
      leg(1, 1.2, 1.3, AMB, { knee: true }),
      leg(-1, 1.2, 1.3, AMB, { knee: true }),
      {
        name: 'torso',
        prims: [
          box([1.1, 0.4, 0.8], [0, 0.12, 0], DK),
          box([1.8, 1.25, 1.2], [0, 0.95, -0.05], GM),
          box([2.0, 1.3, 0.22], [0, 0.95, 0.66], CR),
          box([1.6, 0.2, 0.26], [0, 1.4, 0.7], ST),
          flat([1.2, 0.06, 0.06], [0, 0.65, 0.79], AMB, 2.4),
          cone(0.1, 0.32, [0.7, 0.95, 0.8], ST, undefined, [H, 0, 0], 4),
          cone(0.1, 0.32, [-0.7, 0.95, 0.8], ST, undefined, [H, 0, 0], 4),
          box([1.4, 0.5, 0.5], [0, 1.5, -0.62], DK),
          cyl([0.12, 0.14, 0.5], [0.45, 1.85, -0.6], ST, undefined, undefined, 6),
          cyl([0.12, 0.14, 0.5], [-0.45, 1.85, -0.6], ST, undefined, undefined, 6),
        ],
        robot: { p: [0, 1.3, 0], r: [0.22, 0, 0] },
        upper: true,
      },
      { name: 'head', prims: anvilHead(0.62, AMB, 0.3), robot: { p: [0, 2.72, 0.42] }, ch: 'head', upper: true },
      arm(1, 1.25, 1.3, 2.75, 1.12, fist(1)),
      arm(-1, 1.25, 1.3, 2.75, 1.12, fist(-1)),
    ],
  };
}

// ------------------------------------------------------------------------------- Siege Walker (bomber)
/** Squat two-legged artillery walker with a back-mounted mortar battery. */
export function bomberModel(): ModelDef {
  return {
    height: 2.8,
    segs: [
      leg(1, 1.0, 1.0, AMB, { claw: true }),
      leg(-1, 1.0, 1.0, AMB, { claw: true }),
      {
        name: 'torso',
        prims: [
          box([1.6, 0.9, 1.4], [0, 0.4, 0], GM),
          wedge([1.3, 0.5, 0.3], [0, 0.3, 0.8], CR, 0.6),
          flat([0.8, 0.08, 0.06], [0, 0.42, 0.96], AMB, 2.6),
          box([1.7, 0.18, 1.5], [0, 0.92, 0], ST),
          cyl([0.24, 0.28, 0.9], [0.36, 1.35, -0.25], DK, undefined, [-0.5, 0, 0], 8),
          cyl([0.24, 0.28, 0.9], [-0.36, 1.35, -0.25], DK, undefined, [-0.5, 0, 0], 8),
          cyl([0.17, 0.17, 0.06], [0.36, 1.73, -0.05], AMB, 2.8, [-0.5, 0, 0], 8),
          cyl([0.17, 0.17, 0.06], [-0.36, 1.73, -0.05], AMB, 2.8, [-0.5, 0, 0], 8),
          box([1.2, 0.3, 0.6], [0, 1.02, -0.4], CR),
          box([0.3, 0.6, 0.3], [0.75, 0.4, -0.75], DK),
          box([0.3, 0.6, 0.3], [-0.75, 0.4, -0.75], DK),
        ],
        robot: { p: [0, 1.0, 0] },
        upper: true,
      },
      { name: 'head', prims: anvilHead(0.55, AMB), robot: { p: [0, 1.45, 0.6] }, ch: 'head', upper: true },
      arm(1, 0.7, 0.6, 1.6, 0.95, [box([0.24, 0.22, 0.5], [0.1, -0.6, 0.2], DK)], GM, false),
      arm(-1, 0.7, 0.6, 1.6, 0.95, [box([0.24, 0.22, 0.5], [-0.1, -0.6, 0.2], DK)], GM, false),
    ],
  };
}

// ------------------------------------------------------------------------------- Shadow Stalker
/** Lean ambusher with digitigrade legs, scythe blades and a crest of violet spines. Cloaks at range. */
export function stalkerModel(): ModelDef {
  const blade = (side: number): Prim[] => [
    box([0.2, 0.24, 0.24], [side * 0.08, -1.0, 0.04], DK),
    wedge([0.05, 0.22, 1.25], [side * 0.08, -1.0, 0.68], ST, 1, 0.08, [0.35, 0, 0]),
    flat([0.03, 0.04, 1.1], [side * 0.08, -0.93, 0.66], VIO, 2.6, [0.35, 0, 0]),
  ];
  const spines: Prim[] = [];
  for (let i = 0; i < 4; i++) spines.push(cone(0.06, 0.5 - i * 0.06, [0, 0.95 - i * 0.18, -0.36 - i * 0.04], VIO, 1.8, [-0.9, 0, 0], 3));
  return {
    height: 3,
    segs: [
      leg(1, 0.62, 1.45, VIO, { claw: true, knee: true, col: DK }),
      leg(-1, 0.62, 1.45, VIO, { claw: true, knee: true, col: DK }),
      {
        name: 'torso',
        prims: [
          box([0.5, 0.3, 0.4], [0, 0.1, 0], DK),
          wedge([0.95, 0.85, 0.55], [0, 0.65, 0], GM, 0.55),
          wedge([0.7, 0.45, 0.14], [0, 0.72, 0.3], 0x2a1838, 0.4),
          flat([0.05, 0.4, 0.05], [0, 0.7, 0.38], VIO, 2.4),
          ...spines,
        ],
        robot: { p: [0, 1.45, 0], r: [0.3, 0, 0] },
        upper: true,
      },
      {
        name: 'head',
        prims: [
          wedge([0.36, 0.26, 0.6], [0, 0.14, 0.12], DK, 0.4, 0.12),
          flat([0.3, 0.04, 0.05], [0, 0.16, 0.42], VIO, 3),
          cone(0.06, 0.42, [0.14, 0.32, -0.1], GM, undefined, [-1.2, 0, 0], 3),
          cone(0.06, 0.42, [-0.14, 0.32, -0.1], GM, undefined, [-1.2, 0, 0], 3),
        ],
        robot: { p: [0, 2.4, 0.42] },
        ch: 'head',
        upper: true,
      },
      arm(1, 0.6, 1.0, 2.25, 0.55, blade(1), DK, false),
      arm(-1, 0.6, 1.0, 2.25, 0.55, blade(-1), DK, false),
    ],
  };
}

// ------------------------------------------------------------------------------- Cryo Warden
/** Floating support unit: a frost-crystal core inside a spinning ring; shields and chills its allies. */
export function wardenModel(): ModelDef {
  const shards: Prim[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    shards.push(cone(0.1, 0.5, [Math.sin(a) * 1.15, 0, Math.cos(a) * 1.15], ICE, 1.6, [0, 0, Math.sin(a) > 0 ? -H : H], 4));
  }
  return {
    height: 3.4,
    segs: [
      {
        name: 'core',
        prims: [
          cone(0.55, 0.9, [0, 1.75, 0], GM, undefined, [PI, 0, 0], 6),
          cone(0.55, 0.7, [0, 2.55, 0], GM, undefined, undefined, 6),
          sph(0.42, [0, 2.2, 0], ICE, 2.8, 1),
          box([1.3, 0.16, 0.3], [0, 2.2, 0], CR),
          box([0.3, 0.16, 1.3], [0, 2.2, 0], CR),
          cone(0.2, 0.5, [0, 1.05, 0], ICE, 2.4, [PI, 0, 0], 6),
          wedge([0.6, 0.24, 0.5], [0, 3.0, 0], DK, 0.4),
          flat([0.36, 0.06, 0.05], [0, 2.95, 0.24], RED, 3),
        ],
        robot: { p: [0, 0, 0] },
        ch: 'torso',
      },
      {
        name: 'ring',
        prims: [cyl([1.2, 1.2, 0.1], [0, 0, 0], ST, undefined, undefined, 12), cyl([1.0, 1.0, 0.12], [0, 0, 0], DK, undefined, undefined, 12), ...shards],
        robot: { p: [0, 2.2, 0] },
        ch: 'head',
      },
    ],
  };
}

// ------------------------------------------------------------------------------- Magma Titan
/** Slow furnace giant: cracked basalt armour over molten seams; fires a sweeping magma beam from its chest. */
export function juggernautModel(): ModelDef {
  const BAS = 0x2a2422;
  const fist = (side: number): Prim[] => [
    box([0.85, 0.7, 0.85], [side * 0.12, -1.55, 0.05], BAS),
    flat([0.9, 0.06, 0.9], [side * 0.12, -1.3, 0.05], LAVA, 2.2),
    cone(0.1, 0.3, [side * 0.12, -1.95, 0.05], ST, undefined, [PI, 0, 0], 4),
  ];
  return {
    height: 4.5,
    segs: [
      leg(1, 1.45, 1.6, LAVA, { col: BAS, knee: true }),
      leg(-1, 1.45, 1.6, LAVA, { col: BAS, knee: true }),
      {
        name: 'torso',
        prims: [
          box([1.4, 0.5, 1.0], [0, 0.15, 0], DK),
          box([2.4, 1.5, 1.6], [0, 1.15, 0], BAS),
          flat([2.42, 0.06, 1.62], [0, 0.75, 0], LAVA, 2.2),
          flat([0.06, 1.2, 1.62], [0.5, 1.2, 0], LAVA, 2),
          flat([0.06, 1.2, 1.62], [-0.5, 1.2, 0], LAVA, 2),
          cyl([0.42, 0.42, 0.2], [0, 1.2, 0.82], DK, undefined, [H, 0, 0], 8),
          cyl([0.3, 0.3, 0.22], [0, 1.2, 0.86], LAVA, 3.2, [H, 0, 0], 8),
          box([2.7, 0.4, 1.7], [0, 2.02, 0], CR),
          cyl([0.22, 0.28, 1.0], [0.7, 2.4, -0.55], DK, undefined, undefined, 6),
          cyl([0.22, 0.28, 1.0], [-0.7, 2.4, -0.55], DK, undefined, undefined, 6),
          flat([0.2, 0.06, 0.2], [0.7, 2.92, -0.55], LAVA, 3),
          flat([0.2, 0.06, 0.2], [-0.7, 2.92, -0.55], LAVA, 3),
        ],
        robot: { p: [0, 1.6, 0] },
        upper: true,
      },
      { name: 'head', prims: anvilHead(0.75, LAVA, 0.4, BAS), robot: { p: [0, 3.82, 0.25] }, ch: 'head', upper: true },
      arm(1, 1.4, 1.5, 3.45, 1.5, fist(1), BAS),
      arm(-1, 1.4, 1.5, 3.45, 1.5, fist(-1), BAS),
    ],
  };
}

// ------------------------------------------------------------------------------- Jet Raider
/** Fast strike jet: forward-swept crimson wings, twin engines, chin cannons. Strafes from the air. */
export function raiderModel(): ModelDef {
  return {
    height: 1.4,
    segs: [
      {
        name: 'torso',
        prims: [
          wedge([0.7, 0.45, 2.4], [0, 0, 0], GM, 0.55, 0.15),
          cone(0.26, 0.9, [0, -0.02, 1.6], DK, undefined, [H, 0, 0], 6),
          flat([0.36, 0.12, 0.7], [0, 0.22, 0.55], RED, 2.6),
          wedge([1.6, 0.08, 0.9], [0.95, 0, -0.1], CR, 0.45, 0.3, [0, -0.25, 0]),
          wedge([1.6, 0.08, 0.9], [-0.95, 0, -0.1], CR, 0.45, 0.3, [0, 0.25, 0]),
          flat([0.06, 0.04, 0.7], [1.7, 0.03, 0.1], RED, 2.4, [0, -0.25, 0]),
          flat([0.06, 0.04, 0.7], [-1.7, 0.03, 0.1], RED, 2.4, [0, 0.25, 0]),
          cyl([0.18, 0.2, 0.9], [0.3, -0.05, -1.0], DK, undefined, [H, 0, 0], 8),
          cyl([0.18, 0.2, 0.9], [-0.3, -0.05, -1.0], DK, undefined, [H, 0, 0], 8),
          cyl([0.13, 0.13, 0.06], [0.3, -0.05, -1.47], AMB, 3, [H, 0, 0], 8),
          cyl([0.13, 0.13, 0.06], [-0.3, -0.05, -1.47], AMB, 3, [H, 0, 0], 8),
          wedge([0.06, 0.6, 0.6], [0.45, 0.35, -1.0], CR, 0.3, -0.2, [0, 0, -0.35]),
          wedge([0.06, 0.6, 0.6], [-0.45, 0.35, -1.0], CR, 0.3, -0.2, [0, 0, 0.35]),
          cyl([0.05, 0.05, 0.7], [0.18, -0.25, 1.1], ST, undefined, [H, 0, 0], 4),
          cyl([0.05, 0.05, 0.7], [-0.18, -0.25, 1.1], ST, undefined, [H, 0, 0], 4),
        ],
        robot: { p: [0, 0.7, 0] },
        ch: 'torso',
      },
    ],
  };
}
