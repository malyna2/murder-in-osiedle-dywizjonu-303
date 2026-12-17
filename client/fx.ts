import { GROUND_Y } from '../shared/constants.ts';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number; shell?: boolean }
interface FloatText { x: number; y: number; text: string; life: number; color: string }
interface Trail { x0: number; x1: number; y: number; life: number; color: string }
interface Arc { x: number; y: number; f: 1 | -1; life: number; big: boolean }
interface Flash { x: number; y: number; life: number }

/** Small particle system in world coordinates (x, y where y = GROUND_Y - z). */
export class Fx {
  parts: Particle[] = []; texts: FloatText[] = []; trails: Trail[] = []; arcs: Arc[] = []; flashes: Flash[] = [];
  shake = 0;
  flashUntil = new Map<number, number>();
  enabledShake = true;

  clear(): void { this.parts = []; this.texts = []; this.trails = []; this.arcs = []; this.flashes = []; }

  burst(x: number, z: number, n: number, colors: string[], speed = 60, up = 40, life = 0.5, size = 1, g = 220): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2; const s = (0.3 + Math.random() * 0.7) * speed;
      this.parts.push({ x, y: GROUND_Y - z, vx: Math.cos(a) * s, vy: Math.sin(a) * s - up * Math.random(), life: life * (0.6 + Math.random() * 0.6), max: life, color: colors[Math.floor(Math.random() * colors.length)], size, g });
    }
  }
  blood(x: number, z: number, dir: number, n = 10): void {
    for (let i = 0; i < n; i++) this.parts.push({ x, y: GROUND_Y - z, vx: dir * (20 + Math.random() * 70) + (Math.random() - 0.5) * 30, vy: -Math.random() * 60, life: 0.45, max: 0.45, color: i % 3 ? '#c8202a' : '#ff5560', size: 1, g: 300 });
  }
  sparks(x: number, z: number, dir: number, n = 8): void {
    for (let i = 0; i < n; i++) this.parts.push({ x, y: GROUND_Y - z, vx: dir * (40 + Math.random() * 90), vy: -20 - Math.random() * 60, life: 0.3, max: 0.3, color: i % 2 ? '#ffe060' : '#ffffff', size: 1, g: 250 });
  }
  snow(x: number, z: number, n = 6): void { this.burst(x, z, n, ['#ffffff', '#cfe8ff'], 40, 30, 0.4); }
  dust(x: number, n = 4): void {
    for (let i = 0; i < n; i++) this.parts.push({ x: x + (Math.random() - 0.5) * 6, y: GROUND_Y - 1, vx: (Math.random() - 0.5) * 30, vy: -Math.random() * 14, life: 0.3, max: 0.3, color: '#9a9a8a', size: 1, g: 10 });
  }
  confetti(x: number, z: number): void { this.burst(x, z + 8, 28, ['#e8453c', '#f0c030', '#4cc24f', '#3c8de8', '#f070b0', '#ffffff'], 90, 90, 1.1, 1, 160); }
  sparkle(x: number, z: number, color: string): void { this.burst(x, z + 8, 8, [color, '#ffffff'], 30, 40, 0.5); }
  shell(x: number, z: number, dir: number): void {
    this.parts.push({ x, y: GROUND_Y - z, vx: -dir * (20 + Math.random() * 20), vy: -50 - Math.random() * 30, life: 0.7, max: 0.7, color: '#e8c040', size: 1, g: 320, shell: true });
  }
  number(x: number, z: number, text: string, color = '#ffffff'): void { this.texts.push({ x, y: GROUND_Y - z - 6, text, life: 0.8, color }); }
  tracer(x0: number, x1: number, z: number): void { this.trails.push({ x0, x1, y: GROUND_Y - z, life: 0.1, color: '#ffe566' }); }
  swing(x: number, z: number, f: 1 | -1, big: boolean): void { this.arcs.push({ x, y: GROUND_Y - z - 12, f, life: 0.14, big }); }
  muzzle(x: number, z: number): void { this.flashes.push({ x, y: GROUND_Y - z, life: 0.06 }); }
  addShake(v: number): void { if (this.enabledShake) this.shake = Math.max(this.shake, v); }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 30);
    for (const p of this.parts) { p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > GROUND_Y && p.vy > 0) { p.y = GROUND_Y; p.vy *= -0.3; p.vx *= 0.6; } }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 24 * dt; }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const t of this.trails) t.life -= dt;
    this.trails = this.trails.filter((t) => t.life > 0);
    for (const a of this.arcs) a.life -= dt;
    this.arcs = this.arcs.filter((a) => a.life > 0);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D, camX: number): void {
    for (const t of this.trails) { ctx.globalAlpha = Math.min(1, t.life / 0.1); ctx.fillStyle = t.color; ctx.fillRect(Math.min(t.x0, t.x1) - camX, t.y, Math.abs(t.x1 - t.x0), 1); }
    ctx.globalAlpha = 1;
    for (const p of this.parts) {
      ctx.globalAlpha = Math.min(1, p.life / (p.max * 0.5));
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - camX), Math.round(p.y), p.shell ? 2 : p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const f of this.flashes) { ctx.fillStyle = '#fff6b0'; ctx.fillRect(Math.round(f.x - camX) - 2, Math.round(f.y) - 2, 5, 5); ctx.fillStyle = '#ffb030'; ctx.fillRect(Math.round(f.x - camX) - 1, Math.round(f.y) - 1, 3, 3); }
    for (const a of this.arcs) {
      const k = 1 - a.life / 0.14;
      ctx.fillStyle = a.big ? '#ffffff' : '#dfe8ff';
      for (let i = 0; i < (a.big ? 7 : 5); i++) {
        const ang = -1.1 + k * 2.2 - i * 0.18;
        const r = a.big ? 20 : 15;
        ctx.globalAlpha = 1 - i / 8;
        ctx.fillRect(Math.round(a.x - camX + a.f * Math.cos(ang) * r), Math.round(a.y + Math.sin(ang) * r), 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life / 0.3);
      ctx.fillStyle = '#000'; ctx.fillText(t.text, Math.round(t.x - camX) + 1, Math.round(t.y) + 1);
      ctx.fillStyle = t.color; ctx.fillText(t.text, Math.round(t.x - camX), Math.round(t.y));
    }
    ctx.globalAlpha = 1;
  }
}
