import {
  HERO_DEFS,
  getHeroTerrainFit,
  getMapDef,
  type HeroId,
  type MapId,
  type SimEvent,
  type SimSnapshot,
  type UltPreview,
} from '../sim';
import {
  DEFAULT_KEYBINDINGS,
  REWARD_KEY_ACTIONS,
  SLOT_KEY_ACTIONS,
  formatKeyCodeLabel,
  type KeyBindings,
} from '../meta/settings';
import { computeDraftCandidatePreview, recommendedTerrainType } from './rewardPreview';
import { SETUP_ULT_HERO_IDS, getBossBreakerHotkeys } from './tacticalFeedback';

export type GuideStepId =
  | 'draft'
  | 'terrain'
  | 'manual_ult'
  | 'reward_star'
  | 'boss_interrupt';

export type GuidePlacement = 'sky' | 'modal' | 'boss-sky';
export type GuideTone = 'normal' | 'perfect' | 'danger';

export interface GuideTip {
  readonly id: GuideStepId;
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly title: string;
  readonly message: string;
  readonly tone: GuideTone;
  readonly placement: GuidePlacement;
  readonly primaryAction?: {
    readonly kind: 'start_wave';
    readonly label: string;
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

interface PersistedGuideState {
  dismissed: boolean;
  welcomeSeen?: boolean;
  completed: GuideStepId[];
}

const STORAGE_KEY = 'runeline.onboarding.v1';
const ALL_STEPS: readonly GuideStepId[] = [
  'draft',
  'terrain',
  'manual_ult',
  'reward_star',
  'boss_interrupt',
];

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access failures in restricted environments
  }
  return null;
}

/**
 * Picks one synergy-friendly starter hero from the 5-hero opening draft so a first-time player
 * gets an immediate visual anchor without removing freedom of choice.
 */
export function pickRecommendedDraftHero(
  candidates: readonly HeroId[],
  picked: readonly HeroId[],
  mapId: MapId,
): HeroId | null {
  const unpicked = candidates.filter((id) => !picked.includes(id));
  if (unpicked.length === 0) return null;

  if (picked.length === 0) {
    // Count how many candidates share each tag so the recommended first pick can easily form a 2-tier synergy
    const tagFreq = new Map<string, number>();
    for (const id of unpicked) {
      for (const tag of HERO_DEFS[id].tags) {
        tagFreq.set(tag, (tagFreq.get(tag) ?? 0) + 1);
      }
    }
    let bestId = unpicked[0]!;
    let bestScore = -1;
    for (const id of unpicked) {
      const def = HERO_DEFS[id];
      const preview = computeDraftCandidatePreview(id, picked, mapId);
      const pairableTags = def.tags.filter((t) => (tagFreq.get(t) ?? 0) >= 2).length;
      const setupBonus = SETUP_ULT_HERO_IDS.has(id) ? 3 : 0;
      const score = pairableTags * 10 + setupBonus + preview.mapTerrainSlots;
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    return bestId;
  }

  const alreadyHasSetup = picked.some((id) => SETUP_ULT_HERO_IDS.has(id));
  let bestId = unpicked[0]!;
  let bestScore = -1;
  for (const id of unpicked) {
    const preview = computeDraftCandidatePreview(id, picked, mapId);
    const setupBonus = SETUP_ULT_HERO_IDS.has(id) ? (alreadyHasSetup ? 1 : 3) : 0;
    const score = preview.activatesTags.length * 20 + setupBonus + preview.mapTerrainSlots;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

export class OnboardingTracker {
  private readonly storage: StorageLike | null;
  private readonly completed = new Set<GuideStepId>();
  private dismissed = false;
  private welcomeSeen = false;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.load();
  }

  isEnabled(): boolean {
    return !this.dismissed;
  }

  isWelcomeSeen(): boolean {
    return this.welcomeSeen;
  }

  markWelcomeSeen(): void {
    if (this.welcomeSeen) return;
    this.welcomeSeen = true;
    this.save();
  }

  isCompleted(step: GuideStepId): boolean {
    return this.completed.has(step);
  }

  recordSwap(): void {
    this.markCompleted('terrain');
  }

  dismiss(): void {
    if (this.dismissed) return;
    this.dismissed = true;
    this.save();
  }

  resetAndShow(): void {
    this.completed.clear();
    this.dismissed = false;
    this.save();
  }

  syncFromSnapshot(snapshot: SimSnapshot, events: readonly SimEvent[] = []): void {
    if (this.dismissed) return;
    if (snapshot.phase === 'victory' || snapshot.phase === 'defeat') return;

    let changed = false;
    if (snapshot.phase !== 'draft' && snapshot.heroes.length > 0) {
      changed = this.markCompletedInternal('draft') || changed;
    }
    if (snapshot.wave >= 2) {
      changed = this.markCompletedInternal('terrain') || changed;
    }
    const castNonEarlyUlt = events.some(
      (ev) => ev.type === 'ult_impact' && ev.timingGrade !== 'early',
    );
    if (
      snapshot.stats.perfectUlts >= 1 ||
      castNonEarlyUlt ||
      (snapshot.wave >= 2 && snapshot.stats.ultCasts >= 1) ||
      (events.length === 0 && snapshot.stats.ultCasts >= 2)
    ) {
      changed = this.markCompletedInternal('manual_ult') || changed;
    }
    if (
      (snapshot.wave >= 2 && snapshot.phase !== 'reward') ||
      snapshot.runes.length >= 1 ||
      snapshot.heroes.some((h) => h.star >= 2)
    ) {
      changed = this.markCompletedInternal('reward_star') || changed;
    }
    if (
      events.some(
        (ev) =>
          ev.type === 'boss_interrupted' || (ev.type === 'wave_cleared' && ev.wave >= 5),
      )
    ) {
      changed = this.markCompletedInternal('boss_interrupt') || changed;
    }

    if (this.completed.size >= ALL_STEPS.length) {
      this.dismissed = true;
      changed = true;
    }
    if (changed) {
      this.save();
    }
  }

  getActiveTip(
    snapshot: SimSnapshot,
    ultPreviews: readonly (UltPreview | null)[],
    keybindings: KeyBindings = DEFAULT_KEYBINDINGS,
  ): GuideTip | null {
    if (this.dismissed) return null;
    if (snapshot.phase === 'victory' || snapshot.phase === 'defeat') return null;

    if (snapshot.phase === 'draft' && !this.completed.has('draft')) {
      return {
        id: 'draft',
        stepNumber: 1,
        totalSteps: ALL_STEPS.length,
        title: '开局点将 · 凑齐羁绊',
        message: '选 3 名首发英雄（可按 1~5 键）：优先凑 2 个相同标签立刻激活 2 阶羁绊！',
        tone: 'normal',
        placement: 'modal',
      };
    }

    if (snapshot.phase === 'prep' && snapshot.wave === 1 && !this.completed.has('terrain')) {
      const startKey = formatKeyCodeLabel(keybindings.startWave);
      const mapSlots = getMapDef(snapshot.mapId).slots;
      let moveMessage =
        '点击两名英雄或空符位换位：高台(+25%射程)、隘口(+25%范围伤)、泉眼(+30%回能)，随时可开战';
      for (const hero of snapshot.heroes) {
        if (getHeroTerrainFit(hero.id, hero.terrain).fit !== 'neutral') continue;
        const idealTerrain = recommendedTerrainType(hero.id);
        const emptyIdealIdx = mapSlots.findIndex(
          (slot, idx) => slot.terrain === idealTerrain && !snapshot.slots[idx],
        );
        if (emptyIdealIdx >= 0) {
          const targetSlot = mapSlots[emptyIdealIdx]!;
          moveMessage = `试试调位：点 #${hero.slotIndex + 1} ${HERO_DEFS[hero.id].name} → 再点空 #${emptyIdealIdx + 1} ${targetSlot.label} 吃「绝配」加成（高台+25%射程 / 隘口+25%群伤 / 泉眼+30%回能）`;
          break;
        }
      }
      return {
        id: 'terrain',
        stepNumber: 2,
        totalSteps: ALL_STEPS.length,
        title: '三地形摆位加成',
        message: moveMessage,
        tone: 'normal',
        placement: 'sky',
        primaryAction: { kind: 'start_wave', label: `▶ 开战 [${startKey}]` },
      };
    }

    if (snapshot.phase === 'reward' && !this.completed.has('reward_star')) {
      const rewardKeys = REWARD_KEY_ACTIONS.map((a) => formatKeyCodeLabel(keybindings[a])).join('/');
      const rerollKey = formatKeyCodeLabel(keybindings.rerollReward);
      return {
        id: 'reward_star',
        stepNumber: 4,
        totalSteps: ALL_STEPS.length,
        title: '三选一与 3 合 1 升星',
        message: `留意卡片顶部的「升星 / 启阶」徽章：同英雄集齐 3 个自动合成高星，[${rerollKey}] 可重随，[${rewardKeys}] 秒选`,
        tone: 'normal',
        placement: 'modal',
      };
    }

    if (
      snapshot.phase === 'prep' &&
      snapshot.wave === 2 &&
      this.completed.has('reward_star') &&
      !this.completed.has('boss_interrupt')
    ) {
      const startKey = formatKeyCodeLabel(keybindings.startWave);
      return {
        id: 'reward_star',
        stepNumber: 4,
        totalSteps: ALL_STEPS.length,
        title: '✓ 首波告捷 · 准备第 2 波',
        message: '新强化已生效！可点下方英雄换位吃地形加成，准备就绪即可迎战第 2 波',
        tone: 'perfect',
        placement: 'sky',
        primaryAction: { kind: 'start_wave', label: `▶ 第 2 波 [${startKey}]` },
      };
    }

    if (snapshot.phase === 'wave') {
      const formatSlotKeys = (): string =>
        SLOT_KEY_ACTIONS.every((a, idx) => keybindings[a] === `Digit${idx + 1}`)
          ? '[1~8]'
          : '对应符位键';

      const activeBoss =
        snapshot.activeBoss !== undefined
          ? snapshot.activeBoss
          : snapshot.enemies.find((e) => e.isBoss);
      if (activeBoss && !this.completed.has('boss_interrupt')) {
        const slotKeysLabel = formatSlotKeys();
        if (snapshot.anyBossTelegraph) {
          const breakerSlots = getBossBreakerHotkeys(ultPreviews);
          if (breakerSlots.length > 0) {
            const breakerKeys = breakerSlots
              .map((k) => {
                const action = SLOT_KEY_ACTIONS[k - 1];
                return `[${action ? formatKeyCodeLabel(keybindings[action]) : String(k)}]`;
              })
              .join('');
            return {
              id: 'boss_interrupt',
              stepNumber: 5,
              totalSteps: ALL_STEPS.length,
              title: `红警读条 · 立刻按 ${breakerKeys} 破招!`,
              message: `按 ${breakerKeys} 释放满能大招打断首领施法，触发强晕与破阵绝机！`,
              tone: 'danger',
              placement: 'boss-sky',
            };
          }
          return {
            id: 'boss_interrupt',
            stepNumber: 5,
            totalSteps: ALL_STEPS.length,
            title: '首领施法中 · 暂无满能!',
            message: `当前无人满能无法破招；下轮红警前留 1 名满能英雄，待读条亮起按 ${slotKeysLabel} 打断！`,
            tone: 'danger',
            placement: 'boss-sky',
          };
        }
        return {
          id: 'boss_interrupt',
          stepNumber: 5,
          totalSteps: ALL_STEPS.length,
          title: '首领破招打断',
          message: `首领蓄力出红色读条时，按 ${slotKeysLabel} 放任意满能大招可「破招打断」并强晕 1 秒`,
          tone: 'normal',
          placement: 'boss-sky',
        };
      }

      if (!activeBoss && !this.completed.has('manual_ult')) {
        const perfectHero = snapshot.heroes.find(
          (h) => h.energy >= h.maxEnergy && ultPreviews[h.slotIndex]?.grade === 'perfect',
        );
        if (perfectHero) {
          const def = HERO_DEFS[perfectHero.id];
          const preview = ultPreviews[perfectHero.slotIndex]!;
          const dmgPct = Math.round((preview.damageMult - 1) * 100);
          const refund = Math.round(preview.refundEnergy);
          const heroKey = formatKeyCodeLabel(keybindings[SLOT_KEY_ACTIONS[perfectHero.slotIndex] ?? 'slot1']);
          return {
            id: 'manual_ult',
            stepNumber: 3,
            totalSteps: ALL_STEPS.length,
            title: '★破阵绝机已亮!',
            message: `立刻按 [${heroKey}] 释放 ${def.name} 大招，享受 +${dmgPct}% 伤害${refund > 0 ? `并返还 ${refund} 能量` : ''}！`,
            tone: 'perfect',
            placement: 'sky',
          };
        }
        const earlyHero = snapshot.heroes.find((h) => {
          const preview = ultPreviews[h.slotIndex];
          return h.energy >= h.maxEnergy && preview?.grade === 'early' && !preview.ultConflict;
        });
        if (earlyHero) {
          const def = HERO_DEFS[earlyHero.id];
          const preview = ultPreviews[earlyHero.slotIndex]!;
          const heroKey = formatKeyCodeLabel(keybindings[SLOT_KEY_ACTIONS[earlyHero.slotIndex] ?? 'slot1']);
          return {
            id: 'manual_ult',
            stepNumber: 3,
            totalSteps: ALL_STEPS.length,
            title: '先别急按 · 等聚怪!',
            message: `${def.name} 已满能但敌群分散（仅中 ${preview.hitCount} 敌，早放降伤且不返能）；等 ≥3 敌聚拢出现「★破阵绝机」再按 [${heroKey}]！`,
            tone: 'normal',
            placement: 'sky',
          };
        }
        const slotKeysLabel = formatSlotKeys();
        return {
          id: 'manual_ult',
          stepNumber: 3,
          totalSteps: ALL_STEPS.length,
          title: '看准时机 · 手动大招',
          message: `英雄自动普攻蓄能；满 100% 别急乱按，等聚怪/重甲出现「★破阵绝机」再按 ${slotKeysLabel} 爆发返能`,
          tone: 'normal',
          placement: 'sky',
        };
      }
    }

    return null;
  }

  private markCompleted(step: GuideStepId): void {
    if (this.dismissed) return;
    if (this.markCompletedInternal(step)) {
      if (this.completed.size >= ALL_STEPS.length) {
        this.dismissed = true;
      }
      this.save();
    }
  }

  private markCompletedInternal(step: GuideStepId): boolean {
    if (this.completed.has(step)) return false;
    this.completed.add(step);
    return true;
  }

  private load(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedGuideState>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      this.dismissed = Boolean(parsed.dismissed);
      if (Array.isArray(parsed.completed)) {
        for (const item of parsed.completed) {
          if (ALL_STEPS.includes(item as GuideStepId)) {
            this.completed.add(item as GuideStepId);
          }
        }
      }
      // Backward compatibility: returning players with existing progress skip the first-run welcome cover
      this.welcomeSeen =
        typeof parsed.welcomeSeen === 'boolean'
          ? parsed.welcomeSeen
          : this.dismissed || this.completed.size > 0;
    } catch {
      // Ignore corrupt storage values
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      const payload: PersistedGuideState = {
        dismissed: this.dismissed,
        welcomeSeen: this.welcomeSeen,
        completed: [...this.completed],
      };
      this.storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy mode failures
    }
  }
}
