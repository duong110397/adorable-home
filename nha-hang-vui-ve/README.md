# 🍜 Nhà Hàng Vui Vẻ (web)

Game quản lý nhà hàng chạy trên trình duyệt, lấy cảm hứng từ các game nhà hàng trên Zing Me ngày xưa.
Toàn bộ code và hình ảnh (emoji) là bản tự viết mới, không dùng tài nguyên của game gốc.
Nhân vật 3D: [Mini Characters](https://kenney.nl/assets/mini-characters-1) của Kenney (CC0), đặt trong `public/models/kenney-mini/`.

## Chạy bằng Docker (khuyên dùng)

```bash
docker compose up -d --build   # http://localhost:6001
```

- `web`: nginx phục vụ game và chuyển `/api` sang `api`.
- `api`: Node.js (Fastify) + SQLite, dữ liệu nằm trong volume `game-data`, nên build lại hay xóa container vẫn còn.
  **Đừng chạy `docker compose down -v`**: lệnh này xóa luôn volume, mất hết tài khoản và tiến trình.
- Khi đưa lên mạng thật, chạy sau HTTPS và đặt `COOKIE_SECURE: "true"` trong `compose.yaml`.

## Phát triển

```bash
npm install
npm run dev:api   # API ở http://127.0.0.1:6003 (database ở ./data/game.db)
npm run dev       # game ở http://localhost:6001, tự chuyển /api sang API
npm test          # test logic game + API
npm run build     # build web (dist/) và API (dist-server/)
```

## Tài khoản và lưu tiến trình

- Đăng nhập bằng tên đăng nhập + mật khẩu. Mật khẩu băm bằng scrypt (N=2^17, r=8, p=1), mỗi tài khoản một salt riêng.
- Phiên đăng nhập là token ngẫu nhiên trong cookie `HttpOnly; SameSite=Strict`. Database chỉ lưu SHA-256 của token. Phiên hết hạn sau 30 ngày không dùng.
- Chống CSRF bằng cách kiểm tra `Origin`. Giới hạn số lần thử đăng nhập/đăng ký.
- Tiến trình lưu lên server mỗi 15 giây, sau mỗi thao tác và khi đóng tab. Server kiểm tra dữ liệu bằng chính bộ kiểm tra của game.
  Dùng `revision` để thiết bị cũ không ghi đè tiến trình mới hơn.
- Trình duyệt giữ thêm một bản dự phòng; nếu lần trước chưa kịp đồng bộ thì lần đăng nhập sau tự khôi phục bản mới hơn.

## Cấu trúc

```
src/
  game/          # Logic thuần, không đụng DOM, test được
    data.ts        món ăn, đồ vật, nhân viên
    state.ts       kiểu GameState (nhân viên, khách, nhiệm vụ) và state khởi tạo
    grid.ts        lưới, cửa ra vào, tìm đường BFS
    actions.ts     hành động người chơi (pure, trả về ActionResult)
    engine.ts      vòng mô phỏng bước cố định 100ms, bù tiến trình tối đa 30 phút
    sim/           khách (đến, gọi món, ăn, bỏ về), đầu bếp, phục vụ
    save.ts        lưu/đọc localStorage, kiểm tra dữ liệu
  ui/            # Giao diện HTML: thanh trên, bảng điều khiển, hộp thoại
    three/         cảnh 3D (Three.js): nội thất, mặt tiền, đường phố; bấm để thao tác, kéo để xoay
  net/           # Gọi API, đồng bộ tiến trình lên server
  shared/        # Kiểu dữ liệu API dùng chung cho trình duyệt và server
  game-app.ts    # Vòng chơi: tick, xử lý click, lưu
  main.ts        # Khởi động: kiểm tra đăng nhập → tải tiến trình → vào game
server/          # API: tài khoản, phiên đăng nhập, lưu tiến trình (SQLite)
```
