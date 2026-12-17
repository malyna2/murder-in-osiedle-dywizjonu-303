import { DT, GRAVITY, JUMP_STAM, JUMP_V, KB_DECAY, SPEED, SPRINT_MULT, STAM_DRAIN, STAM_MAX, STAM_REGEN, STAM_REGEN_DELAY, STAM_RESUME } from './constants.ts';

/** Movement state shared by the server (authoritative) and the client (prediction). Walk, sprint and jump; sprint and jump cost stamina. */
export interface MoveState {
  x: number; z: number; vz: number; kb: number; lock: number;
  stam: number; exh: boolean; rd: number; // stamina, "ran dry" flag, regen delay left
  spd?: number; // speed multiplier from statuses and events (1 when absent)
}
export interface MoveInput { l: boolean; r: boolean; s: boolean; j: boolean }

export const freshMove = (x = 0): MoveState => ({ x, z: 0, vz: 0, kb: 0, lock: 0, stam: STAM_MAX, exh: false, rd: 0 });

export function stepMove(s: MoveState, inp: MoveInput, minX: number, maxX: number, dt = DT): boolean {
  const locked = s.lock > 0;
  s.lock = Math.max(0, s.lock - dt);
  const dir = locked ? 0 : (inp.r ? 1 : 0) - (inp.l ? 1 : 0);

  // sprint: Shift + a direction, burns stamina; once it hits zero it only comes back after a rest
  const sprint = dir !== 0 && inp.s && !s.exh && s.stam > 0;
  if (sprint) {
    s.stam = Math.max(0, s.stam - STAM_DRAIN * dt);
    s.rd = STAM_REGEN_DELAY;
    if (s.stam <= 0) s.exh = true;
  } else {
    s.rd = Math.max(0, s.rd - dt);
    if (s.rd <= 0) s.stam = Math.min(STAM_MAX, s.stam + STAM_REGEN * dt);
    if (s.exh && s.stam >= STAM_RESUME) s.exh = false;
  }

  const dx = (dir * SPEED * (sprint ? SPRINT_MULT : 1) * (s.spd ?? 1) + s.kb) * dt;
  s.kb *= Math.exp(-KB_DECAY * dt);
  if (Math.abs(s.kb) < 2) s.kb = 0;
  s.x = Math.min(maxX, Math.max(minX, s.x + dx));

  const grounded = s.z <= 0 && s.vz <= 0;
  if (grounded && inp.j && !locked && !s.exh && s.stam >= JUMP_STAM) {
    s.vz = JUMP_V; s.stam -= JUMP_STAM; s.rd = STAM_REGEN_DELAY;
    if (s.stam <= 0) s.exh = true;
  }
  if (s.z > 0 || s.vz > 0) {
    s.vz -= GRAVITY * dt;
    s.z += s.vz * dt;
    if (s.z <= 0) { s.z = 0; s.vz = 0; }
  }
  return sprint;
}
