/* HUYỀN DASHBOARD — bộ điều khiển chạy trong trang Dashboard (MAIN world).
 * Được nạp bằng chrome.scripting.executeScript({files:['pagectl.js'], world:'MAIN'}).
 * Chỉ làm những gì người dùng làm bằng tay: đăng nhập, mở module, bấm, nhập, lọc, đọc.
 * Không ghi/xóa dữ liệu Firebase. */
(function () {
  if (window.__HDA__ && window.__HDA__.v === 15) return;

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

  function kind() {
    if (document.getElementById('idecoLoginGate') || document.getElementById('frames')) return 'bh';
    if (document.getElementById('moduleGrid') && document.getElementById('appFrame')) return 'kpi';
    return 'other';
  }

  function visible(el) {
    if (!el || !el.ownerDocument) return false;
    const w = el.ownerDocument.defaultView;
    if (el.closest && el.closest('[hidden]')) return false;
    const st = w.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /** Khung module đang hiển thị (srcdoc cùng origin nên đọc trực tiếp được). */
  function activeFrame() {
    const k = kind();
    let fr = null;
    if (k === 'bh') {
      const view = document.getElementById('appView');
      if (view && view.classList.contains('active')) fr = document.querySelector('.app-frame.active');
    } else if (k === 'kpi') {
      const ws = document.getElementById('workspace');
      if (ws && !ws.classList.contains('hidden')) {
        const g = document.getElementById('goalFrame'), a = document.getElementById('appFrame');
        fr = (a && !a.hidden) ? a : (g && !g.hidden ? g : null);
      }
    }
    try { if (fr && fr.contentDocument && fr.contentDocument.body) return fr; } catch (e) {}
    return null;
  }
  function activeDoc(scope) {
    if (scope === 'top') return document;
    const fr = activeFrame();
    return fr ? fr.contentDocument : document;
  }

  function setValue(el, value) {
    const w = el.ownerDocument.defaultView;
    const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype :
      el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value); else el.value = value;
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  }
  function pressEnter(el) {
    const w = el.ownerDocument.defaultView;
    ['keydown', 'keypress', 'keyup'].forEach(t => el.dispatchEvent(new w.KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })));
  }
  function realClick(el) {
    const w = el.ownerDocument.defaultView;
    try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(t => {
      try { el.dispatchEvent(new w.MouseEvent(t, { bubbles: true, cancelable: true, view: w })); } catch (e) {}
    });
    el.click();
  }
  function submitForm(form, btn) {
    if (!form) { if (btn) realClick(btn); return; }
    if (typeof form.requestSubmit === 'function') form.requestSubmit(btn || undefined);
    else if (btn) realClick(btn); else form.submit();
  }

  /* ----------------------------- ĐĂNG NHẬP ----------------------------- */
  function probe() {
    const k = kind();
    const info = { kind: k, url: location.href, title: document.title, locked: false, module: '', moduleLoaded: false };
    if (k === 'bh') {
      info.locked = document.documentElement.classList.contains('ideco-locked');
      try { info.module = typeof currentApp !== 'undefined' && currentApp ? currentApp : ''; } catch (e) {}
    } else if (k === 'kpi') {
      try { info.goalGate = typeof goalGateActive !== 'undefined' ? !!goalGateActive : false; } catch (e) {}
      const lock = document.getElementById('idecoAgentLock');
      info.agentLockOpen = !!(lock && !lock.hidden);
      const t = document.getElementById('appTitle');
      const ws = document.getElementById('workspace');
      info.module = ws && !ws.classList.contains('hidden') && t ? t.textContent.trim() : '';
    }
    const fr = activeFrame();
    if (fr) {
      try {
        const d = fr.contentDocument;
        info.moduleLoaded = d.readyState !== 'loading' && (d.body.innerText || '').trim().length > 20;
        const pw = [...d.querySelectorAll('input[type=password]')].find(visible);
        info.moduleNeedsPassword = !!pw;
        const heading=norm(info.module+' '+d.title+' '+(d.body.innerText||'').slice(0,320));
        const report=k==='kpi'&&fr.id==='appFrame'&&/giao dich (khach hang|kh)/.test(heading);
        info.reportLogin=report&&!!pw;
        const reportText=norm(d.body.innerText);
        info.reportSystem=report&&info.moduleLoaded&&!pw&&/he thong/.test(reportText);
        info.reportReady=report&&info.moduleLoaded&&!pw&&/xem bao cao|loc theo nhan vien/.test(reportText);
      } catch (e) {}
    }
    return info;
  }

  async function unlock(passwords) {
    const k = kind();
    const list = (passwords || []).filter(Boolean);
    if (k === 'bh') {
      if (!document.documentElement.classList.contains('ideco-locked')) return { ok: true, already: true };
      const input = document.getElementById('idecoLoginPassword');
      const form = document.getElementById('idecoLoginForm');
      if (!input || !form) return { ok: false, error: 'Không thấy ô mật khẩu đăng nhập' };
      const remember = document.getElementById('idecoLoginRemember'); if (remember) remember.checked = true;
      for (const p of list) {
        setValue(input, p);
        submitForm(form, document.getElementById('idecoLoginSubmit'));
        await sleep(250);
        if (!document.documentElement.classList.contains('ideco-locked')) return { ok: true };
      }
      return { ok: false, error: 'Mật khẩu đăng nhập Dashboard chưa đúng (đã thử ' + list.length + ' mật khẩu trong Cài đặt).' };
    }
    if (k === 'kpi') {
      try {
        if (typeof goalGateActive !== 'undefined' && goalGateActive && typeof continueGoalInBackground === 'function') continueGoalInBackground();
      } catch (e) {}
      return { ok: true };
    }
    return { ok: true };
  }

  /** Mở khóa ô mật khẩu bên trong module (vd. app Báo cáo giao dịch KH có màn đăng nhập riêng). */
  async function frameUnlock(passwords,reportOnly) {
    if(reportOnly){
      const fr0=activeFrame();
      if(!location.href.startsWith('https://duocphamideco.github.io/dashboadmuctieukehoach/')||!fr0||fr0.id!=='appFrame'||!probe().reportLogin)return {ok:false};
    }
    const fr = activeFrame(); if (!fr) return { ok: true, none: true };
    const d = fr.contentDocument;
    const list = (passwords || []).filter(Boolean);
    for (const p of list) {
      const pw = [...d.querySelectorAll('input[type=password]')].find(visible);
      if (!pw) return { ok: true };
      setValue(pw, p);
      const form = pw.closest('form');
      const btn = (form || d).querySelector('button[type=submit], input[type=submit]') ||
        [...(form || d).querySelectorAll('button')].filter(visible).find(b => /dang nhap|mo khoa|vao|login|xac nhan/.test(norm(b.textContent)));
      if (form) submitForm(form, btn); else if (btn) realClick(btn); else pressEnter(pw);
      await sleep(700);
    }
    const still = [...d.querySelectorAll('input[type=password]')].find(visible);
    return still ? { ok: false, error: 'Module yêu cầu mật khẩu riêng — mật khẩu trong Cài đặt chưa đúng.' } : { ok: true };
  }

  /* ----------------------------- MỞ MODULE ----------------------------- */
  async function openModule(moduleId, adminPassword) {
    const k = kind();
    if (k === 'bh') {
      if (typeof openApp !== 'function') return { ok: false, error: 'Trang chưa sẵn sàng' };
      if (!moduleId || moduleId === 'home') { if (typeof showHome === 'function') showHome(); return { ok: true }; }
      const app = (typeof APPS !== 'undefined' ? APPS : []).find(a => a.id === moduleId || a.num === moduleId);
      if (!app) return { ok: false, error: 'Không có module ' + moduleId };
      openApp(app.id);
      return { ok: true, module: app.short || app.menu };
    }
    if (k === 'kpi') {
      if (typeof openApp !== 'function' || typeof modules === 'undefined') return { ok: false, error: 'Trang chưa sẵn sàng' };
      try { if (typeof goalGateActive !== 'undefined' && goalGateActive && typeof continueGoalInBackground === 'function') continueGoalInBackground(); } catch (e) {}
      if (!moduleId || moduleId === 'home') { if (typeof backDashboard === 'function') backDashboard(); return { ok: true }; }
      const m = modules.find(x => x.file === moduleId || x.file.indexOf(moduleId) >= 0 || norm(x.title) === norm(moduleId));
      if (!m) return { ok: false, error: 'Không có module ' + moduleId };
      openApp(m);
      await sleep(150);
      const lock = document.getElementById('idecoAgentLock');
      if (lock && !lock.hidden) {
        if (!adminPassword) return { ok: false, error: 'Module "' + m.title + '" cần mật khẩu quản trị — hãy nhập ở Cài đặt (ô Mật khẩu quản trị module).' };
        const inp = document.getElementById('idecoAgentPassword');
        setValue(inp, adminPassword);
        submitForm(document.getElementById('idecoAgentLockForm'));
        await sleep(250);
        if (!lock.hidden) return { ok: false, error: 'Mật khẩu quản trị module chưa đúng.' };
      }
      return { ok: true, module: m.title };
    }
    return { ok: false, error: 'Đây không phải trang Dashboard IDECO' };
  }

  /* ----------------------------- ĐỌC MÀN HÌNH ----------------------------- */
  function labelOf(el) {
    const d = el.ownerDocument;
    let t = el.getAttribute('aria-label') || el.placeholder || el.title || '';
    if (el.id) { const l = d.querySelector('label[for="' + el.id + '"]'); if (l) t = l.textContent + (t ? ' / ' + t : ''); }
    if (!t) { const l = el.closest('label'); if (l) t = l.textContent; }
    return clip(t, 60);
  }
  function read(opts) {
    opts = opts || {};
    const d = activeDoc(opts.scope);
    const maxRows = Math.min(Number(opts.maxRows) || 25, 120);
    const out = { where: d === document ? 'trang chính' : 'module đang mở', title: d.title, headings: [], buttons: [], inputs: [], selects: [], tables: [], text: '' };
    d.querySelectorAll('h1,h2,h3').forEach(h => { if (visible(h) && out.headings.length < 20) out.headings.push(clip(h.textContent, 90)); });
    const seen = new Set();
    d.querySelectorAll('button,[role=button],[role=tab],a.nav-item,.nav-item,.tab,input[type=button],input[type=submit]').forEach(b => {
      if (!visible(b)) return; const t = clip(b.textContent || b.value || b.title, 50); if (!t || seen.has(t)) return; seen.add(t);
      if (out.buttons.length < 80) out.buttons.push(t);
    });
    d.querySelectorAll('input:not([type=hidden]):not([type=button]):not([type=submit]),textarea').forEach(i => {
      if (!visible(i) || out.inputs.length >= 30) return;
      out.inputs.push({ id: i.id || i.name || '', type: i.type || 'text', label: labelOf(i), value: i.type === 'password' ? '' : clip(i.type === 'checkbox' ? String(i.checked) : i.value, 40) });
    });
    d.querySelectorAll('select').forEach(s => {
      if (!visible(s) || out.selects.length >= 15) return;
      out.selects.push({ id: s.id || s.name || '', label: labelOf(s), selected: clip(s.options[s.selectedIndex] && s.options[s.selectedIndex].text, 40), options: [...s.options].slice(0, 25).map(o => clip(o.text, 40)) });
    });
    d.querySelectorAll('table').forEach(tb => {
      if (!visible(tb) || out.tables.length >= 4) return;
      const head = [...tb.querySelectorAll('thead th, tr:first-child th')].map(th => clip(th.textContent, 30));
      const rows = [...tb.querySelectorAll('tbody tr')].filter(visible);
      out.tables.push({ id: tb.id || '', headers: head, visibleRows: rows.length, rows: rows.slice(0, maxRows).map(r => [...r.cells].map(c => clip(c.textContent, 40)).join(' | ')) });
    });
    out.text = clip(d.body ? d.body.innerText : '', Math.min(Number(opts.maxText) || 2500, 12000));
    return out;
  }

  /* ----------------------------- BẤM / NHẬP ----------------------------- */
  function findClickable(d, text, nth) {
    const q = norm(text); if (!q) return null;
    const sel = 'button,a,[role=button],[role=tab],[role=menuitem],[onclick],.tab,.nav-item,.card,summary,label,li,input[type=button],input[type=submit],th,span,div';
    const cands = [];
    d.querySelectorAll(sel).forEach(el => {
      if (!visible(el)) return;
      const t = norm(el.textContent || el.value || el.title || el.getAttribute('aria-label'));
      if (!t || !t.includes(q)) return;
      const tag = el.tagName;
      const interactive = /^(BUTTON|A|SUMMARY|INPUT|LABEL)$/.test(tag) || el.hasAttribute('onclick') || el.getAttribute('role');
      // ưu tiên phần tử tương tác, chữ khớp sát, chữ ngắn
      const score = (interactive ? 0 : 1000) + (t === q ? 0 : 100) + t.length;
      cands.push({ el, score, t });
    });
    cands.sort((a, b) => a.score - b.score);
    // bỏ phần tử cha nếu đã có phần tử con khớp
    const picked = cands.filter((c, i) => !cands.some((o, j) => j !== i && o.score <= c.score && c.el !== o.el && c.el.contains(o.el) && o.score < 1000));
    return picked[Math.max(0, (Number(nth) || 1) - 1)] || null;
  }
  async function click(text, nth, scope) {
    let d = activeDoc(scope);
    let hit = findClickable(d, text, nth);
    if (!hit && d !== document) { d = document; hit = findClickable(d, text, nth); }
    if (!hit) return { ok: false, error: 'Không thấy nút/mục có chữ "' + text + '" trên màn hình' };
    realClick(hit.el);
    await sleep(400);
    return { ok: true, clicked: clip(hit.el.textContent || hit.el.value, 60), where: d === document ? 'trang chính' : 'module' };
  }
  function findField(d, target) {
    if (!target) return null;
    try { const el = d.querySelector(target.startsWith('#') ? target : '#' + CSS.escape(target)); if (el) return el; } catch (e) {}
    const q = norm(target);
    const fields = [...d.querySelectorAll('input:not([type=hidden]),textarea,select')].filter(visible);
    return fields.find(f => norm(f.id) === q || norm(f.name) === q) ||
      fields.find(f => norm(labelOf(f)).includes(q)) ||
      fields.find(f => norm(f.placeholder).includes(q)) || null;
  }
  async function fill(target, value, enter, scope) {
    let d = activeDoc(scope);
    let el = findField(d, target);
    if (!el && d !== document) { d = document; el = findField(d, target); }
    if (!el) return { ok: false, error: 'Không thấy ô "' + target + '"' };
    if (el.tagName === 'SELECT') {
      const q = norm(value);
      const opt = [...el.options].find(o => norm(o.value) === q || norm(o.text) === q) || [...el.options].find(o => norm(o.text).includes(q) || (q && q.includes(norm(o.text)) && norm(o.text).length > 2));
      if (!opt) return { ok: false, error: 'Ô "' + target + '" không có lựa chọn "' + value + '"', options: [...el.options].slice(0, 40).map(o => o.text) };
      setValue(el, opt.value);
      return { ok: true, field: el.id || labelOf(el), selected: opt.text };
    }
    if (el.type === 'checkbox' || el.type === 'radio') {
      const want = !/^(false|0|off|khong|bo)$/i.test(norm(value));
      if (el.checked !== want) realClick(el);
      return { ok: true, field: el.id || labelOf(el), checked: el.checked };
    }
    el.focus(); setValue(el, String(value == null ? '' : value));
    if (enter) pressEnter(el);
    await sleep(250);
    return { ok: true, field: el.id || labelOf(el) };
  }

  /* --------------------- MODULE 02 · QUẢN LÝ ĐẶT HÀNG --------------------- */
  function ordersWin() {
    const fr = document.getElementById('frame-orders');
    try { return fr && fr.contentWindow && fr.contentDocument && fr.contentDocument.body ? fr.contentWindow : null; } catch (e) { return null; }
  }
  function ordersData() {
    const w = ordersWin(); if (!w) return { ok: false, error: 'Module 02 chưa mở' };
    let list = null;
    try { list = w.eval('typeof customers !== "undefined" && Array.isArray(customers) ? customers : null'); } catch (e) {}
    if (!list || !list.length) return { ok: false, error: 'Module 02 chưa có dữ liệu khách hàng' };
    return { ok: true, rows: JSON.parse(JSON.stringify(list)) };
  }
  function ordersFilterStaff(name) {
    const w = ordersWin(); if (!w) return { ok: false, error: 'Module 02 chưa mở' };
    const d = w.document, sel = d.getElementById('staffSearchInput');
    if (!sel) return { ok: false, error: 'Không thấy ô lọc theo NV' };
    if (!name) { setValue(sel, ''); try { w.searchByStaff(); } catch (e) {} return { ok: true, cleared: true }; }
    const q = norm(name);
    const opts = [...sel.options];
    const opt = opts.find(o => norm(o.text) === q || norm(o.value) === q) || opts.find(o => norm(o.text).includes(q)) || opts.find(o => q.split(' ').every(wd => norm(o.text).includes(wd)));
    if (!opt) {
      // Ô lọc chưa có tên này (danh sách NV chưa khai báo) → lọc trực tiếp theo cột NV phụ trách
      let list; try { list = w.eval('customers'); } catch (e) { list = []; }
      let n = 0;
      d.querySelectorAll('#customerTable tbody tr').forEach(row => {
        const c = list[Number(row.dataset.idx)];
        const ok = !!c && norm(c.staff).includes(q);
        row.style.display = ok ? '' : 'none'; if (ok) n++;
      });
      if (n) return { ok: true, staff: name, visibleRows: n, note: 'lọc trực tiếp theo cột NV phụ trách' };
      return { ok: false, error: 'Không có nhân viên "' + name + '" trong ô lọc', options: opts.map(o => o.text).filter(Boolean).slice(0, 60) };
    }
    setValue(sel, opt.value);
    try { w.searchByStaff(); } catch (e) { return { ok: false, error: 'Lọc NV lỗi: ' + e.message }; }
    const n = [...d.querySelectorAll('#customerTable tbody tr')].filter(r => r.style.display !== 'none').length;
    return { ok: true, staff: opt.text, visibleRows: n };
  }
  function ordersShowOnly(keys, label) {
    const w = ordersWin(); if (!w) return { ok: false, error: 'Module 02 chưa mở' };
    const set = new Set((keys || []).map(k => norm(k)).filter(Boolean));
    let list; try { list = w.eval('customers'); } catch (e) { return { ok: false, error: 'Không đọc được bảng' }; }
    let n = 0;
    w.document.querySelectorAll('#customerTable tbody tr').forEach(row => {
      const c = list[Number(row.dataset.idx)];
      const ok = !set.size || (!!c && (set.has(norm(c.code)) || set.has(norm(c.name))));
      row.style.display = ok ? '' : 'none'; if (ok) n++;
    });
    try { if (set.size && typeof w.idecoToast === 'function') w.idecoToast('🤖 Huyền lọc: ' + n + ' khách hàng' + (label ? ' · ' + label : '')); } catch (e) {}
    return { ok: true, visibleRows: n };
  }

  /** Module 02 chỉ hiện bảng khi đã chọn Bộ phận + NV làm việc. */
  function ordersEnsureStaff(name) {
    const w = ordersWin(); if (!w) return { ok: false, error: 'Module 02 chưa mở' };
    let selected = false;
    try { selected = !!w.eval('isStaffSelected()'); } catch (e) {}
    if (selected) { let cur = ''; try { cur = w.eval('currentStaff.name'); } catch (e) {} return { ok: true, staff: cur, already: true }; }
    if (!name) return { ok: false, error: 'Module 02 chưa chọn NV làm việc nên bảng chưa hiện. Chọn Bộ phận + Nhân viên một lần trên màn hình, hoặc nhập "Tên NV làm việc" ở Cài đặt skill BH.' };
    const sel = w.document.getElementById('staffSelect');
    if (!sel) return { ok: false, error: 'Không thấy ô chọn nhân viên' };
    const q = norm(name);
    const opt = [...sel.options].find(o => o.value !== '' && norm(o.text) === q) || [...sel.options].find(o => o.value !== '' && norm(o.text).includes(q));
    if (!opt) return { ok: false, error: 'Danh sách NV của Module 02 không có "' + name + '"', options: [...sel.options].map(o => o.text).filter(Boolean).slice(0, 40) };
    setValue(sel, opt.value);
    try { w.onStaffChange(); } catch (e) {}
    return { ok: true, staff: opt.text };
  }

    /** Đọc 1 biến toàn cục (chỉ tên biến, không chạy mã) trong module đang mở → bản sao JSON. */
  function moduleVar(name, maxBytes) {
    if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(String(name || ''))) return { ok: false, error: 'Tên biến không hợp lệ' };
    const fr = activeFrame(); if (!fr) return { ok: false, error: 'Chưa mở module nào' };
    let v;
    try { v = fr.contentWindow.eval('typeof ' + name.split('.')[0] + ' === "undefined" ? undefined : ' + name); }
    catch (e) { return { ok: false, error: 'Không đọc được biến ' + name + ': ' + e.message }; }
    if (v === undefined) return { ok: false, error: 'Module không có biến ' + name };
    let json;
    try { json = JSON.stringify(v, (k, x) => (x instanceof Map ? Object.fromEntries(x) : x instanceof Set ? [...x] : (typeof x === 'object' && x && x.nodeType) ? undefined : x)); }
    catch (e) { return { ok: false, error: 'Biến không chuyển được thành dữ liệu: ' + e.message }; }
    if (json && json.length > (maxBytes || 30e6)) return { ok: false, error: 'Biến quá lớn (' + Math.round(json.length / 1e6) + ' MB)' };
    return { ok: true, value: json === undefined ? null : JSON.parse(json) };
  }

  /** Chờ trên màn hình module xuất hiện (hoặc biến mất) một dòng chữ. */
  async function waitFor(text, gone, ms) {
    const qs = String(text || '').split('||').map(norm).filter(Boolean); const end = Date.now() + Math.min(Number(ms) || 30000, 600000);
    while (Date.now() < end) {
      const d = activeDoc();
      const t = norm(d && d.body ? d.body.innerText : '');
      const hit = qs.find(q => t.includes(q)); const has = !!hit;
      if (gone ? !has : has) return { ok: true, found: !gone, matched: hit || '', waitedMs: Date.now() - (end - Math.min(Number(ms) || 30000, 600000)) };
      await sleep(1200);
    }
    return { ok: false, error: (gone ? 'Chữ "' + text + '" vẫn còn' : 'Chưa thấy chữ "' + text + '"') + ' sau ' + Math.round((Number(ms) || 30000) / 1000) + ' giây' };
  }

  /** Bấm lần lượt MỌI nút khớp từng nhãn (dùng cho nút nạp dữ liệu). Không bao giờ bấm nút có chữ xóa/tải lên/reset. */
  async function clickAll(labels) {
    const d = activeDoc(); const done = [];
    for (const lab of labels || []) {
      const q = norm(lab);
      const els = [...d.querySelectorAll('button,[role=button],input[type=button]')].filter(el => visible(el) && !el.disabled && norm(el.textContent || el.value).includes(q) && !/xoa|tai len|upload|reset|delete/.test(norm(el.textContent || el.value)));
      for (const el of els) { realClick(el); done.push(clip(el.textContent || el.value, 40)); await sleep(900); }
    }
    return { ok: true, clicked: done };
  }

  /** Tự đồng ý hộp xác nhận (confirm) của màn hình đang mở trong một khoảng ngắn — chỉ dùng cho bước Huyền phân tích lại theo yêu cầu. */
  function autoConfirm(ms) {
    const d = activeDoc(); const w = (d && d.defaultView) || window;
    if (!w.__hdaConfirm) w.__hdaConfirm = w.confirm;
    w.confirm = () => true;
    setTimeout(() => { if (w.__hdaConfirm) { w.confirm = w.__hdaConfirm; w.__hdaConfirm = null; } }, Math.min(Number(ms) || 15000, 60000));
    return { ok: true };
  }
  /** Bấm nút btnText nằm TRONG khung (thẻ) chứa chữ scopeText — vd. nút "Huyền phân tích nha" trên thẻ của đúng khách hàng. */
  async function clickIn(scopeText, btnText, scope) {
    const d = activeDoc(scope); const sq = norm(scopeText), bq = norm(btnText);
    if (!d || !sq || !bq) return { ok: false, error: 'Thiếu tên khung / tên nút' };
    const btns = [...d.querySelectorAll('button,a,[role=button]')].filter(b => norm(b.innerText || b.textContent).includes(bq));
    let best = null, bestLen = 1e12;
    for (const b of btns) {
      let p = b.parentElement, depth = 0;
      while (p && depth < 12) {
        const t = norm(p.innerText || '');
        if (t.includes(sq)) { if (t.length < bestLen) { best = b; bestLen = t.length; } break; }
        p = p.parentElement; depth++;
      }
    }
    if (!best) return { ok: false, error: 'Không thấy nút "' + btnText + '" trong thẻ "' + scopeText + '"', buttons: btns.length };
    try { best.scrollIntoView({ block: 'center' }); } catch (e) {}
    realClick(best); await sleep(400);
    return { ok: true, clicked: (best.innerText || '').trim().slice(0, 80), scope: scopeText };
  }
  /** Đọc chữ của phần tử khớp selector (lấy phần tử cuối). */
  function readSel(selector, maxText, scope) {
    const d = activeDoc(scope); if (!d) return { ok: false, error: 'Chưa mở màn hình' };
    const els = [...d.querySelectorAll(selector)]; const el = els[els.length - 1];
    if (!el) return { ok: false, error: 'Không thấy ' + selector };
    const t = String(el.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    return { ok: true, text: t.slice(0, Number(maxText) || 12000), length: t.length };
  }

  /* ----------------------------- ⭐ KPI TỔ CHỨC: CHẤM BẢNG 5 / BẢNG 6 -----------------------------
   * Làm đúng như người dùng: mở KPI tổ chức → mở bảng KPI của nhân viên → tích thưởng / tăng số lần lỗi → ghi chú → bấm "Lưu lại".
   * Hộp thông báo / xác nhận sau khi lưu được tự đóng (không chuyển sang danh sách). */
  function kpiWin() {
    const fr = activeFrame();
    try { const w = fr && fr.contentWindow; if (w && w.document.getElementById('bonusTableBody') && typeof w.loadKpiToForm === 'function') return w; } catch (e) {}
    return null;
  }
  async function kpiOpen() {
    if (kind() !== 'kpi') return { ok: false, error: 'Đây không phải trang AI-AGENT MỤC TIÊU KPI' };
    let w = kpiWin();
    if (!w) {
      const r = await openModule('apps/KPI_TO_CHUC.html');
      if (!r.ok) return r;
      for (let i = 0; i < 80 && !(w = kpiWin()); i++) await sleep(250);
    }
    if (!w) return { ok: false, error: 'Chưa mở được trang KPI tổ chức' };
    try { w.eval("typeof show==='function'&&show('source')"); } catch (e) {}
    return { ok: true, w };
  }
  async function kpiLoad(w, recordId) {
    try { w.eval("try{kpiListModal.style.display='none'}catch(e){}"); } catch (e) {}
    w.loadKpiToForm(String(recordId));
    for (let i = 0; i < 80; i++) {
      await sleep(200);
      let cur = ''; try { cur = w.eval('typeof currentKpiId!=="undefined"?currentKpiId:""'); } catch (e) {}
      const form = w.document.getElementById('mainKpiForm');
      if (String(cur) === String(recordId) && form && form.style.display !== 'none' && w.document.querySelector('#bonusTableBody tr') && w.document.querySelector('#penaltyTableBody tr')) { await sleep(500); return true; }
    }
    return false;
  }
  const kpiRowOf = (w, body, it) => {
    const rows = [...w.document.querySelectorAll('#' + body + ' tr')];
    return rows.find(tr => tr.dataset.key === it.key) || (it.label ? rows.find(tr => norm(tr.dataset.label) === norm(it.label)) : null) || null;
  };
  /** Bảng 1–4: từng dòng chỉ tiêu (trọng số = "Điểm KPI %", điểm đánh giá ≤ trọng số). */
  const KPI_T = { table1: '#kpiTable1Body tr', table2: '#kpiTable2 tbody tr', table3: '#kpiTable3 tbody tr', table4: '#kpiTable4 tbody tr' };
  function kpiRowEls(w, t) { return [...w.document.querySelectorAll(KPI_T[t] || '')]; }
  function kpiEvalEl(tr, t) { return t === 'table1' ? tr.querySelector('.scoreEvaluation') : tr.querySelector('.' + t.replace('table', 'kpi') + '-evaluation'); }
  function kpiRows4(w) {
    const out = [], txt = el => el ? String(el.value != null && el.tagName !== 'TD' ? el.value : el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '';
    Object.keys(KPI_T).forEach(t => kpiRowEls(w, t).forEach((tr, i) => {
      const ev = kpiEvalEl(tr, t); if (!ev) return;
      let r;
      if (t === 'table1') r = { indicator: txt(tr.querySelector('.kpiIndicator')), target: '', achieved: txt(tr.querySelector('.achievedIndicator')), weight: parseFloat(tr.querySelector('.kpiScore').value) || 0, report: txt(tr.querySelector('.reportNotes')) };
      else { const c = tr.cells; const n = t.replace('table', 'kpi');
        r = { indicator: clip(txt(c[1]), 300), target: clip(txt(c[2]), 200), achieved: '', weight: parseFloat(String(txt(tr.querySelector('.' + n + '-score'))).replace(',', '.')) || 0, report: txt(tr.querySelector('.' + n + '-report')) }; }
      out.push(Object.assign({ t, i, eval: parseFloat(ev.value) || 0 }, r));
    }));
    return out;
  }
  function kpiNotes(w) {
    const q = id => { try { const e = w.document.querySelector('#' + id + ' .ql-editor'); return e ? clip(e.innerText.replace(/\s+/g, ' ').trim(), 800) : ''; } catch (e) { return ''; } };
    return { kpi2: q('kpi2NoteEditor'), kpi3: q('kpi3NoteEditor'), kpi4: q('kpi4NoteEditor') };
  }
  function kpiState(w) {
    const bonus = [...w.document.querySelectorAll('#bonusTableBody tr')].map(tr => ({ key: tr.dataset.key, label: tr.dataset.label, rate: Number(tr.dataset.rate) || 0, checked: tr.querySelector('.bon-check').checked, note: tr.querySelector('.bon-note').value }));
    const penalty = [...w.document.querySelectorAll('#penaltyTableBody tr')].map(tr => ({ key: tr.dataset.key, label: tr.dataset.label, rate: Number(tr.dataset.rate) || 0, count: parseInt(tr.querySelector('.pen-count').value, 10) || 0, note: tr.querySelector('.pen-note').value }));
    const sales = [...w.document.querySelectorAll('#salesTableBody tr')].map(tr => ({ key: tr.dataset.key, label: tr.dataset.label, rate: Number(tr.dataset.rate) || 0, max: Number(tr.dataset.max) || 10, group: tr.dataset.group || '', count: parseInt(tr.querySelector('.sal-count').value, 10) || 0, note: tr.querySelector('.sal-note').value }));
    let sc = null; try { sc = JSON.parse(JSON.stringify(w.eval('calculateAllScores()'))); } catch (e) {}
    const rows = kpiRows4(w);
    const tx = id => (w.document.getElementById(id) || {}).value || '';
    const texts = { managerComment: tx('managerComment'), strengths: tx('strengths'), improvements: tx('improvements'), recommendations: tx('recommendations') };
    const g = id => (w.document.getElementById(id) || {}).value || '';
    return { recordId: (() => { try { return String(w.eval('currentKpiId') || ''); } catch (e) { return ''; } })(), name: g('creatorName'), dept: g('department'), date: g('creationDate'), bonus, penalty, sales, rows, texts, hasSales: !!w.document.getElementById('salesTableBody'),
      scores: sc ? { t1: sc.table1 && sc.table1.evaluation, t2: sc.table2 && sc.table2.evaluation, t3: sc.table3 && sc.table3.evaluation, t4: sc.table4 && sc.table4.evaluation, base: sc.baseTotal, bonus: sc.bonus && sc.bonus.evaluation, penalty: sc.penalty && sc.penalty.points, sales: (sc.sales && sc.sales.points) || 0, total: sc.total } : null };
  }
  /** spec: { recordId, bonus:[{key,label,mode:'add'|'set',checked,note}], penalty:[{key,label,mode:'add'|'set',add,count,note}], save } */
  async function kpiApply(spec) {
    spec = spec || {};
    const o = await kpiOpen(); if (!o.ok) return o; const w = o.w;
    if (!spec.recordId) return { ok: false, error: 'Thiếu mã bảng KPI' };
    if (!(await kpiLoad(w, spec.recordId))) return { ok: false, error: 'Không mở được bảng KPI ' + spec.recordId };
    if (spec.period) { const d = String((w.document.getElementById('creationDate') || {}).value || ''); if (d && d.slice(0, 7) !== spec.period) return { ok: false, error: 'Bảng đang mở thuộc kỳ ' + d.slice(5, 7) + '/' + d.slice(0, 4) + ', không phải kỳ chấm ' + spec.period.slice(5) + '/' + spec.period.slice(0, 4) + ' — Huyền dừng, không chấm.' }; }
    const before = kpiState(w), missing = [], changed = [];
    const fire = (el, ...evs) => evs.forEach(e => el.dispatchEvent(new w.Event(e, { bubbles: true })));
    const addNote = (old, add) => { old = String(old || '').trim(); add = String(add || '').trim(); if (!add || old.indexOf(add) >= 0) return old; return (old ? old + ' | ' : '') + add; };
    (spec.bonus || []).forEach(it => {
      const tr = kpiRowOf(w, 'bonusTableBody', it); if (!tr) { missing.push('Thưởng: ' + (it.label || it.key)); return; }
      const cb = tr.querySelector('.bon-check'), nt = tr.querySelector('.bon-note');
      const want = it.mode === 'set' ? !!it.checked : true;
      if (cb.checked !== want) { cb.checked = want; fire(cb, 'input', 'change'); }
      const note = it.mode === 'set' ? String(it.note || '') : addNote(nt.value, it.note);
      if (nt.value !== note) { setValue(nt, note); }
      changed.push({ table: 'bonus', key: tr.dataset.key, label: tr.dataset.label });
    });
    (spec.penalty || []).forEach(it => {
      const tr = kpiRowOf(w, 'penaltyTableBody', it); if (!tr) { missing.push('Vi phạm: ' + (it.label || it.key)); return; }
      const inp = tr.querySelector('.pen-count'), nt = tr.querySelector('.pen-note');
      const max = Number(inp.max) || 20, cur = parseInt(inp.value, 10) || 0;
      const want = Math.max(0, Math.min(max, it.mode === 'set' ? (parseInt(it.count, 10) || 0) : cur + Math.max(1, parseInt(it.add, 10) || 1)));
      if (want !== cur) setValue(inp, String(want));
      const note = it.mode === 'set' ? String(it.note || '') : addNote(nt.value, it.note);
      if (nt.value !== note) setValue(nt, note);
      changed.push({ table: 'penalty', key: tr.dataset.key, label: tr.dataset.label });
    });
    // Bảng 7 — thưởng doanh số & khách hàng: cộng số lần (giới hạn tối đa từng mục); 2 mức doanh thu chỉ giữ 1
    const salesSpec = (spec.sales || []).slice().sort((a, b) => (a.mode === 'set' && !(parseInt(a.count, 10) > 0) ? 0 : 1) - (b.mode === 'set' && !(parseInt(b.count, 10) > 0) ? 0 : 1));
    if (salesSpec.length && !w.document.getElementById('salesTableBody')) salesSpec.forEach(it => missing.push('Bảng 7 (trang KPI chưa có Bảng 7 — cập nhật index.html mới): ' + (it.label || it.key)));
    else salesSpec.forEach(it => {
      const tr = kpiRowOf(w, 'salesTableBody', it); if (!tr) { missing.push('Bảng 7: ' + (it.label || it.key)); return; }
      const inp = tr.querySelector('.sal-count'), nt = tr.querySelector('.sal-note');
      const max = Number(tr.dataset.max) || Number(inp.max) || 10, cur = parseInt(inp.value, 10) || 0;
      const want = Math.max(0, Math.min(max, it.mode === 'set' ? (parseInt(it.count, 10) || 0) : cur + Math.max(1, parseInt(it.add, 10) || 1)));
      if (want !== cur) setValue(inp, String(want));
      const note = it.mode === 'set' ? String(it.note || '') : addNote(nt.value, it.note);
      if (nt.value !== note) setValue(nt, note);
      changed.push({ table: 'sales', key: tr.dataset.key, label: tr.dataset.label, capped: it.mode !== 'set' && want === cur });
    });
    // Bảng 1–4: đặt điểm đánh giá từng dòng (giới hạn 0..trọng số)
    (spec.rows || []).forEach(it => {
      const tr = kpiRowEls(w, it.t)[it.i]; if (!tr) { missing.push((it.t || '') + ' dòng ' + ((it.i || 0) + 1)); return; }
      const ev = kpiEvalEl(tr, it.t); if (!ev) return;
      const row = kpiRows4(w).find(r => r.t === it.t && r.i === it.i) || {};
      const cap = row.weight > 0 ? row.weight : 100, v = Math.round(Math.max(0, Math.min(cap, Number(it.eval) || 0)) * 100) / 100;
      if ((parseFloat(ev.value) || 0) !== v) setValue(ev, String(v));
      changed.push({ table: it.t, key: 'row' + it.i, label: row.indicator || '' });
    });
    // 4 ô nhận xét ở phần Xác nhận & phê duyệt
    Object.keys(spec.texts || {}).forEach(k => {
      if (!/^(managerComment|strengths|improvements|recommendations)$/.test(k)) return;
      const el = w.document.getElementById(k); if (!el) { missing.push(k); return; }
      const v = String(spec.texts[k] == null ? '' : spec.texts[k]);
      if (el.value !== v) setValue(el, v);
      changed.push({ table: 'text', key: k, label: k });
    });
    try { w.eval('calculateAllScores()'); } catch (e) {}
    const after = kpiState(w);
    if (!changed.length) return { ok: false, error: 'Không tìm thấy hạng mục cần chấm trong bảng KPI', missing, before, after };
    if (spec.save === false) return { ok: true, saved: false, before, after, missing };
    // Lưu: tự đóng hộp thông báo, không chuyển sang danh sách
    const msgs = [], oa = w.alert, oc = w.confirm;
    w.alert = m => { msgs.push(String(m)); };
    w.confirm = m => { msgs.push(String(m)); return false; };
    try {
      const btn = w.document.getElementById('saveKpiBtn');
      if (!btn) return { ok: false, error: 'Không thấy nút Lưu lại', before, after };
      realClick(btn);
      for (let i = 0; i < 75 && !msgs.some(m => /^\s*(✅|❌)|Vui lòng/.test(m)); i++) await sleep(200);
    } finally { setTimeout(() => { w.alert = oa; w.confirm = oc; }, 300); }
    const okMsg = msgs.find(m => /^\s*✅/.test(m)), errMsg = msgs.find(m => /^\s*❌|Vui lòng/.test(m));
    if (!okMsg) return { ok: false, error: errMsg ? clip(errMsg, 240) : 'Chưa thấy xác nhận lưu (mạng chậm?) — mở trang KPI kiểm tra lại.', before, after, missing };
    return { ok: true, saved: true, synced: /đồng bộ sang BẢNG ĐÁNH GIÁ/.test(okMsg) && !/chưa tự đồng bộ/.test(okMsg), before, after: kpiState(w), missing };
  }
  /* ---------- 🗓️ Huyền lập KPI tháng: mẫu theo vị trí → Bảng 2–4 cấu hình sẵn → Bảng 1 do Huyền đề xuất → Lưu ---------- */
  function kpiStdPoints(cfg) {
    // Điểm chuẩn mỗi bảng: chỉ tiêu thường cộng đủ; nhóm "mức" (exclusiveGroup) tính MỨC THẤP NHẤT (mức đạt chuẩn), các mức cao hơn là phần vượt.
    const one = t => { const items = (cfg && cfg[t] && cfg[t].items) || []; let s = 0; const g = {};
      items.forEach(x => { const v = parseFloat(x.kpiScore) || 0; if (x.exclusiveGroup) g[x.exclusiveGroup] = g[x.exclusiveGroup] == null ? v : Math.min(g[x.exclusiveGroup], v); else s += v; });
      Object.values(g).forEach(v => { s += v; }); return Math.round(s * 100) / 100; };
    return { b2: one('table2'), b3: one('table3'), b4: one('table4') };
  }
  /** Chức danh chuẩn ở cài đặt BẢNG ĐÁNH GIÁ (positionId) → mẫu KPI theo vị trí. Chỉ đoán theo bộ phận khi NV chưa khai chức danh. */
  const KPI_POS = { ktt: ['ktt', 'Trưởng bộ phận Kế toán – Kho vận (kiêm Kế toán trưởng)'], bhh: ['bhh', 'Kế toán bán hàng – Kho – Công nợ'], nss: ['bhh', 'Kế toán tiền lương – BHXH/BHYT – Hồ sơ lao động'],
    sop: ['sop', 'Phụ trách SOP – Điều phối hàng hóa trong Kho Dược'], gnh: ['', 'Giao nhận & Điều phối giao nhận'], kdn: ['kd_staff', 'Kinh Doanh — doanh thu, khách hàng & phát triển thị trường'] };
  function kpiSuggest(w, emp) {
    let keys = []; try { keys = JSON.parse(w.eval('JSON.stringify(kpiAllTemplates().map(t=>t.key))')); } catch (e) {}
    const pos = String(emp.positionId || '').trim(), role = norm(emp.role), dept = norm(emp.dept), lead = /truong|quan ly|phu trach/.test(role);
    const label = String(emp.positionLabel || (KPI_POS[pos] || [])[1] || '').trim();
    if (pos && keys.includes(pos)) return { key: pos, by: 'pos', label };
    if (pos && KPI_POS[pos]) { let k = KPI_POS[pos][0]; if (pos === 'kdn' && lead) k = 'kd_lead'; return { key: keys.includes(k) ? k : '', by: k ? 'pos' : 'nopos', label }; }
    let key = '';
    if (dept.includes('kinh doanh')) key = lead ? 'kd_lead' : 'kd_staff';
    else if (dept.includes('kho') && lead) key = 'kv';
    else if (dept.includes('kho')) key = 'sop';
    else if (dept.includes('ke toan')) key = lead ? 'ktt' : 'bhh';
    return { key: keys.includes(key) ? key : '', by: key ? 'dept' : 'none', label };
  }
  function kpiSuggestKey(w, emp) { return kpiSuggest(w, emp).key; }
  /** Danh mục mẫu KPI theo vị trí + nhân viên (kèm mẫu gợi ý). */
  async function kpiMakeInfo() {
    const o = await kpiOpen(); if (!o.ok) return o; const w = o.w;
    for (let i = 0; i < 40; i++) { let n = 0; try { n = w.eval('Object.keys(sourceEmployeeDirectory||{}).length'); } catch (e) {} if (n) break; await sleep(250); }
    let tpls = [], emps = [];
    try { tpls = JSON.parse(w.eval('JSON.stringify(kpiAllTemplates().map(t=>({key:t.key,label:t.label,builtIn:!!t.builtIn,official:!!t.useOfficialKd})))')); } catch (e) {}
    try { emps = JSON.parse(w.eval('JSON.stringify(sourceEmployeeList())')); } catch (e) {}
    emps = emps.map(e => { const g = kpiSuggest(w, e); return Object.assign({}, e, { suggest: g.key, suggestBy: g.by, posLabel: g.label }); });
    return { ok: true, templates: tpls, employees: emps };
  }
  /** Mở bảng KPI MỚI cho NV, nạp mẫu vị trí (Bảng 2–4), Bảng 1 để trống. Trả về chỉ tiêu Bảng 2–4 + điểm chuẩn + gợi ý Bảng 1 của mẫu. */
  async function kpiNewDraft(spec) {
    const o = await kpiOpen(); if (!o.ok) return o; const w = o.w;
    spec = spec || {};
    for (let i = 0; i < 40; i++) { let n = 0; try { n = w.eval('Object.keys(sourceEmployeeDirectory||{}).length'); } catch (e) {} if (n) break; await sleep(250); }
    let emp = null; try { emp = JSON.parse(w.eval('JSON.stringify(sourceEmployeeDirectory[' + JSON.stringify(String(spec.empId)) + ']||null)')); } catch (e) {}
    if (!emp) return { ok: false, error: 'Không thấy nhân viên ' + spec.empId + ' trong danh mục KPI tổ chức' };
    const key = spec.tplKey || kpiSuggestKey(w, emp);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(spec.date || '') ? spec.date : new Date().toISOString().slice(0, 10);
    let r;
    try {
      r = JSON.parse(w.eval(`(function(empId, who, key, date){
        try{kpiListModal.style.display='none'}catch(e){}
        resetMainForm(); try{ if(typeof showForm==='function') showForm(); }catch(e){}
        populateCreatorDropdown(empId, who);
        document.getElementById('creationDate').value = date;
        try{ applyCreatorDirectorySelection(); }catch(e){}
        const tpl = kpiAllTemplates().find(x => x.key === key);
        const period = date.slice(0, 7);
        if (tpl) CURRENT_CONFIG = tpl.useOfficialKd ? JSON.parse(JSON.stringify(OFFICIAL_KD_CONFIG)) : kpiFillTokens(tpl.config, period);
        renderAllConfigTables();
        kpiTable1Body.innerHTML = ''; rowCounter = 0;
        try{ const s=document.getElementById('kpiPresetSelect'); if(s&&tpl) s.value=key; }catch(e){}
        calculateAllScores(); try{updateFormStatusBadge();}catch(e){}
        const ex = tpl ? kpiFillTokens(tpl.table1 || [], period) : [];
        return JSON.stringify({ tpl: tpl ? { key: tpl.key, label: tpl.label, official: !!tpl.useOfficialKd } : null, config: CURRENT_CONFIG, examples: ex,
          emp: { id: empId, who: document.getElementById('creatorName').value, dept: document.getElementById('department').value }, idSet: document.getElementById('creatorEmployeeId').value });
      })(${JSON.stringify(String(spec.empId))}, ${JSON.stringify(emp.who || '')}, ${JSON.stringify(key)}, ${JSON.stringify(date)})`));
    } catch (e) { return { ok: false, error: 'Không mở được bảng KPI mới: ' + clip(e.message || e, 160) }; }
    if (String(r.idSet) !== String(spec.empId)) return { ok: false, error: 'Chưa chọn được nhân viên ' + (emp.who || spec.empId) + ' trên trang KPI' };
    const pick = t => ((r.config && r.config[t] && r.config[t].items) || []).map(x => ({ indicator: clip(x.indicator, 220), target: clip(x.target, 140), kpiScore: parseFloat(x.kpiScore) || 0, group: x.exclusiveGroup || '' }));
    const std = kpiStdPoints(r.config);
    return { ok: true, empId: String(spec.empId), emp: Object.assign({}, emp, r.emp), date, period: date.slice(0, 7), tpl: r.tpl, tplKey: key, std, remain: Math.round((100 - std.b2 - std.b3 - std.b4) * 100) / 100,
      t2: pick('table2'), t3: pick('table3'), t4: pick('table4'), titles: { table2: r.config && r.config.table2 && r.config.table2.title, table3: r.config && r.config.table3 && r.config.table3.title, table4: r.config && r.config.table4 && r.config.table4.title },
      examples: (r.examples || []).map(x => ({ kpiIndicator: x.kpiIndicator, achievedIndicator: x.achievedIndicator, kpiScore: parseFloat(x.kpiScore) || 0 })) };
  }
  /** Điền Bảng 1 vào bảng mới đang mở (đúng NV + kỳ) rồi bấm Lưu lại. */
  async function kpiNewFill(spec) {
    const o = await kpiOpen(); if (!o.ok) return o; const w = o.w;
    spec = spec || {};
    const g = id => (w.document.getElementById(id) || {}).value || '';
    let cur = ''; try { cur = w.eval('currentKpiId||""'); } catch (e) {}
    if (cur) return { ok: false, error: 'Trang KPI đang mở một bảng đã lưu — Huyền dừng để không ghi đè.' };
    if (String(g('creatorEmployeeId')) !== String(spec.empId)) return { ok: false, error: 'Bảng mới đang mở không đúng nhân viên — Huyền dừng.' };
    if (spec.period && g('creationDate').slice(0, 7) !== spec.period) return { ok: false, error: 'Ngày lập không thuộc kỳ ' + spec.period + ' — Huyền dừng.' };
    try { w.eval('kpiTable1Body.innerHTML="";rowCounter=0;'); } catch (e) {}
    (spec.rows || []).forEach(r => { try { w.addKpiRow({ kpiIndicator: String(r.kpiIndicator || ''), achievedIndicator: String(r.achievedIndicator || ''), kpiScore: String(r.kpiScore == null ? '' : r.kpiScore), scoreEvaluation: '0', reportNotes: '' }); } catch (e) {} });
    if (!(spec.rows || []).length) { try { w.addKpiRow(); } catch (e) {} }
    try { w.eval('calculateAllScores()'); } catch (e) {}
    if (spec.save === false) return { ok: true, saved: false };
    const sv = await kpiSaveForm(w);
    if (!sv.ok) return sv;
    let id = ''; try { id = String(w.eval('currentKpiId||""')); } catch (e) {}
    return { ok: true, saved: true, synced: sv.synced, recordId: id };
  }
  async function kpiSaveForm(w) {
    const msgs = [], oa = w.alert, oc = w.confirm;
    w.alert = m => { msgs.push(String(m)); };
    w.confirm = m => { msgs.push(String(m)); return false; };
    try {
      const btn = w.document.getElementById('saveKpiBtn');
      if (!btn) return { ok: false, error: 'Không thấy nút Lưu lại' };
      realClick(btn);
      for (let i = 0; i < 75 && !msgs.some(m => /^\s*(✅|❌)|Vui lòng/.test(m)); i++) await sleep(200);
    } finally { setTimeout(() => { w.alert = oa; w.confirm = oc; }, 300); }
    const okMsg = msgs.find(m => /^\s*✅/.test(m)), errMsg = msgs.find(m => /^\s*❌|Vui lòng/.test(m));
    if (!okMsg) return { ok: false, error: errMsg ? clip(errMsg, 240) : 'Chưa thấy xác nhận lưu (mạng chậm?) — mở trang KPI kiểm tra lại.' };
    return { ok: true, synced: /đồng bộ sang BẢNG ĐÁNH GIÁ/.test(okMsg) && !/chưa tự đồng bộ/.test(okMsg) };
  }
  /** Đọc bảng KPI đang lưu (mở trang nếu cần). */
  /** Đọc đủ bảng KPI cho Huyền đánh giá toàn bảng (Bảng 1–7 + ghi chú + nhận xét). */
  async function kpiReadAll(recordId) {
    const o = await kpiOpen(); if (!o.ok) return o; const w = o.w;
    if (!(await kpiLoad(w, recordId))) return { ok: false, error: 'Không mở được bảng KPI ' + recordId };
    const st = kpiState(w), tt = id => clip(((w.document.getElementById(id) || {}).textContent || '').replace(/\s+/g, ' ').trim(), 80);
    return Object.assign({ ok: true, notes: kpiNotes(w), titles: { table1: 'KPI NHIỆM VỤ CẤP QUẢN LÝ GIAO', table2: tt('table2Title'), table3: tt('table3Title'), table4: tt('table4Title') } }, st);
  }
  async function kpiRead(recordId) {
    const o = await kpiOpen(); if (!o.ok) return o;
    if (recordId && !(await kpiLoad(o.w, recordId))) return { ok: false, error: 'Không mở được bảng KPI ' + recordId };
    return { ok: true, state: kpiState(o.w) };
  }
  /** Xuất PDF bằng chính nút "Xuất file PDF" của ứng dụng KPI. */
  async function kpiPdf(recordId) {
    const o = await kpiOpen(); if (!o.ok) return o;
    if (!(await kpiLoad(o.w, recordId))) return { ok: false, error: 'Không mở được bảng KPI ' + recordId };
    const btn = o.w.document.getElementById('exportPdfBtn'); if (!btn) return { ok: false, error: 'Không thấy nút Xuất file PDF' };
    realClick(btn);
    for (let i = 0; i < 100; i++) { await sleep(300); if (o.w.document.getElementById('saveKpiBtn').style.display !== 'none') break; }
    return { ok: true };
  }
  window.__HDA__ = { v: 15, kpiApply, kpiReadAll, kpiMakeInfo, kpiNewDraft, kpiNewFill, kpiRead, kpiPdf, clickIn, readSel, autoConfirm, clickAll, moduleVar, waitFor, ordersEnsureStaff, probe, unlock, frameUnlock, openModule, read, click, fill, ordersData, ordersFilterStaff, ordersShowOnly };
})();
