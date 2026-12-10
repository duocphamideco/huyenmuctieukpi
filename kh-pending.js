/* HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG — 2.4.0 · 🔎 LỌC KH CHƯA ĐẶT HÀNG (chính xác, không phụ thuộc AI đoán bước)
 *  - Công cụ orders_pending: KH của 1 NV chưa đặt hàng theo NGÀY (hôm qua / hôm nay / dd/mm) hoặc theo KỲ (tháng này),
 *    lọc 💊 thuốc / 🧴 không thuốc, đọc thẳng Firebase Module 02 (+ sổ "đã đặt" theo ngày orderAlertDailyV7),
 *    rồi ĐIỀU KHIỂN màn hình Module 02: chọn NV, lọc đúng danh sách, hiện thông báo trên trang.
 *  - Đường tắt: câu chat / lệnh giọng nói HUYỀN LIVE dạng "lọc KH của Hương chưa đặt hàng hôm qua" chạy thẳng công cụ
 *    (vài giây, không qua nhiều bước AI) → trả báo cáo để Huyền đọc lại bằng giọng nói.
 *  - "Nhắc KH … qua Zalo" trong HUYỀN LIVE → lập danh sách chờ duyệt ở tab 📨 Nhắc KH (KHÔNG tự gửi).
 * Cần: HDA (core/agent), HDA_RMD (remind-core). */
'use strict';
(function () {
  if (!window.HDA || HDA.pendingOrders) return;
  const RMD = window.HDA_RMD;
  const N = s => HDA.norm(s);
  const R = s => HDA.robust(s);
  const DOW = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const staffBase = s => RMD ? RMD.staffBase(s) : N(String(s || '').split(/\s+[-–|]\s+|\s*\(/)[0]);
  const staffDisp = s => RMD ? RMD.staffDisplay(s) : String(s || '').split(/\s+[-–|]\s+|\s*\(/)[0].trim();
  const medText = v => RMD ? RMD.medText(v) : (v ? String(v) : '');
  const step = t => { try { HDA.ui && HDA.ui.step && HDA.ui.step(t); } catch (_) {} };
  const dmy = d => HDA.pad(d.getDate()) + '/' + HDA.pad(d.getMonth() + 1) + '/' + d.getFullYear();

  /* ---------------- hiểu câu hỏi ---------------- */
  /** Ngày người dùng nói: hôm qua / hôm kia / hôm nay / ngày 8/12 → {date:'YYYY-MM-DD', label}; không nói ngày → null (tính theo kỳ). */
  HDA.parseDay = function (q, now) {
    const t = ' ' + N(q) + ' ', d0 = now ? new Date(now) : new Date();
    const at = n => { const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + n); return d; };
    let d = null, label = '';
    if (/ hom qua | ngay hom qua /.test(t)) { d = at(-1); label = 'hôm qua'; }
    else if (/ hom kia /.test(t)) { d = at(-2); label = 'hôm kia'; }
    else if (/ hom nay | ngay hom nay /.test(t)) { d = at(0); label = 'hôm nay'; }
    else {
      const mm = /(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?/.exec(String(q || '')) || /ngay (\d{1,2}) thang (\d{1,2})(?: nam (\d{2,4}))?/.exec(N(q));
      if (mm) {
        const dd = +mm[1], mo = +mm[2]; let y = mm[3] ? +mm[3] : d0.getFullYear(); if (y < 100) y += 2000;
        if (dd >= 1 && dd <= 31 && mo >= 1 && mo <= 12) { d = new Date(y, mo - 1, dd); if (!mm[3] && d > d0) d = new Date(y - 1, mo - 1, dd); label = 'ngày ' + dmy(d); }
      }
    }
    if (!d) return null;
    return { date: HDA.ymd(d), label: label + (/ngay/.test(N(label)) ? '' : ' (' + DOW[d.getDay()] + ' ' + dmy(d) + ')'), sunday: d.getDay() === 0 };
  };
  HDA.parseKind = function (q) {
    const t = ' ' + N(q) + ' ';
    if (/ (khong phai thuoc|khong thuoc|ngoai thuoc|non drug|non drugs|hang non|nhom non|my pham) /.test(t)) return 'non';
    if (/ (thuoc|lam thuoc|nhom thuoc|ban thuoc) /.test(t)) return 'thuoc';
    return '';
  };

  /* ---------------- dữ liệu ---------------- */
  async function customers(refresh) {
    const e = await HDA.loadDataset('orders_customers', { refresh: !!refresh }, {});   // Firebase + sổ giao NV (đúng như Module 02)
    return (e.rows || []).filter(c => c && c.name);
  }
  /** Danh sách NV kinh doanh đang có KH ở Module 02 (bỏ tên bị ẩn). */
  HDA.salesStaff = async function (list) {
    list = list || await customers();
    // ưu tiên danh sách NV chính thức của AI-AGENT HOẠT ĐỘNG BÁN HÀNG (customerManagement/staffRoster)
    let roster = [];
    try { if (!HDA._roster || Date.now() - HDA._roster.at > 600000) HDA._roster = { at: Date.now(), names: RMD && RMD.rosterNames ? RMD.rosterNames(await HDA.fbGet('quetbarcode', 'customerManagement/staffRoster')) : [] }; roster = HDA._roster.names; } catch (_) {}
    if (roster.length) return roster.map(n => ({ name: staffDisp(n), base: staffBase(n), count: list.filter(c => staffBase(c.staff) === staffBase(n)).length })).filter(s => s.base && (!HDA.staffFilter || HDA.staffFilter(s.name))).sort((a, b) => b.count - a.count);
    const m = new Map();
    list.forEach(c => { const b = staffBase(c.staff), d = staffDisp(c.staff); if (!b || !d) return; if (HDA.staffFilter && !HDA.staffFilter(d)) return; const e = m.get(b) || { name: d, base: b, count: 0 }; e.count++; m.set(b, e); });
    return [...m.values()].sort((a, b) => b.count - a.count);
  };
  /** Tìm NV nói tới trong câu (họ tên đầy đủ, hoặc tên gọi "Hương", "chị Ái", "Diệu Ái"). → {staff} | {ambiguous:[…]} | {} */
  HDA.findStaffIn = function (q, staff) {
    const t = ' ' + N(q) + ' ';
    const full = staff.filter(s => t.includes(' ' + s.base + ' '));
    if (full.length) return { staff: full.sort((a, b) => b.base.length - a.base.length)[0] };
    const scored = staff.map(s => {
      const w = s.base.split(' ');
      for (let k = Math.min(3, w.length - 1); k >= 1; k--) { const tail = w.slice(-k).join(' '); if (tail.length >= 2 && t.includes(' ' + tail + ' ')) return { s, k }; }
      return null;
    }).filter(Boolean).sort((a, b) => b.k - a.k);
    if (!scored.length) return {};
    const best = scored.filter(x => x.k === scored[0].k);
    return best.length === 1 ? { staff: best[0].s } : { ambiguous: best.map(x => x.s) };
  };
  const isDrugKH = c => !!medText(c.medicineCategory) || !!c.medicineOrdered;
  const kindOf = c => { const d = isDrugKH(c), n = !!c.ordered || !d; return d && n ? 'both' : d ? 'thuoc' : 'non'; };
  const KL = { thuoc: '💊 Thuốc', non: '🧴 Không thuốc', both: '💊+🧴 Cả hai' };

  /**
   * KH của NV chưa đặt hàng.
   * a = { staff, date:'YYYY-MM-DD'|'' (trống = cả kỳ), dayLabel, kind:'thuoc'|'non'|'', show:true, reveal:false, refresh:false }
   */
  HDA.pendingOrders = async function (a) {
    a = a || {};
    step('📥 Đọc danh sách KH Module 02 (Firebase)');
    const list = await customers(a.refresh);
    const staff = await HDA.salesStaff(list);
    let who = null;
    if (a.staff) {
      const f = HDA.findStaffIn(a.staff, staff);
      who = f.staff || staff.find(s => s.base === staffBase(a.staff)) || null;
      if (!who && f.ambiguous) return { ok: false, ask: 'Anh/chị muốn xem khách hàng của nhân viên nào?', options: f.ambiguous.map(s => s.name) };
      if (!who) return { ok: false, ask: 'Huyền chưa thấy nhân viên "' + a.staff + '" trong Module 02. Anh/chị chọn nhân viên:', options: staff.map(s => s.name).slice(0, 20) };
    } else return { ok: false, ask: 'Anh/chị muốn lọc khách hàng của nhân viên nào?', options: staff.map(s => s.name).slice(0, 20) };
    const mine = list.filter(c => staffBase(c.staff) === who.base);
    const kind = a.kind === 'thuoc' || a.kind === 'non' ? a.kind : '';
    const okKind = c => !kind || (kind === 'thuoc' ? kindOf(c) !== 'non' : kindOf(c) !== 'thuoc');
    const notOrderedKy = c => kind === 'thuoc' ? !c.medicineOrdered : kind === 'non' ? !c.ordered : !(c.ordered || c.medicineOrdered);
    let rows, ordered = [], scope;
    if (a.date) {
      step('📅 Đọc sổ KH đã đặt hàng ' + (a.dayLabel || a.date));
      const e = await HDA.loadDataset('orders_today', { date: a.date, refresh: true }, {});
      const log = e.rows || [];
      const hit = new Set(); log.forEach(x => { [x.customerId, x.customerName].forEach(v => { if (R(v)) hit.add(R(v)); }); });
      const did = c => hit.has(R(c.code)) || hit.has(R(c.name));
      ordered = mine.filter(did);
      rows = mine.filter(c => !did(c) && okKind(c));
      scope = (a.dayLabel || 'ngày ' + a.date);
    } else {
      rows = mine.filter(c => okKind(c) && notOrderedKy(c));
      ordered = mine.filter(c => okKind(c) && !notOrderedKy(c));
      scope = 'trong kỳ này';
    }
    // ưu tiên: chưa đặt cả kỳ → có danh mục thuốc → tên
    rows.sort((x, y) => ((x.ordered || x.medicineOrdered) ? 1 : 0) - ((y.ordered || y.medicineOrdered) ? 1 : 0) || String(x.name).localeCompare(String(y.name), 'vi'));
    const out = rows.map((c, i) => ({
      'STT': i + 1, 'Mã KH': c.code || '', 'Khách hàng': c.name || '', 'Người liên hệ': c.contact || c.contactPerson || '', 'SĐT': c.phone || '',
      'Loại KH': KL[kindOf(c)], 'Danh mục thuốc': medText(c.medicineCategory), 'Khu vực': c.area || '',
      'Trong kỳ': c.ordered && c.medicineOrdered ? 'Đã đặt (non + thuốc)' : c.medicineOrdered ? 'Đã đặt thuốc' : c.ordered ? 'Đã đặt non' : 'Chưa đặt cả kỳ',
      'Ghi chú': String(c.note || '').slice(0, 120), 'NV phụ trách': staffDisp(c.staff)
    }));
    const entry = { name: 'kh_chua_dat', rows: out, at: Date.now(), source: 'Module 02 · ' + who.name + ' · ' + scope, key: 'kh_chua_dat' };
    HDA.cache.set('kh_chua_dat', entry);
    try { await HDA.sbCall({ cmd: 'set', name: 'kh_chua_dat', value: out }, 30000); } catch (_) {}

    // 🖥️ điều khiển màn hình Module 02: chọn NV → lọc đúng danh sách
    let screen = '';
    if (a.show !== false) {
      try {
        step('🖥️ Mở Module 02 · chọn NV ' + who.name);
        const o = await HDA.openModule('bh', 'orders', { staff: who.name });
        const f = await HDA.page(o.tabId, 'ordersFilterStaff', [who.name]).catch(e => ({ ok: false, error: e.message }));
        const keys = rows.map(c => c.code || c.name).filter(Boolean);
        step('🔎 Lọc trên màn hình: ' + keys.length + ' KH chưa đặt ' + scope);
        const s = await HDA.page(o.tabId, 'ordersShowOnly', [keys.length ? keys : ['__khong_co__'], 'KH của ' + who.name + ' chưa đặt ' + scope + (kind ? ' · ' + KL[kind] : '')]);
        screen = s && s.ok ? 'Đã lọc trên màn hình Module 02: ' + s.visibleRows + ' dòng' + (f && f.ok === false ? ' (ô lọc NV: ' + f.error + ')' : '') : 'Chưa lọc được trên màn hình: ' + ((s && s.error) || 'lỗi');
        if (a.reveal) { if (HDA.revealSite) await HDA.revealSite('bh').catch(() => {}); else { const t = document.querySelector('.tab[data-view="screen"]'); if (t) t.click(); } }
      } catch (e) { screen = 'Chưa mở được màn hình Module 02 (' + (e.message || e) + ') — danh sách vẫn lấy đủ từ dữ liệu.'; }
    }
    const chuaKy = rows.filter(c => !(c.ordered || c.medicineOrdered)).length;
    const nThuoc = rows.filter(c => kindOf(c) !== 'non').length;
    return { ok: true, staff: who.name, scope, kind: kind || 'all', total: mine.length, pending: rows.length, ordered: ordered.length, pendingNoOrderInKy: chuaKy, pendingDrug: nThuoc,
      orderedNames: ordered.slice(0, 15).map(c => c.name), sunday: !!a.sunday, screen, storedAs: 'kh_chua_dat (xuất Excel: {"tool":"excel","args":{"dataset":"kh_chua_dat"}})',
      list: out.slice(0, 60) };
  };

  /** Báo cáo gọn (chat hiển thị đủ, HUYỀN LIVE đọc phần đầu). */
  HDA.pendingReport = function (r, a) {
    if (!r.ok) return r.error || '';
    const L = [];
    const kindTxt = r.kind === 'thuoc' ? ' (nhóm thuốc)' : r.kind === 'non' ? ' (nhóm không thuốc)' : '';
    L.push('Dạ, nhân viên **' + r.staff + '** phụ trách ' + r.total + ' khách hàng. ' + (a && a.date
      ? (r.sunday ? '⚠️ ' + r.scope + ' là Chủ nhật (không ghi nhận đặt hàng). ' : '') + 'Có **' + r.ordered + ' KH đã đặt** và **' + r.pending + ' KH chưa đặt hàng ' + r.scope + '**' + kindTxt + '; trong số chưa đặt có ' + r.pendingNoOrderInKy + ' KH chưa đặt cả kỳ này.'
      : 'Có **' + r.pending + ' KH chưa đặt hàng ' + r.scope + '**' + kindTxt + ', ' + r.ordered + ' KH đã đặt.') +
      (r.pendingDrug ? ' Trong danh sách chưa đặt có ' + r.pendingDrug + ' KH làm thuốc.' : ''));
    if (a && a.date && r.orderedNames.length) L.push('✅ Đã đặt ' + r.scope + ': ' + r.orderedNames.join(', ') + (r.ordered > r.orderedNames.length ? '…' : '') + '.');
    if (r.list.length) {
      L.push('', '**Danh sách chưa đặt** (ưu tiên KH chưa đặt cả kỳ):');
      r.list.slice(0, 40).forEach(x => L.push((x['STT']) + '. ' + x['Khách hàng'] + (x['Người liên hệ'] ? ' – ' + x['Người liên hệ'] : '') + (x['SĐT'] ? ' – ' + x['SĐT'] : '') + ' · ' + x['Loại KH'] + (x['Danh mục thuốc'] ? ' (' + x['Danh mục thuốc'] + ')' : '') + (x['Trong kỳ'] !== 'Chưa đặt cả kỳ' ? ' · ' + x['Trong kỳ'] : '')));
      if (r.pending > 40) L.push('… và ' + (r.pending - 40) + ' KH nữa — nói "xuất Excel" để Huyền tải đủ danh sách.');
    }
    if (r.screen) L.push('', '🖥️ ' + r.screen);
    L.push('', '👉 Đề xuất: ' + (r.pending ? 'gọi/nhắn trước ' + Math.min(10, r.pending) + ' KH đầu danh sách; muốn nhắc qua Zalo thì nói "nhắc KH chưa đặt của ' + r.staff + ' qua Zalo" — Huyền lập danh sách để anh/chị duyệt trước khi gửi.' : 'không có KH cần nhắc.'));
    return L.join('\n');
  };

  /* ---------------- công cụ cho bộ não AI ---------------- */
  HDA.tools.orders_pending = async function (a) {
    const day = a.date ? (/^\d{4}-\d{2}-\d{2}$/.test(a.date) ? { date: a.date, label: 'ngày ' + a.date.split('-').reverse().join('/') } : HDA.parseDay(a.date)) : null;
    const r = await HDA.pendingOrders({ staff: a.staff, date: day && day.date, dayLabel: day && day.label, sunday: day && day.sunday, kind: a.kind, show: a.show !== false, reveal: !!a.reveal });
    if (!r.ok && r.ask) return { ok: false, needAsk: true, ask: r.ask, options: r.options };
    return Object.assign({ report: HDA.pendingReport(r, { date: day && day.date }) }, r, { list: r.list.slice(0, 30) });
  };
  const origPrompt = HDA.systemPrompt;
  HDA.systemPrompt = function (sk) {
    return origPrompt.call(this, sk) + '\n\nCÔNG CỤ ƯU TIÊN — KH CHƯA ĐẶT HÀNG:\n' +
      '- {"tool":"orders_pending","args":{"staff":"tên NV (gần đúng)","date":"YYYY-MM-DD | hôm qua | hôm nay | (trống = cả kỳ này)","kind":"thuoc|non|(trống)","show":true,"reveal":false}} → lấy KH của NV chưa đặt hàng theo NGÀY hoặc theo KỲ, kèm loại KH 💊 thuốc / 🧴 không thuốc và danh mục thuốc; TỰ mở Module 02, chọn NV và lọc đúng danh sách trên màn hình; lưu DATA/dataset "kh_chua_dat" (xuất Excel: excel {"dataset":"kh_chua_dat"}). LUÔN dùng công cụ này cho câu hỏi "KH của … chưa đặt/chưa lên đơn …" thay vì tự load + js. Trả lời bằng trường "report" của kết quả.\n' +
      '- NHẮC KH QUA ZALO: Huyền KHÔNG tự gửi Zalo. Khi người dùng muốn nhắc KH chưa đặt hàng qua Zalo → trả {"final":"…"} hướng dẫn nói/gõ "nhắc KH chưa đặt của <NV> qua Zalo" để Huyền lập danh sách chờ duyệt ở tab 📨 Nhắc KH.';
  };

  /* ---------------- đường tắt cho chat + HUYỀN LIVE ---------------- */
  function intentOf(q) {
    const t = ' ' + N(q) + ' ';
    if (/ nhac /.test(t) && /zalo|chua (co )?don|chua dat|dat hang|len don/.test(t)) return 'remind';
    if (!/ (khach|kh|nha thuoc|quay thuoc|khach hang) /.test(t)) return '';
    if (!/ chua (dat|len don|co don|mua|lay hang|order)| khong (dat|len don|co don)/.test(t)) return '';
    if (/doanh (thu|so)|ky truoc|san pham|ke hoach|kpi/.test(t)) return '';   // câu phân tích phức tạp → bộ não AI
    return 'pending';
  }
  HDA.fastIntent = intentOf;
  const prevRun = HDA.runAgent;
  HDA.runAgent = async function (question, history, skill, ui, signal, opts) {
    const it = intentOf(question);
    if (!it || (opts && (opts.images || opts.pdfs))) return prevRun.apply(this, arguments);
    try {
      HDA.ui = ui;
      // câu trả lời lựa chọn NV ("→ Nhân viên / lựa chọn: X") nối với câu gốc
      const q = String(question);
      const staffList = await HDA.salesStaff();
      const found = HDA.findStaffIn(q, staffList);
      if (it === 'remind') {
        if (!HDA.remindPrepare) return prevRun.apply(this, arguments);
        ui && ui.step && ui.step('📨 Lập danh sách nhắc KH chờ duyệt (chưa gửi Zalo)');
        return Object.assign({ route: 'local' }, await HDA.remindPrepare(found.staff ? found.staff.name : ''));
      }
      if (!found.staff) return { ask: found.ambiguous ? 'Anh/chị muốn lọc khách hàng của nhân viên nào?' : 'Anh/chị muốn lọc khách hàng chưa đặt hàng của nhân viên nào?', options: (found.ambiguous || staffList).map(s => s.name).slice(0, 20), route: 'local' };
      const day = HDA.parseDay(q);
      const kind = HDA.parseKind(q.replace(/\n→[\s\S]*$/, ''));
      const reveal = HDA.liveActive ? HDA.liveActive() : / (loc|hien|mo|xem tren|cho xem) /.test(' ' + N(q) + ' ');
      const r = await HDA.pendingOrders({ staff: found.staff.name, date: day && day.date, dayLabel: day && day.label, sunday: day && day.sunday, kind, show: true, reveal });
      if (!r.ok && r.ask) return { ask: r.ask, options: r.options, route: 'local' };
      let text = HDA.pendingReport(r, { date: day && day.date });
      if (/excel|xuat file|tai file/.test(N(q))) {
        const x = await HDA.tools.excel({ dataset: 'kh_chua_dat', filename: 'KH_chua_dat_' + N(r.staff).replace(/ /g, '_') + '_' + (day ? day.date : 'ky_nay'), sheet: 'KH chưa đặt' });
        text += '\n\n📗 Đã xuất Excel: ' + (x.filename || '') + ' (' + r.pending + ' dòng).';
      }
      return { text, route: 'local' };
    } catch (e) {
      if (signal && signal.aborted) throw e;
      return prevRun.apply(this, arguments);    // lỗi → để bộ não AI xử lý như cũ
    }
  };
})();
