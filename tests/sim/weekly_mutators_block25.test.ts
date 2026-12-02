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

const BLOCK25_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_chain_detonation',
  'mut_execution_window',
];

describe('Block 25: 2 New Vermilion Weekly/Custom Mutators (14 -> 16, clean 8x2 grid)', () => {
  it('appends the 2 vermilion mutators strictly at indices 14..15 with balanced palette & customModal rendering', () => {
    expect(ALL_WEEKLY_MUTATOR_IDS).toHaveLength(16);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(14, 16)).toEqual(BLOCK25_MUTATORS);

    const colorCounts = { cyan: 0, gold: 0, vermilion: 0 };
    for (const id of ALL_WEEKLY_MUTATOR_IDS) {
      colorCounts[WEEKLY_MUTATOR_DEFS[id].color] += 1;
    }
    expect(colorCounts).toEqual({ cyan: 5, gold: 6, vermilion: 5 });

    for (const id of BLOCK25_MUTATORS) {
      const def = WEEKLY_MUTATOR_DEFS[id];
      expect(def.color).toBe('vermilion');
      expect(def.name.length).toBeGreaterThan(1);
      expect(def.shortTag.length).toBeGreaterThan(6);
      expect(def.desc.length).toBeGreaterThan(12);
      expect(def.counterHint.length).toBeGreaterThan(10);
    }

    const html = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261225), mutators: [...BLOCK25_MUTATORS] },
      statusMessage: '',
    });
    expect(html).toContain('蚀痕殉爆');
    expect(html).toContain('破壳斩势');
  });

  it('enforces mut_chain_detonation (+14% HP, +8% speed, debuffed non-summon 16% true AoE w/ 1.35x shield shatter, undebuffed exempt, chain-capped) with bit-exact replay', () => {
    // 1) Exact +14% enemy HP and +8% enemy speed on spawn
    const simBase = new RunelineSim(250101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['linyan'],
      weeklyMutators: [],
    });
    const simMut = new RunelineSim(250101, {
      waveSet: 'm1_full',
      startWave: 3,
      starterHeroes: ['linyan'],
      weeklyMutators: ['mut_chain_detonation'],
    });
    simBase.issueCommand({ type: 'start_wave' });
    simMut.issueCommand({ type: 'start_wave' });
    simBase.step(TICK_RATE);
    simMut.step(TICK_RATE);

    const baseEnemy = simBase.getSnapshot().enemies[0]!;
    const mutEnemy = simMut.getSnapshot().enemies[0]!;
    expect(baseEnemy).toBeDefined();
    expect(mutEnemy).toBeDefined();
    expect(mutEnemy.maxHp).toBe(Math.round(baseEnemy.maxHp * 1.14));
    expect(mutEnemy.progress).toBeCloseTo(baseEnemy.progress * 1.08, 1);

    // 2) Undebuffed kills (jinge solo basic attacks, no slow/burn/break/vuln) trigger ZERO synergy detonations
    const simClean = new RunelineSim(250102, {
      waveSet: 'm1_full',
      startWave: 1,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_chain_detonation'],
    });
    simClean.issueCommand({ type: 'start_wave' });
    let cleanKills = 0;
    let cleanSynergyEvents = 0;
    for (let t = 0; t < TICK_RATE * 25 && simClean.getPhase() === 'wave'; t++) {
      simClean.step(1);
      for (const ev of simClean.drainEvents()) {
        if (ev.type === 'enemy_killed') cleanKills += 1;
        if (ev.type === 'damage' && ev.source === 'synergy') cleanSynergyEvents += 1;
      }
    }
    expect(cleanKills).toBeGreaterThanOrEqual(3);
    expect(cleanSynergyEvents).toBe(0);

    // 3) Debuffed kills (linyan slow + jinge DPS on Map #5 mirror_crossing Wave 6 with ward_turtle shields)
    //    trigger armor-ignoring synergy detonations even with ZERO Flame synergy / ZERO burn runes!
    const runDebuffedFight = (withMut: boolean) => {
      const sim = new RunelineSim(250103, {
        mapId: 'mirror_crossing',
        waveSet: 'm1_full',
        startWave: 6,
        starterHeroes: ['linyan', 'jinge', 'xingren'],
        weeklyMutators: withMut ? ['mut_chain_detonation'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let synergyCount = 0;
      let synergyDmg = 0;
      let kills = 0;
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'enemy_killed') kills += 1;
          if (ev.type === 'damage' && ev.source === 'synergy') {
            synergyCount += 1;
            synergyDmg += ev.amount;
          }
        }
      }
      return { sim, synergyCount, synergyDmg, kills };
    };
    const debuffBase = runDebuffedFight(false);
    const debuffMut = runDebuffedFight(true);
    expect(debuffBase.synergyCount).toBe(0);
    expect(debuffMut.kills).toBeGreaterThanOrEqual(4);
    expect(debuffMut.synergyCount).toBeGreaterThanOrEqual(2);
    expect(debuffMut.synergyDmg).toBeGreaterThan(20);

    // 3b) Summoned debuffed enemies (ink_slime Wave 7 split ink_runners have 0.65x hpScale, maxHp < 150 vs ~189 native)
    //     are exempt from mut_chain_detonation: ticks where ONLY split summons die emit ZERO synergy detonation events!
    const simSplit = new RunelineSim(250105, {
      waveSet: 'm1_full',
      startWave: 7,
      starterHeroes: ['linyan', 'jinge', 'xingren', 'chizhu'],
      starterRunes: ['rune_ink_weight', 'rune_rapid_brush'],
      weeklyMutators: ['mut_chain_detonation'],
    });
    simSplit.issueCommand({ type: 'start_wave' });
    let nativeRunnerMaxHp = 0;
    let summonOnlyDeathTicks = 0;
    let summonOnlySynergyEvents = 0;
    for (let t = 0; t < TICK_RATE * 35 && simSplit.getPhase() === 'wave'; t++) {
      const snap = simSplit.getSnapshot();
      for (const e of snap.enemies) {
        if (e.type === 'ink_runner' && e.maxHp > nativeRunnerMaxHp) {
          nativeRunnerMaxHp = e.maxHp;
        }
      }
      const preById = new Map(snap.enemies.map((e) => [e.id, e]));
      simSplit.step(1);
      const evs = simSplit.drainEvents();
      const killed = evs.filter((ev) => ev.type === 'enemy_killed');
      if (killed.length > 0 && nativeRunnerMaxHp > 0) {
        const allSplitSummons = killed.every((ev) => {
          if (ev.type !== 'enemy_killed') return false;
          const dead = preById.get(ev.enemyId);
          return (
            dead !== undefined &&
            dead.type === 'ink_runner' &&
            dead.maxHp < nativeRunnerMaxHp * 0.8
          );
        });
        if (allSplitSummons) {
          summonOnlyDeathTicks += 1;
          summonOnlySynergyEvents += evs.filter((ev) => ev.type === 'damage' && ev.source === 'synergy').length;
        }
      }
    }
    expect(summonOnlyDeathTicks).toBeGreaterThanOrEqual(2);
    expect(summonOnlySynergyEvents).toBe(0);

    // 4) Coexistence with 焰(4) + rune_burn_spread stays strictly bounded (zero infinite loop) & RL2 bit-exact
    const simCombo = new RunelineSim(250104, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['chizhu', 'yanzhui', 'chiwei', 'chigang'],
      starterRunes: ['rune_burn_spread'],
      weeklyMutators: ['mut_chain_detonation', 'mut_horde_surge'],
    });
    simCombo.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 20 && simCombo.getPhase() === 'wave'; t += 10) {
      simCombo.step(10);
      simCombo.drainEvents();
    }
    const replay = simCombo.exportReplay();
    const hash = simCombo.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('enforces mut_execution_window (+10% HP, -18% direct/ult vs >=70% HP, burn DoT exempt, +28% & +15% crit/+25% crit dmg vs <=45% HP) with bit-exact replay', () => {
    // 1) Exact +10% enemy HP & exact 0.82x direct-hit damage on full-HP (>=70%) target
    const runFirstHit = (withMut: boolean) => {
      const sim = new RunelineSim(250201, {
        waveSet: 'm1_full',
        startWave: 1,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_execution_window'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let firstMaxHp = 0;
      let firstBasicDmg = 0;
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        if (firstMaxHp === 0 && snap.enemies[0]) {
          firstMaxHp = snap.enemies[0].maxHp;
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            firstBasicDmg = ev.amount;
            return { sim, firstMaxHp, firstBasicDmg };
          }
        }
      }
      return { sim, firstMaxHp, firstBasicDmg };
    };
    const baseOpen = runFirstHit(false);
    const mutOpen = runFirstHit(true);
    expect(mutOpen.firstMaxHp).toBe(Math.round(baseOpen.firstMaxHp * 1.1));
    expect(baseOpen.firstBasicDmg).toBeGreaterThan(0);
    expect(mutOpen.firstBasicDmg).toBeCloseTo(baseOpen.firstBasicDmg * 0.82, 4);

    // 2) Burn DoT is NOT penalized by the >=70% HP direct-hit shell
    const runFirstBurn = (withMut: boolean) => {
      const sim = new RunelineSim(250202, {
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: ['chizhu'],
        weeklyMutators: withMut ? ['mut_execution_window'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 15 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn') {
            return ev.amount;
          }
        }
      }
      return 0;
    };
    const baseBurn = runFirstBurn(false);
    const mutBurn = runFirstBurn(true);
    expect(baseBurn).toBeGreaterThan(0);
    expect(mutBurn).toBeCloseTo(baseBurn, 4);

    // 3) Track single-target basic damage across all 3 HP bands on unshielded armored stone_brutes (m0 Wave 3)
    //    Use jinge (vs armored stone_brute its 1.35x passive is invariant across all HP bands; 0% base crit, no 4th-hit)
    //    aggregated across 4 deterministic seeds so <=45% HP +15% crit triggers reliably!
    const runBandAudit = (seed: number) => {
      const sim = new RunelineSim(seed, {
        waveSet: 'm0',
        startWave: 3,
        starterHeroes: ['jinge', 'chizhu'],
        starterRunes: ['rune_rapid_brush'],
        weeklyMutators: ['mut_execution_window'],
      });
      sim.issueCommand({ type: 'start_wave' });
      const samples = {
        high: [] as { dmg: number; isCrit: boolean }[],
        mid: [] as { dmg: number; isCrit: boolean }[],
        low: [] as { dmg: number; isCrit: boolean }[],
      };
      for (let t = 0; t < TICK_RATE * 35 && sim.getPhase() === 'wave'; t++) {
        const preSnap = sim.getSnapshot();
        const byId = new Map(preSnap.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'basic' && ev.heroId === 'jinge') {
            const target = byId.get(ev.enemyId);
            if (
              !target ||
              target.type !== 'stone_brute' ||
              target.shield > 0 ||
              target.armorBreakTimer > 0 ||
              target.vulnTimer > 0
            ) {
              continue;
            }
            const preRatio = target.maxHp > 0 ? target.hp / target.maxHp : -1;
            if (preRatio >= 0.72) {
              samples.high.push({ dmg: ev.amount, isCrit: Boolean(ev.isCrit) });
            } else if (preRatio >= 0.46 && preRatio <= 0.69) {
              samples.mid.push({ dmg: ev.amount, isCrit: Boolean(ev.isCrit) });
            } else if (preRatio > 0 && preRatio <= 0.44) {
              samples.low.push({ dmg: ev.amount, isCrit: Boolean(ev.isCrit) });
            }
          }
        }
      }
      return { sim, samples };
    };

    const allHigh: { dmg: number; isCrit: boolean }[] = [];
    const allMid: { dmg: number; isCrit: boolean }[] = [];
    const allLow: { dmg: number; isCrit: boolean }[] = [];
    let sampleSim: RunelineSim | null = null;
    for (const seed of [250203, 250204, 250205, 250206]) {
      const res = runBandAudit(seed);
      if (!sampleSim) sampleSim = res.sim;
      allHigh.push(...res.samples.high);
      allMid.push(...res.samples.mid);
      allLow.push(...res.samples.low);
    }
    expect(allHigh.length).toBeGreaterThanOrEqual(4);
    expect(allMid.length).toBeGreaterThanOrEqual(2);
    expect(allLow.length).toBeGreaterThanOrEqual(6);

    // Every >=70% hit has 0% crit and exact 0.82x of mid-band neutral hit
    const midNonCrit = allMid.find((s) => !s.isCrit)!.dmg;
    const highNonCrit = allHigh.find((s) => !s.isCrit)!.dmg;
    expect(allHigh.every((s) => !s.isCrit)).toBe(true);
    expect(allMid.every((s) => !s.isCrit)).toBe(true);
    expect(highNonCrit / midNonCrit).toBeCloseTo(0.82, 4);

    // Every <=45% non-crit hit deals exact 1.28x of mid-band neutral hit; crits unlock (+15% crit) and deal exact 1.28 * (1.5 + 0.25) = 2.24x!
    const lowNonCrit = allLow.find((s) => !s.isCrit);
    const lowCrit = allLow.find((s) => s.isCrit);
    expect(lowNonCrit).toBeDefined();
    expect(lowNonCrit!.dmg / midNonCrit).toBeCloseTo(1.28, 4);
    expect(lowCrit).toBeDefined();
    expect(lowCrit!.dmg / midNonCrit).toBeCloseTo(1.28 * 1.75, 4);

    // 4) Manual ult (source === 'ult') also enforces exact 0.82x vs >=70% HP and 1.28x vs <=45% HP!
    const runUltOnBand = (withMut: boolean, targetBand: 'high' | 'low') => {
      const sim = new RunelineSim(250204, {
        waveSet: 'm0',
        startWave: 3,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: withMut
          ? ['mut_turbo_energy', 'mut_execution_window']
          : ['mut_turbo_energy'],
      });
      // Move jinge to spring slot 2 so energy fills rapidly across incoming stone_brutes
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25 && sim.getPhase() === 'wave'; t++) {
        const snap = sim.getSnapshot();
        const hero = snap.slots[2];
        if (hero && hero.energy >= hero.maxEnergy) {
          const bandIds = new Set(
            snap.enemies
              .filter((e) => {
                if (e.shield > 0 || e.vulnTimer > 0) return false;
                const dx = e.x - hero.x;
                const dy = e.y - hero.y;
                if (dx * dx + dy * dy > 165 * 165) return false;
                const r = e.hp / e.maxHp;
                return targetBand === 'high' ? r >= 0.72 : r > 0 && r <= 0.44;
              })
              .map((e) => e.id),
          );
          const prev = sim.previewUlt(2);
          if (bandIds.size > 0 && prev && prev.hitCount > 0) {
            sim.drainEvents();
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
            const ultEv = sim
              .drainEvents()
              .find((ev) => ev.type === 'damage' && ev.source === 'ult' && bandIds.has(ev.enemyId));
            if (ultEv && ultEv.type === 'damage') {
              return { normDmg: ultEv.amount / prev.damageMult, sim };
            }
          }
        }
        sim.step(1);
        sim.drainEvents();
      }
      return null;
    };
    const ultHighBase = runUltOnBand(false, 'high');
    const ultHighMut = runUltOnBand(true, 'high');
    expect(ultHighBase).not.toBeNull();
    expect(ultHighMut).not.toBeNull();
    expect(ultHighMut!.normDmg / ultHighBase!.normDmg).toBeCloseTo(0.82, 4);

    const ultLowBase = runUltOnBand(false, 'low');
    const ultLowMut = runUltOnBand(true, 'low');
    expect(ultLowBase).not.toBeNull();
    expect(ultLowMut).not.toBeNull();
    expect(ultLowMut!.normDmg / ultLowBase!.normDmg).toBeCloseTo(1.28, 4);

    // RL2 bit-exact replay round-trip
    const replay = sampleSim!.exportReplay();
    const hash = sampleSim!.getStateHash();
    const code = encodeReplayShareCode(replay, hash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });

  it('round-trips RLC custom codes with mutators 14..15 and preserves backward compatibility for legacy 14-mutator weekly records', () => {
    const cfg = {
      seed: 20261225,
      mapId: 'mirror_crossing' as const,
      difficulty: 'abyss_seal' as const,
      mutators: ['mut_ideal_resonance', 'mut_chain_detonation', 'mut_execution_window'] as WeeklyMutatorId[],
    };
    const code = encodeCustomChallengeCode(cfg);
    const decoded = decodeCustomChallengeCode(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.config).toEqual(cfg);
    }

    // Legacy 14-mutator weekly pair (pre-Block 25) is rejected for live submission yet accepted for persisted records!
    let weekWithDiff14: string | null = null;
    for (let w = 1; w <= 52; w++) {
      const wk = `2026-W${String(w).padStart(2, '0')}`;
      const cur = getWeeklyChallengeConfig(wk).mutators;
      const leg14 = getLegacyWeeklyMutatorsForPoolSize(wk, 14);
      if (cur[0] !== leg14[0] || cur[1] !== leg14[1]) {
        weekWithDiff14 = wk;
        break;
      }
    }
    expect(weekWithDiff14).not.toBeNull();
    const wkCfg = getWeeklyChallengeConfig(weekWithDiff14!);
    const legacy14Pair = getLegacyWeeklyMutatorsForPoolSize(weekWithDiff14!, 14);
    const leg14Sim = new RunelineSim(wkCfg.seed, {
      mapId: wkCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      weeklyMutators: legacy14Pair,
    });
    for (const h of leg14Sim.getSnapshot().draft!.candidates.slice(0, 3)) {
      leg14Sim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    leg14Sim.issueCommand({ type: 'start_wave' });
    leg14Sim.step(TICK_RATE);
    const leg14Replay = leg14Sim.exportReplay();

    expect(validateWeeklyReplayConfig(weekWithDiff14!, leg14Replay).ok).toBe(false);
    expect(
      validateWeeklyReplayConfig(weekWithDiff14!, leg14Replay, { allowLegacyRuleset: true }).ok,
    ).toBe(true);
    expect(
      isValidWeeklyRecord(weekWithDiff14!, {
        weekKey: weekWithDiff14!,
        seed: wkCfg.seed,
        mapId: wkCfg.mapId,
        mutators: [legacy14Pair[0], legacy14Pair[1]],
        victory: false,
        waveReached: 5,
        totalWaves: 30,
        baseHp: 0,
        perfectUlts: 0,
        stateHash: leg14Sim.getStateHash(),
        replay: leg14Replay,
        verified: true,
        updatedAt: 1_796_070_000_000,
      }),
    ).toBe(true);
  });
});
