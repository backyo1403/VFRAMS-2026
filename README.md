# vna-o-chu-hanh-trinh

> Trò chơi ô chữ thời gian thực cho sự kiện Vietnam Airlines: một màn hình trình chiếu, một điện thoại quản trò và điện thoại của người chơi, đồng bộ qua **Firebase Realtime Database**, deploy tĩnh trên **Vercel**.

- **Trình chiếu** (`/#display`): ô chữ 12 hàng ngang, câu hỏi, đồng hồ 60 giây, bảng người chơi và người đúng nhanh nhất, mã QR để vào chơi.
- **Quản trò** (`/#admin`, cần mã PIN): mở câu hỏi ngẫu nhiên, mở đáp án, tạm dừng, chấm lại, xử lý yêu cầu giải hàng dọc (Đúng → kết thúc, Sai → loại người đó).
- **Người chơi** (`/#player`): nhập tên, gõ đáp án, nút đỏ xin giải hàng dọc.

Giờ và thời gian trả lời đều tính theo **đồng hồ máy chủ Firebase**, nên mọi màn hình chạy cùng một đồng hồ và thứ tự "nhanh nhất" là công bằng.

---

## Thử ngay, không cần Firebase

Bấm đúp **`public/test.html`** (Chrome / Edge). Một trang sẽ hiện cùng lúc màn trình chiếu, quản trò và 3 người chơi. Mã quản trò khi thử: **`VNA2026`**.

Nếu trình duyệt chặn khi mở file trực tiếp, chạy máy chủ local (xem dưới) rồi mở <http://localhost:3000/test.html>.

## Chạy local

Cần Node.js 18 trở lên. Project không có gói phụ thuộc nào, nên không cần `npm install`.

```bash
cp .env.example .env      # Windows: copy .env.example .env  — rồi điền cấu hình Firebase
npm run dev               # http://localhost:3000
```

`npm run dev` sinh `public/js/config.js` từ `.env`, rồi phục vụ thư mục `public/`.

## Test

```bash
npm test
```

Test logic lõi trong `public/js/core/` (chuẩn hoá đáp án, bố cục ô chữ, tính điểm, thời gian tạm dừng, hàng chờ xin giải) bằng `node --test`.

---

## Thiết lập Firebase (một lần)

1. Vào <https://console.firebase.google.com>, chọn **Add project**.
2. **Build → Realtime Database → Create database**, chọn vùng (ví dụ `europe-west1` cho Amsterdam), bắt đầu ở **locked mode**.
3. **Build → Authentication → Get started → Sign-in method**, bật **Anonymous**.
4. **Project settings → General → Your apps**, thêm ứng dụng **Web** (`</>`). Copy các giá trị `firebaseConfig` vào `.env`:

   | Biến | Lấy từ `firebaseConfig` |
   |---|---|
   | `FIREBASE_API_KEY` | `apiKey` |
   | `FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `FIREBASE_DATABASE_URL` | `databaseURL` (dạng `https://…firebasedatabase.app`) |
   | `FIREBASE_PROJECT_ID` | `projectId` |
   | `FIREBASE_STORAGE_BUCKET` | `storageBucket` |
   | `FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `FIREBASE_APP_ID` | `appId` |

5. **Đưa luật bảo mật lên.** Trong **Realtime Database → Rules**, dán nội dung file [`firebase/database.rules.json`](firebase/database.rules.json), rồi bấm **Publish**. Hoặc dùng CLI:
   ```bash
   cp .firebaserc.example .firebaserc   # sửa project id
   npx firebase-tools login
   npm run deploy:rules
   ```
6. **Đặt mã quản trò.** Trong **Realtime Database → Data**, bấm `+` ở gốc để thêm:
   ```
   config
     └─ adminPin : "VNA2026"     ← đổi thành mã riêng của bạn, VIẾT HOA
   ```
   Không ai đọc được mã này từ trình duyệt; luật chỉ cho ghi `game/` khi mã khớp. Đổi mã sẽ đăng xuất mọi máy quản trò cũ.

> Cấu hình web của Firebase (`apiKey`…) không phải bí mật: ai mở trang cũng thấy. Phần bảo vệ dữ liệu nằm ở **rules** và **mã quản trò**. Project vẫn giữ cấu hình ngoài Git (`.env`, `public/js/config.js` nằm trong `.gitignore`) để mỗi môi trường dùng một project Firebase riêng.

## Đưa lên GitHub

```bash
git init
git add .
git commit -m "Ô chữ hành trình - Vietnam Airlines"
git branch -M main
git remote add origin https://github.com/<tai-khoan>/vna-o-chu-hanh-trinh.git
git push -u origin main
```

## Deploy Vercel

1. <https://vercel.com/new>, chọn **Import** repo vừa push.
2. **Framework Preset: Other**. Các lệnh build đã có sẵn trong `vercel.json` (`npm run build`, thư mục xuất bản `public`).
3. **Environment Variables**: thêm đủ 7 biến `FIREBASE_*` như trong `.env`.
4. Bấm **Deploy**. Nếu quên biến nào, trang vẫn lên nhưng báo "Chưa cấu hình Firebase". Khi đó thêm biến rồi vào **Deployments → … → Redeploy** (biến môi trường chỉ có hiệu lực từ lần deploy sau).
5. Thêm tên miền Vercel (ví dụ `vna-o-chu.vercel.app`) vào **Firebase → Authentication → Settings → Authorized domains**.

Mỗi lần `git push` lên `main`, Vercel sẽ tự deploy lại.

## (Dự phòng) Đóng container

```bash
docker build -t vna-o-chu-hanh-trinh .
docker run --rm -p 8080:8080 --env-file .env -e PORT=8080 vna-o-chu-hanh-trinh
```

`CMD` trong Dockerfile là `npm start`, giống hệt lệnh chạy local.

---

## Ngày sự kiện

1. Máy chiếu: mở `https://<ten-mien>/#display`, bấm F11 để toàn màn hình.
2. Điện thoại quản trò: mở `https://<ten-mien>/#admin`, nhập mã. **Giữ màn hình luôn sáng.** Máy này tự mở đáp án khi hết giờ và tự tạm dừng khi có người xin giải hàng dọc.
3. Người chơi quét mã QR trên màn chiếu (sau câu hỏi đầu tiên mã nằm ở góc trên phải), hoặc mở `https://<ten-mien>/#player`.
4. Trước khi bắt đầu, bấm **Reset game** trên máy quản trò: xoá kết quả và toàn bộ người chơi chạy thử, mọi người đăng ký lại từ đầu.

**Xin giải hàng dọc:** chỉ bấm được **giữa hai câu hỏi** (sau khi hết giờ, trước khi quản trò mở câu tiếp theo), không bấm được khi đang có câu hỏi. Mỗi lần chỉ **một** người được bấm (máy chủ nhận người bấm đầu tiên, nút của mọi người khác tự khóa). Quản trò chấm **SAI** thì người đó bị loại và nút mở lại cho người khác; chấm **ĐÚNG** thì màn chiếu báo tên người giải (chưa lộ từ khóa) và trò chơi **tiếp tục** đến hết 12 hàng ngang. Chấm xong (đúng hay sai), màn chiếu về màn hình chờ cho tới khi quản trò mở câu tiếp theo. Từ khóa chỉ được công bố khi quản trò bấm **Kết thúc**.

**Luật tính điểm:** trả lời đúng được số điểm bằng số giây còn lại trên đồng hồ lúc gửi (tối đa 60, tối thiểu 0); sai được 0. Thời gian tạm dừng không bị tính. Bảng bên phải màn chiếu vẫn ghi người đúng nhanh nhất mỗi hàng. Đáp án được so không dấu và bỏ khoảng trắng. Câu 12 chấp nhận cả "11".

## Cấu trúc

```
public/                     # toàn bộ trang web tĩnh (Vercel phục vụ thư mục này)
  index.html                # trang chính: Firebase
  test.html                 # trang thử: 5 màn hình cùng lúc, dữ liệu trong trình duyệt
  css/style.css
  img/                      # logo trắng, ảnh A350, ảnh khoang khách
  vendor/qrcode.js          # thư viện mã QR (MIT)
  js/
    core/questions.js       # ⇦ câu hỏi, đáp án, từ khóa, luật điểm
    core/game-logic.js      # logic thuần: chấm, tính điểm, đồng hồ (có test)
    backend/firebase.js     # Realtime Database + Anonymous Auth
    backend/local.js        # backend giả lập cho test.html
    app.js                  # giao diện 3 màn hình
    config.js               # SINH TỰ ĐỘNG từ .env, không commit
firebase/database.rules.json  # luật bảo mật Realtime Database
scripts/build-config.mjs    # .env / biến môi trường → public/js/config.js
scripts/serve.mjs           # máy chủ tĩnh local (không cần cài gói)
tests/                      # node --test
vercel.json · firebase.json · Dockerfile · .env.example
```

## Đổi câu hỏi

Sửa `public/js/core/questions.js`: mỗi câu có `q` (câu hỏi), `a` (đáp án có dấu), `k` (vị trí chữ thuộc hàng dọc, đếm từ 1 và bỏ khoảng trắng), `alt` (cách viết khác vẫn tính đúng). Sửa xong, chạy `npm test` để kiểm tra các chữ hàng dọc có ghép đúng thành `keyword` hay không.
