import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../model.js';

function table(...names) {
  const d = M.emptyData();
  const ids = names.map((n, i) => { const { player } = M.addPlayer(d, n, i); M.seat(d, player.id); return player.id; });
  return { d, ids };
}
function fin(d, name, low = false) {
  const r = M.addGame(d, name, low);
  M.pickGame(d, (r.game || d.games.find(g => g.name === name)).id);
  return M.finish(d);
}
test('scores add up over rounds and can be corrected', () => {
  const { d, ids: [a] } = table('Ann');
  M.addScore(d, a, 5); M.addScore(d, a, 1);
  assert.equal(M.moveRound(d.game, 1), true);
  M.addScore(d, a, -10);
  assert.equal(M.total(d.game, a), -4);
  M.setScore(d, a, 0, 20);
  assert.deepEqual(d.game.scores[a], [20, -10]);
});
test('an empty last round does not lead to another', () => {
  const { d } = table('Ann');
  assert.equal(M.moveRound(d.game, 1), false);
  assert.equal(M.moveRound(d.game, -1), false);
});
test('undo steps back through scores and players', () => {
  const { d, ids: [a, b] } = table('Ann', 'Bo');
  M.addScore(d, a, 5); M.unseat(d, b); M.undo(d);
  assert.equal(d.game.seats.length, 2);
  M.undo(d);
  assert.equal(M.total(d.game, a), 0);
});
test('ties share a place, low wins, and players who are out rank last', () => {
  const { d, ids: [a, b, c] } = table('Ann', 'Bo', 'Cy');
  M.addScore(d, a, 5); M.addScore(d, b, 5); M.addScore(d, c, 9);
  assert.deepEqual(M.ranking(d.game).map(r => r.place), [1, 2, 2]);
  d.game.low = true;
  assert.deepEqual(M.ranking(d.game).map(r => r.place), [1, 1, 3]);
  d.game.low = false; d.game.seats[2].out = true;
  assert.deepEqual(M.ranking(d.game).map(r => [r.pid, r.place]), [[a, 1], [b, 1], [c, 3]]);
});
test('finishing archives the game, keeps the players and drops an empty last round', () => {
  const { d, ids: [a, b] } = table('Ann', 'Bo');
  M.addScore(d, a, 7); M.moveRound(d.game, 1);
  const g = fin(d, ' Chess ');
  assert.equal(g.rounds, 1); assert.equal(g.name, 'Chess');
  assert.equal(d.game.seats.length, 2); assert.equal(M.hasScores(d.game), false); assert.equal(M.undo(d), false);
  assert.deepEqual(M.playerGames(d, b).map(x => [x.total, x.place, x.of]), [[0, 2, 2]]);
});
test('a removed player comes back with their history', () => {
  const { d, ids: [a] } = table('Ann');
  assert.match(M.addPlayer(d, 'ann', 1).error, /already/);
  M.player(d, a).hidden = true;
  assert.equal(M.addPlayer(d, 'ANN', 1).player.id, a);
});
test('random start keeps the seating order', () => {
  const { d, ids: [a, b, c] } = table('Ann', 'Bo', 'Cy');
  M.startWith(d, c);
  assert.deepEqual(d.game.seats.map(s => s.pid), [c, a, b]);
});
test('a backup restores exactly, and other files are refused', () => {
  const { d, ids: [a] } = table('Ann', 'Bo');
  M.addScore(d, a, 3); fin(d, 'Go', true); M.addScore(d, a, 1);
  assert.deepEqual(M.restore(M.backup(d)), { ...d, undo: [] });
  for (const bad of ['', '{}', '[]', 'null', '{"v":1,"players":[null],"archive":[]}', '{"v":1,"players":[{"id":"\\"><img>"}],"archive":[]}'])
    assert.throws(() => M.restore(bad), /not a Tabletop Tally backup/, bad);
});
test('reset clears scores, with or without the players, and can be undone', () => {
  const { d, ids: [a] } = table('Ann', 'Bo');
  M.addScore(d, a, 7); fin(d, 'Go'); M.addScore(d, a, 4); M.moveRound(d.game, 1);
  M.reset(d, true);
  assert.deepEqual([d.game.seats.length, M.hasScores(d.game), d.game.rounds], [2, false, 1]);
  M.undo(d);
  assert.equal(M.total(d.game, a), 4);
  M.reset(d, false);
  assert.deepEqual([d.game.seats.length, d.players.length, d.archive.length], [0, 2, 1]);
  M.undo(d);
  assert.deepEqual([d.game.seats.length, M.total(d.game, a)], [2, 4]);
});
test('the app and its offline files have the same version', () => {
  const v = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').match(/const VERSION = '(\d+)'/)[1];
  assert.equal(v('app.js'), v('sw.js'));
});
test('renaming a saved game renames past plays, and removing it keeps them', () => {
  const { d, ids: [a] } = table('Ann', 'Bo');
  M.addScore(d, a, 3); const g = fin(d, 'Golf', true);
  assert.deepEqual([g.low, d.game.gid], [true, null]);
  M.pickGame(d, g.gid);
  assert.equal(M.editGame(d, g.gid, 'Card Golf', true).error, undefined);
  assert.equal(d.archive[0].name, 'Card Golf');
  M.removeGame(d, g.gid);
  assert.deepEqual([d.game.gid, d.archive.length, d.archive[0].name], [null, 1, 'Card Golf']);
  assert.equal(M.addGame(d, 'card golf', false).game.id, g.gid);
  assert.match(M.addGame(d, 'CARD GOLF', false).error, /already/);
});
test('data saved before the game list gets a list built from the archive', () => {
  const { d, ids: [a] } = table('Ann');
  for (const n of ['Go', 'Hearts', 'go']) { M.addScore(d, a, 1); M.finish(d); d.archive[0].name = n; d.archive[0].low = n === 'Hearts'; }
  M.addScore(d, a, 1); M.finish(d);
  const old = JSON.parse(M.backup(d));
  delete old.games; delete old.game.gid; old.archive.forEach(g => delete g.gid);
  const now = M.clean(old);
  assert.deepEqual(now.games.map(g => [g.name, g.low]), [['go', false], ['Hearts', true]]);
  assert.deepEqual(now.archive.map(g => g.name), ['Unnamed game', 'go', 'Hearts', 'go']);
  assert.equal(now.archive[0].gid, null);
  assert.deepEqual(M.clean(JSON.parse(JSON.stringify(now))), now);
});
