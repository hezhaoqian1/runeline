import Phaser from 'phaser';
import type { EnemyId, HeroSilhouette, RuneColor, TerrainType } from '../sim';

export const RUNE_PALETTE: Readonly<Record<RuneColor, { hex: number; css: string; soft: string }>> = {
  cyan: { hex: 0x1f8a8c, css: '#1f8a8c', soft: '#5cd1ca' },
  gold: { hex: 0xc88a1c, css: '#c88a1c', soft: '#f0c762' },
  vermilion: { hex: 0xc5422c, css: '#c5422c', soft: '#ee7559' },
};

export function heroTextureKey(silhouette: HeroSilhouette, color: RuneColor): string {
  return `hero_${silhouette}_${color}`;
}

export function enemyTextureKey(type: EnemyId): string {
  return `enemy_${type}`;
}

export function slotTextureKey(terrain: TerrainType): string {
  return `slot_${terrain}`;
}

export function projectileTextureKey(color: RuneColor): string {
  return `proj_${color}`;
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
    // Deterministic fiber speckles (no Math.random)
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
      ctx.strokeStyle = i % 2 === 0 ? `rgba(122, 108, 86, ${alpha})` : `rgba(255, 250, 238, ${alpha + 0.03})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (next() - 0.5) * 2.2);
      ctx.stroke();
    }
  });

  // 3 Terrain Rune Slot Plinths (88x88)
  const terrains: TerrainType[] = ['highland', 'choke', 'spring'];
  for (const terrain of terrains) {
    createCanvasTexture(scene, slotTextureKey(terrain), 88, 88, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;

      // Ground drop shadow
      ctx.fillStyle = 'rgba(54, 46, 36, 0.16)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 5, 34, 28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Octagonal carved mountain stone plinth
      const drawOctagon = (r: number) => {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 8) + (i * Math.PI) / 4;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      drawOctagon(33);
      ctx.fillStyle = terrain === 'highland' ? '#ded3be' : terrain === 'choke' ? '#d8c9b8' : '#d2ded8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#6c6252';
      ctx.stroke();

      // Inner talisman paper seal
      drawOctagon(24);
      ctx.fillStyle = '#f5eedc';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle =
        terrain === 'highland' ? '#b88424' : terrain === 'choke' ? '#ba4b34' : '#248583';
      ctx.stroke();

      // Terrain emblem inside the paper seal
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle =
        terrain === 'highland' ? 'rgba(184,132,36,0.55)' : terrain === 'choke' ? 'rgba(186,75,52,0.55)' : 'rgba(36,133,131,0.58)';
      ctx.lineWidth = 1.5;

      if (terrain === 'highland') {
        // Stepped peak / range reticle
        ctx.beginPath();
        ctx.moveTo(-10, 7);
        ctx.lineTo(0, -10);
        ctx.lineTo(10, 7);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-14, 11);
        ctx.lineTo(14, 11);
        ctx.stroke();
      } else if (terrain === 'choke') {
        // Twin mountain cleft & burst diamond
        ctx.beginPath();
        ctx.moveTo(-11, -9);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-11, 9);
        ctx.moveTo(11, -9);
        ctx.lineTo(4, 0);
        ctx.lineTo(11, 9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Concentric spring ripples
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(36,133,131,0.5)';
        ctx.fill();
      }
      ctx.restore();
    });
  }

  // Hero miniature carved statue silhouettes (72x72)
  const heroConfigs: { silhouette: HeroSilhouette; color: RuneColor }[] = [
    { silhouette: 'halberd', color: 'gold' },
    { silhouette: 'lantern', color: 'vermilion' },
    { silhouette: 'brush', color: 'cyan' },
  ];

  for (const cfg of heroConfigs) {
    const pal = RUNE_PALETTE[cfg.color];
    createCanvasTexture(scene, heroTextureKey(cfg.silhouette, cfg.color), 72, 72, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2 + 4;

      // Soft rune aura beneath statue
      const grad = ctx.createRadialGradient(cx, cy + 4, 4, cx, cy + 4, 26);
      grad.addColorStop(0, `${pal.soft}70`);
      grad.addColorStop(1, `${pal.css}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 26, 0, Math.PI * 2);
      ctx.fill();

      // Carved pedestal base
      ctx.fillStyle = '#3c3630';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.soft;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Dark bronze-ink statue body silhouette
      ctx.fillStyle = '#25211e';
      ctx.strokeStyle = '#efe7d6';
      ctx.lineWidth = 1.2;

      if (cfg.silhouette === 'halberd') {
        // Armored sentinel statue + golden crescent polearm
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy + 14);
        ctx.lineTo(cx - 9, cy - 4);
        ctx.lineTo(cx - 14, cy - 8);
        ctx.lineTo(cx - 5, cy - 13);
        ctx.lineTo(cx + 5, cy - 13);
        ctx.lineTo(cx + 12, cy - 7);
        ctx.lineTo(cx + 9, cy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Helmeted head with tall plume crest
        ctx.beginPath();
        ctx.arc(cx, cy - 17, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Gold talisman polearm on right
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx + 12, cy + 15);
        ctx.lineTo(cx + 14, cy - 26);
        ctx.stroke();
        ctx.fillStyle = pal.css;
        ctx.beginPath();
        ctx.moveTo(cx + 14, cy - 27);
        ctx.lineTo(cx + 23, cy - 18);
        ctx.lineTo(cx + 14, cy - 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Chest seal paper slip
        ctx.fillStyle = pal.soft;
        ctx.fillRect(cx - 2.5, cy - 7, 5, 11);
      } else if (cfg.silhouette === 'lantern') {
        // Robed fire-talisman priestess silhouette
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + 14);
        ctx.quadraticCurveTo(cx - 10, cy - 2, cx - 7, cy - 11);
        ctx.lineTo(cx + 7, cy - 11);
        ctx.quadraticCurveTo(cx + 10, cy - 2, cx + 13, cy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crowned head
        ctx.beginPath();
        ctx.arc(cx, cy - 16, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Suspended vermilion talisman brazier lantern
        ctx.strokeStyle = '#3c3630';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy + 13);
        ctx.lineTo(cx - 15, cy - 18);
        ctx.lineTo(cx - 8, cy - 22);
        ctx.stroke();

        ctx.fillStyle = pal.css;
        ctx.beginPath();
        ctx.moveTo(cx - 15, cy - 17);
        ctx.lineTo(cx - 21, cy - 9);
        ctx.lineTo(cx - 15, cy - 1);
        ctx.lineTo(cx - 9, cy - 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff2d0';
        ctx.beginPath();
        ctx.arc(cx - 15, cy - 9, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Floating vermilion paper seal
        ctx.fillStyle = pal.soft;
        ctx.fillRect(cx + 10, cy - 16, 4.5, 11);
      } else {
        // Scholar sage silhouette with giant ink brush & jade inkstone halo
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy - 12, 13, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(cx - 12, cy + 14);
        ctx.lineTo(cx - 10, cy - 8);
        ctx.lineTo(cx, cy - 13);
        ctx.lineTo(cx + 10, cy - 8);
        ctx.lineTo(cx + 12, cy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#efe7d6';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Topknot head
        ctx.beginPath();
        ctx.arc(cx, cy - 16, 5.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Diagonal frost calligraphy brush
        ctx.strokeStyle = '#4c4640';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy + 12);
        ctx.lineTo(cx + 16, cy - 22);
        ctx.stroke();
        ctx.fillStyle = pal.soft;
        ctx.beginPath();
        ctx.ellipse(cx + 17, cy - 23, 3.6, 6.2, Math.PI / 4, 0, Math.PI * 2);
        ctx.fill();

        // Cyan jade inkstone chest emblem
        ctx.fillStyle = pal.css;
        ctx.beginPath();
        ctx.arc(cx, cy - 2, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  // Ink-spirit enemies (pre-baked sprites for smooth 400-enemy pooling)
  createCanvasTexture(scene, enemyTextureKey('ink_runner'), 38, 38, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Ink wash shadow halo
    ctx.fillStyle = 'rgba(20, 22, 26, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Teardrop fluid ink spirit facing +X
    ctx.fillStyle = '#1b1d22';
    ctx.beginPath();
    ctx.moveTo(cx + 12, cy);
    ctx.quadraticCurveTo(cx + 4, cy - 10, cx - 7, cy - 6);
    ctx.quadraticCurveTo(cx - 15, cy - 2, cx - 16, cy);
    ctx.quadraticCurveTo(cx - 15, cy + 2, cx - 7, cy + 6);
    ctx.quadraticCurveTo(cx + 4, cy + 10, cx + 12, cy);
    ctx.closePath();
    ctx.fill();

    // Subtle dry-brush inner highlight & glowing parchment eyes
    ctx.strokeStyle = 'rgba(239, 231, 214, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#efe7d6';
    ctx.beginPath();
    ctx.arc(cx + 4, cy - 2.6, 1.7, 0, Math.PI * 2);
    ctx.arc(cx + 4, cy + 2.6, 1.7, 0, Math.PI * 2);
    ctx.fill();
  });

  createCanvasTexture(scene, enemyTextureKey('stone_brute'), 52, 52, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Ground weight shadow
    ctx.fillStyle = 'rgba(20, 22, 26, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 20, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Angular layered ink-stone armor plates facing +X
    ctx.fillStyle = '#202227';
    ctx.beginPath();
    ctx.moveTo(cx + 18, cy - 5);
    ctx.lineTo(cx + 18, cy + 5);
    ctx.lineTo(cx + 7, cy + 16);
    ctx.lineTo(cx - 13, cy + 14);
    ctx.lineTo(cx - 19, cy);
    ctx.lineTo(cx - 13, cy - 14);
    ctx.lineTo(cx + 7, cy - 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5f5b55';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner stone carapace facet
    ctx.fillStyle = '#34363d';
    ctx.beginPath();
    ctx.moveTo(cx + 10, cy - 8);
    ctx.lineTo(cx + 10, cy + 8);
    ctx.lineTo(cx - 7, cy + 9);
    ctx.lineTo(cx - 11, cy);
    ctx.lineTo(cx - 7, cy - 9);
    ctx.closePath();
    ctx.fill();

    // Pale slit eyes
    ctx.fillStyle = '#efe7d6';
    ctx.fillRect(cx + 9, cy - 5, 3, 2.5);
    ctx.fillRect(cx + 9, cy + 2.5, 3, 2.5);
  });

  // Glowing talisman projectiles (24x24)
  const colors: RuneColor[] = ['cyan', 'gold', 'vermilion'];
  for (const color of colors) {
    const pal = RUNE_PALETTE[color];
    createCanvasTexture(scene, projectileTextureKey(color), 24, 24, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 10);
      grad.addColorStop(0, '#fffaf0');
      grad.addColorStop(0.45, pal.soft);
      grad.addColorStop(1, `${pal.css}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();

      // Small flying paper talisman diamond
      ctx.fillStyle = pal.css;
      ctx.beginPath();
      ctx.moveTo(cx + 7, cy);
      ctx.lineTo(cx, cy - 4);
      ctx.lineTo(cx - 7, cy);
      ctx.lineTo(cx, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff9ec';
      ctx.beginPath();
      ctx.arc(cx + 1, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}
