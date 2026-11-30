/* (Bản mobile: chạy trong Web Worker riêng) Sandbox phân tích dữ liệu: chạy đoạn JS do Huyền AI viết trên BẢN SAO dữ liệu.
 * Trang sandbox không có quyền extension, không đụng tới website hay Firebase,
 * nên đoạn mã chỉ có thể đọc/tính toán, không thể ghi/xóa dữ liệu công ty. */
'use strict';
const DATA = Object.create(null);
const RESULTS = [];
let LAST = null;

const H = {
  norm(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  },
  has(text, q) { const a = H.norm(text), b = H.norm(q); return !!b && a.includes(b); },
  pad(n) { return String(n).padStart(2, '0'); },
  ymd(d) { return d.getFullYear() + '-' + H.pad(d.getMonth() + 1) + '-' + H.pad(d.getDate()); },
  today() { return H.ymd(new Date()); },
  daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return H.ymd(d); },
  /** Đưa mọi kiểu ngày (ms, giây, ISO, YYYY-MM-DD, DD/MM/YYYY) về 'YYYY-MM-DD' theo giờ máy. */
  dayOf(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' || /^\d{9,13}$/.test(String(v))) {
      let n = Number(v); if (n < 1e11) n *= 1000; const d = new Date(n); return isNaN(d) ? '' : H.ymd(d);
    }
    const s = String(v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s); if (m) return m[1] + '-' + H.pad(m[2]) + '-' + H.pad(m[3]);
    m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(s); if (m) return m[3] + '-' + H.pad(m[2]) + '-' + H.pad(m[1]);
    const d = new Date(s); return isNaN(d) ? '' : H.ymd(d);
  },
  isToday(v) { return H.dayOf(v) === H.today(); },
  inRange(v, from, to) { const d = H.dayOf(v); return !!d && (!from || d >= from) && (!to || d <= to); },
  uniq(arr) { return [...new Set(arr)]; },
  countBy(arr, fn) { const o = {}; (arr || []).forEach(x => { const k = typeof fn === 'function' ? fn(x) : x[fn]; const kk = k == null || k === '' ? '(trống)' : String(k); o[kk] = (o[kk] || 0) + 1; }); return o; },
  groupBy(arr, fn) { const o = {}; (arr || []).forEach(x => { const k = typeof fn === 'function' ? fn(x) : x[fn]; const kk = k == null || k === '' ? '(trống)' : String(k); (o[kk] = o[kk] || []).push(x); }); return o; },
  pick(o, keys) { const r = {}; keys.forEach(k => { r[k] = o == null ? undefined : o[k]; }); return r; },
  sum(arr, fn) { return (arr || []).reduce((s, x) => s + (Number(typeof fn === 'function' ? fn(x) : x[fn]) || 0), 0); },
  /** Số từ chuỗi kiểu Việt Nam: "1.234.567", "1,234,567 đ", 1234567 */
  num(v) {
    if (typeof v === 'number') return v;
    let s = String(v == null ? '' : v).replace(/[^\d,.\-]/g, '');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    else if (/,\d{1,2}$/.test(s) && s.indexOf('.') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    const n = parseFloat(s); return isNaN(n) ? 0 : n;
  },
  money(n) { return Math.round(Number(n) || 0).toLocaleString('vi-VN'); },
  pct(a, b) { a = Number(a) || 0; b = Number(b) || 0; return b ? Math.round((a - b) / b * 1000) / 10 : (a ? 100 : 0); },
  /** Chuẩn hóa tên KH/SP để so khớp gần đúng: bỏ dấu, viết tắt NT/QT/CT/PK/BV… */
  key(s) {
    let t = ' ' + H.norm(s) + ' ';
    const ab = [[' nha thuoc ', ' nt '], [' quay thuoc ', ' qt '], [' cong ty ', ' ct '], [' cty ', ' ct '], [' phong kham ', ' pk '], [' benh vien ', ' bv '], [' trung tam ', ' tt '], [' tnhh ', ' '], [' co phan ', ' '], [' cp ', ' '], [' duoc pham ', ' dp '], [' hieu thuoc ', ' ht '], [' dai ly ', ' dl ']];
    ab.forEach(([a, b]) => { t = t.split(a).join(b); });
    return t.replace(/\s+/g, ' ').trim();
  },
  /** Độ giống 0..1 giữa 2 tên (từ chung + bigram ký tự), chịu được sai dấu, viết tắt, thiếu chữ. */
  similar(a, b) {
    const x = H.key(a), y = H.key(b); if (!x || !y) return 0; if (x === y) return 1;
    const wa = x.split(' '), wb = y.split(' ');
    const common = wa.filter(w => wb.includes(w) || wb.some(v => v.length > 2 && (v.startsWith(w) || w.startsWith(v)))).length;
    const wscore = common / Math.max(wa.length, wb.length);
    const bg = s => { const o = new Map(); const z = s.replace(/ /g, ''); for (let i = 0; i < z.length - 1; i++) { const g = z.slice(i, i + 2); o.set(g, (o.get(g) || 0) + 1); } return o; };
    const A = bg(x), B = bg(y); let inter = 0, tot = 0;
    A.forEach((n, g) => { inter += Math.min(n, B.get(g) || 0); tot += n; }); B.forEach(n => { tot += n; });
    const dice = tot ? 2 * inter / tot : 0;
    let score = 0.55 * dice + 0.45 * wscore;
    // mọi từ người dùng gõ đều có trong tên (vd "lan" ⊂ "nguyen thi lan", "minh chau" ⊂ "nt minh chau 2")
    const shortW = wa.length <= wb.length ? wa : wb, longW = shortW === wa ? wb : wa;
    const hit = w => longW.some(v => v === w || (w.length >= 3 && v.startsWith(w)) || (v.length >= 3 && w.startsWith(v)));
    if (shortW.length && shortW.every(hit)) score = Math.max(score, 0.72 + 0.25 * shortW.length / longW.length);
    return Math.round(Math.min(1, score) * 1000) / 1000;
  },
  /** Tìm gần đúng: trả [{item, score, name}] giảm dần. field = tên trường hoặc hàm. */
  match(arr, field, q, limit) {
    const get = typeof field === 'function' ? field : x => x && x[field];
    return (arr || []).map(x => ({ item: x, name: get(x), score: H.similar(get(x), q) }))
      .filter(r => r.score >= 0.35).sort((a, b) => b.score - a.score).slice(0, limit || 8);
  },
  /** Danh sách tên duy nhất gần đúng nhất (dùng đoán tên KH/NV/SP từ nhiều nguồn). */
  guess(names, q, limit) {
    const u = [...new Set((names || []).filter(Boolean).map(String))];
    return u.map(n => ({ name: n, score: H.similar(n, q) })).filter(r => r.score >= 0.35).sort((a, b) => b.score - a.score).slice(0, limit || 5);
  },
  /** Tìm trường có tên gần đúng trong 1 dòng (vd "sản phẩm", "số lượng", "khách hàng"). */
  col(row, ...names) {
    const ks = Object.keys(row || {});
    for (const n of names) { const nn = H.norm(n); const k = ks.find(k => H.norm(k) === nn) || ks.find(k => H.norm(k).includes(nn)); if (k) return k; }
    return null;
  },
  /** Lịch hẹn phẳng từ gdkh_customers: {date,time,content,isCompleted,customer,salesRep,phone,customerId} */
  appointments(customers) {
    const out = [];
    (customers || []).forEach(c => (Array.isArray(c.appointments) ? c.appointments : Object.values(c.appointments || {})).forEach(a => {
      if (a) out.push({ date: H.dayOf(a.date) || a.date || '', time: a.time || '', content: a.content || '', isCompleted: !!a.isCompleted, customer: c.name || '', salesRep: c.salesRep || '', phone: c.phone || '', customerId: c.id || c._key || '' });
    }));
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  },
  /** Tóm tắt 1 kế hoạch tuần: số việc, hoàn thành, chuyển tiếp, báo cáo cuối tuần, nhận xét BGĐ */
  planSummary(p) {
    const tasks = [];
    Object.keys((p && p.days) || {}).forEach(d => ((p.days[d] && p.days[d].tasks) || []).forEach(t => tasks.push(Object.assign({ day: d }, t))));
    const done = tasks.filter(t => t.isCompleted).length, cont = tasks.filter(t => t.isContinued).length;
    return { id: p && (p.id || p._key), employee: p && p.employeeName, department: p && p.department, created: p && p.creationDate,
      objective: p && p.objective, tasks: tasks.length, completed: done, continued: cont, notDone: tasks.length - done - cont,
      completionRate: tasks.length ? Math.round(done / tasks.length * 100) : 0, weeklyReport: p && p.report,
      directorEvaluation: p && p.directorEvaluation, directorRating: p && p.directorRating, evaluationStatus: p && p.evaluationStatus,
      taskList: tasks.map(t => ({ day: t.day, name: t.name, expected: t.expectedResult, done: !!t.isCompleted, continued: !!t.isContinued, feedback: t.feedback || '' })) };
  },
  /** Kế hoạch THÁNG (4 tuần) của 1 NV → tóm tắt. */
  monthlyPlanSummary(p) {
    const weeks = (p && Array.isArray(p.weeks)) ? p.weeks : [];
    const tasks = []; weeks.forEach(w => (w.tasks || []).forEach(t => tasks.push(Object.assign({ week: w.weekNo }, t))));
    const done = tasks.filter(t => t.isCompleted || (/hoan thanh|xong|dat/.test(H.norm(t.status || '')) && !/chua|khong/.test(H.norm(t.status || '')))).length;
    return { employee: p && p.employeeName, department: p && p.department, month: p && p.month, status: p && p.status, weeks: weeks.length,
      objectives: weeks.map(w => 'Tuần ' + w.weekNo + ': ' + (w.objective || '(chưa ghi)')).join(' | '), tasks: tasks.length, completed: done,
      completionRate: tasks.length ? Math.round(done / tasks.length * 100) : 0, updatedAt: p && p.updatedAt };
  },
  /** BẢNG BÁO CÁO TỔNG KẾT THÁNG: mỗi báo cáo tháng của NV → 1 dòng (dataset monthly_reports_nv). month 'YYYY-MM' (bỏ trống = tất cả). */
  monthlyReportTable(reports, month) {
    return (reports || []).filter(r => r && (!month || String(r.month || '').slice(0, 7) === month)).map(r => {
      const rows = Array.isArray(r.rows) ? r.rows : [];
      const ok = rows.filter(x => { const t = H.norm(x && x.status); return /hoan thanh|dat|vuot|tot/.test(t) && !/chua|khong|cham|that bai/.test(t); }).length;
      return { 'Nhân viên': r.employeeName || '', 'Bộ phận': r.department || '', 'Tháng': r.month || '', 'Tên báo cáo': r.reportName || '',
        'Trạng thái': r.status === 'confirmed' ? 'Đã xác nhận' : 'Bản nháp', 'Số đầu việc': rows.length, 'Đạt / hoàn thành': ok,
        'Tỉ lệ đạt (%)': rows.length ? Math.round(ok / rows.length * 100) : '', 'Tóm tắt': String(r.report || '').replace(/\s+/g, ' ').slice(0, 400),
        'Cập nhật': String(r.updatedAt || r.createdAt || '').slice(0, 10) };
    }).sort((a, b) => String(a['Nhân viên']).localeCompare(String(b['Nhân viên']), 'vi'));
  },
  /** KIỂM TRA KẾ HOẠCH theo NV trong tháng: kế hoạch tuần + báo cáo cuối tuần + kế hoạch tháng + báo cáo tháng + đánh giá BGĐ. */
  planCheck(weekly, monthly, month, monthlyReports) {
    const m = month || H.ymd(new Date()).slice(0, 7), by = {};
    const get = (n, d) => { const k = H.norm(n || '(chưa ghi tên)'); return by[k] || (by[k] = { 'Nhân viên': n || '(chưa ghi tên)', 'Bộ phận': d || '', 'KH tuần đã lập': 0, 'Tuần có báo cáo cuối tuần': 0, 'Số việc tuần': 0, 'Việc hoàn thành': 0, 'Tỉ lệ hoàn thành (%)': 0, 'BGĐ đã đánh giá': 0, 'Có KH tháng': 'Chưa', 'Việc KH tháng': 0, 'Báo cáo tháng': 'Chưa có', _r: [] }); };
    (weekly || []).forEach(p => {
      const d = H.dayOf(p.weekStart || p.creationDate || p.createdAt); if (!d || d.slice(0, 7) !== m) return;
      const s = H.planSummary(p), e = get(p.employeeName, p.department);
      e['KH tuần đã lập']++; if (String(p.report || '').trim()) e['Tuần có báo cáo cuối tuần']++;
      e['Số việc tuần'] += s.tasks; e['Việc hoàn thành'] += s.completed;
      if (p.directorEvaluation || p.directorRating) { e['BGĐ đã đánh giá']++; if (p.directorRating) e._r.push(Number(p.directorRating) || 0); }
    });
    (monthly || []).forEach(p => { if (String(p.month || '').slice(0, 7) !== m) return; const s = H.monthlyPlanSummary(p), e = get(p.employeeName, p.department); e['Có KH tháng'] = 'Có'; e['Việc KH tháng'] += s.tasks; });
    (monthlyReports || []).forEach(r => { if (String(r.month || '').slice(0, 7) !== m) return; const e = get(r.employeeName, r.department); e['Báo cáo tháng'] = r.status === 'confirmed' ? 'Đã xác nhận' : 'Bản nháp'; });
    return Object.values(by).map(e => {
      e['Tỉ lệ hoàn thành (%)'] = e['Số việc tuần'] ? Math.round(e['Việc hoàn thành'] / e['Số việc tuần'] * 100) : 0;
      e['Điểm BGĐ TB'] = e._r.length ? Math.round(e._r.reduce((a, b) => a + b, 0) / e._r.length * 10) / 10 : '';
      const miss = []; if (e['KH tuần đã lập'] < 4) miss.push('thiếu KH tuần (' + e['KH tuần đã lập'] + '/4)'); if (e['Tuần có báo cáo cuối tuần'] < e['KH tuần đã lập']) miss.push('thiếu báo cáo cuối tuần'); if (e['Có KH tháng'] === 'Chưa') miss.push('chưa lập KH tháng'); if (e['Báo cáo tháng'] === 'Chưa có') miss.push('chưa có báo cáo tháng');
      e['Cần nhắc'] = miss.join('; ') || 'Đầy đủ'; delete e._r; return e;
    }).sort((a, b) => String(a['Nhân viên']).localeCompare(String(b['Nhân viên']), 'vi'));
  },
  /** CHẤM KHAI BÁO GIAO DỊCH KH: phát hiện báo cáo sơ sài / thiếu thông tin. staff '' = tất cả; from/to 'YYYY-MM-DD' (bỏ trống = tháng này). */
  reportQuality(customers, staff, from, to) {
    const today = H.ymd(new Date()); from = from || today.slice(0, 8) + '01'; to = to || today;
    const nq = H.norm(staff || '');
    const VAGUE = /^(ok|oke|da gap|gap kh|da ghe|ghe tham|cham soc|chao hang|binh thuong|khong co gi|chua|chua lay|chua dat|da goi|goi dien|tham kh|lien he|da lien he|tu van|gioi thieu sp|bao gia|da bao gia|kh hen|hen lai|ko|khong)[\s.!,]*$/;
    const out = [];
    (customers || []).forEach(c => {
      if (nq && !H.norm(c.salesRep).includes(nq) && !nq.includes(H.norm(c.salesRep))) return;
      const entries = [];
      if (c.transactionDate && c.transactionDate >= from && c.transactionDate <= to) entries.push({ date: c.transactionDate, report: c.report, status: c.status });
      (Array.isArray(c.reportHistory) ? c.reportHistory : Object.values(c.reportHistory || {})).forEach(h => {
        const d = h && (h.transactionDate || (h.recordedAt ? H.ymd(new Date(Number(h.recordedAt))) : ''));
        if (d && d >= from && d <= to && h.report && !entries.some(e => e.date === d && e.report === h.report)) entries.push({ date: d, report: h.report, status: h.status });
      });
      entries.forEach(e => {
        const txt = String(e.report || '').replace(/\s+/g, ' ').trim(), t = H.norm(txt), words = t ? t.split(' ').length : 0;
        const issues = []; let sc = 100;
        if (!txt) { issues.push('không ghi nội dung'); sc -= 70; }
        else {
          if (words < 8) { issues.push('quá ngắn (' + words + ' từ)'); sc -= 40; } else if (words < 15) { issues.push('ngắn, thiếu chi tiết (' + words + ' từ)'); sc -= 20; }
          if (VAGUE.test(t)) { issues.push('chung chung, không rõ nội dung trao đổi'); sc -= 25; }
          if (!/(anh|chi|co|chu|em|ong|ba|bac|chu nha|duoc si|quan ly|chu quay|ds|nguoi)/.test(t) && !c.contactPerson) { issues.push('không rõ gặp ai'); sc -= 10; }
          if (!/(sp|san pham|thuoc|gia|chiet khau|ck|don|hop|vi|chai|tuyp|khuyen mai|km|bang gia|bao gia|\d)/.test(t)) { issues.push('không nêu sản phẩm / giá / số lượng'); sc -= 15; }
          if (!/(phan hoi|kh noi|khach noi|y kien|che|dat|dong y|tu choi|can nhac|quan tam|muon|dang dung|ton|het hang|chua co nhu cau|so sanh)/.test(t) && !String(c.customerFeedback || '').trim()) { issues.push('thiếu phản hồi của KH'); sc -= 10; }
          if (!/(hen|tuan sau|ngay mai|lan sau|goi lai|quay lai|gui|chot|ke tiep|tiep theo|\d{1,2}\/\d{1,2})/.test(t) && !(c.appointments && Object.keys(c.appointments).length)) { issues.push('không có bước tiếp theo / lịch hẹn'); sc -= 10; }
        }
        if (!c.contactPerson) { issues.push('hồ sơ thiếu người liên hệ'); sc -= 5; }
        if (!c.phone) { issues.push('hồ sơ thiếu SĐT'); sc -= 5; }
        if (!e.status && !c.status) { issues.push('chưa chọn trạng thái'); sc -= 5; }
        out.push({ 'Nhân viên': c.salesRep || '', 'Ngày': e.date, 'Khách hàng': c.name || '', 'Người liên hệ': c.contactPerson || '', 'Trạng thái': e.status || c.status || '',
          'Nội dung đã khai': txt.slice(0, 240), 'Số từ': words, 'Điểm khai báo': Math.max(0, sc), 'Mức': sc >= 80 ? 'Rõ ràng' : sc >= 55 ? 'Cần bổ sung' : 'Sơ sài', 'Vấn đề': issues.join('; ') || '—' });
      });
    });
    return out.sort((a, b) => a['Điểm khai báo'] - b['Điểm khai báo'] || String(b['Ngày']).localeCompare(String(a['Ngày'])));
  },
  /** Tuần (thứ Hai) của 1 ngày → 'YYYY-MM-DD' */
  weekOf(v) { const d0 = H.dayOf(v); if (!d0) return ''; const d = new Date(d0 + 'T00:00:00'); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return H.ymd(d); },
  monthOf(v) { const d = H.dayOf(v); return d ? d.slice(0, 7) : ''; },
  /** Tìm bản ghi khớp tên gần đúng nhất (bỏ dấu, chứa từ khóa). */
  find(arr, field, q, limit) {
    const nq = H.norm(q); if (!nq) return [];
    const words = nq.split(' ');
    return (arr || []).map(x => {
      const t = H.norm(typeof field === 'function' ? field(x) : x[field]);
      let sc = t === nq ? 100 : t.includes(nq) ? 80 : 0;
      if (!sc) { const hit = words.filter(w => t.includes(w)).length; sc = hit ? Math.round(60 * hit / words.length) : 0; }
      return { x, sc };
    }).filter(r => r.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, limit || 20).map(r => r.x);
  }
};

function safeClone(v) {
  try { return JSON.parse(JSON.stringify(v === undefined ? null : v)); }
  catch (e) { return String(v); }
}

self.addEventListener('message', ev => {
  const msg = ev.data || {};
  const reply = payload => self.postMessage(Object.assign({ id: msg.id }, payload));
  try {
    if (msg.cmd === 'set') { DATA[msg.name] = msg.value; reply({ ok: true }); return; }
    if (msg.cmd === 'drop') { delete DATA[msg.name]; reply({ ok: true }); return; }
    if (msg.cmd === 'run') {
      const t0 = Date.now();
      const fn = new Function('DATA', 'H', 'RESULTS', 'LAST', '"use strict";\n' + String(msg.code || ''));
      let out = fn(DATA, H, RESULTS, LAST);
      Promise.resolve(out).then(v => {
        v = safeClone(v);
        RESULTS.push(v); LAST = v;
        reply({ ok: true, value: v, index: RESULTS.length - 1, ms: Date.now() - t0 });
      }).catch(e => reply({ ok: false, error: String(e && e.message || e) }));
      return;
    }
    if (msg.cmd === 'result') { reply({ ok: true, value: msg.index == null ? LAST : RESULTS[msg.index] }); return; }
    reply({ ok: false, error: 'Lệnh không hợp lệ' });
  } catch (e) {
    reply({ ok: false, error: String(e && e.message || e) });
  }
});
