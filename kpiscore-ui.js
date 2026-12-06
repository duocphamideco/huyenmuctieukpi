/* HUYỀN THÔNG MINH · ⭐ CHẤM KPI — giao diện (dùng chung extension PC / IDECO SUITE / HUYỀN KPI MOBILE).
 * Chọn NV (danh mục KPI tổ chức) → chọn bảng KPI của kỳ → gõ góp ý (hoặc chọn hạng mục Bảng 5 / Bảng 6 từ danh sách)
 * → Huyền hiểu góp ý, chọn đúng hạng mục → tự mở đúng bảng KPI của NV → tích thưởng / +1 lần lỗi → ghi chú → bấm "Lưu lại".
 * Có Hoàn tác, xuất PDF / Excel. Hỏi trong Chat ("Vy sai sót số liệu…", "xuất PDF KPI của Hoài") → tự chuyển sang tab này. */
'use strict';
(function () {
  const K = window.HDA_KPS; if (!K || typeof HDA === 'undefined') return;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MOBILE = !(window.chrome && chrome.scripting);
  const LS = { auto: 'hda_kps_auto_v1', ai: 'hda_kps_ai_v1', emp: 'hda_kps_emp_v1', log: 'hda_kps_log_v1' };
  const st = { emps: [], cat: null, emp: null, boards: [], rec: null, state: null, plan: null, busy: false, text: '' };
  const getLS = async k => (await chrome.storage.local.get(k))[k];
  const setLS = (k, v) => chrome.storage.local.set({ [k]: v });

  /* ---------------- dựng tab ---------------- */
  const nav = $('.tabs'), setTab = nav && nav.querySelector('[data-view="settings"]');
  if (!nav || $('#view-kpis')) return;
  const tab = document.createElement('button'); tab.className = 'tab'; tab.dataset.view = 'kpis'; tab.setAttribute('role', 'tab'); tab.textContent = '⭐ KPI';
  nav.insertBefore(tab, setTab);
  const css = document.createElement('style');
  css.textContent = `
#view-kpis .kps-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#view-kpis select,#view-kpis textarea{width:100%;box-sizing:border-box}
#view-kpis select{padding:8px;border-radius:10px;font-size:14px}
#view-kpis .kps-row select{flex:1;min-width:0}
#kpsText{min-height:96px;font-size:14px;line-height:1.45;padding:10px;border-radius:12px}
.kps-sum{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}
.kps-sum div{background:#fff7f5;border:1px solid #f3d6cf;border-radius:10px;padding:6px;text-align:center;font-size:11.5px;color:#64748b}
.kps-sum b{display:block;font-size:18px;color:#1f2430}.kps-sum .t b{color:#dc2626}
.kps-chips{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 2px}
.kps-chip{font-size:11.5px;border-radius:8px;padding:2px 7px;background:#f1f5f9;border:1px solid #cbd5e1}
.kps-chip.b{background:#fffbeb;border-color:#fcd34d;color:#92400e}.kps-chip.p{background:#fef2f2;border-color:#fca5a5;color:#991b1b}
.kps-act{border:1px solid #e2e8f0;border-radius:12px;padding:8px 10px;margin:6px 0;background:#fff;display:flex;gap:8px;align-items:flex-start}
.kps-act.b{border-left:5px solid #d97706}.kps-act.p{border-left:5px solid #dc2626}
.kps-act .m{flex:1;min-width:0;font-size:13px;line-height:1.4}.kps-act .m b{font-size:13.5px}
.kps-act .d{font-weight:800;white-space:nowrap;font-size:14px}.kps-act.b .d{color:#b45309}.kps-act.p .d{color:#b91c1c}
.kps-act input[type=text]{width:100%;box-sizing:border-box;margin-top:4px;font-size:12.5px;padding:5px 7px;border-radius:8px;border:1px solid #cbd5e1}
.kps-act .n{display:flex;align-items:center;gap:4px;margin-top:4px;font-size:12.5px}
.kps-act .n button{padding:0 9px;border-radius:7px}
.kps-tot{font-size:15px;font-weight:800;margin:8px 0;padding:8px 10px;border-radius:10px;background:#f8fafc}
.kps-un{font-size:12.5px;color:#9a3412;background:#fff7ed;border-radius:10px;padding:6px 9px;margin:6px 0}
.kps-log{font-size:12.5px;border-bottom:1px dashed #e2e8f0;padding:6px 0}
.kps-log .u{float:right}
.kps-ok{color:#0e9f6e;font-weight:700}
.kps-warn{font-size:12.5px;font-weight:700;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:6px 9px;margin:4px 0}
.kps-per{display:inline-block;font-weight:800;color:#fff;background:#ee3a23;border-radius:8px;padding:1px 8px}.kps-err{color:#b91c1c;font-weight:700}
`;
  document.head.appendChild(css);
  const view = document.createElement('section'); view.id = 'view-kpis'; view.className = 'view';
  view.innerHTML = `
  <div class="card">
    <h3>⭐ Huyền chấm KPI thông minh</h3>
    <p class="muted">Chọn nhân viên → gõ góp ý (khen hoặc lỗi) → Huyền chọn đúng hạng mục <b>Bảng 5 – Khen thưởng</b> / <b>Bảng 6 – Vi phạm</b>, tự mở đúng bảng KPI của nhân viên, tích / cộng thêm 1 lần lỗi, ghi chú rồi bấm <b>Lưu lại</b>.</p>
    <label class="lbl">Nhân viên <span class="muted">(danh mục khai ở menu KPI tổ chức)</span>
      <div class="kps-row"><select id="kpsEmp"><option value="">⏳ Đang tải danh sách nhân viên…</option></select><button id="kpsReload" class="ghost" title="Tải lại">🔄</button></div></label>
    <label class="lbl">Kỳ chấm KPI <span class="muted">(mặc định kỳ hiện tại — chỉ mở bảng KPI của đúng kỳ này)</span><select id="kpsPeriod"></select></label>
    <div id="kpsPerWarn"></div>
    <label class="lbl">Bảng KPI của kỳ <select id="kpsBoard"><option value="">— Chọn nhân viên trước —</option></select></label>
    <div id="kpsCur"></div>
  </div>
  <div class="card">
    <h3>💬 Góp ý cho nhân viên</h3>
    <div class="kps-row">
      <select id="kpsPickB"><option value="">🏆 Bảng 5 – chọn hạng mục khen thưởng…</option></select>
      <select id="kpsPickP"><option value="">⚠️ Bảng 6 – chọn hạng mục vi phạm…</option></select>
    </div>
    <textarea id="kpsText" placeholder="Ví dụ: Sai sót số liệu báo cáo doanh số ngày 3/12. Không khai báo khách hàng 2 lần trong tuần. Khen: phát hiện sai sót hóa đơn của đồng nghiệp, hạn chế rủi ro."></textarea>
    <div class="kps-row" style="justify-content:space-between">
      <label class="chk"><input type="checkbox" id="kpsAuto"> Tự lưu ngay (không chờ xác nhận)</label>
      <label class="chk"><input type="checkbox" id="kpsAI"> Dùng AI hiểu góp ý</label>
    </div>
    <div class="row wrap end"><button id="kpsClear" class="ghost">Xóa</button><button id="kpsGo" class="primary">🤖 Huyền chấm điểm</button></div>
    <p class="muted" id="kpsMsg"></p>
  </div>
  <div class="card" id="kpsPlanCard" hidden>
    <h3>📝 Huyền đề xuất chấm</h3>
    <div id="kpsPlan"></div>
    <div class="row wrap end" id="kpsPlanActs"><button id="kpsCancel" class="ghost">Bỏ</button><button id="kpsApply" class="primary">✅ Áp dụng & Lưu</button></div>
    <div id="kpsResult"></div>
  </div>
  <div class="card">
    <h3>📤 Xuất bảng KPI</h3>
    <p class="muted">Xuất bảng KPI đang chọn (Bảng 1–6, tổng điểm, nhận xét).</p>
    <div class="row wrap"><button id="kpsPdf" class="ghost">📄 Xuất PDF</button><button id="kpsXlsx" class="ghost">📊 Xuất Excel</button><button id="kpsPdfApp" class="ghost">📄 PDF mẫu ứng dụng</button><button id="kpsOpen" class="ghost">🌐 Mở trang KPI</button></div>
    <p class="muted" id="kpsExpMsg"></p>
  </div>
  <div class="card"><h3>🕘 Lần chấm gần đây <span class="muted">(máy này)</span></h3><div id="kpsLog"><p class="muted">Chưa có.</p></div></div>`;
  const settingsView = $('#view-settings');
  settingsView.parentNode.insertBefore(view, settingsView);

  function showTab() {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === 'view-kpis'));
    document.body.classList.remove('show-screen');
  }
  tab.addEventListener('click', () => { showTab(); if (!st.emps.length) init(); });

  /* ---------------- điều khiển trang KPI (PC: tab ẩn · điện thoại: khung ẩn) ---------------- */
  async function pg(fn, args) {
    if (MOBILE) { await HDA.ensureSkillTab('kpi'); return HDA.page('kpi', fn, args); }
    const { tab: t } = await HDA.ensureSkillTab('kpi', { focus: false });
    return HDA.page(t.id, fn, args);
  }
  async function saveBlob(blob, fn) {
    if (HDA.saveBlob) return HDA.saveBlob(blob, fn);
    const url = URL.createObjectURL(blob);
    try { await chrome.downloads.download({ url, filename: fn, saveAs: false }); }
    catch (e) { const a = document.createElement('a'); a.href = url; a.download = fn; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const msg = (t, cls) => { $('#kpsMsg').innerHTML = cls ? '<span class="' + cls + '">' + t + '</span>' : t; };

  /* ---------------- tải dữ liệu ---------------- */
  async function hiddenStaff() {
    try { const c = await getLS('hda_rmd_cfg_v1'); if (c && c.hiddenStaff) return c.hiddenStaff; } catch (e) {}
    return 'Hoàng Trung Thuần';
  }
  let inited = null;
  function init(force) {
    if (inited && !force) return inited;
    return (inited = (async () => {
      $('#kpsAuto').checked = (await getLS(LS.auto)) !== false;
      $('#kpsAI').checked = (await getLS(LS.ai)) !== false;
      try {
        const [emps, cat] = await Promise.all([K.loadEmployees(await hiddenStaff()), K.loadCatalogs()]);
        st.emps = emps; st.cat = cat;
      } catch (e) { $('#kpsEmp').innerHTML = '<option value="">⚠️ Chưa tải được danh sách: ' + esc(e.message) + '</option>'; inited = null; return; }
      const saved = await getLS(LS.emp);
      $('#kpsEmp').innerHTML = '<option value="">— Chọn nhân viên —</option>' + st.emps.map(e => '<option value="' + esc(e.id) + '">' + esc(e.who) + (e.dept ? ' · ' + esc(e.dept) : '') + (e.role ? ' · ' + esc(e.role) : '') + '</option>').join('');
      $('#kpsPickB').innerHTML = '<option value="">🏆 Bảng 5 – chọn hạng mục khen thưởng…</option>' + st.cat.bonus.map(b => '<option value="' + esc(b.key) + '">+' + K.fmt(b.rate) + ' · ' + esc(b.label) + '</option>').join('');
      $('#kpsPickP').innerHTML = '<option value="">⚠️ Bảng 6 – chọn hạng mục vi phạm…</option>' + st.cat.penalty.map(b => '<option value="' + esc(b.key) + '">−' + K.fmt(b.rate) + ' · ' + esc(b.label) + '</option>').join('');
      paintPeriods();
      if (saved && st.emps.some(e => e.id === saved) && !st.emp) { $('#kpsEmp').value = saved; await pickEmp(saved); }
      paintLog();
    })());
  }
  /* ---------------- kỳ chấm: mặc định kỳ hiện tại, chỉ mở bảng của đúng kỳ ---------------- */
  const pad2 = n => String(n).padStart(2, '0');
  const curPeriod = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
  const perLabel = p => p ? p.slice(5) + '/' + p.slice(0, 4) : '?';
  const shiftPer = (p, k) => { let y = +p.slice(0, 4), m = +p.slice(5) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + pad2(m); };
  st.period = curPeriod();
  function paintPeriods() {
    const cur = curPeriod(), set = new Set([cur, shiftPer(cur, -1), shiftPer(cur, -2), st.period]);
    (st.boards || []).forEach(b => b._period && set.add(b._period));
    const list = [...set].filter(Boolean).sort().reverse();
    const has = p => (st.boards || []).filter(b => b._period === p).length;
    $('#kpsPeriod').innerHTML = list.map(p => '<option value="' + p + '">' + (p === cur ? '📅 Kỳ hiện tại · ' : 'Kỳ ') + perLabel(p) + (st.emp ? (has(p) ? ' · ' + has(p) + ' bảng' : ' · chưa có bảng') : '') + '</option>').join('');
    $('#kpsPeriod').value = st.period;
    $('#kpsPerWarn').innerHTML = st.period !== cur ? '<div class="kps-warn">⚠️ Đang chọn kỳ ' + perLabel(st.period) + ' — không phải kỳ hiện tại ' + perLabel(cur) + '. Huyền sẽ hỏi lại trước khi lưu.</div>' : '';
  }
  async function pickPeriod(p, boardId) {
    st.period = p || curPeriod(); paintPeriods();
    st.rec = null; st.state = null; $('#kpsPlanCard').hidden = true;
    if (!st.emp) return;
    const bs = st.boards.filter(b => b._period === st.period);
    if (!bs.length) {
      const others = [...new Set(st.boards.map(b => b._period).filter(Boolean))].map(perLabel);
      $('#kpsBoard').innerHTML = '<option value="">Chưa có bảng KPI kỳ ' + perLabel(st.period) + '</option>';
      $('#kpsCur').innerHTML = '<p class="kps-err">⚠️ ' + esc(st.emp.who) + ' chưa có bảng KPI kỳ ' + perLabel(st.period) + '. Huyền không chấm vào kỳ khác để tránh chấm nhầm.</p>' +
        '<p class="muted" style="font-size:12.5px">Mở 🌐 trang KPI → lập bảng có <b>ngày lập trong tháng ' + perLabel(st.period) + '</b> rồi bấm Lưu lại' + (others.length ? '; hoặc đổi <b>Kỳ chấm</b> (đang có: ' + others.join(', ') + ')' : '') + '.</p>';
      return;
    }
    $('#kpsBoard').innerHTML = bs.map((b, i) => '<option value="' + esc(b.id) + '">' + (i === 0 && bs.length > 1 ? '🆕 ' : '') + esc(K.boardLabel(b)) + '</option>').join('');
    $('#kpsBoard').value = boardId && bs.some(b => b.id === boardId) ? boardId : bs[0].id;
    await pickBoard($('#kpsBoard').value);
  }
  async function pickEmp(id, boardId) {
    st.emp = st.emps.find(e => e.id === id) || null; st.boards = []; st.rec = null; st.state = null;
    $('#kpsCur').innerHTML = ''; $('#kpsBoard').innerHTML = '<option value="">' + (st.emp ? '⏳ Đang tải bảng KPI…' : '— Chọn nhân viên trước —') + '</option>';
    if (!st.emp) { paintPeriods(); return; }
    await setLS(LS.emp, id);
    try { st.boards = await K.loadBoards(st.emp); } catch (e) { $('#kpsBoard').innerHTML = '<option value="">⚠️ ' + esc(e.message) + '</option>'; return; }
    const keep = boardId && st.boards.find(b => b.id === boardId);
    await pickPeriod(keep ? keep._period : st.period, boardId);
  }
  async function pickBoard(id, fresh) {
    st.rec = st.boards.find(b => b.id === id) || null;
    if (fresh && id) { try { const r = await K.loadBoard(id); if (r) { st.rec = Object.assign({ id }, r, { _period: K.recPeriod(r) }); const i = st.boards.findIndex(b => b.id === id); if (i >= 0) st.boards[i] = st.rec; } } catch (e) {} }
    st.state = st.rec ? K.stateOf(st.rec, st.cat) : null;
    paintCur();
  }
  function paintCur() {
    if (!st.state) { $('#kpsCur').innerHTML = ''; return; }
    const s = st.state.scores, f = v => v == null || v === '' ? '—' : K.fmt(v);
    const bon = st.state.bonus.filter(b => b.checked), pen = st.state.penalty.filter(p => p.count > 0);
    $('#kpsCur').innerHTML = `<div class="kps-sum"><div>4 bảng KPI<b>${f(s.base)}</b></div><div>Thưởng<b>+${f(s.bonus)}</b></div><div>Trừ<b>−${f(s.penalty)}</b></div><div class="t">Tổng<b>${f(s.total)}</b></div></div>
      <div class="kps-chips">${bon.map(b => '<span class="kps-chip b">✓ ' + esc(b.label) + '</span>').join('') || '<span class="muted" style="font-size:12px">Bảng 5: chưa có thưởng</span>'}</div>
      <div class="kps-chips">${pen.map(p => '<span class="kps-chip p">' + p.count + '× ' + esc(p.label) + '</span>').join('') || '<span class="muted" style="font-size:12px">Bảng 6: chưa có vi phạm</span>'}</div>`;
  }
  $('#kpsEmp').addEventListener('change', e => pickEmp(e.target.value));
  $('#kpsBoard').addEventListener('change', e => pickBoard(e.target.value, true));
  $('#kpsPeriod').addEventListener('change', e => pickPeriod(e.target.value));
  $('#kpsReload').onclick = () => { st.emp = null; init(true); };
  $('#kpsAuto').addEventListener('change', e => setLS(LS.auto, e.target.checked));
  $('#kpsAI').addEventListener('change', e => setLS(LS.ai, e.target.checked));
  const insertLine = line => { const ta = $('#kpsText'); ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + line; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); };
  $('#kpsPickB').addEventListener('change', e => { const it = st.cat.bonus.find(b => b.key === e.target.value); if (it) insertLine('Khen thưởng: ' + it.label + ' – '); e.target.value = ''; });
  $('#kpsPickP').addEventListener('change', e => { const it = st.cat.penalty.find(b => b.key === e.target.value); if (it) insertLine('Vi phạm: ' + it.label + ' – '); e.target.value = ''; });
  $('#kpsClear').onclick = () => { $('#kpsText').value = ''; $('#kpsPlanCard').hidden = true; msg(''); };

  /* ---------------- phân tích góp ý → đề xuất ---------------- */
  async function analyze(autoFromChat) {
    if (st.busy) return;
    const text = $('#kpsText').value.trim();
    if (!st.emp) { msg('⚠️ Chọn nhân viên trước.', 'kps-err'); $('#kpsEmp').focus(); return; }
    if (!st.rec) { msg('⚠️ ' + esc(st.emp.who) + ' chưa có bảng KPI kỳ ' + perLabel(st.period) + ' để chấm.', 'kps-err'); return; }
    if (!text) { msg('Gõ góp ý hoặc chọn hạng mục ở Bảng 5 / Bảng 6.', 'kps-err'); return; }
    st.busy = true; $('#kpsGo').disabled = true; msg('⏳ Huyền đang đọc góp ý…');
    try {
      const r = await K.analyze(text, st.cat, st.emp.who, $('#kpsAI').checked);
      st.text = text;
      st.plan = K.plan(r.actions, st.state);
      paintPlan(r);
      msg(r.aiNote ? '⚠️ ' + esc(r.aiNote) : (r.by === 'ai' ? '✅ Huyền 6.1 đã hiểu góp ý.' : '✅ Huyền đã so khớp hạng mục.'));
      if (st.plan.length && $('#kpsAuto').checked) await apply();
    } catch (e) { msg('⚠️ ' + esc(e.message || e), 'kps-err'); }
    finally { st.busy = false; $('#kpsGo').disabled = false; }
  }
  function paintPlan(r) {
    $('#kpsPlanCard').hidden = false; $('#kpsResult').innerHTML = ''; $('#kpsPlanActs').hidden = false;
    if (!st.plan.length) {
      $('#kpsPlan').innerHTML = '<p class="kps-err">Huyền chưa thấy góp ý khớp hạng mục nào của Bảng 5 / Bảng 6. Thử ghi rõ hơn, hoặc chọn hạng mục từ 2 danh sách thả xuống.</p>' +
        (r && r.unmatched && r.unmatched.length ? '<div class="kps-un">Chưa khớp: ' + r.unmatched.map(esc).join(' · ') + '</div>' : '');
      $('#kpsApply').disabled = true; return;
    }
    $('#kpsApply').disabled = false;
    const s0 = st.state.scores;
    $('#kpsPlan').innerHTML = '<p class="muted">Nhân viên <b>' + esc(st.emp.who) + '</b> · Kỳ chấm <span class="kps-per">' + perLabel(st.rec._period) + '</span> · ' + esc(K.boardLabel(st.rec)) + '</p>' +
      st.plan.map((a, i) => {
        const b = a.table === 'bonus';
        return `<div class="kps-act ${b ? 'b' : 'p'}" data-i="${i}"><div class="m"><b>${b ? '🏆 Bảng 5' : '⚠️ Bảng 6'} · ${esc(a.label)}</b>
          <div class="n">${b ? (a.already ? '<span class="muted">Đã đạt từ trước — chỉ thêm ghi chú (thưởng tính 1 lần/kỳ)</span>' : 'Chưa đạt → <b>✓ Đạt</b>') :
            `Số lần: ${a.from} → <button class="ghost kps-dn">−</button><b class="kps-to">${a.to}</b><button class="ghost kps-up">+</button>`}</div>
          <input type="text" class="kps-note" value="${esc(a.note)}" title="Ghi chú / minh chứng">
          ${a.reason ? '<div class="muted" style="font-size:11.5px">💡 ' + esc(a.reason) + '</div>' : ''}</div>
          <div class="d">${b ? (a.already ? '+0' : '+' + K.fmt(a.rate)) : '−' + K.fmt((a.to - a.from) * a.rate)}</div><button class="ghost kps-x" title="Bỏ dòng này">✕</button></div>`;
      }).join('') +
      (r && r.unmatched && r.unmatched.length ? '<div class="kps-un">Ý chưa khớp hạng mục (Huyền không chấm): ' + r.unmatched.map(esc).join(' · ') + '</div>' : '') +
      '<div class="kps-tot" id="kpsTot"></div>';
    paintTot();
    $('#kpsPlan').querySelectorAll('.kps-act').forEach(row => {
      const a = st.plan[+row.dataset.i];
      row.querySelector('.kps-note').addEventListener('input', e => { a.note = e.target.value; });
      row.querySelector('.kps-x').onclick = () => { st.plan.splice(+row.dataset.i, 1); paintPlan(r); };
      const up = row.querySelector('.kps-up'), dn = row.querySelector('.kps-dn');
      if (up) up.onclick = () => { a.to = Math.min(20, a.to + 1); a.count = a.to - a.from; row.querySelector('.kps-to').textContent = a.to; row.querySelector('.d').textContent = '−' + K.fmt((a.to - a.from) * a.rate); paintTot(); };
      if (dn) dn.onclick = () => { a.to = Math.max(a.from + 1, a.to - 1); a.count = a.to - a.from; row.querySelector('.kps-to').textContent = a.to; row.querySelector('.d').textContent = '−' + K.fmt((a.to - a.from) * a.rate); paintTot(); };
    });
    function paintTot() {
      const plus = st.plan.filter(a => a.table === 'bonus' && !a.already).reduce((x, a) => x + a.rate, 0);
      const minus = st.plan.filter(a => a.table === 'penalty').reduce((x, a) => x + (a.to - a.from) * a.rate, 0);
      $('#kpsTot').innerHTML = 'Dự kiến: ' + (plus ? '<span style="color:#b45309">+' + K.fmt(plus) + '</span> ' : '') + (minus ? '<span style="color:#b91c1c">−' + K.fmt(minus) + '</span> ' : '') +
        '· tổng hiện tại <b>' + (s0.total != null ? K.fmt(s0.total) : '—') + '</b> điểm <span class="muted">(thưởng tối đa ' + K.fmt(st.cat.cap) + ' điểm/kỳ, tổng không dưới 0)</span>';
    }
  }
  $('#kpsGo').onclick = () => analyze();
  $('#kpsCancel').onclick = () => { $('#kpsPlanCard').hidden = true; st.plan = null; };

  /* ---------------- áp dụng: mở đúng bảng KPI → chấm → Lưu lại ---------------- */
  async function apply() {
    if (!st.plan || !st.plan.length || !st.rec) return;
    if (st.rec._period !== st.period) { msg('⚠️ Bảng KPI đang chọn không thuộc kỳ ' + perLabel(st.period) + ' — Huyền không chấm.', 'kps-err'); return; }
    if (st.period !== curPeriod() && !confirm('Chấm vào KPI kỳ ' + perLabel(st.period) + ' của ' + st.emp.who + '?\n(Kỳ hiện tại là ' + perLabel(curPeriod()) + ')')) { msg('Đã dừng — chưa chấm kỳ ' + perLabel(st.period) + '.'); return; }
    $('#kpsApply').disabled = true; $('#kpsPlanActs').hidden = true;
    $('#kpsResult').innerHTML = '<p>⏳ Huyền đang mở bảng KPI của <b>' + esc(st.emp.who) + '</b> và chấm điểm…</p>';
    const spec = { recordId: st.rec.id, period: st.rec._period, save: true,
      bonus: st.plan.filter(a => a.table === 'bonus').map(a => ({ key: a.key, label: a.label, mode: 'add', note: a.note })),
      penalty: st.plan.filter(a => a.table === 'penalty').map(a => ({ key: a.key, label: a.label, mode: 'add', add: Math.max(1, a.to - a.from), note: a.note })) };
    let r;
    try { r = await pg('kpiApply', [spec]); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
    if (!r || !r.ok) {
      $('#kpsResult').innerHTML = '<p class="kps-err">⚠️ Chưa chấm được: ' + esc((r && r.error) || 'không rõ lỗi') + '</p>' + (r && r.missing && r.missing.length ? '<div class="kps-un">Không thấy: ' + r.missing.map(esc).join(' · ') + '</div>' : '') +
        '<div class="row wrap end"><button class="ghost" id="kpsRetry">↻ Thử lại</button><button class="ghost" id="kpsSee">🌐 Mở trang KPI</button></div>';
      $('#kpsRetry').onclick = apply; $('#kpsSee').onclick = openSite;
      $('#kpsPlanActs').hidden = false; $('#kpsApply').disabled = false;
      return;
    }
    const keys = new Set(spec.bonus.map(x => 'b:' + x.key).concat(spec.penalty.map(x => 'p:' + x.key)));
    const undo = { recordId: st.rec.id, period: st.rec._period, save: true,
      bonus: (r.before.bonus || []).filter(b => keys.has('b:' + b.key)).map(b => ({ key: b.key, label: b.label, mode: 'set', checked: b.checked, note: b.note })),
      penalty: (r.before.penalty || []).filter(p => keys.has('p:' + p.key)).map(p => ({ key: p.key, label: p.label, mode: 'set', count: p.count, note: p.note })) };
    const b0 = r.before.scores || {}, b1 = r.after.scores || {};
    const lines = st.plan.map(a => a.table === 'bonus' ? '🏆 ' + a.label + (a.already ? ' (đã đạt, thêm ghi chú)' : ' → ✓ Đạt') : '⚠️ ' + a.label + ': ' + a.from + ' → ' + a.to + ' lần');
    const entry = { at: Date.now(), emp: st.emp.who, empId: st.emp.id, recordId: st.rec.id, board: K.boardLabel(st.rec), text: st.text.slice(0, 300), lines, from: b0.total, to: b1.total, undo, synced: r.synced };
    const log = (await getLS(LS.log)) || []; log.unshift(entry); await setLS(LS.log, log.slice(0, 30));
    $('#kpsResult').innerHTML = '<p class="kps-ok">✅ Đã chấm & bấm Lưu lại trên bảng KPI kỳ ' + perLabel(st.rec._period) + ' của ' + esc(st.emp.who) + '.</p><ul>' + lines.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>' +
      '<div class="kps-tot">Tổng điểm: ' + K.fmt(b0.total) + ' → <b>' + K.fmt(b1.total) + '</b> điểm' + (r.synced ? ' · <span class="kps-ok">đã đồng bộ sang BẢNG ĐÁNH GIÁ</span>' : '') + '</div>' +
      '<div class="row wrap end"><button class="ghost" id="kpsUndo">↩ Hoàn tác</button><button class="ghost" id="kpsSee">🌐 Xem trang KPI</button><button class="primary" id="kpsNext">➕ Góp ý tiếp</button></div>';
    $('#kpsUndo').onclick = () => doUndo(entry);
    $('#kpsSee').onclick = openSite;
    $('#kpsNext').onclick = () => { $('#kpsText').value = ''; $('#kpsPlanCard').hidden = true; $('#kpsText').focus(); };
    $('#kpsText').value = '';
    await pickBoard(st.rec.id, true); paintLog();
  }
  $('#kpsApply').onclick = apply;
  async function doUndo(entry) {
    if (!confirm('Hoàn tác lần chấm này cho ' + entry.emp + '?\n' + entry.lines.join('\n'))) return;
    const out = $('#kpsResult') || $('#kpsLog');
    $('#kpsMsg').textContent = '⏳ Đang hoàn tác…';
    let r; try { r = await pg('kpiApply', [entry.undo]); } catch (e) { r = { ok: false, error: e.message }; }
    if (!r || !r.ok) { $('#kpsMsg').innerHTML = '<span class="kps-err">⚠️ Chưa hoàn tác được: ' + esc((r && r.error) || '') + '</span>'; return; }
    const log = (await getLS(LS.log)) || []; const x = log.find(l => l.at === entry.at); if (x) x.undone = Date.now(); await setLS(LS.log, log);
    $('#kpsMsg').innerHTML = '<span class="kps-ok">↩ Đã hoàn tác & lưu lại. Tổng điểm: ' + K.fmt((r.after.scores || {}).total) + '</span>';
    if (out && out.id === 'kpsResult') out.innerHTML = '';
    if (st.rec && st.rec.id === entry.recordId) await pickBoard(st.rec.id, true);
    paintLog();
  }
  async function paintLog() {
    const log = (await getLS(LS.log)) || [];
    $('#kpsLog').innerHTML = log.length ? log.slice(0, 12).map((l, i) => '<div class="kps-log">' + (l.undone ? '<span class="muted">↩ đã hoàn tác</span>' : '<button class="ghost u" data-i="' + i + '">↩</button>') +
      '<b>' + esc(l.emp) + '</b> · ' + new Date(l.at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' · ' + K.fmt(l.from) + ' → ' + K.fmt(l.to) + ' điểm<br><span class="muted">' + l.lines.map(esc).join(' · ') + '</span></div>').join('') : '<p class="muted">Chưa có.</p>';
    $('#kpsLog').querySelectorAll('button.u').forEach(b => b.onclick = () => doUndo(log[+b.dataset.i]));
  }
  async function openSite() {
    try {
      if (st.rec) await pg('kpiRead', [st.rec.id]);
      if (MOBILE) { HDA.currentScreen = 'kpi'; const t = $('.tab[data-view="screen"]'); if (t) t.click(); }
      else if (HDA.revealSite) await HDA.revealSite('kpi');
    } catch (e) { $('#kpsExpMsg').textContent = '⚠️ ' + (e.message || e); }
  }
  $('#kpsOpen').onclick = openSite;

  /* ---------------- xuất PDF / Excel ---------------- */
  async function exportAs(kind) {
    if (!st.rec) { $('#kpsExpMsg').innerHTML = '<span class="kps-err">Chọn nhân viên và bảng KPI trước.</span>'; return; }
    $('#kpsExpMsg').textContent = '⏳ Đang xuất ' + (kind === 'xlsx' ? 'Excel' : 'PDF') + '…';
    try {
      const rec = Object.assign({ id: st.rec.id }, (await K.loadBoard(st.rec.id)) || st.rec);
      if (kind === 'xlsx') { const f = K.excelBlob(rec, st.cat); await saveBlob(f.blob, f.filename); $('#kpsExpMsg').innerHTML = '<span class="kps-ok">✅ Đã xuất ' + esc(f.filename) + '</span>'; }
      else if (kind === 'app') { const r = await pg('kpiPdf', [st.rec.id]); if (!r || !r.ok) throw new Error((r && r.error) || 'Chưa xuất được'); $('#kpsExpMsg').innerHTML = '<span class="kps-ok">✅ Trang KPI đang tải file PDF (mẫu ứng dụng) về máy.</span>'; }
      else { const r = await HDA.makeDoc(K.pdfSpec(rec, st.cat)); $('#kpsExpMsg').innerHTML = '<span class="kps-ok">✅ Đã xuất ' + esc(r.filename) + '</span>'; }
    } catch (e) { $('#kpsExpMsg').innerHTML = '<span class="kps-err">⚠️ ' + esc(e.message || e) + '</span>'; }
  }
  $('#kpsPdf').onclick = () => exportAs('pdf');
  $('#kpsXlsx').onclick = () => exportAs('xlsx');
  $('#kpsPdfApp').onclick = () => exportAs('app');

  /* ---------------- hỏi trong khung Chat → chuyển sang tab này ---------------- */
  function findEmp(text) {
    const n = ' ' + K.norm(text) + ' ';
    let best = null, bestS = 0, tie = false;
    st.emps.forEach(e => {
      const w = K.norm(e.who).split(' '); let s = 0;
      if (n.includes(' ' + w.join(' ') + ' ')) s = 3;
      else if (w.length >= 2 && n.includes(' ' + w.slice(-2).join(' ') + ' ')) s = 2;
      else if (n.includes(' ' + w[w.length - 1] + ' ')) s = 1;
      if (s > bestS) { best = e; bestS = s; tie = false; } else if (s && s === bestS) tie = true;
    });
    return bestS && !tie ? best : null;
  }
  /** Kỳ ghi trong câu (“kỳ 11”, “tháng 11/2026”, “T11”) — không ghi thì luôn là kỳ hiện tại. */
  function periodIn(q) {
    const n = K.norm(q), cur = curPeriod();
    const m = n.match(/\b(?:ky(?:\s+thang)?|kpi\s+(?:thang|t))\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{4}))?\b/);
    if (!m) return cur;
    const mo = +m[1]; if (mo < 1 || mo > 12) return cur;
    let y = m[2] ? +m[2] : +cur.slice(0, 4); if (!m[2] && mo > +cur.slice(5)) y--;
    return y + '-' + pad2(mo);
  }
  const RX_EXPORT = /(xuat|tai|in|gui)\s+(file\s+)?(pdf|excel|xlsx)/;
  const RX_SCORE = /(cham diem|cham kpi|danh gia kpi|tru diem|cong diem|khen thuong|vi pham|sai sot|bi loi|mac loi|tre deadline|tre han|khong khai bao|khong tuan thu|khong thuc hien|bang 5|bang 6)/;
  const prevIntercept = HDA.interceptQuestion;
  HDA.interceptQuestion = function (q) {
    if (prevIntercept && prevIntercept(q)) return true;
    const n = K.norm(q);
    const isExport = RX_EXPORT.test(n) && /\bkpi\b/.test(n);
    const isScore = RX_SCORE.test(n) && (/\bkpi\b/.test(n) || /\b(nhan vien|nv)\b/.test(n) || (st.emps.length && findEmp(q)));
    if (!isExport && !isScore) return false;
    (async () => {
      showTab(); await init();
      const e = findEmp(q), per = periodIn(q);
      if (per !== st.period) st.period = per;
      if (e && (!st.emp || st.emp.id !== e.id)) { $('#kpsEmp').value = e.id; await pickEmp(e.id); }
      else if (st.emp) await pickPeriod(per);
      if (isExport) { const kind = /excel|xlsx/.test(n) ? 'xlsx' : 'pdf'; if (st.emp) await exportAs(kind); else $('#kpsExpMsg').textContent = 'Chọn nhân viên cần xuất KPI rồi bấm nút xuất.'; return; }
      $('#kpsText').value = q.replace(/\s*\b(kỳ|ky)(\s+(tháng|thang))?\s*\d{1,2}(\s*[\/\-.]\s*\d{4})?\b[,:]?/ig, ' ').replace(/\s{2,}/g, ' ').trim();
      if (st.emp) await analyze(true); else { msg('Huyền chưa nhận ra nhân viên nào trong câu hỏi — chọn nhân viên rồi bấm 🤖 Huyền chấm điểm.', 'kps-err'); $('#kpsEmp').focus(); }
    })();
    return true;
  };
  // nạp sẵn danh mục NV để nhận ra tên NV khi hỏi trong Chat
  setTimeout(() => { init().catch(() => {}); }, 4000);
  HDA.kpiScore = { open: () => { showTab(); return init(); }, analyze, exportAs };
})();
