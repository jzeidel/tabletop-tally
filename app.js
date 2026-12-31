import * as M from './model.js';

const VERSION = '4';
const KEY = 'tabletop-tally';
const $ = s => document.querySelector(s);
const sheet = $('#sheet');
const h = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString();
const signed = n => (n > 0 ? '+' : '') + fmt(n);
const hex = pid => M.COLORS[M.player(data, pid).color][1];
const nameOf = pid => M.player(data, pid).name;
const day = iso => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- Saved data ----------
let data, broken = false;
try {
  const text = localStorage.getItem(KEY);
  data = text ? M.clean(JSON.parse(text)) : M.emptyData();
} catch {
  // Keep a copy of anything unreadable instead of writing over it.
  try { localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, localStorage.getItem(KEY)); } catch { /* storage is off */ }
  broken = true;
  data = M.emptyData();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch {
    toast('Not saved: this phone’s storage is full or turned off. Export a backup now.', 8000);
    return false;
  }
}

// ---------- Score sheet ----------
let order = M.rowOrder(data), open = new Set(), sortTimer;
function resort() { clearTimeout(sortTimer); order = M.rowOrder(data); }
/** Wait before moving rows, so they do not jump away while someone is still tapping. */
function resortSoon() {
  clearTimeout(sortTimer);
  if (['high', 'low'].includes(data.game.sort)) sortTimer = setTimeout(() => { resort(); draw(); }, 2500);
}
function changed({ later = false } = {}) {
  save();
  if (later) resortSoon(); else resort();
  draw(); wake();
}

const ICON = {
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M18 8v6M15 11h6"/>',
  sort: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="2.6"/>',
  undo: '<path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
  reset: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4v5.4h-5.4"/>',
  archive: '<path d="M4 8h16v12H4zM3 4h18v4H3zM9.5 12h5"/>',
  flag: '<path d="M6 21V4M6 4.5h12l-2.5 4 2.5 4H6"/>',
  gear: '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.8"/><circle cx="9" cy="17" r="2.8"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

function rowHtml(pid) {
  const g = data.game, i = g.seats.findIndex(s => s.pid === pid), s = g.seats[i], name = h(nameOf(pid));
  const now = g.scores[pid]?.[g.round], isOpen = open.has(pid);
  const chips = Array.from({ length: g.rounds }, (_, r) =>
    `<button data-act="cell" data-pid="${pid}" data-r="${r}" class="chip${r === g.round ? ' on' : ''}" aria-label="${name}, round ${r + 1}"><small>R${r + 1}</small>${g.scores[pid]?.[r] == null ? '·' : fmt(g.scores[pid][r])}</button>`).join('');
  return `<li class="player${s.out ? ' out' : ''}" style="--c:${hex(pid)}"><div class="row">
    <button class="turn" data-act="turns" aria-label="${s.out ? `${name} is out` : `${name} is number ${i + 1} in turn order`}">${s.out ? 'OUT' : i + 1}</button>
    <button class="name" data-act="edit" data-pid="${pid}">${name}</button>
    <button class="total" data-act="pad" data-pid="${pid}" aria-label="${name}, total ${M.total(g, pid)}. Enter score">${fmt(M.total(g, pid))}${g.rounds > 1 ? `<small>${now == null ? '·' : signed(now)}</small>` : ''}</button>
    <button class="step" data-act="add" data-n="-1" data-pid="${pid}" aria-label="Take 1 from ${name}">−</button>
    <button class="step" data-act="add" data-n="1" data-pid="${pid}" aria-label="Give 1 to ${name}">+</button>
    <button class="more" data-act="expand" data-pid="${pid}" aria-expanded="${isOpen}" aria-label="Round scores for ${name}">${isOpen ? '▴' : '▾'}</button>
    </div>${isOpen ? `<div class="chips">${chips}</div>` : ''}</li>`;
}
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent);

function draw() {
  const g = data.game, none = !g.seats.length;
  const scroll = $('main')?.scrollTop || 0;
  const more = g.round < g.rounds - 1 || M.roundHasScores(g, g.rounds - 1);
  $('#app').innerHTML = `<header>
      <button data-act="round" data-n="-1" ${g.round ? '' : 'disabled'} aria-label="Previous round">‹</button>
      <button data-act="rounds" class="round">Round ${g.round + 1}${g.rounds > 1 ? `<small> of ${g.rounds}</small>` : ''}</button>
      <button data-act="round" data-n="1" ${more ? '' : 'disabled'} aria-label="Next round">›</button>
      <button data-act="settings" class="gear" aria-label="Settings">${icon('gear')}</button>
    </header>
    <button class="game" data-act="choose">${g.gid ? h(M.savedGame(data, g.gid).name) : 'Choose a game'}</button>
    <main>${isApple && !standalone ? `<p class="note"><b>Install this first.</b> In Safari, tap Share, then Add to Home Screen. The installed app keeps its own scores, separate from this page.</p>` : ''}
    ${none ? `<div class="empty"><h1>Who’s playing?</h1><p>Add the people at the table to start a game.</p><button class="primary" data-act="players">Add players</button></div>`
      : `<ul class="players">${order.map(rowHtml).join('')}</ul>`}</main>
    <nav>
      <button data-act="players">${icon('people')}Players</button>
      <button data-act="sort" ${none ? 'disabled' : ''}>${icon('sort')}Sort</button>
      <button data-act="random" ${none ? 'disabled' : ''}>${icon('dice')}Random</button>
      <button data-act="undo" ${data.undo.length ? '' : 'disabled'}>${icon('undo')}Undo</button>
      <button data-act="reset" ${none ? 'disabled' : ''}>${icon('reset')}Reset</button>
      <button data-act="archive">${icon('archive')}Archive</button>
      <button data-act="finish" ${none ? 'disabled' : ''}>${icon('flag')}Finish</button>
    </nav>`;
  $('main').scrollTop = scroll;
}

// ---------- Sheets ----------
function show(title, body, { back } = {}) {
  sheet.className = '';
  sheet.innerHTML = `<div class="top">${back ? `<button data-act="${back}" aria-label="Back">‹</button>` : '<span></span>'}<h2>${h(title)}</h2><button data-act="close" aria-label="Close">✕</button></div><div class="body">${body}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const close = () => sheet.open && sheet.close();
let toastTimer;
function toast(text, ms = 2600) {
  clearTimeout(toastTimer);
  const t = $('#toast');
  t.textContent = text;
  // Showing it again puts it above any sheet that has opened since.
  t.hidePopover?.(); t.showPopover?.();
  toastTimer = setTimeout(() => t.hidePopover?.(), ms);
}
function confirmSheet(title, text, label, then, back) {
  show(title, `<p>${h(text)}</p><button class="danger" data-act="yes">${h(label)}</button><button data-act="${back || 'close'}">Cancel</button>`);
  onYes = then;
}
let onYes = null, draft = null, pad = null;
const swatches = on => `<div class="swatches" role="group" aria-label="Color">${M.COLORS.map(([n, c], i) =>
  `<button type="button" data-act="color" data-n="${i}" style="--c:${c}" aria-label="${n}" aria-pressed="${i === on}">${i === on ? '✓' : ''}</button>`).join('')}</div>`;

const savedPlayers = () => data.players.filter(p => !p.hidden).sort((a, b) => a.name.localeCompare(b.name));
function playersSheet() {
  const saved = savedPlayers();
  const inGame = new Set(data.game.seats.map(s => s.pid));
  show('Players', `${saved.length ? `<p class="hint">Tap everyone who is playing.</p><ul class="list">${saved.map(p => `<li style="--c:${M.COLORS[p.color][1]}">
      <button class="pick" data-act="toggle" data-pid="${p.id}" aria-pressed="${inGame.has(p.id)}"><i>${inGame.has(p.id) ? '✓' : ''}</i>${h(p.name)}</button></li>`).join('')}</ul>` : ''}
    <button data-act="new" data-from="players">Add someone new</button>
    ${saved.length ? '<button data-act="manage">Edit or remove saved players</button>' : ''}<button class="primary" data-act="close">Done</button>`);
}
function manageSheet() {
  const saved = savedPlayers();
  show('Saved players', `${saved.length ? `<ul class="list">${saved.map(p => `<li style="--c:${M.COLORS[p.color][1]}"><span class="pick"><i></i>${h(p.name)}</span>
      <button data-act="edit" data-from="manage" data-pid="${p.id}" aria-label="Edit ${h(p.name)}">Edit</button>
      <button class="danger" data-act="hide" data-from="manage" data-pid="${p.id}" aria-label="Remove ${h(p.name)}">Remove</button></li>`).join('')}</ul>` : '<p>You have no saved players yet.</p>'}
    <button data-act="new" data-from="manage">Add a saved player</button><button class="primary" data-act="close">Done</button>`, { back: 'players' });
}
function playerForm(pid, from) {
  const p = pid ? M.player(data, pid) : null, used = new Set(data.players.filter(x => !x.hidden).map(x => x.color));
  const free = M.COLORS.findIndex((_, i) => !used.has(i));
  draft = { pid, from, color: p ? p.color : Math.max(0, free) };
  const seated = data.game.seats.some(s => s.pid === pid);
  show(p ? 'Edit player' : 'New player', `<form data-form="player"><label>Name<input name="name" maxlength="30" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${p ? h(p.name) : ''}"></label>
    <div id="colors">${swatches(draft.color)}</div><p class="error" role="alert"></p>
    <button class="primary">${p || from === 'manage' ? 'Save' : 'Add to game'}</button></form>
    ${seated ? `<button data-act="unseat" data-pid="${pid}">Take out of this game</button>` : ''}
    ${p ? `<button class="danger" data-act="hide" data-from="${from || ''}" data-pid="${pid}">Remove from saved players</button>` : ''}`, { back: from || '' });
  if (!p) sheet.querySelector('input').focus();
}
// Saved games
const savedGames = () => data.games.filter(g => !g.hidden).sort((a, b) => a.name.localeCompare(b.name));
let pickFrom = '', gameDraft = null;
const seg = (low, name) => [[false, 'Highest wins'], [true, 'Lowest wins']].map(([v, t]) => `<button type="button" data-act="${name}" data-n="${+v}" aria-pressed="${low === v}">${t}</button>`).join('');
function gamesSheet() {
  const saved = savedGames(), on = data.game.gid;
  show('Choose a game', `${saved.length ? `<ul class="list">${saved.map(g => `<li style="--c:var(--gold)"><button class="pick" data-act="pickgame" data-id="${g.id}" aria-pressed="${g.id === on}"><i>${g.id === on ? '✓' : ''}</i>${h(g.name)}</button></li>`).join('')}</ul>` : '<p>Add the games you play, then pick from the list each time.</p>'}
    ${on ? '<button data-act="pickgame" data-id="">Clear the choice</button>' : ''}
    <button data-act="newgame" data-from="games">Add a new game</button>
    ${saved.length ? '<button data-act="managegames">Edit or remove saved games</button>' : ''}`, { back: pickFrom });
}
function manageGamesSheet() {
  const saved = savedGames();
  show('Saved games', `${saved.length ? `<ul class="list">${saved.map(g => `<li><span class="pick"><span>${h(g.name)}<small>${g.low ? 'Lowest' : 'Highest'} score wins</small></span></span>
      <button data-act="editgame" data-id="${g.id}" aria-label="Edit ${h(g.name)}">Edit</button>
      <button class="danger" data-act="hidegame" data-id="${g.id}" aria-label="Remove ${h(g.name)}">Remove</button></li>`).join('')}</ul>` : '<p>You have no saved games yet.</p>'}
    <button data-act="newgame" data-from="managegames">Add a saved game</button><button class="primary" data-act="close">Done</button>`, { back: 'games' });
}
function gameForm(id, from) {
  const g = id ? M.savedGame(data, id) : null;
  gameDraft = { id, from, low: g ? g.low : false };
  show(g ? 'Edit game' : 'New game', `<form data-form="game"><label>Name<input name="name" maxlength="60" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${g ? h(g.name) : ''}"></label>
    <div class="seg" id="gamewins">${seg(gameDraft.low, 'gamewins')}</div><p class="error" role="alert"></p>
    <button class="primary">${from === 'games' ? 'Save and choose' : 'Save'}</button></form>
    ${g ? '<p class="hint">A new name also changes past plays of this game. Past winners stay the same.</p>' : ''}`, { back: from });
  if (!g) sheet.querySelector('input').focus();
}
function turnsSheet() {
  const s = data.game.seats;
  show('Turn order', `<ul class="list">${s.map((x, i) => `<li style="--c:${hex(x.pid)}" class="${x.out ? 'out' : ''}"><span class="pick"><i>${i + 1}</i>${h(nameOf(x.pid))}</span>
    <button data-act="move" data-n="-1" data-pid="${x.pid}" ${i ? '' : 'disabled'} aria-label="Move ${h(nameOf(x.pid))} earlier">↑</button>
    <button data-act="move" data-n="1" data-pid="${x.pid}" ${i < s.length - 1 ? '' : 'disabled'} aria-label="Move ${h(nameOf(x.pid))} later">↓</button>
    <button data-act="out" data-pid="${x.pid}" aria-pressed="${x.out}">Out</button></li>`).join('')}</ul><p class="hint">Mark a player as out when they are eliminated. They rank below everyone still playing.</p>`);
}
function sortSheet() {
  const all = [['turn', 'Turn order'], ['high', 'Highest score first'], ['low', 'Lowest score first'], ['name', 'Name']];
  show('Sort players', all.map(([k, t]) => `<button data-act="sortby" data-k="${k}" aria-pressed="${data.game.sort === k}">${data.game.sort === k ? '✓ ' : ''}${t}</button>`).join(''));
}
function table(g, edit) {
  const cell = (pid, r) => { const v = g.scores[pid]?.[r], t = v == null ? '·' : fmt(v);
    return edit ? `<button data-act="cell" data-from="rounds" data-pid="${pid}" data-r="${r}" aria-label="${h(nameOf(pid))}, round ${r + 1}">${t}</button>` : t; };
  return `<div class="scroll"><table><thead><tr><th scope="col">Round</th>${g.seats.map(s => `<th scope="col" style="--c:${hex(s.pid)}"><span>${h(nameOf(s.pid))}</span></th>`).join('')}</tr></thead>
    <tbody>${Array.from({ length: g.rounds }, (_, r) => `<tr><th scope="row">${edit ? `<button data-act="goto" data-r="${r}" aria-label="Go to round ${r + 1}">${r + 1}</button>` : r + 1}</th>${g.seats.map(s => `<td>${cell(s.pid, r)}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">Total</th>${g.seats.map(s => `<td>${fmt(M.total(g, s.pid))}</td>`).join('')}</tr></tfoot></table></div>`;
}
const roundsSheet = () => show('All rounds', data.game.seats.length ? `<p class="hint">Tap a score to correct it, or a round number to go to that round.</p>${table(data.game, true)}` : '<p>Add players to start scoring.</p>');

function randomSheet() {
  const s = data.game.seats.filter(x => !x.out);
  if (!s.length) return toast('Everyone is marked as out.');
  const pid = s[Math.floor(Math.random() * s.length)].pid;
  show('Who starts?', `<p class="big" style="--c:${hex(pid)}">${h(nameOf(pid))}</p><button class="primary" data-act="first" data-pid="${pid}">Make them first in turn order</button><button data-act="random">Pick again</button>`);
}
const places = g => `<ol class="places">${M.ranking(g).map(r => `<li style="--c:${hex(r.pid)}"><i>${r.place}</i><span>${h(nameOf(r.pid))}${r.out ? ' (out)' : ''}</span><b>${fmt(r.total)}</b></li>`).join('')}</ol>`;
function finishSheet() {
  const g = data.game;
  if (!M.hasScores(g)) return show('Finish game', '<p>There are no scores yet, so there is nothing to save.</p>');
  const chosen = M.savedGame(data, g.gid);
  show('Finish game', `<form data-form="finish"><button type="button" class="which" data-act="chooseend"><span>${chosen ? h(chosen.name) : 'Which game was it?'}</span><small>${chosen ? 'Change' : 'Choose'}</small></button>
    <div class="seg" id="wins">${winsHtml()}</div><div id="places">${places(g)}</div>
    <button class="primary">Save to archive</button></form>`);
}
function resetSheet() {
  show('Reset', `<p class="hint">Your saved players and archive stay as they are. If you change your mind, tap Undo.</p>
    <button class="danger" data-act="clear" data-n="1">Clear scores, keep players</button>
    <button class="danger" data-act="clear" data-n="0">Clear scores and players</button>
    ${M.hasScores(data.game) ? '<button class="primary" data-act="finish">Save to archive instead</button>' : ''}
    <button data-act="close">Cancel</button>`);
}
const winsHtml = () => seg(data.game.low, 'wins');
function setWins(low) { if (low !== data.game.low) M.remember(data); data.game.low = low; save(); $('#wins').innerHTML = winsHtml(); $('#places').innerHTML = places(data.game); }

function archiveSheet(tab = 'games') {
  const tabs = `<div class="seg">${[['games', 'Games'], ['people', 'Players']].map(([k, t]) => `<button data-act="archive" data-k="${k}" aria-pressed="${tab === k}">${t}</button>`).join('')}</div>`;
  const wins = g => M.ranking(g).filter(r => r.place === 1);
  let body;
  if (!data.archive.length) body = '<p>No finished games yet. Tap Finish at the end of a game to save it here.</p>';
  else if (tab === 'games') body = `<ul class="links">${data.archive.map(g => { const w = wins(g); return `<li><button data-act="game" data-id="${g.id}"><b>${h(g.name)}</b><span>${day(g.date)}</span>
    <em>${w.length > 1 ? 'Tie: ' : 'Won by '}${w.map(r => h(nameOf(r.pid))).join(', ')}, ${fmt(w[0].total)}</em></button></li>`; }).join('')}</ul>`;
  else body = `<ul class="links">${data.players.map(p => [p, M.playerGames(data, p.id)]).filter(([, l]) => l.length).sort((a, b) => a[0].name.localeCompare(b[0].name)).map(([p, l]) =>
    `<li style="--c:${M.COLORS[p.color][1]}"><button class="dot" data-act="person" data-pid="${p.id}"><b>${h(p.name)}</b><span>${plural(l.length, 'game')}</span><em>${plural(l.filter(x => x.place === 1).length, 'win')}</em></button></li>`).join('')}</ul>`;
  show('Archive', tabs + body);
}
function gameSheet(id) {
  const g = data.archive.find(x => x.id === id);
  if (!g) return archiveSheet();
  show(g.name, `<p class="hint">${day(g.date)} · ${g.low ? 'Lowest' : 'Highest'} score wins</p>${places(g)}${g.rounds > 1 ? `<h3>Round scores</h3>${table(g)}` : ''}<button class="danger" data-act="delete" data-id="${id}">Delete this game</button>`, { back: 'archive' });
}
function personSheet(pid) {
  const list = M.playerGames(data, pid);
  show(nameOf(pid), `<p class="hint">${plural(list.length, 'game')} · ${plural(list.filter(x => x.place === 1).length, 'win')}</p><ul class="links">${list.map(x =>
    `<li><button data-act="game" data-id="${x.game.id}"><b>${h(x.game.name)}</b><span>${day(x.game.date)}</span><em>Scored ${fmt(x.total)}, place ${x.place} of ${x.of}</em></button></li>`).join('')}</ul>`, { back: 'people' });
}
async function settingsSheet() {
  let kept = false;
  try { kept = await navigator.storage.persisted(); } catch { /* not supported */ }
  show('Settings', `<button data-act="awake" aria-pressed="${data.settings.awake}">Keep screen on during a game: ${data.settings.awake ? 'on' : 'off'}</button>
    <button data-act="manage">Edit or remove saved players</button><button data-act="managegames">Edit or remove saved games</button>
    <h3>Backup</h3><p>Scores are stored only on this device. Save a backup file somewhere safe, such as iCloud Drive.</p>
    <button class="primary" data-act="export">Export backup</button><button data-act="import">Restore from backup</button>
    <input type="file" id="file" accept=".json,application/json" hidden>
    <h3>Status</h3><p>${plural(data.archive.length, 'game')} in the archive, ${plural(data.players.filter(p => !p.hidden).length, 'saved player')}.<br>
    ${standalone ? 'Installed on the Home Screen.' : 'Open in a browser, not installed.'}<br>
    ${navigator.serviceWorker?.controller ? 'Ready to use offline.' : 'Not ready for offline use yet. Reopen the app while online.'}<br>
    ${kept ? 'This device has agreed to keep the scores.' : 'This device may clear the scores if storage runs low, so keep a backup.'}<br>Version ${VERSION}</p>`);
}

// ---------- Number pad ----------
function openPad(pid, round, from) {
  const cur = data.game.scores[pid]?.[round] ?? null;
  pad = { pid, round, from, set: from !== 'total', value: from !== 'total' ? cur || 0 : 0, fresh: true };
  drawPad();
}
function drawPad() {
  const { pid, round, set, value } = pad, was = M.total(data.game, pid);
  const after = set ? was - (data.game.scores[pid]?.[round] || 0) + value : was + value;
  const key = (k, t = k, c = '') => `<button data-act="key" data-k="${k}" class="${c}"${k === 'back' ? ' aria-label="Delete last digit"' : k === 'sign' ? ' aria-label="Change sign"' : ''}>${t}</button>`;
  sheet.className = 'pad';
  sheet.style.setProperty('--c', hex(pid));
  sheet.innerHTML = `<div class="padtop"><h2>${h(nameOf(pid))}</h2><p>${set ? `Score for round ${round + 1}` : `Add to round ${round + 1}`}</p>
    <div class="sums"><span>Total<b>${fmt(was)}</b></span><output aria-live="polite">${fmt(value)}</output><span>New total<b>${fmt(after)}</b></span></div></div>
    <div class="keys">${[['-1', '1', '2', '3', '+1'], ['-5', '4', '5', '6', '+5'], ['-25', '7', '8', '9', '+25'], ['zero', 'sign', '0', 'back', 'clear']].map(r =>
      r.map((k, i) => key(k, { zero: '=0', sign: '+/−', back: '⌫', clear: 'CLR' }[k] || k.replace('-', '−'), i % 4 ? '' : 'side')).join('')).join('')}</div>
    <div class="padend"><button data-act="padcancel">Cancel</button><button class="ok" data-act="padsave">Save</button></div>`;
  if (!sheet.open) sheet.showModal();
}
function press(k) {
  const p = pad, lim = n => Math.max(-M.LIMIT, Math.min(M.LIMIT, n));
  if (/^\d$/.test(k)) p.value = p.fresh ? +k : lim((Math.abs(p.value) * 10 + +k) * (p.value < 0 ? -1 : 1));
  else if (/^[+-]\d+$/.test(k)) p.value = lim(p.value + +k);
  else if (k === 'sign') p.value = p.value ? -p.value : 0;
  else if (k === 'back') p.value = Math.trunc(p.value / 10) || 0;
  else if (k === 'clear') p.value = 0;
  // "=0" makes the total zero, or clears the one round being corrected.
  else if (k === 'zero') p.value = p.set ? 0 : -M.total(data.game, p.pid) || 0;
  p.fresh = false;
  drawPad();
}
function leavePad(keep) {
  const p = pad;
  if (keep && p.set) M.setScore(data, p.pid, p.round, p.value);
  else if (keep && (p.value || data.game.scores[p.pid]?.[p.round] == null)) M.addScore(data, p.pid, p.value);
  pad = null;
  if (keep) changed({ later: true });
  if (p.from === 'rounds') roundsSheet(); else close();
}
addEventListener('keydown', e => {
  if (!pad || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = /^\d$/.test(e.key) ? e.key : { Backspace: 'back', '-': 'sign' }[e.key];
  if (k) { e.preventDefault(); press(k); }
  else if (e.key === 'Enter' && !e.target.closest?.('button')) { e.preventDefault(); leavePad(true); }
});

// ---------- Backup ----------
async function exportBackup() {
  const name = `tabletop-tally-${new Date().toLocaleDateString('en-CA')}.json`;
  const file = new File([M.backup(data)], name, { type: 'application/json' });
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('The backup could not be shared.'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
sheet.addEventListener('change', async e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    const next = M.restore(await e.target.files[0].text());
    confirmSheet('Restore this backup?', `It has ${plural(next.archive.length, 'finished game')} and ${plural(next.players.length, 'player')}. It replaces everything in the app now, including ${plural(data.archive.length, 'finished game')}. This cannot be undone.`, 'Replace everything', () => {
      const old = data; data = next;
      if (!save()) { data = old; return; }
      open.clear(); resort(); draw(); close(); toast('Backup restored.');
    }, 'settings');
  } catch (err) { e.target.value = ''; toast(err.message, 4000); }
});

// ---------- Taps ----------
const act = {
  close, players: playersSheet, manage: manageSheet, games: gamesSheet, managegames: manageGamesSheet, turns: turnsSheet, sort: sortSheet, rounds: roundsSheet, random: randomSheet, finish: finishSheet, reset: resetSheet, settings: settingsSheet,
  people: () => archiveSheet('people'),
  archive: b => archiveSheet(b.dataset.k), game: b => gameSheet(b.dataset.id), person: b => personSheet(b.dataset.pid),
  yes: () => { const f = onYes; onYes = null; f?.(); },
  new: b => playerForm(null, b.dataset.from),
  edit: b => playerForm(b.dataset.pid, b.dataset.from),
  color: b => { draft.color = +b.dataset.n; $('#colors').innerHTML = swatches(draft.color); },
  toggle: b => { const pid = b.dataset.pid; if (data.game.seats.some(s => s.pid === pid)) M.unseat(data, pid); else M.seat(data, pid); changed(); playersSheet(); },
  unseat: b => { M.unseat(data, b.dataset.pid); changed(); close(); toast('Taken out of this game. Undo brings them back.'); },
  hide: b => { const pid = b.dataset.pid, from = b.dataset.from; confirmSheet(`Remove ${nameOf(pid)}?`, 'They leave your saved list and the current game. Their past scores stay in the archive.', 'Remove', () => {
    if (data.game.seats.some(s => s.pid === pid)) M.unseat(data, pid);
    M.player(data, pid).hidden = true; changed(); if (from) act[from](); else close(); toast(`${nameOf(pid)} removed.`); }, from); },
  move: b => { M.moveSeat(data, b.dataset.pid, +b.dataset.n); changed(); turnsSheet(); },
  out: b => { M.remember(data); const s = data.game.seats.find(x => x.pid === b.dataset.pid); s.out = !s.out; changed(); turnsSheet(); },
  sortby: b => { data.game.sort = b.dataset.k; changed(); close(); },
  first: b => { M.startWith(data, b.dataset.pid); changed(); close(); },
  add: b => { M.addScore(data, b.dataset.pid, +b.dataset.n); changed({ later: true }); },
  expand: b => { const p = b.dataset.pid; if (!open.delete(p)) open.add(p); draw(); },
  round: b => { if (M.moveRound(data.game, +b.dataset.n)) changed(); },
  goto: b => { data.game.round = +b.dataset.r; changed(); close(); },
  pad: b => openPad(b.dataset.pid, data.game.round, 'total'),
  cell: b => openPad(b.dataset.pid, +b.dataset.r, b.dataset.from || 'chip'),
  key: b => press(b.dataset.k), padsave: () => leavePad(true), padcancel: () => leavePad(false),
  undo: () => { if (M.undo(data)) { changed(); toast('Undone.'); } },
  wins: b => setWins(b.dataset.n === '1'),
  choose: () => { pickFrom = ''; gamesSheet(); },
  chooseend: () => { pickFrom = 'finish'; gamesSheet(); },
  pickgame: b => { M.pickGame(data, b.dataset.id || null); changed(); act[pickFrom || 'close'](); },
  newgame: b => gameForm(null, b.dataset.from),
  editgame: b => gameForm(b.dataset.id, 'managegames'),
  gamewins: b => { gameDraft.low = b.dataset.n === '1'; $('#gamewins').innerHTML = seg(gameDraft.low, 'gamewins'); },
  hidegame: b => { const { id, name } = M.savedGame(data, b.dataset.id); confirmSheet(`Remove ${name}?`, 'It leaves your saved list. Past plays stay in the archive.', 'Remove', () => {
    M.removeGame(data, id); changed(); manageGamesSheet(); toast(`${name} removed.`); }, 'managegames'); },
  clear: b => { const keep = b.dataset.n === '1'; M.reset(data, keep); open.clear(); changed(); close(); toast(`${keep ? 'Scores' : 'Scores and players'} cleared. Undo brings them back.`, 4000); },
  delete: b => { const id = b.dataset.id; confirmSheet('Delete this game?', 'Its scores are removed from the archive for every player. This cannot be undone.', 'Delete', () => {
    data.archive = data.archive.filter(g => g.id !== id); save(); archiveSheet(); }, 'archive'); },
  awake: () => { data.settings.awake = !data.settings.awake; save(); wake(); settingsSheet(); },
  export: exportBackup, import: () => $('#file').click(),
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) act[b.dataset.act]?.(b);
  else if (e.target === sheet && !pad) close();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const name = e.target.elements.name?.value;
  if (e.target.dataset.form === 'player') {
    const r = draft.pid ? M.editPlayer(data, draft.pid, name, draft.color) : M.addPlayer(data, name, draft.color);
    if (r.error) { e.target.querySelector('.error').textContent = r.error; return; }
    const from = draft.from;
    if (r.player && from === 'players') M.seat(data, r.player.id);
    changed();
    if (from) act[from](); else close();
  } else if (e.target.dataset.form === 'game') {
    const { id, from, low } = gameDraft, r = id ? M.editGame(data, id, name, low) : M.addGame(data, name, low);
    if (r.error) { e.target.querySelector('.error').textContent = r.error; return; }
    if (r.game && from === 'games') M.pickGame(data, r.game.id);
    changed();
    act[from === 'games' ? pickFrom || 'close' : from]();
  } else {
    const before = JSON.stringify(data), g = M.finish(data);
    if (!save()) { data = JSON.parse(before); return; }
    open.clear(); resort(); draw(); wake(); gameSheet(g.id); toast('Saved to the archive.');
  }
});
sheet.addEventListener('close', () => { pad = null; onYes = null; pickFrom = ''; });

// ---------- Phone features ----------
let lock = null;
async function wake() {
  const want = data.settings.awake && M.hasScores(data.game) && document.visibilityState === 'visible';
  try {
    if (want && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else if (!want && lock) await lock.release();
  } catch { lock = null; }
}
navigator.storage?.persist?.().catch(() => {});
const worker = navigator.serviceWorker;
const registered = worker?.register('sw.js').catch(() => null);
document.addEventListener('visibilitychange', () => {
  wake();
  if (document.visibilityState === 'visible') registered?.then(r => r?.update()).catch(() => {});
});
// Switch to a new version as soon as it has downloaded, but never while a sheet is open.
if (worker?.controller) worker.addEventListener('controllerchange', () => {
  if (sheet.open) sheet.addEventListener('close', () => location.reload(), { once: true });
  else location.reload();
}, { once: true });
draw(); wake();
if (broken) toast('Your saved scores could not be read. A copy was kept. Restore a backup from Settings.', 9000);
