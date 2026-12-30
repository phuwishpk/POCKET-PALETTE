import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROTOCOL, ROOM_ALPHABET } from '@pocket-palette/core';
import { afterEach, describe, expect, test } from 'vitest';
import { fileStore } from '../src/snapshots.ts';
import { connect, hubRoom, joined, lastView, memoryStore, newHub, open, peer, play, player, timeLeft } from './helpers.ts';

const dirs: string[] = [];
async function tmpDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'pp-hub-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** A room code that is certainly not `code`. */
const other = (code: string): string => (code[0] === 'A' ? 'B' : 'A') + code.slice(1);

/** Random bytes that are not random: each call hands out the next row. */
function scripted(...rows: number[][]): (n: number) => Uint8Array {
  let at = 0;
  return (n) => {
    const row = rows[at++];
    if (!row || row.length !== n) throw new Error(`the test did not expect draw ${at} of ${n} bytes`);
    return Uint8Array.from(row);
  };
}

describe('saying hello', () => {
  test('the first message must say hello in the current protocol', () => {
    const { hub } = newHub();
    const p = connect(hub);
    p.say({ t: 'act', id: 1, a: { type: 'start' } });
    expect(p.sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    expect(p.closed).toBeNull();

    const old = open(hub, { t: 'create', v: 0, name: 'A' });
    expect(old.sent).toEqual([{ t: 'error', code: 'outdated' }]);
    expect(old.closed).toBe('outdated');
    old.say({ t: 'create', v: PROTOCOL, name: 'A' }); // too late: it has been let go, and is not heard any more
    expect(old.late).toBe(0);
    expect(hub.rooms).toBe(0);
    const newer = open(hub, { t: 'watch', v: PROTOCOL + 1, room: 'ABCD' });
    expect(newer.closed).toBe('outdated');
    expect(hub.rooms).toBe(0);
  });

  test('creating, joining by code in any letter case, and an unknown code', () => {
    const { hub } = newHub();
    const a = open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' });
    const code = joined(a).room;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(joined(a).you).toBe('s1');
    expect(hub.rooms).toBe(1);

    const b = open(hub, { t: 'join', v: PROTOCOL, room: code.toLowerCase(), name: 'TON', shape: 'gem' });
    expect(joined(b)).toMatchObject({ room: code, you: 's2' });
    expect(player(a, 's2')).toMatchObject({ name: 'TON', shape: 'gem' });

    const c = open(hub, { t: 'join', v: PROTOCOL, room: other(code), name: 'FAH' });
    expect(c.sent).toEqual([{ t: 'error', code: 'no-room' }]);
    expect(c.closed).toBeNull();
    // The same connection may try again with the right code.
    c.say({ t: 'join', v: PROTOCOL, room: ` ${code[0]}${code[1]}-${code[2]}${code[3]} `, name: 'FAH' });
    expect(joined(c).you).toBe('s3');

    const w = open(hub, { t: 'watch', v: PROTOCOL, room: code });
    expect(w.sent[0]).toEqual({ t: 'watching', room: code });
    expect(lastView(w).players.map((p) => p.name)).toEqual(['MALI', 'TON', 'FAH']);
    expect(hub.rooms).toBe(1);
  });

  test('a room that could not seat its first player is not opened', () => {
    const { hub } = newHub();
    const a = open(hub, { t: 'create', v: PROTOCOL, name: '   ' });
    expect(a.sent).toEqual([{ t: 'error', code: 'name-invalid' }]);
    expect(hub.rooms).toBe(0);
    a.say({ t: 'create', v: PROTOCOL, name: 'MALI' });
    expect(joined(a).you).toBe('s1');
    expect(hub.rooms).toBe(1);
  });

  test('a new room never takes the code of one that is open', () => {
    // Each room draws four bytes for its code and four for its dice.
    const { hub } = newHub({ bytes: scripted([0, 0, 0, 0], [7, 7, 7, 7], [0, 0, 0, 0], [1, 1, 1, 1], [7, 7, 7, 7]) });
    expect(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' })).room).toBe('AAAA');
    expect(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'TON' })).room).toBe('BBBB');
    expect(hub.rooms).toBe(2);
  });

  test('when no free code can be drawn, no room is opened', () => {
    const { hub } = newHub({ bytes: (n) => new Uint8Array(n) });
    expect(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' })).room).toBe('AAAA');
    const b = open(hub, { t: 'create', v: PROTOCOL, name: 'TON' });
    expect(b.sent).toEqual([{ t: 'error', code: 'busy' }]);
    expect(b.closed).toBeNull();
    expect(hub.rooms).toBe(1);
  });

  test('once in a room, a connection stays in it: only a watcher may still ask, for a seat there', () => {
    const { hub } = newHub();
    const { code, wires } = hubRoom(hub, 2);
    const elsewhere = joined(open(hub, { t: 'create', v: PROTOCOL, name: 'ELSE' })).room;

    wires[1].say({ t: 'watch', v: PROTOCOL, room: elsewhere });
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    wires[1].say({ t: 'create', v: PROTOCOL, name: 'AGAIN' });
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    expect(hub.rooms).toBe(2);
    wires[0].say({ t: 'join', v: PROTOCOL, room: code, name: 'TWICE' }); // whoever has a seat does not ask for another
    expect(wires[0].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });

    const w = open(hub, { t: 'watch', v: PROTOCOL, room: code });
    w.say({ t: 'join', v: PROTOCOL, room: elsewhere, name: 'SLY' });
    expect(w.sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    w.say({ t: 'join', v: PROTOCOL, room: code, name: 'FAH' });
    expect(joined(w)).toMatchObject({ room: code, you: 's3' });
    expect(lastView(wires[0]).players.map((p) => p.name)).toEqual(['MALI', 'TON', 'FAH']);
  });

  test('a ping is answered whoever sends it', () => {
    const { hub } = newHub();
    const stranger = open(hub, { t: 'ping' });
    expect(stranger.sent).toEqual([{ t: 'pong' }]);
    const { wires } = hubRoom(hub, 1);
    wires[0].say({ t: 'ping' });
    expect(wires[0].sent.at(-1)).toEqual({ t: 'pong' });
  });
});

describe('playing through the hub', () => {
  test('actions reach the room, and the room answers each connection as itself', () => {
    const { hub } = newHub();
    const { wires } = hubRoom(hub, 3);
    play(wires[0], { type: 'start' });
    play(wires[0], { type: 'pickTarget', index: 0 });
    expect(lastView(wires[0]).round!.target).not.toBeNull();
    expect(lastView(wires[1]).round!.target).toBeNull();
    wires[1].say({ t: 'act', id: 44, a: { type: 'placePeg', cell: 3 } });
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-phase', id: 44 });
    // A player id smuggled into an action is left behind: the seat is the connection's.
    wires[1].say({ t: 'act', id: 45, a: { type: 'submitClue', text: 'sea', playerId: 's1' } });
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'not-caller', id: 45 });
  });

  test('a connection that ends leaves its seat waiting; coming back on a new one takes it up again', () => {
    const { hub, clock } = newHub();
    const { code, wires, tokens } = hubRoom(hub, 3);
    play(wires[0], { type: 'start' });
    wires[1].session.end();
    expect(lastView(wires[0]).paused).toBe(false); // two are enough
    wires[2].session.end();
    expect(player(wires[0], 's3')).toMatchObject({ connected: false, away: false });
    expect(lastView(wires[0]).paused).toBe(true);
    clock.advance(5_000);
    const back = open(hub, { t: 'resume', v: PROTOCOL, room: code, token: tokens[2] });
    expect(joined(back).you).toBe('s3');
    expect(lastView(wires[0]).paused).toBe(false);
    expect(timeLeft(wires[0])).toBe(30_000);

    const thief = open(hub, { t: 'resume', v: PROTOCOL, room: code, token: 'x'.repeat(43) });
    expect(thief.sent).toEqual([{ t: 'error', code: 'bad-token' }]);
  });

  test('whoever the room has let go is not heard any more', () => {
    const { hub } = newHub();
    const { wires } = hubRoom(hub, 3);
    play(wires[0], { type: 'kick', playerId: 's2' });
    expect(wires[1].closed).toBe('kicked');
    const before = wires[0].sent.length;
    wires[1].say({ t: 'act', id: 9, a: { type: 'pickShape', shape: 'ring' } });
    wires[1].say({ t: 'ping' });
    wires[1].say('junk');
    expect(wires[1].late).toBe(0);
    expect(wires[0].sent.length).toBe(before);
    wires[1].session.end();
    expect(lastView(wires[0]).players.map((p) => p.id)).toEqual(['s1', 's3']);
  });
});

describe('limits', () => {
  test('junk, floods and oversteps close the socket after three strikes and leave the room untouched', () => {
    const { hub, clock } = newHub();
    const { wires } = hubRoom(hub, 4);
    play(wires[0], { type: 'start' });
    const before = lastView(wires[0]);

    wires[1].say('{"t":');
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    wires[1].say('[]');
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    expect(wires[1].closed).toBeNull();
    wires[1].say(JSON.stringify({ t: 'ping', pad: 'x'.repeat(5000) })); // a ping, but no message is that long
    expect(wires[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
    expect(wires[1].closed).toBe('strikes');
    wires[1].say({ t: 'ping' });
    expect(wires[1].late).toBe(0);

    // The room goes on: that seat is simply a lost connection.
    expect(lastView(wires[0])).toMatchObject({ phase: before.phase, paused: false });
    expect(player(wires[0], 's2')).toMatchObject({ connected: false, away: false });

    // A flood: sixty messages in ten seconds are answered, the next one is not.
    for (let i = 0; i < 59; i++) wires[2].say({ t: 'ping' }); // the hello was the first of the sixty
    expect(wires[2].sent.at(-1)).toEqual({ t: 'pong' });
    wires[2].say({ t: 'ping' });
    expect(wires[2].sent.at(-1)).toEqual({ t: 'error', code: 'slow-down' });
    clock.advance(10_000);
    wires[2].say({ t: 'ping' });
    expect(wires[2].sent.at(-1)).toEqual({ t: 'pong' });
    expect(wires[2].closed).toBeNull();
  });

  test('one address cannot open rooms without end, nor scan for codes', () => {
    const { hub, clock } = newHub();
    const mine = '10.0.0.1';
    const codes: string[] = [];
    for (let i = 0; i < 6; i++) codes.push(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' }, mine)).room);
    const seventh = open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' }, mine);
    expect(seventh.sent).toEqual([{ t: 'error', code: 'busy' }]);
    expect(seventh.closed).toBeNull();
    expect(hub.rooms).toBe(6);
    codes.push(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'TON' }, '10.0.0.2')).room); // another address is not held back
    clock.advance(600_000);
    codes.push(joined(open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' }, mine)).room);
    expect(hub.rooms).toBe(8);

    // One connection trying one code after another, the way a scanner would.
    const scanner = connect(hub, mine);
    const letters = [...ROOM_ALPHABET];
    let tried = 0;
    for (const a of letters) {
      for (const b of letters) {
        const guess = `${a}${b}22`;
        if (tried === 30 || codes.includes(guess)) continue;
        tried += 1;
        scanner.say({ t: 'watch', v: PROTOCOL, room: guess });
        expect(scanner.sent.at(-1)).toEqual({ t: 'error', code: 'no-room' });
      }
    }
    expect(scanner.sent).toHaveLength(30);
    expect(scanner.closed).toBeNull();
    // Thirty wrong codes: now even a right one is turned away, on any connection from there, until the ten minutes are over.
    scanner.say({ t: 'watch', v: PROTOCOL, room: codes[0] });
    expect(scanner.sent.at(-1)).toEqual({ t: 'error', code: 'busy' });
    expect(open(hub, { t: 'watch', v: PROTOCOL, room: codes[0] }, mine).sent).toEqual([{ t: 'error', code: 'busy' }]);
    expect(open(hub, { t: 'resume', v: PROTOCOL, room: codes[0], token: 'x'.repeat(43) }, mine).sent).toEqual([{ t: 'error', code: 'busy' }]);
    expect(open(hub, { t: 'watch', v: PROTOCOL, room: codes[0] }, '10.0.0.2').sent[0]).toEqual({ t: 'watching', room: codes[0] });
    clock.advance(600_000);
    expect(open(hub, { t: 'watch', v: PROTOCOL, room: codes[0] }, mine).sent[0]).toEqual({ t: 'watching', room: codes[0] });
  });

  test('an address shut out for wrong codes still lets a seat holder back in, and tells a guesser nothing', () => {
    // Players behind one address (a school, a phone network, a proxy of someone else's) share its count of wrong codes.
    const { hub } = newHub();
    const mine = '10.0.0.1';
    const host = open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' }, mine);
    const { room, token } = joined(host);
    const scanner = connect(hub, mine);
    for (let i = 0; i < 30; i++) scanner.say({ t: 'watch', v: PROTOCOL, room: other(room) });
    expect(scanner.sent.at(-1)).toEqual({ t: 'error', code: 'no-room' });
    scanner.say({ t: 'watch', v: PROTOCOL, room });
    expect(scanner.sent.at(-1)).toEqual({ t: 'error', code: 'busy' });

    // The seat's own token is no guess: its holder comes back, here after a dropped line.
    host.session.end();
    const back = open(hub, { t: 'resume', v: PROTOCOL, room, token }, mine);
    expect(joined(back)).toMatchObject({ room, you: 's1' });

    // Everything else from there is still turned away, and the answer does not say whether the code was right.
    const busy = [{ t: 'error', code: 'busy' }];
    expect(open(hub, { t: 'resume', v: PROTOCOL, room, token: 'x'.repeat(43) }, mine).sent).toEqual(busy);
    expect(open(hub, { t: 'resume', v: PROTOCOL, room: other(room), token }, mine).sent).toEqual(busy);
    expect(open(hub, { t: 'join', v: PROTOCOL, room, name: 'TON' }, mine).sent).toEqual(busy);
    expect(open(hub, { t: 'watch', v: PROTOCOL, room }, mine).sent).toEqual(busy);
  });

  test('an address gets so many connections and no more; one that ends makes room', () => {
    const { hub } = newHub({ limits: { socketsPerIp: 2 } });
    const first = connect(hub, '10.0.0.1');
    connect(hub, '10.0.0.1');
    expect(hub.connect('10.0.0.1', connect(hub, '10.0.0.2'))).toBeNull();
    first.session.end();
    first.session.end(); // told twice: counted once
    connect(hub, '10.0.0.1');
    expect(hub.connect('10.0.0.1', connect(hub, '10.0.0.3'))).toBeNull();
  });

  test('a socket closed by the hub keeps its address slot until its session ends', () => {
    const { hub } = newHub({ limits: { socketsPerIp: 2 } });
    const ip = '10.0.0.1';
    const { wires } = hubRoom(hub, 2, ip);
    const [host, closed] = wires;
    for (let i = 0; i < 3; i++) closed.say('[]');
    expect(closed.closed).toBe('strikes');
    expect(player(host, 's2').connected).toBe(false);
    closed.say({ t: 'ping' });
    expect(closed.late).toBe(0);
    expect(hub.connect(ip, peer())).toBeNull();

    closed.session.end();
    closed.session.end();
    expect(hub.connect(ip, peer())).not.toBeNull();
    expect(hub.connect(ip, peer())).toBeNull();
  });

  test('the server takes so many rooms and no more', () => {
    const { hub, clock } = newHub({ limits: { rooms: 2 } });
    const a = open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' }, '10.0.0.1');
    open(hub, { t: 'create', v: PROTOCOL, name: 'TON' }, '10.0.0.2');
    const c = open(hub, { t: 'create', v: PROTOCOL, name: 'FAH' }, '10.0.0.3');
    expect(c.sent).toEqual([{ t: 'error', code: 'busy' }]);
    play(a, { type: 'leave' });
    clock.advance(0);
    c.say({ t: 'create', v: PROTOCOL, name: 'FAH' });
    expect(joined(c).you).toBe('s1');
    expect(hub.rooms).toBe(2);
  });

  test('a room takes so many watchers, as the limits say', () => {
    const { hub } = newHub({ limits: { watchers: 1 } });
    const { code } = hubRoom(hub, 1);
    expect(open(hub, { t: 'watch', v: PROTOCOL, room: code }).sent[0]).toEqual({ t: 'watching', room: code });
    expect(open(hub, { t: 'watch', v: PROTOCOL, room: code }).sent).toEqual([{ t: 'error', code: 'full' }]);
  });
});

describe('rooms that end', () => {
  test('a room nobody is connected to is gone after thirty minutes, with its file', async () => {
    const store = memoryStore();
    const { hub, clock } = newHub({ store });
    const { code, wires, tokens } = hubRoom(hub, 3);
    await hub.flush();
    expect([...store.files.keys()]).toEqual([code]);
    for (const w of wires) w.session.end();
    clock.advance(29 * 60_000 + 59_000);
    expect(hub.rooms).toBe(1);
    // Somebody looks in: the half hour starts again from when they leave.
    const back = open(hub, { t: 'resume', v: PROTOCOL, room: code, token: tokens[0] });
    expect(joined(back).you).toBe('s1');
    clock.advance(10 * 60_000);
    back.session.end();
    clock.advance(29 * 60_000);
    expect(hub.rooms).toBe(1);
    clock.advance(2 * 60_000);
    expect(hub.rooms).toBe(0);
    await hub.flush();
    expect(store.removed).toEqual([code]);
    expect(store.files.size).toBe(0);
    expect(open(hub, { t: 'resume', v: PROTOCOL, room: code, token: tokens[0] }).sent).toEqual([{ t: 'error', code: 'no-room' }]);
  });

  test('the half hour counts from when the last connection went, also when that was someone looking on', () => {
    const { hub, clock } = newHub();
    const { code, wires } = hubRoom(hub, 1);
    const watcher = open(hub, { t: 'watch', v: PROTOCOL, room: code });
    wires[0].session.end();
    clock.advance(45 * 60_000); // somebody is still looking on
    expect(hub.rooms).toBe(1);
    watcher.session.end();
    clock.advance(29 * 60_000);
    expect(hub.rooms).toBe(1);
    clock.advance(2 * 60_000);
    expect(hub.rooms).toBe(0);
  });

  test('a room with people in it does not expire, however long they sit there', () => {
    const { hub, clock } = newHub();
    const { wires } = hubRoom(hub, 1);
    clock.advance(6 * 3_600_000);
    expect(hub.rooms).toBe(1);
    expect(wires[0].closed).toBeNull();
  });

  test('a room whose last player has left closes at once', async () => {
    const store = memoryStore();
    const { hub, clock } = newHub({ store });
    const { code, wires } = hubRoom(hub, 2);
    const watcher = open(hub, { t: 'watch', v: PROTOCOL, room: code });
    play(wires[1], { type: 'leave' });
    expect(hub.rooms).toBe(1);
    play(wires[0], { type: 'leave' });
    expect(wires[0].closed).toBe('left');
    expect(watcher.closed).toBe('expired');
    expect(hub.rooms).toBe(0);
    // The write that was waiting for its moment is called off: a closed room is not written back to life.
    clock.advance(1_000);
    await hub.flush();
    expect(store.saves).toBe(0);
    expect(store.files.size).toBe(0);
    expect(store.removed).toEqual([code]);
  });
});

describe('writing rooms down', () => {
  test('changes are written once per burst, a little later', async () => {
    const store = memoryStore();
    const { hub, clock } = newHub({ store });
    const { code, wires } = hubRoom(hub, 3); // three changes in one instant
    expect(store.saves).toBe(0);
    clock.advance(199);
    expect(store.saves).toBe(0);
    clock.advance(1);
    expect(store.saves).toBe(1);
    await hub.flush();
    expect(store.files.get(code)!.state.players).toHaveLength(3);

    play(wires[0], { type: 'start' });
    play(wires[0], { type: 'pickTarget', index: 2 });
    await hub.flush(); // no waiting for the delay when asked to write now
    expect(store.saves).toBe(2);
    expect(store.files.get(code)!.state.phase).toBe('clue1');
    clock.advance(1_000);
    expect(store.saves).toBe(2); // and nothing is written twice
  });

  test('a save that fails is logged and tried again with the next change; the room plays on', async () => {
    const store = memoryStore();
    const { hub, clock, log } = newHub({ store });
    const { code, wires } = hubRoom(hub, 3);
    store.failing = true;
    await hub.flush();
    expect(log).toEqual([`room ${code}: could not be saved (ENOSPC)`]);
    play(wires[0], { type: 'start' });
    expect(lastView(wires[1]).phase).toBe('pick');
    await hub.flush(); // still failing: that was said once, and is not said with every change
    expect(store.saves).toBe(2);
    expect(log).toHaveLength(1);

    store.failing = false;
    play(wires[0], { type: 'pickTarget', index: 0 });
    clock.advance(200);
    await hub.flush();
    expect(store.files.get(code)!.state.phase).toBe('clue1');

    store.failing = true; // after a good write, a failure is news again
    play(wires[0], { type: 'submitClue', text: 'sea' });
    await hub.flush();
    expect(log).toEqual([`room ${code}: could not be saved (ENOSPC)`, `room ${code}: could not be saved (ENOSPC)`]);
    expect(lastView(wires[2]).phase).toBe('place1');
  });

  test('rooms survive a restart: same seats, same secret, players resume with their tokens', async () => {
    const dir = await tmpDir();
    const one = newHub({ store: fileStore(dir) });
    const { code, wires, tokens } = hubRoom(one.hub, 3);
    play(wires[0], { type: 'start' });
    play(wires[0], { type: 'pickTarget', index: 1 });
    const target = lastView(wires[0]).round!.target;
    expect(target).not.toBeNull();
    await one.hub.shutdown('restart');
    expect(wires.map((w) => w.closed)).toEqual(['restart', 'restart', 'restart']);
    expect(one.clock.pending).toBe(0);
    expect(await readdir(dir)).toEqual([`${code}.json`]);

    const two = newHub({ store: fileStore(dir) });
    expect(await two.hub.restore()).toBe(1);
    expect(two.hub.rooms).toBe(1);
    const caller = open(two.hub, { t: 'resume', v: PROTOCOL, room: code, token: tokens[0] });
    expect(joined(caller).you).toBe('s1');
    expect(lastView(caller)).toMatchObject({ phase: 'clue1', paused: true, hostId: 's1' });
    expect(lastView(caller).round!.target).toBe(target);
    const others = [1, 2].map((i) => open(two.hub, { t: 'resume', v: PROTOCOL, room: code, token: tokens[i] }));
    expect(lastView(others[1])).toMatchObject({ you: 's3', paused: false });
    expect(lastView(others[1]).round!.target).toBeNull();
    // The game simply goes on, and a newcomer gets the next seat number, not a used one.
    play(caller, { type: 'submitClue', text: 'sea' });
    play(caller, { type: 'endGame' });
    play(caller, { type: 'again' });
    expect(joined(open(two.hub, { t: 'join', v: PROTOCOL, room: code, name: 'NEW' })).you).toBe('s4');
  });

  test('a room that came back and that nobody returns to expires like any other', async () => {
    const store = memoryStore();
    const one = newHub({ store });
    const { code, wires } = hubRoom(one.hub, 3);
    // Everybody had been gone for a minute when the server stopped: no seat is waiting for anyone.
    for (const w of wires) w.session.end();
    one.clock.advance(60_000);
    await one.hub.shutdown('restart');
    expect(store.files.get(code)!.state.players.every((p) => p.away)).toBe(true);

    const two = newHub({ store });
    expect(await two.hub.restore()).toBe(1);
    two.clock.advance(29 * 60_000);
    expect(two.hub.rooms).toBe(1);
    two.clock.advance(2 * 60_000);
    expect(two.hub.rooms).toBe(0);
    await two.hub.flush();
    expect(store.removed).toEqual([code]);
  });

  test('a room that is open keeps its code when the saved ones are read', async () => {
    const store = memoryStore();
    const zeros = (n: number): Uint8Array => new Uint8Array(n);
    const one = newHub({ store, bytes: zeros });
    hubRoom(one.hub, 3);
    await one.hub.shutdown('restart');
    expect([...store.files.keys()]).toEqual(['AAAA']);

    const two = newHub({ store, bytes: zeros });
    const fresh = open(two.hub, { t: 'create', v: PROTOCOL, name: 'NEW' });
    expect(joined(fresh).room).toBe('AAAA');
    expect(await two.hub.restore()).toBe(0);
    expect(two.hub.rooms).toBe(1);
    expect(lastView(open(two.hub, { t: 'watch', v: PROTOCOL, room: 'AAAA' })).players.map((p) => p.name)).toEqual(['NEW']);
  });

  test('a damaged snapshot file is skipped and the others still load', async () => {
    const dir = await tmpDir();
    const one = newHub({ store: fileStore(dir) });
    const { code } = hubRoom(one.hub, 3);
    await one.hub.shutdown('restart');
    await writeFile(join(dir, 'AAAA.json'), '{"v":1,');
    await writeFile(join(dir, 'BBBB.json'), '{"v":9}');

    const two = newHub({ store: fileStore(dir) });
    expect(await two.hub.restore()).toBe(1);
    expect(two.log.sort()).toEqual(['skipped a damaged room file: AAAA.json', 'skipped a damaged room file: BBBB.json']);
    expect(open(two.hub, { t: 'watch', v: PROTOCOL, room: code }).sent[0]).toEqual({ t: 'watching', room: code });
  });

  test('rooms that would not fit under the limit are left on disk, and said so', async () => {
    const store = memoryStore();
    const one = newHub({ store });
    hubRoom(one.hub, 1, '10.0.0.1');
    hubRoom(one.hub, 1, '10.0.0.2');
    await one.hub.shutdown('restart');
    const two = newHub({ store, limits: { rooms: 1 } });
    expect(await two.hub.restore()).toBe(1);
    expect(two.log).toEqual(['1 saved room(s) were left out: the room limit is 1']);
    expect(store.files.size).toBe(2);
  });

  test('with no store nothing is written, and restoring finds nothing', async () => {
    const { hub, clock } = newHub();
    hubRoom(hub, 2);
    const idle = connect(hub, '10.0.0.7'); // connected, and has not said a word yet
    clock.advance(1_000);
    await hub.flush();
    expect(await hub.restore()).toBe(0);
    await hub.shutdown('restart');
    expect(hub.rooms).toBe(0);
    expect(idle.closed).toBe('restart');
    expect(clock.pending).toBe(0);
    expect(hub.connect('10.0.0.8', peer())).toBeNull(); // and nobody new is let in
  });

  test('the log never carries a name, a clue, a token or an address', async () => {
    const store = memoryStore();
    store.damaged = ['ZZZZ.json'];
    const { hub, log } = newHub({ store, limits: { rooms: 1 } });
    await hub.restore();
    const { wires, tokens } = hubRoom(hub, 3, '203.0.113.9');
    play(wires[0], { type: 'start' });
    play(wires[0], { type: 'pickTarget', index: 0 });
    play(wires[0], { type: 'submitClue', text: 'sunset' });
    store.failing = true;
    await hub.flush();
    wires[1].say('junk');
    wires[1].say('junk');
    wires[1].say('junk');
    await hub.shutdown('restart');
    expect(log.length).toBeGreaterThan(1);
    const all = log.join('\n');
    for (const secret of ['MALI', 'TON', 'FAH', 'sunset', '203.0.113.9', ...tokens]) expect(all).not.toContain(secret);
  });
});

describe('when something breaks', () => {
  test('a failure inside the server is logged by kind and place, never by content, and the hub carries on', () => {
    let broken = true;
    const { hub, log } = newHub({
      bytes: (n) => {
        if (broken) throw new RangeError('no entropy left for MALI at sunset');
        return new Uint8Array(n).fill(3);
      },
    });
    const a = open(hub, { t: 'create', v: PROTOCOL, name: 'MALI' });
    expect(a.sent).toEqual([{ t: 'error', code: 'bad-message' }]);
    expect(a.closed).toBeNull();
    expect(hub.rooms).toBe(0);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^a message could not be handled \(RangeError at [\w$.<> -]+:\d+\)$/);
    broken = false;
    a.say({ t: 'create', v: PROTOCOL, name: 'MALI' });
    expect(joined(a).room).toBe('DDDD');
  });

  test('a socket that breaks while it is written to does not cost the others their view', () => {
    const { hub, log } = newHub();
    const { wires } = hubRoom(hub, 3);
    wires[1].send = () => {
      throw new Error('EPIPE');
    };
    play(wires[0], { type: 'start' });
    expect(lastView(wires[0]).phase).toBe('pick');
    expect(lastView(wires[2]).phase).toBe('pick');
    expect(wires[0].closed).toBeNull();
    expect(log).toEqual([]);
    // The broken one is gone when its connection says so, like any other.
    wires[1].session.end();
    expect(player(wires[0], 's2')).toMatchObject({ connected: false });
  });
});
