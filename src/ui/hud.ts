import {
  HERO_DEFS,
  M0_WAVES,
  RUNE_SLOTS,
  getTerrainBonus,
  type SimSnapshot,
} from '../sim';
import { LEAK_DANGER_RATIO } from '../render/BattleScene';

export interface HudCallbacks {
  readonly onStartWave: () => void;
  readonly onToggleSpeed: () => void;
  readonly onToggleMute: () => void;
  readonly onRestart: (newSeed: boolean) => void;
  readonly onSlotButtonClick: (slotIndex: number) => void;
  readonly onSlotButtonHover: (slotIndex: number | null) => void;
}

export interface HudViewOptions {
  readonly selectedSlot: number | null;
  readonly hoveredSlot: number | null;
  readonly speedMultiplier: 1 | 2;
  readonly muted: boolean;
}

interface SlotCardRefs {
  readonly button: HTMLButtonElement;
  readonly hotkeyEl: HTMLSpanElement;
  readonly terrainEl: HTMLSpanElement;
  readonly nameEl: HTMLSpanElement;
  readonly tagsEl: HTMLSpanElement;
  readonly ultEl: HTMLDivElement;
  readonly energyTrackEl: HTMLDivElement;
  readonly energyFillEl: HTMLDivElement;
  readonly statusEl: HTMLSpanElement;
  readonly pctEl: HTMLSpanElement;
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly abortController = new AbortController();

  private readonly waveEl: HTMLElement;
  private readonly hpPillEl: HTMLElement;
  private readonly hpTextEl: HTMLElement;
  private readonly enemyCountEl: HTMLElement;
  private readonly seedEl: HTMLElement;
  private readonly startWaveBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly prepStripEl: HTMLElement;
  private readonly synergyListEl: HTMLElement;
  private readonly inspectorEl: HTMLElement;
  private readonly slotCards: SlotCardRefs[] = [];
  private readonly modalEl: HTMLElement;
  private readonly modalTitleEl: HTMLElement;
  private readonly modalSubEl: HTMLElement;
  private readonly modalStatsEl: HTMLElement;
  private readonly modalHeroesEl: HTMLElement;

  private lastSynergyKey = '';
  private lastInspectorKey = '';
  private lastModalKey = '';

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    const { signal } = this.abortController;

    root.innerHTML = `
      <div class="hud-top hud-panel">
        <div class="brand-group">
          <span class="brand-seal">符阵一线</span>
          <span class="stat-pill" data-role="wave">第 1 / 5 波</span>
          <span class="stat-pill" data-role="hp-pill">阵眼 <span data-role="hp">20 / 20</span></span>
          <span class="stat-pill" data-role="enemies">山魅 0</span>
        </div>
        <div class="controls-group">
          <span class="seed-badge" data-role="seed"></span>
          <button class="hud-btn primary" type="button" data-action="start-wave">开始波次 [空格]</button>
          <button class="hud-btn" type="button" data-action="speed">1×</button>
          <button class="hud-btn" type="button" data-action="mute">音效开</button>
          <button class="hud-btn" type="button" data-action="restart">重开</button>
        </div>
      </div>

      <div class="prep-strip" data-role="prep-strip">
        备战中：点击符位或下方槽位互换摆位 · 按 [空格] 开启波次 · 波次中按 [1~8] 手动放大招
      </div>

      <aside class="hud-right">
        <section class="synergy-box hud-panel">
          <div class="panel-heading"><span>当前羁绊</span><span>2 / 4 / 6</span></div>
          <div class="synergy-list" data-role="synergies"></div>
        </section>
        <section class="inspector-box hud-panel" data-role="inspector"></section>
      </aside>

      <div class="hud-bottom" data-role="slots"></div>

      <div class="modal-backdrop hidden" data-role="modal">
        <div class="modal-scroll">
          <h2 data-role="modal-title"></h2>
          <div data-role="modal-sub"></div>
          <div class="modal-stats" data-role="modal-stats"></div>
          <div class="modal-heroes" data-role="modal-heroes"></div>
          <div class="modal-actions">
            <button class="hud-btn primary" type="button" data-action="replay-same">同种子重战</button>
            <button class="hud-btn" type="button" data-action="replay-new">换种子开局</button>
          </div>
        </div>
      </div>
    `;

    this.waveEl = root.querySelector('[data-role="wave"]') as HTMLElement;
    this.hpPillEl = root.querySelector('[data-role="hp-pill"]') as HTMLElement;
    this.hpTextEl = root.querySelector('[data-role="hp"]') as HTMLElement;
    this.enemyCountEl = root.querySelector('[data-role="enemies"]') as HTMLElement;
    this.seedEl = root.querySelector('[data-role="seed"]') as HTMLElement;
    this.startWaveBtn = root.querySelector('[data-action="start-wave"]') as HTMLButtonElement;
    this.speedBtn = root.querySelector('[data-action="speed"]') as HTMLButtonElement;
    this.muteBtn = root.querySelector('[data-action="mute"]') as HTMLButtonElement;
    this.prepStripEl = root.querySelector('[data-role="prep-strip"]') as HTMLElement;
    this.synergyListEl = root.querySelector('[data-role="synergies"]') as HTMLElement;
    this.inspectorEl = root.querySelector('[data-role="inspector"]') as HTMLElement;
    this.modalEl = root.querySelector('[data-role="modal"]') as HTMLElement;
    this.modalTitleEl = root.querySelector('[data-role="modal-title"]') as HTMLElement;
    this.modalSubEl = root.querySelector('[data-role="modal-sub"]') as HTMLElement;
    this.modalStatsEl = root.querySelector('[data-role="modal-stats"]') as HTMLElement;
    this.modalHeroesEl = root.querySelector('[data-role="modal-heroes"]') as HTMLElement;

    // Build stable slot card subtrees once so mouse clicks are never swallowed by DOM replacement
    const slotsHost = root.querySelector('[data-role="slots"]') as HTMLElement;
    for (let i = 0; i < RUNE_SLOTS.length; i++) {
      const slotDef = RUNE_SLOTS[i]!;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-card';
      btn.dataset.slotIndex = String(i);
      btn.innerHTML = `
        <div class="slot-head">
          <span class="hotkey-chip">${slotDef.hotkey}</span>
          <span class="terrain-chip">${slotDef.label}</span>
        </div>
        <div class="slot-hero-name">
          <span data-part="name"></span>
          <span class="terrain-chip" data-part="tags"></span>
        </div>
        <div class="slot-ult-name" data-part="ult"></div>
        <div class="energy-track" data-part="track"><div class="energy-fill" data-part="fill"></div></div>
        <div class="slot-foot">
          <span data-part="status"></span>
          <span data-part="pct"></span>
        </div>
      `;

      btn.addEventListener('click', () => callbacks.onSlotButtonClick(i), { signal });
      btn.addEventListener('mouseenter', () => callbacks.onSlotButtonHover(i), { signal });
      btn.addEventListener('mouseleave', () => callbacks.onSlotButtonHover(null), { signal });
      slotsHost.appendChild(btn);

      this.slotCards.push({
        button: btn,
        hotkeyEl: btn.querySelector('.hotkey-chip') as HTMLSpanElement,
        terrainEl: btn.querySelector('.terrain-chip') as HTMLSpanElement,
        nameEl: btn.querySelector('[data-part="name"]') as HTMLSpanElement,
        tagsEl: btn.querySelector('[data-part="tags"]') as HTMLSpanElement,
        ultEl: btn.querySelector('[data-part="ult"]') as HTMLDivElement,
        energyTrackEl: btn.querySelector('[data-part="track"]') as HTMLDivElement,
        energyFillEl: btn.querySelector('[data-part="fill"]') as HTMLDivElement,
        statusEl: btn.querySelector('[data-part="status"]') as HTMLSpanElement,
        pctEl: btn.querySelector('[data-part="pct"]') as HTMLSpanElement,
      });
    }

    this.startWaveBtn.addEventListener('click', callbacks.onStartWave, { signal });
    this.speedBtn.addEventListener('click', callbacks.onToggleSpeed, { signal });
    this.muteBtn.addEventListener('click', callbacks.onToggleMute, { signal });
    (root.querySelector('[data-action="restart"]') as HTMLButtonElement).addEventListener(
      'click',
      () => callbacks.onRestart(false),
      { signal },
    );
    (root.querySelector('[data-action="replay-same"]') as HTMLButtonElement).addEventListener(
      'click',
      () => callbacks.onRestart(false),
      { signal },
    );
    (root.querySelector('[data-action="replay-new"]') as HTMLButtonElement).addEventListener(
      'click',
      () => callbacks.onRestart(true),
      { signal },
    );
  }

  destroy(): void {
    this.abortController.abort();
    this.root.innerHTML = '';
  }

  render(snapshot: SimSnapshot, options: HudViewOptions): void {
    const waveDef = M0_WAVES[snapshot.wave - 1];
    const waveName = waveDef ? ` · ${waveDef.name}` : '';
    this.waveEl.textContent = `第 ${snapshot.wave} / ${snapshot.totalWaves} 波${waveName}`;

    this.hpTextEl.textContent =
      snapshot.gateShield > 0
        ? `${snapshot.baseHp}/${snapshot.maxBaseHp} (+${snapshot.gateShield}盾)`
        : `${snapshot.baseHp} / ${snapshot.maxBaseHp}`;
    const anyDanger = snapshot.enemies.some((e) => e.dangerRatio >= LEAK_DANGER_RATIO);
    this.hpPillEl.classList.toggle('danger', snapshot.baseHp <= 8 || anyDanger);

    const remainingEnemies = snapshot.enemies.length + snapshot.pendingSpawns;
    this.enemyCountEl.textContent =
      snapshot.phase === 'wave' ? `山魅 ${snapshot.enemies.length}（余 ${remainingEnemies}）` : '山道静谧';

    this.seedEl.textContent = `种子 ${snapshot.seed}`;
    this.speedBtn.textContent = `${options.speedMultiplier}×`;
    this.muteBtn.textContent = options.muted ? '静音' : '音效开';

    if (snapshot.phase === 'prep') {
      this.startWaveBtn.disabled = false;
      this.startWaveBtn.textContent = `开始第 ${snapshot.wave} 波 [空格]`;
      this.prepStripEl.textContent =
        options.selectedSlot !== null
          ? `已选 ${options.selectedSlot + 1} 号符位：点击任意另一符位即可换位`
          : '备战中：点击符位调位（高台+射程 / 隘口+范围伤 / 泉眼+回能）· 按 [空格] 开波';
      this.prepStripEl.style.display = 'block';
    } else if (snapshot.phase === 'wave') {
      this.startWaveBtn.disabled = true;
      this.startWaveBtn.textContent = '波次进行中';
      const readyKeys = snapshot.heroes
        .filter((h) => h.energy >= h.maxEnergy)
        .map((h) => `[${h.slotIndex + 1}]${HERO_DEFS[h.id].name}`);
      this.prepStripEl.textContent =
        readyKeys.length > 0
          ? `大招就绪：${readyKeys.join('  ')} · 找准时机按数字键释放`
          : '英雄自动迎敌中 · 攒满能量后按 [1~8] 手动放大招';
      this.prepStripEl.style.display = 'block';
    } else {
      this.startWaveBtn.disabled = true;
      this.startWaveBtn.textContent = snapshot.phase === 'victory' ? '已通关' : '已失守';
      this.prepStripEl.style.display = 'none';
    }

    this.renderSynergies(snapshot);
    this.renderInspector(snapshot, options.selectedSlot ?? options.hoveredSlot);
    this.renderSlots(snapshot, options.selectedSlot);
    this.renderModal(snapshot);
  }

  private renderSynergies(snapshot: SimSnapshot): void {
    const key = snapshot.synergies.map((s) => `${s.tag}:${s.count}:${s.activeTier}`).join('|');
    if (key === this.lastSynergyKey) return;
    this.lastSynergyKey = key;

    this.synergyListEl.innerHTML = snapshot.synergies
      .map((s) => {
        const cls = s.activeTier > 0 ? 'synergy-row active' : 'synergy-row';
        return `<div class="${cls}">
          <span><span class="synergy-tag">${s.tag}</span>${s.count}</span>
          <span class="synergy-tiers">${s.activeTier > 0 ? `${s.activeTier} 阶` : `${s.count}/2`}</span>
        </div>`;
      })
      .join('');
  }

  private renderInspector(snapshot: SimSnapshot, focusSlot: number | null): void {
    const slotIndex =
      focusSlot !== null && focusSlot >= 0 && focusSlot < RUNE_SLOTS.length
        ? focusSlot
        : (snapshot.heroes[0]?.slotIndex ?? 0);
    const slotDef = RUNE_SLOTS[slotIndex]!;
    const terrain = getTerrainBonus(slotDef.terrain);
    const hero = snapshot.slots[slotIndex];

    const key = hero
      ? `${slotIndex}:${hero.id}:${hero.star}:${Math.round(hero.effectiveRange)}:${Math.round(hero.totalDamage)}:${hero.kills}:${hero.ultCasts}`
      : `${slotIndex}:empty:${snapshot.phase}`;
    if (key === this.lastInspectorKey) return;
    this.lastInspectorKey = key;

    if (!hero) {
      this.inspectorEl.innerHTML = `
        <div class="panel-heading"><span>符位 #${slotDef.hotkey}</span><span>${terrain.label}</span></div>
        <div class="inspector-title">空置符位</div>
        <div class="inspector-line">地形加成：<b>${terrain.desc}</b></div>
        <div class="inspector-meta">${snapshot.phase === 'prep' ? '备战期可将英雄移至此处' : '波次结束后可调位'}</div>
      `;
      return;
    }

    const def = HERO_DEFS[hero.id];
    const starText = hero.star > 1 ? ` ${'★'.repeat(hero.star)}` : '';
    this.inspectorEl.innerHTML = `
      <div class="panel-heading"><span>${def.name}${starText} · ${def.tags.join('/')}</span><span>#${slotDef.hotkey} ${terrain.label}</span></div>
      <div class="inspector-meta">${def.title} · 射程 ${Math.round(hero.effectiveRange)} · ${terrain.desc}</div>
      <div class="inspector-line"><b>被动·${def.passiveName}</b>：${def.passiveDesc}</div>
      <div class="inspector-line"><b>大招·${def.ultName}</b>：${def.ultDesc}</div>
      <div class="inspector-meta">伤害 ${Math.round(hero.totalDamage)} · 击杀 ${hero.kills} · 放招 ${hero.ultCasts}</div>
    `;
  }

  private renderSlots(snapshot: SimSnapshot, selectedSlot: number | null): void {
    for (let i = 0; i < RUNE_SLOTS.length; i++) {
      const slotDef = RUNE_SLOTS[i]!;
      const hero = snapshot.slots[i];
      const refs = this.slotCards[i]!;
      const isSelected = selectedSlot === i;

      refs.hotkeyEl.textContent = String(slotDef.hotkey);
      refs.terrainEl.textContent = slotDef.label;

      if (!hero) {
        refs.button.className = `slot-card empty${isSelected ? ' selected' : ''}`;
        refs.nameEl.textContent = '空符位';
        refs.tagsEl.textContent = '';
        refs.tagsEl.style.display = 'none';
        refs.ultEl.textContent = getTerrainBonus(slotDef.terrain).desc;
        refs.energyTrackEl.style.display = 'none';
        refs.statusEl.className = '';
        refs.statusEl.textContent = snapshot.phase === 'prep' ? '点击调位' : '未部署';
        refs.pctEl.textContent = '';
        continue;
      }

      const def = HERO_DEFS[hero.id];
      const pct = Math.min(100, Math.floor((hero.energy / hero.maxEnergy) * 100));
      const isReady = snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy;
      const readyClass = isReady ? ` ready-${def.color}` : '';

      refs.button.className = `slot-card${isSelected ? ' selected' : ''}${readyClass}`;
      const starMark = hero.star > 1 ? ` ${'★'.repeat(hero.star)}` : '';
      refs.nameEl.textContent = `${def.name}${starMark}`;
      refs.tagsEl.textContent = def.tags.join('·');
      refs.tagsEl.style.display = '';
      refs.ultEl.textContent = def.ultName;
      refs.energyTrackEl.style.display = '';
      refs.energyFillEl.className = `energy-fill ${def.color}`;
      refs.energyFillEl.style.width = `${pct}%`;
      refs.statusEl.className = isReady ? 'ready-badge' : '';
      refs.statusEl.textContent = isReady ? '大招就绪' : '蓄能中';
      refs.pctEl.textContent = `${pct}%`;
    }
  }

  private renderModal(snapshot: SimSnapshot): void {
    const isEnd = snapshot.phase === 'victory' || snapshot.phase === 'defeat';
    this.modalEl.classList.toggle('hidden', !isEnd);
    if (!isEnd) {
      this.lastModalKey = '';
      return;
    }

    const key = `${snapshot.phase}:${snapshot.seed}:${snapshot.wave}:${snapshot.baseHp}:${snapshot.stats.ultCasts}:${snapshot.stats.enemiesKilled}`;
    if (key === this.lastModalKey) return;
    this.lastModalKey = key;

    this.modalTitleEl.textContent = snapshot.phase === 'victory' ? '守关大捷' : '封山失守';
    this.modalSubEl.textContent =
      snapshot.phase === 'victory'
        ? `成功抵御全部 ${snapshot.totalWaves} 波墨潮（种子 ${snapshot.seed}）`
        : `止步第 ${snapshot.wave} 波（种子 ${snapshot.seed}）— 抓准聚怪与救场大招时机可逆转战局`;

    this.modalStatsEl.innerHTML = `
      <div class="modal-stat-item">剩余阵眼：<b>${snapshot.baseHp} / ${snapshot.maxBaseHp}</b></div>
      <div class="modal-stat-item">手动放大招：<b>${snapshot.stats.ultCasts} 次</b></div>
      <div class="modal-stat-item">斩灭山魅：<b>${snapshot.stats.enemiesKilled}</b></div>
      <div class="modal-stat-item">漏怪数量：<b>${snapshot.stats.enemiesLeaked}</b></div>
    `;

    this.modalHeroesEl.innerHTML = snapshot.heroes
      .map((h) => {
        const def = HERO_DEFS[h.id];
        const starText = h.star > 1 ? ` ${'★'.repeat(h.star)}` : '';
        return `<div><b>${def.name}${starText}</b>（${RUNE_SLOTS[h.slotIndex]!.label}）：伤害 ${Math.round(h.totalDamage)} · 击杀 ${h.kills} · 大招 ${h.ultCasts} 次</div>`;
      })
      .join('');
  }
}
