import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  RunelineSim,
  TICK_RATE,
  WEEKLY_MUTATOR_DEFS,
  getWeeklyChallengeConfig,
  type WeeklyMutatorId,
} from '../../src/sim';
import {
  CURRENT_BALANCE_VERSION,
  getLegacyWeeklyMutatorsForPoolSize,
  isValidWeeklyRecord,
  parseAndVerifyReplayJson,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';
import {
  decodeCustomChallengeCode,
  defaultCustomChallengeConfig,
  encodeCustomChallengeCode,
} from '../../src/meta/customChallenge';
import { encodeReplayShareCode } from '../../src/meta/replayCode';
import { renderCustomModalBody } from '../../src/ui/customModal';
import { decideAndCastUlt } from '../../src/headless/bots';

const BLOCK28_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_crossfire_tempo',
  'mut_gate_crescendo',
];

describe('Block 28: 2 New Purely-Additive Weekly/Custom Mutators (16 -> 18, exact 6/6/6 palette & 9x2 grid)', () => {
  it('appends the 2 mutators strictly at indices 16..17 achieving exact 6/6/6 three-color symmetry & customModal rendering', () => {
    expect(ALL_WEEKLY_MUTATOR_IDS).toHaveLength(18);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(16, 18)).toEqual(BLOCK28_MUTATORS);

    const colorCounts = { cyan: 0, gold: 0, vermilion: 0 };
    for (const id of ALL_WEEKLY_MUTATOR_IDS) {
      colorCounts[WEEKLY_MUTATOR_DEFS[id].color] += 1;
    }
    expect(colorCounts).toEqual({ cyan: 6, gold: 6, vermilion: 6 });

    expect(WEEKLY_MUTATOR_DEFS.mut_crossfire_tempo.color).toBe('cyan');
    expect(WEEKLY_MUTATOR_DEFS.mut_gate_crescendo.color).toBe('vermilion');
    for (const id of BLOCK28_MUTATORS) {
      const def = WEEKLY_MUTATOR_DEFS[id];
      expect(def.name.length).toBeGreaterThan(1);
      expect(def.shortTag.length).toBeGreaterThan(8);
      expect(def.desc.length).toBeGreaterThan(16);
      expect(def.counterHint.length).toBeGreaterThan(10);
    }

    const html = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261228), mutators: [...BLOCK28_MUTATORS] },
      statusMessage: '',
    });
    expect(html).toContain('连阵交锋');
    expect(html).toContain('临关绝斩');
    // M18-13 color filter tabs cleanly partition exact 6/6/6 symmetry
    const cyanHtml = renderCustomModalBody({
      open: true,
      draftConfig: defaultCustomChallengeConfig(20261228),
      statusMessage: '',
      mutatorFilter: 'cyan',
    });
    expect(cyanHtml).toContain('连阵交锋');
    expect(cyanHtml).not.toContain('临关绝斩');
    const vermHtml = renderCustomModalBody({
      open: true,
      draftConfig: defaultCustomChallengeConfig(20261228),
      statusMessage: '',
      mutatorFilter: 'vermilion',
    });
    expect(vermHtml).toContain('临关绝斩');
    expect(vermHtml).not.toContain('连阵交锋');
  });

  it('enforces mut_crossfire_tempo (+14% HP, +5% speed, -6% energy, 4.5s cross-hero perfect-only relay +22%/+10/3s +12% AS, -15% non-perfect tax & break, chizhu 0.25s boundary, snapshot/render parity & Abyss 3s compatibility) with bit-exact replay', () => {
    // 1) Exact +14% enemy HP, +5% enemy speed, and -6% energy rate (0.94x passive regen over 2s without attacking)
    const simBaseHp = new RunelineSim(280101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['jinge'],
      weeklyMutators: [],
    });
    const simMutHp = new RunelineSim(280101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_crossfire_tempo'],
    });
    simBaseHp.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    simMutHp.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    simBaseHp.issueCommand({ type: 'start_wave' });
    simMutHp.issueCommand({ type: 'start_wave' });
    const baseStartEnergy = simBaseHp.getSnapshot().slots[7]!.energy;
    const mutStartEnergy = simMutHp.getSnapshot().slots[7]!.energy;
    simBaseHp.step(TICK_RATE * 2);
    simMutHp.step(TICK_RATE * 2);
    expect(simMutHp.getSnapshot().enemies[0]!.maxHp).toBe(
      Math.round(simBaseHp.getSnapshot().enemies[0]!.maxHp * 1.14),
    );
    expect(simMutHp.getSnapshot().enemies[0]!.speed).toBeCloseTo(
      simBaseHp.getSnapshot().enemies[0]!.speed * 1.05,
      3,
    );
    const baseEnergyGain = simBaseHp.getSnapshot().slots[7]!.energy - baseStartEnergy;
    const mutEnergyGain = simMutHp.getSnapshot().slots[7]!.energy - mutStartEnergy;
    expect(baseEnergyGain).toBeGreaterThan(0);
    expect(mutEnergyGain / baseEnergyGain).toBeCloseTo(0.94, 3);
    // Inactive runs strictly omit mutCrossfire* fields on both getSnapshot() and getRenderSnapshot()
    expect(simBaseHp.getSnapshot().mutCrossfireWindowTimer).toBeUndefined();
    expect(simBaseHp.getRenderSnapshot().mutCrossfireWindowTimer).toBeUndefined();
    expect(simMutHp.getSnapshot().mutCrossfireWindowTimer).toBe(0);
    expect(simMutHp.getRenderSnapshot().mutCrossfireWindowTimer).toBe(0);

    // 2) Cross-hero perfect relay (linyan perfect ult -> yanzhui perfect ult within 4.5s) grants exact 1.22x preview/actual damage,
    //    +10 refund matching previewUlt.refundEnergy, and 3.0s +12% team attack speed;
    //    chizhu delayed meteor landing perfect within 4.5s also triggers relay cleanly!
    const runRelayScenario = (mode: 'base' | 'relay') => {
      const sim = new RunelineSim(280102, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 7,
        starterHeroes: ['linyan', 'yanzhui', 'chizhu'],
        starterRunes: [],
        weeklyMutators:
          mode === 'base'
            ? ['mut_turbo_energy']
            : ['mut_crossfire_tempo', 'mut_turbo_energy'],
      });
      // Park squad near mid-back (slots 3/4/5) so Wave 7 clumps past 40% path right as energy crosses 100 (zero cap clamping!)
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // linyan
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 4 }); // yanzhui
      sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 }); // chizhu
      sim.issueCommand({ type: 'start_wave' });

      let firstCastTick = -1;
      let secondCastTick = -1;
      let secondPreviewMult = 0;
      let secondPreviewRefund = 0;
      let secondActualRefund = 0;
      let secondUltMinDmg = 0;
      let attackCooldownAfterRelay = 0;
      let chizhuCastTick = -1;
      let chizhuRelayRefund = 0;
      let chizhuRelayDmg = 0;

      for (let t = 0; t < TICK_RATE * 65 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const tickEvs = sim.drainEvents();
        const snap = sim.getSnapshot();
        const h0 = snap.slots[3]; // linyan
        const h1 = snap.slots[4]; // yanzhui
        const hChizhu = snap.slots[5]; // chizhu

        if (firstCastTick < 0 && h0 && h1 && h0.energy >= h0.maxEnergy && h1.energy >= h1.maxEnergy) {
          const p0 = sim.previewUlt(3);
          const p1 = sim.previewUlt(4);
          if (p0 && p0.grade === 'perfect' && p1 && p1.maxDangerRatio >= 0.4) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
            sim.drainEvents();
            firstCastTick = t;
            continue;
          }
        }

        if (
          firstCastTick >= 0 &&
          secondCastTick < 0 &&
          t >= firstCastTick + 8 &&
          t <= firstCastTick + 160 &&
          h1 &&
          h1.energy >= h1.maxEnergy
        ) {
          const p1 = sim.previewUlt(4);
          if (p1 && p1.grade === 'perfect') {
            if (mode === 'relay') {
              const sNow = sim.getSnapshot();
              const rNow = sim.getRenderSnapshot();
              expect(sNow.mutCrossfireLastHeroId).toBe('linyan');
              expect(sNow.mutCrossfireWindowTimer).toBeGreaterThan(4.0);
              expect(rNow.mutCrossfireLastHeroId).toBe('linyan');
              expect(rNow.mutCrossfireWindowTimer).toBeCloseTo(sNow.mutCrossfireWindowTimer!, 4);
              expect(p1.crossfireRelay).toBe(true);
            } else {
              expect(p1.crossfireRelay).toBeUndefined();
            }
            secondPreviewMult = p1.damageMult;
            secondPreviewRefund = p1.refundEnergy;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 4 })).toBe(true);
            secondCastTick = t;
            if (mode === 'relay') {
              expect(sim.getSnapshot().mutCrossfireAsBuffTimer).toBeCloseTo(3.0, 3);
              expect(sim.getRenderSnapshot().mutCrossfireAsBuffTimer).toBeCloseTo(3.0, 3);
            }
            const evs = sim.drainEvents();
            const impact = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'yanzhui');
            if (impact && impact.type === 'ult_impact') {
              secondActualRefund = impact.energyRefund;
            }
            const ultDmgs = evs.filter(
              (e): e is Extract<(typeof evs)[number], { type: 'damage' }> =>
                e.type === 'damage' && e.source === 'ult' && e.heroId === 'yanzhui',
            );
            if (ultDmgs.length > 0) {
              secondUltMinDmg = Math.min(...ultDmgs.map((d) => d.amount));
            }
          }
        }

        // Capture a fresh attackCooldown on linyan on the exact tick it attacks during the 3.0s +12% AS buff window
        if (
          secondCastTick >= 0 &&
          attackCooldownAfterRelay === 0 &&
          t > secondCastTick + 5 &&
          t < secondCastTick + 160
        ) {
          if (tickEvs.some((e) => e.type === 'attack' && e.heroId === 'linyan')) {
            const ly = sim.getSnapshot().slots[3];
            if (ly) attackCooldownAfterRelay = ly.attackCooldown;
          }
        }

        // Cast chizhu delayed meteor within 4.5s of yanzhui's cast when preview shows perfect to verify delayed meteor relay parity
        if (
          secondCastTick >= 0 &&
          chizhuCastTick < 0 &&
          t >= secondCastTick + 15 &&
          t <= secondCastTick + 160 &&
          hChizhu &&
          hChizhu.energy >= hChizhu.maxEnergy
        ) {
          const pc = sim.previewUlt(5);
          if (pc && pc.grade === 'perfect') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 5 });
            chizhuCastTick = t;
          }
        }
        if (chizhuCastTick >= 0 && t > chizhuCastTick && t <= chizhuCastTick + 40 && chizhuRelayDmg === 0) {
          const imp = tickEvs.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
          if (imp && imp.type === 'ult_impact') {
            chizhuRelayRefund = imp.energyRefund;
          }
          const dmgs = tickEvs.filter(
            (e): e is Extract<(typeof tickEvs)[number], { type: 'damage' }> =>
              e.type === 'damage' && e.source === 'ult' && e.heroId === 'chizhu',
          );
          if (dmgs.length > 0) {
            chizhuRelayDmg = Math.max(...dmgs.map((d) => d.amount));
          }
        }
      }
      return {
        sim,
        secondPreviewMult,
        secondPreviewRefund,
        secondActualRefund,
        secondUltMinDmg,
        attackCooldownAfterRelay,
        chizhuRelayRefund,
        chizhuRelayDmg,
      };
    };

    const baseRes = runRelayScenario('base');
    const relayRes = runRelayScenario('relay');
    expect(baseRes.secondPreviewMult).toBeGreaterThan(0);
    expect(relayRes.secondPreviewMult / baseRes.secondPreviewMult).toBeCloseTo(1.22, 3);
    expect(relayRes.secondActualRefund).toBeCloseTo(relayRes.secondPreviewRefund, 3);
    expect(relayRes.secondActualRefund - baseRes.secondActualRefund).toBeCloseTo(10, 2);
    expect(relayRes.secondUltMinDmg / baseRes.secondUltMinDmg).toBeCloseTo(1.22, 2);
    // Attack interval shrinks by exact 1/1.12 during the 3.0s +12% team AS window!
    expect(baseRes.attackCooldownAfterRelay).toBeGreaterThan(0);
    expect(relayRes.attackCooldownAfterRelay).toBeGreaterThan(0);
    expect(baseRes.attackCooldownAfterRelay / relayRes.attackCooldownAfterRelay).toBeCloseTo(1.12, 2);
    // Chizhu delayed meteor landing perfect also earns +10 relay refund!
    expect(relayRes.chizhuRelayDmg).toBeGreaterThan(0);
    expect(relayRes.chizhuRelayRefund).toBeGreaterThanOrEqual(10);

    // 3) Non-perfect ult suffers exact 0.85x (-15%) tax, does NOT trigger relay, while early ult breaks active 4.5s window
    const runNonPerfectCheck = (withMut: boolean, fireEarlyBreak: boolean) => {
      const sim = new RunelineSim(280110, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['yingfeng', 'jinge', 'yanzhui'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        bonusTagCounts: { 星: 2 },
        weeklyMutators: withMut
          ? ['mut_crossfire_tempo', 'mut_turbo_energy']
          : ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 }); // yingfeng (leadingStyle, 0 knockback, 0 setup)
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 }); // jinge (leadingStyle: perfect on armored/front >=48%)
      sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 }); // yanzhui (early breaker)
      sim.issueCommand({ type: 'start_wave' });
      let goodMult = 0;
      let earlyMult = 0;
      let armTick = -1;
      let followUpPerfectMult = 0;
      let followUpRelayFlag: boolean | undefined;
      for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const h7 = snap.slots[7];
        const h6 = snap.slots[6];
        const h5 = snap.slots[5];
        if (!h7 || !h6 || !h5) continue;
        const p5Any = sim.previewUlt(5);
        if (earlyMult === 0 && p5Any && p5Any.grade === 'early') {
          earlyMult = p5Any.damageMult;
        }
        if (goodMult === 0 && p5Any && p5Any.grade === 'good') {
          goodMult = p5Any.damageMult;
        }
        if (armTick < 0 && h7.energy >= h7.maxEnergy && h5.energy >= h5.maxEnergy) {
          const p7 = sim.previewUlt(7);
          if (p7 && p7.grade === 'perfect' && p5Any && p5Any.grade === 'early') {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true); // arms 4.5s relay via perfect ult
            armTick = t;
            if (withMut) {
              expect(sim.getSnapshot().mutCrossfireWindowTimer).toBeCloseTo(4.5, 3);
              expect(sim.getSnapshot().mutCrossfireLastHeroId).toBe('yingfeng');
            }
            if (fireEarlyBreak) {
              expect(sim.previewUlt(5)?.grade).toBe('early');
              expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true); // early ult breaks relay!
              if (withMut) {
                expect(sim.getSnapshot().mutCrossfireWindowTimer).toBe(0);
                expect(sim.getSnapshot().mutCrossfireLastHeroId).toBeNull();
              }
            }
            continue;
          }
        }
        if (armTick >= 0 && t > armTick && t <= armTick + Math.round(4.0 * TICK_RATE) && h6.energy >= h6.maxEnergy) {
          const p6 = sim.previewUlt(6);
          if (p6 && p6.grade === 'perfect') {
            followUpPerfectMult = p6.damageMult;
            followUpRelayFlag = p6.crossfireRelay;
            break;
          }
        }
      }
      return { goodMult, earlyMult, followUpPerfectMult, followUpRelayFlag };
    };
    const npBase = runNonPerfectCheck(false, false);
    const npMutArmed = runNonPerfectCheck(true, false);
    const npMutBroken = runNonPerfectCheck(true, true);
    expect(npBase.earlyMult).toBeGreaterThan(0);
    expect(npMutArmed.earlyMult / npBase.earlyMult).toBeCloseTo(0.85, 3);
    expect(npBase.goodMult).toBeGreaterThan(0);
    expect(npMutArmed.goodMult / npBase.goodMult).toBeCloseTo(0.85, 3);
    expect(npMutArmed.followUpPerfectMult).toBeGreaterThan(0);
    expect(npMutArmed.followUpRelayFlag).toBe(true);
    expect(npMutBroken.followUpPerfectMult).toBeGreaterThan(0);
    expect(npMutBroken.followUpRelayFlag).toBeUndefined();
    expect(npMutArmed.followUpPerfectMult / npMutBroken.followUpPerfectMult).toBeCloseTo(1.22, 3);

    // 4) Same-hero guard: two copies of the SAME heroId ('jinge') CANNOT self-relay each other!
    const simSameHero = new RunelineSim(280111, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'jinge'],
      starterRunes: ['rune_wave_charge'],
      weeklyMutators: ['mut_crossfire_tempo', 'mut_turbo_energy'],
    });
    simSameHero.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    simSameHero.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    simSameHero.issueCommand({ type: 'start_wave' });
    let checkedSameHero = false;
    for (let t = 0; t < TICK_RATE * 35 && simSameHero.getPhase() === 'wave'; t++) {
      simSameHero.step(1);
      const snap = simSameHero.getSnapshot();
      const j0 = snap.slots[2];
      const j1 = snap.slots[5];
      if (j0 && j1 && j0.energy >= j0.maxEnergy && j1.energy >= j1.maxEnergy) {
        const p0 = simSameHero.previewUlt(2);
        const p1Before = simSameHero.previewUlt(5);
        if (p0 && p0.grade === 'perfect' && p1Before && p1Before.grade === 'perfect') {
          const multBefore = p1Before.damageMult;
          expect(simSameHero.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          const p1After = simSameHero.previewUlt(5);
          if (p1After && p1After.grade === 'perfect') {
            // Same heroId must NOT receive the 1.22x crossfire relay!
            expect(p1After.damageMult).toBeCloseTo(multBefore, 3);
            expect(p1After.crossfireRelay).toBeUndefined();
            checkedSameHero = true;
            break;
          }
        }
      }
    }
    expect(checkedSameHero).toBe(true);

    // 4b) Audit P0-2 regression: chizhu 0.25s delayed meteor MUST NOT preview crossfireRelay when
    //     0 < mutCrossfireWindowTimer <= 0.25s (window expires before 15-tick detonation!)
    const simChizhuEdge = new RunelineSim(280112, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 8,
      starterHeroes: ['jinge', 'chizhu'],
      starterRunes: [
        'rune_wave_charge',
        'rune_spring_surge',
        'rune_jade_repair',
        'rune_gate_bastion',
        'rune_vanguard_oath',
      ],
      bonusTagCounts: { 星: 2 },
      weeklyMutators: ['mut_crossfire_tempo', 'mut_turbo_energy'],
    });
    simChizhuEdge.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // jinge (arms without stalling rear pack)
    simChizhuEdge.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // chizhu (far back so pack stays dense!)
    simChizhuEdge.issueCommand({ type: 'start_wave' });
    let chizhuEdgeArmed = false;
    let chizhuEdgeChecked = false;
    let chizhuEdgePreviewRefund = -1;
    let chizhuEdgeCastTick = -1;
    for (let t = 0; t < TICK_RATE * 65 && simChizhuEdge.getPhase() === 'wave'; t++) {
      simChizhuEdge.step(1);
      const tickEvs = simChizhuEdge.drainEvents();
      const snap = simChizhuEdge.getSnapshot();
      const hL = snap.slots[3];
      const hC = snap.slots[7];
      if (!chizhuEdgeArmed && hL && hC && hL.energy >= hL.maxEnergy && hC.energy >= hC.maxEnergy) {
        const pL = simChizhuEdge.previewUlt(3);
        const pC0 = simChizhuEdge.previewUlt(7);
        if (pL && pL.grade === 'perfect' && pC0 && pC0.grade === 'perfect') {
          expect(simChizhuEdge.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
          chizhuEdgeArmed = true;
          continue;
        }
      }
      if (
        chizhuEdgeArmed &&
        chizhuEdgeCastTick < 0 &&
        hC &&
        hC.energy >= hC.maxEnergy &&
        (snap.mutCrossfireWindowTimer ?? 0) > 0.05 &&
        (snap.mutCrossfireWindowTimer ?? 0) <= 0.24
      ) {
        const pC = simChizhuEdge.previewUlt(7);
        if (pC && pC.grade === 'perfect') {
          // Window will expire before chizhu's 0.25s fuse finishes -> preview MUST NOT promise crossfireRelay!
          expect(pC.crossfireRelay).toBeUndefined();
          chizhuEdgePreviewRefund = pC.refundEnergy;
          expect(simChizhuEdge.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
          chizhuEdgeCastTick = t;
          continue;
        }
      }
      if (chizhuEdgeCastTick >= 0 && t > chizhuEdgeCastTick && t <= chizhuEdgeCastTick + 30) {
        const imp = tickEvs.find((e) => e.type === 'ult_impact' && e.heroId === 'chizhu');
        if (imp && imp.type === 'ult_impact') {
          expect(imp.energyRefund).toBeCloseTo(chizhuEdgePreviewRefund, 3);
          expect(simChizhuEdge.getSnapshot().mutCrossfireAsBuffTimer).toBe(0);
          chizhuEdgeChecked = true;
          break;
        }
      }
    }
    expect(chizhuEdgeChecked).toBe(true);

    // 4c) Audit P1-4 regression: 4.5s window cleanly outlives abyss_seal 3.0s ultResonanceTimer with 1.5s headroom!
    const simAbyssCompat = new RunelineSim(280113, {
      mapId: 'qingya_trail',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 8,
      starterHeroes: ['jinge', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_jade_repair', 'rune_gate_bastion', 'rune_vanguard_oath'],
      weeklyMutators: ['mut_crossfire_tempo', 'mut_turbo_energy'],
    });
    simAbyssCompat.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    simAbyssCompat.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    simAbyssCompat.issueCommand({ type: 'start_wave' });
    let abyssCastTick = -1;
    let abyssRelayAfterResonance = false;
    for (let t = 0; t < TICK_RATE * 65 && simAbyssCompat.getPhase() === 'wave'; t++) {
      simAbyssCompat.step(1);
      const snap = simAbyssCompat.getSnapshot();
      const hL = snap.slots[3];
      const hY = snap.slots[7];
      if (abyssCastTick < 0 && hL && hY && hL.energy >= hL.maxEnergy && hY.energy >= hY.maxEnergy) {
        const pL = simAbyssCompat.previewUlt(3);
        const pY0 = simAbyssCompat.previewUlt(7);
        if (pL && pL.grade === 'perfect' && pY0 && pY0.grade === 'perfect') {
          expect(simAbyssCompat.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
          abyssCastTick = t;
          continue;
        }
      }
      if (abyssCastTick >= 0 && snap.ultResonanceTimer === 0 && (snap.mutCrossfireWindowTimer ?? 0) > 1.0) {
        const pY = simAbyssCompat.previewUlt(7);
        if (pY && pY.grade === 'perfect') {
          expect(pY.ultConflict).toBeUndefined();
          expect(pY.crossfireRelay).toBe(true);
          abyssRelayAfterResonance = true;
          break;
        }
      }
    }
    expect(abyssRelayAfterResonance).toBe(true);

    // 5) Bit-exact RL2 share code round-trip
    const replay = relayRes.sim.exportReplay();
    const hash = relayRes.sim.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('enforces mut_gate_crescendo (+15% HP, +6% speed, <42% outer -20% incl. 霜(6), burn DoT exempt, >=60% inner +20% & 1.25x shield shatter) with bit-exact replay', () => {
    // 1) Exact +15% HP, +6% speed, and exact 0.80x direct hit in outer entry (<42% path)
    const runOuterHit = (withMut: boolean) => {
      const sim = new RunelineSim(280201, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_gate_crescendo'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let firstMaxHp = 0;
      let firstSpeed = 0;
      let outerDmg = 0;
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        const pre = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e]));
        sim.step(1);
        const snap = sim.getSnapshot();
        if (firstMaxHp === 0 && snap.enemies[0]) {
          firstMaxHp = snap.enemies[0].maxHp;
          firstSpeed = snap.enemies[0].speed;
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            const tgt = pre.get(ev.enemyId);
            if (tgt && tgt.dangerRatio < 0.42) {
              outerDmg = ev.amount;
              return { firstMaxHp, firstSpeed, outerDmg };
            }
          }
        }
      }
      return { firstMaxHp, firstSpeed, outerDmg };
    };
    const baseOuter = runOuterHit(false);
    const mutOuter = runOuterHit(true);
    expect(mutOuter.firstMaxHp).toBe(Math.round(baseOuter.firstMaxHp * 1.15));
    expect(mutOuter.firstSpeed).toBeCloseTo(baseOuter.firstSpeed * 1.06, 3);
    expect(baseOuter.outerDmg).toBeGreaterThan(0);
    expect(mutOuter.outerDmg).toBeCloseTo(baseOuter.outerDmg * 0.8, 4);

    // 2) Exact 1.20x direct hit in inner kill-zone (>=60% path) + exact 1.20 * 1.25 = 1.50x shield shatter on shielded ward_turtle
    const runInnerHits = (withMut: boolean) => {
      const sim = new RunelineSim(280202, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 6, // has ward_turtle with 55% shield + ink_runner
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_gate_crescendo'] : [],
      });
      // Move jinge to far back slot 7 (near gate, dangerRatio >= 0.60) so first hits land strictly in inner kill-zone!
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });
      let innerUnshieldedDmg = 0;
      let innerTurtleShieldDrop = 0;
      for (let t = 0; t < TICK_RATE * 65 && sim.getPhase() === 'wave'; t++) {
        const pre = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e]));
        sim.step(1);
        const evs = sim.drainEvents();
        const post = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e]));
        for (const ev of evs) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            const p0 = pre.get(ev.enemyId);
            const p1 = post.get(ev.enemyId);
            if (!p0 || p0.dangerRatio < 0.6) continue;
            if (innerUnshieldedDmg === 0 && p0.type === 'ink_runner' && p0.shield === 0) {
              innerUnshieldedDmg = ev.amount;
            }
            if (
              innerTurtleShieldDrop === 0 &&
              p0.type === 'ward_turtle' &&
              p0.shield > 60 &&
              p1 &&
              p1.shield > 0 &&
              p1.shield < p0.shield
            ) {
              innerTurtleShieldDrop = p0.shield - p1.shield;
            }
          }
        }
        if (innerUnshieldedDmg > 0 && innerTurtleShieldDrop > 0) break;
      }
      return { sim, innerUnshieldedDmg, innerTurtleShieldDrop };
    };
    const baseInner = runInnerHits(false);
    const mutInner = runInnerHits(true);
    expect(baseInner.innerUnshieldedDmg).toBeGreaterThan(0);
    expect(mutInner.innerUnshieldedDmg).toBeCloseTo(baseInner.innerUnshieldedDmg * 1.2, 3);
    expect(baseInner.innerTurtleShieldDrop).toBeGreaterThan(0);
    // Inner kill-zone combines +20% damage AND 1.25x shield shatter = exact 1.50x shield strip!
    expect(mutInner.innerTurtleShieldDrop).toBeCloseTo(baseInner.innerTurtleShieldDrop * 1.5, 3);

    // 3) 霜(6) brittle obeys outer 0.80x penalty AND burn DoT in outer entry (<42%) is strictly exempt (1.000x)
    const runFrostOuter = (withMut: boolean) => {
      const sim = new RunelineSim(280203, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 2,
        starterHeroes: ['linyan'],
        bonusTagCounts: { 霜: 6 },
        weeklyMutators: withMut ? ['mut_gate_crescendo'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let hits = 0;
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        const pre = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'linyan') {
            hits += 1;
            const tgt = pre.get(ev.enemyId);
            if (hits === 2 && tgt && tgt.slowTimer > 0 && tgt.dangerRatio < 0.42) {
              const syn = sim.getSnapshot().synergyBonuses;
              return {
                dmg: ev.amount,
                preHp: tgt.hp,
                armor: tgt.effectiveArmor,
                vulnRatio: tgt.vulnRatio,
                brittleRatio: syn.controlledHitCurrentHpRatio,
              };
            }
          }
        }
      }
      return null;
    };
    const fBase = runFrostOuter(false)!;
    const fMut = runFrostOuter(true)!;
    expect(fBase).not.toBeNull();
    expect(fMut).not.toBeNull();
    // Exact post-brittle 0.80x outer-band check (accounts for +15% enemy HP scaling on 霜(6) current-HP brittle term!)
    const expectedPostBrittleOuterDmg =
      0.8 *
      (fBase.dmg +
        fMut.brittleRatio *
          (fMut.preHp - fBase.preHp) *
          (100 / (100 + fMut.armor)) *
          (1 + fMut.vulnRatio));
    expect(fMut.dmg).toBeCloseTo(expectedPostBrittleOuterDmg, 2);
    expect(fMut.dmg).toBeLessThan(fBase.dmg * 0.88);

    const runOuterBurnTick = (withMut: boolean) => {
      const sim = new RunelineSim(280204, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['chizhu'],
        weeklyMutators: withMut ? ['mut_gate_crescendo'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        const pre = new Map(sim.getSnapshot().enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn') {
            const tgt = pre.get(ev.enemyId);
            if (tgt && tgt.dangerRatio < 0.42) return ev.amount;
          }
        }
      }
      return 0;
    };
    const burnBase = runOuterBurnTick(false);
    const burnMut = runOuterBurnTick(true);
    expect(burnBase).toBeGreaterThan(0);
    expect(burnMut).toBeCloseTo(burnBase, 4);

    // 4) Bit-exact RL2 share code round-trip
    const replay = mutInner.sim.exportReplay();
    const hash = mutInner.sim.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('round-trips RLC & RL2 codes for mutators 16..17 (3-byte varint 0x30000) and preserves legacy 16-mutator weekly records', () => {
    const cfg = {
      seed: 20261228,
      mapId: 'mirror_crossing' as const,
      difficulty: 'abyss_seal' as const,
      mutators: ['mut_crossfire_tempo', 'mut_gate_crescendo'] as const,
    };
    const rlc = encodeCustomChallengeCode(cfg);
    expect(rlc.split('-')).toHaveLength(4); // RLC-<meta>-<mutMask>-<seed>
    const decoded = decodeCustomChallengeCode(rlc);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.config).toEqual(cfg);
    }

    // Invalid mutator bit 18 (1 << 18 = 262144) is strictly rejected
    const badParts = rlc.split('-');
    const badCode = `${badParts[0]}-${badParts[1]}-${(1 << 18).toString(36).toUpperCase()}-${badParts[3]}`;
    expect(decodeCustomChallengeCode(badCode).ok).toBe(false);

    // Legacy 16-mutator weekly record compatibility (poolSize = 16) vs live 18-mutator enforcement
    let legacyDiffWeek = '';
    for (let w = 1; w <= 52; w++) {
      const wk = `2026-W${String(w).padStart(2, '0')}`;
      const leg16 = getLegacyWeeklyMutatorsForPoolSize(wk, 16);
      const cur18 = getWeeklyChallengeConfig(wk).mutators;
      if (leg16[0] !== cur18[0] || leg16[1] !== cur18[1]) {
        legacyDiffWeek = wk;
        break;
      }
    }
    expect(legacyDiffWeek.length).toBeGreaterThan(0);

    const wkCfg = getWeeklyChallengeConfig(legacyDiffWeek);
    const leg16Mutators = getLegacyWeeklyMutatorsForPoolSize(legacyDiffWeek, 16);
    const legSim = new RunelineSim(wkCfg.seed, {
      mapId: wkCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      weeklyMutators: [...leg16Mutators],
    });
    for (const h of legSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      legSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    legSim.issueCommand({ type: 'start_wave' });
    legSim.step(TICK_RATE * 2);
    const legReplay = legSim.exportReplay();
    const legHash = legSim.getStateHash();

    // Persisted legacy 16-mutator weekly record passes strict validation
    expect(
      isValidWeeklyRecord(legacyDiffWeek, {
        weekKey: legacyDiffWeek,
        seed: wkCfg.seed,
        mapId: wkCfg.mapId,
        mutators: leg16Mutators,
        victory: false,
        waveReached: 1,
        totalWaves: 30,
        baseHp: 0,
        perfectUlts: 0,
        stateHash: legHash,
        verified: true,
        balanceVersion: CURRENT_BALANCE_VERSION,
        updatedAt: Date.now(),
        replay: legReplay,
      }),
    ).toBe(true);

    // Live submission rejects old 16-mutator pair (enforces current 18-mutator weekly rotation)
    expect(verifyWeeklyRunSubmission(legacyDiffWeek, legReplay, legHash).ok).toBe(false);
  });

  it('[Audit R7 P1-1 & P1-2] enforces mut_gate_crescendo vermilion pressure discipline and prevents bots.ts good-ult deadlock when no crossfire window is active', () => {
    // 1) [P1-2] Under mut_crossfire_tempo with mutCrossfireWindowTimer === 0 (no active relay window to protect),
    // smart_ult must still cast a high-value 'good' setup opener when a burst ally is ready (instead of deadlocking),
    // while strictly holding non-emergency 'good' ults once mutCrossfireWindowTimer > 0.
    const sim = new RunelineSim(280701, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      startWave: 3,
      starterHeroes: ['qingsuo', 'xingren'],
      weeklyMutators: ['mut_crossfire_tempo'],
    });
    sim.issueCommand({ type: 'start_wave' });

    let foundUnarmedGoodSetup = false;
    let castUnarmedGoodSetup = false;
    for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const qHero = snap.heroes.find((h) => h.slotIndex === 0);
      const xHero = snap.heroes.find((h) => h.slotIndex === 1);
      if (!qHero || !xHero || qHero.energy < qHero.maxEnergy || xHero.energy < xHero.maxEnergy) {
        continue;
      }
      const qPreview = sim.previewUlt(0);
      const xPreview = sim.previewUlt(1);
      if (
        (snap.mutCrossfireWindowTimer ?? 0) === 0 &&
        qPreview &&
        xPreview &&
        qPreview.grade === 'good' &&
        !qPreview.ultConflict &&
        qPreview.hitCount >= 3 &&
        qPreview.maxDangerRatio < 0.55 &&
        xPreview.grade !== 'perfect' &&
        !xPreview.willInterruptBoss &&
        xPreview.maxDangerRatio < 0.55
      ) {
        foundUnarmedGoodSetup = true;
        castUnarmedGoodSetup = decideAndCastUlt(sim, 'smart_ult');
        break;
      }
    }
    expect(foundUnarmedGoodSetup).toBe(true);
    expect(castUnarmedGoodSetup).toBe(true);

    // Once a clean 破阵绝机 arms the 4.5s relay window, a non-emergency 'good' ult must still be held to protect the window!
    const simArmed = new RunelineSim(280702, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      startWave: 6,
      starterHeroes: ['luodun', 'qingsuo', 'xingren'],
      weeklyMutators: ['mut_crossfire_tempo'],
    });
    simArmed.issueCommand({ type: 'start_wave' });
    let armedWindow = false;
    let heldGoodWhileArmed = false;
    for (let t = 0; t < TICK_RATE * 55 && simArmed.getPhase() === 'wave'; t++) {
      simArmed.step(1);
      const snap = simArmed.getSnapshot();
      if (!armedWindow) {
        // Arm the 4.5s relay window with luodun (non-setup hero) once qingsuo & xingren are also full energy
        const allReady = snap.heroes.every((h) => h.energy >= h.maxEnergy);
        const lp = simArmed.previewUlt(0);
        if (allReady && lp && lp.grade === 'perfect' && !lp.ultConflict && lp.maxDangerRatio < 0.6) {
          expect(simArmed.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          armedWindow = (simArmed.getSnapshot().mutCrossfireWindowTimer ?? 0) > 0;
        }
        continue;
      }
      if ((snap.mutCrossfireWindowTimer ?? 0) <= 0.5) continue;
      // Look for a state where qingsuo (setup) & xingren (burst) are ready with 'good' (and NO ready hero has 'perfect')
      const readyPreviews = snap.heroes
        .filter((h) => h.energy >= h.maxEnergy)
        .map((h) => simArmed.previewUlt(h.slotIndex))
        .filter((p): p is NonNullable<typeof p> => p !== null);
      const hasGood = readyPreviews.some(
        (p) => p.grade === 'good' && !p.ultConflict && p.maxDangerRatio < 0.58 && p.hitCount >= 3,
      );
      const hasPerfect = readyPreviews.some(
        (p) => p.grade === 'perfect' || p.willInterruptBoss || p.maxDangerRatio >= 0.62,
      );
      if (hasGood && !hasPerfect) {
        const cast = decideAndCastUlt(simArmed, 'smart_ult');
        expect(cast).toBe(false);
        heldGoodWhileArmed = true;
        break;
      }
    }
    expect(armedWindow).toBe(true);
    expect(heldGoodWhileArmed).toBe(true);

    // 2) [P1-1] mut_gate_crescendo vermilion pressure discipline:
    // inner zone (>=60%) net HP-adjusted direct multiplier must stay <= 1.06 (no free +17% DPS inflation),
    // while outer zone (<42%) suppresses direct hits to 0.80x and enemy HP scales to 1.15x.
    const measureZone = (withMut: boolean, nearGate: boolean) => {
      const s = new RunelineSim(280703, {
        mapId: 'qingya_trail',
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_gate_crescendo'] : [],
      });
      if (nearGate) {
        s.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      }
      s.issueCommand({ type: 'start_wave' });
      let maxHp = 0;
      let dmg = 0;
      for (let t = 0; t < TICK_RATE * 65 && s.getPhase() === 'wave'; t++) {
        const pre = new Map(s.getSnapshot().enemies.map((e) => [e.id, e]));
        if (maxHp === 0 && s.getSnapshot().enemies.length > 0) {
          maxHp = s.getSnapshot().enemies[0]!.maxHp;
        }
        s.step(1);
        for (const ev of s.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            const tgt = pre.get(ev.enemyId);
            if (!tgt) continue;
            if (!nearGate && tgt.dangerRatio < 0.42) {
              dmg = ev.amount;
              return { maxHp, dmg };
            }
            if (nearGate && tgt.dangerRatio >= 0.6) {
              dmg = ev.amount;
              return { maxHp, dmg };
            }
          }
        }
      }
      return { maxHp, dmg };
    };
    const bOut = measureZone(false, false);
    const mOut = measureZone(true, false);
    const bIn = measureZone(false, true);
    const mIn = measureZone(true, true);
    const hpRatio = mOut.maxHp / bOut.maxHp;
    const outerDmgRatio = mOut.dmg / bOut.dmg;
    const innerDmgRatio = mIn.dmg / bIn.dmg;
    expect(mOut.maxHp).toBe(Math.round(bOut.maxHp * 1.15));
    expect(outerDmgRatio).toBeCloseTo(0.8, 3);
    expect(innerDmgRatio).toBeCloseTo(1.2, 3);
    expect(innerDmgRatio / hpRatio).toBeLessThanOrEqual(1.06);
  });

  it('[Review P1] resets mutCrossfireWindowTimer, mutCrossfireLastHeroId & mutCrossfireAsBuffTimer cleanly on checkWaveClear() (prep/victory)', () => {
    // Use mut_crossfire_tempo + mut_turbo_energy on Wave 2 with linyan + luodun parked at slots 6/7:
    // the full Wave 2 clump arrives while both are at 100 energy, so linyan (perfect) -> luodun (crossfireRelay perfect)
    // wipes the wave immediately while both mutCrossfireWindowTimer & mutCrossfireAsBuffTimer are >0;
    // checkWaveClear() MUST immediately reset all 3 fields in both getSnapshot() & getRenderSnapshot().
    const sim = new RunelineSim(280801, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 2,
      starterHeroes: ['linyan', 'luodun', 'jinge'],
      weeklyMutators: ['mut_crossfire_tempo', 'mut_turbo_energy'],
    });
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 })).toBe(true);
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 })).toBe(true);
    sim.issueCommand({ type: 'start_wave' });

    let prevWindow = 0;
    let prevAsBuff = 0;
    let firedFirst = false;
    let firedRelay = false;
    for (let t = 0; t < TICK_RATE * 90 && sim.getPhase() === 'wave'; t++) {
      const snap = sim.getSnapshot();
      const linyan = snap.heroes.find((h) => h.id === 'linyan')!;
      const luodun = snap.heroes.find((h) => h.id === 'luodun')!;
      if (!firedFirst) {
        const pL = sim.previewUlt(linyan.slotIndex);
        if (
          linyan.energy >= linyan.maxEnergy &&
          luodun.energy >= luodun.maxEnergy &&
          pL &&
          pL.grade === 'perfect' &&
          pL.hitCount >= 3
        ) {
          firedFirst = sim.issueCommand({ type: 'cast_ult', slotIndex: linyan.slotIndex });
        }
      } else if (!firedRelay) {
        const pD = sim.previewUlt(luodun.slotIndex);
        if (luodun.energy >= luodun.maxEnergy && pD && pD.crossfireRelay) {
          firedRelay = sim.issueCommand({ type: 'cast_ult', slotIndex: luodun.slotIndex });
        }
      }
      const preStep = sim.getSnapshot();
      prevWindow = preStep.mutCrossfireWindowTimer ?? 0;
      prevAsBuff = preStep.mutCrossfireAsBuffTimer ?? 0;
      sim.step(1);
    }

    expect(sim.getPhase()).not.toBe('wave');
    expect(sim.getPhase()).not.toBe('defeat');
    expect(firedFirst).toBe(true);
    expect(firedRelay).toBe(true);
    // Confirm the wave genuinely cleared while a crossfire relay was still active!
    expect(prevWindow).toBeGreaterThan(0);
    expect(prevAsBuff).toBeGreaterThan(0);

    // Immediately after checkWaveClear(), both getSnapshot() & getRenderSnapshot() must report all 3 fields cleanly cleared!
    const snapClear = sim.getSnapshot();
    const renderClear = sim.getRenderSnapshot();
    expect(snapClear.mutCrossfireWindowTimer).toBe(0);
    expect(snapClear.mutCrossfireLastHeroId).toBeNull();
    expect(snapClear.mutCrossfireAsBuffTimer).toBe(0);
    expect(renderClear.mutCrossfireWindowTimer).toBe(0);
    expect(renderClear.mutCrossfireLastHeroId).toBeNull();
    expect(renderClear.mutCrossfireAsBuffTimer).toBe(0);
  });
});
