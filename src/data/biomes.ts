export type BiomeId = 'city' | 'desert' | 'ice' | 'volcanic' | 'space';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  groundA: number;
  groundB: number;
  hemiSky: number;
  hemiGround: number;
  sun: number;
  sunIntensity: number;
  /** Tall blocking structures. */
  blockColors: number[];
  /** Round obstacles (rocks, tanks, pylons). */
  pillarColors: number[];
  /** Glowing decoration colour (windows, crystals, lava, lights). */
  accent: number;
  blockDensity: number;
  pillarDensity: number;
  blockHeight: [number, number];
  hazard: 'lava' | null;
  gravity: number;
  ambient: 'ash' | 'snow' | 'dust' | 'embers' | 'stars';
}

export const BIOMES: Record<BiomeId, BiomeDef> = {
  city: {
    id: 'city',
    name: 'City Ruins',
    sky: 0x5a6b80,
    fog: 0x5a6b80,
    fogNear: 40,
    fogFar: 190,
    groundA: 0x3b3f46,
    groundB: 0x4a4f57,
    hemiSky: 0xaebfd6,
    hemiGround: 0x3a3530,
    sun: 0xffe2c0,
    sunIntensity: 2.4,
    blockColors: [0x6b6f78, 0x7c7468, 0x585d66, 0x8a8f99],
    pillarColors: [0x4d525a, 0x6a5a4a],
    accent: 0xffc46b,
    blockDensity: 1,
    pillarDensity: 0.6,
    blockHeight: [5, 22],
    hazard: null,
    gravity: 1,
    ambient: 'ash',
  },
  desert: {
    id: 'desert',
    name: 'Desert Canyon',
    sky: 0xe7b98a,
    fog: 0xe0ae7c,
    fogNear: 50,
    fogFar: 220,
    groundA: 0xc28a52,
    groundB: 0xd49d63,
    hemiSky: 0xffe0b8,
    hemiGround: 0x8a5a33,
    sun: 0xfff0d0,
    sunIntensity: 3,
    blockColors: [0xa8663a, 0xb97848, 0x9a5a32],
    pillarColors: [0x9a5d36, 0xb57a4a, 0x8a4f2c],
    accent: 0xff9a3a,
    blockDensity: 0.6,
    pillarDensity: 1.3,
    blockHeight: [6, 26],
    hazard: null,
    gravity: 1,
    ambient: 'dust',
  },
  ice: {
    id: 'ice',
    name: 'Ice Base',
    sky: 0xa8c8e8,
    fog: 0xc0d8f0,
    fogNear: 35,
    fogFar: 170,
    groundA: 0xd8e6f2,
    groundB: 0xc4d6e8,
    hemiSky: 0xe0f0ff,
    hemiGround: 0x7090b0,
    sun: 0xf0f8ff,
    sunIntensity: 2.2,
    blockColors: [0x8fb4d6, 0x6d8fb0, 0xa6c8e6, 0x5d6f86],
    pillarColors: [0x9ad0f0, 0x7ab8e0],
    accent: 0x66e0ff,
    blockDensity: 0.8,
    pillarDensity: 1,
    blockHeight: [4, 16],
    hazard: null,
    gravity: 1,
    ambient: 'snow',
  },
  volcanic: {
    id: 'volcanic',
    name: 'Volcanic Forge',
    sky: 0x2a1410,
    fog: 0x3a1a12,
    fogNear: 30,
    fogFar: 160,
    groundA: 0x2a2220,
    groundB: 0x3a2c26,
    hemiSky: 0xffa070,
    hemiGround: 0x40201a,
    sun: 0xffa060,
    sunIntensity: 2.4,
    blockColors: [0x3a302c, 0x4a3a32, 0x2c2420],
    pillarColors: [0x30241f, 0x4a2e22],
    accent: 0xff5a1a,
    blockDensity: 0.7,
    pillarDensity: 1,
    blockHeight: [5, 20],
    hazard: 'lava',
    gravity: 1,
    ambient: 'embers',
  },
  space: {
    id: 'space',
    name: 'Space Station',
    sky: 0x05060f,
    fog: 0x0a0c1c,
    fogNear: 45,
    fogFar: 200,
    groundA: 0x2a2f3c,
    groundB: 0x343a48,
    hemiSky: 0x8090ff,
    hemiGround: 0x101020,
    sun: 0xc8d4ff,
    sunIntensity: 2.2,
    blockColors: [0x4a5266, 0x5a6378, 0x3a4152],
    pillarColors: [0x6a7488, 0x48506a],
    accent: 0x7a6bff,
    blockDensity: 0.9,
    pillarDensity: 0.7,
    blockHeight: [4, 14],
    hazard: null,
    gravity: 0.7,
    ambient: 'stars',
  },
};

export const BIOME_ORDER: BiomeId[] = ['city', 'desert', 'ice', 'volcanic', 'space'];
