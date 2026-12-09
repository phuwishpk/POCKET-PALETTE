# Pocket Palette — Implementation Plan 3: เล่นแบบผสม แชร์เครื่องในห้องออนไลน์ (Hybrid Link Play)

**Goal:** รองรับการเล่นผสมระหว่างผู้เล่นที่นั่งแชร์เครื่องเดียวกันหลายคนกับผู้เล่นออนไลน์คนละเครื่องในห้อง LINK PLAY เดียวกัน (เช่น เครื่องเดียว 3 คน + ออนไลน์ 1 คน หรือหลายกลุ่มรวมกันสูงสุด 8 คน) โดยไม่รั่วสีเป้าหมายทั้งทางสายตาบนจอที่แชร์และทางเครือข่าย (WebSocket)

**Architecture:** ขยายความสัมพันธ์ของที่นั่งในห้องจาก `1 connection (token) = 1 seat` เป็น `1 connection (token) = 1..N seats`:
- `@pocket-palette/core` เก็บ `device: string | null` บน `Player` เพื่อรู้ว่าที่นั่งใดอยู่เครื่องเดียวกัน บังคับ `settings.place = 'turns'` เมื่อมีเครื่องแชร์มากกว่า 1 คน บวกเวลาผู้ใบ้ `+15` วินาที (`HANDOFF_SECONDS`) เมื่อผู้ใบ้อยู่บนเครื่องแชร์ และขยาย `viewFor(state, viewer)` ให้รับรายการที่นั่งของเครื่อง (`string | readonly string[] | null`) พร้อมคืน `yours: string[]` ใน `View`
- `@pocket-palette/server` ปรับ `Room` ให้ 1 `Peer` และ 1 `tokenHash` ถือ `string[]` ของที่นั่ง เพิ่มคำสั่ง `addPlayer` สำหรับเพิ่มคนบนเครื่องเดิมใน Lobby รองรับ `leave` เฉพาะที่นั่งเสริมหรือออกยกเครื่อง ตรวจสิทธิ์ฟิลด์ `as?: string` บนคำสั่งเดินเกม และอนุญาตสิทธิ์เจ้าของห้องเมื่อเครื่องนั้นถือที่นั่ง `hostId`
- `@pocket-palette/client` เพิ่มหน้าเพิ่มผู้เล่นร่วมเครื่อง (`/r/:code/add`) และการแก้/ลบตัวละครรายที่นั่ง (`/r/:code/peg/:seatId`) ใน Lobby ปรับ `Rules` ให้แสดงการล็อก `turns` เมื่อมีเครื่องแชร์ และปรับ `RoomGame` / `Handoff` / `Play` ให้สลับใช้หน้ากดค้างดูสี (`Handoff` แบบบังคับพิมพ์คำใบ้ + นับเวลาห้อง) เมื่อผู้ใบ้อยู่บนเครื่องแชร์ และไม่แสดงกรอบเป้าหมายค้างบนกระดานรวมของเครื่องแชร์ระหว่างรอปักหมาก

**Spec:** `docs/2026-12-05-pocket-palette-design.md` (แก้ครั้งที่ 5: 2026-12-09)

---

## Global Constraints

- ยึดข้อจำกัดเดิมทั้งหมด: พาเลตต์ 5 สี (`INK`, `MOSS`, `LEAF`, `GLASS`, `GLINT`), ฟอนต์ Silkscreen + Chakra Petch, ตัวหนังสือ ≥ 12px, เป้าแตะทุกปุ่ม ≥ 44×44px (`expectSoundLayout`), ไม่มี emoji, แตะเพื่อเล็งแล้วกดยืนยัน
- ขยับ `PROTOCOL = 2` ใน `packages/core/src/wire.ts` และอัปเดต `packages/core/test/protocol-shape.test.ts` คู่กัน เพื่อให้แท็บรุ่นเก่าโหลด build ใหม่อัตโนมัติ
- ก่อนเฉลย (`reveal` / `gameover`):
  - เครื่องที่ไม่มีผู้ใบ้อยู่ใน `yours` ต้องไม่ได้รับ `target` หรือ `options` ในข้อความ WebSocket เลย
  - เครื่องแชร์ (`yours.length > 1`) ที่มีผู้ใบ้อยู่ใน `yours` ได้รับ `options` / `target` เฉพาะเพื่อแสดงขณะกดปุ่มค้างใน `Handoff` เท่านั้น เมื่อไม่ได้กดค้างและระหว่างช่วง `place1` / `place2` ต้องไม่มีสีหรือพิกัดเป้าหมายปรากฏบน DOM
- Snapshot ของห้อง (`SavedRoom`) ยังใช้รูปแบบ `v: 1` เดิม (`seats: Record<seatId, tokenHash>`) โดยอนุญาตให้หลาย `seatId` ใช้ `tokenHash` เดียวกันได้เฉพาะเมื่อ `player.device` ตรงกัน (และโหลดไฟล์ snapshot เดิมที่ไม่มี `device` ได้โดยตั้ง `device = player.id`)
- Pass & Play (`mode: 'local'`) และ Link Play แบบเครื่องละคนต้องทำงานเหมือนเดิมทุกประการ

---

## โครงไฟล์ที่แก้ไข

```
docs/2026-12-05-pocket-palette-design.md
docs/superpowers/plans/2026-12-09-pocket-palette-3-hybrid-link-play.md
packages/core/
  src/types.ts         เพิ่ม Player.device: string | null และ Action join.device
  src/derive.ts        เพิ่ม HANDOFF_SECONDS = 15, sharesDevice, hasSharedDevice, ปรับ waiting()
  src/settings.ts      normalizeSettings รับ shared เพื่อล็อก place = 'turns'
  src/reduce.ts        บันทึก device ตอน join, ปรับ settings เมื่อเกิดเครื่องแชร์
  src/view.ts          เพิ่ม View.yours: string[], viewFor รับ string | readonly string[] | null
  src/load.ts          อ่าน Player.device (fallback เป็น p.id ใน online) และตรวจ settings
  src/wire.ts          PROTOCOL = 2, เพิ่ม addPlayer, leave.playerId?, และ as? บน WireAction
  test/*.test.ts       อัปเดต protocol-shape, wire, presence และเพิ่มเทสต์ multi-seat ใน core
packages/server/
  src/room.ts          Peer และ tokenHash ถือ string[] ของที่นั่ง, addPlayer, leave รายที่นั่ง/ยกเครื่อง, ตรวจสิทธิ์ as และ hostId
  src/snapshots.ts     อนุญาต tokenHash ร่วมกันเฉพาะที่นั่งที่มี device เดียวกัน
  test/*.test.ts       เพิ่มเทสต์ multi-seat room, สิทธิ์ข้ามเครื่อง, disconnect/resume ยกเครื่อง, snapshot, target leak
packages/client/
  src/app.tsx          ขยาย route ห้องรองรับ /r/:code/add, /r/:code/add/peg, /r/:code/peg/:seatId
  src/i18n.ts          เพิ่มข้อความ TH/EN สำหรับเพิ่ม/ลบคนในเครื่อง, กติกาเครื่องแชร์, Handoff ออนไลน์
  src/net/RoomScreen.tsx  จัดการหน้า AddHere, แก้หมากและลบที่นั่งเสริมรายคน, ส่ง shared ให้ Rules
  src/net/RoomGame.tsx    ใช้ view.yours สลับ Handoff vs CallerDesk, ส่ง activeSeat และ as ให้ action
  src/screens/Lobby.tsx   แสดงป้าย YOU ทุกที่นั่งของเครื่อง, ลิงก์แก้หมากรายที่นั่ง, ปุ่ม ADD HERE
  src/screens/JoinForm.tsx เพิ่ม AddHereForm (ตั้งชื่อ + เลือกตัวละครผู้เล่นร่วมเครื่อง)
  src/screens/Character.tsx รองรับปุ่มลบที่นั่งเสริม (onRemove) สำหรับที่นั่งที่เพิ่มบนเครื่องเดียวกัน
  src/screens/Rules.tsx   ล็อก PLACE = turns พร้อมคำอธิบายเมื่อห้องมีเครื่องแชร์
  src/screens/Handoff.tsx รองรับโหมดห้องออนไลน์ (แยกขั้น pick กับ clue, บังคับพิมพ์คำใบ้, นับถอยหลัง, เมนูเกม)
  src/screens/Play.tsx    ซ่อนกรอบเป้าหมายบนเครื่องแชร์ช่วงปักหมาก และปรับข้อความบอกตา
  src/screens/GameMenu.tsx กันเจ้าของห้องเตะ hostId ตัวเอง และปรับคำอธิบายปุ่มออกเมื่อแชร์เครื่อง
  src/play/summary.ts     placeProblem รับ seat ที่กำลังปักแทนการดูแต่ view.you
  test/*.test.ts          อัปเดตเลข protocol ในเทสต์ link และเพิ่มเทสต์สรุปตาปักหมาก
e2e/
  link-game.spec.ts    เพิ่ม E2E ทดสอบเล่นจริง: เครื่องเดียว 3 คน + ออนไลน์ 1 คน จนจบเกม ตรวจ layout และตรวจไม่รั่วเป้าหมาย
```

---

## ลำดับงาน (Tasks)

- [x] **Task 1 — Core (`@pocket-palette/core`)**: เพิ่ม `Player.device`, `sharesDevice`, `hasSharedDevice`, บวกเวลาผู้ใบ้ `+15s` บนเครื่องแชร์, ล็อก `place = 'turns'` เมื่อแชร์เครื่อง, ขยาย `viewFor` (`yours: string[]`), ขยับ `PROTOCOL = 2` และขยาย `wire.ts` (`addPlayer`, `as`, `leave.playerId`) พร้อม Unit Tests
- [x] **Task 2 — Server (`@pocket-palette/server`)**: ปรับ `Room` และ `readSavedRoom` ให้ 1 connection / 1 token ถือหลายที่นั่งได้ ตรวจสิทธิ์ `as` และ `hostId` จัดการ disconnect/grace/resume ยกเครื่อง และเขียน Unit Tests ของ `room`, `snapshots`, `leak`, `server`
- [x] **Task 3 — Client (`@pocket-palette/client`)**: เพิ่มการเพิ่ม/แก้หมาก/ลบผู้เล่นร่วมเครื่องใน Lobby, ล็อก `PLACE` ใน Rules, เชื่อม `Handoff` เข้ากับ `RoomGame` เมื่อผู้ใบ้อยู่บนเครื่องแชร์, ซ่อนเป้าหมายบน `Play` สำหรับเครื่องแชร์ และอัปเดต Unit Tests ของ client
- [x] **Task 4 — Verification & E2E (`e2e/`)**: เขียน Playwright E2E จำลอง **เครื่องเดียว 3 คน + ออนไลน์ 1 คน** ครบทั้งเข้าห้อง เพิ่มคน วาดหมาก ผลัดกันใบ้ (ทั้งฝั่งเครื่องแชร์ผ่านปุ่มกดค้าง และฝั่งคนออนไลน์ผ่าน CallerDesk) ผลัดกันปักหมาก เฉลย ตรวจ `leaks(frames)` = `[]` และ `expectSoundLayout` ทุกหน้าจอ แล้วรัน `npm run typecheck`, `npm test`, `npm run e2e`
