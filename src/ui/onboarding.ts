import { HERO_DEFS, type SimEvent, type SimSnapshot, type UltPreview } from '../sim';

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
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface PersistedGuideState {
  dismissed: boolean;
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

export class OnboardingTracker {
  private readonly storage: StorageLike | null;
  private readonly completed = new Set<GuideStepId>();
  private dismissed = false;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.load();
  }

  isEnabled(): boolean {
    return !this.dismissed;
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
    if (snapshot.stats.ultCasts >= 1) {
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
      return {
        id: 'terrain',
        stepNumber: 2,
        totalSteps: ALL_STEPS.length,
        title: '三地形摆位加成',
        message: '点击两名英雄或空符位换位：高台(+25%射程/防空)、隘口(+25%范围伤)、泉眼(+30%回能)，备好按 [空格] 开波',
        tone: 'normal',
        placement: 'sky',
      };
    }

    if (snapshot.phase === 'reward' && !this.completed.has('reward_star')) {
      return {
        id: 'reward_star',
        stepNumber: 4,
        totalSteps: ALL_STEPS.length,
        title: '三选一与 3 合 1 升星',
        message: '留意卡片顶部的「升星 / 启阶」徽章：同英雄集齐 3 个自动合成高星，[R] 可重随，[Q/W/E] 秒选',
        tone: 'normal',
        placement: 'modal',
      };
    }

    if (snapshot.phase === 'wave') {
      const activeBoss = snapshot.enemies.find((e) => e.isBoss);
      if (activeBoss && !this.completed.has('boss_interrupt')) {
        return {
          id: 'boss_interrupt',
          stepNumber: 5,
          totalSteps: ALL_STEPS.length,
          title: snapshot.anyBossTelegraph ? '红警读条 · 立刻破招!' : '首领破招打断',
          message: snapshot.anyBossTelegraph
            ? '立刻按 [1~8] 释放满能大招打断首领施法，触发强晕与破阵绝机！'
            : '首领蓄力出红色读条时，按 [1~8] 放任意大招可「破招打断」并强晕 1 秒',
          tone: snapshot.anyBossTelegraph ? 'danger' : 'normal',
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
          return {
            id: 'manual_ult',
            stepNumber: 3,
            totalSteps: ALL_STEPS.length,
            title: '★破阵绝机已亮!',
            message: `立刻按 [${perfectHero.slotIndex + 1}] 释放 ${def.name} 大招，享受 +${dmgPct}% 伤害${refund > 0 ? `并返还 ${refund} 能量` : ''}！`,
            tone: 'perfect',
            placement: 'sky',
          };
        }
        return {
          id: 'manual_ult',
          stepNumber: 3,
          totalSteps: ALL_STEPS.length,
          title: '看准时机 · 手动大招',
          message: '英雄自动普攻蓄能；满 100% 别急乱按，等聚怪/重甲出现「★破阵绝机」再按 [1~8] 爆发返能',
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
      this.dismissed = Boolean(parsed.dismissed);
      if (Array.isArray(parsed.completed)) {
        for (const item of parsed.completed) {
          if (ALL_STEPS.includes(item as GuideStepId)) {
            this.completed.add(item as GuideStepId);
          }
        }
      }
    } catch {
      // Ignore corrupt storage values
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      const payload: PersistedGuideState = {
        dismissed: this.dismissed,
        completed: [...this.completed],
      };
      this.storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy mode failures
    }
  }
}
