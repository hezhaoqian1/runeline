import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  getHeroTerrainFit,
  type HeroId,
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

describe('Hero #17: qingsuo (青梭 · 织星灵梭 · 星/盾)', () => {
  it('appends qingsuo cleanly at index 16 with 星/盾 tags, spring terrain fit, UI preview & texture key', () => {
    expect(ALL_HERO_IDS[16]).toBe('qingsuo');
    const def = HERO_DEFS.qingsuo;
    expect(def.name).toBe('青梭');
    expect(def.tags).toEqual(['星', '盾']);
    expect(def.silhouette).toBe('shuttle');
    expect(def.color).toBe('cyan');
    expect(getHeroTerrainFit('qingsuo', 'spring').fit).toBe('ideal');
    expect(heroTextureKey(def.silhouette, def.color)).toBe('hero_shuttle_cyan');

    // Both 星 and 盾 now have >= 6 heroes so players can reach tier 6 organically without Emblems
    const starCount = ALL_HERO_IDS.filter((id) => HERO_DEFS[id].tags.includes('星')).length;
    const shieldCount = ALL_HERO_IDS.filter((id) => HERO_DEFS[id].tags.includes('盾')).length;
    expect(starCount).toBeGreaterThanOrEqual(6);
    expect(shieldCount).toBeGreaterThanOrEqual(6);

    const draftPrev = computeDraftCandidatePreview('qingsuo', ['xuanpan'], 'qingya_trail');
    expect(draftPrev.role).toBe('织盾充能');
    expect(draftPrev.ultShort).toContain('星盾织幕');
    expect(draftPrev.recTerrain).toBe('spring');
    expect(draftPrev.isDoubleSynergy).toBe(true);

    const cardMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      title: '青梭',
      badge: '新英雄',
      color: 'cyan',
      headline: def.passiveDesc,
      subline: def.ultDesc,
      willStarUp: null,
      heroId: 'qingsuo',
      synergyDeltas: [],
    });
    expect(cardMeta.roleLabel).toBe('织盾充能');
    expect(cardMeta.tags).toEqual(['星', '盾']);
  });

  it('triggers passive 织盾引灵 (+25% dmg vs shielded enemies & +1.8 energy on hit) strictly when gateShield > 0', () => {
    const measureFirstShieldedHit = (withGateShield: boolean) => {
      const sim = new RunelineSim(97002, {
        waveSet: 'm1_full',
        startWave: 6, // Wave 6 spawns ward_turtle with ink shield
        enableDraft: false,
        starterHeroes: ['qingsuo'],
        // rune_gate_bastion gives +2 gateShield at wave start without activating 盾(4) damage bonus
        starterRunes: withGateShield ? ['rune_gate_bastion'] : [],
      });
      // Place qingsuo on slot 0 (highland on qingya_trail: energyRateMult = 1.0, range = 275)
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const preHero = pre.heroes[0]!;
        const shieldedIds = new Set(pre.enemies.filter((e) => e.shield > 50).map((e) => e.id));
        sim.step(1);
        const evs = sim.drainEvents();
        const hit = evs.find(
          (e) => e.type === 'damage' && e.heroId === 'qingsuo' && e.source === 'basic' && shieldedIds.has(e.enemyId),
        );
        if (hit && hit.type === 'damage') {
          const postHero = sim.getSnapshot().heroes[0]!;
          return {
            dmg: hit.amount,
            energyDelta: postHero.energy - preHero.energy,
            isOvercharging: preHero.energy >= preHero.maxEnergy,
            gateShield: pre.gateShield,
          };
        }
      }
      return null;
    };

    const noShield = measureFirstShieldedHit(false);
    const withShield = measureFirstShieldedHit(true);
    expect(noShield).not.toBeNull();
    expect(withShield).not.toBeNull();
    expect(noShield!.gateShield).toBe(0);
    expect(withShield!.gateShield).toBeGreaterThan(0);

    // Exact +25% damage vs shielded enemy when gateShield > 0
    expect(withShield!.dmg / noShield!.dmg).toBeCloseTo(1.25, 2);
    // Exact +1.8 bonus energy on hit (scaled by 0.8x if already in overcharge buffer)
    const expectedBonusEnergy = withShield!.isOvercharging ? 1.8 * 0.8 : 1.8;
    expect(withShield!.energyDelta - noShield!.energyDelta).toBeCloseTo(expectedBonusEnergy, 2);
  });

  it('executes ult 星盾织幕 (105 dmg + 2.8s 20% vuln setup + 1 gate shield + 3 ally energy on canSetup, gated on early) with bit-exact replay', () => {
    // 1) Non-early cast grants +1 gateShield, +3 ally energy, 20% vuln, and ultSetupTimer > 0
    const sim = new RunelineSim(97003, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['qingsuo', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // rear highland: keep out of early basic kill
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // chizhu waits to receive +3 ally energy
    sim.issueCommand({ type: 'start_wave' });

    let testedGoodCast = false;
    for (let t = 0; t < TICK_RATE * 35 && !testedGoodCast; t++) {
      sim.step(1);
      sim.drainEvents();
      const pre = sim.getSnapshot();
      const qs = pre.slots[6];
      const ally = pre.slots[7];
      if (!qs || !ally || qs.energy < qs.maxEnergy) continue;
      const preview = sim.previewUlt(6);
      if (preview && preview.grade !== 'early' && preview.hitCount >= 3) {
        const preShield = pre.gateShield;
        const preAllyEnergy = ally.energy;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const evs = sim.drainEvents();
        expect(evs.some((e) => e.type === 'ult_cast' && e.heroId === 'qingsuo')).toBe(true);
        const post = sim.getSnapshot();
        expect(post.gateShield).toBe(preShield + 1);
        expect(post.slots[7]!.energy - preAllyEnergy).toBeCloseTo(3, 2);
        const debuffed = post.enemies.filter((e) => e.vulnRatio >= 0.199 && (e.ultSetupTimer ?? 0) > 2.0);
        expect(debuffed.length).toBeGreaterThanOrEqual(1);
        testedGoodCast = true;
      }
    }
    expect(testedGoodCast).toBe(true);

    const hash = sim.getStateHash();
    const ver = RunelineSim.verifyReplay(sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);

    // 2) Early cast ('过早散阵') must NOT grant gate shield, ally energy, or setup mark
    const earlySim = new RunelineSim(97004, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['qingsuo', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    earlySim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    earlySim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    earlySim.issueCommand({ type: 'start_wave' });

    let testedEarlyCast = false;
    for (let t = 0; t < TICK_RATE * 30 && !testedEarlyCast; t++) {
      earlySim.step(1);
      earlySim.drainEvents();
      const pre = earlySim.getSnapshot();
      const qs = pre.slots[6];
      const ally = pre.slots[7];
      if (!qs || !ally || qs.energy < qs.maxEnergy) continue;
      const preview = earlySim.previewUlt(6);
      if (preview && preview.grade === 'early' && preview.hitCount >= 1) {
        const preShield = pre.gateShield;
        const preAllyEnergy = ally.energy;
        expect(earlySim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const post = earlySim.getSnapshot();
        expect(post.gateShield).toBe(preShield);
        expect(post.slots[7]!.energy).toBeCloseTo(preAllyEnergy, 4);
        expect(post.enemies.every((e) => (e.ultSetupTimer ?? 0) === 0)).toBe(true);
        testedEarlyCast = true;
      }
    }
    expect(testedEarlyCast).toBe(true);
  });

  it('wires qingsuo into unlock line (milestone + 110 shards), Codex (17/81), ach_hero_roster_12, and RL2-v3 heroIdx=16 wire round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    // 1) Locked initially (10 starter heroes preserved), costs 110 shards, linked to perfect_ults_10 milestone
    expect(STARTER_UNLOCKED_HEROES).not.toContain('qingsuo');
    expect(STARTER_UNLOCKED_HEROES).toHaveLength(10);
    expect(getHeroUnlockCost('qingsuo')).toBe(110);

    const lockedEntry = getHeroCodexEntries(store.getData()).find((e) => e.id === 'qingsuo')!;
    expect(lockedEntry.unlocked).toBe(false);
    expect(lockedEntry.milestone?.id).toBe('perfect_ults_10');
    expect(lockedEntry.unlockCost).toBe(110);

    // Grant shards via a run with 10+ perfect ults -> unlocks qingsuo via milestone too!
    const simMeta = new RunelineSim(97005, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const baseSnap = simMeta.getSnapshot();
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: {
        ...baseSnap,
        phase: 'defeat',
        wave: 8,
        stats: { ...baseSnap.stats, perfectUlts: 10, enemiesKilled: 80 },
      },
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796000000000,
    });
    expect(out.newlyUnlockedHeroes).toContain('qingsuo');
    expect(store.getUnlockedHeroes()).toContain('qingsuo');

    // Also test direct 110-shard unlock on a fresh store
    const shardStore = new MetaProgressStore(new MemoryStorage());
    const richSnap: SimSnapshot = {
      ...baseSnap,
      phase: 'defeat',
      wave: 6,
      stats: { ...baseSnap.stats, perfectUlts: 0, enemiesKilled: 40 },
    };
    shardStore.recordCompletedRun({
      mode: 'standard',
      snapshot: richSnap,
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796000100000,
    }); // 60 starter + 90 = 150 shards
    const unlockRes = shardStore.unlockHeroWithShards('qingsuo');
    expect(unlockRes.ok).toBe(true);
    expect(unlockRes.cost).toBe(110);
    expect(shardStore.getUnlockedHeroes()).toContain('qingsuo');

    // 2) Codex discovery + new hero roster achievement (ach_hero_roster_12)
    expect(ACHIEVEMENTS.some((a) => a.id === 'ach_hero_roster_12')).toBe(true);
    const twelveHeroes: HeroId[] = [
      'jinge',
      'chizhu',
      'linyan',
      'yanzhui',
      'luodun',
      'jinsha',
      'hanfeng',
      'bingzhang',
      'shuangxing',
      'xingren',
      'yingfeng',
      'qingsuo',
    ];
    // Discover 11 first -> not unlocked yet
    const s11 = new RunelineSim(97006, { waveSet: 'm1_full', starterHeroes: twelveHeroes.slice(0, 8) });
    const s11b = new RunelineSim(97007, { waveSet: 'm1_full', starterHeroes: twelveHeroes.slice(8, 11) });
    store.recordLiveDiscovery(s11.getSnapshot());
    const midDisc = store.recordLiveDiscovery(s11b.getSnapshot());
    expect(midDisc.newlyUnlockedAchievements.some((a) => a.id === 'ach_hero_roster_12')).toBe(false);

    // Discover 12th hero (qingsuo) -> lights up qingsuo in Codex AND unlocks ach_hero_roster_12 (+45 shards)!
    const s12 = new RunelineSim(97008, { waveSet: 'm1_full', starterHeroes: ['qingsuo'] });
    const disc12 = store.recordLiveDiscovery(s12.getSnapshot());
    expect(disc12.newlyDiscoveredHeroes).toContain('qingsuo');
    expect(disc12.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_hero_roster_12');
    expect(disc12.achievementShardsEarned).toBeGreaterThanOrEqual(45);

    const summary = getCodexProgressSummary(store.getData());
    expect(summary.heroes.total).toBe(ALL_HERO_IDS.length);
    expect(summary.heroes.discovered).toBe(12);
    const achEntry = getAchievementCodexEntries(store.getData()).find((a) => a.def.id === 'ach_hero_roster_12')!;
    expect(achEntry.unlocked).toBe(true);
    expect(achEntry.progressRatio).toBe(1);

    // Reload from persisted storage confirms qingsuo unlock, discovery, and ach_hero_roster_12 survive round-trip
    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getUnlockedHeroes()).toContain('qingsuo');
    expect(reloaded.getData().discoveredHeroes).toContain('qingsuo');
    expect(reloaded.getData().unlockedAchievements).toContain('ach_hero_roster_12');

    // 3) RL2-v3 variable-width share code round-trip with qingsuo at hero index 16!
    const wireSim = new RunelineSim(97009, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan', 'xuanpan', 'qingsuo'],
    });
    const draft = wireSim.getSnapshot().draft!;
    expect(draft.candidates).toContain('qingsuo');
    expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: 'qingsuo' })).toBe(true);
    for (const h of draft.candidates.filter((id) => id !== 'qingsuo').slice(0, 2)) {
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
