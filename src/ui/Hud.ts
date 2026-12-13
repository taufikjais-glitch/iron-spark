import * as THREE from 'three';
import { BIOMES } from '../data/biomes';
import type { Level } from '../world/Level';
import { Minimap } from './Minimap';

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/** In-game HUD: health/energy, mode, objective, minimap, boss bar, waypoints, banners, crosshair. */
export class Hud {
  readonly root = h('div', 'hud');
  private hpFill = h('div', 'bar-fill hp');
  private hpGhost = h('div', 'bar-ghost');
  private hpText = h('span', 'bar-text');
  private enFill = h('div', 'bar-fill en');
  private enMark = h('div', 'en-mark');
  private enText = h('span', 'bar-text');
  private heroName = h('div', 'hero-name');
  private mode = h('div', 'mode');
  private objTitle = h('div', 'obj-title');
  private objProg = h('div', 'obj-prog');
  private objFill = h('div', 'obj-fill');
  private objStatus = h('div', 'obj-status');
  private lvlLabel = h('div', 'lvl-label');
  private timer = h('div', 'timer');
  private boss = h('div', 'boss-bar hidden');
  private bossName = h('div', 'boss-name');
  private bossFill = h('div', 'boss-fill');
  private bossGhost = h('div', 'boss-ghost');
  private bossPhase = h('div', 'boss-phase');
  private banners = h('div', 'banners');
  private crosshair = h('div', 'crosshair');
  private vignette = h('div', 'vignette');
  private waypoints: HTMLDivElement[] = [];
  private wpLayer = h('div', 'wp-layer');
  private hint = h('div', 'hint');
  private cine = h('div', 'cine');
  readonly minimap = new Minimap();
  private ghostHp = 1;
  private ghostBoss = 1;
  private v = new THREE.Vector3();
  private last: Record<string, string> = {};

  constructor(parent: HTMLElement) {
    const tl = h('div', 'hud-tl panel');
    const hpBar = h('div', 'bar');
    hpBar.append(this.hpGhost, this.hpFill, this.hpText);
    const enBar = h('div', 'bar small');
    enBar.append(this.enFill, this.enMark, this.enText);
    tl.append(this.heroName, hpBar, enBar, this.mode);
    const tc = h('div', 'hud-tc panel');
    const objBar = h('div', 'obj-bar');
    objBar.append(this.objFill);
    tc.append(this.lvlLabel, this.objTitle, this.objProg, objBar, this.objStatus);
    const tr = h('div', 'hud-tr');
    tr.append(this.minimap.el, this.timer);
    const bb = h('div', 'boss-track');
    bb.append(this.bossGhost, this.bossFill);
    this.boss.append(this.bossName, bb, this.bossPhase);
    this.crosshair.innerHTML = '<i></i><i></i><i></i><i></i>';
    this.root.append(this.vignette, this.wpLayer, tl, tc, tr, this.boss, this.banners, this.crosshair, this.hint, this.cine);
    parent.appendChild(this.root);
    this.show(false);
  }

  /** Letterbox + title card for boss intros. */
  cinematic(on: boolean, name = '', title = '') {
    this.root.classList.toggle('cine-on', on);
    if (on) this.cine.innerHTML = `<i class="lb top"></i><i class="lb bot"></i><div class="cine-card"><small>WARNING · DREADFORGE TITAN</small><b>${name}</b><span>${title}</span><em>Click / Space to skip</em></div>`;
  }

  show(v: boolean) {
    this.root.style.display = v ? '' : 'none';
  }

  setLevel(level: Level) {
    this.minimap.setLevel(level);
    const c = level.cfg;
    const kind = c.kind === 'boss' ? ' · BOSS' : c.kind === 'miniboss' ? ' · MINI-BOSS' : '';
    this.lvlLabel.textContent = `LEVEL ${c.n} · ${BIOMES[c.biome].name.toUpperCase()}${kind}`;
    this.heroName.innerHTML = `<b style="color:${level.player.hero.color}">${level.player.hero.name}</b> <small>${level.player.hero.title}</small>`;
    this.ghostHp = 1;
    this.ghostBoss = 1;
    this.banners.innerHTML = '';
    this.last = {};
    this.enMark.style.left = `${(level.player.hero.actives[0].cost / level.player.maxEnergy) * 100}%`;
    const touch = level.game.input.isTouch;
    this.hint.textContent = touch
      ? ''
      : 'WASD move · Shift run · Space jump · C dodge · LMB combo · RMB shoot · Q special · F transform · Esc pause';
    this.hint.style.opacity = '1';
    setTimeout(() => (this.hint.style.opacity = '0'), 9000);
  }

  private set(key: string, el: HTMLElement, text: string, html = false) {
    if (this.last[key] === text) return;
    this.last[key] = text;
    if (html) el.innerHTML = text;
    else el.textContent = text;
  }

  banner(text: string, kind: 'info' | 'big' | 'warn' = 'info', dur = 2.2) {
    const b = h('div', 'banner ' + kind, text);
    this.banners.appendChild(b);
    setTimeout(() => b.classList.add('out'), dur * 1000);
    setTimeout(() => b.remove(), dur * 1000 + 500);
    while (this.banners.children.length > 3) this.banners.firstChild?.remove();
  }

  flashEnergy() {
    this.enFill.parentElement!.classList.remove('deny');
    void this.enFill.offsetWidth;
    this.enFill.parentElement!.classList.add('deny');
  }

  /** A skill was pressed while on cooldown. */
  flashSkill(_i: number) {
    this.flashEnergy();
  }
  skillUsed(_i: number) {}

  update(level: Level, realDt: number) {
    const p = level.player;
    const hpK = p.hp / p.maxHp;
    this.ghostHp = Math.max(hpK, this.ghostHp - realDt * 0.5);
    this.hpFill.style.width = `${hpK * 100}%`;
    this.hpGhost.style.width = `${this.ghostHp * 100}%`;
    this.set('hp', this.hpText, `${Math.ceil(p.hp)} / ${p.maxHp}`);
    this.enFill.style.width = `${(p.energy / p.maxEnergy) * 100}%`;
    this.enFill.classList.toggle('ready', p.energy >= p.hero.actives[0].cost);
    this.set('en', this.enText, `ENERGY · ${Math.floor(p.energy)}`);
    const vehicle = p.mode === 'vehicle';
    this.set('mode', this.mode, `<span class="${vehicle ? 'on' : ''}">${vehicle ? '▶ VEHICLE' : '◆ ROBOT'}</span> <small>${p.transforming ? 'TRANSFORMING…' : vehicle ? p.hero.vehicleName : 'combat mode'}</small>`, true);
    this.root.classList.toggle('low-hp', hpK < 0.3 && !p.dead);
    this.vignette.style.opacity = String(Math.min(1, p.hurtT * 3));
    this.crosshair.style.display = vehicle && !p.hero.ranged.vehicle ? 'none' : '';

    const m = level.mission;
    if (m) {
      this.set('ot', this.objTitle, m.title);
      this.set('op', this.objProg, m.progressText());
      this.objFill.style.width = `${m.progress() * 100}%`;
      this.set('os', this.objStatus, m.status());
    }
    const t = level.time;
    this.set('tm', this.timer, `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · ${level.kills} KO`);

    // boss bar
    const bb = level.bossBar();
    this.boss.classList.toggle('hidden', !bb);
    if (bb) {
      this.ghostBoss = Math.max(bb.frac, this.ghostBoss - realDt * 0.25);
      this.set('bn', this.bossName, bb.name);
      this.set('bp', this.bossPhase, bb.phase);
      this.bossFill.style.width = `${bb.frac * 100}%`;
      this.bossGhost.style.width = `${this.ghostBoss * 100}%`;
    }

    // 3D waypoints for objectives
    const marks = (m?.markers() ?? []).filter((k) => k.waypoint);
    while (this.waypoints.length < marks.length) {
      const w = h('div', 'waypoint');
      this.wpLayer.appendChild(w);
      this.waypoints.push(w);
    }
    const cam = level.game.renderer.camera;
    const W = window.innerWidth, H = window.innerHeight;
    for (let i = 0; i < this.waypoints.length; i++) {
      const w = this.waypoints[i];
      const k = marks[i];
      if (!k) {
        w.style.display = 'none';
        continue;
      }
      this.v.set(k.x, 6, k.z).project(cam);
      let x = ((this.v.x + 1) / 2) * W, y = ((1 - this.v.y) / 2) * H;
      const behind = this.v.z > 1;
      if (behind) {
        x = W - x;
        y = H - 60;
      }
      x = Math.max(30, Math.min(W - 30, x));
      y = Math.max(90, Math.min(H - 40, y));
      const dist = Math.round(Math.hypot(k.x - p.pos.x, k.z - p.pos.z));
      w.style.display = 'block';
      w.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%)`;
      w.style.color = k.color;
      const txt = `<b>◆</b><span>${k.label ? k.label + ' · ' : ''}${dist}m</span>`;
      if (w.dataset.t !== txt) {
        w.dataset.t = txt;
        w.innerHTML = txt;
      }
    }
    this.minimap.update(level);
  }
}
