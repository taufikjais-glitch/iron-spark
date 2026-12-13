import { BIOMES } from '../data/biomes';
import { ENEMIES } from '../data/enemies';
import { HEROES, heroById, TIER_COLOR, type HeroDef } from '../data/heroes';
import { levelConfig, MAX_LEVEL, type MissionType } from '../data/levels';
import { BUILDINGS, buildingById, buildingCost, speedUpCost } from '../data/base';
import { ACHIEVEMENTS, dailyDef, NOTICE, NOTICE_ID, pendingRewards } from '../data/meta';
import { FORGE_FANG_SVG, VANGUARD_STAR_SVG } from '../render/heroModels';
import { buildingLevel, heroUnlocked, totalStars, type SaveData } from '../core/Save';
import { rankCost } from '../data/base';

export type Screen =
  | 'title'
  | 'base'
  | 'select'
  | 'map'
  | 'brief'
  | 'pause'
  | 'settings'
  | 'victory'
  | 'defeat'
  | 'missions'
  | 'notice'
  | 'account'
  | 'support'
  | 'layout'
  | 'none';

export interface ResultData {
  win: boolean;
  n: number;
  reason: string;
  time: number;
  kills: number;
  damage: number;
  hpFrac: number;
  stars: number;
  starFlags: [boolean, boolean, boolean];
  xp: number;
  cores: number;
  alloy: number;
  unlocks: string[];
  firstClear: boolean;
  defense: boolean;
}

export const MISSION_NAMES: Record<MissionType, string> = {
  generators: 'Destroy generators',
  rescue: 'Timed rescue',
  extract: 'Reach extraction',
  defend: 'Defend the beacon',
  cores: 'Collect Spark Cores',
  escort: 'Escort the convoy',
  hack: 'Hack terminals',
  hunt: 'Boss hunt',
  boss: 'BOSS BATTLE',
  miniboss: 'Mini-boss',
  basedefense: 'Defend the Forge Base',
};
const MISSION_ICON: Record<MissionType, string> = {
  generators: '⚡', rescue: '⏱', extract: '⇪', defend: '⛨', cores: '◆', escort: '⛟', hack: '⌨', hunt: '⌖', boss: '☠', miniboss: '✪', basedefense: '⛫',
};

/** Actions the menus can trigger; implemented by Game. */
export interface MenuActions {
  tapStart(): void;
  open(s: Screen, arg?: number): void;
  openFrom(s: Screen): void;
  battle(): void;
  previewHero(id: string, skin?: number): void;
  spinHero(v: number): void;
  chooseHero(id: string): void;
  deploy(id: string): void;
  buyHero(id: string): void;
  rankUp(id: string): void;
  skin(id: string, i: number): void;
  rankCap(): number;
  upgradeBuilding(id: string): void;
  speedUp(id: string): void;
  selectBuilding(id: string | null): void;
  startDefense(): void;
  defenseDue(): number;
  claimDaily(i: number): void;
  claimAch(id: string): void;
  seenNotice(id: string): void;
  startLevel(n: number): void;
  setSetting(k: string, v: number | string | boolean): void;
  editLayout(on: boolean): void;
  resetLayout(): void;
  exportSave(): string;
  importSave(code: string): boolean;
  resetProgress(): void;
  resume(): void;
  restart(): void;
  quitToBase(): void;
  quitToMap(): void;
  back(): void;
  bossName(n: number): string;
  click(): void;
  isTouch(): boolean;
}

const stars = (n: number, max = 3) => '★'.repeat(n) + '<i>' + '★'.repeat(max - n) + '</i>';
const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const fmtDur = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};
const hex = (inner: string, cls = '', attrs = '') => `<button class="hexbtn ${cls}" ${attrs}><span>${inner}</span></button>`;
const CORE = '◆';
const ALLOY = '⬣';

/** DOM overlay menus. Each screen is rendered from save data; clicks are delegated to MenuActions. */
export class Menus {
  readonly root = document.createElement('div');
  current: Screen = 'none';
  private selIndex = 0;
  /** Hero showcase sub-panel. */
  private selPanel: 'info' | 'upgrade' | 'skins' = 'info';
  private tip = -1;
  private building: string | null = null;
  private buildList = false;
  private missionTab: 'daily' | 'ach' = 'daily';
  private mapScroll = -1;
  private toast = '';

  constructor(parent: HTMLElement, private a: MenuActions, private save: () => SaveData) {
    this.root.className = 'menus';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el) {
        if (this.current === 'title' && !(e.target as HTMLElement).closest('.hex-col')) this.handle('start', '');
        return;
      }
      if (el.classList.contains('disabled')) return;
      this.a.click();
      this.handle(el.dataset.act!, el.dataset.arg ?? '');
    });
    this.swipe();
    this.root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (!el.dataset.set) return;
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      this.a.setSetting(el.dataset.set, v);
      const out = el.parentElement?.querySelector('output');
      if (out) out.textContent = el.type === 'range' ? `${Math.round(Number(el.value) * 100)}%` : '';
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      if (el.tagName === 'SELECT' && el.dataset.set) this.a.setSetting(el.dataset.set, el.value);
    });
    window.addEventListener('keydown', (e) => {
      if (this.current !== 'select') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.cycle(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.cycle(1);
      else if (e.code === 'Enter') this.handle('go', '');
    });
  }

  /** Hero showcase: swipe left/right on the stage to change hero; drag spins the model; double-tap selects. */
  private swipe() {
    let sx = 0, sy = 0, lx = 0, active = false, lastTap = 0;
    this.root.addEventListener('pointerdown', (e) => {
      if (this.current !== 'select' || !(e.target as HTMLElement).closest('.sel-stage')) return;
      active = true;
      sx = lx = e.clientX;
      sy = e.clientY;
    });
    this.root.addEventListener('pointermove', (e) => {
      if (!active) return;
      this.a.spinHero((e.clientX - lx) * 0.02);
      lx = e.clientX;
    });
    this.root.addEventListener('pointerup', (e) => {
      if (!active) return;
      active = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
        this.a.click();
        this.cycle(dx < 0 ? 1 : -1);
      } else if (Math.hypot(dx, dy) < 12) {
        const now = performance.now();
        if (now - lastTap < 400) {
          lastTap = 0;
          this.handle('go', '');
        } else lastTap = now;
      }
    });
    this.root.addEventListener('pointercancel', () => (active = false));
  }

  private hero(): HeroDef {
    return HEROES[this.selIndex];
  }

  private handle(act: string, arg: string) {
    const A = this.a;
    const h = this.hero();
    switch (act) {
      case 'start': return A.tapStart();
      case 'open': return A.openFrom(arg as Screen);
      case 'battle': return A.battle();
      case 'map': return A.open('map');
      case 'base': return A.open('base');
      case 'brief': return A.open('brief', Number(arg));
      case 'deployN': return A.startLevel(Number(arg));
      case 'prevHero': return this.cycle(-1);
      case 'nextHero': return this.cycle(1);
      case 'pickHero': {
        this.selIndex = Number(arg);
        this.selPanel = 'info';
        this.tip = -1;
        A.previewHero(this.hero().id);
        return this.render('select');
      }
      case 'go': {
        if (!heroUnlocked(this.save(), h)) return;
        if (this.save().hero === h.id) return A.deploy(h.id);
        return A.chooseHero(h.id);
      }
      case 'buyHero': return A.buyHero(h.id);
      case 'panel':
        this.selPanel = arg as typeof this.selPanel;
        this.tip = -1;
        return this.render('select');
      case 'tip':
        this.tip = this.tip === Number(arg) ? -1 : Number(arg);
        return this.render('select');
      case 'rankUp': return A.rankUp(h.id);
      case 'skin': return A.skin(h.id, Number(arg));
      case 'previewSkin': return A.previewHero(h.id, Number(arg));
      case 'bld':
        this.building = arg || null;
        A.selectBuilding(this.building);
        return this.render('base');
      case 'buildList':
        this.buildList = !this.buildList;
        this.building = null;
        A.selectBuilding(null);
        return this.render('base');
      case 'upgrade': return A.upgradeBuilding(arg);
      case 'speedUp': return A.speedUp(arg);
      case 'defense': return A.startDefense();
      case 'tab':
        this.missionTab = arg as typeof this.missionTab;
        return this.render('missions');
      case 'claimDaily': return A.claimDaily(Number(arg));
      case 'claimAch': return A.claimAch(arg);
      case 'closeNotice':
        A.seenNotice(NOTICE_ID);
        return A.back();
      case 'layout': return A.openFrom('layout');
      case 'layoutReset':
        A.resetLayout();
        return this.render('layout');
      case 'copySave': {
        const t = this.root.querySelector('#save-out') as HTMLTextAreaElement;
        t.value = A.exportSave();
        t.select();
        navigator.clipboard?.writeText(t.value).catch(() => undefined);
        this.toast = 'Save code copied — keep it somewhere safe.';
        return this.render('account');
      }
      case 'loadSave': {
        const t = this.root.querySelector('#save-in') as HTMLTextAreaElement;
        this.toast = A.importSave(t.value) ? 'Save loaded!' : 'That code is not a valid IRON SPARK save.';
        return this.render('account');
      }
      case 'reset':
        if (confirm('Reset ALL progress (levels, heroes, base, missions)?')) A.resetProgress();
        return;
      case 'resume': return A.resume();
      case 'restart': return A.restart();
      case 'quit': return A.quitToBase();
      case 'back': return A.back();
    }
  }

  private cycle(d: number) {
    this.selIndex = (this.selIndex + d + HEROES.length) % HEROES.length;
    this.selPanel = 'info';
    this.tip = -1;
    this.a.previewHero(this.hero().id);
    this.render('select');
  }

  /** Base: a building was tapped in the 3D view. */
  selectBuilding(id: string | null) {
    if (this.current !== 'base') return;
    this.building = id;
    this.buildList = false;
    this.render('base');
  }

  /** Once a second: refresh countdowns. */
  tick() {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-until]')) el.textContent = fmtDur(Number(el.dataset.until) - Date.now());
  }

  hide() {
    this.current = 'none';
    this.root.innerHTML = '';
    this.root.style.display = 'none';
  }

  show(s: Screen, data?: ResultData | number) {
    if (s === 'select') {
      const i = HEROES.findIndex((h) => h.id === this.save().hero);
      this.selIndex = Math.max(0, i);
      this.selPanel = 'info';
      this.tip = -1;
      this.a.previewHero(this.hero().id);
    }
    if (s === 'base' && this.current !== 'base') {
      this.building = null;
      this.buildList = false;
    }
    if (this.current === 'map') this.mapScroll = this.root.querySelector('.map-scroll')?.scrollLeft ?? -1;
    this.toast = '';
    this.render(s, data);
  }

  private data?: ResultData | number;
  render(s: Screen, data?: ResultData | number) {
    if (data !== undefined) this.data = data;
    else if (s !== this.current) this.data = undefined;
    this.current = s;
    this.root.style.display = '';
    this.root.className = 'menus scr-' + s;
    this.root.innerHTML = this.html(s, this.data);
    if (s === 'map') {
      const g = this.root.querySelector('.map-scroll') as HTMLElement | null;
      if (g) {
        if (this.mapScroll >= 0) g.scrollLeft = this.mapScroll;
        else {
          const cur = this.root.querySelector('.node.current') as HTMLElement | null;
          if (cur) g.scrollLeft = cur.offsetLeft - g.clientWidth / 2;
        }
        // mouse wheel scrolls the horizontal path
        g.addEventListener('wheel', (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            g.scrollLeft += e.deltaY;
            e.preventDefault();
          }
        }, { passive: false });
      }
    }
    if (s === 'base' && this.save().noticeSeen !== NOTICE_ID && this.save().totalXp > 0) {
      // first visit after an update: show the notice once
      queueMicrotask(() => this.current === 'base' && this.a.openFrom('notice'));
    }
  }

  // ---------------------------------------------------------------- shared pieces
  private res(d: SaveData) {
    return `<div class="res">
      <span class="r-lvl" title="Campaign level">LV ${Math.min(d.unlocked, MAX_LEVEL)}</span>
      <span class="r-core" title="Spark Cores">${CORE} ${d.cores.toLocaleString()}</span>
      <span class="r-alloy" title="Alloy">${ALLOY} ${d.alloy.toLocaleString()}</span>
      <span class="r-xp" title="XP">XP ${d.xp.toLocaleString()}</span>
      <span class="r-star" title="Stars">★ ${totalStars(d)}</span>
    </div>`;
  }
  private head(title: string, back = true, extra = '') {
    return `<div class="topbar">${back ? `<button class="btn ghost back" data-act="back">◀</button>` : ''}<h2>${title}</h2>${extra}${this.res(this.save())}</div>`;
  }

  private html(s: Screen, data?: ResultData | number): string {
    const d = this.save();
    switch (s) {
      case 'title':
        return this.titleHtml(d);
      case 'base':
        return this.baseHtml(d);
      case 'select':
        return this.selectHtml(d);
      case 'map':
        return this.mapHtml(d);
      case 'brief':
        return this.briefHtml(d, data as number);
      case 'missions':
        return this.missionsHtml(d);
      case 'notice':
        return `<div class="center-wrap"><div class="panel notice"><div class="emb">${VANGUARD_STAR_SVG}</div>${NOTICE}
          <div class="row"><button class="btn primary" data-act="closeNotice">GOT IT</button></div></div></div>`;
      case 'account':
        return this.accountHtml(d);
      case 'support':
        return `<div class="center-wrap"><div class="panel support">
          <h2>SUPPORT · HOW TO PLAY</h2>
          <h4>Goal</h4><p>Lead the Vanguard through 100 levels and defeat Warlord Vexor. Win missions to earn XP, Spark Cores (${CORE}) and Alloy (${ALLOY}), then spend them at the Forge Base.</p>
          <h4>Touch</h4><p>Left thumb: joystick (push to the edge to run). Right side: drag to aim. Buttons: Attack, Shoot, two hero skills, Transform, Dodge and Jump. You can resize and move them in Settings.</p>
          <h4>Keyboard &amp; mouse</h4><p>WASD move · Shift run · Space jump · C dodge · LMB / J melee · RMB / K shoot · Q skill 1 · E / R skill 2 · F transform · Esc pause</p>
          <h4>Tips</h4><p>Glowing parts on bosses are weak points (×2.5 damage). Every 15 levels the Dreadforge attacks your base, so upgrade the Defence Turrets. Daily missions reset every day.</p>
          <h4>About</h4><p>IRON SPARK is an original game. Every robot, logo, model and sound is generated in code with Three.js and Web Audio. Your progress is saved on this device. Back it up under Account.</p>
          <div class="row"><button class="btn primary" data-act="back">DONE</button></div></div></div>`;
      case 'pause':
        return `<div class="center-wrap"><div class="panel pause">
          <h2>PAUSED</h2>
          <div class="menu-col">
            <button class="btn primary" data-act="resume">RESUME</button>
            <button class="btn" data-act="restart">RESTART</button>
            <button class="btn" data-act="open" data-arg="settings">SETTINGS</button>
            <button class="btn ghost" data-act="quit">QUIT TO BASE</button>
          </div>
          <div class="controls">WASD move · Shift run · Space jump · C dodge · LMB/J melee · RMB/K shoot · Q skill 1 · E/R skill 2 · F transform</div>
        </div></div>`;
      case 'settings':
        return this.settingsHtml(d);
      case 'layout':
        return `<div class="layout-bar panel"><b>MOVE CONTROLS</b><span>Drag any button to move it.</span>
          <label>Size <input type="range" min="0.7" max="1.5" step="0.05" value="${d.settings.btnScale}" data-set="btnScale"></label>
          <button class="btn" data-act="layoutReset">RESET</button><button class="btn primary" data-act="back">DONE</button></div>`;
      case 'victory':
      case 'defeat':
        return this.resultHtml(data as ResultData);
      default:
        return '';
    }
  }

  // ---------------------------------------------------------------- title
  private titleHtml(d: SaveData) {
    const newNotice = d.noticeSeen !== NOTICE_ID;
    return `<div class="title-wrap">
      <div class="split"><i class="warm"></i><i class="cold"></i><b class="seam"></b></div>
      <div class="logo">
        <div class="emblems"><span class="emb van">${VANGUARD_STAR_SVG}</span><span class="vs">VS</span><span class="emb fang">${FORGE_FANG_SVG}</span></div>
        <span class="l1">IRON SPARK</span><span class="l2">VANGUARD · DREADFORGE</span>
      </div>
      <button class="chip" data-act="start"><i class="pins"></i><span>TAP TO START</span><i class="pins r"></i></button>
      <div class="hex-col">
        ${hex('📰', newNotice ? 'badge' : '', 'data-act="open" data-arg="notice" title="Notice"')}<small>Notice</small>
        ${hex('⚙', '', 'data-act="open" data-arg="settings" title="Settings"')}<small>Settings</small>
        ${hex('👤', '', 'data-act="open" data-arg="account" title="Account / Save"')}<small>Account</small>
        ${hex('?', '', 'data-act="open" data-arg="support" title="Support"')}<small>Support</small>
      </div>
      <div class="ver">v${__APP_VERSION__} · original game · all models &amp; sound generated in code</div>
    </div>`;
  }

  // ---------------------------------------------------------------- forge base
  private baseHtml(d: SaveData) {
    const due = this.a.defenseDue();
    const pend = pendingRewards(d);
    const busy = BUILDINGS.find((b) => d.buildings[b.id].until > Date.now());
    let card = '';
    if (this.building) {
      const b = buildingById(this.building);
      const lvl = buildingLevel(d, b.id);
      const st = d.buildings[b.id];
      const max = lvl >= b.max;
      const c = buildingCost(lvl);
      const afford = d.cores >= c.cores && d.alloy >= c.alloy;
      const upgrading = st.until > Date.now();
      let action: string;
      if (upgrading) {
        const sc = speedUpCost(st.until - Date.now());
        action = `<div class="b-timer">⏳ Upgrading to Lv ${lvl + 1} · <b data-until="${st.until}">${fmtDur(st.until - Date.now())}</b></div>
          <button class="btn primary" data-act="speedUp" data-arg="${b.id}">FINISH NOW · ${sc} ${CORE}</button>`;
      } else if (max) action = `<div class="b-max">MAX LEVEL</div>`;
      else if (busy) action = `<div class="b-note">Builders busy with the ${buildingById(busy.id).name}. One upgrade at a time.</div>`;
      else
        action = `<button class="btn ${afford ? 'primary' : 'disabled'}" data-act="upgrade" data-arg="${b.id}">${lvl ? 'UPGRADE' : 'BUILD'} · ${c.cores} ${CORE} · ${c.alloy} ${ALLOY} · ${fmtDur(c.secs * 1000)}</button>`;
      card = `<div class="b-card panel" style="--bc:#${b.color.toString(16).padStart(6, '0')}">
        <button class="x" data-act="bld" data-arg="">✕</button>
        <div class="b-title"><span class="b-ico">${b.icon}</span><div><b>${b.name}</b><small>Level ${lvl} / ${b.max}</small></div></div>
        <p>${b.desc}</p>
        <div class="b-eff"><span>Now: ${lvl ? b.effect(lvl) : 'not built'}</span>${max ? '' : `<span class="next">Next: ${b.effect(lvl + 1)}</span>`}</div>
        <div class="pips">${Array.from({ length: b.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
        ${action}
      </div>`;
    } else if (this.buildList) {
      card = `<div class="b-list panel"><div class="b-list-h"><b>BUILD</b><button class="x" data-act="buildList">✕</button></div>${BUILDINGS.map((b) => {
        const lvl = buildingLevel(d, b.id);
        const up = d.buildings[b.id].until > Date.now();
        return `<button class="b-row" data-act="bld" data-arg="${b.id}"><span class="b-ico">${b.icon}</span><span class="b-n">${b.name}<small>${lvl ? b.effect(lvl) : 'Not built'}</small></span><span class="b-l">${up ? '⏳' : `Lv ${lvl}`}</span></button>`;
      }).join('')}</div>`;
    }
    return `<div class="base-wrap">
      <div class="topbar base-top"><span class="emb small">${VANGUARD_STAR_SVG}</span><h2>FORGE BASE</h2>${this.res(d)}</div>
      ${due ? `<button class="alert" data-act="defense"><b>⚠ BASE UNDER ATTACK</b><span>Dreadforge assault after level ${due} · DEFEND ▶</span></button>` : ''}
      ${busy && !this.building ? `<div class="busy" data-act="bld" data-arg="${busy.id}">${buildingById(busy.id).icon} ${buildingById(busy.id).name} → Lv ${d.buildings[busy.id].lvl + 1} · <b data-until="${d.buildings[busy.id].until}">${fmtDur(d.buildings[busy.id].until - Date.now())}</b></div>` : ''}
      <div class="base-hint">Tap a building · drag to look around</div>
      ${card}
      <nav class="bottombar">
        <button class="nb" data-act="buildList"><i>🔧</i><span>Build</span></button>
        <button class="nb" data-act="open" data-arg="select"><i>🤖</i><span>Heroes</span></button>
        <button class="nb battle" data-act="battle"><i>⚔</i><span>BATTLE</span><small>Level ${d.unlocked}</small></button>
        <button class="nb" data-act="open" data-arg="missions"><i>📋</i><span>Missions</span>${pend ? `<em>${pend}</em>` : ''}</button>
        <button class="nb" data-act="open" data-arg="settings"><i>⚙</i><span>Settings</span></button>
      </nav>
    </div>`;
  }

  // ---------------------------------------------------------------- hero showcase
  private selectHtml(d: SaveData) {
    const h = this.hero();
    const unlocked = heroUnlocked(d, h);
    const rank = d.rank[h.id];
    const isCur = d.hero === h.id;
    const tc = TIER_COLOR[h.tier];
    const bar = (label: string, v: number) => `<div class="stat"><label>${label}</label><div class="sbar"><div style="width:${Math.round(v * 100)}%;background:${h.color}"></div></div><b>${Math.round(v * 100)}</b></div>`;
    const skills = [
      ...h.actives.map((s, i) => ({ s, kind: 'ACTIVE', key: i === 0 ? 'Skill 1' : 'Skill 2', extra: `${s.cost} energy · ${s.cd}s cooldown${s.p.vehicle ? ' · also in vehicle mode' : ''}` })),
      ...h.passives.map((s) => ({ s, kind: 'PASSIVE', key: 'Always on', extra: '' })),
    ];
    const abil = skills
      .map((k, i) => `<button class="hexab ${k.kind === 'ACTIVE' ? 'act' : 'pas'} ${this.tip === i ? 'on' : ''}" data-act="tip" data-arg="${i}" style="--hc:${h.color}"><span>${k.s.icon}</span><em>${rank}</em></button>`)
      .join('');
    const tip = this.tip >= 0 ? skills[this.tip] : null;
    let panel = '';
    if (this.selPanel === 'upgrade') {
      const cap = this.a.rankCap();
      const c = rankCost(rank);
      const can = rank < cap && d.xp >= c.xp && d.alloy >= c.alloy;
      panel = `<div class="subpanel"><h4>UPGRADE · RANK ${rank}${rank >= 10 ? ' (MAX)' : ''}</h4>
        <p>Each rank: +6% HP and damage, +8% skill power. Skill icons show the rank.</p>
        <div class="pips">${Array.from({ length: 10 }, (_, i) => `<i class="${i < rank ? 'on' : i < cap ? 'cap' : ''}"></i>`).join('')}</div>
        ${rank >= 10 ? '' : rank >= cap ? `<p class="warn">Rank cap ${cap}. Upgrade the <b>Workshop</b> at the Forge Base to raise it.</p>` : ''}
        ${rank < 10 && unlocked ? `<button class="btn ${can ? 'primary' : 'disabled'}" data-act="rankUp">RANK UP · ${c.xp} XP · ${c.alloy} ${ALLOY}</button>` : ''}
        <button class="btn ghost" data-act="panel" data-arg="info">◀ BACK</button></div>`;
    } else if (this.selPanel === 'skins') {
      panel = `<div class="subpanel"><h4>SKINS</h4><div class="skins">${h.skins
        .map((sk, i) => {
          const own = d.skinsOwned[h.id].includes(i);
          const on = d.skin[h.id] === i;
          const sw = [sk.pal.pri, sk.pal.sec, sk.pal.glow].map((c) => `<i style="background:#${c.toString(16).padStart(6, '0')}"></i>`).join('');
          return `<div class="skin ${on ? 'on' : ''}"><div class="sw" data-act="previewSkin" data-arg="${i}">${sw}</div><b>${sk.name}</b>
            ${on ? '<span class="eq">EQUIPPED</span>' : `<button class="btn ${own || d.cores >= sk.cost ? '' : 'disabled'} ${unlocked ? '' : 'disabled'}" data-act="skin" data-arg="${i}">${own ? 'EQUIP' : `${sk.cost} ${CORE}`}</button>`}</div>`;
        })
        .join('')}</div><button class="btn ghost" data-act="panel" data-arg="info">◀ BACK</button></div>`;
    } else {
      panel = `${bar('HEALTH', h.bars.hp)}${bar('SPEED', h.bars.speed)}${bar('POWER', h.bars.power)}${bar('RANGE', h.bars.range)}
        <div class="abil">${abil}</div>
        ${tip ? `<div class="tipbox"><b>${tip.s.name}</b> <small>${tip.kind} · ${tip.key} · Lv ${rank}</small><p>${tip.s.desc}</p>${tip.extra ? `<small>${tip.extra}</small>` : ''}</div>` : '<div class="tipbox dim">Tap a hex icon to see the skill.</div>'}
        <ul class="kit"><li><b>Melee</b> ${h.melee.name}</li><li><b>Ranged</b> ${h.ranged.name}${h.ranged.vehicle ? ' (also in vehicle)' : ''}</li><li><b>Vehicle</b> ${h.vehicleName}${h.flies ? ' (flies)' : ''}</li></ul>
        <div class="sel-btns"><button class="btn" data-act="panel" data-arg="upgrade">⬆ UPGRADE</button><button class="btn" data-act="panel" data-arg="skins">🎨 SKINS</button></div>`;
    }
    const lock = unlocked
      ? ''
      : `<div class="lock"><span class="lk">🔒</span><b>LOCKED</b><span>Reach level ${h.unlockLevel} to unlock</span>
        <button class="btn ${d.cores >= h.coreCost ? 'primary' : 'disabled'}" data-act="buyHero">UNLOCK NOW · ${h.coreCost} ${CORE}</button></div>`;
    const go = unlocked
      ? `<button class="btn primary big sel-go" data-act="go">${isCur ? 'DEPLOY ▶' : 'SELECT'}</button>`
      : `<button class="btn big sel-go disabled">🔒 LOCKED</button>`;
    return `<div class="select-wrap">
      <div class="sel-top">
        <button class="btn ghost back" data-act="back">◀</button>
        <div class="ribbon" style="--tc:${tc}"><span>${h.tier.toUpperCase()}</span></div>
        ${this.res(d)}
      </div>
      <div class="sel-main">
        <div class="sel-stage">
          <div class="sel-name"><b style="color:${h.color}">${h.name}</b><span>${h.role} · ${h.title}</span>${isCur ? '<em>IN SQUAD</em>' : ''}</div>
          <p class="bio">${h.bio}</p>
          <button class="arrow l" data-act="prevHero">‹</button><button class="arrow r" data-act="nextHero">›</button>
          ${lock}
        </div>
        <div class="sel-card panel ${unlocked ? '' : 'locked'}">${panel}</div>
      </div>
      <div class="sel-foot">
        <div class="sel-dots">${HEROES.map((x, i) => `<button class="dot ${i === this.selIndex ? 'on' : ''} ${heroUnlocked(d, x) ? '' : 'lk'}" data-act="pickHero" data-arg="${i}" style="--dc:${x.color}" title="${x.name}"></button>`).join('')}</div>
        ${go}
      </div>
    </div>`;
  }

  // ---------------------------------------------------------------- level map
  private mapHtml(d: SaveData) {
    const STEP = 92;
    const W = MAX_LEVEL * STEP + 160;
    const ys: number[] = [];
    let nodes = '';
    let bands = '';
    for (let n = 1; n <= MAX_LEVEL; n++) {
      const cfg = levelConfig(n);
      const x = 80 + (n - 1) * STEP;
      const y = 50 + Math.sin(n * 0.9) * 22 + Math.sin(n * 0.31) * 8;
      ys.push(y);
      const locked = n > d.unlocked;
      const kind = cfg.kind;
      const cls = ['node', kind, 'b-' + cfg.biome, locked ? 'locked' : 'open', n === d.unlocked ? 'current' : ''].join(' ');
      const icon = kind === 'boss' ? `<span class="nb-emb">${FORGE_FANG_SVG}</span>` : locked ? '🔒' : MISSION_ICON[cfg.mission];
      nodes += `<button class="${cls}" style="left:${x}px;top:${y}%" ${locked ? '' : `data-act="brief" data-arg="${n}"`} title="Level ${n}: ${kind === 'boss' ? this.a.bossName(n) : MISSION_NAMES[cfg.mission]}">
        <span class="nn">${icon}</span><span class="lv">${n}</span>${locked ? '' : `<span class="st">${stars(d.stars[n - 1])}</span>`}
        ${kind === 'boss' ? `<span class="bn">${this.a.bossName(n)}</span>` : ''}</button>`;
      if (n % 10 === 1) {
        const c = cfg.chapter;
        bands += `<div class="band b-${levelConfig(c * 10).biome}" style="left:${x - 46}px;width:${STEP * 10}px"><span>CHAPTER ${c} · ${BIOMES[levelConfig(c * 10).biome].name.toUpperCase()}</span></div>`;
      }
    }
    const pts = ys.map((y, i) => `${80 + i * STEP},${y}`).join(' ');
    const done = ys.slice(0, d.unlocked).map((y, i) => `${80 + i * STEP},${y}`).join(' ');
    return `<div class="map-wrap">
      ${this.head('CAMPAIGN MAP', true, `<button class="btn primary play" data-act="brief" data-arg="${d.unlocked}">▶ LEVEL ${d.unlocked}</button>`)}
      <div class="map-scroll"><div class="map-track" style="width:${W}px">
        ${bands}
        <svg class="path" viewBox="0 0 ${W} 100" preserveAspectRatio="none"><polyline points="${pts}" class="p-all"/><polyline points="${done}" class="p-done"/></svg>
        ${nodes}
      </div></div>
      <div class="map-legend">☠ boss every 10 levels · ✪ mini-boss · ⏱ timed rescue · ⌨ hack · ⌖ boss hunt · ⛨ defend · ⛟ escort</div>
    </div>`;
  }

  private briefHtml(d: SaveData, n: number) {
    const c = levelConfig(n);
    const types = c.types.map((t) => ENEMIES[t].name).join(', ');
    const title = c.kind === 'boss' ? this.a.bossName(n) : MISSION_NAMES[c.mission];
    const h = heroById(d.hero);
    const desc: Partial<Record<MissionType, string>> = {
      rescue: `Free ${c.allies} captured allies before ${fmtTime(c.rescueTime)} runs out.`,
      hack: `Hack ${c.terminals} terminals. Stand next to each one while it uploads.`,
      hunt: 'Follow the signal, find the roaming champion and destroy it.',
      generators: `Destroy ${c.generators} shield generators.`,
      defend: `Keep the Spark Beacon standing for ${c.defendTime} seconds.`,
      escort: 'Stay close to the convoy so it keeps moving, and keep it alive.',
      cores: `Collect ${c.cores} Spark Cores.`,
      extract: 'Fight your way to the extraction pad and hold it.',
    };
    return `<div class="center-wrap"><div class="panel brief">
      <div class="lvl-label">LEVEL ${n} · CHAPTER ${c.chapter} · ${BIOMES[c.biome].name.toUpperCase()}</div>
      <h2>${MISSION_ICON[c.mission]} ${title}</h2>
      <div class="stars big">${stars(d.stars[n - 1])}</div>
      <p class="mdesc">${desc[c.mission] ?? (c.kind === 'boss' ? 'Three phases. Hit the glowing weak points.' : 'Defeat the Dreadforge champion.')}</p>
      <table>
        <tr><td>Enemies</td><td>${types}</td></tr>
        <tr><td>Threat</td><td>HP ×${c.hpMul.toFixed(2)} · Damage ×${c.dmgMul.toFixed(2)}${c.eliteChance ? ' · elites' : ''}</td></tr>
        <tr><td>Par time</td><td>${fmtTime(c.parTime)}${d.bestTime[n - 1] ? ` · best ${fmtTime(d.bestTime[n - 1])}` : ''}</td></tr>
        <tr><td>Rewards</td><td>${c.rewardXp} XP · ${c.rewardCores} ${CORE} · ${25 + 3 * n} ${ALLOY}</td></tr>
      </table>
      <div class="brief-hero" style="--hc:${h.color}"><span>Hero</span><b>${h.name}</b><small>${h.role} · Rank ${d.rank[h.id]}</small><button class="btn ghost" data-act="open" data-arg="select">CHANGE</button></div>
      <p class="tip">★ win · ★ finish above 50% HP · ★ beat the par time</p>
      <div class="row"><button class="btn ghost" data-act="back">BACK</button><button class="btn primary big" data-act="deployN" data-arg="${n}">DEPLOY ▶</button></div>
    </div></div>`;
  }

  // ---------------------------------------------------------------- missions / achievements
  private missionsHtml(d: SaveData) {
    const bar = (p: number, g: number) => `<div class="mbar"><div style="width:${Math.min(100, (p / g) * 100)}%"></div><span>${Math.min(p, g).toLocaleString()} / ${g.toLocaleString()}</span></div>`;
    const rew = (r: { cores: number; alloy: number }) => `${r.cores} ${CORE} · ${r.alloy} ${ALLOY}`;
    let list = '';
    if (this.missionTab === 'daily') {
      list = d.daily.tasks
        .map((t, i) => {
          const def = dailyDef(t.id);
          const ready = t.prog >= t.goal;
          return `<div class="mrow ${t.claimed ? 'claimed' : ready ? 'ready' : ''}"><div class="mi">📋</div><div class="mm"><b>${def.text(t.goal)}</b>${bar(t.prog, t.goal)}</div>
            ${t.claimed ? '<span class="done">✔ CLAIMED</span>' : `<button class="btn ${ready ? 'primary' : 'disabled'}" data-act="claimDaily" data-arg="${i}">${rew(def.reward)}</button>`}</div>`;
        })
        .join('');
      list += `<p class="sub">New daily missions every day (resets at 00:00 UTC).</p>`;
    } else {
      list = ACHIEVEMENTS.map((a) => {
        const p = a.prog(d);
        const claimed = d.achClaimed.includes(a.id);
        const ready = p >= a.goal;
        return `<div class="mrow ${claimed ? 'claimed' : ready ? 'ready' : ''}"><div class="mi">🏆</div><div class="mm"><b>${a.name}</b><small>${a.desc}</small>${bar(p, a.goal)}</div>
          ${claimed ? '<span class="done">✔</span>' : `<button class="btn ${ready ? 'primary' : 'disabled'}" data-act="claimAch" data-arg="${a.id}">${rew(a.reward)}</button>`}</div>`;
      }).join('');
    }
    const dailyN = d.daily.tasks.filter((t) => !t.claimed && t.prog >= t.goal).length;
    const achN = ACHIEVEMENTS.filter((a) => !d.achClaimed.includes(a.id) && a.prog(d) >= a.goal).length;
    return `<div class="list-wrap">
      ${this.head('MISSIONS')}
      <div class="tabs"><button class="tab ${this.missionTab === 'daily' ? 'on' : ''}" data-act="tab" data-arg="daily">DAILY${dailyN ? `<em>${dailyN}</em>` : ''}</button><button class="tab ${this.missionTab === 'ach' ? 'on' : ''}" data-act="tab" data-arg="ach">ACHIEVEMENTS${achN ? `<em>${achN}</em>` : ''}</button></div>
      <div class="mlist">${list}</div>
    </div>`;
  }

  // ---------------------------------------------------------------- settings / account
  private settingsHtml(d: SaveData) {
    const st = d.settings;
    const slider = (k: string, label: string, v: number, min = 0, max = 1, step = 0.05) =>
      `<label class="set-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${k}"><output>${Math.round(v * 100)}%</output></label>`;
    return `<div class="center-wrap"><div class="panel settings">
      <h2>SETTINGS</h2>
      <h4>Audio</h4>
      ${slider('master', 'Master volume', st.master)}
      ${slider('music', 'Music', st.music)}
      ${slider('sfx', 'Sound effects', st.sfx)}
      <h4>Controls</h4>
      ${slider('sensitivity', 'Look sensitivity', st.sensitivity, 0.2, 3, 0.1)}
      <label class="set-row"><span>Invert look Y</span><input type="checkbox" data-set="invertY" ${st.invertY ? 'checked' : ''}></label>
      ${this.a.isTouch() ? `${slider('btnScale', 'Touch button size', st.btnScale, 0.7, 1.5, 0.05)}<div class="set-row"><span>Button positions</span><button class="btn" data-act="layout">MOVE CONTROLS</button></div>` : ''}
      <h4>Graphics</h4>
      <label class="set-row"><span>Quality</span><select data-set="quality">
        ${[['high', 'HIGH · bloom, shadows'], ['medium', 'MEDIUM'], ['low', 'LOW · fastest']].map(([q, l]) => `<option value="${q}" ${st.quality === q ? 'selected' : ''}>${l}</option>`).join('')}
      </select></label>
      ${slider('shake', 'Screen shake', st.shake)}
      <div class="row"><button class="btn primary" data-act="back">DONE</button></div>
    </div></div>`;
  }

  private accountHtml(d: SaveData) {
    const owned = HEROES.filter((h) => heroUnlocked(d, h)).length;
    return `<div class="center-wrap"><div class="panel account">
      <h2>ACCOUNT · SAVE</h2>
      <div class="acc-stats">
        <div><small>LEVEL</small><b>${d.unlocked}</b></div><div><small>STARS</small><b>${totalStars(d)}</b></div><div><small>HEROES</small><b>${owned}/8</b></div>
        <div><small>KOs</small><b>${d.stats.kills.toLocaleString()}</b></div><div><small>BOSSES</small><b>${d.stats.bossKills}</b></div><div><small>WINS</small><b>${d.stats.wins}</b></div>
      </div>
      <p class="sub">Progress is saved on this device. Copy your save code to back it up or move it to another device.</p>
      <textarea id="save-out" readonly placeholder="Tap COPY SAVE CODE"></textarea>
      <button class="btn" data-act="copySave">COPY SAVE CODE</button>
      <textarea id="save-in" placeholder="Paste a save code here"></textarea>
      <button class="btn" data-act="loadSave">LOAD SAVE CODE</button>
      ${this.toast ? `<div class="toast">${this.toast}</div>` : ''}
      <div class="row"><button class="btn danger" data-act="reset">RESET PROGRESS</button><button class="btn primary" data-act="back">DONE</button></div>
    </div></div>`;
  }

  // ---------------------------------------------------------------- results
  private resultHtml(r: ResultData) {
    const win = r.win;
    const next = Math.min(MAX_LEVEL, r.n + 1);
    const flags = ['Mission complete', 'Finished above 50% HP', 'Under par time'];
    const head = r.defense ? (win ? 'BASE DEFENDED' : 'BASE OVERRUN') : win ? (r.n === MAX_LEVEL ? 'THE VANGUARD RISES!' : 'VICTORY') : 'DEFEAT';
    return `<div class="center-wrap"><div class="panel result ${win ? 'win' : 'lose'}">
      <div class="emb res-emb">${win ? VANGUARD_STAR_SVG : FORGE_FANG_SVG}</div>
      <div class="lvl-label">${r.defense ? `FORGE BASE · AFTER LEVEL ${r.n}` : `LEVEL ${r.n}`}</div>
      <h1>${head}</h1>
      ${win && !r.defense
        ? `<div class="stars huge">${r.starFlags.map((f, i) => `<span class="${f ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.35}s">★</span>`).join('')}</div>
           <ul class="star-list">${flags.map((f, i) => `<li class="${r.starFlags[i] ? 'ok' : ''}">${r.starFlags[i] ? '✔' : '✖'} ${f}</li>`).join('')}</ul>`
        : win ? '' : `<p class="reason">${r.reason}</p><p class="tip">Tip: ${tip(r.n)}</p>`}
      <div class="res-stats">
        <div><small>TIME</small><b>${fmtTime(r.time)}</b></div>
        <div><small>KOs</small><b>${r.kills}</b></div>
        <div><small>XP</small><b class="xp">+${r.xp}</b></div>
        <div><small>CORES</small><b class="cores">+${r.cores} ${CORE}</b></div>
        <div><small>ALLOY</small><b class="alloy">+${r.alloy} ${ALLOY}</b></div>
      </div>
      ${r.unlocks.map((u) => `<div class="unlock">${u}</div>`).join('')}
      <div class="row">
        ${win && !r.defense && r.n < MAX_LEVEL ? `<button class="btn primary big" data-act="brief" data-arg="${next}">NEXT ▶</button>` : ''}
        ${!win ? `<button class="btn primary big" data-act="restart">RETRY</button>` : ''}
        <button class="btn" data-act="base">FORGE BASE</button>
        <button class="btn ghost" data-act="map">MAP</button>
      </div>
    </div></div>`;
  }
}

function tip(n: number) {
  const tips = [
    'Dodge-roll makes you briefly invulnerable. Roll through big attacks.',
    'Brutes block hits from the front. Flank them, or use a skill.',
    'Transform to race across the map. Ramming at full speed wrecks small drones.',
    'Jump over red shockwave rings.',
    'Upgrade the Med Bay and Armory at the Forge Base between levels.',
    'Glowing cores on bosses are weak points: hits there do ×2.5 damage.',
    'Raise your hero’s rank in Heroes → Upgrade (needs a Workshop).',
    'Snipers show a red laser before they fire. Break line of sight or dodge.',
  ];
  return tips[n % tips.length];
}
