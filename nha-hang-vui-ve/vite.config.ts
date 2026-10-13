import { defineConfig } from 'vite';

// Không dùng 6000: trình duyệt chặn cổng này (X11, ERR_UNSAFE_PORT).
export default defineConfig({
  server: {
    port: 6001,
    strictPort: true,
    // API chạy riêng (npm run dev:api); giữ nguyên Host để kiểm tra Origin chống CSRF hoạt động.
    proxy: { '/api': { target: 'http://127.0.0.1:6003', changeOrigin: false } },
  },
  preview: { port: 6002, strictPort: true },
});
