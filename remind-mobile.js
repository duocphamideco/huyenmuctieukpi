/* HUYỀN KPI MOBILE — 📨 tab NHẮC KH ĐẶT HÀNG QUA ZALO (bản điện thoại, v1.0.14).
 * 1.0.14: chọn NV từ danh sách Module 02 · ưu tiên 1️⃣ không có đơn → 2️⃣ không lấy lại SP → 3️⃣ đơn giảm · mẫu tin riêng của điện thoại.
 * Dùng CHUNG với máy tính (IDECO SUITE 1.0.99 / Huyền KPI 1.9.0): cùng mẫu tin A/B, cùng lịch, cùng sổ "đã nhắc" trên Firebase
 *   → KH nhắc trên điện thoại thì máy tính không nhắc lại, và ngược lại.
 * Điện thoại KHÔNG cho ứng dụng tự bấm Gửi trong Zalo → Huyền soạn sẵn tin, bấm 1 lần: chép tin + mở đúng chat Zalo của KH,
 *   dán & Gửi, quay lại app → Huyền hỏi "Đã gửi chưa?" rồi chuyển KH kế tiếp ("▶ Gửi lần lượt").
 * Tự gửi ngầm theo lịch chạy trên MÁY TÍNH (Chrome + Zalo Web). */
'use strict';
(function () {
  const RMD = window.HDA_RMD; if (!RMD) return;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const K_CFG = 'hda_rmd_cfg_v1', K_STAFF = 'hda_rmd_mobile_staff_v1', K_DONE = 'hda_rmd_mobile_done_v1', K_OWN = 'hda_rmd_mobile_tpl_v1';
  let cfg = RMD.normalize(null), unlocked = false, list = null, walk = null, own = {}, staffList = [], savedStaff = '';
  const copy = async t => { try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (_) { return false; } } };
  const zaloLink = p => 'https://zalo.me/' + RMD.phone(p);
  const month = () => RMD.month(new Date());

  /* ---------------- tab + khung ---------------- */
  const nav = $('.tabs'), setTab = nav && nav.querySelector('[data-view="settings"]');
  if (!nav || $('#view-remind')) return;
  const tab = document.createElement('button'); tab.className = 'tab'; tab.dataset.view = 'remind'; tab.setAttribute('role', 'tab'); tab.textContent = '📨 Nhắc';
  nav.insertBefore(tab, setTab);
  const view = document.createElement('section'); view.id = 'view-remind'; view.className = 'view';
  view.innerHTML = `
  <div class="card rmd-hero">
    <h3>📨 Nhắc KH đặt hàng qua Zalo</h3>
    <p class="muted">Huyền tự lọc KH <b>của bạn</b> chưa đặt hàng tháng này và soạn sẵn tin. Bấm 1 lần: Huyền <b>chép tin + mở đúng chat Zalo</b> của KH → bạn dán & Gửi.</p>
    <label class="lbl">Điện thoại này của nhân viên <span class="muted">(chọn trong DS NV Module 02)</span>
      <div class="row"><select id="rmdStaff"><option value="">⏳ Đang tải danh sách nhân viên…</option></select><button id="rmdStaffReload" class="ghost" title="Tải lại">🔄</button></div></label>
    <div class="row wrap">
      <button id="rmdPreviewBtn" class="ghost">👀 Lọc KH cần nhắc</button>
      <button id="rmdWalkBtn" class="primary" disabled>▶ Gửi lần lượt</button>
    </div>
    <p id="rmdMsg" class="muted"></p>
    <p class="rmd-sched">🗓️ Tự gửi ngầm theo lịch chạy trên <b>máy tính</b> (IDECO SUITE + Zalo Web). Lịch: <span id="rmdSched">…</span></p>
  </div>

  <div class="card rmd-walk" id="rmdWalk" hidden></div>

  <div class="card" id="rmdPrevCard" hidden>
    <h3>👥 Danh sách cần nhắc</h3>
    <p class="muted" id="rmdStats"></p>
    <div id="rmdWarn"></div>
    <div id="rmdList"></div>
  </div>

  <div class="card" id="rmdOwnCard">
    <h3>✍️ Mẫu tin của điện thoại này <span class="muted">(lưu riêng trên máy)</span></h3>
    <p class="muted">Ô trống = dùng mẫu chung. Chèn: <span class="rmd-ph">[tên khách]</span> <span class="rmd-ph">[người liên hệ]</span> <span class="rmd-ph">[nhân viên]</span> <span class="rmd-ph">[sản phẩm]</span> <span class="rmd-ph">[tháng]</span></p>
    <label class="lbl">1️⃣ Tháng trước KHÔNG có đơn <textarea id="rmdOwnB" rows="4" class="rmd-tpl"></textarea></label>
    <label class="lbl">2️⃣ Không lấy lại SP kỳ trước <textarea id="rmdOwnA" rows="4" class="rmd-tpl"></textarea></label>
    <label class="lbl">3️⃣ Đơn hàng giảm <textarea id="rmdOwnC" rows="4" class="rmd-tpl"></textarea></label>
    <div class="row wrap end"><button id="rmdOwnFill" class="ghost">📋 Chép mẫu chung</button><button id="rmdOwnClear" class="ghost">↺ Dùng mẫu chung</button><button id="rmdOwnSave" class="primary">💾 Lưu</button></div>
    <p class="muted" id="rmdOwnMsg"></p>
  </div>

  <div class="card">
    <h3>⚙️ Mẫu tin chung · Lịch <span class="muted">(dùng chung máy tính & điện thoại)</span></h3>
    <div id="rmdLock">
      <div id="rmdCfgView" class="rmd-cfgview"></div>
      <p class="muted" style="margin-top:8px">Sửa cần mật khẩu Cài đặt.</p>
      <div class="row"><div class="pw" style="flex:1"><input id="rmdPin" type="password" placeholder="Mật khẩu Cài đặt"><button type="button" class="eye">👁</button></div><button id="rmdPinBtn" class="ghost">🔓</button></div>
      <p class="err" id="rmdPinErr"></p>
    </div>
    <div id="rmdCfg" hidden>
      <p class="muted">Chèn: <span class="rmd-ph">[tên khách]</span> <span class="rmd-ph">[người liên hệ]</span> <span class="rmd-ph">[nhân viên]</span> <span class="rmd-ph">[sản phẩm]</span> <span class="rmd-ph">[tháng]</span></p>
      <label class="chk"><input id="rmdSendB" type="checkbox"> <b>1️⃣</b> Tháng trước KHÔNG có đơn</label>
      <label class="lbl">Mẫu chung 1️⃣ <textarea id="rmdTplB" rows="5" class="rmd-tpl"></textarea></label>
      <label class="chk"><input id="rmdSendA" type="checkbox"> <b>2️⃣</b> Không lấy lại SP kỳ trước</label>
      <label class="lbl">Mẫu chung 2️⃣ <textarea id="rmdTplA" rows="5" class="rmd-tpl"></textarea></label>
      <label class="chk"><input id="rmdSendC" type="checkbox"> <b>3️⃣</b> Đơn hàng giảm so với kỳ trước</label>
      <label class="lbl">Mẫu chung 3️⃣ <textarea id="rmdTplC" rows="5" class="rmd-tpl"></textarea></label>
      <div class="rmd-grid"><label class="lbl">3️⃣ Giảm từ (%) <input id="rmdDrop" type="number" min="5" max="90"></label>
      <label class="chk" style="margin-top:22px"><input id="rmdProrate" type="checkbox"> So cùng thời điểm</label></div>
      <div class="lbl">🗓️ Lịch tự gửi trên máy tính</div>
      <div id="rmdSlots"></div>
      <div class="row wrap"><button id="rmdAddMonth" class="ghost">＋ Ngày trong tháng</button><button id="rmdAddWeek" class="ghost">＋ Thứ trong tuần</button></div>
      <label class="chk"><input id="rmdSkipSun" type="checkbox"> Rơi vào Chủ nhật → dời Thứ 2</label>
      <div class="rmd-grid">
        <label class="lbl">Gửi từ <input id="rmdWinFrom" type="time"></label>
        <label class="lbl">đến <input id="rmdWinTo" type="time"></label>
        <label class="lbl">KH/ngày/máy <input id="rmdPerDay" type="number" min="1" max="300"></label>
        <label class="lbl">Lần/KH/tháng <input id="rmdPerMonth" type="number" min="1" max="10"></label>
      </div>
      <label class="lbl">Không nhắc KH có tên chứa <input id="rmdExName"></label>
      <label class="lbl">👤 Ẩn khỏi danh sách nhân viên (không phải NV kinh doanh / đã nghỉ) <input id="rmdHidden"></label>
      <div class="row wrap end"><button id="rmdCfgSave" class="primary">💾 Lưu cho mọi máy</button></div>
      <p class="muted" id="rmdCfgMsg"></p>
    </div>
  </div>`;
  const settingsView = $('#view-settings');
  settingsView.parentNode.insertBefore(view, settingsView);
  view.querySelectorAll('.eye').forEach(b => b.addEventListener('click', () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; }));
  function show(v) { const t = document.querySelector('.tab[data-view="' + v + '"]'); if (t) t.click(); }
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === 'view-remind'));
    document.body.classList.remove('show-screen');
  });

  /* ---------------- cấu hình chung ---------------- */
  async function loadCfg() {
    let local = (await chrome.storage.local.get(K_CFG))[K_CFG] || null;
    try {
      const remote = await HDA.fbGet(HDA_SHARED.db, RMD.SHARED_PATH);
      if (remote && typeof remote === 'object' && (!local || Number(remote.updatedAt || 0) >= Number(local.updatedAt || 0))) { local = remote; await chrome.storage.local.set({ [K_CFG]: remote }); }
    } catch (e) {}
    cfg = RMD.normalize(local);
    const up = RMD.upcoming(cfg, 3);
    $('#rmdSched').innerHTML = '<b>' + esc(cfg.slots.map(RMD.slotText).join(' · ') || 'chưa có mốc') + '</b>' + (up.length ? '<br>3 lần tới: ' + up.map(RMD.when).join(' · ') : '');
    $('#rmdCfgView').innerHTML = '<b>Thứ tự nhắc:</b> ' + RMD.GROUPS.filter(x => cfg['send' + x.g]).map(x => x.icon + ' ' + x.short).join(' → ') +
      '<details><summary>Xem 3 mẫu tin chung</summary>' + RMD.GROUPS.map(x => '<p><b>' + x.icon + ':</b> ' + esc(cfg['template' + x.g]) + '</p>').join('') + '</details>';
    paintOwn();
    if (unlocked) fillCfg();
  }
  const DOWS = [1, 2, 3, 4, 5, 6, 0];
  function slotRow(s) {
    const d = document.createElement('div'); d.className = 'row rmd-slot'; d.dataset.type = s.type;
    d.innerHTML = (s.type === 'week'
      ? '<select data-k="dow">' + DOWS.map(w => '<option value="' + w + '"' + (w === s.dow ? ' selected' : '') + '>' + RMD.DOW[w] + '</option>').join('') + '</select>'
      : '<span class="rmd-lab">Ngày</span><input data-k="day" type="number" min="1" max="31" value="' + s.day + '">') +
      '<input data-k="time" type="time" value="' + s.time + '"><button type="button" class="ghost danger">✕</button>';
    d.querySelector('button').onclick = () => d.remove();
    return d;
  }
  function fillCfg() {
    ['A', 'B', 'C'].forEach(g => { $('#rmdSend' + g).checked = cfg['send' + g]; $('#rmdTpl' + g).value = cfg['template' + g]; });
    $('#rmdDrop').value = cfg.dropPct; $('#rmdProrate').checked = cfg.prorate;
    const box = $('#rmdSlots'); box.innerHTML = ''; cfg.slots.forEach(s => box.appendChild(slotRow(s)));
    $('#rmdSkipSun').checked = cfg.skipSunday; $('#rmdWinFrom').value = cfg.windowFrom.padStart(5, '0'); $('#rmdWinTo').value = cfg.windowTo.padStart(5, '0');
    $('#rmdPerDay').value = cfg.perDay; $('#rmdPerMonth').value = cfg.perMonth; $('#rmdExName').value = cfg.excludeNames; $('#rmdHidden').value = cfg.hiddenStaff;
  }
  $('#rmdPinBtn').onclick = async () => {
    const v = $('#rmdPin').value;
    const ok = HDA.settings && HDA.settings.settingsPassHash ? (await HDA.sha(v)) === HDA.settings.settingsPassHash : HDA_SETTINGS_PASS_DEFAULT.includes(v);
    if (!ok) { $('#rmdPinErr').textContent = 'Mật khẩu Cài đặt chưa đúng.'; return; }
    unlocked = true; $('#rmdLock').hidden = true; $('#rmdCfg').hidden = false; fillCfg();
  };
  $('#rmdAddMonth').onclick = () => $('#rmdSlots').appendChild(slotRow({ type: 'month', day: 1, time: '09:00' }));
  $('#rmdAddWeek').onclick = () => $('#rmdSlots').appendChild(slotRow({ type: 'week', dow: 1, time: '09:00' }));
  let lastTa = null;
  view.querySelectorAll('.rmd-tpl').forEach(ta => ta.addEventListener('focus', () => { lastTa = ta; }));
  view.querySelectorAll('.rmd-ph').forEach(p => p.addEventListener('pointerdown', e => {
    e.preventDefault(); const card = p.closest('.card'); const ta = lastTa && card.contains(lastTa) ? lastTa : card.querySelector('.rmd-tpl'); const a = ta.selectionStart || ta.value.length, b = ta.selectionEnd || a;
    ta.value = ta.value.slice(0, a) + p.textContent + ta.value.slice(b); ta.focus(); ta.setSelectionRange(a + p.textContent.length, a + p.textContent.length);
  }));
  $('#rmdCfgSave').onclick = async () => {
    const slots = [...document.querySelectorAll('#rmdSlots .rmd-slot')].map(r => r.dataset.type === 'week'
      ? { type: 'week', dow: +r.querySelector('[data-k="dow"]').value, time: r.querySelector('[data-k="time"]').value }
      : { type: 'month', day: +r.querySelector('[data-k="day"]').value, time: r.querySelector('[data-k="time"]').value });
    const c = RMD.normalize(Object.assign({}, cfg, {
      sendA: $('#rmdSendA').checked, sendB: $('#rmdSendB').checked, sendC: $('#rmdSendC').checked,
      templateA: $('#rmdTplA').value.trim(), templateB: $('#rmdTplB').value.trim(), templateC: $('#rmdTplC').value.trim(), dropPct: +$('#rmdDrop').value, prorate: $('#rmdProrate').checked, slots,
      skipSunday: $('#rmdSkipSun').checked, windowFrom: $('#rmdWinFrom').value, windowTo: $('#rmdWinTo').value,
      perDay: +$('#rmdPerDay').value, perMonth: +$('#rmdPerMonth').value, excludeNames: $('#rmdExName').value, hiddenStaff: $('#rmdHidden').value
    }));
    c.updatedAt = Date.now();
    $('#rmdCfgMsg').textContent = '⏳ Đang lưu…';
    await chrome.storage.local.set({ [K_CFG]: c });
    try { await HDA.fbPut(HDA_SHARED.db, RMD.SHARED_PATH, c); $('#rmdCfgMsg').textContent = '✅ Đã lưu — máy tính nhận lịch mới khi mở Huyền hoặc tới lượt kế tiếp.'; }
    catch (e) { $('#rmdCfgMsg').textContent = '⚠️ Chưa lưu được lên Firebase: ' + e.message; }
    await loadCfg();
  };

  /* ---------------- nhân viên của điện thoại ---------------- */
  /** DS NV khai trong AI-AGENT HOẠT ĐỘNG BÁN HÀNG (Module 02: NV phụ trách + sổ giao NV) — chỉ chọn, không gõ. */
  async function fillStaffList() {
    try {
      const [cus, assign] = await Promise.all([HDA.fbGet('quetbarcode', 'customerManagement/customers'), HDA.fbGet('quetbarcode', 'customerManagement/staffAssign').catch(() => null)]);
      staffList = RMD.staffList({ customers: RMD.rows(cus), assign: assign || {} }, cfg);
      paintStaff();
    } catch (e) { paintStaff(); $('#rmdMsg').textContent = '⚠️ Chưa tải được danh sách NV: ' + e.message; }
  }
  function paintStaff() {
    const sel = $('#rmdStaff'), cur = sel.value || savedStaff, base = RMD.staffBase(cur);
    const found = staffList.find(e => e.base === base);
    sel.innerHTML = '<option value="">— Chọn tên của bạn —</option>' + staffList.map(e => '<option value="' + esc(e.name) + '">' + esc(e.name) + ' · ' + e.count + ' KH</option>').join('') +
      (cur && !found ? '<option value="' + esc(cur) + '">⚠️ ' + esc(cur) + ' (không có trong DS — chọn lại)</option>' : '');
    sel.value = found ? found.name : cur;
    if (cur && !found && staffList.length) $('#rmdMsg').textContent = '⚠️ Tên "' + cur + '" đang lưu không có trong danh sách NV Module 02. Chọn lại tên của bạn.';
  }
  const staff = () => $('#rmdStaff').value.trim();
  $('#rmdStaff').addEventListener('change', async () => {
    if (!staff()) return;
    savedStaff = staff(); await chrome.storage.local.set({ [K_STAFF]: savedStaff });
    const e = staffList.find(x => x.base === RMD.staffBase(savedStaff));
    $('#rmdMsg').textContent = '✅ Điện thoại này nhắc KH của: ' + savedStaff + (e ? ' (' + e.count + ' KH)' : '');
    list = null; $('#rmdPrevCard').hidden = true; $('#rmdWalkBtn').disabled = true;
  });
  $('#rmdStaffReload').onclick = () => { $('#rmdMsg').textContent = '⏳ Đang tải lại danh sách NV…'; fillStaffList().then(() => { if (/Đang tải/.test($('#rmdMsg').textContent)) $('#rmdMsg').textContent = '✅ ' + staffList.length + ' nhân viên.'; }); };

  /* ---------------- ✍️ mẫu tin riêng của điện thoại ---------------- */
  const ownCollect = () => { const t = {}; ['A', 'B', 'C'].forEach(g => { const v = $('#rmdOwn' + g).value.trim(); if (v) t['template' + g] = v; }); return t; };
  function paintOwn(force) {
    ['A', 'B', 'C'].forEach(g => { const ta = $('#rmdOwn' + g); if (force || document.activeElement !== ta) ta.value = own['template' + g] || ''; ta.placeholder = '(Mẫu chung) ' + cfg['template' + g]; });
  }
  $('#rmdOwnFill').onclick = () => ['A', 'B', 'C'].forEach(g => { if (!$('#rmdOwn' + g).value.trim()) $('#rmdOwn' + g).value = cfg['template' + g]; });
  $('#rmdOwnClear').onclick = async () => { if (!confirm('Dùng lại 3 mẫu chung?')) return; own = {}; await chrome.storage.local.set({ [K_OWN]: own }); paintOwn(true); $('#rmdOwnMsg').textContent = '✅ Dùng mẫu chung.'; if (list) doPreview(); };
  $('#rmdOwnSave').onclick = async () => {
    own = ownCollect(); await chrome.storage.local.set({ [K_OWN]: own }); paintOwn(true);
    $('#rmdOwnMsg').textContent = '✅ Đã lưu trên điện thoại này' + (Object.keys(own).length ? ' (' + Object.keys(own).length + ' mẫu riêng).' : ' — đang dùng mẫu chung.');
    if (list) doPreview();
  };

  /* ---------------- sổ đã nhắc (Firebase dùng chung + bản trên máy) ---------------- */
  const sentPath = (st, phone) => RMD.SENT_PATH + '/' + month() + '/' + RMD.staffKey(st) + (phone ? '/' + RMD.fbKey(phone) : '');
  async function localDone() { const d = (await chrome.storage.local.get(K_DONE))[K_DONE] || {}; return d.month === month() ? d : { month: month(), items: {} }; }
  async function markLocal(phone, status) { const d = await localDone(); d.items[phone] = { status, at: Date.now() }; await chrome.storage.local.set({ [K_DONE]: d }); }
  async function markSent(t) {
    await markLocal(t.phone, 'ok');
    try {
      const p = sentPath(list.staff, t.phone);
      const e = (await HDA.fbGet(HDA_SHARED.db, p)) || {};
      await HDA.fbPut(HDA_SHARED.db, p, { count: (Number(e.count) || 0) + 1, last: Date.now(), name: t.name, group: t.group, via: 'mobile' });
    } catch (e) {}
  }

  /* ---------------- lọc KH ---------------- */
  async function doPreview() {
    const st = staff();
    if (!st) { $('#rmdMsg').textContent = 'Chọn tên NV của điện thoại này trước.'; return; }
    $('#rmdMsg').textContent = '⏳ Huyền đang đọc dữ liệu & lọc KH của ' + st + '…';
    $('#rmdWalkBtn').disabled = true;
    try {
      await loadCfg();
      const src = await RMD.loadSources((db, p) => HDA.fbGet(db, p));
      const cls = RMD.classify(src, st, cfg);
      let book = {}; try { book = (await HDA.fbGet(HDA_SHARED.db, sentPath(st))) || {}; } catch (e) {}
      const done = await localDone(), now = Date.now(), ctx = { staff: st, staffShort: RMD.staffDisplay(st), now };
      const targets = [];
      const take = (arr, tpl) => arr.forEach(r => {
        const e = book[RMD.fbKey(r.phone)];
        let why = '';
        if (e && (Number(e.count) || 0) >= cfg.perMonth) why = 'Đã nhắc ' + e.count + ' lần trong tháng';
        else if (e && cfg.minGapDays && e.last && now - e.last < cfg.minGapDays * 86400000) why = 'Vừa nhắc ' + Math.max(1, Math.round((now - e.last) / 86400000)) + ' ngày trước';
        if (why) { cls.skipped.push({ name: r.name, reason: why }); return; }
        targets.push(Object.assign({}, r, { msg: RMD.fill(tpl, r, ctx), state: (done.items[r.phone] || {}).status || '' }));
      });
      // THỨ TỰ ƯU TIÊN 1️⃣ B → 2️⃣ A → 3️⃣ C; mẫu riêng của điện thoại (nếu có) → mẫu chung
      RMD.GROUPS.forEach(({ g }) => { if (cfg['send' + g]) take(cls[g] || [], RMD.templateFor(g, cfg, own)); });
      list = { staff: st, targets, skipped: cls.skipped, warnings: cls.warnings, stats: cls.stats };
      $('#rmdMsg').textContent = '';
      paint();
    } catch (e) { $('#rmdMsg').textContent = '⚠️ ' + e.message; }
  }
  function paint() {
    const r = list; if (!r) return;
    $('#rmdPrevCard').hidden = false;
    const left = r.targets.filter(t => !t.state).length;
    $('#rmdWalkBtn').disabled = !left;
    $('#rmdWalkBtn').textContent = left ? '▶ Gửi lần lượt (' + left + ' KH)' : '✅ Đã xong';
    $('#rmdStats').innerHTML = '<b>' + esc(r.staff) + '</b>: ' + r.stats.mine + ' KH · đã đặt ' + r.stats.ordered + ' · cần nhắc <b>' + r.targets.length + '</b> (' + RMD.GROUPS.map(x => x.icon + ' ' + r.targets.filter(t => t.group === x.g).length).join(' · ') + ') · còn <b>' + left + '</b> · bỏ qua ' + r.skipped.length;
    $('#rmdWarn').innerHTML = (r.warnings || []).map(w => '<p class="rmd-warn">' + esc(w) + '</p>').join('');
    const item = (t, i) => '<details class="rmd-item' + (t.state ? ' done' : '') + '"><summary>' + (t.state === 'ok' ? '✅ ' : t.state === 'skip' ? '⏭ ' : '') + '<span class="rmd-g g' + t.group + '">' + RMD.gNo(t.group) + '</span> <b>' + esc(t.name) + '</b> · ' + esc(t.contact || '—') +
      (t.note ? ' <span class="rmd-note2">' + esc(t.note) + '</span>' : '') + '</summary><div class="rmd-msg">' + esc(t.msg) + '</div><div class="row wrap rmd-acts"><button class="primary" data-go="' + i + '">💬 Chép tin & mở Zalo</button><button class="ghost" data-ok="' + i + '">✅ Đã gửi</button><button class="ghost" data-skip="' + i + '">⏭ Bỏ qua</button></div></details>';
    const idx = r.targets.map((t, i) => [t, i]);
    $('#rmdList').innerHTML = RMD.GROUPS.map(x => { const L = idx.filter(y => y[0].group === x.g); return L.length ? '<div class="rmd-h">' + x.icon + ' ' + x.label + ' (' + L.length + ')</div>' + L.map(y => item(y[0], y[1])).join('') : ''; }).join('') +
      (!r.targets.length ? '<p class="muted">🎉 Không có KH cần nhắc.</p>' : '') +
      (r.skipped.length ? '<details class="rmd-skip"><summary>Bỏ qua ' + r.skipped.length + ' KH</summary>' + r.skipped.map(s => '<div>• ' + esc(s.name) + ' — <span class="muted">' + esc(s.reason) + '</span></div>').join('') + '</details>' : '');
    $('#rmdList').querySelectorAll('[data-go]').forEach(b => b.onclick = () => openZalo(r.targets[+b.dataset.go]));
    $('#rmdList').querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { const t = r.targets[+b.dataset.ok]; t.state = 'ok'; await markSent(t); paint(); });
    $('#rmdList').querySelectorAll('[data-skip]').forEach(b => b.onclick = async () => { const t = r.targets[+b.dataset.skip]; t.state = 'skip'; await markLocal(t.phone, 'skip'); paint(); });
  }
  async function openZalo(t) {
    const ok = await copy(t.msg);
    window.open(zaloLink(t.phone), '_blank');
    $('#rmdMsg').textContent = ok ? '📋 Đã chép tin cho ' + t.name + ' — trong Zalo: giữ ô chat → Dán → Gửi.' : '⚠️ Máy không cho chép tự động — mở tin, giữ để chép tay.';
  }
  $('#rmdPreviewBtn').onclick = doPreview;

  /* ---------------- ▶ gửi lần lượt ---------------- */
  function walkPaint() {
    const box = $('#rmdWalk');
    if (!walk) { box.hidden = true; return; }
    const pending = list.targets.filter(t => !t.state);
    const t = list.targets[walk.i];
    if (!t || t.state) {
      const nx = list.targets.findIndex(x => !x.state);
      if (nx < 0) { box.innerHTML = '<h3>🎉 Xong!</h3><p class="muted">Đã nhắc hết KH trong danh sách.</p><button class="ghost" id="rmdWalkEnd">Đóng</button>'; box.hidden = false; $('#rmdWalkEnd').onclick = () => { walk = null; walkPaint(); }; return; }
      walk.i = nx; walk.opened = false; return walkPaint();
    }
    box.hidden = false;
    box.innerHTML = '<div class="muted">Còn ' + pending.length + ' KH · <span class="rmd-g g' + t.group + '">' + RMD.gNo(t.group) + '</span> ' + esc((RMD.GROUPS.find(x => x.g === t.group) || {}).short || '') + (t.note ? ' · ' + esc(t.note) : '') + '</div>' +
      '<h3>' + esc(t.name) + '</h3><p class="muted">' + esc(t.contact || '—') + ' · ' + esc(t.phone) + (t.products && t.products.length ? ' · ' + esc(t.products.join(', ')) : '') + '</p>' +
      '<div class="rmd-msg">' + esc(t.msg) + '</div>' +
      (walk.opened
        ? '<p class="rmd-ask">Đã gửi tin cho <b>' + esc(t.name) + '</b> chưa?</p><div class="row wrap"><button class="primary" id="rwOk">✅ Đã gửi → KH tiếp</button><button class="ghost" id="rwAgain">↻ Mở lại Zalo</button><button class="ghost" id="rwSkip">⏭ Bỏ qua</button></div>'
        : '<div class="row wrap"><button class="primary big" id="rwGo">💬 Chép tin & mở Zalo</button><button class="ghost" id="rwSkip">⏭ Bỏ qua</button></div>') +
      '<div class="row end"><button class="ghost" id="rwStop">■ Dừng</button></div>';
    const go = async () => { walk.opened = true; await openZalo(t); walkPaint(); };
    if ($('#rwGo')) $('#rwGo').onclick = go;
    if ($('#rwAgain')) $('#rwAgain').onclick = go;
    if ($('#rwOk')) $('#rwOk').onclick = async () => { t.state = 'ok'; await markSent(t); walk.opened = false; paint(); walkPaint(); };
    $('#rwSkip').onclick = async () => { t.state = 'skip'; await markLocal(t.phone, 'skip'); walk.opened = false; paint(); walkPaint(); };
    $('#rwStop').onclick = () => { walk = null; walkPaint(); };
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#rmdWalkBtn').onclick = () => { if (!list) return; walk = { i: 0, opened: false }; walkPaint(); };
  // quay lại từ Zalo → hiện câu hỏi "Đã gửi chưa?"
  document.addEventListener('visibilitychange', () => { if (!document.hidden && walk && walk.opened) walkPaint(); });

  /* ---------------- Chat: "nhắc Zalo KH chưa đặt…" → tab này ---------------- */
  const prevIntercept = HDA.interceptQuestion;
  HDA.interceptQuestion = function (q) {
    const t = ' ' + RMD.norm(q) + ' ';
    if (!/ nhac /.test(t) || !/zalo|chua (co )?don|chua dat|dat hang|len don/.test(t)) return prevIntercept ? prevIntercept(q) : false;
    tab.click(); doPreview();
    return true;
  };

  /* ---------------- 👤 ẩn tên không phải NV kinh doanh ---------------- */
  HDA.staffFilter = name => !RMD.isHidden(name, RMD.hiddenSet(cfg));
  if (typeof HDA.currentStaff === 'function' && !HDA.currentStaff.__rmd) {
    const orig = HDA.currentStaff;
    HDA.currentStaff = async function (r) { const l = await orig.call(HDA, r); return (l || []).filter(HDA.staffFilter); };
    HDA.currentStaff.__rmd = true;
  }

  /* ---------------- 🔔 mở ứng dụng → Huyền tự bật thông báo nhắc ---------------- */
  const K_HANDLED = 'hda_rmd_mobile_handled_v1', K_SNOOZE = 'hda_rmd_mobile_snooze_v1', K_SETUP = 'hda_rmd_mobile_setup_v1';
  const lget = async k => (await chrome.storage.local.get(k))[k];
  function popup(icon, title, html, buttons) {
    const old = document.getElementById('rmdPop'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'rmdPop'; d.className = 'rmd-pop';
    d.innerHTML = '<div class="rmd-pop-card"><div class="rmd-pop-ic">' + icon + '</div><h3>' + title + '</h3><div class="rmd-pop-body">' + html + '</div><div class="rmd-pop-acts"></div></div>';
    const acts = d.querySelector('.rmd-pop-acts');
    buttons.forEach(b => { const x = document.createElement('button'); x.className = b.primary ? 'primary' : 'ghost'; x.textContent = b.label; x.onclick = async () => { d.remove(); if (b.run) await b.run(); }; acts.appendChild(x); });
    document.body.appendChild(d);
  }
  async function onOpenCheck(first) {
    const gate = $('#loginGate');
    if (gate && !gate.hidden) { const ob = new MutationObserver(() => { if (gate.hidden) { ob.disconnect(); setTimeout(() => onOpenCheck(first), 1200); } }); ob.observe(gate, { attributes: true, attributeFilter: ['hidden'] }); return; }
    if (document.getElementById('rmdPop') || walk) return;
    const st = await lget(K_STAFF), now = Date.now();
    if (!st) {
      const seen = await lget(K_SETUP), today = RMD.ymd(new Date());
      if (!first || seen === today || seen === 'never') return;
      await chrome.storage.local.set({ [K_SETUP]: today });
      return popup('📨', 'Mới: Huyền nhắc KH đặt hàng qua Zalo', 'Chọn <b>tên của bạn</b> để Huyền lọc KH chưa đặt hàng và soạn sẵn tin nhắc — bấm 1 lần là mở đúng chat Zalo của KH.',
        [{ label: '⚙️ Thiết lập ngay', primary: true, run: () => { tab.click(); setTimeout(() => { $('#rmdStaff').focus(); try { $('#rmdStaff').showPicker(); } catch (e) {} }, 300); } }, { label: 'Để sau' },
         { label: 'Không hỏi lại', run: () => chrome.storage.local.set({ [K_SETUP]: 'never' }) }]);
    }
    await loadCfg();
    const last = RMD.lastSlot(cfg, now), handled = Number(await lget(K_HANDLED) || 0), snooze = Number(await lget(K_SNOOZE) || 0);
    if (!last || now - last > 3 * 86400000 || handled >= last || now < snooze) return;
    if (staffList.length && !staffList.some(e => e.base === RMD.staffBase(st))) return;   // tên cũ sai → để NV chọn lại
    if ($('#rmdStaff').value !== st) { savedStaff = st; paintStaff(); }
    await doPreview();
    const left = list ? list.targets.filter(t => !t.state).length : 0;
    if (list && !left) { await chrome.storage.local.set({ [K_HANDLED]: last }); return; }
    popup('🗓️', 'Đến lịch nhắc KH đặt hàng', 'Lịch <b>' + RMD.when(last) + '</b>. Huyền lọc thấy <b>' + left + ' KH</b> của bạn chưa đặt hàng tháng này, tin nhắn đã soạn sẵn.',
      [{ label: '▶ Gửi lần lượt', primary: true, run: async () => { await chrome.storage.local.set({ [K_HANDLED]: last }); tab.click(); walk = { i: 0, opened: false }; walkPaint(); } },
       { label: 'Để sau 2 giờ', run: () => chrome.storage.local.set({ [K_SNOOZE]: now + 7200000 }) },
       { label: 'Đã nhắc rồi', run: () => chrome.storage.local.set({ [K_HANDLED]: last }) }]);
  }
  setTimeout(() => onOpenCheck(true), 1800);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !walk) onOpenCheck(false); });
  setInterval(() => onOpenCheck(false), 30 * 60000);

  /* ---------------- khởi động ---------------- */
  (async () => {
    savedStaff = (await chrome.storage.local.get(K_STAFF))[K_STAFF] || '';
    own = (await chrome.storage.local.get(K_OWN))[K_OWN] || {};
    paintStaff();
    await loadCfg(); await fillStaffList();
  })();
})();
