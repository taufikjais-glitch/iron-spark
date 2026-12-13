/**
 * Unified input: keyboard + mouse (pointer lock) on desktop, virtual joystick/buttons on touch.
 * Gameplay code only reads the abstract actions below, never raw keys.
 */
export type Action = 'jump' | 'dodge' | 'attack' | 'shoot' | 'special' | 'special2' | 'transform' | 'pause' | 'run' | 'up' | 'down';

const KEYMAP: Record<string, Action[]> = {
  Space: ['jump', 'up'],
  KeyC: ['dodge', 'down'],
  ControlLeft: ['down'],
  ShiftLeft: ['run'],
  ShiftRight: ['run'],
  KeyJ: ['attack'],
  KeyK: ['shoot'],
  KeyQ: ['special'],
  KeyL: ['special'],
  KeyR: ['special2'],
  KeyU: ['special2'],
  KeyF: ['transform'],
  KeyE: ['special2'],
  Escape: ['pause'],
  KeyP: ['pause'],
};

export class Input {
  moveX = 0;
  moveY = 0;
  lookX = 0;
  lookY = 0;
  sensitivity = 1;
  invertY = false;
  pointerLocked = false;
  isTouch = false;

  private keys = new Set<string>();
  private held = new Set<Action>();
  private edges = new Set<Action>();
  /** Virtual (touch) state written by TouchControls. */
  virtual = { x: 0, y: 0, held: new Set<Action>() };
  onPointerLockLost?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    const force = new URLSearchParams(location.search).get('touch');
    this.isTouch = force !== null ? force !== '0' : matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && !matchMedia('(pointer: fine)').matches);
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
      for (const a of KEYMAP[e.code] ?? []) this.press(a);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      for (const a of KEYMAP[e.code] ?? []) this.held.delete(a);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.held.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.press('attack');
      if (e.button === 2) this.press('shoot');
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.held.delete('attack');
      if (e.button === 2) this.held.delete('shoot');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.lookX += e.movementX;
      this.lookY += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === canvas;
      if (was && !this.pointerLocked) this.onPointerLockLost?.();
    });
  }

  requestLock() {
    if (this.isTouch || this.pointerLocked) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* ignored: some browsers refuse without a gesture */
    }
  }
  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  press(a: Action) {
    if (!this.held.has(a)) this.edges.add(a);
    this.held.add(a);
  }
  release(a: Action) {
    this.held.delete(a);
  }
  /** Touch buttons call this. */
  virtualPress(a: Action, down: boolean) {
    if (down) {
      if (!this.virtual.held.has(a)) this.edges.add(a);
      this.virtual.held.add(a);
    } else this.virtual.held.delete(a);
  }

  isHeld(a: Action) {
    return this.held.has(a) || this.virtual.held.has(a);
  }
  wasPressed(a: Action) {
    return this.edges.has(a);
  }
  consume(a: Action) {
    const had = this.edges.has(a);
    this.edges.delete(a);
    return had;
  }

  /** Called once per rendered frame before simulation. */
  poll() {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp') || k.has('KeyZ')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    x += this.virtual.x;
    y += this.virtual.y;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    this.moveX = x;
    this.moveY = y;
  }

  /** Consume accumulated look delta (pixels). */
  takeLook(): [number, number] {
    const r: [number, number] = [this.lookX * this.sensitivity, this.lookY * this.sensitivity * (this.invertY ? -1 : 1)];
    this.lookX = 0;
    this.lookY = 0;
    return r;
  }

  clearEdges() {
    this.edges.clear();
  }
  resetAll() {
    this.edges.clear();
    this.held.clear();
    this.virtual.held.clear();
    this.virtual.x = this.virtual.y = 0;
    this.lookX = this.lookY = 0;
  }
}
