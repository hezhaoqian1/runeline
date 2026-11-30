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

describe('M4-3 / M6-2: Multi-map mountain trail registry (青崖山径 + 幽涧回廊 + 望星雪岭)', () => {
  it('validates clean slot-to-road and slot-to-slot geometric clearance on every map', () => {
    expect(ALL_MAP_IDS).toEqual(['qingya_trail', 'youjian_ravine', 'star_summit']);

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

      // Every slot stays cleanly off the 54px mountain road (>= 85px on Maps 2 & 3, >= 58px on Map 1) and >= 90px from neighbors
      for (let i = 0; i < def.slots.length; i++) {
        const s = def.slots[i]!;
        expect(s.index).toBe(i);
        expect(s.hotkey).toBe(i + 1);
        for (let seg = 0; seg < def.waypoints.length - 1; seg++) {
          const a = def.waypoints[seg]!;
          const b = def.waypoints[seg + 1]!;
          const d = distPointToSegment(s.x, s.y, a.x, a.y, b.x, b.y);
          expect(d).toBeGreaterThanOrEqual(id === 'qingya_trail' ? 58 : 85);
        }
        for (let j = i + 1; j < def.slots.length; j++) {
          const other = def.slots[j]!;
          expect(Math.hypot(s.x - other.x, s.y - other.y)).toBeGreaterThanOrEqual(90);
        }
      }
    }

    // Distinct terrain distributions: Map 1 balanced (3/3/2); Map 2 ult-cycle (2/3/3); Map 3 highland sniper (4/2/2)
    const countTerrain = (
      mapId: 'qingya_trail' | 'youjian_ravine' | 'star_summit',
      t: 'highland' | 'choke' | 'spring',
    ) => MAP_DEFS[mapId].slots.filter((s) => s.terrain === t).length;
    expect(countTerrain('qingya_trail', 'highland')).toBe(3);
    expect(countTerrain('qingya_trail', 'spring')).toBe(2);
    expect(countTerrain('youjian_ravine', 'highland')).toBe(2);
    expect(countTerrain('youjian_ravine', 'spring')).toBe(3);
    expect(countTerrain('star_summit', 'highland')).toBe(4);
    expect(countTerrain('star_summit', 'choke')).toBe(2);
    expect(countTerrain('star_summit', 'spring')).toBe(2);

    // M5-3 & M6-2: Verify Map 2 & Map 3 pacing lengths (~2650-2700px matching Map 1), choke coverage, and rear gate defense
    const measureRoadCoverage = (
      mapId: 'youjian_ravine' | 'star_summit',
      sx: number,
      sy: number,
      radius: number,
    ): number => {
      const def = MAP_DEFS[mapId];
      let covered = 0;
      const step = 5;
      for (let d = 0; d <= def.totalLength; d += step) {
        const p = sampleMapPath(mapId, d);
        if (Math.hypot(p.x - sx, p.y - sy) <= radius) covered += step;
      }
      return covered;
    };

    const yj = MAP_DEFS.youjian_ravine;
    expect(yj.totalLength).toBeGreaterThanOrEqual(2550);
    expect(yj.totalLength).toBeLessThanOrEqual(2850);
    const chokeCovs = yj.slots
      .filter((s) => s.terrain === 'choke')
      .map((s) => measureRoadCoverage('youjian_ravine', s.x, s.y, 210));
    const springCovs = yj.slots
      .filter((s) => s.terrain === 'spring')
      .map((s) => measureRoadCoverage('youjian_ravine', s.x, s.y, 210));
    const avgChokeCov = chokeCovs.reduce((a, b) => a + b, 0) / chokeCovs.length;
    const avgSpringCov = springCovs.reduce((a, b) => a + b, 0) / springCovs.length;
    expect(avgChokeCov).toBeGreaterThanOrEqual(700);
    expect(avgChokeCov).toBeGreaterThan(avgSpringCov);

    const exit = yj.waypoints[yj.waypoints.length - 1]!;
    const rearHighland = yj.slots[7]!;
    expect(rearHighland.terrain).toBe('highland');
    expect(Math.hypot(exit.x - rearHighland.x, exit.y - rearHighland.y)).toBeLessThanOrEqual(230);

    // Map 3 (望星雪岭): matching ~2700px length, every slot >= 580px base road coverage, effective highlands out-cover springs, chokes >= 700px, rear watchtower #8 <= 200px from gate
    const ss = MAP_DEFS.star_summit;
    expect(ss.totalLength).toBeGreaterThanOrEqual(2550);
    expect(ss.totalLength).toBeLessThanOrEqual(2800);
    for (const s of ss.slots) {
      expect(measureRoadCoverage('star_summit', s.x, s.y, 220)).toBeGreaterThanOrEqual(580);
    }
    const ssHighEffCovs = ss.slots
      .filter((s) => s.terrain === 'highland')
      .map((s) => measureRoadCoverage('star_summit', s.x, s.y, 275));
    const ssSpringBaseCovs = ss.slots
      .filter((s) => s.terrain === 'spring')
      .map((s) => measureRoadCoverage('star_summit', s.x, s.y, 220));
    const avgSsHighEff = ssHighEffCovs.reduce((a, b) => a + b, 0) / ssHighEffCovs.length;
    const avgSsSpringBase = ssSpringBaseCovs.reduce((a, b) => a + b, 0) / ssSpringBaseCovs.length;
    expect(avgSsHighEff).toBeGreaterThan(avgSsSpringBase);
    for (const chokeSlot of ss.slots.filter((s) => s.terrain === 'choke')) {
      expect(measureRoadCoverage('star_summit', chokeSlot.x, chokeSlot.y, 220)).toBeGreaterThanOrEqual(700);
    }
    const ssExit = ss.waypoints[ss.waypoints.length - 1]!;
    const ssRear = ss.slots[7]!;
    expect(ssRear.terrain).toBe('highland');
    expect(Math.hypot(ssExit.x - ssRear.x, ssExit.y - ssRear.y)).toBeLessThanOrEqual(200);
  });

  it('plays full multi-wave combat on youjian_ravine and star_summit with bit-exact 60Hz replay and preserves Map 1 hash compatibility', () => {
    // Default map option omission keeps identical hash to explicit DEFAULT_MAP_ID
    const simDefault = new RunelineSim(7777, { waveSet: 'm1_full', enableDraft: true, enableRewards: true });
    const simExplicit1 = new RunelineSim(7777, {
      waveSet: 'm1_full',
      mapId: DEFAULT_MAP_ID,
      enableDraft: true,
      enableRewards: true,
    });
    expect(simDefault.getStateHash()).toBe(simExplicit1.getStateHash());

    for (const altMap of ['youjian_ravine', 'star_summit'] as const) {
      const simAlt = new RunelineSim(7777, {
        waveSet: 'm1_full',
        mapId: altMap,
        enableDraft: true,
        enableRewards: true,
      });
      expect(simAlt.getSnapshot().mapId).toBe(altMap);
      expect(simAlt.getStateHash()).not.toBe(simDefault.getStateHash());

      const arch = altMap === 'star_summit' ? BUILD_ARCHETYPES.blade_highland : BUILD_ARCHETYPES.star_chain;
      performDraft(simAlt, arch);

      // Play Waves 1..6 (through Boss 1 镇崖石王) on each alternate map
      for (let w = 0; w < 6; w++) {
        const snap = simAlt.getSnapshot();
        if (snap.phase === 'victory' || snap.phase === 'defeat') break;
        if (snap.phase === 'reward') performRewardPick(simAlt, arch);
        if (simAlt.getSnapshot().phase === 'prep') {
          arrangeBoardPlacement(simAlt, arch, 'optimal');
          expect(simAlt.issueCommand({ type: 'start_wave' })).toBe(true);
          for (let t = 0; t < TICK_RATE * 120 && simAlt.getSnapshot().phase === 'wave'; t += 6) {
            simAlt.step(6);
            simAlt.drainEvents();
            decideAndCastUlt(simAlt, 'smart_ult');
          }
        }
      }

      const endSnap = simAlt.getSnapshot();
      expect(endSnap.mapId).toBe(altMap);
      expect(endSnap.wave).toBeGreaterThanOrEqual(5);

      const hash = simAlt.getStateHash();
      const replay = simAlt.exportReplay();
      expect(replay.options?.mapId).toBe(altMap);
      const verified = RunelineSim.verifyReplay(replay, hash);
      expect(verified.ok).toBe(true);
      expect(verified.hashMatched).toBe(true);
      expect(verified.isStandardRules).toBe(true);
    }
  });
});
