import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_MAP_IDS,
  ALL_RUNE_IDS,
  ALL_WEEKLY_MUTATOR_IDS,
  RunelineSim,
  TICK_RATE,
  getWeeklyChallengeConfig,
  getWeeklyChallengeMapId,
  getWeeklyChallengeMutators,
  getWeeklyChallengeSeed,
  type MapId,
  type SimReplay,
  type WeeklyMutatorId,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
} from '../../src/headless/bots';
import { ACTIVE_RUN_STORAGE_KEY, ActiveRunSaveStore } from '../../src/meta/activeRunSave';
import {
  META_STORAGE_KEY,
  MetaProgressStore,
  decodeReplayShareCode,
  decodeReplayShareInput,
  encodeReplayShareCode,
  formatTimeUntilNextWeeklyReset,
  getWeeklyChallengeKey,
  getWeeklyChallengeStats,
  parseAndVerifyReplayJson,
  verifyWeeklyRunSubmission,
} from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';

function b64UrlToBytes(b64u: string): Uint8Array {
  const std = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = std.length % 4 === 0 ? '' : '='.repeat(4 - (std.length % 4));
  const bin = atob(std + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function playWeeklySample(weekKey: string, waves = 2): { sim: RunelineSim; hash: string } {
  const cfg = getWeeklyChallengeConfig(weekKey);
  const sim = new RunelineSim(cfg.seed, {
    enableDraft: true,
    enableRewards: true,
    waveSet: 'm1_full',
    ...(cfg.mapId !== 'qingya_trail' ? { mapId: cfg.mapId } : {}),
    weeklyMutators: cfg.mutators,
  });
  const arch = BUILD_ARCHETYPES.flame_choke;
  performDraft(sim, arch);
  for (let w = 0; w < waves; w++) {
    if (sim.getSnapshot().phase === 'victory' || sim.getSnapshot().phase === 'defeat') break;
    if (sim.getSnapshot().phase === 'reward') {
      performRewardPick(sim, arch);
    }
    if (sim.getSnapshot().phase === 'prep') {
      arrangeBoardPlacement(sim, arch, 'optimal');
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 120 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
    }
  }
  return { sim, hash: sim.getStateHash() };
}

describe('M11-3: Weekly Fixed-Seed Special-Rules Challenge & Replay-Verified Best Records', () => {
  it('computes deterministic ISO week keys, rotates all 4 maps across consecutive weeks, and picks 2 distinct mutators', () => {
    // 2026-12-01 (Tue) and 2026-12-06 (Sun) share the same ISO week 2026-W49; Mon 2026-12-07 rolls to 2026-W50
    const tue = new Date(2026, 11, 1, 14, 0, 0);
    const sun = new Date(2026, 11, 6, 23, 59, 0);
    const mon = new Date(2026, 11, 7, 0, 1, 0);
    expect(getWeeklyChallengeKey(tue)).toBe('2026-W49');
    expect(getWeeklyChallengeKey(sun)).toBe('2026-W49');
    expect(getWeeklyChallengeKey(mon)).toBe('2026-W50');
    expect(formatTimeUntilNextWeeklyReset(tue)).toMatch(/^\d+天\d{2}时$/);
    expect(formatTimeUntilNextWeeklyReset(sun)).toMatch(/^\d{2}时\d{2}分$/);

    // Consecutive 5 weeks cover all 5 unique maps
    const maps = new Set<MapId>([
      getWeeklyChallengeMapId('2026-W48'),
      getWeeklyChallengeMapId('2026-W49'),
      getWeeklyChallengeMapId('2026-W50'),
      getWeeklyChallengeMapId('2026-W51'),
      getWeeklyChallengeMapId('2026-W52'),
    ]);
    expect(maps.size).toBe(ALL_MAP_IDS.length);

    // Same week key yields identical seed & 2 distinct canonical mutators
    const cfgA = getWeeklyChallengeConfig('2026-W49');
    const cfgB = getWeeklyChallengeConfig('2026-W49');
    expect(cfgA).toEqual(cfgB);
    expect(cfgA.seed).toBe(getWeeklyChallengeSeed('2026-W49'));
    expect(cfgA.mutators).toHaveLength(2);
    expect(cfgA.mutators[0]).not.toBe(cfgA.mutators[1]);
    expect(getWeeklyChallengeMutators('2026-W49')).not.toEqual(getWeeklyChallengeMutators('2026-W50'));
  });

  it('applies concrete combat effects for all 6 weekly mutators with zero regression on standard runs', () => {
    // 0. Zero-regression invariant: standard sim without weeklyMutators is bit-identical to empty array
    const stdA = new RunelineSim(99001, { waveSet: 'm1_full', enableDraft: true, enableRewards: true });
    const stdB = new RunelineSim(99001, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      weeklyMutators: [],
    });
    expect(stdA.getStateHash()).toBe(stdB.getStateHash());
    expect(stdA.exportReplay().options?.weeklyMutators).toBeUndefined();
    expect(stdA.getSnapshot().weeklyMutators).toEqual([]);

    // 1. mut_glass_cannon: halves baseHp (20 -> 10) & gateShield cap and boosts damage +20%
    const baseGlass = new RunelineSim(99010, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const modGlass = new RunelineSim(99010, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_glass_cannon'],
    });
    expect(modGlass.getSnapshot().baseHp).toBe(10);
    expect(modGlass.getSnapshot().maxBaseHp).toBe(10);
    baseGlass.issueCommand({ type: 'start_wave' });
    modGlass.issueCommand({ type: 'start_wave' });
    let baseHit = 0;
    let modHit = 0;
    for (let t = 0; t < TICK_RATE * 10 && (baseHit === 0 || modHit === 0); t++) {
      if (baseHit === 0) {
        baseGlass.step(1);
        const ev = baseGlass.drainEvents().find((e) => e.type === 'damage');
        if (ev && ev.type === 'damage') baseHit = ev.amount;
      }
      if (modHit === 0) {
        modGlass.step(1);
        const ev = modGlass.drainEvents().find((e) => e.type === 'damage');
        if (ev && ev.type === 'damage') modHit = ev.amount;
      }
    }
    expect(baseHit).toBeGreaterThan(0);
    expect(modHit).toBeCloseTo(baseHit * 1.2, 1);

    // 2. mut_turbo_energy: +35% hero energy gain & +15% enemy speed
    const baseTurbo = new RunelineSim(99020, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['linyan'],
    });
    const modTurbo = new RunelineSim(99020, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['linyan'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    const initEnergyBase = baseTurbo.getSnapshot().heroes[0]!.energy;
    const initEnergyMod = modTurbo.getSnapshot().heroes[0]!.energy;
    baseTurbo.issueCommand({ type: 'start_wave' });
    modTurbo.issueCommand({ type: 'start_wave' });
    baseTurbo.step(TICK_RATE * 2);
    modTurbo.step(TICK_RATE * 2);
    const eBase = baseTurbo.getSnapshot().enemies[0]!;
    const eMod = modTurbo.getSnapshot().enemies[0]!;
    expect(eMod.speed).toBeCloseTo(eBase.speed * 1.15, 2);
    const baseGain = baseTurbo.getSnapshot().heroes[0]!.energy - initEnergyBase;
    const modGain = modTurbo.getSnapshot().heroes[0]!.energy - initEnergyMod;
    expect(modGain).toBeGreaterThan(baseGain * 1.3);

    // 3. mut_choke_mastery: doubles highland range (+50% instead of +25%) and boosts enemy HP +18%
    const baseTerr = new RunelineSim(99030, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const modTerr = new RunelineSim(99030, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_choke_mastery'],
    });
    expect(modTerr.getSnapshot().heroes[0]!.effectiveRange).toBeGreaterThan(
      baseTerr.getSnapshot().heroes[0]!.effectiveRange * 1.15,
    );
    baseTerr.issueCommand({ type: 'start_wave' });
    modTerr.issueCommand({ type: 'start_wave' });
    baseTerr.step(TICK_RATE * 1);
    modTerr.step(TICK_RATE * 1);
    expect(modTerr.getSnapshot().enemies[0]!.maxHp).toBeGreaterThan(
      Math.round(baseTerr.getSnapshot().enemies[0]!.maxHp * 1.15),
    );

    // 4. mut_rich_reroll: +4 starting rerolls (2 -> 6), +12 enemy armor, and +1 reroll on clearing Wave 5
    const baseReroll = new RunelineSim(99040, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const modReroll = new RunelineSim(99040, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_rich_reroll'],
    });
    expect(modReroll.getSnapshot().rerolls).toBe(baseReroll.getSnapshot().rerolls + 4);
    baseReroll.issueCommand({ type: 'start_wave' });
    modReroll.issueCommand({ type: 'start_wave' });
    baseReroll.step(TICK_RATE * 1);
    modReroll.step(TICK_RATE * 1);
    expect(modReroll.getSnapshot().enemies[0]!.armor).toBe(baseReroll.getSnapshot().enemies[0]!.armor + 12);

    const baseRerollW5 = new RunelineSim(99045, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'linyan', 'bingzhang', 'chizhu', 'xingren'],
    });
    const modRerollW5 = new RunelineSim(99045, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'linyan', 'bingzhang', 'chizhu', 'xingren'],
      weeklyMutators: ['mut_rich_reroll'],
    });
    const beforeBaseRerolls = baseRerollW5.getSnapshot().rerolls;
    const beforeModRerolls = modRerollW5.getSnapshot().rerolls;
    baseRerollW5.issueCommand({ type: 'start_wave' });
    modRerollW5.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 120; t += 6) {
      if (baseRerollW5.getSnapshot().phase === 'wave') {
        baseRerollW5.step(6);
        baseRerollW5.drainEvents();
        decideAndCastUlt(baseRerollW5, 'smart_ult');
      }
      if (modRerollW5.getSnapshot().phase === 'wave') {
        modRerollW5.step(6);
        modRerollW5.drainEvents();
        decideAndCastUlt(modRerollW5, 'smart_ult');
      }
      if (
        baseRerollW5.getSnapshot().phase !== 'wave' &&
        modRerollW5.getSnapshot().phase !== 'wave'
      ) {
        break;
      }
    }
    expect(baseRerollW5.getSnapshot().wave).toBe(6);
    expect(modRerollW5.getSnapshot().wave).toBe(6);
    expect(baseRerollW5.getSnapshot().rerolls).toBe(beforeBaseRerolls);
    expect(modRerollW5.getSnapshot().rerolls).toBe(beforeModRerolls + 1);

    // 5. mut_horde_surge: +30% enemy count, -18% non-boss HP, +2 non-summon kill energy
    const baseHorde = new RunelineSim(99050, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const modHorde = new RunelineSim(99050, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      weeklyMutators: ['mut_horde_surge'],
    });
    baseHorde.issueCommand({ type: 'start_wave' });
    modHorde.issueCommand({ type: 'start_wave' });
    expect(modHorde.getSnapshot().pendingSpawns).toBeGreaterThan(baseHorde.getSnapshot().pendingSpawns);
    baseHorde.step(TICK_RATE * 1);
    modHorde.step(TICK_RATE * 1);
    expect(modHorde.getSnapshot().enemies[0]!.maxHp).toBeLessThan(baseHorde.getSnapshot().enemies[0]!.maxHp);

    // Verify +2 kill energy grant on non-summon kills
    const killEnergySim = new RunelineSim(99055, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_horde_surge'],
    });
    const killEnergyCtrl = new RunelineSim(99055, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    killEnergySim.issueCommand({ type: 'start_wave' });
    killEnergyCtrl.issueCommand({ type: 'start_wave' });
    let modKillDelta: number | null = null;
    let ctrlKillDelta: number | null = null;
    for (let t = 0; t < TICK_RATE * 20; t++) {
      if (modKillDelta === null) {
        const before = killEnergySim.getSnapshot().heroes[0]!.energy;
        killEnergySim.step(1);
        const evs = killEnergySim.drainEvents();
        if (evs.some((e) => e.type === 'enemy_killed')) {
          const after = killEnergySim.getSnapshot().heroes[0]!.energy;
          if (before < 95) modKillDelta = after - before;
        }
      }
      if (ctrlKillDelta === null) {
        const before = killEnergyCtrl.getSnapshot().heroes[0]!.energy;
        killEnergyCtrl.step(1);
        const evs = killEnergyCtrl.drainEvents();
        if (evs.some((e) => e.type === 'enemy_killed')) {
          const after = killEnergyCtrl.getSnapshot().heroes[0]!.energy;
          if (before < 95) ctrlKillDelta = after - before;
        }
      }
      if (modKillDelta !== null && ctrlKillDelta !== null) break;
    }
    expect(modKillDelta).not.toBeNull();
    expect(ctrlKillDelta).not.toBeNull();
    expect(modKillDelta! - ctrlKillDelta!).toBeGreaterThanOrEqual(1.9);

    // 6. mut_overclock_boss: Wave 5 Boss gets +20% shield, faster telegraph, and interrupt grants +50% energy + 35% vuln
    const baseBoss = new RunelineSim(99060, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'bingzhang'],
    });
    const modBoss = new RunelineSim(99060, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'bingzhang'],
      weeklyMutators: ['mut_overclock_boss'],
    });
    baseBoss.issueCommand({ type: 'start_wave' });
    modBoss.issueCommand({ type: 'start_wave' });
    let baseBossSnap = null;
    let modBossSnap = null;
    let interrupted = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      baseBoss.step(1);
      modBoss.step(1);
      const b1 = baseBoss.getSnapshot().enemies.find((e) => e.isBoss);
      const b2 = modBoss.getSnapshot().enemies.find((e) => e.isBoss);
      if (b1 && !baseBossSnap) baseBossSnap = b1;
      if (b2 && !modBossSnap) modBossSnap = b2;
      if (b2 && b2.bossTelegraphTimer > 0 && !interrupted) {
        const readyHero = modBoss.getSnapshot().heroes.find((h) => h.energy >= h.maxEnergy);
        if (readyHero) {
          modBoss.issueCommand({ type: 'cast_ult', slotIndex: readyHero.slotIndex });
          const afterHero = modBoss.getSnapshot().slots[readyHero.slotIndex]!;
          const afterBoss = modBoss.getSnapshot().enemies.find((e) => e.isBoss);
          expect(afterHero.energy).toBeGreaterThanOrEqual(50);
          if (afterBoss) {
            expect(afterBoss.vulnRatio).toBeGreaterThanOrEqual(0.34);
          }
          interrupted = true;
          break;
        }
      }
    }
    expect(baseBossSnap).not.toBeNull();
    expect(modBossSnap).not.toBeNull();
    expect(modBossSnap!.maxShield).toBeGreaterThan(baseBossSnap!.maxShield);
    expect(interrupted).toBe(true);
  });

  it('round-trips weeklyMutators through RL2 binary share codes and JSON bundles with bit-exact replay verification', () => {
    const weekKey = '2026-W49';
    const { sim, hash } = playWeeklySample(weekKey, 2);
    const replay = sim.exportReplay();
    const cfg = getWeeklyChallengeConfig(weekKey);

    expect(replay.options?.weeklyMutators).toEqual(cfg.mutators);
    const code = encodeReplayShareCode(replay, hash);
    expect(code.startsWith('RL2-')).toBe(true);

    const dec = decodeReplayShareCode(code);
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    expect(dec.bundle.replay.options?.weeklyMutators).toEqual(cfg.mutators);

    const ver = parseAndVerifyReplayJson(code);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
    expect(ver.stateHash).toBe(hash);

    // JSON path rejects invalid/duplicate weeklyMutators
    expect(
      decodeReplayShareInput(
        JSON.stringify({
          version: 1,
          stateHash: hash,
          replay: { seed: 1, totalTicks: 0, commands: [], options: { weeklyMutators: ['bogus'] } },
        }),
      ).ok,
    ).toBe(false);
    expect(
      decodeReplayShareInput(
        JSON.stringify({
          version: 1,
          stateHash: hash,
          replay: {
            seed: 1,
            totalTicks: 0,
            commands: [],
            options: { weeklyMutators: ['mut_turbo_energy', 'mut_turbo_energy'] },
          },
        }),
      ).ok,
    ).toBe(false);
    // Encoder rejects duplicate weeklyMutators
    expect(() =>
      encodeReplayShareCode(
        {
          seed: 1,
          totalTicks: 0,
          commands: [],
          options: { weeklyMutators: ['mut_turbo_energy', 'mut_turbo_energy'] },
        },
        'abcd1234',
      ),
    ).toThrow(RangeError);

    // RL2 binary decoder rejects wmBits === 0 and unknown high bits (1 << ALL_WEEKLY_MUTATOR_IDS.length = 0x100)
    const minWeeklyCode = encodeReplayShareCode(
      {
        seed: 1,
        totalTicks: 0,
        commands: [],
        options: { weeklyMutators: ['mut_turbo_energy'] },
      },
      'abcd1234',
    );
    const rawPayload = b64UrlToBytes(minWeeklyCode.slice(4));
    // Layout: flags(1) + hash(4) + seed(1) + totalTicks(1) + optMask(3) + wmBits(1) + cmdCount(1)
    expect(rawPayload[rawPayload.length - 2]).toBe(0x01);
    const zeroWm = new Uint8Array(rawPayload);
    zeroWm[zeroWm.length - 2] = 0x00;
    expect(decodeReplayShareCode(`RL2-${bytesToB64Url(zeroWm)}`).ok).toBe(false);
    // Encode invalid high bit (1 << ALL_WEEKLY_MUTATOR_IDS.length) as exact LEB128 varint (works across any mutator pool size <= 30)
    let invalidBit = 1 << ALL_WEEKLY_MUTATOR_IDS.length;
    const varintBytes: number[] = [];
    while (invalidBit >= 0x80) {
      varintBytes.push((invalidBit & 0x7f) | 0x80);
      invalidBit >>>= 7;
    }
    varintBytes.push(invalidBit);
    const unknownBitWm = new Uint8Array(rawPayload.length - 1 + varintBytes.length);
    unknownBitWm.set(rawPayload.subarray(0, rawPayload.length - 2), 0);
    for (let i = 0; i < varintBytes.length; i++) {
      unknownBitWm[rawPayload.length - 2 + i] = varintBytes[i]!;
    }
    unknownBitWm[unknownBitWm.length - 1] = rawPayload[rawPayload.length - 1]!;
    expect(decodeReplayShareCode(`RL2-${bytesToB64Url(unknownBitWm)}`).ok).toBe(false);
  });

  it('verifies weekly submissions via 60Hz replay before saving local best, rejects tampered/wrong-rule runs, and supports mid-run save & UI', () => {
    const weekKey = '2026-W49';
    const cfg = getWeeklyChallengeConfig(weekKey);
    const storage = makeMemoryStorage();
    const store = new MetaProgressStore(storage);

    const { sim, hash } = playWeeklySample(weekKey, 2);
    const replay = sim.exportReplay();
    const snap = sim.getSnapshot();

    // Tampered hash rejected
    expect(verifyWeeklyRunSubmission(weekKey, replay, 'deadbeef').ok).toBe(false);
    // Wrong seed rejected
    expect(verifyWeeklyRunSubmission(weekKey, { ...replay, seed: cfg.seed + 1 }, hash).ok).toBe(false);
    // Wrong mutators rejected
    const wrongMuts: WeeklyMutatorId[] = ALL_WEEKLY_MUTATOR_IDS.filter(
      (id) => !cfg.mutators.includes(id),
    ).slice(0, 2);
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        { ...replay, options: { ...replay.options, weeklyMutators: wrongMuts } },
        hash,
      ).ok,
    ).toBe(false);
    // Restricted hero pool rejected
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        {
          ...replay,
          options: { ...replay.options, unlockedHeroes: ALL_HERO_IDS.slice(0, 10) },
        },
        hash,
      ).ok,
    ).toBe(false);
    // Permuted unlockedHeroes / unlockedRunes rejected (blocks draft/reward RNG rigging)
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        {
          ...replay,
          options: { ...replay.options, unlockedHeroes: [...ALL_HERO_IDS].reverse() },
        },
        hash,
      ).ok,
    ).toBe(false);
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        {
          ...replay,
          options: { ...replay.options, unlockedRunes: [...ALL_RUNE_IDS].reverse() },
        },
        hash,
      ).ok,
    ).toBe(false);
    // Non-object / non-array malformed fields fail cleanly without throwing
    expect(verifyWeeklyRunSubmission(weekKey, null as unknown as SimReplay, hash).ok).toBe(false);
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        {
          ...replay,
          options: {
            ...replay.options,
            unlockedHeroes: 'not-an-array' as unknown as readonly (typeof ALL_HERO_IDS)[number][],
          },
        },
        hash,
      ).ok,
    ).toBe(false);
    expect(
      verifyWeeklyRunSubmission(
        weekKey,
        {
          ...replay,
          options: {
            ...replay.options,
            weeklyMutators: 'mut_turbo_energy' as unknown as readonly WeeklyMutatorId[],
          },
        },
        hash,
      ).ok,
    ).toBe(false);

    // Tampered run submitted to MetaProgressStore does NOT pollute weeklyRecords
    const badOutcome = store.recordCompletedRun({
      mode: 'weekly',
      weeklyKey: weekKey,
      snapshot: { ...snap, phase: 'victory', wave: 30, baseHp: 20 },
      stateHash: 'deadbeef',
      replay,
    });
    expect(badOutcome.weeklyVerified).toBe(false);
    expect(badOutcome.isNewWeeklyBest).toBe(false);
    expect(store.getData().weeklyRecords[weekKey]).toBeUndefined();

    // Legitimate replay passes 60Hz verification and saves authoritative verified WeeklyBestRecord
    // Even if caller supplies a forged snapshot claiming victory=true, authoritative replay stats prevail!
    const goodOutcome = store.recordCompletedRun({
      mode: 'weekly',
      weeklyKey: weekKey,
      snapshot: { ...snap, phase: 'victory', wave: 30, baseHp: 20 },
      stateHash: hash,
      replay,
    });
    expect(goodOutcome.weeklyVerified).toBe(true);
    expect(goodOutcome.isNewWeeklyBest).toBe(true);

    const savedRec = store.getData().weeklyRecords[weekKey];
    expect(savedRec).toBeDefined();
    expect(savedRec!.verified).toBe(true);
    expect(savedRec!.victory).toBe(false); // Replay only ran 2 waves, NOT victory!
    expect(savedRec!.waveReached).toBe(snap.wave);
    expect(savedRec!.stateHash).toBe(hash);

    // Reload from storage preserves verified weeklyRecords intact
    const reloaded = new MetaProgressStore(storage);
    const stats = getWeeklyChallengeStats(reloaded.getData(), weekKey);
    expect(stats.totalWeeksPlayed).toBe(1);
    expect(stats.currentRecord?.stateHash).toBe(hash);
    expect(stats.currentRecord?.mutators).toEqual(cfg.mutators);

    // MetaProgressStore.load() drops tampered weeklyRecords from storage (invalid replay options,
    // out-of-range waveReached, non-zero defeat baseHp, or non-hex stateHash)
    const rawMeta = JSON.parse(storage.getItem(META_STORAGE_KEY)!) as {
      weeklyRecords: Record<string, Record<string, unknown>>;
    };
    const validEntry = rawMeta.weeklyRecords[weekKey]!;
    const tamperCases: Array<Record<string, unknown>> = [
      { ...validEntry, waveReached: 9999 },
      { ...validEntry, victory: false, baseHp: 10 },
      { ...validEntry, stateHash: 'not-hex!' },
      {
        ...validEntry,
        replay: { ...replay, options: { ...replay.options, starterHeroes: ['jinge'] } },
      },
      {
        ...validEntry,
        replay: { ...replay, options: { ...replay.options, weeklyMutators: wrongMuts } },
      },
      {
        ...validEntry,
        replay: {
          ...replay,
          options: { ...replay.options, unlockedHeroes: [...ALL_HERO_IDS].reverse() },
        },
      },
    ];
    for (const tampered of tamperCases) {
      const tamperStorage = makeMemoryStorage();
      tamperStorage.setItem(
        META_STORAGE_KEY,
        JSON.stringify({ ...rawMeta, weeklyRecords: { [weekKey]: tampered } }),
      );
      const checkedStore = new MetaProgressStore(tamperStorage);
      expect(checkedStore.getData().weeklyRecords[weekKey]).toBeUndefined();
    }

    // Mid-run active save & restore works seamlessly for weekly mode, and rejects tampered mutators/map
    const activeStore = new ActiveRunSaveStore(storage);
    expect(
      activeStore.save({
        mode: 'weekly',
        weeklyKey: weekKey,
        snapshot: snap,
        stateHash: hash,
        replay: { ...replay, options: { ...replay.options, weeklyMutators: wrongMuts } },
      }),
    ).toBeNull();
    const savedActive = activeStore.save({
      mode: 'weekly',
      weeklyKey: weekKey,
      snapshot: snap,
      stateHash: hash,
      replay,
    });
    expect(savedActive).not.toBeNull();
    const loadedActive = activeStore.load();
    expect(loadedActive?.mode).toBe('weekly');
    expect(loadedActive?.weeklyKey).toBe(weekKey);
    const restored = activeStore.restore(loadedActive!);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.sim.getStateHash()).toBe(hash);
      expect(restored.sim.getSnapshot().weeklyMutators).toEqual(cfg.mutators);
    }
    // Tampering persisted active save mutators causes both load() and restore() to reject it
    const tamperedActiveRec = {
      ...loadedActive!,
      replay: { ...replay, options: { ...replay.options, weeklyMutators: wrongMuts } },
    };
    expect(activeStore.restore(tamperedActiveRec).ok).toBe(false);
    const tamperedActiveStorage = makeMemoryStorage();
    tamperedActiveStorage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(tamperedActiveRec));
    expect(new ActiveRunSaveStore(tamperedActiveStorage).load()).toBeNull();

    // UI renders weekly challenge card with watch/share buttons and weekly run badge
    const html = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'weekly',
      todayDailyDate: '2026-12-01',
      dailySeed: 20261201,
      currentWeeklyKey: weekKey,
      metaData: reloaded.getData(),
      unlockedHeroCount: 16,
      unlockedRuneCount: 40,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(html).toContain('data-role="meta-weekly-card"');
    expect(html).toContain(`data-watch-weekly="${weekKey}"`);
    expect(html).toContain(`data-copy-weekly-code="${weekKey}"`);
    expect(html).toContain('data-action="start-weekly"');
    expect(html).toContain(`周赛 ${weekKey}`);
  });
});
