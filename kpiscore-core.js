/* HUYỀN THÔNG MINH · ⭐ CHẤM KPI — lõi dùng chung (extension PC, IDECO SUITE, HUYỀN KPI MOBILE).
 * Dữ liệu: Firebase "kpi" (kpikdchuyenvien) — danh mục NV (kpiEmployeeDirectory_v1/employees),
 * bảng KPI (kpiBoards_kd), danh mục Bảng 5 thưởng (kpiBonusConfig_kd) và Bảng 6 trừ (kpiPenaltyConfig_kd).
 * Chỉ ĐỌC Firebase; việc ghi điểm làm qua trang KPI tổ chức (pagectl.kpiApply → bấm "Lưu lại" như người dùng). */
'use strict';
(function () {
  const K = {};
  K.DB = 'kpi';
  K.P = { emp: 'kpiEmployeeDirectory_v1/employees', boards: 'kpiBoards_kd', bonus: 'kpiBonusConfig_kd', penalty: 'kpiPenaltyConfig_kd' };
  K.BONUS_DEFAULT = [
    { key: 'fast', label: 'Hoàn thành nhanh – đúng nhiệm vụ họp bàn giao', rate: 6 },
    { key: 'coord', label: 'Nỗ lực điều phối & phối hợp tốt việc giao phát sinh', rate: 6 },
    { key: 'idea', label: 'Ý kiến đóng góp được áp dụng, mang lại hiệu quả tốt', rate: 8 },
    { key: 'target', label: 'Mục tiêu giao: nỗ lực & có nhắc mà hoàn thành', rate: 10 },
    { key: 'obey', label: 'Tuân thủ & tuân lệnh cấp quản lý hoàn thành việc', rate: 6 },
    { key: 'uvs', label: 'Nỗ lực phát triển đơn hàng thành công sản phẩm UVS (Oral Ulcer gel, UVS Cremelas, UVS Nailcare, UVS Silicone) / kỳ', rate: 15 },
    { key: 'plan', label: 'Lập kế hoạch & khai báo báo cáo (các dạng) / kỳ', rate: 6 },
    { key: 'detect', label: 'Phát hiện sai sót của đồng nghiệp, có nhắc nhở, hạn chế rủi ro cho công ty', rate: 6 }
  ];
  K.PENALTY_DEFAULT = [
    { key: 'kd_data', label: 'Sai sót số liệu kinh doanh', rate: 4 },
    { key: 'kt_data', label: 'Sai sót số liệu kế toán – hóa đơn – hạch toán', rate: 6 },
    { key: 'deadline', label: 'Không cam kết đúng thời gian thực hiện (trễ deadline)', rate: 3 },
    { key: 'declare', label: 'Không tuân thủ khai báo', rate: 4 },
    { key: 'security', label: 'Không tuân thủ bảo mật thông tin', rate: 20 },
    { key: 'bgd', label: 'Không thực hiện nội dung đã thống nhất với Ban Giám đốc trước đó', rate: 6 },
    { key: 'remind', label: 'Việc phải đợi nhắc trên 2 lần (bất kỳ nội dung nào liên quan công việc)', rate: 4 },
    { key: 'attitude', label: 'Thái độ hợp tác thiếu trách nhiệm gây chậm trễ công việc tổ chức', rate: 10 }
  ];

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  K.norm = norm;
  const clean = list => (Array.isArray(list) ? list : list && typeof list === 'object' ? Object.values(list) : [])
    .filter(x => x && x.key && String(x.label || '').trim())
    .map(x => ({ key: String(x.key), label: String(x.label).trim(), rate: Math.round((parseFloat(x.rate) || 0) * 100) / 100 }))
    .filter(x => x.rate > 0);
  K.fmt = v => String(Math.round((Number(v) || 0) * 100) / 100).replace('.', ',');

  /* ---------------------------- đọc dữ liệu ---------------------------- */
  K.loadCatalogs = async function () {
    const [b, p] = await Promise.all([HDA.fbGet(K.DB, K.P.bonus).catch(() => null), HDA.fbGet(K.DB, K.P.penalty).catch(() => null)]);
    const bonus = clean(b && b.items), penalty = clean(p && p.items);
    return { bonus: bonus.length ? bonus : K.BONUS_DEFAULT.slice(), penalty: penalty.length ? penalty : K.PENALTY_DEFAULT.slice(), cap: (b && b.cap > 0) ? Number(b.cap) : 30 };
  };
  /** Danh mục NV khai ở BẢNG ĐÁNH GIÁ (menu KPI tổ chức) — đúng danh sách dropdown "Tên nhân viên" của trang KPI. */
  K.loadEmployees = async function (hidden) {
    const v = await HDA.fbGet(K.DB, K.P.emp);
    const hid = new Set(String(hidden || '').split(/[,;\n]/).map(norm).filter(Boolean));
    return Object.keys(v || {}).map(id => Object.assign({ id }, v[id] || {}))
      .filter(e => String(e.who || '').trim() && !hid.has(norm(e.who)))
      .sort((a, b) => String(a.who).localeCompare(String(b.who), 'vi'));
  };
  const recPeriod = r => { const p = String(r.period || ''); if (/^\d{4}-\d{2}$/.test(p)) return p; const d = String(r.creationDate || ''); return /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : ''; };
  K.recPeriod = recPeriod;
  let boardsCache = null;
  /** Các bảng KPI của 1 NV (mới nhất trước). Thử truy vấn theo employeeId, không được thì tải cả nhánh (lưu tạm 3 phút). */
  K.loadBoards = async function (emp, fresh) {
    const base = HDA_DB[K.DB];
    let all = null;
    if (emp && emp.id) {
      try {
        const url = base + '/' + K.P.boards + '.json?orderBy=' + encodeURIComponent('"employeeId"') + '&equalTo=' + encodeURIComponent(JSON.stringify(String(emp.id)));
        const r = await HDA.fetchTimeout(url, { cache: 'no-store' }, 30000);
        if (r.ok) { const v = await r.json(); if (v && Object.keys(v).length) all = v; }
      } catch (e) {}
    }
    if (!all) {
      if (fresh || !boardsCache || Date.now() - boardsCache.at > 180000) boardsCache = { at: Date.now(), v: await HDA.fbGet(K.DB, K.P.boards) || {} };
      all = boardsCache.v;
    }
    const nm = emp ? norm(emp.who) : '';
    return Object.keys(all || {}).map(id => Object.assign({ id }, all[id])).filter(r => r && (r.id || r.creatorName) &&
      (!emp || String(r.employeeId || '') === String(emp.id) || (!r.employeeId && norm(r.creatorName) === nm)))
      .map(r => Object.assign(r, { id: r.id || r._id, _period: recPeriod(r) }))
      .sort((a, b) => String(b.creationDate || '').localeCompare(String(a.creationDate || '')) || String(b.lastModified || '').localeCompare(String(a.lastModified || '')));
  };
  K.loadBoard = id => HDA.fbGet(K.DB, K.P.boards + '/' + id);
  K.boardLabel = r => { const p = r._period || recPeriod(r); const sc = r.scores || {}; return 'Kỳ ' + (p ? p.slice(5) + '/' + p.slice(0, 4) : '?') + ' · lập ' + (r.creationDate || '?') + (sc.total != null ? ' · ' + K.fmt(sc.total) + ' điểm' : ''); };
  /** Trạng thái Bảng 5/6 của bản KPI đã lưu (khớp danh mục hiện tại + hạng mục cũ). */
  K.stateOf = function (rec, cat) {
    const bi = (rec && (rec.bonusItems || (rec.scores && rec.scores.bonus && rec.scores.bonus.items))) || [];
    const pi = (rec && (rec.penaltyItems || (rec.scores && rec.scores.penalty && rec.scores.penalty.items))) || [];
    const bm = {}; (Array.isArray(bi) ? bi : Object.values(bi)).forEach(x => { if (x && x.key) bm[x.key] = x; });
    const pm = {}; (Array.isArray(pi) ? pi : Object.values(pi)).forEach(x => { if (x && x.key) pm[x.key] = x; });
    const bonus = cat.bonus.map(it => ({ key: it.key, label: it.label, rate: bm[it.key] ? (parseFloat(bm[it.key].rate) || it.rate) : it.rate, checked: !!(bm[it.key] && (bm[it.key].checked === true || bm[it.key].checked === 'true')), note: (bm[it.key] && bm[it.key].note) || '' }));
    const penalty = cat.penalty.map(it => ({ key: it.key, label: it.label, rate: pm[it.key] ? (parseFloat(pm[it.key].rate) || it.rate) : it.rate, count: (pm[it.key] && parseInt(pm[it.key].count, 10)) || 0, note: (pm[it.key] && pm[it.key].note) || '' }));
    Object.values(bm).forEach(x => { if (!bonus.some(b => b.key === x.key)) bonus.push({ key: x.key, label: x.label || 'Thưởng khác', rate: parseFloat(x.rate) || 0, checked: !!x.checked, note: x.note || '', old: true }); });
    Object.values(pm).forEach(x => { if (!penalty.some(b => b.key === x.key)) penalty.push({ key: x.key, label: x.label || 'Lỗi khác', rate: parseFloat(x.rate) || 0, count: parseInt(x.count, 10) || 0, note: x.note || '', old: true }); });
    const sc = (rec && rec.scores) || {};
    const bonSum = Math.min(cat.cap || 30, bonus.filter(b => b.checked).reduce((x, b) => x + b.rate, 0));
    const penSum = penalty.reduce((x, p) => x + p.rate * p.count, 0);
    const pick = (v, d) => v == null || v === '' ? d : v;
    return { bonus, penalty, scores: { base: sc.baseTotal, bonus: pick(sc.bonus && sc.bonus.evaluation, bonSum), penalty: pick(sc.penalty ? sc.penalty.points : rec && rec.penaltyPoints, penSum), total: sc.total } };
  };

  /* ---------------------------- hiểu góp ý ---------------------------- */
  const NEG = /\b(sai|loi|khong|tre|cham|vi pham|quen|thieu|nham|lo |phai nhac|bi nhac|khong chiu|tre han|qua han|that hen|bo sot|sot)\b/;
  const POS = /\b(khen|tot|xuat sac|hoan thanh|dong gop|no luc|ho tro|phat hien|sang kien|tich cuc|dat|vuot|chu dong|nhanh|dung han|tuan thu tot)\b/;
  // Từ khóa gợi ý thêm cho danh mục mặc định (danh mục sửa được: vẫn so khớp theo chữ của hạng mục)
  const HINT = {
    kd_data: ['sai so lieu', 'so lieu kinh doanh', 'sai doanh so', 'sai bao cao', 'so lieu sai', 'nham so lieu', 'sai sot so lieu'],
    kt_data: ['ke toan', 'hoa don', 'hach toan', 'sai hoa don', 'xuat hoa don sai', 'chung tu'],
    deadline: ['tre deadline', 'tre han', 'qua han', 'khong dung han', 'cham tien do', 'khong dung thoi gian', 'khong dung cam ket', 'that hua', 'tre', 'deadline', 'cham tre'],
    declare: ['khai bao', 'khong khai bao', 'khong bao cao', 'quen khai bao', 'chua khai bao'],
    security: ['bao mat', 'lo thong tin', 'tiet lo', 'ro ri', 'chia se tai khoan', 'mat khau'],
    bgd: ['ban giam doc', 'bgd', 'da thong nhat', 'giam doc', 'khong lam theo chi dao'],
    remind: ['nhac nhieu', 'phai nhac', 'nhac tren 2', 'nhac 2 lan', 'nhac 3 lan', 'nhac mai', 'doi nhac'],
    attitude: ['thai do', 'thieu trach nhiem', 'khong hop tac', 'dun day', 'gay cham tre'],
    fast: ['hoan thanh nhanh', 'ban giao', 'hop ban giao', 'xong som', 'dung nhiem vu'],
    coord: ['dieu phoi', 'phoi hop', 'phat sinh'],
    idea: ['y kien', 'dong gop', 'sang kien', 'de xuat duoc ap dung', 'cai tien'],
    target: ['muc tieu', 'dat chi tieu', 'vuot chi tieu', 'hoan thanh muc tieu', 'dat doanh so'],
    obey: ['tuan thu', 'tuan lenh', 'nghe loi quan ly', 'chap hanh'],
    uvs: ['uvs', 'oral ulcer', 'cremelas', 'nailcare', 'silicone'],
    plan: ['lap ke hoach', 'ke hoach', 'khai bao bao cao', 'bao cao day du'],
    detect: ['phat hien sai sot', 'nhac nho dong nghiep', 'han che rui ro', 'phat hien loi']
  };
  const STOP = new Set('va hoac cac cua cho voi trong ky moi lan nhung duoc la co khong mot hai ba bang theo den tu khi da se dang viec ngay nay do the nao gi nhan vien ban em anh chi minh'.split(' '));
  const toks = s => norm(s).split(' ').filter(w => w.length > 1 && !STOP.has(w));
  const NUMW = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
  function countIn(n) {
    const m = n.match(/(\d+|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\s*(lan|lần|loi|vu|truong hop)\b/);
    if (!m) return 1; const v = /\d/.test(m[1]) ? parseInt(m[1], 10) : NUMW[m[1]]; return Math.max(1, Math.min(10, v || 1));
  }
  function scoreItem(n, nt, it) {
    let s = 0; const lt = toks(it.label);
    const hit = lt.filter(w => nt.includes(w)).length; s += hit / Math.max(3, lt.length) * 6;
    (HINT[it.key] || []).forEach(h => { if ((' ' + n + ' ').includes(' ' + h + ' ')) s += h.split(' ').length >= 2 ? 4 : 1.5; });
    if (n.includes(norm(it.label))) s += 8;
    return s;
  }
  /** So khớp không cần AI (dự phòng / bổ sung): tách câu, chấm điểm từng hạng mục, chọn mục khớp nhất. */
  K.matchLocal = function (text, cat) {
    const parts = String(text || '').split(/\n+|[.;!?]+(?=\s|$)|,?\s+(?:và|còn|ngoài ra|thêm nữa|đồng thời|bên cạnh đó)\s+/i).map(x => x.trim()).filter(Boolean);
    const acts = [], unmatched = [];
    parts.forEach(p => {
      const n = norm(p), nt = toks(p);
      // nhãn chọn từ dropdown: "Vi phạm: …" / "Khen thưởng: …"
      const forcedPen = /^(vi pham|bang 6|tru diem)\b/.test(n), forcedBon = /^(khen thuong|bang 5|thuong)\b/.test(n);
      const neg = forcedPen || (!forcedBon && NEG.test(' ' + n + ' ')), pos = forcedBon || (!forcedPen && POS.test(' ' + n + ' '));
      const tryList = (list, table) => list.map(it => ({ it, s: scoreItem(n, nt, it), table })).sort((a, b) => b.s - a.s)[0];
      const pb = tryList(cat.penalty, 'penalty'), bb = tryList(cat.bonus, 'bonus');
      let best = null;
      if (forcedPen) best = pb; else if (forcedBon) best = bb;
      else if (neg && !pos) best = pb.s >= 2 ? pb : null;
      else if (pos && !neg) best = bb.s >= 2 ? bb : null;
      else best = [pb, bb].sort((a, b) => b.s - a.s)[0];
      if (!best || best.s < 2) { unmatched.push(p); return; }
      const prev = acts.find(a => a.table === best.table && a.key === best.it.key);
      const note = p.replace(/^(vi phạm|khen thưởng|khen|lỗi|bảng [56])\s*[:：-]\s*/i, '').replace(new RegExp('^' + best.it.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[-–:]?\\s*', 'i'), '').trim();
      if (prev) { if (best.table === 'penalty') prev.count += countIn(n); if (note) prev.note = (prev.note ? prev.note + '; ' : '') + note; return; }
      acts.push({ table: best.table, key: best.it.key, label: best.it.label, rate: best.it.rate, count: best.table === 'penalty' ? countIn(n) : 1, note: note.slice(0, 200), reason: 'Khớp từ khóa với hạng mục', conf: Math.min(1, best.s / 8) });
    });
    return { actions: acts, unmatched };
  };
  /** Nhờ AI đọc góp ý → hạng mục Bảng 5 / Bảng 6 (chỉ dùng key trong danh mục). */
  K.matchAI = async function (text, cat, who) {
    const list = (arr, sign) => arr.map(x => `- ${x.key} | ${x.label} | ${sign}${K.fmt(x.rate)} điểm`).join('\n');
    const sys = `Bạn là Huyền, trợ lý chấm KPI của công ty IDECO. Đọc GÓP Ý của quản lý về nhân viên và quy về đúng hạng mục trong 2 bảng:
BẢNG 5 — KHEN THƯỞNG (mỗi hạng mục chỉ tính 1 lần/kỳ):
${list(cat.bonus, '+')}
BẢNG 6 — VI PHẠM (trừ điểm MỖI LẦN, cộng dồn):
${list(cat.penalty, '−')}
Quy tắc:
- Chỉ dùng "key" có trong danh mục. Không bịa hạng mục. Ý nào không khớp hạng mục nào → đưa vào "unmatched".
- Lời khen/thành tích → table "bonus". Lỗi/sai sót/vi phạm/trễ hẹn → table "penalty".
- "count" = số lần vi phạm được nêu rõ trong góp ý (mặc định 1). Thưởng luôn count 1.
- "note" = minh chứng ngắn gọn bằng tiếng Việt (việc gì, ngày nào nếu có), tối đa 160 ký tự, viết lại từ góp ý.
- "reason" = vì sao chọn hạng mục này (ngắn).
Chỉ trả về JSON, không giải thích: {"actions":[{"table":"penalty","key":"…","count":1,"note":"…","reason":"…"}],"unmatched":["…"],"summary":"…"}`;
    const r = await HDA.callAI([{ role: 'system', content: sys }, { role: 'user', content: 'Nhân viên: ' + (who || '') + '\nGóp ý: ' + text }], null, { timeoutMs: 45000 });
    const t = String(r && r.text || ''); const m = t.match(/\{[\s\S]*\}/); if (!m) throw new Error('AI chưa trả kết quả đúng dạng');
    const j = JSON.parse(m[0]);
    const acts = [];
    (j.actions || []).forEach(a => {
      const table = a.table === 'bonus' ? 'bonus' : 'penalty', it = cat[table].find(x => x.key === a.key);
      if (!it) return;
      const prev = acts.find(x => x.table === table && x.key === it.key);
      const cnt = table === 'penalty' ? Math.max(1, Math.min(10, parseInt(a.count, 10) || 1)) : 1;
      if (prev) { if (table === 'penalty') prev.count += cnt; return; }
      acts.push({ table, key: it.key, label: it.label, rate: it.rate, count: cnt, note: String(a.note || '').slice(0, 200), reason: String(a.reason || '').slice(0, 160), conf: 1 });
    });
    return { actions: acts, unmatched: (j.unmatched || []).map(String).slice(0, 8), summary: String(j.summary || '') };
  };
  K.analyze = async function (text, cat, who, useAI) {
    const loc = K.matchLocal(text, cat);
    if (!useAI) return Object.assign(loc, { by: 'local' });
    try {
      const ai = await K.matchAI(text, cat, who);
      if (ai.actions.length) return Object.assign(ai, { by: 'ai' });
      return Object.assign(loc, { by: 'local', aiNote: 'AI không thấy hạng mục khớp — Huyền dùng so khớp từ khóa.' });
    } catch (e) { return Object.assign(loc, { by: 'local', aiNote: 'AI chưa phản hồi (' + String(e.message || e).slice(0, 80) + ') — Huyền dùng so khớp từ khóa.' }); }
  };
  /** Ghép với trạng thái hiện tại → dòng thay đổi để xem trước. */
  K.plan = function (acts, state, dateTxt) {
    const now = new Date(), d = dateTxt || String(now.getDate()).padStart(2, '0') + '/' + String(now.getMonth() + 1).padStart(2, '0');
    return acts.map(a => {
      const cur = (a.table === 'bonus' ? state.bonus : state.penalty).find(x => x.key === a.key) || {};
      const note = (d + ': ' + (a.note || a.label)).slice(0, 220);
      if (a.table === 'bonus') return Object.assign({}, a, { note, from: cur.checked ? 'Đạt' : 'Chưa đạt', to: 'Đạt', delta: cur.checked ? 0 : a.rate, already: !!cur.checked });
      const c0 = cur.count || 0, c1 = Math.min(20, c0 + a.count);
      return Object.assign({}, a, { note, from: c0, to: c1, delta: -(c1 - c0) * a.rate });
    });
  };

  /* ---------------------------- xuất file ---------------------------- */
  const tableName = { table1: 'Bảng 1', table2: 'Bảng 2', table3: 'Bảng 3', table4: 'Bảng 4' };
  function kpiRows(rec) {
    const nr = Array.isArray(rec.normalizedRows) ? rec.normalizedRows : rec.normalizedRows ? Object.values(rec.normalizedRows) : [];
    if (nr.length) return nr.filter(Boolean).map(r => [tableName[r.tableKey] || r.tableKey, r.indicator || '', r.target || '', Number(r.weight) || 0, Number(r.achievedPoints) || 0, Math.round(Number(r.attainmentPct) || 0) + '%']);
    return (rec.kpiRows || []).filter(Boolean).map(r => ['Bảng 1', r.kpiIndicator || '', r.achievedIndicator || '', Number(r.kpiScore) || 0, Number(r.scoreEvaluation) || 0, '']);
  }
  const fileBase = (rec, ext) => ('KPI_' + (rec.creatorName || 'NV') + '_' + (recPeriod(rec) || rec.creationDate || '')).normalize('NFC').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '_') + '.' + ext;
  K.summaryRows = function (rec, st) {
    const sc = rec.scores || {}, g = k => sc[k] && sc[k].evaluation != null ? sc[k].evaluation : '';
    return [['Nhân viên', rec.creatorName || ''], ['Bộ phận', rec.department || ''], ['Kỳ', recPeriod(rec)], ['Ngày lập', rec.creationDate || ''],
      ['Điểm Bảng 1', g('table1')], ['Điểm Bảng 2', g('table2')], ['Điểm Bảng 3', g('table3')], ['Điểm Bảng 4', g('table4')],
      ['Tổng 4 bảng KPI', sc.baseTotal != null ? sc.baseTotal : ''], ['Điểm thưởng (Bảng 5)', st.scores.bonus != null ? st.scores.bonus : ''],
      ['Điểm trừ (Bảng 6)', st.scores.penalty != null ? st.scores.penalty : ''], ['TỔNG ĐIỂM CUỐI KỲ', sc.total != null ? sc.total : ''],
      ['Nhận xét quản lý', rec.managerComment || ''], ['Điểm mạnh', rec.strengths || ''], ['Cần cải thiện', rec.improvements || ''], ['Đề xuất', rec.recommendations || '']];
  };
  K.excelBlob = function (rec, cat) {
    if (!window.XLSX) throw new Error('Thiếu thư viện Excel');
    const st = K.stateOf(rec, cat), X = window.XLSX, wb = X.utils.book_new();
    const add = (name, aoa, widths) => { const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws, name); };
    add('Tổng hợp', [['BẢNG KPI — IDECO', ''], ...K.summaryRows(rec, st)], [26, 70]);
    add('Bảng 1-4', [['Bảng', 'Chỉ tiêu KPI', 'Mục tiêu / chỉ số đạt', 'Trọng số', 'Điểm đạt', '% đạt']].concat(kpiRows(rec)), [9, 60, 34, 10, 10, 8]);
    add('Bảng 5 Thưởng', [['STT', 'Hạng mục khen thưởng', 'Điểm cộng', 'Đạt trong kỳ', 'Ghi chú / minh chứng']].concat(st.bonus.map((b, i) => [i + 1, b.label, b.rate, b.checked ? 'Đạt' : 'Chưa đạt', b.note])), [5, 64, 10, 12, 50]);
    add('Bảng 6 Vi phạm', [['STT', 'Hạng mục vi phạm', 'Điểm trừ / lần', 'Số lần trong kỳ', 'Cộng dồn', 'Ghi chú / minh chứng']].concat(st.penalty.map((p, i) => [i + 1, p.label, p.rate, p.count, p.count ? -(p.rate * p.count) : 0, p.note])), [5, 64, 12, 14, 10, 50]);
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    return { blob: new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename: fileBase(rec, 'xlsx') };
  };
  /** Đặc tả PDF cho HDA.makeDoc (pdfmake, đủ dấu tiếng Việt). */
  K.pdfSpec = function (rec, cat) {
    const st = K.stateOf(rec, cat), sc = rec.scores || {};
    const rows = kpiRows(rec);
    return { format: 'pdf', title: 'BẢNG KPI — ' + (rec.creatorName || ''), subtitle: (rec.department || '') + ' · Kỳ ' + recPeriod(rec) + ' · Ngày lập ' + (rec.creationDate || ''), filename: fileBase(rec, 'pdf'),
      sections: [
        { heading: 'Tổng điểm', kpis: [{ label: 'Tổng 4 bảng KPI', value: K.fmt(sc.baseTotal) }, { label: 'Điểm thưởng', value: '+' + K.fmt(st.scores.bonus) }, { label: 'Điểm trừ', value: '−' + K.fmt(st.scores.penalty) }, { label: 'TỔNG CUỐI KỲ', value: K.fmt(sc.total) }] },
        rows.length ? { heading: 'Bảng 1–4 · Chỉ tiêu KPI', table: { columns: ['Bảng', 'Chỉ tiêu', 'Mục tiêu', 'Trọng số', 'Điểm đạt', '% đạt'], rows } } : null,
        { heading: 'Bảng 5 · Điểm thưởng (1 lần/kỳ)', table: { columns: ['Hạng mục', 'Điểm', 'Đạt', 'Ghi chú'], rows: st.bonus.map(b => [b.label, '+' + K.fmt(b.rate), b.checked ? '✓ Đạt' : '—', b.note]) } },
        { heading: 'Bảng 6 · Điểm trừ (mỗi lần)', table: { columns: ['Hạng mục', 'Điểm/lần', 'Số lần', 'Cộng dồn', 'Ghi chú'], rows: st.penalty.map(p => [p.label, '−' + K.fmt(p.rate), p.count, p.count ? '−' + K.fmt(p.rate * p.count) : '0', p.note]) } },
        (rec.managerComment || rec.strengths || rec.improvements) ? { heading: 'Nhận xét quản lý', bullets: [rec.managerComment && 'Nhận xét: ' + rec.managerComment, rec.strengths && 'Điểm mạnh: ' + rec.strengths, rec.improvements && 'Cần cải thiện: ' + rec.improvements, rec.recommendations && 'Đề xuất: ' + rec.recommendations].filter(Boolean) } : null
      ].filter(Boolean) };
  };
  globalThis.HDA_KPS = K;
  if (typeof module !== 'undefined') module.exports = K;
})();
