import { TouchControls } from '../ui/TouchControls';
import { Input } from './Input';
import { Pool } from './Pool';
import { clearSave, defaultSave, heroUnlocked, loadSave, statsFromSave, writeSave, type SaveData } from './Save';
import { Renderer, type Quality } from '../render/Renderer';
import { CameraRig } from '../render/CameraRig';
import { Effects } from '../render/Effects';
import { RobotModel } from '../render/ModelKit';
import { Showroom } from '../render/Showroom';
import { Projectiles } from '../entities/Projectiles';
import { Audio } from '../audio/Audio';
import { Level } from '../world/Level';
import { levelConfig, MAX_LEVEL } from '../data/levels';
import { ENEMIES, type EnemyType } from '../data/enemies';
import { HEROES, heroById, type HeroId } from '../data/heroes';
import { UPGRADES, type UpgradeId } from '../data/upgrades';
import type { PlayerStats } from '../entities/Player';
import { Hud } from '../ui/Hud';
import { Menus, type ResultData, type Screen } from '../ui/Menus';
import { bossName } from '../data/bosses';

export type GameState = 'menu' | 'playing' | 'paused' | 'bossIntro' | 'result';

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
  private touch: TouchControls | null = null;
  /** `?hero=` in dev mode: play any hero, even a locked one, without touching the save. */
  private devHero: HeroId | null = null;
  private lastResult: ResultData | null = null;

  constructor(canvas: HTMLCanvasElement, readonly ui: HTMLElement) {
    this.save = loadSave();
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
      this.touch = new TouchControls(this.hud.root, this.input, () => this.pause());
    }
    this.renderer.onResize = (w, h) => this.showroom.resize(w, h);
    this.showroom.resize(window.innerWidth, window.innerHeight);
    this.menus = new Menus(ui, this.menuActions(), () => this.save);
    this.applySettings();
    canvas.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'playing') this.input.requestLock();
    });
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: true });
    this.input.onPointerLockLost = () => {
      if (this.state === 'playing' && !this.input.isTouch) this.pause();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
  }

  // ================================================================== progression helpers
  playerStats(): PlayerStats {
    return statsFromSave(this.save);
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
  private menuActions() {
    return {
      play: () => {
        const unlockedHero = HEROES.some((h) => h.id === this.save.hero);
        if (!unlockedHero || this.save.totalXp === 0) this.openScreen('select');
        else this.openScreen('map');
      },
      openSelect: (from: Screen) => this.openScreen('select', from),
      chooseHero: (id: string) => {
        const h = heroById(id);
        if (!heroUnlocked(this.save, h.unlockAfter)) return;
        this.save.hero = id as HeroId;
        this.persist();
        this.audio.sfx('transformOut');
        // Changing hero from the level map or a briefing goes back there; picking a hero from the
        // title screen (PLAY / HANGAR) deploys straight into the next level, level 1 on a new save.
        const prev = this.backStack[this.backStack.length - 1];
        if (prev === 'brief' || prev === 'map' || prev === 'shop') this.back();
        else this.startLevel(this.save.unlocked);
      },
      previewHero: (id: string) => {
        this.showroom.setHero(id);
        this.showroom.setLocked(!heroUnlocked(this.save, heroById(id).unlockAfter));
      },
      openMap: () => this.openScreen('map'),
      openBrief: (n: number) => this.openScreen('brief', undefined, n),
      startLevel: (n: number) => this.startLevel(n),
      openShop: (from: Screen) => this.openScreen('shop', from),
      buy: (id: string) => this.buy(id as UpgradeId),
      openSettings: (from: Screen) => this.openScreen('settings', from),
      setSetting: (k: string, v: number | string | boolean) => {
        (this.save.settings as unknown as Record<string, unknown>)[k] = v;
        this.persist();
        this.applySettings();
      },
      resetProgress: () => {
        clearSave();
        const settings = this.save.settings;
        this.save = defaultSave();
        this.save.settings = settings;
        this.persist();
        this.openScreen('title');
      },
      resume: () => this.resume(),
      restart: () => this.level && this.startLevel(this.level.cfg.n),
      quitToMap: () => this.quitToMap(),
      back: () => this.back(),
      title: () => this.openScreen('title'),
      bossName: (n: number) => bossName(n),
      click: () => this.audio.sfx('ui'),
    };
  }

  /** Open a menu screen. Menu screens render the hangar showroom unless a level is paused behind. */
  openScreen(s: Screen, from?: Screen, data?: number) {
    const overLevel = s === 'settings' && (this.state === 'paused' || from === 'pause');
    if (from) this.backStack.push(from);
    else if (s === 'title' || s === 'map') this.backStack = [];
    else if (this.menus.current !== 'none' && this.menus.current !== s) this.backStack.push(this.menus.current);
    if (!overLevel && s !== 'pause') {
      if (this.level && this.state !== 'paused') {
        this.level.dispose();
        this.level = null;
      }
      if (this.state === 'paused' || this.state === 'result') {
        this.level?.dispose();
        this.level = null;
      }
      this.state = 'menu';
      this.hud.show(false);
      this.renderer.use(this.showroom.scene, this.showroom.camera);
      this.showroom.setHero(this.save.hero);
      this.showroom.setLocked(false);
      this.showroom.offset = s === 'select' ? -1 : s === 'title' ? 0.6 : 0;
      this.audio.music('menu');
      this.input.exitLock();
    }
    this.menus.show(s, data);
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
    if (prev === 'brief') return this.openScreen('map');
    this.openScreen(prev ?? 'title');
  }

  private buy(id: UpgradeId) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return;
    const r = this.save.upgrades[id];
    if (r >= u.max) return;
    const c = u.cost(r);
    if (this.save.xp < c.xp || this.save.cores < c.cores) return;
    this.save.xp -= c.xp;
    this.save.cores -= c.cores;
    this.save.upgrades[id] = r + 1;
    this.persist();
    this.audio.sfx('upgrade');
    this.menus.render('shop');
  }

  startLevel(n: number) {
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
    const hero = this.devHero ?? (heroUnlocked(this.save, heroById(this.save.hero).unlockAfter) ? this.save.hero : 'titan');
    this.level = new Level(this, levelConfig(n), hero);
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

  quitToMap() {
    this.state = 'result';
    this.openScreen('map');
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
    const p = L.player;
    const hpFrac = p.hp / p.maxHp;
    const starFlags: [boolean, boolean, boolean] = [win, win && hpFrac >= 0.5, win && L.time <= L.cfg.parTime];
    const starsN = starFlags.filter(Boolean).length;
    const firstClear = win && n >= d.unlocked;
    const k = win ? (firstClear ? 1 : 0.5) : 0.35;
    const xp = Math.round(((win ? L.cfg.rewardXp : 0) + L.xpEarned) * k * (win ? 1 + 0.1 * (starsN - 1) : 1));
    const cores = win ? Math.round((L.cfg.rewardCores + L.coresCollected) * (firstClear ? 1 : 0.5)) : Math.floor(L.coresCollected / 2);
    const unlocks: string[] = [];
    const before = d.unlocked;
    d.xp += xp;
    d.totalXp += xp;
    d.cores += cores;
    if (win) {
      d.stars[n - 1] = Math.max(d.stars[n - 1], starsN);
      d.bestTime[n - 1] = d.bestTime[n - 1] ? Math.min(d.bestTime[n - 1], L.time) : L.time;
      d.unlocked = Math.min(MAX_LEVEL, Math.max(d.unlocked, n + 1));
      if (L.cfg.kind === 'boss') d.bossesBeaten = Math.max(d.bossesBeaten, L.cfg.chapter);
      for (const h of HEROES) if (h.unlockAfter > 0 && before <= h.unlockAfter && d.unlocked > h.unlockAfter) unlocks.push(`New hero unlocked: ${h.name}!`);
      if (n % 10 === 0 && n < MAX_LEVEL) unlocks.push(`Chapter ${n / 10 + 1} unlocked`);
    }
    this.persist();
    return { win, n, reason, time: L.time, kills: L.kills, damage: L.damageTaken, hpFrac, stars: starsN, starFlags, xp, cores, unlocks, firstClear };
  }

  start() {
    this.renderer.use(this.showroom.scene, this.showroom.camera);
    this.showroom.setHero(this.save.hero);
    const params = new URLSearchParams(location.search);
    const lv = params.get('level');
    const ph = params.get('hero');
    if (ph && params.has('dev') && HEROES.some((h) => h.id === ph)) this.devHero = ph as HeroId;
    if (lv && params.has('dev')) {
      this.save.unlocked = Math.max(this.save.unlocked, Number(lv));
      this.startLevel(Number(lv));
    } else this.openScreen('title');
    requestAnimationFrame(this.frame);
  }

  // ================================================================== main loop
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const realDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.input.poll();
    const L = this.level;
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
      this.touch?.setSpecialReady(L.player.energy >= L.player.hero.special.cost);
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
      this.showroom.update(realDt);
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
