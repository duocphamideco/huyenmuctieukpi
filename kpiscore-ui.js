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
  const LS = { mkAuto: 'hda_kps_mk_auto_v1', mkGoal: 'hda_kps_mk_goal_v1', docs: 'hda_kps_docs_v1', rvAuto: 'hda_kps_rv_auto_v1', auto: 'hda_kps_auto_v1', ai: 'hda_kps_ai_v1', emp: 'hda_kps_emp_v1', log: 'hda_kps_log_v1' };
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
.kps-sum{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:8px 0}
.kps-sum div{background:#fff7f5;border:1px solid #f3d6cf;border-radius:10px;padding:6px;text-align:center;font-size:11.5px;color:#64748b}
.kps-sum b{display:block;font-size:18px;color:#1f2430}.kps-sum .t b{color:#dc2626}
.kps-chips{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 2px}
#kpsPickB,#kpsPickP,#kpsPickS{flex:1 1 100%;min-width:0}
.kps-rv textarea{min-height:78px}.kps-mk textarea{min-height:70px}.kps-mk select{width:100%;margin-bottom:6px}
.kps-pos{flex:1 1 100%;font-size:12px;color:#1d4ed8}.kps-mkrow{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12.5px}.kps-mkrow select{flex:1 1 100%;margin:0;font-size:12px}
.kps-lock{border:1px solid #fca5a5;background:#fff1f2;border-radius:12px;padding:8px 10px;margin:6px 0}.kps-lock p{margin:0 0 6px;font-size:13px}.kps-lock input{flex:1;min-width:0}
.kps-mkres{border:1px solid #e2e8f0;border-radius:12px;padding:7px 9px;margin:6px 0;font-size:13px;background:#fff}.kps-docs{border:1px dashed #a5b4fc;border-radius:12px;padding:7px 9px;margin:6px 0;background:#f8faff}
.kps-doc{display:flex;align-items:center;gap:6px;font-size:12.5px;padding:3px 0;border-bottom:1px solid #eef2ff}.kps-doc img{width:34px;height:34px;object-fit:cover;border-radius:6px}
.kps-doc span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kps-doc .x{padding:0 6px}.kps-rv select{width:100%;margin-bottom:6px}
.kps-rvbox{border:1px solid #c7d2fe;background:#eef2ff;border-radius:12px;padding:9px 11px;margin:8px 0;font-size:13px}
.kps-rvbox ul{margin:4px 0 0 16px;padding:0}.kps-rvt{width:100%;border-collapse:collapse;font-size:12px;margin:6px 0}
.kps-rvt td,.kps-rvt th{border:1px solid #e2e8f0;padding:4px 5px;vertical-align:top}.kps-rvt th{background:#f1f5f9}
.kps-up2{color:#047857;font-weight:800}.kps-dn2{color:#b91c1c;font-weight:800}
#view-kpis details.kps-tx{border:1px solid #e2e8f0;border-radius:10px;padding:6px 9px;margin:6px 0;font-size:12.5px;white-space:pre-wrap}
.kps-chip{font-size:11.5px;border-radius:8px;padding:2px 7px;background:#f1f5f9;border:1px solid #cbd5e1}
.kps-chip.b{background:#fffbeb;border-color:#fcd34d;color:#92400e}.kps-chip.p{background:#fef2f2;border-color:#fca5a5;color:#991b1b}.kps-chip.s{background:#ecfdf5;border-color:#6ee7b7;color:#065f46}
.kps-act{border:1px solid #e2e8f0;border-radius:12px;padding:8px 10px;margin:6px 0;background:#fff;display:flex;gap:8px;align-items:flex-start}
.kps-act.b{border-left:5px solid #d97706}.kps-act.p{border-left:5px solid #dc2626}.kps-act.s{border-left:5px solid #059669}
.kps-act .m{flex:1;min-width:0;font-size:13px;line-height:1.4}.kps-act .m b{font-size:13.5px}
.kps-act .d{font-weight:800;white-space:nowrap;font-size:14px}.kps-act.b .d{color:#b45309}.kps-act.p .d{color:#b91c1c}.kps-act.s .d{color:#047857}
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
    <p class="muted">Chọn nhân viên → gõ góp ý (khen hoặc lỗi) → Huyền chọn đúng hạng mục <b>Bảng 5 – Khen thưởng</b> / <b>Bảng 6 – Vi phạm</b> / <b>Bảng 7 – Thưởng doanh số &amp; khách hàng</b>, tự mở đúng bảng KPI của nhân viên, tích / cộng thêm 1 lần lỗi, ghi chú rồi bấm <b>Lưu lại</b>.</p>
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
      <select id="kpsPickS"><option value="">💰 Bảng 7 – chọn thưởng doanh số &amp; khách hàng…</option></select>
    </div>
    <textarea id="kpsText" placeholder="Ví dụ: Sai sót số liệu báo cáo doanh số ngày 3/12. Không khai báo khách hàng 2 lần trong tuần. Khen: phát hiện sai sót hóa đơn của đồng nghiệp. Cuối kỳ: doanh thu thuần tăng 15% so mục tiêu, phát triển 8 nhà thuốc UVS."></textarea>
    <div class="kps-row" style="justify-content:space-between">
      <label class="chk"><input type="checkbox" id="kpsAuto"> Tự lưu ngay (không chờ xác nhận)</label>
      <label class="chk"><input type="checkbox" id="kpsAI"> Dùng AI hiểu góp ý</label>
    </div>
    <div class="row wrap end"><button id="kpsClear" class="ghost">Xóa</button><button id="kpsGo" class="primary">🤖 Huyền chấm điểm</button></div>
    <p class="muted" id="kpsMsg"></p>
  </div>
  <div class="card kps-rv">
    <h3>🧠 Huyền – Trợ lý Giám đốc · đánh giá toàn bảng</h3>
    <p class="muted">Huyền đọc cả 7 bảng KPI của nhân viên đang chọn (đúng kỳ chấm) → phân tích, chấm điểm từng chỉ tiêu Bảng 1–4, đề xuất Bảng 5–7, viết nhận xét – điểm mạnh – cần cải thiện – đề xuất kỳ tới → tự bấm <b>Lưu lại</b>. Cần khóa AI.</p>
    <select id="kpsRvPreset"></select>
    <textarea id="kpsRvText" placeholder="Yêu cầu của Ban Giám đốc cho Huyền (chọn câu lệnh mẫu ở trên hoặc tự gõ)…"></textarea>
    <div class="kps-docs">
      <div class="kps-row" style="justify-content:space-between"><b style="font-size:13px">📎 Tài liệu định hướng mục tiêu công ty</b><button id="kpsRvAdd" class="ghost">+ Thêm ảnh / Word / PDF</button></div>
      <input type="file" id="kpsRvFile" multiple accept="image/*,.pdf,.docx,.txt,.md,.csv" hidden>
      <div id="kpsRvDocs"></div>
    </div>
    <div class="kps-row">
      <label class="chk"><input type="checkbox" id="kpsRvRows" checked> Chấm Bảng 1–4</label>
      <label class="chk"><input type="checkbox" id="kpsRvExtra" checked> Đề xuất Bảng 5–7</label>
      <label class="chk"><input type="checkbox" id="kpsRvTexts" checked> Viết nhận xét</label>
    </div>
    <div class="kps-row" style="justify-content:space-between">
      <label class="chk"><input type="checkbox" id="kpsRvAuto" checked> Tự lưu ngay</label>
      <button id="kpsRvGo" class="primary">🧠 Huyền đánh giá toàn bảng</button>
    </div>
    <div id="kpsRvOut"></div>
  </div>
  <div class="card kps-mk">
    <h3>🗓️ Huyền lập KPI tháng · trợ lý Ban Giám đốc</h3>
    <p class="muted">🔐 Cấp quản lý · Huyền lấy nhân viên & <b>chức danh</b> khai ở cài đặt BẢNG ĐÁNH GIÁ → nạp mẫu KPI theo chức danh (Bảng 2–4 đã thiết lập sẵn) → phân tích mục tiêu BGĐ + tài liệu mục tiêu bộ phận → đề xuất <b>Bảng 1</b> sao cho tổng Bảng 1–4 = <b>100 điểm</b> → tự bấm <b>Lưu lại</b> và báo kết quả.</p>
    <label class="lbl">Kỳ lập KPI <select id="kpsMkPeriod"></select></label>
    <select id="kpsMkPreset"></select>
    <textarea id="kpsMkGoal" placeholder="Mục tiêu kinh doanh BGĐ yêu cầu tháng này (VD: doanh thu thuần toàn công ty 18 tỷ, mở mới 120 nhà thuốc UVS, đẩy Kids Plus, không sai sót số liệu kế toán…)"></textarea>
    <p class="muted" id="kpsMkDocs" style="font-size:12px"></p>
    <div class="kps-row" style="justify-content:space-between"><b style="font-size:13px">👥 Nhân viên & mẫu theo vị trí</b><span><button class="ghost" id="kpsMkAll">Chọn / bỏ tất cả</button><button class="ghost" id="kpsMkReload" title="Tải lại">🔄</button></span></div>
    <div id="kpsMkList"><p class="muted">Bấm 🔄 để tải danh sách nhân viên.</p></div>
    <div class="kps-row" style="justify-content:space-between">
      <label class="chk"><input type="checkbox" id="kpsMkRedo"> Lập thêm cho NV đã có bảng kỳ này</label>
      <label class="chk"><input type="checkbox" id="kpsMkAuto" checked> Tự lưu ngay</label>
    </div>
    <div id="kpsMkLock" class="kps-lock" hidden><p id="kpsMkLockMsg"></p><div class="kps-row"><input type="password" id="kpsMkPass" placeholder="Mật khẩu cấp quản lý" autocomplete="current-password"><button class="primary" id="kpsMkUnlock">🔓 Mở khóa</button></div></div>
    <div class="row wrap end"><button class="ghost" id="kpsMkLockBtn" title="Khóa lại">🔒</button><button id="kpsMkGo" class="primary">🗓️ Huyền lập KPI tháng</button></div>
    <div id="kpsMkOut"></div>
  </div>
  <div class="card" id="kpsPlanCard" hidden>
    <h3>📝 Huyền đề xuất chấm</h3>
    <div id="kpsPlan"></div>
    <div class="row wrap end" id="kpsPlanActs"><button id="kpsCancel" class="ghost">Bỏ</button><button id="kpsApply" class="primary">✅ Áp dụng & Lưu</button></div>
    <div id="kpsResult"></div>
  </div>
  <div class="card">
    <h3>📤 Xuất bảng KPI</h3>
    <p class="muted">Xuất bảng KPI đang chọn (Bảng 1–7, tổng điểm, nhận xét).</p>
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
  tab.addEventListener('click', () => { showTab(); (st.emps.length ? Promise.resolve() : init()).then(() => { if (!mk.info) mkLoad().catch(() => {}); }); });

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
      $('#kpsPickS').innerHTML = '<option value="">💰 Bảng 7 – chọn thưởng doanh số & khách hàng…</option>' + (st.cat.sales || []).map(b => '<option value="' + esc(b.key) + '">+' + K.fmt(b.rate) + ' · ' + esc(b.label) + '</option>').join('');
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
    const bon = st.state.bonus.filter(b => b.checked), pen = st.state.penalty.filter(p => p.count > 0), sal = (st.state.sales || []).filter(p => p.count > 0);
    $('#kpsCur').innerHTML = `<div class="kps-sum"><div>4 bảng KPI<b>${f(s.base)}</b></div><div>Thưởng<b>+${f(s.bonus)}</b></div><div>Trừ<b>−${f(s.penalty)}</b></div><div>Bảng 7<b>+${f(s.sales)}</b></div><div class="t">Tổng<b>${f(s.total)}</b></div></div>
      <div class="kps-chips">${bon.map(b => '<span class="kps-chip b">✓ ' + esc(b.label) + '</span>').join('') || '<span class="muted" style="font-size:12px">Bảng 5: chưa có thưởng</span>'}</div>
      <div class="kps-chips">${pen.map(p => '<span class="kps-chip p">' + p.count + '× ' + esc(p.label) + '</span>').join('') || '<span class="muted" style="font-size:12px">Bảng 6: chưa có vi phạm</span>'}</div>
      <div class="kps-chips">${sal.map(p => '<span class="kps-chip s">' + (p.count > 1 ? p.count + '× ' : '✓ ') + esc(p.label) + '</span>').join('') || '<span class="muted" style="font-size:12px">Bảng 7: chưa ghi nhận doanh số / khách hàng</span>'}</div>`;
  }
  $('#kpsEmp').addEventListener('change', e => pickEmp(e.target.value));
  $('#kpsBoard').addEventListener('change', e => pickBoard(e.target.value, true));
  $('#kpsPeriod').addEventListener('change', e => pickPeriod(e.target.value));
  $('#kpsReload').onclick = () => { st.emp = null; init(true); };
  $('#kpsAuto').addEventListener('change', e => setLS(LS.auto, e.target.checked));
  $('#kpsAI').addEventListener('change', e => setLS(LS.ai, e.target.checked));
  const insertLine = line => { const ta = $('#kpsText'); ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + line; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); };
  $('#kpsPickB').addEventListener('change', e => { const it = st.cat.bonus.find(b => b.key === e.target.value); if (it) insertLine('Khen thưởng: ' + it.label + ' – '); e.target.value = ''; });
  $('#kpsPickS').addEventListener('change', e => { const it = (st.cat.sales || []).find(b => b.key === e.target.value); if (it) insertLine('Bảng 7: ' + it.label + ' – '); e.target.value = ''; });
  $('#kpsPickP').addEventListener('change', e => { const it = st.cat.penalty.find(b => b.key === e.target.value); if (it) insertLine('Vi phạm: ' + it.label + ' – '); e.target.value = ''; });
  $('#kpsClear').onclick = () => { $('#kpsText').value = ''; $('#kpsPlanCard').hidden = true; msg(''); };

  /* ---------------- phân tích góp ý → đề xuất ---------------- */
  async function analyze(autoFromChat) {
    if (st.busy) return;
    const text = $('#kpsText').value.trim();
    if (!st.emp) { msg('⚠️ Chọn nhân viên trước.', 'kps-err'); $('#kpsEmp').focus(); return; }
    if (!st.rec) { msg('⚠️ ' + esc(st.emp.who) + ' chưa có bảng KPI kỳ ' + perLabel(st.period) + ' để chấm.', 'kps-err'); return; }
    if (!text) { msg('Gõ góp ý hoặc chọn hạng mục ở Bảng 5 / 6 / 7.', 'kps-err'); return; }
    st.busy = true; $('#kpsGo').disabled = true; msg('⏳ Huyền đang đọc góp ý…');
    try {
      const r = await K.analyze(text, st.cat, st.emp.who, $('#kpsAI').checked);
      st.text = text;
      st.plan = K.plan(r.actions, st.state);
      paintPlan(r);
      msg(r.aiNote ? '⚠️ ' + esc(r.aiNote) : (r.by === 'ai' ? '✅ HUYỀN OPUS 5.6 đã hiểu góp ý.' : '✅ Huyền đã so khớp hạng mục.'));
      if (st.plan.length && $('#kpsAuto').checked) await apply();
    } catch (e) { msg('⚠️ ' + esc(e.message || e), 'kps-err'); }
    finally { st.busy = false; $('#kpsGo').disabled = false; }
  }
  function paintPlan(r) {
    $('#kpsPlanCard').hidden = false; $('#kpsResult').innerHTML = ''; $('#kpsPlanActs').hidden = false;
    if (!st.plan.length) {
      $('#kpsPlan').innerHTML = '<p class="kps-err">Huyền chưa thấy góp ý khớp hạng mục nào của Bảng 5 / 6 / 7. Thử ghi rõ hơn, hoặc chọn hạng mục từ các danh sách thả xuống.</p>' +
        (r && r.unmatched && r.unmatched.length ? '<div class="kps-un">Chưa khớp: ' + r.unmatched.map(esc).join(' · ') + '</div>' : '');
      $('#kpsApply').disabled = true; return;
    }
    $('#kpsApply').disabled = false;
    const s0 = st.state.scores;
    $('#kpsPlan').innerHTML = '<p class="muted">Nhân viên <b>' + esc(st.emp.who) + '</b> · Kỳ chấm <span class="kps-per">' + perLabel(st.rec._period) + '</span> · ' + esc(K.boardLabel(st.rec)) + '</p>' +
      st.plan.map((a, i) => {
        const b = a.table === 'bonus', sl = a.table === 'sales';
        return `<div class="kps-act ${b ? 'b' : sl ? 's' : 'p'}" data-i="${i}"><div class="m"><b>${b ? '🏆 Bảng 5' : sl ? '💰 Bảng 7' : '⚠️ Bảng 6'} · ${esc(a.label)}</b>
          <div class="n">${b ? (a.already ? '<span class="muted">Đã đạt từ trước — chỉ thêm ghi chú (thưởng tính 1 lần/kỳ)</span>' : 'Chưa đạt → <b>✓ Đạt</b>') :
            sl && a.from === a.to ? '<span class="muted">Đã đủ số lần tối đa trong kỳ — chỉ thêm ghi chú</span>' :
            `Số lần: ${a.from} → <button class="ghost kps-dn">−</button><b class="kps-to">${a.to}</b><button class="ghost kps-up">+</button>`}${sl && a.replaces ? '<div class="muted" style="font-size:11.5px">↔ Thay mức “' + esc(a.replaces) + '” (2 mức doanh thu chỉ chọn 1)</div>' : ''}</div>
          <input type="text" class="kps-note" value="${esc(a.note)}" title="Ghi chú / minh chứng">
          ${a.reason ? '<div class="muted" style="font-size:11.5px">💡 ' + esc(a.reason) + '</div>' : ''}</div>
          <div class="d">${b ? (a.already ? '+0' : '+' + K.fmt(a.rate)) : sl ? sDelta(a) : '−' + K.fmt((a.to - a.from) * a.rate)}</div><button class="ghost kps-x" title="Bỏ dòng này">✕</button></div>`;
      }).join('') +
      (r && r.unmatched && r.unmatched.length ? '<div class="kps-un">Ý chưa khớp hạng mục (Huyền không chấm): ' + r.unmatched.map(esc).join(' · ') + '</div>' : '') +
      '<div class="kps-tot" id="kpsTot"></div>';
    paintTot();
    function sDelta(a) { const d = a.delta || 0; return (d >= 0 ? '+' : '−') + K.fmt(Math.abs(d)); }
    $('#kpsPlan').querySelectorAll('.kps-act').forEach(row => {
      const a = st.plan[+row.dataset.i];
      row.querySelector('.kps-note').addEventListener('input', e => { a.note = e.target.value; });
      row.querySelector('.kps-x').onclick = () => { st.plan.splice(+row.dataset.i, 1); paintPlan(r); };
      const up = row.querySelector('.kps-up'), dn = row.querySelector('.kps-dn');
      const sl = a.table === 'sales', mx = sl ? (((st.state.sales || []).find(x => x.key === a.key) || {}).max || 10) : 20;
      const redraw = () => { if (sl) { const lost = a.replaces ? ((a.to - a.from) * a.rate - a.delta) : 0; a.delta = (a.to - a.from) * a.rate - lost; } a.count = a.to - a.from; row.querySelector('.kps-to').textContent = a.to; row.querySelector('.d').textContent = sl ? sDelta(a) : '−' + K.fmt((a.to - a.from) * a.rate); paintTot(); };
      if (up) up.onclick = () => { const lost = sl && a.replaces ? ((a.to - a.from) * a.rate - a.delta) : 0; a.to = Math.min(mx, a.to + 1); if (sl) a.delta = (a.to - a.from) * a.rate - lost; redraw(); };
      if (dn) dn.onclick = () => { const lost = sl && a.replaces ? ((a.to - a.from) * a.rate - a.delta) : 0; a.to = Math.max(a.from + 1, a.to - 1); if (sl) a.delta = (a.to - a.from) * a.rate - lost; redraw(); };
    });
    function paintTot() {
      const plus = st.plan.filter(a => a.table === 'bonus' && !a.already).reduce((x, a) => x + a.rate, 0);
      const minus = st.plan.filter(a => a.table === 'penalty').reduce((x, a) => x + (a.to - a.from) * a.rate, 0);
      const sales = st.plan.filter(a => a.table === 'sales').reduce((x, a) => x + (a.delta || 0), 0);
      $('#kpsTot').innerHTML = 'Dự kiến: ' + (plus ? '<span style="color:#b45309">+' + K.fmt(plus) + '</span> ' : '') + (minus ? '<span style="color:#b91c1c">−' + K.fmt(minus) + '</span> ' : '') + (sales ? '<span style="color:#047857">' + (sales > 0 ? '+' : '−') + K.fmt(Math.abs(sales)) + ' (Bảng 7)</span> ' : '') +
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
      penalty: st.plan.filter(a => a.table === 'penalty').map(a => ({ key: a.key, label: a.label, mode: 'add', add: Math.max(1, a.to - a.from), note: a.note })),
      sales: st.plan.filter(a => a.table === 'sales').map(a => a.to > a.from ? { key: a.key, label: a.label, mode: 'add', add: a.to - a.from, note: a.note } : { key: a.key, label: a.label, mode: 'set', count: a.to, note: a.note }) };
    // Bảng 7 "set" (đã đủ tối đa) cần giữ ghi chú cũ + ghi chú mới
    spec.sales.forEach(x => { if (x.mode === 'set') { const c = (st.state.sales || []).find(y => y.key === x.key) || {}; x.note = c.note && x.note && c.note.indexOf(x.note) < 0 ? c.note + ' | ' + x.note : (c.note || x.note); } });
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
    const sKeys = new Set(spec.sales.map(x => x.key)), sGroups = new Set((r.before.sales || []).filter(x => sKeys.has(x.key) && x.group).map(x => x.group));
    const undo = { recordId: st.rec.id, period: st.rec._period, save: true,
      bonus: (r.before.bonus || []).filter(b => keys.has('b:' + b.key)).map(b => ({ key: b.key, label: b.label, mode: 'set', checked: b.checked, note: b.note })),
      penalty: (r.before.penalty || []).filter(p => keys.has('p:' + p.key)).map(p => ({ key: p.key, label: p.label, mode: 'set', count: p.count, note: p.note })),
      sales: (r.before.sales || []).filter(p => sKeys.has(p.key) || (p.group && sGroups.has(p.group))).map(p => ({ key: p.key, label: p.label, mode: 'set', count: p.count, note: p.note })) };
    const b0 = r.before.scores || {}, b1 = r.after.scores || {};
    const lines = st.plan.map(a => a.table === 'bonus' ? '🏆 ' + a.label + (a.already ? ' (đã đạt, thêm ghi chú)' : ' → ✓ Đạt') : a.table === 'sales' ? '💰 Bảng 7 · ' + a.label + ': ' + a.from + ' → ' + a.to + ' lần' + (a.replaces ? ' (thay mức “' + a.replaces + '”)' : '') : '⚠️ ' + a.label + ': ' + a.from + ' → ' + a.to + ' lần');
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
  async function doUndo(entry, msgEl) {
    if (!confirm('Hoàn tác lần chấm này cho ' + entry.emp + '?\n' + entry.lines.slice(0, 14).join('\n'))) return;
    const out = msgEl ? null : $('#kpsResult'), mEl = msgEl || $('#kpsMsg');
    mEl.textContent = '⏳ Đang hoàn tác…';
    let r; try { r = await pg('kpiApply', [entry.undo]); } catch (e) { r = { ok: false, error: e.message }; }
    if (!r || !r.ok) { mEl.innerHTML = '<span class="kps-err">⚠️ Chưa hoàn tác được: ' + esc((r && r.error) || '') + '</span>'; return; }
    const log = (await getLS(LS.log)) || []; const x = log.find(l => l.at === entry.at); if (x) x.undone = Date.now(); await setLS(LS.log, log);
    mEl.innerHTML = '<span class="kps-ok">↩ Đã hoàn tác & lưu lại. Tổng điểm: ' + K.fmt((r.after.scores || {}).total) + '</span>';
    if (out) out.innerHTML = '';
    if (st.rec && st.rec.id === entry.recordId) await pickBoard(st.rec.id, true);
    paintLog();
  }
  /* ---------------- 🧠 Huyền – trợ lý Giám đốc: đánh giá toàn bảng ---------------- */
  $('#kpsRvPreset').innerHTML = '<option value="">📌 Câu lệnh mẫu cho Ban Giám đốc…</option>' + K.REVIEW_PRESETS.map(p => '<option value="' + p.id + '">' + esc(p.label) + '</option>').join('');
  $('#kpsRvPreset').addEventListener('change', e => {
    const p = K.REVIEW_PRESETS.find(x => x.id === e.target.value); if (!p) return;
    $('#kpsRvText').value = p.text; $('#kpsRvRows').checked = p.opts.rows; $('#kpsRvExtra').checked = p.opts.extra; $('#kpsRvTexts').checked = p.opts.texts;
  });
  getLS(LS.rvAuto).then(v => { if (v === false) $('#kpsRvAuto').checked = false; });
  $('#kpsRvAuto').addEventListener('change', e => setLS(LS.rvAuto, e.target.checked));
  const TX_NAME = { managerComment: 'Nhận xét của quản lý', strengths: 'Điểm mạnh', improvements: 'Cần cải thiện', recommendations: 'Đề xuất kỳ tới' };
  function salesSetFix(spec, state) { (spec.sales || []).forEach(x => { if (x.mode === 'set') { const c = (state.sales || []).find(y => y.key === x.key) || {}; x.note = c.note && x.note && c.note.indexOf(x.note) < 0 ? c.note + ' | ' + x.note : (c.note || x.note); } }); }
  function specFromPlan(plan) {
    return { bonus: plan.filter(a => a.table === 'bonus').map(a => ({ key: a.key, label: a.label, mode: 'add', note: a.note })),
      penalty: plan.filter(a => a.table === 'penalty').map(a => ({ key: a.key, label: a.label, mode: 'add', add: Math.max(1, a.to - a.from), note: a.note })),
      sales: plan.filter(a => a.table === 'sales').map(a => a.to > a.from ? { key: a.key, label: a.label, mode: 'add', add: a.to - a.from, note: a.note } : { key: a.key, label: a.label, mode: 'set', count: a.to, note: a.note }) };
  }
  function undoFrom(r, spec) {
    const bk = new Set((spec.bonus || []).map(x => x.key)), pk = new Set((spec.penalty || []).map(x => x.key)), sk = new Set((spec.sales || []).map(x => x.key));
    const sg = new Set((r.before.sales || []).filter(x => sk.has(x.key) && x.group).map(x => x.group));
    const rk = new Set((spec.rows || []).map(x => x.t + ':' + x.i));
    const tx = {}; Object.keys(spec.texts || {}).forEach(k => { tx[k] = (r.before.texts || {})[k] || ''; });
    return { recordId: spec.recordId, period: spec.period, save: true,
      rows: (r.before.rows || []).filter(x => rk.has(x.t + ':' + x.i)).map(x => ({ t: x.t, i: x.i, eval: x.eval })), texts: tx,
      bonus: (r.before.bonus || []).filter(b => bk.has(b.key)).map(b => ({ key: b.key, label: b.label, mode: 'set', checked: b.checked, note: b.note })),
      penalty: (r.before.penalty || []).filter(p => pk.has(p.key)).map(p => ({ key: p.key, label: p.label, mode: 'set', count: p.count, note: p.note })),
      sales: (r.before.sales || []).filter(p => sk.has(p.key) || (p.group && sg.has(p.group))).map(p => ({ key: p.key, label: p.label, mode: 'set', count: p.count, note: p.note })) };
  }
  /* ---- 📎 Tài liệu định hướng mục tiêu công ty (giữ trên máy) ---- */
  const Q3 = '"'.repeat(3);
  const DOC_EMPTY = '<p class="muted" style="font-size:12px">Chưa có. Thêm ảnh slide định hướng, file Word/PDF kế hoạch – mục tiêu năm/quý… Huyền sẽ đối chiếu KPI của nhân viên với định hướng này khi chấm và góp ý. Tài liệu được giữ lại trên máy cho các lần đánh giá sau.</p>';
  const readAs = (f, how) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(r.error || new Error('Không đọc được tệp')); r[how](f); });
  async function shrinkImg(f) {
    const url = await readAs(f, 'readAsDataURL');
    try {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const k = Math.min(1, 1800 / Math.max(img.width, img.height)); if (k >= 1 && f.size < 900000) return url;
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    } catch (e) { return url; }
  }
  function docxText(buf) {
    const X = window.XLSX; if (!X || !X.CFB) throw new Error('thiếu bộ đọc Word');
    const z = X.CFB.read(new Uint8Array(buf), { type: 'array' });
    const e = X.CFB.find(z, '/word/document.xml') || X.CFB.find(z, 'word/document.xml'); if (!e) throw new Error('không phải tệp Word .docx');
    const xml = typeof e.content === 'string' ? e.content : new TextDecoder('utf-8').decode(e.content);
    return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
  }
  async function loadDocs() { const v = await getLS(LS.docs); return Array.isArray(v) ? v : []; }
  async function paintDocs() {
    const docs = await loadDocs(), box = $('#kpsRvDocs');
    if (!docs.length) { box.innerHTML = DOC_EMPTY; return; }
    box.innerHTML = docs.map((d, i) => '<div class="kps-doc"><input type="checkbox" class="on" data-i="' + i + '"' + (d.off ? '' : ' checked') + ' title="Dùng khi đánh giá">' +
      (d.kind === 'image' ? '<img src="' + d.data + '">' : '<b>' + (d.kind === 'pdf' ? '📕' : '📘') + '</b>') + '<span title="' + esc(d.name) + '">' + esc(d.name) + ' <span class="muted">· ' + (d.kind === 'text' ? Math.round(d.data.length / 100) / 10 + 'k ký tự' : Math.round(d.size / 1024) + ' KB') + '</span></span><button class="ghost x" data-i="' + i + '" title="Xóa">✕</button></div>').join('') +
      '<p class="muted" style="font-size:11.5px">' + docs.filter(d => !d.off).length + '/' + docs.length + ' tài liệu đang dùng khi đánh giá (bỏ tích để tạm không dùng).</p>';
    box.querySelectorAll('.on').forEach(c => c.onchange = async () => { const d = await loadDocs(); if (d[+c.dataset.i]) d[+c.dataset.i].off = !c.checked; await setLS(LS.docs, d); paintDocs(); });
    box.querySelectorAll('.x').forEach(b => b.onclick = async () => { const d = await loadDocs(); if (!confirm('Xóa tài liệu "' + ((d[+b.dataset.i] || {}).name || '') + '"?')) return; d.splice(+b.dataset.i, 1); await setLS(LS.docs, d); paintDocs(); });
  }
  $('#kpsRvAdd').onclick = () => $('#kpsRvFile').click();
  $('#kpsRvFile').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    const docs = await loadDocs(), errs = [];
    for (const f of files) {
      try {
        if (f.size > 20 * 1024 * 1024) throw new Error('tệp quá 20 MB');
        let d;
        if (/^image\//.test(f.type)) { const data = await shrinkImg(f); d = { kind: 'image', data, size: Math.round(data.length * 0.75) }; }
        else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { if (f.size > 12 * 1024 * 1024) throw new Error('PDF quá 12 MB — tách nhỏ hoặc chụp ảnh các trang chính'); const data = await readAs(f, 'readAsDataURL'); d = { kind: 'pdf', data, size: f.size }; }
        else if (/\.docx$/i.test(f.name)) { const t = docxText(await readAs(f, 'readAsArrayBuffer')); d = { kind: 'text', data: t.slice(0, 30000), size: f.size }; }
        else if (/\.doc$/i.test(f.name)) throw new Error('Word đời cũ .doc — lưu lại thành .docx rồi thêm');
        else { const t = await readAs(f, 'readAsText'); d = { kind: 'text', data: String(t).slice(0, 30000), size: f.size }; }
        docs.push(Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name, at: Date.now() }, d));
      } catch (er) { errs.push(f.name + ': ' + (er.message || er)); }
    }
    try { await setLS(LS.docs, docs.slice(-12)); }
    catch (er) { errs.push('Bộ nhớ máy không đủ để giữ tài liệu (' + (er.message || er) + ') — thử ảnh nhỏ hơn hoặc ít tệp hơn.'); }
    await paintDocs();
    $('#kpsRvOut').innerHTML = errs.length ? '<p class="kps-err">⚠️ ' + errs.map(esc).join('<br>') + '</p>' : '<p class="kps-ok">📎 Đã thêm ' + files.length + ' tài liệu định hướng.</p>';
  });
  paintDocs();
  const _pd = paintDocs; paintDocs = async function () { await _pd(); try { mkPaintDocs(); } catch (e) {} };
  async function docsForAI() {
    const docs = (await loadDocs()).filter(d => !d.off);
    const out = { images: [], pdfs: [], notes: [], names: docs.map(d => d.name) };
    docs.forEach(d => {
      if (d.kind === 'image') { out.images.push(d.data); out.notes.push('- Ảnh "' + d.name + '" (gửi kèm — đọc trực tiếp).'); }
      else if (d.kind === 'pdf') { out.pdfs.push({ filename: d.name, dataUrl: d.data }); out.notes.push('- PDF "' + d.name + '" (gửi kèm — đọc trực tiếp).'); }
      else out.notes.push('- Tài liệu "' + d.name + '":\n' + Q3 + '\n' + d.data.slice(0, 14000) + '\n' + Q3);
    });
    out.images = out.images.slice(0, 8);
    return out;
  }
  async function review(instruction) {
    const out = $('#kpsRvOut');
    if (!st.emp) { out.innerHTML = '<p class="kps-err">Chọn nhân viên trước.</p>'; $('#kpsEmp').focus(); return; }
    if (!st.rec) { out.innerHTML = '<p class="kps-err">⚠️ ' + esc(st.emp.who) + ' chưa có bảng KPI kỳ ' + perLabel(st.period) + ' — Huyền không đánh giá kỳ khác.</p>'; return; }
    if (st.rec._period !== st.period) { out.innerHTML = '<p class="kps-err">⚠️ Bảng KPI đang chọn không thuộc kỳ ' + perLabel(st.period) + '.</p>'; return; }
    const auto = $('#kpsRvAuto').checked;
    if (st.period !== curPeriod() && !confirm('Huyền đánh giá & lưu KPI kỳ ' + perLabel(st.period) + ' của ' + st.emp.who + '?\n(Kỳ hiện tại là ' + perLabel(curPeriod()) + ')')) return;
    const text = (instruction || $('#kpsRvText').value || '').trim() || K.REVIEW_PRESETS[0].text;
    const opts = { rows: $('#kpsRvRows').checked, extra: $('#kpsRvExtra').checked, texts: $('#kpsRvTexts').checked };
    if (!opts.rows && !opts.extra && !opts.texts) { out.innerHTML = '<p class="kps-err">Chọn ít nhất 1 việc: chấm Bảng 1–4, đề xuất Bảng 5–7 hoặc viết nhận xét.</p>'; return; }
    const emp = st.emp, rec = st.rec;
    $('#kpsRvGo').disabled = true;
    try {
      out.innerHTML = '<p>⏳ Huyền đang mở bảng KPI kỳ ' + perLabel(rec._period) + ' của <b>' + esc(emp.who) + '</b> và đọc cả 7 bảng…</p>';
      let full; try { full = await pg('kpiReadAll', [rec.id]); } catch (e) { full = { ok: false, error: e.message }; }
      if (!full || !full.ok) { out.innerHTML = '<p class="kps-err">⚠️ Chưa đọc được bảng KPI: ' + esc((full && full.error) || '') + '</p>'; return; }
      const pb = (st.boards || []).find(b => b._period === shiftPer(rec._period, -1));
      const prev = pb && pb.scores ? { ky: perLabel(pb._period), tong: pb.scores.total, bang1_4: pb.scores.baseTotal, thuong: pb.scores.bonus && pb.scores.bonus.evaluation, tru: pb.scores.penalty && pb.scores.penalty.points, bang7: pb.scores.sales && pb.scores.sales.points } : null;
      out.innerHTML = '<p>🧠 Huyền đang phân tích ' + (full.rows || []).length + ' chỉ tiêu Bảng 1–4 + Bảng 5–7' + (prev ? ', so với kỳ ' + prev.ky : '') + '…</p>';
      const docs = await docsForAI();
      if (docs.names.length) out.innerHTML += '<p class="muted">📎 Đối chiếu ' + docs.names.length + ' tài liệu định hướng: ' + docs.names.map(esc).join(', ') + '</p>';
      let rv;
      try { rv = await K.reviewAI(full, st.cat, emp.who, text, opts, prev, docs); }
      catch (e) { const m = String(e.message || e); out.innerHTML = '<p class="kps-err">⚠️ AI chưa đánh giá được: ' + esc(m.slice(0, 160)) + '</p><p class="muted">Đánh giá toàn bảng cần AI — kiểm tra khóa AI trong ⚙ Cài đặt rồi thử lại.</p>'; return; }
      const now = new Date(), dd = String(now.getDate()).padStart(2, '0') + '/' + String(now.getMonth() + 1).padStart(2, '0');
      const plan = K.plan(rv.acts.map(a => Object.assign({}, a, { note: 'Huyền đánh giá – ' + (a.note || a.reason || a.label) })), { bonus: full.bonus, penalty: full.penalty, sales: full.sales }, dd).filter(a => !(a.table === 'bonus' && a.already) && !(a.table !== 'bonus' && a.to === a.from));
      const rows = rv.rows.filter(r => Math.abs(r.to - r.from) >= 0.01);
      const est = K.reviewEstimate(full, { rows }, plan, st.cat.cap);
      const spec = Object.assign({ recordId: rec.id, period: rec._period, save: true, rows: rows.map(r => ({ t: r.t, i: r.i, eval: r.to })), texts: rv.texts || {} }, specFromPlan(plan));
      salesSetFix(spec, full);
      const tb = { table1: 'B1', table2: 'B2', table3: 'B3', table4: 'B4' };
      const keep = rv.rows.filter(r => Math.abs(r.to - r.from) < 0.01);
      const html = '<div class="kps-rvbox"><b>🧠 Huyền – trợ lý Giám đốc · ' + esc(emp.who) + ' · kỳ ' + perLabel(rec._period) + '</b><p style="margin:4px 0">' + esc(rv.summary) + '</p>' +
        (rv.highlights.length ? '<b>Điểm nổi bật</b><ul>' + rv.highlights.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
        (rv.alignment ? '<b>🎯 Bám sát định hướng công ty</b><p style="margin:2px 0">' + esc(rv.alignment) + '</p>' : '') +
        (rv.risks.length ? '<b>Rủi ro / cần lưu ý</b><ul>' + rv.risks.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div>' +
        (rows.length ? '<table class="kps-rvt"><tr><th>Bảng</th><th>Chỉ tiêu</th><th>Điểm</th><th>Lý do</th></tr>' + rows.map(r => '<tr><td>' + tb[r.t] + '</td><td>' + esc(r.label.slice(0, 90)) + (r.target ? '<br><span class="muted">' + esc(r.target.slice(0, 60)) + '</span>' : '') + '</td><td style="white-space:nowrap">' + K.fmt(r.from) + ' → <span class="' + (r.to >= r.from ? 'kps-up2' : 'kps-dn2') + '">' + K.fmt(r.to) + '</span>/' + K.fmt(r.weight) + '</td><td>' + esc(r.reason) + '</td></tr>').join('') + '</table>' : (opts.rows ? '<p class="muted">Bảng 1–4: giữ nguyên điểm' + (keep.length ? ' (' + keep.length + ' chỉ tiêu đã đúng hoặc thiếu căn cứ)' : '') + '.</p>' : '')) +
        (plan.length ? '<ul>' + plan.map(a => '<li>' + (a.table === 'bonus' ? '🏆 Bảng 5 · ' + esc(a.label) + ' → ✓ Đạt' : a.table === 'sales' ? '💰 Bảng 7 · ' + esc(a.label) + ': ' + a.from + ' → ' + a.to + ' lần' : '⚠️ Bảng 6 · ' + esc(a.label) + ': ' + a.from + ' → ' + a.to + ' lần') + (a.reason ? ' <span class="muted">— ' + esc(a.reason) + '</span>' : '') + '</li>').join('') + '</ul>' : '') +
        (rv.texts ? Object.keys(rv.texts).map(k => '<details class="kps-tx"' + (k === 'managerComment' ? ' open' : '') + '><summary><b>' + TX_NAME[k] + '</b></summary>' + esc(rv.texts[k]) + '</details>').join('') : '') +
        '<div class="kps-tot">Tổng điểm: ' + K.fmt(full.scores.total) + ' → dự kiến <b>' + K.fmt(est) + '</b> điểm</div>';
      if (!spec.rows.length && !Object.keys(spec.texts).length && !plan.length) { out.innerHTML = html + '<p class="muted">Huyền không thấy cần thay đổi gì — chưa lưu.</p>'; return; }
      const go = async () => {
        $('#kpsRvRes').innerHTML = '<p>⏳ Huyền đang ghi điểm & bấm Lưu lại…</p>';
        let r; try { r = await pg('kpiApply', [spec]); } catch (e) { r = { ok: false, error: String(e.message || e) }; }
        if (!r || !r.ok) { $('#kpsRvRes').innerHTML = '<p class="kps-err">⚠️ Chưa lưu được: ' + esc((r && r.error) || 'không rõ lỗi') + '</p>' + (r && r.missing && r.missing.length ? '<div class="kps-un">Không thấy: ' + r.missing.map(esc).join(' · ') + '</div>' : '') + '<div class="row end"><button class="ghost" id="kpsRvRetry">↻ Thử lại</button></div>'; $('#kpsRvRetry').onclick = go; return; }
        const lines = ['🧠 Huyền đánh giá toàn bảng'].concat(rows.map(x => tb[x.t] + ' · ' + x.label.slice(0, 60) + ': ' + K.fmt(x.from) + ' → ' + K.fmt(x.to)), plan.map(a => (a.table === 'bonus' ? '🏆 ' : a.table === 'sales' ? '💰 ' : '⚠️ ') + a.label + (a.table === 'bonus' ? ' → ✓ Đạt' : ': ' + a.from + ' → ' + a.to)), Object.keys(spec.texts).map(k => '✍️ ' + TX_NAME[k]));
        const b0 = r.before.scores || {}, b1 = r.after.scores || {};
        const entry = { at: Date.now(), emp: emp.who, empId: emp.id, recordId: rec.id, board: K.boardLabel(rec), text: ('[Đánh giá toàn bảng] ' + text).slice(0, 300), lines, from: b0.total, to: b1.total, undo: undoFrom(r, spec), synced: r.synced };
        const log = (await getLS(LS.log)) || []; log.unshift(entry); await setLS(LS.log, log.slice(0, 30));
        $('#kpsRvRes').innerHTML = '<p class="kps-ok">✅ Huyền đã chấm & bấm Lưu lại bảng KPI kỳ ' + perLabel(rec._period) + ' của ' + esc(emp.who) + '. Tổng điểm: ' + K.fmt(b0.total) + ' → <b>' + K.fmt(b1.total) + '</b>' + (r.synced ? ' · đã đồng bộ sang BẢNG ĐÁNH GIÁ' : '') + '</p>' +
          '<div class="row wrap end"><button class="ghost" id="kpsRvUndo">↩ Hoàn tác</button><button class="ghost" id="kpsRvSee">🌐 Xem trang KPI</button></div><p class="muted" id="kpsRvMsg"></p>';
        $('#kpsRvUndo').onclick = () => doUndo(entry, $('#kpsRvMsg')); $('#kpsRvSee').onclick = openSite;
        if (st.rec && st.rec.id === rec.id) await pickBoard(rec.id, true); paintLog();
      };
      out.innerHTML = html + '<div id="kpsRvRes">' + (auto ? '' : '<div class="row wrap end"><button class="ghost" id="kpsRvNo">Bỏ</button><button class="primary" id="kpsRvYes">✅ Áp dụng & Lưu</button></div>') + '</div>';
      if (auto) await go(); else { $('#kpsRvYes').onclick = go; $('#kpsRvNo').onclick = () => { out.innerHTML = ''; }; }
    } finally { $('#kpsRvGo').disabled = false; }
  }
  $('#kpsRvGo').onclick = () => review();
  /* ---------------- 🗓️ Huyền lập KPI tháng (trợ lý BGĐ) ---------------- */
  const mk = { info: null, boards: null, plans: null };
  function mkDefaultPeriod() { const d = new Date(); return d.getDate() >= 20 ? shiftPer(curPeriod(), 1) : curPeriod(); }
  function mkPaintPeriods(sel) {
    const cur = curPeriod(), list = [shiftPer(cur, -1), cur, shiftPer(cur, 1), shiftPer(cur, 2)];
    $('#kpsMkPeriod').innerHTML = list.map(p => '<option value="' + p + '">Kỳ ' + perLabel(p) + (p === cur ? ' (tháng này)' : p === shiftPer(cur, 1) ? ' (tháng tới)' : '') + '</option>').join('');
    $('#kpsMkPeriod').value = sel && list.includes(sel) ? sel : mkDefaultPeriod();
  }
  $('#kpsMkPreset').innerHTML = '<option value="">📌 Câu lệnh mẫu mục tiêu tháng…</option>' + K.MAKE_PRESETS.map(p => '<option value="' + p.id + '">' + esc(p.label) + '</option>').join('');
  $('#kpsMkPreset').addEventListener('change', e => { const p = K.MAKE_PRESETS.find(x => x.id === e.target.value); if (p) $('#kpsMkGoal').value = ($('#kpsMkGoal').value.trim() ? $('#kpsMkGoal').value.trim() + '\n' : '') + p.text; e.target.value = ''; });
  getLS(LS.mkAuto).then(v => { if (v === false) $('#kpsMkAuto').checked = false; });
  $('#kpsMkAuto').addEventListener('change', e => setLS(LS.mkAuto, e.target.checked));
  getLS(LS.mkGoal).then(v => { if (v && !$('#kpsMkGoal').value) $('#kpsMkGoal').value = v; });
  $('#kpsMkGoal').addEventListener('change', e => setLS(LS.mkGoal, e.target.value));
  async function mkPaintDocs() { const d = (await loadDocs()).filter(x => !x.off); $('#kpsMkDocs').innerHTML = d.length ? '📎 Huyền dùng ' + d.length + ' tài liệu: ' + d.map(x => esc(x.name)).join(', ') : '📎 Chưa có tài liệu mục tiêu bộ phận — thêm ảnh / Word / PDF ở thẻ 🧠 Trợ lý Giám đốc (dùng chung).'; }
  async function mkLoad(force) {
    const box = $('#kpsMkList'); box.innerHTML = '<p class="muted">⏳ Đang đọc danh mục nhân viên, vị trí công tác và mẫu KPI…</p>';
    if (!st.emps.length) await init();
    let info; try { info = await pg('kpiMakeInfo', []); } catch (e) { info = { ok: false, error: e.message }; }
    if (!info || !info.ok) { box.innerHTML = '<p class="kps-err">⚠️ ' + esc((info && info.error) || 'Chưa đọc được trang KPI') + '</p>'; return false; }
    const allow = new Set(st.emps.map(e => String(e.id)));
    info.employees = info.employees.filter(e => !allow.size || allow.has(String(e.id)));
    mk.info = info;
    try { mk.boards = await K.loadBoards(null, !!force); } catch (e) { mk.boards = []; }
    mkPaintList(); mkPaintDocs(); return true;
  }
  function mkHas(empId, per) { return (mk.boards || []).filter(b => String(b.employeeId || '') === String(empId) && (b._period || '') === per); }
  function mkPaintList() {
    if (!mk.info) return;
    const per = $('#kpsMkPeriod').value, redo = $('#kpsMkRedo').checked;
    const tplOpt = (sel) => '<option value="">— Mẫu theo vị trí —</option>' + mk.info.templates.map(t => '<option value="' + esc(t.key) + '"' + (t.key === sel ? ' selected' : '') + '>' + esc(t.label) + '</option>').join('');
    $('#kpsMkList').innerHTML = mk.info.employees.map(e => {
      const has = mkHas(e.id, per).length;
      return '<div class="kps-mkrow"><label class="chk"><input type="checkbox" class="mkc" data-id="' + esc(e.id) + '"' + (has && !redo ? '' : ' checked') + '> <b>' + esc(e.who) + '</b></label>' +
        '<span class="muted">' + esc([e.dept, e.role].filter(Boolean).join(' · ')) + '</span>' +
        '<span class="kps-pos">' + (e.posLabel ? '💼 ' + esc(e.posLabel) + (e.positionId ? ' <span class="muted">(' + esc(e.positionId) + ')</span>' : '') : '<span class="kps-err">💼 chưa khai chức danh</span>') + '</span>' +
        (has ? '<span class="kps-chip b">đã có ' + has + ' bảng kỳ ' + perLabel(per) + '</span>' : '<span class="kps-chip s">chưa có bảng</span>') +
        '<select class="mkt" data-id="' + esc(e.id) + '">' + tplOpt(e.suggest) + '</select>' + (!e.suggest ? '<span class="kps-err" style="font-size:11.5px">chức danh chưa có mẫu KPI — chọn mẫu</span>' : e.suggestBy === 'dept' ? '<span class="kps-warn" style="font-size:11.5px;padding:2px 6px">⚠️ đoán theo bộ phận vì chưa khai chức danh — kiểm tra / khai chức danh ở cài đặt BẢNG ĐÁNH GIÁ</span>' : '') + '</div>';
    }).join('') || '<p class="muted">Chưa có nhân viên trong danh mục KPI tổ chức.</p>';
  }
  $('#kpsMkPeriod').addEventListener('change', mkPaintList);
  $('#kpsMkRedo').addEventListener('change', mkPaintList);
  $('#kpsMkReload').onclick = () => mkLoad(true);
  $('#kpsMkAll').onclick = () => { const on = [...document.querySelectorAll('#kpsMkList .mkc')].some(c => !c.checked); document.querySelectorAll('#kpsMkList .mkc').forEach(c => { c.checked = on; }); };
  async function mkNotify(title, body) {
    try { if (chrome.notifications && chrome.notifications.create) chrome.notifications.create('hda_kpimk_' + Date.now(), { type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message: body.slice(0, 300), priority: 1 }, () => void chrome.runtime.lastError); } catch (e) {}
    try { if (MOBILE && window.Notification && Notification.permission === 'granted') new Notification(title, { body: body.slice(0, 200) }); } catch (e) {}
  }
  function mkRowsHtml(p) {
    return '<table class="kps-rvt"><tr><th>Nhiệm vụ Bảng 1</th><th>Tiêu chí đạt</th><th>Điểm</th></tr>' + p.rows.map(r => '<tr><td>' + esc(r.kpiIndicator) + (r.reason ? '<br><span class="muted">' + esc(r.reason) + '</span>' : '') + '</td><td>' + esc(r.achievedIndicator) + '</td><td style="text-align:center"><b>' + K.fmt(r.kpiScore) + '</b></td></tr>').join('') + '</table>';
  }
  async function mkSaveOne(p, lineEl) {
    lineEl.querySelector('.st').innerHTML = '⏳ đang lưu…';
    let d; try { d = await pg('kpiNewDraft', [{ empId: p.empId, date: p.date, tplKey: p.tplKey }]); } catch (e) { d = { ok: false, error: e.message }; }
    let f = d && d.ok ? null : d;
    if (!f) { try { f = await pg('kpiNewFill', [{ empId: p.empId, period: p.period, rows: p.rows, save: true }]); } catch (e) { f = { ok: false, error: e.message }; } }
    p.saved = !!(f && f.ok && f.saved); p.recordId = f && f.recordId; p.error = f && !f.ok ? f.error : '';
    lineEl.querySelector('.st').innerHTML = p.saved ? '<span class="kps-ok">✅ Đã lưu' + (f.synced ? ' · đồng bộ BẢNG ĐÁNH GIÁ' : '') + '</span>' : '<span class="kps-err">⚠️ ' + esc(p.error || 'chưa lưu được') + '</span>';
    return p.saved;
  }
  async function makeKpis(opts) {
    opts = opts || {};
    const out = $('#kpsMkOut');
    if (!mkUnlocked()) { mk.pending = opts; out.innerHTML = ''; mkShowLock(); return; }
    if (!mk.info && !(await mkLoad())) return;
    const per = $('#kpsMkPeriod').value, auto = $('#kpsMkAuto').checked, goal = $('#kpsMkGoal').value.trim();
    let ids = opts.ids || [...document.querySelectorAll('#kpsMkList .mkc')].filter(c => c.checked).map(c => c.dataset.id);
    const emps = ids.map(id => mk.info.employees.find(e => String(e.id) === String(id))).filter(Boolean);
    if (!emps.length) { out.innerHTML = '<p class="kps-err">Chọn ít nhất 1 nhân viên.</p>'; return; }
    if (per < curPeriod() && !confirm('Lập KPI cho kỳ đã qua ' + perLabel(per) + '?')) return;
    const today = new Date(), date = per === curPeriod() ? today.getFullYear() + '-' + pad2(today.getMonth() + 1) + '-' + pad2(today.getDate()) : per + '-01';
    const docs = await docsForAI();
    $('#kpsMkGo').disabled = true; mk.plans = [];
    out.innerHTML = '<p>🗓️ Huyền lập KPI kỳ <b>' + perLabel(per) + '</b> cho ' + emps.length + ' nhân viên' + (docs.names.length ? ' · đối chiếu ' + docs.names.length + ' tài liệu mục tiêu' : '') + '…</p><div id="kpsMkLines"></div><div id="kpsMkEnd"></div>';
    try {
      for (const e of emps) {
        const tplKey = (document.querySelector('#kpsMkList .mkt[data-id="' + CSS.escape(String(e.id)) + '"]') || {}).value || e.suggest || '';
        const line = document.createElement('div'); line.className = 'kps-mkres';
        line.innerHTML = '<div><b>' + esc(e.who) + '</b> <span class="st">⏳ mở bảng mới, nạp mẫu vị trí…</span></div><div class="dt"></div>'; $('#kpsMkLines').appendChild(line);
        if (!tplKey) { line.querySelector('.st').innerHTML = '<span class="kps-err">⚠️ chưa có mẫu KPI cho vị trí này — chọn mẫu ở danh sách</span>'; continue; }
        let d; try { d = await pg('kpiNewDraft', [{ empId: e.id, date, tplKey }]); } catch (er) { d = { ok: false, error: er.message }; }
        if (!d || !d.ok) { line.querySelector('.st').innerHTML = '<span class="kps-err">⚠️ ' + esc((d && d.error) || '') + '</span>'; continue; }
        line.querySelector('.st').textContent = '🧠 phân tích mục tiêu → đề xuất Bảng 1…';
        let plan;
        try { plan = await K.makeKpiAI(d, goal, docs); }
        catch (er) { plan = K.makeFromTemplate(d); plan.note = 'AI chưa phản hồi (' + String(er.message || er).slice(0, 70) + ') — Huyền dùng gợi ý Bảng 1 của mẫu.'; }
        const R = Math.round(d.remain), s1 = plan.rows.reduce((a, r) => a + (Number(r.kpiScore) || 0), 0);
        const p = { empId: e.id, who: e.who, period: per, date, tplKey, tpl: d.tpl, std: d.std, remain: R, rows: plan.rows, summary: plan.summary, note: plan.note };
        mk.plans.push(p);
        const total = s1 + d.std.b2 + d.std.b3 + d.std.b4;
        line.querySelector('.dt').innerHTML = '<div class="muted" style="font-size:12px">Mẫu: ' + esc((d.tpl && d.tpl.label) || tplKey) + ' · Bảng 2 = ' + K.fmt(d.std.b2) + ' · Bảng 3 = ' + K.fmt(d.std.b3) + ' · Bảng 4 = ' + K.fmt(d.std.b4) + ' · <b>Bảng 1 = ' + K.fmt(s1) + '</b> → tổng <b>' + K.fmt(total) + '</b> điểm</div>' +
          (R <= 0 ? '<div class="kps-warn">⚠️ Bảng 2–4 của mẫu đã ' + K.fmt(100 - R) + ' điểm chuẩn (≥ 100) — Bảng 1 chỉ ghi nhiệm vụ, 0 điểm. BGĐ nên giảm trọng số Bảng 2–4 trong mẫu nếu muốn tổng đúng 100.</div>' : '') +
          (plan.note ? '<div class="kps-warn">' + esc(plan.note) + '</div>' : '') + (plan.summary ? '<div style="font-size:12.5px;margin:3px 0">💡 ' + esc(plan.summary) + '</div>' : '') + mkRowsHtml(p);
        if (auto) await mkSaveOne(p, line); else line.querySelector('.st').innerHTML = '<span class="muted">📝 chờ duyệt</span>';
        p.line = line;
      }
      const done = () => {
        const ok = mk.plans.filter(p => p.saved), bad = mk.plans.filter(p => !p.saved);
        $('#kpsMkEnd').innerHTML = '<div class="kps-tot">' + (ok.length ? '✅ Huyền đã lập & lưu KPI kỳ ' + perLabel(per) + ' cho <b>' + ok.length + '</b> nhân viên: ' + ok.map(p => esc(p.who)).join(', ') + '.' : '') + (bad.length ? ' ⚠️ Chưa lưu: ' + bad.map(p => esc(p.who)).join(', ') + '.' : '') + '</div>' +
          '<div class="row wrap end"><button class="ghost" id="kpsMkSee">🌐 Xem trang KPI</button></div>';
        $('#kpsMkSee').onclick = openSite;
        if (ok.length) {
          mkNotify('Huyền đã lập KPI kỳ ' + perLabel(per), ok.length + ' nhân viên: ' + ok.map(p => p.who).join(', '));
          getLS(LS.log).then(log => { log = log || []; log.unshift({ at: Date.now(), emp: ok.length + ' nhân viên', text: '[Lập KPI tháng ' + perLabel(per) + '] ' + goal.slice(0, 200), lines: ok.map(p => '🗓️ ' + p.who + ' · Bảng 1: ' + p.rows.length + ' nhiệm vụ / ' + K.fmt(p.rows.reduce((a, r) => a + (Number(r.kpiScore) || 0), 0)) + ' điểm'), from: null, to: null }); return setLS(LS.log, log.slice(0, 30)); }).then(paintLog);
        }
        mkLoad(true).then(() => { if (st.emp && ok.some(p => String(p.empId) === String(st.emp.id))) pickEmp(st.emp.id); });
      };
      if (auto) done();
      else if (mk.plans.length) {
        $('#kpsMkEnd').innerHTML = '<div class="row wrap end"><button class="ghost" id="kpsMkNo">Bỏ</button><button class="primary" id="kpsMkYes">✅ Lưu tất cả (' + mk.plans.length + ')</button></div>';
        $('#kpsMkNo').onclick = () => { out.innerHTML = ''; mk.plans = null; };
        $('#kpsMkYes').onclick = async () => { $('#kpsMkYes').disabled = true; for (const p of mk.plans) await mkSaveOne(p, p.line); done(); };
      }
    } finally { $('#kpsMkGo').disabled = false; }
  }
  $('#kpsMkGo').onclick = () => makeKpis();
  /* ---------------- 🔐 Mật khẩu cấp quản lý cho "Huyền lập KPI tháng" (lưu Firebase RTDB, chỉ lưu mã băm) ---------------- */
  const SEC_PATH = 'huyenSecurity_v1/kpiMake', SEC_DEFAULT = 'capquanly@2027', SEC_SALT = 'IDECO-KPI-MAKE|';
  async function secHash(p) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SEC_SALT + String(p))); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  async function secCurrentHash() {
    let v = null; try { v = await HDA.fbGet(K.DB, SEC_PATH); } catch (e) { throw new Error('Chưa đọc được mật khẩu trên Firebase — kiểm tra mạng.'); }
    return v && v.hash ? v.hash : await secHash(SEC_DEFAULT);
  }
  async function secCheck(p) { return !!p && (await secHash(p)) === (await secCurrentHash()); }
  const mkUnlocked = () => (mk.until || 0) > Date.now();
  function mkShowLock(msgTxt) {
    $('#kpsMkLock').hidden = false; $('#kpsMkLockMsg').innerHTML = msgTxt || '🔐 Tính năng dành cho cấp quản lý — nhập mật khẩu để Huyền lập KPI.';
    setTimeout(() => { try { $('#kpsMkPass').focus(); } catch (e) {} }, 50);
  }
  async function mkUnlock() {
    const p = $('#kpsMkPass').value; if (!p) { mkShowLock('Nhập mật khẩu cấp quản lý.'); return; }
    $('#kpsMkUnlock').disabled = true; $('#kpsMkLockMsg').textContent = '⏳ Đang kiểm tra…';
    let ok = false, err = '';
    try { ok = await secCheck(p); } catch (e) { err = e.message; }
    $('#kpsMkUnlock').disabled = false; $('#kpsMkPass').value = '';
    if (!ok) { mkShowLock('<span class="kps-err">' + esc(err || '❌ Sai mật khẩu cấp quản lý.') + '</span>'); return; }
    mk.until = Date.now() + 30 * 60 * 1000; $('#kpsMkLock').hidden = true;
    $('#kpsMkOut').innerHTML = '<p class="kps-ok">🔓 Đã mở khóa 30 phút trên máy này.</p>';
    if (mk.pending) { const o = mk.pending; mk.pending = null; await makeKpis(o); }
  }
  $('#kpsMkUnlock').onclick = mkUnlock;
  $('#kpsMkPass').addEventListener('keydown', e => { if (e.key === 'Enter') mkUnlock(); });
  $('#kpsMkLockBtn').onclick = () => { mk.until = 0; $('#kpsMkOut').innerHTML = '<p class="muted">🔒 Đã khóa lại.</p>'; };
  // Cài đặt → đổi mật khẩu
  (function mountSec() {
    const body = document.getElementById('settingsBody'); if (!body || document.getElementById('kpsSecCard')) return;
    const c = document.createElement('div'); c.className = 'card'; c.id = 'kpsSecCard';
    c.innerHTML = '<h3>🔐 Mật khẩu cấp quản lý · Huyền lập KPI tháng</h3><p class="muted">Chỉ người có mật khẩu mới dùng được tính năng AI lập KPI. Đổi mật khẩu: nhập mật khẩu hiện tại rồi mật khẩu mới (lưu trên Firebase, dùng chung mọi máy; chỉ lưu mã băm, không lưu chữ).</p>' +
      '<input type="password" id="kpsSecOld" placeholder="Mật khẩu hiện tại" autocomplete="current-password"><input type="password" id="kpsSecNew" placeholder="Mật khẩu mới (tối thiểu 8 ký tự)" autocomplete="new-password"><input type="password" id="kpsSecNew2" placeholder="Nhập lại mật khẩu mới" autocomplete="new-password">' +
      '<div class="row end"><button class="primary" id="kpsSecSave">💾 Đổi mật khẩu</button></div><p class="muted" id="kpsSecMsg"></p>';
    body.appendChild(c);
    c.querySelectorAll('input').forEach(i => { i.style.width = '100%'; i.style.marginBottom = '6px'; });
    $('#kpsSecSave').onclick = async () => {
      const o = $('#kpsSecOld').value, n = $('#kpsSecNew').value, n2 = $('#kpsSecNew2').value, m = $('#kpsSecMsg');
      if (!o || !n) { m.innerHTML = '<span class="kps-err">Nhập mật khẩu hiện tại và mật khẩu mới.</span>'; return; }
      if (n.length < 8) { m.innerHTML = '<span class="kps-err">Mật khẩu mới cần ít nhất 8 ký tự.</span>'; return; }
      if (n !== n2) { m.innerHTML = '<span class="kps-err">Hai lần nhập mật khẩu mới chưa giống nhau.</span>'; return; }
      $('#kpsSecSave').disabled = true; m.textContent = '⏳ Đang kiểm tra…';
      try {
        if (!(await secCheck(o))) { m.innerHTML = '<span class="kps-err">❌ Mật khẩu hiện tại chưa đúng.</span>'; return; }
        await HDA.fbPut(K.DB, SEC_PATH, { hash: await secHash(n), updatedAt: Date.now(), updatedBy: (HDA.settings && HDA.settings.user && HDA.settings.user.name) || 'Huyền', note: 'SHA-256 — không lưu mật khẩu dạng chữ' });
        if ((await secCurrentHash()) !== (await secHash(n))) throw new Error('Firebase chưa ghi nhận — thử lại');
        ['#kpsSecOld', '#kpsSecNew', '#kpsSecNew2'].forEach(s => { $(s).value = ''; });
        mk.until = 0; m.innerHTML = '<span class="kps-ok">✅ Đã đổi mật khẩu cấp quản lý (dùng chung mọi máy, điện thoại).</span>';
      } catch (e) { m.innerHTML = '<span class="kps-err">⚠️ ' + esc(e.message || e) + '</span>'; }
      finally { $('#kpsSecSave').disabled = false; }
    };
  })();

  mkPaintPeriods();

  async function paintLog() {
    const log = (await getLS(LS.log)) || [];
    $('#kpsLog').innerHTML = log.length ? log.slice(0, 12).map((l, i) => '<div class="kps-log">' + (l.undone ? '<span class="muted">↩ đã hoàn tác</span>' : l.undo ? '<button class="ghost u" data-i="' + i + '">↩</button>' : '') +
      '<b>' + esc(l.emp) + '</b> · ' + new Date(l.at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + (l.from == null && l.to == null ? '' : ' · ' + K.fmt(l.from) + ' → ' + K.fmt(l.to) + ' điểm') + '<br><span class="muted">' + l.lines.map(esc).join(' · ') + '</span></div>').join('') : '<p class="muted">Chưa có.</p>';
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
  const RX_SCORE = /(cham diem|cham kpi|danh gia kpi|tru diem|cong diem|khen thuong|vi pham|sai sot|bi loi|mac loi|tre deadline|tre han|khong khai bao|khong tuan thu|khong thuc hien|bang 5|bang 6|bang 7|doanh (thu|so)[a-z ]{0,25}(tang|vuot)|(tang|vuot)[a-z ]{0,20}doanh (thu|so)|phat trien \d+ (nha thuoc|khach)|gioi thieu (thanh cong )?(\d+ )?san pham moi|de xuat (\d+ )?giai phap)/;
  const RX_MAKE = /\b(lap|tao|soan|len|thiet lap)\s+(bang\s+)?kpi\s*(thang|ky|moi|cho|thang toi)|\blap kpi\b/;
  const RX_REVIEW = /(danh gia toan (bo|bang|dien)|danh gia tong (the|quat)|toan bo (bang )?kpi|ca bang kpi|cham (ca|toan) (bang|bo)|tro ly giam doc|thay quan ly|phan tich kpi|nhan xet kpi|viet nhan xet|xem xet (danh gia )?kpi)/;
  const prevIntercept = HDA.interceptQuestion;
  HDA.interceptQuestion = function (q) {
    if (prevIntercept && prevIntercept(q)) return true;
    const n = K.norm(q);
    const isExport = RX_EXPORT.test(n) && /\bkpi\b/.test(n);
    const isMake = RX_MAKE.test(n);
    const isReview = !isMake && RX_REVIEW.test(n) && (/\bkpi\b/.test(n) || (st.emps.length && findEmp(q)));
    const isScore = RX_SCORE.test(n) && (/\bkpi\b/.test(n) || /\b(nhan vien|nv)\b/.test(n) || (st.emps.length && findEmp(q)));
    if (isMake) {
      (async () => {
        showTab(); await init(); await mkLoad(true);
        const m = n.match(/\b(?:thang|ky|t)\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{4}))?\b/);
        if (m && +m[1] >= 1 && +m[1] <= 12) { const cur = curPeriod(); let y = m[2] ? +m[2] : +cur.slice(0, 4); if (!m[2] && +m[1] < +cur.slice(5) - 1) y++; const per = y + '-' + pad2(+m[1]); mkPaintPeriods(per); if ($('#kpsMkPeriod').value !== per) { $('#kpsMkPeriod').innerHTML += '<option value="' + per + '">Kỳ ' + perLabel(per) + '</option>'; $('#kpsMkPeriod').value = per; } mkPaintList(); }
        const e = findEmp(q);
        { const keep = $('#kpsMkGoal').value.split('\n').filter(l => !/^\[YÊU CẦU CHAT\]/.test(l)).join('\n').trim();
          $('#kpsMkGoal').value = /^\s*\[[^\]]+\]/m.test(keep) ? keep + '\n[YÊU CẦU CHAT] ' + q : q; setLS(LS.mkGoal, $('#kpsMkGoal').value); }
        $('#kpsMkOut').scrollIntoView({ block: 'nearest' });
        const ids = e ? [e.id] : mk.info ? mk.info.employees.filter(x => !mkHas(x.id, $('#kpsMkPeriod').value).length).map(x => x.id) : [];
        if (!ids.length) { $('#kpsMkOut').innerHTML = '<p class="muted">Mọi nhân viên đã có bảng KPI kỳ ' + perLabel($('#kpsMkPeriod').value) + '. Tích "Lập thêm cho NV đã có bảng kỳ này" nếu muốn lập lại.</p>'; return; }
        await makeKpis({ ids });
      })();
      return true;
    }
    if (!isExport && !isScore && !isReview) return false;
    (async () => {
      showTab(); await init();
      const e = findEmp(q), per = periodIn(q);
      if (per !== st.period) st.period = per;
      if (e && (!st.emp || st.emp.id !== e.id)) { $('#kpsEmp').value = e.id; await pickEmp(e.id); }
      else if (st.emp) await pickPeriod(per);
      if (isReview && !isExport) {
        if (!st.emp) { $('#kpsRvOut').innerHTML = '<p class="kps-err">Huyền chưa nhận ra nhân viên nào — chọn nhân viên rồi bấm 🧠 Huyền đánh giá toàn bảng.</p>'; return; }
        const p = /(chi|chỉ) (viet|viết) nhan xet|giu nguyen diem/.test(n) ? K.REVIEW_PRESETS.find(x => x.id === 'comment') : null;
        if (p) { $('#kpsRvRows').checked = false; $('#kpsRvExtra').checked = false; $('#kpsRvTexts').checked = true; } else { $('#kpsRvRows').checked = true; $('#kpsRvExtra').checked = true; $('#kpsRvTexts').checked = true; }
        $('#kpsRvText').value = q; $('#kpsRvOut').scrollIntoView({ block: 'nearest' });
        await review(q); return;
      }
      if (isExport) { const kind = /excel|xlsx/.test(n) ? 'xlsx' : 'pdf'; if (st.emp) await exportAs(kind); else $('#kpsExpMsg').textContent = 'Chọn nhân viên cần xuất KPI rồi bấm nút xuất.'; return; }
      $('#kpsText').value = q.replace(/\s*\b(kỳ|ky)(\s+(tháng|thang))?\s*\d{1,2}(\s*[\/\-.]\s*\d{4})?\b[,:]?/ig, ' ').replace(/\s{2,}/g, ' ').trim();
      if (st.emp) await analyze(true); else { msg('Huyền chưa nhận ra nhân viên nào trong câu hỏi — chọn nhân viên rồi bấm 🤖 Huyền chấm điểm.', 'kps-err'); $('#kpsEmp').focus(); }
    })();
    return true;
  };
  // nạp sẵn danh mục NV để nhận ra tên NV khi hỏi trong Chat
  setTimeout(() => { init().catch(() => {}); }, 4000);
  HDA.kpiScore = { open: () => { showTab(); return init(); }, analyze, exportAs, review, makeKpis };
})();
