import { BIOMES } from '../data/biomes';
import { ENEMIES } from '../data/enemies';
import { HEROES, heroById } from '../data/heroes';
import { levelConfig, MAX_LEVEL, type MissionType } from '../data/levels';
import { UPGRADES } from '../data/upgrades';
import { heroUnlocked, totalStars, type SaveData } from '../core/Save';

export type Screen = 'title' | 'select' | 'map' | 'brief' | 'shop' | 'pause' | 'settings' | 'victory' | 'defeat' | 'none';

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
  unlocks: string[];
  firstClear: boolean;
}

export const MISSION_NAMES: Record<MissionType, string> = {
  generators: 'Destroy generators',
  rescue: 'Rescue allies',
  extract: 'Reach extraction',
  defend: 'Defend the beacon (90 s)',
  cores: 'Collect 10 Spark Cores',
  escort: 'Escort the convoy',
  boss: 'BOSS BATTLE',
  miniboss: 'Mini-boss',
};

/** Actions the menus can trigger; implemented by Game. */
export interface MenuActions {
  play(): void;
  openSelect(from: Screen): void;
  chooseHero(id: string): void;
  previewHero(id: string): void;
  openMap(): void;
  openBrief(n: number): void;
  startLevel(n: number): void;
  openShop(from: Screen): void;
  buy(id: string): void;
  openSettings(from: Screen): void;
  setSetting(k: string, v: number | string | boolean): void;
  resetProgress(): void;
  resume(): void;
  restart(): void;
  quitToMap(): void;
  back(): void;
  title(): void;
  bossName(n: number): string;
  click(): void;
}

const stars = (n: number, max = 3) => '★'.repeat(n) + '<i>' + '★'.repeat(max - n) + '</i>';
const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** DOM overlay menus. Each screen is rendered from save data; clicks are delegated to MenuActions. */
export class Menus {
  readonly root = document.createElement('div');
  current: Screen = 'none';
  private selIndex = 0;
  private mapScroll = 0;

  constructor(parent: HTMLElement, private a: MenuActions, private save: () => SaveData) {
    this.root.className = 'menus';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el || el.classList.contains('disabled')) return;
      this.a.click();
      this.handle(el.dataset.act!, el.dataset.arg ?? '');
    });
    // hero select: a double-tap anywhere outside the info card and buttons picks the hero shown
    let lastTap = 0;
    this.root.addEventListener('pointerup', (e) => {
      if (this.current !== 'select' || (e.target as HTMLElement).closest('.sel-card, button, [data-act]')) return;
      const now = performance.now();
      if (now - lastTap < 400) {
        lastTap = 0;
        this.a.click();
        this.handle('choose', '');
      } else lastTap = now;
    });
    this.root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (!el.dataset.set) return;
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      this.a.setSetting(el.dataset.set, v);
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      if (el.tagName === 'SELECT' && el.dataset.set) this.a.setSetting(el.dataset.set, el.value);
    });
  }

  private handle(act: string, arg: string) {
    const A = this.a;
    switch (act) {
      case 'play': return A.play();
      case 'select': return A.openSelect(this.current);
      case 'prevHero': return this.cycle(-1);
      case 'nextHero': return this.cycle(1);
      case 'choose': return A.chooseHero(HEROES[this.selIndex].id);
      case 'map': return A.openMap();
      case 'brief': return A.openBrief(Number(arg));
      case 'start': return A.startLevel(Number(arg));
      case 'shop': return A.openShop(this.current);
      case 'buy': return A.buy(arg);
      case 'settings': return A.openSettings(this.current);
      case 'reset':
        if (confirm('Reset ALL progress (levels, stars, XP, upgrades)?')) A.resetProgress();
        return;
      case 'resume': return A.resume();
      case 'restart': return A.restart();
      case 'quit': return A.quitToMap();
      case 'back': return A.back();
      case 'title': return A.title();
    }
  }

  private cycle(d: number) {
    this.selIndex = (this.selIndex + d + HEROES.length) % HEROES.length;
    this.a.previewHero(HEROES[this.selIndex].id);
    this.render('select');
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
      this.a.previewHero(HEROES[this.selIndex].id);
    }
    if (this.current === 'map') this.mapScroll = this.root.querySelector('.map-grid')?.scrollTop ?? 0;
    this.render(s, data);
  }

  render(s: Screen, data?: ResultData | number) {
    this.current = s;
    this.root.style.display = '';
    this.root.className = 'menus scr-' + s;
    const html = this.html(s, data);
    this.root.innerHTML = html;
    if (s === 'map') {
      const g = this.root.querySelector('.map-grid');
      if (g) {
        if (this.mapScroll) g.scrollTop = this.mapScroll;
        else this.root.querySelector('.tile.current')?.scrollIntoView({ block: 'center' });
      }
    }
  }

  private wallet(d: SaveData) {
    return `<div class="wallet"><span class="xp">XP ${d.xp.toLocaleString()}</span><span class="cores">◆ ${d.cores}</span><span class="st">★ ${totalStars(d)}/300</span></div>`;
  }

  private html(s: Screen, data?: ResultData | number): string {
    const d = this.save();
    switch (s) {
      case 'title':
        return `<div class="title-wrap">
          <div class="logo"><span class="l1">IRON SPARK</span><span class="l2">RISE OF THE VANGUARD</span></div>
          <div class="menu-col">
            <button class="btn primary big" data-act="play">${d.unlocked > 1 || d.totalXp > 0 ? 'CONTINUE' : 'PLAY'}</button>
            <button class="btn" data-act="select">HANGAR · HEROES</button>
            <button class="btn" data-act="shop">UPGRADES</button>
            <button class="btn" data-act="settings">SETTINGS</button>
          </div>
          <div class="foot">Level ${d.unlocked}/100 unlocked · ★ ${totalStars(d)} · An original game made with Three.js · All models and sounds are generated in code · v${__APP_VERSION__}</div>
        </div>`;

      case 'select': {
        const h = HEROES[this.selIndex];
        const unlocked = heroUnlocked(d, h.unlockAfter);
        const bar = (label: string, v: number) => `<div class="stat"><label>${label}</label><div class="sbar"><div style="width:${v * 100}%;background:${h.color}"></div></div></div>`;
        return `<div class="select-wrap">
          <div class="sel-head"><button class="btn ghost" data-act="back">◀ BACK</button><h2>CHOOSE YOUR HERO</h2>${this.wallet(d)}</div>
          <div class="sel-body">
            <button class="arrow" data-act="prevHero">‹</button>
            <div class="sel-spacer" ${unlocked ? 'data-act="choose"' : ''} title="Tap the hero to select"></div>
            <div class="sel-card panel ${unlocked ? '' : 'locked'}">
              <div class="hero-title" style="color:${h.color}">${h.name}</div>
              <div class="hero-sub">${h.title} · ${h.vehicleName}</div>
              <p>${h.blurb}</p>
              ${bar('HEALTH', h.bars.hp)}${bar('SPEED', h.bars.speed)}${bar('POWER', h.bars.power)}${bar('RANGE', h.bars.range)}
              <ul class="kit">
                <li><b>Melee</b> ${h.melee.name}</li>
                <li><b>Ranged</b> ${h.ranged.name}${h.ranged.vehicle ? ' (also in vehicle mode)' : ''}</li>
                <li><b>Special</b> ${h.special.name} <small>(${h.special.cost} energy)</small> — ${h.special.desc}</li>
                ${h.flies ? '<li><b>Flight</b> Flies in vehicle mode (Space up, C down)</li>' : ''}
              </ul>
              ${unlocked ? '' : `<div class="lock-msg">🔒 Clear level ${h.unlockAfter} to unlock</div>`}
            </div>
            <button class="arrow" data-act="nextHero">›</button>
          </div>
          <div class="sel-foot">
            <div class="sel-dots">${HEROES.map((x, i) => `<i class="${i === this.selIndex ? 'on' : ''}"></i>`).join('')}</div>
            ${unlocked
              ? `<button class="btn primary big sel-go" data-act="choose">${d.hero === h.id ? '✔ ' : ''}SELECT ${h.name.toUpperCase()} ▶</button>`
              : `<button class="btn big sel-go disabled">🔒 LOCKED</button>`}
          </div>
        </div>`;
      }

      case 'map': {
        let rows = '';
        for (let c = 1; c <= 10; c++) {
          const boss = levelConfig(c * 10);
          let tiles = '';
          for (let i = 1; i <= 10; i++) {
            const n = (c - 1) * 10 + i;
            const cfg = levelConfig(n);
            const locked = n > d.unlocked;
            const cls = ['tile', 'b-' + cfg.biome, locked ? 'locked' : '', n === d.unlocked ? 'current' : '', cfg.kind].join(' ');
            const tag = cfg.kind === 'boss' ? '<em>BOSS</em>' : cfg.kind === 'miniboss' ? '<em class="mini">MINI</em>' : '';
            tiles += `<div class="${cls}" ${locked ? '' : `data-act="brief" data-arg="${n}"`} title="${MISSION_NAMES[cfg.mission]}">
              <span class="num">${locked ? '🔒' : n}</span>${tag}<span class="stars">${locked ? '' : stars(d.stars[n - 1])}</span></div>`;
          }
          rows += `<div class="chapter"><div class="ch-head"><b>CHAPTER ${c}</b> · ${this.a.bossName(c * 10)} <small>${BIOMES[boss.biome].name}</small></div><div class="tiles">${tiles}</div></div>`;
        }
        return `<div class="map-wrap">
          <div class="sel-head"><button class="btn ghost" data-act="title">◀ TITLE</button><h2>CAMPAIGN</h2>${this.wallet(d)}</div>
          <div class="map-actions"><button class="btn" data-act="select">HANGAR (${heroById(d.hero).name})</button><button class="btn" data-act="shop">UPGRADES</button><button class="btn" data-act="settings">SETTINGS</button>
          <button class="btn primary" data-act="brief" data-arg="${d.unlocked}">▶ PLAY LEVEL ${d.unlocked}</button></div>
          <div class="map-grid">${rows}</div>
        </div>`;
      }

      case 'brief': {
        const n = data as number;
        const c = levelConfig(n);
        const types = c.types.map((t) => ENEMIES[t].name).join(', ');
        const title = c.kind === 'boss' ? this.a.bossName(n) : MISSION_NAMES[c.mission];
        return `<div class="center-wrap"><div class="panel brief">
          <div class="lvl-label">LEVEL ${n} · CHAPTER ${c.chapter} · ${BIOMES[c.biome].name.toUpperCase()}</div>
          <h2>${title}</h2>
          <div class="stars big">${stars(d.stars[n - 1])}</div>
          <table>
            <tr><td>Mission</td><td>${MISSION_NAMES[c.mission]}</td></tr>
            <tr><td>Enemy forces</td><td>${types}</td></tr>
            <tr><td>Threat</td><td>HP ×${c.hpMul.toFixed(2)} · Damage ×${c.dmgMul.toFixed(2)} · ${c.enemyCount} units${c.eliteChance ? ' · elites' : ''}</td></tr>
            <tr><td>Par time</td><td>${fmtTime(c.parTime)}${d.bestTime[n - 1] ? ` · best ${fmtTime(d.bestTime[n - 1])}` : ''}</td></tr>
            <tr><td>Rewards</td><td>${c.rewardXp} XP · ${c.rewardCores} ◆</td></tr>
            <tr><td>Hero</td><td>${heroById(d.hero).name} <a data-act="select">change</a></td></tr>
          </table>
          <p class="tip">★ clear · ★ finish above 50% HP · ★ beat the par time</p>
          <div class="row"><button class="btn ghost" data-act="map">BACK</button><button class="btn primary big" data-act="start" data-arg="${n}">DEPLOY</button></div>
        </div></div>`;
      }

      case 'shop': {
        const cards = UPGRADES.map((u) => {
          const r = d.upgrades[u.id];
          const maxed = r >= u.max;
          const cost = u.cost(r);
          const afford = d.xp >= cost.xp && d.cores >= cost.cores;
          const pips = u.max > 1 ? `<div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < r ? 'on' : ''}"></i>`).join('')}</div>` : '';
          return `<div class="panel up-card ${maxed ? 'maxed' : ''}">
            <div class="up-icon">${u.icon}</div>
            <div class="up-main"><b>${u.name}</b><small>${u.desc}</small>${pips}</div>
            <div class="up-buy">${maxed ? '<span class="owned">' + (u.max > 1 ? 'MAX' : 'OWNED') + '</span>' : `<div class="up-eff">${u.effect(r)}</div>
              <button class="btn ${afford ? 'primary' : 'disabled'}" data-act="buy" data-arg="${u.id}">${cost.xp} XP · ${cost.cores} ◆</button>`}</div>
          </div>`;
        }).join('');
        return `<div class="shop-wrap">
          <div class="sel-head"><button class="btn ghost" data-act="back">◀ BACK</button><h2>UPGRADE BAY</h2>${this.wallet(d)}</div>
          <p class="sub">Upgrades apply to every hero. Earn XP and Spark Cores (◆) by completing levels — better stars, bigger rewards.</p>
          <div class="up-list">${cards}</div>
        </div>`;
      }

      case 'pause':
        return `<div class="center-wrap"><div class="panel pause">
          <h2>PAUSED</h2>
          <div class="menu-col">
            <button class="btn primary" data-act="resume">RESUME</button>
            <button class="btn" data-act="restart">RESTART LEVEL</button>
            <button class="btn" data-act="settings">SETTINGS</button>
            <button class="btn ghost" data-act="quit">QUIT TO MAP</button>
          </div>
          <div class="controls">
            <b>Controls</b><br>WASD move · Shift run · Space jump · C dodge-roll<br>
            LMB / J melee combo · RMB / K shoot · Q special · F / E transform<br>
            Vehicle: W/S throttle, A/D steer, Shift boost · Jet: Space climb, C dive
          </div>
        </div></div>`;

      case 'settings': {
        const st = d.settings;
        const slider = (k: string, label: string, v: number, min = 0, max = 1, step = 0.05) =>
          `<label class="set-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${k}"></label>`;
        return `<div class="center-wrap"><div class="panel settings">
          <h2>SETTINGS</h2>
          ${slider('master', 'Master volume', st.master)}
          ${slider('music', 'Music', st.music)}
          ${slider('sfx', 'Sound effects', st.sfx)}
          ${slider('sensitivity', 'Mouse / look sensitivity', st.sensitivity, 0.2, 3, 0.1)}
          ${slider('shake', 'Screen shake', st.shake)}
          <label class="set-row"><span>Invert look Y</span><input type="checkbox" data-set="invertY" ${st.invertY ? 'checked' : ''}></label>
          <label class="set-row"><span>Graphics quality</span><select data-set="quality">
            ${['high', 'medium', 'low'].map((q) => `<option value="${q}" ${st.quality === q ? 'selected' : ''}>${q.toUpperCase()}</option>`).join('')}
          </select></label>
          <div class="row"><button class="btn danger" data-act="reset">RESET PROGRESS</button><button class="btn primary" data-act="back">DONE</button></div>
        </div></div>`;
      }

      case 'victory':
      case 'defeat': {
        const r = data as ResultData;
        const win = r.win;
        const next = Math.min(MAX_LEVEL, r.n + 1);
        const flags = ['Mission complete', 'Finished above 50% HP', 'Under par time'];
        return `<div class="center-wrap"><div class="panel result ${win ? 'win' : 'lose'}">
          <div class="lvl-label">LEVEL ${r.n}</div>
          <h1>${win ? (r.n === MAX_LEVEL ? 'THE VANGUARD RISES!' : 'VICTORY') : 'DEFEAT'}</h1>
          ${win
            ? `<div class="stars huge">${r.starFlags.map((f, i) => `<span class="${f ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.35}s">★</span>`).join('')}</div>
               <ul class="star-list">${flags.map((f, i) => `<li class="${r.starFlags[i] ? 'ok' : ''}">${r.starFlags[i] ? '✔' : '✖'} ${f}</li>`).join('')}</ul>`
            : `<p class="reason">${r.reason}</p><p class="tip">Tip: ${tip(r.n)}</p>`}
          <div class="res-stats">
            <div><small>TIME</small><b>${fmtTime(r.time)}</b></div>
            <div><small>KOs</small><b>${r.kills}</b></div>
            <div><small>DAMAGE TAKEN</small><b>${Math.round(r.damage)}</b></div>
            <div><small>XP</small><b class="xp">+${r.xp}</b></div>
            <div><small>CORES</small><b class="cores">+${r.cores} ◆</b></div>
          </div>
          ${r.unlocks.map((u) => `<div class="unlock">🔓 ${u}</div>`).join('')}
          <div class="row">
            ${win && r.n < MAX_LEVEL ? `<button class="btn primary big" data-act="brief" data-arg="${next}">NEXT LEVEL ▶</button>` : ''}
            ${!win ? `<button class="btn primary big" data-act="start" data-arg="${r.n}">RETRY</button>` : `<button class="btn" data-act="start" data-arg="${r.n}">REPLAY</button>`}
            <button class="btn" data-act="shop">UPGRADES</button>
            <button class="btn ghost" data-act="map">LEVEL MAP</button>
          </div>
        </div></div>`;
      }
      default:
        return '';
    }
  }
}

function tip(n: number) {
  const tips = [
    'Dodge-roll (C) makes you briefly invulnerable — roll through big attacks.',
    'Brutes block hits from the front. Flank them, or use your special.',
    'Transform (F) to race across the map; ramming at full speed wrecks small drones.',
    'Jump over red shockwave rings.',
    'Spend XP and Spark Cores in the Upgrade Bay between levels.',
    'Glowing cores on bosses are weak points: hits there do ×2.5 damage.',
    'Enemies drop green health orbs — grab them when low.',
    'Snipers show a red laser before they fire. Break line of sight or dodge.',
  ];
  return tips[n % tips.length];
}
