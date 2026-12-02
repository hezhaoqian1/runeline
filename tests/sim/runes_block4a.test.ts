import { describe, expect, it } from 'vitest';
import {
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type RuneId,
  type SimSnapshot,
} from '../../src/sim';
import {
  ACHIEVEMENTS,
  MetaProgressStore,
  STARTER_UNLOCKED_RUNES,
  decodeReplayShareCode,
  encodeReplayShareCode,
  getAchievementCodexEntries,
  getCodexProgressSummary,
  getRuneCodexEntries,
  getRuneUnlockCost,
  parseAndVerifyReplayJson,
} from '../../src/meta/storage';
import { computeRewardImpact, getRewardCardMeta } from '../../src/ui/rewardPreview';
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

const BLOCK4A_RUNES: readonly RuneId[] = [
  'rune_sky_hunter',
  'rune_ink_breaker',
  'rune_debuff_surge',
  'rune_boss_slayer',
];

describe('Block 4A: 4 New Tactical Mechanic Runes (40 -> 44) + ach_rune_scholar_30 + RL2-v3 >40-rune wire', () => {
  it('appends the 4 runes cleanly at indices 40..43 with concise copy and wave-aware UI previews', () => {
    expect(ALL_RUNE_IDS.length).toBeGreaterThanOrEqual(44);
    expect(ALL_RUNE_IDS.slice(40, 44)).toEqual(BLOCK4A_RUNES);

    for (const id of BLOCK4A_RUNES) {
      const def = RUNE_DEFS[id];
      expect(def.category).toBe('mechanic');
      expect(def.shortEffect.length).toBeGreaterThan(4);
      expect(def.shortEffect.length).toBeLessThanOrEqual(26);
      const meta = getRewardCardMeta({
        index: 0,
        kind: 'rune',
        runeId: id,
        title: def.name,
        badge: '新符文',
        color: def.color,
        headline: def.shortEffect,
        subline: def.desc,
        willStarUp: null,
        synergyDeltas: [],
      });
      expect(meta.roleLabel).toBe('战术克制');
    }

    // Wave-aware impact pills: W5 Boss + shield (boss_w5_rocklord), W3 flying (gale_moth), debuff hero presence
    const simW5 = new RunelineSim(140001, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['chizhu'], // no debuff hero
    });
    const snapW5 = simW5.getSnapshot();
    const mkChoice = (id: RuneId) => ({
      index: 0,
      kind: 'rune' as const,
      runeId: id,
      title: RUNE_DEFS[id].name,
      badge: '符文',
      color: RUNE_DEFS[id].color,
      headline: RUNE_DEFS[id].shortEffect,
      subline: RUNE_DEFS[id].desc,
      willStarUp: null,
      synergyDeltas: [],
    });
    expect(computeRewardImpact(mkChoice('rune_boss_slayer'), snapW5).text).toContain('下波含首领/精英');
    expect(computeRewardImpact(mkChoice('rune_ink_breaker'), snapW5).text).toContain('下波含墨盾敌');
    expect(computeRewardImpact(mkChoice('rune_debuff_surge'), snapW5).tone).toBe('warn');

    const simW3 = new RunelineSim(140002, {
      waveSet: 'm1_full',
      startWave: 3,
      enableDraft: false,
      starterHeroes: ['jinge', 'moyu'],
    });
    const snapW3 = simW3.getSnapshot();
    expect(computeRewardImpact(mkChoice('rune_sky_hunter'), snapW3).text).toContain('下波含飞行/潜行敌');
    const debuffPill = computeRewardImpact(mkChoice('rune_debuff_surge'), snapW3);
    expect(debuffPill.tone).toBe('good');
    expect(debuffPill.text).toContain('2 名');
  });

  it('applies rune_sky_hunter exact +28% vs flying (1.0x ground) and +18% vs stealth/revealed with bit-exact replay', () => {
    const measureFirstHitOnType = (
      startWave: number,
      targetType: 'gale_moth' | 'ink_runner' | 'mist_shade',
      withRune: boolean,
    ) => {
      // Use linyan (canDetectStealth, 0 crit, no armor pen) on slot 0 (highland)
      const sim = new RunelineSim(140101, {
        waveSet: 'm1_full',
        startWave,
        enableDraft: false,
        starterHeroes: ['linyan'],
        starterRunes: withRune ? ['rune_sky_hunter'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 30; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'linyan' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            if (!before || before.type !== targetType) continue;
            // Clean first hit before slow/freeze triggers linyan's +25% controlled passive
            if (before.slowTimer > 0 || before.freezeTimer > 0) continue;
            return { sim, amount: ev.amount };
          }
        }
      }
      return null;
    };

    const airBase = measureFirstHitOnType(3, 'gale_moth', false)!;
    const airRune = measureFirstHitOnType(3, 'gale_moth', true)!;
    expect(airRune.amount / airBase.amount).toBeCloseTo(1.28, 2);
    // Also verifies +8% globalRangeMult from rune_sky_hunter
    expect(
      airRune.sim.getSnapshot().heroes[0]!.effectiveRange /
        airBase.sim.getSnapshot().heroes[0]!.effectiveRange,
    ).toBeCloseTo(1.08, 2);

    const groundBase = measureFirstHitOnType(1, 'ink_runner', false)!;
    const groundRune = measureFirstHitOnType(1, 'ink_runner', true)!;
    expect(groundRune.amount / groundBase.amount).toBeCloseTo(1.0, 4);

    const stealthBase = measureFirstHitOnType(4, 'mist_shade', false)!;
    const stealthRune = measureFirstHitOnType(4, 'mist_shade', true)!;
    expect(stealthRune.amount / stealthBase.amount).toBeCloseTo(1.18, 2);

    const hash = airRune.sim.getStateHash();
    const ver = RunelineSim.verifyReplay(airRune.sim.exportReplay(), hash);
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('applies rune_ink_breaker exact 1.45x shield shatter (+12% armor pen) on basic and ult hits without amplifying burn shield melt', () => {
    // 1) Basic hit on ward_turtle shield (Wave 6): shieldDrop / evAmount isolates exact shieldFactor (1.45 vs 1.00)
    const measureBasicShieldDrop = (withRune: boolean) => {
      const sim = new RunelineSim(140201, {
        waveSet: 'm1_full',
        startWave: 6,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: withRune ? ['rune_ink_breaker'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            const after = sim.getSnapshot().enemies.find((e) => e.id === ev.enemyId);
            if (!before || !after || before.type !== 'ward_turtle' || before.shield < 80 || after.shield <= 0) {
              continue;
            }
            return {
              shieldFactor: (before.shield - after.shield) / ev.amount,
              evAmount: ev.amount,
              armor: before.effectiveArmor,
            };
          }
        }
      }
      return null;
    };

    const basicBase = measureBasicShieldDrop(false)!;
    const basicRune = measureBasicShieldDrop(true)!;
    expect(basicBase.shieldFactor).toBeCloseTo(1.0, 2);
    expect(basicRune.shieldFactor).toBeCloseTo(1.45, 2);
    // +12% armor penetration also boosts pre-shield hit vs armored ward_turtle (armor 22)
    expect(basicRune.evAmount / basicBase.evAmount).toBeCloseTo(
      (100 + basicBase.armor) / (100 + basicBase.armor * 0.88),
      2,
    );

    // 2) Ult hit on boss_w5_rocklord shield (Wave 5): multiplies ult shatter (1.5x -> 1.5 * 1.45 = 2.175x)
    const measureUltShieldDrop = (withRune: boolean) => {
      // Use linyan (60 base ult dmg) so boss_w5_rocklord's 312.5 shield never overflows
      const sim = new RunelineSim(140202, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['linyan'],
        starterRunes: withRune
          ? ['rune_wave_charge', 'rune_spring_surge', 'rune_ink_breaker']
          : ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // hold basic fire so boss keeps full shield
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const pre = sim.getSnapshot();
        const caster = pre.slots[6];
        const boss = pre.enemies.find((e) => e.isBoss && e.shield > 250);
        if (!caster || !boss || caster.energy < caster.maxEnergy) continue;
        const p = sim.previewUlt(6);
        if (!p || p.grade === 'early') continue;
        if (Math.hypot(boss.x - p.x, boss.y - p.y) > p.radius) continue;
        const preShield = boss.shield;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
        const evs = sim.drainEvents();
        const dmgEv = evs.find((e) => e.type === 'damage' && e.heroId === 'linyan' && e.source === 'ult' && e.enemyId === boss.id);
        const afterBoss = sim.getSnapshot().enemies.find((e) => e.id === boss.id)!;
        if (dmgEv && dmgEv.type === 'damage' && afterBoss.shield > 0) {
          return { shieldFactor: (preShield - afterBoss.shield) / dmgEv.amount };
        }
      }
      return null;
    };

    const ultBase = measureUltShieldDrop(false)!;
    const ultRune = measureUltShieldDrop(true)!;
    expect(ultRune.shieldFactor / ultBase.shieldFactor).toBeCloseTo(1.45, 2);

    // 3) Burn tick on boss_w5_rocklord shield is NOT amplified by shieldDamageBonus (isDirectHit = false -> exact 1.0x shieldFactor)
    const measureBurnShieldFactor = () => {
      const sim = new RunelineSim(140203, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu'],
        starterRunes: ['rune_ink_breaker'],
      });
      sim.issueCommand({ type: 'start_wave' });
      let windowShieldDrop = 0;
      for (let t = 0; t < TICK_RATE * 25; t++) {
        const pre = sim.getSnapshot();
        const bossBefore = pre.enemies.find((e) => e.isBoss && e.shield > 120 && e.burnTimer > 0.5);
        sim.step(1);
        const evs = sim.drainEvents();
        if (!bossBefore) {
          windowShieldDrop = 0;
          continue;
        }
        const bossAfter = sim.getSnapshot().enemies.find((e) => e.id === bossBefore.id);
        if (!bossAfter) continue;
        const anyNonBurnHit = evs.some(
          (e) => e.type === 'damage' && e.source !== 'burn' && e.enemyId === bossBefore.id,
        );
        const burnEv = evs.find(
          (e) => e.type === 'damage' && e.source === 'burn' && e.enemyId === bossBefore.id,
        );
        if (anyNonBurnHit) {
          windowShieldDrop = 0;
          continue;
        }
        windowShieldDrop += bossBefore.shield - bossAfter.shield;
        if (burnEv && burnEv.type === 'damage' && windowShieldDrop > 0) {
          return windowShieldDrop / burnEv.amount;
        }
      }
      return null;
    };
    const burnFactor = measureBurnShieldFactor()!;
    expect(burnFactor).toBeCloseTo(1.0, 2);
  });

  it('applies rune_debuff_surge exact +14% vs debuffed targets (1.0x clean) and rune_boss_slayer exact +20% vs Boss & Elite (1.0x regular)', () => {
    // 1) rune_debuff_surge: moyu applies 15% basic vuln -> 1st hit clean (1.0x), 2nd hit debuffed (1.14x)!
    const measureMoyuHits = (withRune: boolean) => {
      const sim = new RunelineSim(140301, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['moyu'],
        starterRunes: withRune ? ['rune_debuff_surge'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let cleanHit: number | null = null;
      let debuffedHit: number | null = null;
      for (let t = 0; t < TICK_RATE * 25 && (cleanHit === null || debuffedHit === null); t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'moyu' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            if (!before || before.type !== 'stone_brute') continue;
            if (before.vulnTimer === 0 && cleanHit === null) {
              cleanHit = ev.amount;
            } else if (before.vulnTimer > 0 && debuffedHit === null) {
              debuffedHit = ev.amount;
            }
          }
        }
      }
      return { cleanHit, debuffedHit };
    };

    const debuffBase = measureMoyuHits(false);
    const debuffRune = measureMoyuHits(true);
    expect(debuffRune.cleanHit! / debuffBase.cleanHit!).toBeCloseTo(1.0, 4);
    expect(debuffRune.debuffedHit! / debuffBase.debuffedHit!).toBeCloseTo(1.14, 2);

    // 2) rune_boss_slayer: exact 1.20x vs boss_w5_rocklord (W5) & elite_warden (W13), exact 1.0x vs stone_brute (W2)
    const measureBossSlayerHit = (
      startWave: number,
      targetType: 'boss_w5_rocklord' | 'elite_warden' | 'stone_brute',
      withRune: boolean,
    ) => {
      const sim = new RunelineSim(140302, {
        waveSet: 'm1_full',
        startWave,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: withRune ? ['rune_boss_slayer'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 35; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const before = preById.get(ev.enemyId);
            if (!before || before.type !== targetType) continue;
            return ev.amount;
          }
        }
      }
      return null;
    };

    expect(measureBossSlayerHit(5, 'boss_w5_rocklord', true)! / measureBossSlayerHit(5, 'boss_w5_rocklord', false)!).toBeCloseTo(1.2, 2);
    expect(measureBossSlayerHit(13, 'elite_warden', true)! / measureBossSlayerHit(13, 'elite_warden', false)!).toBeCloseTo(1.2, 2);
    expect(measureBossSlayerHit(2, 'stone_brute', true)! / measureBossSlayerHit(2, 'stone_brute', false)!).toBeCloseTo(1.0, 4);
  });

  it('wires unlocks (24 starter / 20 locked), Codex (44/88), ach_rune_scholar_30 (+50 shards) persistence, and RL2-v3 >40-rune round-trip', () => {
    const storage = new MemoryStorage();
    const store = new MetaProgressStore(storage);

    expect(STARTER_UNLOCKED_RUNES).toHaveLength(24);
    for (const id of BLOCK4A_RUNES) {
      expect(STARTER_UNLOCKED_RUNES).not.toContain(id);
      expect(getRuneUnlockCost(id)).toBeGreaterThanOrEqual(70);
      const entry = getRuneCodexEntries(store.getData()).find((r) => r.id === id)!;
      expect(entry.unlocked).toBe(false);
      expect(entry.milestone).toBeDefined();
    }

    // Unlock rune_sky_hunter via Ink Shards (starter 60 + 25 = 85 -> buy for 70 -> 15 left)
    const simBase = new RunelineSim(140401, { waveSet: 'm1_full', starterHeroes: ['jinge', 'chizhu', 'linyan'] });
    const snapBase = simBase.getSnapshot();
    const runOut = store.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...snapBase, phase: 'defeat', wave: 2, totalWaves: 30, baseHp: 0 },
      stateHash: simBase.getStateHash(),
      replay: simBase.exportReplay(),
      nowMs: 1796100000000,
    });
    expect(runOut.inkShardsEarned).toBeGreaterThanOrEqual(20);
    const buyRes = store.unlockRuneWithShards('rune_sky_hunter');
    expect(buyRes.ok).toBe(true);
    expect(buyRes.cost).toBe(70);
    expect(store.getUnlockedRunes()).toContain('rune_sky_hunter');

    // ach_rune_scholar_30: 29 runes -> NOT unlocked; 30th rune (including Block 4A runes) -> unlocks +50 shards!
    const snap29: SimSnapshot = { ...snapBase, runes: ALL_RUNE_IDS.slice(0, 29) };
    const disc29 = store.recordLiveDiscovery(snap29);
    expect(disc29.newlyUnlockedAchievements.some((a) => a.id === 'ach_rune_scholar_30')).toBe(false);
    const prog29 = getAchievementCodexEntries(store.getData()).find((a) => a.def.id === 'ach_rune_scholar_30')!;
    expect(prog29.unlocked).toBe(false);
    expect(prog29.progressText).toBe('已点亮 29 / 30 枚符文');

    const snap30: SimSnapshot = { ...snapBase, runes: [...ALL_RUNE_IDS.slice(0, 29), 'rune_sky_hunter'] };
    const disc30 = store.recordLiveDiscovery(snap30);
    expect(disc30.newlyUnlockedAchievements.some((a) => a.id === 'ach_rune_scholar_30')).toBe(true);
    expect(disc30.achievementShardsEarned).toBe(50);

    // Reload persistence + Codex summary (44 runes / 88 total / 19 achievements)
    const reloaded = new MetaProgressStore(storage);
    const summary = getCodexProgressSummary(reloaded.getData());
    expect(summary.runes.total).toBeGreaterThanOrEqual(44);
    expect(summary.runes.discovered).toBe(30);
    expect(summary.totalItems).toBeGreaterThanOrEqual(88);
    expect(summary.achievementsTotal).toBe(ACHIEVEMENTS.length);
    expect(reloaded.getData().unlockedAchievements).toContain('ach_rune_scholar_30');
    expect(reloaded.getData().discoveredRunes).toContain('rune_sky_hunter');
    expect(reloaded.getUnlockedRunes()).toContain('rune_sky_hunter');

    // RL2-v3 >40-rune wire round-trip (44 runes = 6-byte bitmap covering rune indices 40..43)
    const simWire = new RunelineSim(140402, {
      mapId: 'star_summit',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      unlockedHeroes: [...ALL_HERO_IDS],
      unlockedRunes: [...ALL_RUNE_IDS],
    });
    simWire.issueCommand({ type: 'start_wave' });
    simWire.step(TICK_RATE * 2);
    const hash = simWire.getStateHash();
    const code = encodeReplayShareCode(simWire.exportReplay(), hash);
    expect(code.startsWith('RL2-')).toBe(true);
    const decoded = decodeReplayShareCode(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.bundle.replay.options?.unlockedRunes).toEqual(ALL_RUNE_IDS);
    }
    const verified = parseAndVerifyReplayJson(code, hash);
    expect(verified.ok).toBe(true);
    expect(verified.hashMatched).toBe(true);
  });
});
