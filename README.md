# บัญชีรายรับ-รายจ่าย (PWA)

เว็บแอปบันทึกรายรับ-รายจ่าย ที่คำนวณค่าใช้จ่ายเฉลี่ยต่อวันตาม **รอบเงินเดือน** ของคุณ
(ไม่ใช่รอบปฏิทิน 1-31) พร้อมยกยอดคงเหลือข้ามรอบ

ติดตั้งลงหน้าจอโฮมได้เหมือนแอปจริง และ **ทำงานออฟไลน์ 100%** — ไม่มีการเรียก CDN
หรือฟอนต์จากภายนอกเลยแม้แต่ไฟล์เดียว

---

## 1. มีอะไรในโฟลเดอร์นี้

```
docs/                 ← โฟลเดอร์ที่เอาไป deploy (build เสร็จแล้ว พร้อมใช้)
  index.html
  app.js              React + โค้ดแอป (บันเดิลแล้ว minify แล้ว)
  styles.css          Tailwind ที่คอมไพล์แล้ว + ธีม + @font-face
  sw.js               service worker (สร้างอัตโนมัติ อย่าแก้มือ)
  manifest.webmanifest
  fonts/              Sarabun + Kanit เฉพาะ subset ไทย/ละติน ที่ใช้จริง (172 KB)
  icons/              ไอคอนแอป รวม maskable สำหรับ Android
  .nojekyll           กัน GitHub Pages เอาไฟล์ไปผ่าน Jekyll

src/                  ← ซอร์สโค้ด (แก้ที่นี่ แล้ว build ใหม่)
  App.jsx             ตัวแอปทั้งหมด
  main.jsx            entry + ลงทะเบียน service worker + ปุ่มติดตั้ง
  styles.css          Tailwind directives + ธีม + font-face
  index.html          เทมเพลต HTML
  sw.template.js      เทมเพลต service worker
  manifest.webmanifest

build.mjs             สคริปต์ build
serve.mjs             เซิร์ฟเวอร์ทดสอบในเครื่อง (จำลอง subpath แบบ GitHub Pages)
smoke-test.mjs        เทสว่า bundle เรนเดอร์ได้จริง
func-test.mjs         เทสการคำนวณรอบบัญชีด้วยข้อมูลจำลอง
```

ขนาดรวมทั้งแอป: **~410 KB** (โหลดครั้งเดียว หลังจากนั้นอยู่ในเครื่อง)

---

## 2. เอาขึ้น GitHub Pages

1. สร้าง repo ใหม่บน GitHub (public ก็ได้ ถ้าไม่อยากให้คนอื่นเห็นโค้ดให้ใช้ private —
   แต่ **private repo ใช้ GitHub Pages ไม่ได้ถ้าเป็นบัญชีฟรี**)

2. push ทั้งโฟลเดอร์นี้ขึ้นไป:
   ```bash
   git init
   git add .
   git commit -m "expense tracker pwa"
   git branch -M main
   git remote add origin https://github.com/<ชื่อคุณ>/<ชื่อ-repo>.git
   git push -u origin main
   ```

3. ไปที่ repo → **Settings** → **Pages**
   - Source: `Deploy from a branch`
   - Branch: `main` / โฟลเดอร์ `/docs` → **Save**

4. รอสัก 1-2 นาที จะได้ URL:
   ```
   https://<ชื่อคุณ>.github.io/<ชื่อ-repo>/
   ```

> path ในแอปเป็นแบบ relative (`./`) ทั้งหมด เลยทำงานได้เลยไม่ว่า repo จะชื่ออะไร
> ไม่ต้องแก้ base path

### ทางเลือกที่เร็วกว่า: Netlify Drop

ถ้าไม่อยากยุ่งกับ git — เข้า https://app.netlify.com/drop แล้วลากโฟลเดอร์ `docs`
ลงไปวาง ได้ URL ทันที (ต้องมีบัญชี Netlify ถึงจะเก็บ URL ไว้ถาวร)

---

## 3. ติดตั้งลงหน้าจอโฮม

**Android (Chrome)** — เปิด URL → จะมีปุ่ม "ติดตั้งเป็นแอป" โผล่มุมล่างซ้าย
หรือกดเมนู ⋮ → "ติดตั้งแอป" / "เพิ่มไปยังหน้าจอหลัก"

**iPhone (ต้องใช้ Safari เท่านั้น)** — เปิด URL ใน Safari → กดปุ่มแชร์ (□↑)
→ เลื่อนลงหา **"เพิ่มไปยังหน้าจอโฮม"** → เพิ่ม

> iOS รองรับ PWA ผ่าน Safari เท่านั้น ถ้าเปิดใน Chrome บน iPhone จะไม่มีตัวเลือกนี้

หลังติดตั้งแล้วเปิดจากไอคอนจะได้แบบเต็มจอ ไม่มีแถบ address bar และ **เปิดได้แม้ไม่มีเน็ต**

---

## 4. ข้อควรระวังเรื่องข้อมูล (สำคัญ)

ข้อมูลเก็บใน `localStorage` ของเบราว์เซอร์ **บนเครื่องนั้นๆ** แปลว่า:

- **ไม่ sync ข้ามเครื่อง** — มือถือกับคอมจะเป็นคนละชุดข้อมูล
  ถ้าจะย้ายให้ใช้ปุ่ม ⬇ → "ส่งออกไฟล์สำรอง (.json)" แล้วเอาไป "นำเข้าไฟล์สำรอง" อีกเครื่อง
- **ล้างข้อมูลเบราว์เซอร์ = ข้อมูลหาย** ถ้าเลือกล้าง site data ของโดเมนนี้
- **iOS**: ถ้าเปิดผ่าน Safari เฉยๆ (ไม่ได้ Add to Home Screen) ระบบ ITP จะลบ
  localStorage ถ้าไม่ได้เข้าเว็บติดต่อกันเกิน 7 วัน — **ติดตั้งลงหน้าจอโฮมแล้วจะไม่โดนลบ**
  อีกเหตุผลที่ควรติดตั้งเป็นแอป
- **แนะนำ**: กด export ไฟล์สำรองเก็บไว้ใน Google Drive เดือนละครั้ง

---

## 5. เวลามีเวอร์ชันใหม่

service worker จะเช็คอัตโนมัติตอนเปิดแอป ถ้าเจอของใหม่จะขึ้นแถบ
**"มีเวอร์ชันใหม่ [อัปเดต]"** ด้านบน กดแล้วจะรีโหลดเป็นเวอร์ชันใหม่ทันที
ข้อมูลใน localStorage ไม่หาย (คนละที่เก็บกับ cache)

---

## 6. แก้โค้ดแล้ว build ใหม่

```bash
npm install        # ครั้งแรกครั้งเดียว
npm run build      # -> อัปเดตโฟลเดอร์ docs/
git add . && git commit -m "update" && git push
```

ดูผลก่อน deploy:
```bash
npm run serve      # http://localhost:8080/app/
```
(เสิร์ฟใต้ `/app/` เพื่อจำลอง subpath ของ GitHub Pages — จะได้เจอปัญหา path ตั้งแต่ในเครื่อง)

รันเทส:
```bash
npm run test
```

`build.mjs` จะไล่สแกนไฟล์ใน `docs/` เอง แล้วสร้างรายการ precache กับเลขเวอร์ชัน
(hash ของทุกไฟล์) ใส่ `sw.js` ให้อัตโนมัติ — เพิ่มไฟล์ใหม่ใน `docs/` ได้เลย
ไม่ต้องไปแก้ service worker เอง

### จุดที่น่าจะอยากแก้บ่อย

| อยากแก้ | ไปที่ |
|---|---|
| หมวดหมู่รายรับ/รายจ่าย | `src/App.jsx` → `EXPENSE_CATS` / `INCOME_CATS` |
| สีธีม | `src/styles.css` → `:root` |
| ชื่อแอปบนหน้าจอโฮม | `src/manifest.webmanifest` → `short_name` |

---

## 7. หมายเหตุทางเทคนิค

- JSX คอมไพล์ตอน build ด้วย esbuild — **ไม่มี Babel รันในเบราว์เซอร์** (ตัดไปได้ ~1 MB)
- Tailwind คอมไพล์เป็น CSS จริงแค่ 19 KB ไม่ใช่ Play CDN
- กราฟโดนัท/แท่ง วาดเป็น SVG เอง ไม่ได้ใช้ chart library
- ไอคอนเป็น inline SVG ไม่ได้ใช้ icon library
- ฟอนต์ตัดเหลือเฉพาะ subset `thai` + `latin` ตามน้ำหนักที่ใช้จริง พร้อม `unicode-range`
  ให้เบราว์เซอร์โหลดเฉพาะไฟล์ที่ต้องใช้
- service worker ใช้กลยุทธ์ cache-first + app-shell, ตอน install ดึงไฟล์ด้วย
  `cache: 'reload'` กันหยิบไฟล์เก่าจาก HTTP cache
