import type {
  MapId,
  MapLeylineDef,
  PathSample,
  RuneSlotDef,
  TerrainBonus,
  TerrainType,
  Vec2,
  WeeklyMutatorId,
} from './types';

export const DEFAULT_MAP_ID: MapId = 'qingya_trail';
export const LEAK_DANGER_RATIO = 0.78;

export interface MapTerraceRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface MapDef {
  readonly id: MapId;
  readonly name: string;
  readonly tagline: string;
  readonly ascensionLeyline: MapLeylineDef;
  readonly waypoints: readonly Vec2[];
  readonly totalLength: number;
  readonly slots: readonly RuneSlotDef[];
  readonly terraceRects: readonly MapTerraceRect[];
  readonly sealPos: Vec2;
}

interface PathSegment {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly length: number;
  readonly startDist: number;
  readonly endDist: number;
  readonly angle: number;
}

function buildSegments(waypoints: readonly Vec2[]): {
  readonly segments: readonly PathSegment[];
  readonly totalLength: number;
} {
  const segments: PathSegment[] = [];
  let acc = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const from = waypoints[i]!;
    const to = waypoints[i + 1]!;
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
  return {
    segments,
    totalLength: segments.length > 0 ? segments[segments.length - 1]!.endDist : 0,
  };
}

const QINGYA_WAYPOINTS: readonly Vec2[] = [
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

const QINGYA_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 290, y: 238, terrain: 'highland', label: '高台' },
  { index: 1, hotkey: 2, x: 555, y: 238, terrain: 'choke', label: '隘口' },
  { index: 2, hotkey: 3, x: 805, y: 238, terrain: 'spring', label: '泉眼' },
  { index: 3, hotkey: 4, x: 995, y: 240, terrain: 'highland', label: '高台' },
  { index: 4, hotkey: 5, x: 285, y: 430, terrain: 'choke', label: '隘口' },
  { index: 5, hotkey: 6, x: 555, y: 430, terrain: 'spring', label: '泉眼' },
  { index: 6, hotkey: 7, x: 815, y: 430, terrain: 'highland', label: '高台' },
  { index: 7, hotkey: 8, x: 955, y: 430, terrain: 'choke', label: '隘口' },
];

const YOUJIAN_WAYPOINTS: readonly Vec2[] = [
  { x: 85, y: 135 },
  { x: 85, y: 490 },
  { x: 120, y: 525 },
  { x: 260, y: 525 },
  { x: 295, y: 490 },
  { x: 295, y: 165 },
  { x: 330, y: 130 },
  { x: 465, y: 130 },
  { x: 500, y: 165 },
  { x: 500, y: 490 },
  { x: 535, y: 525 },
  { x: 670, y: 525 },
  { x: 705, y: 490 },
  { x: 705, y: 165 },
  { x: 740, y: 130 },
  { x: 875, y: 130 },
  { x: 910, y: 165 },
  { x: 910, y: 495 },
  { x: 940, y: 525 },
  { x: 995, y: 525 },
];

const YOUJIAN_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 190, y: 245, terrain: 'spring', label: '泉眼' },
  { index: 1, hotkey: 2, x: 190, y: 425, terrain: 'choke', label: '隘口' },
  { index: 2, hotkey: 3, x: 398, y: 235, terrain: 'choke', label: '隘口' },
  { index: 3, hotkey: 4, x: 398, y: 415, terrain: 'highland', label: '高台' },
  { index: 4, hotkey: 5, x: 602, y: 245, terrain: 'spring', label: '泉眼' },
  { index: 5, hotkey: 6, x: 602, y: 425, terrain: 'choke', label: '隘口' },
  { index: 6, hotkey: 7, x: 808, y: 235, terrain: 'spring', label: '泉眼' },
  { index: 7, hotkey: 8, x: 808, y: 425, terrain: 'highland', label: '高台' },
];

const STAR_SUMMIT_WAYPOINTS: readonly Vec2[] = [
  { x: 85, y: 495 },
  { x: 85, y: 165 },
  { x: 115, y: 135 },
  { x: 305, y: 135 },
  { x: 335, y: 165 },
  { x: 335, y: 485 },
  { x: 365, y: 515 },
  { x: 555, y: 515 },
  { x: 585, y: 485 },
  { x: 585, y: 165 },
  { x: 615, y: 135 },
  { x: 910, y: 135 },
  { x: 940, y: 165 },
  { x: 940, y: 295 },
  { x: 910, y: 325 },
  { x: 805, y: 325 },
  { x: 775, y: 355 },
  { x: 775, y: 485 },
  { x: 805, y: 515 },
  { x: 995, y: 515 },
];

const STAR_SUMMIT_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 210, y: 415, terrain: 'highland', label: '高台' },
  { index: 1, hotkey: 2, x: 210, y: 235, terrain: 'spring', label: '泉眼' },
  { index: 2, hotkey: 3, x: 460, y: 235, terrain: 'highland', label: '高台' },
  { index: 3, hotkey: 4, x: 460, y: 415, terrain: 'choke', label: '隘口' },
  { index: 4, hotkey: 5, x: 700, y: 230, terrain: 'choke', label: '隘口' },
  { index: 5, hotkey: 6, x: 830, y: 230, terrain: 'highland', label: '高台' },
  { index: 6, hotkey: 7, x: 680, y: 420, terrain: 'spring', label: '泉眼' },
  { index: 7, hotkey: 8, x: 880, y: 420, terrain: 'highland', label: '高台' },
];

// Map 4 (太极墨涡): Clockwise inward spiral from top-right -> outer rim -> inner central Taiji gate
// 2 highland / 4 choke / 2 spring (first 4-choke AoE-dominant double-lane crossfire map)
const INK_SPIRAL_WAYPOINTS: readonly Vec2[] = [
  { x: 940, y: 130 },
  { x: 940, y: 490 },
  { x: 910, y: 520 },
  { x: 130, y: 520 },
  { x: 100, y: 490 },
  { x: 100, y: 160 },
  { x: 130, y: 130 },
  { x: 720, y: 130 },
  { x: 750, y: 160 },
  { x: 750, y: 295 },
  { x: 720, y: 325 },
  { x: 430, y: 325 },
];

const INK_SPIRAL_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 845, y: 228, terrain: 'spring', label: '泉眼' },
  { index: 1, hotkey: 2, x: 845, y: 418, terrain: 'choke', label: '隘口' },
  { index: 2, hotkey: 3, x: 655, y: 423, terrain: 'choke', label: '隘口' },
  { index: 3, hotkey: 4, x: 525, y: 423, terrain: 'choke', label: '隘口' },
  { index: 4, hotkey: 5, x: 215, y: 423, terrain: 'highland', label: '高台' },
  { index: 5, hotkey: 6, x: 215, y: 228, terrain: 'spring', label: '泉眼' },
  { index: 6, hotkey: 7, x: 470, y: 228, terrain: 'highland', label: '高台' },
  { index: 7, hotkey: 8, x: 655, y: 228, terrain: 'choke', label: '隘口' },
];

// Map 5 (镜湖双渡): Orthogonal Figure-8 ("∞") twin-loop stone bridge crossing at (530, 328)
// 2 highland / 2 choke / 4 spring (first 4-spring map, with 4 West<->East mirrored cross-bank slot pairs)
export const MIRROR_CROSSING_BRIDGE_CENTER: Vec2 = { x: 530, y: 328 };

export const MIRROR_CROSSING_PAIRS: readonly (readonly [number, number])[] = [
  [0, 7], // 北岸外侧：高台(1号位) ↔ 泉眼(8号位)
  [1, 6], // 北桥双岸：隘口(2号位) ↔ 泉眼(7号位)
  [2, 5], // 南桥双岸：泉眼(3号位) ↔ 隘口(6号位)
  [3, 4], // 南岸外侧：泉眼(4号位) ↔ 高台(5号位)
];

const MIRROR_CROSSING_WAYPOINTS: readonly Vec2[] = [
  { x: 125, y: 140 },
  { x: 500, y: 140 },
  { x: 530, y: 170 },
  { x: 530, y: 485 },
  { x: 560, y: 515 },
  { x: 875, y: 515 },
  { x: 905, y: 485 },
  { x: 905, y: 170 },
  { x: 875, y: 140 },
  { x: 750, y: 140 },
  { x: 720, y: 170 },
  { x: 720, y: 298 },
  { x: 690, y: 328 },
  { x: 155, y: 328 },
  { x: 125, y: 358 },
  { x: 125, y: 485 },
  { x: 155, y: 515 },
  { x: 305, y: 515 },
];

const MIRROR_CROSSING_SLOTS: readonly RuneSlotDef[] = [
  { index: 0, hotkey: 1, x: 235, y: 234, terrain: 'highland', label: '高台' },
  { index: 1, hotkey: 2, x: 432, y: 234, terrain: 'choke', label: '隘口' },
  { index: 2, hotkey: 3, x: 432, y: 422, terrain: 'spring', label: '泉眼' },
  { index: 3, hotkey: 4, x: 235, y: 422, terrain: 'spring', label: '泉眼' },
  { index: 4, hotkey: 5, x: 810, y: 422, terrain: 'highland', label: '高台' },
  { index: 5, hotkey: 6, x: 628, y: 422, terrain: 'choke', label: '隘口' },
  { index: 6, hotkey: 7, x: 625, y: 234, terrain: 'spring', label: '泉眼' },
  { index: 7, hotkey: 8, x: 812, y: 234, terrain: 'spring', label: '泉眼' },
];

const QINGYA_BUILT = buildSegments(QINGYA_WAYPOINTS);
const YOUJIAN_BUILT = buildSegments(YOUJIAN_WAYPOINTS);
const STAR_SUMMIT_BUILT = buildSegments(STAR_SUMMIT_WAYPOINTS);
const INK_SPIRAL_BUILT = buildSegments(INK_SPIRAL_WAYPOINTS);
const MIRROR_CROSSING_BUILT = buildSegments(MIRROR_CROSSING_WAYPOINTS);

const MAP_SEGMENTS: Readonly<Record<MapId, readonly PathSegment[]>> = {
  qingya_trail: QINGYA_BUILT.segments,
  youjian_ravine: YOUJIAN_BUILT.segments,
  star_summit: STAR_SUMMIT_BUILT.segments,
  ink_spiral: INK_SPIRAL_BUILT.segments,
  mirror_crossing: MIRROR_CROSSING_BUILT.segments,
};

export const MAP_DEFS: Readonly<Record<MapId, MapDef>> = {
  qingya_trail: {
    id: 'qingya_trail',
    name: '青崖山径',
    tagline: '均衡三折 · 3高台 / 3隘口 / 2泉眼',
    ascensionLeyline: {
      id: 'leyline_tri_balance',
      name: '三才镇岳阵',
      color: 'gold',
      shortTag: '三地形绝机+12%/+1盾(盾上限+2)·持盾+8%(近关+16%) · 无盾近关敌速+12%',
      desc: '飞升层激活：高台/隘口/泉眼均部署非错配英雄激活三才阵——破阵绝机大招 +12% 且额外 +1 阵眼护盾（上限 +2，单次大招仍封顶 +2），持盾期间全队直伤 +8%（近阵眼敌 +16%）；但阵眼无盾时逼近终段的敌军移速 +12%。',
      counterHint: '高/隘/泉三地形齐备并以破阵绝机叠盾稳守，镇岳守关与均衡阵收益最大',
    },
    waypoints: QINGYA_WAYPOINTS,
    totalLength: QINGYA_BUILT.totalLength,
    slots: QINGYA_SLOTS,
    terraceRects: [
      { x: 200, y: 196, w: 680, h: 88 },
      { x: 205, y: 388, w: 800, h: 88 },
    ],
    sealPos: { x: 1044, y: 118 },
  },
  youjian_ravine: {
    id: 'youjian_ravine',
    name: '幽涧回廊',
    tagline: '四岛竖峡 · 2高台 / 3隘口 / 3泉眼',
    ascensionLeyline: {
      id: 'leyline_spring_echo',
      name: '幽泉回潮脉',
      color: 'cyan',
      shortTag: '泉眼回能+24%/控时+15% · 控场/起手+22%伤/+30%碎盾 · 非首领敌速+4%',
      desc: '飞升层激活：泉眼位英雄回能额外 +24% 且大招控场时长 +15%，全队对受减速/冰封或大招起手印记目标伤害 +22% 且直伤破墨盾 +30%；但峡风令非首领敌军移速 +4%。',
      counterHint: '抢占三处泉眼高速循环控场大招，玄霜控杀与绝机连环流派在此大放异彩',
    },
    waypoints: YOUJIAN_WAYPOINTS,
    totalLength: YOUJIAN_BUILT.totalLength,
    slots: YOUJIAN_SLOTS,
    terraceRects: [
      { x: 136, y: 185, w: 108, h: 292 },
      { x: 344, y: 180, w: 108, h: 292 },
      { x: 548, y: 185, w: 108, h: 292 },
      { x: 754, y: 180, w: 108, h: 292 },
    ],
    sealPos: { x: 1030, y: 120 },
  },
  star_summit: {
    id: 'star_summit',
    name: '望星雪岭',
    tagline: '双峰星脊 · 4高台 / 2隘口 / 2泉眼',
    ascensionLeyline: {
      id: 'leyline_highland_pierce',
      name: '孤峰裂甲势',
      color: 'gold',
      shortTag: '高台+28%穿甲/+20%直伤/+12%攻速/+45%碎盾 · 敌甲+4',
      desc: '飞升层激活：高台位英雄额外获 +28% 直伤护甲穿透、+20% 直伤、+12% 攻速与 +45% 破墨盾倍率；但雪岭寒岩令敌军全员护甲 +4。',
      counterHint: '优先抢占四处高台部署利锋/影系远程核，以穿甲碎盾碾碎厚甲雪潮',
    },
    waypoints: STAR_SUMMIT_WAYPOINTS,
    totalLength: STAR_SUMMIT_BUILT.totalLength,
    slots: STAR_SUMMIT_SLOTS,
    terraceRects: [
      { x: 152, y: 188, w: 116, h: 278 },
      { x: 402, y: 188, w: 116, h: 278 },
      { x: 642, y: 186, w: 244, h: 88 },
      { x: 632, y: 374, w: 96, h: 94 },
      { x: 826, y: 374, w: 112, h: 94 },
    ],
    sealPos: { x: 992, y: 205 },
  },
  ink_spiral: {
    id: 'ink_spiral',
    name: '太极墨涡',
    tagline: '向心墨涡 · 2高台 / 4隘口 / 2泉眼',
    ascensionLeyline: {
      id: 'leyline_spiral_vortex',
      name: '墨涡聚势流',
      color: 'vermilion',
      shortTag: '隘口群伤+15%/击退+25%/范围+12% · 非首领血+6%',
      desc: '飞升层激活：隘口位英雄范围溅射与大招伤害再 +15%、大招击退 +25%、大招范围 +12%；但墨涡聚潮令非首领敌军血量 +6%。',
      counterHint: '四处内圈隘口铺满溅射与击退控场核心，借双线交叉火力压制厚血墨潮',
    },
    waypoints: INK_SPIRAL_WAYPOINTS,
    totalLength: INK_SPIRAL_BUILT.totalLength,
    slots: INK_SPIRAL_SLOTS,
    terraceRects: [
      { x: 792, y: 176, w: 106, h: 294 },
      { x: 416, y: 182, w: 288, h: 92 },
      { x: 470, y: 377, w: 236, h: 92 },
      { x: 158, y: 180, w: 114, h: 290 },
    ],
    sealPos: { x: 318, y: 286 },
  },
  mirror_crossing: {
    id: 'mirror_crossing',
    name: '镜湖双渡',
    tagline: '双环映桥 · 2高台 / 2隘口 / 4泉眼',
    ascensionLeyline: {
      id: 'leyline_mirror_tide',
      name: '镜湖双映脉',
      color: 'cyan',
      shortTag: '镜映直伤/大招+18%·暴击+12%·碎盾+30%·绝机对岸+10能 · 敌速+4%',
      desc: '飞升层激活：固有「镜映连结」（1↔8、2↔7、3↔6、4↔5 同羁绊跨岸共享50%地形，破阵绝机为对岸回6能）与「双渡急澜」（敌军过双渡桥加速28%且初过凝14%墨盾）全面升级——镜映搭档直伤与大招 +18%、暴击 +12%、碎盾 +30%、绝机对岸充能升至 +10；但湖风令敌军全员移速 +4%。',
      counterHint: '沿 1↔8 / 2↔7 / 3↔6 / 4↔5 成对布设同系双核激活镜映连结，以碎盾与控场碾压双渡急澜',
    },
    waypoints: MIRROR_CROSSING_WAYPOINTS,
    totalLength: MIRROR_CROSSING_BUILT.totalLength,
    slots: MIRROR_CROSSING_SLOTS,
    terraceRects: [
      { x: 178, y: 186, w: 306, h: 94 },
      { x: 178, y: 374, w: 306, h: 94 },
      { x: 576, y: 186, w: 98, h: 94 },
      { x: 762, y: 186, w: 98, h: 94 },
      { x: 576, y: 374, w: 286, h: 94 },
    ],
    sealPos: { x: 1005, y: 120 },
  },
};

export const ALL_MAP_IDS: readonly MapId[] = [
  'qingya_trail',
  'youjian_ravine',
  'star_summit',
  'ink_spiral',
  'mirror_crossing',
];

export function getMapMirrorPairs(mapId?: MapId): readonly (readonly [number, number])[] {
  return mapId === 'mirror_crossing' ? MIRROR_CROSSING_PAIRS : [];
}

export function getMapMirrorPartnerSlot(mapId: MapId | undefined, slotIndex: number): number | null {
  if (mapId !== 'mirror_crossing') return null;
  for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
    const [a, b] = MIRROR_CROSSING_PAIRS[i]!;
    if (a === slotIndex) return b;
    if (b === slotIndex) return a;
  }
  return null;
}

export function getMapExitGateCenter(mapId?: MapId): Vec2 {
  const def = getMapDef(mapId);
  const wps = def.waypoints;
  const exit = wps[wps.length - 1]!;
  const prev = wps.length >= 2 ? wps[wps.length - 2]! : exit;
  const dx = exit.x - prev.x;
  const dy = exit.y - prev.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) {
    return { x: exit.x + 12, y: exit.y };
  }
  return { x: exit.x + (dx / len) * 12, y: exit.y + (dy / len) * 12 };
}

export function isValidMapId(val: unknown): val is MapId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(MAP_DEFS, val);
}

export function getMapDef(mapId?: MapId): MapDef {
  return isValidMapId(mapId) ? MAP_DEFS[mapId] : MAP_DEFS[DEFAULT_MAP_ID];
}

export function sampleMapPathInto(
  mapId: MapId,
  progress: number,
  out: { x: number; y: number; angle: number },
): void {
  if (Number.isNaN(progress)) {
    throw new RangeError('Path progress must not be NaN');
  }
  const segments = MAP_SEGMENTS[mapId] ?? MAP_SEGMENTS[DEFAULT_MAP_ID];
  const totalLen = (MAP_DEFS[mapId] ?? MAP_DEFS[DEFAULT_MAP_ID]).totalLength;
  const first = segments[0]!;
  if (progress <= 0) {
    out.x = first.from.x;
    out.y = first.from.y;
    out.angle = first.angle;
    return;
  }
  const last = segments[segments.length - 1]!;
  if (progress >= totalLen) {
    out.x = last.to.x;
    out.y = last.to.y;
    out.angle = last.angle;
    return;
  }
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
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

export function sampleMapPath(mapId: MapId, progress: number): PathSample {
  const out = { x: 0, y: 0, angle: 0 };
  sampleMapPathInto(mapId, progress, out);
  return out;
}

// Backward-compatible default Map 1 exports
export const MAP_NAME = MAP_DEFS[DEFAULT_MAP_ID].name;
export const PATH_WAYPOINTS: readonly Vec2[] = MAP_DEFS[DEFAULT_MAP_ID].waypoints;
export const PATH_TOTAL_LENGTH: number = MAP_DEFS[DEFAULT_MAP_ID].totalLength;
export const RUNE_SLOTS: readonly RuneSlotDef[] = MAP_DEFS[DEFAULT_MAP_ID].slots;

export function samplePathInto(
  progress: number,
  out: { x: number; y: number; angle: number },
): void {
  sampleMapPathInto(DEFAULT_MAP_ID, progress, out);
}

export function samplePath(progress: number): PathSample {
  return sampleMapPath(DEFAULT_MAP_ID, progress);
}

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

const DOUBLED_TERRAIN_BONUSES: Readonly<Record<TerrainType, TerrainBonus>> = {
  highland: {
    rangeMult: 1.5,
    aoeDamageMult: 1.0,
    energyRateMult: 1.0,
    label: '高台',
    desc: '射程 +50%',
  },
  choke: {
    rangeMult: 1.0,
    aoeDamageMult: 1.5,
    energyRateMult: 1.0,
    label: '隘口',
    desc: '范围伤害 +50%',
  },
  spring: {
    rangeMult: 1.0,
    aoeDamageMult: 1.0,
    energyRateMult: 1.6,
    label: '泉眼',
    desc: '回能 +60%',
  },
};

export function getTerrainBonus(
  terrain: TerrainType,
  weeklyMutators?: readonly WeeklyMutatorId[],
  extraBonusRatio = 0,
): TerrainBonus {
  const doubled = Boolean(weeklyMutators && weeklyMutators.includes('mut_choke_mastery'));
  if (!Number.isFinite(extraBonusRatio) || extraBonusRatio <= 0) {
    return doubled ? DOUBLED_TERRAIN_BONUSES[terrain] : TERRAIN_BONUSES[terrain];
  }
  const base = TERRAIN_BONUSES[terrain];
  const scale = (doubled ? 2 : 1) + extraBonusRatio;
  const rangeMult = base.rangeMult > 1 ? 1 + (base.rangeMult - 1) * scale : 1.0;
  const aoeDamageMult = base.aoeDamageMult > 1 ? 1 + (base.aoeDamageMult - 1) * scale : 1.0;
  const energyRateMult = base.energyRateMult > 1 ? 1 + (base.energyRateMult - 1) * scale : 1.0;
  const pct = (m: number): string => {
    const raw = (m - 1) * 100;
    return Number.isInteger(raw) ? `${raw}%` : `${Number(raw.toFixed(1))}%`;
  };
  const desc =
    terrain === 'highland'
      ? `射程 +${pct(rangeMult)}`
      : terrain === 'choke'
        ? `范围伤害 +${pct(aoeDamageMult)}`
        : `回能 +${pct(energyRateMult)}`;
  return {
    rangeMult,
    aoeDamageMult,
    energyRateMult,
    label: base.label,
    desc,
  };
}
