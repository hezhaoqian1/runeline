import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_TAGS,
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

describe('Hero #18: xueya (雪鸦 · 寒翎游隼 · 霜/影)', () => {
  it('appends xueya at index 17, brings ALL 6 synergy tags to >=6 heroes, and wires highland fit, UI preview & feather texture', () => {
    expect(ALL_HERO_IDS[17]).toBe('xueya');
    const def = HERO_DEFS.xueya;
    expect(def.name).toBe('雪鸦');
    expect(def.tags).toEqual(['霜', '影']);
    expect(def.canDetectStealth).toBe(true);
    expect(def.silhouette).toBe('feather');
    expect(def.color).toBe('cyan');
    expect(getHeroTerrainFit('xueya', 'highland').fit).toBe('ideal');
    expect(heroTextureKey(def.silhouette, def.color)).toBe('hero_feather_cyan');

    // Every single one of the 6 synergy tags now has >= 6 heroes organically!
    for (const tag of ALL_TAGS) {
      const count = ALL_HERO_IDS.filter((id) => HERO_DEFS[id].tags.includes(tag)).length;
      expect(count).toBeGreaterThanOrEqual(6);
    }

    const draftPrev = computeDraftCandidatePreview('xueya', ['linyan'], 'qingya_trail');
    expect(draftPrev.role).toBe('对空反隐');
    expect(draftPrev.ultShort).toContain('霜羽掠影');
    expect(draftPrev.recTerrain).toBe('highland');
    expect(draftPrev.isDoubleSynergy).toBe(true);

    const cardMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      title: '雪鸦',
      badge: '新英雄',
      color: 'cyan',
      headline: def.passiveDesc,
      subline: def.ultDesc,
      willStarUp: null,
      heroId: 'xueya',
      synergyDeltas: [],
    });
    expect(cardMeta.roleLabel).toBe('对空反隐');
    expect(cardMeta.tags).toEqual(['霜', '影']);
  });

  it('triggers passive 寒翎猎空 (stealth detection, flyer-only 20% basic slow, exact +30% dmg vs flying or slowed targets)', () => {
    // 1) Wave 1 ground target on slot 1 (choke): ground hit does NOT self-slow; when paired with linyan slow, deals exact 1.30x
    const measureGroundHit = (withLinyanSlow: boolean): { normDmg: number; slowedAfter: boolean } => {
      const sim = new RunelineSim(98001, {
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: withLinyanSlow ? ['linyan', 'xueya'] : ['xueya'],
      });
      if (withLinyanSlow) {
        // linyan on slot 0 slows incoming enemies first; xueya on slot 1 (choke) hits slowed enemy
        sim.issueCommand({ type: 'start_wave' });
      } else {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
        sim.issueCommand({ type: 'start_wave' });
      }
      for (let t = 0; t < TICK_RATE * 18; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'xueya' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            const after = sim.getSnapshot().enemies.find((e) => e.id === ev.enemyId);
            if (!before || !after) continue;
            if (withLinyanSlow && before.slowTimer === 0) continue;
            if (!withLinyanSlow && before.slowTimer > 0) continue;
            // Divide out 霜(2) +15% vsControlledDamageMult when linyan + xueya activate 霜(2)
            const synMult = withLinyanSlow ? pre.synergyBonuses.vsControlledDamageMult : 1.0;
            return {
              normDmg: ((ev.amount / synMult) * (100 + before.effectiveArmor)) / 100,
              slowedAfter: after.slowTimer > 0,
            };
          }
        }
      }
      return { normDmg: 0, slowedAfter: false };
    };

    const groundBase = measureGroundHit(false);
    const groundSlowed = measureGroundHit(true);
    expect(groundBase.normDmg).toBeGreaterThan(0);
    expect(groundBase.slowedAfter).toBe(false); // Ground basic hits do NOT self-slow
    expect(groundSlowed.normDmg / groundBase.normDmg).toBeCloseTo(1.3, 2);

    // 2) Wave 3 flying gale_moth on slot 1 (choke): first hit immediately deals +30% AND applies 20% anti-air slow
    const simAir = new RunelineSim(98002, {
      waveSet: 'm1_full',
      startWave: 3,
      enableDraft: false,
      starterHeroes: ['xueya'],
    });
    simAir.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    simAir.issueCommand({ type: 'start_wave' });
    let flyingFirstRaw = 0;
    let flyerSlowed = false;
    for (let t = 0; t < TICK_RATE * 25 && flyingFirstRaw === 0; t++) {
      const pre = simAir.getSnapshot();
      const preById = new Map(pre.enemies.map((e) => [e.id, e]));
      simAir.step(1);
      for (const ev of simAir.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'xueya' && ev.source === 'basic') {
          const before = preById.get(ev.enemyId);
          const after = simAir.getSnapshot().enemies.find((e) => e.id === ev.enemyId);
          if (before && before.isFlying && before.slowTimer === 0) {
            flyingFirstRaw = (ev.amount * (100 + before.effectiveArmor)) / 100;
            flyerSlowed = Boolean(after && after.slowRatio >= 0.199 && after.slowTimer > 1.0);
            break;
          }
        }
      }
    }
    expect(flyingFirstRaw / groundBase.normDmg).toBeCloseTo(1.3, 2);
    expect(flyerSlowed).toBe(true);

    // 3) Wave 4 stealthed mist_shade: xueya directly hits stealthed enemy without 影(2)
    const simStealth = new RunelineSim(98003, {
      waveSet: 'm1_full',
      startWave: 4,
      enableDraft: false,
      starterHeroes: ['xueya'],
    });
    simStealth.issueCommand({ type: 'start_wave' });
    let hitStealthed = false;
    for (let t = 0; t < TICK_RATE * 25 && !hitStealthed; t++) {
      const pre = simStealth.getSnapshot();
      const stealthedIds = new Set(pre.enemies.filter((e) => e.isStealth && e.revealedTimer === 0).map((e) => e.id));
      simStealth.step(1);
      for (const ev of simStealth.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'xueya' && ev.source === 'basic' && stealthedIds.has(ev.enemyId)) {
          hitStealthed = true;
          break;
        }
      }
    }
    expect(hitStealthed).toBe(true);
  });

  it('executes ult 霜羽掠影 (+30% vs flying/stealth, 25% slow, zero freeze, earns Ascension Boss combo payoff) with bit-exact replay', () => {
    // 1) Exact +30% ult damage ratio on flying (gale_moth) & stealthed (mist_shade) vs normal ground (boss_w5_rocklord / ink_runner)
    const measureUltNormalized = (
      startWave: 1 | 3 | 4 | 5,
      targetType: 'boss_w5_rocklord' | 'gale_moth' | 'mist_shade',
      escortClearer = false,
    ): { normDmg: number; slowed: boolean; frozen: boolean } => {
      const sim = new RunelineSim(98004, {
        waveSet: 'm1_full',
        startWave,
        enableDraft: false,
        starterHeroes: escortClearer ? ['jinge', 'jinge', 'jinge', 'xueya'] : ['xueya'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      // Slot 5 is spring on qingya_trail (aoeDamageMult = 1.0, fast charge, keeps xueya out of spawn-gate basic hits)
      sim.issueCommand({ type: 'swap_slot', fromSlot: escortClearer ? 1 : 0, toSlot: 5 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 55; t++) {
        sim.step(1);
        sim.drainEvents();
        const pre = sim.getSnapshot();
        const xy = pre.slots[5];
        if (!xy || xy.energy < xy.maxEnergy || pre.anyBossTelegraph) continue;
        const p = sim.previewUlt(5);
        if (!p || p.hitCount === 0) continue;
        const target = pre.enemies.find(
          (e) =>
            e.type === targetType &&
            e.hp > 0 &&
            Math.hypot(p.x - e.x, p.y - e.y) <= p.radius,
        );
        if (!target) continue;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        const evs = sim.drainEvents();
        const dmg = evs.find(
          (e) => e.type === 'damage' && e.heroId === 'xueya' && e.source === 'ult' && e.enemyId === target.id,
        );
        const afterTarget = sim.getSnapshot().enemies.find((e) => e.id === target.id);
        if (dmg && dmg.type === 'damage') {
          return {
            normDmg: ((dmg.amount / p.damageMult) * (100 + target.effectiveArmor)) / 100,
            // Boss ccResist attenuates effective slow ratio (0.25 * (1 - 0.55 * 0.65) ≈ 0.16)
            slowed: Boolean(afterTarget && afterTarget.slowRatio > 0.14 && afterTarget.slowTimer > 0.5),
            frozen: Boolean(afterTarget && afterTarget.freezeTimer > 0),
          };
        }
      }
      return { normDmg: 0, slowed: false, frozen: true };
    };

    const groundUlt = measureUltNormalized(5, 'boss_w5_rocklord', true);
    const flyingUlt = measureUltNormalized(3, 'gale_moth');
    const stealthUlt = measureUltNormalized(4, 'mist_shade');
    expect(groundUlt.normDmg).toBeCloseTo(155, 1);
    expect(groundUlt.slowed).toBe(true);
    expect(groundUlt.frozen).toBe(false);
    expect(flyingUlt.normDmg / groundUlt.normDmg).toBeCloseTo(1.3, 2);
    expect(stealthUlt.normDmg / groundUlt.normDmg).toBeCloseTo(1.3, 2);
    expect(flyingUlt.frozen).toBe(false);

    // 2) On Ascension (abyss_seal), xueya is NOT isControlUlt -> earns Boss combo exemption after linyan & consumes ultSetupTimer!
    const ascSim = new RunelineSim(98005, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'jinge', 'jinge', 'linyan', 'xueya'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
    });
    ascSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    ascSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    ascSim.issueCommand({ type: 'start_wave' });

    let verifiedComboPayoff = false;
    for (let t = 0; t < TICK_RATE * 60 && !verifiedComboPayoff; t++) {
      ascSim.step(1);
      ascSim.drainEvents();
      const snap = ascSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const ly = snap.slots[5];
      const xy = snap.slots[6];
      if (
        boss &&
        snap.enemies.length === 1 &&
        !snap.anyBossTelegraph &&
        boss.dangerRatio >= 0.42 &&
        ly &&
        xy &&
        ly.energy >= ly.maxEnergy &&
        xy.energy >= xy.maxEnergy
      ) {
        expect(ascSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        const preBossFreeze = ascSim.getSnapshot().enemies.find((e) => e.id === boss.id)!.freezeTimer;
        const xyPre = ascSim.previewUlt(6)!;
        expect(xyPre.ultConflict).toBeUndefined();
        expect(xyPre.grade).toBe('perfect');
        expect(ascSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const afterBoss = ascSim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        expect(afterBoss).toBeDefined();
        // Consumed ultSetupTimer cleanly as burst payoff, applied 25% ult slow, and did NOT add extra freeze
        expect(afterBoss.ultSetupTimer ?? 0).toBe(0);
        expect(afterBoss.freezeTimer).toBeLessThanOrEqual(preBossFreeze + 1e-6);
        expect(afterBoss.slowRatio).toBeGreaterThan(0.14);
        expect(afterBoss.slowTimer).toBeGreaterThan(0.1);
        verifiedComboPayoff = true;
      }
    }
    expect(verifiedComboPayoff).toBe(true);

    const hash = ascSim.getStateHash();
    const ver = RunelineSim.verifyReplay(ascSim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);

    // 3) Overlap discipline: bingzhang's 0.35 slow (2.0s) followed by xueya's weaker 0.25 slow (2.5s) MUST NOT extend 0.35 timer
    const overlapSim = new RunelineSim(98011, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge', 'jinge', 'jinge', 'bingzhang', 'xueya'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge', 'rune_highland_crown'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    overlapSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 });
    overlapSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 });
    overlapSim.issueCommand({ type: 'start_wave' });
    let checkedOverlap = false;
    for (let t = 0; t < TICK_RATE * 55 && !checkedOverlap; t++) {
      overlapSim.step(1);
      overlapSim.drainEvents();
      const snap = overlapSim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const bz = snap.slots[5];
      const xy = snap.slots[6];
      if (
        boss &&
        !snap.anyBossTelegraph &&
        bz &&
        xy &&
        bz.energy >= bz.maxEnergy &&
        xy.energy >= xy.maxEnergy
      ) {
        const bzPre = overlapSim.previewUlt(5);
        const xyPre = overlapSim.previewUlt(6);
        if (
          !bzPre ||
          !xyPre ||
          Math.hypot(bzPre.x - boss.x, bzPre.y - boss.y) > bzPre.radius ||
          Math.hypot(xyPre.x - boss.x, xyPre.y - boss.y) > xyPre.radius
        ) {
          continue;
        }
        expect(overlapSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        const afterBz = overlapSim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        const bzSlowTimer = afterBz.slowTimer;
        const bzSlowRatio = afterBz.slowRatio;
        expect(bzSlowTimer).toBeGreaterThan(0.3);
        expect(overlapSim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const afterXy = overlapSim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        expect(afterXy.slowRatio).toBeCloseTo(bzSlowRatio, 4);
        // Must NOT extend bingzhang's stronger 0.35 slow timer to xueya's longer 2.5s base duration!
        expect(afterXy.slowTimer).toBeLessThanOrEqual(bzSlowTimer + 1e-6);
        checkedOverlap = true;
      }
    }
    expect(checkedOverlap).toBe(true);
  });

  it('wires xueya into reach_wave_15 milestone, 130-shard unlock, Codex (18/82), ach_hero_roster_12, and RL2-v3 heroIdx=17 round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(STARTER_UNLOCKED_HEROES).not.toContain('xueya');
    expect(STARTER_UNLOCKED_HEROES).toHaveLength(10);
    expect(getHeroUnlockCost('xueya')).toBe(130);

    const lockedEntry = getHeroCodexEntries(store.getData()).find((e) => e.id === 'xueya')!;
    expect(lockedEntry.unlocked).toBe(false);
    expect(lockedEntry.milestone?.id).toBe('reach_wave_15');
    expect(lockedEntry.unlockCost).toBe(130);

    // Reaching Wave 15 unlocks xueya via milestone
    const simMeta = new RunelineSim(98006, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const baseSnap = simMeta.getSnapshot();
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...baseSnap, phase: 'defeat', wave: 15, stats: { ...baseSnap.stats, enemiesKilled: 160 } },
      stateHash: simMeta.getStateHash(),
      replay: simMeta.exportReplay(),
      nowMs: 1796010000000,
    });
    expect(out.newlyUnlockedHeroes).toContain('xueya');
    expect(store.getUnlockedHeroes()).toContain('xueya');

    // Direct 130-shard unlock on fresh store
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
      nowMs: 1796010100000,
    }); // 60 + 120 = 180 shards
    const unlockRes = shardStore.unlockHeroWithShards('xueya');
    expect(unlockRes.ok).toBe(true);
    expect(unlockRes.cost).toBe(130);
    expect(shardStore.getUnlockedHeroes()).toContain('xueya');

    // Codex discovery + ach_hero_roster_12 unlock with xueya as 12th hero + reload persistence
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
      'xingren',
      'qingsuo',
    ];
    store.recordLiveDiscovery(new RunelineSim(98007, { waveSet: 'm1_full', starterHeroes: eleven.slice(0, 8) }).getSnapshot());
    store.recordLiveDiscovery(new RunelineSim(98008, { waveSet: 'm1_full', starterHeroes: eleven.slice(8, 11) }).getSnapshot());
    const disc12 = store.recordLiveDiscovery(new RunelineSim(98009, { waveSet: 'm1_full', starterHeroes: ['xueya'] }).getSnapshot());
    expect(disc12.newlyDiscoveredHeroes).toContain('xueya');
    expect(disc12.newlyUnlockedAchievements.map((a) => a.id)).toContain('ach_hero_roster_12');

    const summary = getCodexProgressSummary(store.getData());
    expect(summary.heroes.total).toBe(ALL_HERO_IDS.length);
    expect(summary.totalItems).toBe(
      summary.heroes.total + summary.runes.total + summary.enemies.total + summary.pacts.total,
    );

    const reloaded = new MetaProgressStore(storage);
    expect(reloaded.getUnlockedHeroes()).toContain('xueya');
    expect(reloaded.getData().discoveredHeroes).toContain('xueya');
    expect(reloaded.getData().unlockedAchievements).toContain('ach_hero_roster_12');

    // RL2-v3 variable-width share code round-trip with xueya at hero index 17!
    const wireSim = new RunelineSim(98010, {
      waveSet: 'm1_full',
      enableDraft: true,
      enableRewards: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan', 'hanfeng', 'xueya'],
    });
    const draft = wireSim.getSnapshot().draft!;
    expect(draft.candidates).toContain('xueya');
    expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: 'xueya' })).toBe(true);
    for (const h of draft.candidates.filter((id) => id !== 'xueya').slice(0, 2)) {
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
