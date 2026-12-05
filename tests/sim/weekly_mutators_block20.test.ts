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
  encodeReplayShareCode,
  getLegacyWeeklyMutatorsForPoolSize,
  isValidWeeklyRecord,
  parseAndVerifyReplayJson,
  validateWeeklyReplayConfig,
} from '../../src/meta/storage';
import {
  decodeCustomChallengeCode,
  defaultCustomChallengeConfig,
  encodeCustomChallengeCode,
} from '../../src/meta/customChallenge';
import { renderCustomModalBody } from '../../src/ui/customModal';

const BLOCK20_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_overcharge_tide',
  'mut_ideal_resonance',
];

describe('Block 20: 2 New Purely-Additive Weekly/Custom Mutators (12 -> 14, clean 7x2 grid)', () => {
  it('appends the 2 mutators strictly at indices 12..13 with complete metadata and customModal rendering', () => {
    expect(ALL_WEEKLY_MUTATOR_IDS.length).toBeGreaterThanOrEqual(14);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(12, 14)).toEqual(BLOCK20_MUTATORS);

    for (const id of BLOCK20_MUTATORS) {
      const def = WEEKLY_MUTATOR_DEFS[id];
      expect(def.name.length).toBeGreaterThan(1);
      expect(def.shortTag.length).toBeGreaterThan(6);
      expect(def.desc.length).toBeGreaterThan(12);
      expect(def.counterHint.length).toBeGreaterThan(10);
    }

    const html = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261220), mutators: [...BLOCK20_MUTATORS] },
      statusMessage: '',
    });
    expect(html).toContain('蓄势潮涌');
    expect(html).toContain('地脉同调');
  });

  it('enforces mut_overcharge_tide (+25 overcharge cap, +8%/10 overcharge ult amp stacking with rune_overcharge_amp, +12% enemy HP, -15% basic attack energy) with bit-exact replay', () => {
    // 1) +25 overcharge cap (140 -> 165, and 155 -> 180 with rune_echo_reservoir) & +12% enemy HP
    const simBase = new RunelineSim(200101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['jinge'],
      weeklyMutators: [],
    });
    const simMut = new RunelineSim(200101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_overcharge_tide'],
    });
    const simMutEcho = new RunelineSim(200101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_echo_reservoir'],
      weeklyMutators: ['mut_overcharge_tide'],
    });
    expect(simBase.getSnapshot().heroes[0]!.maxOvercharge).toBe(140);
    expect(simMut.getSnapshot().heroes[0]!.maxOvercharge).toBe(165);
    expect(simMutEcho.getSnapshot().heroes[0]!.maxOvercharge).toBe(180);

    simBase.issueCommand({ type: 'start_wave' });
    simMut.issueCommand({ type: 'start_wave' });
    simBase.step(TICK_RATE * 6);
    simMut.step(TICK_RATE * 6);
    const bBrute = simBase.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    const mBrute = simMut.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    expect(bBrute).toBeDefined();
    expect(mBrute).toBeDefined();
    expect(mBrute.maxHp).toBe(Math.round(bBrute.maxHp * 1.12));

    // 2) Basic attack energy -15% verified cleanly across identical attack window (before any kills)
    const measureEnergyAfterWindow = (withMut: boolean) => {
      const sim = new RunelineSim(200102, {
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_overcharge_tide'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let attacks = 0;
      for (let t = 0; t < TICK_RATE * 8; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'attack') attacks += 1;
        }
      }
      return { attacks, energy: sim.getSnapshot().heroes[0]!.energy };
    };
    const eBase = measureEnergyAfterWindow(false);
    const eMut = measureEnergyAfterWindow(true);
    expect(eBase.attacks).toBeGreaterThanOrEqual(5);
    expect(eMut.attacks).toBe(eBase.attacks);
    // Exact basic attack reduction: attacks * 4.3 * 0.15
    expect(eBase.energy - eMut.energy).toBeCloseTo(eBase.attacks * 4.3 * 0.15, 2);

    // 3) +8% ult damage per 10 overcharge in BOTH previewUlt & castUlt (instant jinge & delayed chizhu), stacking additively with rune_overcharge_amp (+6% -> +14%/10)
    const measureOverchargedUlt = (heroId: 'jinge' | 'chizhu', withMut: boolean, withRune: boolean) => {
      const sim = new RunelineSim(200103, {
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: [heroId],
        starterRunes: withRune
          ? ['rune_overcharge_amp', 'rune_wave_charge', 'rune_spring_surge']
          : ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: withMut ? ['mut_overcharge_tide'] : [],
      });
      // Move hero to spring slot 2 so energy fills well past 130 quickly
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        const h = sim.getSnapshot().slots[2];
        if (h && h.energy >= 130) {
          const prev = sim.previewUlt(2);
          if (prev && prev.grade === 'perfect' && prev.hitCount >= 3) {
            const energyBefore = h.energy;
            sim.drainEvents();
            sim.issueCommand({ type: 'cast_ult', slotIndex: 2 });
            // Step 0.4s so chizhu's 0.25s delayed detonation also resolves cleanly
            sim.step(Math.ceil(TICK_RATE * 0.4));
            const evs = sim.drainEvents();
            const ultHitAmounts = evs
              .filter(
                (e): e is Extract<typeof e, { type: 'damage' }> =>
                  e.type === 'damage' && e.source === 'ult',
              )
              .map((e) => e.amount);
            return {
              sim,
              energyBefore,
              previewMult: prev.damageMult,
              ultHitAmount: ultHitAmounts.length > 0 ? Math.max(...ultHitAmounts) : 0,
            };
          }
        }
        sim.step(1);
      }
      return null;
    };

    const uBase = measureOverchargedUlt('jinge', false, false);
    const uMutOnly = measureOverchargedUlt('jinge', true, false);
    const uMutAndRune = measureOverchargedUlt('jinge', true, true);
    expect(uBase).not.toBeNull();
    expect(uMutOnly).not.toBeNull();
    expect(uMutAndRune).not.toBeNull();
    // At ~130 energy (30 overcharge), mut_overcharge_tide adds +24% ult mult, and +rune_overcharge_amp (+6%/10) adds +42% total!
    expect(uMutOnly!.previewMult / uBase!.previewMult).toBeGreaterThan(1.2);
    expect(uMutAndRune!.previewMult / uMutOnly!.previewMult).toBeGreaterThan(1.12);
    expect(uMutOnly!.ultHitAmount).toBeGreaterThan(uBase!.ultHitAmount * 1.18);
    expect(uMutAndRune!.ultHitAmount).toBeGreaterThan(uMutOnly!.ultHitAmount * 1.1);

    // Delayed chizhu ult also scales cleanly with mut_overcharge_tide overcharge multiplier
    const chizhuBase = measureOverchargedUlt('chizhu', false, false);
    const chizhuMut = measureOverchargedUlt('chizhu', true, false);
    expect(chizhuBase).not.toBeNull();
    expect(chizhuMut).not.toBeNull();
    expect(chizhuMut!.ultHitAmount).toBeGreaterThan(chizhuBase!.ultHitAmount * 1.18);

    // RL2-v3 bit-exact replay round-trip
    const replay = uMutAndRune!.sim.exportReplay();
    const hash = uMutAndRune!.sim.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('enforces mut_ideal_resonance (ideal +12% crit/+15% pen/+10% energy, mismatch -15% direct/ult dmg, +12% HP, and Map #5 Mirror Link cross-bank resonance) with bit-exact replay', () => {
    // 1) +12% enemy HP & +10% energy rate on ideal terrain (jinge on highland slot 6, zero kills for exact 1.10x rate!)
    const simBaseIdeal = new RunelineSim(200201, {
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['jinge'],
      weeklyMutators: [],
    });
    const simMutIdeal = new RunelineSim(200201, {
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_ideal_resonance'],
    });
    // Swap jinge to rear highland slot 6 so 6s energy delta measures pure passive rate with zero kill-energy noise
    simBaseIdeal.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simMutIdeal.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    const baseStartEnergy = simBaseIdeal.getSnapshot().heroes[0]!.energy;
    const mutStartEnergy = simMutIdeal.getSnapshot().heroes[0]!.energy;
    simBaseIdeal.issueCommand({ type: 'start_wave' });
    simMutIdeal.issueCommand({ type: 'start_wave' });
    simBaseIdeal.step(TICK_RATE * 6);
    simMutIdeal.step(TICK_RATE * 6);

    const baseBrute = simBaseIdeal.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    const mutBrute = simMutIdeal.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    expect(mutBrute.maxHp).toBe(Math.round(baseBrute.maxHp * 1.12));
    expect(
      (simMutIdeal.getSnapshot().heroes[0]!.energy - mutStartEnergy) /
        (simBaseIdeal.getSnapshot().heroes[0]!.energy - baseStartEnergy),
    ).toBeCloseTo(1.1, 3);

    // 2) Armor pen (+15%) & Crit (+12%) on ideal highland jinge vs heavy-armor stone_brute (48 armor)
    //    AND mismatch -15% damage on choke (neutral) jinge!
    const measureFirstNonCritBasicVsBrute = (slotIndex: number, withMut: boolean) => {
      const sim = new RunelineSim(200202, {
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_ideal_resonance'] : [],
      });
      if (slotIndex !== 0) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slotIndex });
      }
      sim.issueCommand({ type: 'start_wave' });
      let firstNonCrit = 0;
      let totalHits = 0;
      let crits = 0;
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        const bruteIds = new Set(
          sim.getSnapshot().enemies.filter((e) => e.type === 'stone_brute').map((e) => e.id),
        );
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic') {
            totalHits += 1;
            if (ev.isCrit) {
              crits += 1;
            } else if (firstNonCrit === 0 && bruteIds.has(ev.enemyId)) {
              firstNonCrit = ev.amount;
            }
          }
        }
      }
      return { sim, firstNonCrit, totalHits, crits };
    };

    // Ideal highland (slot 0): +15% armor pen increases non-crit damage vs 48-armor stone_brute cleanly (100/(100+40.8) / 100/(100+48) = 1.0511x)
    const idealBase = measureFirstNonCritBasicVsBrute(0, false);
    const idealMut = measureFirstNonCritBasicVsBrute(0, true);
    expect(idealBase.firstNonCrit).toBeGreaterThan(0);
    expect(idealMut.firstNonCrit / idealBase.firstNonCrit).toBeCloseTo((100 + 48) / (100 + 48 * 0.85), 2);
    // Ideal highland also gains +12% crit (from 0% -> 12%!)
    expect(idealBase.crits).toBe(0);
    expect(idealMut.crits).toBeGreaterThan(0);

    // Mismatched choke (slot 1, fit === 'neutral'): suffers exact -15% (0.85x) direct damage penalty and gets 0% crit!
    const misBase = measureFirstNonCritBasicVsBrute(1, false);
    const misMut = measureFirstNonCritBasicVsBrute(1, true);
    expect(misBase.firstNonCrit).toBeGreaterThan(0);
    expect(misMut.firstNonCrit / misBase.firstNonCrit).toBeCloseTo(0.85, 2);
    expect(misMut.crits).toBe(0);

    // 3) Map #5 mirror_crossing Mirror Link cross-bank resonance:
    //    jinge (锋/盾, ideal highland) on slot 7 (spring) linked with xingren (锋/星) on slot 0 (highland) gains +10% energy!
    const runMirrorLinkEnergy = (withPartner: boolean) => {
      const sim = new RunelineSim(200203, {
        mapId: 'mirror_crossing',
        waveSet: 'm1_full',
        startWave: 3,
        starterHeroes: withPartner ? ['xingren', 'jinge'] : ['jinge'],
        weeklyMutators: ['mut_ideal_resonance'],
      });
      if (withPartner) {
        // Move jinge (slot 1) -> slot 7 (spring, mirror pair 0↔7 with highland xingren!)
        sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
      } else {
        // Move solo jinge (slot 0) -> slot 7 (spring, unlinked!)
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
      }
      const startEnergy = sim.getSnapshot().slots[7]!.energy;
      sim.issueCommand({ type: 'start_wave' });
      // Step 5s before enemies reach slot 7 so energy delta comes purely from passive spring rate (clean exact 1.10x ratio!)
      sim.step(TICK_RATE * 5);
      const jinge = sim.getSnapshot().slots[7]!;
      return { sim, energyDelta: jinge.energy - startEnergy, linked: sim.getSnapshot().mirrorLinkedSlots };
    };
    const soloSpring = runMirrorLinkEnergy(false);
    const linkedSpring = runMirrorLinkEnergy(true);
    expect(soloSpring.linked).toEqual([]);
    expect(linkedSpring.linked).toEqual([0, 7]);
    expect(linkedSpring.energyDelta / soloSpring.energyDelta).toBeCloseTo(1.1, 3);

    // 4) Map #5 Mirror Link rescues a neutral-terrain hero (linyan on choke slot 5) from the -15% mismatch penalty
    //    when linked with an ideal-terrain partner on spring slot 2 (bingzhang, sharing 霜)!
    const measureLinyanChokeHit = (withMirrorPartner: boolean) => {
      const sim = new RunelineSim(200204, {
        mapId: 'mirror_crossing',
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: withMirrorPartner ? ['linyan', 'bingzhang'] : ['linyan'],
        weeklyMutators: ['mut_ideal_resonance'],
      });
      // Place linyan on choke slot 5 (neutral terrain for single-target linyan); optional bingzhang on spring slot 2 (mirror pair 2↔5!)
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
      if (withMirrorPartner) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 2 });
      }
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'linyan' && ev.source === 'basic' && !ev.isCrit) {
            return { amount: ev.amount, linked: sim.getSnapshot().mirrorLinkedSlots };
          }
        }
      }
      return null;
    };
    const linyanUnlinked = measureLinyanChokeHit(false);
    const linyanRescued = measureLinyanChokeHit(true);
    expect(linyanUnlinked).not.toBeNull();
    expect(linyanRescued).not.toBeNull();
    expect(linyanUnlinked!.linked).toEqual([]);
    expect(linyanRescued!.linked).toEqual([2, 5]);
    // Rescued linyan avoids the 0.85x mismatch penalty (and gains +15% armor pen) -> strictly >1.15x higher non-crit hit!
    expect(linyanRescued!.amount / linyanUnlinked!.amount).toBeGreaterThan(1.15);

    // 5) P1-1 parity: spring-ideal yexing passive multi-hit splash energy also scales by exact +10% under mut_ideal_resonance!
    const measureYexingSpringEnergy = (withMut: boolean) => {
      const sim = new RunelineSim(200205, {
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: ['yexing'],
        weeklyMutators: withMut ? ['mut_ideal_resonance'] : [],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      const eStart = sim.getSnapshot().slots[2]!.energy;
      sim.issueCommand({ type: 'start_wave' });
      // Stop right after first multi-hit splash impact on high-HP wave 6 (zero kills -> pure passive + basic + splash energy!)
      let splashHits = 0;
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'splash') splashHits += 1;
        }
        if (splashHits >= 2) break;
      }
      return { splashHits, energyDelta: sim.getSnapshot().slots[2]!.energy - eStart };
    };
    const yexingBase = measureYexingSpringEnergy(false);
    const yexingMut = measureYexingSpringEnergy(true);
    expect(yexingBase.splashHits).toBeGreaterThanOrEqual(2);
    expect(yexingMut.splashHits).toBe(yexingBase.splashHits);
    expect(yexingMut.energyDelta / yexingBase.energyDelta).toBeCloseTo(1.1, 3);

    // RL2-v3 bit-exact replay round-trip
    const replay = linkedSpring.sim.exportReplay();
    const hash = linkedSpring.sim.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('round-trips RLC custom codes with mutators 12..13 and preserves backward compatibility for legacy 12-mutator weekly records', () => {
    const cfg = {
      seed: 20261220,
      mapId: 'mirror_crossing' as const,
      difficulty: 'abyss_seal' as const,
      mutators: ['mut_bastion_fervor', 'mut_overcharge_tide', 'mut_ideal_resonance'] as WeeklyMutatorId[],
    };
    const code = encodeCustomChallengeCode(cfg);
    const decoded = decodeCustomChallengeCode(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.config).toEqual(cfg);
    }

    // Legacy 12-mutator weekly pair (pre-Block 20) is rejected for live submission yet accepted for persisted records!
    let weekWithDiff12: string | null = null;
    for (let w = 1; w <= 52; w++) {
      const wk = `2026-W${String(w).padStart(2, '0')}`;
      const cur = getWeeklyChallengeConfig(wk).mutators;
      const leg12 = getLegacyWeeklyMutatorsForPoolSize(wk, 12);
      if (cur[0] !== leg12[0] || cur[1] !== leg12[1]) {
        weekWithDiff12 = wk;
        break;
      }
    }
    expect(weekWithDiff12).not.toBeNull();
    const wkCfg = getWeeklyChallengeConfig(weekWithDiff12!);
    const legacy12Pair = getLegacyWeeklyMutatorsForPoolSize(weekWithDiff12!, 12);
    const leg12Sim = new RunelineSim(wkCfg.seed, {
      mapId: wkCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      weeklyMutators: legacy12Pair,
    });
    for (const h of leg12Sim.getSnapshot().draft!.candidates.slice(0, 3)) {
      leg12Sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    leg12Sim.issueCommand({ type: 'start_wave' });
    leg12Sim.step(TICK_RATE);
    const leg12Replay = leg12Sim.exportReplay();

    expect(validateWeeklyReplayConfig(weekWithDiff12!, leg12Replay).ok).toBe(false);
    expect(
      validateWeeklyReplayConfig(weekWithDiff12!, leg12Replay, { allowLegacyRuleset: true }).ok,
    ).toBe(true);
    expect(
      isValidWeeklyRecord(weekWithDiff12!, {
        weekKey: weekWithDiff12!,
        seed: wkCfg.seed,
        mapId: wkCfg.mapId,
        mutators: [legacy12Pair[0], legacy12Pair[1]],
        victory: false,
        waveReached: 5,
        totalWaves: 30,
        baseHp: 0,
        perfectUlts: 0,
        stateHash: leg12Sim.getStateHash(),
        replay: leg12Replay,
        verified: true,
        updatedAt: 1_796_060_000_000,
      }),
    ).toBe(true);
  });

  it('keeps previewUlt.refundEnergy in exact parity with handleCastUlt above 165 energy (mut_overcharge_tide + mut_overclock_boss + rune_echo_reservoir)', () => {
    const sim = new RunelineSim(200505, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_echo_reservoir', 'rune_spring_surge', 'rune_wave_charge'],
      weeklyMutators: ['mut_overcharge_tide', 'mut_overclock_boss', 'mut_turbo_energy'],
    });
    // Put jinge on spring slot 2 so natural combat energy climbs past 175 before Boss telegraph
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    sim.issueCommand({ type: 'start_wave' });

    let telegraphTickFound = false;
    for (let t = 0; t < TICK_RATE * 40 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const hero = snap.slots[2];
      const boss = snap.enemies.find((e) => e.isBoss && e.bossTelegraphTimer > 0);
      if (hero && hero.energy >= 175 && boss) {
        const preview = sim.previewUlt(2);
        if (preview && preview.hitCount > 0) {
          telegraphTickFound = true;
          const overchargeAmt = Math.max(0, hero.energy - hero.maxEnergy);
          // V10 P0-2 fix: overcharge buffer 90 (mut_overcharge_tide + rune_echo_reservoir + rune_spring_surge)
          // preserves stored overcharge (up to 82) and keeps Boss-interrupt refund headroom up to 94 (<100)
          expect(preview.refundEnergy).toBeGreaterThan(10);
          sim.drainEvents();
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          const impact = sim.drainEvents().find((ev) => ev.type === 'ult_impact');
          expect(impact).toBeDefined();
          if (impact && impact.type === 'ult_impact') {
            expect(impact.energyRefund).toBeCloseTo(preview.refundEnergy, 4);
          }
          expect(sim.getSnapshot().slots[2]!.energy).toBeCloseTo(
            Math.min(82, overchargeAmt) + preview.refundEnergy,
            4,
          );
          expect(sim.getSnapshot().slots[2]!.energy).toBeLessThanOrEqual(94.01);
          break;
        }
      }
    }
    expect(telegraphTickFound).toBe(true);
  });
});
