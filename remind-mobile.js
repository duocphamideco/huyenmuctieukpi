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
  const K_CFG = 'hda_rmd_cfg_v1', K_STAFF = 'hda_rmd_mobile_staff_v1', K_DONE = 'hda_rmd_mobile_done_v1', K_OWN = 'hda_rmd_mobile_tpl_v1', K_FILES = 'hda_rmd_mobile_files_v1';
  let cfg = RMD.normalize(null), unlocked = false, list = null, walk = null, own = {}, ownFiles = {}, editFiles = null, staffList = [], savedStaff = '';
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
      <button id="rmdWalkBtn" class="primary" disabled>▶ Gửi lần lượt KH đã chọn</button>
    </div>
    <p id="rmdMsg" class="muted"></p>
    <p class="rmd-sched">🗓️ Tự gửi ngầm theo lịch chạy trên <b>máy tính</b> (IDECO SUITE + Zalo Web). Lịch: <span id="rmdSched">…</span></p>
  </div>

  <div class="card rmd-walk" id="rmdWalk" hidden></div>

  <div class="card" id="rmdPrevCard" hidden>
    <h3>👥 Danh sách KH chưa đặt hàng — xem trước khi gửi</h3>
    <p class="muted" id="rmdStats"></p>
    <div id="rmdWarn"></div>
    <div class="row wrap rmd-apbar"><label class="chk"><input type="checkbox" id="rmdPickAll" checked> Chọn tất cả</label>
      <span class="rmd-kf" id="rmdKind"><button type="button" data-k="" class="on">Tất cả</button><button type="button" data-k="thuoc">💊 Làm thuốc</button><button type="button" data-k="non">🧴 Không thuốc</button></span>
      <input type="search" id="rmdSearch" placeholder="🔎 Tìm KH / SĐT"></div>
    <p class="muted">Bấm tên KH để xem thông tin thuốc / sản phẩm và <b>sửa tin</b>. Bỏ tích KH không muốn nhắc. Huyền chỉ mở Zalo khi bạn bấm <b>▶ Gửi lần lượt</b> hoặc 💬 trên từng KH.</p>
    <div id="rmdList"></div>
  </div>

  <div class="card" id="rmdOwnCard">
    <h3>✍️ Mẫu tin của điện thoại này <span class="muted">(lưu riêng trên máy)</span></h3>
    <p class="muted">Ô trống = dùng mẫu chung. Chèn: <span class="rmd-ph">[tên khách]</span> <span class="rmd-ph">[người liên hệ]</span> <span class="rmd-ph">[nhân viên]</span> <span class="rmd-ph">[sản phẩm]</span> <span class="rmd-ph">[tháng]</span></p>
    <label class="lbl">1️⃣ Tháng trước KHÔNG có đơn <textarea id="rmdOwnB" rows="4" class="rmd-tpl"></textarea></label>
    <div class="rmd-files" data-scope="own" data-g="B"></div>
    <label class="lbl">2️⃣ Không lấy lại SP kỳ trước <textarea id="rmdOwnA" rows="4" class="rmd-tpl"></textarea></label>
    <div class="rmd-files" data-scope="own" data-g="A"></div>
    <label class="lbl">3️⃣ Đơn hàng giảm <textarea id="rmdOwnC" rows="4" class="rmd-tpl"></textarea></label>
    <div class="rmd-files" data-scope="own" data-g="C"></div>
    <label class="lbl">4️⃣ Tin khác — báo giá · ảnh · thông báo <span class="muted" id="rmdDState"></span> <textarea id="rmdOwnD" rows="4" class="rmd-tpl"></textarea></label>
    <div class="rmd-files" data-scope="own" data-g="D"></div>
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
      <div class="rmd-files" data-scope="shared" data-g="B"></div>
      <label class="chk"><input id="rmdSendA" type="checkbox"> <b>2️⃣</b> Không lấy lại SP kỳ trước</label>
      <label class="lbl">Mẫu chung 2️⃣ <textarea id="rmdTplA" rows="5" class="rmd-tpl"></textarea></label>
      <div class="rmd-files" data-scope="shared" data-g="A"></div>
      <label class="chk"><input id="rmdSendC" type="checkbox"> <b>3️⃣</b> Đơn hàng giảm so với kỳ trước</label>
      <label class="lbl">Mẫu chung 3️⃣ <textarea id="rmdTplC" rows="5" class="rmd-tpl"></textarea></label>
      <div class="rmd-files" data-scope="shared" data-g="C"></div>
      <div class="rmd-grid"><label class="lbl">3️⃣ Giảm từ (%) <input id="rmdDrop" type="number" min="5" max="90"></label>
      <label class="chk" style="margin-top:22px"><input id="rmdProrate" type="checkbox"> So cùng thời điểm</label></div>
      <label class="chk"><input id="rmdSendD" type="checkbox"> <b>4️⃣</b> Tin khác (báo giá / ảnh / thông báo)</label>
      <label class="lbl">Gửi 4️⃣ cho <select id="rmdDAud"><option value="rest">Mọi KH còn lại</option><option value="ordered">Chỉ KH đã đặt tháng này</option></select></label>
      <label class="lbl">Mẫu chung 4️⃣ <textarea id="rmdTplD" rows="5" class="rmd-tpl"></textarea></label>
      <div class="rmd-files" data-scope="shared" data-g="D"></div>
      <label class="lbl">📎 Thứ tự khi có tệp (máy tính) <select id="rmdAttOrder"><option value="after">Lời nhắn trước → tệp sau</option><option value="before">Tệp trước → lời nhắn sau</option></select></label>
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
      (RMD.GKEYS.some(g => cfg.files[g].length) ? '<br><b>📎 Tệp chung:</b> ' + RMD.GROUPS.filter(x => cfg.files[x.g].length).map(x => x.icon + ' ' + cfg.files[x.g].map(f => esc(f.name)).join(', ')).join(' · ') : '') +
      '<details><summary>Xem mẫu tin chung</summary>' + RMD.GROUPS.map(x => '<p><b>' + x.icon + ':</b> ' + esc(cfg['template' + x.g]) + '</p>').join('') + '</details>';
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
    RMD.GKEYS.forEach(g => { $('#rmdSend' + g).checked = cfg['send' + g]; $('#rmdTpl' + g).value = cfg['template' + g]; });
    $('#rmdDAud').value = cfg.dAudience; $('#rmdAttOrder').value = cfg.attachOrder;
    editFiles = JSON.parse(JSON.stringify(cfg.files)); paintFiles();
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
      sendA: $('#rmdSendA').checked, sendB: $('#rmdSendB').checked, sendC: $('#rmdSendC').checked, sendD: $('#rmdSendD').checked,
      templateA: $('#rmdTplA').value.trim(), templateB: $('#rmdTplB').value.trim(), templateC: $('#rmdTplC').value.trim(), templateD: $('#rmdTplD').value.trim(), dropPct: +$('#rmdDrop').value, prorate: $('#rmdProrate').checked, slots,
      dAudience: $('#rmdDAud').value, attachOrder: $('#rmdAttOrder').value, files: editFiles || cfg.files,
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
      // 1.0.25: tên NV CHỈ lấy từ danh sách NV của AI-AGENT HOẠT ĐỘNG BÁN HÀNG (Quản lý đặt hàng) trên Firebase.
      const [cus, assign, roster] = await Promise.all([HDA.fbGet('quetbarcode', 'customerManagement/customers'), HDA.fbGet('quetbarcode', 'customerManagement/staffAssign').catch(() => null), HDA.fbGet('quetbarcode', 'customerManagement/staffRoster').catch(() => null)]);
      const names = RMD.rosterNames(roster);
      if (!names.length) { staffList = []; paintStaff(); $('#rmdMsg').textContent = '⚠️ Chưa đọc được danh sách NV của AI-AGENT HOẠT ĐỘNG BÁN HÀNG (Cài đặt NV / Bộ phận). Bấm ⟳ để tải lại.'; return; }
      staffList = RMD.staffList({ customers: RMD.rows(cus), assign: assign || {} }, cfg, names);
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
  const ownCollect = () => { const t = {}; RMD.GKEYS.forEach(g => { const v = $('#rmdOwn' + g).value.trim(); if (v) t['template' + g] = v; }); return t; };
  function paintOwn(force) {
    paintFiles();
    RMD.GKEYS.forEach(g => { const ta = $('#rmdOwn' + g); if (force || document.activeElement !== ta) ta.value = own['template' + g] || ''; ta.placeholder = '(Mẫu chung) ' + cfg['template' + g]; });
  }
  $('#rmdOwnFill').onclick = () => RMD.GKEYS.forEach(g => { if (!$('#rmdOwn' + g).value.trim()) $('#rmdOwn' + g).value = cfg['template' + g]; });
  $('#rmdOwnClear').onclick = async () => { if (!confirm('Dùng lại mẫu chung?')) return; own = {}; await chrome.storage.local.set({ [K_OWN]: own }); paintOwn(true); $('#rmdOwnMsg').textContent = '✅ Dùng mẫu chung.'; if (list) doPreview(); };
  $('#rmdOwnSave').onclick = async () => {
    own = ownCollect(); await chrome.storage.local.set({ [K_OWN]: own }); paintOwn(true);
    $('#rmdOwnMsg').textContent = '✅ Đã lưu trên điện thoại này' + (Object.keys(own).length ? ' (' + Object.keys(own).length + ' mẫu riêng).' : ' — đang dùng mẫu chung.');
    if (list) doPreview();
  };

  /* ---------------- 📎 tệp đính kèm (báo giá / ảnh) ----------------
   * Tệp CHUNG: Firebase remindFiles/<id> (máy tính & điện thoại dùng chung). Tệp RIÊNG điện thoại: IndexedDB.
   * Điện thoại không gửi Zalo ngầm được → dùng nút Chia sẻ của máy: chọn Zalo → chọn đúng KH → Gửi. */
  const IDB = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('hda_rmd_files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('f', mode), st = t.objectStore('f'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
    return { get: k => tx('readonly', s => s.get(k)), put: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
  })();
  const ACCEPT = 'image/*,.pdf,.xls,.xlsx,.doc,.docx,.ppt,.pptx';
  const MAX_OWN = 10 * 1024 * 1024, MAX_SHARED = 5 * 1024 * 1024;
  const newId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Không đọc được ' + f.name)); r.readAsDataURL(f); });
  async function fileData(meta) {
    let d = await IDB.get(meta.id).catch(() => null);
    if (d) return d;
    const v = await HDA.fbGet(HDA_SHARED.db, RMD.FILES_PATH + '/' + meta.id).catch(() => null);
    d = v && typeof v.data === 'string' ? v.data : '';
    if (d) await IDB.put(meta.id, d).catch(() => {});
    return d;
  }
  async function toFile(meta) {
    const d = await fileData(meta); if (!d) throw new Error('Chưa tải được tệp ' + meta.name);
    const blob = await (await fetch(d)).blob();
    return new File([blob], meta.name, { type: meta.mime || blob.type });
  }
  const chip = (f, del) => '<span class="rmd-file">' + (RMD.isImage(f) ? '🖼️' : '📄') + ' ' + esc(f.name.length > 28 ? f.name.slice(0, 25) + '…' : f.name) + ' <i>' + RMD.size(f.size) + '</i>' + (del ? ' <button class="rmd-fdel" data-id="' + esc(f.id) + '">✕</button>' : '') + '</span>';
  function paintFiles() {
    view.querySelectorAll('.rmd-files').forEach(box => {
      const g = box.dataset.g;
      if (box.dataset.scope === 'shared') {
        const L = (editFiles || cfg.files)[g] || [];
        box.innerHTML = '<span class="muted">📎 Tệp chung:</span> ' + (L.length ? L.map(f => chip(f, true)).join(' ') : '<span class="muted">(chưa có)</span>') +
          (L.length < RMD.MAX_FILES ? ' <label class="rmd-fadd">＋ Báo giá / ảnh<input type="file" accept="' + ACCEPT + '" hidden></label>' : '');
        return;
      }
      const mode = RMD.fileMode(g, ownFiles), L = RMD.filesFor(g, cfg, ownFiles);
      box.innerHTML = '<span class="muted">📎 Gửi kèm:</span> <select class="rmd-fmode"><option value="shared"' + (mode === 'shared' ? ' selected' : '') + '>Tệp chung (' + (cfg.files[g] || []).length + ')</option><option value="own"' + (mode === 'own' ? ' selected' : '') + '>Tệp riêng điện thoại</option><option value="none"' + (mode === 'none' ? ' selected' : '') + '>Không gửi tệp</option></select> ' +
        L.map(f => chip(f, mode === 'own')).join(' ') + (mode === 'own' && L.length < RMD.MAX_FILES ? ' <label class="rmd-fadd">＋ Báo giá / ảnh<input type="file" accept="' + ACCEPT + '" multiple hidden></label>' : '');
    });
    const d = $('#rmdDState'); if (d) d.textContent = cfg.sendD ? '(đang bật)' : '(Quản lý bật ở Cài đặt chung)';
  }
  const saveOwnFiles = () => chrome.storage.local.set({ [K_FILES]: ownFiles });
  view.addEventListener('change', async e => {
    const box = e.target.closest('.rmd-files'); if (!box) return;
    const g = box.dataset.g, scope = box.dataset.scope;
    if (e.target.classList.contains('rmd-fmode')) {
      const m = e.target.value;
      if (m === 'shared') delete ownFiles[g]; else ownFiles[g] = { mode: m, list: (ownFiles[g] && ownFiles[g].list) || [] };
      await saveOwnFiles(); paintFiles(); if (list) doPreview(); return;
    }
    if (e.target.type !== 'file' || !e.target.files.length) return;
    const msgEl = scope === 'shared' ? $('#rmdCfgMsg') : $('#rmdOwnMsg');
    for (const f of [...e.target.files]) {
      try {
        if (f.size > (scope === 'shared' ? MAX_SHARED : MAX_OWN)) throw new Error(f.name + ' ' + RMD.size(f.size) + ' — tối đa ' + RMD.size(scope === 'shared' ? MAX_SHARED : MAX_OWN));
        msgEl.textContent = '⏳ Đang lưu ' + f.name + '…';
        const data = await readFile(f), meta = { id: newId(), name: f.name.slice(0, 150), mime: f.type || 'application/octet-stream', size: f.size };
        if (scope === 'shared') {
          await HDA.fbPut(HDA_SHARED.db, RMD.FILES_PATH + '/' + meta.id, Object.assign({}, meta, { data, at: Date.now() }));
          await IDB.put(meta.id, data);
          editFiles[g] = (editFiles[g] || []).concat(meta).slice(0, RMD.MAX_FILES);
          msgEl.textContent = '✅ Đã tải ' + f.name + ' lên — bấm 💾 Lưu để mọi máy dùng.';
        } else {
          const cur = (ownFiles[g] && ownFiles[g].list) || [];
          if (cur.length >= RMD.MAX_FILES) throw new Error('Mỗi nhóm tối đa ' + RMD.MAX_FILES + ' tệp.');
          await IDB.put(meta.id, data);
          ownFiles[g] = { mode: 'own', list: cur.concat(meta) }; await saveOwnFiles();
          msgEl.textContent = '✅ Đã lưu ' + f.name + ' trên điện thoại.';
        }
      } catch (err) { msgEl.textContent = '⚠️ ' + (err.message || err); break; }
    }
    paintFiles(); if (list && scope === 'own') doPreview();
  });
  view.addEventListener('click', async e => {
    const b = e.target.closest('.rmd-fdel'); if (!b) return;
    e.preventDefault();
    const box = b.closest('.rmd-files'), g = box.dataset.g;
    if (box.dataset.scope === 'shared') { editFiles[g] = (editFiles[g] || []).filter(f => f.id !== b.dataset.id); paintFiles(); return; }
    if (ownFiles[g] && ownFiles[g].list) { ownFiles[g].list = ownFiles[g].list.filter(f => f.id !== b.dataset.id); await IDB.del(b.dataset.id).catch(() => {}); await saveOwnFiles(); paintFiles(); if (list) doPreview(); }
  });
  /** Chuẩn bị sẵn tệp (để nút Chia sẻ bấm là mở ngay — điện thoại chỉ cho chia sẻ ngay sau khi chạm). */
  const prepared = new Map();
  function prepare(t) {
    if (!t.files || !t.files.length) return Promise.resolve([]);
    const k = t.files.map(f => f.id).join(',');
    if (!prepared.has(k)) prepared.set(k, Promise.all(t.files.map(toFile)).catch(e => { prepared.delete(k); throw e; }));
    return prepared.get(k);
  }
  async function shareFiles(t) {
    let files;
    try { files = await prepare(t); } catch (e) { $('#rmdMsg').textContent = '⚠️ ' + e.message; return false; }
    void copy(t.msg);   // không chờ: iPhone chỉ cho mở bảng chia sẻ ngay sau khi chạm
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files, text: t.msg }); $('#rmdMsg').textContent = '📎 Trong Zalo: chọn đúng ' + t.name + ' → Gửi. Nếu Zalo không kèm lời nhắn: giữ ô chat → Dán.'; return true; }
      catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    // máy không hỗ trợ chia sẻ tệp → tải tệp về để đính kèm tay
    files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); });
    $('#rmdMsg').textContent = '⬇️ Máy không hỗ trợ chia sẻ tệp — đã tải ' + files.length + ' tệp về. Trong Zalo bấm 📎 để đính kèm.';
    return true;
  }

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
      const take = (arr, tpl, files) => arr.forEach(r => {
        const e = book[RMD.fbKey(r.phone)];
        let why = '';
        if (e && (Number(e.count) || 0) >= cfg.perMonth) why = 'Đã nhắc ' + e.count + ' lần trong tháng';
        else if (e && cfg.minGapDays && e.last && now - e.last < cfg.minGapDays * 86400000) why = 'Vừa nhắc ' + Math.max(1, Math.round((now - e.last) / 86400000)) + ' ngày trước';
        if (why) { cls.skipped.push({ name: r.name, reason: why }); return; }
        targets.push(Object.assign({}, r, { msg: RMD.fill(tpl, r, ctx), files, state: (done.items[r.phone] || {}).status || '' }));
      });
      // THỨ TỰ ƯU TIÊN 1️⃣ B → 2️⃣ A → 3️⃣ C; mẫu riêng của điện thoại (nếu có) → mẫu chung
      RMD.GROUPS.forEach(({ g }) => { if (cfg['send' + g]) take(cls[g] || [], RMD.templateFor(g, cfg, own), RMD.filesFor(g, cfg, ownFiles)); });
      list = { staff: st, targets, skipped: cls.skipped, warnings: cls.warnings, stats: cls.stats };
      $('#rmdMsg').textContent = '';
      paint();
    } catch (e) { $('#rmdMsg').textContent = '⚠️ ' + e.message; }
  }
  let kindF = '';
  const money = n => (Number(n) || 0).toLocaleString('vi-VN') + ' đ';
  const kindBadge = t => '<span class="rmd-kind k-' + esc(t.kind || 'non') + '">' + esc(RMD.kindLabel(t.kind)) + '</span>';
  function detailHtml(t) {
    const L = ['<b>Loại KH:</b> ' + esc(RMD.kindLabel(t.kind)) + (t.area ? ' · ' + esc(t.area) : '') + ' · ' + esc(t.phone)];
    if (t.kind && t.kind !== 'non') {
      L.push('<b>💊 Danh mục thuốc:</b> ' + (t.medCat ? esc(t.medCat) : '<span class="muted">(Module 02 chưa ghi)</span>'));
      L.push('<b>💊 Thuốc kỳ trước:</b> ' + (t.drugProducts && t.drugProducts.length ? esc(t.drugProducts.join(', ')) : '<span class="muted">(chưa có dữ liệu)</span>') + (t.prevDrug ? ' · ' + money(t.prevDrug) : ''));
    }
    if (t.kind !== 'thuoc' && t.nonProducts && t.nonProducts.length) L.push('<b>🧴 SP không thuốc kỳ trước:</b> ' + esc(t.nonProducts.join(', ')));
    if ((!t.drugProducts || !t.drugProducts.length) && (!t.nonProducts || !t.nonProducts.length) && t.products && t.products.length) L.push('<b>SP kỳ trước:</b> ' + esc(t.products.join(', ')));
    L.push('<b>Tháng này:</b> ' + (t.orderedMed && t.orderedNon ? 'đã đặt thuốc + không thuốc' : t.orderedMed ? 'đã đặt thuốc' : t.orderedNon ? 'đã đặt hàng không thuốc' + (t.kind !== 'non' ? ', <b>chưa đặt thuốc</b>' : '') : '<b>chưa đặt hàng</b>') + (t.prevAmount ? ' · kỳ trước ' + money(t.prevAmount) : ''));
    return '<div class="rmd-det">' + L.join('<br>') + '</div>';
  }
  const visibleT = t => { const q = RMD.norm(($('#rmdSearch') || {}).value || ''); return (!kindF || (kindF === 'thuoc' ? t.kind !== 'non' : t.kind !== 'thuoc')) && (!q || RMD.norm(t.name + ' ' + t.phone + ' ' + (t.contact || '') + ' ' + (t.medCat || '')).includes(q)); };
  /** KH sẽ nhắc: được tích + đang hiện theo bộ lọc + chưa gửi/bỏ qua. */
  const queue = () => list ? list.targets.filter(t => t.pick !== false && !t.state && visibleT(t)) : [];
  function counts() {
    const left = queue().length;
    $('#rmdWalkBtn').disabled = !left;
    $('#rmdWalkBtn').textContent = left ? '▶ Gửi lần lượt ' + left + ' KH đã chọn' : (list && list.targets.some(t => !t.state) ? 'Chưa chọn KH nào' : '✅ Đã xong');
  }
  function paint() {
    const r = list; if (!r) return;
    $('#rmdPrevCard').hidden = false;
    const left = r.targets.filter(t => !t.state).length;
    const nT = r.targets.filter(t => t.kind && t.kind !== 'non').length;
    $('#rmdStats').innerHTML = '<b>' + esc(r.staff) + '</b>: ' + r.stats.mine + ' KH · đã đặt ' + r.stats.ordered + ' · cần nhắc <b>' + r.targets.length + '</b> (' + RMD.GROUPS.map(x => x.icon + ' ' + r.targets.filter(t => t.group === x.g).length).join(' · ') + ') · 💊 làm thuốc ' + nT + ' · còn <b>' + left + '</b> · bỏ qua ' + r.skipped.length;
    $('#rmdWarn').innerHTML = (r.warnings || []).map(w => '<p class="rmd-warn">' + esc(w) + '</p>').join('');
    const item = (t, i) => '<details class="rmd-item' + (t.state ? ' done' : '') + '"' + (visibleT(t) ? '' : ' hidden') + '><summary>' + (t.state ? '' : '<input type="checkbox" class="rmd-pick" data-i="' + i + '"' + (t.pick !== false ? ' checked' : '') + ' onclick="event.stopPropagation()"> ') + (t.state === 'ok' ? '✅ ' : t.state === 'skip' ? '⏭ ' : '') + '<span class="rmd-g g' + t.group + '">' + RMD.gNo(t.group) + '</span> ' + kindBadge(t) + ' <b>' + esc(t.name) + '</b> · ' + esc(t.contact || '—') +
      (t.note ? ' <span class="rmd-note2">' + esc(t.note) + '</span>' : '') + (t.kind !== 'non' && t.medCat ? ' <span class="muted">· 💊 ' + esc(t.medCat) + '</span>' : '') + (t.files && t.files.length ? ' <span class="rmd-fn">📎 ' + t.files.length + '</span>' : '') + '</summary>' + detailHtml(t) +
      '<label class="lbl">✍️ Tin sẽ gửi (sửa được)<textarea class="rmd-apmsg" data-i="' + i + '" rows="4">' + esc(t.msg) + '</textarea></label>' +
      (t.files && t.files.length ? '<div class="rmd-att">' + t.files.map(f => chip(f)).join(' ') + '</div>' : '') + '<div class="row wrap rmd-acts"><button class="primary" data-go="' + i + '">💬 Chép tin & mở Zalo</button>' + (t.files && t.files.length ? '<button class="ghost" data-share="' + i + '">📎 Chia sẻ tệp vào Zalo</button>' : '') + '<button class="ghost" data-ok="' + i + '">✅ Đã gửi</button><button class="ghost" data-skip="' + i + '">⏭ Bỏ qua</button></div></details>';
    const idx = r.targets.map((t, i) => [t, i]);
    $('#rmdList').innerHTML = RMD.GROUPS.map(x => { const L = idx.filter(y => y[0].group === x.g); return L.length ? '<div class="rmd-h">' + x.icon + ' ' + x.label + ' (' + L.length + ')</div>' + L.map(y => item(y[0], y[1])).join('') : ''; }).join('') +
      (!r.targets.length ? '<p class="muted">🎉 Không có KH cần nhắc.</p>' : '') +
      (r.skipped.length ? '<details class="rmd-skip"><summary>Bỏ qua ' + r.skipped.length + ' KH</summary>' + r.skipped.map(s => '<div>• ' + esc(s.name) + ' — <span class="muted">' + esc(s.reason) + '</span></div>').join('') + '</details>' : '');
    $('#rmdList').querySelectorAll('.rmd-pick').forEach(c => c.onchange = () => { r.targets[+c.dataset.i].pick = c.checked; counts(); });
    $('#rmdList').querySelectorAll('.rmd-apmsg').forEach(ta => ta.oninput = () => { if (ta.value.trim().length >= 5) r.targets[+ta.dataset.i].msg = ta.value.trim(); });
    $('#rmdList').querySelectorAll('[data-go]').forEach(b => b.onclick = () => openZalo(r.targets[+b.dataset.go]));
    $('#rmdList').querySelectorAll('[data-share]').forEach(b => { const t = r.targets[+b.dataset.share]; b.onclick = () => shareFiles(t); });
    $('#rmdList').querySelectorAll('details.rmd-item').forEach((d, k) => d.addEventListener('toggle', () => { const b = d.querySelector('[data-share]'); if (d.open && b) prepare(r.targets[+b.dataset.share]).catch(() => {}); }));
    $('#rmdList').querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { const t = r.targets[+b.dataset.ok]; t.state = 'ok'; await markSent(t); paint(); });
    $('#rmdList').querySelectorAll('[data-skip]').forEach(b => b.onclick = async () => { const t = r.targets[+b.dataset.skip]; t.state = 'skip'; await markLocal(t.phone, 'skip'); paint(); });
    counts();
  }
  $('#rmdKind').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; kindF = b.dataset.k; $('#rmdKind').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); paint(); });
  $('#rmdSearch').addEventListener('input', () => paint());
  $('#rmdPickAll').onchange = () => { if (!list) return; list.targets.forEach(t => { if (!t.state && visibleT(t)) t.pick = $('#rmdPickAll').checked; }); paint(); };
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
    const pending = queue();
    const t = list.targets[walk.i];
    if (!t || t.state || t.pick === false || !visibleT(t)) {
      const nx = list.targets.findIndex(x => pending.includes(x));
      if (nx < 0) { box.innerHTML = '<h3>🎉 Xong!</h3><p class="muted">Đã nhắc hết KH trong danh sách.</p><button class="ghost" id="rmdWalkEnd">Đóng</button>'; box.hidden = false; $('#rmdWalkEnd').onclick = () => { walk = null; walkPaint(); }; return; }
      walk.i = nx; walk.opened = false; return walkPaint();
    }
    box.hidden = false;
    box.innerHTML = '<div class="muted">Còn ' + pending.length + ' KH · <span class="rmd-g g' + t.group + '">' + RMD.gNo(t.group) + '</span> ' + esc((RMD.GROUPS.find(x => x.g === t.group) || {}).short || '') + (t.note ? ' · ' + esc(t.note) : '') + '</div>' +
      '<h3>' + esc(t.name) + '</h3><p class="muted">' + esc(t.contact || '—') + ' · ' + esc(t.phone) + (t.products && t.products.length ? ' · ' + esc(t.products.join(', ')) : '') + '</p>' +
      '<div class="rmd-msg">' + esc(t.msg) + '</div>' +
      (t.files && t.files.length ? '<div class="rmd-att">📎 ' + t.files.map(f => chip(f)).join(' ') + '</div><p class="muted">Bước 1: 💬 gửi lời nhắn · Bước 2: 📎 Chia sẻ tệp → chọn Zalo → chọn đúng ' + esc(t.name) + ' → Gửi.</p>' : '') +
      (walk.opened
        ? '<p class="rmd-ask">Đã gửi tin' + (t.files && t.files.length ? ' và tệp' : '') + ' cho <b>' + esc(t.name) + '</b> chưa?</p><div class="row wrap">' + (t.files && t.files.length ? '<button class="primary" id="rwShare">📎 Chia sẻ tệp vào Zalo</button>' : '') + '<button class="primary" id="rwOk">✅ Đã gửi → KH tiếp</button><button class="ghost" id="rwAgain">↻ Mở lại Zalo</button><button class="ghost" id="rwSkip">⏭ Bỏ qua</button></div>'
        : '<div class="row wrap"><button class="primary big" id="rwGo">💬 Chép tin & mở Zalo</button>' + (t.files && t.files.length ? '<button class="ghost" id="rwShare">📎 Chia sẻ tệp</button>' : '') + '<button class="ghost" id="rwSkip">⏭ Bỏ qua</button></div>') +
      '<div class="row end"><button class="ghost" id="rwStop">■ Dừng</button></div>';
    const go = async () => { walk.opened = true; await openZalo(t); walkPaint(); };
    if ($('#rwGo')) $('#rwGo').onclick = go;
    if ($('#rwAgain')) $('#rwAgain').onclick = go;
    if ($('#rwShare')) { prepare(t).catch(() => {}); $('#rwShare').onclick = async () => { walk.opened = true; await shareFiles(t); walkPaint(); }; }
    if ($('#rwOk')) $('#rwOk').onclick = async () => { t.state = 'ok'; await markSent(t); walk.opened = false; paint(); walkPaint(); };
    $('#rwSkip').onclick = async () => { t.state = 'skip'; await markLocal(t.phone, 'skip'); walk.opened = false; paint(); walkPaint(); };
    $('#rwStop').onclick = () => { walk = null; walkPaint(); };
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#rmdWalkBtn').onclick = () => {
    if (!list) return; const n = queue().length;
    if (!n || !confirm('Bắt đầu nhắc ' + n + ' KH đã chọn?\nMỗi KH: Huyền chép tin + mở chat Zalo, bạn dán & bấm Gửi rồi quay lại app.')) return;
    walk = { i: 0, opened: false }; walkPaint();
  };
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

  /** 🎙 HUYỀN LIVE / Chat: "nhắc KH chưa đặt hàng của … qua Zalo" → lọc & hiện danh sách để duyệt, KHÔNG tự mở Zalo. */
  HDA.remindPrepare = async function (q) {
    tab.click();
    if (!staffList.length) await fillStaffList();
    const f = HDA.findStaffIn ? HDA.findStaffIn(String(q || ''), staffList) : {};
    if (f.staff) { $('#rmdStaff').value = f.staff.name; savedStaff = f.staff.name; await chrome.storage.local.set({ [K_STAFF]: savedStaff }); }
    if (!staff()) return { ask: 'Anh/chị muốn nhắc khách hàng của nhân viên nào?', options: staffList.map(e => e.name) };
    await doPreview();
    if (!list) return { error: $('#rmdMsg').textContent.replace(/^⚠️\s*/, '') || 'Chưa lọc được danh sách.' };
    const P = list.targets.filter(t => !t.state), by = g => P.filter(t => t.group === g), th = P.filter(t => t.kind && t.kind !== 'non');
    if (!P.length) return { text: 'Dạ, khách hàng của ' + RMD.staffDisplay(list.staff) + ' không còn ai cần nhắc.' };
    return { text: 'Dạ Huyền đã lọc ' + P.length + ' khách hàng chưa đặt hàng của ' + RMD.staffDisplay(list.staff) + ': ' + RMD.GROUPS.filter(x => by(x.g).length).map(x => by(x.g).length + ' khách ' + x.short.toLowerCase().replace(/\bsp\b/, 'sản phẩm')).join(', ') +
      '. Có ' + th.length + ' khách làm thuốc' + (th.length ? ' (ví dụ ' + th.slice(0, 3).map(t => t.name + (t.medCat ? ' – ' + t.medCat : '')).join('; ') + ')' : '') + '. Đầu danh sách: ' + P.slice(0, 5).map(t => t.name).join(', ') +
      '. Danh sách đang hiện ở tab Nhắc để anh chị xem, bỏ tích hoặc sửa tin. Huyền chưa mở Zalo — anh chị bấm Gửi lần lượt khi đã kiểm tra xong nhé.' };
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
    ownFiles = (await chrome.storage.local.get(K_FILES))[K_FILES] || {};
    paintStaff();
    await loadCfg(); await fillStaffList();
  })();
})();
