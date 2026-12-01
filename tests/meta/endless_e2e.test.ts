import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_AFFIX_IDS,
  ALL_ENDLESS_PACT_IDS,
  ENDLESS_AFFIX_DEFS,
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  getEndlessCycleAffixes,
  getEndlessCycleRange,
  getNextEndlessCyclePreview,
  getWaveDef,
} from '../../src/sim';
import { ActiveRunSaveStore } from '../../src/meta/activeRunSave';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
  scoreRewardChoice,
} from '../../src/headless/bots';
import {
  META_STORAGE_KEY,
  MetaProgressStore,
  getDailyChallengeSeed,
} from '../../src/meta/storage';
import type { StorageLike } from '../../src/ui/onboarding';
import { renderMetaModalBody } from '../../src/ui/metaModal';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('M4-1: Post-30 Endless Mode (无尽余潮) determinism, replay, and meta persistence', () => {
  it('generates monotonic deterministic endless waves with cycling normalized bosses every 5 waves', () => {
    const w30 = getWaveDef('m1_full', 30)!;
    const w31 = getWaveDef('m1_full', 31)!;
    expect(w30.wave).toBe(30);
    expect(w31.wave).toBe(31);
    expect(w31.name).toContain('无尽余潮');

    // Wave 31 normal HP strictly exceeds Wave 30
    const w30Hp = w30.groups[0]!.hpScale;
    const w31Hp = w31.groups[0]!.hpScale;
    expect(w31Hp).toBeGreaterThan(w30Hp);

    // Every 5th endless wave (35..60) cycles all 6 bosses with monotonically increasing normalized HP
    const seenBosses = new Set<string>();
    let prevBossHp = ENEMY_DEFS.boss_w30_ink_sovereign.maxHp * 4.2;
    for (const w of [35, 40, 45, 50, 55, 60]) {
      const def = generateEndlessWave(w);
      const bossGroup = def.groups.find((g) => ENEMY_DEFS[g.enemyId].isBoss);
      expect(bossGroup).toBeDefined();
      seenBosses.add(bossGroup!.enemyId);
      const effectiveHp = ENEMY_DEFS[bossGroup!.enemyId].maxHp * bossGroup!.hpScale;
      expect(effectiveHp).toBeGreaterThan(prevBossHp);
      prevBossHp = effectiveHp;
    }
    expect(seenBosses.size).toBe(6);

    // Extreme waves clamp exponent cleanly without Infinity/NaN
    const extreme = generateEndlessWave(250);
    for (const g of extreme.groups) {
      expect(Number.isFinite(g.hpScale)).toBe(true);
      expect(g.hpScale).toBeGreaterThan(0);
    }

    // Non-m1_full waveSets never generate endless waves
    expect(getWaveDef('m0', 6)).toBeUndefined();
    expect(getWaveDef('m1_trial', 11)).toBeUndefined();
  });

  it('rejects enter_endless outside m1_full victory state', () => {
    const m0 = new RunelineSim(1001, { waveSet: 'm0' });
    expect(m0.issueCommand({ type: 'enter_endless' })).toBe(false);

    const fullDraft = new RunelineSim(2002, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
    });
    expect(fullDraft.issueCommand({ type: 'enter_endless' })).toBe(false);
  });

  it('completes Wave 30 victory -> enter_endless -> Endless Waves 31+ with bit-exact replay and non-duplicated meta stats', () => {
    const storage = new MemoryStorage();
    // Simulate a legacy/corrupted v1 save with invalid bestEndlessWave <= 30 to verify sanitization
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 0,
        victories: 0,
        bestWave: 0,
        bestEndlessWave: 12,
        bestVictoryHp: 0,
        totalKills: 0,
        totalPerfectUlts: 0,
        unlockAllOverride: true,
        unlockedMilestones: [],
        recentRuns: [],
        dailyRecords: {},
      }),
    );
    const store = new MetaProgressStore(storage);
    expect(store.getData().bestEndlessWave).toBe(0);

    const arch = BUILD_ARCHETYPES.flame_choke;
    let winningSim: RunelineSim | null = null;
    for (const seed of [202611, 202612, 202613, 202614, 202615, 202616, 202617, 202618, 202619, 202620]) {
      const sim = new RunelineSim(seed, {
        enableDraft: true,
        enableRewards: true,
        waveSet: 'm1_full',
      });
      performDraft(sim, arch);

      let guard = 0;
      while (guard++ < 150) {
        const snap = sim.getSnapshot();
        if (snap.phase === 'victory' || snap.phase === 'defeat') break;
        if (snap.phase === 'reward') {
          performRewardPick(sim, arch);
          continue;
        }
        if (snap.phase === 'prep') {
          arrangeBoardPlacement(sim, arch, 'optimal');
          expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
          let ticks = 0;
          while (ticks < TICK_RATE * 180) {
            sim.step(6);
            ticks += 6;
            sim.drainEvents();
            if (sim.getSnapshot().phase !== 'wave') break;
            decideAndCastUlt(sim, 'smart_ult');
          }
        }
      }

      if (sim.getSnapshot().phase === 'victory') {
        winningSim = sim;
        break;
      }
    }

    expect(winningSim).not.toBeNull();
    const sim = winningSim!;
    const winSnap = sim.getSnapshot();
    expect(winSnap.phase).toBe('victory');
    expect(winSnap.wave).toBe(30);
    expect(winSnap.endlessMode).toBe(false);

    // 1) Record initial Wave 30 campaign victory
    const winOutcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: winSnap,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1795880000000,
    });
    expect(store.getData().totalRuns).toBe(1);
    expect(store.getData().victories).toBe(1);
    expect(store.getData().bestWave).toBe(30);
    expect(store.getData().bestEndlessWave).toBe(0);

    // 2) Issue enter_endless -> transitions to Wave 31 reward/prep with endlessMode=true
    expect(sim.issueCommand({ type: 'enter_endless' })).toBe(true);
    expect(sim.issueCommand({ type: 'enter_endless' })).toBe(false); // Cannot enter twice
    const afterEnter = sim.getSnapshot();
    expect(afterEnter.endlessMode).toBe(true);
    expect(afterEnter.wave).toBe(31);
    expect(afterEnter.phase === 'reward' || afterEnter.phase === 'prep').toBe(true);

    // 3) Play Endless Waves 31+ until defeat (or max Wave 38 cap for fast unit test runtime)
    let endlessGuard = 0;
    while (endlessGuard++ < 40) {
      const s = sim.getSnapshot();
      if (s.phase === 'defeat' || s.wave >= 36) break;
      if (s.phase === 'reward') {
        performRewardPick(sim, arch);
        continue;
      }
      if (s.phase === 'prep') {
        arrangeBoardPlacement(sim, arch, 'optimal');
        expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
        let ticks = 0;
        while (ticks < TICK_RATE * 180) {
          sim.step(6);
          ticks += 6;
          sim.drainEvents();
          if (sim.getSnapshot().phase !== 'wave') break;
          decideAndCastUlt(sim, 'smart_ult');
        }
      }
    }

    const endSnap = sim.getSnapshot();
    expect(endSnap.endlessMode).toBe(true);
    expect(endSnap.wave).toBeGreaterThanOrEqual(31);

    // 4) Bit-exact 60Hz replay verification across the entire 1..30..Endless command log!
    const finalHash = sim.getStateHash();
    const finalReplay = sim.exportReplay();
    const verified = RunelineSim.verifyReplay(finalReplay, finalHash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.endlessMode).toBe(true);
    expect(verified.wave).toBe(endSnap.wave);

    // 5) Record Endless continuation: must NOT double-count runs/victories/kills/perfectUlts, and must clamp bestWave at 30
    const endOutcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...endSnap, phase: 'defeat', baseHp: 0 },
      stateHash: finalHash,
      replay: finalReplay,
      nowMs: 1795880300000,
      continuationBase: {
        recordId: winOutcome.record.id,
        enemiesKilled: winOutcome.record.enemiesKilled,
        perfectUlts: winOutcome.record.perfectUlts,
      },
    });
    expect(endOutcome.isNewBestWave).toBe(false);
    expect(endOutcome.isNewBestEndlessWave).toBe(true);
    expect(endOutcome.record.endless).toBe(true);

    const reloaded = new MetaProgressStore(storage);
    const data = reloaded.getData();
    expect(data.totalRuns).toBe(1);
    expect(data.victories).toBe(1);
    expect(data.bestWave).toBe(30);
    expect(data.bestEndlessWave).toBe(endSnap.wave);
    expect(data.totalKills).toBe(endSnap.stats.enemiesKilled);
    expect(data.totalPerfectUlts).toBe(endSnap.stats.perfectUlts);
    expect(data.recentRuns).toHaveLength(1);
    expect(data.recentRuns[0]!.endless).toBe(true);

    // 6) Meta modal renders endless record badge & best endless wave cleanly
    const modalHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-29',
      dailySeed: getDailyChallengeSeed('2026-11-29'),
      metaData: data,
      unlockedHeroCount: reloaded.getUnlockedHeroes().length,
      unlockedRuneCount: reloaded.getUnlockedRunes().length,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: verified,
    });
    expect(modalHtml).toContain(`30 / 30 · 无尽 ${endSnap.wave}`);
    expect(modalHtml).toContain('meta-tag endless');
    expect(modalHtml).toContain(`无尽第 ${endSnap.wave} 波`);
  }, 25_000);

  it('M8-2a: enforces deterministic 5-wave Endless cycle affixes (dual from W41+), Wave 35 Boss Endless Pacts 3-choose-1, reroll, and bit-exact save/replay', () => {
    // 1) Deterministic 5-wave cycle affixes: empty before W31, 1 affix for W31..40, 2 distinct affixes for W41+, no consecutive primary repeat
    expect(getEndlessCycleAffixes(20261128, 30)).toEqual([]);
    const c1a = getEndlessCycleAffixes(20261128, 31);
    const c1b = getEndlessCycleAffixes(20261128, 35);
    const c2 = getEndlessCycleAffixes(20261128, 36);
    const c3 = getEndlessCycleAffixes(20261128, 41);
    const c4 = getEndlessCycleAffixes(20261128, 46);
    expect(c1a).toHaveLength(1);
    expect(c1b).toEqual(c1a);
    expect(c2).toHaveLength(1);
    expect(c2[0]).not.toBe(c1a[0]);
    expect(c3).toHaveLength(2);
    expect(c3[0]).not.toBe(c3[1]);
    expect(c3[0]).not.toBe(c2[0]);
    expect(c4).toHaveLength(2);
    expect(c4[0]).not.toBe(c4[1]);
    expect(c4[0]).not.toBe(c3[0]);
    for (const id of ALL_ENDLESS_AFFIX_IDS) {
      expect(ENDLESS_AFFIX_DEFS[id].shortTag.length).toBeGreaterThan(0);
    }
    for (const id of ALL_ENDLESS_PACT_IDS) {
      expect(ENDLESS_PACT_DEFS[id].headline.length).toBeGreaterThan(0);
    }
    // Non-finite wave guards & cycle range helpers + non-m1_full waveSet must NOT leak Endless previews
    expect(getEndlessCycleAffixes(20261128, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(getEndlessCycleAffixes(20261128, Number.NaN)).toEqual([]);
    expect(getEndlessCycleRange(31)).toEqual({ startWave: 31, endWave: 35 });
    expect(getEndlessCycleRange(41)).toEqual({ startWave: 41, endWave: 45 });
    expect(getEndlessCycleRange(Number.NaN)).toEqual({ startWave: 31, endWave: 35 });
    expect(getNextEndlessCyclePreview(20261128, Number.POSITIVE_INFINITY).startWave).toBe(31);
    const nonEndlessSim = new RunelineSim(20261128, { waveSet: 'm0', startWave: 5 });
    expect(nonEndlessSim.getSnapshot().nextEndlessAffixes).toEqual([]);

    const preview30 = getNextEndlessCyclePreview(20261128, 30);
    expect(preview30.startWave).toBe(31);
    expect(preview30.affixes).toEqual(c1a);

    // 2) Reach Wave 35 Endless Boss clear -> verify 3-choose-1 Endless Pact modal (kind === 'pact'), reroll, pick, and bit-exact save/replay!
    const fullSquad = [
      'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge',
      'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan',
      'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu',
      'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren',
      'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng',
      'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu',
      'shuangzhu', 'shuangzhu', 'shuangzhu',
      'xuanpan', 'xuanpan', 'xuanpan',
    ] as const;

    const sim = new RunelineSim(8201, {
      waveSet: 'm1_full',
      startWave: 30,
      enableRewards: true,
      starterHeroes: fullSquad,
      bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
      starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone', 'rune_scroll_reroll'],
    });
    const arch = BUILD_ARCHETYPES.frost_shatter;
    arrangeBoardPlacement(sim, arch, 'optimal');

    // Clear Wave 30
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let t = 0; t < TICK_RATE * 140 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      decideAndCastUlt(sim, 'smart_ult');
    }
    expect(sim.getSnapshot().phase).toBe('victory');
    expect(sim.getSnapshot().nextEndlessAffixes).toEqual(getEndlessCycleAffixes(8201, 31));

    // Enter Endless -> W31..35 (cycle 1 affix active)
    expect(sim.issueCommand({ type: 'enter_endless' })).toBe(true);
    const w31Snap = sim.getSnapshot();
    expect(w31Snap.wave).toBe(31);
    expect(w31Snap.endlessAffixes).toEqual(getEndlessCycleAffixes(8201, 31));
    expect(w31Snap.endlessAffixes).toHaveLength(1);
    expect(w31Snap.nextEndlessAffixes).toEqual(getEndlessCycleAffixes(8201, 36));

    // Clear W31..W35 (through Wave 35 Endless Boss)
    for (let w = 31; w <= 35; w++) {
      if (sim.getSnapshot().phase === 'reward') {
        expect(sim.issueCommand({ type: 'skip_reward' })).toBe(true);
      }
      expect(sim.getSnapshot().phase).toBe('prep');
      expect(sim.getSnapshot().wave).toBe(w);
      expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 160 && sim.getSnapshot().phase === 'wave'; t += 6) {
        sim.step(6);
        sim.drainEvents();
        decideAndCastUlt(sim, 'smart_ult');
      }
      expect(sim.getSnapshot().phase).not.toBe('defeat');
    }

    // Right after Wave 35 Boss clear -> wave is now 36, reward phase MUST offer 3 distinct Endless Pacts!
    const pactSnap = sim.getSnapshot();
    expect(pactSnap.wave).toBe(36);
    expect(pactSnap.phase).toBe('reward');
    expect(pactSnap.endlessAffixes).toEqual(getEndlessCycleAffixes(8201, 36));
    expect(pactSnap.rewardChoices).toHaveLength(3);
    expect(pactSnap.rewardChoices.every((c) => c.kind === 'pact' && Boolean(c.pactId))).toBe(true);
    const beforeIds = pactSnap.rewardChoices.map((c) => c.pactId);
    expect(new Set(beforeIds).size).toBe(3);

    // Reroll Endless Pacts -> rotates to include previously unoffered pacts and MUST mutate state hash (pactId hashed)!
    const hashBeforePactReroll = sim.getStateHash();
    expect(sim.issueCommand({ type: 'reroll_reward' })).toBe(true);
    const rerolledPactSnap = sim.getSnapshot();
    expect(sim.getStateHash()).not.toBe(hashBeforePactReroll);
    expect(rerolledPactSnap.rewardChoices).toHaveLength(3);
    expect(rerolledPactSnap.rewardChoices.every((c) => c.kind === 'pact')).toBe(true);
    const afterIds = rerolledPactSnap.rewardChoices.map((c) => c.pactId);
    expect(afterIds).not.toEqual(beforeIds);

    // Save mid-Endless Pact modal via ActiveRunSaveStore and restore bit-exact!
    const saveStore = new ActiveRunSaveStore(new MemoryStorage());
    const savedRec = saveStore.save({
      mode: 'standard',
      snapshot: rerolledPactSnap,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
    });
    expect(savedRec).not.toBeNull();
    const restored = saveStore.restore(savedRec!);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.sim.getStateHash()).toBe(sim.getStateHash());

    // Pick Endless Pact #0 on restored sim -> applied & recorded in endlessPacts + unified replay passes verifyReplay!
    const chosenPactId = rerolledPactSnap.rewardChoices[0]!.pactId!;
    expect(restored.sim.issueCommand({ type: 'pick_reward', choiceIndex: 0 })).toBe(true);
    const afterPick = restored.sim.getSnapshot();
    expect(afterPick.phase).toBe('prep');
    expect(afterPick.endlessPacts).toEqual([chosenPactId]);

    const verified = RunelineSim.verifyReplay(restored.sim.exportReplay(), restored.sim.getStateHash());
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.endlessMode).toBe(true);

    // 3) Verify concrete combat behavior of Endless cycle affixes by scanning deterministic seeds that land each affix on W31
    const findSeedForAffix = (target: (typeof ALL_ENDLESS_AFFIX_IDS)[number]): number => {
      for (let s = 1000; s < 2000; s++) {
        if (getEndlessCycleAffixes(s, 31)[0] === target) return s;
      }
      throw new Error(`No seed found for ${target}`);
    };

    const startWave31WithSeed = (seed: number) => {
      const s = new RunelineSim(seed, {
        waveSet: 'm1_full',
        startWave: 30,
        enableRewards: false,
        starterHeroes: fullSquad,
        bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
        starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone'],
      });
      arrangeBoardPlacement(s, arch, 'optimal');
      s.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 140 && s.getSnapshot().phase === 'wave'; t += 6) {
        s.step(6);
        s.drainEvents();
        decideAndCastUlt(s, 'smart_ult');
      }
      expect(s.getSnapshot().phase).toBe('victory');
      expect(s.issueCommand({ type: 'enter_endless' })).toBe(true);
      expect(s.issueCommand({ type: 'start_wave' })).toBe(true);
      return s;
    };

    // shield_tide grants +30% barrier shield even to ink_runner (which natively has 0 shield)
    const shieldSim = startWave31WithSeed(findSeedForAffix('shield_tide'));
    shieldSim.step(TICK_RATE * 2);
    const tideRunner = shieldSim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
    expect(tideRunner).toBeDefined();
    expect(tideRunner!.maxShield).toBe(Math.round(tideRunner!.maxHp * 0.3));

    // frost_heart boosts ink_runner ccResist to 0.35
    const frostSim = startWave31WithSeed(findSeedForAffix('frost_heart'));
    frostSim.step(TICK_RATE * 2);
    const heartRunner = frostSim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
    expect(heartRunner).toBeDefined();
    expect(heartRunner!.ccResist).toBeCloseTo(0.35, 4);

    // swift_ink speeds up ink_runner by 1.22x and cuts maxHp by 0.90x relative to frost_heart
    const swiftSim = startWave31WithSeed(findSeedForAffix('swift_ink'));
    swiftSim.step(TICK_RATE * 2);
    const swiftRunner = swiftSim.getSnapshot().enemies.find((e) => e.type === 'ink_runner');
    expect(swiftRunner).toBeDefined();
    expect(swiftRunner!.speed).toBeCloseTo(heartRunner!.speed * 1.22, 2);
    expect(swiftRunner!.maxHp).toBe(Math.round(heartRunner!.maxHp * 0.9));

    // shroud_mist spawns elite_warden with 3.5s veiled stealth
    const shroudSim = startWave31WithSeed(findSeedForAffix('shroud_mist'));
    shroudSim.step(1);
    const veiledWarden = shroudSim.getSnapshot().enemies.find((e) => e.type === 'elite_warden');
    expect(veiledWarden).toBeDefined();
    expect((veiledWarden!.veiledTimer ?? 0)).toBeGreaterThan(3.0);

    // spirit_surge increases wave spawn count by ~25% over baseline Wave 31 AND grants +3 energy on non-summon kill
    const surgeSim = startWave31WithSeed(findSeedForAffix('spirit_surge'));
    const baseW31Count = generateEndlessWave(31).groups.reduce((sum, g) => sum + g.count, 0);
    expect(surgeSim.getSnapshot().pendingSpawns + surgeSim.getSnapshot().enemies.length).toBeGreaterThan(baseW31Count);
    expect(surgeSim.getSnapshot().pendingSpawns + surgeSim.getSnapshot().enemies.length).toBeLessThanOrEqual(260);
    let sawSurgeEnergyJump = false;
    for (let t = 0; t < TICK_RATE * 20 && !sawSurgeEnergyJump; t++) {
      const beforeEnergies = surgeSim.getSnapshot().slots.map((h) => h?.energy ?? 0);
      surgeSim.step(1);
      const evs = surgeSim.drainEvents();
      const nonSummonKill = evs.some((e) => e.type === 'enemy_killed');
      if (nonSummonKill) {
        const afterEnergies = surgeSim.getSnapshot().slots.map((h) => h?.energy ?? 0);
        if (afterEnergies.some((en, idx) => en - beforeEnergies[idx]! >= 2.8)) {
          sawSurgeEnergyJump = true;
        }
      }
    }
    expect(sawSurgeEnergyJump).toBe(true);

    // shield_tide on Ascension 3 (abyss_seal) must NOT mark regular ink_runner as hasDeathward
    const abyssShieldSim = new RunelineSim(findSeedForAffix('shield_tide'), {
      waveSet: 'm1_full',
      difficulty: 'abyss_seal',
      startWave: 30,
      enableRewards: false,
      starterHeroes: fullSquad,
      bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
      starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone'],
    });
    arrangeBoardPlacement(abyssShieldSim, arch, 'optimal');
    abyssShieldSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 140 && abyssShieldSim.getSnapshot().phase === 'wave'; t += 6) {
      abyssShieldSim.step(6);
      abyssShieldSim.drainEvents();
      decideAndCastUlt(abyssShieldSim, 'smart_ult');
    }
    expect(abyssShieldSim.getSnapshot().phase).toBe('victory');
    expect(abyssShieldSim.issueCommand({ type: 'enter_endless' })).toBe(true);
    expect(abyssShieldSim.issueCommand({ type: 'start_wave' })).toBe(true);
    abyssShieldSim.step(TICK_RATE * 2);
    const abyssEnemies = abyssShieldSim.getSnapshot().enemies;
    const abyssRunner = abyssEnemies.find((e) => e.type === 'ink_runner');
    const abyssElite = abyssEnemies.find((e) => e.type === 'elite_warden');
    expect(abyssRunner).toBeDefined();
    expect(abyssRunner!.maxShield).toBeGreaterThan(0);
    expect(abyssRunner!.hasDeathward).toBe(false);
    expect(abyssElite).toBeDefined();
    expect(abyssElite!.hasDeathward).toBe(true);
  }, 45_000);

  it('M8-2a: verifies lotus_symbiosis 6s pulse and concrete combat effects + fallbacks of all 5 Endless Pacts', () => {
    const findSeedForAffix = (target: (typeof ALL_ENDLESS_AFFIX_IDS)[number]): number => {
      for (let s = 1000; s < 2000; s++) {
        if (getEndlessCycleAffixes(s, 31)[0] === target) return s;
      }
      throw new Error(`No seed found for ${target}`);
    };

    const fullSquad = [
      'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge',
      'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan',
      'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu',
      'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren',
      'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng',
      'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu',
    ] as const;
    const arch = BUILD_ARCHETYPES.frost_shatter;

    // 1) lotus_symbiosis heals damaged Boss (+2%) & escorts (+5%) at the 6s pulse on Wave 35 (Boss alive),
    //    and does NOT heal on Wave 31 (no lotus_mender / no Boss alive).
    const lotusSeed = findSeedForAffix('lotus_symbiosis');
    const lotusSim = new RunelineSim(lotusSeed, {
      waveSet: 'm1_full',
      startWave: 30,
      enableRewards: false,
      starterHeroes: fullSquad,
      bonusTagCounts: { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
      starterRunes: ['rune_wave_charge', 'rune_perfect_echo', 'rune_pierce_stone'],
    });
    arrangeBoardPlacement(lotusSim, arch, 'optimal');
    // Clear Wave 30 -> enter Endless
    lotusSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 140 && lotusSim.getSnapshot().phase === 'wave'; t += 6) {
      lotusSim.step(6);
      lotusSim.drainEvents();
      decideAndCastUlt(lotusSim, 'smart_ult');
    }
    expect(lotusSim.issueCommand({ type: 'enter_endless' })).toBe(true);

    // Wave 31..34: clear through to Wave 35 (Boss wave, still inside cycle 1 lotus_symbiosis!)
    for (let w = 31; w <= 34; w++) {
      expect(lotusSim.issueCommand({ type: 'start_wave' })).toBe(true);
      if (w === 31) {
        // Check Wave 31 at t=6.0s has NO lotus_mender/Boss -> no hp increase across the 6s boundary!
        lotusSim.step(TICK_RATE * 6 - 1);
        const beforeHp = new Map(lotusSim.getSnapshot().enemies.map((e) => [e.id, e.hp]));
        lotusSim.step(2);
        const afterSnap = lotusSim.getSnapshot();
        const hadAnchor = afterSnap.enemies.some((e) => e.isBoss || e.type === 'lotus_mender');
        expect(hadAnchor).toBe(false);
        for (const e of afterSnap.enemies) {
          const prev = beforeHp.get(e.id);
          if (prev !== undefined) expect(e.hp).toBeLessThanOrEqual(prev);
        }
      }
      for (let t = 0; t < TICK_RATE * 160 && lotusSim.getSnapshot().phase === 'wave'; t += 6) {
        lotusSim.step(6);
        lotusSim.drainEvents();
        decideAndCastUlt(lotusSim, 'smart_ult');
      }
    }
    // Wave 35: Boss spawns at t=2.5s; verify at least one 6s pulse heals damaged enemies (+5% / Boss +2%)
    expect(lotusSim.getSnapshot().wave).toBe(35);
    expect(lotusSim.getSnapshot().endlessAffixes).toContain('lotus_symbiosis');
    expect(lotusSim.issueCommand({ type: 'start_wave' })).toBe(true);
    let healedRegular = false;
    let healedBoss = false;
    for (let pulse = 1; pulse <= 3 && lotusSim.getSnapshot().phase === 'wave'; pulse++) {
      lotusSim.step(TICK_RATE * 6 - 1);
      const beforePulse = new Map(
        lotusSim.getSnapshot().enemies.map((e) => [e.id, { hp: e.hp, maxHp: e.maxHp, isBoss: e.isBoss }]),
      );
      lotusSim.step(1);
      for (const e of lotusSim.getSnapshot().enemies) {
        const prev = beforePulse.get(e.id);
        if (prev && prev.hp < prev.maxHp && e.hp > prev.hp) {
          if (prev.isBoss) healedBoss = true;
          else healedRegular = true;
        }
      }
      if (healedRegular || healedBoss) break;
    }
    expect(healedRegular || healedBoss).toBe(true);

    // 2) Reach Wave 36 Pact modal helper to test ALL 5 Endless Pacts + maxed-out fallbacks!
    const reachWave36AndPickPact = (
      targetPact: (typeof ALL_ENDLESS_PACT_IDS)[number],
      opts?: {
        starterHeroes?: readonly (typeof fullSquad)[number][];
        bonusTagCounts?: Partial<Record<'焰' | '霜' | '锋' | '盾' | '星' | '影', number>>;
        extraRunes?: readonly ('rune_spring_surge' | 'rune_tri_terrain')[];
        onPrepBeforeWave30?: (sim: RunelineSim) => void;
      },
    ) => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const s = new RunelineSim(8201 + attempt, {
          waveSet: 'm1_full',
          startWave: 30,
          enableRewards: true,
          starterHeroes: opts?.starterHeroes ?? fullSquad,
          bonusTagCounts: opts?.bonusTagCounts ?? { 锋: 4, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
          starterRunes: [
            'rune_wave_charge',
            'rune_perfect_echo',
            'rune_pierce_stone',
            'rune_scroll_reroll',
            ...(opts?.extraRunes ?? []),
          ],
        });
        arrangeBoardPlacement(s, arch, 'optimal');
        opts?.onPrepBeforeWave30?.(s);
        s.issueCommand({ type: 'start_wave' });
        for (let t = 0; t < TICK_RATE * 140 && s.getSnapshot().phase === 'wave'; t += 6) {
          s.step(6);
          s.drainEvents();
          decideAndCastUlt(s, 'smart_ult');
        }
        expect(s.issueCommand({ type: 'enter_endless' })).toBe(true);
        for (let w = 31; w <= 35; w++) {
          if (s.getSnapshot().phase === 'reward') s.issueCommand({ type: 'skip_reward' });
          s.issueCommand({ type: 'start_wave' });
          for (let t = 0; t < TICK_RATE * 160 && s.getSnapshot().phase === 'wave'; t += 6) {
            s.step(6);
            s.drainEvents();
            decideAndCastUlt(s, 'smart_ult');
          }
        }
        // Locate targetPact (rerolling within available rerolls across 8 pacts; retry deterministic seed if needed)
        let idx = s.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
        while (idx < 0 && s.getSnapshot().rerolls > 0) {
          expect(s.issueCommand({ type: 'reroll_reward' })).toBe(true);
          idx = s.getSnapshot().rewardChoices.findIndex((c) => c.pactId === targetPact);
        }
        if (idx >= 0) {
          return { sim: s, choiceIndex: idx };
        }
      }
      expect.unreachable(`Failed to roll ${targetPact} within 5 deterministic seeds`);
    };

    // 2a) pact_star_ascend maxed-out fallback (+22% global damage & +6% enemy speed) vs skip_reward control
    const starMax = reachWave36AndPickPact('pact_star_ascend');
    expect(starMax.sim.getSnapshot().rewardChoices[starMax.choiceIndex]!.headline).toContain('+22%');
    expect(starMax.sim.issueCommand({ type: 'pick_reward', choiceIndex: starMax.choiceIndex })).toBe(true);
    expect(starMax.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    starMax.sim.step(TICK_RATE * 2);
    const starControl = reachWave36AndPickPact('pact_star_ascend');
    expect(starControl.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
    expect(starControl.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    starControl.sim.step(TICK_RATE * 2);
    const fastW36 = starMax.sim.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    const ctrlW36 = starControl.sim.getSnapshot().enemies.find((e) => e.type === 'ink_runner')!;
    expect(fastW36.speed).toBeCloseTo(ctrlW36.speed * 1.06, 2);

    // 2b) pact_star_ascend cascading 1★ -> 2★ -> 3★ merge via resolveStarMerges!
    // 7 copies of jinge produce 2★ on board + 2★ on bench + 1★ on bench; swapping the 1★ jinge onto the board
    // leaves 1★ on board + two 2★ on bench, so pact_star_ascend MUST cascade 1★ -> 2★ -> 3★!
    const cascadeSquad = [
      'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan', 'linyan',
      'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu', 'chizhu',
      'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren', 'xingren',
      'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng', 'hanfeng',
      'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu', 'moyu',
      'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge', 'jinge',
    ] as const;
    const starCascade = reachWave36AndPickPact('pact_star_ascend', {
      starterHeroes: cascadeSquad,
      onPrepBeforeWave30: (s) => {
        const snap = s.getSnapshot();
        for (let sl = 0; sl < snap.slots.length; sl++) {
          const h = snap.slots[sl];
          if (h?.id === 'jinge' && h.star === 2) {
            expect(s.issueCommand({ type: 'move_to_bench', slotIndex: sl })).toBe(true);
          }
        }
        const afterSnap = s.getSnapshot();
        if (!afterSnap.slots.some((h) => h?.id === 'jinge' && h.star === 1)) {
          const bench1Idx = afterSnap.bench.findIndex((b) => b.id === 'jinge' && b.star === 1);
          const emptySlot = afterSnap.slots.findIndex((h) => h === null);
          expect(bench1Idx).toBeGreaterThanOrEqual(0);
          expect(emptySlot).toBeGreaterThanOrEqual(0);
          expect(s.issueCommand({ type: 'deploy_bench', benchIndex: bench1Idx, slotIndex: emptySlot })).toBe(true);
        }
        const finalPrep = s.getSnapshot();
        expect(finalPrep.slots.filter((h) => h?.id === 'jinge' && h.star === 1)).toHaveLength(1);
        expect(finalPrep.bench.filter((b) => b.id === 'jinge' && b.star === 2)).toHaveLength(2);
      },
    });
    const cascadeChoice = starCascade.sim.getSnapshot().rewardChoices[starCascade.choiceIndex]!;
    expect(cascadeChoice.willStarUp).toBe(3);
    expect(cascadeChoice.headline).toContain('3★');
    expect(starCascade.sim.issueCommand({ type: 'pick_reward', choiceIndex: starCascade.choiceIndex })).toBe(true);
    const postCascadeJinge = [
      ...starCascade.sim.getSnapshot().heroes,
      ...starCascade.sim.getSnapshot().bench,
    ].filter((h) => h.id === 'jinge');
    expect(postCascadeJinge).toHaveLength(1);
    expect(postCascadeJinge[0]!.star).toBe(3);

    // 2c) pact_tag_imprint normal (+1 closest tag -> activates tier 6) AND all-6-maxed fallback (+15% global damage, non-no-op!)
    const tagNormal = reachWave36AndPickPact('pact_tag_imprint', {
      bonusTagCounts: { 锋: 3, 霜: 4, 焰: 4, 盾: 4, 星: 4, 影: 4 },
    });
    const tagChoice = tagNormal.sim.getSnapshot().rewardChoices[tagNormal.choiceIndex]!;
    expect(tagChoice.synergyDeltas.length).toBe(1);
    const imprintedTag = tagChoice.synergyDeltas[0]!.tag;
    const beforeTagCount = tagNormal.sim.getSnapshot().synergies.find((sy) => sy.tag === imprintedTag)!.count;
    expect(tagNormal.sim.issueCommand({ type: 'pick_reward', choiceIndex: tagNormal.choiceIndex })).toBe(true);
    const afterTagCount = tagNormal.sim.getSnapshot().synergies.find((sy) => sy.tag === imprintedTag)!.count;
    expect(afterTagCount).toBe(beforeTagCount + 1);

    const tagMaxed = reachWave36AndPickPact('pact_tag_imprint', {
      bonusTagCounts: { 锋: 6, 霜: 6, 焰: 6, 盾: 6, 星: 6, 影: 6 },
    });
    const maxedTagChoice = tagMaxed.sim.getSnapshot().rewardChoices[tagMaxed.choiceIndex]!;
    expect(maxedTagChoice.headline).toContain('+15%');
    expect(maxedTagChoice.synergyDeltas).toEqual([]);
    const maxedTagCtrl = reachWave36AndPickPact('pact_tag_imprint', {
      bonusTagCounts: { 锋: 6, 霜: 6, 焰: 6, 盾: 6, 星: 6, 影: 6 },
    });
    expect(tagMaxed.sim.issueCommand({ type: 'pick_reward', choiceIndex: tagMaxed.choiceIndex })).toBe(true);
    expect(maxedTagCtrl.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
    expect(tagMaxed.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(maxedTagCtrl.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    const dmgBeforeMax = tagMaxed.sim.getSnapshot().stats.totalDamage;
    const dmgBeforeCtrl = maxedTagCtrl.sim.getSnapshot().stats.totalDamage;
    tagMaxed.sim.step(TICK_RATE * 3);
    maxedTagCtrl.sim.step(TICK_RATE * 3);
    expect(tagMaxed.sim.getSnapshot().stats.totalDamage - dmgBeforeMax).toBeGreaterThan(
      (maxedTagCtrl.sim.getSnapshot().stats.totalDamage - dmgBeforeCtrl) * 1.1,
    );

    // 2d) pact_gate_fortify (+2 wave-start shield, +4 cap) & pact_spirit_reforge (+3 rerolls, +15% energy rate)
    const gatePact = reachWave36AndPickPact('pact_gate_fortify');
    expect(gatePact.sim.issueCommand({ type: 'pick_reward', choiceIndex: gatePact.choiceIndex })).toBe(true);
    expect(gatePact.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    const gateCtrl = reachWave36AndPickPact('pact_gate_fortify');
    expect(gateCtrl.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
    expect(gateCtrl.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    expect(gatePact.sim.getSnapshot().gateShield).toBe(gateCtrl.sim.getSnapshot().gateShield + 2);

    const spiritPact = reachWave36AndPickPact('pact_spirit_reforge');
    const rerollsBefore = spiritPact.sim.getSnapshot().rerolls;
    expect(spiritPact.sim.issueCommand({ type: 'pick_reward', choiceIndex: spiritPact.choiceIndex })).toBe(true);
    expect(spiritPact.sim.getSnapshot().rerolls).toBe(rerollsBefore + 3);
    expect(spiritPact.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    const spiritCtrl = reachWave36AndPickPact('pact_spirit_reforge');
    expect(spiritCtrl.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
    expect(spiritCtrl.sim.issueCommand({ type: 'start_wave' })).toBe(true);
    spiritPact.sim.step(TICK_RATE * 2);
    spiritCtrl.sim.step(TICK_RATE * 2);
    const spiritEnergySum = spiritPact.sim.getSnapshot().heroes.reduce((s, h) => s + h.energy, 0);
    const ctrlEnergySum = spiritCtrl.sim.getSnapshot().heroes.reduce((s, h) => s + h.energy, 0);
    expect(spiritEnergySum).toBeGreaterThan(ctrlEnergySum);

    // 2e) pact_overdrive_ult (+35% perfect ult damage & 2.2x shatter, x0.75 early ult)
    const measureOverdriveGrade = (wantedGrade: 'early' | 'perfect') => {
      const overPact = reachWave36AndPickPact('pact_overdrive_ult', {
        extraRunes: ['rune_spring_surge', 'rune_tri_terrain'],
      });
      const overCtrl = reachWave36AndPickPact('pact_overdrive_ult', {
        extraRunes: ['rune_spring_surge', 'rune_tri_terrain'],
      });
      expect(overPact.sim.issueCommand({ type: 'pick_reward', choiceIndex: overPact.choiceIndex })).toBe(true);
      expect(overCtrl.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
      expect(overPact.sim.issueCommand({ type: 'start_wave' })).toBe(true);
      expect(overCtrl.sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 60 && overPact.sim.getSnapshot().phase === 'wave'; t++) {
        overPact.sim.step(1);
        overCtrl.sim.step(1);
        overPact.sim.drainEvents();
        overCtrl.sim.drainEvents();
        const sPact = overPact.sim.getSnapshot();
        for (let slot = 0; slot < sPact.slots.length; slot++) {
          const h = sPact.slots[slot];
          if (!h || h.energy < h.maxEnergy || h.id === 'chizhu') continue;
          const preview = overPact.sim.previewUlt(slot);
          if (!preview || preview.grade !== wantedGrade) continue;
          const bP = overPact.sim.getSnapshot().stats.totalDamage;
          const bC = overCtrl.sim.getSnapshot().stats.totalDamage;
          expect(overPact.sim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          expect(overCtrl.sim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          const dP = overPact.sim.getSnapshot().stats.totalDamage - bP;
          const dC = overCtrl.sim.getSnapshot().stats.totalDamage - bC;
          return { sim: overPact.sim, dP, dC };
        }
      }
      return null;
    };
    const perfectRes = measureOverdriveGrade('perfect');
    expect(perfectRes).not.toBeNull();
    expect(perfectRes!.dC).toBeGreaterThan(0);
    expect(perfectRes!.dP).toBeGreaterThan(perfectRes!.dC * 1.15);

    // Measure 'early' penalty (x0.75) on Wave 40 (sparse elite_warden opener guarantees <=4 hits & low dangerRatio -> 'early')
    const measureW40Early = (pickOverdrive: boolean) => {
      const ctx = reachWave36AndPickPact('pact_overdrive_ult', {
        extraRunes: ['rune_spring_surge', 'rune_tri_terrain'],
      });
      if (pickOverdrive) {
        expect(ctx.sim.issueCommand({ type: 'pick_reward', choiceIndex: ctx.choiceIndex })).toBe(true);
      } else {
        expect(ctx.sim.issueCommand({ type: 'skip_reward' })).toBe(true);
      }
      for (let w = 36; w <= 39; w++) {
        if (ctx.sim.getSnapshot().phase === 'reward') ctx.sim.issueCommand({ type: 'skip_reward' });
        expect(ctx.sim.issueCommand({ type: 'start_wave' })).toBe(true);
        for (let t = 0; t < TICK_RATE * 160 && ctx.sim.getSnapshot().phase === 'wave'; t += 6) {
          ctx.sim.step(6);
          ctx.sim.drainEvents();
          if (w < 39 || ctx.sim.getSnapshot().enemies.length > 3) {
            decideAndCastUlt(ctx.sim, 'smart_ult');
          }
        }
      }
      if (ctx.sim.getSnapshot().phase === 'reward') ctx.sim.issueCommand({ type: 'skip_reward' });
      expect(ctx.sim.getSnapshot().wave).toBe(40);
      expect(ctx.sim.issueCommand({ type: 'start_wave' })).toBe(true);
      for (let t = 0; t < TICK_RATE * 15 && ctx.sim.getSnapshot().phase === 'wave'; t++) {
        ctx.sim.step(1);
        ctx.sim.drainEvents();
        const snap = ctx.sim.getSnapshot();
        for (let slot = 0; slot < snap.slots.length; slot++) {
          const h = snap.slots[slot];
          if (!h || h.id !== 'jinge' || h.energy < h.maxEnergy) continue;
          const preview = ctx.sim.previewUlt(slot);
          if (!preview || preview.grade !== 'early' || preview.hitCount <= 0) continue;
          const before = snap.stats.totalDamage;
          expect(ctx.sim.issueCommand({ type: 'cast_ult', slotIndex: slot })).toBe(true);
          const dealt = ctx.sim.getSnapshot().stats.totalDamage - before;
          return dealt / preview.hitCount;
        }
      }
      return null;
    };
    const earlyPerHitPact = measureW40Early(true);
    const earlyPerHitCtrl = measureW40Early(false);
    expect(earlyPerHitPact).not.toBeNull();
    expect(earlyPerHitCtrl).not.toBeNull();
    expect(earlyPerHitPact!).toBeLessThan(earlyPerHitCtrl! * 0.85);

    const overVerified = RunelineSim.verifyReplay(perfectRes!.sim.exportReplay(), perfectRes!.sim.getStateHash());
    expect(overVerified.ok).toBe(true);
    expect(overVerified.hashMatched).toBe(true);
  }, 60_000);

  it('M8-2b: persists bestEndlessByDifficulty (with legacy backfill), renders per-tier Endless badges, and scores Endless Pacts in bots', () => {
    const storage = new MemoryStorage();
    // Legacy v1 save without bestEndlessByDifficulty -> backfills normal tier from bestEndlessWave
    storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        totalRuns: 2,
        victories: 1,
        bestWave: 30,
        bestEndlessWave: 34,
        bestVictoryHp: 18,
        totalKills: 500,
        totalPerfectUlts: 30,
        inkShards: 120,
        unlockAllOverride: false,
        unlockedMilestones: ['first_victory'],
        clearedDifficulties: ['qingya_trail:normal'],
        recentRuns: [],
        dailyRecords: {},
      }),
    );
    const store = new MetaProgressStore(storage);
    expect(store.getData().bestEndlessWave).toBe(34);
    expect(store.getData().bestEndlessByDifficulty.normal).toBe(34);

    // Record a Tier-2 (ink_tribulation) Endless run reaching Wave 37 -> tracks per-tier cleanly!
    const tier2Sim = new RunelineSim(8209, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      starterHeroes: ['jinge', 'linyan'],
    });
    const fakeW37Snap = {
      ...tier2Sim.getSnapshot(),
      phase: 'defeat' as const,
      endlessMode: true,
      wave: 37,
    };
    const outcome = store.recordCompletedRun({
      mode: 'standard',
      snapshot: fakeW37Snap,
      stateHash: tier2Sim.getStateHash(),
      replay: tier2Sim.exportReplay(),
      nowMs: 1_760_000_000_000,
    });
    expect(outcome.isNewBestEndlessWave).toBe(true);

    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getData().bestEndlessWave).toBe(37);
    expect(reloaded.getData().bestEndlessByDifficulty.normal).toBe(34);
    expect(reloaded.getData().bestEndlessByDifficulty.ink_tribulation).toBe(37);

    const modalHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-11-30',
      dailySeed: getDailyChallengeSeed('2026-11-30'),
      metaData: reloaded.getData(),
      unlockedHeroCount: reloaded.getUnlockedHeroes().length,
      unlockedRuneCount: reloaded.getUnlockedRunes().length,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(modalHtml).toContain('无尽W34');
    expect(modalHtml).toContain('无尽W37');

    // Headless bot scoreRewardChoice returns meaningful positive scores for all 5 Endless Pacts
    const botSnap = tier2Sim.getSnapshot();
    for (const pactId of ALL_ENDLESS_PACT_IDS) {
      const s = scoreRewardChoice(
        {
          index: 0,
          kind: 'pact',
          pactId,
          title: ENDLESS_PACT_DEFS[pactId].name,
          badge: '无尽奇策',
          color: ENDLESS_PACT_DEFS[pactId].color,
          headline: ENDLESS_PACT_DEFS[pactId].headline,
          subline: ENDLESS_PACT_DEFS[pactId].subline,
          willStarUp: pactId === 'pact_star_ascend' ? 3 : null,
          synergyDeltas: [],
        },
        BUILD_ARCHETYPES.frost_shatter,
        botSnap,
      );
      expect(s).toBeGreaterThan(20);
    }
  });
});
