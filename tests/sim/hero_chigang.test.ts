import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  getHeroTerrainFit,
  type SimSnapshot,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  MetaProgressStore,
  STARTER_UNLOCKED_HEROES,
  encodeReplayShareCode,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getHeroCodexEntries,
  getHeroUnlockCost,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import { computeDraftCandidatePreview, getRewardCardMeta } from '../../src/ui/rewardPreview';
import { heroTextureKey } from '../../src/render/textures';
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

describe('Hero #20: chigang (赤罡 · 镇炉重鼎 · 焰/盾)', () => {
  it('appends chigang at index 19 (20-hero roster) with 焰/盾 tags, spring fit, UI preview & brazier texture', () => {
    expect(ALL_HERO_IDS[19]).toBe('chigang');
    expect(ALL_HERO_IDS.length).toBeGreaterThanOrEqual(20);
    const def = HERO_DEFS.chigang;
    expect(def.name).toBe('赤罡');
    expect(def.tags).toEqual(['焰', '盾']);
    expect(def.silhouette).toBe('brazier');
    expect(def.color).toBe('vermilion');
    expect(getHeroTerrainFit('chigang', 'spring').fit).toBe('ideal');
    expect(heroTextureKey(def.silhouette, def.color)).toBe('hero_brazier_vermilion');

    const draftPrev = computeDraftCandidatePreview('chigang', ['luodun'], 'qingya_trail');
    expect(draftPrev.role).toBe('守关双盾');
    expect(draftPrev.ultShort).toContain('赤鼎焚疆');
    expect(draftPrev.recTerrain).toBe('spring');
    expect(draftPrev.isDoubleSynergy).toBe(true);

    const cardMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      title: '赤罡',
      badge: '新英雄',
      color: 'vermilion',
      headline: def.passiveDesc,
      subline: def.ultDesc,
      willStarUp: null,
      heroId: 'chigang',
      synergyDeltas: [],
    });
    expect(cardMeta.roleLabel).toBe('守关双盾');
    expect(cardMeta.tags).toEqual(['焰', '盾']);
  });

  it('triggers passive 烈炉守关 (basic burn + exact +35% damage vs enemies at dangerRatio >= 0.55)', () => {
    const measureHitAtSlot = (slotIndex: 0 | 6, wantCloseToGate: boolean) => {
      const sim = new RunelineSim(100001, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chigang'],
      });
      if (slotIndex !== 0) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slotIndex });
      }
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 45; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'chigang' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            const after = sim.getSnapshot().enemies.find((e) => e.id === ev.enemyId);
            if (!before || !after) continue;
            const isClose = before.dangerRatio >= 0.55;
            if (isClose !== wantCloseToGate) continue;
            return {
              normDmg: (ev.amount * (100 + before.effectiveArmor)) / 100,
              appliedBurn: after.burnTimer > 2.0,
            };
          }
        }
      }
      return null;
    };

    const farHit = measureHitAtSlot(0, false);
    const closeHit = measureHitAtSlot(6, true);
    expect(farHit).not.toBeNull();
    expect(closeHit).not.toBeNull();
    expect(farHit!.appliedBurn).toBe(true);
    expect(closeHit!.appliedBurn).toBe(true);
    expect(farHit!.normDmg).toBeCloseTo(HERO_DEFS.chigang.damage, 1);
    expect(closeHit!.normDmg / farHit!.normDmg).toBeCloseTo(1.35, 2);
  });

  it('executes ult 赤鼎焚疆 (120 dmg + canSetup 1.25x vs burning + 4s burn, +1/+2 shield, 0 on early, capped at +2/cast) with bit-exact replay', () => {
    // 1) Clean non-burning pack -> grants +1 gate shield and applies 4s ult burn
    const simClean = new RunelineSim(100002, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['chigang'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    simClean.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // hold basic fire so pack is unburned
    simClean.issueCommand({ type: 'start_wave' });

    let testedCleanShield = false;
    for (let t = 0; t < TICK_RATE * 35 && !testedCleanShield; t++) {
      simClean.step(1);
      simClean.drainEvents();
      const pre = simClean.getSnapshot();
      const cg = pre.slots[6];
      if (!cg || cg.energy < cg.maxEnergy) continue;
      const p = simClean.previewUlt(6);
      if (p && p.grade !== 'early' && p.hitCount >= 3) {
        const preShield = pre.gateShield;
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        expect(pre.enemies.every((e) => e.burnTimer === 0)).toBe(true);
        expect(simClean.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const evs = simClean.drainEvents();
        const post = simClean.getSnapshot();
        expect(post.gateShield).toBe(preShield + 1);
        expect(post.enemies.some((e) => e.burnTimer >= 3.5)).toBe(true);
        const dmgEv = evs.find((e) => e.type === 'damage' && e.heroId === 'chigang' && e.source === 'ult');
        expect(dmgEv && dmgEv.type === 'damage').toBe(true);
        if (dmgEv && dmgEv.type === 'damage') {
          const targetBefore = preById.get(dmgEv.enemyId)!;
          const normBase =
            ((dmgEv.amount / (p.damageMult * (1 + targetBefore.vulnRatio))) * (100 + targetBefore.effectiveArmor)) /
            100;
          expect(normBase).toBeCloseTo(120, 1);
        }
        testedCleanShield = true;
      }
    }
    expect(testedCleanShield).toBe(true);

    // 2a) Isolated +2 shield from chigang alone on >=3 burning enemies (NO 盾(4), NO rune_ult_shield!)
    const measureBurningPackShield = (withExtraShieldSources: boolean) => {
      const simBurn = new RunelineSim(100003, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu', 'chigang'],
        ...(withExtraShieldSources ? { bonusTagCounts: { 盾: 3 } } : {}),
        starterRunes: withExtraShieldSources
          ? ['rune_wave_charge', 'rune_spring_surge', 'rune_ult_shield']
          : ['rune_wave_charge', 'rune_spring_surge'],
      });
      simBurn.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 }); // chizhu burns entrance pack, chigang ults burning pack
      simBurn.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 40; t++) {
        simBurn.step(1);
        simBurn.drainEvents();
        const pre = simBurn.getSnapshot();
        const cg = pre.slots[6];
        if (!cg || cg.energy < cg.maxEnergy) continue;
        const p = simBurn.previewUlt(6);
        if (!p || p.grade === 'early') continue;
        const burningInRadius = pre.enemies.filter(
          (e) => e.burnTimer > 0 && Math.hypot(e.x - p.x, e.y - p.y) <= p.radius,
        );
        if (burningInRadius.length >= 3 || burningInRadius.some((e) => e.isBoss)) {
          const preShield = pre.gateShield;
          const burningIds = new Set(burningInRadius.map((e) => e.id));
          const preById = new Map(pre.enemies.map((e) => [e.id, e]));
          expect(preShield).toBeLessThanOrEqual(withExtraShieldSources ? 4 : 2);
          expect(simBurn.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
          const evs = simBurn.drainEvents();
          const post = simBurn.getSnapshot();
          let burningNormBase: number | null = null;
          for (const ev of evs) {
            if (ev.type === 'damage' && ev.heroId === 'chigang' && ev.source === 'ult' && burningIds.has(ev.enemyId)) {
              const targetBefore = preById.get(ev.enemyId)!;
              burningNormBase =
                ((ev.amount / (p.damageMult * (1 + targetBefore.vulnRatio))) * (100 + targetBefore.effectiveArmor)) /
                100;
              break;
            }
          }
          return { sim: simBurn, gained: post.gateShield - preShield, burningNormBase };
        }
      }
      return null;
    };

    const isolatedDouble = measureBurningPackShield(false);
    expect(isolatedDouble).not.toBeNull();
    // Strictly chigang's own burning-pack +2 grant (no 盾(4), no rune_ult_shield!) + exact 120 * 1.25 = 150 dmg vs pre-burning target
    expect(isolatedDouble!.gained).toBe(2);
    expect(isolatedDouble!.burningNormBase).not.toBeNull();
    expect(isolatedDouble!.burningNormBase!).toBeCloseTo(150, 1);

    // 2b) With 盾(4) + rune_ult_shield stacked, global +2/cast hard cap still clamps total gain to 2 (never 3-4)
    const cappedDouble = measureBurningPackShield(true);
    expect(cappedDouble).not.toBeNull();
    expect(cappedDouble!.gained).toBe(2);

    const hash = isolatedDouble!.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(isolatedDouble!.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);

    // 3) 'early' cast grants 0 gate shield AND 0 burning-combo bonus (stays 120 base even vs burning target!)
    const simEarly = new RunelineSim(100004, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['chizhu', 'chigang'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    simEarly.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 }); // chizhu ignites first enemy, chigang ults early
    simEarly.issueCommand({ type: 'start_wave' });
    let testedEarly = false;
    for (let t = 0; t < TICK_RATE * 30 && !testedEarly; t++) {
      simEarly.step(1);
      simEarly.drainEvents();
      const pre = simEarly.getSnapshot();
      const cg = pre.slots[6];
      if (!cg || cg.energy < cg.maxEnergy) continue;
      const p = simEarly.previewUlt(6);
      if (p && p.grade === 'early' && p.hitCount >= 1) {
        const burningInRadius = pre.enemies.filter(
          (e) => e.burnTimer > 0 && Math.hypot(e.x - p.x, e.y - p.y) <= p.radius,
        );
        if (burningInRadius.length === 0) continue;
        const preShield = pre.gateShield;
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        const burningIds = new Set(burningInRadius.map((e) => e.id));
        expect(simEarly.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const evs = simEarly.drainEvents();
        expect(simEarly.getSnapshot().gateShield).toBe(preShield);
        const dmgEv = evs.find(
          (e) => e.type === 'damage' && e.heroId === 'chigang' && e.source === 'ult' && burningIds.has(e.enemyId),
        );
        expect(dmgEv && dmgEv.type === 'damage').toBe(true);
        if (dmgEv && dmgEv.type === 'damage') {
          const targetBefore = preById.get(dmgEv.enemyId)!;
          const normBase =
            ((dmgEv.amount / (p.damageMult * (1 + targetBefore.vulnRatio))) * (100 + targetBefore.effectiveArmor)) /
            100;
          expect(normBase).toBeCloseTo(120, 1);
        }
        testedEarly = true;
      }
    }
    expect(testedEarly).toBe(true);
  });

  it('wires chigang into first_victory milestone, 160-shard unlock, Codex (20/84), ach_hero_roster_all (+60 shards), and RL2-v3 heroIdx=19 round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(STARTER_UNLOCKED_HEROES).not.toContain('chigang');
    expect(STARTER_UNLOCKED_HEROES).toHaveLength(10);
    expect(getHeroUnlockCost('chigang')).toBe(160);

    const lockedEntry = getHeroCodexEntries(store.getData()).find((e) => e.id === 'chigang')!;
    expect(lockedEntry.unlocked).toBe(false);
    expect(lockedEntry.milestone?.id).toBe('first_victory');
    expect(lockedEntry.unlockCost).toBe(160);

    // First 30-wave victory unlocks chigang via first_victory milestone
    const simMeta = new RunelineSim(100005, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const baseSnap = simMeta.getSnapshot();
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...baseSnap, phase: 'victory', wave: 30, totalWaves: 30, baseHp: 18 },
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796030000000,
    });
    expect(out.newlyUnlockedHeroes).toContain('chigang');
    expect(store.getUnlockedHeroes()).toContain('chigang');

    // Direct 160-shard unlock on fresh store
    const shardStore = new MetaProgressStore(new MemoryStorage());
    const richSnap: SimSnapshot = {
      ...baseSnap,
      phase: 'defeat',
      wave: 8,
      stats: { ...baseSnap.stats, enemiesKilled: 60 },
    };
    shardStore.recordCompletedRun({
      mode: 'standard',
      snapshot: richSnap,
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796030100000,
    }); // 60 + 120 = 180 shards
    const unlockRes = shardStore.unlockHeroWithShards('chigang');
    expect(unlockRes.ok).toBe(true);
    expect(unlockRes.cost).toBe(160);
    expect(shardStore.getUnlockedHeroes()).toContain('chigang');

    // New complete-roster achievement: ach_hero_roster_all (名将尽览, +60 shards) unlocks strictly on discovering ALL heroes!
    expect(ACHIEVEMENTS.some((a) => a.id === 'ach_hero_roster_all')).toBe(true);
    const others = ALL_HERO_IDS.filter((id) => id !== 'chigang');
    for (let i = 0; i < others.length; i += 8) {
      const batch = others.slice(i, i + 8);
      const res = store.recordLiveDiscovery(
        new RunelineSim(100010 + i, { waveSet: 'm1_full', starterHeroes: batch }).getSnapshot(),
      );
      expect(res.newlyUnlockedAchievements.some((a) => a.id === 'ach_hero_roster_all')).toBe(false);
    }

    // Discovering final hero (chigang) completes the roster and unlocks ach_hero_roster_all (+60 shards)
    const finalDisc = store.recordLiveDiscovery(
      new RunelineSim(100050, { waveSet: 'm1_full', starterHeroes: ['chigang'] }).getSnapshot(),
    );
    expect(finalDisc.newlyDiscoveredHeroes).toContain('chigang');
    expect(finalDisc.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_hero_roster_all');
    expect(finalDisc.achievementShardsEarned).toBeGreaterThanOrEqual(60);

    const summary = getCodexProgressSummary(store.getData());
    expect(summary.heroes.discovered).toBe(ALL_HERO_IDS.length);
    expect(summary.heroes.total).toBe(ALL_HERO_IDS.length);
    expect(summary.totalItems).toBe(
      summary.heroes.total + summary.runes.total + summary.enemies.total + summary.pacts.total,
    );
    const achEntry = getAchievementCodexEntries(store.getData()).find(
      (a) => a.def.id === 'ach_hero_roster_all',
    )!;
    expect(achEntry.unlocked).toBe(true);
    expect(achEntry.progressRatio).toBe(1);

    // Reload from persisted storage confirms unlock, discovery & ach_hero_roster_all survive round-trip
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getUnlockedHeroes()).toContain('chigang');
    expect(reloaded.getData().discoveredHeroes).toContain('chigang');
    expect(reloaded.getData().unlockedAchievements).toContain('ach_hero_roster_all');

    // RL2-v3 variable-width share code round-trip with chigang at hero index 19!
    const wireSim = new RunelineSim(100060, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan', 'luodun', 'chigang'],
    });
    const draft = wireSim.getSnapshot().draft!;
    expect(draft.candidates).toContain('chigang');
    expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: 'chigang' })).toBe(true);
    for (const h of draft.candidates.filter((id) => id !== 'chigang').slice(0, 2)) {
      expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: h })).toBe(true);
    }
    expect(wireSim.issueCommand({ type: 'start_wave' })).toBe(true);
    wireSim.step(TICK_RATE * 10);
    const wireHash = wireSim.getStateHash();
    const shareCode = encodeReplayShareCode(wireSim.exportReplay(), wireHash);
    expect(shareCode.startsWith('RL2-')).toBe(true);
    const verified = parseAndVerifyReplayJson(shareCode);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
    expect(verified.stateHash).toBe(wireHash);
  });
});
