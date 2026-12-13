import type { Level } from '../world/Level';

/** North-up tactical minimap: static obstacle layer cached, dynamic dots drawn each frame. */
export class Minimap {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private staticLayer = document.createElement('canvas');
  private size = 168;
  private dpr = 1;
  private scale = 1;
  private half = 100;
  private frame = 0;

  constructor() {
    this.el = document.createElement('canvas');
    this.el.className = 'minimap';
    this.ctx = this.el.getContext('2d')!;
  }

  setLevel(level: Level) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(this.size * this.dpr);
    this.el.width = this.el.height = px;
    this.staticLayer.width = this.staticLayer.height = px;
    this.half = level.world.half;
    this.scale = px / (this.half * 2);
    const c = this.staticLayer.getContext('2d')!;
    c.clearRect(0, 0, px, px);
    c.fillStyle = 'rgba(10,16,28,0.82)';
    c.fillRect(0, 0, px, px);
    c.fillStyle = 'rgba(150,170,200,0.45)';
    for (const b of level.world.boxes) {
      if (b.h > 500) continue;
      const [x0, y0] = this.map(b.minX, b.maxZ);
      const [x1, y1] = this.map(b.maxX, b.minZ);
      c.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
    c.fillStyle = 'rgba(255,90,30,0.6)';
    for (const l of level.world.lava) {
      const [x, y] = this.map(l.x, l.z);
      c.beginPath();
      c.arc(x, y, l.r * this.scale, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = 'rgba(85,230,255,0.6)';
    c.lineWidth = 2 * this.dpr;
    c.strokeRect(1, 1, px - 2, px - 2);
  }

  private map(x: number, z: number): [number, number] {
    return [(x + this.half) * this.scale, (this.half - z) * this.scale];
  }

  update(level: Level) {
    if (this.frame++ % 2) return;
    const c = this.ctx;
    const d = this.dpr;
    c.clearRect(0, 0, this.el.width, this.el.height);
    c.drawImage(this.staticLayer, 0, 0);
    // enemies
    for (const e of level.enemies) {
      if (!e.alive || e.cloak > 0.7) continue;
      const [x, y] = this.map(e.pos.x, e.pos.z);
      c.fillStyle = e.mini ? '#ff2050' : e.state === 'patrol' ? 'rgba(255,90,90,0.7)' : '#ff4040';
      const r = (e.mini ? 4.5 : e.radius > 1.4 ? 3 : 2.2) * d;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    if (level.boss?.alive) {
      const [x, y] = this.map(level.boss.pos.x, level.boss.pos.z);
      c.fillStyle = '#ff2050';
      c.beginPath();
      c.arc(x, y, 7 * d, 0, Math.PI * 2);
      c.fill();
    }
    // mission markers
    for (const m of level.mission?.markers() ?? []) {
      const [x, y] = this.map(m.x, m.z);
      const r = (m.waypoint ? 5 : 3.5) * d;
      c.fillStyle = m.color;
      c.beginPath();
      c.moveTo(x, y - r);
      c.lineTo(x + r, y);
      c.lineTo(x, y + r);
      c.lineTo(x - r, y);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.7)';
      c.lineWidth = d;
      c.stroke();
    }
    for (const pk of level.pickups.active) {
      if (pk.kind === 'core') continue;
      const [x, y] = this.map(pk.pos.x, pk.pos.z);
      c.fillStyle = pk.kind === 'health' ? '#40ff80' : '#40c0ff';
      c.fillRect(x - 1.5 * d, y - 1.5 * d, 3 * d, 3 * d);
    }
    // camera view cone + player arrow
    const p = level.player;
    const [px, py] = this.map(p.pos.x, p.pos.z);
    const ca = level.rig.yaw + Math.PI / 2; // camera look direction in canvas angle (screen y = -z)
    c.fillStyle = 'rgba(255,255,255,0.08)';
    c.beginPath();
    c.moveTo(px, py);
    c.arc(px, py, 26 * d, ca - 0.55, ca + 0.55);
    c.closePath();
    c.fill();
    c.save();
    c.translate(px, py);
    c.rotate(p.yaw + Math.PI);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(0, 6 * d);
    c.lineTo(4 * d, -4 * d);
    c.lineTo(0, -2 * d);
    c.lineTo(-4 * d, -4 * d);
    c.closePath();
    c.fill();
    c.restore();
  }
}
