#!/usr/bin/env node
/**
 * Giữ cho Supabase (gói Free) không bị tạm ngưng vì 7 ngày không có hoạt động.
 * Mỗi lần chạy gửi một truy vấn đọc nhỏ (1 dòng) vào cơ sở dữ liệu qua REST API.
 *
 * Cần Node 18 trở lên (có sẵn fetch). Không cài thêm thư viện nào.
 *   node keepalive.js
 *
 * Lấy địa chỉ + khóa theo thứ tự: biến môi trường SUPABASE_URL / SUPABASE_ANON_KEY,
 * nếu không có thì đọc từ config.js của dự án (khóa anon là khóa công khai, vốn đã nằm trong web).
 */
const fs = require('fs');
const path = require('path');

function fromConfig() {
  try {
    const t = fs.readFileSync(path.join(__dirname, 'config.js'), 'utf8');
    const get = k => (t.match(new RegExp(k + '\\s*:\\s*["\']([^"\']+)["\']')) || [])[1];
    return { url: get('SUPABASE_URL'), key: get('SUPABASE_ANON_KEY') };
  } catch { return {}; }
}
const cfg = fromConfig();
const URL_ = (process.env.SUPABASE_URL || cfg.url || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_ANON_KEY || cfg.key || '';
// Bảng để đọc thử: có thể đổi bằng biến KEEPALIVE_TABLES="members,announcements"
const TABLES = (process.env.KEEPALIVE_TABLES || 'members,announcements').split(',').map(s => s.trim()).filter(Boolean);

if (!URL_ || !KEY || URL_.includes('YOUR-')) {
  console.error('Thiếu SUPABASE_URL / SUPABASE_ANON_KEY (đặt biến môi trường hoặc điền config.js).');
  process.exit(2);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const stamp = () => new Date().toISOString();

async function ping(table) {
  const res = await fetch(`${URL_}/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  const body = await res.text();
  return { status: res.status, body: body.slice(0, 160) };
}

(async () => {
  let ok = false;
  for (const table of TABLES) {
    for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
      try {
        const { status, body } = await ping(table);
        // 2xx: đọc được dữ liệu. 401/403 do RLS vẫn có nghĩa là truy vấn đã chạm tới Postgres,
        // nhưng ưu tiên bảng đọc được nên cứ thử tiếp bảng kế nếu chưa thành công.
        if (status >= 200 && status < 300) {
          console.log(`[${stamp()}] OK  ${table}: HTTP ${status}`);
          ok = true;
        } else {
          console.warn(`[${stamp()}] ${table}: HTTP ${status} ${body}`);
          if (status < 500) break;      // lỗi quyền/bảng không có: thử bảng khác, không cần thử lại
          await sleep(3000 * attempt);  // lỗi máy chủ: thử lại
        }
      } catch (e) {
        console.warn(`[${stamp()}] ${table}: lỗi mạng (lần ${attempt}) ${e.message}`);
        await sleep(3000 * attempt);
      }
    }
    if (ok) break;
  }
  if (!ok) { console.error(`[${stamp()}] Không đánh thức được Supabase.`); process.exit(1); }
})();
