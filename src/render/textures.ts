import Phaser from 'phaser';
import {
  HERO_DEFS,
  MIRROR_CROSSING_BRIDGE_CENTER,
  MIRROR_CROSSING_PAIRS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getMapDef,
  getMapExitGateCenter,
  sampleMapPath,
  type EnemyId,
  type HeroSilhouette,
  type MapId,
  type RuneColor,
  type TerrainType,
} from '../sim';

export const RUNE_PALETTE: Readonly<Record<RuneColor, { hex: number; css: string; soft: string }>> = {
  cyan: { hex: 0x1f8a8c, css: '#1f8a8c', soft: '#5cd1ca' },
  gold: { hex: 0xc88a1c, css: '#c88a1c', soft: '#f0c762' },
  vermilion: { hex: 0xc5422c, css: '#c5422c', soft: '#ee7559' },
};

const HERO_TEX_KEY_CACHE: Partial<Record<HeroSilhouette, Partial<Record<RuneColor, string>>>> = {};
const ENEMY_TEX_KEY_CACHE: Partial<Record<EnemyId, string>> = {};
const SLOT_TEX_KEY_MAP: Readonly<Record<TerrainType, string>> = {
  highland: 'slot_highland',
  choke: 'slot_choke',
  spring: 'slot_spring',
};
const PROJ_TEX_KEY_MAP: Readonly<Record<RuneColor, string>> = {
  cyan: 'proj_cyan',
  gold: 'proj_gold',
  vermilion: 'proj_vermilion',
};
const UI_DOT_TEX_KEY_MAP: Readonly<Record<RuneColor, string>> = {
  cyan: 'ui_dot_cyan',
  gold: 'ui_dot_gold',
  vermilion: 'ui_dot_vermilion',
};
const STATIC_MAP_TEX_KEY_CACHE: Partial<Record<MapId, string>> = {};

export function heroTextureKey(silhouette: HeroSilhouette, color: RuneColor): string {
  let byColor = HERO_TEX_KEY_CACHE[silhouette];
  if (byColor === undefined) {
    byColor = {};
    HERO_TEX_KEY_CACHE[silhouette] = byColor;
  }
  let key = byColor[color];
  if (key === undefined) {
    key = `hero_${silhouette}_${color}`;
    byColor[color] = key;
  }
  return key;
}

export function enemyTextureKey(type: EnemyId): string {
  let key = ENEMY_TEX_KEY_CACHE[type];
  if (key === undefined) {
    key = `enemy_${type}`;
    ENEMY_TEX_KEY_CACHE[type] = key;
  }
  return key;
}

export function slotTextureKey(terrain: TerrainType): string {
  return SLOT_TEX_KEY_MAP[terrain];
}

export function projectileTextureKey(color: RuneColor): string {
  return PROJ_TEX_KEY_MAP[color];
}

export function uiDotTextureKey(color: RuneColor): string {
  return UI_DOT_TEX_KEY_MAP[color];
}

export function staticMapTextureKey(mapId: MapId): string {
  let key = STATIC_MAP_TEX_KEY_CACHE[mapId];
  if (key === undefined) {
    key = `static_map_${mapId}`;
    STATIC_MAP_TEX_KEY_CACHE[mapId] = key;
  }
  return key;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Bakes all static map layers (depth 0..10: paper grain + mountain silhouettes +
 * contour ellipses + rounded terraces + seal calligraphy + 4-pass mountain road +
 * sleepers/chevrons + entry/exit gates + labels) into one opaque 1280x720 CanvasTexture
 * so BattleScene renders the entire static backdrop in 1 quad instead of ~15K-23K Graphics vertices/frame.
 */
export function ensureStaticMapTexture(scene: Phaser.Scene, mapId: MapId): string {
  const key = staticMapTextureKey(mapId);
  if (scene.textures.exists(key)) return key;

  const mapDef = getMapDef(mapId);
  createCanvasTexture(scene, key, WORLD_WIDTH, WORLD_HEIGHT, (ctx, w, h) => {
    // 1. Paper grain pattern (replaces full-screen TileSprite)
    const grainTex = scene.textures.exists('paper_grain') ? scene.textures.get('paper_grain') : null;
    const grainSrc = grainTex?.getSourceImage() as CanvasImageSource | undefined;
    const pattern = grainSrc ? ctx.createPattern(grainSrc, 'repeat') : null;
    if (pattern) {
      ctx.fillStyle = pattern;
    } else {
      ctx.fillStyle = '#efe7d6';
    }
    ctx.fillRect(0, 0, w, h);

    // 2. Mountain silhouette backdrop & contour rings
    ctx.fillStyle = 'rgba(226, 215, 193, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, 240);
    ctx.lineTo(140, 120);
    ctx.lineTo(310, 185);
    ctx.lineTo(520, 96);
    ctx.lineTo(740, 170);
    ctx.lineTo(960, 102);
    ctx.lineTo(1160, 168);
    ctx.lineTo(1280, 130);
    ctx.lineTo(1280, 720);
    ctx.lineTo(0, 720);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(143, 131, 110, 0.25)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(100, 560, (180 + i * 38) / 2, (90 + i * 24) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(1030, 150, (170 + i * 34) / 2, (85 + i * 20) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Elevated stone terraces (rounded rectangles) & map-specific atmospheric watermark
    const gateCenter = getMapExitGateCenter(mapId);
    if (mapId === 'ink_spiral') {
      // Subtle Taiji ink-vortex concentric rings & 8-direction bagua compass ticks centered on the inner gate
      ctx.save();
      const radii = [48, 92, 146, 206];
      for (let i = 0; i < radii.length; i++) {
        ctx.strokeStyle =
          i === 0 ? 'rgba(31, 138, 140, 0.24)' : `rgba(88, 114, 112, ${0.18 - i * 0.03})`;
        ctx.lineWidth = i === 0 ? 1.5 : 1.1;
        ctx.beginPath();
        ctx.arc(gateCenter.x, gateCenter.y, radii[i]!, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(98, 118, 114, 0.22)';
      ctx.lineWidth = 1.1;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(gateCenter.x + Math.cos(a) * 42, gateCenter.y + Math.sin(a) * 42);
        ctx.lineTo(gateCenter.x + Math.cos(a) * 140, gateCenter.y + Math.sin(a) * 140);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (mapId === 'mirror_crossing') {
      // Mirrored lake ambiance: vertical mirror-axis water reflection, concentric lake ripples, and 4 dashed mirror-pair links
      ctx.save();
      const bx = MIRROR_CROSSING_BRIDGE_CENTER.x;
      const by = MIRROR_CROSSING_BRIDGE_CENTER.y;
      const grad = ctx.createRadialGradient(bx, by, 30, bx, by, 380);
      grad.addColorStop(0, 'rgba(31, 138, 140, 0.13)');
      grad.addColorStop(0.55, 'rgba(72, 138, 146, 0.07)');
      grad.addColorStop(1, 'rgba(72, 138, 146, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(100, 110, 860, 440);

      // Subtle vertical mirror axis across the lake
      ctx.strokeStyle = 'rgba(31, 138, 140, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(bx, 110);
      ctx.lineTo(bx, 550);
      ctx.stroke();

      // Subtle mirror-pair reflection cords linking West<->East paired slots (0<->7, 1<->6, 2<->5, 3<->4)
      ctx.strokeStyle = 'rgba(31, 138, 140, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 5]);
      for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
        const [aIdx, bIdx] = MIRROR_CROSSING_PAIRS[i]!;
        const sa = mapDef.slots[aIdx]!;
        const sb = mapDef.slots[bIdx]!;
        const arcOffset = i === 0 ? -24 : i === 3 ? 24 : 0;
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.quadraticCurveTo((sa.x + sb.x) / 2, (sa.y + sb.y) / 2 + arcOffset, sb.x, sb.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.fillStyle =
      mapId === 'mirror_crossing'
        ? 'rgba(220, 232, 232, 0.92)'
        : mapId === 'ink_spiral'
          ? 'rgba(222, 230, 224, 0.92)'
          : mapId === 'star_summit'
            ? 'rgba(235, 229, 214, 0.92)'
            : 'rgba(231, 221, 201, 0.9)';
    ctx.strokeStyle =
      mapId === 'mirror_crossing'
        ? 'rgba(74, 128, 138, 0.54)'
        : mapId === 'ink_spiral'
          ? 'rgba(96, 128, 124, 0.56)'
          : mapId === 'star_summit'
            ? 'rgba(128, 146, 152, 0.55)'
            : 'rgba(155, 143, 122, 0.45)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < mapDef.terraceRects.length; i++) {
      const r = mapDef.terraceRects[i]!;
      traceRoundedRect(ctx, r.x, r.y, r.w, r.h, 22);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Vertical map seal calligraphy
    ctx.save();
    ctx.fillStyle = 'rgba(143, 131, 110, 0.55)';
    ctx.font = '15px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const sealChars = mapDef.name.split('');
    for (let i = 0; i < sealChars.length; i++) {
      ctx.fillText(sealChars[i]!, mapDef.sealPos.x, mapDef.sealPos.y + i * 18);
    }
    ctx.restore();

    // 5. Mountain path 4-pass layered stroke
    const waypoints = mapDef.waypoints;
    const strokePolyline = (lineWidth: number, strokeStyle: string) => {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.lineJoin = 'miter';
      ctx.lineCap = 'butt';
      ctx.miterLimit = 10;
      ctx.beginPath();
      const first = waypoints[0]!;
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < waypoints.length; i++) {
        const pt = waypoints[i]!;
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    };

    strokePolyline(62, 'rgba(140, 127, 105, 0.26)');
    strokePolyline(54, 'rgba(123, 112, 94, 0.85)');
    strokePolyline(48, '#cfc3ab');
    strokePolyline(34, 'rgba(218, 208, 188, 0.72)');

    // 5.5 Map 5 (镜湖双渡): Elevated stone arch overpass bridge at the central figure-8 intersection
    if (mapId === 'mirror_crossing') {
      const bx = MIRROR_CROSSING_BRIDGE_CENTER.x;
      const by = MIRROR_CROSSING_BRIDGE_CENTER.y;
      ctx.save();
      // Subtle underpass shadow cast onto the horizontal road
      ctx.fillStyle = 'rgba(46, 54, 52, 0.22)';
      ctx.fillRect(bx - 33, by - 36, 66, 72);
      // Elevated vertical bridge deck
      ctx.fillStyle = '#ddd0b6';
      ctx.fillRect(bx - 25, by - 40, 50, 80);
      // Stone bridge parapets flanking left & right edges
      ctx.fillStyle = '#7c705c';
      ctx.fillRect(bx - 29, by - 42, 6, 84);
      ctx.fillRect(bx + 23, by - 42, 6, 84);
      // Corner bridge stone finials (4 warm amber lantern posts)
      const posts = [
        [bx - 26, by - 40],
        [bx + 26, by - 40],
        [bx - 26, by + 40],
        [bx + 26, by + 40],
      ] as const;
      for (let i = 0; i < posts.length; i++) {
        const [px, py] = posts[i]!;
        ctx.fillStyle = '#c88a1c';
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Road sleepers & directional chevrons
    const step = 76;
    for (let dist = 54; dist < mapDef.totalLength - 50; dist += step) {
      const sample = sampleMapPath(mapId, dist);
      const cos = Math.cos(sample.angle);
      const sin = Math.sin(sample.angle);
      const nx = -sin;
      const ny = cos;

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(155, 142, 120, 0.35)';
      ctx.beginPath();
      ctx.moveTo(sample.x - nx * 20, sample.y - ny * 20);
      ctx.lineTo(sample.x + nx * 20, sample.y + ny * 20);
      ctx.stroke();

      if (Math.floor(dist / step) % 2 === 0) {
        const tipX = sample.x + cos * 6;
        const tipY = sample.y + sin * 6;
        const backX = sample.x - cos * 4;
        const backY = sample.y - sin * 4;
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(120, 108, 88, 0.48)';
        ctx.beginPath();
        ctx.moveTo(backX + nx * 5, backY + ny * 5);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(backX - nx * 5, backY - ny * 5);
        ctx.stroke();
      }
    }

    // 7. Entry gate & label
    const entry = waypoints[0]!;
    const second = waypoints[1] ?? entry;
    const verticalEntry = Math.abs(second.y - entry.y) > Math.abs(second.x - entry.x);
    const goingUp = verticalEntry && second.y < entry.y;
    ctx.fillStyle = 'rgba(39, 36, 34, 0.92)';
    ctx.strokeStyle = '#6e6454';
    ctx.lineWidth = 2;
    if (verticalEntry) {
      traceRoundedRect(ctx, entry.x - 30, goingUp ? entry.y - 4 : entry.y - 24, 60, 28, 6);
    } else {
      traceRoundedRect(ctx, entry.x - 24, entry.y - 30, 28, 60, 6);
    }
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.fillStyle = '#463f35';
    ctx.font = 'bold 12px "Noto Serif SC", "Microsoft YaHei", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      '入山关',
      verticalEntry ? entry.x : entry.x - 10,
      goingUp ? entry.y + 38 : verticalEntry ? entry.y - 38 : entry.y - 42,
    );

    // 8. Exit gate seal & labels
    ctx.fillStyle = '#f6efe0';
    ctx.beginPath();
    ctx.arc(gateCenter.x, gateCenter.y, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(31, 138, 140, 0.9)';
    ctx.beginPath();
    ctx.arc(gateCenter.x, gateCenter.y, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(200, 138, 28, 0.85)';
    ctx.beginPath();
    ctx.arc(gateCenter.x, gateCenter.y, 20, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#1f8a8c';
    ctx.font = 'bold 19px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText('阵', gateCenter.x, gateCenter.y + 1);

    ctx.fillStyle = '#1f6a6c';
    ctx.font = 'bold 12px "Noto Serif SC", "Microsoft YaHei", serif';
    ctx.fillText(
      '封山阵眼',
      gateCenter.x,
      mapId === 'ink_spiral' ? gateCenter.y + 42 : gateCenter.y - 40,
    );
    ctx.restore();
  });

  return key;
}

function createCanvasTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, width, height);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, width, height);
  draw(ctx, width, height);
  tex.refresh();
}

export function generateProceduralTextures(scene: Phaser.Scene): void {
  // Paper grain background tile (128x128)
  createCanvasTexture(scene, 'paper_grain', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#efe7d6';
    ctx.fillRect(0, 0, w, h);
    let s = 0x51a3f291;
    const next = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 240; i++) {
      const x = next() * w;
      const y = next() * h;
      const len = 2 + next() * 6;
      const alpha = 0.03 + next() * 0.05;
      ctx.strokeStyle =
        i % 2 === 0 ? `rgba(122, 108, 86, ${alpha})` : `rgba(255, 250, 238, ${alpha + 0.03})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (next() - 0.5) * 2.2);
      ctx.stroke();
    }
  });

  // 3 Terrain Rune Slot Plinths (92x92)
  const terrains: TerrainType[] = ['highland', 'choke', 'spring'];
  for (const terrain of terrains) {
    createCanvasTexture(scene, slotTextureKey(terrain), 92, 92, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;

      ctx.fillStyle = 'rgba(54, 46, 36, 0.18)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 6, 36, 29, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawOctagon = (r: number) => {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = Math.PI / 8 + (i * Math.PI) / 4;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      drawOctagon(35);
      ctx.fillStyle =
        terrain === 'highland' ? '#ded3be' : terrain === 'choke' ? '#d8c9b8' : '#d2ded8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#6c6252';
      ctx.stroke();

      drawOctagon(25);
      ctx.fillStyle = '#f5eedc';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle =
        terrain === 'highland' ? '#b88424' : terrain === 'choke' ? '#ba4b34' : '#248583';
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle =
        terrain === 'highland'
          ? 'rgba(184,132,36,0.58)'
          : terrain === 'choke'
            ? 'rgba(186,75,52,0.58)'
            : 'rgba(36,133,131,0.6)';
      ctx.lineWidth = 1.6;

      if (terrain === 'highland') {
        ctx.beginPath();
        ctx.moveTo(-11, 7);
        ctx.lineTo(0, -11);
        ctx.lineTo(11, 7);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-15, 11);
        ctx.lineTo(15, 11);
        ctx.stroke();
      } else if (terrain === 'choke') {
        ctx.beginPath();
        ctx.moveTo(-12, -10);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-12, 10);
        ctx.moveTo(12, -10);
        ctx.lineTo(4, 0);
        ctx.lineTo(12, 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(36,133,131,0.55)';
        ctx.fill();
      }
      ctx.restore();
    });
  }

  // Enlarged carved hero statue silhouettes (96x96) for all registered heroes
  const seenHeroKeys = new Set<string>();
  const heroConfigs: { silhouette: HeroSilhouette; color: RuneColor }[] = [];
  for (const def of Object.values(HERO_DEFS)) {
    const k = heroTextureKey(def.silhouette, def.color);
    if (!seenHeroKeys.has(k)) {
      seenHeroKeys.add(k);
      heroConfigs.push({ silhouette: def.silhouette, color: def.color });
    }
  }

  for (const cfg of heroConfigs) {
    const pal = RUNE_PALETTE[cfg.color];
    createCanvasTexture(scene, heroTextureKey(cfg.silhouette, cfg.color), 96, 96, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2 + 10;

      // Ground rune aura glow
      const grad = ctx.createRadialGradient(cx, cy + 4, 6, cx, cy + 4, 34);
      grad.addColorStop(0, `${pal.soft}90`);
      grad.addColorStop(0.6, `${pal.css}30`);
      grad.addColorStop(1, `${pal.css}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 34, 0, Math.PI * 2);
      ctx.fill();

      // Heavy carved pedestal disc
      ctx.fillStyle = '#36302a';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 20, 22, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.soft;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#211d19';
      ctx.strokeStyle = '#f8f1e2';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';

      if (cfg.silhouette === 'halberd') {
        ctx.beginPath();
        ctx.moveTo(cx - 15, cy + 18);
        ctx.lineTo(cx - 12, cy - 6);
        ctx.lineTo(cx - 21, cy - 13);
        ctx.lineTo(cx - 10, cy - 20);
        ctx.lineTo(cx + 9, cy - 20);
        ctx.lineTo(cx + 19, cy - 12);
        ctx.lineTo(cx + 12, cy - 5);
        ctx.lineTo(cx + 14, cy + 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx - 1, cy - 26, 8.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy - 30);
        ctx.lineTo(cx - 14, cy - 40);
        ctx.lineTo(cx - 4, cy - 33);
        ctx.moveTo(cx + 6, cy - 30);
        ctx.lineTo(cx + 12, cy - 40);
        ctx.lineTo(cx + 2, cy - 33);
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.strokeStyle = '#3d3428';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(cx + 15, cy + 21);
        ctx.lineTo(cx + 20, cy - 42);
        ctx.stroke();
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#fff3cf';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + 20, cy - 46);
        ctx.lineTo(cx + 35, cy - 31);
        ctx.quadraticCurveTo(cx + 28, cy - 22, cx + 19, cy - 20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = pal.soft;
        ctx.fillRect(cx - 4, cy - 14, 7, 17);
      } else if (cfg.silhouette === 'lantern') {
        ctx.beginPath();
        ctx.moveTo(cx - 18, cy + 18);
        ctx.quadraticCurveTo(cx - 15, cy - 2, cx - 19, cy - 14);
        ctx.lineTo(cx - 9, cy - 19);
        ctx.lineTo(cx + 9, cy - 19);
        ctx.lineTo(cx + 19, cy - 12);
        ctx.quadraticCurveTo(cx + 14, cy - 1, cx + 17, cy + 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy - 26, 7.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy - 31);
        ctx.lineTo(cx + 12, cy - 31);
        ctx.stroke();

        ctx.strokeStyle = '#3d3428';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(cx - 15, cy + 18);
        ctx.lineTo(cx - 23, cy - 30);
        ctx.lineTo(cx - 13, cy - 36);
        ctx.stroke();

        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#fff2d8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy - 29);
        ctx.lineTo(cx - 31, cy - 17);
        ctx.lineTo(cx - 22, cy - 5);
        ctx.lineTo(cx - 13, cy - 17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff9df';
        ctx.beginPath();
        ctx.arc(cx - 22, cy - 17, 3.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = pal.soft;
        ctx.fillRect(cx + 14, cy - 28, 6, 16);
      } else if (cfg.silhouette === 'brush') {
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy - 20, 21, Math.PI * 0.92, Math.PI * 2.08);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(cx - 17, cy + 18);
        ctx.lineTo(cx - 15, cy - 12);
        ctx.lineTo(cx, cy - 20);
        ctx.lineTo(cx + 15, cy - 12);
        ctx.lineTo(cx + 17, cy + 18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f8f1e2';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy - 26, 7.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy - 35, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#3f3932';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(cx - 21, cy + 16);
        ctx.lineTo(cx + 22, cy - 34);
        ctx.stroke();
        ctx.fillStyle = pal.soft;
        ctx.strokeStyle = '#eefdfb';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx + 25, cy - 37, 5.5, 10, Math.PI / 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = pal.css;
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy - 5, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Shared carved-stone torso + distinct oversized weapon silhouette for remaining hero weapons
        ctx.beginPath();
        ctx.moveTo(cx - 16, cy + 18);
        ctx.lineTo(cx - 14, cy - 13);
        ctx.lineTo(cx - 4, cy - 19);
        ctx.lineTo(cx + 4, cy - 19);
        ctx.lineTo(cx + 14, cy - 13);
        ctx.lineTo(cx + 16, cy + 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy - 26, 7.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Distinct weapon per silhouette
        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#fff7e6';
        ctx.lineWidth = 1.8;
        switch (cfg.silhouette) {
          case 'spear':
            ctx.beginPath();
            ctx.moveTo(cx + 14, cy + 20);
            ctx.lineTo(cx + 22, cy - 40);
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 3.2;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx + 23, cy - 48);
            ctx.lineTo(cx + 29, cy - 34);
            ctx.lineTo(cx + 17, cy - 34);
            ctx.closePath();
            ctx.fill();
            break;
          case 'shield':
            ctx.beginPath();
            ctx.moveTo(cx - 28, cy - 18);
            ctx.lineTo(cx - 10, cy - 18);
            ctx.lineTo(cx - 10, cy + 8);
            ctx.lineTo(cx - 19, cy + 18);
            ctx.lineTo(cx - 28, cy + 8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
          case 'fan':
            ctx.beginPath();
            ctx.moveTo(cx + 10, cy - 2);
            ctx.arc(cx + 10, cy - 2, 24, -Math.PI * 0.72, -Math.PI * 0.08);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
          case 'blade':
            ctx.beginPath();
            ctx.moveTo(cx - 22, cy + 10);
            ctx.lineTo(cx + 26, cy - 36);
            ctx.lineTo(cx + 31, cy - 29);
            ctx.lineTo(cx - 15, cy + 15);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
          case 'bell':
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 20, 11, Math.PI, 0);
            ctx.lineTo(cx + 34, cy - 2);
            ctx.lineTo(cx + 10, cy - 2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
          case 'mirror':
            ctx.beginPath();
            ctx.arc(cx, cy - 26, 20, 0, Math.PI * 2);
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 16, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            break;
          case 'bow':
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 3.4;
            ctx.beginPath();
            ctx.arc(cx + 14, cy - 8, 24, -Math.PI * 0.45, Math.PI * 0.45);
            ctx.stroke();
            ctx.strokeStyle = '#fff5dc';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx + 18, cy - 31);
            ctx.lineTo(cx + 18, cy + 15);
            ctx.stroke();
            break;
          case 'needle':
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 2.4;
            for (const dy of [-26, -16, -6]) {
              ctx.beginPath();
              ctx.moveTo(cx + 12, cy + dy);
              ctx.lineTo(cx + 34, cy + dy - 8);
              ctx.stroke();
            }
            break;
          case 'drum':
            ctx.beginPath();
            ctx.arc(cx - 22, cy - 6, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff3d2';
            ctx.beginPath();
            ctx.arc(cx - 22, cy - 6, 6, 0, Math.PI * 2);
            ctx.fill();
            break;
          case 'censer':
            ctx.beginPath();
            ctx.ellipse(cx + 22, cy - 6, 12, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(cx + 22, cy - 16);
            ctx.quadraticCurveTo(cx + 14, cy - 26, cx + 24, cy - 36);
            ctx.stroke();
            break;
          case 'orb':
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 22, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(cx + 22, cy - 22, 16, 6, -0.4, 0, Math.PI * 2);
            ctx.stroke();
            break;
          case 'gourd':
            ctx.beginPath();
            ctx.arc(cx - 22, cy - 2, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(cx - 22, cy - 15, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            break;
          case 'shuttle':
            ctx.beginPath();
            ctx.moveTo(cx + 24, cy - 34);
            ctx.quadraticCurveTo(cx + 34, cy - 16, cx + 24, cy + 2);
            ctx.quadraticCurveTo(cx + 14, cy - 16, cx + 24, cy - 34);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx + 24, cy - 16, 4.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx + 14, cy - 24);
            ctx.quadraticCurveTo(cx + 24, cy - 16, cx + 34, cy - 8);
            ctx.stroke();
            break;
          case 'feather':
            ctx.beginPath();
            ctx.moveTo(cx + 32, cy - 38);
            ctx.quadraticCurveTo(cx + 14, cy - 28, cx + 10, cy + 4);
            ctx.quadraticCurveTo(cx + 26, cy - 6, cx + 32, cy - 38);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx + 12, cy + 4);
            ctx.quadraticCurveTo(cx + 20, cy - 16, cx + 30, cy - 34);
            ctx.stroke();
            break;
          case 'flute':
            ctx.fillRect(cx + 20, cy - 38, 6, 48);
            ctx.strokeRect(cx + 20, cy - 38, 6, 48);
            ctx.fillStyle = pal.soft;
            for (const dy of [-28, -20, -12, -4]) {
              ctx.beginPath();
              ctx.arc(cx + 23, cy + dy, 1.4, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.strokeStyle = pal.soft;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(cx + 26, cy - 30);
            ctx.quadraticCurveTo(cx + 34, cy - 22, cx + 31, cy - 10);
            ctx.stroke();
            break;
          case 'brazier':
            // Carved bronze tripod furnace ("赤铜重鼎") with twin ears & ember glow
            ctx.beginPath();
            ctx.moveTo(cx - 30, cy - 12);
            ctx.lineTo(cx - 10, cy - 12);
            ctx.lineTo(cx - 13, cy + 4);
            ctx.lineTo(cx - 27, cy + 4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx - 26, cy + 4);
            ctx.lineTo(cx - 28, cy + 12);
            ctx.moveTo(cx - 20, cy + 4);
            ctx.lineTo(cx - 20, cy + 12);
            ctx.moveTo(cx - 14, cy + 4);
            ctx.lineTo(cx - 12, cy + 12);
            ctx.stroke();
            ctx.fillStyle = pal.soft;
            ctx.beginPath();
            ctx.moveTo(cx - 25, cy - 13);
            ctx.quadraticCurveTo(cx - 20, cy - 29, cx - 15, cy - 13);
            ctx.closePath();
            ctx.fill();
            break;
          case 'astrolabe':
            // Xuanji jade-frost astrolabe rings ("璇玑冰枢") with high-contrast ink-jade rims & 4-point star needle
            ctx.fillStyle = 'rgba(31, 138, 140, 0.22)';
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 12, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = pal.css;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 12, 13, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.ellipse(cx + 22, cy - 12, 13, 5.5, Math.PI / 5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(cx + 22, cy - 12, 13, 5.5, -Math.PI / 5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = pal.soft;
            ctx.strokeStyle = '#fff7e6';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx + 22, cy - 23);
            ctx.lineTo(cx + 25.5, cy - 15.5);
            ctx.lineTo(cx + 33, cy - 12);
            ctx.lineTo(cx + 25.5, cy - 8.5);
            ctx.lineTo(cx + 22, cy - 1);
            ctx.lineTo(cx + 18.5, cy - 8.5);
            ctx.lineTo(cx + 11, cy - 12);
            ctx.lineTo(cx + 18.5, cy - 15.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff7e6';
            ctx.beginPath();
            ctx.arc(cx + 22, cy - 12, 2.2, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
      }
    });
  }

  // Enlarged, sharply distinct ink-spirit enemies (pre-baked for 400-enemy pooling)
  // 1. 墨行魅 (ink_runner): 60x60 agile twin-eared ink fox/wisp with sweeping brush tail
  createCanvasTexture(scene, enemyTextureKey('ink_runner'), 60, 60, (ctx, w, h) => {
    const cx = w / 2 + 2;
    const cy = h / 2;

    // Ground ink shadow
    ctx.fillStyle = 'rgba(20, 22, 26, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 3, 21, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping bifurcated ink-brush tail trailing behind (-X)
    ctx.fillStyle = '#181a1f';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 6);
    ctx.quadraticCurveTo(cx - 19, cy - 15, cx - 28, cy - 7);
    ctx.quadraticCurveTo(cx - 19, cy - 2, cx - 15, cy);
    ctx.quadraticCurveTo(cx - 19, cy + 2, cx - 28, cy + 7);
    ctx.quadraticCurveTo(cx - 19, cy + 15, cx - 6, cy + 6);
    ctx.closePath();
    ctx.fill();

    // Sleek lunging fox-wisp body + sharp twin ears facing +X
    ctx.beginPath();
    ctx.moveTo(cx + 20, cy);
    ctx.lineTo(cx + 9, cy - 9);
    ctx.lineTo(cx + 11, cy - 19); // left sharp brush ear
    ctx.lineTo(cx + 1, cy - 11);
    ctx.quadraticCurveTo(cx - 10, cy - 10, cx - 13, cy);
    ctx.quadraticCurveTo(cx - 10, cy + 10, cx + 1, cy + 11);
    ctx.lineTo(cx + 11, cy + 19); // right sharp brush ear
    ctx.lineTo(cx + 9, cy + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner dry-brush ink highlight stripe
    ctx.strokeStyle = 'rgba(245, 237, 218, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy);
    ctx.lineTo(cx + 5, cy);
    ctx.stroke();

    // Fierce slanting parchment-gold eyes
    ctx.fillStyle = '#f8efd4';
    ctx.beginPath();
    ctx.moveTo(cx + 13, cy - 2.5);
    ctx.lineTo(cx + 7, cy - 6.5);
    ctx.lineTo(cx + 8, cy - 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 13, cy + 2.5);
    ctx.lineTo(cx + 7, cy + 6.5);
    ctx.lineTo(cx + 8, cy + 2.2);
    ctx.closePath();
    ctx.fill();
  });

  // 2. 石甲魅 (stone_brute): 78x78 towering horned ink-rock golem with heavy angular armor plates
  createCanvasTexture(scene, enemyTextureKey('stone_brute'), 78, 78, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;

    // Heavy stone footprint shadow
    ctx.fillStyle = 'rgba(18, 20, 24, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx - 1, cy + 4, 30, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer jagged armored boulder silhouette facing +X
    ctx.fillStyle = '#1b1d22';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(cx + 26, cy - 9);
    ctx.lineTo(cx + 31, cy - 16); // front upper horn
    ctx.lineTo(cx + 14, cy - 24);
    ctx.lineTo(cx - 10, cy - 26); // massive left stone pauldron
    ctx.lineTo(cx - 26, cy - 16);
    ctx.lineTo(cx - 30, cy);
    ctx.lineTo(cx - 26, cy + 16);
    ctx.lineTo(cx - 10, cy + 26); // massive right stone pauldron
    ctx.lineTo(cx + 14, cy + 24);
    ctx.lineTo(cx + 31, cy + 16); // front lower horn
    ctx.lineTo(cx + 26, cy + 9);
    ctx.lineTo(cx + 29, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Layered stone carapace armor facet
    ctx.fillStyle = '#33363f';
    ctx.strokeStyle = '#8b8374';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 17, cy - 12);
    ctx.lineTo(cx + 17, cy + 12);
    ctx.lineTo(cx - 11, cy + 16);
    ctx.lineTo(cx - 19, cy);
    ctx.lineTo(cx - 11, cy - 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ochre-bronze armor ridge markings (signals heavy armor at a glance)
    ctx.strokeStyle = '#d6a442';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 15);
    ctx.lineTo(cx + 6, cy - 15);
    ctx.moveTo(cx - 9, cy + 15);
    ctx.lineTo(cx + 6, cy + 15);
    ctx.moveTo(cx - 14, cy - 7);
    ctx.lineTo(cx - 14, cy + 7);
    ctx.stroke();

    // Glowing slit visor eyes
    ctx.fillStyle = '#f9eed2';
    ctx.fillRect(cx + 15, cy - 8, 6, 3.8);
    ctx.fillRect(cx + 15, cy + 4.2, 6, 3.8);
  });

  // 3. 风纸蛾 (gale_moth): 64x64 origami flying ink-paper moth with wide swept wings
  createCanvasTexture(scene, enemyTextureKey('gale_moth'), 64, 64, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(20, 24, 28, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 12, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wide twin origami paper wings spanning ±Y
    ctx.fillStyle = '#242930';
    ctx.strokeStyle = '#f6eedb';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 16, cy);
    ctx.lineTo(cx + 4, cy - 26);
    ctx.lineTo(cx - 16, cy - 20);
    ctx.lineTo(cx - 9, cy - 5);
    ctx.lineTo(cx - 20, cy - 11);
    ctx.lineTo(cx - 12, cy);
    ctx.lineTo(cx - 20, cy + 11);
    ctx.lineTo(cx - 9, cy + 5);
    ctx.lineTo(cx - 16, cy + 20);
    ctx.lineTo(cx + 4, cy + 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pale parchment wind veins + cyan wing-eye markings
    ctx.strokeStyle = '#5cd1ca';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - 6);
    ctx.lineTo(cx - 7, cy - 17);
    ctx.moveTo(cx + 4, cy + 6);
    ctx.lineTo(cx - 7, cy + 17);
    ctx.stroke();
    ctx.fillStyle = '#f8efd4';
    ctx.beginPath();
    ctx.arc(cx + 9, cy - 3, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy + 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // 4. 隐雾魅 (mist_shade): 60x60 wispy hooded ink-mist phantom with trailing tendrils
  createCanvasTexture(scene, enemyTextureKey('mist_shade'), 60, 60, (ctx, w, h) => {
    const cx = w / 2 + 2;
    const cy = h / 2;
    ctx.fillStyle = '#1f262e';
    ctx.strokeStyle = '#8ad8d3';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(cx + 18, cy);
    ctx.quadraticCurveTo(cx + 8, cy - 16, cx - 10, cy - 14);
    ctx.lineTo(cx - 24, cy - 10);
    ctx.lineTo(cx - 14, cy - 3);
    ctx.lineTo(cx - 26, cy);
    ctx.lineTo(cx - 14, cy + 3);
    ctx.lineTo(cx - 24, cy + 10);
    ctx.lineTo(cx - 10, cy + 14);
    ctx.quadraticCurveTo(cx + 8, cy + 16, cx + 18, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#6fe6df';
    ctx.beginPath();
    ctx.arc(cx + 9, cy - 4, 2.5, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy + 4, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // 5. 招魂符师 (scroll_summoner): 66x66 hooded ink robe + unfurled summoning scroll & orbiting talismans
  createCanvasTexture(scene, enemyTextureKey('scroll_summoner'), 66, 66, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(20, 22, 26, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 4, 21, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Unfurled paper scroll behind body
    ctx.fillStyle = '#f2e8d2';
    ctx.strokeStyle = '#6e6250';
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 19, cy - 22, 12, 44);
    ctx.strokeRect(cx - 19, cy - 22, 12, 44);

    // Hooded ink cloak
    ctx.fillStyle = '#1b1d24';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 18, cy);
    ctx.lineTo(cx + 4, cy - 16);
    ctx.lineTo(cx - 14, cy - 12);
    ctx.lineTo(cx - 14, cy + 12);
    ctx.lineTo(cx + 4, cy + 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Two orbiting golden summon talismans
    ctx.fillStyle = '#f0c762';
    ctx.fillRect(cx + 8, cy - 24, 9, 5);
    ctx.fillRect(cx + 8, cy + 19, 9, 5);
    ctx.fillStyle = '#f9eed2';
    ctx.fillRect(cx + 8, cy - 5, 4, 3);
    ctx.fillRect(cx + 8, cy + 2, 4, 3);
  });

  // 6. 裂墨魁 (ink_slime): 66x66 twin-lobed dividing ink creature with bright fissure line
  createCanvasTexture(scene, enemyTextureKey('ink_slime'), 66, 66, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(20, 22, 26, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 24, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#191c22';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx + 2, cy - 9, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 2, cy + 9, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Central splitting fissure line
    ctx.strokeStyle = '#e8c468';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy);
    ctx.lineTo(cx - 2, cy - 3);
    ctx.lineTo(cx + 6, cy + 2);
    ctx.lineTo(cx + 15, cy);
    ctx.stroke();

    // Twin pairs of eyes (hints 1 -> 2 split)
    ctx.fillStyle = '#f8efd4';
    ctx.beginPath();
    ctx.arc(cx + 9, cy - 11, 2.4, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy - 6, 2.0, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy + 6, 2.0, 0, Math.PI * 2);
    ctx.arc(cx + 9, cy + 11, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });

  // 7. 青莲医魅 (lotus_mender): 64x64 ink spirit crowned with cyan-jade healing lotus petals
  createCanvasTexture(scene, enemyTextureKey('lotus_mender'), 64, 64, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(24, 72, 70, 0.22)';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    // 6-petal cyan-jade lotus aura
    ctx.fillStyle = '#259691';
    ctx.strokeStyle = '#eafbf8';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, 9.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Inner ink core + bright jade healing crest
    ctx.fillStyle = '#1b1f24';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8ef5eb';
    ctx.fillRect(cx - 2, cy - 6, 4, 12);
    ctx.fillRect(cx - 6, cy - 2, 12, 4);
  });

  // 8. 玄盾龟魅 (ward_turtle): 72x72 hexagonal runed barrier-shell turtle
  createCanvasTexture(scene, enemyTextureKey('ward_turtle'), 72, 72, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(20, 24, 28, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 26, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head protruding +X
    ctx.fillStyle = '#1d2026';
    ctx.strokeStyle = '#efe7d6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx + 22, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hexagonal armored ward shell
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const px = cx - 2 + Math.cos(a) * 23;
      const py = cy + Math.sin(a) * 21;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#242b33';
    ctx.fill();
    ctx.strokeStyle = '#6fe6df';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Inner cyan ward hexagon
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const px = cx - 2 + Math.cos(a) * 12;
      const py = cy + Math.sin(a) * 11;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = '#bfeff0';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });

  // 9. 爆炭魅 (ember_mite): 58x58 spiky ink charcoal beetle with glowing amber-vermilion core
  createCanvasTexture(scene, enemyTextureKey('ember_mite'), 58, 58, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = '#1c1816';
    ctx.strokeStyle = '#f5e4c8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const spikes = 10;
    for (let k = 0; k < spikes * 2; k++) {
      const a = (k * Math.PI) / spikes;
      const r = k % 2 === 0 ? 21 : 13;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing ember core (amber-vermilion, NOT danger-red)
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 11);
    grad.addColorStop(0, '#fff4cc');
    grad.addColorStop(0.55, '#f08a30');
    grad.addColorStop(1, '#c5422c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  });

  // 10. 赤纹巡山魁 (elite_warden): 84x84 horned elite armored mountain warden with gold/vermilion crest
  createCanvasTexture(scene, enemyTextureKey('elite_warden'), 84, 84, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = 'rgba(18, 20, 24, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx - 1, cy + 4, 33, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#18191e';
    ctx.strokeStyle = '#f0c762';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx + 31, cy);
    ctx.lineTo(cx + 22, cy - 13);
    ctx.lineTo(cx + 34, cy - 23);
    ctx.lineTo(cx + 12, cy - 28);
    ctx.lineTo(cx - 14, cy - 30);
    ctx.lineTo(cx - 30, cy - 16);
    ctx.lineTo(cx - 32, cy);
    ctx.lineTo(cx - 30, cy + 16);
    ctx.lineTo(cx - 14, cy + 30);
    ctx.lineTo(cx + 12, cy + 28);
    ctx.lineTo(cx + 34, cy + 23);
    ctx.lineTo(cx + 22, cy + 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vermilion-gold warden crest stripes
    ctx.fillStyle = '#c5422c';
    ctx.fillRect(cx - 16, cy - 14, 18, 28);
    ctx.strokeStyle = '#f6d475';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 16, cy - 14, 18, 28);
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(cx + 14, cy - 9, 7, 4);
    ctx.fillRect(cx + 14, cy + 5, 7, 4);
  });

  // 11. 墨幡魅 (banner_spirit): 68x68 ceremonial ink standard-bearer with vermilion-gold battle banner & aura ring
  createCanvasTexture(scene, enemyTextureKey('banner_spirit'), 68, 68, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Golden aura ring signaling ally-buff radius
    ctx.strokeStyle = 'rgba(240, 199, 98, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.stroke();

    // Cloaked ink spirit silhouette
    ctx.fillStyle = '#1b1d24';
    ctx.strokeStyle = '#f0c762';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(cx + 17, cy);
    ctx.quadraticCurveTo(cx + 8, cy - 17, cx - 14, cy - 13);
    ctx.lineTo(cx - 21, cy);
    ctx.lineTo(cx - 14, cy + 13);
    ctx.quadraticCurveTo(cx + 8, cy + 17, cx + 17, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upright ceremonial pole + vermilion-gold war-banner pennant
    ctx.strokeStyle = '#f6d475';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 23);
    ctx.lineTo(cx - 2, cy + 20);
    ctx.stroke();

    ctx.fillStyle = '#c5422c';
    ctx.strokeStyle = '#fff1c1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 21);
    ctx.lineTo(cx + 21, cy - 13);
    ctx.lineTo(cx + 15, cy - 5);
    ctx.lineTo(cx + 21, cy + 3);
    ctx.lineTo(cx, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // 12. 冲阵角魅 (horn_charger): 70x70 forward-lunging armored ink ram with curved ivory-gold horns
  createCanvasTexture(scene, enemyTextureKey('horn_charger'), 70, 70, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Ground shadow
    ctx.fillStyle = 'rgba(18, 20, 24, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 3, 24, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping forward curved charge horns (ivory-gold)
    ctx.fillStyle = '#f5dfb0';
    ctx.strokeStyle = '#b98324';
    ctx.lineWidth = 1.6;
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + 6, cy + sign * 8);
      ctx.quadraticCurveTo(cx + 22, cy + sign * 22, cx + 31, cy + sign * 9);
      ctx.quadraticCurveTo(cx + 19, cy + sign * 14, cx + 11, cy + sign * 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Compact horned charging body
    ctx.fillStyle = '#1b191d';
    ctx.strokeStyle = '#e06444';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx + 21, cy);
    ctx.lineTo(cx + 10, cy - 15);
    ctx.lineTo(cx - 13, cy - 16);
    ctx.lineTo(cx - 24, cy - 8);
    ctx.lineTo(cx - 20, cy);
    ctx.lineTo(cx - 24, cy + 8);
    ctx.lineTo(cx - 13, cy + 16);
    ctx.lineTo(cx + 10, cy + 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vermilion shoulder ridge + glowing amber eyes
    ctx.fillStyle = '#c5422c';
    ctx.fillRect(cx - 9, cy - 9, 13, 18);
    ctx.fillStyle = '#fff0b3';
    ctx.fillRect(cx + 10, cy - 6, 5, 3);
    ctx.fillRect(cx + 10, cy + 3, 5, 3);
  });

  // ===== 6 Oversized Towering Boss Silhouettes (104x104) =====
  const bossSpecs: readonly {
    id: EnemyId;
    accent: string;
    rim: string;
    shape: 'rocklord' | 'mistqueen' | 'frostgale' | 'healer_king' | 'ember_titan' | 'sovereign';
  }[] = [
    { id: 'boss_w5_rocklord', accent: '#c88a1c', rim: '#f6d475', shape: 'rocklord' },
    { id: 'boss_w10_mistqueen', accent: '#1f8a8c', rim: '#7be8e3', shape: 'mistqueen' },
    { id: 'boss_w15_frostgale', accent: '#2c9aa0', rim: '#c4faf6', shape: 'frostgale' },
    { id: 'boss_w20_healer_king', accent: '#239485', rim: '#99f6e4', shape: 'healer_king' },
    { id: 'boss_w25_ember_titan', accent: '#c5422c', rim: '#f6b352', shape: 'ember_titan' },
    { id: 'boss_w30_ink_sovereign', accent: '#c88a1c', rim: '#fff2c2', shape: 'sovereign' },
  ];

  for (const b of bossSpecs) {
    createCanvasTexture(scene, enemyTextureKey(b.id), 104, 104, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;

      // Ground boss shadow + aura ring
      ctx.fillStyle = 'rgba(18, 20, 24, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx - 2, cy + 5, 42, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = b.rim;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 44, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#17191f';
      ctx.strokeStyle = b.rim;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';

      if (b.shape === 'frostgale') {
        // Giant sweeping ink-roc wings
        ctx.beginPath();
        ctx.moveTo(cx + 38, cy);
        ctx.lineTo(cx + 12, cy - 14);
        ctx.lineTo(cx + 6, cy - 44);
        ctx.lineTo(cx - 24, cy - 34);
        ctx.lineTo(cx - 16, cy - 10);
        ctx.lineTo(cx - 38, cy - 16);
        ctx.lineTo(cx - 26, cy);
        ctx.lineTo(cx - 38, cy + 16);
        ctx.lineTo(cx - 16, cy + 10);
        ctx.lineTo(cx - 24, cy + 34);
        ctx.lineTo(cx + 6, cy + 44);
        ctx.lineTo(cx + 12, cy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.shape === 'mistqueen') {
        // Ceremonial fan veil + twin scroll sleeves
        ctx.beginPath();
        ctx.moveTo(cx + 34, cy);
        ctx.quadraticCurveTo(cx + 18, cy - 36, cx - 22, cy - 34);
        ctx.lineTo(cx - 36, cy - 16);
        ctx.lineTo(cx - 24, cy);
        ctx.lineTo(cx - 36, cy + 16);
        ctx.lineTo(cx - 22, cy + 34);
        ctx.quadraticCurveTo(cx + 18, cy + 36, cx + 34, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.shape === 'healer_king') {
        // 8-petal lotus dharma halo + armored central idol
        ctx.fillStyle = b.accent;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          ctx.save();
          ctx.translate(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#17191f';
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Towering horned monolith (rocklord / ember_titan / ink_sovereign)
        ctx.beginPath();
        ctx.moveTo(cx + 40, cy);
        ctx.lineTo(cx + 28, cy - 16);
        ctx.lineTo(cx + 42, cy - 30);
        ctx.lineTo(cx + 14, cy - 36);
        ctx.lineTo(cx - 16, cy - 38);
        ctx.lineTo(cx - 36, cy - 22);
        ctx.lineTo(cx - 40, cy);
        ctx.lineTo(cx - 36, cy + 22);
        ctx.lineTo(cx - 16, cy + 38);
        ctx.lineTo(cx + 14, cy + 36);
        ctx.lineTo(cx + 42, cy + 30);
        ctx.lineTo(cx + 28, cy + 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Inner boss seal emblem
      ctx.fillStyle = b.accent;
      ctx.beginPath();
      ctx.arc(cx - 4, cy, b.shape === 'sovereign' ? 16 : 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = b.rim;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Piercing glowing boss eyes
      ctx.fillStyle = '#fff9df';
      ctx.fillRect(cx + 16, cy - 11, 9, 4.5);
      ctx.fillRect(cx + 16, cy + 6.5, 9, 4.5);
    });
  }

  // Bold, unmistakable flying talisman projectiles (44x28, aligned along +X)
  const colors: RuneColor[] = ['cyan', 'gold', 'vermilion'];
  for (const color of colors) {
    const pal = RUNE_PALETTE[color];
    createCanvasTexture(scene, projectileTextureKey(color), 44, 28, (ctx, w, h) => {
      const cx = w / 2 + 4;
      const cy = h / 2;

      // Soft outer halo (fits cleanly inside 44x28 canvas)
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 14);
      grad.addColorStop(0, '#fffdf5');
      grad.addColorStop(0.45, `${pal.soft}cc`);
      grad.addColorStop(1, `${pal.css}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();

      // Tail wake
      ctx.fillStyle = `${pal.soft}b8`;
      ctx.beginPath();
      ctx.moveTo(cx - 2, cy - 4.5);
      ctx.lineTo(2, cy);
      ctx.lineTo(cx - 2, cy + 4.5);
      ctx.closePath();
      ctx.fill();

      if (color === 'gold') {
        // Sharp golden lance dart
        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#fff9e6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(w - 2, cy);
        ctx.lineTo(cx - 5, cy - 6.5);
        ctx.lineTo(cx - 11, cy);
        ctx.lineTo(cx - 5, cy + 6.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (color === 'vermilion') {
        // Blazing fire paper-talisman diamond + flame core
        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#fff2d2';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(w - 3, cy);
        ctx.lineTo(cx + 1, cy - 8);
        ctx.lineTo(cx - 12, cy - 4);
        ctx.lineTo(cx - 9, cy);
        ctx.lineTo(cx - 12, cy + 4);
        ctx.lineTo(cx + 1, cy + 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Crystalline cyan frost quill
        ctx.fillStyle = pal.css;
        ctx.strokeStyle = '#eefeff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(w - 2, cy);
        ctx.lineTo(cx - 2, cy - 7);
        ctx.lineTo(cx - 12, cy);
        ctx.lineTo(cx - 2, cy + 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Bright incandescent core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx + 3, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Pre-baked pooled VFX & enemy-overlay textures (replaces per-enemy Graphics circles for 400-enemy @ 60fps)
  createCanvasTexture(scene, 'ui_pixel', 4, 4, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });

  createCanvasTexture(scene, 'vfx_ring', 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'vfx_ring_fill', 128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 60);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'vfx_danger_ring', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = '#d92626';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'vfx_armor_break_ring', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = '#f0c762';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'vfx_vuln_tri', 16, 14, (ctx) => {
    ctx.fillStyle = '#38b6b0';
    ctx.strokeStyle = '#f7f1e3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, 12);
    ctx.lineTo(2, 2);
    ctx.lineTo(14, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // Pre-colored hero energy ring track, star-tier auras & directional/star pips (zero Earcut / WebGL+Canvas2D identical)
  createCanvasTexture(scene, 'hero_ring_track', 80, 80, (ctx, w, h) => {
    ctx.strokeStyle = 'rgba(59, 53, 46, 0.22)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 35, 0, Math.PI * 2);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'hero_star2_aura', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 45);
    grad.addColorStop(0, 'rgba(240, 199, 98, 0.0)');
    grad.addColorStop(0.62, 'rgba(240, 199, 98, 0.26)');
    grad.addColorStop(0.88, 'rgba(200, 138, 28, 0.42)');
    grad.addColorStop(1, 'rgba(200, 138, 28, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 45, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(240, 199, 98, 0.78)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, 39, 0, Math.PI * 2);
    ctx.stroke();

    // 4 cardinal gold crests so 2-star heroes read immediately on the board
    ctx.fillStyle = '#f6d475';
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const px = cx + Math.cos(a) * 41;
      const py = cy + Math.sin(a) * 41;
      ctx.beginPath();
      ctx.arc(px, py, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  createCanvasTexture(scene, 'hero_star3_aura', 104, 104, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 22, cx, cy, 49);
    grad.addColorStop(0, 'rgba(92, 209, 202, 0.08)');
    grad.addColorStop(0.55, 'rgba(240, 199, 98, 0.34)');
    grad.addColorStop(0.85, 'rgba(246, 212, 117, 0.54)');
    grad.addColorStop(1, 'rgba(240, 199, 98, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 49, 0, Math.PI * 2);
    ctx.fill();

    // Outer radiant gold ring + inner jade-gold bagua octagon
    ctx.strokeStyle = 'rgba(246, 212, 117, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 43, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(92, 209, 202, 0.76)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const px = cx + Math.cos(a) * 39;
      const py = cy + Math.sin(a) * 39;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#fff3c4';
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const tipX = cx + Math.cos(a) * 46;
      const tipY = cy + Math.sin(a) * 46;
      ctx.beginPath();
      ctx.arc(tipX, tipY, k % 2 === 0 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Layered enemy status rims (pooled 2-triangle sprites for freeze, burn & ward shield)
  createCanvasTexture(scene, 'vfx_shield_rim', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 26, cx, cy, 44);
    grad.addColorStop(0, 'rgba(111, 230, 223, 0.04)');
    grad.addColorStop(0.76, 'rgba(111, 230, 223, 0.24)');
    grad.addColorStop(1, 'rgba(111, 230, 223, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(111, 230, 223, 0.88)';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle upper-left jade ward gleam arc
    ctx.strokeStyle = 'rgba(235, 255, 254, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, -Math.PI * 0.82, -Math.PI * 0.24);
    ctx.stroke();
  });

  createCanvasTexture(scene, 'vfx_freeze_rim', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = '#7be8e3';
    ctx.lineWidth = 3.8;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      const px = cx + Math.cos(a) * 40;
      const py = cy + Math.sin(a) * 40;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // 6 crisp frost-crystal corner spikes
    ctx.strokeStyle = '#e8ffff';
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 35, cy + Math.sin(a) * 35);
      ctx.lineTo(cx + Math.cos(a) * 45, cy + Math.sin(a) * 45);
      ctx.stroke();
    }
  });

  createCanvasTexture(scene, 'vfx_burn_rim', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(232, 92, 46, 0.9)';
    ctx.lineWidth = 3.6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 subtle ember sparks around circumference
    ctx.fillStyle = '#ffd066';
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const bx = cx + Math.cos(a) * 41;
      const by = cy + Math.sin(a) * 41;
      ctx.beginPath();
      ctx.arc(bx, by, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Active horn_charger sprint wake (+X oriented, vivid amber-orange distinct from DANGER_RED)
  createCanvasTexture(scene, 'vfx_charge_wake', 96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;

    // Soft forward-biased amber rush glow
    const grad = ctx.createRadialGradient(cx + 10, cy, 8, cx + 6, cy, 42);
    grad.addColorStop(0, 'rgba(255, 224, 138, 0.22)');
    grad.addColorStop(0.62, 'rgba(255, 140, 26, 0.26)');
    grad.addColorStop(1, 'rgba(255, 140, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + 6, cy, 42, 0, Math.PI * 2);
    ctx.fill();

    // Forward rush bow arc (+X side)
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ff8c1a';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.arc(cx + 2, cy, 37, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();

    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx + 4, cy, 36, -Math.PI * 0.34, Math.PI * 0.34);
    ctx.stroke();

    // Twin trailing speed chevrons pointing +X
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 140, 26, 0.85)';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(11, cy - 17);
    ctx.lineTo(25, cy);
    ctx.lineTo(11, cy + 17);
    ctx.stroke();

    ctx.strokeStyle = '#ff8c1a';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(22, cy - 22);
    ctx.lineTo(38, cy);
    ctx.lineTo(22, cy + 22);
    ctx.stroke();

    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(23, cy - 20);
    ctx.lineTo(37, cy);
    ctx.lineTo(23, cy + 20);
    ctx.stroke();

    // Flanking horizontal rush streaks
    ctx.strokeStyle = 'rgba(255, 224, 138, 0.78)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(18, cy - 26);
    ctx.lineTo(54, cy - 26);
    ctx.moveTo(18, cy + 26);
    ctx.lineTo(54, cy + 26);
    ctx.stroke();
  });

  // Active banner_spirit 145px shield/haste aura (r=120px base -> scale 145/120 for exact 145px in 2 tris)
  createCanvasTexture(scene, 'vfx_banner_aura', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = 120;

    // Soft warm-gold radial tint
    const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, r);
    grad.addColorStop(0, 'rgba(240, 199, 98, 0.03)');
    grad.addColorStop(0.68, 'rgba(240, 199, 98, 0.08)');
    grad.addColorStop(0.92, 'rgba(232, 184, 75, 0.18)');
    grad.addColorStop(1, 'rgba(232, 184, 75, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp 1.6px dashed golden perimeter at exact r=120
    ctx.strokeStyle = 'rgba(218, 158, 36, 0.88)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 8 subtle cardinal & diagonal range ticks
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const isCardinal = k % 2 === 0;
      const inner = isCardinal ? r - 8 : r - 5;
      const outer = isCardinal ? r + 3 : r + 2;
      ctx.strokeStyle = isCardinal ? 'rgba(246, 212, 117, 0.94)' : 'rgba(232, 184, 75, 0.72)';
      ctx.lineWidth = isCardinal ? 1.8 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
  });

  // Prebaked ink-wash impact chop seals (baked ONCE at scene init -> zero runtime Canvas2D text uploads!)
  const sealSpecs: readonly {
    key: string;
    label: string;
    bg: string;
    border: string;
    innerBorder: string;
    textColor: string;
    dashed?: boolean;
    cracked?: boolean;
  }[] = [
    {
      key: 'vfx_seal_perfect',
      label: '绝机',
      bg: 'rgba(184, 41, 30, 0.93)',
      border: '#f3cb6a',
      innerBorder: 'rgba(255, 241, 200, 0.72)',
      textColor: '#fff6dc',
    },
    {
      key: 'vfx_seal_interrupt',
      label: '破招',
      bg: 'rgba(168, 22, 22, 0.96)',
      border: '#fff0c8',
      innerBorder: '#f0c762',
      textColor: '#fff9ea',
    },
    {
      key: 'vfx_seal_conflict',
      label: '冲突',
      bg: 'rgba(72, 65, 58, 0.9)',
      border: '#c2b6a3',
      innerBorder: 'rgba(218, 208, 192, 0.55)',
      textColor: '#ece4d5',
      dashed: true,
      cracked: true,
    },
  ];

  for (const spec of sealSpecs) {
    createCanvasTexture(scene, spec.key, 76, 48, (ctx, w, h) => {
      // Soft shadow beneath carved chop seal
      ctx.fillStyle = 'rgba(26, 20, 16, 0.28)';
      traceRoundedRect(ctx, 5, 6, w - 8, h - 8, 7);
      ctx.fill();

      // Main carved seal body
      ctx.fillStyle = spec.bg;
      traceRoundedRect(ctx, 3, 3, w - 8, h - 8, 7);
      ctx.fill();

      // Outer border
      ctx.strokeStyle = spec.border;
      ctx.lineWidth = 2.6;
      if (spec.dashed) ctx.setLineDash([7, 4]);
      traceRoundedRect(ctx, 3, 3, w - 8, h - 8, 7);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner fine seal-frame hairline
      ctx.strokeStyle = spec.innerBorder;
      ctx.lineWidth = 1.1;
      traceRoundedRect(ctx, 7, 7, w - 16, h - 16, 4);
      ctx.stroke();

      // Diagonal fracture hairline on conflict seal
      if (spec.cracked) {
        ctx.strokeStyle = 'rgba(246, 238, 224, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(w - 14, 7);
        ctx.lineTo(w * 0.52, h * 0.5);
        ctx.lineTo(14, h - 9);
        ctx.stroke();
      }

      // Bold carved seal characters
      ctx.fillStyle = spec.textColor;
      ctx.font = 'bold 21px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.label, (w - 2) / 2, (h - 2) / 2 + 1);
    });
  }

  const dotColors: readonly [string, string, number][] = [
    ['ui_dot_cyan', 'rgba(31, 138, 140, 0.9)', 3.6],
    ['ui_dot_gold', 'rgba(200, 138, 28, 0.9)', 3.6],
    ['ui_dot_vermilion', 'rgba(197, 66, 44, 0.9)', 3.6],
    ['ui_dot_star', 'rgba(240, 199, 98, 0.98)', 3.3],
  ];
  for (const [key, fillStyle, radius] of dotColors) {
    createCanvasTexture(scene, key, 12, 12, (ctx, w, h) => {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}
