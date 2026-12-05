# Pocket Palette — Implementation Plan 2: เล่นออนไลน์ (LINK PLAY) + ชุด deploy

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เล่น Pocket Palette คนละเครื่องผ่านห้องรหัส 4 ตัวอักษร (สร้างห้อง เข้าด้วยรหัส ลิงก์ หรือ QR, ออกแบบตัวละครใน Lobby, ผู้ใบ้เห็นเป้าหมายบนเครื่องตัวเองเท่านั้น, หลุดแล้วกลับที่นั่งเดิม, ดูอย่างเดียวได้) พร้อมชุดไฟล์และคู่มือสำหรับนำขึ้น VPS ของเจ้าของโปรเจกต์

**Architecture:** `packages/server` เป็นโปรเซส Node เดียว: HTTP เสิร์ฟไฟล์ที่ build แล้วของ client และรับ WebSocket ที่ `/ws` ห้องอยู่ใน memory ห้องละหนึ่ง `GameState` ของ `core` ทุกคำสั่งที่รับมาผ่าน `apply` แล้วส่ง `viewFor` เฉพาะคนกลับไป ตัวจับเวลาทั้งหมดอยู่ฝั่งเซิร์ฟเวอร์ และทุกห้องถูกบันทึกลงดิสก์เพื่อกันรีสตาร์ต ฝั่ง client เพิ่มชั้น `net/` (socket ต่อใหม่เอง + signal ของห้อง) แล้วใช้จอ Play / Reveal / GameOver / Character / Rules ชุดเดิมจากแผนที่ 1

**Tech Stack:** เพิ่มจากแผนที่ 1: Node 26 รันไฟล์ `.ts` ตรง ๆ (type stripping ไม่มีขั้น build ของเซิร์ฟเวอร์) · `ws` 8 · `qrcode-generator` 2 (MIT) สร้าง QR และ `jsqr` (Apache-2.0, เฉพาะตอนทดสอบ) ถอดรหัสกลับ · Docker Compose + Caddy 2 สำหรับ deploy · ทดสอบเซิร์ฟเวอร์ด้วย Vitest (นาฬิกาปลอม + socket จริงบนพอร์ตสุ่ม) และ Playwright หลาย context

**Spec:** `docs/2026-12-05-pocket-palette-design.md` (ข้อ 3 เมื่อคนที่เกมรออยู่ไม่ขยับ, ข้อ 4 LINK PLAY, ข้อ 7.1 ออนไลน์, ข้อ 9) · Concept art: `docs/concept-art/{PhoneHome,PhoneLobby,Table,PhonePlay}.dc.html`

## สิ่งที่แผนนี้ตัดสินใจเอง (spec ปล่อยให้ผู้สร้าง หรือไม่ได้พูดถึง)

- **Node เสิร์ฟไฟล์ static เองด้วย** Caddy ทำแค่ HTTPS แล้วส่งต่อทั้งโดเมนไปที่ Node (spec ข้อ 9 เสนอให้ proxy เสิร์ฟ static) เหตุผล: header แคชของ `index.html` / `sw.js` ถูกทดสอบในชุด test เดียวกับเกม และ VPS ที่มีเว็บเซิร์ฟเวอร์อยู่แล้วเพิ่มกฎ proxy ข้อเดียวก็ใช้ได้
- **ปักพร้อมกัน: ปักแล้วย้ายได้จนกว่าคนสุดท้ายจะปัก** (ปุ่ม B "ย้าย" ตามแผ่น Table ของ concept art) เพิ่ม action `unplace` ใน core
- **รหัสห้อง** 4 ตัวจาก `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (ไม่มี I O 0 1) · **token** 32 ไบต์สุ่ม เซิร์ฟเวอร์เก็บเฉพาะ SHA-256
- **จอของผู้ใบ้ออนไลน์** (ยังไม่มีใน concept art): เลือก 1 ใน 3 สีแล้วกดยืนยัน จากนั้นพิมพ์คำใบ้โดยเห็นเป้าหมายและหมากที่ปักแล้ว
- **หลังหยุดรอ (ผู้เล่นเหลือน้อยกว่า 3) หรือเซิร์ฟเวอร์รีสตาร์ต** คนที่เกมรออยู่ได้เวลาเต็มใหม่
- ผู้เล่นที่ถูกเตะเข้าห้องเดิมใหม่ได้ (ไม่มีบัญชีดำ)

## Global Constraints

ทุกข้อของแผนที่ 1 ยังใช้ (palette 4 เฉด + GLINT, ฟอนต์, ตัวหนังสือ ≥ 12px, เป้าแตะ ≥ 44px, ไม่มี emoji, แตะเพื่อเล็งแล้วกดยืนยัน, จอวาดจาก `View` เท่านั้น) และเพิ่ม:

- โปรโตคอลรุ่น `PROTOCOL = 1` client ส่งในข้อความแรก รุ่นไม่ตรง → `error outdated` แล้วปิด
- ที่อยู่ WebSocket = `ws` ในโฟลเดอร์เดียวกับหน้าเว็บ (`new URL('ws', document.baseURI)`) service worker ไม่แตะคำขอนี้อยู่แล้ว
- ข้อความเป็น JSON ข้อความละไม่เกิน 4096 ไบต์ (`maxPayload`)
- ตัวตนมาจากการเชื่อมต่อเท่านั้น: เซิร์ฟเวอร์เติม `playerId` / `by` เอง ไม่รับจากสาย (ยกเว้นเป้าของ `kick`) · action ที่ไม่รับจากสายเลย: `join` (มาทาง hello เท่านั้น), `connect`, `disconnect`, `away`, `timeout`, `undo`
- ก่อนเฉลย ข้อความที่ส่งให้คนที่ไม่ใช่ผู้ใบ้ต้องไม่มี `target`, `options` และไม่มี `seed` ในทุกกรณี
- หลุด 30 วินาที → `away` · ไม่มี socket ในห้อง 30 นาที → ห้องหมดอายุ · เซิร์ฟเวอร์ ping ทุก 25 วินาที ไม่ตอบหนึ่งรอบ = ตัดการเชื่อมต่อ
- ลิมิตเริ่มต้น (แก้ได้ด้วย env): ห้องทั้งหมด 200 · ต่อ IP: 20 socket, สร้างห้อง 6 ครั้ง / 10 นาที, เรียกห้องที่ไม่มี 30 ครั้ง / 10 นาที · ต่อ socket: 60 ข้อความ / 10 วินาที, ผิด 3 ครั้งถูกปิด · ผู้ชม 24 คนต่อห้อง
- snapshot: ไฟล์ละห้อง `<DATA_DIR>/rooms/<CODE>.json` เขียนแบบ tmp + rename สิทธิ์ 0600 หน่วง 200 ms ลบเมื่อห้องหมดอายุ
- ออนไลน์คำใบ้ต้องไม่ว่าง (core บังคับอยู่แล้ว) · เล่นเครื่องเดียวต้องทำงานเหมือนเดิมทุกอย่าง รวมถึงออฟไลน์
- log ของเซิร์ฟเวอร์ไม่มีชื่อผู้เล่น คำใบ้ token หรือ IP

## Review Focus

กรณีที่ spec ไม่ได้พูดถึงตรง ๆ แต่คนเล่นจริงจะเจอ แต่ละข้อมี test อยู่ใน task ที่เป็นเจ้าของโค้ด

1. มือถือดับจอหรือสลับเครือข่ายกลางตา (socket ตายเงียบ ไม่มี close) → เซิร์ฟเวอร์รู้จาก ping, ที่นั่งยังอยู่, เครื่องนั้นต่อใหม่เองแล้วกลับมาเห็นจอเดิม และห้องไม่ค้างรอคนนั้นตลอดไป — Task 4 (socket ที่ไม่ตอบ ping), Task 5 (ต่อใหม่ + `resume`)
2. เซิร์ฟเวอร์รีสตาร์ตกลางรอบ (อัปเดตหรือ crash) → ห้องกลับมาจาก snapshot, ทุกคนกลับที่นั่งเดิมเอง, เป้าหมายยังเป็นช่องเดิม, ไฟล์ snapshot ที่เสียถูกข้ามและเซิร์ฟเวอร์ยังเปิดได้ — Task 3
3. ที่นั่งเดียวเปิดสองแท็บ และข้อความที่ไม่ควรมา: สั่งแทนคนอื่น, ปักผิดตา, JSON ขยะ, ข้อความใหญ่เกิน, ยิงรัว → ไม่ล้ม ไม่เปลี่ยน state, socket ที่ทำผิดซ้ำถูกปิด — Task 2, Task 3, Task 4
4. เป้าหมายรั่ว: ผู้ทายหรือผู้ชมต้องไม่รู้เป้าหมายจากข้อความใดเลยก่อนเฉลย ทุก phase ทั้งปักทีละคนและพร้อมกัน — Task 2 (เล่นสุ่มหลายร้อยเกมแล้วตรวจทุกข้อความ), Task 8 (ตรวจ frame จริงในเบราว์เซอร์)
5. คนเข้าออกระหว่างทาง: ชื่อหรือหมากซ้ำตอนเข้า, เจ้าของห้องออก, ถูกเตะกลางรอบ, เหลือน้อยกว่า 3 คนแล้วกลับมา, คนสุดท้ายออก, ผู้ชมขอที่นั่งในเกมถัดไป, client รุ่นเก่าหลังอัปเดต — Task 2, Task 3, Task 5, Task 8

## โครงไฟล์ (ที่เพิ่มหรือแก้)

```
packages/core/src/wire.ts        ข้อความระหว่าง client กับเซิร์ฟเวอร์ห้อง + ตัวตรวจ
packages/core/src/load.ts        readGameState: สร้าง state ใหม่ทีละ field จากข้อมูลที่ไว้ใจไม่ได้
packages/server/
  package.json  tsconfig.json
  src/ids.ts         รหัสห้อง token
  src/room.ts        หนึ่งห้อง: ที่นั่ง ผู้ชม ตัวจับเวลา ส่ง view เฉพาะคน
  src/limits.ts      ตัวนับแบบหน้าต่างเวลา
  src/hub.ts         ทะเบียนห้อง ลิมิตต่อ IP หมดอายุ snapshot
  src/snapshots.ts   อ่านเขียนไฟล์ห้อง
  src/static.ts      แผนที่ไฟล์ของ build + header
  src/server.ts      HTTP + WebSocket
  src/main.ts        อ่าน env เริ่มและปิดโปรเซส
  test/*.test.ts
packages/client/src/net/seat.ts        สิ่งที่เครื่องนี้จำ: ตัวละครล่าสุด token ของแต่ละห้อง
packages/client/src/net/link.ts        การเชื่อมต่อหนึ่งห้อง + ต่อใหม่
packages/client/src/net/RoomScreen.tsx เลือกจอของห้องตามสถานะ
packages/client/src/screens/{LinkHome,JoinForm,Lobby,CallerDesk}.tsx
packages/client/src/ui/Qr.tsx
e2e/link.spec.ts  e2e/link-shots.spec.ts  e2e/helpers.ts
deploy/{Dockerfile,compose.yaml,Caddyfile,.env.example,README.md}   .dockerignore
```

---

### Task 1: core: รันบน Node ได้ตรง ๆ, โปรโตคอล, `unplace`, ตัวอ่าน state

**Files:**
- Modify: `packages/core/src/*.ts` และ `packages/core/test/*.ts` (import สัมพัทธ์ทุกบรรทัดลงท้าย `.ts`), `packages/core/tsconfig.json` (`allowImportingTsExtensions`, `verbatimModuleSyntax`, `erasableSyntaxOnly`), `src/types.ts`, `src/reduce.ts`, `src/index.ts`, `packages/client/src/local/store.ts` (`loadGame` เรียก `readGameState`)
- Create: `packages/core/src/wire.ts`, `packages/core/src/load.ts`
- Test: `packages/core/test/{node,wire,together,load}.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts: เพิ่มใน Action
| { type: 'unplace'; playerId: string }      // ปักพร้อมกันเท่านั้น: เอาหมากของตัวเองในช่วงนี้คืนมาเพื่อปักใหม่

// wire.ts
export const PROTOCOL = 1;
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const MAX_MESSAGE_BYTES = 4096;
export function readRoomCode(raw: unknown): string | null;       // ตัดช่องว่างและขีด เป็นตัวใหญ่ ต้องครบ 4 ตัวในชุดอักษร
export interface Me { name: string; shape?: Shape; art?: string | null }
export type Hello =
  | ({ t: 'create'; v: number } & Me)
  | ({ t: 'join'; v: number; room: string } & Me)
  | { t: 'resume'; v: number; room: string; token: string }
  | { t: 'watch'; v: number; room: string };
export type WireAction =
  | { type: 'pickShape'; shape: Shape } | { type: 'setArt'; art: string | null }
  | { type: 'setSettings'; settings: Partial<Settings> } | { type: 'start' }
  | { type: 'pickTarget'; index: number } | { type: 'submitClue'; text: string }
  | { type: 'placePeg'; cell: number } | { type: 'unplace' }
  | { type: 'next' } | { type: 'skip' } | { type: 'endGame' } | { type: 'again' }
  | { type: 'kick'; playerId: string } | { type: 'leave' };
export type ClientMessage = Hello | { t: 'act'; id: number; a: WireAction } | { t: 'ping' };
export type ServerFault = 'bad-message' | 'outdated' | 'no-room' | 'bad-token' | 'busy' | 'slow-down' | 'full';
export type Closed = 'kicked' | 'left' | 'replaced' | 'expired' | 'outdated' | 'strikes' | 'restart';
export type ServerMessage =
  | { t: 'joined'; room: string; you: string; token: string }
  | { t: 'watching'; room: string }
  | { t: 'view'; view: View; left: number | null }               // left = มิลลิวินาทีที่เหลือของการรอปัจจุบัน
  | { t: 'error'; code: ErrorCode | ServerFault; id?: number }   // id = คำสั่งที่ถูกปฏิเสธ
  | { t: 'closed'; why: Closed }
  | { t: 'pong' };
export function readClientMessage(raw: unknown): ClientMessage | null;   // ตรวจชนิดทุก field ที่รู้จัก ทิ้ง field เกิน
export function readServerMessage(raw: unknown): ServerMessage | null;   // ตรวจ `t` และ field ที่จอใช้
export function toAction(a: WireAction, playerId: string): Action;

// load.ts
/** สร้าง state ใหม่ทีละ field จากข้อมูลที่ไว้ใจไม่ได้ (localStorage, ไฟล์ snapshot) หรือ null เมื่อเล่นต่อจากมันไม่ได้ */
export function readGameState(raw: unknown, mode: Mode): GameState | null;
```

- `unplace`: ใช้ได้เมื่อ `settings.place === 'together'` และอยู่ช่วงปัก และผู้เล่นอยู่ใน `round.done` พร้อมหมากของช่วงนี้ → เอาหมากนั้นออกและเอาชื่อออกจาก `done` · ผิดเงื่อนไข: ไม่ใช่ช่วงปักหรือไม่ได้ปักพร้อมกัน `bad-phase`, ไม่รู้จัก `unknown-player`, ผู้ใบ้ `not-guesser`, ยังไม่ได้ปัก `nothing-to-undo`
- `readClientMessage`: `name` เป็น string ยาวไม่เกิน 64, `art` เป็น string ยาวไม่เกิน 64 หรือ null, `shape` อยู่ใน `SHAPES`, `token` เป็น string 20 ถึง 64 ตัว, `room` ผ่าน `readRoomCode`, `id` เป็นจำนวนเต็ม ≥ 0, `cell` / `index` เป็นจำนวนเต็ม, `settings` เป็น object (ค่าข้างในให้ `normalizeSettings` จัดการ)
- `readGameState`: ย้ายตรรกะของ `parseGame` / `parseRound` จาก `packages/client/src/local/store.ts` มาไว้ที่นี่ให้รับทั้งสองโหมด: `online` ยอมให้ phase เป็น `lobby` ผู้เล่น 0 ถึง 8 คน เก็บ `connected` / `away` ตามที่บันทึก และ `hostId` เป็น null ได้เมื่อไม่มีผู้เล่น · `loadGame` ของ client = `readGameState(raw, 'local')` แล้วคงข้อบังคับของเครื่องเดียวไว้ (ไม่รับ phase `lobby`, ผู้เล่นอย่างน้อย 3, ทุกคน `connected: true, away: false`)

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
// node.test.ts: เซิร์ฟเวอร์รัน core ด้วย node ตรง ๆ ไม่มีตัว build
test('the rules run under plain node', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import { createGame, apply, viewFor } from '@pocket-palette/core'; const s = createGame({ mode: 'online', seed: 1 }); const r = apply(s, { type: 'join', playerId: 'a', name: 'MALI' }); console.log(JSON.stringify(viewFor(r.state, 'a').players.map((p) => p.name)));"],
    { encoding: 'utf8' });
  expect(out.trim()).toBe('["MALI"]');
});

// wire.test.ts
test('room codes', () => {
  expect(readRoomCode(' k7q2 ')).toBe('K7Q2'); expect(readRoomCode('k7-q2')).toBe('K7Q2');
  for (const bad of ['K7Q', 'K7Q22', 'K7Q0', 'K7QI', '', null, 4242]) expect(readRoomCode(bad)).toBeNull();
});
test('only well-formed messages get through', () => {
  expect(readClientMessage({ t: 'act', id: 3, a: { type: 'placePeg', cell: 30, playerId: 'someone-else' } })).toEqual({ t: 'act', id: 3, a: { type: 'placePeg', cell: 30 } });
  expect(readClientMessage({ t: 'join', v: 1, room: 'k7q2', name: 'TON', shape: 'cube', art: null })).toEqual({ t: 'join', v: 1, room: 'K7Q2', name: 'TON', shape: 'cube', art: null });
  for (const bad of [null, 'x', [], {}, { t: 'act' }, { t: 'act', id: -1, a: { type: 'start' } }, { t: 'act', id: 1, a: { type: 'placePeg', cell: '30' } },
    { t: 'join', v: 1, room: 'K7Q2' }, { t: 'join', v: 1, room: 'K7Q2', name: 'x'.repeat(65) }, { t: 'resume', v: 1, room: 'K7Q2', token: 'short' }, { t: 'nope' }])
    expect(readClientMessage(bad)).toBeNull();
  for (const type of ['join', 'connect', 'disconnect', 'away', 'timeout', 'undo'])
    expect(readClientMessage({ t: 'act', id: 1, a: { type, playerId: 'p1', key: 'k', name: 'N' } })).toBeNull();
});
test('the connection decides who is acting', () => {
  expect(toAction({ type: 'placePeg', cell: 5 }, 's2')).toEqual({ type: 'placePeg', playerId: 's2', cell: 5 });
  expect(toAction({ type: 'start' }, 's1')).toEqual({ type: 'start', by: 's1' });
  expect(toAction({ type: 'kick', playerId: 's3' }, 's1')).toEqual({ type: 'kick', by: 's1', playerId: 's3' });
  expect(toAction({ type: 'leave' }, 's2')).toEqual({ type: 'leave', playerId: 's2' });
});

// together.test.ts  (ห้องออนไลน์ 4 คน place: 'together', ผู้ใบ้ s1, อยู่ที่ place1)
test('a peg placed in secret can be taken back until the last one lands', () => {
  let s = play(online4('together'), place('s2', 5));
  expect(viewFor(s, 's3').round!.pegs).toEqual([]);                       // คนอื่นไม่เห็น
  s = play(s, { type: 'unplace', playerId: 's2' });
  expect(s.round!.pegs).toEqual([]); expect(s.round!.done).toEqual([]); expect(s.phase).toBe('place1');
  s = play(s, place('s2', 9), place('s3', 9), place('s4', 1));           // คนสุดท้ายปัก = จบช่วง
  expect(s.phase).toBe('clue2');
  expect(apply(s, { type: 'unplace', playerId: 's2' })).toEqual({ ok: false, error: 'bad-phase' });
});
test('unplace is refused where it does not belong', () => {
  expect(apply(online4('turns'), { type: 'unplace', playerId: 's2' })).toEqual({ ok: false, error: 'bad-phase' });
  const s = online4('together');
  expect(apply(s, { type: 'unplace', playerId: 's2' })).toEqual({ ok: false, error: 'nothing-to-undo' });
  expect(apply(s, { type: 'unplace', playerId: 's1' })).toEqual({ ok: false, error: 'not-guesser' });
  expect(apply(s, { type: 'unplace', playerId: 'zz' })).toEqual({ ok: false, error: 'unknown-player' });
});
test('taking back the second peg leaves the first one standing', () => { /* ถึง place2 แล้ว unplace: หมาก n=1 ของ s2 ยังอยู่ */ });

// load.test.ts
test('a room saved mid-round comes back exactly, secret and all', () => {
  const s = play(online4('turns'), place('s2', 5));
  expect(readGameState(JSON.parse(JSON.stringify(s)), 'online')).toEqual(s);
});
test('an online lobby with nobody in it is a valid state', () => {
  const s = createGame({ mode: 'online', seed: 9 });
  expect(readGameState(JSON.parse(JSON.stringify(s)), 'online')).toEqual(s);
});
test('damaged saves are refused, never repaired into something else', () => {
  const s = JSON.parse(JSON.stringify(play(online4('turns'), place('s2', 5))));
  for (const broken of [null, 'x', { ...s, v: 2 }, { ...s, mode: 'local' }, { ...s, players: 'no' }, { ...s, phase: 'nope' },
    { ...s, round: { ...s.round, target: 9999 } }, { ...s, round: { ...s.round, callerId: 'ghost' } }, { ...s, seed: -1 }])
    expect(readGameState(broken, 'online')).toBeNull();
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/core` → FAIL (`ERR_MODULE_NOT_FOUND` ใน node.test, ไม่มี `wire` / `load` / `unplace`)
- [ ] **Step 3: แก้ import ของ core เป็น `.ts`, เขียน `wire.ts`, `load.ts`, `unplace`, ให้ `loadGame` ของ client เรียก `readGameState`**
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run && npm run typecheck` → PASS ทั้งหมด (test เดิมของ `store.test.ts` ต้องผ่านโดยไม่แก้)
- [ ] **Step 5: Commit** — `git commit -m "feat(core): wire protocol, unplace, state reader; runs under plain node"`

---

### Task 2: server: หนึ่งห้อง (ตรรกะล้วน นาฬิกาปลอม)

**Files:**
- Create: `packages/server/package.json` (`@pocket-palette/server`, dependencies: `ws`, `@pocket-palette/core`; devDependencies: `@types/ws`), `packages/server/tsconfig.json`, `src/ids.ts`, `src/room.ts`, `test/helpers.ts`
- Modify: root `package.json` (`typecheck` รวม `packages/server`)
- Test: `packages/server/test/{ids,room,leak}.test.ts`

**Interfaces:**
- Consumes: core (`apply`, `viewFor`, `waiting`, `createGame`, `readGameState`, `toAction`, ชนิดใน `wire.ts`)
- Produces:

```ts
// ids.ts
export function roomCode(bytes?: (n: number) => Uint8Array): string;   // 4 ตัวจาก ROOM_ALPHABET (32 ตัว = 5 บิตพอดี ไม่เอนเอียง)
export function newToken(): string;                                    // 32 ไบต์สุ่ม base64url
export function tokenHash(token: string): string;                      // sha256 hex

// room.ts
export interface Clock { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void }
export interface Peer { send(m: ServerMessage): void; close(why: Closed): void }
export interface RoomConfig { graceMs: number; maxWatchers: number }   // 30_000, 24
export interface SavedRoom { v: 1; code: string; state: GameState; seats: Record<string, string>; nextSeat: number }   // seats: playerId → tokenHash
export class Room {
  constructor(o: { code: string; seed: number; clock: Clock; config: RoomConfig; onChange: () => void; saved?: SavedRoom });
  readonly code: string;
  create(peer: Peer, me: Me): boolean;          // ที่นั่งแรก = เจ้าของห้อง
  join(peer: Peer, me: Me): boolean;
  resume(peer: Peer, token: string): boolean;   // socket เก่าของที่นั่งเดียวกันถูกปิดด้วย 'replaced'
  watch(peer: Peer): boolean;
  act(peer: Peer, id: number, a: WireAction): void;
  drop(peer: Peer): void;                       // socket ปิด
  readonly peers: number;                       // socket ที่ต่ออยู่ ทั้งที่นั่งและผู้ชม
  readonly seats: number;
  toJSON(): SavedRoom;
  dispose(why: Closed): void;                   // ปิดทุก socket ล้างทุก timer
}
```

- id ที่นั่งเป็น `s1`, `s2`, … จาก `nextSeat` ไม่ใช้ซ้ำในห้องเดียวกัน
- ทุก action ที่ผ่าน: state ใหม่ → `onChange()` → ส่ง `view` ให้ทุก peer ตามตัวตนของ peer นั้น · action ที่ไม่ผ่าน: `error` พร้อม `id` ให้ผู้ส่งคนเดียว
- ตัวจับเวลาการรอ: หลัง state เปลี่ยน อ่าน `waiting(state)` ถ้า `key` ต่างจากตัวที่วิ่งอยู่ให้ล้างแล้วตั้งใหม่ `seconds × 1000` (ถ้า `seconds` ไม่ null) ครบเวลา → `{ type: 'timeout', key }` · `left` ใน `view` = เวลาที่เหลือของตัวนั้น หรือ null
- socket สุดท้ายของที่นั่งหลุด → `disconnect` + ตั้ง `graceMs` → `away` · `resume` → `connect` และล้างตัวนั้น
- `leave` / `kick` → ลบที่นั่งและ token, peer นั้นได้ `closed` (`left` / `kicked`) แล้วถูกปิด
- สร้างจาก `saved`: ทุกที่นั่งยังไม่มี socket จึง `disconnect` ทุกคนและตั้งตัวนับ `graceMs` ให้ทุกคน
- ผู้ชมส่ง `act` → `error unknown-player` · ผู้ชมส่ง `join` ได้ (ขอที่นั่ง: สำเร็จเฉพาะตอน phase `lobby`)

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (`helpers.ts`: `fakeClock()` ที่มี `advance(ms)`, `peer()` ที่เก็บ `sent` และ `closed`, `seated(n, settings?)` สร้างห้อง n คนและเริ่มเกม)

```ts
test('each person gets their own view: only the caller holds the target', () => {
  const { room, peers } = seated(4); room.act(peers[0], 1, { type: 'pickTarget', index: 0 });
  expect(lastView(peers[0]).round!.target).not.toBeNull();
  for (const p of peers.slice(1)) { expect(lastView(p).round!.target).toBeNull(); expect(lastView(p).round!.options).toBeNull(); }
  expect(JSON.stringify(peers.flatMap((p) => p.sent))).not.toContain('"seed"');
});
test('a refused action goes back to its sender with its id and changes nothing', () => {
  const { room, peers } = seated(4); const before = peers[2].sent.length;
  room.act(peers[1], 7, { type: 'placePeg', cell: 3 });
  expect(peers[1].sent.at(-1)).toEqual({ t: 'error', code: 'bad-phase', id: 7 }); expect(peers[2].sent.length).toBe(before);
});
test('the server keeps the time', () => {
  const { room, peers, clock } = seated(4, { timer: 30 });
  expect(lastMessage(peers[1]).left).toBe(30_000);                     // ผู้ใบ้มี 30 วินาทีเลือกเป้า
  clock.advance(29_999); expect(lastView(peers[1]).phase).toBe('pick');
  clock.advance(1); expect(lastView(peers[1]).phase).toBe('clue1');    // หมดเวลา: ระบบเลือกให้
  clock.advance(60_000); expect(lastView(peers[1]).phase).toBe('reveal'); expect(lastView(peers[1]).round!.void).toBe(true);
});
test('a timer that has been overtaken never hits the next turn', () => {
  const { room, peers, clock } = atPlace1(4, { timer: 30 });           // ตา s2
  clock.advance(29_000); room.act(peers[1], 1, { type: 'placePeg', cell: 5 });   // ตา s3 เริ่มนับใหม่
  clock.advance(2_000); expect(lastView(peers[0]).round!.turnId).toBe('s3');
  expect(lastMessage(peers[0]).left).toBe(28_000);
});
test('losing the connection: thirty seconds of grace, then the game moves on without them', () => {
  const { room, peers, clock } = atPlace1(4, { timer: 0 });            // ตา s2 ไม่จับเวลา
  room.drop(peers[1]); expect(player(peers[0], 's2')).toMatchObject({ connected: false, away: false });
  clock.advance(30_000); expect(player(peers[0], 's2').away).toBe(true); expect(lastView(peers[0]).round!.turnId).toBe('s3');
});
test('coming back in time keeps the turn; the old socket of a seat is replaced by the new one', () => {
  const { room, peers, tokens, clock } = atPlace1(4, { timer: 0 });
  room.drop(peers[1]); clock.advance(10_000);
  const again = peer(); expect(room.resume(again, tokens[1])).toBe(true);
  clock.advance(60_000); expect(player(peers[0], 's2')).toMatchObject({ connected: true, away: false });
  const second = peer(); room.resume(second, tokens[1]); expect(again.closed).toBe('replaced');
  expect(room.resume(peer(), 'x'.repeat(43))).toBe(false);             // token ผิด: error bad-token
});
test('the host hands over when away, and takes nothing back by returning', () => { /* s1 หลุด 30 วิ → hostId = s2 */ });
test('fewer than three connected pauses the game and stops its clock', () => {
  const { room, peers, tokens, clock } = atPlace1(3, { timer: 30 });
  room.drop(peers[2]); expect(lastView(peers[0]).paused).toBe(true); expect(lastMessage(peers[0]).left).toBeNull();
  clock.advance(600_000); expect(lastView(peers[0]).phase).toBe('place1');       // ไม่มีอะไรหมดเวลาระหว่างหยุด
  room.resume(peer(), tokens[2]); expect(lastView(peers[0]).paused).toBe(false); expect(lastMessage(peers[0]).left).toBe(30_000);
});
test('joining a game in progress is refused; watching it shows no secret; a watcher cannot act', () => {
  const { room } = atPlace1(4); const late = peer();
  expect(room.join(late, { name: 'LATE' })).toBe(false); expect(late.sent.at(-1)).toEqual({ t: 'error', code: 'in-game' });
  expect(room.watch(late)).toBe(true); expect(lastView(late).you).toBeNull(); expect(lastView(late).round!.target).toBeNull();
  room.act(late, 1, { type: 'placePeg', cell: 1 }); expect(late.sent.at(-1)).toEqual({ t: 'error', code: 'unknown-player', id: 1 });
});
test('a kicked player is closed out and their token is dead', () => { /* kick โดยคนที่ไม่ใช่เจ้าของห้อง = not-host; โดยเจ้าของห้อง: closed 'kicked', resume ด้วย token เดิม = false, หมากของคนนั้นหายจาก view */ });
test('a watcher takes a seat once the game is back in the lobby', () => { /* จบเกม → again → ผู้ชม join สำเร็จ ได้ joined + token */ });
test('a saved room comes back with every seat waiting for its player', () => {
  const { room, tokens, clock } = atPlace1(4, { timer: 30 }); const target = room.toJSON().state.round!.target;
  const back = new Room({ code: room.code, seed: 0, clock, config, onChange() {}, saved: JSON.parse(JSON.stringify(room.toJSON())) });
  expect(back.toJSON().state.players.every((p) => !p.connected)).toBe(true);
  const p = peer(); expect(back.resume(p, tokens[0])).toBe(true); expect(lastView(p).round!.target).toBe(target);
});

// leak.test.ts: Review Focus 4 และ 3
test('no message ever tells a guesser or a watcher the target before the reveal', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const game = randomGame(seed);     // 3 ถึง 8 ที่นั่ง + ผู้ชม 2, place สุ่ม turns / together, เดินด้วย action สุ่มทั้งที่ถูกและผิด, หลุดและกลับ, เวลาเดินสุ่ม จนจบเกมหรือครบ 400 ก้าว
    for (const { to, message, state } of game.log) {
      if (message.t !== 'view' || !message.view.round) continue;
      const open = state.phase === 'reveal' || state.phase === 'gameover';
      if (!open && to !== state.round?.callerId) { expect(message.view.round.target).toBeNull(); expect(message.view.round.options).toBeNull(); }
      expect(JSON.stringify(message)).not.toContain('"seed"');
    }
  }
});
test('nothing a peer sends can throw', () => { /* ทุก WireAction × ทุก phase × ผู้เล่น ผู้ใบ้ เจ้าของห้อง ผู้ชม: act ไม่ throw */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm install` (เพิ่ม workspace) แล้ว `npx vitest run packages/server` → FAIL
- [ ] **Step 3: เขียน `ids.ts` และ `room.ts`**
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/server && npm run typecheck` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(server): a room with seats, watchers, timers and per-person views"`

---

### Task 3: server: ทะเบียนห้อง ลิมิต และ snapshot

**Files:**
- Create: `packages/server/src/limits.ts`, `src/hub.ts`, `src/snapshots.ts`
- Test: `packages/server/test/{limits,hub,snapshots}.test.ts`

**Interfaces:**
- Consumes: Task 2 (`Room`, `Clock`, `Peer`, `SavedRoom`, `roomCode`), core (`readClientMessage`, `readRoomCode`, `readGameState`, `PROTOCOL`)
- Produces:

```ts
// limits.ts
export interface Limits { rooms: number; socketsPerIp: number; creates: number; misses: number; messages: number; strikes: number; watchers: number }
export const DEFAULT_LIMITS: Limits = { rooms: 200, socketsPerIp: 20, creates: 6, misses: 30, messages: 60, strikes: 3, watchers: 24 };
export const CREATE_WINDOW_MS = 600_000, MISS_WINDOW_MS = 600_000, MESSAGE_WINDOW_MS = 10_000;
export class Counter { constructor(max: number, windowMs: number, clock: Clock); hit(key: string): boolean; sweep(): void }   // false = เกินแล้ว

// snapshots.ts
export interface SnapshotStore { save(room: SavedRoom): Promise<void>; remove(code: string): Promise<void>; loadAll(): Promise<SavedRoom[]> }
export function fileStore(dir: string): SnapshotStore;            // <dir>/<CODE>.json, tmp + rename, mode 0o600
export function readSavedRoom(raw: unknown): SavedRoom | null;

// hub.ts
export interface HubConfig { graceMs: number; expireMs: number; saveDelayMs: number }   // 30_000, 1_800_000, 200
export class Hub {
  constructor(o: { clock: Clock; limits: Limits; config: HubConfig; store: SnapshotStore | null; bytes?: (n: number) => Uint8Array; log?: (line: string) => void });
  restore(): Promise<number>;                        // จำนวนห้องที่โหลดได้
  connect(ip: string, peer: Peer): Session | null;   // null = IP นี้มี socket เต็มแล้ว
  flush(): Promise<void>;                            // เขียน snapshot ที่ค้างให้หมด
  shutdown(why: Closed): Promise<void>;              // flush แล้วปิดทุก socket
  readonly rooms: number;
}
export interface Session { receive(raw: string): void; end(): void }
```

- `Session.receive`: ไม่ใช่ JSON หรือไม่ผ่าน `readClientMessage` → `error bad-message` + หนึ่ง strike · เกิน `messages` ต่อ 10 วินาที → `error slow-down` + หนึ่ง strike · ครบ `strikes` → `closed strikes` แล้วปิด · ข้อความแรกที่ไม่ใช่ `ping` ต้องเป็น Hello ที่ `v === PROTOCOL` ไม่งั้น `error outdated` + `closed outdated`
- `create`: เกิน `creates` ต่อ IP หรือห้องเต็ม `rooms` → `error busy` · รหัสชนกับห้องที่มีอยู่ให้สุ่มใหม่
- `join` / `resume` / `watch` ห้องที่ไม่มี → `error no-room` และนับ miss ของ IP นั้น เกิน `misses` → `error busy` จนพ้นหน้าต่างเวลา
- socket ที่อยู่ในห้องแล้วส่ง Hello ซ้ำ: รับเฉพาะ `join` ห้องเดิมจากผู้ชม นอกนั้น `bad-message`
- ทุก 60 วินาที: ห้องที่ `peers === 0` ครบ `expireMs` → `dispose('expired')` และลบ snapshot
- `onChange` ของห้อง → ตั้งเขียน snapshot หลัง `saveDelayMs` (หลายครั้งในช่วงนั้นเขียนครั้งเดียว) · เขียนพลาดไม่ทำให้ห้องล้ม (log หนึ่งบรรทัด)
- `restore`: ไฟล์ที่อ่านไม่ได้ ไม่ใช่ JSON หรือไม่ผ่าน `readSavedRoom` ถูกข้ามพร้อม log ชื่อไฟล์ เซิร์ฟเวอร์เปิดต่อได้

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
test('a counter lets `max` through per window and forgets old hits', () => { /* 3 ต่อ 1000ms: true true true false, เดินเวลา 1000 → true */ });
test('the first message must say hello in the current protocol', () => {
  const { hub } = newHub(); const p = peer(); const s = hub.connect('1.1.1.1', p)!;
  s.receive(JSON.stringify({ t: 'act', id: 1, a: { type: 'start' } })); expect(p.sent.at(-1)).toEqual({ t: 'error', code: 'bad-message' });
  const old = peer(); hub.connect('1.1.1.1', old)!.receive(JSON.stringify({ t: 'create', v: 0, name: 'A' }));
  expect(old.sent).toEqual([{ t: 'error', code: 'outdated' }]); expect(old.closed).toBe('outdated');
});
test('creating, joining by code in any letter case, and an unknown code', () => {
  const { hub } = newHub(); const a = open(hub, { t: 'create', v: 1, name: 'MALI' }); const code = joined(a).room;
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  const b = open(hub, { t: 'join', v: 1, room: code.toLowerCase(), name: 'TON' }); expect(joined(b).you).toBe('s2');
  const c = open(hub, { t: 'join', v: 1, room: other(code), name: 'FAH' }); expect(c.sent).toEqual([{ t: 'error', code: 'no-room' }]);
});
test('junk, floods and oversteps close the socket after three strikes and leave the room untouched', () => {
  /* '{"t":', '[]', 'x'.repeat(5000) → bad-message ×3 → closed 'strikes'; 61 ping ใน 10 วิ → slow-down; ห้องยังเล่นต่อได้ */ });
test('one address cannot open rooms without end, nor scan for codes', () => {
  /* create ครั้งที่ 7 ใน 10 นาที = busy; เดินเวลา 10 นาที = ได้อีก · เรียกห้องที่ไม่มีครั้งที่ 31 = busy แม้รหัสถูก · IP อื่นไม่โดน */ });
test('a room nobody is connected to is gone after thirty minutes, with its file', () => { /* drop ทุกคน, เดิน 29:59 ยังอยู่, +1 นาที rooms === 0, store.remove ถูกเรียก */ });
test('rooms survive a restart: same seats, same secret, players resume with their tokens', async () => {
  const dir = await tmpDir(); const one = newHub({ store: fileStore(dir) }); /* สร้างห้อง 3 คน เริ่มเกม เลือกเป้า */ await one.hub.flush();
  const two = newHub({ store: fileStore(dir) }); expect(await two.hub.restore()).toBe(1);
  const p = open(two.hub, { t: 'resume', v: 1, room: code, token: tokens[0] }); expect(lastView(p).round!.target).toBe(target);
});
test('a damaged snapshot file is skipped and the others still load', async () => {
  /* เขียน AAAA.json = '{"v":1,' และ BBBB.json = '{"v":9}' ข้างไฟล์ดี → restore() === 1 และ log มีชื่อไฟล์เสียทั้งสอง */ });
test('snapshot files are private and written whole', async () => { /* mode & 0o777 === 0o600, ไม่มีไฟล์ .tmp ค้าง, save 50 ครั้งติดกันแล้วไฟล์ยัง parse ได้ */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียน `limits.ts`, `snapshots.ts`, `hub.ts`**
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/server && npm run typecheck` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(server): room registry, limits, expiry and snapshots"`

---

### Task 4: server: HTTP + WebSocket, ไฟล์ static, จุดเริ่มโปรเซส

**Files:**
- Create: `packages/server/src/static.ts`, `src/server.ts`, `src/main.ts`
- Modify: root `package.json` (scripts `server`, `start`), `playwright.config.ts` (webServer = เซิร์ฟเวอร์เกมที่เสิร์ฟ build), `packages/client/vite.config.ts` (dev proxy `/ws` → `ws://localhost:8080`), `README.md`
- Test: `packages/server/test/{static,server}.test.ts`

**Interfaces:**
- Consumes: Task 3 (`Hub`, `fileStore`, `DEFAULT_LIMITS`)
- Produces:

```ts
// static.ts
export interface Asset { body: Buffer; type: string; cache: string }
export function loadAssets(dir: string): Promise<Map<string, Asset>>;   // key = path ที่ขึ้นต้นด้วย '/', '/' ชี้ไป index.html
export const SECURITY_HEADERS: Record<string, string>;
// server.ts
export interface ServerOptions { port: number; host: string; staticDir: string | null; dataDir: string | null; trustProxy: boolean; limits: Limits; config: HubConfig; pingMs: number; log?: (line: string) => void }
export function startServer(o: ServerOptions): Promise<{ port: number; hub: Hub; close(): Promise<void> }>;
// main.ts: env PORT (8080), HOST (0.0.0.0), STATIC_DIR, DATA_DIR, TRUST_PROXY (0/1), PP_LIMITS ('default' | 'off'), PP_GRACE_MS, PP_EXPIRE_MS
```

- static: อ่านรายชื่อไฟล์ของโฟลเดอร์ครั้งเดียวตอนเริ่ม คำขอค้นจากแผนที่เท่านั้น (ไม่ต่อ path จากคำขอกับดิสก์) · GET / HEAD เท่านั้น อย่างอื่น 405 · ไม่พบ 404
- `Cache-Control`: `index.html`, `sw.js`, `manifest.webmanifest` → `no-cache` · `assets/*` → `public, max-age=31536000, immutable` · ที่เหลือ → `public, max-age=3600`
- `SECURITY_HEADERS`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws: wss:; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- `/healthz` → 200 `ok`
- WebSocket รับเฉพาะ path `/ws`: `maxPayload` 4096 · ถ้ามี header `Origin` host ของมันต้องตรงกับ `Host` (หรือ `X-Forwarded-Host` เมื่อ `trustProxy`) ไม่งั้น 403 · IP = ตัวขวาสุดของ `X-Forwarded-For` เมื่อ `trustProxy` ไม่งั้นที่อยู่ของ socket · `hub.connect` คืน null → 429
- ping ทุก `pingMs` (25_000): socket ที่ยังไม่ตอบ pong ของรอบก่อนถูก `terminate()` → `session.end()`
- `SIGTERM` / `SIGINT`: หยุดรับใหม่ → `hub.shutdown('restart')` (flush snapshot, ปิด socket ด้วยรหัส 1012) → ออก
- `PP_LIMITS=off` ยกเลิกลิมิตต่อ IP (ใช้ตอนทดสอบที่ทุก client มาจาก 127.0.0.1) ลิมิตขนาดข้อความและ strike ยังอยู่

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (เซิร์ฟเวอร์จริงบนพอร์ต 0, client เป็น `ws` และ `fetch`)

```ts
test('serves the built game with the right cache rules, and nothing outside it', async () => {
  const s = await started({ staticDir: fixtureDist() });               // index.html, sw.js, assets/app-1.js, icons/icon-192.png
  expect((await get(s, '/')).headers.get('cache-control')).toBe('no-cache');
  expect((await get(s, '/sw.js')).headers.get('cache-control')).toBe('no-cache');
  expect((await get(s, '/assets/app-1.js')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  expect((await get(s, '/')).headers.get('content-security-policy')).toContain("script-src 'self'");
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/assets/../../package.json', '/nope']) expect((await get(s, path)).status).toBe(404);
  expect((await fetch(url(s, '/'), { method: 'POST' })).status).toBe(405); expect(await (await get(s, '/healthz')).text()).toBe('ok');
});
test('three sockets play to the first peg', async () => { /* create, join ×2, start, pickTarget, submitClue, placePeg: ทุกคนได้ view ที่มีหมาก 1 ตัว และมีแต่ผู้ใบ้ที่เห็น target */ });
test('a message over 4 KB closes that socket only', async () => { /* ส่ง 5000 ไบต์ → close code 1009; ห้องยังตอบคนอื่น */ });
test('a page from another site may not open a socket', async () => { /* Origin: https://evil.example → 403; Origin ตรงกับ Host → ต่อได้; ไม่มี Origin → ต่อได้ */ });
test('a socket that stops answering pings is dropped and its seat waits for the player', async () => {
  /* pingMs 50: client ที่ปิดการตอบ pong อัตโนมัติ (autoPong: false) → ภายใน 150ms คนอื่นเห็น connected:false; resume ด้วย token จาก socket ใหม่ได้ที่นั่งเดิม */ });
test('shutting down saves every room and tells the sockets to come back', async () => { /* close(): client ได้ close code 1012; start ใหม่บน dataDir เดิม → resume ได้ */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียน `static.ts`, `server.ts`, `main.ts`; ตั้ง `playwright.config.ts` ให้ webServer เป็น `npm run build -w @pocket-palette/client && node packages/server/src/main.ts` ด้วย env `PORT=4173 STATIC_DIR=packages/client/dist PP_LIMITS=off` (ไม่มี `DATA_DIR`: ไม่เขียน snapshot ระหว่าง e2e)**
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run && npx playwright test && npm run typecheck` → PASS (ชุด e2e เดิมทั้ง 190 ข้อต้องผ่านบนเซิร์ฟเวอร์ใหม่ รวมถึง offline และ installability ภายใต้ CSP)
- [ ] **Step 5: Commit** — `git commit -m "feat(server): http and websocket front, static files, graceful shutdown"`

---

### Task 5: client: การเชื่อมต่อห้อง

**Files:**
- Create: `packages/client/src/net/seat.ts`, `src/net/link.ts`
- Test: `packages/client/test/{seat,link}.test.ts`

**Interfaces:**
- Consumes: core `wire.ts`, `prefs.ts` (`readJSON`, `writeJSON`)
- Produces:

```ts
// seat.ts
export interface MyLook { name: string; shape: Shape; art: string | null }
export const ME_KEY = 'pp.me.v1', SEATS_KEY = 'pp.seats.v1';
export const me: Signal<MyLook>;                              // เริ่มต้น { name: '', shape: 'orb', art: null }; ข้อมูลเสีย = ค่าเริ่มต้น
export function setMe(patch: Partial<MyLook>): void;
export function seatFor(room: string): { token: string; you: string } | null;
export function keepSeat(room: string, seat: { token: string; you: string }): void;   // เก็บเวลาไว้ด้วย; รายการเก่ากว่า 24 ชม. ถูกทิ้ง; เก็บไม่เกิน 8 ห้อง
export function dropSeat(room: string): void;
export function lastRoom(): string | null;                    // ห้องล่าสุดที่ยังมีที่นั่ง และใช้ภายใน 30 นาที

// link.ts
export type LinkPhase = 'off' | 'connecting' | 'on' | 'retrying' | 'ended';
export interface LinkState {
  phase: LinkPhase; room: string | null; you: string | null; watching: boolean;
  view: View | null; deadline: number | null;                 // Date.now() ที่การรอปัจจุบันจะหมด
  fault: ErrorCode | ServerFault | null;                      // error ล่าสุดที่ไม่ได้ผูกกับคำสั่ง (เช่น name-taken ตอนเข้า)
  refusal: { id: number; code: ErrorCode | ServerFault } | null;
  ended: Closed | 'no-room' | 'unreachable' | null;
}
export const link: ReadonlySignal<LinkState>;
export type How = { create: Me } | { join: string; me: Me } | { resume: string } | { watch: string };
export function openRoom(how: How): void;
export function sit(me: Me): void;                            // ผู้ชมขอที่นั่ง
export function act(a: WireAction): number;                   // คืน id ของคำสั่ง
export function closeRoom(): void;                            // ออกจากจอห้อง: ปิด socket ที่นั่งยังอยู่
export interface SocketLike { send(data: string): void; close(): void; onopen: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: (() => void) | null }
export function configureLink(o: { socket: (url: string) => SocketLike; url: string; now?: () => number; setTimeout?: typeof setTimeout; clearTimeout?: typeof clearTimeout; reload?: () => void }): void;   // สำหรับ test
```

- ได้ `joined` → `keepSeat` · ได้ `view` → `deadline = now() + left` (หรือ null)
- socket ปิดโดยไม่มี `closed` มาก่อน: ถ้ามีที่นั่งหรือกำลังดูอยู่ → `retrying` แล้วต่อใหม่หลัง 500, 1000, 2000, 4000, 8000 ms (ค้างที่ 8000) ด้วย `resume` (มีที่นั่ง) หรือ `watch` (ผู้ชม) · `create` / `join` ที่ยังไม่ได้ `joined` ไม่ลองใหม่เอง → `ended: 'unreachable'`
- `closed` จากเซิร์ฟเวอร์ → `ended` ตามเหตุ ไม่ต่อใหม่ ยกเว้น `restart` ที่ต่อใหม่เหมือน socket หลุด · `kicked` / `left` → `dropSeat`
- `error no-room` → `ended: 'no-room'` + `dropSeat` · `error bad-token` → `dropSeat` แล้วกลับเป็น `off` (จอจะขึ้นฟอร์มเข้าห้อง)
- ระหว่าง `on`: ส่ง `ping` ทุก 20 วินาที ไม่มีข้อความใดกลับมาใน 10 วินาที → ปิด socket เองแล้วเข้า `retrying` · หน้ากลับมา visible หรือ event `online` → ping ทันทีโดยรอ 3 วินาที (ถ้ากำลัง `retrying` ให้ลองต่อทันที)
- `error outdated`: ถ้า session นี้ยังไม่เคยลอง (ธงใน `sessionStorage`) → ขอ service worker อัปเดต รอ `controllerchange` ไม่เกิน 5 วินาที แล้ว `reload()` · ลองแล้วยังไม่ตรง → `ended: 'outdated'`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (socket ปลอม + นาฬิกาปลอมผ่าน `configureLink`)

```ts
test('joining keeps the seat token for this room', () => { /* openRoom({ join }) → socket ส่ง hello v:1 พร้อม me → เซิร์ฟเวอร์ตอบ joined → seatFor('K7Q2') = { token, you } และ link.you */ });
test('a dropped connection comes back to the same seat, waiting longer each time', () => {
  /* on → socket.onclose() → phase 'retrying'; +500ms มี socket ใหม่ส่ง { t: 'resume', token }; ปิดอีก → ครั้งถัดไปที่ +1000, +2000, +4000, +8000, +8000 */ });
test('silence is treated as a dead line', () => { /* 20s → ส่ง ping; ไม่มีอะไรกลับ 10s → socket.close ถูกเรียก และ phase 'retrying' */ });
test('kicked, replaced and expired end the link for good; a server restart does not', () => { /* closed 'kicked' → ended 'kicked', seat ถูกทิ้ง, ไม่มี socket ใหม่แม้เดินเวลา; closed 'restart' → retrying */ });
test('a room that is gone, and a token that no longer fits', () => { /* resume → error no-room → ended 'no-room' + dropSeat · resume → error bad-token → phase 'off', seatFor null */ });
test('the countdown is on this device clock', () => { /* now = 1000; view left 30000 → deadline 31000; view left null → null */ });
test('a refused action is reported with its id', () => { /* id = act(...) → error { id } → link.refusal = { id, code } · error ที่ไม่มี id → link.fault */ });
test('an out-of-date page updates itself once, then says so', () => { /* error outdated → reload ถูกเรียก 1 ครั้ง; ครั้งที่สองใน session เดียวกัน → ended 'outdated' ไม่ reload */ });
test('a create that never got an answer is not sent twice', () => { /* create → onclose ก่อน joined → ended 'unreachable', ไม่มี socket ใหม่ */ });
test('stored seats: damaged data, old entries and the limit of eight', () => { /* SEATS_KEY = 'x' → seatFor null ไม่ throw; รายการอายุ 25 ชม. หาย; ห้องที่ 9 ดันห้องเก่าสุดออก; lastRoom คืนเฉพาะที่ใช้ภายใน 30 นาที */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียน `seat.ts` และ `link.ts`** (ที่อยู่จริง: `new URL('ws', document.baseURI)` เปลี่ยน `http` → `ws`)
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/client && npm run typecheck` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(client): room link with seat tokens and automatic reconnect"`

---

### Task 6: client: เข้าห้อง, Lobby, ตัวละครและกติกาใน Lobby

**Files:**
- Create: `packages/client/src/screens/{LinkHome,JoinForm,Lobby}.tsx`, `src/net/RoomScreen.tsx`, `src/ui/Qr.tsx`
- Modify: `src/app.tsx` (route `/link`, `/link/peg`, `/r/<CODE>`, `/r/<CODE>/peg`, `/r/<CODE>/rules`), `src/screens/Home.tsx`, `src/screens/Rules.tsx` (prop `readOnly`), `src/i18n.ts`, `src/styles/screens.css`, `packages/client/package.json` (`qrcode-generator`)
- Test: `e2e/link.spec.ts`, `e2e/helpers.ts`

**Interfaces:**
- Consumes: Task 5 (`link`, `openRoom`, `sit`, `act`, `closeRoom`, `me`, `setMe`, `seatFor`, `lastRoom`), `Character`, `Rules`, core (`artProblem`, `readRoomCode`, `checkName`)
- Produces: `RoomScreen({ code, sub }: { code: string; sub: 'peg' | 'rules' | null })` · `Qr({ text, label }: { text: string; label: string })` วาด SVG สี INK บนพื้น GLASS มีขอบว่าง 4 โมดูล · `e2e/helpers.ts`: `host(browser, name)`, `guest(browser, code, name)`, `watcher(browser, code)` คืน `Page`

- Home: LINK PLAY กดได้ → `/link` · ลำดับเมนูตาม concept 01: (CONTINUE ถ้ามีเกมค้าง) · (REJOIN `<CODE>` ถ้า `lastRoom()` ไม่ null) · LINK PLAY · PASS & PLAY · HOW TO PLAY · OPTIONS · จอมือถือ (กว้างไม่เกิน 719px) มีแถว "มีรหัสห้องแล้ว" ช่องกรอก 4 ตัว + JOIN ใต้ LINK PLAY ตาม concept 05
- LinkHome (`/link`): ชื่อ (จำไว้ใน `me`) · หมากของฉัน แตะเพื่อออกแบบ (`/link/peg` → `Character` ที่บันทึกลง `me`) · CREATE ROOM · ช่องรหัส 4 ตัว + JOIN + WATCH · ชื่อว่างกด CREATE / JOIN ไม่ได้และบอกเหตุผล
- `/r/<CODE>`: รหัสไม่ผ่าน `readRoomCode` → กลับ `/link` · มี `seatFor(code)` → `openRoom({ resume })` ทันที · ไม่มี → JoinForm (ชื่อ, หมาก, JOIN ROOM, WATCH ONLY) · error ตอนเข้า (`name-taken`, `name-invalid`, `room-full`, `in-game`) ขึ้นใต้ฟอร์ม โดย `in-game` เสนอ "ดูอย่างเดียว"
- Lobby ตาม `PhoneLobby.dc.html`: LINK OK · ROOM CODE ตัวใหญ่ · QR ของลิงก์ห้อง · COPY LINK (ขึ้น "คัดลอกแล้ว"; เบราว์เซอร์ที่ไม่ยอมให้คัดลอกแสดงลิงก์ในช่องให้เลือกเอง) · PLAYERS n / 8 พร้อม 8 ช่องที่นั่ง (หมาก ชื่อ และป้าย HOST / YOU / OFFLINE) · "แตะหมากของคุณเพื่อเปลี่ยน" → `/r/<CODE>/peg` · RULES สรุป `GOAL 30 · 5/3/1 · CART M` + ปุ่ม แก้กติกา (เจ้าของห้อง) หรือ ดูกติกา (คนอื่น `readOnly`) → `/r/<CODE>/rules` · START GAME เฉพาะเจ้าของห้อง กดได้เมื่อมีอย่างน้อย 3 คนที่เชื่อมต่อ พร้อมบรรทัดบอกเหตุผล · เจ้าของห้องแตะที่นั่งคนอื่นแล้วเตะได้ (ยืนยันสองจังหวะ) · LEAVE
- ตัวละครใน Lobby: `Character` รับ `lockedShapes` = หมากสำเร็จที่คนอื่นถืออยู่ และ `problem` = `artProblem` เทียบกับผู้เล่นใน view · บันทึก → `pickShape` (ถ้าเปลี่ยนแบบสำเร็จ) และ / หรือ `setArt` แล้ว `setMe` · เซิร์ฟเวอร์ปฏิเสธ (คนอื่นเลือกตัดหน้า) → กลับ Lobby พร้อมข้อความ
- ผู้ชมใน Lobby เห็นทุกอย่างยกเว้นปุ่มของผู้เล่น และมีปุ่ม "ขอที่นั่ง" (เปิด JoinForm → `sit`)
- `link.ended`: จอแจ้งเหตุ (ถูกเชิญออก, ห้องหมดอายุ, ไม่พบห้อง, เปิดที่นั่งนี้จากแท็บอื่น, ต่อเซิร์ฟเวอร์ไม่ได้) + ปุ่มกลับ · `retrying`: แถบ "กำลังต่อใหม่" ทับบนจอเดิม

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (`e2e/link.spec.ts`, แต่ละข้อสร้างห้องของตัวเอง)

```ts
test('create a room, friends join by code and by link, and the lobby shows everyone', async ({ browser }) => {
  const a = await host(browser, 'MALI'); const code = await a.getByTestId('room-code').innerText(); expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  const b = await guest(browser, code, 'TON');                          // พิมพ์รหัสที่ /link
  const c = await (await browser.newContext()).newPage(); await c.goto(`/#/r/${code.toLowerCase()}`);   // เปิดลิงก์ตรง
  await c.getByLabel(/ชื่อ/).fill('FAH'); await c.getByRole('button', { name: /JOIN ROOM/ }).click();
  for (const page of [a, b, c]) await expect(page.getByTestId('seat-name')).toHaveText(['MALI', 'TON', 'FAH']);
  await expect(b.getByRole('button', { name: /START GAME/ })).toHaveCount(0);            // ไม่ใช่เจ้าของห้อง
  await expect(a.getByRole('button', { name: /START GAME/ })).toBeEnabled();
});
test('the QR code holds the room link', async ({ browser }) => { /* วาด SVG ของ QR ลง canvas ในหน้า แล้วถอดรหัสด้วย `jsqr` (devDependency ตัวถอดรหัสคนละตัวกับตัวสร้าง) → ข้อความ = <origin>/#/r/<CODE> */ });
test('a taken name is refused with a reason, and a second TON cannot sit', async ({ browser }) => { /* error ใต้ฟอร์ม, ที่นั่งยังมี 2 */ });
test('a character drawn in the lobby shows on every device, and a taken head cannot be chosen', async ({ browser }) => {
  /* b เปิด /peg วาด 8 จุดแล้ว SAVE → a เห็น [data-shape] ของที่นั่ง 2 เปลี่ยน path; หมากสำเร็จของ a ถูกล็อกในจอของ b */ });
test('only the host changes the rules; everyone sees the change', async ({ browser }) => { /* a ตั้ง GOAL 40, STACK ห้ามซ้ำ → สรุปใน Lobby ของ b เป็น GOAL 40; b เปิดกติกาได้แต่ปุ่มกดไม่ได้ */ });
test('reloading keeps the seat; the host can remove a player; the removed player is told', async ({ browser }) => {
  /* b reload → ยังเป็น TON ที่นั่งเดิม ไม่มีฟอร์มเข้าห้อง; a เตะ c → c เห็นจอ "ถูกเชิญออก"; ที่นั่งเหลือ 2 */ });
test('a room that does not exist says so', async ({ page }) => { /* /#/r/ZZZZ → JOIN → "ไม่พบห้อง" + ปุ่มกลับ */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx playwright test e2e/link.spec.ts --project=desktop` → FAIL
- [ ] **Step 3: เขียนจอและ route**
- [ ] **Step 4: รันให้ผ่าน** — `npx playwright test e2e/link.spec.ts` (ทุกขนาดจอ) + `npx vitest run && npm run typecheck` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(client): link play entry, join form and lobby with characters and rules"`

---

### Task 7: client: เล่นหนึ่งเกมออนไลน์

**Files:**
- Create: `packages/client/src/screens/CallerDesk.tsx`
- Modify: `src/net/RoomScreen.tsx`, `src/screens/Play.tsx`, `src/screens/Reveal.tsx`, `src/screens/GameOver.tsx`, `src/i18n.ts`, `src/styles/screens.css`
- Test: `e2e/link.spec.ts` (เพิ่ม)

**Interfaces:**
- Consumes: Task 5, Task 6, จอของแผนที่ 1
- Produces (prop ที่เพิ่ม ทุกตัวไม่บังคับ จอเครื่องเดียวไม่ส่ง และทำงานเหมือนเดิม):

```ts
// Play
refusal?: ErrorCode | ServerFault | null;        // คำปฏิเสธที่มาทีหลังจากเซิร์ฟเวอร์ แสดงในแถบเดียวกับคำปฏิเสธทันที
onMove?: () => void;                             // ปักพร้อมกัน: เอาหมากคืนเพื่อปักใหม่ (ปุ่ม B "ย้าย")
host?: { onSkip: () => void; onKick: (playerId: string) => void; onEnd: () => void };
watching?: boolean;
// Reveal / GameOver
waitingFor?: string;                             // ชื่อเจ้าของห้อง เมื่อเครื่องนี้กดไปต่อไม่ได้
// CallerDesk
export function CallerDesk(p: { view: View; deadline: number | null; onPick: (index: number) => void; onClue: (text: string) => void; refusal: ErrorCode | ServerFault | null; onLeave: () => void }): JSX.Element
```

- RoomScreen เลือกจอ: `lobby` → Lobby · ผู้ใบ้ที่ `pick` / `clue1` / `clue2` → CallerDesk · คนอื่นในช่วงนั้นและทุกคนในช่วงปัก → Play (`seat = link.you`) · `reveal` → Reveal (`canNext` เฉพาะเจ้าของห้อง) · `gameover` → GameOver (`onAgain` เฉพาะเจ้าของห้อง → `again` กลับ Lobby) · `view.paused` → แผ่นทับ "รอผู้เล่นกลับมา ต้องมีอย่างน้อย 3 คน" + END GAME ของเจ้าของห้อง
- CallerDesk `pick`: สามช่องสีใหญ่พร้อมเลข 1 ถึง 3 และพิกัด แตะเพื่อเลือก แล้วกดยืนยัน · `clue1` / `clue2`: สีเป้าหมาย + พิกัด + ภาพใกล้ 7 × 7 (`TargetWindow`) ที่มีหมากที่ปักแล้ว, คำใบ้ก่อนหน้า, ช่องพิมพ์ (ข้อ 1 หนึ่งคำ ข้อ 2 ไม่เกินสองคำ ตรวจด้วย `checkClue(text, n, true)` ก่อนส่ง), บรรทัดเตือน "ห้ามใช้ชื่อสี ห้ามบอกพิกัด", นับถอยหลังจาก `deadline`
- Play ออนไลน์: ช่วง `pick` / `clue` แสดงกระดานและแถบ "[ชื่อ] กำลังเลือกสี" / "กำลังคิดคำใบ้ที่ N" พร้อมนับถอยหลัง ไม่มีปุ่มปัก · ผู้ใบ้ช่วงปักเห็นกรอบเป้าหมายบนกระดานของตัวเอง · ปักพร้อมกัน: ปักแล้วขึ้น "ปักแล้ว รอ [ชื่อที่เหลือ]" และปุ่ม B "ย้าย" (`unplace`) · ผู้ชม: ป้าย WATCHING ไม่มีแถบปัก · จอกว้าง (≥ 900px) มีรายชื่อผู้เล่นพร้อมแต้มและสถานะ (ผู้ใบ้ / กำลังปัก / ปักแล้ว / OFFLINE) ตามแผ่น Table · ไม่มีนับถอยหลังที่ยิง action เอง (`onTimeUp` ไม่ส่ง: เซิร์ฟเวอร์คุมเวลา)
- เมนูในเกม: ทุกคนมี LEAVE (ยืนยันสองจังหวะ) · เจ้าของห้องมี SKIP, เตะผู้เล่น, END GAME
- เสียง: เมื่อ phase เปลี่ยนเป็น `reveal` / `gameover` ขณะหน้าเปิดอยู่ เล่น `reveal` / `win` (ไม่เล่นตอนโหลดหน้าเข้ามาเจอ phase นั้น)

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (เพิ่มใน `e2e/link.spec.ts`; `startedRoom(browser, n, settings?)` คืน pages ตามที่นั่ง)

```ts
test('a whole round on three devices: only the caller ever sees the target', async ({ browser }) => {
  const [a, b, c] = await startedRoom(browser, 3, { timer: 0 }); const frames = spy(b);       // เก็บทุก frame ที่ b ได้รับ
  await expect(b.getByTestId('turn')).toContainText('MALI');                                // b และ c รอผู้ใบ้
  await a.getByRole('button', { name: /เลือกสีหมายเลข 2/ }).click(); await a.getByRole('button', { name: /ยืนยัน/ }).click();
  await a.getByLabel(/คำใบ้ที่ 1/).fill('ทะเล'); await a.getByRole('button', { name: /ส่งคำใบ้/ }).click();
  await expect(b.getByTestId('clue-1')).toHaveText('ทะเล');
  await placeAt(b, 'C11'); await expect(c.getByRole('button', { name: 'C11', exact: true })).toHaveAttribute('data-pegs', '1');
  await placeAt(c, 'C11');                                                                   // ซ้ำช่องได้
  await a.getByLabel(/คำใบ้ที่ 2/).fill('น้ำตื้น ใส'); await a.getByRole('button', { name: /ส่งคำใบ้/ }).click();
  await placeAt(b, 'D12'); await placeAt(c, 'B10');
  for (const page of [a, b, c]) await expect(page.getByRole('heading', { name: 'REVEAL' })).toBeVisible();
  expect(targetsBeforeReveal(frames)).toEqual([]);                                           // ไม่มี frame ไหนของ b ที่มี target หรือ options ก่อนเฉลย
  await expect(b.getByRole('button', { name: 'ไปต่อ' })).toHaveCount(0);                      // เจ้าของห้องเท่านั้น
  await a.getByRole('button', { name: 'ไปต่อ' }).click(); await expect(b.getByTestId('turn')).toContainText('TON');   // ผู้ใบ้คนถัดไป
});
test('a clue that breaks the rule cannot be sent', async ({ browser }) => { /* ข้อ 1 พิมพ์สองคำ → ปุ่มส่งกดไม่ได้ + ข้อความ; ว่าง → กดไม่ได้ */ });
test('placing together: pegs stay hidden, a placed peg can be moved, the last peg opens them', async ({ browser }) => {
  /* place: 'together' 4 คน: b ปัก → c ไม่เห็นหมาก b แต่เห็นว่า b ปักแล้ว; b กด B ย้าย แล้วปักช่องใหม่; คนสุดท้ายปัก → ทุกคนเห็นครบ */ });
test('with stacking forbidden a taken cell is refused on the spot', async ({ browser }) => { /* stack: 'forbid': c เล็งช่องของ b → ปุ่มปักบอกว่าช่องนี้มีหมากแล้ว และกดแล้วได้ข้อความปฏิเสธ หมากไม่เพิ่ม */ });
test('a watcher sees the table but can place nothing, and may sit in the next game', async ({ browser }) => {
  /* WATCH ONLY กลางเกม: เห็นคำใบ้และหมาก ไม่มีปุ่ม A, frame ไม่มี target; จบเกม → เจ้าของห้อง PLAY AGAIN → ผู้ชมกด ขอที่นั่ง แล้วอยู่ใน Lobby */ });
test('closing the tab mid-turn and coming back lands on the same turn', async ({ browser }) => { /* b ปิดหน้า เปิดลิงก์ใหม่ใน context เดิม → เป็นตาของ b เหมือนเดิม ปักต่อได้ */ });
test('when a third player leaves the game waits, and goes on when someone returns', async ({ browser }) => { /* c ปิดหน้า → a เห็นแผ่น "รอผู้เล่นกลับมา"; c กลับ → แผ่นหาย */ });
test('the host can skip the player being waited for, remove a player, and end the game', async ({ browser }) => { /* SKIP ข้ามตา b; เตะ c กลางรอบ (4 คน) → หมาก c หาย; END GAME → ทุกเครื่องขึ้นจอจบเกม */ });
test('the game goes on when the host leaves: the next seat becomes host', async ({ browser }) => { /* a กด LEAVE ที่ reveal → b มีปุ่มไปต่อ */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียน CallerDesk, ต่อ RoomScreen, เพิ่ม prop ของ Play / Reveal / GameOver**
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run && npx playwright test && npm run typecheck` → PASS (รวมชุดเครื่องเดียวเดิมทั้งหมด)
- [ ] **Step 5: Commit** — `git commit -m "feat(client): online rounds with caller desk, hidden placing, watchers and host controls"`

---

### Task 8: ภาพทุกจอออนไลน์ทุกขนาด และเก็บงาน

**Files:**
- Create: `e2e/link-shots.spec.ts`
- Modify: ไฟล์สไตล์และจอที่พบปัญหา, `e2e/shots.spec.ts` (Home ใหม่)

- [ ] **Step 1: ถ่ายภาพและวัด** — ทุกขนาดจอทั้งห้า: link, join form, lobby 8 คน (ชื่อยาว 8 ตัวทั้งไทยและอังกฤษ มีคนหลุดหนึ่งคน), ตัวละครใน lobby, กติกาแบบอ่านอย่างเดียว, caller desk (เลือก และ พิมพ์คำใบ้ที่ 2 โดยมีหมาก 7 ตัว), play ของผู้ทาย 8 คน (ทีละคน และ พร้อมกันหลังปัก), play ของผู้ชม, แผ่นหยุดรอ, แถบกำลังต่อใหม่, เมนูของเจ้าของห้อง, reveal และ gameover ของคนที่ไม่ใช่เจ้าของห้อง, จอแจ้งว่าถูกเชิญออก · ทุกภาพผ่าน `expectSoundLayout` (จอของเกม `fits: true`; ฟอร์มและ lobby เลื่อนลงได้บน `phone-land`, lobby เลื่อนลงได้บน `phone`)
- [ ] **Step 2: เปิดดูทุกภาพ ไล่ตามรายการของ Task 11 แผนที่ 1** (ข้อความไม่ล้น, ปุ่ม ≥ 44px, สีใน palette, กระดานเลือกแนวถูก, ตัวช่วยเมื่อช่อง < 40px)
- [ ] **Step 3: แก้สิ่งที่พบ ถ่ายซ้ำจนผ่าน**
- [ ] **Step 4: รันทั้งชุด** — `npx vitest run && npx playwright test && npm run typecheck && npm run build` → PASS
- [ ] **Step 5: Commit** — `git commit -m "fix(client): online screens across phone, tablet and desktop"`

---

### Task 9: ชุด deploy บน VPS

**Files:**
- Create: `deploy/Dockerfile`, `deploy/compose.yaml`, `deploy/Caddyfile`, `deploy/.env.example`, `deploy/README.md`, `.dockerignore`
- Modify: `README.md` (วิธีรันเซิร์ฟเวอร์ในเครื่อง, ลิงก์ไปคู่มือ deploy), `docs/2026-12-05-pocket-palette-design.md` (ข้อ 9: Node เสิร์ฟ static, ข้อ 12: สิ่งที่ตัดสินใจในแผนนี้)
- Test: `deploy/check.sh` (รันในเครื่องที่มี Docker)

**Interfaces:**
- Produces: image ที่รัน `node packages/server/src/main.ts` ด้วยผู้ใช้ที่ไม่ใช่ root, `PORT=8080`, `STATIC_DIR=/app/packages/client/dist`, `DATA_DIR=/data`, `TRUST_PROXY=1`, `HEALTHCHECK` ที่ `/healthz` · compose: บริการ `game` (volume `game-data:/data`, ไม่เปิดพอร์ตออกนอก) และ `caddy` (80, 443, volume `caddy-data`) · Caddyfile: `{$DOMAIN} { encode zstd gzip; reverse_proxy game:8080 }` · `.env.example`: `DOMAIN=play.example.com`

- Dockerfile สองขั้น: ขั้น build (`npm ci`, `npm run build`) และขั้นรัน (`node:26-alpine`, `npm ci --omit=dev --workspace @pocket-palette/server --include-workspace-root=false` ให้เหลือแต่ `ws`, คัดลอก `packages/core`, `packages/server/src`, `packages/client/dist`)
- คู่มือ `deploy/README.md` (ไทย เขียนให้เจ้าของ VPS ที่ใช้ terminal ได้): สิ่งที่ต้องมี (โดเมนชี้มาที่ VPS, พอร์ต 80 / 443 เปิด, Docker + Compose) · ขั้นตอนครั้งแรก · อัปเดตรุ่นใหม่ (ห้องที่เล่นอยู่กลับมาเองหลังรีสตาร์ต) · กรณี VPS มีเว็บเซิร์ฟเวอร์อยู่แล้ว (รันเฉพาะ `game` ผูก `127.0.0.1:8080` + ตัวอย่างกฎ proxy ของ nginx และ Caddy รวม header สำหรับ WebSocket) · วางไว้ใต้โฟลเดอร์ย่อยของโดเมน · ดู log, สำรองและล้างข้อมูลห้อง · ตัวเลือก env ทั้งหมด · ปัญหาที่เจอบ่อย (ใบรับรองไม่ออก, WebSocket ต่อไม่ติด, หน้าเก่าค้าง)

- [ ] **Step 1: เขียน `deploy/check.sh` ที่ยังไม่ผ่าน** — build image, `docker compose -f deploy/compose.yaml -f <override พอร์ต 8443 และ DOMAIN=localhost>` up, รอ healthy แล้วตรวจ: `curl -k https://localhost:8443/healthz` = `ok` · `/` มี `cache-control: no-cache` และ CSP · client `ws` (ไม่ตรวจใบรับรอง) สร้างห้องผ่าน `wss://localhost:8443/ws` ได้ `joined` · `docker compose restart game` แล้ว `resume` ด้วย token เดิมได้ที่นั่งเดิม · โปรเซสใน container ไม่ใช่ root · ลบทุกอย่างที่สร้าง (`down -v`, ลบ image) เมื่อจบ
- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `sh deploy/check.sh` → FAIL (ยังไม่มี Dockerfile)
- [ ] **Step 3: เขียน Dockerfile, compose, Caddyfile, คู่มือ**
- [ ] **Step 4: รันให้ผ่าน** — `sh deploy/check.sh` → ทุกข้อ `ok` · แล้ว `npx vitest run && npx playwright test && npm run typecheck` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(deploy): docker image, compose with caddy, and the deployment guide"`

---
