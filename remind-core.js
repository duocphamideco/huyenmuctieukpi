/* HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG — 📨 NHẮC KH ĐẶT HÀNG QUA ZALO (lõi dùng chung: nền + giao diện + kiểm thử Node).
 * Huyền tự âm thầm đọc dữ liệu (Firebase, KHÔNG cần mở website), lọc KH của đúng NV máy này:
 *   Nhóm A — tháng trước CÓ đơn, tháng này CHƯA đặt  → mẫu tin A (nhắc bổ sung hàng, nêu SP hay lấy)
 *   Nhóm B — tháng trước cũng KHÔNG đặt, tháng này chưa đặt → mẫu tin B (hỏi thăm, cần hỗ trợ gì)
 * Không phụ thuộc DOM / chrome — chỉ cần hàm đọc Firebase truyền vào. */
'use strict';
(function (G) {
  const RMD = {};

  /* ===================== MẶC ĐỊNH ===================== */
  RMD.SHARED_PATH = 'huyenDashboardAgent/remind';          // cấu hình chung mọi máy (CSDL quetbarcode)
  RMD.SENT_PATH = 'huyenDashboardAgent/remindSent';        // sổ đã nhắc theo tháng (chống gửi trùng giữa các máy)
  RMD.LOG_PATH = 'huyenDashboardAgent/remindLog';          // nhật ký từng lượt (quản lý xem)
  RMD.DEFAULTS = {
    templateA: 'Dạ em chào [người liên hệ] – [tên khách] ạ. Em là [nhân viên] bên Dược phẩm IDECO. Tháng trước nhà thuốc mình có lấy [sản phẩm] bên em, tháng này anh/chị có cần bổ sung hàng không ạ? Anh/chị cần báo giá hay chương trình hỗ trợ nào cứ nhắn em, em gửi ngay ạ. Em cảm ơn anh/chị!',
    templateB: 'Dạ em chào [người liên hệ] – [tên khách] ạ. Em là [nhân viên] bên Dược phẩm IDECO. Lâu rồi chưa thấy nhà thuốc mình đặt hàng bên em, không biết dạo này anh/chị có cần hỗ trợ gì thêm về sản phẩm, giá hay chính sách không ạ? Em gửi anh/chị báo giá và chương trình mới nhất nếu cần nhé. Em cảm ơn anh/chị!',
    templateC: 'Dạ em chào [người liên hệ] – [tên khách] ạ. Em là [nhân viên] bên Dược phẩm IDECO. Em cảm ơn nhà thuốc mình đã đặt hàng tháng này ạ. Em thấy tháng này mình lấy [sản phẩm] ít hơn tháng trước, anh/chị có cần em gửi bổ sung thêm hay hỗ trợ chương trình nào không ạ? Em cảm ơn anh/chị!',
    sendA: true,
    sendB: true,
    sendC: true,
    templateD: 'Dạ em chào [người liên hệ] – [tên khách] ạ. Em là [nhân viên] bên Dược phẩm IDECO. Em gửi anh/chị báo giá và chương trình tháng [tháng] để nhà thuốc mình tham khảo ạ. Anh/chị cần em tư vấn thêm sản phẩm nào cứ nhắn em nhé. Em cảm ơn anh/chị!',
    sendD: false,                    // 4️⃣ Tin khác (báo giá / ảnh / thông báo) — mặc định TẮT
    dAudience: 'rest',               // rest = mọi KH còn lại (không thuộc nhóm 1–3) · ordered = chỉ KH đã đặt tháng này. 1 KH chỉ nhận 1 tin mỗi lượt.
    files: { B: [], A: [], C: [], D: [] },   // tệp đính kèm CHUNG theo nhóm: [{id,name,mime,size}]
    attachOrder: 'after',            // after = lời nhắn trước, tệp sau · before = tệp trước, lời nhắn sau
    dropPct: 30,                     // nhóm C: doanh số tháng này thấp hơn kỳ trước từ 30% trở lên
    prorate: true,                   // so với cùng thời điểm (ngày 5 chỉ so với 5/30 doanh số kỳ trước)
    slots: [{ type: 'month', day: 5, time: '09:00' }, { type: 'month', day: 15, time: '09:00' }],
    skipSunday: true,                // lịch rơi vào Chủ nhật → dời sang Thứ 2
    windowFrom: '08:00',             // chỉ gửi trong khung giờ này; hết giờ → gửi tiếp sáng hôm sau
    windowTo: '17:30',
    delayMin: 25, delayMax: 45,      // giây nghỉ ngẫu nhiên giữa 2 khách
    batchSize: 15, batchRest: 180,   // sau mỗi 15 khách nghỉ 3 phút
    perDay: 80,                      // tối đa khách/ngày/máy (an toàn chống khóa Zalo)
    perMonth: 2,                     // mỗi KH tối đa 2 lần nhắc/tháng
    minGapDays: 7,                   // 2 lần nhắc cùng KH cách nhau ít nhất 7 ngày
    excludeNames: 'Long Châu, Pharmacity, An Khang',
    excludeNotes: 'ngưng, ngừng, dừng hợp tác, đóng cửa, không nhắc',
    skipExcluded: true,              // bỏ KH bị loại ở Module 05
    aiRewrite: false,                // 🧠 Huyền viết lại từng tin cho tự nhiên (tốn credit)
    hiddenStaff: 'Hoàng Trung Thuần', // ẩn khỏi danh sách nhân viên (không phải NV kinh doanh / đã nghỉ)
    updatedAt: 0
  };
  RMD.normalize = function (raw) {
    const d = RMD.DEFAULTS, s = Object.assign({}, d, raw && typeof raw === 'object' ? raw : {});
    s.slots = (Array.isArray(s.slots) ? s.slots : d.slots).map(RMD.cleanSlot).filter(Boolean);
    ['delayMin', 'delayMax', 'batchSize', 'batchRest', 'perDay', 'perMonth', 'minGapDays', 'dropPct'].forEach(k => { s[k] = Number(s[k]); if (!Number.isFinite(s[k])) s[k] = d[k]; });
    s.delayMin = clamp(s.delayMin, 8, 300); s.delayMax = clamp(Math.max(s.delayMax, s.delayMin), s.delayMin, 600);
    s.batchSize = clamp(s.batchSize, 1, 100); s.batchRest = clamp(s.batchRest, 0, 3600);
    s.dropPct = clamp(s.dropPct, 5, 90);
    s.perDay = clamp(s.perDay, 1, 300); s.perMonth = clamp(s.perMonth, 1, 10); s.minGapDays = clamp(s.minGapDays, 0, 31);
    if (!/^\d{1,2}:\d{2}$/.test(s.windowFrom)) s.windowFrom = d.windowFrom;
    if (!/^\d{1,2}:\d{2}$/.test(s.windowTo)) s.windowTo = d.windowTo;
    if (!String(s.templateA || '').trim()) s.templateA = d.templateA;
    if (!String(s.templateB || '').trim()) s.templateB = d.templateB;
    if (!String(s.templateC || '').trim()) s.templateC = d.templateC;
    if (!String(s.templateD || '').trim()) s.templateD = d.templateD;
    s.sendA = s.sendA !== false; s.sendB = s.sendB !== false; s.sendC = s.sendC !== false; s.prorate = s.prorate !== false;
    s.sendD = s.sendD === true;
    if (!['rest', 'ordered'].includes(s.dAudience)) s.dAudience = 'rest';
    if (s.attachOrder !== 'before') s.attachOrder = 'after';
    const f = s.files && typeof s.files === 'object' ? s.files : {};
    s.files = {}; RMD.GKEYS.forEach(g => { s.files[g] = RMD.cleanFiles(f[g]); });
    return s;
  };
  RMD.GKEYS = ['B', 'A', 'C', 'D'];
  RMD.FILES_PATH = 'huyenDashboardAgent/remindFiles';   // dữ liệu tệp đính kèm chung (base64), mỗi tệp 1 nút
  RMD.MAX_FILES = 3;
  RMD.cleanFiles = arr => (Array.isArray(arr) ? arr : arr && typeof arr === 'object' ? Object.values(arr) : [])
    .filter(x => x && x.id && x.name).slice(0, RMD.MAX_FILES)
    .map(x => ({ id: String(x.id).replace(/[^\w-]/g, '').slice(0, 40), name: String(x.name).slice(0, 150), mime: String(x.mime || 'application/octet-stream').slice(0, 100), size: Number(x.size) || 0 }));
  /** Tệp gửi kèm cho nhóm g. own[g] = { mode: 'own'|'none', list } của máy; không có → tệp chung. */
  RMD.fileMode = (g, own) => { const o = own && own[g]; return o && (o.mode === 'own' || o.mode === 'none') ? o.mode : 'shared'; };
  RMD.filesFor = (g, cfg, own) => {
    const m = RMD.fileMode(g, own);
    return m === 'none' ? [] : m === 'own' ? RMD.cleanFiles(own[g].list) : RMD.normalize(cfg).files[g] || [];
  };
  RMD.isImage = f => /^image\//.test(String(f && f.mime || ''));
  RMD.size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  RMD.cleanSlot = function (x) {
    if (!x || typeof x !== 'object') return null;
    const time = /^(\d{1,2}):(\d{2})$/.exec(String(x.time || '').trim());
    if (!time || +time[1] > 23 || +time[2] > 59) return null;
    const t = RMD.pad(+time[1]) + ':' + time[2];
    if (x.type === 'week') { const w = Number(x.dow); return w >= 0 && w <= 6 ? { type: 'week', dow: w, time: t } : null; }
    const day = Number(x.day); return day >= 1 && day <= 31 ? { type: 'month', day: Math.floor(day), time: t } : null;
  };

  /* ===================== TIỆN ÍCH ===================== */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  RMD.pad = n => String(n).padStart(2, '0');
  RMD.norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  RMD.robust = s => RMD.norm(s).replace(/ /g, '');
  RMD.ymd = d => d.getFullYear() + '-' + RMD.pad(d.getMonth() + 1) + '-' + RMD.pad(d.getDate());
  RMD.month = d => d.getFullYear() + '-' + RMD.pad(d.getMonth() + 1);
  RMD.phone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84') && d.length >= 11) d = '0' + d.slice(2); return d; };
  RMD.validPhone = p => /^0\d{8,10}$/.test(RMD.phone(p));
  RMD.fbKey = s => String(s || '').replace(/[.#$\[\]\/]/g, '_').slice(0, 200) || '_';
  RMD.minutes = s => { const x = String(s || '').split(':'); return (+x[0] || 0) * 60 + (+x[1] || 0); };
  /** Số tiền VN: 1.200.000 / 1,200,000 / 1200000 / số. */
  RMD.money = v => { if (typeof v === 'number') return Number.isFinite(v) ? v : 0; const t = String(v == null ? '' : v).replace(/[^\d-]/g, ''); return Number(t) || 0; };
  RMD.rawList = s => String(s || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  RMD.list = s => String(s || '').split(/[,;\n]+/).map(x => RMD.norm(x)).filter(Boolean);
  RMD.DOW = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

  /** Tên NV gốc (bỏ "- Bộ phận"), chuẩn hóa. */
  RMD.staffBase = s => RMD.norm(String(s || '').split(/\s+[-–|]\s+|\s*\(/)[0]);
  /** Khóa NV trong sổ "đã nhắc" Firebase (dùng chung máy tính + điện thoại). */
  RMD.staffKey = s => RMD.fbKey(RMD.staffBase(s).replace(/ /g, '_'));
  /** KH có thuộc NV đã chọn của máy này? Khớp họ tên đầy đủ, hoặc tên gọi ở cuối ("Phấn" ↔ "Nguyễn Thị Phấn"). */
  RMD.staffMatch = function (customerStaff, me) {
    const a = RMD.staffBase(customerStaff), b = RMD.staffBase(me);
    if (!a || !b) return false;
    if (a === b) return true;
    if (b.length >= 2 && (' ' + a).endsWith(' ' + b)) return true;
    if (a.length >= 2 && (' ' + b).endsWith(' ' + a)) return true;
    return false;
  };

  /* ===================== ĐỌC DỮ LIỆU ===================== */
  /** Dò tên cột theo mẫu (dữ liệu Excel xuất từ ERP có tên cột tiếng Việt thay đổi). */
  RMD.findCol = function (rows, tests, not) {
    const keys = new Map();
    (rows || []).slice(0, 60).forEach(r => r && typeof r === 'object' && Object.keys(r).forEach(k => keys.set(k, (keys.get(k) || 0) + 1)));
    const ks = [...keys.keys()].filter(k => !not || !not.test(RMD.norm(k)));
    for (const t of tests) { const k = ks.find(k => t.test(RMD.norm(k))); if (k) return k; }
    return null;
  };
  RMD.cols = function (rows) {
    return {
      name: RMD.findCol(rows, [/^(ten )?khach hang$/, /^ten (kh|khach)/, /khach hang/, /^customer ?name$|^customer$/, /^kh$/], /^ma |^ma$|code|sdt|dien thoai|dia chi|nhom|loai/),
      code: RMD.findCol(rows, [/^ma (kh|khach hang|khach)$/, /^ma kh/, /ma khach/, /customer ?(code|id)/, /^makh$/]),
      product: RMD.findCol(rows, [/^ten (hang|hang hoa|san pham|sp|thuoc|vat tu)/, /^san pham$/, /^hang hoa$/, /^ten hh/, /^product/, /san pham|hang hoa/], /^ma |^ma$|code|nhom|loai|don vi|dvt/),
      amount: RMD.findCol(rows, [/^tong tien$/, /^thanh tien/, /^doanh thu/, /tong tien|thanh tien|doanh so/]),
      staff: RMD.findCol(rows, [/^nhan vien/, /^nv/, /nhan vien|sale/]),
      drug: RMD.findCol(rows, [/^thuoc$/, /^la thuoc$/, /^hang thuoc$/, /^loai thuoc$/, /^is ?medicine$/, /^medicine$/])
    };
  };
  /** Chuyển mọi dạng lưu (mảng, object, chuỗi JSON, {rows:[…]}) thành mảng dòng. */
  RMD.rows = function (v) {
    if (v == null) return [];
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return []; } }
    if (Array.isArray(v)) return v.filter(x => x && typeof x === 'object');
    if (typeof v === 'object') {
      const arr = ['rows', 'data', 'items', 'orders', 'list'].map(k => v[k]).find(Array.isArray);
      if (arr) return arr.filter(x => x && typeof x === 'object');
      return Object.keys(v).map(k => v[k] && typeof v[k] === 'object' ? Object.assign({ _key: k }, v[k]) : null).filter(Boolean);
    }
    return [];
  };

  /** Đọc toàn bộ nguồn cần thiết, song song. fbGet(dbAlias, path) → JSON. Nguồn lỗi không làm dừng cả lượt. */
  RMD.loadSources = async function (fbGet) {
    const get = (db, p) => fbGet(db, p).then(v => ({ ok: true, v }), e => ({ ok: false, error: String(e && e.message || e) }));
    const [cus, assign, revPrev, revCur, ordPrev, ordCur, dropped, p2, excluded] = await Promise.all([
      get('quetbarcode', 'customerManagement/customers'),
      get('quetbarcode', 'customerManagement/staffAssign'),
      get('bevy', 'kpi_data/previous'),
      get('bevy', 'kpi_data/current'),
      get('phantich', 'orders/previous'),
      get('phantich', 'orders/current'),
      get('qldulieukh', 'customers'),
      get('qldulieukh', 'period2_analysis'),
      get('bevy', 'kpi_data/excluded_customers')
    ]);
    if (!cus.ok) throw new Error('Không đọc được danh sách KH Module 02: ' + cus.error);
    return {
      customers: RMD.rows(cus.v), assign: assign.ok ? assign.v || {} : {},
      revPrev: revPrev.ok ? RMD.rows(revPrev.v) : [], revCur: revCur.ok ? RMD.rows(revCur.v) : [],
      ordPrev: ordPrev.ok ? RMD.rows(ordPrev.v) : [], ordCur: ordCur.ok ? RMD.rows(ordCur.v) : [],
      dropped: dropped.ok ? RMD.rows(dropped.v) : [], p2: p2.ok && p2.v && typeof p2.v === 'object' ? p2.v : {},
      excluded: excluded.ok ? RMD.rows(excluded.v).map(x => x.value || x.name || '').concat(Object.values(typeof excluded.v === 'object' && excluded.v || {}).filter(x => typeof x === 'string')) : [],
      errors: [['Module 05 kỳ trước', revPrev], ['Module 05 kỳ này', revCur], ['Module 04 kỳ trước', ordPrev], ['Module 04 kỳ này', ordCur], ['Module 03', dropped]]
        .filter(([, r]) => !r.ok).map(([n, r]) => n + ': ' + r.error),
      loadedAt: Date.now()
    };
  };

  /** Ô "Thuốc?" của file ERP: TRUE / x / có / 1 / thuốc → là thuốc. */
  RMD.isDrugCell = v => v === true || v === 1 || /^(true|x|co|1|yes|y|thuoc|la thuoc)$/.test(RMD.norm(v));
  /** Danh mục thuốc của KH (Module 02: medicineCategory có thể là chuỗi / mảng / object). */
  RMD.medText = v => {
    if (v == null || v === false) return '';
    if (Array.isArray(v)) return v.map(RMD.medText).filter(Boolean).join(', ');
    if (typeof v === 'object') return Object.keys(v).map(k => typeof v[k] === 'string' ? v[k] : v[k] === true ? k : '').filter(Boolean).join(', ');
    const t = String(v).trim(); return /^(false|0|khong|không|-|n\/a)$/i.test(t) ? '' : t;
  };
  RMD.KINDS = { thuoc: '💊 Thuốc', non: '🧴 Không thuốc', both: '💊+🧴 Thuốc & không thuốc' };
  RMD.kindLabel = k => RMD.KINDS[k] || RMD.KINDS.non;
  /** Chỉ mục KH theo mã + tên từ dòng đơn hàng; gom SP + tiền để nêu "SP hay lấy" (tách thuốc / không thuốc). */
  function orderIndex(rows) {
    const idx = new Map();
    if (!rows || !rows.length) return { idx, n: 0, cols: {} };
    const c = RMD.cols(rows);
    if (!c.name && !c.code) return { idx, n: 0, cols: c };
    rows.forEach(r => {
      const keys = [];
      if (c.code && RMD.robust(r[c.code])) keys.push('c:' + RMD.robust(r[c.code]));
      if (c.name && RMD.robust(r[c.name])) keys.push('n:' + RMD.robust(r[c.name]));
      if (!keys.length) return;
      const prod = c.product ? String(r[c.product] || '').trim() : '';
      const amt = c.amount ? RMD.money(r[c.amount]) : 0;
      const isDrug = c.drug ? RMD.isDrugCell(r[c.drug]) : null;
      keys.forEach(k => {
        const e = idx.get(k) || { products: new Map(), amount: 0, drugAmt: 0, nonAmt: 0, drugKnown: !!c.drug, drugProducts: new Map(), nonProducts: new Map(), lines: 0 };
        e.amount += amt; e.lines++;
        if (isDrug === true) e.drugAmt += amt || 1; else if (isDrug === false) e.nonAmt += amt || 1;
        if (prod) {
          e.products.set(prod, (e.products.get(prod) || 0) + (amt || 1));
          if (isDrug === true) e.drugProducts.set(prod, (e.drugProducts.get(prod) || 0) + (amt || 1));
          else if (isDrug === false) e.nonProducts.set(prod, (e.nonProducts.get(prod) || 0) + (amt || 1));
        }
        idx.set(k, e);
      });
    });
    return { idx, n: rows.length, cols: c };
  }
  const keysOf = c => [RMD.robust(c.code) ? 'c:' + RMD.robust(c.code) : '', RMD.robust(c.name) ? 'n:' + RMD.robust(c.name) : ''].filter(Boolean);

  /**
   * Phân nhóm KH của NV máy này.
   * @returns {A:[], B:[], skipped:[{name, reason}], stats, warnings:[]}
   */
  /** Áp sổ giao NV (staffAssign) lên danh sách KH Module 02 — giống website. */
  function withAssign(src) {
    return (src.customers || []).map(c => {
      const k = (RMD.robust(c.code) ? 'c:' + RMD.robust(c.code) : 'n:' + RMD.robust(c.name)).replace(/[.#$\[\]\/]/g, '_');
      const a = src.assign && src.assign[k];
      return a && typeof a.staff === 'string' ? Object.assign({}, c, { staff: a.staff }) : c;
    });
  }
  /** Danh sách NV ĐANG KHAI trong AI-AGENT HOẠT ĐỘNG BÁN HÀNG (Module 02 — cột NV phụ trách + sổ giao NV),
   *  kèm số KH — để chọn từ danh sách thả xuống, không phải gõ tay. */
  /** Mobile 1.0.25 / KPI 2.4.0: danh sách NV CHÍNH THỨC = customerManagement/staffRoster (AI-AGENT HOẠT ĐỘNG BÁN HÀNG ›
   *  Cài đặt NV / Bộ phận, Module 02 Quản lý đặt hàng). Có roster → CHỈ hiện đúng các tên trong roster. */
  RMD.rosterNames = function (data) {
    const ls = data && (data.list != null ? data.list : data);
    const rows = Array.isArray(ls) ? ls : ls && typeof ls === 'object' ? Object.values(ls) : [];
    const seen = new Map();
    rows.forEach(r => { const n = (typeof r === 'string' ? r : String(r && r.name || '')).trim(); const k = RMD.staffBase(n); if (k && !seen.has(k)) seen.set(k, n); });
    return [...seen.values()];
  };
  RMD.staffList = function (src, cfgRaw, roster) {
    if (Array.isArray(roster) && roster.length) {
      const custs = withAssign(src);
      return roster.map(n => ({ name: n, base: RMD.staffBase(n),
        count: custs.filter(c => c.staff && (RMD.staffBase(c.staff) === RMD.staffBase(n) || RMD.staffMatch(c.staff, n))).length }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    const hid = RMD.hiddenSet(cfgRaw), m = new Map();
    withAssign(src).forEach(c => {
      const disp = RMD.staffDisplay(c.staff), base = RMD.staffBase(c.staff);
      if (!disp || !base || RMD.isHidden(disp, hid)) return;
      const e = m.get(base) || { name: disp, base, count: 0 };
      e.count++; m.set(base, e);
    });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  };

  /**
   * Lọc KH của NV máy này, xếp theo THỨ TỰ ƯU TIÊN:
   *   1) B — tháng trước KHÔNG có đơn, tháng này chưa đặt
   *   2) A — KHÔNG lấy lại sản phẩm kỳ trước (tháng trước có đơn mà tháng này chưa đặt, HOẶC tháng này đặt nhưng thiếu SP kỳ trước)
   *   3) C — đơn hàng GIẢM so với kỳ trước (đã đặt nhưng doanh số thấp hơn ngưỡng)
   * @returns {B:[], A:[], C:[], skipped:[], warnings:[], stats}
   */
  RMD.classify = function (src, me, cfgRaw, nowMs) {
    const cfg = RMD.normalize(cfgRaw);
    const warnings = (src.errors || []).map(e => '⚠️ ' + e);
    const customers = withAssign(src);
    // Chọn từ danh sách → khớp TUYỆT ĐỐI họ tên; chỉ khi tên không có trong dữ liệu mới khớp gần đúng.
    const meBase = RMD.staffBase(me);
    const exact = customers.some(c => RMD.staffBase(c.staff) === meBase);
    const mine = customers.filter(c => exact ? RMD.staffBase(c.staff) === meBase : RMD.staffMatch(c.staff, me));

    const prevRev = orderIndex(src.revPrev), prevOrd = orderIndex(src.ordPrev);
    const curRev = orderIndex(src.revCur), curOrd = orderIndex(src.ordCur);
    const m3prev = new Map(), m3cur = new Set();
    const missing = (src.p2 && src.p2.missing) || {};
    (src.dropped || []).forEach(d => {
      const prods = Array.isArray(d.products) ? d.products : Array.isArray(d.productsPrev) ? d.productsPrev : [];
      const ks = [d.key || d._key ? 'k:' + RMD.robust(d.key || d._key) : '', RMD.robust(d.name) ? 'n:' + RMD.robust(d.name) : ''].filter(Boolean);
      if (prods.length) ks.forEach(k => m3prev.set(k, prods.map(p => typeof p === 'string' ? p : (p && (p.name || p.product || p.ten)) || '').filter(Boolean)));
      const miss = missing[d.key || d._key];
      if (Object.keys(missing).length && !miss && prods.length) ks.forEach(k => m3cur.add(k));
    });
    const prevSources = prevRev.n + prevOrd.n + m3prev.size;
    if (!prevSources) warnings.push('⚠️ Chưa có dữ liệu đơn KỲ TRƯỚC (Module 05/04/03) → chưa xếp được nhóm A/C, KH chưa đặt được xếp nhóm B.');
    const curKnown = curRev.n + curOrd.n > 0;

    const now = new Date(nowMs == null ? Date.now() : nowMs);
    const frac = cfg.prorate ? Math.max(0.1, now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) : 1;
    const exNames = RMD.list(cfg.excludeNames), exNotes = RMD.rawList(cfg.excludeNotes).map(x => ({ raw: x, n: RMD.norm(x) })).filter(x => x.n);
    const exSet = new Set((src.excluded || []).map(RMD.robust).filter(Boolean));
    const A = [], B = [], C = [], D = [], skipped = [];
    let ordered = 0;
    const topProducts = e => e && e.products.size ? [...e.products.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]) : [];
    const topOf = m => m && m.size ? [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]) : [];
    const clean = arr => [...new Set(arr.map(p => String(p).replace(/\s+/g, ' ').trim()).filter(Boolean))];
    mine.forEach(c => {
      const name = String(c.name || '').trim(), ks = keysOf(c);
      if (!name) return;
      const nName = RMD.norm(name);
      const hit = (ix) => ks.map(k => ix.idx.get(k)).find(Boolean);
      const curE = hit(curRev) || hit(curOrd);
      const orderedNow = !!(c.ordered || c.medicineOrdered) || !!curE || ks.some(k => m3cur.has(k));
      if (orderedNow) ordered++;
      const pr = hit(prevRev) || hit(prevOrd);
      const m3 = ks.concat(c.code ? ['k:' + RMD.robust(c.code)] : []).map(k => m3prev.get(k)).find(Boolean);
      const hadPrev = !!pr || !!m3;
      const prevProducts = clean(pr ? topProducts(pr) : (m3 || []));
      // 💊 KH làm thuốc / 🧴 không thuốc (Module 02 medicineCategory + cờ đã đặt thuốc + cột "Thuốc?" của Module 05)
      const medCat = RMD.medText(c.medicineCategory || c.medicine || c.drugCategory);
      const drugProducts = clean(pr ? topOf(pr.drugProducts) : []).slice(0, 6);
      const nonProducts = clean(pr ? topOf(pr.nonProducts) : []).slice(0, 6);
      const prevDrug = pr ? pr.drugAmt : 0, prevNon = pr ? pr.nonAmt : 0;
      const isDrugKH = !!medCat || !!c.medicineOrdered || prevDrug > 0 || !!(curE && curE.drugAmt > 0);
      const isNonKH = !!c.ordered || prevNon > 0 || !!(curE && curE.nonAmt > 0) || !isDrugKH;
      const kind = isDrugKH && isNonKH ? 'both' : isDrugKH ? 'thuoc' : 'non';
      const orderedMed = !!c.medicineOrdered || !!(curE && curE.drugAmt > 0);
      const orderedNon = !!c.ordered || !!(curE && curE.nonAmt > 0);
      let group = '', products = [], note = '';
      if (!orderedNow) { group = hadPrev ? 'A' : 'B'; products = (kind === 'thuoc' && drugProducts.length ? drugProducts : prevProducts).slice(0, 3); }
      else if (isDrugKH && orderedNon && !orderedMed && (medCat || prevDrug > 0)) {
        // KH làm thuốc: tháng này đã đặt hàng không thuốc nhưng CHƯA đặt thuốc → nhắc thuốc (ưu tiên 2)
        group = 'A'; products = (drugProducts.length ? drugProducts : prevProducts).slice(0, 3); note = 'Đã đặt hàng không thuốc, CHƯA đặt thuốc tháng này';
      }
      else if (prevNon > 0 && orderedMed && !orderedNon) {
        group = 'A'; products = (nonProducts.length ? nonProducts : prevProducts).slice(0, 3); note = 'Đã đặt thuốc, CHƯA đặt hàng không thuốc tháng này';
      }
      else if (hadPrev && curE) {
        // đã đặt tháng này: thiếu SP kỳ trước → A ; doanh số giảm → C
        const curSet = new Set(topProducts(curE).map(RMD.robust));
        // SP kỳ trước chiếm ≥ 5% doanh số kỳ trước mà kỳ này chưa lấy (bỏ qua SP lẻ tẻ)
        const tot = pr ? [...pr.products.values()].reduce((x, y) => x + y, 0) : 0;
        const big = p => !pr || !tot || (pr.products.get(p) || 0) / tot >= 0.05;
        const lack = curSet.size ? prevProducts.filter(p => !curSet.has(RMD.robust(p)) && big(p)) : [];
        const prevAmt = pr ? pr.amount : 0, curAmt = curE.amount;
        if (lack.length) { group = 'A'; products = lack.slice(0, 3); note = 'Thiếu ' + lack.length + ' SP kỳ trước'; }
        else if (cfg.sendC && prevAmt > 0 && curAmt >= 0 && curAmt < prevAmt * frac * (1 - cfg.dropPct / 100)) {
          group = 'C'; products = prevProducts.slice(0, 3);
          note = 'Giảm ' + Math.round((1 - curAmt / (prevAmt * frac)) * 100) + '%' + (cfg.prorate && frac < 1 ? ' (so với cùng thời điểm)' : '');
        }
      }
      if (!group) {
        // 4️⃣ Tin khác: KH không thuộc nhóm 1–3 (hoặc chỉ KH đã đặt) — bỏ qua im lặng nếu không hợp lệ
        if (!cfg.sendD || (cfg.dAudience === 'ordered' && !orderedNow)) return;
        group = 'D';
      }
      const quiet = group === 'D';
      if (exNames.some(x => nName.includes(x))) return quiet || skipped.push({ name, reason: 'Tên nằm trong danh sách không nhắc' });
      if (cfg.skipExcluded && exSet.has(RMD.robust(name))) return quiet || skipped.push({ name, reason: 'KH bị loại ở Module 05' });
      const nt = RMD.norm([c.note, c.status, c.reportNote].filter(Boolean).join(' '));
      const badNote = exNotes.find(x => nt.includes(x.n));
      if (badNote) return quiet || skipped.push({ name, reason: 'Ghi chú có "' + badNote.raw + '"' });
      if (!RMD.validPhone(c.phone)) return quiet || skipped.push({ name, reason: 'Thiếu / sai số điện thoại' });
      const row = { group, code: String(c.code || ''), name, contact: String(c.contact || c.contactPerson || '').trim(),
        phone: RMD.phone(c.phone), staff: String(c.staff || ''), area: String(c.area || ''), address: String(c.address || '').slice(0, 160), products,
        prevAmount: pr ? Math.round(pr.amount) : 0, curAmount: curE ? Math.round(curE.amount) : 0, note,
        kind, medCat, drugProducts, nonProducts, orderedMed, orderedNon, prevDrug: Math.round(prevDrug), prevNon: Math.round(prevNon) };
      ({ A, B, C, D })[group].push(row);
    });
    const byPrev = (a, b) => b.prevAmount - a.prevAmount || a.name.localeCompare(b.name, 'vi');
    A.sort((a, b) => (a.curAmount > 0) - (b.curAmount > 0) || byPrev(a, b));   // chưa đặt gì trước, đặt thiếu SP sau
    B.sort((a, b) => a.name.localeCompare(b.name, 'vi')); C.sort(byPrev); D.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (!curKnown && cfg.sendC) warnings.push('ℹ️ Chưa có dữ liệu đơn KỲ NÀY (Module 05/04) → chưa xét được nhóm C (đơn giảm) và KH thiếu SP.');
    if (!mine.length) warnings.push('⚠️ Không thấy KH nào giao cho "' + me + '" trong Module 02. Chọn lại tên NV từ danh sách.');
    const all = A.concat(B, C, D);
    return { B, A, C, D, skipped, warnings, stats: { mine: mine.length, ordered, A: A.length, B: B.length, C: C.length, D: D.length, skipped: skipped.length, prevSources, exact,
      thuoc: all.filter(r => r.kind !== 'non').length, non: all.filter(r => r.kind !== 'thuoc').length } };
  };

  /* ===================== SOẠN TIN ===================== */
  /** Xưng hô người liên hệ: có sẵn "anh/chị/cô/chú…" thì giữ, không thì thêm "anh/chị". */
  RMD.honor = function (contact) {
    const c = String(contact || '').trim().replace(/\s+/g, ' ');
    if (!c || /^(không|khong|ko|chưa|n\/?a|-+|\.+)$/i.test(c)) return 'anh/chị';
    const first = RMD.norm(c).split(' ')[0];
    if (['anh', 'chi', 'co', 'chu', 'bac', 'em', 'ong', 'ba', 'di', 'thay', 'duoc', 'ds', 'a', 'c', 'mr', 'mrs'].includes(first)) return /^(Anh|Chị|Cô|Chú|Bác|Em|Ông|Bà|Dì|Thầy|Dược)\s/.test(c) ? c.charAt(0).toLowerCase() + c.slice(1) : c;
    return 'anh/chị ' + c;
  };
  /** Điền mẫu tin. Mẫu dùng [tên khách] [người liên hệ] [nhân viên] [sản phẩm] [tháng] [tháng trước] [mã KH]. */
  RMD.fill = function (tpl, row, ctx) {
    ctx = ctx || {};
    const now = ctx.now ? new Date(ctx.now) : new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const val = {
      'ten khach': row.name, 'ten khach hang': row.name, 'khach hang': row.name, 'ten kh': row.name, 'nha thuoc': row.name,
      'nguoi lien he': RMD.honor(row.contact), 'ten nguoi lien he': RMD.honor(row.contact), 'lien he': RMD.honor(row.contact),
      'nhan vien': ctx.staffShort || ctx.staff || '', 'ten nhan vien': ctx.staffShort || ctx.staff || '', 'nv': ctx.staffShort || ctx.staff || '',
      'san pham': row.products && row.products.length ? row.products.join(', ') : 'sản phẩm',
      'thang': 'tháng ' + (now.getMonth() + 1), 'thang nay': 'tháng ' + (now.getMonth() + 1), 'thang truoc': 'tháng ' + (prev.getMonth() + 1),
      'ma kh': row.code, 'ma khach': row.code, 'sdt': row.phone,
      'danh muc thuoc': row.medCat || 'thuốc', 'thuoc': row.drugProducts && row.drugProducts.length ? row.drugProducts.slice(0, 3).join(', ') : (row.medCat || 'thuốc'),
      'san pham thuoc': row.drugProducts && row.drugProducts.length ? row.drugProducts.slice(0, 3).join(', ') : 'thuốc',
      'loai khach': RMD.kindLabel(row.kind).replace(/^\S+\s/, '')
    };
    return String(tpl || '').replace(/[\[{]([^\]}\n]{1,30})[\]}]/g, (m, k) => {
      const v = val[RMD.norm(k)]; return v == null ? m : v;
    }).replace(/[ \t]+/g, ' ').replace(/ ([,.!?])/g, '$1').trim();
  };
  /** Tên gọi ngắn của NV để ký trong tin (bỏ phòng ban). "Nguyễn Thị Phấn - KD" → "Nguyễn Thị Phấn". */
  /** Nhãn nhóm theo thứ tự ưu tiên. */
  RMD.GROUPS = [
    { g: 'B', icon: '1️⃣', label: 'Tháng trước KHÔNG có đơn', short: 'Không có đơn' },
    { g: 'A', icon: '2️⃣', label: 'Không lấy lại sản phẩm kỳ trước', short: 'Không lấy lại SP' },
    { g: 'C', icon: '3️⃣', label: 'Đơn hàng giảm so với kỳ trước', short: 'Đơn giảm' },
    { g: 'D', icon: '4️⃣', label: 'Tin khác: báo giá · ảnh · thông báo', short: 'Tin khác' }
  ];
  RMD.gNo = g => ({ B: '1', A: '2', C: '3', D: '4' })[g] || g;
  /** Mẫu tin dùng thật: mẫu riêng của máy (nếu đã soạn) → mẫu chung. */
  RMD.templateFor = (g, cfg, own) => {
    const t = own && String(own['template' + g] || '').trim();
    return t || RMD.normalize(cfg)['template' + g];
  };
  RMD.staffDisplay = s => String(s || '').split(/\s+[-–|]\s+|\s*\(/)[0].trim();

  /* ===================== LỊCH ===================== */
  /** Lần chạy kế tiếp (ms) sau thời điểm from, theo các mốc ngày/giờ đã chọn. */
  RMD.nextRun = function (cfgRaw, from) {
    const cfg = RMD.normalize(cfgRaw);
    const t0 = from == null ? Date.now() : from;
    const base = new Date(t0); base.setHours(0, 0, 0, 0);
    let best = null;
    for (let i = 0; i < 70 && !best; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      cfg.slots.forEach(s => {
        let hit = false;
        if (s.type === 'week') hit = d.getDay() === s.dow;
        else {
          const want = Math.min(s.day, lastDay);
          if (cfg.skipSunday) {
            const orig = new Date(d.getFullYear(), d.getMonth(), want);
            const eff = orig.getDay() === 0 ? new Date(orig.getFullYear(), orig.getMonth(), orig.getDate() + 1) : orig;
            hit = RMD.ymd(eff) === RMD.ymd(d);
            // dời từ ngày cuối tháng → Thứ 2 đầu tháng sau
            if (!hit && d.getDate() === 1) {
              const pm = new Date(d.getFullYear(), d.getMonth() - 1, 1), pl = new Date(d.getFullYear(), d.getMonth(), 0).getDate();
              const po = new Date(pm.getFullYear(), pm.getMonth(), Math.min(s.day, pl));
              if (po.getDay() === 0 && RMD.ymd(new Date(po.getFullYear(), po.getMonth(), po.getDate() + 1)) === RMD.ymd(d)) hit = true;
            }
          } else hit = d.getDate() === want;
        }
        if (!hit) return;
        const [h, m] = s.time.split(':').map(Number);
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0).getTime();
        if (at > t0 && (!best || at < best)) best = at;
      });
    }
    return best;
  };
  /** n lần chạy sắp tới — để NV tự kiểm lịch có đúng không. */
  RMD.upcoming = function (cfgRaw, n, from) {
    const out = []; let t = from == null ? Date.now() : from;
    for (let i = 0; i < (n || 3); i++) { const x = RMD.nextRun(cfgRaw, t); if (!x) break; out.push(x); t = x; }
    return out;
  };
  /** Mốc lịch gần nhất đã tới (≤ now), trong 40 ngày qua; null nếu không có. */
  RMD.lastSlot = function (cfgRaw, now) {
    now = now == null ? Date.now() : now;
    let t = now - 40 * 86400000, last = null;
    for (let i = 0; i < 80; i++) { const n = RMD.nextRun(cfgRaw, t); if (!n || n > now) break; last = n; t = n; }
    return last;
  };
  /** Tên NV có bị ẩn (không phải NV kinh doanh / đã nghỉ)? */
  RMD.hiddenSet = cfgRaw => new Set(RMD.list(RMD.normalize(cfgRaw).hiddenStaff).map(x => x.replace(/ /g, '')));
  RMD.isHidden = (name, set) => set.has(RMD.staffBase(name).replace(/ /g, ''));
  RMD.slotText = function (s) {
    s = RMD.cleanSlot(s); if (!s) return '';
    return (s.type === 'week' ? RMD.DOW[s.dow] + ' hằng tuần' : 'Ngày ' + s.day + ' hằng tháng') + ' lúc ' + s.time;
  };
  RMD.when = ms => { if (!ms) return '—'; const d = new Date(ms); return RMD.DOW[d.getDay()] + ' ' + RMD.pad(d.getDate()) + '/' + RMD.pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + RMD.pad(d.getHours()) + ':' + RMD.pad(d.getMinutes()); };
  /** Trong khung giờ gửi? Nếu không → thời điểm mở khung kế tiếp. */
  RMD.windowNext = function (cfgRaw, now) {
    const cfg = RMD.normalize(cfgRaw);
    const d = new Date(now == null ? Date.now() : now);
    const m = d.getHours() * 60 + d.getMinutes(), a = RMD.minutes(cfg.windowFrom), b = RMD.minutes(cfg.windowTo);
    const sunday = d.getDay() === 0 && cfg.skipSunday;
    if (!sunday && m >= a && m < b) return 0;
    const n = new Date(d); n.setSeconds(0, 0);
    if (sunday || m >= b) n.setDate(n.getDate() + 1);
    n.setHours(Math.floor(a / 60), a % 60, 0, 0);
    if (n.getDay() === 0 && cfg.skipSunday) n.setDate(n.getDate() + 1);
    return n.getTime();
  };

  G.HDA_RMD = RMD;
  if (typeof module === 'object' && module.exports) module.exports = RMD;
})(typeof globalThis !== 'undefined' ? globalThis : this);
