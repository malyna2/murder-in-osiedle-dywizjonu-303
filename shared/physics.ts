import { DT, GRAVITY, JUMP_V, KB_DECAY, PLAYER_HW, SPEED } from './constants.ts';

/** Movement state shared by the server (authoritative) and the client (prediction). */
export interface MoveState { x: number; z: number; vz: number; kb: number; lock: number }
export interface MoveInput { l: boolean; r: boolean; j: boolean }
/** A solid wall segment (fortification plate). `h` is its height above the floor. */
export interface Solid { x0: number; x1: number; h: number }

export function stepMove(s: MoveState, inp: MoveInput, solids: Solid[], minX: number, maxX: number, dt = DT): void {
  const locked = s.lock > 0;
  s.lock = Math.max(0, s.lock - dt);
  const dir = locked ? 0 : (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  const dx = (dir * SPEED + s.kb) * dt;
  s.kb *= Math.exp(-KB_DECAY * dt);
  if (Math.abs(s.kb) < 2) s.kb = 0;

  let nx = s.x + dx;
  for (const w of solids) {
    if (s.z >= w.h) continue;
    const overlaps = nx + PLAYER_HW > w.x0 && nx - PLAYER_HW < w.x1;
    if (!overlaps) continue;
    if (dx > 0 && s.x + PLAYER_HW <= w.x0 + 0.01) nx = w.x0 - PLAYER_HW;
    else if (dx < 0 && s.x - PLAYER_HW >= w.x1 - 0.01) nx = w.x1 + PLAYER_HW;
  }
  s.x = Math.min(maxX, Math.max(minX, nx));

  const grounded = s.z <= 0 && s.vz <= 0;
  if (grounded && inp.j && !locked) s.vz = JUMP_V;
  if (s.z > 0 || s.vz > 0) {
    s.vz -= GRAVITY * dt;
    s.z += s.vz * dt;
    if (s.z <= 0) { s.z = 0; s.vz = 0; }
  }
}
