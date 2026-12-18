/* IDECO KIE PROXY 1.0 (18/12/2026)
   Kie.ai chặn lệnh gọi AI từ trình duyệt ngoài kie.ai ("403 Invalid CORS request").
   Đoạn này chuyển mọi lệnh tới https://api.kie.ai và https://kieai.redpandaai.co sang Cloudflare Worker
   (kie-proxy.idecocorp2015.workers.dev). Ứng dụng vẫn gửi API key như cũ; Worker chỉ chuyển tiếp.
   Chạy được trong: trang web, iframe srcdoc, content script, service worker extension.
   Đổi Worker: localStorage.setItem('ideco_kie_proxy','https://....workers.dev')
   Tắt khi Kie mở lại: localStorage.setItem('ideco_kie_proxy','off') */
(function (G, P0) {
  function install(w, P) {
    if (!w || w.__idecoKieProxy) return;
    try { var s = w.localStorage && w.localStorage.getItem('ideco_kie_proxy'); if (s) P = s; } catch (e) {}
    if (P === 'off') { w.__idecoKieProxy = 'off'; return; }
    P = String(P).replace(/\/+$/, '');
    w.__idecoKieProxy = P;
    function map(u) {
      u = String(u || '');
      if (/^https:\/\/api\.kie\.ai(\/|$)/i.test(u)) return u.replace(/^https:\/\/api\.kie\.ai/i, P);
      if (/^https:\/\/kieai\.redpandaai\.co(\/|$)/i.test(u)) return u.replace(/^https:\/\/kieai\.redpandaai\.co/i, P + '/_upload');
      return null;
    }
    var of = w.fetch;
    if (typeof of === 'function') {
      var bf = of.bind(w);
      var nf = function (i, o) {
        var u = typeof i === 'string' ? i : (i && typeof i.url === 'string') ? i.url : String(i);
        var m = map(u);
        if (!m) return bf(i, o);
        if (typeof i === 'string' || (w.URL && i instanceof w.URL)) return bf(m, o);
        return bf(new w.Request(m, i), o);
      };
      try { nf.__idecoKieProxy = true; w.fetch = nf; } catch (e) {}
    }
    var X = w.XMLHttpRequest;
    if (X && X.prototype && X.prototype.open) {
      var xo = X.prototype.open;
      X.prototype.open = function (meth, url) {
        var a = Array.prototype.slice.call(arguments), m = map(url);
        if (m) a[1] = m;
        return xo.apply(this, a);
      };
    }
    var IF = w.HTMLIFrameElement;
    if (IF && w.Element) {
      var SRC = '<script>(' + install.toString() + ')(window,' + JSON.stringify(P) + ');<\/script>';
      var inject = function (v) {
        v = String(v == null ? '' : v);
        if (!v || v.indexOf('__idecoKieProxy') >= 0) return v;
        var m = /<head[^>]*>/i.exec(v) || /<html[^>]*>/i.exec(v);
        if (m) { var k = m.index + m[0].length; return v.slice(0, k) + SRC + v.slice(k); }
        var d = /<!doctype[^>]*>/i.exec(v);
        if (d) { var j = d.index + d[0].length; return v.slice(0, j) + SRC + v.slice(j); }
        return SRC + v;
      };
      try {
        var desc = Object.getOwnPropertyDescriptor(IF.prototype, 'srcdoc');
        if (desc && desc.set) Object.defineProperty(IF.prototype, 'srcdoc', {
          configurable: true, enumerable: desc.enumerable, get: desc.get,
          set: function (v) { return desc.set.call(this, inject(v)); }
        });
      } catch (e) {}
      try {
        var sa = w.Element.prototype.setAttribute;
        w.Element.prototype.setAttribute = function (n, v) {
          if (this instanceof IF && String(n).toLowerCase() === 'srcdoc') v = inject(v);
          return sa.call(this, n, v);
        };
      } catch (e) {}
      try {
        w.document.addEventListener('load', function (e) {
          var t = e.target;
          if (t instanceof IF) { try { install(t.contentWindow, P); } catch (_) {} }
        }, true);
      } catch (e) {}
    }
  }
  install(G, P0);
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), 'https://kie-proxy.idecocorp2015.workers.dev');

/* ======================================================================
 * 🖼 TAB POSTER trong HUYỀN KPI MOBILE (1.0.26 — tự chọn ảnh → tự tạo prompt + ảnh, gửi nhanh poster đã chọn; 1.0.25 — gõ lệnh poster ở Chat là tự tạo, tự đăng nhập Huyền Poster) — gộp HUYỀN POSTER MARKETING vào điện thoại
 *  - Mở trang Báo giá & Poster (duocphamideco.github.io/baogia-poster — cùng tên miền) ngay trong ứng dụng,
 *    chạy ĐÚNG bộ não Huyền Poster của extension (poster_agent.js): tạo / duyệt / đăng poster, chiết khấu mới,
 *    làm báo giá, gửi báo giá theo nhóm thuốc / không phải thuốc, gửi poster đã chọn cho khách mới.
 *  - Gửi Zalo trên điện thoại:
 *      A · 📤 Bảng gửi Zalo: chia sẻ ảnh + lời nhắn sang Zalo, anh bấm Gửi cho từng khách (điện thoại không cho ứng dụng tự bấm gửi).
 *      B · 💻 Nhờ máy tính trạm: ghi đợt gửi lên Firebase → máy tính đang mở IDECO SUITE tự gửi qua Zalo Web, báo tiến độ về điện thoại.
 *      Tự chọn: ≤ 3 khách → A; nhiều hơn → B (đổi được ở thanh trên tab Poster).
 *  - HUYỀN LIVE: yêu cầu về poster / báo giá Zalo được chuyển cho Huyền Poster (HuyenPosterHost.voiceAsk).
 * ====================================================================== */
(function () {
  'use strict';
  if (window.HuyenPosterHost) return;
  const SITE = location.origin + '/baogia-poster/';
  const RELAY = 'https://thauam1-8ad89-default-rtdb.firebaseio.com/TAOANH_CONTROL/mktZaloRelay';
  const LS_MODE = 'hkpi_poster_zalo_mode_v1', LS_CFG = 'hkpi_poster_cfg_v1', LS_JOBS = 'hkpi_poster_relay_jobs_v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fold = s => String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const zmode = () => { const m = lsGet(LS_MODE, 'auto'); return /^(auto|phone|pc)$/.test(m) ? m : 'auto'; };

  /* ---------------- tab + khung trang ---------------- */
  const nav = $('header.top .tabs');
  const tab = document.createElement('button'); tab.className = 'tab'; tab.dataset.view = 'poster'; tab.setAttribute('role', 'tab'); tab.textContent = '🖼 Poster';
  const qt = nav && nav.querySelector('[data-view="quote"]'); if (nav) nav.insertBefore(tab, qt ? qt.nextSibling : null);
  const view = document.createElement('section'); view.id = 'view-poster'; view.className = 'view';
  view.innerHTML = '<div class="pst-bar"><b>🖼 Huyền Poster</b><label>Gửi Zalo <select id="pstMode" title="Tự chọn: ≤3 khách gửi trên điện thoại (bạn bấm Gửi), nhiều hơn nhờ máy tính trạm tự gửi"><option value="auto">Tự chọn</option><option value="phone">📤 Điện thoại</option><option value="pc">💻 Máy tính trạm</option></select></label><button id="pstLive" class="ghost" title="HUYỀN LIVE — nói chuyện với Huyền">🎙 LIVE</button><button id="pstChat" class="ghost" title="Mở khung chat Huyền Poster">💬</button><button id="pstReload" class="ghost" title="Tải lại trang">⟳</button></div><div class="pst-st" id="pstSt">Đang mở trang Báo giá & Poster…</div>';
  const chatView = $('#view-chat'); (chatView && chatView.parentNode || document.body).insertBefore(view, chatView ? chatView.nextSibling : null);
  const css = document.createElement('style');
  css.textContent = '#view-poster{min-height:0}.pst-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;background:#fff;border-bottom:1px solid #e5e7eb;font-size:13px}.pst-bar label{display:flex;gap:4px;align-items:center;flex:1;min-width:0}.pst-bar b{white-space:nowrap}.pst-bar button{padding:5px 8px}.pst-bar select{flex:1;min-width:0;padding:5px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px}.pst-st{padding:4px 10px;font-size:12px;color:#475569}' +
    '.poster-site{position:fixed;left:0;right:0;bottom:0;top:var(--pst-top,120px);width:100%;height:calc(100% - var(--pst-top,120px));border:0;background:#fff;z-index:5;transform:translateX(-200vw)}body.show-poster .poster-site{transform:none}' +
    '.pzs{position:fixed;inset:0;z-index:2147482000;background:rgba(15,23,42,.55);display:flex;align-items:flex-end;justify-content:center}.pzs>div{background:#fff;width:100%;max-width:560px;max-height:88vh;border-radius:18px 18px 0 0;display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom)}' +
    '.pzs header{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #e5e7eb}.pzs header b{flex:1}.pzs .ls{overflow:auto;padding:6px 10px}.pzs .it{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:9px 4px;border-bottom:1px dashed #e5e7eb}.pzs .it .nm{flex:1 1 100%;font-weight:600}.pzs .it.done .nm{color:#15803d}.pzs .it .nm small{font-weight:400;color:#64748b}' +
    '.pzs button{border:0;border-radius:10px;padding:8px 11px;font-weight:700;font-size:13px;background:#e6edf7;color:#17233d}.pzs button.p{background:#0068ff;color:#fff}.pzs button.pc{background:#163b65;color:#fff}.pzs .ft{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e5e7eb}.pzs .ft button{flex:1}.pzs .cap{font-size:12px;color:#475569;padding:6px 12px;white-space:pre-wrap;max-height:70px;overflow:auto}';
  document.head.appendChild(css);
  const sel = $('#pstMode'); sel.value = zmode(); sel.onchange = () => lsSet(LS_MODE, sel.value);
  const st = t => { const e = $('#pstSt'); if (e) e.textContent = t; if (document.body.classList.contains('show-poster')) requestAnimationFrame(place); };
  let frame = null, ready = null, SRC = null;
  const srcs = async () => SRC || (SRC = await Promise.all(['mkt-mobile-shim.js', 'poster_agent.js'].map(f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('Thiếu file ' + f + ' trên GitHub'); return r.text(); }))));
  function place() { const b = view.getBoundingClientRect(); document.documentElement.style.setProperty('--pst-top', Math.round((document.body.classList.contains('show-poster') ? b.top + $('.pst-bar').offsetHeight + $('#pstSt').offsetHeight : 120)) + 'px'); }
  function site() {
    if (frame && frame.isConnected) return frame;
    frame = document.createElement('iframe'); frame.className = 'poster-site'; frame.title = 'Báo giá & Poster IDECO';
    frame.setAttribute('allow', 'clipboard-read; clipboard-write; microphone');
    document.body.appendChild(frame); ready = null; frame.src = SITE; return frame;
  }
  async function win() {
    const f = site();
    if (!ready) ready = (async () => {
      await new Promise(r => { const ok = () => { try { return f.contentWindow.location.href !== 'about:blank' && f.contentDocument.readyState === 'complete'; } catch (_) { return false; } }; if (ok()) r(); else { f.addEventListener('load', r, { once: true }); setTimeout(r, 30000); } });
      let w; try { w = f.contentWindow; void w.document.body; } catch (e) { throw new Error('Không mở được trang Báo giá & Poster trong ứng dụng (ứng dụng phải đặt trên duocphamideco.github.io).'); }
      const [shim, agent] = await srcs();
      if (!w.__HUYEN_MKT_MOBILE_SHIM) w.eval(shim);
      if (!w.__IDECO_MKT_AGENT) w.eval(agent);
      return w;
    })().catch(e => { ready = null; st('⚠️ ' + e.message); throw e; });
    const w = await ready;
    if (!w.__IDECO_MKT_AGENT) { const [shim, agent] = await srcs(); if (!w.__HUYEN_MKT_MOBILE_SHIM) w.eval(shim); w.eval(agent); }
    st('Sẵn sàng · ra lệnh ở khung Huyền Poster hoặc bấm 🎙 LIVE để nói.');
    mobileSkin(w);
    return w;
  }
  function mobileSkin(w) { // khung chat Huyền Poster gọn cho màn hình điện thoại
    try { const a = w.__IDECO_MKT_AGENT, r = a && a.header && a.header().getRootNode(); if (!r || r.getElementById('hkpiSkin')) return;
      const s = w.document.createElement('style'); s.id = 'hkpiSkin';
      s.textContent = '@media (max-width:560px){.hd .tt{min-width:0;flex:1}.hd .tt small{display:none}.hd .tt b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px}.hd{gap:4px;padding:8px}.hd button{width:30px;height:30px;font-size:14px}.hd .av{width:30px;height:30px}}';
      r.appendChild(s); } catch (_) {}
  }
  let lastAgent = null;
  async function agent() { const w = await win(); for (let i = 0; i < 60 && !w.__IDECO_MKT_AGENT; i++) await sleep(250); if (!w.__IDECO_MKT_AGENT) throw new Error('Huyền Poster chưa khởi động được trên trang.'); const a = w.__IDECO_MKT_AGENT; lastAgent = a; await autoLogin(a); return a; }
  /* 1.0.25 — đã đăng nhập ứng dụng Huyền KPI thì TỰ đăng nhập Huyền Poster (cùng mật khẩu công ty), ghi nhớ 7 ngày → lệnh poster chạy luôn. */
  async function autoLogin(a) {
    try {
      if (!a.state().locked) return;
      const r = a.header && a.header().getRootNode(); if (!r || !r.getElementById) return;
      const inp = r.getElementById('lgPass'), go = r.getElementById('lgGo'), rem = r.getElementById('lgRem');
      if (!inp || !go) return;
      const tries = [];
      try { const c = JSON.parse(lsGet(LS_CFG, '{}')) || {}; if (c.login) tries.push(c.login); } catch (_) {}
      try { if (window.HDA && HDA.settings && HDA.settings.appPassword) tries.push(HDA.settings.appPassword); } catch (_) {}
      tries.push('congtyideco@2026');
      for (const pw of tries.filter((v, i, x) => v && x.indexOf(v) === i)) {
        inp.value = pw; if (rem) rem.checked = true; go.click();
        for (let i = 0; i < 25 && a.state().locked; i++) await sleep(200);
        if (!a.state().locked) { st('✅ Đã tự đăng nhập Huyền Poster.'); return; }
      }
      st('🔐 Huyền Poster cần mật khẩu riêng — anh nhập 1 lần ở khung Huyền Poster (tab 🖼 Poster), lần sau tự vào.');
    } catch (_) {}
  }
  function show(on) { document.body.classList.toggle('show-poster', on); if (on) { site(); requestAnimationFrame(place); win().then(w => { try { w.__IDECO_MKT_AGENT && w.__IDECO_MKT_AGENT.open(); } catch (_) {} }, () => {}); } }
  document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('.tab'); if (t) show(t.dataset.view === 'poster'); }, true);
  tab.addEventListener('click', () => { // 1.0.25: tab thêm sau app.js nên tự bật/tắt các khung
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === 'view-poster'));
    document.body.classList.remove('show-screen');
  });
  window.addEventListener('resize', () => { if (document.body.classList.contains('show-poster')) place(); });
  $('#pstLive').onclick = () => { if (window.HDA && HDA.liveOpen) HDA.liveOpen(); };
  $('#pstChat').onclick = () => agent().then(a => a.open(), e => st('⚠️ ' + e.message));
  $('#pstReload').onclick = () => { if (frame) frame.remove(); frame = null; ready = null; SRC = null; show(true); };

  /* ---------------- A · 📤 Bảng gửi Zalo trên điện thoại ---------------- */
  function dataUrlToFile(u, name) { const m = /^data:([^;]+);base64,(.+)$/.exec(u || ''); if (!m) return null; const b = atob(m[2]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new File([a], name, { type: m[1] }); }
  async function copy(t) { try { await navigator.clipboard.writeText(t || ''); return true; } catch (_) { return false; } }
  const zaloLink = p => 'https://zalo.me/' + String(p || '').replace(/\D/g, '');
  function phoneSheet(targets, label, onPc) {
    const box = document.createElement('div'); box.className = 'pzs';
    box.innerHTML = '<div><header><b>📤 Gửi Zalo trên điện thoại · ' + targets.length + ' khách</b><button data-x>✕</button></header><div class="cap">' + esc(label) + '\nBấm 📤 → chọn Zalo → chọn đúng khách → Gửi. Lời nhắn đã chép sẵn: nếu Zalo không tự điền, giữ ô chat → Dán.</div><div class="ls"></div>' +
      '<div class="ft">' + (onPc ? '<button class="pc" data-pc>💻 Nhờ máy tính gửi hết</button>' : '') + '<button data-x>Xong</button></div></div>';
    const ls = box.querySelector('.ls');
    targets.forEach((t, i) => {
      const it = document.createElement('div'); it.className = 'it';
      it.innerHTML = '<div class="nm">' + (i + 1) + '. ' + esc(t.name) + ' <small>' + esc(t.phone || 'chưa có SĐT') + '</small></div><button class="p" data-s>📤 Gửi Zalo</button><button data-o>💬 Mở chat</button><button data-d>✓ Đã gửi</button>';
      it.querySelector('[data-s]').onclick = async () => {
        await copy(t.caption);
        const f = dataUrlToFile(t.dataUrl, (t.fileName || 'BaoGia_IDECO.jpg').replace(/\.png$/i, '.jpg'));
        if (f && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text: t.caption || '' }); it.classList.add('done'); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        if (f) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
        if (t.phone) window.open(zaloLink(t.phone), '_blank');
      };
      it.querySelector('[data-o]').onclick = () => { copy(t.caption); if (t.phone) window.open(zaloLink(t.phone), '_blank'); };
      it.querySelector('[data-d]').onclick = () => it.classList.toggle('done');
      ls.appendChild(it);
    });
    box.querySelectorAll('[data-x]').forEach(b => b.onclick = () => box.remove());
    const pc = box.querySelector('[data-pc]'); if (pc) pc.onclick = () => { const rest = targets.filter((t, i) => !ls.children[i].classList.contains('done')); box.remove(); onPc(rest); };
    document.body.appendChild(box);
  }

  /* ---------------- B · 💻 Nhờ máy tính trạm (Firebase → extension IDECO SUITE) ---------------- */
  const jobsLocal = () => { try { return JSON.parse(lsGet(LS_JOBS, '[]')) || []; } catch (_) { return []; } };
  const saveJobs = a => lsSet(LS_JOBS, JSON.stringify(a.slice(-30)));
  async function relay(targets, label) {
    if (!targets.length) return null;
    const imgs = [], idx = {};
    targets.forEach(t => { const u = String(t.dataUrl || ''); if (u && idx[u] == null) { idx[u] = imgs.length; imgs.push(u); } });
    if (imgs.length > 12) throw new Error('Quá nhiều ảnh khác nhau để gửi qua máy tính (' + imgs.length + '). Huyền sẽ dùng 1 ảnh báo giá chung — anh thử lại lệnh.');
    const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const who = (window.HDA && HDA.settings && HDA.settings.user && HDA.settings.user.name) || 'Huyền KPI Mobile';
    const body = { meta: { status: 'new', createdAt: Date.now(), from: who, total: targets.length, label: String(label || '').slice(0, 200) },
      job: { label: String(label || 'Poster Zalo').slice(0, 200), from: who, images: imgs, targets: targets.map(t => ({ name: t.name, phone: t.phone, contact: t.contact || '', caption: t.caption || '', img: idx[String(t.dataUrl || '')] })) } };
    const r = await fetch(RELAY + '/' + id + '.json', { method: 'PUT', body: JSON.stringify(body) });
    if (!r.ok) throw new Error('Không ghi được lệnh lên Firebase (HTTP ' + r.status + ').');
    const a = jobsLocal(); a.push({ id, label, total: targets.length, at: Date.now() }); saveJobs(a);
    watch(id, targets.length);
    return id;
  }
  function toast(t) { let e = document.getElementById('pstToast'); if (!e) { e = document.createElement('div'); e.id = 'pstToast'; e.style.cssText = 'position:fixed;left:12px;right:12px;bottom:84px;z-index:2147482500;background:#163b65;color:#fff;padding:10px 12px;border-radius:12px;font:600 13px system-ui;box-shadow:0 6px 20px rgba(0,0,0,.25);transition:opacity .3s'; document.body.appendChild(e); } e.textContent = t; e.style.opacity = '1'; clearTimeout(toast.t); toast.t = setTimeout(() => { e.style.opacity = '0'; }, 6000); }
  async function tell(text) { try { const a = await agent(); a.note('huyen', text); } catch (_) {} toast(text); }
  async function watch(id, n) {
    const t0 = Date.now(); let last = '', warned = false;
    while (Date.now() - t0 < 6 * 3600e3) {
      await sleep(15000);
      let m = null; try { m = await (await fetch(RELAY + '/' + id + '/meta.json', { cache: 'no-store' })).json(); } catch (_) {}
      if (!m) continue;
      const c = m.counts || {}, key = m.status + '|' + (m.jobStatus || '') + '|' + JSON.stringify(c);
      if (m.status === 'new' && !warned && Date.now() - t0 > 90000) { warned = true; tell('💻 Máy tính trạm chưa nhận lệnh gửi Zalo (' + n + ' khách). Kiểm tra máy tính đang mở Chrome có IDECO SUITE và Zalo Web.'); }
      if (key === last) continue; last = key;
      if (m.status === 'queued' && (!m.jobStatus || m.jobStatus === 'pending')) tell('💻 Máy tính đã nhận đợt gửi Zalo ' + n + ' khách — đang gửi qua Zalo Web.');
      else if (m.status === 'queued' && /done|partial|needs_review|failed|cancelled/.test(m.jobStatus || '')) { tell('💻 Máy tính gửi xong: ✅ ' + (c.ok || 0) + ' khách' + (c.failed ? ' · ❌ ' + c.failed + ' lỗi' : '') + (c.uncertain ? ' · ⚠️ ' + c.uncertain + ' cần kiểm tra' : '') + '.'); return; }
      else if (m.status === 'error' || m.status === 'expired') { tell('⚠️ Máy tính không gửi được: ' + (m.error || m.status)); return; }
    }
  }

  /* ---------------- cầu nối cho Huyền Poster trong khung trang (mkt-mobile-shim.js gọi) ---------------- */
  function kieKey() { try { const r = (HDA.settings.ai.routes || []).find(x => /kie\.ai/.test(x.url || '') && x.key); return r ? r.key : ''; } catch (_) { return ''; } }
  const host = window.HuyenPosterHost = {
    cfg(save) {
      let c = {}; try { c = JSON.parse(lsGet(LS_CFG, '{}')) || {}; } catch (_) {}
      if (save) { c = { key: String(save.key || '').trim(), pass: String(save.pass || '').trim() }; lsSet(LS_CFG, JSON.stringify(c)); }
      return { base: 'https://api.kie.ai/codex/v1/responses', model: 'gpt-6-2-sol', key: c.key || kieKey(), pass: c.pass || '' };
    },
    genericQuote: n => n > 10, // nhiều khách → 1 ảnh báo giá chung (lời nhắn vẫn ghi tên từng khách)
    async queue(action, p) {
      if (action === 'list') return jobsLocal().slice().reverse().map(j => ({ id: j.id, label: '💻 ' + j.label, sendAt: j.at, status: 'đã chuyển máy tính', counts: {}, results: [] }));
      if (/^camp/.test(String(action))) throw new Error('Chiến dịch Excel gửi theo lượt chạy trên máy tính (extension). Trên điện thoại: chọn khách trong danh sách Excel rồi nói "gửi poster đã chọn cho danh sách Excel chiến dịch" — Huyền gửi qua bảng 📤 hoặc nhờ máy tính.');
      if (action !== 'create') throw new Error('Trên điện thoại chưa hỗ trợ thao tác này.');
      const targets = (p.targets || []).filter(t => !t.err && t.dataUrl);
      if (!targets.length) throw new Error('Không có khách nào đủ SĐT và ảnh để gửi.');
      const m = zmode(), usePc = m === 'pc' || (m === 'auto' && targets.length > 3);
      if (usePc) { await relay(targets, p.label); return { id: p.id, createdAt: Date.now(), status: 'pending', total: targets.length, relay: true }; }
      phoneSheet(targets, p.label || 'Báo giá IDECO', rest => relay(rest, p.label).then(() => tell('💻 Đã chuyển ' + rest.length + ' khách còn lại cho máy tính trạm gửi.'), e => tell('⚠️ ' + e.message)));
      return { id: p.id, createdAt: Date.now(), status: 'pending', total: targets.length, phone: true };
    },
    async zaloOne(p) {
      const t = { name: p.name || p.expectedName || 'Khách hàng', phone: p.phone, caption: p.caption || '', dataUrl: p.dataUrl, fileName: p.fileName };
      if (zmode() === 'pc') { await relay([t], 'Gửi 1 khách'); return { sent: false, uncertain: true, reason: 'Đã chuyển cho máy tính trạm gửi qua Zalo Web — kết quả báo lại sau.' }; }
      phoneSheet([t], 'Gửi Zalo cho ' + t.name, rest => relay(rest, 'Gửi 1 khách'));
      return { sent: false, uncertain: true, reason: 'Đã mở bảng 📤 Gửi Zalo trên điện thoại — anh bấm gửi.' };
    },
    agent,
    open: () => { const b = document.querySelector('.tab[data-view="poster"]'); if (b) b.click(); },
    /* HUYỀN LIVE → Huyền Poster */
    async voiceAsk(q) {
      let ag; try { ag = await agent(); } catch (e) { return { error: e.message }; }
      const s0 = ag.state();
      if (s0.locked) { host.open(); return { error: 'Huyền Poster đang khoá. Anh mở tab 🖼 Poster, nhập mật khẩu Huyền Poster một lần rồi nói lại.' }; }
      const n0 = ag.logCount(), p = ag.pending();
      if (p) { const v = matchAnswer(q, p.options); if (v == null) return { ask: p.q, options: p.options.map(o => o.label) }; ag.answer(v); return waitResult(ag, n0, p.q); }
      if (s0.running) return { error: 'Huyền Poster đang làm dở việc trước. Anh chờ xong rồi nói tiếp nhé.' };
      ag.run(q); return waitResult(ag, n0, null);
    },
    /* 1.0.25 — lệnh gõ trong tab Chat: chạy TỰ ĐỘNG tới xong, báo tiến độ dần vào chat. */
    /* 1.0.26 — đã tích poster trong Danh mục + "gửi … khách/nhà thuốc/Zalo/SĐT" → Huyền Poster làm báo giá & gửi nhanh */
    sendChosenRequest(q) {
      const f = fold(q);
      if (!/\bgui\b|\bgoi\b/.test(f) || !/khach|\bkh\b|nha thuoc|quay thuoc|phong kham|cong ty|zalo|(?:0|84)\d{8,10}/.test(f) || /(tao|lam|ve|thiet ke) (moi )?(poster|anh|hinh)/.test(f)) return false;
      try { const a = frame && frame.contentWindow && frame.contentWindow.__IDECO_MKT_AGENT; return !!(a && a.selectionCount && a.selectionCount() > 0); } catch (_) { return false; }
    },
    isChatPosterRequest(q) {
      if (host.busy()) return true;
      if (host.sendChosenRequest(q)) return true;
      const f = fold(q);
      if (/kpi|doanh so|doanh thu|chua dat hang|cong no|danh gia|nhac (kh|khach)|cham kpi/.test(f) && !/poster/.test(f)) return false;
      return /poster|packshot|ke toa|duyet (va )?dang|dang poster|anh tu do|tao anh (thuoc|san pham)/.test(f);
    },
    async chatAsk(q, onProgress, signal) {
      let ag; try { ag = await agent(); } catch (e) { return { error: e.message }; }
      const s0 = ag.state();
      if (s0.locked) { host.open(); return { error: 'Huyền Poster chưa đăng nhập được tự động. Anh mở tab 🖼 Poster, nhập mật khẩu Huyền Poster 1 lần (tích Ghi nhớ) rồi gửi lại lệnh.' }; }
      const n0 = ag.logCount(), p = ag.pending();
      if (p) { const v = matchAnswer(q, p.options); if (v == null) return { ask: p.q, options: p.options.map(o => o.label), thumbs: p.thumbs || [], kind: p.kind || '' }; ag.answer(v); return waitResult(ag, n0, p.q, onProgress, signal); }
      if (s0.running) return { error: 'Huyền Poster đang làm dở việc trước. Anh chờ xong (xem tab 🖼 Poster) rồi gửi tiếp nhé.' };
      ag.run(q); return waitResult(ag, n0, null, onProgress, signal);
    },
    /* 1.0.26 — tiến độ đang làm (để HUYỀN LIVE nói "anh chờ Huyền xíu, Huyền đang …") */
    progressText() { try { const a = lastAgent; if (!a || !a.state().running) return ''; const t = String(a.logText(Math.max(0, a.logCount() - 1)) || '').trim().split('\n').pop(); return t.slice(-140); } catch (_) { return ''; } },
    busy() { try { const a = frame && frame.contentWindow && frame.contentWindow.__IDECO_MKT_AGENT; return !!(a && (a.pending() || a.state().running)); } catch (_) { return false; } },
    isPosterRequest(q) { if (host.sendChosenRequest(q)) return true; const f = fold(q); const posterWords = /poster|ke toa|packshot|nhom thuoc|khong phai thuoc|khach (hang )?moi|(da|dang) chon|duyet (va )?dang|dang poster|anh tu do|bao gia/.test(f); if (!posterWords && /kpi|doanh so|doanh thu|chua dat hang|cong no|danh gia|hoat dong ban hang|nhan vien|cham soc khach/.test(f)) return false; return document.body.classList.contains('show-poster') || /poster|ke toa|packshot|nhom thuoc|khong phai thuoc|khach (hang )?moi|(da|dang) chon|duyet (va )?dang|dang poster|anh tu do/.test(f); }
  };
  const YES = /^(co|vang|da|u|uh|ok|oke|dong y|duoc|chac chan|xac nhan|gui|gui di|gui ngay|gui luon|duyet|dang|dang luon|lam|lam tiep|tiep|tiep tuc|chon|chot)\b|dong y|xac nhan|gui ngay|gui luon|duyet( va)? dang|dang luon/;
  const NO = /\b(huy|khong|thoi|dung|bo qua|stop|chua|de sau|khoan)\b/;
  function matchAnswer(q, opts) {
    const f = fold(q); let best = null, bs = 0;
    opts.forEach(o => { const lf = fold(o.label).replace(/[^a-z0-9 ]+/g, ' ').trim(); if (!lf) return; if (f.includes(lf)) { if (lf.length * 10 > bs) { best = o; bs = lf.length * 10; } return; } const lt = lf.split(' ').filter(t => t.length >= 3), hit = lt.filter(t => f.includes(t)).length; if (lt.length && hit / lt.length >= 0.6 && hit > bs) { best = o; bs = hit; } });
    if (best) return best.value;
    const noOpt = opts.find(o => /huy|bo qua|dung|khong|thoi/.test(fold(o.label)));
    if (NO.test(f) && noOpt) return noOpt.value;
    if (YES.test(f)) { const p = opts.find(o => o.primary) || opts.find(o => o !== noOpt); return p ? p.value : null; }
    const num = f.match(/\b(?:so|thu|lua chon|muc)?\s*(\d)\b/); if (num && opts[+num[1] - 1]) return opts[+num[1] - 1].value;
    return null;
  }
  const tail = (t, n) => { t = String(t || ''); return t.length > n ? '…' + t.slice(-n) : t; };
  async function waitResult(ag, n0, prevQ, onProgress, signal) {
    const t0 = Date.now(); await sleep(500); let shown = '';
    while (Date.now() - t0 < 25 * 60e3) {
      if (signal && signal.aborted) return { text: tail(ag.logText(n0), 1500) + '\n(Đã dừng theo dõi trong Chat — Huyền Poster vẫn chạy tiếp ở tab 🖼 Poster.)' };
      if (onProgress) { const cur = tail(ag.logText(n0), 1200); if (cur && cur !== shown) { shown = cur; try { onProgress(cur); } catch (_) {} } }
      const p = ag.pending();
      if (p && p.q !== prevQ) { const before = ag.logText(n0).replace(p.q, '').trim(); return { ask: (before ? 'Tiến độ: ' + tail(before, 900) + '\n\n' : '') + p.q, options: p.options.map(o => o.label), thumbs: p.thumbs || [], kind: p.kind || '' }; }
      if (!p && !ag.state().running) return { text: ag.logText(n0) || 'Huyền Poster đã làm xong.' };
      await sleep(600);
    }
    return { text: tail(ag.logText(n0), 3000) + '\n(Việc vẫn đang chạy — xem tiếp ở tab 🖼 Poster.)' };
  }
  window.__HUYEN_MKT_GENERIC_QUOTE_HOST = host.genericQuote;
})();
