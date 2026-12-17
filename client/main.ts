import { PLAYER_COLORS, PLAYER_COLOR_NAMES, TEAM_NAMES, VIEW_H, VIEW_W } from '../shared/constants.ts';
import type { Mode } from '../shared/constants.ts';
import type { ClientMsg, LobbyPlayer, ResultEntry, ServerMsg } from '../shared/protocol.ts';
import { GameAudio } from './audio.ts';
import { ClientGame } from './game.ts';
import { loadSprites } from './sprites.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const audio = new GameAudio();
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;
let ws: WebSocket | null = null;
let myId = 0;
let joined = false;
let game: ClientGame | null = null;
let lobby: { players: LobbyPlayer[]; hostId: number; inMatch: boolean; countdown: number | null; mode: Mode; bots: number } = { players: [], hostId: -1, inMatch: false, countdown: null, mode: 'ffa', bots: 0 };
let myTeam = -1;
let lastCountdown: number | null = null;

function show(screen: 'login' | 'lobby' | 'results' | 'game'): void {
  for (const id of ['login', 'lobby', 'results']) $(`screen-${id}`).classList.toggle('on', id === screen);
  canvas.style.display = screen === 'game' || screen === 'results' ? 'block' : 'none';
  if (screen === 'game') canvas.focus();
}

function send(m: ClientMsg): void { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); }

function connect(): void {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => { $('conn').textContent = ''; const name = sessionStorage.getItem('m303.name'); if (name && joined) send({ t: 'join', name }); };
  ws.onclose = () => { $('conn').textContent = 'Зʼєднання втрачено. Онови сторінку.'; $('lobby-msg').textContent = 'Зʼєднання втрачено. Онови сторінку.'; };
  ws.onmessage = (ev) => onMessage(JSON.parse(ev.data as string) as ServerMsg);
}

function onMessage(m: ServerMsg): void {
  switch (m.t) {
    case 'welcome': myId = m.id; break;
    case 'lobby': lobby = m; renderLobby(); break;
    case 'chat': {
      const log = $('chatlog'); const line = document.createElement('div');
      const b = document.createElement('b'); b.style.color = PLAYER_COLORS[m.color % 8]; b.textContent = m.from + ':';
      line.append(b, document.createTextNode(m.text)); log.append(line); log.scrollTop = log.scrollHeight; break;
    }
    case 'start': {
      myTeam = m.roster.find((r) => r.id === m.you)?.team ?? -1;
      game = new ClientGame(audio, m.roster, m.you);
      game.send = send;
      audio.play('go'); audio.setMusic('off');
      show('game'); game.showBanner('Матч почався!'); break;
    }
    case 's': game?.onSnapshot(m); break;
    case 'end': endMatch(m.winner, m.team, m.results); break;
    case 'err': $('lobby-msg').textContent = m.msg; break;
  }
}

function endMatch(winner: number | null, team: number, results: ResultEntry[]): void {
  audio.setMusic('off'); audio.setHum(0);
  const won = team >= 0 ? team === myTeam : winner === myId;
  if (won) audio.play('win');
  $('res-title').textContent = team >= 0 ? (won ? 'Твоя команда перемогла!' : `Перемогли ${TEAM_NAMES[team % 2]}`) : won ? 'Ти переміг!' : winner === null ? 'Матч завершено' : `Переміг ${results.find((r) => r.id === winner)?.name ?? '?'}`;
  const body = $('res-body'); body.textContent = '';
  for (const r of results) {
    const tr = document.createElement('tr');
    for (const v of [String(r.place), r.name, String(r.kills), String(r.bases)]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
    (tr.children[1] as HTMLElement).style.color = PLAYER_COLORS[r.color % 8];
    body.append(tr);
  }
  game = null;
  show('results');
}

function renderLobby(): void {
  if (!joined) return;
  if (!$('screen-results').classList.contains('on') && !game) show('lobby');
  const list = $('plist'); list.textContent = '';
  for (const p of lobby.players) {
    const li = document.createElement('li');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = PLAYER_COLORS[p.color % 8];
    const name = document.createElement('span'); name.textContent = p.name + (p.id === myId ? ' (ти)' : '') + (p.id === lobby.hostId ? ' ★' : '');
    const tag = document.createElement('span'); tag.className = 'tag' + (p.state === 'match' ? ' match' : p.ready ? ' ready' : '');
    tag.textContent = p.state === 'match' ? 'у матчі' : p.ready ? 'готовий' : 'у лобі';
    li.append(dot, name, tag); list.append(li);
  }
  const me = lobby.players.find((p) => p.id === myId);
  const sw = $('swatches');
  if (!sw.childElementCount) {
    PLAYER_COLORS.forEach((c, i) => {
      const b = document.createElement('button'); b.className = 'swatch'; b.style.background = c; b.title = PLAYER_COLOR_NAMES[i]; b.setAttribute('aria-label', PLAYER_COLOR_NAMES[i]);
      b.onclick = () => { audio.play('ui'); send({ t: 'color', color: i }); }; sw.append(b);
    });
  }
  [...sw.children].forEach((el, i) => {
    const b = el as HTMLButtonElement;
    b.setAttribute('aria-pressed', String(me?.color === i));
    b.disabled = lobby.players.some((p) => p.id !== myId && p.color === i) || lobby.inMatch;
  });
  const host = lobby.hostId === myId;
  for (const [id, m] of [['mode-ffa', 'ffa'], ['mode-2v2', '2v2']] as const) {
    const b = $<HTMLButtonElement>(id); b.setAttribute('aria-pressed', String(lobby.mode === m)); b.disabled = !host || lobby.inMatch || lobby.countdown !== null;
  }
  $('bots-n').textContent = lobby.bots ? `Ботів: ${lobby.bots}` : 'Без ботів';
  for (const id of ['bots-minus', 'bots-plus']) $<HTMLButtonElement>(id).disabled = !host || lobby.inMatch || lobby.countdown !== null;
  $('mode-help').textContent = lobby.mode === '2v2' ? `2 на 2: потрібно рівно 4 гравці (зараз ${lobby.players.filter((p) => p.state === 'lobby').length}). Команди випадкові, своїх бити не можна. Перемагає команда, що лишилась.` : 'Усі проти всіх, від 2 до 8 гравців.';
  const rb = $<HTMLButtonElement>('btn-ready'); rb.textContent = me?.ready ? 'Не готовий' : 'Готовий'; rb.disabled = lobby.inMatch;
  const sb = $<HTMLButtonElement>('btn-start'); sb.disabled = lobby.inMatch || lobby.hostId !== myId || lobby.countdown !== null;
  sb.style.display = lobby.hostId === myId ? '' : 'none';
  $('countdown').textContent = lobby.countdown !== null ? `Старт через ${lobby.countdown}` : '';
  if (lobby.countdown !== null && lobby.countdown !== lastCountdown) audio.play('tick');
  lastCountdown = lobby.countdown;
  $('lobby-status').textContent = lobby.inMatch ? 'Іде матч. Дочекайся його завершення, потім зможеш зіграти.' : `Гравців: ${lobby.players.length}. Усі натиснули «Готовий» — починаємо; або хост тисне «Старт» (від 2 до 8).`;
  audio.setMusic($('screen-lobby').classList.contains('on') ? 'lobby' : 'off');
}

// ---------- UI wiring ----------
$('login').addEventListener('submit', (e) => {
  e.preventDefault(); audio.unlock();
  const name = $<HTMLInputElement>('nick').value.trim(); if (!name) return;
  sessionStorage.setItem('m303.name', name); joined = true; send({ t: 'join', name }); audio.play('ready'); show('lobby'); renderLobby(); audio.setMusic('lobby');
});
$('btn-ready').onclick = () => { audio.unlock(); const me = lobby.players.find((p) => p.id === myId); audio.play('ready'); send({ t: 'ready', v: !me?.ready }); };
$('bots-minus').onclick = () => { audio.play('ui'); send({ t: 'bots', n: lobby.bots - 1 }); };
$('bots-plus').onclick = () => { audio.play('ui'); send({ t: 'bots', n: lobby.bots + 1 }); };
$('mode-ffa').onclick = () => { audio.play('ui'); send({ t: 'mode', mode: 'ffa' }); };
$('mode-2v2').onclick = () => { audio.play('ui'); send({ t: 'mode', mode: '2v2' }); };
$('btn-start').onclick = () => { audio.unlock(); send({ t: 'start' }); };
$('btn-back').onclick = () => { audio.play('ui'); show('lobby'); renderLobby(); };
$('chatform').addEventListener('submit', (e) => { e.preventDefault(); const i = $<HTMLInputElement>('chatin'); if (i.value.trim()) send({ t: 'chat', text: i.value }); i.value = ''; });
for (const k of ['master', 'music', 'sfx'] as const) {
  const el = $<HTMLInputElement>(`vol-${k}`); el.value = String(Math.round(audio.vol[k] * 100));
  el.oninput = () => audio.setVol(k, Number(el.value) / 100);
}

addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && (game || !(e.target instanceof HTMLInputElement))) { audio.unlock(); audio.toggleMute(); return; }
  if (!game || e.target instanceof HTMLInputElement) return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  audio.unlock();
  game.keyDown(e.code, e.repeat);
});
addEventListener('keyup', (e) => game?.keyUp(e.code));
addEventListener('blur', () => game?.keys.clear());
canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && game) { audio.unlock(); game.mouseDown = true; } });
addEventListener('mouseup', () => { if (game) game.mouseDown = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- canvas sizing and main loop ----------
function resize(): void {
  // whole picture (narrow world strip plus the black UI bars) scaled by an integer factor
  const s = Math.max(1, Math.floor(Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H)));
  canvas.width = VIEW_W * s; canvas.height = VIEW_H * s;
  canvas.style.width = `${VIEW_W * s}px`; canvas.style.height = `${VIEW_H * s}px`;
  ctx.setTransform(s, 0, 0, s, 0, 0); ctx.imageSmoothingEnabled = false;
}
addEventListener('resize', resize); resize();

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (game) {
    game.update(dt, now);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    game.draw(ctx, now);
  }
  requestAnimationFrame(frame);
}

void loadSprites().then(() => { connect(); requestAnimationFrame(frame); });
// test hook for automated browser tests
(window as unknown as { __m303: unknown }).__m303 = { get game() { return game; }, get lobby() { return lobby; }, get myId() { return myId; } };
