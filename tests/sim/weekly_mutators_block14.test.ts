import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  ENEMY_DEFS,
  HERO_DEFS,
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

const BLOCK14_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_aftershock_pulse',
  'mut_bastion_fervor',
];

describe('Block 14: 2 New Purely-Additive Weekly/Custom Mutators (10 -> 12, clean 6x2 grid)', () => {
  it('appends the 2 mutators strictly at indices 10..11 with complete metadata and customModal rendering', () => {
    expect(ALL_WEEKLY_MUTATOR_IDS.length).toBeGreaterThanOrEqual(12);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(10, 12)).toEqual(BLOCK14_MUTATORS);

    for (const id of BLOCK14_MUTATORS) {
      const def = WEEKLY_MUTATOR_DEFS[id];
      expect(def.name.length).toBeGreaterThan(1);
      expect(def.shortTag.length).toBeGreaterThan(6);
      expect(def.desc.length).toBeGreaterThan(12);
      expect(def.counterHint.length).toBeGreaterThan(10);
    }

    const html = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261214), mutators: [...BLOCK14_MUTATORS] },
      statusMessage: '',
    });
    expect(html).toContain('绝机震波');
    expect(html).toContain('玄盾激锋');
  });

  it('enforces mut_aftershock_pulse (1.08x speed, 8s +10% shield cap 25%, perfect >=3 hits 30% armor-ignore 1.5x-shatter aftershock, blocked on early/conflict) with bit-exact replay', () => {
    // 1) Enemy speed +8% & 8.0s periodic +10% shield pulse (capped at 25% maxHp) on non-summon foes (Wave 1 has ink_runner & stone_brute)
    const simBase = new RunelineSim(140101, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: [],
    });
    const simMut = new RunelineSim(140101, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_aftershock_pulse'],
    });
    // Move jinge to rear choke slot 7 (range=235, far from upper path) so stone_brute walks cleanly past 24s untouched
    simBase.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    simMut.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    simBase.issueCommand({ type: 'start_wave' });
    simMut.issueCommand({ type: 'start_wave' });
    // Wave 1 stone_brute spawns at t=7.5s, just before the first 8.0s shield pulse!
    simBase.step(Math.ceil(TICK_RATE * 7.6));
    simMut.step(Math.ceil(TICK_RATE * 7.6));

    const bRunner = simBase.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const mRunner = simMut.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    expect(mRunner.speed / bRunner.speed).toBeCloseTo(1.08, 3);
    const mBrute = simMut.getSnapshot().enemies.find((e) => e.type === 'stone_brute')!;
    expect(mBrute).toBeDefined();
    expect(mBrute.shield).toBe(0);

    // Advance past 8.0s -> non-summon stone_brute gains exact 10% maxHp shield; past 24s -> capped at 25% maxHp!
    simMut.step(Math.ceil(TICK_RATE * 0.6)); // t=8.2s (1 pulse fired at t=8.0s)
    const mBruteAfter1 = simMut.getSnapshot().enemies.find((e) => e.id === mBrute.id)!;
    expect(mBruteAfter1).toBeDefined();
    expect(mBruteAfter1.shield).toBe(Math.round(mBruteAfter1.maxHp * 0.1));

    simMut.step(TICK_RATE * 16); // t=24.2s (3 pulses fired -> 30% raw clamped strictly to 25% cap!)
    const mBruteAfter3 = simMut.getSnapshot().enemies.find((e) => e.id === mBrute.id)!;
    expect(mBruteAfter3).toBeDefined();
    expect(mBruteAfter3.shield).toBe(Math.round(mBruteAfter3.maxHp * 0.25));

    // 2) Perfect ult (>=3 hits) triggers exact 30% armor-ignore 'synergy' aftershock (including on chizhu's delayed ult!),
    //    while early cast AND Ascension ultConflict produce ZERO synergy aftershock!
    const runUltAftershockCheck = (heroId: 'jinge' | 'chizhu', wantEarly: boolean) => {
      const sim = new RunelineSim(140102, {
        waveSet: 'm1_full',
        startWave: wantEarly ? 1 : 6,
        enableDraft: false,
        starterHeroes: [heroId],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_aftershock_pulse'],
      });
      // Wave 6 of m1_full (<48 foes, no Boss shield) has tanky unshielded stone_brutes -> guarantees clean exact 0.30 ratio!
      const slot = wantEarly ? 2 : 0;
      if (slot !== 0) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slot });
      }
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 60; t++) {
        const snap = sim.getSnapshot();
        const h = snap.slots[slot];
        if (h && h.energy >= h.maxEnergy && snap.enemies.length >= 1) {
          const prev = sim.previewUlt(slot);
          const match = wantEarly
            ? prev !== null && prev.grade === 'early'
            : prev !== null && prev.grade === 'perfect' && prev.hitCount >= 3;
          if (prev && match) {
            const px = prev.x;
            const py = prev.y;
            const pRadSq = prev.radius * prev.radius;
            // Note: also ensure at least one unshielded tanky stone_brute is inside radius before casting!
            const hasUnshieldedBrute =
              wantEarly ||
              snap.enemies.some(
                (e) =>
                  e.type === 'stone_brute' &&
                  e.shield === 0 &&
                  (e.x - px) * (e.x - px) + (e.y - py) * (e.y - py) <= pRadSq,
              );
            if (!hasUnshieldedBrute) {
              sim.step(1);
              continue;
            }
            const preShieldById = new Map(snap.enemies.map((e) => [e.id, e.shield]));
            sim.drainEvents();
            sim.issueCommand({ type: 'cast_ult', slotIndex: slot });
            // Step 0.4s so chizhu's 0.25s telegraph fire ult also detonates
            sim.step(Math.ceil(TICK_RATE * 0.4));
            const evs = sim.drainEvents();
            const ultHits = evs.filter(
              (e): e is Extract<typeof e, { type: 'damage' }> =>
                e.type === 'damage' && e.heroId === heroId && e.source === 'ult',
            );
            const synHits = evs.filter(
              (e): e is Extract<typeof e, { type: 'damage' }> =>
                e.type === 'damage' && e.heroId === heroId && e.source === 'synergy',
            );
            return { sim, ultHits, synHits, preShieldById };
          }
        }
        sim.step(1);
      }
      return null;
    };

    const jingeEarly = runUltAftershockCheck('jinge', true);
    expect(jingeEarly).not.toBeNull();
    expect(jingeEarly!.synHits).toHaveLength(0);

    const jingePerfect = runUltAftershockCheck('jinge', false);
    expect(jingePerfect).not.toBeNull();
    expect(jingePerfect!.synHits.length).toBeGreaterThanOrEqual(1);
    // Unconditional exact 30% ratio on surviving unshielded stone_brute!
    const unshieldedSyn = jingePerfect!.synHits.find(
      (s) => (jingePerfect!.preShieldById.get(s.enemyId) ?? 1) === 0,
    );
    expect(unshieldedSyn).toBeDefined();
    const matchedUlt = jingePerfect!.ultHits.find((u) => u.enemyId === unshieldedSyn!.enemyId)!;
    expect(matchedUlt).toBeDefined();
    expect(unshieldedSyn!.amount / matchedUlt.amount).toBeCloseTo(0.3, 2);

    const chizhuPerfect = runUltAftershockCheck('chizhu', false);
    expect(chizhuPerfect).not.toBeNull();
    expect(chizhuPerfect!.synHits.length).toBeGreaterThanOrEqual(1);

    // 2b) Ascension ultConflict === true blocks mut_aftershock_pulse even with >=3 hits!
    const simConflict = new RunelineSim(140103, {
      waveSet: 'm0',
      startWave: 5,
      difficulty: 'ink_tribulation',
      enableDraft: false,
      starterHeroes: ['xingren', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_aftershock_pulse'],
    });
    simConflict.issueCommand({ type: 'start_wave' });
    let conflictChecked = false;
    for (let t = 0; t < TICK_RATE * 45; t++) {
      const snap = simConflict.getSnapshot();
      const h0 = snap.slots[0];
      const h1 = snap.slots[1];
      if (h0 && h1 && h0.energy >= h0.maxEnergy && h1.energy >= h1.maxEnergy && snap.enemies.length >= 4) {
        const p0 = simConflict.previewUlt(0);
        if (p0 && p0.grade === 'perfect' && p0.hitCount >= 3) {
          simConflict.issueCommand({ type: 'cast_ult', slotIndex: 0 }); // opens 2.0s resonance shock window
          const p1 = simConflict.previewUlt(1);
          if (p1 && p1.ultConflict && p1.hitCount >= 3) {
            simConflict.drainEvents();
            simConflict.issueCommand({ type: 'cast_ult', slotIndex: 1 });
            const conflictSyn = simConflict
              .drainEvents()
              .filter((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'synergy');
            expect(conflictSyn).toHaveLength(0);
            conflictChecked = true;
            break;
          }
        }
      }
      simConflict.step(1);
    }
    expect(conflictChecked).toBe(true);

    // Bit-exact replay verification on mut_aftershock_pulse
    const replay = jingePerfect!.sim.exportReplay();
    const hash = jingePerfect!.sim.getStateHash();
    expect(RunelineSim.verifyReplay(replay, hash).hashMatched).toBe(true);
  });

  it('enforces mut_bastion_fervor (+14% HP, +1 non-boss leakDamage, +3.5% atkSpeed & +4% crit per gateShield capped at 8) with bit-exact replay', () => {
    // 1) +14% enemy maxHp, +1 leakDamage on non-boss ONLY (boss leakDamage unchanged!)
    const simBase = new RunelineSim(140201, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: [],
    });
    const simMut = new RunelineSim(140201, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_bastion_fervor'],
    });
    simBase.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simMut.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simBase.issueCommand({ type: 'start_wave' });
    simMut.issueCommand({ type: 'start_wave' });
    simBase.step(TICK_RATE * 5);
    simMut.step(TICK_RATE * 5);

    const bRunner = simBase.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const mRunner = simMut.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const bBoss = simBase.getSnapshot().enemies.find((e) => e.isBoss)!;
    const mBoss = simMut.getSnapshot().enemies.find((e) => e.isBoss)!;
    expect(Math.abs(mRunner.maxHp - Math.round(bRunner.maxHp * 1.14))).toBeLessThanOrEqual(1);
    expect(Math.abs(mBoss.maxHp - Math.round(bBoss.maxHp * 1.14))).toBeLessThanOrEqual(1);
    expect(mRunner.leakDamage).toBe(ENEMY_DEFS.ink_runner.leakDamage + 1);
    expect(mBoss.leakDamage).toBe(ENEMY_DEFS.boss_w5_rocklord.leakDamage); // Boss untouched!

    // 2) Attack speed & crit boost per gateShield stack, strictly capped at 8 stacks (+28% AS / +32% crit)
    //    Use 盾(6) + mut_iron_vanguard (12 gateShields > 8 cap!) vs 0 gateShield baseline!
    const measureAtkCountAndCrits = (withShields: boolean) => {
      const sim = new RunelineSim(140202, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['xingren'],
        starterRunes: withShields ? ['rune_ult_shield'] : [],
        bonusTagCounts: withShields ? { 盾: 6 } : undefined,
        weeklyMutators: withShields
          ? ['mut_bastion_fervor', 'mut_iron_vanguard']
          : ['mut_bastion_fervor'],
      });
      sim.issueCommand({ type: 'start_wave' });
      const startShield = sim.getSnapshot().gateShield;
      let attacks = 0;
      let crits = 0;
      const attackTicks: number[] = [];
      for (let t = 0; t < TICK_RATE * 18; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'attack' && ev.heroId === 'xingren') {
            attacks += 1;
            attackTicks.push(ev.tick);
          }
          if (ev.type === 'damage' && ev.heroId === 'xingren' && ev.source === 'basic' && ev.isCrit) {
            crits += 1;
          }
        }
      }
      return { sim, startShield, attacks, crits, attackTicks };
    };

    const noShield = measureAtkCountAndCrits(false);
    const highShield = measureAtkCountAndCrits(true);
    expect(noShield.startShield).toBe(0);
    expect(highShield.startShield).toBeGreaterThanOrEqual(10); // > 8 cap!
    expect(noShield.crits).toBe(0); // xingren has 0 base crit with 0 shields
    expect(highShield.crits).toBeGreaterThan(0); // +32% crit from 8 capped shield stacks!
    // Exact attack-interval cap check: xingren base interval = 0.94s -> at 8 capped stacks (+28% AS): 0.94 / 1.28 = 0.734375s (~44.1 ticks)!
    const baseDelta = noShield.attackTicks[2]! - noShield.attackTicks[1]!;
    const boostedDelta = highShield.attackTicks[2]! - highShield.attackTicks[1]!;
    expect(baseDelta).toBe(Math.ceil(HERO_DEFS.xingren.attackInterval * TICK_RATE));
    expect(boostedDelta).toBe(Math.ceil((HERO_DEFS.xingren.attackInterval / 1.28) * TICK_RATE));

    // Bit-exact replay verification
    const replay = highShield.sim.exportReplay();
    const hash = highShield.sim.getStateHash();
    expect(RunelineSim.verifyReplay(replay, hash).hashMatched).toBe(true);
  });

  it('round-trips extended RLC- custom codes, RL2-v3 replay share codes & preserves legacy 10-mutator weekly compatibility', () => {
    // 1) RLC- extended 3-part custom challenge code round-trip on Map 5 + both Block 14 mutators
    const cfg = {
      seed: 20261414,
      mapId: 'mirror_crossing' as const,
      difficulty: 'abyss_seal' as const,
      mutators: [...BLOCK14_MUTATORS],
    };
    const rlc = encodeCustomChallengeCode(cfg);
    expect(rlc.startsWith('RLC-')).toBe(true);
    expect(rlc.split('-')).toHaveLength(4); // RLC-<meta>-<mut>-<seed>
    const decRlc = decodeCustomChallengeCode(rlc);
    expect(decRlc.ok).toBe(true);
    if (decRlc.ok) {
      expect(decRlc.config).toEqual(cfg);
    }

    // 2) RL2-v3 binary replay share code round-trip with mutator bits 10 & 11!
    const sim = new RunelineSim(140301, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'xuanshu', 'linyan'],
      weeklyMutators: [...BLOCK14_MUTATORS],
    });
    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 3);
    const code = encodeReplayShareCode(sim.exportReplay(), sim.getStateHash());
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);

    // 3) Historical 10-mutator weekly record & replay stay valid under allowLegacyRuleset
    let weekWithDiff10: string | null = null;
    for (let w = 1; w <= 52; w++) {
      const wk = `2026-W${String(w).padStart(2, '0')}`;
      const cur = getWeeklyChallengeConfig(wk).mutators;
      const leg10 = getLegacyWeeklyMutatorsForPoolSize(wk, 10);
      if (cur[0] !== leg10[0] || cur[1] !== leg10[1]) {
        weekWithDiff10 = wk;
        break;
      }
    }
    expect(weekWithDiff10).not.toBeNull();
    const wkCfg = getWeeklyChallengeConfig(weekWithDiff10!);
    const leg10Muts = getLegacyWeeklyMutatorsForPoolSize(weekWithDiff10!, 10);
    const leg10Sim = new RunelineSim(wkCfg.seed, {
      mapId: wkCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      weeklyMutators: leg10Muts,
    });
    for (const h of leg10Sim.getSnapshot().draft!.candidates.slice(0, 3)) {
      leg10Sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    leg10Sim.issueCommand({ type: 'start_wave' });
    leg10Sim.step(TICK_RATE);
    const leg10Replay = leg10Sim.exportReplay();
    // Live submission rejects old 10-mutator pair, persisted legacy record accepts it!
    expect(validateWeeklyReplayConfig(weekWithDiff10!, leg10Replay).ok).toBe(false);
    expect(
      validateWeeklyReplayConfig(weekWithDiff10!, leg10Replay, { allowLegacyRuleset: true }).ok,
    ).toBe(true);
    expect(
      isValidWeeklyRecord(weekWithDiff10!, {
        weekKey: weekWithDiff10!,
        seed: wkCfg.seed,
        mapId: wkCfg.mapId,
        mutators: [leg10Muts[0], leg10Muts[1]],
        victory: false,
        waveReached: 5,
        totalWaves: 30,
        baseHp: 0,
        perfectUlts: 0,
        stateHash: leg10Sim.getStateHash(),
        replay: leg10Replay,
        verified: true,
        updatedAt: 1796060000000,
      }),
    ).toBe(true);
  });
});
