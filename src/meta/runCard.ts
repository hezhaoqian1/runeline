import {
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAP_DEFS,
  WEEKLY_MUTATOR_DEFS,
  getMapDef,
  getPuzzleDef,
  isValidWeeklyMutatorId,
  type HeroId,
  type HeroStar,
  type RuneColor,
  type SimSnapshot,
  type Tag,
} from '../sim';
import type { RunMode } from './storage';

export const RUNELINE_PNG_REPLAY_KEYWORD = 'RunelineReplay';

export interface HeroDamageRow {
  readonly heroId: HeroId;
  readonly name: string;
  readonly star: HeroStar;
  readonly slotIndex: number;
  readonly terrainLabel: string;
  readonly benched?: boolean;
  readonly color: RuneColor;
  readonly tags: readonly [Tag, Tag];
  readonly damage: number;
  readonly damageSharePct: number;
  readonly kills: number;
  readonly ultCasts: number;
  readonly isMvp: boolean;
}

export interface RunBattleAnalytics {
  readonly totalHeroDamage: number;
  readonly rows: readonly HeroDamageRow[];
  readonly mvp: HeroDamageRow | null;
  readonly perfectUltPct: number;
  readonly activeSynergies: readonly { readonly tag: Tag; readonly tier: 2 | 4 | 6; readonly count: number }[];
  readonly enemiesKilled: number;
  readonly enemiesLeaked: number;
  readonly ultCasts: number;
  readonly perfectUlts: number;
  readonly earlyUlts: number;
}

export function computeRunAnalytics(snapshot: SimSnapshot): RunBattleAnalytics {
  const slots = getMapDef(snapshot.mapId).slots;
  const participants: Array<{
    readonly id: HeroId;
    readonly star: HeroStar;
    readonly slotIndex: number;
    readonly terrainLabel: string;
    readonly benched: boolean;
    readonly totalDamage: number;
    readonly kills: number;
    readonly ultCasts: number;
  }> = snapshot.heroes.map((h) => ({
    id: h.id,
    star: h.star,
    slotIndex: h.slotIndex,
    terrainLabel: slots[h.slotIndex]?.label ?? `#${h.slotIndex + 1}`,
    benched: false,
    totalDamage: h.totalDamage,
    kills: h.kills,
    ultCasts: h.ultCasts,
  }));

  for (let i = 0; i < snapshot.bench.length; i++) {
    const b = snapshot.bench[i]!;
    const dmg = b.totalDamage ?? 0;
    const kills = b.kills ?? 0;
    const ults = b.ultCasts ?? 0;
    if (dmg > 0 || kills > 0 || ults > 0) {
      participants.push({
        id: b.id,
        star: b.star,
        slotIndex: -1,
        terrainLabel: '备战',
        benched: true,
        totalDamage: dmg,
        kills,
        ultCasts: ults,
      });
    }
  }

  const sorted = participants.sort(
    (a, b) =>
      b.totalDamage - a.totalDamage ||
      b.kills - a.kills ||
      (a.benched ? 1 : 0) - (b.benched ? 1 : 0) ||
      a.slotIndex - b.slotIndex,
  );
  const totalHeroDamage = sorted.reduce((sum, h) => sum + Math.max(0, h.totalDamage), 0);
  const rows: HeroDamageRow[] = sorted.map((h, idx) => {
    const def = HERO_DEFS[h.id];
    const dmg = Math.max(0, Math.round(h.totalDamage));
    const share =
      totalHeroDamage > 0 ? Math.round((Math.max(0, h.totalDamage) / totalHeroDamage) * 100) : 0;
    return {
      heroId: h.id,
      name: def.name,
      star: h.star,
      slotIndex: h.slotIndex,
      terrainLabel: h.terrainLabel,
      ...(h.benched ? { benched: true } : {}),
      color: def.color,
      tags: def.tags,
      damage: dmg,
      damageSharePct: share,
      kills: h.kills,
      ultCasts: h.ultCasts,
      isMvp: idx === 0 && dmg > 0,
    };
  });

  const activeSynergies = snapshot.synergies
    .filter((s): s is typeof s & { activeTier: 2 | 4 | 6 } => s.activeTier > 0)
    .map((s) => ({ tag: s.tag, tier: s.activeTier, count: s.count }));

  const perfectUltPct =
    snapshot.stats.ultCasts > 0
      ? Math.round((snapshot.stats.perfectUlts / snapshot.stats.ultCasts) * 100)
      : 0;

  return {
    totalHeroDamage: Math.round(totalHeroDamage),
    rows,
    mvp: rows.find((r) => r.isMvp) ?? null,
    perfectUltPct,
    activeSynergies,
    enemiesKilled: snapshot.stats.enemiesKilled,
    enemiesLeaked: snapshot.stats.enemiesLeaked,
    ultCasts: snapshot.stats.ultCasts,
    perfectUlts: snapshot.stats.perfectUlts,
    earlyUlts: snapshot.stats.earlyUlts,
  };
}

// ============================================================
// Lossless PNG tEXt Chunk Codec (IEEE 802.3 CRC-32)
// Allows exported Run Card PNGs to carry the verbatim RL2-... share code
// directly inside PNG metadata so dragging/importing the PNG replays bit-identically.
// ============================================================

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

let crc32Table: Uint32Array | null = null;
function getCrc32Table(): Uint32Array {
  if (crc32Table) return crc32Table;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  crc32Table = table;
  return table;
}

function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  const table = getCrc32Table();
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = table[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function writeUint32BE(bytes: Uint8Array, offset: number, val: number): void {
  bytes[offset] = (val >>> 24) & 0xff;
  bytes[offset + 1] = (val >>> 16) & 0xff;
  bytes[offset + 2] = (val >>> 8) & 0xff;
  bytes[offset + 3] = val & 0xff;
}

function asciiToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code === 0 || code > 0x7f) {
      throw new RangeError('PNG tEXt keyword/value must be non-NUL ASCII');
    }
    out[i] = code;
  }
  return out;
}

export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 33) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function readChunkType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset]!,
    bytes[offset + 1]!,
    bytes[offset + 2]!,
    bytes[offset + 3]!,
  );
}

/**
 * Inserts a valid CRC-protected PNG `tEXt` chunk right before `IEND`, removing any
 * pre-existing `tEXt` chunk with the same keyword.
 */
export function embedPngTextChunk(
  pngBytes: Uint8Array,
  keyword: string,
  value: string,
): Uint8Array {
  if (!isPngBytes(pngBytes)) {
    throw new RangeError('Invalid PNG signature');
  }
  if (keyword.length === 0 || keyword.length > 79) {
    throw new RangeError('PNG tEXt keyword length must be 1..79');
  }
  const kwBytes = asciiToBytes(keyword);
  const valBytes = asciiToBytes(value);
  const dataLen = kwBytes.length + 1 + valBytes.length;
  if (dataLen > 0x7fffffff) {
    throw new RangeError('PNG tEXt chunk payload exceeds 2GB PNG limit');
  }

  // Build new tEXt chunk: length(4) + 'tEXt'(4) + kw + 0 + val + crc(4)
  const textChunk = new Uint8Array(12 + dataLen);
  writeUint32BE(textChunk, 0, dataLen);
  textChunk[4] = 0x74; // t
  textChunk[5] = 0x45; // E
  textChunk[6] = 0x58; // X
  textChunk[7] = 0x74; // t
  textChunk.set(kwBytes, 8);
  textChunk[8 + kwBytes.length] = 0;
  textChunk.set(valBytes, 8 + kwBytes.length + 1);
  writeUint32BE(textChunk, 8 + dataLen, crc32(textChunk, 4, 8 + dataLen));

  // Walk existing chunks and collect slices, inserting textChunk right before IEND
  const parts: Uint8Array[] = [pngBytes.subarray(0, 8)];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= pngBytes.length) {
    const chunkLen = readUint32BE(pngBytes, offset);
    const totalChunkSize = 12 + chunkLen;
    if (chunkLen > 0x7fffffff || offset + totalChunkSize > pngBytes.length) {
      throw new RangeError('Truncated or malformed PNG chunk');
    }
    const type = readChunkType(pngBytes, offset + 4);
    if (type === 'tEXt') {
      const dataStart = offset + 8;
      let nulIdx = -1;
      for (let i = 0; i < chunkLen; i++) {
        if (pngBytes[dataStart + i] === 0) {
          nulIdx = i;
          break;
        }
      }
      if (nulIdx === kwBytes.length) {
        let same = true;
        for (let i = 0; i < nulIdx; i++) {
          if (pngBytes[dataStart + i] !== kwBytes[i]) {
            same = false;
            break;
          }
        }
        if (same) {
          offset += totalChunkSize;
          continue;
        }
      }
    }
    if (type === 'IEND') {
      parts.push(textChunk);
      parts.push(pngBytes.subarray(offset, offset + totalChunkSize));
      inserted = true;
      break;
    }
    parts.push(pngBytes.subarray(offset, offset + totalChunkSize));
    offset += totalChunkSize;
  }

  if (!inserted) {
    throw new RangeError('PNG missing IEND chunk');
  }

  let totalLen = 0;
  for (let i = 0; i < parts.length; i++) totalLen += parts[i]!.length;
  const result = new Uint8Array(totalLen);
  let cursor = 0;
  for (let i = 0; i < parts.length; i++) {
    result.set(parts[i]!, cursor);
    cursor += parts[i]!.length;
  }
  return result;
}

/**
 * Extracts and CRC-verifies a `tEXt` metadata chunk from a PNG byte buffer.
 * Returns null if not a valid PNG, missing keyword, or CRC check fails.
 */
export function extractPngTextChunk(
  pngBytes: Uint8Array,
  keyword: string,
  maxValueBytes = 256 * 1024,
): string | null {
  if (!isPngBytes(pngBytes) || keyword.length === 0 || keyword.length > 79) return null;
  let offset = 8;
  while (offset + 12 <= pngBytes.length) {
    const chunkLen = readUint32BE(pngBytes, offset);
    const totalChunkSize = 12 + chunkLen;
    if (chunkLen > 0x7fffffff || offset + totalChunkSize > pngBytes.length) {
      return null;
    }
    const type = readChunkType(pngBytes, offset + 4);
    if (type === 'tEXt') {
      const dataStart = offset + 8;
      let nulIdx = -1;
      for (let i = 0; i < chunkLen; i++) {
        if (pngBytes[dataStart + i] === 0) {
          nulIdx = i;
          break;
        }
      }
      if (nulIdx === keyword.length) {
        let match = true;
        for (let i = 0; i < nulIdx; i++) {
          if (pngBytes[dataStart + i] !== keyword.charCodeAt(i)) {
            match = false;
            break;
          }
        }
        if (match) {
          const expectedCrc = readUint32BE(pngBytes, offset + 8 + chunkLen);
          const actualCrc = crc32(pngBytes, offset + 4, offset + 8 + chunkLen);
          if (expectedCrc !== actualCrc) return null;
          const valLen = chunkLen - nulIdx - 1;
          if (valLen <= 0 || valLen > maxValueBytes) return null;
          let out = '';
          const valStart = dataStart + nulIdx + 1;
          for (let i = 0; i < valLen; i++) {
            out += String.fromCharCode(pngBytes[valStart + i]!);
          }
          return out;
        }
      }
    }
    if (type === 'IEND') break;
    offset += totalChunkSize;
  }
  return null;
}

// ============================================================
// Canvas2D Ink-Scroll Shareable Run Card Renderer
// ============================================================

export type RunCardMode = RunMode | 'custom' | 'puzzle';

export interface RunCardRenderInput {
  readonly snapshot: SimSnapshot;
  readonly mode: RunCardMode;
  readonly dailyDate?: string;
  readonly weeklyKey?: string;
  readonly customCode?: string;
  readonly stateHash: string;
  readonly shareCode: string;
}

export interface RunCardRenderOutput {
  readonly blob: Blob;
  readonly pngBytes: Uint8Array;
  readonly shareCode: string;
  readonly printedFullCode: boolean;
  readonly width: number;
  readonly height: number;
}

const COLOR_BAR_FILL: Readonly<Record<RuneColor, string>> = {
  gold: '#c88a1c',
  vermilion: '#c43e2d',
  cyan: '#1f8a8c',
};

const MAX_PRINTABLE_CODE_CHARS = 1800;
const CODE_CHARS_PER_LINE = 76;

function wrapCodeLines(code: string, charsPerLine: number): string[] {
  const lines: string[] = [];
  for (let i = 0; i < code.length; i += charsPerLine) {
    lines.push(code.slice(i, i + charsPerLine));
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export interface RunCardChipPlacement {
  readonly label: string;
  readonly row: number;
  readonly xOffset: number;
  readonly width: number;
}

/**
 * Truncates text cleanly with an ellipsis so it never intrudes into the top-right vermilion seal.
 */
export function fitCanvasTextToWidth(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string {
  if (maxWidth <= 0) return '';
  if (measure(text) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(`${text.slice(0, mid)}…`) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${text.slice(0, lo)}…` : '…';
}

/**
 * Wraps mutator chips across rows so Row 0 clears the vermilion seal and all rows stay inside the scroll frame.
 */
export function layoutMutatorChipRows(
  labels: readonly string[],
  measureText: (s: string) => number,
  firstRowMaxWidth: number,
  nextRowMaxWidth: number,
  padHorizontal = 20,
  gap = 10,
): { readonly placements: RunCardChipPlacement[]; readonly rowCount: number } {
  const placements: RunCardChipPlacement[] = [];
  let row = 0;
  let cursorX = 0;
  for (let i = 0; i < labels.length; i++) {
    const raw = labels[i]!;
    let rowMax = row === 0 ? firstRowMaxWidth : nextRowMaxWidth;
    let w = measureText(raw) + padHorizontal;
    if (cursorX > 0 && cursorX + w > rowMax) {
      row += 1;
      cursorX = 0;
      rowMax = nextRowMaxWidth;
    }
    let label = raw;
    if (w > rowMax) {
      label = fitCanvasTextToWidth(raw, Math.max(24, rowMax - padHorizontal), measureText);
      w = Math.min(rowMax, measureText(label) + padHorizontal);
    }
    placements.push({ label, row, xOffset: cursorX, width: w });
    cursorX += w + gap;
  }
  return {
    placements,
    rowCount: placements.length === 0 ? 0 : row + 1,
  };
}

export async function renderRunCardPng(input: RunCardRenderInput): Promise<RunCardRenderOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Canvas2D 仅可在浏览器环境生成战绩图');
  }

  const { snapshot, mode, dailyDate, weeklyKey, customCode, stateHash, shareCode } = input;
  const analytics = computeRunAnalytics(snapshot);
  const printedFullCode = shareCode.length <= MAX_PRINTABLE_CODE_CHARS;
  const codeLines = printedFullCode
    ? wrapCodeLines(shareCode, CODE_CHARS_PER_LINE)
    : [
        `${shareCode.slice(0, CODE_CHARS_PER_LINE - 1)}…`,
        `（完整 ${shareCode.length} 字 RL2 分享码已无损写入本 PNG 元数据，拖入「回放与分享」即可直接观看）`,
      ];

  const width = 960;
  const padX = 38;
  const contentW = width - padX * 2;
  const sealX = width - padX - 78;
  const firstRowChipMaxW = sealX - padX - 14;
  const heroRowsCount = Math.max(1, Math.min(8, analytics.rows.length));
  const mutatorLabels: string[] = [];
  for (const id of snapshot.weeklyMutators) {
    if (!isValidWeeklyMutatorId(id)) continue;
    const def = WEEKLY_MUTATOR_DEFS[id];
    mutatorLabels.push(`✦ ${def.name}：${def.shortTag}`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化 Canvas2D 绘图上下文');
  }

  ctx.font = '600 13px "Microsoft YaHei", sans-serif';
  const chipLayout = layoutMutatorChipRows(
    mutatorLabels,
    (s) => ctx.measureText(s).width,
    firstRowChipMaxW,
    contentW,
  );
  const headerH = chipLayout.rowCount > 0 ? 102 + chipLayout.rowCount * 32 : 104;
  const metricsH = 74;
  const synergyH = analytics.activeSynergies.length > 0 ? 38 : 0;
  const heroesSectionH = 34 + heroRowsCount * 34 + 14;
  const codeBoxH = 44 + codeLines.length * 16 + 14;
  const height = 28 + headerH + 14 + metricsH + (synergyH > 0 ? synergyH + 10 : 0) + 14 + heroesSectionH + 14 + codeBoxH + 28;
  canvas.height = height;

  // 1. Parchment ink-wash backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#f7f0df');
  bg.addColorStop(0.55, '#f0e4cb');
  bg.addColorStop(1, '#e6d5b4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative mountain ink wash bands
  ctx.save();
  ctx.fillStyle = 'rgba(42, 36, 30, 0.035)';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.62);
  ctx.quadraticCurveTo(width * 0.25, height * 0.48, width * 0.52, height * 0.6);
  ctx.quadraticCurveTo(width * 0.78, height * 0.71, width, height * 0.54);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Outer double scroll frame
  ctx.strokeStyle = '#6f5b42';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 14, 14, width - 28, height - 28, 12);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(111, 91, 66, 0.42)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 9);
  ctx.stroke();

  let y = 38;

  // 2. Header + Vermilion Seal
  const mapName = MAP_DEFS[snapshot.mapId].name;
  const diffLabel = DIFFICULTY_DEFS[snapshot.difficulty].tierLabel;
  const puzzleDef = snapshot.puzzleId ? getPuzzleDef(snapshot.puzzleId) : undefined;
  const modeTag =
    mode === 'puzzle' || puzzleDef
      ? puzzleDef
        ? `残局演武 #${puzzleDef.index}「${puzzleDef.title}」· ${diffLabel}`
        : `残局演武 · ${diffLabel}`
      : mode === 'custom'
        ? customCode
          ? `自定义奇局 · ${customCode} · ${diffLabel}`
          : `自定义奇局 · ${diffLabel}`
        : mode === 'weekly'
          ? weeklyKey
            ? `每周特殊规则挑战 · ${weeklyKey}`
            : '每周特殊规则挑战'
          : mode === 'daily'
            ? dailyDate
              ? `每日固定种子挑战 · ${dailyDate}`
              : '每日固定种子挑战'
            : snapshot.endlessMode
              ? `无尽余潮 · ${diffLabel}`
              : `山径守关 · ${diffLabel}`;
  const isVictory = snapshot.phase === 'victory';
  const isDefeat = snapshot.phase === 'defeat';
  const sealText = isVictory
    ? mode === 'puzzle' || puzzleDef
      ? '破阵'
      : '大捷'
    : !isDefeat
      ? '回放'
      : mode === 'puzzle' || puzzleDef
        ? '演武'
        : mode === 'custom'
          ? '奇局'
          : snapshot.endlessMode
            ? '无尽'
            : mode === 'weekly'
              ? '周赛'
              : '止步';

  ctx.fillStyle = '#241e18';
  ctx.font = '700 30px "Noto Serif SC", "Microsoft YaHei", serif';
  ctx.fillText('符阵一线 · 战绩宣纸录', padX, y + 30);

  const rawSubtitle = `${modeTag}  |  ${mapName}  |  种子 #${snapshot.seed}  |  60Hz 哈希 ${stateHash}`;
  const maxSubtitleW = sealX - padX - 16;
  ctx.fillStyle = '#655644';
  ctx.font = '600 15px "Microsoft YaHei", sans-serif';
  if (ctx.measureText(rawSubtitle).width > maxSubtitleW) {
    ctx.font = '600 13.5px "Microsoft YaHei", sans-serif';
  }
  const fittedSubtitle = fitCanvasTextToWidth(
    rawSubtitle,
    maxSubtitleW,
    (s) => ctx.measureText(s).width,
  );
  ctx.fillText(fittedSubtitle, padX, y + 58);

  // Vermilion stamp seal (top right)
  const sealY = y + 2;
  ctx.save();
  drawRoundedRect(ctx, sealX, sealY, 74, 74, 10);
  ctx.fillStyle = isVictory ? '#b73222' : snapshot.endlessMode ? '#6d2d79' : '#8a4a2b';
  ctx.fill();
  ctx.strokeStyle = '#f8ecd4';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, sealX + 5, sealY + 5, 64, 64, 7);
  ctx.stroke();
  ctx.fillStyle = '#fdf7e9';
  ctx.font = '700 26px "Noto Serif SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.fillText(sealText, sealX + 37, sealY + 47);
  ctx.restore();

  // Weekly / Custom mutator chips if active (wrapped cleanly around the seal & right border)
  if (chipLayout.placements.length > 0) {
    ctx.font = '600 13px "Microsoft YaHei", sans-serif';
    for (let i = 0; i < chipLayout.placements.length; i++) {
      const chip = chipLayout.placements[i]!;
      const cx = padX + chip.xOffset;
      const cy = y + 74 + chip.row * 32;
      drawRoundedRect(ctx, cx, cy, chip.width, 26, 13);
      ctx.fillStyle = 'rgba(92, 62, 138, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(92, 62, 138, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#472b73';
      ctx.fillText(chip.label, cx + 10, cy + 17);
    }
  }

  y += headerH + 6;

  // 3. Four Summary Metric Cards
  const waveVal = snapshot.endlessMode
    ? `无尽第 ${snapshot.wave} 波`
    : isVictory
      ? `全破 ${snapshot.totalWaves} 波`
      : `第 ${snapshot.wave} / ${snapshot.totalWaves} 波`;
  const metrics = [
    { label: '抵达波次', value: waveVal, accent: isVictory ? '#1f7a4d' : '#241e18' },
    {
      label: '剩余阵眼',
      value: `${snapshot.baseHp} / ${snapshot.maxBaseHp}`,
      accent: snapshot.baseHp > 0 ? '#1f8a8c' : '#b73222',
    },
    {
      label: '破阵绝机',
      value: `${analytics.perfectUlts} / ${analytics.ultCasts} (${analytics.perfectUltPct}%)`,
      accent: '#9a650d',
    },
    {
      label: '斩灭山魅 / 符文',
      value: `${analytics.enemiesKilled} 敌 · ${snapshot.runes.length} 符`,
      accent: '#241e18',
    },
  ];
  const cardGap = 12;
  const cardW = (contentW - cardGap * 3) / 4;
  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i]!;
    const cx = padX + i * (cardW + cardGap);
    drawRoundedRect(ctx, cx, y, cardW, metricsH, 8);
    ctx.fillStyle = 'rgba(253, 249, 239, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(139, 120, 92, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#736350';
    ctx.font = '600 12px "Microsoft YaHei", sans-serif';
    ctx.fillText(m.label, cx + 14, y + 24);
    ctx.fillStyle = m.accent;
    ctx.font = '700 19px "Microsoft YaHei", sans-serif';
    ctx.fillText(m.value, cx + 14, y + 54);
  }
  y += metricsH + 12;

  // 4. Active Synergies Row
  if (analytics.activeSynergies.length > 0) {
    let sx = padX;
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#5c4e3d';
    ctx.fillText('激活羁绊：', sx, y + 20);
    sx += 74;
    for (const syn of analytics.activeSynergies) {
      const text = `${syn.tag}(${syn.tier}阶)`;
      const tw = ctx.measureText(text).width + 18;
      drawRoundedRect(ctx, sx, y + 3, tw, 24, 12);
      ctx.fillStyle = 'rgba(200, 138, 28, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(200, 138, 28, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#7c4c00';
      ctx.fillText(text, sx + 9, y + 19);
      sx += tw + 8;
    }
    y += synergyH + 8;
  }

  // 5. Hero Damage Breakdown Bar Chart
  drawRoundedRect(ctx, padX, y, contentW, heroesSectionH, 10);
  ctx.fillStyle = 'rgba(253, 249, 239, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(139, 120, 92, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#241e18';
  ctx.font = '700 15px "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `战局伤害构成（全队总伤 ${analytics.totalHeroDamage.toLocaleString()} · 漏怪 ${analytics.enemiesLeaked}）`,
    padX + 16,
    y + 24,
  );

  const maxRowDamage = Math.max(1, analytics.rows[0]?.damage ?? 1);
  const labelW = 196;
  const statsW = 200;
  const barX = padX + 16 + labelW;
  const barMaxW = contentW - 32 - labelW - statsW;

  const visibleRows = analytics.rows.slice(0, 8);
  for (let i = 0; i < visibleRows.length; i++) {
    const row = visibleRows[i]!;
    const ry = y + 38 + i * 34;

    const starStr = row.star > 1 ? ` ${'★'.repeat(row.star)}` : '';
    const mvpTag = row.isMvp ? '★MVP ' : '';
    ctx.fillStyle = row.isMvp ? '#9a5b08' : '#241e18';
    ctx.font = row.isMvp ? '700 13px "Microsoft YaHei", sans-serif' : '600 13px "Microsoft YaHei", sans-serif';
    ctx.fillText(`${mvpTag}${row.name}${starStr} · ${row.terrainLabel}`, padX + 16, ry + 19);

    // Track
    drawRoundedRect(ctx, barX, ry + 6, barMaxW, 16, 5);
    ctx.fillStyle = 'rgba(139, 120, 92, 0.18)';
    ctx.fill();

    // Fill bar
    const fillW = Math.max(4, Math.round((row.damage / maxRowDamage) * barMaxW));
    drawRoundedRect(ctx, barX, ry + 6, fillW, 16, 5);
    ctx.fillStyle = COLOR_BAR_FILL[row.color];
    ctx.fill();

    // Stats right column
    ctx.fillStyle = '#3b3228';
    ctx.font = '600 12px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `${row.damage.toLocaleString()} (${row.damageSharePct}%) · ${row.kills}杀 · ${row.ultCasts}招`,
      barX + barMaxW + 12,
      ry + 19,
    );
  }

  y += heroesSectionH + 14;

  // 6. Directly Usable RL2 Share Code Box
  drawRoundedRect(ctx, padX, y, contentW, codeBoxH, 8);
  ctx.fillStyle = 'rgba(36, 30, 24, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(31, 138, 140, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#125859';
  ctx.font = '700 13px "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `60Hz 确定性回放分享码（${shareCode.length} 字 · 可直接复制下方码，或把本 PNG 拖入「回放与分享」立即观看）`,
    padX + 14,
    y + 23,
  );

  ctx.fillStyle = '#241e18';
  ctx.font = '600 12.5px Consolas, "Courier New", monospace';
  for (let i = 0; i < codeLines.length; i++) {
    ctx.fillText(codeLines[i]!, padX + 14, y + 44 + i * 16);
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('生成 PNG 战绩图失败'));
    }, 'image/png');
  });

  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const embeddedBytes = embedPngTextChunk(rawBytes, RUNELINE_PNG_REPLAY_KEYWORD, shareCode);
  const copyBuf = new ArrayBuffer(embeddedBytes.byteLength);
  new Uint8Array(copyBuf).set(embeddedBytes);
  const finalBlob = new Blob([copyBuf], { type: 'image/png' });

  return {
    blob: finalBlob,
    pngBytes: embeddedBytes,
    shareCode,
    printedFullCode,
    width,
    height,
  };
}
