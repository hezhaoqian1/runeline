import { describe, expect, it } from 'vitest';
import {
  ALL_ENEMY_IDS,
  BOSS_ENEMY_IDS,
  M1_FULL_WAVES,
  REGULAR_ENEMY_IDS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  generateEndlessWave,
  type SimEvent,
} from '../../src/sim';
import {
  ENEMY_CODEX_META,
  MetaProgressStore,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getEnemyCodexEntries,
} from '../../src/meta/storage';
import { enemyTextureKey } from '../../src/render/textures';
import { buildPrepWaveIntel } from '../../src/ui/tacticalFeedback';
import { computeRewardImpact, formatRewardContextPills } from '../../src/ui/rewardPreview';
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

describe('Block 5: 2 New Mountain-Spirit Enemies (banner_spirit & horn_charger, 10 -> 12 regular / 16 -> 18 total)', () => {
  it('appends banner_spirit & horn_charger at indices 16..17, keeps W1-11 & Boss waves untouched, and wires Endless + texture keys', () => {
    expect(ALL_ENEMY_IDS[16]).toBe('banner_spirit');
    expect(ALL_ENEMY_IDS[17]).toBe('horn_charger');
    expect(REGULAR_ENEMY_IDS).toHaveLength(12);
    expect(BOSS_ENEMY_IDS).toHaveLength(6);
    expect(ALL_ENEMY_IDS).toHaveLength(18);
    expect(enemyTextureKey('banner_spirit')).toBe('enemy_banner_spirit');
    expect(enemyTextureKey('horn_charger')).toBe('enemy_horn_charger');

    // Waves 1..11 and Boss waves 5/10/15/20/25/30 remain 100% free of the new spirits
    for (const w of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 20, 25, 30]) {
      const ids = M1_FULL_WAVES[w - 1]!.groups.map((g) => g.enemyId);
      expect(ids).not.toContain('banner_spirit');
      expect(ids).not.toContain('horn_charger');
    }

    // Exact debut waves: W12 horn_charger, W14 banner_spirit
    expect(M1_FULL_WAVES[11]!.groups.some((g) => g.enemyId === 'horn_charger')).toBe(true);
    expect(M1_FULL_WAVES[13]!.groups.some((g) => g.enemyId === 'banner_spirit')).toBe(true);

    // Endless waves include both spirits while keeping Wave 31 free of lotus_mender
    const w31Ids = generateEndlessWave(31).groups.map((g) => g.enemyId);
    expect(w31Ids).not.toContain('lotus_mender');
    expect(w31Ids).toContain('horn_charger');
    expect(generateEndlessWave(32).groups.some((g) => g.enemyId === 'banner_spirit')).toBe(true);
  });

  it('executes banner_spirit (墨幡魅) periodic 14% barrier shield + 1.4s haste pulse (never self/banner/boss, paused while frozen) with bit-exact replay', () => {
    const sim = new RunelineSim(150001, {
      waveSet: 'm1_full',
      startWave: 14, // W14 spawns stone_brute, ink_runner, ward_turtle, banner_spirit, gale_moth
      enableDraft: false,
      starterHeroes: ['chizhu'],
    });
    // Park chizhu on rear highland (slot 6) so entrance spirits march unharmed through banner pulses
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    sim.issueCommand({ type: 'start_wave' });

    let sawBuffedNonShieldAlly = false;
    let sawBannerSelfShield = false;
    let maxAllyShieldRatio = 0;

    for (let t = 0; t < TICK_RATE * 20; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      for (const e of snap.enemies) {
        if (e.type === 'banner_spirit' && e.shield > 0) {
          sawBannerSelfShield = true;
        }
        // stone_brute / ink_runner / gale_moth spawn with 0 shield -> shield > 0 proves banner_spirit pulsed!
        if (
          (e.type === 'stone_brute' || e.type === 'ink_runner' || e.type === 'gale_moth') &&
          e.shield > 0
        ) {
          const ratio = e.shield / e.maxHp;
          maxAllyShieldRatio = Math.max(maxAllyShieldRatio, ratio);
          if (e.hasteTimer > 0) {
            sawBuffedNonShieldAlly = true;
          }
        }
      }
    }

    expect(sawBannerSelfShield).toBe(false);
    expect(sawBuffedNonShieldAlly).toBe(true);
    // Shield cap strictly <= 30% maxHp (+ tiny rounding margin); single/double pulse >= 14%
    expect(maxAllyShieldRatio).toBeGreaterThanOrEqual(0.13);
    expect(maxAllyShieldRatio).toBeLessThanOrEqual(0.31);

    // Verify freezing banner_spirit pauses its bannerTimer (next shield gain after freeze is delayed!)
    const findBannerFreezeWindow = () => {
      const makeSim = () => {
        const s = new RunelineSim(150005, {
          waveSet: 'm1_full',
          startWave: 14,
          enableDraft: false,
          // 2★ chizhu + 2★ yingfeng clear fast front runners so the wave survives until all banner_spirits enter bingzhang's 189px freeze ult
          starterHeroes: ['chizhu', 'chizhu', 'chizhu', 'yingfeng', 'yingfeng', 'yingfeng', 'bingzhang'],
          starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_wide_seal'],
          weeklyMutators: ['mut_turbo_energy'],
        });
        const bzSlot = s.getSnapshot().heroes.find((h) => h.id === 'bingzhang')!.slotIndex;
        s.issueCommand({ type: 'swap_slot', fromSlot: bzSlot, toSlot: 6 }); // rear highland: hold basic fire
        s.issueCommand({ type: 'start_wave' });
        return s;
      };

      const simUnfrozen = makeSim();
      const simFrozen = makeSim();
      let freezeCastTick = -1;
      let unfrozenPulseTick = -1;
      let frozenPulseTick = -1;
      let prevUnfrozenShields = new Map<number, number>();
      let prevFrozenShields = new Map<number, number>();

      const isBannerTarget = (type: string) =>
        type === 'stone_brute' || type === 'ink_runner' || type === 'gale_moth';

      for (let t = 0; t < TICK_RATE * 30; t++) {
        if (freezeCastTick < 0) {
          const snapF = simFrozen.getSnapshot();
          const bz = snapF.slots[6];
          const p = bz && bz.energy >= bz.maxEnergy ? simFrozen.previewUlt(6) : null;
          // Cast once ALL alive banner_spirits are inside bingzhang's freeze radius so no unfrozen banner can mask the pause!
          const banners = snapF.enemies.filter((e) => e.type === 'banner_spirit');
          const allBannersInUlt =
            p !== null &&
            banners.length >= 2 &&
            banners.every((e) => Math.hypot(e.x - p.x, e.y - p.y) <= p.radius);
          if (allBannersInUlt) {
            expect(simFrozen.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
            const postF = simFrozen.getSnapshot();
            expect(postF.enemies.filter((e) => e.type === 'banner_spirit').every((e) => e.freezeTimer > 0.5)).toBe(
              true,
            );
            freezeCastTick = t;
            prevUnfrozenShields = new Map(simUnfrozen.getSnapshot().enemies.map((e) => [e.id, e.shield]));
            prevFrozenShields = new Map(postF.enemies.map((e) => [e.id, e.shield]));
          }
        }

        simUnfrozen.step(1);
        simFrozen.step(1);
        simUnfrozen.drainEvents();
        simFrozen.drainEvents();

        if (freezeCastTick >= 0) {
          const curU = simUnfrozen.getSnapshot().enemies;
          if (unfrozenPulseTick < 0) {
            if (curU.some((e) => isBannerTarget(e.type) && e.shield > (prevUnfrozenShields.get(e.id) ?? 0))) {
              unfrozenPulseTick = t;
            }
          }
          prevUnfrozenShields = new Map(curU.map((e) => [e.id, e.shield]));

          const curF = simFrozen.getSnapshot().enemies;
          if (frozenPulseTick < 0) {
            if (curF.some((e) => isBannerTarget(e.type) && e.shield > (prevFrozenShields.get(e.id) ?? 0))) {
              frozenPulseTick = t;
            }
          }
          prevFrozenShields = new Map(curF.map((e) => [e.id, e.shield]));

          if (unfrozenPulseTick >= 0 && frozenPulseTick >= 0) break;
        }
      }
      return { freezeCastTick, unfrozenPulseTick, frozenPulseTick };
    };
    const freezeRes = findBannerFreezeWindow();
    expect(freezeRes.freezeCastTick).toBeGreaterThan(0);
    expect(freezeRes.unfrozenPulseTick).toBeGreaterThan(freezeRes.freezeCastTick);
    expect(freezeRes.frozenPulseTick).toBeGreaterThan(freezeRes.unfrozenPulseTick + 30);

    const hash = sim.getStateHash();
    const ver = RunelineSim.verifyReplay(sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('executes horn_charger (冲阵角魅) periodic charge sprint and shatters active charge into 2.5s 25% vuln on knockback or freeze (0 vuln if not charging)', () => {
    // 1) Knockback via luodun ult (NO native vuln!) or freeze via shuangzhu ult (zoneVuln = 0!)
    //    shatters an ACTIVE charge -> hasteTimer=0 & vulnRatio=0.25; idle knockback -> 0 vuln!
    const testChargeBreak = (heroId: 'luodun' | 'shuangzhu', breakWhileCharging: boolean) => {
      const sim = new RunelineSim(150002, {
        waveSet: 'm1_full',
        startWave: 12, // W12 spawns stone_brute, ink_runner, mist_shade, horn_charger (startTime=8.5s)
        enableDraft: false,
        // 2★ chizhu (slot 0) + 2★ yingfeng (slot 1) clear fast ink_runners & stealth mist_shades cleanly
        starterHeroes: ['chizhu', 'chizhu', 'chizhu', 'yingfeng', 'yingfeng', 'yingfeng', heroId],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_wide_seal'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      // Move heroId from slot 2 to rear highland slot 6 so it doesn't waste basic/kill early
      const startSlot = sim.getSnapshot().heroes.find((h) => h.id === heroId)!.slotIndex;
      sim.issueCommand({ type: 'swap_slot', fromSlot: startSlot, toSlot: 6 });
      const casterSlot = 6;
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 40; t++) {
        sim.step(1);
        sim.drainEvents();
        const pre = sim.getSnapshot();
        if (pre.phase !== 'wave') break;
        const caster = pre.slots[casterSlot];
        if (!caster || caster.energy < caster.maxEnergy) continue;
        const p = sim.previewUlt(casterSlot);
        if (!p) continue;
        const targetCharger = pre.enemies.find(
          (e) =>
            e.type === 'horn_charger' &&
            e.hp > 250 &&
            (breakWhileCharging ? e.hasteTimer > 0.5 : e.hasteTimer === 0) &&
            Math.hypot(e.x - p.x, e.y - p.y) <= p.radius,
        );
        if (!targetCharger) continue;

        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: casterSlot })).toBe(true);
        const post = sim.getSnapshot().enemies.find((e) => e.id === targetCharger.id);
        if (post) {
          return {
            sim,
            hasteBefore: targetCharger.hasteTimer,
            hasteAfter: post.hasteTimer,
            vulnAfter: post.vulnRatio,
            vulnTimerAfter: post.vulnTimer,
          };
        }
      }
      return null;
    };

    const kbActive = testChargeBreak('luodun', true)!;
    expect(kbActive).not.toBeNull();
    expect(kbActive.hasteBefore).toBeGreaterThan(0.5);
    expect(kbActive.hasteAfter).toBe(0);
    expect(kbActive.vulnAfter).toBeCloseTo(0.25, 2);
    expect(kbActive.vulnTimerAfter).toBeGreaterThan(2.0);

    // Freeze via shuangzhu ult (zoneVuln = 0!) ALSO shatters active charge -> hasteTimer=0 & vulnRatio=0.25
    const freezeActive = testChargeBreak('shuangzhu', true)!;
    expect(freezeActive).not.toBeNull();
    expect(freezeActive.hasteBefore).toBeGreaterThan(0.5);
    expect(freezeActive.hasteAfter).toBe(0);
    expect(freezeActive.vulnAfter).toBeCloseTo(0.25, 2);
    expect(freezeActive.vulnTimerAfter).toBeGreaterThan(2.0);

    // Non-charging horn_charger knocked back by luodun gets ZERO charge-break vuln!
    const kbIdle = testChargeBreak('luodun', false)!;
    expect(kbIdle).not.toBeNull();
    expect(kbIdle.hasteBefore).toBe(0);
    expect(kbIdle.vulnAfter).toBe(0);

    const hash = kbActive.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(kbActive.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('wires prep wave intel, reward context pills, Codex (18/90), and ach_bestiary_complete (17->18 threshold + reload)', () => {
    // 1) Prep wave intel & reward pills for W12 (horn_charger) and W14 (banner_spirit)
    const simW12 = new RunelineSim(150003, { waveSet: 'm1_full', startWave: 12, starterHeroes: ['jinge'] });
    const intel12 = buildPrepWaveIntel(simW12.getSnapshot())!;
    expect(intel12.enemies.some((e) => e.id === 'horn_charger' && e.shortTrait === '冲')).toBe(true);
    expect(intel12.traits.some((t) => t.key === 'charger')).toBe(true);
    expect(formatRewardContextPills(simW12.getSnapshot()).some((p) => p.text.includes('冲阵'))).toBe(true);

    const simW14 = new RunelineSim(150004, { waveSet: 'm1_full', startWave: 14, starterHeroes: ['jinge'] });
    const intel14 = buildPrepWaveIntel(simW14.getSnapshot())!;
    expect(intel14.enemies.some((e) => e.id === 'banner_spirit' && e.shortTrait === '幡')).toBe(true);
    expect(intel14.traits.some((t) => t.key === 'banner')).toBe(true);
    expect(intel14.traits.some((t) => t.key === 'shield')).toBe(true);
    const breakerPill = computeRewardImpact(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_ink_breaker',
        title: RUNE_DEFS.rune_ink_breaker.name,
        badge: '符文',
        color: 'gold',
        headline: RUNE_DEFS.rune_ink_breaker.shortEffect,
        subline: RUNE_DEFS.rune_ink_breaker.desc,
        willStarUp: null,
        synergyDeltas: [],
      },
      simW14.getSnapshot(),
    );
    expect(breakerPill.text).toContain('下波含墨盾敌');

    // 2) Codex metadata + ach_bestiary_complete requires all 18 species (17 -> locked, 18 -> unlocked)
    expect(ENEMY_CODEX_META.banner_spirit.firstWave).toBe(14);
    expect(ENEMY_CODEX_META.horn_charger.firstWave).toBe(12);

    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const snap = simW14.getSnapshot();
    const first17Events: SimEvent[] = ALL_ENEMY_IDS.slice(0, 17).map((enemyType, i) => ({
      type: 'enemy_killed',
      tick: i + 1,
      enemyId: i + 1,
      enemyType,
      killerHeroId: 'jinge',
      x: 100,
      y: 100,
    }));
    const out17 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...snap, phase: 'defeat', wave: 14, baseHp: 0 },
      events: first17Events,
      stateHash: simW14.getStateHash(),
      replay: simW14.exportReplay(),
      nowMs: 1796200000000,
    });
    expect(out17.newlyUnlockedAchievements.some((a) => a.id === 'ach_bestiary_complete')).toBe(false);
    const prog17 = getAchievementCodexEntries(store.getData()).find((a) => a.def.id === 'ach_bestiary_complete')!;
    expect(prog17.progressText).toBe('已点亮 17 / 18 种山魅');

    // Encountering the 18th species (horn_charger) completes 百魅尽览 (+50 shards)
    const finalEvent: SimEvent[] = [
      {
        type: 'enemy_killed',
        tick: 10,
        enemyId: 99,
        enemyType: 'horn_charger',
        killerHeroId: 'jinge',
        x: 100,
        y: 100,
      },
    ];
    const out18 = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...snap, phase: 'defeat', wave: 14, baseHp: 0 },
      events: finalEvent,
      stateHash: simW14.getStateHash(),
      replay: simW14.exportReplay(),
      nowMs: 1796200005000,
    });
    expect(out18.newlyUnlockedAchievements.some((a) => a.id === 'ach_bestiary_complete')).toBe(true);

    const reloaded = new MetaProgressStore(storage);
    const summary = getCodexProgressSummary(reloaded.getData());
    expect(summary.enemies.total).toBe(18);
    expect(summary.enemies.discovered).toBe(18);
    expect(summary.totalItems).toBeGreaterThanOrEqual(90);
    expect(getEnemyCodexEntries(reloaded.getData()).every((e) => e.discovered)).toBe(true);
    expect(reloaded.getData().unlockedAchievements).toContain('ach_bestiary_complete');
  });
});
