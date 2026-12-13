import type { Action, Input } from '../core/Input';
import type { Player } from '../entities/Player';

/**
 * On-screen controls for phones/tablets:
 *  • left side  — floating joystick (appears where the thumb lands; full tilt = run)
 *  • right side — drag to look/aim
 *  • hex buttons — Attack (big), Shoot, Skill 1, Skill 2, Transform, Dodge, Jump, Pause
 * Buttons can be resized and dragged to new spots (Settings → Move controls); offsets are saved.
 * Writes into Input.virtual / Input.virtualPress, so gameplay code is identical to desktop.
 */
const BUTTONS: { id: string; label: string; name: string; acts: Action[] }[] = [
  { id: 'atk', label: '⚔', name: 'ATTACK', acts: ['attack'] },
  { id: 'sht', label: '✦', name: 'SHOOT', acts: ['shoot'] },
  { id: 'spc', label: '1', name: 'SKILL 1', acts: ['special'] },
  { id: 'sp2', label: '2', name: 'SKILL 2', acts: ['special2'] },
  { id: 'trf', label: '⇄', name: 'TRANSFORM', acts: ['transform'] },
  { id: 'ddg', label: '↻', name: 'DODGE', acts: ['dodge', 'down'] },
  { id: 'jmp', label: '⤒', name: 'JUMP', acts: ['jump', 'up'] },
];

export class TouchControls {
  readonly root = document.createElement('div');
  private stick = document.createElement('div');
  private knob = document.createElement('div');
  private stickId: number | null = null;
  private lookId: number | null = null;
  private ox = 0;
  private oy = 0;
  private lx = 0;
  private ly = 0;
  private els = new Map<string, HTMLElement>();
  private offs: Record<string, [number, number]> = {};
  private scale = 1;
  private editing = false;
  private skillIcons = ['', ''];

  constructor(parent: HTMLElement, input: Input, onPause: () => void, private onLayout: (k: string, v: [number, number] | null) => void) {
    this.root.className = 'touch';
    const zone = document.createElement('div');
    zone.className = 't-zone';
    this.stick.className = 't-stick';
    this.knob.className = 't-knob';
    this.stick.appendChild(this.knob);
    this.root.append(zone, this.stick);
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = 't-btn b-' + b.id;
      el.innerHTML = `<span class="t-ic">${b.label}</span><small>${b.name}</small><i class="t-cd"></i>`;
      let drag: { x: number; y: number; ox: number; oy: number } | null = null;
      const down = (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        if (this.editing) {
          const o = this.offs[b.id] ?? [0, 0];
          drag = { x: e.clientX, y: e.clientY, ox: o[0], oy: o[1] };
          el.classList.add('on');
          return;
        }
        el.classList.add('on');
        for (const a of b.acts) input.virtualPress(a, true);
      };
      const move = (e: PointerEvent) => {
        if (!drag) return;
        const v: [number, number] = [Math.round(drag.ox + e.clientX - drag.x), Math.round(drag.oy + e.clientY - drag.y)];
        this.offs[b.id] = v;
        this.place(b.id);
      };
      const up = () => {
        el.classList.remove('on');
        if (drag) {
          drag = null;
          this.clampIn(b.id);
          this.onLayout(b.id, this.offs[b.id] ?? null);
          return;
        }
        for (const a of b.acts) input.virtualPress(a, false);
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      this.els.set(b.id, el);
      this.root.appendChild(el);
    }
    const pause = document.createElement('div');
    pause.className = 't-btn b-pause';
    pause.innerHTML = '<span class="t-ic">II</span>';
    pause.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.editing) onPause();
    });
    this.root.appendChild(pause);

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.editing) return;
      zone.setPointerCapture(e.pointerId);
      if (e.clientX < window.innerWidth * 0.42 && this.stickId === null) {
        this.stickId = e.pointerId;
        this.ox = e.clientX;
        this.oy = e.clientY;
        this.stick.style.display = 'block';
        this.stick.style.left = `${this.ox}px`;
        this.stick.style.top = `${this.oy}px`;
        this.knob.style.transform = 'translate(-50%,-50%)';
      } else if (this.lookId === null) {
        this.lookId = e.pointerId;
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        const R = 60;
        let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
        const l = Math.hypot(dx, dy);
        if (l > R) {
          dx *= R / l;
          dy *= R / l;
        }
        this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        input.virtual.x = dx / R;
        input.virtual.y = -dy / R;
        if (l > R * 0.92) input.virtual.held.add('run');
        else input.virtual.held.delete('run');
      } else if (e.pointerId === this.lookId) {
        input.lookX += (e.clientX - this.lx) * 1.5;
        input.lookY += (e.clientY - this.ly) * 1.5;
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) {
        this.stickId = null;
        this.stick.style.display = 'none';
        input.virtual.x = input.virtual.y = 0;
        input.virtual.held.delete('run');
      } else if (e.pointerId === this.lookId) this.lookId = null;
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    parent.appendChild(this.root);
    window.addEventListener('resize', () => this.els.forEach((_, k) => this.place(k)));
  }

  private place(id: string) {
    const el = this.els.get(id)!;
    const [dx, dy] = this.offs[id] ?? [0, 0];
    el.style.transform = `translate(${dx}px, ${dy}px) scale(${this.scale})`;
  }

  /** Keep a dragged button fully on screen. */
  private clampIn(id: string) {
    const el = this.els.get(id)!;
    const r = el.getBoundingClientRect();
    const o = this.offs[id] ?? [0, 0];
    let [dx, dy] = o;
    if (r.left < 4) dx += 4 - r.left;
    if (r.right > innerWidth - 4) dx -= r.right - innerWidth + 4;
    if (r.top < 4) dy += 4 - r.top;
    if (r.bottom > innerHeight - 4) dy -= r.bottom - innerHeight + 4;
    this.offs[id] = [Math.round(dx), Math.round(dy)];
    this.place(id);
  }

  applyLayout(scale: number, layout: Record<string, [number, number]>) {
    this.scale = scale;
    this.offs = { ...layout };
    this.els.forEach((_, k) => this.place(k));
  }

  setEdit(on: boolean) {
    this.editing = on;
    this.root.classList.toggle('edit', on);
  }

  /** Skill buttons: hero icons, cooldown sweep, energy readiness. */
  setSkills(p: Player) {
    p.hero.actives.forEach((a, i) => {
      const el = this.els.get(i === 0 ? 'spc' : 'sp2');
      if (!el) return;
      if (this.skillIcons[i] !== a.icon) {
        this.skillIcons[i] = a.icon;
        el.querySelector('.t-ic')!.textContent = a.icon;
        el.querySelector('small')!.textContent = a.name.toUpperCase();
      }
      const cd = p.cd[i] > 0 ? p.cd[i] / p.cdMax[i] : 0;
      el.style.setProperty('--cd', cd.toFixed(3));
      el.classList.toggle('ready', cd === 0 && p.energy >= a.cost);
      const t = p.cd[i] > 0 ? String(Math.ceil(p.cd[i])) : '';
      const c = el.querySelector('.t-cd')!;
      if (c.textContent !== t) c.textContent = t;
    });
    this.els.get('trf')?.classList.toggle('veh', p.mode === 'vehicle');
  }
}
