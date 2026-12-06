import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  MAP_DEFS,
  RunelineSim,
  SIM_DEFAULT_BALANCE_VERSION,
  SIM_MAX_BALANCE_VERSION,
  TICK_RATE,
  getWeeklyChallengeConfig,
  type SimReplay,
} from '../../src/sim';
import { CURRENT_BALANCE_VERSION } from '../../src/meta/balanceVersion';
import { MAP_CODEX_META } from '../../src/meta/codex';
import { ActiveRunSaveStore, type ActiveRunStorageLike } from '../../src/meta/activeRunSave';
import { decodeReplayShareInput, encodeReplayShareCode } from '../../src/meta/replayCode';
import { ReplayPlayer } from '../../src/meta/replayPlayer';
import { analyzeReplayTimeline } from '../../src/meta/replayTimeline';
import {
  MetaProgressStore,
  getDailyChallengeConfig,
  parseAndVerifyReplayJson,
  serializeReplayBundle,
  validateDailyReplayConfig,
  validateWeeklyReplayConfig,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';

function makeMemoryStorage(): ActiveRunStorageLike & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

/**
 * Literal pre-edit v13 golden fixtures captured directly on commit 9f85b00 (CURRENT_BALANCE_VERSION = 13)
 * BEFORE any v14 changes to src/sim/engine.ts or src/meta/*.
 * These hashes and RL2- share codes MUST NEVER be rewritten to match v14 behavior.
 */
const V13_BOSS_SPEED_REPLAY: SimReplay = {
  seed: 20261401,
  totalTicks: 840,
  commands: [{ tick: 0, command: { type: 'start_wave' } }],
  options: {
    starterHeroes: ['linyan', 'jinge', 'chizhu', 'bingzhang'],
    waveSet: 'm1_full',
    enableDraft: false,
    enableRewards: false,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    startWave: 5,
  },
};
const V13_BOSS_SPEED_HASH = '7789f493';
const V13_BOSS_SPEED_RL2 = 'RL2-Pw13ifSTmdTUCcgGnxABAQIFBQQCAAEHAQAQ';

const V13_COMBAT_4ULT_REPLAY: SimReplay = {
  seed: 20261401,
  totalTicks: 1560,
  commands: [
    { tick: 0, command: { type: 'start_wave' } },
    { tick: 492, command: { type: 'cast_ult', slotIndex: 0 } },
    { tick: 888, command: { type: 'cast_ult', slotIndex: 1 } },
    { tick: 1032, command: { type: 'cast_ult', slotIndex: 0 } },
    { tick: 1116, command: { type: 'cast_ult', slotIndex: 3 } },
  ],
  options: {
    starterHeroes: ['linyan', 'jinge', 'chizhu', 'bingzhang'],
    waveSet: 'm1_full',
    enableDraft: false,
    enableRewards: false,
    mapId: 'youjian_ravine',
    difficulty: 'ink_tribulation',
    startWave: 5,
  },
};
const V13_COMBAT_4ULT_HASH = 'f4e8e4c8';
const V13_COMBAT_4ULT_RL2 = 'RL2-Pw306OTImdTUCZgMnxABAQIFBQQCAAEHBQAQ7AOgjAOhkAGgVKM';

describe('Block 35 (v14): youjian_ravine leyline_spring_echo calibration & bit-exact v13 compatibility', () => {
  it('keeps SIM_DEFAULT_BALANCE_VERSION aligned with CURRENT_BALANCE_VERSION === 14 and updates map copy', () => {
    expect(CURRENT_BALANCE_VERSION).toBe(14);
    expect(SIM_DEFAULT_BALANCE_VERSION).toBe(CURRENT_BALANCE_VERSION);
    const ley = MAP_DEFS.youjian_ravine.ascensionLeyline;
    expect(ley.id).toBe('leyline_spring_echo');
    expect(ley.shortTag).toContain('+30%碎盾');
    expect(ley.shortTag).toContain('非首领敌速+4%');
    expect(ley.desc).toContain('破墨盾 +30%');
    expect(ley.desc).toContain('非首领敌军移速 +4%');
    expect(MAP_CODEX_META.youjian_ravine.terrainFeature).toContain('直伤碎盾');
    expect(MAP_CODEX_META.youjian_ravine.terrainFeature).toContain('豁免首领');
  });

  it('v14 leyline_spring_echo exempts Bosses from +4% speed while keeping non-Boss +4%, and v13 keeps 1.04x on Bosses', () => {
    const sampleBossAndMob = (
      mapId: 'qingya_trail' | 'youjian_ravine',
      balanceVersion?: number,
    ) => {
      const sim = new RunelineSim(20261402, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['linyan'],
        ...(balanceVersion !== undefined ? { balanceVersion } : {}),
      });
      // Park linyan away so enemies are read clean
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: mapId === 'qingya_trail' ? 5 : 6 });
      sim.issueCommand({ type: 'start_wave' });
      let bossSpeed: number | null = null;
      let mobSpeed: number | null = null;
      for (let t = 0; t < TICK_RATE * 25 && (bossSpeed === null || mobSpeed === null); t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        const mob = snap.enemies.find((e) => !e.isBoss);
        if (boss && bossSpeed === null) bossSpeed = boss.speed;
        if (mob && mobSpeed === null) mobSpeed = mob.speed;
      }
      return { sim, bossSpeed: bossSpeed!, mobSpeed: mobSpeed! };
    };

    const qyV14 = sampleBossAndMob('qingya_trail');
    const yjV14 = sampleBossAndMob('youjian_ravine');
    const yjV13 = sampleBossAndMob('youjian_ravine', 13);

    expect(yjV14.sim.getBalanceVersion()).toBe(14);
    expect(yjV13.sim.getBalanceVersion()).toBe(13);
    // Default v14 omits explicit balanceVersion from exported replay options; explicit v13 preserves it
    expect(yjV14.sim.exportReplay().options?.balanceVersion).toBeUndefined();
    expect(yjV13.sim.exportReplay().options?.balanceVersion).toBe(13);

    // Non-Boss speed stays 1.04x under both v13 and v14
    expect(yjV14.mobSpeed / qyV14.mobSpeed).toBeCloseTo(1.04, 4);
    expect(yjV13.mobSpeed / qyV14.mobSpeed).toBeCloseTo(1.04, 4);

    // Boss speed is 1.00x (38) under v14, vs 1.04x (39.52) under v13
    expect(yjV14.bossSpeed).toBeCloseTo(qyV14.bossSpeed, 6);
    expect(yjV14.bossSpeed).toBeCloseTo(38, 6);
    expect(yjV13.bossSpeed / qyV14.bossSpeed).toBeCloseTo(1.04, 4);
    expect(yjV13.bossSpeed).toBeCloseTo(39.52, 6);
  });

  it('v14 grants exact 1.30x shield shatter on direct hits vs controlled/setup shielded enemies, excluding uncontrolled hits & burn DoT', () => {
    // Note: basic-attack slow is blocked while enemy.shield > 0, whereas ult slow (applyUltSlow) /
    // freeze / ultSetupTimer pierce shields — so v14 +30% shatter specifically rewards manual control/setup ults!
    // Use Wave 15 boss_w15_frostgale (large barrier shield) + shuangxing (applies ultSlow & ultSetupTimer through shield)
    // + chizhu (basic direct hit + burn DoT).
    // 1) Direct basic hit shield loss & non-direct burn DoT on Wave 10 Boss (linyan frost_seal applies slow through shield)
    const measureW10BossShieldHits = (balanceVersion: 13 | 14) => {
      const sim = new RunelineSim(1, {
        mapId: 'youjian_ravine',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 10,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['linyan', 'jinge', 'chizhu'],
        starterRunes: ['rune_wave_charge'],
        weeklyMutators: ['mut_turbo_energy'],
        balanceVersion,
      });
      sim.issueCommand({ type: 'start_wave' });
      let cast0 = false;
      let cleanBasicLoss: number | null = null;
      let ctrlBasicLoss: number | null = null;
      let ctrlBurnLoss: number | null = null;
      for (
        let t = 0;
        t < TICK_RATE * 60 &&
        sim.getPhase() === 'wave' &&
        (cleanBasicLoss === null || ctrlBasicLoss === null || ctrlBurnLoss === null);
        t++
      ) {
        const pre = sim.getSnapshot();
        const boss = pre.enemies.find((e) => e.isBoss && e.shield > 80);
        if (boss && cleanBasicLoss !== null && !cast0 && pre.slots[0]!.energy >= 100) {
          const pv = sim.previewUlt(0);
          if (pv && pv.grade !== 'early' && Math.hypot(boss.x - pv.x, boss.y - pv.y) <= pv.radius) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
            sim.drainEvents();
            cast0 = true;
            continue;
          }
        }
        const bPre = sim.getSnapshot().enemies.find((e) => e.isBoss && e.shield > 80);
        sim.step(1);
        const bPost = bPre ? sim.getSnapshot().enemies.find((e) => e.id === bPre.id) : undefined;
        const evs = sim.drainEvents();
        if (!bPre || !bPost || bPost.shield <= 0) continue;
        const be = evs.filter(
          (ev): ev is Extract<typeof ev, { type: 'damage' }> =>
            ev.type === 'damage' && ev.enemyId === bPre.id,
        );
        const shieldLoss = bPre.shield - bPost.shield;
        if (be.length === 1 && !be[0]!.isCrit && be[0]!.source === 'basic' && be[0]!.heroId === 'linyan') {
          if (!cast0 && bPre.slowTimer === 0 && (bPre.ultSetupTimer ?? 0) === 0 && cleanBasicLoss === null) {
            cleanBasicLoss = shieldLoss;
          } else if (cast0 && bPre.slowTimer > 0 && ctrlBasicLoss === null) {
            ctrlBasicLoss = shieldLoss;
          }
        } else if (
          cast0 &&
          bPre.slowTimer > 0 &&
          bPre.burnTimer > 0 &&
          be.length === 0 &&
          shieldLoss > 0 &&
          ctrlBurnLoss === null
        ) {
          ctrlBurnLoss = shieldLoss;
        }
      }
      expect(cleanBasicLoss).not.toBeNull();
      expect(ctrlBasicLoss).not.toBeNull();
      expect(ctrlBurnLoss).not.toBeNull();
      return {
        cleanBasicLoss: cleanBasicLoss!,
        ctrlBasicLoss: ctrlBasicLoss!,
        ctrlBurnLoss: ctrlBurnLoss!,
      };
    };

    const s13 = measureW10BossShieldHits(13);
    const s14 = measureW10BossShieldHits(14);
    // Uncontrolled clean basic hit on shielded Boss is identical across v13 & v14 (1.00x)
    expect(s14.cleanBasicLoss / s13.cleanBasicLoss).toBeCloseTo(1.0, 4);
    // Controlled (ult-slowed) direct basic hit deals exact 1.30x shield shatter under v14 vs v13
    expect(s14.ctrlBasicLoss / s13.ctrlBasicLoss).toBeCloseTo(1.3, 4);
    // Non-direct continuous burn DoT tick on controlled shielded Boss does NOT receive 1.30x shatter (1.00x)
    expect(s14.ctrlBurnLoss).toBeCloseTo(s13.ctrlBurnLoss, 6);

    // 2) Uncontrolled ultSetupTimer > 0 direct hit on shielded Wave 30 Boss (jinge setup ult leaves massive shield intact, 5.63s setup, slow=0, after 1s freeze) gets exact 1.30x shatter
    const measureSetupShieldLoss = (balanceVersion: 13 | 14) => {
      const sim = new RunelineSim(1, {
        mapId: 'youjian_ravine',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 30,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['jinge', 'xingren', 'moxiao'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
        balanceVersion,
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 60 && sim.getPhase() === 'wave'; t++) {
        const pre = sim.getSnapshot();
        const bossPre = pre.enemies.find((e) => e.isBoss && e.shield > 120);
        const h = pre.slots[0];
        if (bossPre && (bossPre.ultSetupTimer ?? 0) === 0 && h && h.energy >= h.maxEnergy) {
          const p = sim.previewUlt(0);
          if (p && p.grade !== 'early' && Math.hypot(bossPre.x - p.x, bossPre.y - p.y) <= p.radius) {
            sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
            sim.drainEvents();
            continue;
          }
        }
        const bPre = sim.getSnapshot().enemies.find((e) => e.isBoss && e.shield > 80);
        sim.step(1);
        const bPost = bPre ? sim.getSnapshot().enemies.find((e) => e.id === bPre.id) : undefined;
        const evs = sim.drainEvents();
        if (!bPre || !bPost || bPost.shield <= 0) continue;
        const be = evs.filter(
          (ev): ev is Extract<typeof ev, { type: 'damage' }> =>
            ev.type === 'damage' && ev.enemyId === bPre.id,
        );
        if (
          be.length === 1 &&
          be[0]!.heroId === 'jinge' &&
          be[0]!.source === 'basic' &&
          !be[0]!.isCrit &&
          (bPre.ultSetupTimer ?? 0) > 0 &&
          bPre.slowTimer === 0 &&
          bPre.freezeTimer === 0
        ) {
          return bPre.shield - bPost.shield;
        }
      }
      return null;
    };

    const setupLoss13 = measureSetupShieldLoss(13);
    const setupLoss14 = measureSetupShieldLoss(14);
    expect(setupLoss13).not.toBeNull();
    expect(setupLoss14).not.toBeNull();
    expect(setupLoss14! / setupLoss13!).toBeCloseTo(1.3, 4);
  });

  it('excludes v14 +30% spring shield shatter from mut_aftershock_pulse / activeUltTargetBaseDmg', () => {
    // On Wave 15 boss_w15_frostgale (massive barrier shield), shuangxing casts setup/slow ult first,
    // then xingren/jinge casts a perfect ult while Boss stays shielded before & after:
    // direct ult shield shatter scales by 1.30x, while same-tick aftershock pulse (source === 'synergy')
    // stays 1.00x (zero double-dip!).
    const measureUltAndEcho = (balanceVersion: 13 | 14) => {
      const sim = new RunelineSim(20261405, {
        mapId: 'youjian_ravine',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 15,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: ['shuangxing', 'xingren'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy', 'mut_aftershock_pulse'],
        balanceVersion,
      });
      sim.issueCommand({ type: 'start_wave' });
      let setupCast = false;
      for (let t = 0; t < TICK_RATE * 90; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w15_frostgale');
        if (!boss || boss.shield <= 1000) continue;
        const sx = snap.slots[0];
        const xr = snap.slots[1];
        if (
          (!setupCast || (boss.slowTimer === 0 && (boss.ultSetupTimer ?? 0) === 0)) &&
          sx &&
          sx.energy >= sx.maxEnergy &&
          xr &&
          xr.energy >= xr.maxEnergy
        ) {
          const ps = sim.previewUlt(0);
          if (ps && ps.grade !== 'early' && Math.hypot(boss.x - ps.x, boss.y - ps.y) <= ps.radius) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
            sim.drainEvents();
            setupCast = true;
            continue;
          }
        }
        if (
          setupCast &&
          (boss.slowTimer > 0 || (boss.ultSetupTimer ?? 0) > 0) &&
          xr &&
          xr.energy >= xr.maxEnergy
        ) {
          const px = sim.previewUlt(1);
          if (px && px.grade === 'perfect' && Math.hypot(boss.x - px.x, boss.y - px.y) <= px.radius) {
            const shieldBefore = boss.shield;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
            const castEvs = sim.drainEvents();
            const shieldAfter =
              sim.getSnapshot().enemies.find((e) => e.id === boss.id)?.shield ?? 0;
            const ultHit = castEvs.find(
              (ev) =>
                ev.type === 'damage' &&
                ev.heroId === 'xingren' &&
                ev.source === 'ult' &&
                ev.enemyId === boss.id,
            );
            const echoHit = castEvs.find(
              (ev) =>
                ev.type === 'damage' &&
                ev.heroId === 'xingren' &&
                ev.source === 'synergy' &&
                ev.enemyId === boss.id,
            );
            if (ultHit && ultHit.type === 'damage' && echoHit && echoHit.type === 'damage') {
              return {
                shieldBefore,
                shieldAfter,
                ultDmg: ultHit.amount,
                echoAmt: echoHit.amount,
                energy: xr.energy,
              };
            }
          }
        }
      }
      return null;
    };

    const u13 = measureUltAndEcho(13);
    const u14 = measureUltAndEcho(14);
    expect(u13).not.toBeNull();
    expect(u14).not.toBeNull();
    expect(u13!.shieldAfter).toBeGreaterThan(0);
    expect(u14!.shieldAfter).toBeGreaterThan(0);
    expect(u13!.echoAmt).toBeGreaterThan(0);
    expect(u14!.echoAmt).toBeGreaterThan(0);
    // Neither rune_overcharge_amp nor mut_overcharge_tide is active (overchargeAmpPer10 === 0),
    // so pre-shatter direct ult damage event (`ev.amount`) is identical (1.00x).
    expect(u14!.ultDmg / u13!.ultDmg).toBeCloseTo(1.0, 4);
    // Aftershock pulse is derived from pre-shatter activeUltTargetBaseDmg -> ratio is exact 1.00x (no 1.30x double-dip!)
    expect(u14!.echoAmt / u13!.echoAmt).toBeCloseTo(1.0, 4);
    // Actual direct ult shield shatter (total shield delta minus unamplified 1.5x synergy echo shield loss) is exact 1.30x!
    const ultShieldLoss13 = (u13!.shieldBefore - u13!.shieldAfter) - u13!.echoAmt * 1.5;
    const ultShieldLoss14 = (u14!.shieldBefore - u14!.shieldAfter) - u14!.echoAmt * 1.5;
    expect(ultShieldLoss14 / ultShieldLoss13).toBeCloseTo(1.3, 4);
  });

  it('reproduces literal pre-edit v13 golden replays & RL2- share codes bit-exactly while v14 diverges non-vacuously', () => {
    // 1) Simple Boss-speed fixture (840 ticks)
    const simSpeed13 = RunelineSim.replay(V13_BOSS_SPEED_REPLAY, 13);
    expect(simSpeed13.getBalanceVersion()).toBe(13);
    expect(simSpeed13.getStateHash()).toBe(V13_BOSS_SPEED_HASH);
    const boss13 = simSpeed13.getSnapshot().enemies.find((e) => e.type === 'boss_w5_rocklord')!;
    expect(boss13.speed).toBeCloseTo(39.52, 6);

    const simSpeed14 = RunelineSim.replay(V13_BOSS_SPEED_REPLAY);
    expect(simSpeed14.getBalanceVersion()).toBe(14);
    expect(simSpeed14.getStateHash()).not.toBe(V13_BOSS_SPEED_HASH);
    const boss14 = simSpeed14.getSnapshot().enemies.find((e) => e.type === 'boss_w5_rocklord')!;
    expect(boss14.speed).toBeCloseTo(38, 6);

    const rl2Speed = parseAndVerifyReplayJson(V13_BOSS_SPEED_RL2);
    expect(rl2Speed.ok).toBe(true);
    expect(rl2Speed.hashMatched).toBe(true);
    expect(rl2Speed.stateHash).toBe(V13_BOSS_SPEED_HASH);
    expect(rl2Speed.balanceVersion).toBe(13);
    expect(rl2Speed.balanceMismatch).toBe(true);

    // 2) Full-combat 4-ult fixture (1560 ticks, shield shatter mid-fight)
    const simCombat13 = RunelineSim.replay(V13_COMBAT_4ULT_REPLAY, 13);
    expect(simCombat13.getStateHash()).toBe(V13_COMBAT_4ULT_HASH);
    const combatBoss13 = simCombat13.getSnapshot().enemies.find((e) => e.type === 'boss_w5_rocklord')!;
    expect(combatBoss13.speed).toBeCloseTo(39.52, 6);
    expect(combatBoss13.shield).toBe(0);

    const verCombat13 = RunelineSim.verifyReplay(V13_COMBAT_4ULT_REPLAY, V13_COMBAT_4ULT_HASH, 13);
    expect(verCombat13.ok).toBe(true);
    expect(verCombat13.hashMatched).toBe(true);
    expect(verCombat13.stateHash).toBe(V13_COMBAT_4ULT_HASH);

    // Non-vacuous divergence under default v14
    const verCombat14 = RunelineSim.verifyReplay(V13_COMBAT_4ULT_REPLAY, V13_COMBAT_4ULT_HASH);
    expect(verCombat14.ok).toBe(false);
    expect(verCombat14.hashMatched).toBe(false);
    expect(verCombat14.stateHash).not.toBe(V13_COMBAT_4ULT_HASH);

    // RL2- share code captured on pre-edit 9f85b00
    const rl2Combat = parseAndVerifyReplayJson(V13_COMBAT_4ULT_RL2);
    expect(rl2Combat.ok).toBe(true);
    expect(rl2Combat.hashMatched).toBe(true);
    expect(rl2Combat.stateHash).toBe(V13_COMBAT_4ULT_HASH);
    expect(rl2Combat.balanceVersion).toBe(13);
    expect(rl2Combat.balanceMismatch).toBe(true);

    // JSON ReplayBundle with balanceVersion: 13
    const bundleJson = serializeReplayBundle(V13_COMBAT_4ULT_REPLAY, V13_COMBAT_4ULT_HASH, 13);
    const bundleVer = parseAndVerifyReplayJson(bundleJson);
    expect(bundleVer.ok).toBe(true);
    expect(bundleVer.hashMatched).toBe(true);
    expect(bundleVer.stateHash).toBe(V13_COMBAT_4ULT_HASH);
    expect(bundleVer.balanceVersion).toBe(13);
    expect(bundleVer.balanceMismatch).toBe(true);

    // Raw SimReplay JSON carrying explicit options.balanceVersion: 13
    const rawReplay13: SimReplay = {
      ...V13_COMBAT_4ULT_REPLAY,
      options: { ...V13_COMBAT_4ULT_REPLAY.options, balanceVersion: 13 },
    };
    const rawVer = parseAndVerifyReplayJson(JSON.stringify(rawReplay13), V13_COMBAT_4ULT_HASH);
    expect(rawVer.ok).toBe(true);
    expect(rawVer.hashMatched).toBe(true);
    expect(rawVer.balanceVersion).toBe(13);
    expect(rawVer.balanceMismatch).toBe(true);

    // ReplayPlayer spectator playback + timeline analysis match v13 bit-exactly
    const playerExplicit = new ReplayPlayer(V13_COMBAT_4ULT_REPLAY, V13_COMBAT_4ULT_HASH, 'v13', 13);
    playerExplicit.seekToTick(V13_COMBAT_4ULT_REPLAY.totalTicks);
    const pState = playerExplicit.getState();
    expect(pState.hashMatched).toBe(true);
    expect(pState.finalHash).toBe(V13_COMBAT_4ULT_HASH);
    expect(pState.balanceVersion).toBe(13);
    expect(pState.balanceVersionMismatch).toBe(true);
    const tlFromPlayer = playerExplicit.getTimeline();
    const tlDirect13 = analyzeReplayTimeline(V13_COMBAT_4ULT_REPLAY, 13);
    expect(tlFromPlayer).toEqual(tlDirect13);

    // ReplayPlayer omitting 4th arg honors replay.options.balanceVersion === 13
    const playerFromOpt = new ReplayPlayer(rawReplay13, V13_COMBAT_4ULT_HASH, 'v13-opt');
    playerFromOpt.seekToTick(rawReplay13.totalTicks);
    expect(playerFromOpt.getState().balanceVersion).toBe(13);
    expect(playerFromOpt.getState().hashMatched).toBe(true);
  });

  it('ActiveRunSaveStore restores both explicit v13 and untagged legacy pre-v14 Map #2 Ascension saves bit-exactly and stamps v13 on completion', () => {
    const storage = makeMemoryStorage();
    const store = new ActiveRunSaveStore(storage);
    const sim13 = RunelineSim.replay(V13_COMBAT_4ULT_REPLAY, 13);
    const snap13 = sim13.getSnapshot();
    expect(snap13.phase).toBe('wave');

    // A) Explicit balanceVersion: 13 save
    const savedExplicit = store.save({
      mode: 'standard',
      balanceVersion: 13,
      snapshot: snap13,
      stateHash: V13_COMBAT_4ULT_HASH,
      replay: V13_COMBAT_4ULT_REPLAY,
      nowMs: 1_700_000_000_000,
    });
    expect(savedExplicit).not.toBeNull();
    expect(savedExplicit!.balanceVersion).toBe(13);
    const loadedExplicit = store.load();
    expect(loadedExplicit?.balanceVersion).toBe(13);
    const restoredExplicit = store.restore(loadedExplicit!);
    expect(restoredExplicit.ok).toBe(true);
    if (restoredExplicit.ok) {
      expect(restoredExplicit.sim.getBalanceVersion()).toBe(13);
      expect(restoredExplicit.sim.getStateHash()).toBe(V13_COMBAT_4ULT_HASH);
      expect(restoredExplicit.sim.exportReplay().options?.balanceVersion).toBe(13);
    }

    // B) Untagged legacy pre-v14 save (no top-level balanceVersion and no options.balanceVersion)
    const legacyRaw = JSON.parse(storage.data.values().next().value!) as Record<string, unknown>;
    delete legacyRaw.balanceVersion;
    const key = storage.data.keys().next().value!;
    storage.setItem(key, JSON.stringify(legacyRaw));

    const loadedLegacy = store.load();
    expect(loadedLegacy).not.toBeNull();
    expect(loadedLegacy!.balanceVersion).toBeUndefined();
    const restoredLegacy = store.restore(loadedLegacy!);
    expect(restoredLegacy.ok).toBe(true);
    if (restoredLegacy.ok) {
      expect(restoredLegacy.record.balanceVersion).toBe(13);
      expect(restoredLegacy.sim.getBalanceVersion()).toBe(13);
      expect(restoredLegacy.sim.getStateHash()).toBe(V13_COMBAT_4ULT_HASH);

      // Re-saving a resumed legacy v13 sim without passing input.balanceVersion still preserves v13
      const reSaved = store.save({
        mode: 'standard',
        snapshot: restoredLegacy.sim.getSnapshot(),
        stateHash: restoredLegacy.sim.getStateHash(),
        replay: restoredLegacy.sim.exportReplay(),
        nowMs: 1_700_000_001_000,
      });
      expect(reSaved?.balanceVersion).toBe(13);

      // Recording completion of resumed v13 sim stamps balanceVersion: 13 into MetaProgressStore
      const meta = new MetaProgressStore(makeMemoryStorage());
      const out = meta.recordCompletedRun({
        mode: 'standard',
        snapshot: restoredLegacy.sim.getSnapshot(),
        stateHash: restoredLegacy.sim.getStateHash(),
        replay: restoredLegacy.sim.exportReplay(),
      });
      expect(out.record.balanceVersion).toBe(13);

      // P1-1: exporting resumed v13 sim via encodeReplayShareCode / serializeReplayBundle WITHOUT 3rd arg
      // automatically inherits replay.options.balanceVersion === 13 and round-trips bit-exact!
      const resumedReplay = restoredLegacy.sim.exportReplay();
      const resumedHash = restoredLegacy.sim.getStateHash();
      const autoRl2 = encodeReplayShareCode(resumedReplay, resumedHash);
      const autoRl2Ver = parseAndVerifyReplayJson(autoRl2);
      expect(autoRl2Ver.ok).toBe(true);
      expect(autoRl2Ver.hashMatched).toBe(true);
      expect(autoRl2Ver.balanceVersion).toBe(13);
      expect(() => encodeReplayShareCode(resumedReplay, resumedHash, 14)).toThrow(RangeError);

      const autoBundle = serializeReplayBundle(resumedReplay, resumedHash);
      const autoBundleVer = parseAndVerifyReplayJson(autoBundle);
      expect(autoBundleVer.ok).toBe(true);
      expect(autoBundleVer.hashMatched).toBe(true);
      expect(autoBundleVer.balanceVersion).toBe(13);
      expect(() => serializeReplayBundle(resumedReplay, resumedHash, 14)).toThrow(RangeError);

      // P1-2: contradictory wrapper vs options.balanceVersion rejected everywhere;
      // omitted wrapper inherits inner options.balanceVersion (13, NOT legacy v1)
      const splitBrainJson = JSON.stringify({
        version: 1,
        balanceVersion: 14,
        stateHash: resumedHash,
        replay: resumedReplay,
      });
      expect(parseAndVerifyReplayJson(splitBrainJson).ok).toBe(false);
      expect(decodeReplayShareInput(splitBrainJson).ok).toBe(false);

      const omittedWrapperJson = JSON.stringify({
        version: 1,
        stateHash: resumedHash,
        replay: resumedReplay,
      });
      const decodedOmitted = decodeReplayShareInput(omittedWrapperJson);
      expect(decodedOmitted.ok).toBe(true);
      if (decodedOmitted.ok) {
        expect(decodedOmitted.bundle.balanceVersion).toBe(13);
      }
      const verifiedOmitted = parseAndVerifyReplayJson(omittedWrapperJson);
      expect(verifiedOmitted.ok).toBe(true);
      expect(verifiedOmitted.hashMatched).toBe(true);
      expect(verifiedOmitted.balanceVersion).toBe(13);

      // ActiveRunSaveStore rejects contradictory balanceVersion in save(), load(), and restore()
      expect(
        store.save({
          mode: 'standard',
          balanceVersion: 14,
          snapshot: restoredLegacy.sim.getSnapshot(),
          stateHash: resumedHash,
          replay: resumedReplay,
        }),
      ).toBeNull();
      expect(
        store.restore({
          ...reSaved!,
          balanceVersion: 14,
          replay: resumedReplay,
        }).ok,
      ).toBe(false);
      storage.setItem(key, JSON.stringify({ ...reSaved!, balanceVersion: 14, replay: resumedReplay }));
      expect(store.load()).toBeNull();
    }

    // C) Tampered hash fails even with fallback
    const tampered = store.restore({ ...loadedLegacy!, stateHash: 'deadbeef' });
    expect(tampered.ok).toBe(false);
  });

  it('rejects forged legacy balanceVersion on new competitive/puzzle submissions and rejects invalid version numbers everywhere', () => {
    const badVersions = [0, -1, 1.5, Number.NaN, SIM_MAX_BALANCE_VERSION + 1];
    for (const bv of badVersions) {
      const badReplay: SimReplay = {
        ...V13_BOSS_SPEED_REPLAY,
        options: { ...V13_BOSS_SPEED_REPLAY.options, balanceVersion: bv },
      };
      expect(RunelineSim.validateReplayPayload(badReplay)).not.toBeNull();
      expect(RunelineSim.verifyReplay(V13_BOSS_SPEED_REPLAY, V13_BOSS_SPEED_HASH, bv).ok).toBe(false);
      expect(RunelineSim.restoreFromReplay(V13_BOSS_SPEED_REPLAY, V13_BOSS_SPEED_HASH, bv).ok).toBe(false);
      expect(() => RunelineSim.replay(V13_BOSS_SPEED_REPLAY, bv)).toThrow(RangeError);
      expect(() => serializeReplayBundle(V13_BOSS_SPEED_REPLAY, V13_BOSS_SPEED_HASH, bv)).toThrow(
        RangeError,
      );
      expect(() => encodeReplayShareCode(V13_BOSS_SPEED_REPLAY, V13_BOSS_SPEED_HASH, bv)).toThrow(
        RangeError,
      );
    }

    // Forged v13 weekly submission rejected when !allowLegacyRuleset
    const weekKey = '2026-W49';
    const wCfg = getWeeklyChallengeConfig(weekKey);
    const forgedWeekly: SimReplay = {
      seed: wCfg.seed,
      totalTicks: 120,
      commands: [{ tick: 0, command: { type: 'start_wave' } }],
      options: {
        mapId: wCfg.mapId,
        difficulty: 'normal',
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
        weeklyMutators: [...wCfg.mutators],
        unlockedHeroes: [...ALL_HERO_IDS],
        unlockedRunes: [...ALL_RUNE_IDS],
        balanceVersion: 13,
      },
    };
    expect(validateWeeklyReplayConfig(weekKey, forgedWeekly).ok).toBe(false);
    expect(validateWeeklyReplayConfig(weekKey, forgedWeekly, { allowLegacyRuleset: true }).ok).toBe(true);
    expect(verifyWeeklyRunSubmission(weekKey, forgedWeekly, 'abcd1234').ok).toBe(false);

    // Forged v13 daily submission rejected when !allowLegacyRuleset
    const dateKey = '2026-12-07';
    const dCfg = getDailyChallengeConfig(dateKey);
    const forgedDaily: SimReplay = {
      seed: dCfg.seed,
      totalTicks: 120,
      commands: [{ tick: 0, command: { type: 'start_wave' } }],
      options: {
        mapId: dCfg.mapId,
        difficulty: 'normal',
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
        unlockedHeroes: [...ALL_HERO_IDS],
        unlockedRunes: [...ALL_RUNE_IDS],
        balanceVersion: 13,
      },
    };
    expect(validateDailyReplayConfig(dateKey, forgedDaily).ok).toBe(false);
    expect(validateDailyReplayConfig(dateKey, forgedDaily, { allowLegacyRuleset: true }).ok).toBe(true);

    // P1-3: direct recordCompletedRun(mode: 'daily') with forged balanceVersion: 13 does NOT record DailyBestRecord or unlock ach_daily_clear
    const dailyMeta = new MetaProgressStore(makeMemoryStorage());
    const dailySim = new RunelineSim(dCfg.seed, {
      mapId: dCfg.mapId,
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
      balanceVersion: 13,
    });
    const fakeVictorySnap = { ...dailySim.getSnapshot(), phase: 'victory' as const, wave: 30 };
    dailyMeta.recordCompletedRun({
      mode: 'daily',
      dailyDate: dateKey,
      snapshot: fakeVictorySnap,
      stateHash: dailySim.getStateHash(),
      replay: dailySim.exportReplay(),
    });
    expect(dailyMeta.getData().dailyRecords[dateKey]).toBeUndefined();
    expect(dailyMeta.getData().unlockedAchievements).not.toContain('ach_daily_clear');

    // Forged v13 puzzle submission rejected
    const meta = new MetaProgressStore(makeMemoryStorage());
    const pzSim = new RunelineSim(1, { puzzleId: 'pz_17_xuanshu_spring_echo', balanceVersion: 13 });
    const pzRes = meta.recordPuzzleClear(
      'pz_17_xuanshu_spring_echo',
      pzSim.exportReplay(),
      pzSim.getStateHash(),
    );
    expect(pzRes.ok).toBe(false);
  });
});
