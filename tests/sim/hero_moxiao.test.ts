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
  MetaProgressStore,
  STARTER_UNLOCKED_HEROES,
  encodeReplayShareCode,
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

describe('Hero #19: moxiao (墨箫 · 断甲隐笛 · 影/锋)', () => {
  it('appends moxiao at index 18 with 影/锋 tags, stealth detection, highland fit, UI preview & flute texture', () => {
    expect(ALL_HERO_IDS[18]).toBe('moxiao');
    const def = HERO_DEFS.moxiao;
    expect(def.name).toBe('墨箫');
    expect(def.tags).toEqual(['影', '锋']);
    expect(def.canDetectStealth).toBe(true);
    expect(def.silhouette).toBe('flute');
    expect(def.color).toBe('gold');
    expect(getHeroTerrainFit('moxiao', 'highland').fit).toBe('ideal');
    expect(heroTextureKey(def.silhouette, def.color)).toBe('hero_flute_gold');

    const draftPrev = computeDraftCandidatePreview('moxiao', ['yingfeng'], 'qingya_trail');
    expect(draftPrev.role).toBe('破甲暴击');
    expect(draftPrev.ultShort).toContain('裂甲断音');
    expect(draftPrev.recTerrain).toBe('highland');
    expect(draftPrev.isDoubleSynergy).toBe(true);

    const cardMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      title: '墨箫',
      badge: '新英雄',
      color: 'gold',
      headline: def.passiveDesc,
      subline: def.ultDesc,
      willStarUp: null,
      heroId: 'moxiao',
      synergyDeltas: [],
    });
    expect(cardMeta.roleLabel).toBe('破甲暴击');
    expect(cardMeta.tags).toEqual(['影', '锋']);
  });

  it('triggers passive 隐笛透甲 (stealth detection, exact 30% armor pen, and +20% 1.6x crit strictly on armor-broken/vulnerable targets)', () => {
    // 1) Exact 30% armor penetration on armored stone_brute (armor=48 -> effArmor=33.6, dmg=22*100/133.6) and 0 crits without debuff
    const simClean = new RunelineSim(99001, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['moxiao'],
    });
    simClean.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // choke: 1.0x single-target basic
    simClean.issueCommand({ type: 'start_wave' });

    let bruteHitDmg = 0;
    let bruteArmor = 0;
    let cleanCrits = 0;
    let cleanHits = 0;
    for (let t = 0; t < TICK_RATE * 25; t++) {
      const pre = simClean.getSnapshot();
      const preById = new Map(pre.enemies.map((e) => [e.id, e]));
      simClean.step(1);
      for (const ev of simClean.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'moxiao' && ev.source === 'basic') {
          cleanHits += 1;
          if (ev.isCrit) cleanCrits += 1;
          const before = preById.get(ev.enemyId);
          if (before && before.type === 'stone_brute' && bruteHitDmg === 0) {
            bruteHitDmg = ev.amount;
            bruteArmor = before.effectiveArmor;
          }
        }
      }
    }
    expect(cleanHits).toBeGreaterThan(8);
    expect(cleanCrits).toBe(0);
    expect(bruteArmor).toBeGreaterThan(30);
    const expectedPenDmg = (HERO_DEFS.moxiao.damage * 100) / (100 + bruteArmor * 0.7);
    expect(bruteHitDmg).toBeCloseTo(expectedPenDmg, 2);

    // 2) Paired with moyu (applies 15% vuln on splash, keeps 影(2) without 影(4)/锋(6) crit): triggers 1.6x crits on debuffed enemies
    const simDebuff = new RunelineSim(99002, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['moyu', 'moxiao'],
    });
    simDebuff.issueCommand({ type: 'start_wave' });
    let debuffedHits = 0;
    let debuffedCrits = 0;
    let critDmg = 0;
    let nonCritDmg = 0;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      const pre = simDebuff.getSnapshot();
      const preById = new Map(pre.enemies.map((e) => [e.id, e]));
      simDebuff.step(1);
      for (const ev of simDebuff.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'moxiao' && ev.source === 'basic') {
          const before = preById.get(ev.enemyId);
          if (before && before.vulnTimer > 0 && before.hp > before.maxHp * 0.5) {
            debuffedHits += 1;
            const norm =
              ((ev.amount / (1 + before.vulnRatio)) * (100 + before.effectiveArmor * 0.7)) / 100;
            if (ev.isCrit) {
              debuffedCrits += 1;
              if (critDmg === 0) critDmg = norm;
            } else if (nonCritDmg === 0) {
              nonCritDmg = norm;
            }
          }
        }
      }
    }
    expect(debuffedHits).toBeGreaterThan(10);
    expect(debuffedCrits).toBeGreaterThanOrEqual(1);
    expect(critDmg / nonCritDmg).toBeCloseTo(1.6, 2);

    // 3) Directly hits stealthed mist_shade on Wave 4 without 影(2)
    const simStealth = new RunelineSim(99003, {
      waveSet: 'm1_full',
      startWave: 4,
      enableDraft: false,
      starterHeroes: ['moxiao'],
    });
    simStealth.issueCommand({ type: 'start_wave' });
    let hitStealthed = false;
    for (let t = 0; t < TICK_RATE * 25 && !hitStealthed; t++) {
      const pre = simStealth.getSnapshot();
      const stealthedIds = new Set(pre.enemies.filter((e) => e.isStealth && e.revealedTimer === 0).map((e) => e.id));
      simStealth.step(1);
      for (const ev of simStealth.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'moxiao' && ev.source === 'basic' && stealthedIds.has(ev.enemyId)) {
          hitStealthed = true;
          break;
        }
      }
    }
    expect(hitStealthed).toBe(true);
  });

  it('executes ult 裂甲断音 (145 ignore-armor + 3.5s armor break, exact +25% vs debuffed & Ascension Boss combo payoff) with bit-exact replay', () => {
    const measureBossUlt = (withVulnSetup: boolean) => {
      const sim = new RunelineSim(99004, {
        difficulty: 'abyss_seal',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: withVulnSetup
          ? ['jinge', 'jinge', 'jinge', 'linyan', 'moxiao']
          : ['jinge', 'jinge', 'jinge', 'moxiao'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      if (withVulnSetup) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 }); // linyan
        sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 }); // moxiao
      } else {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 6 }); // moxiao
      }
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 60; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.isBoss);
        const mx = snap.slots[6];
        const ly = withVulnSetup ? snap.slots[5] : null;
        if (
          !boss ||
          snap.enemies.length !== 1 ||
          snap.anyBossTelegraph ||
          boss.dangerRatio < 0.46 ||
          !mx ||
          mx.energy < mx.maxEnergy
        ) {
          continue;
        }
        if (withVulnSetup) {
          if (!ly || ly.energy < ly.maxEnergy) continue;
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
          sim.drainEvents();
        }
        const preBoss = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        const p = sim.previewUlt(6)!;
        if (!withVulnSetup && p.grade === 'early') continue;
        if (withVulnSetup) {
          expect(p.ultConflict).toBeUndefined();
          expect(p.grade).toBe('perfect');
        }
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const evs = sim.drainEvents();
        const dmg = evs.find((e) => e.type === 'damage' && e.heroId === 'moxiao' && e.source === 'ult' && e.enemyId === boss.id);
        const afterBoss = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        if (dmg && dmg.type === 'damage') {
          // Ignore-armor ult on >=50% HP Boss: divide out p.damageMult & dynamic vuln to isolate raw ult base damage!
          expect(preBoss.hp).toBeGreaterThanOrEqual(preBoss.maxHp * 0.5);
          const vuln = preBoss.vulnRatio;
          const baseUlt = dmg.amount / (p.damageMult * (1 + vuln));
          return {
            sim,
            baseUlt,
            armorBreakTimer: afterBoss.armorBreakTimer,
            ultSetupTimer: afterBoss.ultSetupTimer ?? 0,
          };
        }
      }
      return null;
    };

    const solo = measureBossUlt(false);
    const combo = measureBossUlt(true);
    expect(solo).not.toBeNull();
    expect(combo).not.toBeNull();

    // Exact 145 ignore-armor base when clean; exact 145 * 1.25 = 181.25 when target is vulnerable/armor-broken!
    expect(solo!.baseUlt).toBeCloseTo(145, 1);
    expect(solo!.armorBreakTimer).toBeGreaterThan(2.5);
    expect(solo!.ultSetupTimer).toBeGreaterThan(2.5); // Opening cast plants setup mark

    expect(combo!.baseUlt / solo!.baseUlt).toBeCloseTo(1.25, 2);
    expect(combo!.armorBreakTimer).toBeGreaterThan(2.5);
    expect(combo!.ultSetupTimer).toBe(0); // Payoff cast consumes setup mark without re-chaining

    const hash = combo!.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(combo!.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('wires moxiao into reach_wave_25 milestone, 140-shard unlock, Codex (19/83), ach_hero_roster_12, and RL2-v3 heroIdx=18 round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(STARTER_UNLOCKED_HEROES).not.toContain('moxiao');
    expect(STARTER_UNLOCKED_HEROES).toHaveLength(10);
    expect(getHeroUnlockCost('moxiao')).toBe(140);

    const lockedEntry = getHeroCodexEntries(store.getData()).find((e) => e.id === 'moxiao')!;
    expect(lockedEntry.unlocked).toBe(false);
    expect(lockedEntry.milestone?.id).toBe('reach_wave_25');
    expect(lockedEntry.unlockCost).toBe(140);

    // Reaching Wave 25 unlocks moxiao via milestone
    const simMeta = new RunelineSim(99005, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const baseSnap = simMeta.getSnapshot();
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...baseSnap, phase: 'defeat', wave: 25, stats: { ...baseSnap.stats, enemiesKilled: 260 } },
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796020000000,
    });
    expect(out.newlyUnlockedHeroes).toContain('moxiao');
    expect(store.getUnlockedHeroes()).toContain('moxiao');

    // Direct 140-shard unlock on fresh store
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
      nowMs: 1796020100000,
    }); // 60 + 120 = 180 shards
    const unlockRes = shardStore.unlockHeroWithShards('moxiao');
    expect(unlockRes.ok).toBe(true);
    expect(unlockRes.cost).toBe(140);
    expect(shardStore.getUnlockedHeroes()).toContain('moxiao');

    // Codex discovery + ach_hero_roster_12 unlock with moxiao as 12th hero + reload persistence
    const eleven: HeroId[] = [
      'jinge',
      'chizhu',
      'linyan',
      'yanzhui',
      'luodun',
      'jinsha',
      'hanfeng',
      'bingzhang',
      'shuangxing',
      'qingsuo',
      'xueya',
    ];
    store.recordLiveDiscovery(new RunelineSim(99006, { waveSet: 'm1_full', starterHeroes: eleven.slice(0, 8) }).getSnapshot());
    store.recordLiveDiscovery(new RunelineSim(99007, { waveSet: 'm1_full', starterHeroes: eleven.slice(8, 11) }).getSnapshot());
    const disc12 = store.recordLiveDiscovery(new RunelineSim(99008, { waveSet: 'm1_full', starterHeroes: ['moxiao'] }).getSnapshot());
    expect(disc12.newlyDiscoveredHeroes).toContain('moxiao');
    expect(disc12.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_hero_roster_12');

    const summary = getCodexProgressSummary(store.getData());
    expect(summary.heroes.total).toBe(ALL_HERO_IDS.length);
    expect(summary.totalItems).toBe(
      summary.heroes.total + summary.runes.total + summary.enemies.total + summary.pacts.total,
    );

    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getUnlockedHeroes()).toContain('moxiao');
    expect(reloaded.getData().discoveredHeroes).toContain('moxiao');
    expect(reloaded.getData().unlockedAchievements).toContain('ach_hero_roster_12');

    // RL2-v3 variable-width share code round-trip with moxiao at hero index 18!
    const wireSim = new RunelineSim(99009, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan', 'yingfeng', 'moxiao'],
    });
    const draft = wireSim.getSnapshot().draft!;
    expect(draft.candidates).toContain('moxiao');
    expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: 'moxiao' })).toBe(true);
    for (const h of draft.candidates.filter((id) => id !== 'moxiao').slice(0, 2)) {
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
