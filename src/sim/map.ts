import type { PathSample, RuneSlotDef, TerrainBonus, TerrainType, Vec2 } from './types';

export const MAP_NAME = '青崖山径';
export const LEAK_DANGER_RATIO = 0.78;

export const PATH_WAYPOINTS: readonly Vec2[] = [
  { x: 80, y: 145 },
  { x: 860, y: 145 },
  { x: 935, y: 190 },
  { x: 935, y: 290 },
  { x: 860, y: 335 },
  { x: 240, y: 335 },
  { x: 165, y: 380 },
  { x: 165, y: 480 },
  { x: 240, y: 525 },
  { x: 995, y: 525 },
];

interface PathSegment {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly length: number;
  readonly startDist: number;
  readonly endDist: number;
  readonly angle: number;
}

const PATH_SEGMENTS: readonly PathSegment[] = (() => {
  const segments: PathSegment[] = [];
  let acc = 0;
  for (let i = 0; i < PATH_WAYPOINTS.length - 1; i++) {
    const from = PATH_WAYPOINTS[i]!;
    const to = PATH_WAYPOINTS[i + 1]!;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    segments.push({
      from,
      to,
      length,
      startDist: acc,
      endDist: acc + length,
      angle,
    });
    acc += length;
  }
  return segments;
})();

export const PATH_TOTAL_LENGTH: number =
  PATH_SEGMENTS.length > 0 ? PATH_SEGMENTS[PATH_SEGMENTS.length - 1]!.endDist : 0;

export function samplePathInto(
  progress: number,
  out: { x: number; y: number; angle: number },
): void {
  if (Number.isNaN(progress)) {
    throw new RangeError('Path progress must not be NaN');
  }
  const first = PATH_SEGMENTS[0]!;
  if (progress <= 0) {
    out.x = first.from.x;
    out.y = first.from.y;
    out.angle = first.angle;
    return;
  }
  const last = PATH_SEGMENTS[PATH_SEGMENTS.length - 1]!;
  if (progress >= PATH_TOTAL_LENGTH) {
    out.x = last.to.x;
    out.y = last.to.y;
    out.angle = last.angle;
    return;
  }
  for (let i = 0; i < PATH_SEGMENTS.length; i++) {
    const seg = PATH_SEGMENTS[i]!;
    if (progress <= seg.endDist) {
      const t = seg.length > 0 ? (progress - seg.startDist) / seg.length : 0;
      out.x = seg.from.x + (seg.to.x - seg.from.x) * t;
      out.y = seg.from.y + (seg.to.y - seg.from.y) * t;
      out.angle = seg.angle;
      return;
    }
  }
  out.x = last.to.x;
  out.y = last.to.y;
  out.angle = last.angle;
}

export function samplePath(progress: number): PathSample {
  const out = { x: 0, y: 0, angle: 0 };
  samplePathInto(progress, out);
  return out;
}

export const RUNE_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 290, y: 238, terrain: 'highland', label: '高台' },
  { index: 1, hotkey: 2, x: 555, y: 238, terrain: 'choke', label: '隘口' },
  { index: 2, hotkey: 3, x: 805, y: 238, terrain: 'spring', label: '泉眼' },
  { index: 3, hotkey: 4, x: 995, y: 240, terrain: 'highland', label: '高台' },
  { index: 4, hotkey: 5, x: 285, y: 430, terrain: 'choke', label: '隘口' },
  { index: 5, hotkey: 6, x: 555, y: 430, terrain: 'spring', label: '泉眼' },
  { index: 6, hotkey: 7, x: 815, y: 430, terrain: 'highland', label: '高台' },
  { index: 7, hotkey: 8, x: 955, y: 430, terrain: 'choke', label: '隘口' },
];

const TERRAIN_BONUSES: Readonly<Record<TerrainType, TerrainBonus>> = {
  highland: {
    rangeMult: 1.25,
    aoeDamageMult: 1.0,
    energyRateMult: 1.0,
    label: '高台',
    desc: '射程 +25%',
  },
  choke: {
    rangeMult: 1.0,
    aoeDamageMult: 1.25,
    energyRateMult: 1.0,
    label: '隘口',
    desc: '范围伤害 +25%',
  },
  spring: {
    rangeMult: 1.0,
    aoeDamageMult: 1.0,
    energyRateMult: 1.3,
    label: '泉眼',
    desc: '回能 +30%',
  },
};

export function getTerrainBonus(terrain: TerrainType): TerrainBonus {
  return TERRAIN_BONUSES[terrain];
}
