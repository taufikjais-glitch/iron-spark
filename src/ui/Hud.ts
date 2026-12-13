import * as THREE from 'three';
import { BIOMES } from '../data/biomes';
import { TIER_COLOR } from '../data/heroes';
import type { Level } from '../world/Level';
import { Minimap } from './Minimap';

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/**
 * In-game HUD in the hex/angled style:
 *  top-left  hex portrait + HP / energy / shield bars
 *  top       boss HP bar across the screen (boss fights)
 *  top-right mission tracker + minimap
 *  right     combo counter;  bottom-centre (desktop) skill hexes with cooldowns
 *  plus waypoints, banners, crosshair, screen-edge hit flash and boss-intro letterbox.
 */
export class Hud {
  readonly root = h('div', 'hud');
  private portrait = h('div', 'portrait');
  private hpFill = h('div', 'bar-fill hp');
  private hpGhost = h('div', 'bar-ghost');
  private shFill = h('div', 'bar-fill sh');
  private hpText = h('span', 'bar-text');
  private enFill = h('div', 'bar-fill en');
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
  private combo = h('div', 'combo');
  private comboN = 0;
  private comboT = 0;
  private flash = h('div', 'hitflash');
  private skills = h('div', 'skills');
  private skillEls: HTMLDivElement[] = [];
  private banners = h('div', 'banners');
  private crosshair = h('div', 'crosshair');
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
    const tl = h('div', 'hud-tl');
    const hpBar = h('div', 'bar');
    hpBar.append(this.hpGhost, this.hpFill, this.shFill, this.hpText);
    const enBar = h('div', 'bar small');
    enBar.append(this.enFill, this.enText);
    const bars = h('div', 'bars');
    bars.append(this.heroName, hpBar, enBar, this.mode);
    tl.append(this.portrait, bars);
    const tr = h('div', 'hud-tr');
    const track = h('div', 'tracker');
    const objBar = h('div', 'obj-bar');
    objBar.append(this.objFill);
    track.append(this.lvlLabel, this.objTitle, this.objProg, objBar, this.objStatus);
    const mm = h('div', 'mm-wrap');
    mm.append(this.minimap.el, this.timer);
    tr.append(track, mm);
    const bb = h('div', 'boss-track');
    bb.append(this.bossGhost, this.bossFill);
    this.boss.append(this.bossName, bb, this.bossPhase);
    this.crosshair.innerHTML = '<i></i><i></i><i></i><i></i>';
    this.root.append(this.flash, this.wpLayer, tl, tr, this.boss, this.combo, this.skills, this.banners, this.crosshair, this.hint, this.cine);
    parent.appendChild(this.root);
    this.show(false);
  }

  /** Letterbox + title card for boss intros. */
  cinematic(on: boolean, name = '', title = '') {
    this.root.classList.toggle('cine-on', on);
    if (on)
      this.cine.innerHTML = `<i class="lb top"></i><i class="lb bot"></i><div class="cine-card"><small>WARNING · DREADFORGE TITAN</small><b>${name}</b><span>${title}</span><em>Tap / Space to skip</em></div>`;
  }

  show(v: boolean) {
    this.root.style.display = v ? '' : 'none';
  }

  setLevel(level: Level) {
    this.minimap.setLevel(level);
    const c = level.cfg;
    const hero = level.player.hero;
    const kind = c.defense ? ' · BASE DEFENCE' : c.kind === 'boss' ? ' · BOSS' : c.kind === 'miniboss' ? ' · MINI-BOSS' : '';
    this.lvlLabel.textContent = `LV ${c.n} · ${BIOMES[c.biome].name.toUpperCase()}${kind}`;
    this.heroName.innerHTML = `<b>${hero.name}</b> <small>RANK ${level.player.stats.rank}</small>`;
    this.portrait.style.setProperty('--hc', hero.color);
    this.portrait.style.setProperty('--tc', TIER_COLOR[hero.tier]);
    this.portrait.innerHTML = `<span>${hero.name[0]}</span><i>${hero.actives[0].icon}</i>`;
    this.skills.innerHTML = '';
    this.skillEls = hero.actives.map((a, i) => {
      const el = h('div', 'sk', `<span>${a.icon}</span><b>${i === 0 ? 'Q' : 'E'}</b><i></i>`);
      el.title = `${a.name} (${a.cost} energy)`;
      this.skills.appendChild(el);
      return el as HTMLDivElement;
    });
    this.ghostHp = 1;
    this.ghostBoss = 1;
    this.comboN = 0;
    this.comboT = 0;
    this.combo.className = 'combo';
    this.banners.innerHTML = '';
    this.last = {};
    const touch = level.game.input.isTouch;
    this.hint.textContent = touch ? '' : 'WASD move · Shift run · Space jump · C dodge · LMB combo · RMB shoot · Q / E skills · F transform · Esc pause';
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

  private pulse(el: HTMLElement, cls: string) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  flashEnergy() {
    this.pulse(this.enFill.parentElement!, 'deny');
  }
  /** A skill was pressed while on cooldown / without energy. */
  flashSkill(i: number) {
    this.flashEnergy();
    if (this.skillEls[i]) this.pulse(this.skillEls[i], 'deny');
  }
  skillUsed(i: number) {
    if (this.skillEls[i]) this.pulse(this.skillEls[i], 'fire');
  }
  /** Player landed a hit: grow the combo counter. */
  hit(crit: boolean) {
    this.comboN++;
    this.comboT = 2.2;
    if (this.comboN >= 3) {
      this.combo.innerHTML = `<b>${this.comboN}</b><span>HIT COMBO</span>`;
      this.combo.className = 'combo on' + (this.comboN >= 25 ? ' hot' : this.comboN >= 10 ? ' warm' : '');
      if (crit || this.comboN % 10 === 0) this.pulse(this.combo, 'pop');
    }
  }
  /** Player took damage: screen-edge flash scaled by the HP fraction lost. */
  hurt(frac: number) {
    this.flash.style.setProperty('--k', String(Math.min(1, 0.35 + frac * 6)));
    this.pulse(this.flash, 'on');
    this.comboN = 0;
    this.comboT = 0;
    this.combo.className = 'combo';
  }

  update(level: Level, realDt: number) {
    const p = level.player;
    const hpK = p.hp / p.maxHp;
    this.ghostHp = Math.max(hpK, this.ghostHp - realDt * 0.5);
    this.hpFill.style.width = `${hpK * 100}%`;
    this.hpGhost.style.width = `${this.ghostHp * 100}%`;
    this.shFill.style.width = `${Math.min(1, p.shieldHp / p.maxHp) * 100}%`;
    this.set('hp', this.hpText, `${Math.ceil(p.hp)} / ${p.maxHp}${p.shieldHp > 0 ? ` +${Math.ceil(p.shieldHp)}` : ''}`);
    this.enFill.style.width = `${(p.energy / p.maxEnergy) * 100}%`;
    this.set('en', this.enText, `${Math.floor(p.energy)}`);
    const vehicle = p.mode === 'vehicle';
    this.set('mode', this.mode, `<span class="${vehicle ? 'on' : ''}">${vehicle ? '▶ VEHICLE' : '◆ ROBOT'}</span>${p.cloakT > 0 ? ' <em>CLOAKED</em>' : ''}${p.auraT > 0 ? ' <em>AURA</em>' : ''}`, true);
    this.root.classList.toggle('low-hp', hpK < 0.3 && !p.dead);
    this.crosshair.style.display = vehicle && !p.hero.ranged.vehicle ? 'none' : '';
    // skills
    p.hero.actives.forEach((a, i) => {
      const el = this.skillEls[i];
      if (!el) return;
      const cd = p.cd[i] > 0 ? p.cd[i] / p.cdMax[i] : 0;
      el.style.setProperty('--cd', cd.toFixed(3));
      el.classList.toggle('ready', cd === 0 && p.energy >= a.cost);
      el.classList.toggle('noen', p.energy < a.cost);
      const t = p.cd[i] > 0 ? String(Math.ceil(p.cd[i])) : '';
      if (el.dataset.t !== t) {
        el.dataset.t = t;
        el.querySelector('i')!.textContent = t;
      }
    });
    // combo decay
    if (this.comboT > 0) {
      this.comboT -= realDt;
      if (this.comboT <= 0) {
        this.comboN = 0;
        this.combo.className = 'combo';
      }
    }

    const m = level.mission;
    if (m) {
      this.set('ot', this.objTitle, m.title);
      this.set('op', this.objProg, m.progressText());
      this.objFill.style.width = `${m.progress() * 100}%`;
      this.set('os', this.objStatus, m.status());
    }
    const t = level.time;
    this.set('tm', this.timer, `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · ${level.kills} KO`);

    const bb = level.bossBar();
    this.boss.classList.toggle('hidden', !bb);
    this.root.classList.toggle('has-boss', !!bb);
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
      y = Math.max(70, Math.min(H - 40, y));
      const dist = Math.round(Math.hypot(k.x - p.pos.x, k.z - p.pos.z));
      w.style.display = 'block';
      w.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%)`;
      w.style.color = k.color;
      const txt = `<b>⬢</b><span>${k.label ? k.label + ' · ' : ''}${dist}m</span>`;
      if (w.dataset.t !== txt) {
        w.dataset.t = txt;
        w.innerHTML = txt;
      }
    }
    this.minimap.update(level);
  }
}
