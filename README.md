# Pocket Palette

เกมปาร์ตี้ "ใบ้คำ ทายสี" สำหรับ 3–8 คน หน้าตาแบบเครื่องเกมพกพาจอเขียว เล่นบนเว็บ

- เอกสารออกแบบ: [docs/2026-12-05-pocket-palette-design.md](docs/2026-12-05-pocket-palette-design.md)
- แผนลงมือสร้าง: [docs/superpowers/plans/](docs/superpowers/plans/)
- ซอร์ส concept art: [docs/concept-art/](docs/concept-art/)

## โครงสร้าง

| โฟลเดอร์ | หน้าที่ |
|---|---|
| `packages/core` | กติกาเกมล้วน ๆ (ไม่แตะ DOM หรือเครือข่าย) ใช้ร่วมกันทั้งเล่นเครื่องเดียวและออนไลน์ |

## คำสั่ง

ต้องใช้ Node.js 22 ขึ้นไป

```bash
npm install
npm test            # unit test ทั้งหมด
npm run typecheck   # ตรวจชนิดข้อมูล
```
