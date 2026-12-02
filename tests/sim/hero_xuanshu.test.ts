import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_TAGS,
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  getHeroTerrainFit,
  type SimSnapshot,
  type TerrainType,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  MetaProgressStore,
  STARTER_UNLOCKED_HEROES,
  encodeReplayShareCode,
  getCodexProgressSummary,
  getDailyChallengeConfig,
  getHeroCodexEntries,
  getHeroUnlockCost,
  parseAndVerifyReplayJson,
  validateDailyReplayConfig,
} from '../../src/meta/storage';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import { SettingsStore } from '../../src/meta/settings';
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

describe('Hero #21: xuanshu (璇枢 · 凝星冰枢 · 霜/星 · 隘口核)', () => {
  it('appends xuanshu at index 20 (21-hero roster) completing exact 7-7-7-7-7-7 tag symmetry & 7-7-7 ideal terrain symmetry', () => {
    expect(ALL_HERO_IDS[20]).toBe('xuanshu');
    expect(ALL_HERO_IDS).toHaveLength(21);

    // Exact 6x7 tag symmetry across [焰, 霜, 锋, 盾, 星, 影]
    const tagCounts = Object.fromEntries(ALL_TAGS.map((t) => [t, 0])) as Record<string, number>;
    const idealTerrainCounts: Record<TerrainType, number> = { highland: 0, choke: 0, spring: 0 };
    for (const id of ALL_HERO_IDS) {
      const def = HERO_DEFS[id];
      for (const tag of def.tags) tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
      for (const ter of ['highland', 'choke', 'spring'] as const) {
        if (getHeroTerrainFit(id, ter).fit === 'ideal') idealTerrainCounts[ter] += 1;
      }
    }
    for (const tag of ALL_TAGS) {
      expect(tagCounts[tag], `tag ${tag} should appear on exactly 7 heroes`).toBe(7);
    }
    expect(idealTerrainCounts).toEqual({ highland: 7, choke: 7, spring: 7 });

    const def = HERO_DEFS.xuanshu;
    expect(def.name).toBe('璇枢');
    expect(def.tags).toEqual(['霜', '星']);
    expect(def.silhouette).toBe('astrolabe');
    expect(def.color).toBe('cyan');
    expect(getHeroTerrainFit('xuanshu', 'choke').fit).toBe('ideal');
    expect(heroTextureKey(def.silhouette, def.color)).toBe('hero_astrolabe_cyan');

    const draftPrev = computeDraftCandidatePreview('xuanshu', ['shuangxing'], 'mirror_crossing');
    expect(draftPrev.role).toBe('霜星收割');
    expect(draftPrev.ultShort).toContain('璇玑落寒');
    expect(draftPrev.recTerrain).toBe('choke');
    expect(draftPrev.isDoubleSynergy).toBe(true);

    const cardMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      title: '璇枢',
      badge: '新英雄',
      color: 'cyan',
      headline: def.passiveDesc,
      subline: def.ultDesc,
      willStarUp: null,
      heroId: 'xuanshu',
      synergyDeltas: [],
    });
    expect(cardMeta.roleLabel).toBe('霜星收割');
    expect(cardMeta.tags).toEqual(['霜', '星']);
  });

  it('triggers passive 霜星折射 (22% splash slow + exact +28% dmg & 35% armor pen vs controlled or shielded targets)', () => {
    // Wave 1 has armored stone_brute (armor=48, 0 shield) -> Hit #1 is uncontrolled (normal dmg + applies 22% slow),
    // Hit #2 hits the now-slowed stone_brute with +28% dmg AND 35% armor pen!
    const sim = new RunelineSim(130101, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['xuanshu'],
    });
    sim.issueCommand({ type: 'start_wave' });

    const bruteHits: { dealt: number; wasSlowed: boolean; effectiveArmor: number; afterSlowTimer: number }[] = [];
    let targetBruteId: number | null = null;
    for (let t = 0; t < TICK_RATE * 25 && bruteHits.length < 2; t++) {
      const pre = sim.getSnapshot();
      const preById = new Map(pre.enemies.map((e) => [e.id, e]));
      sim.step(1);
      for (const ev of sim.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'xuanshu' && ev.source === 'basic') {
          const before = preById.get(ev.enemyId);
          if (!before || before.type !== 'stone_brute') continue;
          if (targetBruteId === null) targetBruteId = before.id;
          if (before.id !== targetBruteId) continue;
          const after = sim.getSnapshot().enemies.find((e) => e.id === before.id);
          bruteHits.push({
            dealt: ev.amount,
            wasSlowed: before.slowTimer > 0 || before.freezeTimer > 0,
            effectiveArmor: before.effectiveArmor,
            afterSlowTimer: after?.slowTimer ?? 0,
          });
        }
      }
    }

    expect(bruteHits.length).toBeGreaterThanOrEqual(2);
    const first = bruteHits[0]!;
    const second = bruteHits[1]!;
    expect(first.wasSlowed).toBe(false);
    expect(first.afterSlowTimer).toBeGreaterThan(0.5);
    expect(second.wasSlowed).toBe(true);

    // Exact math check: Hit #1 uses full armor (100/(100+48)), Hit #2 uses +28% dmg & 35% armor pen (100/(100+48*0.65))
    const expectedBase = HERO_DEFS.xuanshu.damage * (100 / (100 + first.effectiveArmor));
    const expectedAmped =
      HERO_DEFS.xuanshu.damage * 1.28 * (100 / (100 + second.effectiveArmor * (1 - 0.35)));
    expect(first.dealt).toBeCloseTo(expectedBase, 2);
    expect(second.dealt).toBeCloseTo(expectedAmped, 2);
    expect(second.dealt / first.dealt).toBeGreaterThan(1.42);

    // Shielded target (Wave 5 boss_w5_rocklord with active 25% barrier shield, uncontrolled) also triggers +28% dmg & 35% armor pen!
    const simShield = new RunelineSim(130102, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['xuanshu'],
    });
    simShield.issueCommand({ type: 'start_wave' });
    let shieldHit: { dealt: number; effectiveArmor: number } | null = null;
    for (let t = 0; t < TICK_RATE * 25 && !shieldHit; t++) {
      const pre = simShield.getSnapshot();
      const preById = new Map(pre.enemies.map((e) => [e.id, e]));
      simShield.step(1);
      for (const ev of simShield.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'xuanshu' && ev.source === 'basic') {
          const before = preById.get(ev.enemyId);
          if (!before || before.shield <= 0 || before.slowTimer > 0 || before.freezeTimer > 0) continue;
          shieldHit = { dealt: ev.amount, effectiveArmor: before.effectiveArmor };
          break;
        }
      }
    }
    expect(shieldHit).not.toBeNull();
    const expectedShieldDmg =
      HERO_DEFS.xuanshu.damage * 1.28 * (100 / (100 + shieldHit!.effectiveArmor * (1 - 0.35)));
    expect(shieldHit!.dealt).toBeCloseTo(expectedShieldDmg, 2);
  });

  it('executes ult 璇玑落寒 (controlled +35% armor-ignore +0.25 shatter +18 self refund +5 ally energy, blocked on early) with preview parity & bit-exact replay', () => {
    // 1) Controlled combo cast (linyan freeze -> xuanshu non-early payoff):
    //    verifies previewUlt.refundEnergy parity, +18 self refund, +5 ally energy, armor-ignore 1.35x burst, and bit-exact replay!
    const simCombo = new RunelineSim(130201, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['linyan', 'xuanshu', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    // Put xuanshu on slot 1 (choke), linyan on slot 2 (spring), jinge on slot 0 (highland)
    simCombo.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
    // Now slot 0=jinge, slot 1=xuanshu, slot 2=linyan -> swap jinge(0) & linyan(2) already happened? Check!
    // Starter order: 0: linyan, 1: xuanshu, 2: jinge -> after [0,2]: 0: jinge, 1: xuanshu (choke), 2: linyan (spring)
    simCombo.issueCommand({ type: 'start_wave' });

    let comboTested = false;
    for (let t = 0; t < TICK_RATE * 35; t++) {
      const snap = simCombo.getSnapshot();
      const linyan = snap.slots[2];
      const xuanshu = snap.slots[1];
      const jinge = snap.slots[0];
      if (
        linyan &&
        xuanshu &&
        jinge &&
        linyan.energy >= linyan.maxEnergy &&
        xuanshu.energy >= xuanshu.maxEnergy &&
        snap.enemies.length >= 6
      ) {
        // Dump jinge first or ensure jinge has room to observe +5 ally energy grant
        const linyanPrev = simCombo.previewUlt(2);
        if (linyanPrev && linyanPrev.grade !== 'early' && linyanPrev.hitCount >= 3) {
          expect(simCombo.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
          // Also spend jinge (#0) earlier? No: ensure jinge (#0) is below 100 energy by checking linyan (#2)
          // and verifying both allies when below cap; let's dump jinge first if full or pick a clean non-full ally!
          const preCastSnap = simCombo.getSnapshot();
          const linyanEnergyBefore = preCastSnap.slots[2]!.energy;
          const xuanshuPrev = simCombo.previewUlt(1);
          expect(xuanshuPrev).not.toBeNull();
          expect(xuanshuPrev!.grade).not.toBe('early');
          // Preview must include xuanshu's +18 controlled refund (at least 18, or 18 + 10 perfect = 28!)
          expect(xuanshuPrev!.refundEnergy).toBeGreaterThanOrEqual(18);

          const xuanshuOvercharge = Math.max(0, preCastSnap.slots[1]!.energy - 100);
          simCombo.drainEvents();
          expect(simCombo.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
          const postCastSnap = simCombo.getSnapshot();
          const postEvents = simCombo.drainEvents();

          // Exact refund parity (post energy >= overcharge + preview refundEnergy, allowing kill energy if any died)
          expect(postCastSnap.slots[1]!.energy).toBeGreaterThanOrEqual(
            xuanshuOvercharge + xuanshuPrev!.refundEnergy - 0.1,
          );
          // Unconditional ally energy check: linyan (#2) just cast ult (energy ~0..30) and must receive >= +5 ally energy
          expect(linyanEnergyBefore).toBeLessThan(80);
          expect(postCastSnap.slots[2]!.energy - linyanEnergyBefore).toBeGreaterThanOrEqual(4.9);

          // Verify 35% ult slow applied on surviving hit enemies inside radius (via dedicated ultSlow channel!)
          const xuanshuUltDamages = postEvents.filter(
            (e): e is Extract<typeof e, { type: 'damage' }> =>
              e.type === 'damage' && e.heroId === 'xuanshu' && e.source === 'ult',
          );
          expect(xuanshuUltDamages.length).toBeGreaterThanOrEqual(3);
          const hitEnemyIds = new Set(xuanshuUltDamages.map((e) => e.enemyId));
          const slowedSurvivor = postCastSnap.enemies.find(
            (e) => hitEnemyIds.has(e.id) && e.slowRatio >= 0.349,
          );
          expect(slowedSurvivor).toBeDefined();
          comboTested = true;
          break;
        }
      }
      simCombo.step(1);
    }
    expect(comboTested).toBe(true);

    // 1b) Controlled vs uncontrolled ult damage on armored stone_brute (Wave 1, armor=48, 0 shield, solo xuanshu -> zero synergy confounder!):
    //     uncontrolled hit takes full armor (145 * 100/148), while pre-slowed hit gets 1.35x AND armor-ignore (145 * 1.35)!
    const measureControlledVsUncontrolledUlt = (wantPreControlled: boolean) => {
      const simU = new RunelineSim(130210, {
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: ['xuanshu'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      });
      // Slot 6 (rear highland): brutes reach mid-path untouched (uncontrolled); Slot 0 (entry highland): xuanshu slows brutes first!
      const slot = wantPreControlled ? 0 : 6;
      if (slot !== 0) {
        simU.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slot });
      }
      simU.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 50; t++) {
        const snap = simU.getSnapshot();
        const xh = snap.slots[slot];
        const prev = xh && xh.energy >= xh.maxEnergy ? simU.previewUlt(slot) : null;
        if (prev && prev.grade !== 'early') {
          const rSq = prev.radius * prev.radius;
          const hasMatchingBruteInRadius = snap.enemies.some((e) => {
            if (e.type !== 'stone_brute') return false;
            const dx = e.x - prev.x;
            const dy = e.y - prev.y;
            if (dx * dx + dy * dy > rSq) return false;
            const isCtrl = e.slowTimer > 0 || e.freezeTimer > 0;
            return isCtrl === wantPreControlled;
          });
          if (hasMatchingBruteInRadius) {
            const preById = new Map(snap.enemies.map((e) => [e.id, e]));
            simU.drainEvents();
            simU.issueCommand({ type: 'cast_ult', slotIndex: slot });
            for (const ev of simU.drainEvents()) {
              if (ev.type === 'damage' && ev.heroId === 'xuanshu' && ev.source === 'ult') {
                const b = preById.get(ev.enemyId);
                if (!b || b.type !== 'stone_brute') continue;
                const isCtrl = b.slowTimer > 0 || b.freezeTimer > 0;
                if (isCtrl !== wantPreControlled) continue;
                const afterB = simU.getSnapshot().enemies.find((e) => e.id === b.id);
                return {
                  normPerMult: ev.amount / prev.damageMult,
                  armor: b.effectiveArmor,
                  grade: prev.grade,
                  afterSlowRatio: afterB?.slowRatio ?? 0,
                };
              }
            }
          }
        }
        simU.step(1);
      }
      return null;
    };
    const unctrlUlt = measureControlledVsUncontrolledUlt(false);
    const ctrlUlt = measureControlledVsUncontrolledUlt(true);
    expect(unctrlUlt).not.toBeNull();
    expect(ctrlUlt).not.toBeNull();
    // Uncontrolled: 145 * (100/(100+48)) = 97.97; Controlled: 145 * 1.35 * 1.0 (armor ignored!) = 195.75 (~2.00x!)
    expect(unctrlUlt!.normPerMult).toBeCloseTo(145 * (100 / (100 + unctrlUlt!.armor)), 1);
    expect(unctrlUlt!.afterSlowRatio).toBeCloseTo(0.35, 3); // Isolated solo xuanshu ult slow verified at exact 35%!
    expect(ctrlUlt!.normPerMult).toBeCloseTo(145 * 1.35, 1);

    // 1c) Non-early +0.25 shield shatter bonus check on shielded boss_w5_rocklord (baseShatter 1.5 -> 1.75 on good, 2.0 -> 2.25 on perfect):
    const simShatter = new RunelineSim(130211, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['xuanshu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    simShatter.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
    simShatter.issueCommand({ type: 'start_wave' });
    let shatterChecked = false;
    for (let t = 0; t < TICK_RATE * 50; t++) {
      const snap = simShatter.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss && e.shield > 300);
      const xh = snap.slots[6];
      if (boss && xh && xh.energy >= xh.maxEnergy) {
        const prev = simShatter.previewUlt(6);
        const bossInRadius =
          prev !== null &&
          (boss.x - prev.x) * (boss.x - prev.x) + (boss.y - prev.y) * (boss.y - prev.y) <=
            prev.radius * prev.radius;
        if (prev && bossInRadius && prev.grade !== 'early' && !prev.ultConflict) {
          const shieldBefore = boss.shield;
          const baseShatter = prev.grade === 'perfect' ? 2.0 : 1.5;
          const expectedHpDmg = 145 * prev.damageMult * (100 / (100 + boss.effectiveArmor));
          simShatter.issueCommand({ type: 'cast_ult', slotIndex: 6 });
          const bossAfter = simShatter.getSnapshot().enemies.find((e) => e.id === boss.id);
          expect(bossAfter).toBeDefined();
          const shieldDelta = shieldBefore - bossAfter!.shield;
          // Exact +0.25 additive shatter multiplier verified (baseShatter + 0.25)
          expect(shieldDelta).toBeCloseTo(expectedHpDmg * (baseShatter + 0.25), 1);
          shatterChecked = true;
          break;
        }
      }
      simShatter.step(1);
    }
    expect(shatterChecked).toBe(true);

    // Bit-exact deterministic replay verification
    simCombo.step(TICK_RATE * 2);
    const replay = simCombo.exportReplay();
    const hash = simCombo.getStateHash();
    const verified = RunelineSim.verifyReplay(replay, hash);
    expect(verified.hashMatched).toBe(true);

    // 2) Early blind-spam cast on 1 fresh uncontrolled enemy forfeits self-refund AND ally energy!
    const simEarly = new RunelineSim(130202, {
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['xuanshu', 'jinge'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    simEarly.issueCommand({ type: 'start_wave' });
    let earlyTested = false;
    for (let t = 0; t < TICK_RATE * 15; t++) {
      const snap = simEarly.getSnapshot();
      const xh = snap.slots[0];
      if (xh && xh.energy >= xh.maxEnergy && snap.enemies.length >= 1) {
        const prev = simEarly.previewUlt(0);
        if (prev && prev.grade === 'early') {
          expect(prev.refundEnergy).toBe(0);
          const jingeBefore = snap.slots[1]!.energy;
          expect(simEarly.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          const after = simEarly.getSnapshot();
          expect(after.slots[0]!.energy).toBeLessThan(5); // 0 self-refund!
          expect(after.slots[1]!.energy - jingeBefore).toBeCloseTo(0, 3); // 0 ally energy!
          earlyTested = true;
          break;
        }
      }
      simEarly.step(1);
    }
    expect(earlyTested).toBe(true);
  });

  it('integrates MetaProgressStore (clear_boss_5 unlock, 100-shard unlock, 97-item codex, RL2-v3 wire index 20 & legacy 20-hero daily compat)', () => {
    expect(STARTER_UNLOCKED_HEROES).not.toContain('xuanshu');
    expect(getHeroUnlockCost('xuanshu')).toBe(100);

    // 1) Milestone unlock via clear_boss_5 (passing Wave 5)
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);
    const sim = new RunelineSim(130301, {
      waveSet: 'm1_full',
      startWave: 6,
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const baseSnap = sim.getSnapshot();
    const snapW6: SimSnapshot = {
      ...baseSnap,
      phase: 'defeat',
      wave: 6,
      baseHp: 0,
      stats: { ...baseSnap.stats, enemiesKilled: 40, ultCasts: 6, perfectUlts: 3 },
    };
    const out = store.recordCompletedRun({
      mode: 'standard',
      snapshot: snapW6,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1796050000000,
    });
    expect(out.newlyUnlockedHeroes).toContain('xuanshu');
    expect(store.getUnlockedHeroes()).toContain('xuanshu');

    // 2) Alternative direct 100-shard unlock
    const shardStore = new MetaProgressStore(new MemoryStorage());
    const snapForShards: SimSnapshot = {
      ...baseSnap,
      phase: 'defeat',
      wave: 4,
      baseHp: 0,
      stats: { ...baseSnap.stats, enemiesKilled: 35, ultCasts: 5, perfectUlts: 5 },
    };
    shardStore.recordCompletedRun({
      mode: 'standard',
      snapshot: snapForShards,
      stateHash: sim.getStateHash(),
      replay: sim.exportReplay(),
      nowMs: 1796050100000,
    });
    const buyRes = shardStore.unlockHeroWithShards('xuanshu');
    expect(buyRes.ok).toBe(true);
    expect(shardStore.getUnlockedHeroes()).toContain('xuanshu');

    // 3) Codex discovery + 97-item summary + persistence reload
    const discSnap: SimSnapshot = {
      ...baseSnap,
      heroes: [
        ...baseSnap.heroes,
        {
          ...baseSnap.heroes[0]!,
          instanceId: 99,
          id: 'xuanshu',
          slotIndex: 5,
        },
      ],
    };
    store.recordLiveDiscovery(discSnap);
    const reloaded = new MetaProgressStore(storage);
    const summary = getCodexProgressSummary(reloaded.getData());
    expect(summary.heroes.total).toBe(21);
    expect(summary.totalItems).toBeGreaterThanOrEqual(97);
    expect(summary.achievementsTotal).toBe(ACHIEVEMENTS.length);
    expect(getHeroCodexEntries(reloaded.getData()).find((e) => e.id === 'xuanshu')?.discovered).toBe(
      true,
    );

    // 4) RL2-v3 variable-width share-code round-trip with xuanshu at hero index 20!
    const wireSim = new RunelineSim(130302, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan', 'shuangxing', 'xuanshu'],
    });
    const draft = wireSim.getSnapshot().draft;
    expect(draft?.candidates).toContain('xuanshu');
    expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: 'xuanshu' })).toBe(true);
    for (const h of draft!.candidates.filter((id) => id !== 'xuanshu').slice(0, 2)) {
      expect(wireSim.issueCommand({ type: 'pick_draft_hero', heroId: h })).toBe(true);
    }
    wireSim.issueCommand({ type: 'start_wave' });
    wireSim.step(TICK_RATE * 3);
    const wireReplay = wireSim.exportReplay();
    const wireHash = wireSim.getStateHash();
    const code = encodeReplayShareCode(wireReplay, wireHash);
    const verified = parseAndVerifyReplayJson(code);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);

    // 5) Legacy 20-hero daily challenge replay remains accepted under allowLegacyCatalogPool
    const dailyDate = '2026-12-02';
    const dCfg = getDailyChallengeConfig(dailyDate);
    const legacy20DailyReplay = {
      seed: dCfg.seed,
      totalTicks: 60,
      commands: [],
      options: {
        mapId: dCfg.mapId,
        difficulty: 'normal' as const,
        waveSet: 'm1_full' as const,
        enableDraft: true,
        enableRewards: true,
        unlockedHeroes: ALL_HERO_IDS.slice(0, 20),
      },
    };
    expect(
      validateDailyReplayConfig(dailyDate, legacy20DailyReplay, { allowLegacyCatalogPool: true }).ok,
    ).toBe(true);
    expect(
      validateDailyReplayConfig(dailyDate, legacy20DailyReplay, { allowLegacyCatalogPool: false })
        .ok,
    ).toBe(false);

    // 6) Legacy 20/20 backup with unlocked ach_hero_roster_all preserves unlock without revocation,
    //    while an un-unlocked 20/21 save requires discovering xuanshu before triggering ach_hero_roster_all.
    const legacy20Heroes = ALL_HERO_IDS.slice(0, 20);
    const settingsStore = new SettingsStore(new MemoryStorage());
    const mastered20Meta = {
      ...store.getData(),
      discoveredHeroes: [...legacy20Heroes],
      unlockedAchievements: ['ach_hero_roster_all'] as const,
    };
    const mastered20Json = exportSaveBackupJson(
      mastered20Meta as unknown as ReturnType<MetaProgressStore['getData']>,
      settingsStore.get(),
      1796050200000,
    );
    expect(validateAndParseSaveBackup(mastered20Json).ok).toBe(true);
    const masteredStorage = new MemoryStorage();
    const masteredStore = new MetaProgressStore(masteredStorage);
    expect(
      importSaveBackupAtomic(mastered20Json, masteredStore, new SettingsStore(masteredStorage)).ok,
    ).toBe(true);
    expect(masteredStore.getData().unlockedAchievements).toContain('ach_hero_roster_all');

    const unmastered20Meta = {
      ...store.getData(),
      discoveredHeroes: [...legacy20Heroes],
      unlockedAchievements: [] as const,
    };
    const unmastered20Json = exportSaveBackupJson(
      unmastered20Meta as unknown as ReturnType<MetaProgressStore['getData']>,
      settingsStore.get(),
      1796050300000,
    );
    const unmasteredStorage = new MemoryStorage();
    const unmasteredStore = new MetaProgressStore(unmasteredStorage);
    expect(
      importSaveBackupAtomic(
        unmastered20Json,
        unmasteredStore,
        new SettingsStore(unmasteredStorage),
      ).ok,
    ).toBe(true);
    const discStill20 = unmasteredStore.recordLiveDiscovery(baseSnap);
    expect(discStill20.newlyUnlockedAchievements.some((a) => a.id === 'ach_hero_roster_all')).toBe(
      false,
    );
    const discNow21 = unmasteredStore.recordLiveDiscovery(discSnap);
    expect(discNow21.newlyUnlockedAchievements.some((a) => a.id === 'ach_hero_roster_all')).toBe(
      true,
    );
  });
});
