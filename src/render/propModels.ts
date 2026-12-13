import { box, cone, cyl, sph, type ModelDef } from './ModelKit';

/** Mission objects built from primitives (all original designs). */
const H = Math.PI / 2;

export function generatorModel(): ModelDef {
  return {
    height: 5,
    segs: [
      {
        name: 'base',
        prims: [
          cyl([2.2, 2.6, 0.8], [0, 0.4, 0], 0x2c2f37, undefined, undefined, 8),
          cyl([1.0, 1.4, 3.6], [0, 2.6, 0], 0x3a3d45, undefined, undefined, 8),
          ...[0, 1, 2].map((i) => box([0.3, 3.2, 1.2], [Math.cos((i / 3) * Math.PI * 2) * 1.4, 2.2, Math.sin((i / 3) * Math.PI * 2) * 1.4], 0x8e1426, undefined, [0, -(i / 3) * Math.PI * 2, 0])),
          cyl([1.6, 1.6, 0.2], [0, 0.9, 0], 0xff2a3a, 1.8, undefined, 8),
        ],
        robot: { p: [0, 0, 0] },
      },
      {
        name: 'core',
        prims: [sph(0.9, [0, 0, 0], 0xff3a50, 2.6, 0), ...[0, 1, 2, 3].map((i) => box([0.2, 0.2, 2.6], [0, 0, 0], 0xff8a30, 2, [0, (i * Math.PI) / 4, 0]))],
        robot: { p: [0, 5.2, 0] },
        ch: 'head',
      },
    ],
  };
}

export function cageModel(): ModelDef {
  return {
    height: 4,
    segs: [
      {
        name: 'cage',
        prims: [
          cyl([2, 2, 0.3], [0, 0.15, 0], 0x2c2f37, undefined, undefined, 8),
          cyl([2, 2, 0.3], [0, 3.9, 0], 0x2c2f37, undefined, undefined, 8),
          ...[0, 1, 2, 3, 4, 5].map((i) => box([0.12, 3.6, 0.12], [Math.cos((i / 6) * Math.PI * 2) * 1.8, 2, Math.sin((i / 6) * Math.PI * 2) * 1.8], 0xff3050, 2)),
        ],
        robot: { p: [0, 0, 0] },
      },
    ],
  };
}

/** Small Vanguard ally (rescue target, convoy crew). */
export function allyModel(): ModelDef {
  const B = 0x2f6fe0, W = 0xdfe6ef, D = 0x23262e, G = 0x55e6ff;
  return {
    height: 2.2,
    segs: [
      { name: 'legL', prims: [box([0.3, 0.9, 0.35], [0, -0.45, 0], D), box([0.35, 0.12, 0.5], [0, -0.9, 0.08], B)], robot: { p: [0.22, 0.95, 0] }, ch: 'legL' },
      { name: 'legR', prims: [box([0.3, 0.9, 0.35], [0, -0.45, 0], D), box([0.35, 0.12, 0.5], [0, -0.9, 0.08], B)], robot: { p: [-0.22, 0.95, 0] }, ch: 'legR' },
      {
        name: 'torso',
        prims: [box([0.8, 0.7, 0.5], [0, 0.35, 0], W), box([0.5, 0.2, 0.06], [0, 0.4, 0.26], G, 2), box([0.4, 0.35, 0.4], [0, 0.95, 0], B), box([0.3, 0.07, 0.05], [0, 1.0, 0.21], G, 2.5)],
        robot: { p: [0, 0.95, 0] },
        upper: true,
      },
      { name: 'armL', prims: [box([0.22, 0.75, 0.25], [0.05, -0.35, 0], B)], robot: { p: [0.5, 1.55, 0] }, ch: 'armL', upper: true },
      { name: 'armR', prims: [box([0.22, 0.75, 0.25], [-0.05, -0.35, 0], B)], robot: { p: [-0.5, 1.55, 0] }, ch: 'armR', upper: true },
    ],
  };
}

export function beaconModel(): ModelDef {
  return {
    height: 7,
    segs: [
      {
        name: 'base',
        prims: [
          cyl([3, 3.4, 1], [0, 0.5, 0], 0x3a4152, undefined, undefined, 8),
          cyl([0.8, 1.2, 5], [0, 3.5, 0], 0xcfd6df, undefined, undefined, 8),
          ...[0, 1, 2, 3].map((i) => box([0.25, 4.5, 0.25], [Math.cos((i / 4) * Math.PI * 2) * 1.6, 3, Math.sin((i / 4) * Math.PI * 2) * 1.6], 0x2f6fe0)),
          cyl([2.6, 2.6, 0.15], [0, 1.05, 0], 0x55e6ff, 1.8, undefined, 12),
        ],
        robot: { p: [0, 0, 0] },
      },
      {
        name: 'crystal',
        prims: [cone(0.9, 1.6, [0, 0.8, 0], 0x55e6ff, 2.4, undefined, 6), cone(0.9, 1.6, [0, -0.8, 0], 0x55e6ff, 2.4, [Math.PI, 0, 0], 6)],
        robot: { p: [0, 7.6, 0] },
        ch: 'head',
      },
    ],
  };
}

export function convoyModel(): ModelDef {
  const W = 0xdfe6ef, B = 0x2f6fe0, D = 0x23262e, G = 0x55e6ff;
  const wheel = (x: number, z: number) => ({
    name: 'wheel',
    prims: [cyl([0.6, 0.6, 0.5], [0, 0, 0], D, undefined, [0, 0, H], 10), cyl([0.25, 0.25, 0.55], [0, 0, 0], G, 1.6, [0, 0, H], 6)],
    robot: { p: [x, 0.6, z] as [number, number, number] },
    wheel: true,
  });
  return {
    height: 3.6,
    segs: [
      {
        name: 'body',
        prims: [
          box([2.8, 1.0, 7], [0, 1.1, 0], D),
          box([2.6, 1.9, 1.8], [0, 2.4, 2.4], W),
          box([2.2, 0.6, 0.06], [0, 2.7, 3.32], 0x9fd8ff, 1.4),
          box([2.8, 2.4, 4.4], [0, 2.8, -1.1], B),
          box([2.9, 0.25, 4.0], [0, 3.4, -1.1], G, 1.8),
          box([0.5, 0.25, 0.1], [0.9, 1.6, 3.5], 0xffeeaa, 2.5),
          box([0.5, 0.25, 0.1], [-0.9, 1.6, 3.5], 0xffeeaa, 2.5),
          cyl([0.1, 0.1, 1.2], [1.0, 4.2, -2.6], W),
        ],
        robot: { p: [0, 0, 0] },
      },
      wheel(1.45, 2.4),
      wheel(-1.45, 2.4),
      wheel(1.45, -0.6),
      wheel(-1.45, -0.6),
      wheel(1.45, -2.6),
      wheel(-1.45, -2.6),
    ],
  };
}
