// Âm lịch Việt Nam (múi giờ UTC+7), thuật toán Hồ Ngọc Đức
const _PI = Math.PI, _I = Math.floor;
function jdFromDate(dd, mm, yy) {
  const a = _I((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
  let jd = dd + _I((153 * m + 2) / 5) + 365 * y + _I(y / 4) - _I(y / 100) + _I(y / 400) - 32045;
  if (jd < 2299161) jd = dd + _I((153 * m + 2) / 5) + 365 * y + _I(y / 4) - 32083;
  return jd;
}
function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) { a = jd + 32044; b = _I((4 * a + 3) / 146097); c = a - _I(b * 146097 / 4); }
  else { b = 0; c = jd + 32082; }
  const d = _I((4 * c + 3) / 1461), e = c - _I(1461 * d / 4), m = _I((5 * e + 2) / 153);
  return [e - _I((153 * m + 2) / 5) + 1, m + 3 - 12 * _I(m / 10), b * 100 + d - 4800 + _I(m / 10)];
}
function _newMoon(k) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = _PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const dt = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - dt;
}
function _sunLong(jdn) {
  const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = _PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr; L -= _PI * 2 * _I(L / (_PI * 2));
  return L;
}
const _sun = (d, tz) => _I(_sunLong(d - 0.5 - tz / 24) / _PI * 6);
const _nm = (k, tz) => _I(_newMoon(k) + 0.5 + tz / 24);
function _m11(yy, tz) {
  const k = _I((jdFromDate(31, 12, yy) - 2415021) / 29.530588853);
  let nm = _nm(k, tz);
  if (_sun(nm, tz) >= 9) nm = _nm(k - 1, tz);
  return nm;
}
function _leapOff(a11, tz) {
  const k = _I((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0, i = 1, arc = _sun(_nm(k + i, tz), tz);
  do { last = arc; i++; arc = _sun(_nm(k + i, tz), tz); } while (arc !== last && i < 14);
  return i - 1;
}
// Dương → âm: trả về [ngày, tháng, năm, tháng nhuận (0/1)]
function solarToLunar(dd, mm, yy, tz = 7) {
  const dn = jdFromDate(dd, mm, yy), k = _I((dn - 2415021.076998695) / 29.530588853);
  let ms = _nm(k + 1, tz); if (ms > dn) ms = _nm(k, tz);
  let a11 = _m11(yy, tz), b11 = a11, ly;
  if (a11 >= ms) { ly = yy; a11 = _m11(yy - 1, tz); } else { ly = yy + 1; b11 = _m11(yy + 1, tz); }
  const diff = _I((ms - a11) / 29);
  let leap = 0, lm = diff + 11;
  if (b11 - a11 > 365) {
    const lo = _leapOff(a11, tz);
    if (diff >= lo) { lm = diff + 10; if (diff === lo) leap = 1; }
  }
  if (lm > 12) lm -= 12;
  if (lm >= 11 && diff < 4) ly -= 1;
  return [dn - ms + 1, lm, ly, leap];
}
// Âm → dương: trả về [ngày, tháng, năm] (hoặc [0,0,0] nếu không hợp lệ)
function lunarToSolar(ld, lm, ly, leap = 0, tz = 7) {
  let a11, b11;
  if (lm < 11) { a11 = _m11(ly - 1, tz); b11 = _m11(ly, tz); } else { a11 = _m11(ly, tz); b11 = _m11(ly + 1, tz); }
  const k = _I(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lm - 11; if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const lo = _leapOff(a11, tz);
    let lmo = lo - 2; if (lmo < 0) lmo += 12;
    if (leap !== 0 && lm !== lmo) return [0, 0, 0];
    else if (leap !== 0 || off >= lo) off += 1;
  }
  return jdToDate(_nm(k + off, tz) + ld - 1);
}

const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
const canChi = y => `${CAN[(y + 6) % 10]} ${CHI[(y + 8) % 12]}`;
const p2 = n => String(n).padStart(2, '0');

// "2020-09-10" → { d, m, y, leap, text: "21/07 năm Canh Tý" }
function lunarOf(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const [ld, lm, ly, leap] = solarToLunar(d, m, y);
  return { d: ld, m: lm, y: ly, leap, text: `${p2(ld)}/${p2(lm)}${leap ? ' nhuận' : ''} năm ${canChi(ly)}` };
}
// Ngày âm (d/m) của năm âm ly → ngày dương (Date). Tháng thiếu không có ngày 30 thì lùi về ngày 29.
function lunarToSolarDate(ld, lm, ly) {
  let s = lunarToSolar(ld, lm, ly, 0);
  if (!s[0] || solarToLunar(s[0], s[1], s[2])[1] !== lm) s = lunarToSolar(ld - 1, lm, ly, 0);
  return s[0] ? new Date(s[2], s[1] - 1, s[0]) : null;
}
// Đọc ngày mất/giỗ âm lịch do người dùng nhập: "15/08" hoặc "15/08/1990" (năm âm lịch, có thể bỏ). Sai định dạng → null.
function parseLunar(s) {
  const r = /^\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{4}))?\s*$/.exec(s || '');
  if (!r) return null;
  const d = +r[1], m = +r[2];
  if (d < 1 || d > 30 || m < 1 || m > 12) return null;
  return { d, m, y: r[3] ? +r[3] : null };
}
const lunarStr = p => `${p2(p.d)}/${p2(p.m)}${p.y ? '/' + p.y : ''}`;
function lunarHint(v) {
  v = (v || '').trim(); if (!v) return '';
  if (!parseLunar(v)) return 'Chưa đúng định dạng (VD: 15/08 hoặc 15/08/1990)';
  const g = nextGio({ death_lunar: v });
  return g ? `Giỗ sắp tới: ${solarText(g.date)} dương lịch` : '';
}
// Ngày giỗ kế tiếp của một thành viên (theo âm lịch). Ưu tiên tính từ ngày mất; nếu chỉ có "dd/mm" âm thì dùng nó.
function nextGio(m, from = new Date()) {
  let d, mo, ly0 = null;
  if (m.death_date) { const l = lunarOf(m.death_date); d = l.d; mo = l.m; ly0 = l.y; }
  else { const p = parseLunar(m.death_lunar); if (!p) return null; d = p.d; mo = p.m; ly0 = p.y ?? m.death_year ?? null; }
  const t0 = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const lyNow = solarToLunar(t0.getDate(), t0.getMonth() + 1, t0.getFullYear())[2];
  for (let ly = lyNow; ly <= lyNow + 1; ly++) {
    const s = lunarToSolarDate(d, mo, ly);
    if (s && s >= t0) return { date: s, ld: d, lm: mo, ly, years: ly0 ? ly - ly0 : null, days: Math.round((s - t0) / 864e5) };
  }
  return null;
}
const solarText = dt => `${p2(dt.getDate())}/${p2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
