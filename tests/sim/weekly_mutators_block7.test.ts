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
  decodeReplayShareCode,
  encodeReplayShareCode,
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
import { renderCustomModalBody } from '../../src/ui/customModal';

const BLOCK7_MUTATORS: readonly WeeklyMutatorId[] = [
  'mut_status_amplify',
  'mut_ascendant_stars',
];

describe('Block 7: 2 New Purely-Additive Weekly Challenge Mutators (8 -> 10)', () => {
  it('appends the 2 mutators strictly at indices 8..9 with complete metadata and customModal rendering', () => {
    expect(ALL_WEEKLY_MUTATOR_IDS.length).toBeGreaterThanOrEqual(10);
    expect(ALL_WEEKLY_MUTATOR_IDS.slice(8, 10)).toEqual(BLOCK7_MUTATORS);

    for (const id of BLOCK7_MUTATORS) {
      const def = WEEKLY_MUTATOR_DEFS[id];
      expect(def.name.length).toBeGreaterThan(1);
      expect(def.shortTag.length).toBeGreaterThan(6);
      expect(def.desc.length).toBeGreaterThan(12);
      expect(def.counterHint.length).toBeGreaterThan(10);
    }

    const html = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261202), mutators: [...BLOCK7_MUTATORS] },
      statusMessage: '',
    });
    expect(html).toContain('蚀墨烈痕');
    expect(html).toContain('星芒齐辉');
  });

  it('enforces mut_status_amplify (1.25x burn DoT, 1.4x armor-break/vuln duration, 1.1x vs debuffed direct, 1.06x enemy HP & +0.15 ccResist capped at 0.85) with bit-exact replay', () => {
    // 1) Burn DoT 1.25x on chizhu vs boss_w5_rocklord
    const measureBurnTick = (withMut: boolean) => {
      const sim = new RunelineSim(170101, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu'],
        weeklyMutators: withMut ? ['mut_status_amplify'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn' && ev.amount > 0) {
            return { amount: ev.amount, sim };
          }
        }
      }
      return null;
    };
    const burnBase = measureBurnTick(false)!;
    const burnMut = measureBurnTick(true)!;
    expect(burnMut.amount / burnBase.amount).toBeCloseTo(1.25, 2);

    // 2) Basic vuln duration 1.4x (moyu basic vuln on stone_brute) + armorBreak duration 1.4x (jinge ult on boss_w5_rocklord)
    const measureMoyuVulnDur = (withMut: boolean) => {
      const sim = new RunelineSim(170102, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['moyu'],
        weeklyMutators: withMut ? ['mut_status_amplify'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        sim.drainEvents();
        const e = sim.getSnapshot().enemies.find((x) => x.type === 'stone_brute' && x.vulnTimer > 0);
        if (e) return e.vulnTimer;
      }
      return null;
    };
    expect(measureMoyuVulnDur(true)! / measureMoyuVulnDur(false)!).toBeCloseTo(1.4, 2);

    const measureJingeArmorBreak = (withMut: boolean) => {
      const sim = new RunelineSim(170103, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: withMut
          ? ['mut_turbo_energy', 'mut_status_amplify']
          : ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        const caster = snap.slots[6];
        if (!boss || !caster || caster.energy < caster.maxEnergy) continue;
        const p = sim.previewUlt(6);
        if (!p || p.grade === 'early') continue;
        if (Math.hypot(boss.x - p.x, boss.y - p.y) > p.radius) continue;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const afterBoss = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        return { armorBreakTimer: afterBoss.armorBreakTimer, ccResist: afterBoss.ccResist, sim };
      }
      return null;
    };
    const abBase = measureJingeArmorBreak(false)!;
    const abMut = measureJingeArmorBreak(true)!;
    expect(abMut.armorBreakTimer / abBase.armorBreakTimer).toBeCloseTo(1.4, 2);
    // boss_w5_rocklord native ccResist 0.60 + 0.15 = 0.75
    expect(abBase.ccResist).toBeCloseTo(0.6, 4);
    expect(abMut.ccResist).toBeCloseTo(0.75, 4);

    // 3) Regular enemy ccResist 0 -> 0.15, and boss_w30_ink_sovereign 0.72 + 0.15 capped strictly at 0.85
    const checkCcResist = (startWave: number, type: string) => {
      const sim = new RunelineSim(170104, {
        waveSet: 'm1_full',
        startWave,
        enableDraft: false,
        starterHeroes: ['jinge'],
        weeklyMutators: ['mut_status_amplify'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 10; t++) {
        sim.step(1);
        const e = sim.getSnapshot().enemies.find((x) => x.type === type);
        if (e) return e.ccResist;
      }
      return null;
    };
    expect(checkCcResist(1, 'ink_runner')).toBeCloseTo(0.15, 4);
    expect(checkCcResist(30, 'boss_w30_ink_sovereign')).toBeCloseTo(0.85, 4);

    // Bit-exact replay verification
    const hash = abMut.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(abMut.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('enforces mut_ascendant_stars (2★+ 1.12x basic / 1.35x non-early ult & 1.10x atkSpeed, 1★ unchanged, enemies 1.10x HP & 1.06x speed) with bit-exact replay', () => {
    const runStarMeasure = (star2: boolean, withMut: boolean) => {
      const sim = new RunelineSim(170201, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        weeklyMutators: withMut ? ['mut_ascendant_stars'] : [],
      });
      if (star2) {
        expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
        expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
        expect(sim.getSnapshot().slots[0]!.star).toBe(2);
      }
      sim.issueCommand({ type: 'start_wave' });

      let bossMaxHp = 0;
      let bossSpeed = 0;
      let firstHitDmg: number | null = null;
      const seenProjIds = new Set<number>();
      const fireTicks: number[] = [];

      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (boss && bossMaxHp === 0) {
          bossMaxHp = boss.maxHp;
          bossSpeed = boss.speed;
        }
        for (const p of snap.projectiles) {
          if (p.heroId === 'jinge' && !seenProjIds.has(p.id)) {
            seenProjIds.add(p.id);
            fireTicks.push(snap.tick);
          }
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            if (firstHitDmg === null) firstHitDmg = ev.amount;
          }
        }
        if (fireTicks.length >= 6 && firstHitDmg !== null && bossMaxHp > 0) break;
      }
      const avgGap =
        fireTicks.length >= 2
          ? (fireTicks[fireTicks.length - 1]! - fireTicks[0]!) / (fireTicks.length - 1)
          : 0;
      return { bossMaxHp, bossSpeed, firstHitDmg: firstHitDmg!, avgGap, sim };
    };

    const s1Base = runStarMeasure(false, false);
    const s1Mut = runStarMeasure(false, true);
    const s2Base = runStarMeasure(true, false);
    const s2Mut = runStarMeasure(true, true);

    // Enemy HP 1.10x & speed 1.06x
    expect(s1Mut.bossMaxHp / s1Base.bossMaxHp).toBeCloseTo(1.1, 2);
    expect(s1Mut.bossSpeed / s1Base.bossSpeed).toBeCloseTo(1.06, 2);

    // 1★ hero: exact 1.0x damage & unchanged attack gap
    expect(s1Mut.firstHitDmg / s1Base.firstHitDmg).toBeCloseTo(1.0, 4);
    expect(s1Mut.avgGap / s1Base.avgGap).toBeCloseTo(1.0, 2);

    // 2★ hero: exact 1.12x basic damage & 1.10x attack speed (non-early ult 1.35x / early ult 1.0x verified in audit_repro_fixes.test.ts)
    expect(s2Mut.firstHitDmg / s2Base.firstHitDmg).toBeCloseTo(1.12, 2);
    expect(s2Base.avgGap / s2Mut.avgGap).toBeCloseTo(1.1, 1);

    const hash = s2Mut.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(s2Mut.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('round-trips RL2-v3 2-byte LEB128 varint (bits 8..9), RLC extended codes, and preserves historical 6- & 8-mutator weekly saves', () => {
    // 1) RL2-v3 2-byte LEB128 varint round-trip for bits 8 & 9 (0x300)
    const simWire = new RunelineSim(170301, {
      mapId: 'ink_spiral',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      weeklyMutators: [...BLOCK7_MUTATORS],
    });
    simWire.issueCommand({ type: 'start_wave' });
    simWire.step(TICK_RATE * 2);
    const hash = simWire.getStateHash();
    const rl2 = encodeReplayShareCode(simWire.exportReplay(), hash);
    expect(rl2.startsWith('RL2-')).toBe(true);
    const decRl2 = decodeReplayShareCode(rl2);
    expect(decRl2.ok).toBe(true);
    if (decRl2.ok) {
      expect(decRl2.bundle.replay.options?.weeklyMutators).toEqual(BLOCK7_MUTATORS);
    }
    const ver = parseAndVerifyReplayJson(rl2, hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);

    // 2) RLC- 3-part extended custom challenge code round-trip
    const customCfg = {
      seed: 20261202,
      mapId: 'star_summit' as const,
      difficulty: 'ink_tribulation' as const,
      mutators: [...BLOCK7_MUTATORS],
    };
    const rlc = encodeCustomChallengeCode(customCfg);
    expect(rlc.startsWith('RLC-')).toBe(true);
    expect(rlc.split('-')).toHaveLength(4); // RLC-<meta>-<mut>-<seed>
    const decRlc = decodeCustomChallengeCode(rlc);
    expect(decRlc.ok).toBe(true);
    if (decRlc.ok) {
      expect(decRlc.config).toEqual(customCfg);
    }

    // 3) Historical 8-mutator persisted weekly record stays valid via isValidWeeklyRecord,
    // while live submission still strictly enforces the current 10-mutator official config
    let diffWeek: string | null = null;
    for (let w = 1; w <= 52; w++) {
      const wk = `2026-W${String(w).padStart(2, '0')}`;
      const cur = getWeeklyChallengeConfig(wk).mutators;
      const leg8 = getLegacyWeeklyMutatorsForPoolSize(wk, 8);
      if (cur[0] !== leg8[0] || cur[1] !== leg8[1]) {
        diffWeek = wk;
        break;
      }
    }
    expect(diffWeek).not.toBeNull();
    const cfg = getWeeklyChallengeConfig(diffWeek!);
    const leg8 = getLegacyWeeklyMutatorsForPoolSize(diffWeek!, 8);
    const legSim = new RunelineSim(cfg.seed, {
      mapId: cfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ALL_HERO_IDS.slice(0, 20),
      unlockedRunes: ALL_RUNE_IDS.slice(0, 48),
      weeklyMutators: leg8,
    });
    for (const h of legSim.getSnapshot().draft!.candidates.slice(0, 3)) {
      legSim.issueCommand({ type: 'pick_draft_hero', heroId: h });
    }
    legSim.issueCommand({ type: 'start_wave' });
    legSim.step(30);
    const legRecord = {
      weekKey: diffWeek!,
      seed: cfg.seed,
      mapId: cfg.mapId,
      mutators: [leg8[0], leg8[1]],
      victory: true,
      waveReached: 30,
      totalWaves: 30,
      baseHp: 15,
      perfectUlts: 12,
      stateHash: legSim.getStateHash(),
      replay: legSim.exportReplay(),
      verified: true,
      updatedAt: 1796300000000,
    };
    expect(isValidWeeklyRecord(diffWeek!, legRecord)).toBe(true);
    expect(
      verifyWeeklyRunSubmission(diffWeek!, legRecord.replay, legRecord.stateHash).ok,
    ).toBe(false);
  });
});
