import { describe, expect, it } from 'vitest';
import {
  ALL_MAP_IDS,
  HERO_DEFS,
  MAP_DEFS,
  MIRROR_CROSSING_BRIDGE_CENTER,
  MIRROR_CROSSING_PAIRS,
  RunelineSim,
  TICK_RATE,
  computeProjectedHeroRange,
  getMapDef,
  getMapExitGateCenter,
  getMapMirrorPairs,
  getMapMirrorPartnerSlot,
  sampleMapPath,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
} from '../../src/headless/bots';
import {
  MetaProgressStore,
  decodeReplayShareCode,
  encodeReplayShareCode,
  getCodexProgressSummary,
  getMapCodexEntries,
} from '../../src/meta/storage';
import {
  decodeCustomChallengeCode,
  encodeCustomChallengeCode,
} from '../../src/meta/customChallenge';
import { buildPrepWaveIntel, formatPrepSwapHint } from '../../src/ui/tacticalFeedback';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import type { StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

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

function measureRoadCoverage(sx: number, sy: number, radius: number): number {
  const def = MAP_DEFS.mirror_crossing;
  let covered = 0;
  for (let d = 0; d <= def.totalLength; d += 5) {
    const p = sampleMapPath('mirror_crossing', d);
    if (Math.hypot(p.x - sx, p.y - sy) <= radius) covered += 5;
  }
  return covered;
}

describe('Block 11: Map 5 镜湖双渡 (mirror_crossing — Figure-8 Bridge × Mirror Pair Resonance × Codex)', () => {
  it('validates Figure-8 orthogonal bridge geometry, 2/2/4 4-spring terrain balance, clearance, and mirror-pair helpers', () => {
    expect(ALL_MAP_IDS[4]).toBe('mirror_crossing');
    const def = getMapDef('mirror_crossing');
    expect(def.name).toBe('镜湖双渡');
    expect(def.totalLength).toBeGreaterThanOrEqual(2550);
    expect(def.totalLength).toBeLessThanOrEqual(2800);
    expect(def.slots).toHaveLength(8);

    // 2 highland / 2 choke / 4 spring (first 4-spring map)
    expect(def.slots.filter((s) => s.terrain === 'highland')).toHaveLength(2);
    expect(def.slots.filter((s) => s.terrain === 'choke')).toHaveLength(2);
    expect(def.slots.filter((s) => s.terrain === 'spring')).toHaveLength(4);

    // Every slot stays >= 85px off all road segments, >= 90px apart, and >= 580px base coverage
    for (let i = 0; i < def.slots.length; i++) {
      const s = def.slots[i]!;
      for (let seg = 0; seg < def.waypoints.length - 1; seg++) {
        const a = def.waypoints[seg]!;
        const b = def.waypoints[seg + 1]!;
        expect(distPointToSegment(s.x, s.y, a.x, a.y, b.x, b.y)).toBeGreaterThanOrEqual(85);
      }
      for (let j = i + 1; j < def.slots.length; j++) {
        const o = def.slots[j]!;
        expect(Math.hypot(s.x - o.x, s.y - o.y)).toBeGreaterThanOrEqual(90);
      }
      expect(measureRoadCoverage(s.x, s.y, 220)).toBeGreaterThanOrEqual(580);
    }

    // Chokes & effective highlands out-cover springs; exit gate guarded within <= 160px
    const chokeAvg =
      def.slots
        .filter((s) => s.terrain === 'choke')
        .reduce((acc, s) => acc + measureRoadCoverage(s.x, s.y, 220), 0) / 2;
    const highEffAvg =
      def.slots
        .filter((s) => s.terrain === 'highland')
        .reduce((acc, s) => acc + measureRoadCoverage(s.x, s.y, 275), 0) / 2;
    const springAvg =
      def.slots
        .filter((s) => s.terrain === 'spring')
        .reduce((acc, s) => acc + measureRoadCoverage(s.x, s.y, 220), 0) / 4;
    expect(chokeAvg).toBeGreaterThan(springAvg);
    expect(highEffAvg).toBeGreaterThan(springAvg);

    const exit = def.waypoints[def.waypoints.length - 1]!;
    const gateCenter = getMapExitGateCenter('mirror_crossing');
    expect(gateCenter.x).toBeCloseTo(exit.x + 12, 5);
    expect(gateCenter.y).toBeCloseTo(exit.y, 5);
    const gateGuards = def.slots.filter((s) => Math.hypot(exit.x - s.x, exit.y - s.y) <= 160);
    expect(gateGuards.length).toBeGreaterThanOrEqual(2);

    // True Figure-8 crossing proof: path passes through MIRROR_CROSSING_BRIDGE_CENTER (530, 328) twice orthogonally!
    const bridgePasses: { progressRatio: number; angle: number }[] = [];
    let wasInside = false;
    for (let d = 0; d <= def.totalLength; d += 4) {
      const p = sampleMapPath('mirror_crossing', d);
      const inside =
        Math.hypot(p.x - MIRROR_CROSSING_BRIDGE_CENTER.x, p.y - MIRROR_CROSSING_BRIDGE_CENTER.y) <= 10;
      if (inside && !wasInside) {
        bridgePasses.push({ progressRatio: d / def.totalLength, angle: p.angle });
      }
      wasInside = inside;
    }
    expect(bridgePasses).toHaveLength(2);
    // Pass #1 heads South (+PI/2) near ~21%; Pass #2 heads West (PI) near ~73%
    expect(bridgePasses[0]!.progressRatio).toBeGreaterThan(0.18);
    expect(bridgePasses[0]!.progressRatio).toBeLessThan(0.26);
    expect(Math.abs(bridgePasses[0]!.angle - Math.PI / 2)).toBeLessThan(0.05);
    expect(bridgePasses[1]!.progressRatio).toBeGreaterThan(0.68);
    expect(bridgePasses[1]!.progressRatio).toBeLessThan(0.77);
    expect(Math.abs(Math.abs(bridgePasses[1]!.angle) - Math.PI)).toBeLessThan(0.05);

    // Mirror pair helper symmetry & isolation from Maps 1-4
    expect(getMapMirrorPairs('mirror_crossing')).toEqual(MIRROR_CROSSING_PAIRS);
    expect(getMapMirrorPairs('qingya_trail')).toEqual([]);
    expect(getMapMirrorPartnerSlot('mirror_crossing', 0)).toBe(7);
    expect(getMapMirrorPartnerSlot('mirror_crossing', 7)).toBe(0);
    expect(getMapMirrorPartnerSlot('mirror_crossing', 1)).toBe(6);
    expect(getMapMirrorPartnerSlot('mirror_crossing', 2)).toBe(5);
    expect(getMapMirrorPartnerSlot('mirror_crossing', 3)).toBe(4);
    expect(getMapMirrorPartnerSlot('ink_spiral', 0)).toBeNull();
  });

  it('Mirror Link (镜映连结): shares 50% cross-terrain range/energy/AoE, rejects duplicates/disjoint tags, refreshes on swap, and pulses partner energy on 破阵绝机', () => {
    // Maps 1-4 strictly omit mirrorLinkedSlots
    const qSim = new RunelineSim(50101, { mapId: 'qingya_trail', enableDraft: false });
    expect(qSim.getSnapshot().mirrorLinkedSlots).toBeUndefined();

    // 1) Shared Highland range (+12.5%) & Shared Spring energy (+15%) across Pair [0 (highland) <-> 7 (spring)]
    //    xingren (锋/星) on slot 0 + shuangxing (霜/星) on slot 7 share tag 星 -> linked!
    const linkedSim = new RunelineSim(50102, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren', 'shuangxing'],
    });
    // Move shuangxing from slot 1 -> slot 7 to pair with xingren on slot 0
    expect(linkedSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    const linkedSnap = linkedSim.getSnapshot();
    expect(linkedSnap.mirrorLinkedSlots).toEqual([0, 7]);
    const shuangLinked = linkedSnap.slots[7]!;
    const expectedSharedRange = computeProjectedHeroRange('shuangxing', 'spring', undefined, undefined, 0, true);
    expect(shuangLinked.effectiveRange).toBeCloseTo(expectedSharedRange, 4);
    expect(shuangLinked.effectiveRange).toBeCloseTo(HERO_DEFS.shuangxing.range * 1.125, 4);

    // Swap shuangxing away to slot 6 -> mirror link breaks immediately and range reverts to 1.0x!
    expect(linkedSim.issueCommand({ type: 'swap_slot', fromSlot: 7, toSlot: 6 })).toBe(true);
    expect(linkedSim.getSnapshot().mirrorLinkedSlots).toEqual([]);
    expect(linkedSim.getSnapshot().slots[6]!.effectiveRange).toBeCloseTo(HERO_DEFS.shuangxing.range, 4);
    // Swap back to slot 7 to verify passive energy sharing on xingren (slot 0 highland gets +15% energy from slot 7 spring!)
    expect(linkedSim.issueCommand({ type: 'swap_slot', fromSlot: 6, toSlot: 7 })).toBe(true);

    // Compare against unlinked xingren + luodun (焰/盾, shares NO tag with xingren 锋/星!) on slots 0 & 7
    const unlinkedSim = new RunelineSim(50102, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren', 'luodun'],
    });
    expect(unlinkedSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    expect(unlinkedSim.getSnapshot().mirrorLinkedSlots).toEqual([]);
    expect(unlinkedSim.getSnapshot().slots[7]!.effectiveRange).toBeCloseTo(HERO_DEFS.luodun.range, 4);

    // Duplicate hero ID across 0 <-> 7 must NOT link
    const dupSim = new RunelineSim(50103, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren', 'xingren'],
    });
    expect(dupSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    expect(dupSim.getSnapshot().mirrorLinkedSlots).toEqual([]);

    // Step 1.5s of wave 1 before any enemy enters xingren's range? xingren has long range; check passive energy over first 10 ticks (before first shot lands)
    expect(linkedSim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(unlinkedSim.issueCommand({ type: 'start_wave' })).toBe(true);
    const e0Linked = linkedSim.getSnapshot().slots[0]!.energy;
    const e0Unlinked = unlinkedSim.getSnapshot().slots[0]!.energy;
    linkedSim.step(12);
    unlinkedSim.step(12);
    const gainLinked = linkedSim.getSnapshot().slots[0]!.energy - e0Linked;
    const gainUnlinked = unlinkedSim.getSnapshot().slots[0]!.energy - e0Unlinked;
    expect(gainUnlinked).toBeGreaterThan(0);
    // Note: linkedSim also activates 星(2) (+18% energy) while unlinkedSim does not; isolate purely Mirror energy via same-synergy swap!
    const sameSynUnlinked = new RunelineSim(50102, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren', 'shuangxing'],
    });
    // Park shuangxing on slot 6 instead of slot 7 -> exact same 星(2) synergy, NO Mirror Link!
    expect(sameSynUnlinked.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 })).toBe(true);
    expect(sameSynUnlinked.getSnapshot().mirrorLinkedSlots).toEqual([]);
    expect(sameSynUnlinked.issueCommand({ type: 'start_wave' })).toBe(true);
    const e0SameSyn = sameSynUnlinked.getSnapshot().slots[0]!.energy;
    sameSynUnlinked.step(12);
    const gainSameSyn = sameSynUnlinked.getSnapshot().slots[0]!.energy - e0SameSyn;
    expect(gainLinked / gainSameSyn).toBeCloseTo(1.15, 3);

    // 2) Mirror Ult Resonance Pulse: 破阵绝机 by linked hero on slot 0 grants +6 energy to mirror twin on slot 7 (Normal),
    //    and +10 energy under Ascension leyline_mirror_tide!
    const measurePerfectMirrorPulse = (difficulty: 'normal' | 'ink_tribulation') => {
      const sim = new RunelineSim(50109, {
        mapId: 'mirror_crossing',
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'hanfeng'],
        starterRunes: ['rune_wave_charge'],
      });
      // jinge (锋/盾) on slot 0 (highland) & hanfeng (霜/锋) on slot 7 (spring) -> linked via 锋 on Wave 5 Boss!
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
      expect(sim.getSnapshot().mirrorLinkedSlots).toEqual([0, 7]);

      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      let pulseDelta = -1;
      for (let t = 0; t < TICK_RATE * 55 && sim.getSnapshot().phase === 'wave'; t++) {
        sim.step(1);
        sim.drainEvents();
        const cur = sim.getSnapshot();
        const h0 = cur.slots[0];
        const h7 = cur.slots[7];
        if (!h0 || !h7 || h0.energy < h0.maxEnergy) continue;
        // Ensure h7 has headroom below maxOvercharge so the mirror pulse is fully observable
        if (h7.energy > h7.maxOvercharge - 15) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 7 });
          sim.drainEvents();
          continue;
        }
        const p = sim.previewUlt(0);
        if (p && p.grade === 'perfect' && !p.ultConflict) {
          const before7 = sim.getSnapshot().slots[7]!.energy;
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          const after7 = sim.getSnapshot().slots[7]!.energy;
          pulseDelta = after7 - before7;
          break;
        }
      }
      expect(pulseDelta).toBeGreaterThan(0);
      return pulseDelta;
    };

    expect(measurePerfectMirrorPulse('normal')).toBeCloseTo(6, 1);
    expect(measurePerfectMirrorPulse('ink_tribulation')).toBeCloseTo(10, 1);

    // 3) Shared Choke AoE (+12.5%) across Pair [1 (choke) <-> 6 (spring)]:
    //    Keep luodun (焰/盾) fixed on slot 6; move chizhu (焰/星) between slot 1 (choke, linked) vs slot 2 (spring, unlinked, same 焰(2))!
    const measureSharedChokeUlt = (linked: boolean) => {
      const sim = new RunelineSim(50112, {
        mapId: 'mirror_crossing',
        difficulty: 'normal',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['luodun', 'chizhu'],
        starterRunes: ['rune_wave_charge'],
      });
      // Move luodun 0 -> 6, chizhu stays on 1 (linked to 6) or moves 1 -> 2 (unlinked)
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 })).toBe(true);
      if (!linked) {
        expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 2 })).toBe(true);
      }
      expect(sim.getSnapshot().mirrorLinkedSlots).toEqual(linked ? [1, 6] : []);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const cur = sim.getSnapshot();
        const h6 = cur.slots[6]!;
        if (h6.energy < h6.maxEnergy) continue;
        const boss = cur.enemies.find((e) => e.isBoss);
        const p = sim.previewUlt(6);
        if (boss && p && Math.hypot(boss.x - p.x, boss.y - p.y) <= p.radius && (boss.shield === 0 || boss.shield > 400)) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
          const ev = sim
            .drainEvents()
            .find(
              (e): e is Extract<typeof e, { type: 'damage' }> =>
                e.type === 'damage' &&
                e.source === 'ult' &&
                e.heroId === 'luodun' &&
                e.enemyId === boss.id,
            );
          if (ev) return ev.amount / p.damageMult;
        }
      }
      throw new Error('No luodun ult hit on Wave 5 Boss observed');
    };
    expect(measureSharedChokeUlt(true) / measureSharedChokeUlt(false)).toBeCloseTo(1.125, 2);

    // 4) Delayed fire ult (chizhu detonateFireUlt path) triggers Mirror Link +6/+10 partner energy on 破阵绝机!
    const measureChizhuDelayedMirrorPulse = (difficulty: 'normal' | 'ink_tribulation') => {
      const sim = new RunelineSim(50120, {
        mapId: 'mirror_crossing',
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['chizhu', 'yanzhui'],
        starterRunes: ['rune_wave_charge'],
      });
      // chizhu (焰/星) on slot 1 (choke), yanzhui (焰/锋) on slot 6 (spring) -> linked via 焰
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 })).toBe(true);
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 })).toBe(true);
      // Now slot 1 has chizhu and slot 6 has yanzhui
      expect(sim.getSnapshot().slots[1]?.id).toBe('chizhu');
      expect(sim.getSnapshot().slots[6]?.id).toBe('yanzhui');
      expect(sim.getSnapshot().mirrorLinkedSlots).toEqual([1, 6]);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

      let castIssued = false;
      let pulseGain = -1;
      for (let t = 0; t < TICK_RATE * 55 && sim.getSnapshot().phase === 'wave'; t++) {
        const before6 = sim.getSnapshot().slots[6]!.energy;
        sim.step(1);
        const evs = sim.drainEvents();
        if (castIssued) {
          const impact = evs.find(
            (e): e is Extract<typeof e, { type: 'ult_impact' }> =>
              e.type === 'ult_impact' && e.heroId === 'chizhu',
          );
          if (impact) {
            const after6 = sim.getSnapshot().slots[6]!.energy;
            pulseGain = after6 - before6;
            break;
          }
          continue;
        }
        const cur = sim.getSnapshot();
        const h1 = cur.slots[1];
        const h6 = cur.slots[6];
        if (!h1 || !h6 || h1.energy < h1.maxEnergy) continue;
        if (h6.energy >= h6.maxEnergy) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 6 });
          sim.drainEvents();
          continue;
        }
        // Wait until yanzhui has dumped energy (< 65) so it stays strictly below maxEnergy (no 0.8x overcharge scaling) when chizhu detonates 0.65s later
        if (h6.energy > 65) continue;
        const p = sim.previewUlt(1);
        if (p && p.grade === 'perfect' && !p.ultConflict) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
          sim.drainEvents();
          castIssued = true;
        }
      }
      expect(pulseGain).toBeGreaterThan(0);
      return pulseGain;
    };
    expect(measureChizhuDelayedMirrorPulse('normal')).toBeCloseTo(6, 0);
    expect(measureChizhuDelayedMirrorPulse('ink_tribulation')).toBeCloseTo(10, 0);
  });

  it('Twin-Bridge Rapids (双渡急澜) & Ascension Leyline (镜湖双映脉): speeds foes +28% on bridge, grants 14% Pass #1 shield, boosts linked dmg 1.18x & shatter 1.30x, and replays bit-exact across 3 tiers', () => {
    // 1) Measure bridge rapid speed (+28%) & Pass #1 bridge shield (14% on Normal & Ascension)
    const measureBridgeHazard = (difficulty: 'normal' | 'ink_tribulation') => {
      const sim = new RunelineSim(50201, {
        mapId: 'mirror_crossing',
        difficulty,
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['luodun'],
      });
      // Park single melee-short-range luodun at rear SW slot 3 so first ink_runner reaches bridge untouched
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(true);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

      let preBridgeSpeed = 0;
      let onBridgeSpeed = 0;
      let prePass2Speed = 0;
      let onPass2Speed = 0;
      let shieldBeforeBridge = -1;
      let shieldAfterBridge = -1;
      let shieldAfterPass2 = -1;
      let runnerMaxHp = 0;
      let runnerId = -1;
      let prevProg = 0;

      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const e =
          runnerId >= 0
            ? sim.getSnapshot().enemies.find((x) => x.id === runnerId)
            : sim.getSnapshot().enemies.find((x) => x.type === 'ink_runner');
        if (!e) continue;
        runnerId = e.id;
        runnerMaxHp = e.maxHp;
        const stepDelta = e.progress - prevProg;
        if (prevProg > 0 && e.dangerRatio >= 0.08 && e.dangerRatio <= 0.14 && preBridgeSpeed === 0) {
          preBridgeSpeed = stepDelta;
          shieldBeforeBridge = e.shield;
        }
        if (e.dangerRatio >= 0.21 && e.dangerRatio <= 0.26 && onBridgeSpeed === 0) {
          onBridgeSpeed = stepDelta;
          shieldAfterBridge = e.shield;
        }
        if (e.dangerRatio >= 0.54 && e.dangerRatio <= 0.62 && prePass2Speed === 0) {
          prePass2Speed = stepDelta;
        }
        if (e.dangerRatio >= 0.7 && e.dangerRatio <= 0.76 && onPass2Speed === 0) {
          onPass2Speed = stepDelta;
          shieldAfterPass2 = e.shield;
          break;
        }
        prevProg = e.progress;
      }
      expect(preBridgeSpeed).toBeGreaterThan(0);
      expect(onBridgeSpeed / preBridgeSpeed).toBeCloseTo(1.28, 2);
      expect(prePass2Speed).toBeGreaterThan(0);
      expect(onPass2Speed / prePass2Speed).toBeCloseTo(1.28, 2);
      expect(shieldBeforeBridge).toBe(0);
      expect(shieldAfterBridge).toBe(Math.round(runnerMaxHp * 0.14));
      // Bridge shield is strictly single-shot (never re-applied on Pass #2!)
      expect(shieldAfterPass2).toBeLessThanOrEqual(shieldAfterBridge);
      return { baseSpeed: preBridgeSpeed };
    };

    const normRes = measureBridgeHazard('normal');
    const inkRes = measureBridgeHazard('ink_tribulation');
    // Ink Tribulation leyline_mirror_tide adds +4% base enemy speed
    expect(inkRes.baseSpeed / normRes.baseSpeed).toBeCloseTo(1.04, 2);

    // 1b) Summoned mobs (!enemy.isSummon) are strictly exempt from the Pass #1 bridge shield!
    const sumSim = new RunelineSim(50205, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 9, // Wave 9 spawns scroll_summoner which summons ink_runner mid-lane
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['luodun'],
    });
    expect(sumSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(true);
    expect(sumSim.issueCommand({ type: 'start_wave' })).toBe(true);
    const seenRegularIds = new Set<number>();
    let summonCrossedWithZeroShield = false;
    let trackedSummonId = -1;
    for (let t = 0; t < TICK_RATE * 25 && !summonCrossedWithZeroShield; t++) {
      sumSim.step(1);
      sumSim.drainEvents();
      for (const e of sumSim.getSnapshot().enemies) {
        // Regular wave spawns appear at progress < 20; scroll_summoner summons appear ahead of start (progress > 60) with shield===0
        if (e.progress < 30) {
          seenRegularIds.add(e.id);
        } else if (
          trackedSummonId < 0 &&
          e.type === 'ink_runner' &&
          !seenRegularIds.has(e.id) &&
          e.dangerRatio < 0.18
        ) {
          trackedSummonId = e.id;
        }
        if (e.id === trackedSummonId && e.dangerRatio >= 0.22) {
          expect(e.shield).toBe(0);
          summonCrossedWithZeroShield = true;
          break;
        }
      }
    }
    expect(summonCrossedWithZeroShield).toBe(true);

    // 2) Ascension leyline_mirror_tide: linked pair deals exact 1.18x direct damage vs identical unlinked solo placement
    const measureDirectHit = (linked: boolean) => {
      const sim = new RunelineSim(50209, {
        mapId: 'mirror_crossing',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'hanfeng'],
      });
      // jinge (锋/盾) stays on slot 0 (highland, fires first); hanfeng (霜/锋) on slot 7 (linked) vs slot 4 (unlinked, same 锋(2) synergy!)
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: linked ? 7 : 4 })).toBe(true);
      expect(sim.getSnapshot().mirrorLinkedSlots).toEqual(linked ? [0, 7] : []);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 10; t++) {
        sim.step(1);
        const hit = sim
          .drainEvents()
          .find((e): e is Extract<typeof e, { type: 'damage' }> => e.type === 'damage' && e.source === 'basic' && e.heroId === 'jinge' && !e.isCrit);
        if (hit) return hit.amount;
      }
      throw new Error('No jinge basic hit observed');
    };
    const dmgLinked = measureDirectHit(true);
    const dmgUnlinked = measureDirectHit(false);
    expect(dmgLinked / dmgUnlinked).toBeCloseTo(1.18, 2);

    // 2b) Ascension leyline_mirror_tide: linked pair deals 1.18 * 1.30 = 1.534x effective shield shatter damage against shielded targets!
    const measureShieldDamage = (linked: boolean) => {
      const sim = new RunelineSim(50215, {
        mapId: 'mirror_crossing',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 3, // Wave 3 spawns ward_turtle with native ink shield!
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'hanfeng'],
      });
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: linked ? 7 : 4 })).toBe(true);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 20; t++) {
        const before = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e.shield]));
        sim.step(1);
        const evs = sim.drainEvents();
        const after = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e.shield]));
        for (const ev of evs) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge' && !ev.isCrit) {
            const s0 = before.get(ev.enemyId) ?? 0;
            const s1 = after.get(ev.enemyId) ?? 0;
            if (s0 > 0 && s1 > 0 && s0 - s1 > 0) {
              return s0 - s1;
            }
          }
        }
      }
      throw new Error('No shielded jinge basic hit observed');
    };
    const shieldDmgLinked = measureShieldDamage(true);
    const shieldDmgUnlinked = measureShieldDamage(false);
    expect(shieldDmgLinked / shieldDmgUnlinked).toBeCloseTo(1.18 * 1.3, 2);

    // 2c) Ascension leyline_mirror_tide +12% crit chance: 0%-crit jinge crits when linked vs 0 crits when unlinked!
    const countJingeCrits = (linked: boolean) => {
      const sim = new RunelineSim(50221, {
        mapId: 'mirror_crossing',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'hanfeng'],
      });
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: linked ? 7 : 4 })).toBe(true);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      let hits = 0;
      let crits = 0;
      for (let t = 0; t < TICK_RATE * 35 && sim.getSnapshot().phase === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            hits += 1;
            if (ev.isCrit) crits += 1;
          }
        }
      }
      expect(hits).toBeGreaterThanOrEqual(20);
      return crits;
    };
    expect(countJingeCrits(false)).toBe(0);
    expect(countJingeCrits(true)).toBeGreaterThan(0);

    // 2d) P1-1 regression: yanzhui secondary burn-detonation (isDirectHitOverride=false) must NOT double-dip 1.18x dmg or 1.30x shatter!
    const measureYanzhuiUltPair = (linked: boolean) => {
      const sim = new RunelineSim(50231, {
        mapId: 'mirror_crossing',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['yanzhui', 'hanfeng'],
        starterRunes: ['rune_wave_charge'],
      });
      // yanzhui (焰/锋) stays on slot 0 (highland); hanfeng (霜/锋) on slot 7 (linked) vs slot 4 (unlinked, identical 锋(2), no Choke AoE change)
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: linked ? 7 : 4 })).toBe(true);
      expect(sim.getSnapshot().mirrorLinkedSlots).toEqual(linked ? [0, 7] : []);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 40 && sim.getSnapshot().phase === 'wave'; t++) {
        sim.step(1);
        sim.drainEvents();
        const cur = sim.getSnapshot();
        const h0 = cur.slots[0]!;
        // Match Boss while burning, inside yanzhui's ult radius, AND holding shield > 500 so BOTH primary shatter (1.18 * 1.30) and secondary non-shatter (1.00) are exact!
        const burningBoss = cur.enemies.find((e) => e.isBoss && e.burnTimer > 0.5 && e.shield > 500);
        if (h0.energy >= h0.maxEnergy && burningBoss) {
          const p = sim.previewUlt(0);
          if (p && Math.hypot(burningBoss.x - p.x, burningBoss.y - p.y) <= p.radius) {
            const burnRem = burningBoss.burnTimer;
            const gradeMult = p.damageMult;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
            const ultHits = sim
              .drainEvents()
              .filter(
                (e): e is Extract<typeof e, { type: 'damage' }> =>
                  e.type === 'damage' &&
                  e.source === 'ult' &&
                  e.heroId === 'yanzhui' &&
                  e.enemyId === burningBoss.id,
              );
            if (ultHits.length >= 2) {
              return {
                normPrimary: ultHits[0]!.amount / gradeMult,
                normDetonate: ultHits[1]!.amount / (gradeMult * burnRem),
              };
            }
          }
        }
      }
      throw new Error('Could not observe yanzhui primary + burn-detonation ult pair');
    };
    const yzLinked = measureYanzhuiUltPair(true);
    const yzUnlinked = measureYanzhuiUltPair(false);
    // Primary hit gets exact 1.18x dmg (pre-shatter damage event); secondary burn detonation (isDirectHitOverride=false) stays strictly 1.00x (zero double-dip!)
    expect(yzLinked.normPrimary / yzUnlinked.normPrimary).toBeCloseTo(1.18, 2);
    expect(yzLinked.normDetonate / yzUnlinked.normDetonate).toBeCloseTo(1.0, 2);

    // 3) Full multi-wave bit-exact 60Hz replay verification across all 3 difficulties on mirror_crossing
    for (const diff of ['normal', 'ink_tribulation', 'abyss_seal'] as const) {
      const sim = new RunelineSim(50300, {
        mapId: 'mirror_crossing',
        difficulty: diff,
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
      });
      performDraft(sim, BUILD_ARCHETYPES.star_chain);
      for (let w = 0; w < 5; w++) {
        if (sim.getSnapshot().phase === 'reward') sim.issueCommand({ type: 'skip_reward' });
        if (sim.getSnapshot().phase !== 'prep') break;
        arrangeBoardPlacement(sim, BUILD_ARCHETYPES.star_chain, 'optimal');
        expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
        for (let t = 0; t < TICK_RATE * 120 && sim.getSnapshot().phase === 'wave'; t += 6) {
          sim.step(6);
          sim.drainEvents();
          decideAndCastUlt(sim, 'smart_ult');
        }
      }
      const vr = RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash());
      expect(vr.ok).toBe(true);
      expect(vr.hashMatched).toBe(true);
      expect(vr.isStandardRules).toBe(true);
    }
  });

  it('integrates Map 5 into Mountain Trail Codex, ach_mirror_crossing_clear, extended RLC- custom codes, RL2- replay codes, and swap-hint mirror previews', () => {
    const store = new MetaProgressStore(new MemoryStorage());
    const sim = new RunelineSim(50401, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren', 'shuangxing'],
    });

    // Swap hint preview shows ✦镜映 & shared highland range when hovering slot 7 with slot 1 selected
    const swapHint = formatPrepSwapHint(sim.getSnapshot(), 1, null, 7);
    expect(swapHint).not.toBeNull();
    expect(swapHint!).toContain('镜映');
    expect(swapHint!).toContain(`${Math.round(HERO_DEFS.shuangxing.range * 1.125)}px`);

    // P1-3: buildPrepWaveIntel on Normal mirror_crossing Wave 1 surfaces the shield badge for Pass #1 bridge barrier!
    const normPrepSim = new RunelineSim(50402, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: false,
    });
    const normWave1Intel = buildPrepWaveIntel(normPrepSim.getSnapshot());
    expect(normWave1Intel).not.toBeNull();
    expect(normWave1Intel!.traits.some((t) => t.key === 'shield')).toBe(true);

    // Extended 3-part RLC- custom challenge code round-trips Map 5 (mapIdx=4 > 3)
    const customCode = encodeCustomChallengeCode({
      seed: 20261202,
      mapId: 'mirror_crossing',
      difficulty: 'abyss_seal',
      mutators: ['mut_turbo_energy', 'mut_iron_vanguard'],
    });
    const decodedCustom = decodeCustomChallengeCode(customCode);
    expect(decodedCustom.ok).toBe(true);
    if (!decodedCustom.ok) return;
    expect(decodedCustom.config.mapId).toBe('mirror_crossing');
    expect(decodedCustom.config.difficulty).toBe('abyss_seal');

    // RL2- replay share code round-trips Map 5 cleanly
    const baseSnap = sim.getSnapshot();
    const shareCode = encodeReplayShareCode(sim.exportReplay(), sim.getStateHash());
    const decodedReplay = decodeReplayShareCode(shareCode);
    expect(decodedReplay.ok).toBe(true);
    if (!decodedReplay.ok) return;
    expect(decodedReplay.bundle.replay.options?.mapId).toBe('mirror_crossing');

    // Recording a Map 5 victory unlocks ach_mirror_crossing_clear (+50 shards) and updates Mountain Trail Codex + Endless map record
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...baseSnap, phase: 'victory', wave: 30, totalWaves: 30, baseHp: 17 },
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1796100000000,
    });
    expect(out.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_mirror_crossing_clear');
    expect(getCodexProgressSummary(store.getData()).maps).toEqual({ discovered: 1, total: 5 });

    const mapCodex = getMapCodexEntries(store.getData());
    expect(mapCodex).toHaveLength(5);
    const m5Entry = mapCodex.find((m) => m.id === 'mirror_crossing')!;
    expect(m5Entry.cleared).toBe(true);
    expect(m5Entry.clearedTiers).toEqual(['ink_tribulation']);

    const modalHtml = renderMetaModalBody({
      open: true,
      metaData: store.getData(),
      activeTab: 'unlocks',
      codexSubTab: 'maps',
      runeFilter: 'all',
      todayDailyDate: '2026-12-02',
      dailySeed: 123456,
      runMode: 'standard',
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(modalHtml).toContain('山道 1/5');
    expect(modalHtml).toContain('data-codex-map="mirror_crossing"');
    expect(modalHtml).toContain('墨劫 ✓');
    expect(modalHtml).toContain('镜湖双映脉');
  });
});
