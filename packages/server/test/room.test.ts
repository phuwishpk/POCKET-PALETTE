import { STOCK_ART } from '@pocket-palette/core';
import { describe, expect, test } from 'vitest';
import { tokenHash } from '../src/ids.ts';
import { Room } from '../src/room.ts';
import { CODE, act, atPlace1, config, fakeClock, joined, lastView, lobby, onDisk, peer, player, seated, timeLeft, tokenOf } from './helpers.ts';

/** A head nobody else has: the orb with one dot moved. */
const MY_ART = `1${STOCK_ART.orb.slice(1)}`;

describe('taking a seat', () => {
  test('the first seat is the host; every seat is told its room, its id and a token of its own', () => {
    const { room, peers, tokens } = lobby(3);
    expect(peers[0].sent[0]).toEqual({ t: 'joined', room: CODE, you: 's1', token: tokens[0] });
    expect(peers.map((p) => lastView(p).you)).toEqual(['s1', 's2', 's3']);
    expect(lastView(peers[2]).hostId).toBe('s1');
    expect(lastView(peers[0]).players.map((p) => p.name)).toEqual(['MALI', 'TON', 'FAH']);
    expect(lastView(peers[0])).toMatchObject({ mode: 'online', phase: 'lobby' });
    expect(new Set(tokens).size).toBe(3);
    expect(room.code).toBe(CODE);
    expect(room.seats).toBe(3);
    expect(room.peers).toBe(3);
  });

  test('the room keeps the hash of a token, never the token', () => {
    const { room, tokens } = lobby(3);
    const saved = JSON.stringify(room.toJSON());
    for (const token of tokens) {
      expect(saved).not.toContain(token);
      expect(saved).toContain(tokenHash(token));
    }
  });

  test('the look a player brings is kept; a head somebody already has is swapped for a free one', () => {
    const { room, peers } = lobby(1);
    const gem = peer();
    room.join(gem, { name: 'GEM', shape: 'gem', art: MY_ART });
    const late = peer();
    room.join(late, { name: 'LATE', shape: 'gem', art: MY_ART });
    expect(player(peers[0], 's2')).toMatchObject({ name: 'GEM', shape: 'gem', art: MY_ART });
    expect(player(peers[0], 's3')).toMatchObject({ name: 'LATE', shape: 'cube', art: null });
  });

  test('a seat that cannot be given says why and leaves the room as it was', () => {
    const { room, peers, changes } = lobby(3);
    const before = changes();
    const views = peers.map((p) => p.sent.length);

    const twin = peer();
    expect(room.join(twin, { name: 'mali' })).toBe(false);
    expect(twin.sent).toEqual([{ t: 'error', code: 'name-taken' }]);
    const blank = peer();
    expect(room.join(blank, { name: '   ' })).toBe(false);
    expect(blank.sent).toEqual([{ t: 'error', code: 'name-invalid' }]);

    expect(room.seats).toBe(3);
    expect(room.peers).toBe(3);
    expect(changes()).toBe(before);
    expect(peers.map((p) => p.sent.length)).toEqual(views);
    expect(room.toJSON().nextSeat).toBe(4);
  });

  test('a device that has a seat cannot take another, sit down again or step back to watch', () => {
    const { room, peers, tokens } = lobby(3);
    expect(room.join(peers[1], { name: 'NEW' })).toBe(false);
    expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'already-joined' });
    expect(room.create(peers[1], { name: 'NEW' })).toBe(false);
    expect(room.resume(peers[1], tokens[2])).toBe(false);
    expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'already-joined' });
    expect(room.watch(peers[1])).toBe(false);
    expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'already-joined' });
    expect(peers[2].closed).toBeNull();
    expect(lastView(peers[0]).players.map((p) => p.id)).toEqual(['s1', 's2', 's3']);
    expect(room.peers).toBe(3);
  });

  test('the eleventh player is told the room is full', () => {
    const { room, peers } = lobby(10);
    expect(lastView(peers[0]).players).toHaveLength(10);
    const late = peer();
    expect(room.join(late, { name: 'LATE' })).toBe(false);
    expect(late.sent).toEqual([{ t: 'error', code: 'room-full' }]);
  });

  test('seat ids are never used twice in a room', () => {
    const { room, peers } = lobby(3);
    act(room, peers[2], { type: 'leave' });
    const next = peer();
    expect(room.join(next, { name: 'NEW' })).toBe(true);
    expect(lastView(next).you).toBe('s4');
    expect(lastView(next).players.map((p) => p.id)).toEqual(['s1', 's2', 's4']);
  });

  test('leaving gives the seat up: the device is told, the token dies, the others see the table without them', () => {
    const { room, peers, tokens } = lobby(4);
    act(room, peers[1], { type: 'leave' });
    expect(peers[1].closed).toBe('left');
    expect(peers[1].late).toBe(0);
    expect(lastView(peers[0]).players.map((p) => p.id)).toEqual(['s1', 's3', 's4']);
    const back = peer();
    expect(room.resume(back, tokens[1])).toBe(false);
    expect(back.sent).toEqual([{ t: 'error', code: 'bad-token' }]);
    expect(room.seats).toBe(3);
    expect(room.peers).toBe(3);

    act(room, peers[0], { type: 'leave' }); // the host
    expect(lastView(peers[3]).hostId).toBe('s3');
  });

  test('the last one out leaves an empty room', () => {
    const { room, peers } = lobby(1);
    act(room, peers[0], { type: 'leave' });
    expect(room.seats).toBe(0);
    expect(room.peers).toBe(0);
  });
});

describe('what each device is sent', () => {
  test('each person gets their own view: only the caller holds the target', () => {
    const { room, peers } = seated(4);
    expect(lastView(peers[0]).round!.options).toHaveLength(3);
    act(room, peers[0], { type: 'pickTarget', index: 0 });
    expect(lastView(peers[0]).round!.target).not.toBeNull();
    for (const p of peers.slice(1)) {
      expect(lastView(p).round!.target).toBeNull();
      expect(lastView(p).round!.options).toBeNull();
    }
    expect(JSON.stringify(peers.flatMap((p) => p.sent))).not.toContain('"seed"');
  });

  test('a refused action goes back to its sender with its id and changes nothing', () => {
    const { room, peers, changes } = seated(4);
    const before = changes();
    const others = peers[2].sent.length;
    room.act(peers[1], 7, { type: 'placePeg', cell: 3 });
    expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-phase', id: 7 });
    expect(peers[2].sent.length).toBe(others);
    expect(changes()).toBe(before);
  });

  test('nobody acts for anybody else: the action belongs to the seat of the device it came from', () => {
    const { room, peers } = seated(4);
    room.act(peers[1], 3, { type: 'pickTarget', index: 0 }); // s2 is not the caller
    expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'not-caller', id: 3 });
    room.act(peers[2], 4, { type: 'endGame' }); // s3 is not the host
    expect(peers[2].sent.at(-1)).toEqual({ t: 'error', code: 'not-host', id: 4 });
    expect(lastView(peers[0]).phase).toBe('pick');
  });

  test('every accepted change is reported once, with a view for everyone at the table and everyone watching', () => {
    const { room, peers, changes } = seated(4);
    const watcher = peer();
    room.watch(watcher);
    const everyone = [...peers, watcher];
    const before = changes();
    const counts = everyone.map((p) => p.sent.length);
    act(room, peers[0], { type: 'pickTarget', index: 1 });
    expect(changes()).toBe(before + 1);
    expect(everyone.map((p) => p.sent.length)).toEqual(counts.map((n) => n + 1));
    expect(everyone.map((p) => lastView(p).phase)).toEqual(['clue1', 'clue1', 'clue1', 'clue1', 'clue1']);
  });
});

describe('time', () => {
  test('the server keeps the time', () => {
    const { peers, clock } = seated(4, { timer: 30 });
    expect(timeLeft(peers[1])).toBe(30_000); // the caller has thirty seconds to choose
    clock.advance(29_999);
    expect(lastView(peers[1]).phase).toBe('pick');
    clock.advance(1);
    expect(lastView(peers[1]).phase).toBe('clue1'); // time is up: a colour was chosen for them
    expect(timeLeft(peers[1])).toBe(60_000);
    expect(lastView(peers[0]).round!.target).not.toBeNull();
    clock.advance(60_000);
    expect(lastView(peers[1]).phase).toBe('reveal'); // no clue at all: the round is called off
    expect(lastView(peers[1]).round!.void).toBe(true);
    expect(timeLeft(peers[1])).toBeNull();
    expect(clock.pending).toBe(0);
  });

  test('a timer that has been overtaken never hits the next turn', () => {
    const { room, peers, clock } = atPlace1(4, { timer: 30 }); // s2 is up
    clock.advance(29_000);
    act(room, peers[1], { type: 'placePeg', cell: 5 }); // s3 is up, with a clock of their own
    expect(timeLeft(peers[0])).toBe(30_000);
    clock.advance(2_000);
    expect(lastView(peers[0]).round!.turnId).toBe('s3');
    // A device that arrives now is told what is left, not the whole time.
    const watcher = peer();
    room.watch(watcher);
    expect(timeLeft(watcher)).toBe(28_000);
    clock.advance(28_000);
    expect(lastView(peers[0]).round!.turnId).toBe('s4');
    expect(lastView(peers[0]).round!.done).toEqual(['s2', 's3']);
  });

  test('with the timer off nothing is counted down', () => {
    const { peers, clock } = seated(4, { timer: 0 });
    expect(timeLeft(peers[0])).toBeNull();
    expect(clock.pending).toBe(0);
    clock.advance(3_600_000);
    expect(lastView(peers[0]).phase).toBe('pick');
  });

  test('placing together, one clock runs for everyone and a peg placed or moved does not restart it', () => {
    const { room, peers, clock } = atPlace1(4, { place: 'together', timer: 30 });
    clock.advance(10_000);
    act(room, peers[1], { type: 'placePeg', cell: 5 });
    expect(timeLeft(peers[2])).toBe(20_000);
    act(room, peers[1], { type: 'unplace' });
    expect(timeLeft(peers[2])).toBe(20_000);
    act(room, peers[1], { type: 'placePeg', cell: 9 });
    clock.advance(20_000); // whoever has not placed goes without
    expect(lastView(peers[0]).phase).toBe('clue2');
    expect(lastView(peers[0]).round!.pegs).toEqual([{ playerId: 's2', n: 1, cell: 9 }]);
  });
});

describe('coming and going', () => {
  test('losing the connection: thirty seconds of grace, then the game moves on without them', () => {
    const { room, peers, clock } = atPlace1(4, { timer: 0 }); // s2 is up, with no clock
    room.drop(peers[1]);
    expect(player(peers[0], 's2')).toMatchObject({ connected: false, away: false });
    expect(room.peers).toBe(3);
    expect(room.seats).toBe(4);
    clock.advance(29_999);
    expect(lastView(peers[0]).round!.turnId).toBe('s2');
    clock.advance(1);
    expect(player(peers[0], 's2').away).toBe(true);
    expect(lastView(peers[0]).round!.turnId).toBe('s3');
  });

  test('coming back in time keeps the turn', () => {
    const { room, peers, tokens, clock } = atPlace1(4, { timer: 0 });
    room.drop(peers[1]);
    clock.advance(10_000);
    const again = peer();
    expect(room.resume(again, tokens[1])).toBe(true);
    expect(again.sent[0]).toEqual({ t: 'joined', room: CODE, you: 's2', token: tokens[1] });
    expect(lastView(again)).toMatchObject({ you: 's2', phase: 'place1' });
    clock.advance(60_000);
    expect(player(peers[0], 's2')).toMatchObject({ connected: true, away: false });
    expect(lastView(peers[0]).round!.turnId).toBe('s2');
    expect(clock.pending).toBe(0);
  });

  test('coming back late is still coming back: the seat and the score are theirs', () => {
    const { room, peers, tokens, clock } = atPlace1(4, { timer: 0 });
    room.drop(peers[1]);
    clock.advance(45_000);
    expect(player(peers[0], 's2').away).toBe(true);
    const again = peer();
    expect(room.resume(again, tokens[1])).toBe(true);
    expect(player(peers[0], 's2')).toMatchObject({ connected: true, away: false });
    expect(lastView(again).you).toBe('s2');
  });

  test('a token that opens no seat is refused', () => {
    const { room, peers } = atPlace1(4);
    const stranger = peer();
    expect(room.resume(stranger, 'x'.repeat(43))).toBe(false);
    expect(stranger.sent).toEqual([{ t: 'error', code: 'bad-token' }]);
    expect(stranger.closed).toBeNull();
    expect(room.peers).toBe(4);
    expect(peers.every((p) => p.closed === null)).toBe(true);
  });

  test('two tabs on one seat: the newer one plays, the older one is told and can do nothing', () => {
    const { room, peers, tokens } = atPlace1(4, { timer: 0 });
    const tab = peer();
    expect(room.resume(tab, tokens[1])).toBe(true);
    expect(peers[1].closed).toBe('replaced');
    expect(peers[1].late).toBe(0);
    expect(tab.sent[0]).toEqual({ t: 'joined', room: CODE, you: 's2', token: tokens[1] });
    expect(lastView(tab).you).toBe('s2');
    expect(player(peers[0], 's2').connected).toBe(true); // the seat never went away
    expect(room.peers).toBe(4);

    room.act(peers[1], 5, { type: 'placePeg', cell: 5 }); // the old tab presses on
    expect(lastView(peers[0]).round!.pegs).toEqual([]);
    room.drop(peers[1]); // and then its connection ends
    expect(player(peers[0], 's2').connected).toBe(true);

    act(room, tab, { type: 'placePeg', cell: 5 });
    expect(lastView(peers[0]).round!.pegs).toEqual([{ playerId: 's2', n: 1, cell: 5 }]);
  });

  test('the host hands over when away, and takes nothing back by returning', () => {
    const { room, peers, tokens, clock } = atPlace1(4, { timer: 0 });
    room.drop(peers[0]);
    expect(lastView(peers[1]).hostId).toBe('s1');
    clock.advance(30_000);
    expect(lastView(peers[1]).hostId).toBe('s2');
    room.resume(peer(), tokens[0]);
    expect(player(peers[1], 's1').connected).toBe(true);
    expect(lastView(peers[1]).hostId).toBe('s2');
  });

  test('fewer than two connected pauses the game and stops its clock', () => {
    const { room, peers, tokens, clock } = atPlace1(2, { timer: 30 });
    room.drop(peers[1]);
    expect(lastView(peers[0]).paused).toBe(true);
    expect(timeLeft(peers[0])).toBeNull();
    room.act(peers[0], 9, { type: 'skip' });
    expect(peers[0].sent.at(-1)).toEqual({ t: 'error', code: 'paused', id: 9 });
    clock.advance(600_000);
    expect(lastView(peers[0]).phase).toBe('place1'); // nothing runs out while the game is stopped
    expect(lastView(peers[0]).round!.done).toEqual([]);
    room.resume(peer(), tokens[1]);
    expect(lastView(peers[0]).paused).toBe(false);
    expect(timeLeft(peers[0])).toBe(30_000); // whoever is up gets the whole time again
    clock.advance(30_000);
    expect(lastView(peers[0]).phase).toBe('clue2'); // the only guesser ran out of time
  });

  test('a connection that was never part of the room, or has already gone, ends without a trace', () => {
    const { room, peers, changes } = atPlace1(4);
    const before = changes();
    room.drop(peer());
    room.drop(peers[1]);
    room.drop(peers[1]);
    expect(changes()).toBe(before + 1);
    expect(room.peers).toBe(3);
  });
});

describe('watching', () => {
  test('joining a game in progress is refused; watching it shows no secret; a watcher cannot act', () => {
    const { room, peers } = atPlace1(4);
    const late = peer();
    expect(room.join(late, { name: 'LATE' })).toBe(false);
    expect(late.sent.at(-1)).toEqual({ t: 'error', code: 'in-game' });
    expect(room.watch(late)).toBe(true);
    expect(late.sent.at(-2)).toEqual({ t: 'watching', room: CODE });
    expect(lastView(late).you).toBeNull();
    expect(lastView(late).round!.target).toBeNull();
    expect(lastView(late).round!.options).toBeNull();
    expect(room.peers).toBe(5);
    expect(room.seats).toBe(4);
    const before = peers[0].sent.length;
    room.act(late, 1, { type: 'placePeg', cell: 1 });
    expect(late.sent.at(-1)).toEqual({ t: 'error', code: 'unknown-player', id: 1 });
    expect(peers[0].sent.length).toBe(before);
    room.drop(late);
    expect(room.peers).toBe(4);
    expect(peers[0].sent.length).toBe(before); // a watcher comes and goes without a ripple
  });

  test('a room takes so many watchers and no more', () => {
    const { room } = lobby(3, undefined, { ...config, maxWatchers: 2 });
    const [first, second, third] = [peer(), peer(), peer()];
    expect(room.watch(first)).toBe(true);
    expect(room.watch(second)).toBe(true);
    expect(room.watch(third)).toBe(false);
    expect(third.sent).toEqual([{ t: 'error', code: 'full' }]);
    expect(room.peers).toBe(5);
    room.drop(first);
    expect(room.watch(third)).toBe(true);
  });

  test('a watcher takes a seat once the game is back in the lobby', () => {
    const { room, peers } = atPlace1(3);
    const watcher = peer();
    room.watch(watcher);
    act(room, peers[0], { type: 'endGame' });
    expect(lastView(watcher).phase).toBe('gameover');
    expect(room.join(watcher, { name: 'NEXT' })).toBe(false);
    expect(watcher.sent.at(-1)).toEqual({ t: 'error', code: 'in-game' });

    act(room, peers[0], { type: 'again' });
    expect(room.join(watcher, { name: 'NEXT' })).toBe(true);
    expect(watcher.sent.at(-2)).toEqual({ t: 'joined', room: CODE, you: 's4', token: tokenOf(watcher) });
    expect(lastView(watcher).you).toBe('s4');
    expect(lastView(peers[0]).players.map((p) => p.name)).toEqual(['MALI', 'TON', 'FAH', 'NEXT']);
    expect(room.peers).toBe(4);
    expect(room.seats).toBe(4);
    act(room, watcher, { type: 'pickShape', shape: 'ring' });
    expect(player(peers[0], 's4').shape).toBe('ring');
  });

  test('a kicked player is closed out and their token is dead', () => {
    const { room, peers, tokens } = atPlace1(4, { timer: 0 });
    act(room, peers[1], { type: 'placePeg', cell: 5 });
    room.act(peers[2], 8, { type: 'kick', playerId: 's2' }); // not the host
    expect(peers[2].sent.at(-1)).toEqual({ t: 'error', code: 'not-host', id: 8 });
    expect(peers[1].closed).toBeNull();

    act(room, peers[0], { type: 'kick', playerId: 's2' });
    expect(peers[1].closed).toBe('kicked');
    expect(peers[1].late).toBe(0);
    expect(lastView(peers[0]).players.map((p) => p.id)).toEqual(['s1', 's3', 's4']);
    expect(lastView(peers[0]).round!.pegs).toEqual([]);
    expect(room.seats).toBe(3);
    expect(room.peers).toBe(3);
    const back = peer();
    expect(room.resume(back, tokens[1])).toBe(false);
    expect(back.sent).toEqual([{ t: 'error', code: 'bad-token' }]);
  });

  test('kicking someone whose connection is already gone ends their grace with their seat', () => {
    const { room, peers, tokens, clock } = atPlace1(4, { timer: 0 });
    room.drop(peers[3]);
    act(room, peers[0], { type: 'kick', playerId: 's4' });
    expect(clock.pending).toBe(0);
    expect(room.resume(peer(), tokens[3])).toBe(false);
    clock.advance(60_000);
    expect(lastView(peers[0]).players.map((p) => p.id)).toEqual(['s1', 's2', 's3']);
  });
});

describe('a room written down and read back', () => {
  test('a saved room comes back with every seat waiting for its player', () => {
    const { room, peers, tokens, clock } = atPlace1(4, { timer: 30 });
    const target = room.toJSON().state.round!.target;
    const saved = onDisk(room);
    room.dispose('restart');
    expect(peers.map((p) => p.closed)).toEqual(['restart', 'restart', 'restart', 'restart']);

    const back = new Room({ code: room.code, seed: 0, clock, config, onChange() {}, saved });
    expect(back.code).toBe(CODE);
    expect(back.seats).toBe(4);
    expect(back.peers).toBe(0);
    expect(back.toJSON().state.players.every((p) => !p.connected)).toBe(true);
    expect(back.toJSON().nextSeat).toBe(5);

    const caller = peer();
    expect(back.resume(caller, tokens[0])).toBe(true);
    expect(lastView(caller)).toMatchObject({ you: 's1', phase: 'place1', paused: true });
    expect(lastView(caller).round!.target).toBe(target);
    expect(target).not.toBeNull();
  });

  test('a room that came back waits thirty seconds for everyone, then plays on without those who did not return', () => {
    const { room, tokens, clock } = atPlace1(4, { timer: 0 });
    const saved = onDisk(room);
    room.dispose('restart');
    const back = new Room({ code: room.code, seed: 0, clock, config, onChange() {}, saved });
    const returned = [0, 1, 2].map((i) => {
      clock.advance(1_000);
      const p = peer();
      back.resume(p, tokens[i]);
      return p;
    });
    expect(lastView(returned[0])).toMatchObject({ paused: false, hostId: 's1' });
    expect(lastView(returned[0]).round!.turnId).toBe('s2');
    clock.advance(26_999);
    expect(player(returned[0], 's4').away).toBe(false);
    clock.advance(1);
    expect(player(returned[0], 's4')).toMatchObject({ connected: false, away: true });
    expect(clock.pending).toBe(0);
  });

  test('a room that came back in the middle of a timed turn gives that turn its whole time again', () => {
    const { room, tokens, clock } = atPlace1(3, { timer: 30 });
    clock.advance(20_000);
    const saved = onDisk(room);
    room.dispose('restart');
    const back = new Room({ code: room.code, seed: 0, clock, config, onChange() {}, saved });
    const returned = tokens.map((token) => {
      const p = peer();
      back.resume(p, token);
      return p;
    });
    expect(timeLeft(returned[2])).toBe(30_000);
    expect(lastView(returned[2]).round!.turnId).toBe('s2');
  });

  test('closing a room tells everyone why and leaves no timer behind', () => {
    const { room, peers, clock } = atPlace1(4, { timer: 30 });
    const watcher = peer();
    room.watch(watcher);
    room.drop(peers[3]);
    expect(clock.pending).toBe(2); // the turn, and the grace of the one who dropped
    room.dispose('expired');
    expect([...peers.slice(0, 3), watcher].map((p) => p.closed)).toEqual(['expired', 'expired', 'expired', 'expired']);
    expect(clock.pending).toBe(0);
    expect(room.peers).toBe(0);
    expect([...peers, watcher].every((p) => p.late === 0)).toBe(true);
  });
});

test('hybrid room: three seats on one shared device plus one online seat, acting, disconnecting, resuming and saving', () => {
  const clock = fakeClock();
  const room = new Room({ code: CODE, seed: 42, clock, config, onChange() {} });

  const shared = peer();
  const remote = peer();
  expect(room.create(shared, { name: 'MALI', shape: 'orb' })).toBe(true);
  const sharedToken = joined(shared).token;
  act(room, shared, { type: 'addPlayer', name: 'TON', shape: 'cube' });
  act(room, shared, { type: 'addPlayer', name: 'FAH', shape: 'pyra' });
  expect(room.join(remote, { name: 'BOSS', shape: 'gem' })).toBe(true);
  const remoteToken = joined(remote).token;

  expect(room.seats).toBe(4);
  expect(room.peers).toBe(2);
  expect(lastView(shared).yours).toEqual(['s1', 's2', 's3']);
  expect(lastView(remote).yours).toEqual(['s4']);
  expect(lastView(shared).settings.place).toBe('turns');

  // Neither device can act as a seat belonging to the other device.
  room.act(shared, 77, { type: 'pickShape', shape: 'ring', as: 's4' });
  expect(shared.sent.at(-1)).toEqual({ t: 'error', code: 'unknown-player', id: 77 });
  room.act(remote, 78, { type: 'pickShape', shape: 'ring', as: 's2' });
  expect(remote.sent.at(-1)).toEqual({ t: 'error', code: 'unknown-player', id: 78 });

  // Extra local seats can customize their own peg, or be removed and re-added in the lobby.
  act(room, shared, { type: 'pickShape', shape: 'ring', as: 's2' });
  expect(player(remote, 's2').shape).toBe('ring');
  act(room, shared, { type: 'leave', playerId: 's3' });
  expect(shared.closed).toBeNull();
  expect(lastView(shared).yours).toEqual(['s1', 's2']);
  act(room, shared, { type: 'addPlayer', name: 'FAH', shape: 'pyra' });
  expect(lastView(shared).yours).toEqual(['s1', 's2', 's5']);

  // Start the game: s1 calls (+15s handoff bonus = 45s pick, 75s clue), s4 has no target in view.
  act(room, shared, { type: 'start' });
  expect(timeLeft(shared)).toBe(45_000);
  expect(lastView(shared).round!.options).toHaveLength(3);
  expect(lastView(remote).round!.options).toBeNull();

  act(room, shared, { type: 'pickTarget', index: 1, as: 's1' });
  expect(timeLeft(shared)).toBe(75_000);
  expect(lastView(remote).round!.target).toBeNull();
  act(room, shared, { type: 'submitClue', text: 'ทะเล', as: 's1' });

  // Seating order is now s1, s2, s4 (remote), s5 (re-added after s4).
  // A double-tap for s2 after s2 placed is refused, not applied to another seat on the shared device.
  expect(lastView(shared).round!.turnId).toBe('s2');
  act(room, shared, { type: 'placePeg', cell: 10, as: 's2' });
  expect(lastView(shared).round!.turnId).toBe('s4');
  room.act(shared, 79, { type: 'placePeg', cell: 11, as: 's2' });
  expect(shared.sent.at(-1)).toEqual({ t: 'error', code: 'already-placed', id: 79 });

  // Mode A: when the 1 remote player (s4) drops on their turn, 3 connected seats remain on the shared device,
  // so the game does not pause; after 30s grace s4 is marked away and the turn passes to s5.
  room.drop(remote);
  expect(lastView(shared).paused).toBe(false);
  clock.advance(30_000);
  expect(player(shared, 's4')).toMatchObject({ connected: false, away: true });
  expect(lastView(shared).round!.turnId).toBe('s5');
  act(room, shared, { type: 'placePeg', cell: 12, as: 's5' });
  expect(lastView(shared).phase).toBe('clue2');

  // Remote comes back, then the shared device drops (only 1 connected left -> game pauses) and resumes all 3 seats with 1 token.
  const remoteBack = peer();
  expect(room.resume(remoteBack, remoteToken)).toBe(true);
  expect(player(shared, 's4')).toMatchObject({ connected: true, away: false });

  const saved = onDisk(room);
  room.drop(shared);
  expect(lastView(remoteBack).paused).toBe(true);
  const sharedBack = peer();
  expect(room.resume(sharedBack, sharedToken)).toBe(true);
  expect(lastView(sharedBack)).toMatchObject({ paused: false, you: 's1', yours: ['s1', 's2', 's5'] });
  expect(lastView(remoteBack).players.every((p) => p.connected)).toBe(true);

  // Snapshot round-trip preserves all seats sharing the one token.
  const restored = new Room({ code: CODE, seed: 0, clock, config, onChange() {}, saved });
  const fromDisk = peer();
  expect(restored.resume(fromDisk, sharedToken)).toBe(true);
  expect(lastView(fromDisk).yours).toEqual(['s1', 's2', 's5']);
  room.dispose('expired');
  restored.dispose('expired');
});

test('lobby seat reorder and ephemeral reveal reactions with cooldown', () => {
  const clock = fakeClock();
  let changes = 0;
  const room = new Room({
    code: CODE,
    seed: 11,
    clock,
    config,
    onChange() {
      changes++;
    },
  });
  const a = peer();
  const b = peer();
  const c = peer();
  room.create(a, { name: 'MALI', shape: 'orb' });
  room.join(b, { name: 'TON', shape: 'cube' });
  room.join(c, { name: 'FAH', shape: 'pyra' });

  // Host reorders seats in lobby: move s3 to index 0
  act(room, a, { type: 'reorderSeat', playerId: 's3', to: 0 });
  expect(lastView(a).players.map((p) => p.id)).toEqual(['s3', 's1', 's2']);

  // Reactions are ignored outside reveal/gameover
  room.react(a, 'wow');
  expect(a.sent.some((m) => m.t === 'react')).toBe(false);

  // Play to gameover via start + endGame so reactions are allowed
  act(room, a, { type: 'start' });
  act(room, a, { type: 'endGame' });
  expect(lastView(a).phase).toBe('gameover');

  const changesBefore = changes;
  room.react(b, 'crown');
  expect(a.sent.at(-1)).toEqual({ t: 'react', playerId: 's2', kind: 'crown' });
  expect(b.sent.at(-1)).toEqual({ t: 'react', playerId: 's2', kind: 'crown' });
  expect(c.sent.at(-1)).toEqual({ t: 'react', playerId: 's2', kind: 'crown' });
  // Ephemeral: never triggers snapshot save
  expect(changes).toBe(changesBefore);

  // Cooldown (600ms) drops rapid follow-ups from the same peer
  const sentCount = a.sent.length;
  room.react(b, 'heart');
  expect(a.sent.length).toBe(sentCount);
  clock.advance(600);
  room.react(b, 'heart');
  expect(a.sent.at(-1)).toEqual({ t: 'react', playerId: 's2', kind: 'heart' });

  // Spoofing another device's seat via `as` is dropped
  const beforeSpoof = a.sent.length;
  clock.advance(600);
  room.react(b, 'star', 's1');
  expect(a.sent.length).toBe(beforeSpoof);

  room.dispose('expired');
});
