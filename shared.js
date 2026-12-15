const cfg = window.APP_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// Chuẩn hóa để so sánh: chữ thường, bỏ dấu, đ → d, gộp khoảng trắng. (Chữ thường trước khi đổi đ để "Đ" hoa cũng được xử lý.)
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
// Giữ dấu (chỉ đưa về dạng gõ sẵn NFC, chữ thường): để ưu tiên người trùng cả dấu khi người dùng có gõ dấu
const fold = s => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
// Tìm thành viên theo tên: không cần dấu, gõ nhiều từ không cần đúng thứ tự (mỗi từ khớp ở bất kỳ đâu trong tên hoặc tên húy).
// Kết quả xếp theo độ khớp: trùng cả tên > trùng tên gọi (từ cuối) > gõ có dấu và khớp dấu > khớp đầu từ; bằng điểm thì giữ thứ tự của danh sách truyền vào.
function searchMembers(list, q) {
  const k = norm(q); if (!k) return list;
  const toks = k.split(' '), qf = fold(q), qft = qf.split(' ');
  const out = [];
  for (const m of list) {
    const name = norm(m.full_name), all = name + ' ' + norm(m.alias_name);
    if (!toks.every(t => all.includes(t))) continue;
    const w = name.split(' '), fn = fold(m.full_name), fw = fn.split(' ');
    let s = 0;
    if (name === k) s += 100;
    if (w[w.length - 1] === toks[toks.length - 1]) s += 40;                         // trùng tên gọi (từ cuối)
    if (fw[fw.length - 1] === qft[qft.length - 1]) s += 30;                         // ...và trùng cả dấu
    if (fn.includes(qf)) s += 25; else if (qft.every(t => fn.includes(t))) s += 10;  // khớp cả dấu
    if (toks.every(t => w.some(x => x.startsWith(t)))) s += 20;                      // khớp đầu từ
    if (name.startsWith(k)) s += 5;
    out.push({ m, s });
  }
  return out.sort((a, b) => b.s - a.s).map(x => x.m);   // sort ổn định: bằng điểm giữ nguyên thứ tự cũ
}
if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('YOUR-')) {
  document.body.innerHTML = '<p style="padding:24px">Chưa kết nối Supabase. Mở <b>config.js</b> và điền SUPABASE_URL, SUPABASE_ANON_KEY.</p>';
  throw new Error('Thiếu cấu hình Supabase');
}
const sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
const S = { M: [], PC: [], MR: [], role: null, user: null };
const canEdit = () => ['admin', 'editor'].includes(S.role);

async function run(p) {
  const { data, error } = await p;
  if (error) { alert('Lỗi: ' + error.message); throw error; }
  return data;
}
async function fetchAll(table) {
  let out = [], from = 0;
  for (;;) {
    const d = await run(sb.from(table).select('*').range(from, from + 999));
    out = out.concat(d);
    if (d.length < 1000) return out;
    from += 1000;
  }
}
async function loadAll() {
  [S.M, S.PC, S.MR] = await Promise.all([fetchAll('members'), fetchAll('parent_child'), fetchAll('marriages')]);
}
const get = id => S.M.find(m => m.id === id);
const parentsOf = id => S.PC.filter(p => p.child_id === id).map(p => p.parent_id);
const spousesOf = id => S.MR.filter(r => r.spouse1_id === id || r.spouse2_id === id).map(r => r.spouse1_id === id ? r.spouse2_id : r.spouse1_id);
const marriedIn = m => !parentsOf(m.id).length && spousesOf(m.id).some(s => parentsOf(s).length);
// Năm sinh: lấy từ ngày sinh đầy đủ, nếu không có thì dùng birth_year (người chỉ biết năm)
const birthY = m => m.birth_date ? +m.birth_date.slice(0, 4) : (m.birth_year || null);
const bkey = m => m.birth_date || (m.birth_year ? `${m.birth_year}-00-00` : '9');
const byBirth = (a, b) => bkey(a).localeCompare(bkey(b));
// Thứ tự anh chị em: nếu đã xếp tay (members.sib_ord) thì theo đó, người chưa xếp đứng sau, rồi mới theo ngày/năm sinh.
// Dùng cho trường hợp không biết năm sinh nên không so được ai là anh, ai là em.
const sibKey = m => m.sib_ord == null ? 1e9 : +m.sib_ord;
const bySib = (a, b) => sibKey(a) - sibKey(b) || byBirth(a, b);
function kidsOf(id) {
  const ids = [id, ...spousesOf(id)];
  const set = new Set(S.PC.filter(p => ids.includes(p.parent_id)).map(p => p.child_id));
  return [...set].map(get).filter(Boolean).sort(bySib).map(m => m.id);
}


const fmt = d => d ? d.split('-').reverse().join('/') : '';
const yr4 = d => d ? d.slice(0, 4) : '?';
// Đã mất = có ngày mất, hoặc có ngày giỗ âm lịch, hoặc được đánh dấu "đã mất" (chưa rõ ngày)
const isDead = m => !!(m.death_date || m.death_lunar || m.death_year || m.deceased);
const yrs = m => {
  const p = parseLunar(m.death_lunar);
  const dy = m.death_date ? yr4(m.death_date) : (m.death_year ? String(m.death_year) : (p && p.y ? String(p.y) : null));
  const by = birthY(m);
  if (dy) return `${by ?? '?'} – ${dy}`;
  if (isDead(m)) return by ? `${by} – ?` : '';
  return by ? `s. ${by}` : '';
};
// Cột mới (death_year, dinh): chỉ gửi lên khi CSDL đã có cột, để bản chưa chạy update-dinh.sql vẫn lưu được các trường cũ
const hasCol = c => !S.M.length || c in S.M[0];
const NEED_SQL = 'Cơ sở dữ liệu chưa có cột mới. Mở Supabase → SQL Editor, chạy lệnh trong file update-dinh.sql rồi thử lại.';
const NEED_SQL_APPROVAL = 'Chưa có bảng thông báo / đề xuất thành viên. Mở Supabase → SQL Editor, chạy lệnh trong file update-approval.sql rồi thử lại.';
// Như run() nhưng báo lỗi dễ hiểu khi chưa chạy update-approval.sql
async function runA(p) {
  const { data, error } = await p;
  if (error) { alert(/does not exist|schema cache|relation/i.test(error.message) ? NEED_SQL_APPROVAL : 'Lỗi: ' + error.message); throw error; }
  return data;
}
const NEED_SQL_ORD = 'Chưa có cột thứ tự. Mở Supabase → SQL Editor, chạy lệnh trong file update-order.sql rồi thử lại.';
// Năm sinh khi chỉ biết năm: bỏ trống được; nếu đã có ngày sinh đầy đủ thì năm lấy từ ngày đó
function readBirthYear(raw, birthIso) {
  if (birthIso) return { y: null };
  const v = String(raw ?? '').trim(); if (!v) return { y: null };
  const y = +v;
  if (!/^\d{4}$/.test(v) || y < 1000 || y > new Date().getFullYear()) return { err: 'Năm sinh cần là số 4 chữ số hợp lý, ví dụ 1950. Có thể để trống nếu chưa rõ.' };
  return { y };
}
// Năm mất (dương lịch) khi chỉ biết năm: bỏ trống được; nếu đã có ngày mất đầy đủ thì năm lấy từ ngày đó
function readDeathYear(raw, birthIso, deathIso) {
  if (deathIso) return { y: null };
  const v = String(raw ?? '').trim(); if (!v) return { y: null };
  const y = +v;
  if (!/^\d{4}$/.test(v) || y < 1000 || y > new Date().getFullYear()) return { err: 'Năm mất cần là số 4 chữ số hợp lý, ví dụ 1975. Có thể để trống nếu chưa rõ.' };
  if (birthIso && y < +String(birthIso).slice(0, 4)) return { err: 'Năm mất không thể trước năm sinh.' };
  return { y };
}
// Suất đinh: mặc định là nam còn sống, sinh ra trong họ (không tính con rể). Mỗi người có thể được thêm/bỏ riêng qua members.dinh (true = thêm, false = bỏ, null = theo mặc định)
const dinhAuto = m => m.gender === 'male' && !isDead(m) && !marriedIn(m);
const isDinh = m => !isDead(m) && (m.dinh == null ? dinhAuto(m) : !!m.dinh);
// Vị trí mộ: dán link Google Maps, tọa độ "21.03, 105.85" hoặc địa chỉ → link mở Google Maps
function mapUrl(v) {
  v = (v || '').trim(); if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const c = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(v);
  if (c) return `https://www.google.com/maps?q=${c[1]},${c[2]}`;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v);
}
// Lấy tọa độ [lat, lng] từ ô vị trí mộ (tọa độ thuần hoặc link Google Maps dài). Link rút gọn / địa chỉ → null.
function coordsOf(v) {
  v = (v || '').trim(); if (!v) return null;
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const ok = r => { const a = +r[1], b = +r[2]; return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [a, b] : null; };
  let r;
  if ((r = new RegExp(`^${N}\\s*[, ]\\s*${N}$`).exec(v))) return ok(r);
  if ((r = new RegExp(`!3d${N}!4d${N}`).exec(v))) return ok(r);
  if ((r = new RegExp(`@${N},${N}`).exec(v))) return ok(r);
  if ((r = new RegExp(`[?&](?:q|ll|query|destination)=${N}(?:,|%2C)${N}`, 'i').exec(v))) return ok(r);
  return null;
}
const graveLink = v => {
  const u = mapUrl(v); if (!u) return '';
  return `<a href="${esc(u)}" target="_blank" rel="noopener">Mở trên Google Maps</a>` + (coordsOf(v) ? '' : ' · <span class="mute">chưa có tọa độ nên chưa hiện trên bản đồ chung</span>');
};
// Điền tọa độ vị trí hiện tại (dùng khi đang đứng tại mộ)
function useHere(input) {
  if (!navigator.geolocation) return alert('Thiết bị không hỗ trợ định vị.');
  navigator.geolocation.getCurrentPosition(p => { input.value = `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`; input.dispatchEvent(new Event('input')); },
    () => alert('Không lấy được vị trí. Hãy cho phép trang web truy cập vị trí.'), { enableHighAccuracy: true, timeout: 15000 });
}
// Ảnh tải lên có 2 bản: "<id>-<ts>.jpg" (600px) và "<id>-<ts>_t.jpg" (160px)
const thumbOf = u => /\/avatars\/[^/?]+-\d+\.jpg(\?.*)?$/.test(u) ? u.replace(/\.jpg(\?.*)?$/, '_t.jpg') : null;
// Hoa sen: biểu tượng người đã mất
const lotus = (s = 16) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="#e8678a" role="img" aria-label="Đã mất"><path d="M12 3.5c2.3 2.7 2.9 6 0 9.8-2.9-3.8-2.3-7.1 0-9.8zM4.5 8.5c3.3.2 6 2.7 7 6.8-3.6.2-6.4-1.9-7-6.8zm15 0c-3.3.2-6 2.7-7 6.8 3.6.2 6.4-1.9 7-6.8zM3.5 16.5c2.8 2.6 5.4 3.5 8.5 3.5s5.7-.9 8.5-3.5c-3.6-.7-5.6.6-8.5.6s-4.9-1.300-8.500-.600z"/></svg>`;
// Ảnh đại diện nằm trong khung tròn (khung vẽ đè lên viền ảnh)
const avatarHTML = (m, size = 44) => `<span class="avf" style="--s:${size}px">${avatarInner(m, size)}</span>`;
function avatarInner(m, size = 44) {
  const st = `width:${size}px;height:${size}px`;
  if (m.avatar_url) {
    const t = size <= 80 ? thumbOf(m.avatar_url) : null;   // ảnh nhỏ → dùng bản thu nhỏ; ảnh cũ chưa có bản nhỏ thì tự quay về ảnh gốc
    return `<img class="ava" style="${st}" src="${esc(t || m.avatar_url)}" ${t ? `data-full="${esc(m.avatar_url)}" onerror="this.onerror=null;this.src=this.dataset.full" ` : ''}alt="" loading="lazy" decoding="async">`;
  }
  const ch = (m.full_name || '?').trim().split(/\s+/).pop().charAt(0).toUpperCase();
  return `<div class="ava ph ${m.gender === 'female' ? 'f' : ''}" style="${st};font-size:${Math.round(size * .42)}px">${esc(ch)}</div>`;
}
async function resizeImage(file, max = 600) {
  const bmp = await createImageBitmap(file);
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', .85));
}
async function uploadAvatar(id, file) {
  const [blob, thumb] = await Promise.all([resizeImage(file, 600), resizeImage(file, 160)]);
  const base = `${id}-${Date.now()}`;
  await run(sb.storage.from('avatars').upload(`${base}.jpg`, blob, { contentType: 'image/jpeg', upsert: true }));
  await sb.storage.from('avatars').upload(`${base}_t.jpg`, thumb, { contentType: 'image/jpeg', upsert: true });   // lỗi bản nhỏ không chặn việc lưu, giao diện tự dùng ảnh gốc
  return sb.storage.from('avatars').getPublicUrl(`${base}.jpg`).data.publicUrl;
}

// Xóa ảnh cũ trong kho: đường dẫn lấy từ link công khai; ảnh nhỏ có đuôi _t.jpg. Lỗi bị bỏ qua (ảnh thừa không ảnh hưởng hoạt động).
const avatarPath = u => (/\/avatars\/([^/?]+\.jpg)(\?.*)?$/.exec(u || '') || [])[1] || null;
async function removeAvatarFiles(url) {
  const p = avatarPath(url); if (!p) return;
  try { await sb.storage.from('avatars').remove([p, p.replace(/\.jpg$/, '_t.jpg')]); } catch (e) { console.warn('Không xóa được ảnh cũ', e); }
}
// Tìm tệp trong kho ảnh mà không thành viên nào còn dùng (cần S.M đã tải đủ)
async function findOrphanAvatars() {
  if (!S.M.length) throw new Error('Chưa tải dữ liệu thành viên');
  const used = new Set(S.M.map(m => avatarPath(m.avatar_url)).filter(Boolean).flatMap(p => [p, p.replace(/\.jpg$/, '_t.jpg')]));
  let all = [], off = 0;
  for (;;) {
    const { data, error } = await sb.storage.from('avatars').list('', { limit: 1000, offset: off });
    if (error) throw error;
    all = all.concat(data);
    if (data.length < 1000) break;
    off += 1000;
  }
  const files = all.filter(f => f.id).map(f => ({ name: f.name, size: f.metadata?.size || 0 }));
  return { total: files.length, orphans: files.filter(f => !used.has(f.name)) };
}

// Đăng nhập + kiểm tra quyền. isPublic: ai cũng xem được, đăng nhập chỉ để chỉnh sửa.
function start(onReady, allowed, isPublic) {
  const box = $('login'), modal = box.tagName === 'DIALOG';
  box.innerHTML = `<h2>Đăng nhập</h2>
    <label>Email<input id="em" type="email" autocomplete="username"></label>
    <label>Mật khẩu<input id="pw" type="password" autocomplete="current-password"></label>
    <div class="row"><button class="primary" id="doLogin">Đăng nhập</button><button id="doSignup">Tạo tài khoản</button>${modal ? '<button id="loginClose">Đóng</button>' : ''}</div>
    <p id="loginMsg" class="mute"></p>`;
  const msg = t => $('loginMsg').textContent = t;
  $('doLogin').onclick = async () => {
    const { error } = await sb.auth.signInWithPassword({ email: $('em').value, password: $('pw').value });
    error ? msg('Sai email hoặc mật khẩu.') : enter();
  };
  $('doSignup').onclick = async () => {
    const { data, error } = await sb.auth.signUp({ email: $('em').value, password: $('pw').value });
    if (error) return msg(error.message);
    data.session ? enter() : msg('Đã tạo tài khoản. Kiểm tra email để xác nhận rồi đăng nhập.');
  };
  if (modal) $('loginClose').onclick = () => box.close();
  $('logout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  async function enter() {
    const { data: { user } } = await sb.auth.getUser();
    S.user = user;
    const r = await sb.from('user_roles').select('role').eq('user_id', user.id).maybeSingle();
    S.role = r.data?.role || 'viewer';
    $('logout').hidden = false;
    if ($('loginBtn')) $('loginBtn').hidden = true;
    $('who').textContent = `${user.email} · ${{ admin: 'Quản trị', editor: 'Biên tập', viewer: 'Chỉ xem' }[S.role]}`;
    if (allowed && !allowed.includes(S.role)) {
      box.hidden = false;
      box.innerHTML = '<h2>Không đủ quyền</h2><p class="mute">Trang này dành cho quản trị viên.</p><a class="btn" href="index.html">Về cây phả hệ</a>';
      return;
    }
    modal ? box.close() : (box.hidden = true);
    $('app').hidden = false;
    await onReady();
  }
  if (isPublic) $('loginBtn').onclick = () => box.showModal();
  sb.auth.getSession().then(async ({ data }) => {
    if (data.session) return enter();
    if (isPublic) { $('app').hidden = false; $('loginBtn').hidden = false; await onReady(); }
    else box.hidden = false;
  });
}

// Biểu tượng nét đôi (viền xanh, nền nhạt) theo phong cách giao diện
const _IC = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tree: '<circle cx="12" cy="5" r="2.6"/><circle cx="5" cy="19" r="2.6"/><circle cx="19" cy="19" r="2.6"/><path fill="none" d="M12 7.6V12M5 16.4V12h14v4.4"/>',
  people: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6z"/><circle cx="17.5" cy="9" r="2.5"/><path fill="none" d="M17 14c3 0 5 1.8 5 4.5V20h-3"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3.5"/><path fill="none" d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path fill="none" d="M16.5 16.5L21 21"/>',
  gear: '<circle cx="12" cy="12" r="3.6"/><path fill="none" d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4" fill="var(--card)"/>',
  link: '<circle cx="7" cy="12" r="3.6"/><circle cx="17" cy="12" r="3.6"/><path fill="none" d="M10.6 12h2.8"/>',
  login: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path fill="none" d="M10 8l-4 4 4 4M6 12h10"/>'
};
const ic = (n, s = 26) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="var(--tint)" stroke="var(--blue)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${_IC[n]}</svg>`;
