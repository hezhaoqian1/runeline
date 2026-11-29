import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  getWaveDef,
} from '../../src/sim';
import {
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  performDraft,
  performRewardPick,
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
});
