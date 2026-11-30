import { defineConfig } from 'vite';

// Không dùng 6000: trình duyệt chặn cổng này (X11, ERR_UNSAFE_PORT).
export default defineConfig({
  server: {
    host: '127.0.0.1', // IPv4 cố định: tránh lỗi localhost chỉ bind [::1]
    port: 6001,
    strictPort: true,
    // API chạy riêng (npm run dev:api); giữ nguyên Host để kiểm tra Origin chống CSRF hoạt động.
    proxy: { '/api': { target: 'http://127.0.0.1:6003', changeOrigin: false } },
  },
  preview: { port: 6002, strictPort: true },
  build: {
    // Tách three.js thành file riêng: ít đổi giữa các bản nên trình duyệt giữ cache lâu.
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
    chunkSizeWarningLimit: 700,
  },
});
