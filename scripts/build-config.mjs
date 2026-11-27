// Sinh public/js/config.js từ biến môi trường.
// Local: đọc từ file .env (nếu có). Vercel / Docker: biến môi trường có sẵn.
// Chạy: node scripts/build-config.mjs   (npm run dev / npm run build gọi tự động)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const MAP = {
  apiKey: 'FIREBASE_API_KEY',
  authDomain: 'FIREBASE_AUTH_DOMAIN',
  databaseURL: 'FIREBASE_DATABASE_URL',
  projectId: 'FIREBASE_PROJECT_ID',
  storageBucket: 'FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'FIREBASE_MESSAGING_SENDER_ID',
  appId: 'FIREBASE_APP_ID'
};
const REQUIRED = ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_DATABASE_URL', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'];

const missing = REQUIRED.filter(k => !process.env[k]);
const out = join(root, 'public', 'js', 'config.js');
if (missing.length) {
  const msg = `Thiếu biến môi trường: ${missing.join(', ')}. Local: thêm vào .env (xem .env.example). Vercel: Project Settings → Environment Variables.`;
  // Không làm hỏng bản build trên Vercel: build hỏng = không có deployment = lỗi 404 DEPLOYMENT_NOT_FOUND.
  // Trang vẫn được deploy và tự báo "Chưa cấu hình Firebase"; chỉ dừng hẳn khi gọi với --strict.
  if (process.argv.includes('--strict')) {
    console.error('✖ ' + msg);
    process.exit(1);
  }
  console.warn('⚠ ' + msg + '\n  → Trang chính sẽ báo "Chưa cấu hình Firebase"; test.html vẫn chạy bình thường.');
  writeFileSync(out, '// Chưa cấu hình Firebase. Xem README.\nwindow.FIREBASE_CONFIG = null;\n');
} else {
  const cfg = {};
  for (const [k, env] of Object.entries(MAP)) if (process.env[env]) cfg[k] = process.env[env];
  writeFileSync(out, '// Sinh tự động bởi scripts/build-config.mjs — KHÔNG sửa tay, KHÔNG commit.\nwindow.FIREBASE_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n');
  console.log('✔ Đã tạo public/js/config.js cho project ' + cfg.projectId);
}
