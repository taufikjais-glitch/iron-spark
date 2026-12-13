import type { Action, Input } from '../core/Input';
import type { Player } from '../entities/Player';

/**
 * On-screen controls for phones/tablets:
 *  • left half  — floating joystick (appears where the thumb lands; full tilt = run)
 *  • right half — drag to look/aim
 *  • buttons    — attack, shoot, jump, dodge, special, transform, pause
 * Writes into Input.virtual / Input.virtualPress, so gameplay code is identical to desktop.
 */
const BUTTONS: { id: string; label: string; acts: Action[]; cls: string }[] = [
  { id: 'atk', label: '⚔', acts: ['attack'], cls: 'b-atk' },
  { id: 'sht', label: '✦', acts: ['shoot'], cls: 'b-sht' },
  { id: 'jmp', label: '⤒', acts: ['jump', 'up'], cls: 'b-jmp' },
  { id: 'ddg', label: '↻', acts: ['dodge', 'down'], cls: 'b-ddg' },
  { id: 'spc', label: '1', acts: ['special'], cls: 'b-spc' },
  { id: 'sp2', label: '2', acts: ['special2'], cls: 'b-sp2' },
  { id: 'trf', label: '⇄', acts: ['transform'], cls: 'b-trf' },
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

  constructor(parent: HTMLElement, input: Input, onPause: () => void) {
    this.root.className = 'touch';
    const zone = document.createElement('div');
    zone.className = 't-zone';
    this.stick.className = 't-stick';
    this.knob.className = 't-knob';
    this.stick.appendChild(this.knob);
    this.root.append(zone, this.stick);
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = 't-btn ' + b.cls;
      el.textContent = b.label;
      const down = (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        el.classList.add('on');
        for (const a of b.acts) input.virtualPress(a, true);
      };
      const up = () => {
        el.classList.remove('on');
        for (const a of b.acts) input.virtualPress(a, false);
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      this.root.appendChild(el);
    }
    const pause = document.createElement('div');
    pause.className = 't-btn b-pause';
    pause.textContent = 'II';
    pause.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onPause();
    });
    this.root.appendChild(pause);

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      if (e.clientX < window.innerWidth * 0.45 && this.stickId === null) {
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
  }

  setSkills(p: Player) {
    const els = [this.root.querySelector('.b-spc'), this.root.querySelector('.b-sp2')];
    p.hero.actives.forEach((a, i) => els[i]?.classList.toggle('ready', p.energy >= a.cost && p.cd[i] <= 0));
  }
}
