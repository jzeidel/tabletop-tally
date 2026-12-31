// Scoring rules and saved data. Nothing here touches the page, so it can be tested on its own.
export const COLORS = [
  ['Red', '#ff7b6b'], ['Orange', '#ffa94d'], ['Yellow', '#ffdc5e'], ['Green', '#8fd96a'], ['Teal', '#5fd6c0'],
  ['Blue', '#74b8ff'], ['Purple', '#b99cff'], ['Pink', '#ff9ad5'], ['Gray', '#b8c0c6'], ['White', '#f6f3ea']];
export const LIMIT = 999999;
const UNDO_STEPS = 50;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const newGame = (seats = [], sort = 'turn') =>
  ({ seats, scores: Object.fromEntries(seats.map(s => [s.pid, []])), round: 0, rounds: 1, low: false, sort, gid: null });
export const emptyData = () =>
  ({ v: 1, players: [], games: [], game: newGame(), undo: [], archive: [], settings: { awake: true } });

export const sum = list => (list || []).reduce((a, b) => a + (b || 0), 0);
export const total = (game, pid) => sum(game.scores[pid]);
export const player = (data, pid) => data.players.find(p => p.id === pid) || { id: pid, name: 'Unknown', color: 8 };
export const hasScores = game => game.seats.some(s => (game.scores[s.pid] || []).some(n => n != null));
export const roundHasScores = (game, r) => game.seats.some(s => game.scores[s.pid]?.[r] != null);

/** Remember the game as it is now, so the next change can be undone. */
export function remember(data) {
  data.undo.push(JSON.stringify(data.game));
  if (data.undo.length > UNDO_STEPS) data.undo.shift();
}
export function undo(data) {
  if (!data.undo.length) return false;
  data.game = JSON.parse(data.undo.pop());
  return true;
}

const clamp = n => Math.max(-LIMIT, Math.min(LIMIT, Math.trunc(n)));
export function setScore(data, pid, round, value) {
  remember(data);
  const list = data.game.scores[pid] ||= [];
  while (list.length <= round) list.push(null);
  list[round] = value == null ? null : clamp(value);
}
export const addScore = (data, pid, points) =>
  setScore(data, pid, data.game.round, (data.game.scores[pid]?.[data.game.round] || 0) + points);

/** Move between rounds. Going past the last round starts a new one, unless the last one is still empty. */
export function moveRound(game, step) {
  const to = game.round + step;
  if (to < 0) return false;
  if (to >= game.rounds) {
    if (!roundHasScores(game, game.rounds - 1)) return false;
    game.rounds = to + 1;
  }
  game.round = to;
  return true;
}

export const findByName = (data, name) =>
  data.players.find(p => p.name.toLowerCase() === name.trim().toLowerCase());
/** Save a player. A name that was removed from the list earlier comes back with its history. */
export function addPlayer(data, name, color) {
  name = name.trim().slice(0, 30);
  if (!name) return { error: 'Enter a name first.' };
  const old = findByName(data, name);
  if (old && !old.hidden) return { error: `${old.name} is already in your list.` };
  if (old) { old.hidden = false; old.color = color; return { player: old }; }
  const p = { id: uid(), name, color, hidden: false };
  data.players.push(p);
  return { player: p };
}
export function editPlayer(data, pid, name, color) {
  name = name.trim().slice(0, 30);
  if (!name) return { error: 'Enter a name first.' };
  const other = findByName(data, name);
  if (other && other.id !== pid) return { error: `${other.name} is already ${other.hidden ? 'used in your archive' : 'in your list'}.` };
  Object.assign(player(data, pid), { name, color });
  return {};
}
const UNNAMED = 'Unnamed game';
export const savedGame = (data, id) => data.games.find(g => g.id === id);
const sameGame = (data, name) => data.games.find(g => g.name.toLowerCase() === name.toLowerCase());
/** Save a game to the list. A name that was removed earlier comes back linked to its past plays. */
export function addGame(data, name, low) {
  name = name.trim().slice(0, 60);
  if (!name) return { error: 'Enter a name first.' };
  const old = sameGame(data, name);
  if (old && !old.hidden) return { error: `${old.name} is already in your list.` };
  if (old) { old.hidden = false; old.low = low; return { game: old }; }
  const game = { id: uid(), name, low, hidden: false };
  data.games.push(game);
  return { game };
}
/** Rename a saved game everywhere, including past plays. Past winners are not recalculated. */
export function editGame(data, id, name, low) {
  name = name.trim().slice(0, 60);
  if (!name) return { error: 'Enter a name first.' };
  const other = sameGame(data, name);
  if (other && other.id !== id) return { error: `${other.name} is already ${other.hidden ? 'used in your archive' : 'in your list'}.` };
  Object.assign(savedGame(data, id), { name, low });
  for (const g of data.archive) if (g.gid === id) g.name = name;
  if (data.game.gid === id) data.game.low = low;
  return {};
}
export function removeGame(data, id) {
  savedGame(data, id).hidden = true;
  if (data.game.gid === id) pickGame(data, null);
}
export function pickGame(data, id) {
  remember(data);
  data.game.gid = id;
  if (id) data.game.low = savedGame(data, id).low;
}
export function seat(data, pid) {
  if (data.game.seats.some(s => s.pid === pid)) return;
  remember(data);
  data.game.seats.push({ pid, out: false });
  data.game.scores[pid] = [];
}
export function unseat(data, pid) {
  remember(data);
  data.game.seats = data.game.seats.filter(s => s.pid !== pid);
  delete data.game.scores[pid];
}
export function moveSeat(data, pid, step) {
  const s = data.game.seats, i = s.findIndex(x => x.pid === pid), j = i + step;
  if (i < 0 || j < 0 || j >= s.length) return;
  remember(data);
  [s[i], s[j]] = [s[j], s[i]];
}
/** Keep the seating order around the table, but start with this player. */
export function startWith(data, pid) {
  const s = data.game.seats, i = s.findIndex(x => x.pid === pid);
  if (i < 1) return;
  remember(data);
  data.game.seats = [...s.slice(i), ...s.slice(0, i)];
}

export function rowOrder(data) {
  const g = data.game, rows = g.seats.map(s => s.pid);
  if (g.sort === 'high') rows.sort((a, b) => total(g, b) - total(g, a));
  if (g.sort === 'low') rows.sort((a, b) => total(g, a) - total(g, b));
  if (g.sort === 'name') rows.sort((a, b) => player(data, a).name.localeCompare(player(data, b).name));
  return rows;
}

/** Final places. Equal scores share a place, and players who are out rank below everyone still in. */
export function ranking(game) {
  const rows = game.seats.map(s => ({ pid: s.pid, out: !!s.out, total: total(game, s.pid) }));
  rows.sort((a, b) => a.out - b.out || (game.low ? a.total - b.total : b.total - a.total));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.place = prev && prev.total === r.total && prev.out === r.out ? prev.place : i + 1;
  });
  return rows;
}

export function finish(data, now = new Date()) {
  const g = data.game;
  const saved = {
    id: uid(), gid: g.gid, name: savedGame(data, g.gid)?.name || UNNAMED, date: now.toISOString(), low: g.low,
    rounds: g.rounds, seats: g.seats.map(s => ({ pid: s.pid, out: !!s.out })),
    scores: Object.fromEntries(g.seats.map(s => [s.pid, [...(g.scores[s.pid] || [])]])),
  };
  // Do not count a last round that was opened but never scored.
  while (saved.rounds > 1 && !roundHasScores(saved, saved.rounds - 1)) saved.rounds--;
  data.archive.unshift(saved);
  data.undo = [];
  data.game = newGame(g.seats.map(s => ({ pid: s.pid, out: false })), g.sort);
  return saved;
}
/** Start over without saving. The saved player list and the archive are never touched. */
export function reset(data, keepPlayers) {
  remember(data);
  const g = data.game;
  data.game = newGame(keepPlayers ? g.seats.map(s => ({ pid: s.pid, out: false })) : [], g.sort);
  if (keepPlayers) Object.assign(data.game, { gid: g.gid, low: g.low });
}

export function playerGames(data, pid) {
  return data.archive.filter(g => g.seats.some(s => s.pid === pid)).map(g => {
    const row = ranking(g).find(r => r.pid === pid);
    return { game: g, total: row.total, place: row.place, of: g.seats.length };
  });
}

/** Check a backup or the saved data, and rebuild it from known fields only. Throws if it is not usable. */
export function clean(raw) {
  const bad = () => { throw new Error('This is not a Tabletop Tally backup.'); };
  if (!raw || raw.v !== 1 || !Array.isArray(raw.players) || !Array.isArray(raw.archive)) bad();
  const id = x => (typeof x === 'string' && /^[a-z0-9]{1,40}$/.test(x) ? x : bad());
  const players = raw.players.map(p => ({
    id: id(p?.id), name: String(p.name ?? '').slice(0, 30) || 'Unknown',
    color: COLORS[p.color] ? Number(p.color) : 8, hidden: !!p.hidden }));
  const known = new Set(players.map(p => p.id));
  if (known.size !== players.length) bad();
  const table = g => {
    if (!g || !Array.isArray(g.seats)) bad();
    const seats = g.seats.map(s => ({ pid: id(s?.pid), out: !!s.out }));
    if (seats.some(s => !known.has(s.pid)) || new Set(seats.map(s => s.pid)).size !== seats.length) bad();
    const rounds = Math.min(500, Math.max(1, Math.trunc(g.rounds) || 1));
    const scores = Object.fromEntries(seats.map(s => [s.pid, (Array.isArray(g.scores?.[s.pid]) ? g.scores[s.pid] : [])
      .slice(0, rounds).map(n => (Number.isFinite(n) ? clamp(n) : null))]));
    return { seats, rounds, scores, low: !!g.low };
  };
  const archive = raw.archive.map(a => ({ id: id(a?.id), gid: a.gid ?? null, name: String(a.name ?? '').slice(0, 60) || UNNAMED,
    date: Number.isNaN(Date.parse(a.date)) ? bad() : new Date(a.date).toISOString(), ...table(a) }));
  let games;
  if (Array.isArray(raw.games)) {
    games = raw.games.map(x => ({ id: id(x?.id), name: String(x.name ?? '').slice(0, 60) || UNNAMED, low: !!x.low, hidden: !!x.hidden }));
    if (new Set(games.map(x => x.id)).size !== games.length) bad();
  } else {
    // Saved before the list of games existed, so build the list from the archive, newest first.
    const byName = new Map();
    for (const a of archive) {
      if (a.name === UNNAMED) continue;
      const k = a.name.trim().toLowerCase();
      if (!byName.has(k)) byName.set(k, { id: uid(), name: a.name, low: a.low, hidden: false });
      a.gid = byName.get(k).id; a.name = byName.get(k).name;
    }
    games = [...byName.values()];
  }
  const link = x => (games.some(y => y.id === x) ? x : null);
  for (const a of archive) a.gid = link(a.gid);
  const g = raw.game ? table(raw.game) : newGame();
  return {
    v: 1, players, games,
    game: { ...g, gid: link(raw.game?.gid), round: Math.min(g.rounds - 1, Math.max(0, Math.trunc(raw.game?.round) || 0)),
      sort: ['turn', 'high', 'low', 'name'].includes(raw.game?.sort) ? raw.game.sort : 'turn' },
    undo: Array.isArray(raw.undo) ? raw.undo.filter(u => typeof u === 'string').slice(-UNDO_STEPS) : [],
    archive,
    settings: { awake: raw.settings?.awake !== false },
  };
}
export const backup = data => JSON.stringify({ ...data, undo: [] }, null, 1);
export function restore(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('This is not a Tabletop Tally backup.'); }
  return { ...clean(raw), undo: [] };
}
