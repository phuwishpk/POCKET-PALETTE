# Pocket Palette — Implementation Plan 1: แกนกติกา + เล่นเครื่องเดียว (Pass & Play)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เกม "ใบ้คำ ทายสี" ที่เล่นจบเกมได้จริงบนเครื่องเดียว (iPad / คอม / มือถือ) ในเบราว์เซอร์ ติดตั้งเป็น PWA และเล่นออฟไลน์ได้ พร้อมแกนกติกาที่ครอบคลุมโหมดออนไลน์ไว้แล้ว

**Architecture:** npm workspaces สองแพ็กเกจ `@pocket-palette/core` เป็นกติกาล้วน (state + action → state, และ `viewFor` ที่ตัดความลับออก) ไม่แตะ DOM/เครือข่าย `@pocket-palette/client` เป็น Preact วาดทุกจอจาก `View` เท่านั้น โหมดเครื่องเดียวรัน `core` ในเบราว์เซอร์และเก็บเกมไว้ใน localStorage แผนชุดที่ 2 จะเอา `core` ชุดเดียวกันไปรันในเซิร์ฟเวอร์ห้อง

**Tech Stack:** Node 26 · npm workspaces · TypeScript 7 · Vite 8 · Preact 11 + @preact/signals 2 · Vitest 5 · Playwright 1.65 (ใช้ Chrome ที่ติดตั้งในเครื่อง `channel: 'chrome'`) · ฟอนต์จาก @fontsource (ไม่เรียกเซิร์ฟเวอร์ภายนอกตอนเล่น)

**Spec:** `docs/2026-12-05-pocket-palette-design.md` · Concept art (ซอร์สของแต่ละจอ): `docs/concept-art/*.dc.html`

## ขอบเขต: แบ่งเป็นสองแผน

Spec ครอบสองระบบที่แยกกันได้ จึงแบ่งเป็นสองแผน แต่ละแผนได้ซอฟต์แวร์ที่ใช้งานได้เอง

1. **แผนนี้**: `core` ครบทุกกติกา (รวม action ฝั่งออนไลน์ เพราะเป็นโค้ดล้วนและทดสอบได้ทันที) + client + Pass & Play + PWA
2. **แผนชุดที่ 2** (`2026-12-05-pocket-palette-2-link-play.md` เขียนหลังแผนนี้เสร็จ): เซิร์ฟเวอร์ห้อง Node + `ws`, โปรโตคอล, จอ Lobby/Join/ผู้ใบ้ออนไลน์/ผู้ชม, ต่อใหม่, snapshot, rate limit, ชุด deploy (Docker Compose + Caddy)

**เพิ่ม 2026-12-05 (ระหว่างทำ หลัง Task 6):** เจ้าของโปรเจกต์ขอให้ผู้เล่น**ออกแบบตัวละครเองได้**ทั้งเครื่องเดียวและออนไลน์ (spec ข้อ 7.1) จึงเพิ่ม Task 12 และ 13 ไว้ท้ายแผน
**ลำดับการทำจริง:** 1 → 2 → 3 → 4 → 5 → 6 → **12** → 7 → 8 → **13** → 9 → 10 → 11 (เลข task ไม่เปลี่ยน เพื่อให้ ledger เดิมยังอ่านได้)

## Global Constraints

- เกมต้นฉบับชื่อ **Pocket Palette** ไม่ใช้ชื่อ กระดาน การ์ด หรือหน้าตาของเกมอื่น
- สี UI มี 4 เฉดเท่านั้น: INK `#16291C`, MOSS `#2F5738`, LEAF `#8FAE45`, GLASS `#CBDC7A` · GLINT `#EEF4C4` ใช้เฉพาะขอบหมากและเคอร์เซอร์บนกระดาน · สีเต็มมีเฉพาะช่องกระดาน
- ฟอนต์ Silkscreen (อังกฤษ ตัวเลข) + Chakra Petch (ไทย) · ตัวหนังสือเล็กสุด 12px · ปุ่มและเป้าแตะสูงอย่างน้อย 44px
- เส้นขอบ 4px เงาแข็ง ไม่มีมุมโค้ง ไม่มีไล่สี · การเคลื่อนไหวใช้ `steps()` · `prefers-reduced-motion`: หมากไม่ลอย ย้ายทันที · ไม่ใช้ emoji
- ผู้เล่น 3–8 คน · ชื่อยาวสุด 8 ตัวอักษร (นับเป็น grapheme) ห้ามซ้ำกัน (ไม่สนตัวพิมพ์)
- ค่าเริ่มต้น: CART M 24×12, CLUES 2, PLACE ทีละคน, STACK ซ้ำได้, TIMER 30, BULL/NEAR/FAR 5/3/1, CALLER +1, GOAL 30
- ช่วงค่า: GOAL 10–60 ทีละ 5 (ปุ่มลัด 20/30/40/50) · BULL 1–9 · NEAR 0..BULL−1 · FAR 0..NEAR · CALLER 0/1/2 · TIMER 0/30/60 · CART S 16×8 / M 24×12
- เครื่องเดียว: PLACE = ทีละคน และ STACK = ซ้ำได้ เสมอ · ปักพร้อมกัน: STACK = ซ้ำได้ เสมอ · ห้ามปักหมากตัวที่ 2 ซ้ำช่องตัวที่ 1 ของตัวเองทุกโหมด
- คำใบ้ที่ 1 ไม่เกิน 1 คำ คำใบ้ที่ 2 ไม่เกิน 2 คำ (นับตามช่องว่าง) ยาวไม่เกิน 24 ตัวอักษร · เครื่องเดียวเว้นว่างได้ (พูดออกเสียง)
- ระยะแบบ Chebyshev ไม่วนข้ามขอบ · ป้ายพิกัด = อักษรแถว A–L + เลขคอลัมน์ 1–24 และไม่เปลี่ยนเมื่อกระดานหมุนเป็นแนวตั้ง
- สีช่อง: `h = round(c/cols·360 + 20) mod 360`, `t = r/(rows−1)`, `L = 0.93 − 0.6t`, `C = 0.04 + 0.16·sin(π(0.1 + 0.8t))`, รูปแบบ `oklch(L.toFixed(3) C.toFixed(3) h)`
- ทุกอุปกรณ์ "แตะเพื่อเล็ง แล้วกดยืนยัน" · ไม่มีอะไรพึ่ง hover · กระดาน `touch-action: manipulation` · ปุ่มกดค้าง `touch-action: none` + ปิด callout ของ iOS
- ตัวช่วย (ปุ่มทิศทาง + แว่นขยาย 3×3 + A/B) แสดงก็ต่อเมื่อช่องเล็กกว่า 40px · ทุกจอที่มีกระดานมีปุ่มสลับ 3D / 2D
- ใช้ `100dvh` และ safe-area inset · หมุนจอหรือโหลดหน้าใหม่แล้วเกมไม่หาย
- จอทุกจอวาดจาก `View` (ผลของ `viewFor`) ไม่อ่าน `GameState` ตรง ๆ ยกเว้น store
- ไม่ทำ: ล็อกอิน, จับคู่คนแปลกหน้า, แชต, บอต, แอป native
- ตัวละคร = หัวหมาก 8×8 จุด เขียนเป็นข้อความ 64 ตัว (`0` ว่าง `1` หมึก `2` ไฮไลต์ เรียงทีละแถว) · หมึกอย่างน้อย 6 จุด · ห้ามเหมือนตัวละครของผู้เล่นคนอื่น · ไม่มีการเลือกสี · แก้ได้เฉพาะก่อนเริ่มเกม

## Review Focus

กรณีที่ spec ไม่ได้พูดถึงตรง ๆ แต่คนเล่นจริงจะเจอ แต่ละข้อมี test อยู่ใน task ที่เป็นเจ้าของโค้ด

1. โหลดหน้าใหม่กลางรอบ (Safari ทิ้งแท็บบน iPad ที่ส่งต่อกัน) หรือข้อมูลที่บันทึกไว้เสีย/เป็นรุ่นเก่า → กลับมา phase เดิม หมากเดิม จอไม่โชว์สีเป้าหมาย และถ้าข้อมูลเสียก็เปิดแอปได้ตามปกติ ไม่ค้างจอขาว — Task 8 (`store.test.ts`), Task 9 (e2e reload)
2. ชื่อว่าง ช่องว่างล้วน ชื่อซ้ำ ชื่อยาว ชื่อไทยที่มีสระวรรณยุกต์ → ไม่มีผู้เล่นสองคนที่แยกไม่ออก และสระไม่ถูกตัดครึ่ง — Task 2 (`checkName`), Task 8 (setup)
3. หมุนจอหรือย่อหน้าต่างตอนเล็งค้างอยู่ → กระดานสลับแนว แต่ช่องที่เล็งยังเป็นช่องเดิม (C11 ยังเป็น C11) — Task 6
4. หมาก 8 ตัวอยู่ช่องแต้มเดียวกัน (เริ่มเกมทุกคน 0 แต้ม) และผู้ทาย 7 คนปักช่องเดียวกัน → ทุกตัวยังอยู่ในบริเวณช่อง มีป้าย xN — Task 6
5. แต้มเกิน GOAL (28 + 10 เมื่อ GOAL 30) → หมากหยุดที่ช่องสุดท้าย ผู้ชนะตัดสินจากแต้มจริง — Task 2 (`leaders`), Task 6 (`trackSlot`)

## โครงไฟล์

```
package.json  tsconfig.base.json  vitest.config.ts  playwright.config.ts  .gitignore  README.md
docs/concept-art/*.dc.html                  สำเนาซอร์ส concept art (อ้างอิงค่าพิกเซล สี ระยะ)
packages/core/
  package.json  tsconfig.json
  src/types.ts      ชนิดข้อมูล state / action / error
  src/settings.ts   ค่าเริ่มต้น + normalizeSettings
  src/board.ts      ตาราง พิกัด ป้าย สี ระยะ
  src/rng.ts        สุ่มแบบกำหนด seed
  src/derive.ts     ค่าที่คำนวณจาก state: ลำดับตา, ใครถูกรอ, pause, ตรวจชื่อ/คำใบ้
  src/scoring.ts    คิดแต้ม ผู้นำ จบเกม
  src/reduce.ts     createGame + apply/reduce
  src/view.ts       viewFor
  src/index.ts
  test/helpers.ts  test/*.test.ts
packages/client/
  package.json  tsconfig.json  vite.config.ts  index.html
  public/favicon.svg  public/manifest.webmanifest  public/icons/*.png
  scripts/make-icons.mjs   สร้างไอคอน PNG แบบพิกเซล
  src/main.tsx  src/app.tsx  src/router.ts  src/prefs.ts  src/i18n.ts  src/audio.ts
  src/styles/{base,ui,board,screens}.css
  src/ui/Peg.tsx  src/ui/controls.tsx
  src/board/geometry.ts  src/board/Board.tsx  src/board/Track.tsx  src/board/Assist.tsx
  src/local/store.ts
  src/screens/{Home,HowTo,Options,PassSetup,Rules,Handoff,Play,Reveal,GameOver,DevBoard}.tsx
  test/geometry.test.ts  test/store.test.ts
e2e/pass-and-play.spec.ts  e2e/shots.spec.ts
```

---

### Task 1: โครง workspace + core: กระดาน ค่าตั้ง สุ่ม

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `vitest.config.ts`, `.gitignore`, `README.md`, `docs/concept-art/*` (คัดลอกจาก scratchpad ของ concept art)
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/{types,settings,board,rng,index}.ts`
- Test: `packages/core/test/board.test.ts`, `packages/core/test/settings.test.ts`

**Interfaces:**
- Produces (`@pocket-palette/core`, `exports: "./src/index.ts"` ไม่มีขั้น build):

```ts
// types.ts
export const SHAPES = ['orb','cube','pyra','gem','plus','crown','heart','ring'] as const;
export type Shape = (typeof SHAPES)[number];
export type Mode = 'local' | 'online';
export type Phase = 'lobby' | 'pick' | 'clue1' | 'place1' | 'clue2' | 'place2' | 'reveal' | 'gameover';
export type Cart = 'S' | 'M';
export interface Settings { cart: Cart; clues: 1 | 2; place: 'turns' | 'together'; stack: 'allow' | 'forbid';
  timer: 0 | 30 | 60; bull: number; near: number; far: number; caller: 0 | 1 | 2; goal: number }
export interface Player { id: string; name: string; shape: Shape; score: number; connected: boolean; away: boolean }
export interface Peg { playerId: string; n: 1 | 2; cell: number }
export interface Round { n: number; callerId: string; resumeId: string | null; options: number[]; target: number | null;
  clues: string[]; pegs: Peg[]; done: string[]; void: boolean; gains: Record<string, number> | null }
export interface GameState { v: 1; mode: Mode; settings: Settings; players: Player[]; hostId: string | null;
  phase: Phase; round: Round | null; winners: string[]; seed: number }
// settings.ts
export const DEFAULT_SETTINGS: Settings; export const GOAL_MIN = 10, GOAL_MAX = 60, GOAL_STEP = 5;
export const GOAL_PRESETS: readonly number[];                       // [20, 30, 40, 50]
export function normalizeSettings(patch: Partial<Settings>, base: Settings, mode: Mode): Settings;
// board.ts
export interface Grid { cols: number; rows: number }
export function gridOf(cart: Cart): Grid; export function cellCount(g: Grid): number;
export function cellOf(g: Grid, c: number, r: number): number;      // r * cols + c
export function colOf(g: Grid, cell: number): number; export function rowOf(g: Grid, cell: number): number;
export function isCell(g: Grid, x: unknown): x is number;
export function cellLabel(g: Grid, cell: number): string; export function cellColor(g: Grid, cell: number): string;
export function distance(g: Grid, a: number, b: number): number;
// rng.ts (mulberry32)
export function nextRandom(seed: number): { value: number; seed: number };
export function pickDistinct(seed: number, count: number, n: number): { values: number[]; seed: number };
```

- [ ] **Step 1: โครง repo** — แก้บรรทัดสถานะของ spec เป็น "อนุมัติแล้ว 2026-12-05", `git init -b main` (ในเครื่องเท่านั้น ไม่มี remote ไม่ push), commit เอกสารที่มีอยู่, แตก branch `build/v1`. root `package.json` (`"private": true, "type": "module", "workspaces": ["packages/*"]`, scripts `test: vitest run`, `typecheck: tsc -p packages/core --noEmit`). `vitest.config.ts` include `packages/*/test/**/*.test.ts`. `.gitignore`: `node_modules dist data test-results playwright-report e2e/shots .DS_Store .markdown-collab`. ติดตั้ง `typescript vitest` เป็น devDependencies ที่ root

- [ ] **Step 2: เขียน test ที่ยังไม่ผ่าน**

```ts
// board.test.ts
const M = gridOf('M'), S = gridOf('S');
test('grids', () => { expect(M).toEqual({ cols: 24, rows: 12 }); expect(S).toEqual({ cols: 16, rows: 8 }); expect(cellCount(M)).toBe(288); });
test('labels: row letter + column number', () => {
  expect(cellLabel(M, 0)).toBe('A1'); expect(cellLabel(M, cellOf(M, 10, 2))).toBe('C11'); expect(cellLabel(M, 287)).toBe('L24');
});
test('colours', () => {
  expect(cellColor(M, 0)).toBe('oklch(0.930 0.089 20)');
  expect(cellColor(M, cellOf(M, 13, 5))).toBe('oklch(0.657 0.199 215)');
});
test('distance is Chebyshev and never wraps', () => {
  expect(distance(M, cellOf(M, 10, 2), cellOf(M, 12, 3))).toBe(2);
  expect(distance(M, cellOf(M, 0, 5), cellOf(M, 23, 5))).toBe(23);
});
test('isCell rejects junk', () => { for (const x of [-1, 288, 1.5, '3', null, NaN]) expect(isCell(M, x)).toBe(false); expect(isCell(M, 287)).toBe(true); });
test('pickDistinct', () => { const a = pickDistinct(1, 288, 3), b = pickDistinct(1, 288, 3);
  expect(a).toEqual(b); expect(new Set(a.values).size).toBe(3); expect(a.values.every((v) => isCell(M, v))).toBe(true); expect(a.seed).not.toBe(1); });

// settings.test.ts
const D = DEFAULT_SETTINGS;
test('defaults', () => expect(D).toEqual({ cart: 'M', clues: 2, place: 'turns', stack: 'allow', timer: 30, bull: 5, near: 3, far: 1, caller: 1, goal: 30 }));
test('goal clamps to 10..60 in steps of 5', () => {
  expect([63, 7, 32, 33].map((goal) => normalizeSettings({ goal }, D, 'online').goal)).toEqual([60, 10, 30, 35]);
});
test('rings stay ordered', () => {
  expect(normalizeSettings({ bull: 3 }, D, 'online')).toMatchObject({ bull: 3, near: 2, far: 1 });
  expect(normalizeSettings({ bull: 1 }, D, 'online')).toMatchObject({ bull: 1, near: 0, far: 0 });
  expect(normalizeSettings({ bull: 12, near: 9, far: 9 }, D, 'online')).toMatchObject({ bull: 9, near: 8, far: 8 });
});
test('stack rules', () => {
  expect(normalizeSettings({ stack: 'forbid' }, D, 'online').stack).toBe('forbid');
  expect(normalizeSettings({ place: 'together', stack: 'forbid' }, D, 'online')).toMatchObject({ place: 'together', stack: 'allow' });
  expect(normalizeSettings({ place: 'together', stack: 'forbid' }, D, 'local')).toMatchObject({ place: 'turns', stack: 'allow' });
});
test('junk from the wire falls back to base', () => {
  expect(normalizeSettings({ timer: 45, cart: 'XL', clues: '2', goal: 'x' } as never, D, 'online')).toEqual(D);
});
```

- [ ] **Step 3: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/core` → FAIL (หาโมดูลไม่เจอ)
- [ ] **Step 4: เขียน `types.ts`, `settings.ts`, `board.ts`, `rng.ts`, `index.ts`** ตาม Interfaces และสูตรใน Global Constraints · `normalizeSettings` ไม่แก้ `base` และรับค่าเฉพาะที่ชนิดถูกต้อง
- [ ] **Step 5: รันให้ผ่าน** — `npx vitest run packages/core` → PASS, `npm run typecheck` → ไม่มี error
- [ ] **Step 6: Commit** — `git commit -m "feat(core): board, settings and seeded rng"`

---

### Task 2: core: เดินรอบและคิดแต้ม

**Files:**
- Modify: `packages/core/src/types.ts` (เพิ่ม `Action`, `ErrorCode`, `Result`), `packages/core/src/index.ts`
- Create: `packages/core/src/derive.ts`, `packages/core/src/scoring.ts`, `packages/core/src/reduce.ts`, `packages/core/test/helpers.ts`
- Test: `packages/core/test/flow.test.ts`, `packages/core/test/scoring.test.ts`

**Interfaces:**
- Consumes: ทุกอย่างจาก Task 1
- Produces:

```ts
// types.ts
export type Action =
  | { type: 'join'; playerId: string; name: string; shape?: Shape } | { type: 'leave'; playerId: string }
  | { type: 'kick'; by: string; playerId: string } | { type: 'pickShape'; playerId: string; shape: Shape }
  | { type: 'connect'; playerId: string } | { type: 'disconnect'; playerId: string } | { type: 'away'; playerId: string }
  | { type: 'setSettings'; by: string; settings: Partial<Settings> } | { type: 'start'; by: string }
  | { type: 'pickTarget'; playerId: string; index: number } | { type: 'submitClue'; playerId: string; text: string }
  | { type: 'placePeg'; playerId: string; cell: number } | { type: 'undo' } | { type: 'next'; by: string }
  | { type: 'timeout'; key: string } | { type: 'skip'; by: string } | { type: 'endGame'; by: string } | { type: 'again'; by: string };
export type ErrorCode = 'bad-phase' | 'paused' | 'not-host' | 'not-caller' | 'not-guesser' | 'not-your-turn' | 'unknown-player'
  | 'already-joined' | 'in-game' | 'room-full' | 'name-invalid' | 'name-taken' | 'shape-taken' | 'need-players'
  | 'bad-index' | 'bad-clue' | 'bad-cell' | 'cell-taken' | 'own-cell' | 'already-placed' | 'stale' | 'nothing-to-undo' | 'local-only';
export type Result = { ok: true; state: GameState } | { ok: false; error: ErrorCode };
// derive.ts
export const NAME_MAX = 8, CLUE_MAX = 24, MAX_PLAYERS = 8, MIN_PLAYERS = 3;
export function checkName(raw: unknown): string | null;                                  // ตัดช่องว่าง ตัดให้เหลือ 8 grapheme, null ถ้าว่าง
export function checkClue(raw: unknown, n: 1 | 2, required: boolean): string | null;     // คืนข้อความที่จัดแล้ว หรือ null ถ้าผิดกติกา
export function placingN(s: GameState): 1 | 2 | null;                                    // phase place1 → 1, place2 → 2
export function guessOrder(s: GameState): string[];                                      // ผู้ทายตามที่นั่งถัดจากผู้ใบ้ วนรอบ
export function turnOf(s: GameState): string | null;                                     // ปักทีละคน: คนแรกใน guessOrder ที่ยังไม่อยู่ใน done
// scoring.ts
export function pegPoints(st: Settings, d: number): number;
export function scoreRound(s: GameState): Record<string, number>;                        // ทุกผู้เล่นมี key, รอบโมฆะได้ 0 ทั้งหมด
export function leaders(s: GameState): string[]; export function isFinal(s: GameState): boolean;  // แต้มสูงสุด ≥ goal และมีผู้นำคนเดียว
// reduce.ts
export function createGame(o: { mode: Mode; seed: number; settings?: Partial<Settings>; players?: { name: string; shape?: Shape }[] }): GameState;
export function apply(s: GameState, a: Action): Result; export function reduce(s: GameState, a: Action): GameState;
// test/helpers.ts
export const NAMES: string[];                                                             // MALI TON FAH BOSS NAM JAY PIM KAO
export function localGame(n: number, settings?: Partial<Settings>): GameState;            // ผู้เล่น p1..pn, start แล้ว (phase 'pick', ผู้ใบ้ p1)
export function run(s: GameState, ...a: Action[]): GameState;                             // throw ถ้า action ใดไม่ ok
export function err(s: GameState, a: Action): ErrorCode | null;
export function aimAt(s: GameState, c: number, r: number): GameState;                     // บังคับ options[0] เป็นช่อง (c, r)
export function toPlace1(s: GameState, c?: number, r?: number): GameState;                // aimAt(10,5) + pickTarget 0 + submitClue 'ทะเล'
export function place(playerId: string, cell: number): Action;
```

กติกาที่ `apply` ต้องบังคับ (นอกเหนือจากที่ test ด้านล่างตรึงไว้):
- `createGame` โหมด local รับ `players` แล้วให้ id `p1..pn`, รูปหมากตามลำดับ `SHAPES`, `hostId = 'p1'`, phase `lobby` · โหมด local ไม่ตรวจสิทธิ์ host
- `start`: ต้องมีผู้เล่น ≥ 3 (ออนไลน์นับเฉพาะที่ `connected`) → ล้างแต้ม, รอบที่ 1, ผู้ใบ้ = คนแรกที่ไม่ `away`, สุ่ม `options` 3 ช่องไม่ซ้ำด้วย `pickDistinct`
- `pick → clue1 → place1 → (clue2 → place2) → reveal`: `settings.clues === 1` ข้าม `clue2/place2`
- ปักครบทุกคน: โหมด online ไป phase ถัดไปทันที · โหมด local ค้างที่ place (ให้ "ย้อน 1 คน" ได้) จนมี `next`
- `undo` (local เท่านั้น): เอาคนล่าสุดใน `done` ออก พร้อมหมากของ phase นี้
- เข้า `reveal`: `gains = scoreRound(s)` แล้วบวกเข้า `players[].score` ครั้งเดียว
- `next` ที่ reveal: `isFinal` → `gameover` (`winners = leaders`) ไม่งั้นเริ่มรอบใหม่ ผู้ใบ้ = คนถัดไปตามที่นั่งที่ไม่ `away` (เริ่มนับจาก `resumeId` ถ้ามี)
- `endGame` → `gameover` ด้วยแต้มปัจจุบัน (หมากของรอบที่ค้างไม่นับ) · `again` → `lobby`, แต้ม 0, `round = null`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
// scoring.test.ts
const g = gridOf('M');
test('points by ring', () => expect([0, 1, 2, 3, 9].map((d) => pegPoints(DEFAULT_SETTINGS, d))).toEqual([5, 3, 1, 0, 0]));
test('edge target: rings are clipped, never wrap', () => {
  let s = toPlace1(localGame(3), 0, 0);
  s = run(s, place('p2', cellOf(g, 23, 0)), place('p3', cellOf(g, 1, 1)), { type: 'next', by: 'p1' });
  s = run(s, { type: 'submitClue', playerId: 'p1', text: '' }, place('p2', cellOf(g, 0, 11)), place('p3', cellOf(g, 2, 2)), { type: 'next', by: 'p1' });
  expect(s.round!.gains).toEqual({ p1: 1, p2: 0, p3: 4 });
});
test('scores above GOAL still decide the winner', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = { ...s, players: s.players.map((p, i) => ({ ...p, score: [3, 9, 9][i] })) };
  s = run(s, place('p2', s.round!.target!), place('p3', cellOf(g, 12, 5)), { type: 'next', by: 'p1' });
  expect(s.players.map((p) => p.score)).toEqual([4, 14, 10]); expect(isFinal(s)).toBe(true); expect(leaders(s)).toEqual(['p2']);
  s = run(s, { type: 'next', by: 'p1' }); expect(s.phase).toBe('gameover'); expect(s.winners).toEqual(['p2']);
});
test('tie at the top plays another round', () => {
  let s = toPlace1(localGame(3, { goal: 10, clues: 1 }));
  s = { ...s, players: s.players.map((p, i) => ({ ...p, score: [0, 9, 9][i] })) };
  s = run(s, place('p2', cellOf(g, 12, 5)), place('p3', cellOf(g, 8, 5)), { type: 'next', by: 'p1' });
  expect(isFinal(s)).toBe(false); s = run(s, { type: 'next', by: 'p1' });
  expect(s.phase).toBe('pick'); expect(s.round!.n).toBe(2);
});

// flow.test.ts
const T = cellOf(g, 10, 5);
test('full local round, turn by turn', () => {
  let s = toPlace1(localGame(4));
  expect(guessOrder(s)).toEqual(['p2', 'p3', 'p4']); expect(turnOf(s)).toBe('p2');
  expect(err(s, place('p3', T))).toBe('not-your-turn'); expect(err(s, place('p1', T))).toBe('not-guesser');
  expect(err(s, place('p2', 288))).toBe('bad-cell');
  s = run(s, place('p2', T), place('p3', T), place('p4', cellOf(g, 12, 5)));           // p3 ซ้อนช่อง p2
  expect(s.phase).toBe('place1'); expect(turnOf(s)).toBeNull();                        // local รอ next
  s = run(s, { type: 'next', by: 'p1' }); expect(s.phase).toBe('clue2');
  s = run(s, { type: 'submitClue', playerId: 'p1', text: 'น้ำตื้น ใส' });
  expect(err(s, place('p2', T))).toBe('own-cell');
  s = run(s, place('p2', cellOf(g, 11, 6)), place('p3', cellOf(g, 9, 4)), place('p4', cellOf(g, 13, 5)), { type: 'next', by: 'p1' });
  expect(s.phase).toBe('reveal'); expect(s.round!.gains).toEqual({ p1: 4, p2: 8, p3: 8, p4: 1 });
  expect(s.players.map((p) => p.score)).toEqual([4, 8, 8, 1]);
  s = run(s, { type: 'next', by: 'p1' });
  expect(s.round!.n).toBe(2); expect(s.round!.callerId).toBe('p2'); expect(guessOrder(s)).toEqual(['p3', 'p4', 'p1']);
});
test('CLUES 1 reveals after the first pegs', () => {
  let s = toPlace1(localGame(3, { clues: 1 }));
  s = run(s, place('p2', T), place('p3', T), { type: 'next', by: 'p1' }); expect(s.phase).toBe('reveal');
});
test('undo takes back the last guesser only, inside the phase', () => {
  let s = run(toPlace1(localGame(3)), place('p2', T));
  s = run(s, { type: 'undo' }); expect(turnOf(s)).toBe('p2'); expect(s.round!.pegs).toEqual([]);
  expect(err(s, { type: 'undo' })).toBe('nothing-to-undo');
});
test('caller-only steps', () => {
  const s = localGame(3);
  expect(err(s, { type: 'pickTarget', playerId: 'p2', index: 0 })).toBe('not-caller');
  expect(err(s, { type: 'pickTarget', playerId: 'p1', index: 3 })).toBe('bad-index');
  expect(err(run(s, { type: 'pickTarget', playerId: 'p1', index: 1 }), { type: 'submitClue', playerId: 'p1', text: 'deep sea' })).toBe('bad-clue');
});
test('clues and names', () => {
  expect(checkClue('  ทะเล ', 1, true)).toBe('ทะเล'); expect(checkClue('deep  blue', 2, true)).toBe('deep blue');
  expect(checkClue('a b c', 2, true)).toBeNull(); expect(checkClue('', 1, true)).toBeNull(); expect(checkClue('', 1, false)).toBe('');
  expect(checkClue('x'.repeat(25), 1, true)).toBeNull(); expect(checkClue(7, 1, true)).toBeNull();
  expect(checkName('  mali ')).toBe('mali'); expect(checkName('   ')).toBeNull(); expect(checkName('abcdefghij')).toBe('abcdefgh');
  expect(checkName('ก้'.repeat(9))).toBe('ก้'.repeat(8));                                // ไม่ตัดวรรณยุกต์ครึ่งตัว
});
test('local setup rejects duplicate or blank names', () => {
  expect(() => createGame({ mode: 'local', seed: 1, players: [{ name: 'A' }, { name: 'a' }, { name: 'B' }] })).toThrow();
  expect(() => createGame({ mode: 'local', seed: 1, players: [{ name: 'A' }, { name: ' ' }, { name: 'B' }] })).toThrow();
});
test('endGame and again', () => {
  let s = run(toPlace1(localGame(3)), { type: 'endGame', by: 'p1' });
  expect(s.phase).toBe('gameover'); expect(s.winners).toEqual(['p1', 'p2', 'p3']);
  s = run(s, { type: 'again', by: 'p1' }); expect(s.phase).toBe('lobby'); expect(s.round).toBeNull();
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/core` → FAIL
- [ ] **Step 3: เขียน `derive.ts`, `scoring.ts`, `reduce.ts`, `test/helpers.ts`** — `apply` ไม่แก้ state เดิม (คืน object ใหม่) · นับ grapheme ด้วย `Intl.Segmenter` · action ที่ยังไม่ถึงคิวใน Task 3 (`join`, `leave`, `kick`, `pickShape`, `setSettings`, `connect`, `disconnect`, `away`, `timeout`, `skip`) คืน `bad-phase` ไว้ก่อน
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/core` → PASS, `npm run typecheck` สะอาด
- [ ] **Step 5: Commit** — `git commit -m "feat(core): round flow, stacking rules and scoring"`

---

### Task 3: core: ที่นั่ง การหลุด และการจับเวลา (ฝั่งออนไลน์)

**Files:**
- Modify: `packages/core/src/derive.ts`, `packages/core/src/reduce.ts`, `packages/core/src/index.ts`, `packages/core/test/helpers.ts`
- Test: `packages/core/test/presence.test.ts`, `packages/core/test/timing.test.ts`

**Interfaces:**
- Consumes: Task 2
- Produces:

```ts
// derive.ts
export interface Waiting { key: string; kind: 'pick' | 'clue' | 'place'; ids: string[]; seconds: number | null }
export function isPaused(s: GameState): boolean;      // online + phase pick..reveal + ผู้เล่นที่ connected < 3
export function waiting(s: GameState): Waiting | null; // null เมื่อ lobby / reveal / gameover / paused / local ที่ปักครบแล้ว
// test/helpers.ts
export function onlineGame(n: number, settings?: Partial<Settings>): GameState;   // join 'a'..'h' (ชื่อจาก NAMES), setSettings, start โดย 'a'
```

กติกา:
- `waiting().key = `${round.n}:${phase}:${turnId ?? '*'}`` · `seconds`: TIMER 0 → `null` · pick 30 · clue `2 × timer` · place `timer` · โหมด local: pick/clue เป็น `null` เสมอ (ผู้ใบ้ถือเครื่องอยู่)
- `timeout {key}`: key ไม่ตรงกับ `waiting().key` → `stale` · pick → สุ่มเลือกเป้าหมาย · clue1 → รอบโมฆะ (`void: true`, ไป `reveal`, ไม่มีแต้ม) · clue2 → `reveal` ด้วยหมากตัวที่ 1 · place ทีละคน → ข้ามคนนั้น · place พร้อมกัน → ข้ามทุกคนที่ยังไม่ปัก
- `skip {by}`: host เท่านั้น (online) ผลเท่ากับ `timeout` ของสิ่งที่รออยู่ตอนนั้น
- `join`: เฉพาะ `lobby` (ไม่งั้น `in-game`), เต็ม 8 → `room-full`, ชื่อผ่าน `checkName` และไม่ซ้ำ, รูปหมากที่ขอถ้าว่าง ไม่งั้นรูปแรกที่ว่าง, คนแรกเป็น host
- `disconnect` → `connected: false` · `away` (เซิร์ฟเวอร์ยิงหลังหลุดครบ 30 วินาที) → `away: true`, ถ้าเป็น host ย้าย host ให้คนถัดไปที่ไม่ away, ถ้าเกมรอคนนี้อยู่ถือว่าหมดเวลาทันที · `connect` → `connected: true, away: false` และรับตำแหน่ง host ถ้า host ปัจจุบัน away
- ระหว่าง `isPaused`: รับเฉพาะ `connect`, `disconnect`, `away`, `leave`, `kick`, `endGame` ที่เหลือคืน `paused` และไม่เดินเกมแทนคนที่ away จนกว่าจะหาย pause
- `leave` / `kick` (host เท่านั้น, เตะตัวเองไม่ได้): เอาผู้เล่นออกพร้อมหมากในรอบนี้และออกจาก `done` · ถ้าเป็นผู้ใบ้ระหว่าง pick..place2 → รอบโมฆะ และตั้ง `resumeId` = คนที่นั่งถัดไป · ย้าย host ถ้าจำเป็น
- หลังทุก action ให้ "settle": วนข้ามคนที่ `away` ที่เกมกำลังรอ จนเจอคนที่ยังอยู่ หรือถึง `reveal`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
// timing.test.ts
test('waits and durations', () => {
  let s = onlineGame(4);
  expect(waiting(s)).toEqual({ key: '1:pick:*', kind: 'pick', ids: ['a'], seconds: 30 });
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 });
  expect(waiting(s)).toMatchObject({ key: '1:clue1:*', kind: 'clue', ids: ['a'], seconds: 60 });
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'sea' });
  expect(waiting(s)).toEqual({ key: '1:place1:b', kind: 'place', ids: ['b'], seconds: 30 });
  expect(waiting(onlineGame(4, { timer: 0 }))!.seconds).toBeNull();
  expect(waiting(localGame(3))!.seconds).toBeNull();
});
test('timeouts', () => {
  let s = onlineGame(4);
  expect(err(s, { type: 'timeout', key: '1:clue1:*' })).toBe('stale');
  s = run(s, { type: 'timeout', key: '1:pick:*' });
  expect(s.phase).toBe('clue1'); expect(s.round!.options).toContain(s.round!.target);
  const v = run(s, { type: 'timeout', key: '1:clue1:*' });
  expect(v.phase).toBe('reveal'); expect(v.round!.void).toBe(true); expect(v.players.every((p) => p.score === 0)).toBe(true);
  s = run(s, { type: 'submitClue', playerId: 'a', text: 'sea' }, { type: 'timeout', key: '1:place1:b' });
  expect(turnOf(s)).toBe('c'); expect(s.round!.pegs).toEqual([]);
  s = run(s, place('c', 5), place('d', 5)); expect(s.phase).toBe('clue2');                 // online ไปต่อเอง
  s = run(s, { type: 'timeout', key: '1:clue2:*' }); expect(s.phase).toBe('reveal'); expect(s.round!.void).toBe(false);
});
test('skip is host-only and works with TIMER off', () => {
  const s = run(onlineGame(4, { timer: 0 }), { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' });
  expect(err(s, { type: 'skip', by: 'b' })).toBe('not-host'); expect(turnOf(run(s, { type: 'skip', by: 'a' }))).toBe('c');
});
test('together: hidden race, one deadline, stacking always allowed', () => {
  let s = onlineGame(4, { place: 'together' });
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' });
  expect(waiting(s)).toMatchObject({ key: '1:place1:*', ids: ['b', 'c', 'd'] });
  s = run(s, place('d', 7), place('b', 7)); expect(err(s, place('b', 8))).toBe('already-placed');
  s = run(s, { type: 'timeout', key: '1:place1:*' }); expect(s.phase).toBe('clue2'); expect(s.round!.pegs).toHaveLength(2);
});
test('STACK forbid blocks any occupied cell', () => {
  let s = onlineGame(4, { stack: 'forbid' });
  s = run(s, { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' }, place('b', 7));
  expect(err(s, place('c', 7))).toBe('cell-taken'); expect(err(s, place('c', 8))).toBeNull();
});

// presence.test.ts
test('joining', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  s = run(s, { type: 'join', playerId: 'a', name: 'MALI', shape: 'gem' }, { type: 'join', playerId: 'b', name: 'TON', shape: 'gem' });
  expect(s.hostId).toBe('a'); expect(s.players.map((p) => p.shape)).toEqual(['gem', 'orb']);
  expect(err(s, { type: 'join', playerId: 'c', name: 'mali' })).toBe('name-taken');
  expect(err(s, { type: 'join', playerId: 'c', name: ' ' })).toBe('name-invalid');
  expect(err(s, { type: 'start', by: 'a' })).toBe('need-players');
  expect(err(s, { type: 'pickShape', playerId: 'b', shape: 'gem' })).toBe('shape-taken');
  expect(err(s, { type: 'setSettings', by: 'b', settings: { goal: 40 } })).toBe('not-host');
  expect(err(onlineGame(8), { type: 'join', playerId: 'z', name: 'ZED' })).toBe('in-game');
});
test('room holds 8', () => {
  let s = createGame({ mode: 'online', seed: 1 });
  NAMES.forEach((name, i) => { s = run(s, { type: 'join', playerId: 'abcdefgh'[i], name }); });
  expect(err(s, { type: 'join', playerId: 'z', name: 'ZED' })).toBe('room-full');
});
test('fewer than 3 connected pauses the game', () => {
  let s = run(onlineGame(3), { type: 'disconnect', playerId: 'c' });
  expect(isPaused(s)).toBe(true); expect(waiting(s)).toBeNull();
  expect(err(s, { type: 'pickTarget', playerId: 'a', index: 0 })).toBe('paused');
  s = run(s, { type: 'connect', playerId: 'c' }); expect(isPaused(s)).toBe(false);
});
test('away players are skipped in turns and in the caller queue', () => {
  let s = run(onlineGame(5), { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' });
  s = run(s, { type: 'disconnect', playerId: 'b' }, { type: 'away', playerId: 'b' });
  expect(turnOf(s)).toBe('c');
  s = run(s, place('c', 1), place('d', 2), place('e', 3), { type: 'timeout', key: '1:clue2:*' }, { type: 'next', by: 'a' });
  expect(s.round!.callerId).toBe('c');                                                    // ข้าม b ที่ away
  s = run(s, { type: 'connect', playerId: 'b' }); expect(s.players[1]).toMatchObject({ connected: true, away: false });
});
test('host hands over when away, and an away caller voids the round', () => {
  let s = run(onlineGame(4), { type: 'disconnect', playerId: 'a' }, { type: 'away', playerId: 'a' });
  expect(s.hostId).toBe('b'); expect(s.phase).toBe('reveal'); expect(s.round!.void).toBe(true);
  s = run(s, { type: 'next', by: 'b' }); expect(s.round!.callerId).toBe('b');
});
test('leave and kick mid-round', () => {
  let s = run(onlineGame(5), { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' }, place('b', 4));
  expect(err(s, { type: 'kick', by: 'c', playerId: 'b' })).toBe('not-host');
  s = run(s, { type: 'kick', by: 'a', playerId: 'b' });
  expect(s.players.map((p) => p.id)).toEqual(['a', 'c', 'd', 'e']); expect(s.round!.pegs).toEqual([]); expect(turnOf(s)).toBe('c');
  s = run(s, { type: 'leave', playerId: 'a' });                                           // ผู้ใบ้ออก → โมฆะ, host ย้าย
  expect(s.hostId).toBe('c'); expect(s.round!.void).toBe(true); expect(s.phase).toBe('reveal');
  s = run(s, { type: 'next', by: 'c' }); expect(s.round!.callerId).toBe('c');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/core` → FAIL
- [ ] **Step 3: เติม `derive.ts` และ `reduce.ts`** ตามกติกาด้านบน · settle มีเพดานรอบวน (64) กันวนไม่จบ
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/core` → PASS ทั้งหมด (รวม Task 1–2), typecheck สะอาด
- [ ] **Step 5: Commit** — `git commit -m "feat(core): seats, presence, timeouts and pause"`

---

### Task 4: core: `viewFor` (ไม่ให้เป้าหมายรั่ว)

**Files:**
- Create: `packages/core/src/view.ts` · Modify: `packages/core/src/index.ts`
- Test: `packages/core/test/view.test.ts`

**Interfaces:**
- Consumes: Task 2–3
- Produces:

```ts
export interface RoundView { n: number; callerId: string; options: number[] | null; target: number | null; clues: string[];
  pegs: Peg[]; done: string[]; turnId: string | null; placing: 1 | 2 | null; void: boolean; gains: Record<string, number> | null }
export interface View { mode: Mode; phase: Phase; paused: boolean; final: boolean; settings: Settings; hostId: string | null;
  you: string | null; players: Player[]; round: RoundView | null; winners: string[]; waiting: Waiting | null }
export function viewFor(s: GameState, viewerId: string | null): View;   // viewerId null = ผู้ชม
```

- `options`: เฉพาะผู้ใบ้ และเฉพาะ phase `pick` · `target`: ผู้ใบ้เห็นหลังเลือก, ทุกคนเห็นที่ `reveal`/`gameover` · ปักพร้อมกัน: หมากของ phase ที่กำลังปักเห็นเฉพาะของตัวเองจนจบ phase · ไม่มี `seed` ใน view

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
test('target and options never reach guessers or spectators before reveal', () => {
  let s = onlineGame(4); const steps: Action[] = [
    { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' },
    place('b', 1), place('c', 2), place('d', 3), { type: 'submitClue', playerId: 'a', text: 'deep sea' }, place('b', 4), place('c', 5)];
  for (const a of [null, ...steps]) {
    if (a) s = run(s, a);
    for (const who of ['b', 'c', 'd', null, 'nobody']) {
      const v = viewFor(s, who); expect(v.round!.target).toBeNull(); expect(v.round!.options).toBeNull();
      expect(JSON.stringify(v)).not.toContain('seed'); expect(v.you).toBe(who === 'nobody' ? null : who);
    }
  }
  expect(viewFor(onlineGame(4), 'a').round!.options).toHaveLength(3);
  expect(viewFor(s, 'a').round!.target).toBe(s.round!.target);
  s = run(s, place('d', 6)); expect(s.phase).toBe('reveal');
  expect(viewFor(s, null).round!.target).toBe(s.round!.target); expect(viewFor(s, 'b').round!.gains).not.toBeNull();
});
test('together: own peg only until the phase closes', () => {
  let s = run(onlineGame(4, { place: 'together' }), { type: 'pickTarget', playerId: 'a', index: 0 }, { type: 'submitClue', playerId: 'a', text: 'sea' }, place('b', 9), place('c', 9));
  expect(viewFor(s, 'b').round!.pegs).toEqual([{ playerId: 'b', n: 1, cell: 9 }]);
  expect(viewFor(s, null).round!.pegs).toEqual([]); expect(viewFor(s, 'd').round!.done).toEqual(['b', 'c']);
  s = run(s, place('d', 9)); expect(viewFor(s, null).round!.pegs).toHaveLength(3);
});
test('final flag and view extras', () => {
  const v = viewFor(toPlace1(localGame(3)), null);
  expect(v).toMatchObject({ mode: 'local', phase: 'place1', paused: false, final: false });
  expect(v.round).toMatchObject({ turnId: 'p2', placing: 1 }); expect(v.waiting!.key).toBe('1:place1:p2');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียน `viewFor`** — สร้าง object ใหม่ทุกครั้ง ไม่ส่ง reference ของ state ออกไป
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run packages/core` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(core): per-viewer views that never leak the target"`

---

### Task 5: client: โครงแอป ระบบดีไซน์ และจอ Home / How to play / Options

**Files:**
- Create: `packages/client/{package.json,tsconfig.json,vite.config.ts,index.html}`, `public/favicon.svg`
- Create: `src/{main.tsx,app.tsx,router.ts,prefs.ts,i18n.ts,audio.ts}`, `src/styles/{base,ui,screens}.css`, `src/ui/{Peg,controls}.tsx`, `src/screens/{Home,HowTo,Options}.tsx`
- Create: `playwright.config.ts`, `e2e/pass-and-play.spec.ts` (เริ่มด้วย smoke test)
- Modify: root `package.json` (scripts `dev`, `build`, `e2e`, typecheck ครอบ client)

**Interfaces:**
- Consumes: `@pocket-palette/core` (`SHAPES`, `Shape`)
- Produces:

```ts
// router.ts — hash routing: '#/setup' → '/setup'
export const route: ReadonlySignal<string>; export function go(path: string): void;
// prefs.ts — เก็บที่ localStorage 'pp.prefs.v1'
export interface Prefs { sound: boolean; lang: 'th' | 'en'; flat: boolean }
export const prefs: Signal<Prefs>; export function setPref(patch: Partial<Prefs>): void;
export function readJSON<T>(key: string, ok: (x: unknown) => x is T): T | null;   // คืน null เมื่อไม่มี / parse ไม่ได้ / ok() ไม่ผ่าน
export function writeJSON(key: string, value: unknown): void;                     // เงียบเมื่อ storage เต็มหรือถูกปิด
// i18n.ts
export function t(key: string, vars?: Record<string, string | number>): string;   // key ที่ไม่มี คืน key เอง
// audio.ts — คลื่นสี่เหลี่ยมผ่าน Web Audio, เงียบเมื่อ prefs.sound = false
export type Sfx = 'tap' | 'place' | 'reveal' | 'step' | 'win' | 'error'; export function sfx(kind: Sfx): void;
// ui/Peg.tsx — sprite 8 × 14 หน่วย, u = ขนาดพิกเซลของหนึ่งหน่วย
export function PegSprite(p: { shape: Shape; u: number; outline?: boolean; class?: string }): JSX.Element;
// ui/controls.tsx
export function Btn(p: { kind?: 'solid' | 'line'; big?: boolean; disabled?: boolean; onClick?: () => void; href?: string; label?: string; children: ComponentChildren }): JSX.Element;
export function Stepper(p: { value: number; label: string; onDec: () => void; onInc: () => void; canDec: boolean; canInc: boolean; size?: 'md' | 'lg' }): JSX.Element;
export function Segmented<T extends string | number>(p: { label: string; value: T; options: { value: T; text: string }[]; onPick: (v: T) => void; disabled?: boolean }): JSX.Element;
export function ScreenHeader(p: { title: string; sub?: string; back?: string }): JSX.Element;
```

- รูปหมาก: ใช้ตารางสี่เหลี่ยมจาก concept art (`docs/concept-art/PassSetup.dc.html` ฟังก์ชัน `peg`) วาดเป็น `<svg viewBox="0 0 8 14" shape-rendering="crispEdges">` ขอบ GLINT ด้วย `drop-shadow` 4 ทิศ
- Home ทำตาม `Main.dc.html` (จอกว้าง ≥ 900px: เมนูซ้าย กระดาน isometric ขวา) และ `PhoneHome.dc.html` (จอแคบ) · LINK PLAY แสดงป้าย SOON และกดไม่ได้จนแผนชุดที่ 2 · ถ้ามีเกมค้างใน storage แสดงปุ่ม CONTINUE
- Options: SOUND, ภาษา TH/EN, มุมมองเริ่มต้น 3D/2D, ล้างเกมที่บันทึกไว้ · How to play: 5 ขั้น + แผนภาพวงแต้ม 5×5

- [ ] **Step 1: ติดตั้ง** — `preact @preact/signals @fontsource/silkscreen @fontsource/chakra-petch` (dependencies ของ client), `vite @preact/preset-vite @playwright/test` (dev) · `vite.config.ts`: `base: './'`, preset preact · `playwright.config.ts`: `use.channel = 'chrome'`, `webServer` = build + `vite preview --port 4173 --strictPort`, projects `desktop` 1440×900, `ipad` 1180×820 (hasTouch), `phone` 390×844 (hasTouch, isMobile)
- [ ] **Step 2: เขียน e2e ที่ยังไม่ผ่าน**

```ts
test('home shows the menu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
  await expect(page.getByRole('link', { name: /PASS & PLAY/ })).toBeVisible();
  await page.getByRole('link', { name: /HOW TO PLAY/ }).click();
  await expect(page).toHaveURL(/#\/how$/);
});
```

- [ ] **Step 3: รันให้เห็นว่าไม่ผ่าน** — `npx playwright test --project=phone` → FAIL (ยังไม่มีหน้า)
- [ ] **Step 4: เขียนโครงแอป สไตล์ และสามจอ** — `base.css` มีตัวแปรสี ฟอนต์ พื้นหลังจุด LCD (เส้น 1px ทุก 4px), `html, body { height: 100dvh }`, padding ตาม safe-area
- [ ] **Step 5: รันให้ผ่าน** — `npx playwright test` (3 projects) → PASS · `npm run typecheck` สะอาด · เปิดภาพ `e2e/shots` ของ Home ทั้ง 3 ขนาดตรวจด้วยตา
- [ ] **Step 6: Commit** — `git commit -m "feat(client): app shell, design system and home screens"`

---

### Task 6: client: เรขาคณิตของกระดาน

**Files:**
- Create: `packages/client/src/board/geometry.ts` · Test: `packages/client/test/geometry.test.ts`

**Interfaces:**
- Consumes: `Grid`, `cellOf`, `colOf`, `rowOf` จาก core
- Produces:

```ts
export type Orient = 'land' | 'port';
export const TILT = { land: 36, port: 40 }, MAX_CELL = 48, ASSIST_BELOW = 40;
export const GUTTER = 22, PAD = 10, FRAME = 4, SLAB = 14, HEADROOM = 30, TRACK_ROW = 38, TRACK_GAP = 10, TRACK_MIN_CELL = 30;
export interface Fit { orient: Orient; cell: number; nx: number; ny: number; tilt: number; trayW: number; trayH: number; track: boolean }
export function fitBoard(avail: { w: number; h: number }, grid: Grid, o: { flat: boolean; trackRows: number }): Fit;
export function cellXY(g: Grid, o: Orient, cell: number): { x: number; y: number };   // land: (col,row) · port: (row,col)
export function cellAtXY(g: Grid, o: Orient, x: number, y: number): number;
export function moveAim(g: Grid, o: Orient, cell: number | null, dx: number, dy: number): number;  // ทิศตามจอ, ชนขอบแล้วหยุด, null → ช่องกลาง
export function loupe(g: Grid, o: Orient, cell: number): (number | null)[];           // 9 ช่องรอบ cell ตามจอ, นอกกระดาน = null
export function fanPegs<T extends { cell: number; ghost?: boolean }>(pegs: T[], spread: number): (T & { dx: number; dy: number; badge: string })[];
export function trackRows(goal: number): number[][];                                  // แถวละไม่เกิน 31 ช่อง
export function trackSlot(goal: number, score: number): { row: number; col: number }; // แต้มเกิน goal หยุดที่ช่องสุดท้าย
```

สูตร `fitBoard` (ทั้งสองแนว แล้วเลือกแนวที่ช่องใหญ่กว่า เท่ากันเลือก `land`):
`θ = flat ? 0 : TILT[o]` · `chromeW = GUTTER + PAD + 2·FRAME` · `chromeH = chromeW + (track ? trackRows·TRACK_ROW + TRACK_GAP : 0)` ·
`cellW = floor((w − chromeW) / nx)` · `cellH = floor(((h − HEADROOM − (flat ? 0 : SLAB)) / cos θ − chromeH) / ny)` · `cell = min(cellW, cellH, MAX_CELL)`
`track` ลองเปิดเฉพาะแนว `land` เมื่อ `trackRows > 0` ถ้าได้ช่องเล็กกว่า `TRACK_MIN_CELL` ให้คำนวณใหม่แบบไม่มี track
`fanPegs`: หมากช่องเดียวกัน n ตัว ระยะห่าง `n > 1 ? min(spread, 2.5·spread/(n−1)) : 0`, `dx = (i − (n−1)/2)·step`, `dy = 2i`, ป้าย `xN` ติดที่ตัวสุดท้ายที่ไม่ใช่ `ghost`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
const M = gridOf('M');
test('orientation picks the bigger cell', () => {
  expect(fitBoard({ w: 1114, h: 640 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'land', cell: 44, track: true, tilt: 36 });
  expect(fitBoard({ w: 780, h: 900 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'port', cell: 44, track: false, tilt: 40 });
  expect(fitBoard({ w: 366, h: 520 }, M, { flat: false, trackRows: 1 })).toMatchObject({ orient: 'port', cell: 24 });
  expect(fitBoard({ w: 366, h: 520 }, M, { flat: true, trackRows: 0 })).toMatchObject({ orient: 'port', cell: 18, tilt: 0 });
});
test('a cell keeps its identity when the board turns', () => {
  const c11 = cellOf(M, 10, 2);
  expect(cellXY(M, 'land', c11)).toEqual({ x: 10, y: 2 }); expect(cellXY(M, 'port', c11)).toEqual({ x: 2, y: 10 });
  for (const o of ['land', 'port'] as const) for (const cell of [0, c11, 287]) { const p = cellXY(M, o, cell); expect(cellAtXY(M, o, p.x, p.y)).toBe(cell); }
});
test('d-pad moves in screen directions and stops at edges', () => {
  expect(cellLabel(M, moveAim(M, 'port', cellOf(M, 10, 2), 1, 0))).toBe('D11');
  expect(cellLabel(M, moveAim(M, 'land', cellOf(M, 10, 2), 1, 0))).toBe('C12');
  expect(moveAim(M, 'land', 0, -1, -1)).toBe(0); expect(cellLabel(M, moveAim(M, 'land', null, 0, 0))).toBe('G13');
});
test('loupe is 3x3 in screen order with holes off-board', () => {
  expect(loupe(M, 'land', 0)).toEqual([null, null, null, null, 0, 1, null, 24, 25]);
});
test('eight sprites on one cell stay near it and carry one badge', () => {
  const out = fanPegs(Array.from({ length: 8 }, (_, i) => ({ cell: 5, id: i })), 10);
  expect(Math.max(...out.map((p) => Math.abs(p.dx)))).toBeCloseTo(12.5); expect(out.map((p) => p.badge).filter(Boolean)).toEqual(['x8']);
  expect(fanPegs([{ cell: 1 }, { cell: 2 }], 10).every((p) => p.dx === 0 && p.badge === '')).toBe(true);
  expect(fanPegs([{ cell: 1 }, { cell: 1, ghost: true }], 10).map((p) => p.badge)).toEqual(['x2', '']);
});
test('track folds after 31 cells and clamps at GOAL', () => {
  expect(trackRows(30).map((r) => r.length)).toEqual([31]); expect(trackRows(60).map((r) => r.length)).toEqual([31, 30]);
  expect(trackRows(35)[1]).toEqual([31, 32, 33, 34, 35]); expect(trackRows(10)[0]).toHaveLength(11);
  expect(trackSlot(30, 38)).toEqual({ row: 0, col: 30 }); expect(trackSlot(60, 31)).toEqual({ row: 1, col: 0 });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/client` → FAIL
- [ ] **Step 3: เขียน `geometry.ts`** ตามสูตร
- [ ] **Step 4: รันให้ผ่าน** → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(client): board fitting, aiming and stacking geometry"`

---

### Task 7: client: คอมโพเนนต์กระดาน 3D และกระดานแต้ม

**Files:**
- Create: `src/board/Board.tsx`, `src/board/Track.tsx`, `src/board/Assist.tsx`, `src/styles/board.css`, `src/screens/DevBoard.tsx` (route `/dev/board` เฉพาะ `import.meta.env.DEV`)
- Create: `e2e/shots.spec.ts` (ถ่ายภาพจอไว้ที่ `e2e/shots/`)

**Interfaces:**
- Consumes: Task 5 (`PegSprite`), Task 6 (ทั้งหมด), core (`Grid`, `cellColor`, `cellLabel`, `distance`)
- Produces:

```ts
export interface BoardPeg { key: string; shape: Shape; art?: string | null; cell: number; ghost?: boolean }   // ghost = หมากที่กำลังเล็ง · art จาก Task 12
export interface TrackData { goal: number; pawns: { id: string; shape: Shape; art?: string | null; score: number }[] }
export function Board(p: { grid: Grid; pegs: BoardPeg[]; aim: number | null; canAim: boolean; onAim: (cell: number) => void;
  flat: boolean; rings: number | null; track: TrackData | null; onFit?: (fit: Fit) => void }): JSX.Element;
export function Track(p: TrackData & { cellW: number; u: number }): JSX.Element;
export function Assist(p: { grid: Grid; orient: Orient; aim: number | null; onMove: (dx: number, dy: number) => void }): JSX.Element;  // ปุ่มทิศทาง + แว่นขยาย
```

- เทคนิค 3D ตาม `docs/concept-art/Table.dc.html` และ `PhonePlay.dc.html`: ถาด `transform: rotateX(θ)` + `transform-style: preserve-3d` (ไม่มี perspective), หมากเป็นลูกของถาด `transform-origin: 50% 100%; transform: rotateX(-θ)`, ผิวหน้าถาดเป็นลูกที่ `top: 100%` หมุน `-90deg`
- `Board` วัดพื้นที่ตัวเองด้วย `ResizeObserver` แล้วเรียก `fitBoard` · ช่องเป็น `<button data-cell aria-label="C11" tabindex="-1">` กดผ่าน event เดียวบนตาราง · หมากและวงแต้ม `pointer-events: none`
- `rings` ≠ null: วาดกรอบ NEAR (เส้นทึบ 3×3) และ FAR (เส้นประ 5×5) รอบเป้าหมาย ตัดตามขอบกระดาน และเครื่องหมายเป้า
- หมากที่เล็ง (ghost) ลอยขึ้นลงด้วย `steps()` และหยุดเมื่อ `prefers-reduced-motion`

- [ ] **Step 1: เขียน shots spec ที่ยังไม่ผ่าน** — เปิด `/#/dev/board` ที่ 3 ขนาดจอ ตรวจว่า `getByRole('button', { name: 'C11', exact: true })` มองเห็น และกดแล้ว `aria-pressed="true"` แล้วบันทึกภาพ
- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx playwright test e2e/shots.spec.ts` → FAIL
- [ ] **Step 3: เขียน `Board`, `Track`, `Assist`, `board.css`, `DevBoard`** (DevBoard: หมาก 10 ตัว มีซ้อนช่อง 3 ตัว, สลับ 3D/2D, เปิดวงแต้ม, track 8 หมาก)
- [ ] **Step 4: รันให้ผ่าน แล้วเปิดดูภาพ** — ตรวจด้วยตา: หมากตั้งตรงบนถาดเอียง, หมากแถวหน้าทับแถวหลัง, ป้าย x3 อ่านออก, ขอบ GLINT เห็นบนทุกเฉด, แนวตั้งบนมือถือ/แนวนอนบน iPad ถูกต้อง, ไม่มีอะไรล้นจอ
- [ ] **Step 5: Commit** — `git commit -m "feat(client): tilted colour board, pegs and score track"`

---

### Task 8: client: store เครื่องเดียว + จอตั้งค่า (12) + จอ Rules (07)

**Files:**
- Create: `src/local/store.ts`, `src/screens/PassSetup.tsx`, `src/screens/Rules.tsx` · Modify: `src/app.tsx`, `src/i18n.ts`, `src/screens/Home.tsx`
- Test: `packages/client/test/store.test.ts`

**Interfaces:**
- Consumes: core (`createGame`, `apply`, `viewFor`, `normalizeSettings`, `checkName`, `DEFAULT_SETTINGS`), Task 5 (`readJSON`, `writeJSON`, controls)
- Produces:

```ts
export interface SetupDraft { count: number; names: string[]; shapes: Shape[]; arts: (string | null)[]; settings: Settings }   // ทั้งสามรายการยาว 8 เสมอ · shapes เป็นการเรียงสับเปลี่ยนของ SHAPES
export const DEFAULT_NAMES: string[];                                                     // MALI TON FAH BOSS NAM JAY PIM KAO
export const SAVE_KEY = 'pp.local.v1', SETUP_KEY = 'pp.setup.v1';
export const setup: Signal<SetupDraft>; export function patchSetup(p: Partial<SetupDraft>): void;
export function setupProblem(d: SetupDraft): 'blank' | 'duplicate' | null;                // ตรวจเฉพาะ count ที่นั่งแรก
export const game: Signal<GameState | null>;                                              // โหลดจาก storage ตอนเริ่ม
export const view: ReadonlySignal<View | null>;                                           // viewFor(game, null)
export function callerView(): View | null;                                                // viewFor(game, callerId) สำหรับจอกดค้างดูสี
export function startGame(seed?: number): void;                                           // สร้างจาก setup + start
export function send(a: Action): ErrorCode | null;                                        // apply → เก็บ → คืน error
export function clearGame(): void;
export function loadGame(raw: unknown): GameState | null;                                 // ตรวจรูปร่างขั้นต่ำ: v === 1, mode 'local', players เป็น array, phase รู้จัก
```

- PassSetup ตาม `PassSetup.dc.html`: GOAL (− / + ทีละ 5, ปุ่มลัด 20/30/40/50), จำนวนผู้เล่น 3–8, แก้ชื่อ, ลิงก์ไป Rules, START · START กดไม่ได้และบอกเหตุผลเมื่อ `setupProblem` ≠ null
- Rules ตาม `PhoneRules.dc.html`: GOAL, POINTS (แผนภาพ 5×5 + BULL/NEAR/FAR), CALLER, CLUES, PLACE, STACK, TIMER, CART · โหมด local: PLACE และ STACK ล็อกพร้อมข้อความ "เล่นเครื่องเดียว ซ้ำช่องได้เสมอ" · รับ props `{ settings, mode, onChange(patch), back }` เพื่อให้แผนชุดที่ 2 ใช้ซ้ำ

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
test('a saved game survives a reload at the same step and hides the target', () => {
  startGame(7); send({ type: 'pickTarget', playerId: 'p1', index: 0 }); send({ type: 'submitClue', playerId: 'p1', text: '' });
  send({ type: 'placePeg', playerId: 'p2', cell: 30 });
  const back = loadGame(JSON.parse(localStorage.getItem(SAVE_KEY)!))!;
  expect(back).toEqual(game.value); expect(back.phase).toBe('place1');
  expect(view.value!.round!.target).toBeNull(); expect(callerView()!.round!.target).toBe(back.round!.target);
});
test('broken or foreign saves are ignored', () => {
  for (const raw of [null, 'x', 42, {}, { v: 2 }, { v: 1, mode: 'online', players: [], phase: 'lobby' }, { v: 1, mode: 'local', players: 'no', phase: 'pick' }])
    expect(loadGame(raw)).toBeNull();
});
test('setup problems', () => {
  expect(setupProblem({ count: 3, names: ['A', ' ', 'C', '', '', '', '', ''], settings: DEFAULT_SETTINGS })).toBe('blank');
  expect(setupProblem({ count: 3, names: ['A', 'a', 'C', '', '', '', '', ''], settings: DEFAULT_SETTINGS })).toBe('duplicate');
  expect(setupProblem({ count: 3, names: ['A', 'B', 'C', 'A', '', '', '', ''], settings: DEFAULT_SETTINGS })).toBeNull();
});
test('rejected actions change nothing', () => {
  startGame(7); const before = game.value;
  expect(send({ type: 'placePeg', playerId: 'p2', cell: 1 })).toBe('bad-phase'); expect(game.value).toBe(before);
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/client` → FAIL (vitest ของ client ใช้ environment ที่มี `localStorage`: ตั้ง stub ใน `test/setup.ts`)
- [ ] **Step 3: เขียน store และสองจอ**
- [ ] **Step 4: รันให้ผ่าน** — vitest PASS · เพิ่มใน e2e: Home → PASS & PLAY → กด − สี่ครั้ง GOAL เป็น 10 → กด 40 → ลดผู้เล่นเหลือ 3 → ลบชื่อคนที่ 2 แล้ว START กดไม่ได้ → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(client): local game store, setup and rules screens"`

---

### Task 9: client: จอเล่นหนึ่งรอบ (11 ส่งเครื่อง, 10/08 ปักหมาก, 09 เฉลย, จบเกม)

**Files:**
- Create: `src/screens/Handoff.tsx`, `src/screens/Play.tsx`, `src/screens/Reveal.tsx`, `src/screens/GameOver.tsx`, `src/local/LocalGame.tsx` (เลือกจอตาม `view.phase`)
- Modify: `src/app.tsx` (route `/play`), `src/styles/screens.css`, `src/i18n.ts`, `e2e/pass-and-play.spec.ts`

**Interfaces:**
- Consumes: Task 4 (`View`), Task 7 (`Board`, `Track`, `Assist`), Task 8 (store), Task 5 (controls, `sfx`, `t`, `prefs`)
- Produces (แผนชุดที่ 2 ใช้ซ้ำทั้งสี่จอ จึงรับข้อมูลผ่าน props ไม่อ่าน store เอง):

```ts
export function Handoff(p: { view: View; secret: View; step: 'pick' | 'clue1' | 'clue2'; onPick: (index: number) => ErrorCode | null;
  onClue: (text: string) => ErrorCode | null }): JSX.Element;      // secret = view ของผู้ใบ้ ใช้เฉพาะตอนกดค้าง
export function Play(p: { view: View; seat: string | null; onPlace: (cell: number) => ErrorCode | null; onUndo?: () => void;
  onNext?: () => void; onSkip?: () => void; onQuit: () => void; deadline?: number | null }): JSX.Element;   // seat = คนที่กำลังถือเครื่อง
export function Reveal(p: { view: View; canNext: boolean; onNext: () => void }): JSX.Element;
export function GameOver(p: { view: View; onAgain?: () => void; onSetup?: () => void; onHome: () => void }): JSX.Element;
```

- Handoff ตาม `PassHandoff.dc.html`: "ส่งเครื่องให้ [ชื่อ]", ช่อง 1–3 ปิดสีจนกดค้าง (pointer + คีย์บอร์ด, ปล่อย/เลื่อนออก/blur แล้วปิด), เลือกเลข, ช่องพิมพ์คำใบ้ (ไม่บังคับ), ปุ่มยืนยันส่ง `onPick` แล้ว `onClue` · step `clue2`: กดค้างดูสีเป้าหมาย + คำใบ้ไม่เกินสองคำ
- Play ตาม `PassPlay.dc.html` (จอกว้าง), `Table.dc.html` (แถบข้าง), `PhonePlay.dc.html` (จอแคบ + ตัวช่วย): แถบ "ตา [ชื่อ]" + ลำดับผู้ทาย, คำใบ้, กระดาน, แถบล่าง (สีที่เล็ง + พิกัด, B ย้าย, A ปักหมาก / ปักซ้อน), ปุ่ม 3D/2D, เมนู (SKIP, เสียง, ออก) · หลังปักสำเร็จล้างการเล็ง · ปักครบ: แถบ "ครบทุกคนแล้ว" + ย้อน 1 คน + ไปต่อ · นับถอยหลังเมื่อ `view.waiting.seconds` มีค่า หมดแล้วเรียก `onSkip` ครั้งเดียวต่อ `waiting.key`
- คีย์บอร์ด: ลูกศรย้ายการเล็ง, Enter ปัก, Esc ล้างการเล็ง
- error จาก `onPlace`: `own-cell` → "ห้ามซ้ำหมากตัวแรกของตัวเอง", `cell-taken` → "ช่องนี้มีหมากแล้ว" แสดงที่แถบล่าง + เสียง error
- Reveal ตาม `PhoneReveal.dc.html`: จอแคบแสดงหน้าต่าง 7×7 รอบเป้าหมาย จอกว้างใช้ `Board` เต็มพร้อม `rings` · รายการแต้มที่ได้รายคน · หมากบน track เดินทีละช่องทุก 140ms พร้อมเสียง (reduced motion: ไปถึงทันที) · ปุ่ม NEXT ROUND หรือ FINISH เมื่อ `view.final` · รอบโมฆะแสดง "รอบนี้โมฆะ"
- GameOver: ผู้ชนะ อันดับ track สุดท้าย ปุ่ม เล่นอีกครั้ง / ตั้งค่าใหม่ / HOME

- [ ] **Step 1: เขียน e2e ที่ยังไม่ผ่าน** (project `ipad` และ `phone`) · helper ในไฟล์เดียวกัน: `setupGame(page, { goal, players })` เดินจาก Home ถึงกด START, `neighbour(label)` คืนป้ายของช่องคอลัมน์ถัดไปในแถวเดียวกัน (คอลัมน์ 24 ใช้ 23)

```ts
test('a three-player game runs to the winner', async ({ page }) => {
  await setupGame(page, { goal: 10, players: 3 });                       // helper: Home → Setup → START
  for (let round = 1; round <= 2; round++) {
    await page.getByRole('button', { name: 'กดค้างเพื่อดูสี' }).dispatchEvent('pointerdown');
    const label = await page.getByTestId('option-1').innerText();        // เช่น F14
    await page.getByRole('button', { name: 'ปล่อยนิ้วเพื่อปิดสี' }).dispatchEvent('pointerup');
    await expect(page.getByTestId('option-1')).toHaveText('?');
    await page.getByRole('button', { name: 'เลือกสีหมายเลข 1' }).click();
    await page.getByRole('button', { name: /พร้อมแล้ว/ }).click();
    for (const peg of [1, 2]) {
      for (let guesser = 0; guesser < 2; guesser++) {
        await page.getByRole('button', { name: peg === 1 ? label : neighbour(label), exact: true }).click();
        await page.getByRole('button', { name: /^A / }).click();
      }
      await page.getByRole('button', { name: 'ไปต่อ' }).click();
      if (peg === 1) await page.getByRole('button', { name: /เริ่มปักหมากตัวที่ 2/ }).click();
    }
    await expect(page.getByText('+8')).toHaveCount(2);                    // BULL 5 + NEAR 3 ต่อผู้ทาย
    await page.getByRole('button', { name: round === 2 ? 'FINISH' : 'NEXT ROUND' }).click();
  }
  await expect(page.getByRole('heading', { name: /WINNER/ })).toBeVisible();   // รอบ 2: FAH 16 นำเดี่ยว
});
test('reload mid-round resumes without showing the target', async ({ page }) => { /* ปักไป 1 คน → reload → ยังเป็นตาคนที่ 2, ไม่มีวงแต้มบนจอ */ });
test('undo and skip', async ({ page }) => { /* ปัก → ย้อน 1 คน → ตากลับไปคนเดิม · เมนู SKIP → ข้ามคน */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx playwright test e2e/pass-and-play.spec.ts` → FAIL
- [ ] **Step 3: เขียนสี่จอ + `LocalGame`**
- [ ] **Step 4: รันให้ผ่าน** — `npx playwright test` → PASS ทุก project · `npx vitest run` → PASS · typecheck สะอาด
- [ ] **Step 5: Commit** — `git commit -m "feat(client): pass-and-play round screens"`

---

### Task 10: PWA: ติดตั้งลงหน้าโฮมและเล่นออฟไลน์

**Files:**
- Create: `packages/client/scripts/make-icons.mjs`, `public/manifest.webmanifest`, `public/icons/{icon-192,icon-512,apple-touch-icon}.png`
- Modify: `vite.config.ts` (ปลั๊กอินเล็กที่ปล่อย `sw.js` พร้อมรายชื่อไฟล์ที่ build ได้), `index.html` (manifest, theme-color, apple meta), `src/main.tsx` (ลงทะเบียน service worker เฉพาะ production)
- Test: `e2e/offline.spec.ts`

**Interfaces:**
- Produces: `sw.js` ที่ root ของ build: precache ทุกไฟล์ของ build ตอน install (ชื่อ cache มี hash ของรายชื่อไฟล์), ลบ cache เก่าตอน activate, ตอบ GET ใน origin เดียวกันจาก cache ก่อนแล้วค่อยเครือข่าย, คำขอนำทางที่ออฟไลน์ตอบด้วย `index.html` · ไม่แตะคำขอ `/ws`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
test('plays offline after the first visit', async ({ page, context }) => {
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await context.setOffline(true); await page.reload();
  await expect(page.getByRole('heading', { name: 'POCKET PALETTE' })).toBeVisible();
  await page.getByRole('link', { name: /PASS & PLAY/ }).click(); await expect(page.getByRole('heading', { name: 'GOAL' })).toBeVisible();
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** → FAIL
- [ ] **Step 3: เขียนสคริปต์ไอคอน (PNG พิกเซลของหมากลูกแก้วบนพื้น GLASS ด้วย `zlib` ไม่มี dependency), manifest (`display: standalone`, `orientation: any`, สีตาม palette), ปลั๊กอิน SW**
- [ ] **Step 4: รันให้ผ่าน** — `npx playwright test e2e/offline.spec.ts --project=desktop` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(client): installable PWA with offline play"`

---

### Task 11: ตรวจ responsive และภาพจริงทุกขนาดจอ

**Files:**
- Modify: `e2e/shots.spec.ts` (ถ่ายทุกจอของเกมที่ 390×844, 820×1180, 1180×820, 1440×900), ไฟล์สไตล์/จอที่พบปัญหา, `README.md` (วิธีรัน ทดสอบ build)

- [ ] **Step 1: ถ่ายภาพทุกจอทุกขนาด** — `npx playwright test e2e/shots.spec.ts` แล้วเปิดดูทีละภาพ
- [ ] **Step 2: ไล่ตรวจตามรายการ** — ไม่มีข้อความล้นกรอบหรือถูกตัด · ปุ่ม ≥ 44px · ช่อง < 40px มีตัวช่วย และ ≥ 40px ไม่มี · กระดานเลือกแนวถูก (มือถือและ iPad ตั้ง = แนวตั้ง, iPad นอนและคอม = แนวนอน) · 3D/2D สลับได้ทุกขนาด · ไม่มีสีนอก palette บน UI · ไม่มีแถบเลื่อนของหน้า
- [ ] **Step 3: แก้สิ่งที่พบ ถ่ายซ้ำจนผ่านทุกข้อ**
- [ ] **Step 4: รันทั้งชุด** — `npx vitest run && npx playwright test && npm run typecheck && npm run build` → ผ่านทั้งหมด
- [ ] **Step 5: Commit** — `git commit -m "fix(client): responsive polish across phone, tablet and desktop"`

---

### Task 12: core + PegSprite: ตัวละครที่ผู้เล่นออกแบบเอง (โมเดลข้อมูลและกติกา)

**ทำหลัง Task 6 ก่อน Task 7**

**Files:**
- Create: `packages/core/src/art.ts` · Test: `packages/core/test/art.test.ts`
- Modify: `packages/core/src/{types,reduce,index}.ts`, `packages/core/test/helpers.ts` (เพิ่ม `onlineLobby(n)`), `packages/client/src/ui/Peg.tsx`

**Interfaces:**
- Consumes: Task 1–4 ทั้งหมด
- Produces:

```ts
// types.ts
export interface Player { /* เดิม */ art: string | null }                       // null = หัวสำเร็จรูปของ shape
// Action เพิ่ม: { type: 'setArt'; playerId: string; art: string | null } · join เพิ่ม art?: string | null
// ErrorCode เพิ่ม: 'art-invalid' | 'art-taken'
// art.ts
export const ART_SIZE = 8, ART_MIN_INK = 6;
export const STOCK_ART: Readonly<Record<Shape, string>>;                        // หัวสำเร็จ 8 แบบ ตรงกับ sprite เดิมทุกจุด
export function isArt(x: unknown): x is string;                                 // /^[012]{64}$/ และหมึก ('1') ≥ ART_MIN_INK
export function artOf(p: { shape: Shape; art?: string | null }): string;        // ลายที่ต้องวาดจริง
export function artProblem(art: unknown, shape: Shape, others: { shape: Shape; art: string | null }[]): 'art-invalid' | 'art-taken' | null;
// reduce.ts
export function createGame(o: { mode: Mode; seed: number; settings?: Partial<Settings>; players?: { name: string; shape?: Shape; art?: string | null }[] }): GameState;
// client ui/Peg.tsx
export function PegSprite(p: { shape: Shape; art?: string | null; u: number; outline?: boolean; class?: string }): JSX.Element;   // วาดหัวจาก artOf, ใส่ data-art เมื่อเป็นลายวาดเอง
```

- `artProblem`: `art-invalid` เมื่อไม่ผ่าน `isArt` · `art-taken` เมื่อเท่ากับ `STOCK_ART` ของ shape อื่น (ไม่ว่ามีคนใช้หรือไม่) หรือเท่ากับ `art` ของคนใน `others`
- `setArt`: เฉพาะ phase `lobby` (`bad-phase`), ผู้เล่นต้องมีที่นั่ง (`unknown-player`), `art: null` = กลับไปใช้แบบสำเร็จ, ลายที่เท่ากับแบบสำเร็จของ shape ตัวเองเก็บเป็น `null`
- `pickShape` สำเร็จแล้วล้าง `art` เป็น `null` · `again` คง `art` ไว้ · `join` และ `createGame` รับ `art` ได้ ถ้าลายมีปัญหาให้ทิ้งลายเงียบ ๆ (เหมือน shape ที่ถูกใช้แล้ว) ไม่ปฏิเสธการเข้านั่ง
- `viewFor` ส่ง `art` ของทุกคนให้ทุกคน (ไม่ใช่ความลับ)

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (`art.test.ts`)

```ts
const DOT = '0'.repeat(27) + '11' + '0'.repeat(6) + '11' + '0'.repeat(6) + '11' + '0'.repeat(19);   // หมึก 6 จุด
test('the eight stock heads are valid and all different', () => {
  for (const shape of SHAPES) expect(isArt(STOCK_ART[shape])).toBe(true);
  expect(new Set(Object.values(STOCK_ART)).size).toBe(8);
});
test('isArt wants 64 cells of 0-2 with at least six ink dots', () => {
  expect(isArt(DOT)).toBe(true);
  for (const bad of [DOT.slice(1), DOT + '0', DOT.replace('1', '3'), '0'.repeat(64), '2'.repeat(64), DOT.replace('1', '0'), 7, null]) expect(isArt(bad)).toBe(false);
});
test('a player draws their own head in the lobby and everyone sees it', () => {
  const s = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  expect(viewFor(s, 'c').players[1]).toMatchObject({ id: 'b', shape: 'cube', art: DOT });
  expect(artOf(s.players[1])).toBe(DOT); expect(artOf(s.players[0])).toBe(STOCK_ART.orb);
});
test('copies are refused', () => {
  const s = run(onlineLobby(3), { type: 'setArt', playerId: 'b', art: DOT });
  expect(err(s, { type: 'setArt', playerId: 'c', art: DOT })).toBe('art-taken');            // เหมือนของ b
  expect(err(s, { type: 'setArt', playerId: 'c', art: STOCK_ART.orb })).toBe('art-taken');  // เหมือนแบบสำเร็จของ a
  expect(err(s, { type: 'setArt', playerId: 'c', art: STOCK_ART.ring })).toBe('art-taken'); // แบบสำเร็จที่ยังว่างก็ต้องใช้ pickShape
  expect(err(s, { type: 'setArt', playerId: 'c', art: 'x' })).toBe('art-invalid');
  expect(err(s, { type: 'setArt', playerId: 'z', art: DOT })).toBe('unknown-player');
});
test('drawing your own stock head, or sending null, goes back to stock', () => { /* art: STOCK_ART.cube ของ b → null · art: null → null */ });
test('picking a stock shape drops the drawing', () => { /* setArt แล้ว pickShape ring → shape ring, art null */ });
test('the drawing is locked once the game starts and kept for the next game', () => { /* start → setArt = bad-phase · จบเกม + again → art ยังอยู่ */ });
test('a saved character can come along when joining, and a bad one is dropped', () => { /* join พร้อม art ดี → มี art · art ซ้ำหรือเสีย → เข้าได้ art null */ });
test('Pass & Play seats carry their drawings', () => { /* createGame local players [{name, art: DOT}, {name, art: DOT}, {name, art: 'bad'}] → [DOT, null, null] */ });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/core` → FAIL (ไม่มี `art.ts`)
- [ ] **Step 3: เขียน `art.ts` แก้ `types.ts` / `reduce.ts` / `index.ts`** แล้วให้ `PegSprite` วาดหัวจาก `artOf` (แถวละหนึ่ง `<rect>` ต่อช่วงจุดสีเดียวกัน)
- [ ] **Step 4: รันให้ผ่าน** — `npx vitest run` → PASS ทั้งหมด (รวม test เดิม 75 ข้อ) · `npx playwright test` → PASS และภาพ Home เหมือนเดิม (หมากสามตัวหน้าตาเดิม) · typecheck สะอาด
- [ ] **Step 5: Commit** — `git commit -m "feat(core): player-drawn peg heads"`

---

### Task 13: client: จอออกแบบตัวละคร (13) + ใช้ในจอตั้งค่าเครื่องเดียว

**ทำหลัง Task 8 ก่อน Task 9**

**Files:**
- Create: `src/art/edit.ts`, `src/screens/Character.tsx`, `test/art-edit.test.ts`
- Modify: `src/local/store.ts` (`setSeatLook`), `src/screens/PassSetup.tsx` (หมากข้างชื่อเป็นลิงก์ไปจอออกแบบ), `src/app.tsx` (route `/setup/peg/:seat`), `src/styles/screens.css`, `src/i18n.ts`, `e2e/pass-and-play.spec.ts`, `e2e/shots.spec.ts`

**Interfaces:**
- Consumes: Task 12 (`STOCK_ART`, `isArt`, `artOf`, `artProblem`, `ART_SIZE`, `PegSprite`), Task 8 (`setup`, `patchSetup`), Task 5 (controls)
- Produces:

```ts
// art/edit.ts — ฟังก์ชันล้วน ไม่แตะ DOM
export type Tone = 0 | 1 | 2;
export const EMPTY_ART: string;                                                // '0' × 64
export function toneAt(art: string, x: number, y: number): Tone;
export function paint(art: string, x: number, y: number, tone: Tone, mirror: boolean): string;   // mirror: ลงจุดที่ (7 − x, y) ด้วย
export function inkCount(art: string): number;
export function randomArt(rand: () => number): string;                         // สมมาตรซ้ายขวา (ไม่นับไฮไลต์), ผ่าน isArt เสมอ
// local/store.ts
export function setSeatLook(seat: number, look: { shape: Shape; art: string | null }): void;   // shape ที่คนอื่นถืออยู่ = สลับกัน
export function seatArtProblem(seat: number, art: string): 'art-invalid' | 'art-taken' | null; // เทียบกับอีก 7 ที่นั่ง
// screens/Character.tsx — แผนชุดที่ 2 ใช้ซ้ำใน Lobby จึงรับทุกอย่างผ่าน props
export function Character(p: { name: string; shape: Shape; art: string | null; lockedShapes: Shape[];
  problem: (art: string) => 'art-invalid' | 'art-taken' | null;
  onSave: (look: { shape: Shape; art: string | null }) => void; back: string }): JSX.Element;
```

- จอ: หัวข้อ `CHARACTER` + ชื่อผู้เล่น · ตารางวาด 8×8 (ปุ่มละช่อง ≥ 36px, `touch-action: none`, ลากเพื่อระบายต่อเนื่อง, แตะจุดที่เป็นสีเดียวกับพู่กัน = ลบ) + ฐานหมากวาดต่อใต้ตาราง (แก้ไม่ได้) · พู่กัน หมึก / ไฮไลต์ / ลบ · สวิตช์ "วาดสมมาตร" (เปิดไว้ตอนเริ่ม) · ปุ่ม สุ่ม / ล้าง · แถวแบบสำเร็จ 8 แบบ (แตะ = ใส่ลายนั้นลงตาราง, แบบใน `lockedShapes` กดไม่ได้) · ตัวอย่างหมากขนาดจริงบนช่องสีอ่อน กลาง เข้ม · ปุ่ม บันทึก
- บันทึก: ถ้าลายบนตารางเท่ากับ `STOCK_ART[X]` → `onSave({ shape: X, art: null })` ไม่เช่นนั้น `onSave({ shape เดิม, art: ลาย })` · `problem(ลาย)` ≠ null (และลายไม่ใช่แบบสำเร็จ) → ปุ่มบันทึกกดไม่ได้ พร้อมข้อความ: `art-invalid` "ต้องมีจุดสีหมึกอย่างน้อย 6 จุด", `art-taken` "ซ้ำกับตัวละครของคนอื่น"
- คีย์บอร์ด: ตารางมีจุดหยุด Tab เดียว ลูกศรย้ายจุด Space/Enter ระบาย · Esc กลับโดยไม่บันทึก
- PassSetup: หมากข้างชื่อเป็นลิงก์ `aria-label="ออกแบบตัวละครของ [ชื่อ]"` (ต่อท้าย " · วาดเอง" เมื่อมีลาย) ไป `#/setup/peg/<ที่นั่ง 1–8>` · ที่นั่งนอกช่วงหรือเกินจำนวนผู้เล่น → กลับ `/setup`

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน** (`art-edit.test.ts` + e2e)

```ts
test('paint sets one dot, or two with mirror on', () => {
  expect(paint(EMPTY_ART, 1, 0, 1, false)).toBe('01' + '0'.repeat(62));
  expect(paint(EMPTY_ART, 1, 0, 2, true).slice(0, 8)).toBe('02000020');
  expect(paint(EMPTY_ART, 9, 0, 1, false)).toBe(EMPTY_ART);                    // นอกตาราง: ไม่เปลี่ยน
});
test('random characters are always playable and symmetric', () => {
  let seed = 1; const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let i = 0; i < 200; i++) {
    const art = randomArt(rand); expect(isArt(art)).toBe(true);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) expect(toneAt(art, x, y) === 0).toBe(toneAt(art, 7 - x, y) === 0);
  }
});
test('choosing a stock peg another seat holds swaps the two', () => { /* setSeatLook(0, { shape: 'cube', art: null }) → shapes[0] = cube, shapes[1] = orb */ });
test('a drawing that copies another seat is a problem', () => { /* seatArtProblem(0, arts[1]) = art-taken · ลายใหม่ = null */ });
```

e2e (`ipad`, `phone`): จอตั้งค่า → แตะหมากของ TON → กด ล้าง → ปุ่มบันทึกกดไม่ได้ → ปิดวาดสมมาตร ระบาย 6 จุด → บันทึก → กลับจอตั้งค่า ลิงก์ของ TON ลงท้าย "วาดเอง" และ `svg[data-art]` ของ TON ตรงกับลายที่วาด → โหลดหน้าใหม่ ลายยังอยู่ · อีกข้อ: เปิดของ MALI แตะแบบสำเร็จ "cube" แล้วบันทึก → MALI ได้ cube และ TON (ที่เคยถือ cube) ได้ orb

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npx vitest run packages/client` และ `npx playwright test e2e/pass-and-play.spec.ts` → FAIL
- [ ] **Step 3: เขียน `edit.ts`, `Character.tsx`, ต่อเข้ากับ store และ PassSetup**
- [ ] **Step 4: รันให้ผ่าน แล้วเปิดดูภาพ `character-*.png` ทั้ง 4 ขนาดจอ** — ตารางวาดไม่ล้นจอมือถือ ปุ่ม ≥ 44px ตัวอย่างหมากอ่านออกบนช่องสีทั้งสามเฉด
- [ ] **Step 5: Commit** — `git commit -m "feat(client): character editor for pass-and-play seats"`

---

## แผนชุดที่ 2 (โครงร่าง เขียนละเอียดหลังแผนนี้เสร็จ)

1. `packages/server`: โปรโตคอล WebSocket, ห้อง, ที่นั่ง + token, ส่ง `view` เฉพาะคน
2. ตัวจับเวลาฝั่งเซิร์ฟเวอร์ (`waiting` → `timeout`), 30 วินาทีหลังหลุด → `away`, ห้องหมดอายุ 30 นาที, snapshot ลงดิสก์, rate limit, ข้อความไม่เกิน 4 KB
3. client: ตัวเชื่อมต่อ + ต่อใหม่อัตโนมัติ, จอสร้าง/เข้าห้อง, Lobby (รหัส ลิงก์ QR), Rules ของเจ้าของห้อง, ออกแบบตัวละครใน Lobby (ใช้จอ `Character` จาก Task 13 ส่ง `pickShape` / `setArt`, จำตัวละครล่าสุดไว้ในเครื่องแล้วส่งไปกับ `join`)
4. client: จอผู้ใบ้ออนไลน์ (เลือกเป้า พิมพ์คำใบ้), ปักพร้อมกัน, ผู้ชม, หยุดรอ, เมนูเจ้าของห้อง (SKIP / KICK / จบเกม) + e2e สามเบราว์เซอร์
5. ชุด deploy บน VPS: Dockerfile, Docker Compose, Caddyfile (`/` ไฟล์ static, `/ws` → Node, HTTPS อัตโนมัติ), คู่มือ deploy
