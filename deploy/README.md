# เอา Pocket Palette ขึ้น VPS

คู่มือนี้สำหรับเจ้าของ VPS ที่ใช้ terminal ได้ ทำตามแล้วจะได้เกมที่ `https://โดเมนของคุณ` เล่นเครื่องเดียวและเล่นออนไลน์ได้ทั้งคู่ ใบรับรอง https ออกและต่ออายุเอง

ทั้งชุดมีสองกล่อง (container):

- **game** — เซิร์ฟเวอร์ของเกม เสิร์ฟหน้าเว็บ และดูแลห้องออนไลน์ผ่าน WebSocket ไม่เปิดพอร์ตออกนอกเครื่อง
- **caddy** — รับพอร์ต 80 / 443 ขอใบรับรองจาก Let's Encrypt แล้วส่งต่อให้ game

## สิ่งที่ต้องมี

1. **โดเมนที่ชี้มาที่ VPS** — ระเบียน `A` (และ `AAAA` ถ้าใช้ IPv6) ของชื่อที่จะใช้ เช่น `play.example.com` ต้องชี้มาที่ IP ของ VPS ก่อนเริ่ม ไม่อย่างนั้นใบรับรองจะไม่ออก
2. **พอร์ต 80 และ 443 เปิดจากภายนอก** และยังไม่มีโปรแกรมอื่นใช้ (ถ้ามีเว็บเซิร์ฟเวอร์อยู่แล้ว ข้ามไปหัวข้อ [VPS มีเว็บเซิร์ฟเวอร์อยู่แล้ว](#vps-มีเว็บเซิร์ฟเวอร์อยู่แล้ว))
3. **Docker พร้อม Compose** — ตรวจด้วย `docker compose version` ถ้ายังไม่มี ติดตั้งตาม <https://docs.docker.com/engine/install/>
4. **โค้ดของเกมบน VPS** — `git clone` หรือคัดลอกทั้งโฟลเดอร์ขึ้นไป

เกมเบามาก: image ขนาดราว 260 MB และตอนไม่มีคนเล่นใช้หน่วยความจำราว 32 MB (วัดบนเครื่องที่ใช้พัฒนา) VPS ขนาดเล็กสุดก็รันได้ ขั้น build ครั้งแรกเป็นช่วงที่กินหน่วยความจำมากที่สุด

ถ้าใช้ไฟร์วอลล์ `ufw`:

```sh
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
```

## ครั้งแรก

```sh
cd deploy
cp .env.example .env
nano .env                      # แก้ DOMAIN ให้เป็นโดเมนของคุณ
docker compose up -d --build   # ครั้งแรกใช้เวลาสองสามนาที
```

ตรวจว่าขึ้นแล้ว:

```sh
docker compose ps                         # ทั้งสองบริการต้อง running และ game ต้อง healthy
curl https://โดเมนของคุณ/healthz           # ต้องได้คำว่า ok
```

จากนั้นเปิด `https://โดเมนของคุณ` ในเบราว์เซอร์ กด LINK สร้างห้อง แล้วลองเข้าจากมือถืออีกเครื่องด้วยรหัสห้อง

เกมเริ่มเองทุกครั้งที่ VPS รีบูต (`restart: unless-stopped`)

### ลองทั้งชุดก่อนขึ้นจริง

```sh
sh deploy/check.sh
```

สคริปต์นี้ build แล้วรันทั้งชุดที่ `https://localhost:8443` ตรวจหน้าเว็บ ห้องออนไลน์ผ่าน `wss://` และการกลับมาที่นั่งเดิมหลังรีสตาร์ต แล้วลบทุกอย่างที่สร้าง ไม่แตะพอร์ต 80 / 443 และไม่แตะห้องของเกมที่รันอยู่จริง ต้องมีแค่ Docker กับ `curl`

## อัปเดตรุ่นใหม่

```sh
git pull
cd deploy
docker compose up -d --build
```

เกมจะหยุดไม่กี่วินาที ห้องที่กำลังเล่นอยู่ถูกบันทึกไว้ก่อนหยุดและกลับมาเองหลังเริ่มใหม่ เครื่องของผู้เล่นจะขึ้น "กำลังต่อใหม่" แล้วต่อกลับเข้าที่นั่งเดิมเอง หน้าเว็บรุ่นใหม่จะถูกโหลดเองเมื่อผู้เล่นเปิดเกมครั้งถัดไป

## VPS มีเว็บเซิร์ฟเวอร์อยู่แล้ว

ถ้ามี nginx, Caddy หรือ Apache ใช้พอร์ต 80 / 443 อยู่แล้ว ไม่ต้องรันกล่อง caddy ของชุดนี้ ให้รันเฉพาะเกม ผูกไว้กับเครื่องตัวเองที่พอร์ต 8080 แล้วให้เว็บเซิร์ฟเวอร์ที่มีอยู่ส่งต่อมา

จากโฟลเดอร์รากของโค้ด:

```sh
docker build -f deploy/Dockerfile -t pocket-palette .
docker run -d --name pocket-palette --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v pocket-palette-data:/data pocket-palette
```

อัปเดตรุ่นใหม่ในแบบนี้: `git pull` แล้ว build ใหม่ด้วยคำสั่งแรก จากนั้น `docker stop pocket-palette && docker rm pocket-palette` แล้วรันคำสั่ง `docker run` เดิมอีกครั้ง (ห้องอยู่ใน volume `pocket-palette-data` จึงกลับมาเอง)

เว็บเซิร์ฟเวอร์ข้างหน้าต้องทำสามอย่าง: ส่งต่อ WebSocket, ส่งชื่อโดเมนเดิมมาใน `Host`, และบอก IP ของผู้เล่นใน `X-Forwarded-For` (เกมใช้ IP นี้จำกัดจำนวนห้องและการเชื่อมต่อต่อคน)

**nginx** — ใส่ในบล็อก `server` ของโดเมนที่มี https แล้ว:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

**Caddy** — Caddy ส่ง header ที่จำเป็นและ WebSocket ให้เองทั้งหมด:

```caddyfile
play.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

เกมต้องอยู่หลัง https เมื่อขึ้นจริง: การติดตั้งเป็นแอป การเล่นออฟไลน์ และการคัดลอกลิงก์ห้องด้วยปุ่มเดียว เบราว์เซอร์ให้ใช้เฉพาะบน https

## วางไว้ใต้โฟลเดอร์ย่อยของโดเมน

เกมใช้ลิงก์แบบสัมพัทธ์ทั้งหมด (รวมที่อยู่ของ WebSocket) จึงวางที่ `https://example.com/game/` ได้ โดยให้เว็บเซิร์ฟเวอร์ข้างหน้าตัดชื่อโฟลเดอร์ออกก่อนส่งต่อ

nginx (สังเกต `/` ท้าย `proxy_pass` ซึ่งเป็นตัวตัด `/game` ออก):

```nginx
location = /game { return 301 /game/; }
location /game/ {
    proxy_pass http://127.0.0.1:8080/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Caddy:

```caddyfile
example.com {
	redir /game /game/
	handle_path /game/* {
		reverse_proxy 127.0.0.1:8080
	}
}
```

## ดู log

```sh
docker compose logs -f game      # หรือ: docker logs -f pocket-palette
docker compose logs -f caddy     # เรื่องใบรับรองและการเชื่อมต่อจากภายนอก
```

log ของเกมมีแต่รหัสห้อง ชื่อไฟล์ และชนิดของข้อผิดพลาด ไม่มีชื่อผู้เล่น คำใบ้ รหัสลับของที่นั่ง หรือ IP

## ข้อมูลห้อง: สำรองและล้าง

ห้องที่กำลังเล่นถูกเขียนลง volume `pocket-palette_game-data` (ในแบบรันเฉพาะเกมคือ `pocket-palette-data`) เพื่อให้รีสตาร์ตแล้วเล่นต่อได้ ห้องที่ไม่มีใครเชื่อมต่อเกิน 30 นาทีถูกลบเอง เกมไม่มีบัญชีผู้ใช้และไม่เก็บอะไรถาวร จึงไม่มีอะไรที่จำเป็นต้องสำรอง

ถ้าอยากสำรองไว้:

```sh
docker run --rm -v pocket-palette_game-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/rooms.tgz -C /data .
```

ล้างทุกห้อง (ทุกเกมที่ค้างอยู่จบทันที):

```sh
cd deploy
docker compose down
docker volume rm pocket-palette_game-data
docker compose up -d
```

อย่าลบ volume `pocket-palette_caddy-data` ถ้าไม่จำเป็น ในนั้นคือใบรับรอง และ Let's Encrypt จำกัดจำนวนครั้งที่ขอใหม่ได้ต่อสัปดาห์

## ตัวเลือกทั้งหมด

ตั้งใน `deploy/.env`:

| ตัวแปร | ความหมาย |
| --- | --- |
| `DOMAIN` | ชื่อที่ผู้เล่นพิมพ์เพื่อเข้าเกม ต้องชี้มาที่ VPS นี้ |

ตัวเลือกของเซิร์ฟเวอร์เกม (ค่าใน image ตั้งไว้ให้แล้ว ปกติไม่ต้องแตะ ถ้าจะเปลี่ยน ใส่ใต้ `environment:` ของบริการ `game` ใน `compose.yaml` หรือ `-e ชื่อ=ค่า` ใน `docker run`):

| ตัวแปร | ค่าใน image | ความหมาย |
| --- | --- | --- |
| `PORT` | `8080` | พอร์ตที่เกมฟัง |
| `HOST` | `0.0.0.0` | ที่อยู่ที่เกมฟัง |
| `STATIC_DIR` | `/app/packages/client/dist` | หน้าเว็บที่ build แล้ว |
| `DATA_DIR` | `/data` | ที่เขียนห้องลงดิสก์ ถ้าเว้นว่าง ห้องอยู่ในหน่วยความจำอย่างเดียวและหายเมื่อรีสตาร์ต |
| `TRUST_PROXY` | `1` | เชื่อ header ของ proxy ข้างหน้าว่าใครเป็นคนขอ ตั้ง `0` เฉพาะเมื่อเปิดเกมสู่อินเทอร์เน็ตโดยตรงไม่ผ่าน proxy |
| `PP_GRACE_MS` | `30000` | ที่นั่งรอผู้เล่นที่การเชื่อมต่อหลุดนานเท่านี้ (มิลลิวินาที) |
| `PP_EXPIRE_MS` | `1800000` | ห้องที่ไม่มีใครเชื่อมต่อถูกเก็บไว้นานเท่านี้ (มิลลิวินาที) |
| `PP_LIMITS` | `default` | `off` ยกเลิกขีดจำกัดต่อ IP ใช้กับการทดสอบเท่านั้น อย่าตั้งบนเครื่องจริง |

## ปัญหาที่เจอบ่อย

**ใบรับรองไม่ออก / เบราว์เซอร์เตือนว่าไม่ปลอดภัย**
ดู `docker compose logs caddy` สาเหตุที่พบบ่อย: DNS ยังไม่ชี้มาที่ VPS (ตรวจด้วย `dig +short โดเมนของคุณ`), พอร์ต 80 หรือ 443 ถูกไฟร์วอลล์ของผู้ให้บริการ VPS ปิด, หรือมีโปรแกรมอื่นใช้พอร์ตนั้นอยู่ (`sudo ss -ltnp | grep -E ':(80|443) '`) ถ้าใช้ Cloudflare แบบ proxy (เมฆสีส้ม) ให้ตั้งโหมด SSL เป็น Full และเปิด WebSockets

**เข้าเว็บได้ แต่สร้างห้องหรือเข้าห้องไม่ได้ ("ต่อเซิร์ฟเวอร์ไม่ได้")**
WebSocket ไปไม่ถึงเกม ถ้าใช้เว็บเซิร์ฟเวอร์ของตัวเองข้างหน้า ตรวจว่ามีบรรทัด `Upgrade` / `Connection` ตามตัวอย่าง และ `Host` ถูกส่งมาเป็นชื่อโดเมนจริง (เกมปฏิเสธการเชื่อมต่อจากหน้าเว็บที่ชื่อโดเมนไม่ตรงกับที่มันถูกเรียก ด้วยรหัส 403) ทดสอบจาก VPS เอง: `curl -i http://127.0.0.1:8080/ws` ต้องได้ `426`

**ผู้เล่นหลุดทุกนาที**
proxy ข้างหน้าตัดการเชื่อมต่อที่เงียบ เกมส่งสัญญาณทุก 25 วินาที ถ้าตั้ง timeout ของ proxy ต่ำกว่านั้น ให้เพิ่ม (nginx: `proxy_read_timeout 75s;`)

**อัปเดตแล้วแต่ยังเห็นหน้าเก่า**
หน้าเว็บถูกเก็บไว้ในเครื่องเพื่อให้เล่นออฟไลน์ได้ และอัปเดตตัวเองเมื่อเปิดครั้งถัดไป ปิดแท็บแล้วเปิดใหม่หนึ่งครั้ง เครื่องที่ยังเป็นรุ่นเก่าเกินกว่าจะเข้าห้องได้จะเห็นข้อความ "เกมมีรุ่นใหม่แล้ว ปิดหน้านี้แล้วเปิดใหม่อีกครั้ง"

**"เซิร์ฟเวอร์รับไม่ไหวตอนนี้ รอสักครู่แล้วลองใหม่" ทั้งที่มีคนเล่นไม่กี่คน**
เกมจำกัดจำนวนห้องและการเชื่อมต่อต่อ IP ถ้า proxy ข้างหน้าไม่ส่ง `X-Forwarded-For` ผู้เล่นทุกคนจะดูเหมือนมาจาก IP เดียว (ของ proxy) ตรวจบรรทัดนั้นในตัวอย่าง nginx
