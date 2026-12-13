import { TouchControls } from '../ui/TouchControls';
import { Input } from './Input';
import { Pool } from './Pool';
import { buildingLevel, clearSave, defaultSave, heroUnlocked, loadSave, statsFromSave, writeSave, type SaveData } from './Save';
import { Renderer, type Quality } from '../render/Renderer';
import { CameraRig } from '../render/CameraRig';
import { Effects } from '../render/Effects';
import { RobotModel } from '../render/ModelKit';
import { Showroom } from '../render/Showroom';
import { BaseScene } from '../render/BaseScene';
import { Projectiles } from '../entities/Projectiles';
import { Audio } from '../audio/Audio';
import { Level } from '../world/Level';
import { defenseConfig, levelConfig, MAX_LEVEL } from '../data/levels';
import { ENEMIES, type EnemyType } from '../data/enemies';
import { HEROES, heroById, type HeroId } from '../data/heroes';
import { BUILDINGS, buildingById, buildingCost, DEFENSE_EVERY, rankCost, speedUpCost, type BuildingId } from '../data/base';
import { ACHIEVEMENTS, dailyDef, refreshDailies, type StatKey } from '../data/meta';
import type { PlayerStats } from '../entities/Player';
import { Hud } from '../ui/Hud';
import { Menus, type MenuActions, type ResultData, type Screen } from '../ui/Menus';
import { BOSSES, bossName } from '../data/bosses';

export type GameState = 'menu' | 'playing' | 'paused' | 'bossIntro' | 'result';

/** Screens drawn over the hero showroom (all other menu screens use the base or the battlefield). */
const HANGAR: Screen[] = ['select', 'map', 'brief', 'missions', 'settings', 'notice', 'account', 'support', 'layout'];

/** Top-level state machine, main loop, progression and save handling. */
export class Game {
  readonly renderer: Renderer;
  readonly input: Input;
  readonly rig: CameraRig;
  readonly fx: Effects;
  readonly projectiles: Projectiles;
  readonly audio = new Audio();
  readonly hud: Hud;
  readonly menus: Menus;
  readonly showroom = new Showroom();
  readonly base = new BaseScene();
  save: SaveData;
  level: Level | null = null;
  state: GameState = 'menu';
  timeScale = 1;
  /** Hit-stop: simulation frozen for this many real seconds. */
  freeze = 0;
  private slowT = 0;
  private last = performance.now();
  private enemyPools = new Map<EnemyType, Pool<RobotModel>>();
  private backStack: Screen[] = [];
  private pendingResult: number | null = null;
  touch: TouchControls | null = null;
  /** `?hero=` in dev mode: play any hero, even a locked one, without touching the save. */
  private devHero: HeroId | null = null;
  private lastResult: ResultData | null = null;
  /** Level shown in the briefing (DEPLOY from hero select starts it). */
  private briefLevel = 0;
  private baseTick = 0;

  constructor(canvas: HTMLCanvasElement, readonly ui: HTMLElement) {
    this.save = loadSave();
    refreshDailies(this.save);
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.rig = new CameraRig(this.renderer.camera);
    this.fx = new Effects(ui, this.renderer.camera);
    this.fx.onShake = (t) => this.rig.addTrauma(t);
    this.projectiles = new Projectiles();
    this.renderer.scene.add(this.fx.group, this.projectiles.mesh);
    this.hud = new Hud(ui);
    if (this.input.isTouch) {
      document.body.classList.add('is-touch');
      this.touch = new TouchControls(this.hud.root, this.input, () => this.pause(), (k, v) => this.setLayout(k, v));
    }
    this.renderer.onResize = (w, h) => {
      this.showroom.resize(w, h);
      this.base.resize(w, h);
    };
    this.showroom.resize(window.innerWidth, window.innerHeight);
    this.base.resize(window.innerWidth, window.innerHeight);
    this.menus = new Menus(ui, this.menuActions(), () => this.save);
    this.applySettings();
    canvas.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'playing') this.input.requestLock();
    });
    this.baseInput(canvas);
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: true });
    this.input.onPointerLockLost = () => {
      if (this.state === 'playing' && !this.input.isTouch) this.pause();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
  }

  /** Forge Base: tap a building to open its card, drag to pan. */
  private baseInput(canvas: HTMLCanvasElement) {
    let down: { x: number; y: number; px: number; py: number } | null = null;
    let moved = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.menus.current !== 'base') return;
      down = { x: e.clientX, y: e.clientY, px: this.base.pan.x, py: this.base.pan.y };
      moved = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!down || this.menus.current !== 'base') return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 8) moved = true;
      if (!moved) return;
      const k = 90 / Math.max(innerWidth, 1);
      // screen drag → world pan along the isometric axes
      const wx = (-dx - dy) * k * 0.7, wz = (dx - dy) * k * 0.7;
      this.base.pan.set(Math.max(-30, Math.min(30, down.px + wx)), Math.max(-30, Math.min(30, down.py + wz)));
    });
    canvas.addEventListener('pointerup', (e) => {
      if (this.menus.current !== 'base' || !down) return;
      down = null;
      if (moved) return;
      const id = this.base.pick((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      this.base.select(id);
      this.menus.selectBuilding(id);
      if (id) this.audio.sfx('ui');
    });
  }

  // ================================================================== progression helpers
  playerStats(heroId: HeroId = this.save.hero): PlayerStats {
    return statsFromSave(this.save, heroId);
  }
  skinOf(heroId: HeroId): number {
    return this.save.skin[heroId] ?? 0;
  }
  private persist() {
    writeSave(this.save);
  }
  applySettings() {
    const s = this.save.settings;
    this.renderer.setQuality(s.quality as Quality);
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.rig.shakeScale = s.shake;
    this.audio.setVolumes(s.master, s.music, s.sfx);
    this.touch?.applyLayout(s.btnScale, s.layout);
  }
  private setLayout(k: string, v: [number, number] | null) {
    if (v) this.save.settings.layout[k] = v;
    else delete this.save.settings.layout[k];
    this.persist();
  }

  /** Level after which a base-defence wave is waiting (0 = none). */
  defenseDue(): number {
    const due = Math.floor((this.save.unlocked - 1) / DEFENSE_EVERY) * DEFENSE_EVERY;
    return due > this.save.defenseDone ? due : 0;
  }

  /** Increase a lifetime stat and any daily mission that tracks it. */
  private bump(stat: StatKey, n: number) {
    if (n <= 0) return;
    this.save.stats[stat] += n;
    for (const t of this.save.daily.tasks) if (dailyDef(t.id)?.stat === stat) t.prog = Math.min(t.goal, t.prog + n);
  }

  /** Enemy models are pooled per type and reused across waves and levels. */
  acquireEnemyModel(type: EnemyType): RobotModel {
    let pool = this.enemyPools.get(type);
    if (!pool) {
      const def = ENEMIES[type].model();
      pool = new Pool(() => new RobotModel(def, 1), (m) => m.root.removeFromParent());
      this.enemyPools.set(type, pool);
    }
    return pool.acquire();
  }
  releaseEnemyModel(type: EnemyType, m: RobotModel) {
    this.enemyPools.get(type)?.release(m);
  }

  hudBanner(text: string, kind: 'info' | 'big' | 'warn' = 'info', dur?: number) {
    this.hud.banner(text, kind, dur);
  }

  /** Slow-motion for `t` real seconds (boss kills). */
  slowMo(t: number, scale = 0.2) {
    this.slowT = t;
    this.timeScale = scale;
  }

  // ================================================================== screens & flow
  private menuActions(): MenuActions {
    const d = () => this.save;
    const spend = (cores: number, alloy = 0, xp = 0) => {
      const s = d();
      if (s.cores < cores || s.alloy < alloy || s.xp < xp) {
        this.audio.sfx('block');
        return false;
      }
      s.cores -= cores;
      s.alloy -= alloy;
      s.xp -= xp;
      return true;
    };
    return {
      tapStart: () => {
        const s = d();
        if (s.noticeSeen !== '' || s.totalXp === 0) this.openScreen('base');
        else this.openScreen('base');
      },
      open: (s: Screen, arg?: number) => this.openScreen(s, undefined, arg),
      openFrom: (s: Screen) => this.openScreen(s, this.menus.current),
      battle: () => {
        const s = d();
        // a brand-new player goes straight to the level 1 briefing
        if (s.totalXp === 0) this.openScreen('brief', 'base', 1);
        else this.openScreen('map', 'base');
      },
      previewHero: (id: string, skin?: number) => {
        this.showroom.setHero(id, skin ?? this.skinOf(id as HeroId));
        this.showroom.setLocked(!heroUnlocked(d(), id));
      },
      spinHero: (v: number) => this.showroom.spin(v),
      chooseHero: (id: string) => {
        const h = heroById(id);
        if (!heroUnlocked(d(), h)) return;
        d().hero = h.id;
        this.persist();
        this.audio.sfx('transformOut');
        this.menus.render('select');
      },
      deploy: (id: string) => {
        const h = heroById(id);
        if (!heroUnlocked(d(), h)) return;
        d().hero = h.id;
        this.persist();
        this.startLevel(this.briefLevel || d().unlocked);
      },
      buyHero: (id: string) => {
        const h = heroById(id);
        if (heroUnlocked(d(), h) || !spend(h.coreCost)) return;
        d().owned.push(h.id);
        this.persist();
        this.audio.sfx('upgrade');
        this.showroom.setLocked(false);
        this.menus.render('select');
      },
      rankUp: (id: string) => {
        const h = heroById(id);
        const s = d();
        const r = s.rank[h.id];
        if (r >= this.rankCap()) return;
        const c = rankCost(r);
        if (!spend(0, c.alloy, c.xp)) return;
        s.rank[h.id] = r + 1;
        this.persist();
        this.audio.sfx('upgrade');
        this.menus.render('select');
      },
      skin: (id: string, i: number) => {
        const h = heroById(id);
        const s = d();
        if (!s.skinsOwned[h.id].includes(i)) {
          if (!spend(h.skins[i].cost)) return;
          s.skinsOwned[h.id].push(i);
          this.audio.sfx('upgrade');
        }
        s.skin[h.id] = i;
        this.persist();
        this.showroom.setHero(h.id, i);
        this.menus.render('select');
      },
      rankCap: () => this.rankCap(),
      upgradeBuilding: (id: string) => {
        const b = buildingById(id);
        const s = d();
        const st = s.buildings[b.id];
        const lvl = buildingLevel(s, b.id);
        if (st.until || lvl >= b.max) return;
        if (BUILDINGS.some((x) => s.buildings[x.id].until > Date.now())) return; // one build at a time
        const c = buildingCost(lvl);
        if (!spend(c.cores, c.alloy)) return;
        st.until = Date.now() + c.secs * 1000;
        this.persist();
        this.audio.sfx('upgrade');
        this.base.sync(s.buildings);
        this.menus.render('base');
      },
      speedUp: (id: string) => {
        const s = d();
        const st = s.buildings[id as BuildingId];
        if (!st.until) return;
        const left = st.until - Date.now();
        if (left > 0 && !spend(speedUpCost(left))) return;
        st.until = 1;
        buildingLevel(s, id as BuildingId);
        this.persist();
        this.audio.sfx('upgrade');
        this.base.sync(s.buildings);
        this.menus.render('base');
      },
      selectBuilding: (id: string | null) => this.base.select(id as BuildingId | null),
      startDefense: () => {
        const n = this.defenseDue();
        if (n) this.startLevel(n, true);
      },
      defenseDue: () => this.defenseDue(),
      claimDaily: (i: number) => {
        const s = d();
        const t = s.daily.tasks[i];
        if (!t || t.claimed || t.prog < t.goal) return;
        t.claimed = true;
        const r = dailyDef(t.id).reward;
        s.cores += r.cores;
        s.alloy += r.alloy;
        this.persist();
        this.audio.sfx('pickup');
        this.menus.render('missions');
      },
      claimAch: (id: string) => {
        const s = d();
        const a = ACHIEVEMENTS.find((x) => x.id === id);
        if (!a || s.achClaimed.includes(id) || a.prog(s) < a.goal) return;
        s.achClaimed.push(id);
        s.cores += a.reward.cores;
        s.alloy += a.reward.alloy;
        this.persist();
        this.audio.sfx('pickup');
        this.menus.render('missions');
      },
      seenNotice: (id: string) => {
        d().noticeSeen = id;
        this.persist();
      },
      startLevel: (n: number) => this.startLevel(n),
      setSetting: (k: string, v: number | string | boolean) => {
        (this.save.settings as unknown as Record<string, unknown>)[k] = v;
        this.persist();
        this.applySettings();
      },
      editLayout: (on: boolean) => this.editLayout(on),
      resetLayout: () => {
        this.save.settings.layout = {};
        this.save.settings.btnScale = 1;
        this.persist();
        this.applySettings();
      },
      exportSave: () => btoa(unescape(encodeURIComponent(JSON.stringify(this.save)))),
      importSave: (code: string) => {
        try {
          const o = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
          if (!o || typeof o !== 'object' || typeof o.unlocked !== 'number') return false;
          writeSave(o);
          this.save = loadSave();
          refreshDailies(this.save);
          this.persist();
          this.applySettings();
          return true;
        } catch {
          return false;
        }
      },
      resetProgress: () => {
        clearSave();
        const settings = this.save.settings;
        this.save = defaultSave();
        this.save.settings = settings;
        refreshDailies(this.save);
        this.persist();
        this.base.sync(this.save.buildings);
        this.openScreen('title');
      },
      resume: () => this.resume(),
      restart: () => this.level && this.startLevel(this.level.cfg.n, !!this.level.cfg.defense),
      quitToBase: () => this.quitTo('base'),
      quitToMap: () => this.quitTo('map'),
      back: () => this.back(),
      bossName: (n: number) => bossName(n),
      click: () => this.audio.sfx('ui'),
      isTouch: () => this.input.isTouch,
    };
  }

  rankCap() {
    return Math.min(10, buildingLevel(this.save, 'workshop') + 1);
  }

  /** Touch layout editor: shows the touch buttons over the hangar so they can be dragged. */
  private editLayout(on: boolean) {
    if (!this.touch) return;
    this.hud.root.classList.toggle('editing', on);
    this.hud.show(on);
    this.touch.setEdit(on);
  }

  /** Open a menu screen and pick the matching 3D backdrop. */
  openScreen(s: Screen, from?: Screen, data?: number) {
    const overLevel = s === 'settings' && (this.state === 'paused' || from === 'pause');
    if (this.menus.current === 'layout' && s !== 'layout') this.editLayout(false);
    if (from) this.backStack.push(from);
    else if (s === 'title' || s === 'base') this.backStack = [];
    else if (this.menus.current !== 'none' && this.menus.current !== s) this.backStack.push(this.menus.current);
    if (s === 'brief' && data) this.briefLevel = data;
    if (s === 'base' || s === 'map') this.briefLevel = 0;
    if (!overLevel && s !== 'pause') {
      if (this.level) {
        this.level.dispose();
        this.level = null;
      }
      this.state = 'menu';
      this.hud.show(false);
      if (s === 'base') {
        this.base.sync(this.save.buildings);
        this.renderer.use(this.base.scene, this.base.camera);
      } else {
        this.renderer.use(this.showroom.scene, this.showroom.camera);
        this.showroom.setMode(s === 'title' ? 'title' : 'hangar');
        if (s !== 'select') {
          this.showroom.setHero(this.save.hero, this.skinOf(this.save.hero));
          this.showroom.setLocked(false);
        }
        this.showroom.offset = s === 'select' ? -1 : HANGAR.includes(s) && s !== 'layout' ? 1 : 0;
      }
      this.audio.music('menu');
      this.input.exitLock();
    }
    if (refreshDailies(this.save)) this.persist();
    this.menus.show(s, data);
    if (s === 'layout') this.editLayout(true);
  }

  back() {
    const prev = this.backStack.pop();
    if (this.state === 'paused' && this.menus.current === 'settings') {
      this.menus.show('pause');
      return;
    }
    if (prev === 'victory' || prev === 'defeat') {
      if (this.lastResult) return this.menus.show(prev, this.lastResult);
    }
    if (prev === 'brief') return this.openScreen('brief', undefined, this.briefLevel || this.save.unlocked);
    this.openScreen(prev ?? 'base');
  }

  startLevel(n: number, defense = false) {
    this.fpsT = -2; // ignore the first seconds while shaders warm up
    this.fpsN = 0;
    this.fpsDropped = location.search.includes('dev');
    n = Math.max(1, Math.min(MAX_LEVEL, n, this.save.unlocked));
    this.menus.hide();
    this.backStack = [];
    this.level?.dispose();
    this.level = null;
    this.timeScale = 1;
    this.freeze = 0;
    this.slowT = 0;
    this.pendingResult = null;
    this.input.resetAll();
    this.renderer.use(this.renderer.scene, this.renderer.camera);
    const hero = this.devHero ?? (heroUnlocked(this.save, this.save.hero) ? this.save.hero : 'bastion');
    this.level = new Level(this, defense ? defenseConfig(n) : levelConfig(n), hero);
    this.hud.setLevel(this.level);
    this.hud.show(true);
    this.state = 'playing';
    this.level.begin();
    this.input.requestLock();
  }

  private pausedAt = 0;
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.pausedAt = performance.now();
    this.input.exitLock();
    this.input.resetAll();
    this.audio.duck(true);
    this.menus.show('pause');
  }

  resume() {
    if (this.state !== 'paused' || performance.now() - this.pausedAt < 250) return;
    this.menus.hide();
    this.state = 'playing';
    this.audio.duck(false);
    this.input.resetAll();
    this.input.requestLock();
  }

  private quitTo(s: Screen) {
    this.state = 'result';
    this.openScreen(s);
  }

  /** Called by the level when the mission is won or lost. */
  onLevelEnd(win: boolean, reason: string) {
    const L = this.level!;
    const res = this.applyResult(win, reason, L);
    this.lastResult = res;
    this.pendingResult = performance.now() + (win ? 3200 : 2400);
    this.audio.music(win ? 'victory' : 'defeat');
  }

  private applyResult(win: boolean, reason: string, L: Level): ResultData {
    const d = this.save;
    const n = L.cfg.n;
    const defense = !!L.cfg.defense;
    const p = L.player;
    const hpFrac = p.hp / p.maxHp;
    const starFlags: [boolean, boolean, boolean] = [win, win && hpFrac >= 0.5, win && L.time <= L.cfg.parTime];
    const starsN = starFlags.filter(Boolean).length;
    const firstClear = win && !defense && n >= d.unlocked;
    const k = win ? (firstClear || defense ? 1 : 0.5) : 0.35;
    const xp = Math.round(((win ? L.cfg.rewardXp : 0) + L.xpEarned) * k * (win ? 1 + 0.1 * (starsN - 1) : 1));
    const cores = win ? Math.round((L.cfg.rewardCores + L.coresCollected) * (firstClear || defense ? 1 : 0.5)) : Math.floor(L.coresCollected / 2);
    const alloy = win ? Math.round((25 + 3 * n) * (firstClear || defense ? 1 : 0.5) * (defense ? 2 : 1)) : 6 + n;
    const unlocks: string[] = [];
    const before = d.unlocked;
    d.xp += xp;
    d.totalXp += xp;
    d.cores += cores;
    d.alloy += alloy;
    const dailyBefore = d.daily.tasks.map((t) => t.prog >= t.goal);
    this.bump('kills', L.kills);
    this.bump('crits', L.critCount);
    this.bump('skills', L.skillsUsed);
    this.bump('transforms', L.transforms);
    if (win) {
      this.bump('wins', 1);
      if (!d.stats.heroesUsed.includes(p.hero.id)) d.stats.heroesUsed.push(p.hero.id);
      if (L.cfg.kind !== 'normal' || L.cfg.mission === 'hunt') this.bump('bossKills', 1);
      if (defense) {
        d.defenseDone = Math.max(d.defenseDone, n);
        this.bump('defenses', 1);
        unlocks.push('The Forge Base held! Assault repelled.');
      } else {
        if (starsN === 3 && d.stars[n - 1] < 3) this.bump('stars3', 1);
        d.stars[n - 1] = Math.max(d.stars[n - 1], starsN);
        d.bestTime[n - 1] = d.bestTime[n - 1] ? Math.min(d.bestTime[n - 1], L.time) : L.time;
        d.unlocked = Math.min(MAX_LEVEL, Math.max(d.unlocked, n + 1));
        if (L.cfg.kind === 'boss') d.bossesBeaten = Math.max(d.bossesBeaten, L.cfg.chapter);
        for (const h of HEROES)
          if (h.unlockLevel > 1 && before < h.unlockLevel && d.unlocked >= h.unlockLevel && !d.owned.includes(h.id)) unlocks.push(`New hero unlocked: ${h.name}!`);
        if (n % 10 === 0 && n < MAX_LEVEL) unlocks.push(`Chapter ${n / 10 + 1} unlocked`);
        if (before <= n && this.defenseDue()) unlocks.push('⚠ The Dreadforge is attacking the Forge Base!');
      }
    }
    d.daily.tasks.forEach((t, i) => {
      if (!dailyBefore[i] && t.prog >= t.goal) unlocks.push(`Daily mission complete: ${dailyDef(t.id).text(t.goal)}`);
    });
    this.persist();
    return { win, n, reason, time: L.time, kills: L.kills, damage: L.damageTaken, hpFrac, stars: starsN, starFlags, xp, cores, alloy, unlocks, firstClear, defense };
  }

  start() {
    this.renderer.use(this.showroom.scene, this.showroom.camera);
    this.showroom.setHero(this.save.hero, this.skinOf(this.save.hero));
    const params = new URLSearchParams(location.search);
    const lv = params.get('level');
    const ph = params.get('hero');
    if (ph && params.has('dev') && HEROES.some((h) => h.id === ph)) this.devHero = ph as HeroId;
    const gal = params.get('gallery');
    if (gal && params.has('dev')) {
      const list =
        gal === 'bosses'
          ? BOSSES.map((b) => ({ def: b.model(), scale: 1 }))
          : gal === 'heroes'
            ? HEROES.map((h) => ({ def: h.model(h.skins[0].pal), scale: 1 }))
            : Object.values(ENEMIES).map((e) => ({ def: e.model(), scale: e.scale }));
      this.showroom.gallery(list);
      this.state = 'menu';
      requestAnimationFrame(this.frame);
      return;
    }
    if (lv && params.has('dev')) {
      this.save.unlocked = Math.max(this.save.unlocked, Number(lv));
      this.startLevel(Number(lv), params.has('defense'));
    } else this.openScreen('title');
    requestAnimationFrame(this.frame);
  }

  // ================================================================== main loop
  /** Frame-time watchdog: a phone that cannot hold ~40 fps steps the quality down once per level. */
  private fpsT = 0;
  private fpsN = 0;
  private fpsDropped = false;
  private watchFps(dt: number) {
    if (this.fpsDropped || document.hidden) return;
    this.fpsT += dt;
    if (this.fpsT <= 0) return;
    this.fpsN++;
    if (this.fpsT < 5) return;
    const fps = this.fpsN / this.fpsT;
    this.fpsT = 0;
    this.fpsN = 0;
    const q = this.save.settings.quality;
    if (fps >= 38 || q === 'low') return;
    const next: Quality = q === 'high' ? 'medium' : 'low';
    this.save.settings.quality = next;
    this.renderer.setQuality(next);
    this.persist();
    this.fpsDropped = true;
    this.hud.banner(`Graphics set to ${next.toUpperCase()} for smoother play (change in Settings)`, 'info', 3);
  }

  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const realDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.input.poll();
    const L = this.level;
    if (this.state === 'playing') this.watchFps(realDt);
    if (L && (this.state === 'playing' || this.state === 'bossIntro')) {
      if (this.input.consume('pause') && this.state === 'playing') this.pause();
      else if (this.freeze > 0) {
        this.freeze -= realDt;
        L.update(0, realDt);
      } else {
        const simDt = realDt * this.timeScale;
        const steps = Math.max(1, Math.ceil(simDt / (1 / 60)));
        const h = simDt / steps;
        for (let i = 0; i < steps; i++) {
          L.update(h, realDt / steps);
          if (i === 0) this.input.clearEdges();
        }
      }
      this.fx.update(realDt * this.timeScale * (this.freeze > 0 ? 0 : 1), realDt);
      if (this.slowT > 0) {
        this.slowT -= realDt;
        if (this.slowT <= 0) this.timeScale = 1;
      }
      this.hud.update(L, realDt);
      this.touch?.setSkills(L.player);
      if (this.pendingResult !== null) {
        if (now >= this.pendingResult) {
          this.pendingResult = null;
          this.state = 'result';
          this.timeScale = 1;
          this.input.exitLock();
          this.hud.show(false);
          this.menus.show(this.lastResult!.win ? 'victory' : 'defeat', this.lastResult!);
        }
      }
    } else if (L && this.state === 'result') {
      // keep the battlefield alive behind the results panel
      L.update(realDt * 0.5, realDt);
      this.fx.update(realDt * 0.5, realDt);
      this.input.clearEdges();
    } else if (this.state === 'menu') {
      if (this.menus.current === 'base') {
        this.base.update(realDt);
        this.baseTick -= realDt;
        if (this.baseTick <= 0) {
          this.baseTick = 1;
          // finish upgrade timers that ran out while looking at the base
          const done = BUILDINGS.some((b) => this.save.buildings[b.id].until && Date.now() >= this.save.buildings[b.id].until);
          if (done) {
            for (const b of BUILDINGS) buildingLevel(this.save, b.id);
            this.persist();
            this.audio.sfx('upgrade');
            this.menus.render('base');
          }
          this.base.sync(this.save.buildings);
          this.menus.tick();
        }
      } else this.showroom.update(realDt);
      this.input.clearEdges();
    } else {
      if (this.input.consume('pause') && this.state === 'paused' && this.menus.current === 'pause') this.resume();
      this.input.clearEdges();
    }
    this.audio.update(realDt, this);
    this.renderer.trackFrame(realDt);
    this.renderer.render();
  };
}
