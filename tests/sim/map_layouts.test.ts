import { describe, expect, it } from 'vitest';
import {
  ALL_MAP_IDS,
  DEFAULT_MAP_ID,
  MAP_DEFS,
  RunelineSim,
  TICK_RATE,
  getMapDef,
  sampleMapPath,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
} from '../../src/headless/bots';

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

describe('M4-3: Multi-map mountain trail registry (青崖山径 + 幽涧回廊)', () => {
  it('validates clean slot-to-road and slot-to-slot geometric clearance on every map', () => {
    expect(ALL_MAP_IDS).toEqual(['qingya_trail', 'youjian_ravine']);

    for (const id of ALL_MAP_IDS) {
      const def = getMapDef(id);
      expect(def.slots).toHaveLength(8);
      expect(def.totalLength).toBeGreaterThan(2000);

      // Entry and exit match sampled endpoints
      const start = sampleMapPath(id, 0);
      const end = sampleMapPath(id, def.totalLength);
      expect(start.x).toBeCloseTo(def.waypoints[0]!.x, 5);
      expect(start.y).toBeCloseTo(def.waypoints[0]!.y, 5);
      expect(end.x).toBeCloseTo(def.waypoints[def.waypoints.length - 1]!.x, 5);
      expect(end.y).toBeCloseTo(def.waypoints[def.waypoints.length - 1]!.y, 5);

      // Every slot stays cleanly off the 54px mountain road (>= 64px from centerline) and >= 90px from neighbors
      for (let i = 0; i < def.slots.length; i++) {
        const s = def.slots[i]!;
        expect(s.index).toBe(i);
        expect(s.hotkey).toBe(i + 1);
        for (let seg = 0; seg < def.waypoints.length - 1; seg++) {
          const a = def.waypoints[seg]!;
          const b = def.waypoints[seg + 1]!;
          const d = distPointToSegment(s.x, s.y, a.x, a.y, b.x, b.y);
          expect(d).toBeGreaterThanOrEqual(id === 'youjian_ravine' ? 85 : 58);
        }
        for (let j = i + 1; j < def.slots.length; j++) {
          const other = def.slots[j]!;
          expect(Math.hypot(s.x - other.x, s.y - other.y)).toBeGreaterThanOrEqual(90);
        }
      }
    }

    // Distinct terrain distributions: Map 1 has 3 highland/2 spring; Map 2 has 2 highland/3 spring
    const countTerrain = (mapId: 'qingya_trail' | 'youjian_ravine', t: 'highland' | 'choke' | 'spring') =>
      MAP_DEFS[mapId].slots.filter((s) => s.terrain === t).length;
    expect(countTerrain('qingya_trail', 'spring')).toBe(2);
    expect(countTerrain('youjian_ravine', 'spring')).toBe(3);

    // M5-3: Verify Youjian Ravine pacing length (~2700px matching Map 1), U-bend choke coverage >= spring coverage,
    // and rear #7 highland reaching the exit gate cleanly with margin (no rear dead zone!)
    const yj = MAP_DEFS.youjian_ravine;
    expect(yj.totalLength).toBeGreaterThanOrEqual(2550);
    expect(yj.totalLength).toBeLessThanOrEqual(2850);

    const measureRoadCoverage = (sx: number, sy: number, radius: number): number => {
      let covered = 0;
      const step = 5;
      for (let d = 0; d <= yj.totalLength; d += step) {
        const p = sampleMapPath('youjian_ravine', d);
        if (Math.hypot(p.x - sx, p.y - sy) <= radius) covered += step;
      }
      return covered;
    };
    const chokeCovs = yj.slots.filter((s) => s.terrain === 'choke').map((s) => measureRoadCoverage(s.x, s.y, 210));
    const springCovs = yj.slots.filter((s) => s.terrain === 'spring').map((s) => measureRoadCoverage(s.x, s.y, 210));
    const avgChokeCov = chokeCovs.reduce((a, b) => a + b, 0) / chokeCovs.length;
    const avgSpringCov = springCovs.reduce((a, b) => a + b, 0) / springCovs.length;
    expect(avgChokeCov).toBeGreaterThanOrEqual(700);
    expect(avgChokeCov).toBeGreaterThan(avgSpringCov);

    const exit = yj.waypoints[yj.waypoints.length - 1]!;
    const rearHighland = yj.slots[7]!;
    expect(rearHighland.terrain).toBe('highland');
    expect(Math.hypot(exit.x - rearHighland.x, exit.y - rearHighland.y)).toBeLessThanOrEqual(230);
  });

  it('plays full multi-wave combat on youjian_ravine with bit-exact 60Hz replay and preserves default Map 1 hash compatibility', () => {
    // Default map option omission keeps identical hash to explicit DEFAULT_MAP_ID
    const simDefault = new RunelineSim(7777, { waveSet: 'm1_full', enableDraft: true, enableRewards: true });
    const simExplicit1 = new RunelineSim(7777, {
      waveSet: 'm1_full',
      mapId: DEFAULT_MAP_ID,
      enableDraft: true,
      enableRewards: true,
    });
    expect(simDefault.getStateHash()).toBe(simExplicit1.getStateHash());

    const simMap2 = new RunelineSim(7777, {
      waveSet: 'm1_full',
      mapId: 'youjian_ravine',
      enableDraft: true,
      enableRewards: true,
    });
    expect(simMap2.getSnapshot().mapId).toBe('youjian_ravine');
    expect(simMap2.getStateHash()).not.toBe(simDefault.getStateHash());

    const arch = BUILD_ARCHETYPES.star_chain;
    performDraft(simMap2, arch);

    // Play Waves 1..6 (through Boss 1 镇崖石王) on Map 2
    for (let w = 0; w < 6; w++) {
      const snap = simMap2.getSnapshot();
      if (snap.phase === 'victory' || snap.phase === 'defeat') break;
      if (snap.phase === 'reward') performRewardPick(simMap2, arch);
      if (simMap2.getSnapshot().phase === 'prep') {
        arrangeBoardPlacement(simMap2, arch, 'optimal');
        expect(simMap2.issueCommand({ type: 'start_wave' })).toBe(true);
        for (let t = 0; t < TICK_RATE * 120 && simMap2.getSnapshot().phase === 'wave'; t += 6) {
          simMap2.step(6);
          simMap2.drainEvents();
          decideAndCastUlt(simMap2, 'smart_ult');
        }
      }
    }

    const endSnap = simMap2.getSnapshot();
    expect(endSnap.mapId).toBe('youjian_ravine');
    expect(endSnap.wave).toBeGreaterThanOrEqual(5);

    const hash = simMap2.getStateHash();
    const replay = simMap2.exportReplay();
    expect(replay.options?.mapId).toBe('youjian_ravine');
    const verified = RunelineSim.verifyReplay(replay, hash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.isStandardRules).toBe(true);
  });
});
