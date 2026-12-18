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

/* IDECO AI GATE v1.1.0 — KHÓA QUYỀN DÙNG AI THEO MẬT KHẨU (dùng chung mọi extension / web app IDECO)
 *
 * Cách hoạt động:
 *  - API Key AI (KIE, Google Gemini) KHÔNG còn nằm dạng chữ trong extension. Key được MÃ HÓA AES-256-GCM
 *    bằng "mật khẩu AI" và để trên Firebase (ideco_ai_gate). Không có mật khẩu đúng → không giải mã được key.
 *  - Mọi lệnh gọi AI (fetch / WebSocket tới api.kie.ai, generativelanguage.googleapis.com …) đi qua cổng này:
 *      · chưa nhập / sai mật khẩu → chặn, hiện ô nhập mật khẩu;
 *      · đúng mật khẩu → tự gắn API Key thật (lấy từ bản mã hóa) vào lệnh gọi.
 *  - Quản trị (mật khẩu riêng) đổi mật khẩu AI trong Cài đặt → bản mã hóa cũ bị thay, mọi máy đang dùng
 *    mật khẩu cũ bị khóa AI trong ≤ 60 giây.
 *  - 1.2.0: khóa VĨNH VIỄN API Key — key đã khóa bị từ chối mãi; chỉ mở lại bằng key MỚI + mật khẩu AI MỚI.
 *  - 1.1.0: lịch cho phép dùng AI theo ngày/giờ trong tuần (giờ VN) + ngày nghỉ; đổi key/lịch không cần đổi mật khẩu.
 *  - Bản extension CŨ (chưa có cổng này) chỉ bị vô hiệu khi API Key cũ bị XÓA trên kie.ai / Google
 *    và key mới chỉ được nhập vào cổng này (xem HUONG_DAN_KHOA_AI.txt).
 * Không phụ thuộc thư viện ngoài. Chạy được trong: service worker, trang extension, content script, trang web/PWA.
 */
(function (root) {
  'use strict';
  if (!root || root.IDECO_AI_GATE) return;

  var VERSION = '1.2.0';
  var GATE_URL = 'https://minhtriet-bb978-default-rtdb.firebaseio.com/ideco_ai_gate.json';
  // Mật khẩu quản trị mặc định (chỉ lưu mã băm PBKDF2). Sau khi đã lưu cổng lần đầu, quản trị được xác minh
  // bằng cách giải mã "phong bì quản trị" trên Firebase, nên có thể đổi mật khẩu quản trị trong bảng Cài đặt.
  var ADMIN_DEFAULT = { salt: 'ideco-ai-gate-admin-v1', iter: 210000, hash: '70bc802d25a4a9071ea693254099b593b295d61ed6ea2776bb9de92009a86aaa' };
  var PW_KEY = 'ideco_ai_gate_pw';
  var SESSION_KEY = 'ideco_ai_gate_cache';
  var TTL = 60 * 1000;            // kiểm tra lại cổng mỗi 60 giây khi có lệnh gọi AI
  var GRACE = 15 * 60 * 1000;     // mất mạng tạm thời: giữ quyền đã xác minh tối đa 15 phút
  var ITER = 210000;

  var RULES = [
    { re: /^https:\/\/(api\.kie\.ai|kieai\.redpandaai\.co)(\/|$)/i, fam: 'kie' },
    { re: /^(https|wss):\/\/generativelanguage\.googleapis\.com(\/|$)/i, fam: 'google' },
    { re: /^https:\/\/(api\.deepseek\.com|[^\/]*dashscope[^\/]*|api\.b\.ai|api\.openai\.com|api\.anthropic\.com|openrouter\.ai|api\.x\.ai|api\.moonshot\.[a-z]+)(\/|$)/i, fam: 'other' }
  ];
  function famOf(url) { url = String(url || ''); for (var i = 0; i < RULES.length; i++) if (RULES[i].re.test(url)) return RULES[i].fam; return null; }

  var hasDoc = typeof document !== 'undefined' && !!document.documentElement;
  var hasRuntime = false;
  try { hasRuntime = !!(root.chrome && chrome.runtime && chrome.runtime.id && chrome.storage); } catch (_) {}
  var isExtPage = hasRuntime && hasDoc && /^chrome-extension:$/.test(root.location && location.protocol);
  // mode: 'sw' (service worker) | 'page' (trang extension) | 'cs' (content script cô lập) | 'web' (thế giới MAIN / web / PWA)
  var MODE = hasRuntime ? (!hasDoc ? 'sw' : (isExtPage ? 'page' : 'cs')) : 'web';
  var hasExtStorage = MODE === 'sw' || MODE === 'page';
  var isTop = true; try { isTop = !hasDoc || root.top === root; } catch (_) { isTop = false; }
  /* ---------------- tiện ích mã hóa ---------------- */
  var te = new TextEncoder(), td = new TextDecoder();
  function b64(bytes) { var s = ''; bytes = new Uint8Array(bytes); for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function unb64(s) { var b = atob(String(s || '')), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function rnd(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  async function pbkdf2Bits(pw, saltBytes, iter) {
    var k = await crypto.subtle.importKey('raw', te.encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
    return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: iter, hash: 'SHA-256' }, k, 256);
  }
  async function aesKey(pw, saltBytes, iter) {
    var bits = await pbkdf2Bits(pw, saltBytes, iter);
    return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async function seal(pw, obj) {
    var salt = rnd(16), iv = rnd(12);
    var key = await aesKey(pw, salt, ITER);
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, te.encode(JSON.stringify(obj)));
    return { alg: 'PBKDF2-SHA256/AES-256-GCM', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  }
  async function open(pw, env) {
    if (!env || !env.ct) throw new Error('empty');
    var key = await aesKey(pw, unb64(env.salt), env.iter || ITER);
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct));
    return JSON.parse(td.decode(pt));
  }
  async function isDefaultAdmin(pw) {
    return hex(await pbkdf2Bits(pw, te.encode(ADMIN_DEFAULT.salt), ADMIN_DEFAULT.iter)) === ADMIN_DEFAULT.hash;
  }

  /* ---------------- lưu mật khẩu AI trên máy ---------------- */
  // sw/page: chrome.storage.local · cs: hỏi service worker (content script có thể bị chặn đọc storage)
  // web/MAIN: hỏi content script cô lập qua sự kiện DOM (nếu có), nếu không dùng localStorage.
  function storeOp(op, pw) {
    if (hasExtStorage) {
      try {
        if (op === 'get') return chrome.storage.local.get(PW_KEY).then(function (o) { return o[PW_KEY] || null; }).catch(function () { return null; });
        if (op === 'set') { var o = {}; o[PW_KEY] = pw; return chrome.storage.local.set(o).catch(function () {}); }
        return chrome.storage.local.remove(PW_KEY).catch(function () {});
      } catch (_) { return Promise.resolve(null); }
    }
    if (MODE === 'cs') {
      return new Promise(function (res) {
        var t = setTimeout(function () { res(null); }, 3000);
        try { chrome.runtime.sendMessage({ __idecoAiGate: op, pw: pw }, function (r) { clearTimeout(t); void chrome.runtime.lastError; res(r && r.pw || null); }); }
        catch (_) { clearTimeout(t); res(null); }
      });
    }
    return Promise.resolve(null);
  }
  function lsGet(k) { try { return root.localStorage ? localStorage.getItem(k) : null; } catch (_) { return null; } }
  function lsSet(k, v) { try { if (root.localStorage) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } } catch (_) {} }
  function csPresent() { try { return hasDoc && document.documentElement.hasAttribute('data-ideco-ai-gate-cs'); } catch (_) { return false; } }
  function evt(name, detail) { try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (_) {} }
  function askBridge() {
    return new Promise(function (res) {
      var done = false;
      var h = function (e) { if (done) return; done = true; document.removeEventListener('ideco-ai-gate:pw', h); res(typeof e.detail === 'string' && e.detail ? e.detail : null); };
      document.addEventListener('ideco-ai-gate:pw', h);
      evt('ideco-ai-gate:req');
      setTimeout(function () { if (!done) { done = true; document.removeEventListener('ideco-ai-gate:pw', h); res(undefined); } }, 1500);
    });
  }
  async function getPw() {
    if (MODE !== 'web') return storeOp('get');
    if (csPresent()) { var v = await askBridge(); if (v !== undefined) return v; }
    return lsGet(PW_KEY);
  }
  async function setPw(pw) {
    if (MODE !== 'web') await storeOp('set', pw);
    else { lsSet(PW_KEY, pw); if (csPresent()) evt('ideco-ai-gate:set', pw); }
    invalidate();
  }
  async function clearPwIf(expected) { var cur = await getPw(); if (cur === expected) await clearPw(); }
  async function clearPw() {
    resetState();
    if (MODE !== 'web') await storeOp('remove');
    else { lsSet(PW_KEY, null); if (csPresent()) evt('ideco-ai-gate:set', ''); }
  }
  // Service worker trả lời content script.
  if (MODE === 'sw') {
    try {
      chrome.runtime.onMessage.addListener(function (m, sender, reply) {
        if (!m || !m.__idecoAiGate || !sender || sender.id !== chrome.runtime.id) return;
        storeOp(m.__idecoAiGate === 'set' ? 'set' : m.__idecoAiGate === 'remove' ? 'remove' : 'get', m.pw)
          .then(function () { return storeOp('get'); }).then(function (pw) { reply({ pw: pw }); });
        return true;
      });
    } catch (_) {}
  }
  // Content script cô lập làm cầu nối cho thế giới MAIN của trang.
  if (MODE === 'cs') {
    try { document.documentElement.setAttribute('data-ideco-ai-gate-cs', '1'); } catch (_) {}
    document.addEventListener('ideco-ai-gate:req', function () { storeOp('get').then(function (p) { evt('ideco-ai-gate:pw', p || ''); }); });
    document.addEventListener('ideco-ai-gate:set', function (e) { var v = e && typeof e.detail === 'string' ? e.detail : ''; storeOp(v ? 'set' : 'remove', v); });
  }
  if (MODE === 'web' && hasDoc) {
    document.addEventListener('ideco-ai-gate:changed', function () { invalidate(); });
  }
  try {
    if (hasExtStorage && chrome.storage.onChanged) chrome.storage.onChanged.addListener(function (ch, area) {
      if (area === 'local' && ch[PW_KEY]) { if (!ch[PW_KEY].newValue) resetState(); else invalidate(); }
    });
  } catch (_) {}

  /* ---------------- trạng thái cổng ---------------- */
  // status: 'open' (quản trị chưa bật cổng) | 'ok' | 'need_pw' | 'bad_pw' | 'locked' (quản trị tạm khóa) | 'offline'
  var st = { status: 'unknown', checkedAt: 0, okAt: 0, rev: null, keys: null, msg: '' };
  var inflight = null, revoked = false;
  var origFetch = (typeof root.fetch === 'function') ? root.fetch.bind(root) : null;
  function invalidate() { st.checkedAt = 0; }
  function resetState() { st = { status: 'unknown', checkedAt: 0, okAt: 0, rev: null, keys: null, msg: '' }; }

  async function fetchGate() {
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var to = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : 0;
    try {
      var r = await origFetch(GATE_URL + '?t=' + Date.now(), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { if (to) clearTimeout(to); }
  }
  async function sessGet() { try { if (hasExtStorage && chrome.storage.session) { var o = await chrome.storage.session.get(SESSION_KEY); return o[SESSION_KEY] || null; } } catch (_) {} return null; }
  async function sessSet(v) { try { if (hasExtStorage && chrome.storage.session) { var o = {}; o[SESSION_KEY] = v; await chrome.storage.session.set(o); } } catch (_) {} }

  async function evaluate() {
    var gate;
    try { gate = await fetchGate(); }
    catch (e) {
      if (st.status === 'ok' && Date.now() - st.okAt < GRACE) { st.checkedAt = Date.now(); return st; }
      if (st.status === 'open') { st.checkedAt = Date.now(); return st; }
      st = { status: 'offline', checkedAt: Date.now(), okAt: 0, rev: null, keys: null, msg: 'Không kiểm tra được quyền AI (mất mạng hoặc Firebase lỗi). Thử lại sau.' };
      return st;
    }
    var now = Date.now();
    if (!gate || !gate.staff) {
      // Máy đã từng thấy cổng khóa mà nay cổng biến mất (bị xóa trên Firebase) → KHÓA, không thả cho key cũ chạy.
      var seen = await seenGet();
      if (seen && seen.on) { st = { status: 'locked', checkedAt: now, okAt: 0, rev: null, keys: null, msg: 'Không tìm thấy cấu hình khóa AI trên Firebase. AI tạm khóa — báo quản trị.' }; return st; }
      st = { status: 'open', checkedAt: now, okAt: now, rev: null, keys: null, msg: '' }; return st;
    }
    var revoked = Array.isArray(gate.revoked) ? gate.revoked : [];
    var seenNow = await seenGet();
    if (!seenNow || !seenNow.on || (seenNow.revoked || []).length !== revoked.length) await seenSet({ on: true, revoked: revoked });
    if (gate.keyLocked) { st = { status: 'key_locked', checkedAt: now, okAt: 0, rev: gate.rev, keys: null, msg: 'API Key đã bị quản trị KHÓA VĨNH VIỄN. AI chỉ chạy lại khi quản trị nhập API Key mới cùng mật khẩu AI mới.' }; return st; }
    if (gate.locked) { st = { status: 'locked', checkedAt: now, okAt: 0, rev: gate.rev, keys: null, msg: 'Quản trị đang TẠM KHÓA toàn bộ tính năng AI.' }; return st; }
    if (st.status === 'ok' && st.rev === gate.rev && st.keys) { st.checkedAt = now; st.okAt = now; return st; }
    var cached = await sessGet();
    var pw = await getPw();
    if (!pw) { st = { status: revoked ? 'bad_pw' : 'need_pw', checkedAt: now, okAt: 0, rev: gate.rev, keys: null, msg: revoked ? 'Mật khẩu AI cũ đã bị quản trị vô hiệu hóa. Vui lòng nhập mật khẩu AI mới.' : 'Cần nhập mật khẩu AI để dùng tính năng AI.' }; return st; }
    if (cached && cached.rev === gate.rev && cached.pwTag === await pwTag(pw, gate.rev) && cached.keys) {
      st = { status: 'ok', checkedAt: now, okAt: now, rev: gate.rev, keys: cached.keys, sched: cleanSched(cached.sched), msg: '' }; return st;
    }
    try {
      var payload = await open(pw, gate.staff);
      if (!payload || payload.rev !== gate.rev) throw new Error('rev');
      var keys = { kie: cleanList(payload.kie), google: cleanList(payload.google) }, sched = cleanSched(payload.sched);
      if (revoked.length) {
        var keepKey = async function (list) { var out = []; for (var ki = 0; ki < list.length; ki++) if (revoked.indexOf(await keyHash(list[ki])) < 0) out.push(list[ki]); return out; };
        keys.kie = await keepKey(keys.kie); keys.google = await keepKey(keys.google);
        if (!keys.kie.length && !keys.google.length) { st = { status: 'key_locked', checkedAt: now, okAt: 0, rev: gate.rev, keys: null, msg: 'API Key đã bị khóa vĩnh viễn.' }; return st; }
      }
      revoked = false;
      st = { status: 'ok', checkedAt: now, okAt: now, rev: gate.rev, keys: keys, sched: sched, msg: '' };
      await sessSet({ rev: gate.rev, pwTag: await pwTag(pw, gate.rev), keys: keys, sched: sched });
      return st;
    } catch (e) {
      revoked = true;
      await clearPwIf(pw);
      st = { status: 'bad_pw', checkedAt: now, okAt: 0, rev: gate.rev, keys: null, msg: 'Mật khẩu AI đã được quản trị thay đổi (hoặc không đúng). Vui lòng nhập mật khẩu AI mới.' };
      return st;
    }
  }
  async function pwTag(pw, rev) { var h = await crypto.subtle.digest('SHA-256', te.encode('tag|' + rev + '|' + pw)); return hex(h).slice(0, 24); }
  async function keyHash(k) { return hex(await crypto.subtle.digest('SHA-256', te.encode('ideco-key|' + String(k).trim()))); }
  var SEEN_KEY = 'ideco_ai_gate_seen';
  async function seenGet() {
    try { if (hasExtStorage) { var o = await chrome.storage.local.get(SEEN_KEY); return o[SEEN_KEY] || null; } } catch (_) {}
    try { return JSON.parse(lsGet(SEEN_KEY) || 'null'); } catch (_) { return null; }
  }
  async function seenSet(v) {
    try { if (hasExtStorage) { var o = {}; o[SEEN_KEY] = v; await chrome.storage.local.set(o); return; } } catch (_) {}
    if (MODE === 'web') lsSet(SEEN_KEY, JSON.stringify(v));
  }
  function cleanList(a) { return (Array.isArray(a) ? a : String(a || '').split(/[\s,;]+/)).map(function (s) { return String(s || '').trim(); }).filter(function (s) { return s.length >= 12; }); }

  /* ---------------- lịch cho phép dùng AI (giờ Việt Nam, UTC+7) ---------------- */
  var DAY_NAMES = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  function toMin(t) { var m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(t || '').trim()); if (!m) return null; var h = +m[1], mi = +(m[2] || 0); if (h > 24 || mi > 59 || (h === 24 && mi)) return null; return h * 60 + mi; }
  function parseRanges(str) {
    var out = [], bad = [];
    String(str || '').split(/[,;\n]+/).forEach(function (part) {
      part = part.trim(); if (!part) return;
      var m = part.split(/\s*[-–—]\s*|\s+đến\s+/);
      var a = m.length === 2 ? toMin(m[0]) : null, b = m.length === 2 ? toMin(m[1]) : null;
      if (a == null || b == null || a === b) bad.push(part); else out.push([a, b]);
    });
    return { ranges: out, bad: bad };
  }
  function fmtMin(x) { return (x / 60 | 0).toString().padStart(2, '0') + ':' + (x % 60).toString().padStart(2, '0'); }
  function vnNow(t) { var d = new Date((t || Date.now()) + 7 * 3600 * 1000); return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.getUTCDate().toString().padStart(2, '0') + '/' + (d.getUTCMonth() + 1).toString().padStart(2, '0') + '/' + d.getUTCFullYear() }; }
  function cleanSched(x) {
    x = x || {};
    var days = [];
    for (var i = 0; i < 7; i++) days.push(String((x.days || [])[i] || '').trim());
    var off = (Array.isArray(x.off) ? x.off : String(x.off || '').split(/[\s,;]+/)).map(function (d) {
      var m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(String(d).trim()); return m ? m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + '/' + m[3] : null;
    }).filter(Boolean);
    return { on: !!x.on, days: days, off: off };
  }
  function inRange(r, min) { return r[0] < r[1] ? (min >= r[0] && min < r[1]) : (min >= r[0] || min < r[1]); }
  // Trả về null nếu ĐƯỢC dùng AI lúc này; ngược lại trả về câu thông báo.
  function schedBlock(sc, t) {
    if (!sc || !sc.on) return null;
    var n = vnNow(t);
    if (sc.off && sc.off.indexOf(n.date) >= 0) return 'Hôm nay (' + n.date + ') là ngày quản trị KHÓA AI.';
    var today = parseRanges(sc.days[n.day]).ranges;
    var yest = parseRanges(sc.days[(n.day + 6) % 7]).ranges.filter(function (r) { return r[0] > r[1]; }); // ca qua đêm từ hôm trước
    if (today.some(function (r) { return inRange(r, n.min) && !(r[0] > r[1] && n.min < r[1]); }) || yest.some(function (r) { return n.min < r[1]; })) return null;
    return 'Ngoài giờ cho phép dùng AI. ' + DAY_NAMES[n.day] + ': ' + (today.length ? today.map(function (r) { return fmtMin(r[0]) + '–' + fmtMin(r[1]); }).join(', ') : 'không dùng AI cả ngày') + ' (giờ Việt Nam).';
  }
  function schedToday(sc) {
    if (!sc || !sc.on) return 'không giới hạn giờ';
    var n = vnNow(); if (sc.off.indexOf(n.date) >= 0) return 'hôm nay khóa AI';
    var r = parseRanges(sc.days[n.day]).ranges;
    return DAY_NAMES[n.day] + ' ' + (r.length ? r.map(function (x) { return fmtMin(x[0]) + '–' + fmtMin(x[1]); }).join(', ') : 'khóa cả ngày');
  }

  function ensure(force) {
    var ttl = (st.status === 'ok' || st.status === 'open' || st.status === 'locked') ? TTL : (st.status === 'offline' ? 10000 : 0);
    if (!force && st.checkedAt && Date.now() - st.checkedAt < ttl) return Promise.resolve(st);
    if (!inflight) inflight = evaluate().catch(function (e) { st.msg = String(e && e.message || e); return st; }).then(function (r) { inflight = null; emit(); return r; });
    return inflight;
  }

  /* ---------------- gắn key thật vào lệnh gọi ---------------- */
  function hashStr(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function pick(list, old) { if (!list || !list.length) return null; if (old && list.indexOf(old) >= 0) return old; return list[hashStr(old) % list.length]; }
  function fixUrl(url, fam, keys) {
    if (fam !== 'google' || !keys.google.length) return url;
    try {
      var u = new URL(url);
      if (u.searchParams.has('access_token')) return url;
      if (u.searchParams.has('key')) { u.searchParams.set('key', pick(keys.google, u.searchParams.get('key'))); return u.toString(); }
    } catch (_) {}
    return url;
  }
  function fixHeaders(h, fam, keys, url) {
    if (fam === 'kie' && keys.kie.length) {
      var a = h.get('Authorization') || ''; var old = a.replace(/^Bearer\s+/i, '').trim();
      h.set('Authorization', 'Bearer ' + pick(keys.kie, old));
    } else if (fam === 'google' && keys.google.length) {
      var g = h.get('x-goog-api-key');
      var hasKeyParam = /[?&]key=/.test(url) || /[?&]access_token=/.test(url);
      if (g) h.set('x-goog-api-key', pick(keys.google, g));
      else if (!hasKeyParam && !h.get('Authorization')) h.set('x-goog-api-key', keys.google[0]);
    }
    return h;
  }
  function blockedResponse(s) {
    var msg = (s.status === 'schedule' ? '⏰ ' : '🔒 AI đã bị khóa: ') + (s.msg || 'chưa có quyền dùng AI.') + ' (IDECO AI GATE)';
    var body = JSON.stringify({ code: 403, msg: msg, message: msg, error: { code: 403, message: msg, type: 'ideco_ai_gate' } });
    return new Response(body, { status: 403, statusText: 'AI locked', headers: { 'Content-Type': 'application/json', 'X-Ideco-Ai-Gate': s.status } });
  }

  if (origFetch) {
    var gatedFetch = async function (input, init) {
      var url = (typeof input === 'string') ? input : (input && typeof input.url === 'string') ? input.url : String(input);
      var fam = famOf(url);
      if (!fam) return origFetch(input, init);
      var s = await ensure();
      if (s.status === 'open') return origFetch(input, init);
      if (s.status !== 'ok') { notifyBlocked(s); return blockedResponse(s); }
      var sb = schedBlock(s.sched);
      if (sb) { var bs = { status: 'schedule', msg: sb }; notifyBlocked(bs); return blockedResponse(bs); }
      var newUrl = fixUrl(url, fam, s.keys);
      if (typeof input === 'string' || (typeof URL !== 'undefined' && input instanceof URL)) {
        var i = Object.assign({}, init || {});
        i.headers = fixHeaders(new Headers(i.headers || {}), fam, s.keys, newUrl);
        return origFetch(newUrl, i);
      }
      var req = new Request(input, init);
      var h = fixHeaders(new Headers(req.headers), fam, s.keys, newUrl);
      if (newUrl === req.url) return origFetch(new Request(req, { headers: h }));
      var hasBody = !/^(GET|HEAD)$/i.test(req.method);
      return origFetch(newUrl, { method: req.method, headers: h, body: hasBody ? await req.clone().arrayBuffer() : undefined, signal: req.signal, credentials: req.credentials, cache: req.cache, redirect: req.redirect, referrer: req.referrer, mode: req.mode });
    };
    try { gatedFetch.__idecoAiGate = true; root.fetch = gatedFetch; } catch (_) {}
  }

  // WebSocket (Gemini Live): khởi tạo đồng bộ nên dùng trạng thái đã kiểm tra gần nhất (được nạp sẵn ngay khi tải trang).
  if (typeof root.WebSocket === 'function') {
    var OrigWS = root.WebSocket;
    var GatedWS = function (url, protocols) {
      var u = String(url), fam = famOf(u);
      if (fam && st.status !== 'open') {
        var wsb = st.status === 'ok' ? schedBlock(st.sched) : null;
        if (st.status === 'ok' && st.keys && !wsb) u = fixUrl(u, fam, st.keys);
        else if (st.status !== 'unknown') { notifyBlocked(wsb ? { status: 'schedule', msg: wsb } : st); try { var x = new URL(u); if (x.searchParams.has('key')) x.searchParams.set('key', 'IDECO_AI_LOCKED'); if (x.searchParams.has('access_token')) x.searchParams.set('access_token', 'IDECO_AI_LOCKED'); u = x.toString(); } catch (_) {} }
        ensure();
      }
      return protocols === undefined ? new OrigWS(u) : new OrigWS(u, protocols);
    };
    GatedWS.prototype = OrigWS.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) { try { Object.defineProperty(GatedWS, k, { value: OrigWS[k] }); } catch (_) {} });
    try { root.WebSocket = GatedWS; } catch (_) {}
  }

  /* ---------------- báo khi bị chặn ---------------- */
  var lastNotify = 0, listeners = [];
  function emit() { listeners.forEach(function (fn) { try { fn(publicState()); } catch (_) {} }); }
  function publicState() { var sb = st.status === 'ok' ? schedBlock(st.sched) : null; return { status: sb ? 'schedule' : st.status, rev: st.rev, message: sb || st.msg, schedule: st.sched || null, today: schedToday(st.sched), checkedAt: st.checkedAt, version: VERSION }; }
  function notifyBlocked(s) {
    var now = Date.now();
    if (now - lastNotify < 8000) return; lastNotify = now;
    var isSched = s.status === 'schedule';
    if (hasDoc && document.visibilityState !== 'hidden' && (isTop || (root.innerWidth >= 280 && root.innerHeight >= 220))) { openPanel('staff', s.msg, isSched); return; }
    if (!hasDoc) {
      try {
        if (now - (root.__idecoGateNotifAt || 0) < 10 * 60 * 1000) return; root.__idecoGateNotifAt = now;
        if (chrome.notifications) chrome.notifications.create('ideco-ai-gate', { type: 'basic', iconUrl: chrome.runtime.getURL(guessIcon()), title: isSched ? '⏰ Ngoài giờ dùng AI' : '🔒 AI đã bị khóa', message: (s.msg || '') + (isSched ? '' : ' Mở extension → 🔐 Quyền AI để nhập mật khẩu mới.') });
      } catch (_) {}
    }
  }
  function guessIcon() { try { var m = chrome.runtime.getManifest(); var ic = m.icons || {}; return ic['128'] || ic['48'] || Object.values(ic)[0] || ''; } catch (_) { return ''; } }

  /* ---------------- quản trị ---------------- */
  async function verifyAdmin(adminPw, gate) {
    if (gate && gate.admin) { try { return await open(adminPw, gate.admin); } catch (_) { return null; } }
    return (await isDefaultAdmin(adminPw)) ? { kie: [], google: [] } : null;
  }
  async function adminLoad(adminPw) {
    var gate;
    try { gate = await fetchGate(); } catch (_) { throw new Error('Không kết nối được Firebase — kiểm tra mạng rồi thử lại.'); }
    var p = await verifyAdmin(adminPw, gate);
    if (!p) throw new Error('Sai mật khẩu quản trị.');
    return { kie: cleanList(p.kie), google: cleanList(p.google), sched: cleanSched(p.sched), hasStaffPw: !!p.staffPw, keyLocked: !!(gate && gate.keyLocked), revokedCount: (gate && gate.revoked || []).length, locked: !!(gate && gate.locked), configured: !!(gate && gate.staff), updatedAt: gate && gate.updatedAt || 0, rev: gate && gate.rev || null };
  }
  async function adminSave(o) {
    var gate = await fetchGate().catch(function () { throw new Error('Không đọc được Firebase — CHƯA lưu.'); });
    var prev = await verifyAdmin(o.adminPw, gate);
    if (!prev) throw new Error('Sai mật khẩu quản trị — CHƯA lưu.');
    var staffPw = String(o.staffPw || '') || String(prev.staffPw || '');
    if (!staffPw) throw new Error('Lần đầu bật cổng: cần đặt mật khẩu AI cho nhân viên.');
    if (staffPw.length < 6) throw new Error('Mật khẩu AI mới phải từ 6 ký tự.');
    if (staffPw === o.adminPw) throw new Error('Mật khẩu AI cho nhân viên phải KHÁC mật khẩu quản trị.');
    var kie = cleanList(o.kie != null ? o.kie : prev.kie), google = cleanList(o.google != null ? o.google : prev.google);
    if (!kie.length && !google.length) throw new Error('Cần ít nhất 1 API Key (KIE hoặc Google) để mã hóa vào cổng.');
    // API Key MỚI chỉ được mã hóa bằng mật khẩu AI MỚI → máy giữ mật khẩu cũ không bao giờ nhận được key mới.
    var oldKeys = cleanList(prev.kie).concat(cleanList(prev.google));
    var addedKeys = kie.concat(google).filter(function (k) { return oldKeys.indexOf(k) < 0; });
    var wasConfigured = !!(gate && gate.staff);
    var revokedList = (gate && Array.isArray(gate.revoked)) ? gate.revoked.slice() : [];
    var allKeys = kie.concat(google);
    for (var rk = 0; rk < allKeys.length; rk++) {
      if (revokedList.indexOf(await keyHash(allKeys[rk])) >= 0) throw new Error('API Key "' + allKeys[rk].slice(0, 6) + '…' + allKeys[rk].slice(-4) + '" đã bị KHÓA VĨNH VIỄN — không dùng lại được. Hãy tạo key MỚI trên kie.ai / Google rồi dán vào. — CHƯA lưu.');
    }
    if (gate && gate.keyLocked) {
      if (!addedKeys.length) throw new Error('Key đang bị khóa vĩnh viễn: phải dán API Key MỚI. — CHƯA lưu.');
      if (!o.staffPw) throw new Error('Mở lại AI sau khi khóa key: bắt buộc đặt MẬT KHẨU AI MỚI cùng lúc với API Key mới. — CHƯA lưu.');
      if (prev.staffPw && String(o.staffPw) === String(prev.staffPw)) throw new Error('Mật khẩu AI mới phải KHÁC mật khẩu AI cũ. — CHƯA lưu.');
    }
    if (wasConfigured && addedKeys.length) {
      if (!o.staffPw) throw new Error('Bạn vừa thêm API Key MỚI → bắt buộc đặt MẬT KHẨU AI MỚI (mục 3). Key mới chỉ chạy với mật khẩu mới; máy dùng mật khẩu cũ sẽ không nhận được key mới. — CHƯA lưu.');
      if (prev.staffPw && String(o.staffPw) === String(prev.staffPw)) throw new Error('Mật khẩu AI mới phải KHÁC mật khẩu AI cũ khi đổi API Key — CHƯA lưu.');
    }
    var newAdmin = String(o.newAdminPw || '') || o.adminPw;
    if (newAdmin.length < 8) throw new Error('Mật khẩu quản trị mới phải từ 8 ký tự.');
    var rev = 'r' + Date.now().toString(36) + '-' + hex(rnd(4));
    var sched = cleanSched(o.sched != null ? o.sched : prev.sched);
    for (var di = 0; di < 7; di++) { var pr = parseRanges(sched.days[di]); if (pr.bad.length) throw new Error(DAY_NAMES[di] + ': giờ không hợp lệ "' + pr.bad[0] + '" — ghi dạng 07:30-11:30, 13:00-17:00.'); }
    if (sched.on && !sched.days.some(function (d) { return parseRanges(d).ranges.length; })) throw new Error('Lịch đang bật nhưng không có ngày nào được dùng AI — điền giờ cho ít nhất 1 ngày.');
    var payload = { rev: rev, kie: kie, google: google, sched: sched };
    var rec = { v: 3, rev: rev, updatedAt: Date.now(), by: String(o.by || '').slice(0, 60), locked: !!o.locked, keyLocked: false, revoked: revokedList,
      staff: await seal(staffPw, payload), admin: await seal(newAdmin, Object.assign({ staffPw: staffPw }, payload)) };
    var r = await origFetch(GATE_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) });
    if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ') — CHƯA lưu.');
    var back = await fetchGate();
    if (!back || back.rev !== rev) throw new Error('Firebase chưa xác nhận bản mới — kiểm tra lại.');
    await setPw(staffPw); invalidate(); await ensure(true);
    return { rev: rev, kie: kie.length, google: google.length, pwChanged: !!o.staffPw, newKeys: addedKeys.length, sched: sched };
  }
  // Khóa VĨNH VIỄN toàn bộ API Key đang lưu trong cổng: mọi máy (bản mới) dừng AI ngay, key này không bao giờ nhập lại được.
  async function adminRevokeKeys(adminPw) {
    var gate;
    try { gate = await fetchGate(); } catch (_) { throw new Error('Không kết nối được Firebase — CHƯA khóa.'); }
    if (!gate || !gate.staff) throw new Error('Chưa bật cổng AI — chưa có key nào để khóa.');
    var prev = await verifyAdmin(adminPw, gate);
    if (!prev) throw new Error('Sai mật khẩu quản trị — CHƯA khóa.');
    var revokedList = Array.isArray(gate.revoked) ? gate.revoked.slice() : [];
    var cur = cleanList(prev.kie).concat(cleanList(prev.google));
    for (var i = 0; i < cur.length; i++) { var h = await keyHash(cur[i]); if (revokedList.indexOf(h) < 0) revokedList.push(h); }
    var rec = Object.assign({}, gate, { keyLocked: true, revoked: revokedList, rev: 'r' + Date.now().toString(36) + '-' + hex(rnd(4)), updatedAt: Date.now() });
    var r = await origFetch(GATE_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) });
    if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ') — CHƯA khóa.');
    var back = await fetchGate();
    if (!back || !back.keyLocked) throw new Error('Firebase chưa xác nhận lệnh khóa — kiểm tra lại.');
    invalidate(); await ensure(true);
    return { revokedNow: cur.length, revokedTotal: revokedList.length };
  }
  async function adminSetLocked(adminPw, locked) {
    var gate = await fetchGate();
    if (!gate || !gate.staff) throw new Error('Chưa bật cổng AI — hãy lưu mật khẩu AI trước.');
    if (!(await verifyAdmin(adminPw, gate))) throw new Error('Sai mật khẩu quản trị.');
    var r = await origFetch(GATE_URL.replace(/\.json$/, '/locked.json'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(!!locked) });
    if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ').');
    invalidate(); return ensure(true);
  }
  async function unlock(pw) {
    pw = String(pw || '');
    var gate;
    try { gate = await fetchGate(); } catch (_) { throw new Error('Không kết nối được Firebase để kiểm tra mật khẩu — kiểm tra mạng rồi thử lại.'); }
    if (!gate || !gate.staff) { await setPw(pw); return ensure(true); }
    try { var p = await open(pw, gate.staff); if (!p || p.rev !== gate.rev) throw 0; }
    catch (_) { throw new Error('Mật khẩu AI không đúng.'); }
    await setPw(pw); invalidate(); return ensure(true);
  }

  /* ---------------- giao diện (chỉ trong trang có DOM) ---------------- */
  var host = null;
  // Giữ bản gốc attachShadow (nạp trước các script đổi chữ hiển thị) để tên nhà cung cấp key trong bảng không bị đổi.
  var origAttachShadow = (hasDoc && root.Element && Element.prototype.attachShadow) || null;
  function openPanel(tab, note, isSched) {
    if (!hasDoc) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { openPanel(tab, note, isSched); }, { once: true }); return; }
    if (host && host.isConnected) { host.remove(); }
    host = document.createElement('div');
    host.setAttribute('data-ideco-ai-gate-panel', '');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
    var sh = origAttachShadow ? origAttachShadow.call(host, { mode: 'closed' }) : host.attachShadow({ mode: 'closed' });
    sh.innerHTML = '<style>' +
      ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
      '.bg{position:fixed;inset:0;background:rgba(15,10,10,.55);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.card{background:#fff;color:#1c1413;width:min(480px,100%);max-height:92vh;overflow:auto;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:18px}' +
      'h2{margin:0 0 4px;font-size:17px}.sub{margin:0 0 12px;color:#6f625f;font-size:12.5px;line-height:1.45}' +
      '.tabs{display:flex;gap:6px;margin-bottom:12px}.tabs button{flex:1;border:1px solid #e5d9d6;background:#faf6f5;border-radius:9px;padding:8px;font-size:13px;cursor:pointer;color:#1c1413}' +
      '.tabs button.on{background:#c4261b;color:#fff;border-color:#c4261b}' +
      'label{display:block;font-size:12px;font-weight:600;margin:10px 0 4px;color:#3a2d2a}' +
      'input,textarea{width:100%;border:1px solid #dcd0cd;border-radius:8px;padding:9px 10px;font-size:14px;color:#1c1413;background:#fff}textarea{min-height:64px;font-family:ui-monospace,Consolas,monospace;font-size:12px}' +
      '.row{display:flex;gap:8px;margin-top:14px}.row button{flex:1}' +
      'button.p{background:#c4261b;color:#fff;border:0;border-radius:9px;padding:10px;font-size:14px;font-weight:600;cursor:pointer}' +
      'button.g{background:#fff;color:#1c1413;border:1px solid #dcd0cd;border-radius:9px;padding:10px;font-size:14px;cursor:pointer}' +
      'button:disabled{opacity:.55;cursor:default}button.d{background:#fff;color:#9a1c12;border:1.5px solid #9a1c12;border-radius:9px;padding:10px;font-size:14px;font-weight:700;cursor:pointer}button.d.arm{background:#9a1c12;color:#fff}.warn{margin-top:8px;padding:8px 10px;border-radius:8px;background:#fdeceb;color:#9a1c12;font-size:12.5px;font-weight:600}' +
      '.msg{margin-top:10px;font-size:12.5px;line-height:1.45;padding:8px 10px;border-radius:8px;background:#f6f1f0}.msg.err{background:#fdeceb;color:#9a1c12}.msg.ok{background:#e9f7ee;color:#11652f}' +
      '.st{font-size:12px;color:#6f625f;margin-bottom:8px}.chk{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px}.chk input{width:auto}' +
      '.hide{display:none}h3{font-size:13.5px;margin:16px 0 2px;padding-top:10px;border-top:1px solid #efe6e4;color:#c4261b}h3 small,label small{font-weight:400;color:#8a7c78}' +
      '.dr{display:grid;grid-template-columns:72px 1fr;gap:8px;align-items:center;margin-top:6px}.dr span{font-size:13px}.dr input{padding:7px 9px;font-size:13px}' +
      '.pre{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}button.s{border:1px solid #dcd0cd;background:#faf6f5;border-radius:999px;padding:5px 10px;font-size:12px;cursor:pointer;color:#1c1413}' +
      '.hint{font-size:11.5px;color:#6f625f;margin:6px 0 0;line-height:1.4}' +
      '</style>' +
      '<div class="bg"><div class="card" role="dialog" aria-modal="true" aria-label="Quyền dùng AI">' +
      '<h2>🔐 Quyền dùng AI · IDECO</h2><p class="sub">Tính năng AI chỉ chạy khi nhập đúng mật khẩu AI hiện hành. Khi quản trị đổi mật khẩu, mọi máy dùng mật khẩu cũ bị khóa AI.</p>' +
      '<div class="st" id="st"></div>' +
      '<div class="tabs"><button id="tS">Nhân viên</button><button id="tA">Quản trị</button></div>' +
      '<div id="pS"><label for="sp">Mật khẩu AI</label><input id="sp" type="password" autocomplete="off" placeholder="Nhập mật khẩu AI do quản trị cấp">' +
      '<div class="row"><button class="p" id="bS">Mở khóa AI</button><button class="g" id="bX">Đóng</button></div></div>' +
      '<div id="pA" class="hide"><label for="ap">Mật khẩu quản trị</label><input id="ap" type="password" autocomplete="off" placeholder="Mật khẩu riêng của quản trị">' +
      '<div class="row"><button class="g" id="bL">Tải cấu hình hiện tại</button></div>' +
      '<div id="aF" class="hide">' +
      '<h3>1 · API Key</h3><p class="hint">Thêm/đổi key MỚI thì bắt buộc đặt mật khẩu AI MỚI ở mục 3 — key mới chỉ chạy với mật khẩu mới.</p>' +
      '<label for="kk">API Key KIE (mỗi dòng 1 key)</label><textarea id="kk" spellcheck="false" placeholder="Có thể để key đang dùng; khi muốn khóa bản cũ: xóa key cũ trên kie.ai rồi dán key mới vào đây"></textarea>' +
      '<label for="gk">API Key Google Gemini (tùy chọn, mỗi dòng 1 key)</label><textarea id="gk" spellcheck="false"></textarea>' +
      '<h3>2 · Lịch cho phép dùng AI <small>(giờ Việt Nam)</small></h3>' +
      '<label class="chk"><input type="checkbox" id="so"> Chỉ cho dùng AI theo lịch dưới đây</label>' +
      '<div class="pre"><button type="button" class="s" data-pre="hc">Hành chính T2–T6</button><button type="button" class="s" data-pre="t7">T2–T7 (T7 sáng)</button><button type="button" class="s" data-pre="all">Cả tuần 24/24</button></div>' +
      '<div id="days">' +
      '<div class="dr"><span>Thứ 2</span><input data-day="1" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Thứ 3</span><input data-day="2" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Thứ 4</span><input data-day="3" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Thứ 5</span><input data-day="4" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Thứ 6</span><input data-day="5" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Thứ 7</span><input data-day="6" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '<div class="dr"><span>Chủ nhật</span><input data-day="0" placeholder="trống = khóa cả ngày" autocomplete="off"></div>' +
      '</div>' +
      '<p class="hint">Ghi khung giờ cách nhau dấu phẩy, ví dụ <b>07:30-11:30, 13:00-17:00</b>. Ô trống = cả ngày không dùng được AI.</p>' +
      '<label for="off">Ngày khóa AI thêm (nghỉ lễ, Tết… dạng dd/mm/yyyy, cách nhau dấu phẩy)</label><input id="off" autocomplete="off" placeholder="01/01/2027, 16/02/2027">' +
      '<h3>3 · Mật khẩu</h3>' +
      '<label for="np">Mật khẩu AI cho nhân viên <small id="npHint">(bỏ trống = giữ nguyên)</small></label><input id="np" type="password" autocomplete="off" placeholder="Từ 6 ký tự, khác mật khẩu quản trị">' +
      '<label for="np2">Nhập lại mật khẩu AI mới</label><input id="np2" type="password" autocomplete="off">' +
      '<label for="na">Đổi mật khẩu quản trị (bỏ trống = giữ nguyên)</label><input id="na" type="password" autocomplete="off" placeholder="Từ 8 ký tự">' +
      '<label class="chk"><input type="checkbox" id="lk"> Tạm khóa toàn bộ AI ngay (mọi máy, kể cả có mật khẩu)</label>' +
      '<div class="row"><button class="p" id="bA">Lưu cấu hình AI</button></div>' +
      '<h3>4 · Khóa vĩnh viễn API Key</h3>' +
      '<p class="hint">Khóa NGAY mọi API Key đang lưu ở trên: tất cả máy dừng AI, key này không bao giờ nhập lại được. Muốn dùng AI lại: dán API Key MỚI + đặt MẬT KHẨU AI MỚI rồi bấm Lưu. Bản extension cũ chỉ dừng hẳn khi anh xóa key đó trên kie.ai / Google.</p>' +
      '<div class="row"><button class="d" id="bR">⛔ Khóa vĩnh viễn API Key hiện tại</button></div>' +
      '</div><div class="row"><button class="g" id="bX2">Đóng</button></div></div>' +
      '<div class="msg hide" id="m" role="status" aria-live="polite"></div>' +
      '</div></div>';
    document.body.appendChild(host);
    var $ = function (id) { return sh.getElementById(id); };
    function msg(t, kind) { var m = $('m'); m.textContent = t; m.className = 'msg' + (kind ? ' ' + kind : ''); }
    function tabTo(t) { $('pS').classList.toggle('hide', t !== 'staff'); $('pA').classList.toggle('hide', t !== 'admin'); $('tS').classList.toggle('on', t === 'staff'); $('tA').classList.toggle('on', t === 'admin'); }
    function showSt() {
      var map = { ok: '✅ AI đang mở khóa trên máy này', open: '⚪ Quản trị chưa bật cổng khóa AI', need_pw: '🔒 Chưa nhập mật khẩu AI', bad_pw: '🔒 Mật khẩu AI cũ đã bị vô hiệu', locked: '⛔ Quản trị đang tạm khóa toàn bộ AI', key_locked: '⛔ API Key đã bị KHÓA VĨNH VIỄN', offline: '⚠️ Không kiểm tra được (mất mạng)', unknown: '… đang kiểm tra' };
      var ps = publicState();
      map.schedule = '⏰ Đang ngoài giờ cho phép dùng AI';
      $('st').textContent = 'Trạng thái: ' + (map[ps.status] || ps.status) + (st.status === 'ok' ? ' · Lịch hôm nay: ' + ps.today : '') + (st.rev ? ' · phiên bản ' + st.rev : '');
    }
    function close() { if (host) host.remove(); host = null; }
    async function busy(btn, fn) { btn.disabled = true; try { await fn(); } catch (e) { msg(String(e && e.message || e), 'err'); } finally { btn.disabled = false; showSt(); } }
    $('tS').onclick = function () { tabTo('staff'); }; $('tA').onclick = function () { tabTo('admin'); };
    $('bX').onclick = close; $('bX2').onclick = close;
    sh.querySelector('.bg').addEventListener('click', function (e) { if (e.target === e.currentTarget) close(); });
    sh.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    $('bS').onclick = function () { busy($('bS'), async function () {
      var v = $('sp').value; if (!v) throw new Error('Nhập mật khẩu AI.');
      var s = await unlock(v); $('sp').value = '';
      if (s.status === 'ok' || s.status === 'open') { msg('Đã mở khóa AI trên máy này.', 'ok'); setTimeout(close, 900); } else msg(s.msg || 'Chưa mở được.', 'err');
    }); };
    $('sp').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('bS').click(); });
    $('bL').onclick = function () { busy($('bL'), async function () {
      var c = await adminLoad($('ap').value);
      $('kk').value = c.kie.join('\n'); $('gk').value = c.google.join('\n'); $('lk').checked = c.locked;
      fillSched(c.sched);
      var w = sh.getElementById('kw'); if (w) w.remove();
      if (c.keyLocked) { var d = document.createElement('div'); d.id = 'kw'; d.className = 'warn'; d.textContent = '⛔ API Key đang bị KHÓA VĨNH VIỄN (' + c.revokedCount + ' key). Dán API Key MỚI vào mục 1 và đặt MẬT KHẨU AI MỚI ở mục 3, rồi bấm Lưu để mở lại AI.'; $('kk').parentNode.insertBefore(d, $('kk').previousSibling); $('kk').value = ''; $('gk').value = ''; }
      $('npHint').textContent = c.hasStaffPw ? '(bỏ trống = giữ nguyên mật khẩu đang dùng)' : (c.configured ? '(bản cổng cũ: cần nhập lại 1 lần)' : '(bắt buộc lần đầu)');
      $('aF').classList.remove('hide');
      msg(c.configured ? 'Đã tải cấu hình (cập nhật ' + new Date(c.updatedAt).toLocaleString('vi-VN') + '). Sửa key / lịch / mật khẩu rồi bấm Lưu.' : 'Cổng chưa bật. Dán API Key (có thể dùng key hiện tại), đặt lịch và mật khẩu AI cho nhân viên rồi bấm Lưu.', 'ok');
    }); };
    $('bA').onclick = function () { busy($('bA'), async function () {
      if ($('np').value !== $('np2').value) throw new Error('Hai lần nhập mật khẩu AI mới không khớp.');
      var r = await adminSave({ adminPw: $('ap').value, staffPw: $('np').value, kie: $('kk').value, google: $('gk').value, newAdminPw: $('na').value, locked: $('lk').checked, sched: readSched() });
      $('np').value = $('np2').value = $('na').value = '';
      msg('Đã lưu, áp dụng cho mọi máy trong ≤ 60 giây' + (r.pwChanged ? ' · mật khẩu AI cũ đã bị vô hiệu' : '') + (r.newKeys ? ' · key mới CHỈ chạy với mật khẩu mới' : '') + ' · ' + r.kie + ' key KIE, ' + r.google + ' key Google · lịch: ' + (r.sched.on ? 'BẬT' : 'tắt (dùng 24/24)') + '.', 'ok');
    }); };
    function dayInputs() { return Array.prototype.slice.call(sh.querySelectorAll('[data-day]')); }
    function fillSched(sc) { sc = cleanSched(sc); $('so').checked = sc.on; dayInputs().forEach(function (el) { el.value = sc.days[+el.getAttribute('data-day')] || ''; }); $('off').value = sc.off.join(', '); }
    function readSched() { var days = ['', '', '', '', '', '', '']; dayInputs().forEach(function (el) { days[+el.getAttribute('data-day')] = el.value.trim(); }); return { on: $('so').checked, days: days, off: $('off').value }; }
    sh.querySelectorAll('[data-pre]').forEach(function (b) { b.onclick = function () {
      var k = b.getAttribute('data-pre'), hc = '07:30-11:30, 13:00-17:00';
      var d = k === 'all' ? ['00:00-24:00', '00:00-24:00', '00:00-24:00', '00:00-24:00', '00:00-24:00', '00:00-24:00', '00:00-24:00'] : ['', hc, hc, hc, hc, hc, k === 't7' ? '07:30-11:30' : ''];
      fillSched({ on: true, days: d, off: $('off').value });
    }; });
    var armT = 0;
    $('bR').onclick = function () {
      var b = $('bR');
      if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Bấm LẦN NỮA để xác nhận khóa vĩnh viễn'; clearTimeout(armT); armT = setTimeout(function () { b.classList.remove('arm'); b.textContent = '⛔ Khóa vĩnh viễn API Key hiện tại'; }, 5000); return; }
      clearTimeout(armT); b.classList.remove('arm'); b.textContent = '⛔ Khóa vĩnh viễn API Key hiện tại';
      busy(b, async function () {
        var r = await adminRevokeKeys($('ap').value);
        $('kk').value = ''; $('gk').value = '';
        msg('Đã KHÓA VĨNH VIỄN ' + r.revokedNow + ' API Key. Mọi máy (bản mới) dừng AI trong ≤ 60 giây. Để mở lại: dán API Key MỚI + đặt mật khẩu AI MỚI → Lưu. Nhớ xóa key cũ trên kie.ai để bản extension cũ cũng dừng.', 'ok');
      });
    };
    tabTo(tab === 'admin' ? 'admin' : 'staff');
    if (note) msg(note, 'err');
    if (isSched) { $('pS').querySelector('label').classList.add('hide'); $('sp').classList.add('hide'); $('bS').classList.add('hide'); }
    showSt(); ensure().then(showSt);
    setTimeout(function () { try { (tab === 'admin' ? $('ap') : $('sp')).focus(); } catch (_) {} }, 30);
  }
  function bindButtons() {
    if (!hasDoc) return;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-ideco-ai-gate]') : null;
      if (!t) return; e.preventDefault(); openPanel(t.getAttribute('data-ideco-ai-gate') === 'admin' ? 'admin' : 'staff');
    }, true);
  }
  bindButtons();

  root.IDECO_AI_GATE = {
    version: VERSION, GATE_URL: GATE_URL,
    status: function () { return ensure(); },
    state: publicState, check: function () { return ensure(true).then(publicState); },
    unlock: unlock, lock: clearPw, openPanel: openPanel,
    adminLoad: adminLoad, adminSave: adminSave, adminSetLocked: adminSetLocked, adminRevokeKeys: adminRevokeKeys,
    onChange: function (fn) { listeners.push(fn); },
    isAiUrl: function (u) { return !!famOf(u); },
    _origFetch: origFetch
  };
  // Nạp trạng thái sớm để WebSocket (Live) có sẵn kết quả.
  try { ensure(); } catch (_) {}
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
