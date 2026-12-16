/* HUYỀN-PHỤ TRÁCH MARKETING — tạo & đăng poster tự động trên
   https://duocphamideco.github.io/baogia-poster/
   Chạy ở MAIN world của trang Báo giá – Poster (content script của Extension, tự nạp cùng trang).
   Luồng: Tab TẠO POSTER → 📊 Danh Mục Thuốc (TRACUU_BAOGIA_V9) → tích chọn / khai báo % CK → NHẬP DỮ LIỆU ✓
          → từng SP: kê toa, mẫu bối cảnh (Packshot 3D…), khổ ảnh, TÌM ẢNH THUỐC → chọn ảnh → DÙNG ẢNH ĐÃ CHỌN
          → ✨ Tạo Prompt → 🎨 TẠO ẢNH → (duyệt) → ➕ THÊM VÀO BẢNG GIÁ → Quản trị: nhập tên thuốc → Upload.
   Không sửa code trang; chỉ bấm đúng các nút người dùng vẫn bấm và đọc trạng thái để biết bước đã xong. */
(function () {
  'use strict';
  var VER = '2.20.0';
  var prior = window.__IDECO_MKT_AGENT;
  if (prior && prior.ver === VER) return;
  if (prior) { try { prior.dispose(); } catch (_) {} }

  /* Cài đặt AI nâng cao (không bắt buộc) — lưu trong bộ nhớ Extension, nhận qua cầu nối bridge.js */
  var POSTER_DEFAULT_PASS = 'minhtriet@2026';
  var CFG = { base: 'https://api.kie.ai/codex/v1/responses', model: 'gpt-6-2-sol', key: '', pass: POSTER_DEFAULT_PASS };
  var cfgReady = false;
  function onCfgMsg(e) {
    if (e.source !== window || !e.data || e.data.type !== 'IDECO_MKT_CFG' || !e.data.cfg) return;
    var c = e.data.cfg;
    CFG = { base: 'https://api.kie.ai/codex/v1/responses', model: 'gpt-6-2-sol', key: c.key || '', pass: String(c.pass || '').trim() || POSTER_DEFAULT_PASS };
    cfgReady = true;
  }
  window.addEventListener('message', onCfgMsg);
  window.postMessage({ type: 'IDECO_MKT_GET_CFG' }, location.origin);

  var LS_MODE = 'ideco_mkt_agent_mode_v1', LS_POS = 'ideco_mkt_agent_pos_v1', LS_DB = 'ideco_mkt_sug_db_v1';
  var DB_DEFAULT = 'https://thauam1-8ad89-default-rtdb.firebaseio.com'; // cùng Firebase Realtime với TAOPOSTER
  var MAX_RUN = 6; // TAOPOSTER có 6 ô kết quả prompt/ảnh

  /* ===================== TIỆN ÍCH ===================== */
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var fold = function (s) {
    return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/đ/g, 'd')
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }

  var run = null; // { aborted, alerts:[], toasts:[] }
  var lastDeferredJob = null; // Queue remains reopenable on this tab until a new poster run replaces its product slots.
  function AbortErr() { var e = new Error('Đã dừng theo yêu cầu.'); e.abort = true; return e; }
  function checkAbort() { if (run && run.aborted) throw AbortErr(); }
  async function waitFor(fn, opt) {
    opt = opt || {};
    var timeout = opt.timeout || 30000, interval = opt.interval || 250, t0 = Date.now();
    for (;;) {
      checkAbort();
      var v; try { v = fn(); } catch (_) { v = false; }
      if (v) return v;
      if (Date.now() - t0 > timeout) throw new Error('Quá thời gian chờ: ' + (opt.what || 'trang phản hồi') + '.');
      if (opt.tick) { try { opt.tick(Date.now() - t0); } catch (_) {} }
      await sleep(interval);
    }
  }

  /* ===================== TRUY CẬP TRANG ===================== */
  var P = document;
  function frameEl() { return P.getElementById('posterFrame'); }
  function FW() { var f = frameEl(); return f && f.contentWindow; }
  /* IDECO KIE-ONLY v2.8: Sol chính, Argon dự phòng; không gửi AI qua nhà cung cấp khác. */
  var KIE_TERRA_ENDPOINT='https://api.kie.ai/codex/v1/responses';
  var KIE_ARGON_ENDPOINT='https://api.kie.ai/gemini-4-argon-openai/v1/chat/completions';
  function kieOnlyKey(){
    var k=String(CFG.key||'').trim();
    if(!k){try{k=String(FW()&&FW().eval('typeof KIE_API_KEY!=="undefined"?KIE_API_KEY:""')||'').trim();}catch(_){}}
    return k;
  }
  function kieOnlyText(data,kind){
    if(kind==='terra')return (data.output||[]).flatMap(function(p){return (p.content||[]).filter(function(x){return x.type==='output_text';}).map(function(x){return x.text||'';});}).join('')||data.output_text||'';
    var t=((((data.choices||[])[0]||{}).message||{}).content||'');
    return typeof t==='string'?t:(Array.isArray(t)?t.map(function(x){return x.text||'';}).join(''):'');
  }
  function kieOnlyMessages(msgs,which){
    return (msgs||[]).map(function(m){
      var content=Array.isArray(m.content)?m.content.map(function(x){
        if(x.type==='text'||x.type==='input_text')return which==='terra'?{type:'input_text',text:String(x.text||'')}:{type:'text',text:String(x.text||'')};
        if(x.type==='image_url'||x.type==='input_image'){
          var url=typeof x.image_url==='string'?x.image_url:(x.image_url&&x.image_url.url)||'';
          return which==='terra'?{type:'input_image',image_url:url}:{type:'image_url',image_url:{url:url}};
        }
        return null;
      }).filter(Boolean):String(m.content==null?'':m.content);
      if(which==='terra'&&!Array.isArray(content))content=[{type:'input_text',text:content}];
      return {role:m.role==='assistant'?'assistant':(m.role==='system'?'system':'user'),content:content};
    });
  }
  async function kieOnlyCompletion(messages,signal){
    var key=kieOnlyKey();if(!key)throw new Error('Chưa cấu hình KIE API key. Hãy nhập khóa KIE trong Cài đặt.');
    async function invoke(which){
      var terra=which==='terra';
      var body=terra?{model:'gpt-6-2-sol',stream:false,input:kieOnlyMessages(messages,'terra'),reasoning:{effort:'medium'}}:
        {model:'gemini-4-argon',stream:false,messages:kieOnlyMessages(messages,'argon')};
      var r=await fetch(terra?KIE_TERRA_ENDPOINT:KIE_ARGON_ENDPOINT,{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body),signal:signal
      });
      var d=await r.json().catch(function(){return {};});
      var c=Number(d.code);
      if(!r.ok||(d.code!=null&&c!==200)||(d.error&&typeof d.error==='object')){
        var e=new Error('KIE '+which+': '+(d.msg||d.message||(d.error&&d.error.message)||('HTTP '+r.status)));
        e.httpStatus=Number(d.code)||r.status;e.kieTemporary=[408,429,500,502,503,504,520,522,524].indexOf(e.httpStatus)>=0||/temporar|upstream|overload|rate limit|timeout|model.*not.*found/i.test(e.message);throw e;
      }
      var answer=String(kieOnlyText(d,which)||'').trim();
      if(!answer){var ee=new Error('KIE '+which+' không trả nội dung.');ee.kieTemporary=true;throw ee;}
      return answer;
    }
    try{return await invoke('terra');}
    catch(e){
      if(signal&&signal.aborted)throw e;
      if(e.httpStatus===401||e.httpStatus===403||e.httpStatus===402||e.httpStatus===400)throw e;
      if(e.kieTemporary===false)throw e;
      console.warn('[IDECO] HUYỀN OPUS 5.6 tạm lỗi, chuyển HUYỀN OPUS 5.6 · Nhanh (cùng Huyền):',e.message);
      return invoke('argon');
    }
  }

  function FD() { var f = frameEl(); try { return f && f.contentDocument; } catch (_) { return null; } }
  function fx(expr) { return FW().eval(expr); } // đọc trạng thái app TAOPOSTER (cùng origin, khung srcdoc)
  function $f(sel) { var d = FD(); return d && d.querySelector(sel); }
  function $p(sel) { return P.querySelector(sel); }
  function visible(el) { return !!(el && el.getClientRects().length); }

  function flash(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      var o = el.style.outline, oo = el.style.outlineOffset, bs = el.style.boxShadow;
      el.style.outline = '3px solid #f59e0b'; el.style.outlineOffset = '2px'; el.style.boxShadow = '0 0 0 6px rgba(245,158,11,.25)';
      setTimeout(function () { el.style.outline = o; el.style.outlineOffset = oo; el.style.boxShadow = bs; }, 900);
    } catch (_) {}
  }
  async function click(el, label) {
    checkAbort();
    if (!el) throw new Error('Không thấy nút ' + (label || '') + ' trên trang.');
    flash(el); await sleep(260);
    el.click();
    await sleep(180);
  }
  async function typeInto(el, value, label) {
    checkAbort();
    if (!el) throw new Error('Không thấy ô ' + (label || '') + ' trên trang.');
    flash(el);
    var W = el.ownerDocument.defaultView;
    el.focus();
    el.value = String(value);
    el.dispatchEvent(new W.Event('input', { bubbles: true }));
    el.dispatchEvent(new W.Event('change', { bubbles: true }));
    await sleep(200);
  }
  function frameToast() {
    var t = $f('#toast');
    return t && /\bshow\b/.test(t.className) ? { text: (t.textContent || '').trim(), err: /\berr\b/.test(t.className) } : null;
  }
  function lastErrToast(since) {
    var list = (run && run.toasts) || [];
    for (var i = list.length - 1; i >= 0; i--) if (list[i].err && list[i].at >= (since || 0)) return list[i].text;
    var t = frameToast(); return t && t.err ? t.text : '';
  }
  function lastAlert(since) {
    var list = (run && run.alerts) || [];
    for (var i = list.length - 1; i >= 0; i--) if (list[i].at >= (since || 0)) return list[i].text;
    return '';
  }

  /* Trong lúc chạy: chặn hộp thoại alert (làm treo luồng) → ghi vào nhật ký; theo dõi toast của TAOPOSTER. */
  function hookRun() {
    var hooks = [];
    [window, FW()].forEach(function (w) {
      if (!w) return;
      var orig = w.alert;
      w.alert = function (m) { if (run) run.alerts.push({ text: String(m == null ? '' : m), at: Date.now() }); say('⚠️ Trang báo: ' + esc(m), 'warn'); };
      hooks.push(function () { w.alert = orig; });
    });
    var t = $f('#toast');
    if (t && FW().MutationObserver) {
      var mo = new (FW().MutationObserver)(function () {
        var x = frameToast(); if (x && run) run.toasts.push({ text: x.text, err: x.err, at: Date.now() });
      });
      mo.observe(t, { attributes: true, childList: true, characterData: true, subtree: true });
      hooks.push(function () { mo.disconnect(); });
    }
    return function () { hooks.forEach(function (h) { try { h(); } catch (_) {} }); };
  }

  function LISTUI(k, title, cols) {
    return '<div class="sgst"><span class="dot" id="dot_' + k + '"></span><span id="txt_' + k + '">Đang kết nối…</span></div>' +
      '<div class="drop" id="drop_' + k + '">📤 Chọn file Excel / CSV ' + title + '<br><small style="font-weight:600;color:#be123c">Cột cần có: ' + cols + '</small></div>' +
      '<input type="file" id="file_' + k + '" accept=".xlsx,.xls,.csv" hidden><div id="prev_' + k + '"></div>' +
      '<div class="btns"><button id="save_' + k + '" disabled>☁️ Lưu Firebase (dùng chung)</button><button class="g" id="del_' + k + '">🗑 Xóa danh sách</button></div>';
  }
  /* ===================== GIAO DIỆN ===================== */
  var host = document.createElement('div');
  host.id = 'ideco-mkt-agent-host';
  /* ===== IDECO BRAND GUARD (1.3.2) — người dùng chỉ thấy "HUYỀN OPUS 5.6", không thấy tên model/nhà cung cấp.
     Đổi chữ hiển thị (không đổi mã kết nối API bên trong). Lớp theo dõi giao diện đổi luôn chữ sinh ra lúc chạy
     (câu trả lời AI, thông báo lỗi, tooltip, menu chọn). Không đụng ô nhập liệu của người dùng. ===== */
  var IDECO_BRAND_NAME = 'HUYỀN OPUS 5.6';
  var IDECO_BRAND_RULES = [
    [/\b(?:claude[\s-]*)?(?:opus|sonnet|haiku|fable|mythos)[\s-]*\d+(?:[.,-]\d+)?\b(?<!OPUS 5\.6)|\bclaude(?:[\s-]*[a-z]+)?(?:[\s-]*\d+(?:[.,-]\d+)*)?/gi, ' · Đỉnh cao'],
    [/\bgpt[\s-]*image(?:[\s-]*\d+(?:[.,-]\d+)*)?|\bgemini(?:[\s-]*\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash|pro))*[\s-]*image\b|\bnano[\s-]*banana(?:[\s-]*(?:pro|\d+(?:[.,-]\d+)*))*|\bseedream(?:[\s-]*v?\d+(?:[.,-]\d+)*)?|\bimagen(?:[\s-]*\d+(?:[.,-]\d+)*)?|\bflux(?:[\s.-]*(?:\d+(?:[.,-]\d+)*|kontext|pro|dev|schnell))*|\b(?:ideogram|recraft|midjourney)(?:[\s-]*v?\d+(?:[.,-]\d+)*)?|\bqwen[\s-]*image\b/gi, ' · Ảnh'],
    [/\bveo[\s-]*\d+(?:[.,-]\d+)*(?:[\s-]*(?:fast|quality))?|\bkling(?:[\s-]*v?\d+(?:[.,-]\d+)*)?|\bsora(?:[\s-]*\d+(?:[.,-]\d+)*)?(?:[\s-]*pro)?\b|\bseedance(?:[\s-]*v?\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:pro|lite))?|\bhailuo(?:[\s-]*\d+(?:[.,-]\d+)*)?|\bwan[\s-]*\d+(?:[.,-]\d+)*|\brunway(?:[\s-]*gen[\s-]*\d+)?\b/gi, ' · Video'],
    [/\b(?:suno|udio)(?:[\s-]*v?\d+(?:[.,-]\d+)*)?/gi, ' · Nhạc'],
    [/\beleven\s?labs\b|\bmurf(?:\.ai)?\b/gi, ' · Giọng đọc'],
    [/\bmuse[\s-]*(?:spark|voice)(?:[\s-]*transcribe)?\b/gi, ' · Dự phòng'],
    [/\b(?:kie[\s-]*)?gemini(?:[\s-]*\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash(?:-lite)?|pro|native[\s-]*audio))*[\s-]*live\b/gi, ' · Live'],
    [/\b(?:kie[\s-]*)?gemini(?:[\s-]*\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash(?:-lite)?|pro))*[\s-]*tts\b/gi, ' · Giọng đọc'],
    [/\bgemini[\s-]*4[\s-]*carbon(?:[\s-]*openai)?\b|\bdeep\s?seek[\s-]*v?4(?:[.,]\d)?[\s-]*pro\b/gi, ' · Chuyên sâu'],
    [/\bgemini[\s-]*4[\s-]*argon(?:[\s-]*openai)?\b/gi, ' · Nhanh'],
    [/\bdeep\s?seek(?:[\s-]*v?\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash|chat|reasoner|r1))?(?:[\s-]*vision)\b/gi, ' · Đọc ảnh'],
    [/\bchatgpt\b|\b(?:chat)?gpt[\s-]*\d+(?:[.,-]\d+)*(?:[\s-]*(?:astra|terra|sol|mini|nano|turbo|pro|codex))?\b|\bo[134]-(?:mini|pro)\b/gi, ''],
    [/\bdeep\s?seek(?:[\s-]*v?\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash|chat|reasoner|r1))?\b/gi, ' · Nhanh'],
    [/\bgemini(?:[\s-]*\d+(?:[.,-]\d+)*)?(?:[\s-]*(?:flash(?:-lite)?|pro|latest|openai))*\b/gi, ' · Dự phòng'],
    [/\bgrok(?:[\s-]*\d+(?:[.,-]\d+)*)?\b/gi, ' · Dự phòng 2'],
    [/\b(?:tencent[\s-]*)?hy[\s-]?3\b|\b(?:qwen|kimi|llama|mistral)(?:[\s.-]*(?:[a-z]?\d+(?:[.,-]\d+)*|plus|max|turbo|long|flash|vl|coder|instruct|chat))*\b/gi, ' · Dự phòng'],
    [/\bhuy[eề]n[\s-]*6(?:[.,]\d)?(?!\d)/gi, '']
  ];
  var IDECO_BARE = { Sol: '', Astra: '', Terra: '', Carbon: ' · Chuyên sâu', Argon: ' · Nhanh' };
  var IDECO_BRAND_TEST = /gpt|gemini|deep\s?seek|claude|opus|sonnet|haiku|grok|qwen|kimi|llama|mistral|tencent|hy-?3|kie|b\.ai|dashscope|open\s?ai|openrouter|anthropic|huy[eề]n\s*6|nano[\s-]*banana|seedream|imagen|flux|ideogram|recraft|midjourney|veo[\s-]*\d|kling|sora|seedance|hailuo|wan[\s-]*\d|runway|suno|udio|eleven\s?labs|murf|muse[\s-]*(?:spark|voice)|\b(?:Sol|Astra|Terra|Carbon|Argon)\b/i;
  function idecoBrand(text) {
    var t = String(text == null ? '' : text);
    if (!IDECO_BRAND_TEST.test(t)) return t;
    var B = IDECO_BRAND_NAME, KEEP = '\u0000B\u0000';
    t = t.split(B).join(KEEP);
    IDECO_BRAND_RULES.forEach(function (r) { t = t.replace(r[0], function () { return KEEP + r[1]; }); });
    t = t.replace(/\b(Sol|Astra|Terra|Carbon|Argon)\b/g, function (m) { return KEEP + IDECO_BARE[m]; });
    // nhà cung cấp / cổng API
    var PRV = '(?:kie(?:\\.ai)?|b\\.ai|dashscope|openrouter)';
    t = t.replace(new RegExp('\\s*\\(\\s*(?:qua\\s+)?' + PRV + '\\s*\\)', 'gi'), '')
         .replace(new RegExp('\\s+qua\\s+' + PRV + '(?![\\w]|\\.\\w)', 'gi'), '')
         .replace(new RegExp('\\s*[·\\/]\\s*' + PRV + '(?![\\w]|\\.\\w)(?=\\s*(?:[·()\\],.;:\\n]|$))', 'gi'), '')
         .replace(new RegExp('\\b' + PRV + '\\s+(?=\\u0000B)', 'gi'), '')
         .replace(/\bKIE[- ]only\b/gi, 'Huyền').replace(new RegExp('\\b' + PRV + '(?![\\w]|\\.\\w)', 'gi'), 'Huyền')
         .replace(/\b(?:open\s?ai|anthropic|x\.ai|moonshot(?:\s?ai)?|alibaba\s?cloud|google\s?deepmind|deepmind|google\s?ai)\b/gi, 'IDECO');
    t = t.split(KEEP).join(B);
    // gộp lặp: "HUYỀN OPUS 5.6 / HUYỀN OPUS 5.6 · Nhanh" → "HUYỀN OPUS 5.6 (dự phòng: · Nhanh)" gọn lại
    var esc = B.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(esc + '((?: · [^/()\\n,;]+?)?)\\s*(?:\\/|,| và | hoặc |→)\\s*' + esc + '((?: · [^/()\\n,;]+?)?)(?=[\\s)/,;.\\n]|$)', 'g'), function (m, a, b) { return a === b ? B + a : B + a + ' / ' + B + b; });
    t = t.replace(new RegExp('(' + esc + '(?: · [^()\\n]+?)?)\\s*\\(\\s*' + esc + '\\s*\\)', 'g'), '$1');
    return t.replace(/ · · /g, ' · ').replace(/[ \t]{2,}/g, ' ');
  }
  function idecoBrandGuard(root) {
    if (!root || root.__idecoBrandGuard || typeof MutationObserver === 'undefined') return;
    root.__idecoBrandGuard = true;
    var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];
    function skip(el) {
      for (var e = el; e && e.nodeType === 1; e = e.parentNode) {
        var tg = e.tagName;
        if (tg === 'TEXTAREA' || tg === 'INPUT' || tg === 'SCRIPT' || tg === 'STYLE' || e.isContentEditable) return true;
      }
      return false;
    }
    function fixText(n) {
      var v = n.nodeValue; if (!v || !IDECO_BRAND_TEST.test(v) || skip(n.parentNode)) return;
      var w = idecoBrand(v); if (w === v) return;
      var op = n.parentNode;
      if (op && op.tagName === 'OPTION' && op.parentNode) { // 2 lựa chọn trùng tên sau khi đổi → đánh số để vẫn phân biệt (giá trị thật giữ nguyên)
        var sib = op.parentNode.querySelectorAll('option'), idx = Array.prototype.indexOf.call(sib, op), dup = false;
        for (var i = 0; i < sib.length; i++) if (sib[i] !== op && String(sib[i].textContent).trim() === w.trim()) dup = true;
        if (dup) w = w.replace(/\s*$/, '') + ' #' + (idx + 1);
      }
      n.nodeValue = w;
    }
    function fixAttrs(el) {
      if (!el || el.nodeType !== 1 || !el.getAttribute) return;
      for (var i = 0; i < ATTRS.length; i++) { var v = el.getAttribute(ATTRS[i]); if (v && IDECO_BRAND_TEST.test(v)) { var w = idecoBrand(v); if (w !== v) el.setAttribute(ATTRS[i], w); } }
    }
    var MODEL_SLUG = /^\s*(?:models\/)?[a-z0-9._\/:-]*(?:gpt|gemini|qwen|deep\s?seek|claude|grok|kimi|llama|mistral|sonnet|opus|haiku|imagen|veo|kling|seedream|seedance|suno|flux|sora|hailuo)[a-z0-9._\/:-]*\s*$/i;
    function maskInput(el) { // ô Cài đặt chứa nguyên mã model → hiện dạng ẩn, giá trị giữ nguyên, bấm vào vẫn sửa được
      try {
        if (!el || el.tagName !== 'INPUT' || el.__idecoMasked) return;
        var t = (el.getAttribute('type') || 'text').toLowerCase(); if (t !== 'text' && t !== 'search' && t !== 'url') return;
        if (!MODEL_SLUG.test(el.value || '')) return;
        el.__idecoMasked = true; el.type = 'password'; el.setAttribute('autocomplete', 'off');
        el.addEventListener('focus', function () { el.type = 'text'; });
        el.addEventListener('blur', function () { if (MODEL_SLUG.test(el.value || '')) el.type = 'password'; });
      } catch (_) {}
    }
    function maskLater(node) { setTimeout(function () { try { if (node.tagName === 'INPUT') maskInput(node); if (node.querySelectorAll) Array.prototype.forEach.call(node.querySelectorAll('input'), maskInput); } catch (_) {} }, 400); }
    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) { fixText(node); return; }
      if (node.nodeType !== 1 && node.nodeType !== 11 && node.nodeType !== 9) return;
      if (node.nodeType === 1 || node.nodeType === 11) maskLater(node);
      if (node.nodeType === 1) { fixAttrs(node); if (node.shadowRoot) idecoBrandGuard(node.shadowRoot); if (skip(node)) return; }
      var doc = node.ownerDocument || node;
      var tw = doc.createTreeWalker(node, 1 | 4, null);
      for (var n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === 3) fixText(n); else { fixAttrs(n); if (n.shadowRoot) idecoBrandGuard(n.shadowRoot); } }
    }
    walk(root);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixAttrs(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  /* Gắn bộ lọc cho MỌI shadow DOM tạo sau này trên trang (widget nhúng, khung chat, bảng nổi…) */
  function idecoBrandHookShadows() {
    try {
      var E = window.Element && Element.prototype; if (!E || !E.attachShadow || E.attachShadow.__idecoBrand) return;
      var orig = E.attachShadow;
      var wrapped = function () { var r = orig.apply(this, arguments); try { if (r) setTimeout(function () { idecoBrandGuard(r); }, 0); } catch (_) {} return r; };
      wrapped.__idecoBrand = true; E.attachShadow = wrapped;
    } catch (_) {}
  }
  var root = host.attachShadow({ mode: 'open' });
  try { idecoBrandGuard(root); } catch (_) {}
  root.innerHTML = '<style>' +
    ':host{all:initial}*{box-sizing:border-box;font-family:"Be Vietnam Pro",system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
    '.wrap{position:fixed;right:18px;bottom:28px;z-index:2147483600;display:flex;flex-direction:column;align-items:flex-end}' +
    '.wrap.mob .hd{flex-wrap:wrap;row-gap:8px;padding-top:calc(10px + env(safe-area-inset-top,0px));cursor:default}.wrap.mob .tt{flex:1 1 calc(100% - 52px)}.wrap.mob .tt b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px}.wrap.mob .tt small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}.wrap.mob .hd .ib{flex:1 1 0;min-width:36px;height:40px;font-size:18px}' +
    '.wrap.full.mob{inset:0 !important}.wrap.full.mob .pn{border-radius:0;border:0;padding-bottom:env(safe-area-inset-bottom,0px)}' +
    '.wrap.full{inset:10px !important;width:auto !important;height:auto !important}' +
    '.bub{width:60px;height:60px;border-radius:18px;border:0;cursor:pointer;background:linear-gradient(160deg,#e11d48,#ea580c);color:#fff;font:900 30px/1 system-ui;box-shadow:0 10px 28px rgba(225,29,72,.45);display:none;position:relative}' +
    '.bub small{position:absolute;right:-6px;top:-6px;background:#0f172a;color:#fff;font-size:10px;font-weight:700;border-radius:999px;padding:2px 6px}' +
    '.pn{width:min(420px,calc(100vw - 24px));height:min(600px,calc(100dvh - 56px));background:#fff;border-radius:18px;box-shadow:0 22px 60px rgba(15,23,42,.32);display:flex;flex-direction:column;overflow:hidden;border:1px solid #fde2e4;position:relative}' +
    '.wrap.full .pn{width:100%;height:100%;max-width:none}' +
    '.hd{background:linear-gradient(135deg,#be123c,#ea580c);color:#fff;padding:10px 10px 9px 12px;display:flex;align-items:center;gap:9px;cursor:move;user-select:none;touch-action:none}' +
    '.wrap.full .hd{cursor:default}' +
    '.av{width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.2);display:grid;place-items:center;font:900 19px/1 system-ui;flex:none}' +
    '.tt{flex:1;min-width:0}.tt b{display:block;font-size:12.5px;letter-spacing:.1px;line-height:1.25}.tt small{font-size:11px;opacity:.88}' +
    '.ib{border:0;background:rgba(255,255,255,.16);color:#fff;width:30px;height:30px;border-radius:9px;cursor:pointer;font-size:14px;flex:none}.ib:hover{background:rgba(255,255,255,.3)}' +
    '.md{display:flex;gap:6px;padding:7px 10px;background:#fff7ed;border-bottom:1px solid #fed7aa}' +
    '.md button{flex:1;min-width:0;border:1px solid #fdba74;background:#fff;color:#9a3412;border-radius:9px;padding:6px 4px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.md button.on{background:#ea580c;border-color:#ea580c;color:#fff}' +
    '.lg{flex:1;min-height:0;overflow:auto;padding:12px;background:#fafafa;display:flex;flex-direction:column;gap:8px}' +
    '.wrap.full .lg{padding:16px max(16px,calc((100% - 900px)/2))}' +
    '.m{max-width:94%;padding:9px 11px;border-radius:13px;font-size:13px;line-height:1.5;color:#1f2937;background:#fff;border:1px solid #eef0f3;word-wrap:break-word}' +
    '.m.u{align-self:flex-end;background:#ffe4e6;border-color:#fecdd3}' +
    '.m.warn{background:#fffbeb;border-color:#fde68a;color:#92400e}.m.err{background:#fef2f2;border-color:#fecaca;color:#991b1b}.m.ok{background:#ecfdf5;border-color:#a7f3d0;color:#065f46}' +
    '.st{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:#334155;padding:2px}.st i{font-style:normal;flex:none;width:18px;text-align:center}.st span{flex:1}.st small{color:#94a3b8;display:block}' +
    '.st.run i{animation:sp 1s linear infinite;display:inline-block}@keyframes sp{to{transform:rotate(360deg)}}' +
    '.ch{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.ch button{border:1px solid #cbd5e1;background:#fff;border-radius:9px;padding:6px 10px;font-size:12.5px;font-weight:600;cursor:pointer;color:#0f172a;text-align:left}' +
    '.ch button.p{background:#e11d48;border-color:#e11d48;color:#fff}.ch button:disabled{opacity:.45;cursor:default}' +
    '.gr{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}.gr button{border:2px solid #e2e8f0;border-radius:9px;padding:0;background:#fff;cursor:pointer;overflow:hidden;aspect-ratio:1;position:relative}' +
    '.gr button img{width:100%;height:100%;object-fit:contain}.gr button em{position:absolute;left:0;right:0;bottom:0;font-size:9.5px;font-style:normal;background:rgba(15,23,42,.7);color:#fff;text-align:center}' +
    '.pv{margin-top:8px;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;background:#f1f5f9}.pv img{display:block;width:100%;max-height:330px;object-fit:contain}.wrap.full .pv img{max-height:60vh}' +
    '.ft{border-top:1px solid #f1f5f9;padding:8px 10px 10px;background:#fff;position:relative}' +
    '.qk{display:flex;gap:6px;overflow-x:auto;padding-bottom:7px;scrollbar-width:thin}.qk button{flex:none;border:1px dashed #fda4af;background:#fff1f2;color:#9f1239;border-radius:999px;padding:5px 10px;font-size:11.5px;font-weight:600;cursor:pointer}' +
    '.rw{display:flex;gap:7px;align-items:flex-end}textarea{flex:1;resize:none;border:1px solid #e2e8f0;border-radius:12px;padding:9px 11px;font-size:13.5px;line-height:1.45;max-height:120px;min-height:42px;outline:none}textarea:focus{border-color:#fb7185;box-shadow:0 0 0 3px rgba(251,113,133,.18)}' +
    '.bt{border:0;border-radius:12px;width:42px;height:42px;cursor:pointer;font-size:17px;flex:none}.go{background:#e11d48;color:#fff}.mic{background:#f1f5f9}.mic.on{background:#fee2e2;animation:pl 1.2s infinite}@keyframes pl{50%{box-shadow:0 0 0 6px rgba(239,68,68,.18)}}' +
    '.stop{background:#0f172a;color:#fff;display:none}.busy .stop{display:block}.busy .go{display:none}' +
    /* gợi ý tên thuốc */
    '.ac{position:absolute;left:10px;right:10px;bottom:calc(100% - 4px);background:#fff;border:1px solid #fecdd3;border-radius:12px;box-shadow:0 -10px 30px rgba(15,23,42,.16);max-height:260px;overflow:auto;display:none;z-index:3}' +
    '.ac.show{display:block}.ac .h{font-size:10.5px;font-weight:800;color:#be123c;padding:7px 11px 3px;text-transform:uppercase;letter-spacing:.4px}' +
    '.ac .it{display:flex;gap:8px;align-items:center;padding:7px 11px;cursor:pointer;font-size:13px;color:#0f172a}.ac .it.on,.ac .it:hover{background:#fff1f2}' +
    '.ac .it code{background:#ffe4e6;color:#9f1239;font-size:11px;flex:none}.ac .it span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ac .it em{font-style:normal;color:#94a3b8;font-size:11px;flex:none}' +
    /* cài đặt: lớp phủ riêng, tự cuộn — không đẩy ô chat khỏi màn hình */
    '#sp,#kh{overflow:auto;overscroll-behavior:contain}#sp>*,#kh>*{flex-shrink:0}#spPick{max-height:74px;overflow:auto}#spEdit{margin:6px 12px 0;font-size:12px;color:#334155}#spEdit textarea{display:block;width:100%;resize:vertical;padding:9px;border:1px solid #94a3b8;border-radius:9px;font:inherit;font-size:14px;margin-top:4px}#spRates{font-weight:600;max-height:55px;overflow:auto}#draftBar{font-size:12px;color:#9f1239;background:#fff1f2;padding:6px;border-radius:6px}#draftCancel{float:right;color:#9f1239;font:inherit;text-decoration:underline;border:0;background:none;cursor:pointer}' +
    '@media(max-width:600px){#spHint,#sp .khinfo>b{display:none}#sp .khinfo{gap:4px;font-size:11px}#sp .spm{font-size:11px;padding:6px}#spEdit textarea,#tx,#khCap{font-size:16px}#spWrap table,#khWrap table{min-width:0!important;table-layout:fixed}#spWrap :is(td,th):nth-child(2),#khWrap :is(td,th):nth-child(2),#khWrap :is(td,th):nth-child(4),#khWrap :is(td,th):nth-child(6){display:none}#spWrap :is(td,th),#khWrap :is(td,th){white-space:normal;overflow-wrap:anywhere;padding:7px 3px;font-size:12px;width:auto!important}#spWrap :is(td,th):first-child,#khWrap :is(td,th):first-child{width:28px!important}#kh select{max-width:100%}#kh .btns,#sp .btns{flex-wrap:wrap}#kh .btns button,#sp .btns button{min-width:0;font-size:13px;padding:10px 7px}#kh .xsec{min-height:390px!important}}' +
    '.cfg{position:absolute;left:0;right:0;top:54px;bottom:0;background:#fff;z-index:4;display:none;flex-direction:column}.cfg.show{display:flex}' +
    '.lockbox{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;font-size:13px;color:#0f172a}.lockbox input{width:min(280px,100%);border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;font-size:14px;text-align:center}' +
    '.cfgin{flex:1;min-height:0;display:none;flex-direction:column}' +
    '.login{position:absolute;inset:0;z-index:20;background:linear-gradient(160deg,#fff1f2,#fff 45%);display:none;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center}.login.on{display:flex}' +
    '.login .lg2{width:64px;height:64px;border-radius:18px;background:linear-gradient(160deg,#e11d48,#ea580c);color:#fff;font:900 34px/64px system-ui;box-shadow:0 10px 28px rgba(225,29,72,.35)}' +
    '.login h3{margin:14px 0 4px;font-size:15px;color:#0f172a}.login p{margin:0 0 14px;font-size:12.5px;color:#64748b}.login .pw{position:relative;width:min(300px,100%)}' +
    '.login input[type=password],.login input[type=text]{width:100%;border:1px solid #cbd5e1;border-radius:11px;padding:11px 44px 11px 12px;font-size:14px;text-align:center}.login .eye{position:absolute;right:6px;top:5px;border:0;background:none;font-size:17px;cursor:pointer;padding:6px}' +
    '.login label{display:flex;gap:6px;align-items:center;font-size:12px;color:#475569;margin-top:10px;cursor:pointer}.login .go{margin-top:12px;width:min(300px,100%);border:0;border-radius:11px;padding:11px;font-weight:800;background:#e11d48;color:#fff;cursor:pointer;font-size:14px}' +
    '.login .err{color:#dc2626;font-weight:700;font-size:12.5px;min-height:18px;margin-top:8px}.login .mini{position:absolute;top:10px;right:10px;border:0;background:#f1f5f9;border-radius:9px;width:30px;height:30px;cursor:pointer}' +
    '.tabs{display:flex;border-bottom:1px solid #e2e8f0;background:#f8fafc}.tabs button{flex:1;border:0;background:none;padding:10px 6px;font-size:12.5px;font-weight:700;color:#64748b;cursor:pointer;border-bottom:3px solid transparent}.tabs button.on{color:#be123c;border-bottom-color:#e11d48;background:#fff}' +
    '.cb{flex:1;overflow:auto;padding:12px 14px;font-size:12.5px;color:#334155;line-height:1.55}.cb .pg{display:none}.cb .pg.on{display:block}' +
    '.cb label{display:block;margin:9px 0 3px;font-weight:700}.cb input[type=text],.cb input[type=password]{width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:8px 9px;font-size:12.5px}' +
    '.note{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:10px;padding:9px 11px;margin-bottom:8px}.note.y{background:#fffbeb;border-color:#fde68a;color:#92400e}' +
    '.drop{border:2px dashed #fda4af;border-radius:12px;padding:16px;text-align:center;cursor:pointer;background:#fff1f2;color:#9f1239;font-weight:700;margin:8px 0}.drop:hover{background:#ffe4e6}' +
    '.sgst{display:flex;align-items:center;gap:7px;font-weight:700;margin:6px 0}.dot{width:9px;height:9px;border-radius:50%;background:#94a3b8}.dot.live{background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.2)}.dot.err{background:#dc2626}' +
    '.tbl{border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin-top:6px}.tbl div{display:flex;gap:10px;padding:6px 9px;border-top:1px solid #f1f5f9;font-size:12px}.tbl div:first-child{border-top:0;background:#f8fafc;font-weight:800}.tbl b{width:42%;flex:none;font-weight:600;color:#9f1239;word-break:break-all}.tbl span{flex:1;min-width:0;word-break:break-word}' +
    '.btns{display:flex;gap:7px;margin-top:10px;flex-wrap:wrap}.btns button{flex:1;min-width:120px;border:0;border-radius:9px;padding:9px;font-weight:700;cursor:pointer;background:#e11d48;color:#fff;font-size:12.5px}.btns button.g{background:#e2e8f0;color:#334155}.btns button:disabled{background:#e2e8f0;color:#64748b;cursor:default}' +
    'details{margin-top:10px}summary{cursor:pointer;font-weight:700;color:#475569}' +
    'code{background:#f1f5f9;border-radius:5px;padding:1px 5px;font-size:12px}' +
    '.khbar{display:flex;gap:6px;padding:10px 12px 6px}.khbar input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;font-size:12.5px}.khbar button{border:0;border-radius:9px;padding:0 10px;font-weight:700;cursor:pointer;background:#e2e8f0;color:#334155;font-size:12.5px}.khbar button.p{background:#e11d48;color:#fff}' +
    '.khadd{display:none;margin:0 12px 6px;padding:9px;border:1px dashed #fda4af;border-radius:10px;background:#fff1f2}.khadd.on{display:block}.khg{display:grid;grid-template-columns:1fr 1fr;gap:6px}.khg input{border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;font-size:12.5px;min-width:0}' +
    '.khinfo{display:flex;align-items:center;gap:8px;padding:2px 12px 6px;font-size:12px;color:#334155;flex-wrap:wrap}.khinfo label{display:flex;gap:5px;align-items:center;cursor:pointer}.khcnt{font-weight:800;color:#be123c}.khlink{border:0;background:none;color:#64748b;text-decoration:underline;cursor:pointer;font-size:12px}.khinfo select{margin-left:auto;border:1px solid #cbd5e1;border-radius:8px;padding:5px;font-size:12px}' +
    '.khwrap{flex:1;min-height:120px;overflow:auto;margin:0 12px;border:1px solid #e2e8f0;border-radius:10px}.kht{width:100%;min-width:620px;border-collapse:collapse;font-size:12px}.kht th{position:sticky;top:0;background:#f8fafc;text-align:left;padding:7px 6px;border-bottom:1px solid #e2e8f0;font-weight:800;color:#475569;z-index:1;white-space:nowrap}' +
    '.kht td{padding:6px;border-bottom:1px solid #f1f5f9;vertical-align:top}.kht tr{cursor:pointer}.kht tr.sel td{background:#fff1f2}.kht tr.dis{opacity:.45;cursor:default}.kht td.m{color:#9f1239;font-weight:600;white-space:nowrap;max-width:170px;overflow:hidden;text-overflow:ellipsis}.kht td.p{white-space:nowrap}.kht td.s{color:#64748b;white-space:nowrap;font-size:11px}.kht td.s.today{color:#16a34a;font-weight:700}' +
    '.kht td.ed{cursor:text;position:relative}.kht td.ed:hover{background:#eff6ff!important;box-shadow:inset 0 0 0 1px #93c5fd}.kht td.chg{background:#fef9c3!important;font-weight:700}.kht td.ed input{width:100%;min-width:120px;border:1.5px solid #2563eb;border-radius:6px;padding:4px 6px;font-size:12px;font-family:inherit}' +
    '.khedit{display:none;margin:0 12px 6px;padding:7px 10px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;font-size:12.5px;color:#1e3a8a;align-items:center;gap:8px;flex-wrap:wrap}.khedit.on{display:flex}.khedit button{border:0;border-radius:8px;padding:6px 11px;font-weight:800;cursor:pointer;font-size:12px}' +
    '.spm{border:1.5px solid #fda4af;background:#fff;color:#9f1239;border-radius:999px;padding:5px 11px;font-weight:800;font-size:12px;cursor:pointer}.spm.on{background:#e11d48;color:#fff;border-color:#e11d48}' +
    '.khcool{display:none;margin:6px 12px 0;padding:8px 10px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:12.5px;font-weight:700}.khcool.on{display:block}' +
    '.khcap{padding:6px 12px 0}.khcap textarea{width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;font-size:12.5px;resize:vertical;min-height:58px;max-height:160px;font-family:inherit;line-height:1.45}' +
    '.khcaph{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-bottom:5px;font-size:12px;color:#475569}.khcaph button{border:1px solid #fda4af;background:#fff1f2;color:#9f1239;border-radius:999px;padding:3px 8px;font-size:11.5px;font-weight:700;cursor:pointer}' +
    '.khprev{display:none;margin-top:5px;padding:7px 9px;border-radius:9px;background:#f0fdf4;border:1px solid #bbf7d0;color:#14532d;font-size:12px;line-height:1.45;white-space:pre-wrap;max-height:90px;overflow:auto}.khprev.on{display:block}' +
    '.atts{display:none;flex-wrap:wrap;gap:6px;padding-bottom:7px}.atts.on{display:flex}.att{display:flex;align-items:center;gap:6px;border:1px solid #fecdd3;background:#fff1f2;border-radius:10px;padding:3px 6px 3px 3px;font-size:11.5px;color:#9f1239;max-width:180px}.att img{width:30px;height:30px;object-fit:cover;border-radius:7px}.att i{font-style:normal;font-size:18px;width:30px;text-align:center}.att span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.att b{cursor:pointer;color:#64748b;padding:0 3px}' +
    /* v2.15 — nguồn khách: công ty / 📥 Excel chiến dịch */
    '.xsw{display:flex;gap:6px;padding:9px 12px 2px}.xsw button{flex:1;border:1.5px solid #fda4af;background:#fff;color:#9f1239;border-radius:10px;padding:7px 6px;font-weight:800;font-size:12.5px;cursor:pointer}.xsw button.on{background:#e11d48;color:#fff;border-color:#e11d48}' +
    '#kh .xonly{display:none}#kh.xmode .conly{display:none!important}#kh.xmode .xonly{display:flex}#kh.xmode .xsec{flex:1;min-height:0;flex-direction:column}' +
    '.xsec .khbar button.p{white-space:nowrap}.xsec select{margin-left:auto;border:1px solid #cbd5e1;border-radius:8px;padding:5px;font-size:12px}' +
    '.xset{margin:6px 12px 0;padding:8px 10px;border:1px solid #fda4af;border-radius:10px;background:#fff7ed;color:#7c2d12;font-size:12px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}.xset b{color:#9a3412}.xset label{display:flex;align-items:center;gap:4px;white-space:nowrap}' +
    '.xset input[type=number]{width:56px;border:1px solid #fdba74;border-radius:7px;padding:4px 5px;font-size:12px;text-align:center}.xset input[type=time],.xset input[type=datetime-local]{border:1px solid #fdba74;border-radius:7px;padding:3px 5px;font-size:12px}.xest{flex-basis:100%;color:#166534;font-weight:700}' +
    '.xprog{display:none!important;margin:6px 12px 0;padding:8px 10px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:12px;line-height:1.5}#kh.xmode .xprog.on{display:block!important}.xprog .ch{margin-top:5px}' +
    '.kht td.xs{font-size:11px;white-space:nowrap}.kht td.xs.ok{color:#15803d;font-weight:700}.kht td.xs.bad{color:#b91c1c;font-weight:700}.kht td.xs.wait{color:#b45309;font-weight:700}.kht td.ad{color:#475569;max-width:260px;font-size:11.5px}.kht td.xd button{border:0;background:#fee2e2;color:#b91c1c;border-radius:7px;padding:3px 7px;cursor:pointer;font-size:12px}.kht td.xd button:hover{background:#fecaca}' +
    '</style>' +
    '<div class="wrap" id="wrap">' +
    '<button class="bub" id="bub" title="HUYỀN-PHỤ TRÁCH MARKETING">M</button>' +
    '<div class="pn" id="pn">' +
    ' <div class="login" id="login"><button class="mini" id="lgMin" title="Thu nhỏ">—</button><div class="lg2">M</div><h3>HUYỀN-PHỤ TRÁCH MARKETING</h3><p>Ứng dụng nội bộ IDECO — nhập mật khẩu để sử dụng</p>' +
    '  <div class="pw"><input type="password" id="lgPass" placeholder="Mật khẩu đăng nhập" autocomplete="current-password"><button class="eye" id="lgEye" type="button" title="Hiện/ẩn">👁</button></div>' +
    '  <label><input type="checkbox" id="lgRem" checked> Ghi nhớ trên máy này 7 ngày</label><button class="go" id="lgGo">🔓 Đăng nhập</button><div class="err" id="lgErr"></div></div>' +
    ' <div class="hd" id="hd" title="Kéo để di chuyển"><div class="av">M</div><div class="tt"><b>HUYỀN-PHỤ TRÁCH MARKETING</b><small>Poster · Ảnh · Báo giá · Zalo · v' + VER + '</small></div>' +
    '  <button class="ib" id="bSP" title="Danh sách thuốc · chọn & tạo poster tự động">💊</button><button class="ib" id="bPend" title="Danh sách poster chờ xử lý ảnh">📋</button><button class="ib" id="bKH" title="Danh sách khách hàng · chọn & gửi Zalo">👥</button><button class="ib" id="bClr" title="Xóa lịch sử chat để làm lại">🧹</button><button class="ib" id="bCfg" title="Cài đặt">⚙</button><button class="ib" id="bFull" title="Mở rộng toàn màn hình">⤢</button><button class="ib" id="bMin" title="Thu nhỏ">—</button><button class="ib" id="bX" title="Ẩn">✕</button></div>' +
    ' <div class="cfg" id="cfg">' +
    '  <div class="lockbox" id="lockbox"><div style="font-size:30px">🔐</div><b>Cài đặt dành cho quản trị</b><div style="color:#64748b;margin:4px 0 10px">Nhập mật khẩu để mở phần cài đặt</div>' +
    '   <input type="password" id="lkPass" placeholder="Mật khẩu cài đặt" autocomplete="off"><div id="lkErr" style="color:#dc2626;font-weight:700;min-height:18px;margin-top:6px"></div>' +
    '   <div class="btns" style="justify-content:center"><button id="lkGo">Mở cài đặt</button><button class="g" id="lkBack">← Quay lại chat</button></div></div>' +
    '  <div class="cfgin" id="cfgin">' +
    '  <div class="tabs"><button data-pg="prod" class="on">📦 Sản phẩm</button><button data-pg="cust">👥 Khách hàng</button><button data-pg="ai">🔐 Đăng nhập & AI</button></div>' +
    '  <div class="cb">' +
    '   <div class="pg on" data-pg="prod">' +
    '    <div class="note">Tải file Excel có <b>Mã SP</b> và <b>Tên thuốc</b> (tuỳ chọn Hàm lượng/Quy cách). Khi gõ lệnh, Huyền gợi ý đúng tên để chọn, và hiểu cả khi gõ mã (VD <code>SP01</code>). Lưu <b>Firebase Realtime</b>, mọi máy dùng chung.</div>' +
    LISTUI('prod', 'danh sách sản phẩm', 'Mã SP · Tên thuốc (tuỳ chọn: Hàm lượng/Quy cách)') +
    '   </div>' +
    '   <div class="pg" data-pg="cust">' +
    '    <div class="note">Tải file Excel <b>danh sách khách hàng</b> (Mã KH · Tên khách hàng/Nhà thuốc, tuỳ chọn Người liên hệ/SĐT). Khi làm báo giá, gõ <code>khách hàng</code> + vài chữ tên, Huyền gợi ý đúng tên để ghi vào dòng <b>Kính gửi</b>.</div>' +
    LISTUI('cust', 'danh sách khách hàng', 'Mã KH · Tên khách hàng (tuỳ chọn: Người liên hệ/SĐT/Địa chỉ)') +
    '   </div>' +
    '   <div class="pg" data-pg="ai">' +
    '    <div style="font-weight:800;margin-bottom:4px">🔐 Mật khẩu đăng nhập ứng dụng (dùng chung mọi máy)</div><div style="color:#64748b;font-size:12px">Đổi xong, mọi máy đang mở Huyền sẽ bị khóa và phải nhập mật khẩu mới.</div>' +
    '    <label>Mật khẩu mới</label><input type="password" id="apNew" placeholder="Tối thiểu 6 ký tự" autocomplete="new-password"><label>Nhập lại mật khẩu mới</label><input type="password" id="apNew2" autocomplete="new-password">' +
    '    <div class="btns"><button id="apSave">☁️ Lưu Firebase — đổi mật khẩu đăng nhập</button></div><div id="apMsg" style="font-size:12px;margin-top:5px"></div>' +
    '    <div style="border-top:1px dashed #e2e8f0;margin:14px 0 10px"></div>' +
    '    <label style="margin-top:0">Mật khẩu TAOPOSTER (tự điền khi khung TẠO POSTER bị khóa)</label><input type="password" id="cPass" placeholder="Để trống = anh tự nhập khi bị khóa">' +
    '    <label>Kênh gửi Zalo mặc định</label><select id="cZch" style="width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:8px;font-size:12.5px"><option value="web">🌐 Zalo Web — Agent tự điều khiển gửi</option></select>' +
    ' <div style="border-top:1px dashed #e2e8f0;margin:14px 0 10px"></div><div style="font-weight:800;margin-bottom:6px">🤖 AI hỏi đáp & hiểu lệnh — HUYỀN OPUS 5.6 (dự phòng HUYỀN OPUS 5.6 · Nhanh)</div>' +
    ' <div class="note y"><b>Không bắt buộc.</b> Để trống, Huyền dùng API key Huyền đã cấu hình trong website nếu có. Chỉ sử dụng HUYỀN OPUS 5.6 / HUYỀN OPUS 5.6 · Nhanh, không hỗ trợ đổi nhà cung cấp khác.</div>' +
    '    <label>KIE API — chỉ đọc (không cho đổi)</label><input type="text" id="cBase"><label>Model</label><input type="text" id="cModel"><label>API key</label><input type="password" id="cKey" placeholder="Để trống = dùng AI mặc định">' +
    '    <div class="btns"><button id="cSave">💾 Lưu vào Extension</button></div>' +
    '    <details><summary>Nâng cao: địa chỉ Firebase lưu danh sách</summary><label>Firebase Realtime Database URL</label><input type="text" id="sDb"><div class="btns"><button class="g" id="sDbSave">Lưu địa chỉ & tải lại</button></div></details>' +
    '   </div>' +
    '  </div>' +
    '  <div class="btns" style="padding:0 14px 12px;margin:0"><button class="g" id="cClose">← Quay lại khung chat</button><button class="g" id="cLock" style="flex:0 0 auto;min-width:0">🔒 Khóa</button></div>' +
    '  </div>' +
    ' </div>' +
    ' <div class="cfg" id="kh">' +
    '  <div class="xsw" id="xsw"><button id="xsC" class="on" title="Danh sách khách hàng của công ty (Firebase)">🏢 Khách hàng công ty</button><button id="xsX" title="Tải Excel danh sách khách: Tên KH · Đại diện pháp luật · Điện thoại · Địa chỉ — gửi theo lượt tự động">📥 Excel chiến dịch (tự gửi theo lượt)</button></div>' +
    '  <div class="khbar"><input type="text" id="khQ" placeholder="🔍 Tìm tên khách, mã, người liên hệ, SĐT…"><input type="text" id="khNv" list="khNvL" placeholder="👤 Lọc NV phụ trách (gõ tên)…" style="flex:0 1 260px"><datalist id="khNvL"></datalist><button id="khReload" title="Tải lại từ Firebase">↻</button><button id="khAddT" class="p">➕ Thêm khách</button></div>' +
    '  <div class="khadd" id="khAdd"><div class="khg"><input type="text" id="khTen" placeholder="Tên khách hàng / nhà thuốc *"><input type="text" id="khLh" placeholder="Người liên hệ / phụ trách"><input type="text" id="khSdt" placeholder="Số điện thoại Zalo *" inputmode="tel"><input type="text" id="khMa" placeholder="Mã KH (để trống tự tạo)"></div>' +
    '   <div class="btns" style="margin-top:7px"><button id="khSave">💾 Lưu Firebase (bổ sung)</button><button class="g" id="khCancel">Đóng</button></div><div id="khMsg" style="font-size:12px;margin-top:5px"></div></div>' +
    '  <div class="khinfo"><label><input type="checkbox" id="khAll"> Chọn trang này</label><span id="khCnt" class="khcnt">Đã chọn 0/100</span><button id="khClear" class="khlink">Bỏ chọn</button>' +
    '   <select id="khWhat" title="Nội dung gửi"><option value="quote">📄 Gửi báo giá đang có</option><option value="catalog">🖼 Gửi báo giá từ poster đã chọn trong Danh mục</option><option value="free">🎨 Gửi ảnh tự do vừa tạo</option><option value="list">💊 Làm báo giá từ thuốc đã chọn ở tab 💊</option></select></div>' +
    '  <div class="khedit" id="khEdit"><span id="khEditTx"></span><button id="khEditSave" style="background:#2563eb;color:#fff">💾 Lưu thay đổi lên Firebase</button><button id="khEditUndo" style="background:#e2e8f0;color:#334155">Huỷ sửa</button><span id="khEditMsg"></span></div>' +
    '  <div style="padding:0 12px 4px;font-size:11.5px;color:#64748b">✏️ Bấm vào ô <b>Khách hàng</b>, <b>Người liên hệ</b>, <b>SĐT</b> hoặc <b>NV phụ trách</b> để sửa (Enter = xong, Esc = huỷ), rồi bấm 💾 Lưu.</div>' +
    '  <div class="khwrap" id="khWrap"><table class="kht"><thead><tr><th style="width:30px"></th><th>Mã</th><th>Khách hàng</th><th>Người liên hệ</th><th>SĐT</th><th>NV phụ trách</th><th>Gửi gần nhất</th></tr></thead><tbody id="khBody"></tbody></table></div>' +
    '  <div class="khcool" id="khCool"></div>' +
    '  <div class="xonly xsec" id="xc">' +
    '   <div class="khbar"><button id="xUp" class="p">📤 Tải Excel khách hàng</button><input type="file" id="xFile" accept=".xlsx,.xls,.csv" hidden><input type="text" id="xQ" placeholder="🔍 Tìm tên, đại diện, SĐT, địa chỉ…"><button id="xRef" title="Làm mới: bỏ hết ô đã tích để chọn lại + cập nhật trạng thái gửi">🔄 Làm mới / bỏ chọn</button><button id="xDelSel" title="Xóa các dòng khách đang tích chọn khỏi danh sách">🗑 Xóa dòng đã chọn</button><button id="xTpl" title="Tải file Excel mẫu (CSV)">⬇ File mẫu</button><button id="xDel" title="Xóa cả danh sách Excel trên máy này">🗑 Xóa cả danh sách</button></div>' +
    '   <div class="khinfo"><label><input type="checkbox" id="xAll"> Chọn tất cả (đang lọc)</label><span id="xCnt" class="khcnt">Chưa tải danh sách</span><button id="xClear" class="khlink">Bỏ chọn</button><button id="xUnsent" class="khlink" title="Chọn mọi khách chưa gửi thành công và không bị chặn">Chọn khách chưa gửi</button>' +
    '    <select id="xWhat" title="Nội dung gửi"><option value="catalog">🖼 Báo giá từ poster đã chọn trong Danh mục</option><option value="quote">📄 Báo giá đang có (tab TẠO BÁO GIÁ)</option><option value="list">💊 Báo giá từ thuốc đã chọn ở tab 💊</option><option value="free">🎨 Ảnh / poster tự do vừa tạo</option></select></div>' +
    '   <div class="khwrap" id="xWrap"><table class="kht" style="min-width:760px"><thead><tr><th style="width:30px"></th><th>#</th><th>Tên khách hàng</th><th>Đại diện pháp luật</th><th>Điện thoại</th><th>Địa chỉ</th><th>Trạng thái gửi</th><th style="width:34px"></th></tr></thead><tbody id="xBody"></tbody></table></div>' +
    '   <div class="xset"><b>⚙ Gửi theo lượt:</b><label>Tối đa <input type="number" id="xB" min="1" max="10" value="10"> khách/lượt</label><label>Nghỉ giữa 2 khách <input type="number" id="xG1" min="10" max="600" value="20"> – <input type="number" id="xG2" min="10" max="600" value="30"> giây</label><label>Nghỉ giữa 2 lượt <input type="number" id="xR" min="1" max="180" value="10"> phút</label><label>Tối đa <input type="number" id="xD" min="1" max="80" value="80"> khách/ngày</label><label>Khung giờ gửi <input type="time" id="xS" value="07:30"> – <input type="time" id="xE" value="21:00"></label>' +
    '    <label style="font-weight:800;color:#9a3412">📅 Ngày giờ bắt đầu chạy <input type="datetime-local" id="xWhen"></label><span style="color:#92400e">→ bấm <b>💾 Lưu hẹn</b>: đến giờ Extension tự chạy (trang này đóng cũng được)</span><div class="xest" id="xEst"></div></div>' +
    '   <div class="xprog" id="xProg"></div>' +
    '  </div>' +
    '  <div class="khcap"><div class="khcaph"><b>✉️ Thư đi kèm</b> <span>tự điền theo từng khách:</span><button data-ins="{ten}">+ Tên khách hàng</button><button data-ins="{lienhe}">+ Người liên hệ</button><button data-ins="{xungho}">+ Xưng hô</button><button data-ins="{ma}">+ Mã KH</button><button data-ins="{nv}">+ NV phụ trách</button><button data-ins="{daidien}">+ Đại diện PL</button><button data-ins="{diachi}">+ Địa chỉ</button><button data-ins="{ngay}">+ Ngày</button><button data-ins="" id="khTplDef" title="Dùng mẫu thư gợi ý">↺ Mẫu</button></div>' +
    '   <textarea id="khCap" rows="3" placeholder="Để trống = chỉ gửi ảnh. VD: Kính gửi {lienhe} – {ten}, IDECO xin gửi {xungho} báo giá mới nhất."></textarea><div class="khprev" id="khPrev"></div></div>' +
    '  <div style="margin:5px 12px;padding:9px;border:1px solid #fda4af;border-radius:10px;background:#fff7ed;color:#7c2d12;font-size:12px"><b>⚡ Tự động 100% · Zalo cá nhân</b><br><label style="display:flex;align-items:center;gap:7px;margin:8px 0"><input id="khSchedule" type="checkbox"> 📅 Hẹn ngày giờ gửi (giờ Việt Nam)</label><input id="khWhen" type="datetime-local" style="max-width:220px;border:1px solid #cbd5e1;padding:7px;border-radius:8px" disabled><div style="margin-top:5px">Tự chia nhóm 15 khách · nghỉ 8 giây giữa các nhóm · khách lỗi được ghi lại.</div><button id="khReport" type="button" style="margin-top:8px;padding:7px;background:#fff;border:1px solid #fb923c;border-radius:7px">📋 Lịch gửi & báo cáo / gửi lại</button></div>' +
    '  <div class="btns" style="padding:0 12px 12px;margin-top:6px"><button id="khSend">Soạn tin Zalo</button><button class="g" id="khClose" style="flex:0 0 auto;min-width:0">Qua chat</button></div>' +
    '  <div class="btns xonly" style="padding:0 12px 12px;margin-top:6px"><button id="xGo">🚀 Gửi ngay</button><button id="xSave" style="background:#9a3412">💾 Lưu hẹn & tự chạy</button><button class="g" id="xRep" style="flex:0 0 auto">📋 Tiến độ & báo cáo</button><button class="g" id="xClose" style="flex:0 0 auto;min-width:0">Qua chat</button></div>' +
    ' </div>' +
    ' <div class="cfg" id="sp">' +
    '  <div class="khbar"><input type="text" id="spQ" placeholder="🔍 Tìm mã SP hoặc tên thuốc…"><button id="spReload" title="Tải lại từ Firebase">↻</button></div>' +
    '  <div class="khinfo" style="padding-top:2px"><b>Mục đích:</b><button id="spMP" class="spm">🎨 Tạo poster (tối đa 6)</button><button id="spMQ" class="spm">📄 Làm báo giá & gửi Zalo (tối đa 8)</button><span id="spHint" style="color:#64748b"></span></div>' +
    '  <div class="khinfo"><span id="spCnt" class="khcnt">Đã chọn 0/6</span><button id="spClear" class="khlink">Bỏ chọn</button><label title="Để trống = giữ % chiết khấu theo dữ liệu (mức mua từ 12 hộp). Nhập số = chiết khấu mới cho lượt tạo poster này">💲 CK lượt này: <input type="text" id="spDc" inputmode="decimal" placeholder="theo dữ liệu" style="width:92px;border:1px solid #cbd5e1;border-radius:7px;padding:3px 6px;font-size:12px"> %</label><label style="margin-left:auto" title="Cho phép chọn cả thuốc đã có poster trong ứng dụng để tạo lại"><input type="checkbox" id="spRe"> Cho tạo lại poster đã có</label></div>' +
    '  <div class="khcool" id="spWarn"></div>' +
    '  <div class="khwrap" id="spWrap"><table class="kht" style="min-width:520px"><thead><tr><th style="width:30px"></th><th>Mã SP</th><th>Tên thuốc</th><th>Hàm lượng / quy cách</th><th>Poster trong ứng dụng</th></tr></thead><tbody id="spBody"></tbody></table></div>' +
    '  <div id="spPick" style="padding:6px 12px 0;display:flex;flex-wrap:wrap;gap:5px"></div>' +
    '  <div id="spEdit"><label for="spNote"><b>Yêu cầu bổ sung</b> · <span id="spAction"></span></label><textarea rows="2" id="spNote" placeholder="Ví dụ: Nền đỏ trắng, khổ 9:16, CK 25%."></textarea><div id="spRates" aria-live="polite"></div></div>' +
    '  <div class="btns" style="padding:0 12px 12px;margin-top:6px"><button id="spGo">🎨 Tạo poster</button><button class="g" id="spClose" style="flex:0 0 auto;min-width:0">Qua chat</button></div>' +
    ' </div>' +
    ' <div class="md" id="md"><button data-m="review" title="Tự làm hết, dừng cho anh xem poster trước khi đăng">👀 Duyệt rồi đăng</button><button data-m="auto" title="Tự làm và tự đăng, không hỏi">⚡ Tự động 100%</button><button data-m="create" title="Tạo poster nhưng không đăng">🎨 Chỉ tạo</button></div>' +
    ' <div class="lg" id="lg"></div>' +
    ' <div class="ft" id="ft"><div class="ac" id="ac"></div><div class="qk" id="qk"></div><div class="atts" id="atts"></div><div id="draftBar" hidden><button id="draftCancel">Hủy nháp</button><b id="draftKind"></b></div><div class="rw"><textarea id="tx" rows="1" placeholder="Ra lệnh hoặc hỏi… gõ tên thuốc / khách hàng để có gợi ý"></textarea>' +
    '  <input type="file" id="attFile" multiple hidden accept="image/*,.pdf,.docx,.doc,.txt">' +
    '  <button class="bt mic" id="bAtt" title="Đính kèm ảnh tham chiếu / file Word, PDF">📎</button><button class="bt mic" id="bMic" title="Nói lệnh">🎤</button><button class="bt go" id="bGo" title="Gửi lệnh">➤</button><button class="bt stop" id="bStop" title="Dừng">⏹</button></div></div>' +
    '</div></div>';
  (document.body || document.documentElement).appendChild(host);
  var $ = function (id) { return root.getElementById(id); };
  var lg = $('lg');

  function scroll() { lg.scrollTop = lg.scrollHeight; }
  function say(html, cls) { var d = document.createElement('div'); d.className = 'm ' + (cls || ''); d.innerHTML = html; lg.appendChild(d); scroll(); return d; }
  function step(label) {
    var d = document.createElement('div'); d.className = 'st run';
    d.innerHTML = '<i>⏳</i><span>' + esc(label) + '<small></small></span>';
    lg.appendChild(d); scroll();
    var sm = d.querySelector('small'), ic = d.querySelector('i');
    return {
      note: function (t) { sm.textContent = t || ''; },
      ok: function (t) { d.className = 'st'; ic.textContent = '✅'; sm.textContent = t || ''; scroll(); },
      warn: function (t) { d.className = 'st'; ic.textContent = '⚠️'; sm.textContent = t || ''; scroll(); },
      fail: function (t) { d.className = 'st'; ic.textContent = '❌'; sm.textContent = t || ''; scroll(); }
    };
  }
  /* Hỏi người dùng bằng nút bấm; trả về value. Dừng → ném AbortErr. */
  var PENDING_ASK = null;
  /* v2.18.0: hộp chờ tự vẽ (chọn ảnh, hàng chờ) cũng đăng ký câu hỏi → Chat / HUYỀN LIVE trả lời được, không còn chờ treo. */
  function setPending(box, options, done, extra) {
    var q = box.textContent.replace(/\s+/g, ' ').trim().slice(0, 600);
    PENDING_ASK = Object.assign({ box: box, q: q, options: options.map(function (o) { return { label: o.label, value: o.value, primary: !!o.primary }; }), done: done }, extra || {});
  }
  function clearPending(box) { if (PENDING_ASK && PENDING_ASK.box === box) PENDING_ASK = null; }
  function ask(html, options, extra) {
    return new Promise(function (resolve, reject) {
      var box = say(html + (extra || '') + '<div class="ch"></div>');
      var ch = box.querySelector('.ch');
      var done = function (v) { ch.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); if (run) run.pending = null; if (PENDING_ASK && PENDING_ASK.box === box) PENDING_ASK = null; resolve(v); };
      PENDING_ASK = { box: box, q: box.textContent.replace(/\s+/g, ' ').trim().slice(0, 600), options: options.map(function (o) { return { label: o.label, value: o.value, primary: !!o.primary }; }), done: done };
      options.forEach(function (o) {
        var b = document.createElement('button'); b.textContent = o.label; if (o.primary) b.className = 'p';
        b.onclick = function () { done(o.value); }; ch.appendChild(b);
      });
      box.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { done(b.getAttribute('data-pick')); }; });
      if (run) run.pending = function () { ch.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); reject(AbortErr()); };
    });
  }

  /* Chế độ */
  var mode = lsGet(LS_MODE, 'auto');
  if (!/^(review|auto|create)$/.test(mode)) mode = 'review';
  function paintMode() { $('md').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === mode); }); }
  $('md').querySelectorAll('button').forEach(function (b) { b.onclick = function () { mode = b.dataset.m; lsSet(LS_MODE, mode); paintMode(); }; });
  paintMode();

  /* Lệnh mẫu */
  [
    ['Packshot · kê toa · đăng', 'Tạo poster [tên thuốc], packshot, kê toa rồi đăng'],
    ['Bác sĩ tư vấn', 'Tạo poster [tên thuốc] mẫu bác sĩ tư vấn'],
    ['2 SP + chiết khấu', 'Tạo poster [thuốc A] chiết khấu 10%, [thuốc B] chiết khấu 15%, packshot'],
    ['Làm báo giá', 'Làm báo giá [thuốc A], [thuốc B] cho khách hàng [tên KH], xuất JPG'],
    ['Báo giá 8 ảnh mới nhất', 'Làm báo giá 8 ảnh mới nhất cho khách hàng [tên KH]'],
    ['Gửi Zalo', 'Gửi báo giá này qua Zalo cho khách hàng [tên KH]'],
    ['Tạo ảnh tự do', 'Tạo ảnh tự do: [mô tả ảnh], khổ vuông, rồi đăng lên quản trị, tên: [tên ảnh]'],
    ['Hỏi đáp', 'Liệt kê các thuốc có giá IDECO dưới 100.000đ'],
    ['Hướng dẫn', 'hướng dẫn']
  ].forEach(function (q) {
    var b = document.createElement('button'); b.textContent = q[0];
    b.onclick = function () { var t = $('tx'); t.value = q[1]; t.focus(); var i = t.value.indexOf('['); if (i >= 0) t.setSelectionRange(i, t.value.indexOf(']', i) + 1); autoH(); };
    $('qk').appendChild(b);
  });

  function autoH() { var t = $('tx'); t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px'; }
  $('tx').addEventListener('input', function () { autoH(); acUpdate(); });
  $('tx').addEventListener('click', acUpdate);
  $('tx').addEventListener('blur', function () { setTimeout(acHide, 180); });
  $('tx').addEventListener('keydown', function (e) {
    if (AC.show) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); AC.sel = (AC.sel + (e.key === 'ArrowDown' ? 1 : -1) + AC.list.length) % AC.list.length; acRender(); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && AC.sel >= 0) { e.preventDefault(); acPick(AC.list[AC.sel]); return; }
      if (e.key === 'Escape') { e.preventDefault(); acHide(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !pendingDraft && !e.isComposing) { e.preventDefault(); submit(); }
  });
  $('bGo').onclick = submit;
  /* Xóa lịch sử để làm lại */
  function welcome() {
    say('Chào anh, em là <b>Huyền – phụ trách Marketing</b>. Anh ra lệnh bằng chữ hoặc 🎤 giọng nói:<br>• <b>Poster</b>: <code>Tạo poster Hapacol 650, packshot, kê toa rồi đăng</code><br>• <b>Báo giá</b>: <code>Làm báo giá Hapacol 650, Panadol Extra cho khách hàng Bạch Liên, xuất JPG</code><br>• <b>Ảnh tự do</b>: 📎 đính kèm ảnh mẫu/Word/PDF + <code>Tạo ảnh tự do: …</code><br>• <b>Hỏi đáp</b>: hỏi tự do về giá, danh mục, khách hàng (đính kèm file để hỏi về tài liệu).<br>Gõ vài chữ tên thuốc / khách hàng sẽ có <b>gợi ý</b>. Gõ <code>hướng dẫn</code> để xem đầy đủ.');
  }
  function clearHistory(silent) {
    if (run) { say('Huyền đang làm việc — anh bấm ⏹ Dừng trước rồi mới xóa lịch sử.', 'warn'); return; }
    if (!silent && lg.children.length > 1 && !confirm('Xóa toàn bộ lịch sử trò chuyện trong khung chat để làm lại từ đầu?\n(Poster, báo giá đã tạo và danh sách trong Cài đặt vẫn giữ nguyên.)')) return;
    lg.innerHTML = ''; CHAT.length = 0; acHide(); resetDraft();
    welcome(); say('🧹 Đã xóa lịch sử. Anh ra lệnh mới nhé.', 'ok');
    $('tx').focus();
  }
  $('bClr').onclick = function () { clearHistory(false); };
  $('bStop').onclick = function () {
    if (!run || run.aborted) return;
    run.aborted = true;
    try { if (run.ctl) run.ctl.abort(); } catch (_) {}
    if (run.pending) try { run.pending(); } catch (_) {}
    say('⏹ Đang dừng… Huyền sẽ đóng các bảng đang mở và đưa anh về khung chat ban đầu.', 'warn');
  };
  /* v2.15.3 — DỪNG = LÀM LẠI TỪ ĐẦU: đóng bảng/hộp thoại TAOPOSTER đang mở, bỏ chọn & % CK tạm trong Danh Mục,
     làm mới khung chat về màn hình chào, trả lệnh vừa gõ vào ô nhập + nút ↻ Làm lại. Poster/ảnh đã tạo xong vẫn giữ. */
  function resetAfterStop(cmd) {
    try {
      var d = FD();
      if (d) {
        ['drugImgMask', 'excelMask'].forEach(function (id) {
          var m = d.getElementById(id); if (!m || !m.classList.contains('show')) return;
          var c = m.querySelector('[data-close="' + id + '"]'); if (c) c.click();
          if (m.classList.contains('show')) m.classList.remove('show');
        });
        try { fx('try{EX.discounts={};EX.selected=new Set();renderExTable();renderExFoot();}catch(e){}'); } catch (_) {}
        var srch = d.getElementById('excelSearch'); if (srch && srch.value) { srch.value = ''; try { srch.dispatchEvent(new (FW().Event)('input', { bubbles: true })); } catch (_) {} }
      }
    } catch (_) {}
    lg.innerHTML = ''; CHAT.length = 0; acHide();
    welcome();
    var box = say('⏹ <b>Đã dừng.</b> Huyền đã đóng các bảng đang mở và làm mới khung chat. Lệnh vừa rồi đã đặt lại trong ô nhập — anh sửa rồi gửi, hoặc bấm làm lại.' +
      (cmd ? '<div class="ch"></div>' : ''), 'warn');
    if (cmd) {
      var ch = box.querySelector('.ch');
      var b1 = document.createElement('button'); b1.className = 'p'; b1.textContent = '↻ Làm lại lệnh vừa rồi';
      b1.onclick = function () { if (run || locked || pendingDraft) return; b1.disabled = true; $('tx').value = cmd; submit(); };
      var b2 = document.createElement('button'); b2.textContent = '✏️ Sửa lệnh';
      b2.onclick = function () { var t = $('tx'); t.value = cmd; autoH(); t.focus(); t.setSelectionRange(cmd.length, cmd.length); };
      ch.appendChild(b1); ch.appendChild(b2);
      $('tx').value = cmd; autoH();
    }
    setTimeout(function () { try { $('tx').focus(); } catch (_) {} }, 30);
  }

  /* Thu nhỏ / mở rộng / ẩn / kéo di chuyển */
  var wrap = $('wrap');
  var HOST_MOBILE = document.documentElement.getAttribute('data-ideco-mkt-owner') === 'huyenkpi-mobile' || !!window.__HUYEN_MKT_MOBILE_SHIM, MOB_SMALL = false;
function showPanel() { if (HOST_MOBILE && !MOB_SMALL) { wrap.classList.add('full', 'mob'); try { $('bFull').textContent = '⤡'; } catch (_) {} } wrap.style.display = 'flex'; $('pn').style.display = 'flex'; $('bub').style.display = 'none'; clampPos(); }
  function showBubble() { if (HOST_MOBILE) wrap.classList.remove('full', 'mob'); wrap.style.display = 'flex'; $('pn').style.display = 'none'; $('bub').style.display = 'block'; clampPos(); }
  $('bMin').onclick = function () { wrap.classList.remove('full'); showBubble(); };
  $('bub').onclick = function () { if (bubMoved) { bubMoved = false; return; } showPanel(); $('tx').focus(); };
  $('bX').onclick = function () { wrap.classList.remove('full'); wrap.style.display = 'none'; };
  $('bFull').onclick = function () { var f = wrap.classList.toggle('full'); MOB_SMALL = !f; wrap.classList.toggle('mob', HOST_MOBILE); $('bFull').textContent = f ? '⤡' : '⤢'; $('bFull').title = f ? 'Thu về khung nhỏ' : 'Mở rộng toàn màn hình'; if (!f) clampPos(); scroll(); };
  function applyPos(p) {
    if (!p) { wrap.style.left = wrap.style.top = ''; wrap.style.right = '18px'; wrap.style.bottom = '28px'; return; }
    wrap.style.right = wrap.style.bottom = 'auto'; wrap.style.left = p.x + 'px'; wrap.style.top = p.y + 'px';
  }
  function clampPos() {
    if (wrap.classList.contains('full') || wrap.style.left === '' || wrap.style.left === 'auto') return;
    var r = wrap.getBoundingClientRect(), x = r.left, y = r.top;
    x = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)); y = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
    wrap.style.left = x + 'px'; wrap.style.top = y + 'px';
  }
  try { var sp = JSON.parse(lsGet(LS_POS, 'null')); if (sp && isFinite(sp.x) && isFinite(sp.y)) applyPos(sp); } catch (_) {}
  var bubMoved = false;
  function dragFrom(handle, isBub) {
    handle.addEventListener('pointerdown', function (e) {
      if (wrap.classList.contains('full') || (!isBub && e.target.closest('button')) || e.button !== 0) return;
      var r = wrap.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top, sx = e.clientX, sy = e.clientY, moved = false;
      handle.setPointerCapture(e.pointerId);
      function mv(ev) {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
        moved = true;
        applyPos({ x: ev.clientX - ox, y: ev.clientY - oy }); clampPos();
      }
      function up() {
        handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
        if (moved) { var q = wrap.getBoundingClientRect(); lsSet(LS_POS, JSON.stringify({ x: Math.round(q.left), y: Math.round(q.top) })); if (isBub) bubMoved = true; }
      }
      handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
    });
  }
  dragFrom($('hd'), false); dragFrom($('bub'), true);
  $('hd').addEventListener('dblclick', function (e) { if (!e.target.closest('button')) { lsSet(LS_POS, 'null'); applyPos(null); } });
  function onResize() { clampPos(); }
  window.addEventListener('resize', onResize);

  /* ===================== ĐĂNG NHẬP ỨNG DỤNG ===================== */
  var LOGIN_DEFAULT = 'd8d2868f1afc39b1ec6142c3d82b26ce7ca6b284531737763178ae170172ab20'; // SHA-256('ideco-mkt:' + mật khẩu mặc định)
  var AUTH_NODE = 'TAOANH_CONTROL/mktAgentAuth', LS_AUTHC = 'ideco_mkt_auth_cache_v1', LS_LOGIN = 'ideco_mkt_login_v1';
  var AUTH = { hash: lsGet(LS_AUTHC, '') || LOGIN_DEFAULT, es: null };
  var locked = true;
  function authUrl() { return listDb() + '/' + AUTH_NODE + '.json'; }
  function loginHash(p) { return sha256('ideco-mkt:' + p); }
  function rememberedOk() { try { var r = JSON.parse(lsGet(LS_LOGIN, 'null')); return !!(r && r.fp === AUTH.hash && r.until > Date.now()); } catch (_) { return false; } }
  function setLocked(v, why) {
    locked = !!v;
    $('login').classList.toggle('on', locked);
    if (locked) { $('cfg').classList.remove('show'); $('kh').classList.remove('show'); $('lgErr').textContent = why || ''; setTimeout(function () { $('lgPass').focus(); }, 40); }
  }
  function authApply(v) {
    var h = v && typeof v === 'object' && /^[0-9a-f]{64}$/.test(v.hash || '') ? v.hash : LOGIN_DEFAULT;
    var changed = h !== AUTH.hash;
    AUTH.hash = h; lsSet(LS_AUTHC, h);
    if (changed && !locked && !rememberedOk()) { if (run) { run.aborted = true; if (run.pending) try { run.pending(); } catch (_) {} } setLocked(true, 'Mật khẩu đăng nhập vừa được quản trị đổi — anh nhập mật khẩu mới.'); }
  }
  async function authLoad() {
    try { var r = await fetch(authUrl(), { cache: 'no-store' }); if (r.ok) authApply(await r.json()); } catch (_) {}
  }
  function authStream() {
    try { if (AUTH.es) AUTH.es.close(); } catch (_) {}
    if (typeof EventSource === 'undefined') return;
    try { var es = new EventSource(authUrl()); AUTH.es = es; es.addEventListener('put', function () { authLoad(); }); es.addEventListener('patch', function () { authLoad(); }); } catch (_) {}
  }
  async function tryLogin() {
    var p = $('lgPass').value; if (!p) { $('lgErr').textContent = 'Nhập mật khẩu.'; return; }
    $('lgGo').disabled = true; $('lgGo').textContent = '⏳ Đang kiểm tra…';
    await authLoad();
    var h = await loginHash(p);
    $('lgGo').disabled = false; $('lgGo').textContent = '🔓 Đăng nhập';
    if (h !== AUTH.hash) { $('lgErr').textContent = 'Sai mật khẩu.'; $('lgPass').select(); return; }
    $('lgPass').value = '';
    if ($('lgRem').checked) lsSet(LS_LOGIN, JSON.stringify({ fp: AUTH.hash, until: Date.now() + 7 * 86400000 })); else localStorage.removeItem(LS_LOGIN);
    setLocked(false);
    if (catalogEntryPending) { catalogEntryPending = false; openCatalogCustomers(); }
    else $('tx').focus();
  }
  $('lgGo').onclick = tryLogin;
  $('lgPass').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryLogin(); });
  $('lgEye').onclick = function () { var i = $('lgPass'); i.type = i.type === 'password' ? 'text' : 'password'; this.textContent = i.type === 'password' ? '👁' : '🙈'; };
  $('lgMin').onclick = function () { setFull(false); showBubble(); };
  $('apSave') && ($('apSave').onclick = async function () {
    var a = $('apNew').value, b2 = $('apNew2').value, msg = $('apMsg');
    if (!cfgUnlocked) return;
    if (a.length < 6) { msg.innerHTML = '<span style="color:#dc2626">Mật khẩu mới tối thiểu 6 ký tự.</span>'; return; }
    if (a !== b2) { msg.innerHTML = '<span style="color:#dc2626">Hai lần nhập không khớp.</span>'; return; }
    var btn = this; btn.disabled = true; btn.textContent = '☁️ Đang lưu…';
    try {
      var h = await loginHash(a);
      var r = await fetch(authUrl(), { method: 'PUT', body: JSON.stringify({ hash: h, updatedAt: Date.now() }) });
      if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ')');
      var chk = await fetch(authUrl(), { cache: 'no-store' }); var v = chk.ok ? await chk.json() : null;
      if (!v || v.hash !== h) throw new Error('Máy chủ chưa xác nhận — anh bấm lưu lại.');
      lsSet(LS_LOGIN, JSON.stringify({ fp: h, until: Date.now() + 7 * 86400000 })); // máy quản trị vẫn đăng nhập
      AUTH.hash = h; lsSet(LS_AUTHC, h);
      $('apNew').value = ''; $('apNew2').value = '';
      msg.innerHTML = '<span style="color:#16a34a">✅ Đã đổi mật khẩu đăng nhập trên Firebase. Mọi máy khác phải nhập mật khẩu mới.</span>';
    } catch (e) { msg.innerHTML = '<span style="color:#dc2626">❌ ' + esc(e.message || e) + '</span>'; }
    btn.disabled = false; btn.textContent = '☁️ Lưu Firebase — đổi mật khẩu đăng nhập';
  });

  /* Cài đặt — có mật khẩu quản trị */
  var CFG_PASS_HASH = 'b8a57977041c2b2ba8baab472c1f0240a30b671a9fb027f9e4d73b52818b0b29'; // SHA-256 của mật khẩu cài đặt
  var cfgUnlocked = false;
  async function sha256(t) { var b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  function paintCfg() {
    $('lockbox').style.display = cfgUnlocked ? 'none' : 'flex';
    $('cfgin').style.display = cfgUnlocked ? 'flex' : 'none';
    if (cfgUnlocked) { ['prod', 'cust'].forEach(paintList); }
    else setTimeout(function () { $('lkPass').focus(); }, 30);
  }
  $('bCfg').onclick = function () {
    $('cBase').value = CFG.base || ''; $('cBase').readOnly = true; $('cModel').value = CFG.model || ''; $('cModel').readOnly = true; $('cKey').value = CFG.key || ''; $('cPass').value = CFG.pass || ''; $('cZch').value = 'web';
    $('sDb').value = listDb();
    $('kh').classList.remove('show');
    $('cfg').style.top = $('hd').offsetHeight + 'px';
    $('cfg').classList.toggle('show'); paintCfg();
  };
  async function tryUnlock() {
    if ((await sha256($('lkPass').value)) === CFG_PASS_HASH) { cfgUnlocked = true; $('lkPass').value = ''; $('lkErr').textContent = ''; paintCfg(); }
    else { $('lkErr').textContent = 'Sai mật khẩu.'; $('lkPass').select(); }
  }
  $('lkGo').onclick = tryUnlock;
  $('lkPass').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryUnlock(); });
  $('lkBack').onclick = $('cClose').onclick = function () { $('cfg').classList.remove('show'); };
  $('cLock').onclick = function () { cfgUnlocked = false; paintCfg(); };
  root.querySelectorAll('.tabs button').forEach(function (b) {
    b.onclick = function () {
      root.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      root.querySelectorAll('.cb .pg').forEach(function (x) { x.classList.toggle('on', x.dataset.pg === b.dataset.pg); });
    };
  });
  $('cSave').onclick = function () {
    CFG = { base: 'https://api.kie.ai/codex/v1/responses', model: 'gpt-6-2-sol', key: $('cKey').value.trim(), pass: $('cPass').value };
    window.postMessage({ type: 'IDECO_MKT_SAVE_CFG', cfg: CFG }, location.origin);
    lsSet(LS_ZCH, 'web');
    say(CFG.key ? '✅ Đã lưu. Huyền dùng AI <b>' + esc(CFG.model) + '</b> cho hỏi đáp và hiểu lệnh.' : '✅ Đã lưu. AI chính HUYỀN OPUS 5.6; dự phòng HUYỀN OPUS 5.6 · Nhanh.', 'ok');
  };

  /* ===================== DANH SÁCH THAM CHIẾU (Excel → Firebase Realtime, dùng chung mọi máy) ===================== */
  var LISTS = {
    prod: { node: 'TAOANH_CONTROL/mktAgentCatalog', ls: 'ideco_mkt_sug_cache_v1', unit: 'thuốc',
      rt: /ten thuoc|ten san pham|ten hang|biet duoc|ten sp|ten vat tu|^ten\b|^san pham$/, rm: /^ma\b|ma sp|ma san pham|ma hang|ma thuoc|ma vt|ma vat tu|^code$|^sku$/, rh: /ham luong|quy cach|dong goi/ },
    cust: { node: 'TAOANH_CONTROL/mktAgentCustomers', ls: 'ideco_mkt_cust_cache_v1', unit: 'khách hàng',
      rt: /ten khach|khach hang|ten kh\b|nha thuoc|quay thuoc|ten don vi|ten cong ty|phong kham|^ten\b|^khach$/, rm: /^ma\b|ma kh\b|ma khach|ma so|ma don vi|^code$/, rh: /nguoi lien he|lien he|dai dien|dien thoai|sdt|so dt|dia chi/, rp: /dien thoai|sdt|so dt|di dong|phone|zalo/, rl: /nguoi lien he|lien he|nguoi phu trach|phu trach|dai dien|nguoi dai dien/, rn: /nhan vien phu trach|nv phu trach|nhan vien kinh doanh|nvkd|nhan vien ban hang|nhan vien sale|^sale|^nhan vien$/ }
  };
  LISTS.prod.rg = LISTS.cust.rg = /^nhom\b|^loai\b|phan loai|nhom (hang|khach|hop tac|san pham|sp|thuoc)|loai (khach|hang|sp|san pham)/;
  Object.keys(LISTS).forEach(function (k) { var L = LISTS[k]; L.kind = k; L.items = []; L.at = 0; L.file = ''; L.state = 'idle'; L.err = ''; L.es = null; L.draft = null; L.draftFile = ''; });
  function listDb() { return String(lsGet(LS_DB, '') || DB_DEFAULT).trim().replace(/\/+$/, ''); }
  function listUrl(L) { return listDb() + '/' + L.node + '.json'; }
  function listNorm(arr) {
    if (arr && !Array.isArray(arr) && typeof arr === 'object') arr = Object.keys(arr).map(function (k) { return arr[k]; });
    return (Array.isArray(arr) ? arr : []).filter(function (x) { return x && String(x.ten || '').trim(); })
      .map(function (x) { var o = { ma: String(x.ma || '').trim(), ten: String(x.ten || '').trim(), hl: String(x.hl || '').trim(), sdt: String(x.sdt || '').trim() }; if (x.lh) o.lh = String(x.lh).trim(); if (x.nv) o.nv = String(x.nv).trim(); if (x.nhom) o.nhom = String(x.nhom).trim(); if (x.add) o.add = 1; return o; });
  }
  function listApply(L, v) {
    if (v && typeof v === 'object') { L.items = listNorm(v.items); L.at = +v.updatedAt || 0; L.file = String(v.file || ''); }
    else { L.items = []; L.at = 0; L.file = ''; }
    try { localStorage.setItem(L.ls, JSON.stringify({ items: L.items, updatedAt: L.at, file: L.file })); } catch (_) {}
    POOL = {}; paintList(L.kind);
  }
  async function listLoad(L) {
    if (!L.items.length) { L.state = 'loading'; paintList(L.kind); }
    try {
      var r = await fetch(listUrl(L), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      listApply(L, await r.json()); L.state = 'live'; L.err = '';
    } catch (e) { L.state = 'err'; L.err = String(e.message || e); }
    paintList(L.kind);
  }
  function listStream(L) {
    try { if (L.es) L.es.close(); } catch (_) {}
    if (typeof EventSource === 'undefined') return;
    try {
      var es = new EventSource(listUrl(L)); L.es = es;
      es.addEventListener('put', function (ev) { try { var m = JSON.parse(ev.data || '{}'); if (m.path === '/') { listApply(L, m.data); L.state = 'live'; paintList(L.kind); } else listLoad(L); } catch (_) {} });
      es.addEventListener('patch', function () { listLoad(L); });
    } catch (_) {}
  }
  function loadAllLists() { Object.keys(LISTS).forEach(function (k) { listLoad(LISTS[k]); }); }
  function timeStr(t) { if (!t) return ''; var d = new Date(t); return d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }
  function paintList(kind) {
    var L = LISTS[kind], dot = $('dot_' + kind), tx = $('txt_' + kind); if (!dot) return;
    dot.className = 'dot ' + (L.state === 'live' ? 'live' : L.state === 'err' ? 'err' : '');
    tx.textContent = L.state === 'err' ? ('Không kết nối được Firebase (' + L.err + ')' + (L.items.length ? ' — đang dùng bản lưu tạm ' + L.items.length + ' ' + L.unit : ''))
      : L.state === 'loading' ? 'Đang tải danh sách…'
      : (L.items.length ? ('Đang dùng chung ' + L.items.length + ' ' + L.unit + (L.file ? ' · ' + L.file : '') + (L.at ? ' · cập nhật ' + timeStr(L.at) : '')) : 'Chưa có danh sách. Tải file Excel để bắt đầu.');
    if (!L.draft) $('prev_' + kind).innerHTML = L.items.length ? tablePreview(L, L.items, 'Đang dùng (5 dòng đầu)') : '';
  }
  function tablePreview(L, items, title) {
    return '<div style="margin-top:8px;font-weight:700">' + esc(title) + '</div><div class="tbl"><div><b>' + (L.kind === 'cust' ? 'Mã KH' : 'Mã SP') + '</b><span>' + (L.kind === 'cust' ? 'Tên khách hàng' : 'Tên thuốc') + '</span></div>' +
      items.slice(0, 5).map(function (x) { return '<div><b>' + esc(x.ma || '—') + '</b><span>' + esc(x.ten) + (x.hl ? ' <span style="color:#94a3b8">· ' + esc(x.hl) + '</span>' : '') + '</span></div>'; }).join('') + '</div>';
  }
  function parseCsv(text) {
    var lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    var sep = [',', ';', '\t'].sort(function (a, b) { return (lines[0] || '').split(b).length - (lines[0] || '').split(a).length; })[0];
    return lines.map(function (l) {
      var out = [], cur = '', q = false;
      for (var i = 0; i < l.length; i++) { var c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c; }
      out.push(cur); return out;
    });
  }
  function rowsToItems(L, rows) {
    for (var h = 0; h < Math.min(15, rows.length); h++) {
      var hdr = (rows[h] || []).map(function (c) { return fold(c); });
      var it = hdr.findIndex(function (c) { return L.rt.test(c) && !L.rm.test(c); });
      if (it < 0) continue;
      var im = hdr.findIndex(function (c, i) { return i !== it && L.rm.test(c); });
      var ihs = []; hdr.forEach(function (c, i) { if (i !== it && i !== im && L.rh.test(c)) ihs.push(i); });
      var ip = L.rp ? hdr.findIndex(function (c, i) { return i !== it && i !== im && L.rp.test(c); }) : -1;
      var irn = L.rn ? hdr.findIndex(function (c, i) { return i !== it && i !== im && i !== ip && L.rn.test(c) && !/goc|truoc|cu$/.test(c); }) : -1;
      var il = L.rl ? hdr.findIndex(function (c, i) { return i !== it && i !== im && i !== ip && i !== irn && L.rl.test(c) && !/nhan vien|\bnv\b|goc|truoc/.test(c); }) : -1;
      var ig = L.rg ? hdr.findIndex(function (c, i) { return i !== it && i !== im && i !== ip && i !== irn && i !== il && L.rg.test(c); }) : -1, curGroup = '';
      var seen = {}, items = [];
      for (var i = h + 1; i < rows.length; i++) {
        var r = rows[i] || [], ten = String(r[it] == null ? '' : r[it]).replace(/\s+/g, ' ').trim();
        if (!ten) continue;
        if (/^(►|▶|>|\*)/.test(ten) || /^nhom\b/.test(fold(ten))) { curGroup = ten.replace(/^[►▶>*\s]+/, '').trim(); continue; } // dòng tiêu đề nhóm hàng → nhớ nhóm cho các dòng dưới
        var ma = im >= 0 ? String(r[im] == null ? '' : r[im]).replace(/\s+/g, ' ').trim() : '';
        var hl = ihs.slice(0, 2).map(function (j) { return String(r[j] == null ? '' : r[j]).replace(/\s+/g, ' ').trim(); }).filter(Boolean).join(' · ');
        var k = fold(ma + '|' + ten); if (seen[k]) continue; seen[k] = 1;
        var it2 = { ma: ma, ten: ten, hl: hl };
        if (il >= 0) { var lh = String(r[il] == null ? '' : r[il]).replace(/\s+/g, ' ').trim(); if (lh) it2.lh = lh; }
        if (ip >= 0) { var ph = firstPhone(r[ip]); if (ph) it2.sdt = ph; }
        if (irn >= 0) { var nv = String(r[irn] == null ? '' : r[irn]).replace(/\s+/g, ' ').trim(); if (nv) it2.nv = nv; }
        var gr = ig >= 0 ? String(r[ig] == null ? '' : r[ig]).replace(/\s+/g, ' ').trim() : ''; if (gr || curGroup) it2.nhom = gr || curGroup;
        items.push(it2);
      }
      return { items: items, hasMa: im >= 0 };
    }
    return null;
  }
  async function readListFile(L, file) {
    var X = window.XLSX || (FW() && FW().XLSX);
    if (/\.csv$/i.test(file.name) || !X) {
      if (!/\.csv$/i.test(file.name)) throw new Error('Trang chưa nạp bộ đọc Excel. Anh lưu file thành .CSV rồi tải lại.');
      return rowsToItems(L, parseCsv(await file.text()));
    }
    var wb = X.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    for (var s = 0; s < wb.SheetNames.length; s++) {
      var res = rowsToItems(L, X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[s]], { header: 1, defval: '', raw: false }));
      if (res && res.items.length) return res;
    }
    return null;
  }
  Object.keys(LISTS).forEach(function (kind) {
    var L = LISTS[kind];
    $('drop_' + kind).onclick = function () { $('file_' + kind).click(); };
    $('file_' + kind).onchange = async function () {
      var f = this.files && this.files[0]; this.value = ''; if (!f) return;
      try {
        var res = await readListFile(L, f);
        if (!res || !res.items.length) throw new Error(kind === 'cust' ? 'Không thấy cột "Tên khách hàng" (hoặc Khách hàng / Nhà thuốc) trong file.' : 'Không thấy cột "Tên thuốc" (hoặc Tên sản phẩm / Tên hàng) trong file.');
        L.draft = res.items; L.draftFile = f.name;
        $('prev_' + kind).innerHTML = '<div class="note' + (res.hasMa ? '' : ' y') + '" style="margin-top:8px">Đọc được <b>' + res.items.length + '</b> ' + L.unit + ' từ <b>' + esc(f.name) + '</b>' + (res.hasMa ? '' : ' — <b>không thấy cột mã</b>, vẫn gợi ý theo tên') + '. Bấm <b>Lưu Firebase</b> để mọi máy dùng chung.</div>' + tablePreview(L, res.items, 'Xem trước');
        $('save_' + kind).disabled = false;
      } catch (e) { $('prev_' + kind).innerHTML = '<div class="note y" style="margin-top:8px">❌ ' + esc(e.message || e) + '</div>'; $('save_' + kind).disabled = true; L.draft = null; }
    };
    $('save_' + kind).onclick = async function () {
      if (!L.draft) return;
      var b = this, prev = $('prev_' + kind), n = L.draft.length;
      b.disabled = true; b.textContent = '☁️ Đang lưu ' + n + ' dòng…';
      var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 45000);
      try {
        var body = { items: L.draft, count: n, file: L.draftFile, updatedAt: Date.now() };
        var r = await fetch(listUrl(L), { method: 'PUT', body: JSON.stringify(body), signal: ctl.signal });
        if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ')' + (r.status === 401 || r.status === 403 ? ' — rules không cho ghi nhánh này' : ''));
        // đọc lại để xác nhận đã lưu thật trên máy chủ
        var chk = await fetch(listDb() + '/' + L.node + '/count.json', { cache: 'no-store', signal: ctl.signal });
        var cnt = chk.ok ? await chk.json() : null;
        if (cnt !== n) throw new Error('Đã gửi nhưng máy chủ chưa xác nhận đủ dữ liệu (đọc lại được: ' + cnt + '/' + n + '). Anh bấm lưu lại.');
        L.draft = null; listApply(L, body); L.state = 'live'; paintList(kind);
        prev.insertAdjacentHTML('afterbegin', '<div class="note" style="margin-top:8px">✅ <b>Đã lưu xong ' + n + ' ' + L.unit + '</b> lên Firebase lúc ' + timeStr(body.updatedAt) + ' — máy chủ đã xác nhận. Mọi máy đang mở trang có gợi ý mới ngay.</div>');
        b.textContent = '✅ Đã lưu ' + n + ' ' + L.unit;
        say('✅ Đã lưu <b>' + n + '</b> ' + L.unit + ' lên Firebase (máy chủ đã xác nhận).', 'ok');
      } catch (e) {
        var msg = e.name === 'AbortError' ? 'Quá 45 giây chưa lưu được — kiểm tra mạng rồi bấm lưu lại.' : String(e.message || e);
        prev.insertAdjacentHTML('afterbegin', '<div class="note y" style="margin-top:8px">❌ ' + esc(msg) + '</div>');
        b.disabled = false; b.textContent = '☁️ Lưu Firebase (dùng chung)';
      } finally { clearTimeout(tm); }
    };
    $('file_' + kind).addEventListener('change', function () { $('save_' + kind).textContent = '☁️ Lưu Firebase (dùng chung)'; });
    $('del_' + kind).onclick = async function () {
      if (!L.items.length && !L.draft) return;
      if (!confirm('Xóa ' + (kind === 'cust' ? 'danh sách khách hàng' : 'danh sách sản phẩm') + ' trên Firebase? Mọi máy sẽ mất gợi ý từ file này.')) return;
      try { var r = await fetch(listUrl(L), { method: 'DELETE' }); if (!r.ok) throw new Error('HTTP ' + r.status); L.draft = null; $('save_' + kind).disabled = true; listApply(L, null); say('🗑 Đã xóa ' + (kind === 'cust' ? 'danh sách khách hàng.' : 'danh sách sản phẩm.'), 'ok'); }
      catch (e) { say('❌ Không xóa được: ' + esc(e.message || e), 'err'); }
    };
  });
  $('sDbSave').onclick = function () {
    var u = $('sDb').value.trim().replace(/\/+$/, '');
    if (u && !/^https:\/\/[a-z0-9.-]+(firebaseio\.com|firebasedatabase\.app)$/i.test(u)) { alert('Địa chỉ phải dạng https://<tên>.firebaseio.com hoặc …firebasedatabase.app'); return; }
    lsSet(LS_DB, u === DB_DEFAULT ? '' : u); Object.keys(LISTS).forEach(function (k) { listLoad(LISTS[k]); listStream(LISTS[k]); });
  };

  /* Nguồn gợi ý khi gõ */
  var POOL = {};
  function tpCatalog() {
    try {
      var c = JSON.parse(localStorage.getItem('fbCatalogCache_tracuu_v9_v1') || 'null');
      if (!c || !Array.isArray(c.rows) || !c.rows.length) return [];
      var cols = c.columns || Object.keys(c.rows[0]);
      var pick = function (re) { return cols.find(function (h) { return re.test(fold(h)); }); };
      var cn = pick(/ten thuoc|ten san pham|ten hang|biet duoc|^ten\b/), cm = pick(/^ma\b|ma sp|ma san pham|ma hang/), ch = pick(/ham luong/);
      if (!cn) return [];
      return c.rows.map(function (r) { return { ma: cm ? String(r[cm] || '').trim() : '', ten: String(r[cn] || '').trim(), hl: ch ? String(r[ch] || '').trim() : '', src: 'DM' }; }).filter(function (x) { return x.ten; });
    } catch (_) { return []; }
  }
  function posters() { try { var a = (0, eval)('typeof allDrugs!=="undefined"?allDrugs:[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
  function posterNames() {
    var seen = {}, out = [];
    posters().forEach(function (d) { var n = String(d.drugName || '').trim(); if (!n) return; var k = fold(n); if (seen[k]) return; seen[k] = 1; out.push({ ma: '', ten: n, hl: '', src: 'AN' }); });
    return out;
  }
  function pool(kind) {
    var P = POOL[kind]; if (P && Date.now() - P.at < 30000) return P.list;
    var src = kind === 'cust' ? LISTS.cust.items.map(function (x) { return { ma: x.ma, ten: x.ten, hl: x.hl, src: 'KH' }; })
      : kind === 'poster' ? (posterNames().length ? posterNames() : LISTS.prod.items.map(function (x) { return { ma: x.ma, ten: x.ten, hl: x.hl, src: 'DS' }; }))
      : LISTS.prod.items.map(function (x) { return { ma: x.ma, ten: x.ten, hl: x.hl, src: 'DS' }; }).concat(tpCatalog());
    var seen = {}, out = [];
    src.forEach(function (x) {
      var k = fold(x.ten + '|' + (kind === 'cust' ? x.ma : x.hl)); if (seen[k]) return; seen[k] = 1;
      x.ft = toks(x.ten + ' ' + x.hl + ' ' + x.ma); x.fn = fold(x.ten); x.fm = fold(x.ma).replace(/\s+/g, ''); out.push(x);
    });
    POOL[kind] = { list: out, at: Date.now() }; return out;
  }
  var LEAD_X = ['poster', 'chiet', 'khau', 'ck', 'bao', 'gia', 'lam', 'gom', 'co', 'anh', 'moi', 'nhat'];
  function isLead(w) { return FILLER.indexOf(w) >= 0 || LEAD_X.indexOf(w) >= 0; }
  var OPT = /^(pack|packshot|shot|3d|ke|toa|toan|etc|otc|bac|si|benh|nhan|nu|tu|van|doc|vuong|ngang|1k|2k|4k|dang|duyet|chua|khong|png|jpg|jpeg|pdf|xuat)$/;
  var CUST_CUE = /^(khach|kh|gui|nha|thuoc|nt|quay|kinh)$/;
  var AC = { show: false, list: [], sel: -1, start: 0, end: 0, kind: 'prod' };
  function acQuery() {
    var t = $('tx'), v = t.value, caret = t.selectionStart == null ? v.length : t.selectionStart;
    var before = v.slice(0, caret);
    if (/\s{2,}$/.test(before)) return null;
    var isQuote = /bao gia/.test(fold(v)) && !/poster/.test(fold(v));
    var m = before.match(/^(?:[\s\S]*(?:[,;+\n:]|\svà\s|\srồi\s))?/i), segStart = m ? m[0].length : 0;
    var seg = before.slice(segStart), re = /\S+/g, tk, list = [];
    while ((tk = re.exec(seg))) list.push({ s: segStart + tk.index, w: tk[0], f: fold(tk[0]) });
    var kind = isQuote ? 'poster' : 'prod';
    // gợi ý khách hàng khi đang gõ sau "khách hàng / KH / nhà thuốc / gửi"
    var prevSeg = fold(before.slice(Math.max(0, segStart - 30), segStart));
    var i = 0;
    for (var k = 0; k < list.length; k++) {
      if (CUST_CUE.test(list[k].f)) { kind = 'cust'; i = k + 1; }
      else if (OPT.test(list[k].f) || /%$|^\d+([.,]\d+)?%?$/.test(list[k].f) && k > 0 && /ck|khau/.test(list[k - 1].f)) { if (kind !== 'cust') i = k + 1; }
    }
    if (kind !== 'cust' && /(khach hang|khach|kh|nha thuoc|kinh gui)\s*:?\s*$/.test(prevSeg)) kind = 'cust';
    while (i < list.length && (kind === 'cust' ? /^(hang|thuoc|gui|la|ten|:)$/.test(list[i].f) : isLead(list[i].f))) i++;
    var q = list.slice(i);
    if (!q.length) return null;
    var text = q.map(function (x) { return x.w; }).join(' ');
    if (fold(text).replace(/[^a-z0-9]/g, '').length < 2) return null;
    return { q: text, start: q[0].s, end: caret, kind: kind };
  }
  function acUpdate() {
    if(pendingDraft)return acHide();
    var qq = acQuery(); if (!qq) return acHide();
    var items = pool(qq.kind); if (!items.length) return acHide();
    var qt = toks(qq.q), fq = fold(qq.q), fqc = fq.replace(/\s+/g, '');
    var res = [];
    for (var i = 0; i < items.length && res.length < 400; i++) {
      var x = items[i];
      var ok = qt.every(function (t) { return x.ft.some(function (h) { return h.indexOf(t) === 0; }); }) || (x.fm && x.fm.indexOf(fqc) === 0);
      if (!ok) continue;
      var s = (x.fm && x.fm === fqc ? 5 : 0) + (x.fn.indexOf(fq) === 0 ? 2 : 0) + (x.src === 'DS' || x.src === 'AN' ? 0.5 : 0) - x.ten.length / 200;
      res.push({ x: x, s: s });
    }
    res.sort(function (a, b) { return b.s - a.s; });
    AC.list = res.slice(0, 8).map(function (r) { return r.x; });
    if (!AC.list.length || (AC.list.length === 1 && AC.list[0].fn === fq)) return acHide();
    AC.start = qq.start; AC.end = qq.end; AC.kind = qq.kind; AC.sel = 0; AC.show = true; acRender();
  }
  var SRC_LABEL = { DS: 'DS tải lên', DM: 'Danh mục', AN: 'Có poster', KH: 'Khách hàng' };
  function acRender() {
    var ac = $('ac');
    ac.innerHTML = '<div class="h">' + (AC.kind === 'cust' ? 'Gợi ý khách hàng' : AC.kind === 'poster' ? 'Gợi ý poster đã đăng' : 'Gợi ý tên thuốc') + ' · ↑↓ chọn · Enter/Tab điền</div>' + AC.list.map(function (x, i) {
      return '<div class="it' + (i === AC.sel ? ' on' : '') + '" data-i="' + i + '">' + (x.ma ? '<code>' + esc(x.ma) + '</code>' : '') + '<span>' + esc(x.ten) + (x.hl ? ' <span style="color:#94a3b8">· ' + esc(x.hl) + '</span>' : '') + '</span><em>' + SRC_LABEL[x.src] + '</em></div>';
    }).join('');
    ac.classList.add('show');
    ac.querySelectorAll('.it').forEach(function (el) { el.onmousedown = function (e) { e.preventDefault(); acPick(AC.list[+el.dataset.i]); }; });
    var on = ac.querySelector('.it.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function acHide() { AC.show = false; AC.sel = -1; $('ac').classList.remove('show'); }
  function acPick(x) {
    if (!x) return;
    var t = $('tx'), v = t.value, after = v.slice(AC.end);
    var ins = x.ten + (/^[\s,;]/.test(after) ? '' : ', ');
    t.value = v.slice(0, AC.start) + ins + after;
    var pos = AC.start + ins.length; t.focus(); t.setSelectionRange(pos, pos);
    acHide(); autoH();
  }
  /* Đổi mã sản phẩm (VD "SP01") trong lệnh thành tên thuốc đúng */
  function resolveCodes(plan) {
    var items = pool('prod'); if (!items.length) return;
    plan.products.forEach(function (p) {
      var c = fold(p.query).replace(/\s+/g, '');
      var hit = items.find(function (x) { return x.fm && x.fm === c; });
      if (hit) { p.code = hit.ma; p.query = fold(hit.ten + (hit.hl ? ' ' + hit.hl : '')); p.queryName = hit.ten; }
    });
  }

  /* ===================== BẢNG KHÁCH HÀNG · CHỌN & GỬI ZALO ===================== */
  var KH = { sel: {}, q: '' }, khTimer = null, khQT = null;
  function khKey(x) { return (x.ma || '') + '|' + custPhone(x) + '|' + x.ten; }
  function khRows() {
    var q = fold(KH.q).trim(), qd = q.replace(/\D/g, ''), nq = fold(KH.nv || '').trim();
    var items = LISTS.cust.items;
    if (nq) items = items.filter(function (x) { var n = fold(x.nv || ''); return nq === '(chua gan)' ? !n : n.indexOf(nq) >= 0; });
    if (!q) return items;
    return items.filter(function (x) { return fold(x.ma + ' ' + x.ten + ' ' + custContact(x) + ' ' + (x.nv || '')).indexOf(q) >= 0 || (qd.length >= 3 && custPhone(x).indexOf(qd) >= 0); });
  }
  function khSelected() { return LISTS.cust.items.filter(function (x) { return KH.sel[khKey(x)]; }); }
  function khCount() { return khSelected().length; }
  var LS_KHTPL = 'ideco_mkt_kh_msg_v1';
  var KH_TPL_DEF = 'Kính gửi {lienhe} – {ten},\nIDECO xin gửi {xungho} báo giá thuốc mới nhất. Cần tư vấn thêm, {xungho} nhắn lại giúp IDECO nhé. Cảm ơn {xungho} đã luôn đồng hành cùng IDECO!';
  function paintPrev() {
    var t = $('khCap').value, sel = xIsOn() ? xSelRows().map(xCust) : khSelected(), c = sel[0];
    var on = !!t.trim() && !!c;
    $('khPrev').classList.toggle('on', on);
    if (on) $('khPrev').textContent = '👁 Xem trước — ' + c.ten + ':\n' + personalize(t, c);
  }
  function paintCool() {
    var cool = coolLeft(), n = khCount();
    $('khCool').classList.toggle('on', cool > 0);
    $('khCool').textContent = cool > 0 ? '⏳ Đang nghỉ chống spam Zalo: còn ' + mmss(cool) + ' mới được chọn & gửi lượt tiếp (tối đa ' + ZMAX + ' khách/lịch, chia nhóm 15 và nghỉ ' + ZCOOL_SEC + ' giây giữa các lượt).' : '';
    $('khSend').disabled = !n || !!run;
    $('khSend').textContent = run ? '⏳ Huyền đang làm việc…' : cool > 0 ? '⏳ Chờ ' + mmss(cool) : 'Soạn tin Zalo' + (n ? ' (' + n + ' khách)' : '');
    $('khAll').disabled = false;
    $('khCnt').textContent = 'Đã chọn ' + n + '/' + ZMAX + ' · ' + (KH.nv ? khRows().length + '/' : '') + LISTS.cust.items.length + ' khách' + (KH.nv ? ' của NV “' + KH.nv + '”' : '');
    paintPrev();
    if (cool > 0 && !khTimer) khTimer = setInterval(function () { if (!$('kh').classList.contains('show')) return; var was = coolLeft(); paintCool(); if (was <= 0) { clearInterval(khTimer); khTimer = null; paintKH(); } }, 1000);
  }
  function paintKH() {
    if (!$('kh') || !$('kh').classList.contains('show')) return;
    khApplyEdits(LISTS.cust.items); khPaintEdit(); khNvList();
    var rows = khRows(), log = sentLog(), today = new Date().toDateString(), cool = coolLeft();
    $('khBody').innerHTML = rows.slice(0, 3000).map(function (x) {
      var k = khKey(x), ph = custPhone(x), on = !!KH.sel[k], t = log[ph], dis = !ph;
      return '<tr data-k="' + esc(k) + '" class="' + (on ? 'sel ' : '') + (dis ? 'dis' : '') + '"><td><input type="checkbox"' + (on ? ' checked' : '') + (dis || cool > 0 ? ' disabled' : '') + '></td><td class="m">' + esc(x.ma || '—') + '</td><td class="ed' + (khChg(x, 'ten') ? ' chg' : '') + '" data-f="ten">' + esc(x.ten) + (x.add ? ' <span style="color:#16a34a;font-size:10px">(thêm tay)</span>' : '') + '</td><td class="ed' + (khChg(x, 'lh') ? ' chg' : '') + '" data-f="lh">' + (esc(custContact(x)) || '<i style="color:#94a3b8">+ thêm</i>') + '</td><td class="p ed' + (khChg(x, 'sdt') ? ' chg' : '') + '" data-f="sdt">' + (ph ? esc(ph) : '<i style="color:#dc2626">thiếu SĐT</i>') + '</td><td class="ed' + (khChg(x, 'nv') ? ' chg' : '') + '" data-f="nv" style="color:#1d4ed8;white-space:nowrap">' + (esc(x.nv || '') || '<i style="color:#94a3b8">+ gán</i>') + '</td><td class="s' + (t && new Date(t).toDateString() === today ? ' today' : '') + '">' + (t ? timeStr(t) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:18px">' + (LISTS.cust.items.length ? 'Không có khách khớp tìm kiếm / NV phụ trách' : 'Chưa có danh sách — ⚙ Cài đặt → 👥 Khách hàng để tải Excel, hoặc bấm ➕ Thêm khách') + '</td></tr>';
    $('khAll').checked = rows.length > 0 && rows.filter(function (x) { return custPhone(x); }).slice(0, ZMAX).every(function (x) { return KH.sel[khKey(x)]; });
    paintCool();
  }
  function khToggle(k, on) {
    if (coolLeft() > 0) return;
    if (on && !KH.sel[k] && khCount() >= ZMAX) { $('khCnt').textContent = '⚠️ Tối đa ' + ZMAX + ' khách mỗi lượt'; $('khCnt').style.color = '#dc2626'; setTimeout(function () { $('khCnt').style.color = ''; paintCool(); }, 1600); return false; }
    if (on) KH.sel[k] = 1; else delete KH.sel[k];
    return true;
  }
  /* Sửa trực tiếp ô Khách hàng / Người liên hệ / SĐT → lưu Firebase */
  var KHED = []; // [{id:{ma,ten,sdt}, ch:{ten,lh,sdt}, ref:item}]
  function khEditOf(x) { return KHED.find(function (e) { return e.ref === x; }); }
  function khChg(x, f) { var e = khEditOf(x); return !!(e && f in e.ch); }
  function khFix(x) { var lh = x.lh != null ? x.lh : custContact(x); x.hl = [lh, x.sdt].filter(Boolean).join(' · '); }
  function khApplyEdits(items) {
    KHED.forEach(function (e) {
      if (items.indexOf(e.ref) < 0) {
        var m = items.find(function (x) { return (x.ma || '') === e.id.ma && x.ten === e.id.ten && custPhone(x) === e.id.sdt; }) ||
          items.find(function (x) { return (x.ma || '') === e.id.ma && x.ten === e.id.ten; }) ||
          (e.id.sdt ? items.find(function (x) { return custPhone(x) === e.id.sdt && fold(x.ten) === fold(e.id.ten); }) : null);
        if (!m) return; e.ref = m;
      }
      var x = e.ref, ch = e.ch;
      if ('ten' in ch) x.ten = ch.ten;
      if ('lh' in ch) x.lh = ch.lh;
      if ('sdt' in ch) x.sdt = ch.sdt;
      if ('nv' in ch) { if (ch.nv) x.nv = ch.nv; else delete x.nv; }
      if ('lh' in ch || 'sdt' in ch) { if (x.lh == null) x.lh = custContact(x); khFix(x); }
    });
  }
  function khNvList() {
    var c = {}, none = 0; LISTS.cust.items.forEach(function (x) { if (x.nv) c[x.nv] = (c[x.nv] || 0) + 1; else none++; });
    var html = Object.keys(c).sort().map(function (n) { return '<option value="' + esc(n) + '">' + c[n] + ' khách</option>'; }).join('') + (none ? '<option value="(chưa gán)">' + none + ' khách</option>' : '');
    if ($('khNvL').innerHTML !== html) $('khNvL').innerHTML = html;
  }
  function khPaintEdit() {
    var n = KHED.length; $('khEdit').classList.toggle('on', n > 0);
    if (n) $('khEditTx').innerHTML = '✏️ Đã sửa <b>' + n + '</b> khách (ô vàng) — chưa lưu.';
  }
  function khStartEdit(td, x) {
    if (td.querySelector('input')) return;
    var f = td.getAttribute('data-f'), cur = f === 'ten' ? x.ten : f === 'lh' ? custContact(x) : f === 'nv' ? (x.nv || '') : custPhone(x);
    td.innerHTML = '<input type="text"' + (f === 'sdt' ? ' inputmode="tel" placeholder="VD 0932064151"' : f === 'nv' ? ' list="khNvL" placeholder="Tên NV phụ trách"' : '') + '>';
    var inp = td.querySelector('input'); inp.value = cur; inp.focus(); inp.select();
    var done = false;
    function finish(save) {
      if (done) return; done = true;
      if (save) {
        var v = inp.value.replace(/\s+/g, ' ').trim();
        if (f === 'sdt') { var ph = firstPhone(v); if (!ph) { done = false; inp.style.borderColor = '#dc2626'; inp.title = 'Số điện thoại chưa đúng'; $('khEditMsg').innerHTML = '<span style="color:#dc2626">SĐT chưa đúng (VD 0932064151).</span>'; $('khEdit').classList.add('on'); inp.focus(); return; } v = ph; }
        if (f === 'ten' && !v) { done = false; inp.focus(); return; }
        if (f === 'nv') { var exist = Object.keys(LISTS.cust.items.reduce(function (o, i) { if (i.nv) o[i.nv] = 1; return o; }, {})).find(function (n) { return fold(n) === fold(v); }); if (exist) v = exist; }
        if (v !== cur) {
          var oldK = khKey(x), e = khEditOf(x);
          if (!e) { e = { id: { ma: x.ma || '', ten: x.ten, sdt: custPhone(x) }, ch: {}, ref: x }; KHED.push(e); }
          e.ch[f] = v; khApplyEdits(LISTS.cust.items);
          var newK = khKey(x); if (KH.sel[oldK] && oldK !== newK) { delete KH.sel[oldK]; KH.sel[newK] = 1; }
          $('khEditMsg').innerHTML = '';
        }
      }
      // chỉ vẽ lại ô này (không vẽ lại cả bảng để cú bấm sang ô khác không bị mất)
      var tr = td.closest('tr'), ph = custPhone(x);
      td.classList.toggle('chg', khChg(x, f));
      td.innerHTML = f === 'nv' ? (esc(x.nv || '') || '<i style="color:#94a3b8">+ gán</i>') : f === 'ten' ? esc(x.ten) + (x.add ? ' <span style="color:#16a34a;font-size:10px">(thêm tay)</span>' : '') : f === 'lh' ? (esc(custContact(x)) || '<i style="color:#94a3b8">+ thêm</i>') : (ph ? esc(ph) : '<i style="color:#dc2626">thiếu SĐT</i>');
      if (tr) { tr.setAttribute('data-k', khKey(x)); tr.classList.toggle('dis', !ph); var cb = tr.querySelector('input[type=checkbox]'); if (cb) cb.disabled = !ph || coolLeft() > 0; }
      khPaintEdit(); paintCool();
    }
    inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); } });
    inp.addEventListener('blur', function () { finish(true); });
    inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
  }
  $('khEditUndo').onclick = async function () { KHED = []; $('khEditMsg').innerHTML = ''; await listLoad(LISTS.cust); paintKH(); };
  $('khEditSave').onclick = async function () {
    if (!KHED.length) return;
    var b = this, msg = $('khEditMsg'); b.disabled = true; b.textContent = '☁️ Đang lưu…';
    try {
      var L = LISTS.cust;
      await listLoad(L); // lấy bản mới nhất (máy khác có thể vừa thêm) rồi áp các ô đã sửa
      khApplyEdits(L.items);
      var lost = KHED.filter(function (e) { return L.items.indexOf(e.ref) < 0; });
      var dupPh = KHED.filter(function (e) { return 'sdt' in e.ch && L.items.some(function (x) { return x !== e.ref && custPhone(x) === e.ch.sdt; }); });
      if (dupPh.length) throw new Error('SĐT ' + dupPh.map(function (e) { return e.ch.sdt; }).join(', ') + ' đã thuộc khách khác trong danh sách.');
      var items = L.items.slice();
      var body = { items: items, count: items.length, file: L.file || 'Danh sách khách hàng', updatedAt: Date.now() };
      var r = await fetch(listUrl(L), { method: 'PUT', body: JSON.stringify(body) });
      if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ')');
      var chk = await fetch(listDb() + '/' + L.node + '/updatedAt.json', { cache: 'no-store' });
      if ((chk.ok ? await chk.json() : null) !== body.updatedAt) throw new Error('Máy chủ chưa xác nhận — anh bấm lưu lại.');
      var n = KHED.length - lost.length, names = KHED.filter(function (e) { return lost.indexOf(e) < 0; }).map(function (e) { return e.ref.ten; });
      KHED = []; listApply(L, body); L.state = 'live';
      msg.innerHTML = '<span style="color:#16a34a;font-weight:800">✅ Đã lưu ' + n + ' khách' + (lost.length ? ' · ' + lost.length + ' khách không còn trên Firebase (máy khác đã xoá)' : '') + '</span>';
      say('✅ Đã cập nhật Firebase cho ' + n + ' khách: ' + esc(names.join(', ')) + '. Mọi máy dùng chung dữ liệu mới.', 'ok');
      paintKH(); $('khEdit').classList.add('on'); $('khEditTx').innerHTML = ''; setTimeout(function () { if (!KHED.length) { msg.innerHTML = ''; khPaintEdit(); } }, 4000);
    } catch (e) { msg.innerHTML = '<span style="color:#dc2626">❌ ' + esc(e.message || e) + '</span>'; }
    b.disabled = false; b.textContent = '💾 Lưu thay đổi lên Firebase';
  };
  $('khBody').addEventListener('click', function (e) {
    var tdE = e.target.closest('td.ed');
    if (tdE && e.target.type !== 'checkbox') { var trE = tdE.closest('tr[data-k]'); var kx = trE && trE.getAttribute('data-k'); var xx = LISTS.cust.items.find(function (i) { return khKey(i) === kx; }); if (xx) khStartEdit(tdE, xx); return; }
    var tr = e.target.closest('tr[data-k]'); if (!tr || tr.classList.contains('dis')) return;
    var k = tr.getAttribute('data-k'), want = !KH.sel[k];
    if (e.target.type === 'checkbox') want = e.target.checked;
    if (khToggle(k, want) === false && e.target.type === 'checkbox') e.target.checked = false;
    tr.classList.toggle('sel', !!KH.sel[k]); var cb = tr.querySelector('input'); if (cb) cb.checked = !!KH.sel[k];
    paintCool();
  });
  $('khAll').onchange = function () {
    var rows = khRows().filter(function (x) { return custPhone(x); });
    if (this.checked) { for (var i = 0; i < rows.length && khCount() < ZMAX; i++) KH.sel[khKey(rows[i])] = 1; }
    else rows.forEach(function (x) { delete KH.sel[khKey(x)]; });
    paintKH();
  };
  $('khClear').onclick = function () { KH.sel = {}; paintKH(); };
  $('khCap').value = lsGet(LS_KHTPL, KH_TPL_DEF);
  $('khCap').addEventListener('input', function () { lsSet(LS_KHTPL, this.value); paintPrev(); });
  root.querySelectorAll('.khcaph button[data-ins]').forEach(function (b) {
    b.onclick = function () {
      var ta = $('khCap');
      if (b.id === 'khTplDef') ta.value = KH_TPL_DEF;
      else { var st = ta.selectionStart == null ? ta.value.length : ta.selectionStart, en = ta.selectionEnd == null ? st : ta.selectionEnd; ta.value = ta.value.slice(0, st) + b.dataset.ins + ta.value.slice(en); var pos = st + b.dataset.ins.length; ta.focus(); ta.setSelectionRange(pos, pos); }
      lsSet(LS_KHTPL, ta.value); paintPrev();
    };
  });
  $('khQ').addEventListener('input', function () { KH.q = this.value; clearTimeout(khQT); khQT = setTimeout(paintKH, 150); });
  $('khNv').addEventListener('input', function () { KH.nv = this.value; lsSet('ideco_mkt_kh_nv_v1', this.value); clearTimeout(khQT); khQT = setTimeout(paintKH, 150); });
  $('khNv').value = KH.nv = lsGet('ideco_mkt_kh_nv_v1', '') || '';
  $('khReload').onclick = async function () { this.disabled = true; await listLoad(LISTS.cust); this.disabled = false; paintKH(); };
  $('khAddT').onclick = function () { $('khAdd').classList.toggle('on'); if ($('khAdd').classList.contains('on')) $('khTen').focus(); };
  $('khCancel').onclick = function () { $('khAdd').classList.remove('on'); };
  $('khSave').onclick = async function () {
    var ten = $('khTen').value.replace(/\s+/g, ' ').trim(), lh = $('khLh').value.replace(/\s+/g, ' ').trim(), sdt = firstPhone($('khSdt').value), ma = $('khMa').value.trim();
    var msg = $('khMsg');
    if (!ten) { msg.innerHTML = '<span style="color:#dc2626">Nhập tên khách hàng.</span>'; return; }
    if (!sdt) { msg.innerHTML = '<span style="color:#dc2626">Số điện thoại chưa đúng (VD 0932064151).</span>'; return; }
    var b = this; b.disabled = true; b.textContent = '☁️ Đang lưu…';
    try {
      var L = LISTS.cust;
      await listLoad(L); // lấy bản mới nhất trên Firebase rồi mới bổ sung (không ghi đè dữ liệu máy khác vừa thêm)
      var dup = L.items.find(function (x) { return custPhone(x) === sdt; });
      if (dup) throw new Error('Số ' + sdt + ' đã có: ' + dup.ten + (dup.ma ? ' (' + dup.ma + ')' : ''));
      var item = { ma: ma || ('KH-THEM-' + String(Date.now()).slice(-6)), ten: ten, lh: lh, sdt: sdt, hl: [lh, sdt].filter(Boolean).join(' · '), add: 1 };
      var items = L.items.concat([item]);
      var body = { items: items, count: items.length, file: L.file || 'Danh sách khách hàng', updatedAt: Date.now() };
      var r = await fetch(listUrl(L), { method: 'PUT', body: JSON.stringify(body) });
      if (!r.ok) throw new Error('Firebase từ chối ghi (HTTP ' + r.status + ')');
      var chk = await fetch(listDb() + '/' + L.node + '/count.json', { cache: 'no-store' });
      if ((chk.ok ? await chk.json() : null) !== items.length) throw new Error('Máy chủ chưa xác nhận — anh bấm lưu lại.');
      listApply(L, body); L.state = 'live';
      if (khCount() < ZMAX) KH.sel[khKey(item)] = 1;
      ['khTen', 'khLh', 'khSdt', 'khMa'].forEach(function (id) { $(id).value = ''; });
      msg.innerHTML = '';
      $('khAdd').classList.remove('on');
      KH.q = ''; $('khQ').value = '';
      paintKH();
      say('✅ Đã thêm khách <b>' + esc(ten) + '</b> (' + esc(sdt) + ') vào danh sách trên Firebase' + (KH.sel[khKey(item)] ? ' và đã tích chọn' : '') + '.', 'ok');
      var row = $('khBody').querySelector('tr[data-k="' + khKey(item).replace(/"/g, '\\"') + '"]'); if (row) { row.scrollIntoView({ block: 'center' }); row.style.outline = '2px solid #16a34a'; }
    } catch (e) { msg.innerHTML = '<span style="color:#dc2626">❌ ' + esc(e.message || e) + '</span>'; }
    b.disabled = false; b.textContent = '💾 Lưu Firebase (bổ sung)';
  };
  /* 2.17.2 — trong Huyền KPI Mobile: khung chat / chọn poster / khách hàng LUÔN mở toàn màn hình; chỉ thu nhỏ khi anh bấm ⤡ hoặc nút thu nhỏ. */
  function setFull(on) { if (HOST_MOBILE && !MOB_SMALL) on = true; wrap.classList.toggle('full', !!on); wrap.classList.toggle('mob', HOST_MOBILE); $('bFull').textContent = on ? '⤡' : '⤢'; $('bFull').title = on ? 'Thu về khung nhỏ' : 'Mở rộng toàn màn hình'; if (!on) clampPos(); }
  function closeKH() { $('kh').classList.remove('show'); if (!KH.wasFull) setFull(false); xStopTimer(); }
  function openKH() {
    $('cfg').classList.remove('show'); $('sp').classList.remove('show');
    KH.wasFull = wrap.classList.contains('full'); if (!KH.wasFull) setFull(true);
    $('kh').style.top = $('hd').offsetHeight + 'px';
    $('kh').classList.add('show');
    if (!LISTS.cust.items.length) listLoad(LISTS.cust).then(paintKH);
    paintKH(); if (xIsOn()) xOpen(); else setTimeout(function () { $('khQ').focus(); }, 30);
  }
  /* 💊 Danh sách thuốc → chọn tối đa 6 → tạo poster tự động + tự đăng */
  var SP = { sel: {}, q: '', order: [], purpose: lsGet('ideco_mkt_sp_purpose_v1', 'poster') === 'quote' ? 'quote' : 'poster' }, spQT = 0;
  var LS_QSEL = 'ideco_mkt_quote_products_v1';
  function spMax() { return SP.purpose === 'quote' ? 8 : MAX_RUN; }
  function quoteSel() { try { var a = JSON.parse(lsGet(LS_QSEL, '[]')); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
  function spSetPurpose(p) {
    if (run) return;
    if (SP.purpose !== p) { SP.sel = {}; SP.order = []; }
    SP.purpose = p; lsSet('ideco_mkt_sp_purpose_v1', p); spWarn('');
    if (p === 'quote') quoteSel().forEach(function (q) { var x = LISTS.prod.items.find(function (i) { return spKey(i) === q.k || i.ten === q.ten; }); if (x && SP.order.length < 8 && !SP.sel[spKey(x)]) { SP.sel[spKey(x)] = x; SP.order.push(spKey(x)); } });
    $('spMP').classList.toggle('on', p === 'poster'); $('spMQ').classList.toggle('on', p === 'quote');
    $('spHint').textContent = p === 'quote' ? 'Chọn 1–8 thuốc → khung báo giá tự theo số ảnh (1·2·4·6·8) → sang 👥 chọn khách gửi' : 'Thuốc đã có poster sẽ báo trùng';
    paintSP();
  }
  function spKey(x) { return (x.ma || '') + '|' + x.ten; }
  function spExisting(x) {
    var fn = fold(x.ten); if (!fn) return null;
    var all = posters(), fh = fold(x.hl || '');
    var hit = all.find(function (d) { return fold(d.drugName) === fn; }) ||
      all.find(function (d) { var dn = fold(d.drugName); return dn.length >= 4 && (dn.indexOf(fn) === 0 || fn.indexOf(dn) === 0) && (dn.match(/\d+/g) || []).join() === (fn.match(/\d+/g) || []).join(); });
    return hit ? hit.drugName : null;
  }
  function spRows() {
    var q = fold(SP.q), it = LISTS.prod.items;
    return q ? it.filter(function (x) { return fold((x.ma || '') + ' ' + x.ten + ' ' + (x.hl || '')).indexOf(q) >= 0; }) : it;
  }
  function spWarn(html) { var w = $('spWarn'); w.innerHTML = html || ''; w.classList.toggle('on', !!html); }
  function spPaintInfo() {
    $('spAction').textContent=mode==='auto'?'Tự tạo và đăng':mode==='review'?'Duyệt trước khi đăng':'Chỉ tạo';
    $('spEdit').hidden=SP.purpose!=='poster';
    $('spDc').closest('label').style.display=SP.purpose==='poster'?'':'none';
    $('spClose').textContent=SP.purpose==='poster'&&SP.order.length?'Qua chat':'Đóng';
    previewRates();
    var n = SP.order.length;
    $('spCnt').textContent = 'Đã chọn ' + n + '/' + spMax() + ' · ' + LISTS.prod.items.length + ' thuốc' + (SP.purpose === 'quote' && n ? ' → khung ' + quoteFrame(n) + ' ảnh' : '');
    $('spGo').disabled = !n || !!run;
    $('spGo').textContent = run ? '⏳ Huyền đang làm việc… (xong mới chọn tiếp)' : SP.purpose === 'quote' ? '📄 Tiếp: chọn khách hàng & gửi Zalo' + (n ? ' (báo giá ' + n + ' thuốc · khung ' + quoteFrame(n) + ' ảnh)' : '') : '🎨 Tạo poster' + (n ? ' (' + n + ' SP)' : '');
    $('spPick').innerHTML = SP.order.map(function (k) { var x = SP.sel[k]; return '<span class="chip" data-k="' + esc(k) + '" style="border:1px solid #fda4af;background:#fff1f2;color:#9f1239;border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:700;cursor:pointer" title="Bấm để bỏ">' + esc(x.ten) + ' ✕</span>'; }).join('');
  }
  function paintSP() {
    if (!$('sp').classList.contains('show')) return;
    var rows = spRows();
    $('spBody').innerHTML = rows.slice(0, 3000).map(function (x) {
      var k = spKey(x), on = !!SP.sel[k], ex = spExisting(x);
      return '<tr data-k="' + esc(k) + '" class="' + (on ? 'sel' : '') + '"><td><input type="checkbox"' + (on ? ' checked' : '') + (run ? ' disabled' : '') + '></td><td class="m">' + esc(x.ma || '—') + '</td><td><b>' + esc(x.ten) + '</b></td><td style="color:#64748b">' + esc(x.hl || '') + '</td><td>' + (ex ? '<span style="color:#b45309;font-weight:700">⚠️ Đã có: ' + esc(ex) + '</span>' : '<span style="color:#16a34a">Chưa có</span>') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:18px">' + (LISTS.prod.items.length ? 'Không có thuốc khớp tìm kiếm' : 'Chưa có danh sách — ⚙ Cài đặt → 💊 Sản phẩm để tải Excel (Mã SP · Tên thuốc)') + '</td></tr>';
    spPaintInfo();
  }
  function spToggle(x, want) {
    var k = spKey(x);
    if (run) { spWarn('⏳ Huyền đang tạo poster — tạo xong mới cho chọn lượt tiếp.'); return false; }
    if (!want) { delete SP.sel[k]; SP.order = SP.order.filter(function (o) { return o !== k; }); spWarn(''); return true; }
    if (SP.sel[k]) return true;
    if (SP.order.length >= spMax()) { spWarn(SP.purpose === 'quote' ? '⚠️ Báo giá tối đa <b>8 ảnh</b> (8 thuốc).' : '⚠️ Mỗi lịch tối đa <b>' + MAX_RUN + ' sản phẩm</b>. Tạo xong lượt này rồi chọn tiếp.'); return false; }
    var ex = spExisting(x);
    if (SP.purpose === 'quote') {
      if (SP.order.some(function (o) { return fold(SP.sel[o].ten) === fold(x.ten); })) { spWarn('⚠️ Tên <b>' + esc(x.ten) + '</b> đã được chọn rồi.'); return false; }
      SP.sel[k] = x; SP.order.push(k); spWarn(ex ? '' : 'ℹ️ <b>' + esc(x.ten) + '</b> chưa có poster — khi gửi Huyền sẽ tự tạo & đăng poster trước rồi mới làm báo giá.'); return true;
    }
    if (ex && !$('spRe').checked) { spWarn('⚠️ <b>' + esc(x.ten) + '</b> đã có poster trong ứng dụng: “' + esc(ex) + '”. Anh chọn tên thuốc khác, hoặc tích “Cho tạo lại poster đã có” nếu muốn làm lại.'); return false; }
    var dupSel = SP.order.find(function (o) { return fold(SP.sel[o].ten) === fold(x.ten); });
    if (dupSel) { spWarn('⚠️ Tên <b>' + esc(x.ten) + '</b> đã được chọn rồi.'); return false; }
    SP.sel[k] = x; SP.order.push(k); spWarn(ex ? 'ℹ️ Sẽ tạo lại poster cho <b>' + esc(x.ten) + '</b> (đã có “' + esc(ex) + '”).' : ''); return true;
  }
  $('spBody').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-k]'); if (!tr) return;
    var k = tr.getAttribute('data-k'), x = LISTS.prod.items.find(function (i) { return spKey(i) === k; }); if (!x) return;
    var want = e.target.type === 'checkbox' ? e.target.checked : !SP.sel[k];
    spToggle(x, want);
    tr.classList.toggle('sel', !!SP.sel[k]); var cb = tr.querySelector('input'); if (cb) cb.checked = !!SP.sel[k];
    spPaintInfo();
  });
  $('spPick').addEventListener('click', function (e) { var c = e.target.closest('[data-k]'); if (!c || run) return; var x = SP.sel[c.getAttribute('data-k')]; if (x) { spToggle(x, false); paintSP(); } });
  $('spClear').onclick = function () { if (run) return; SP.sel = {}; SP.order = []; spWarn(''); paintSP(); };
  $('spQ').addEventListener('input', function () { SP.q = this.value; clearTimeout(spQT); spQT = setTimeout(paintSP, 150); });
  $('spReload').onclick = async function () { this.disabled = true; await listLoad(LISTS.prod); this.disabled = false; paintSP(); };
  function closeSP() { $('sp').classList.remove('show'); if (!SP.wasFull) setFull(false); }
  function openSP() {
    $('cfg').classList.remove('show'); $('kh').classList.remove('show');
    SP.wasFull = wrap.classList.contains('full'); if (!SP.wasFull) setFull(true);
    $('sp').style.top = $('hd').offsetHeight + 'px';
    $('sp').classList.add('show');
    if (!LISTS.prod.items.length) listLoad(LISTS.prod).then(paintSP);
    spSetPurpose(SP.purpose); setTimeout(function () { $('spQ').focus(); }, 30);
  }
  $('bSP').onclick = function () { if ($('sp').classList.contains('show')) closeSP(); else openSP(); };
  $('spClose').onclick = function(){posterChoice(true);};
  /* 2.17.1 — bấm ĐÚNG nút khung "N Ảnh" trên tab TẠO BÁO GIÁ: khớp theo SỐ (không phụ thuộc chữ hoa/thường, dấu, biểu tượng),
     rồi kiểm tra nút đã sáng; chưa sáng thì bấm lại. */
  async function setQuoteFrame(n) {
    var btns = Array.prototype.slice.call(P.querySelectorAll('#quotation .mode-btn'));
    if (!btns.length) btns = Array.prototype.slice.call(P.querySelectorAll('#quotation button')).filter(function (b) { return /\d\s*(anh|hinh)\b/.test(fold(b.textContent || '')); });
    function num(b) {
      var m = fold(b.textContent || '').match(/(\d+)\s*(anh|hinh|poster)?/);
      if (m) return +m[1];
      m = ((b.getAttribute('onclick') || '') + ' ' + (b.getAttribute('data-mode') || '') + ' ' + (b.getAttribute('data-count') || '')).match(/(\d+)/);
      return m ? +m[1] : null;
    }
    var mb = btns.find(function (b) { return num(b) === n; });
    if (!mb) return { ok: false, why: 'không thấy nút "' + n + ' Ảnh"' + (btns.length ? ' (trang có: ' + btns.map(function (b) { return b.textContent.trim(); }).join(', ') + ')' : '') };
    var hasActive = btns.some(function (b) { return b.classList.contains('active'); });
    var on = function () { return mb.classList.contains('active') || mb.getAttribute('aria-pressed') === 'true'; };
    for (var t = 0; t < 3 && !on(); t++) {
      await click(mb, n + ' Ảnh');
      for (var i = 0; i < 15 && !on(); i++) await sleep(100);
    }
    return { ok: on() || !hasActive, why: on() || !hasActive ? '' : 'đã bấm "' + mb.textContent.trim() + '" nhưng khung chưa đổi' };
  }
  function quoteFrame(n) { return [1, 2, 4, 6, 8].find(function (x) { return x >= n; }) || 8; }
  /* v2.6.6: nút một chạm ngay ở DANH MỤC SẢN PHẨM của website.
     Không thay đổi code gốc của trang: bar được chèn trước gallery, và chỉ đọc selectedImages.
     Ảnh đã chọn được chốt lại theo ID trước khi mở Huyền để tránh gửi nhầm poster. */
  var catalogBar = null, catalogBarTimer = null, catalogEntryPending = false, catalogDraft = null;
  function catalogSelection() {
    try {
      var arr = (0, eval)('typeof selectedImages!=="undefined"?selectedImages:[]');
      if (!Array.isArray(arr)) return [];
      return arr.map(function (x) { return { id: x && x.id, name: String(x && (x.drugName || x.name) || '') }; })
        .filter(function (x) { return x.id !== undefined && x.id !== null; });
    } catch (_) { return []; }
  }
  function catalogSameIds(a, b) {
    return a.length === b.length && a.every(function (x) { return b.some(function (y) { return String(y.id) === String(x.id); }); });
  }
  function restoreCatalogDraft() {
    if (!catalogDraft || !catalogDraft.length) throw new Error('Không có poster được chọn trong Danh mục.');
    if (catalogDraft.length > 8) throw new Error('Báo giá hỗ trợ tối đa 8 poster/lượt.');
    var now = catalogSelection();
    if (catalogSameIds(now, catalogDraft)) return;
    var available = posters();
    for (var i = 0; i < catalogDraft.length; i++) {
      if (!available.some(function (x) { return String(x.id) === String(catalogDraft[i].id); })) {
        throw new Error('Poster “' + catalogDraft[i].name + '” không còn trong Danh mục. Anh tải lại trang và chọn lại.');
      }
    }
    try { (0, eval)('clearAllSelections()'); }
    catch (_) { throw new Error('Không thể đặt lại ảnh đã chọn. Anh mở Danh mục và chọn lại.'); }
    catalogDraft.forEach(function (x) { (0, eval)('toggleImageSelection(' + JSON.stringify(x.id) + ')'); });
    if (!catalogSameIds(catalogSelection(), catalogDraft)) throw new Error('Không khôi phục được đủ poster đã chọn. Huyền chưa gửi báo giá để tránh sai ảnh.');
  }
  function openCatalogCustomers() {
    var selected = catalogDraft || catalogSelection();
    if (!selected.length) {
      say('⚠️ Anh hãy tích chọn 1–8 poster trong <b>Danh mục sản phẩm</b> trước khi gửi Zalo.', 'warn');
      return;
    }
    if (selected.length > 8) {
      say('⚠️ Đã chọn ' + selected.length + ' poster; chỉ hỗ trợ tối đa <b>8 poster/lượt</b>. Anh bỏ bớt ảnh.', 'warn');
      return;
    }
    $('khWhat').value = 'catalog';
    openKH();
    say('🖼 <b>Đã giữ ' + selected.length + ' poster</b> để làm báo giá (khung <b>' + quoteFrame(selected.length) + ' ảnh</b>): ' +
      selected.map(function (x) { return esc(x.name || 'Poster ' + x.id); }).join(' · ') +
      '.<br>👥 Anh tích chọn khách hàng rồi bấm <b>Soạn tin Zalo</b>.', 'ok');
  }
  function startCatalogQuote() {
    if (run) { showPanel(); say('Huyền đang thực hiện công việc khác. Anh hoàn tất công việc đó trước khi gửi báo giá.', 'warn'); return; }
    var selected = catalogSelection();
    if (!selected.length) { showPanel(); say('Anh chưa tích chọn poster trong Danh mục sản phẩm.', 'warn'); return; }
    if (selected.length > 8) { showPanel(); say('Tối đa 8 poster/lượt; anh bỏ bớt ảnh rồi bấm lại.', 'warn'); return; }
    catalogDraft = selected;
    showPanel();
    if (locked) { catalogEntryPending = true; $('lgErr').textContent = 'Đăng nhập Huyền để tiếp tục gửi ' + selected.length + ' poster đã chọn.'; $('lgPass').focus(); return; }
    openCatalogCustomers();
  }
  function updateCatalogBar() {
    var gallery = $p('#galleryContainer');
    if (!gallery) { if (catalogBar) catalogBar.style.display = 'none'; return; }
    if (!catalogBar) {
      catalogBar = P.createElement('div');
      catalogBar.id = 'ideco-catalog-quote-action';
      catalogBar.setAttribute('role', 'group');
      catalogBar.setAttribute('aria-label', 'Tạo báo giá và gửi Zalo bằng Huyền Marketing');
      catalogBar.style.cssText = 'position:relative;z-index:15;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:12px 0;padding:12px 14px;border-radius:14px;background:linear-gradient(105deg,#fff1f2,#fff 65%);border:1px solid #fecdd3;box-shadow:0 6px 20px rgba(127,29,29,.08);font-family:system-ui,-apple-system,Segoe UI,sans-serif;';
      var info = P.createElement('div'); info.style.cssText = 'flex:1;min-width:170px;color:#881337;';
      var name = P.createElement('b'); name.textContent = '📦 Poster đã chọn: '; name.style.cssText = 'display:block;font-size:14px;';
      var detail = P.createElement('small'); detail.dataset.idecoQuoteInfo = '1'; detail.style.cssText = 'display:block;font-size:12px;margin-top:3px;color:#475569';
      info.append(name, detail);
      var button = P.createElement('button'); button.type = 'button'; button.dataset.idecoQuoteStart = '1';
      button.textContent = '📨 Tạo báo giá & gửi Zalo';
      button.style.cssText = 'border:0;border-radius:11px;background:linear-gradient(120deg,#be123c,#ea580c);color:#fff;padding:11px 17px;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 5px 14px rgba(225,29,72,.22);';
      button.addEventListener('click', startCatalogQuote);
      catalogBar.append(info,button);
    }
    if (catalogBar.parentNode !== gallery.parentNode || catalogBar.nextSibling !== gallery) gallery.parentNode.insertBefore(catalogBar, gallery);
    var n = catalogSelection().length;
    var d = catalogBar.querySelector('[data-ideco-quote-info]');
    if (d) d.textContent = n ? ('Đã chọn ' + n + ' poster · Khung báo giá ' + quoteFrame(n) + ' ảnh' + (n > 8 ? ' · Quá giới hạn' : '')) : 'Tích 1–8 ảnh trong Danh mục để lập báo giá';
    var btn = catalogBar.querySelector('[data-ideco-quote-start]');
    if (btn) { btn.disabled = !n || n > 8 || !!run; btn.style.opacity = btn.disabled ? '.55' : '1'; btn.style.cursor = btn.disabled ? 'not-allowed' : 'pointer'; }
    catalogBar.style.display = gallery.getClientRects().length ? 'flex' : 'none';
  }
  function updateCatalogBarLater() { setTimeout(updateCatalogBar, 150); }
  P.addEventListener('click', updateCatalogBarLater, true);
  P.addEventListener('change', updateCatalogBarLater, true);
  catalogBarTimer = setInterval(function () { if (P.visibilityState !== 'hidden') updateCatalogBar(); }, 1800);
  updateCatalogBarLater();
  $('spMP').onclick = function () { spSetPurpose('poster'); };
  $('spMQ').onclick = function () { spSetPurpose('quote'); };
  $('spGo').onclick = function () {
    if (run || !SP.order.length) return;
    if (SP.purpose === 'quote') {
      lsSet(LS_QSEL, JSON.stringify(SP.order.map(function (k) { return { k: k, ten: SP.sel[k].ten }; })));
      closeSP(); $('khWhat').value = 'list'; openKH();
      say('💊 Đã chọn <b>' + SP.order.length + ' thuốc</b> cho báo giá (khung ' + quoteFrame(SP.order.length) + ' ảnh). Anh tích khách hàng (tối đa ' + ZMAX + ') rồi bấm <b>Soạn tin Zalo</b>.', 'ok');
      return;
    }
    posterChoice(false);
  };
  // Keep IDs separate from editable instructions. Never infer recipients from a display name.
  var pendingDraft = null;
  function validRate(v) {
    var s=String(v).trim().replace(/\s*%$/, '').replace(',', '.');
    if (!/^\d{1,2}(?:\.\d+)?$/.test(s)) throw Error('Chiết khấu phải từ 0 đến dưới 100%. Ví dụ: CK 12,5%.');
    return String(Number(s));
  }
  function draftRates(items, note, base) {
    var common=base.trim()?validRate(base):null, specific={}, shared=false;
    var line=spelledPct(fold(note.replace(/\n/g,'; '))).replace(/(chiet khau|\bck) (?:khac|moi|xuong|thanh|len|la|cho luot nay)\b/g,'$1');
    if (/(?:chiet khau|\bck|giam gia|\bgiam|khuyen mai|\bkm)\s*(?:(?:moi|la|muc|con|ap dung|chi|[:=])\s*)*(?:[-+]\s*\d|\d{3,}\s*%)/.test(line)) throw Error('Mức CK không hợp lệ. Vui lòng dùng số từ 0 đến dưới 100%.');
    // Mask product names before reading percentages, including strengths like 8%.
    var names=[];
    items.forEach(function(x,i){[x.ten,x.ma].forEach(function(n){if(n)names.push({s:fold(n),i:i});});});
    names.sort(function(a,b){return b.s.length-a.s.length;});
    names.forEach(function(n){
      var re=new RegExp('(^|[^a-z0-9])'+n.s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^a-z0-9])','g');
      line=line.replace(re,function(_,prefix){return prefix+'§'+n.i+'§';});
    });
    line.split(/,(?!\d)|;|\s+va\s+(?=§)|\s+(?=§\d+§\s*(?:ck|chiet khau|giam))/).forEach(function(part){
      if(/(?:chiet khau|\bck)\s*[:=]?\s*\d{3,}\b/.test(part))throw Error('Chiết khấu phải dưới 100%.');
      var d=findDisc(part), bare=part.match(/^\s*(?:§\d+§\s*[:=]?\s*)?(\d+(?:[.,]\d+)?)\s*%\s*$/);
      if (!d && !bare) return;
      if (d && findDisc(part.replace(d.raw,''))) throw Error('Hãy tách từng mức CK bằng dấu chấm phẩy và ghi rõ tên sản phẩm.');
      var v=validRate(d?d.v:bare[1]), refs=part.match(/§\d+§/g)||[];
      if (!refs.length || /\b(tat ca|chung|ca hai|ca 2|deu)\b/.test(part)) {
        if(shared && common!==v) throw Error('Có nhiều mức CK chung. Hãy ghi tên từng sản phẩm trước mức CK.');
        shared=true; common=v;
      } else refs.forEach(function(ref){
        var i=Number(ref.slice(1,-1));
        if(specific[i]!=null && specific[i]!==v)throw Error('Có hai mức CK cho '+items[i].ten+'.');
        specific[i]=v;
      });
    });
    return items.map(function(x,i){return specific[i]==null?common:specific[i];});
  }
  function previewRates(){
    var items=SP.order.map(function(k){return SP.sel[k];});
    var el=$('spRates');
    try {
      var rates=draftRates(items,$('spNote').value,$('spDc').value);
      el.textContent=rates.some(function(v){return v!=null;})?items.map(function(x,i){return x.ten+' · '+(rates[i]==null?'theo bảng':rates[i]+'%');}).join('   /   '):'';
      el.style.color='#08634f';
    }catch(e){el.textContent=e.message;el.style.color='#b91c1c';}
  }
  $('spNote').oninput=$('spDc').oninput=previewRates;
  function resetDraft(){
    pendingDraft=null; $('draftBar').hidden=true; $('tx').value=''; autoH();
  }
  $('draftCancel').onclick=function(){resetDraft();$('tx').focus();};
  function stageDraft(d,body){
    pendingDraft=d;
    $('draftBar').hidden=false;
    $('draftKind').textContent=d.items?'Nháp poster · Sửa yêu cầu bên dưới':'Nháp Zalo · Chỉ gửi nội dung dưới dòng tên';
    var t=$('tx'); t.value=d.head+'\n'+body; acHide(); autoH(); t.focus(); t.setSelectionRange(t.value.length,t.value.length);
  }
  function posterChoice(toChat){
    if(run||locked)return;
    if(!SP.order.length || SP.purpose!=='poster'){closeSP();return;}
    var items=SP.order.map(function(k){return Object.assign({},SP.sel[k]);});
    var d={items:items,base:$('spDc').value.trim(),redo:$('spRe').checked};
    var note=$('spNote').value.trim();
    d.head='Tạo poster: '+items.map(function(x){return x.ten+(x.ma?' ['+x.ma+']':'');}).join(' · ')+(d.base?' | CK gốc lượt này '+d.base.replace(/%$/,'')+'%':'');
    if(toChat){closeSP();stageDraft(d,note);}else launchPoster(d,note);
  }
  function launchPoster(d,note){
    if(run||locked)return;
    var dup=d.items.filter(function(x){return spExisting(x);});
    if(dup.length&&!d.redo){draftError('Đã có poster '+dup.map(function(x){return x.ten;}).join(', ')+'. Hãy chọn “Cho tạo lại poster đã có” trong bảng sản phẩm.');return;}
    var rates;
    try{rates=draftRates(d.items,note,d.base);}catch(e){draftError(e.message);return;}
    var plan=parseLocal('tạo poster '+note);
    plan.products=d.items.map(function(x,i){return {query:x.ten,catName:x.ten,catHl:x.hl||'',catMa:x.ma||'',discount:rates[i]};});
    plan.raw=d.head+'\n'+note; plan.note=note;
    // Keep the amount for each product in its own price block.
    if(rates.some(function(v){return v!=null;})){
      plan.note=note.split(/,(?!\d)|[;\n]/).map(function(chunk){
        var t=chunk.trim(), n=fold(t);
        var amount=findDisc(spelledPct(n).replace(/(chiet khau|\bck) (?:khac|moi|xuong|thanh|len|la|cho luot nay)\b/g,'$1'));
        if(!amount&&!/^\d+(?:[.,]\d+)?\s*%$/.test(n)&&!d.items.some(function(x){return n.startsWith(fold(x.ten))&&/%/.test(n);}))return t;
        d.items.forEach(function(x){[x.ten,x.ma].forEach(function(name){if(name)t=t.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),'');});});
        return t.replace(/(?:chiết khấu|chiet khau|\bck|giảm giá|giam gia|giảm|giam|khuyến mãi|khuyen mai|\bkm)\s*(?:(?:khác|khac|mới|moi|là|la|mức|muc|thành|thanh|lên|len|xuống|xuong|[:=])\s*)*\d+(?:[.,]\d+)?\s*(?:%|phần trăm|phan tram)?/gi,'').replace(/\d+(?:[.,]\d+)?\s*%/g,'').trim();
      }).filter(Boolean).join(', ');
    }
    if(/(?:chỉ tạo|không đăng|chưa đăng|đừng đăng|khoan đăng)/i.test(note))plan.publish='create';
    else if(!/duyệt|xem trước|đăng/i.test(note))plan.publish=null;
    if($('sp').classList.contains('show'))closeSP();
    if(pendingDraft===d)resetDraft();
    say(esc(plan.raw),'u');
    SP.order=[];SP.sel={};$('spDc').value=$('spNote').value='';$('spRe').checked=false;
    runPosterPlan(plan);
  }
  function draftError(text){
    if($('sp').classList.contains('show'))spWarn(esc(text));else say(esc(text),'warn');
  }
  function customerChoice(excel){
    var targets=excel?xSelRows().filter(function(r){return !(XC.st[r.sdt]&&XC.st[r.sdt].s==='queued');}).map(xCust):khSelected();
    var input=$(excel?'xWhat':'khWhat'), what=input.value;
    var when=!excel&&$('khSchedule').checked?$('khWhen').value:'';
    var head='Gửi Zalo · '+input.options[input.selectedIndex].text+(when?' · '+when.replace('T',' ')+' (VN)':'')+' · '+targets.map(function(x){return x.ten+' ('+(custPhone(x)||x.ma||'thiếu SĐT')+')';}).join(', ');
    return {head:head,targets:targets,excel:excel,what:what,when:when,scheduled:!excel&&$('khSchedule').checked,
      source:JSON.stringify(what==='list'?quoteSel():what==='free'?(LAST_FREE&&LAST_FREE.url):what==='catalog'?(catalogDraft||catalogSelection()):catalogSelection())};
  }
  function stageCustomers(){
    if(run||locked){closeKH();return;}
    var d=customerChoice(xIsOn());
    d.targets=d.targets.map(function(x){return Object.assign({},x);});
    closeKH();
    if(d.targets.length)stageDraft(d,$('khCap').value.trim());
  }
  function submitDraft(){
    var d=pendingDraft,t=$('tx').value;
    if(t!==d.head&&!t.startsWith(d.head+'\n')){draftError('Dòng danh sách đã thay đổi. Mở lại bảng chọn để đổi danh sách hoặc bấm Hủy nháp.');return;}
    var body=t.slice(d.head.length).trim();
    if(d.items){launchPoster(d,body);return;}
    var current=customerChoice(d.excel);
    if(JSON.stringify(d)!==JSON.stringify(current)){draftError('Thông tin gửi đã thay đổi. Vui lòng chọn lại khách rồi chuyển qua Chat.');return;}
    if(d.scheduled&&!(Date.parse(d.when+':00+07:00')>Date.now()+2000)){draftError('Hãy chọn lại giờ gửi trong tương lai.');return;}
    resetDraft();
    if(d.excel)xLaunch(0,body);else sendSelected(body);
  }
  $('bKH').onclick = function () { if ($('kh').classList.contains('show')) closeKH(); else openKH(); };
  $('khClose').onclick = stageCustomers;
  var NEXT_POSTER_SEND_AT = 0,posterScheduleRequests={},posterLastQueueId='';
  function mkt1Queue(action,payload){return new Promise(function(resolve,reject){
    var id=crypto.randomUUID();var tm=setTimeout(function(){delete posterScheduleRequests[id];reject(Error('Extension chưa phản hồi. Nhấn F5 tải lại trang báo giá rồi gửi lại (kiểm tra 📋 lịch trước để tránh trùng).'));},30000);
    posterScheduleRequests[id]=function(r){clearTimeout(tm);if(r?.ok)resolve(r.result);else reject(Error(r?.error||'Không lưu được lịch.'));};
    window.postMessage({type:'IDECO_MKT_QUEUE_REQ',id:id,action:action,payload:payload||{}},location.origin);
  });}
  window.addEventListener('message',function(e){if(e.source!==window||e.origin!==location.origin||e.data?.type!=='IDECO_MKT_QUEUE_RESP')return;var fn=posterScheduleRequests[e.data.id];if(fn){delete posterScheduleRequests[e.data.id];fn(e.data.r);}});
  $('khSchedule').onchange=function(){ $('khWhen').disabled=!this.checked; };
  $('khReport').onclick=async function(){
    try{var a=await mkt1Queue('list');if(!a.length){say('Chưa có lịch Zalo nào được lưu.');return;}
      var block=say('<b>📅 HUYỀN AGENT · LỊCH GỬI POSTER/ZALO</b><br>'+a.map(function(j){
        var c=j.counts||{};return '<div style="margin:8px 0;border-top:1px solid #ddd;padding:8px 0"><b>'+esc(j.label||'Gửi poster')+'</b><br>'+esc(new Date(j.sendAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}))+' · '+esc(j.status)+'<br>✅ '+(c.ok||0)+' · ❌ '+(c.failed||0)+' · ⚠️ Chưa rõ '+(c.uncertain||0)+(c.skipped?' · ⏭ Bỏ qua trùng '+c.skipped:'')+' · Chưa xử lý '+(c.notSent||0)+
        (j.progress?'<br>🔄 '+esc(j.progress.step||''):'')+
        '<div>'+((j.results||[]).map(function(r){return '<div>'+esc(r.name)+' — '+esc(r.status)+(r.reason?' · '+esc(r.reason):'')+(r.status==='uncertain'&&!['pending','sending'].includes(j.status)?' <button data-confirm-not="'+esc(j.id)+'" data-i="'+r.index+'">Đã kiểm tra: chưa gửi</button>':'')+'</div>';}).join(''))+'</div>'+ (j.error?'<br>⚠️ '+esc(j.error):'')+'<div class="ch">'+(['pending','sending'].includes(j.status)?'<button data-mktcancel="'+esc(j.id)+'">Dừng</button>':'')+(j.status==='missed'?'<button data-mktresume="'+esc(j.id)+'">Gửi bù</button>':'')+(c.failed||c.notSent?'<button class="p" data-mktretry="'+esc(j.id)+'">🔁 Gửi lại khách lỗi</button>':'')+(!['pending','sending'].includes(j.status)?'<button data-mktrestart="'+esc(j.id)+'" data-n="'+((j.total||0))+'" title="Tạo đợt mới gửi lại TẤT CẢ khách của lịch này từ đầu">🔄 Gửi lại từ đầu</button>':'')+'</div></div>';}).join(''),'warn');
      block.querySelectorAll('[data-mktrestart]').forEach(function(b){b.onclick=async function(){if(!confirm('Gửi lại TỪ ĐẦU cho tất cả '+(b.dataset.n||'')+' khách của lịch này?\nKhách đã nhận rồi sẽ nhận thêm 1 lần nữa.'))return;b.disabled=true;try{var job=await mkt1Queue('restart',{id:b.dataset.mktrestart});say('🔄 Đã tạo đợt gửi lại từ đầu: '+esc(job.label),'ok');}catch(e){b.disabled=false;say(esc(e.message),'err');}};});
      block.querySelectorAll('[data-mktcancel]').forEach(function(b){b.onclick=async function(){await mkt1Queue('cancel',{id:b.dataset.mktcancel});say('Đã yêu cầu dừng.','warn');b.disabled=true;};});
      block.querySelectorAll('[data-mktresume]').forEach(function(b){b.onclick=async function(){await mkt1Queue('resume',{id:b.dataset.mktresume});say('Đã tạo lịch gửi bù.','ok');b.disabled=true;};});
      block.querySelectorAll('[data-mktretry]').forEach(function(b){b.onclick=async function(){try{var job=await mkt1Queue('retry',{id:b.dataset.mktretry});say('Đã tạo đợt gửi lại '+esc(job.label),'ok');b.disabled=true;}catch(e){say(esc(e.message),'err');}};});
      block.querySelectorAll('[data-confirm-not]').forEach(function(b){b.onclick=async function(){if(!confirm('Anh đã kiểm tra hội thoại Zalo và xác nhận CHƯA gửi cho khách này?'))return;await mkt1Queue('markNotSent',{id:b.dataset.confirmNot,index:Number(b.dataset.i)});b.disabled=true;say('Đã đánh dấu chưa gửi. Có thể chọn gửi lại khách lỗi.','ok');};});
    }catch(e){say('Không đọc được lịch gửi: '+esc(e.message||e),'err');}
  };
  $('khSend').onclick = stageCustomers;
  function sendSelected(caption) {
    var targets=khSelected();
    if(run){say('Huyền đang thực hiện lượt gửi trước. Vui lòng đợi báo cáo cuối đợt.','warn');return;}
    if(!targets.length){say('Chưa chọn khách hàng để gửi Zalo.','warn');return;}
    var when=0;
    if($('khSchedule').checked){
      var raw=$('khWhen').value;
      when=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)?Date.parse(raw+':00+07:00'):NaN;
      if(!Number.isFinite(when)||when<Date.now()+2000){say('⚠️ Hãy chọn thời điểm tương lai (giờ Việt Nam) để hẹn gửi.','warn');return;}
    }
    NEXT_POSTER_SEND_AT=when||Date.now();
    // Không tự loại khách thiếu SĐT ra khỏi báo cáo. Huyền sẽ ghi rõ lỗi và gửi tiếp khách khác.
    closeKH();
    if(coolLeft()>0)say('⏳ Huyền tự chờ '+mmss(coolLeft())+' rồi bắt đầu gửi; không cần bấm lại.','warn');
    runPreset($('khWhat').value,targets,caption);
  };
  async function runPreset(what, targets, caption) {
    if (run) return;
    if (what === 'quote') { var cnt = 0; try { cnt = (0, eval)('selectedImages.length'); } catch (_) {} if (!cnt) { say('Chưa có <b>bảng báo giá</b> để gửi. Anh làm báo giá trước, VD: <code>Làm báo giá Hapacol 650, Zeskin</code>, rồi mở 👥 chọn khách và bấm gửi.', 'warn'); return; } }
    if (what === 'catalog') {
      var chosenPosters = catalogDraft || catalogSelection();
      if (!chosenPosters.length) { say('Chưa chọn poster trong <b>Danh mục sản phẩm</b>. Anh tích 1–8 poster rồi bấm nút <b>Tạo báo giá & gửi Zalo</b>.', 'warn'); return; }
      if (chosenPosters.length > 8) { say('Báo giá hỗ trợ tối đa 8 poster. Anh bỏ bớt ảnh rồi thực hiện lại.', 'warn'); return; }
      catalogDraft = chosenPosters.slice();
    }
    if (what === 'list' && !quoteSel().length) { say('Chưa chọn thuốc cho báo giá. Anh mở 💊 → chọn <b>📄 Làm báo giá</b> → tích 1–8 thuốc → bấm Tiếp.', 'warn'); openSP(); spSetPurpose('quote'); return; }
    if (what === 'free' && !LAST_FREE) { say('Chưa có ảnh tự do vừa tạo trong phiên này. Anh tạo ảnh trước, VD: <code>Tạo ảnh tự do: …</code>', 'warn'); return; }
    say(esc('📨 Gửi ' + (what === 'list' ? 'báo giá ' + quoteSel().length + ' thuốc (' + quoteSel().map(function (q) { return q.ten; }).join(', ') + ')' : what === 'catalog' ? 'báo giá từ ' + ((catalogDraft && catalogDraft.length) || 0) + ' poster đã chọn trong Danh mục' : what === 'quote' ? 'báo giá đang có' : 'ảnh tự do vừa tạo') + ' qua Zalo cho ' + targets.length + ' khách đã chọn: ' + targets.slice(0, 12).map(function (t) { return t.ten; }).join(', ') + (targets.length > 12 ? ' … và ' + (targets.length - 12) + ' khách khác' : '')) + (caption ? '<br>Thư đi kèm (mẫu): <i>' + esc(caption).replace(/\n/g, '<br>') + '</i>' : ''), 'u');
    run = { aborted: false, alerts: [], toasts: [], pending: null, queueOk: false };
    setBusy(true); paintCool();
    var un = frameEl() ? hookRun() : function () {};
    forceAuto = true; PRESET_TARGETS = targets; PRESET_CH = 'web'; // Nút 'Thiết lập & gửi Zalo tự động' LUÔN dùng Zalo Web, không dừng hỏi chọn kênh.
    try {
      PRESET_CAPTION = caption || '';
      if (what === 'list') {
        var qs = quoteSel(), oldM = mode; mode = 'auto';
        try { await execQuote('làm báo giá ' + qs.map(function (q) { return q.ten; }).join(', ') + ' gửi qua zalo'); }
        finally { mode = oldM; }
        lsSet(LS_QSEL, '[]');
      }
      else if (what === 'catalog') {
        var oldM2 = mode; mode = 'auto';
        try { restoreCatalogDraft(); await execQuote('gửi báo giá này qua zalo', true); }
        finally { mode = oldM2; }
      }
      else if (what === 'quote') await execQuote('gửi báo giá này qua zalo');
      else {
        var du = LAST_FREE.dataUrl || await imageUrlToDataUrl(LAST_FREE.url); LAST_FREE.dataUrl = du;
        { say('📨 Gửi ảnh qua <b>Zalo Web</b> cho ' + targets.length + ' khách — ⚡ lần lượt, tự bấm gửi.'); await sendJobsZalo(targets.map(function (c) { return { c: c, phone: custPhone(c), dataUrl: du }; }), caption, 'Anh_IDECO_'); }
      }
      KH.sel = {};
    } catch (e) { if (e.abort) say('⏹ Đã dừng.', 'warn'); else say('❌ ' + esc(e.message || e), 'err'); }
    finally { if (what === 'catalog') catalogDraft = null; forceAuto = false; PRESET_TARGETS = null; PRESET_CAPTION = null; un(); run = null; setBusy(false); if (coolLeft() > 0) say('⏳ Nghỉ chống spam <b>' + ZCOOL_SEC + ' giây</b> — sau ' + mmss(coolLeft()) + ' anh mở 👥 để chọn & gửi lượt tiếp.', 'warn'); }
  }

  /* ===================== 📥 CHIẾN DỊCH EXCEL (v2.15) =====================
     Tải Excel: Tên khách hàng · Đại diện pháp luật · Điện thoại · Địa chỉ → bảng tích chọn → gửi poster/báo giá + thư đi kèm.
     Extension tự gửi theo lượt (≤10 khách/lượt, nghỉ 20–30 giây giữa 2 khách, nghỉ ~10 phút giữa 2 lượt, ≤80 khách/ngày),
     tự chờ sang ngày sau khi đủ hạn mức, khách bị chặn / lỗi thì ghi báo cáo và bỏ qua, chạy tới khi HẾT danh sách. */
  var CAMP = null, CAMP_MAX = 3000, CAMP_PERSONAL_MAX = 100;
  var LS_XROWS = 'ideco_mkt_xc_rows_v1', LS_XSET = 'ideco_mkt_xc_set_v1', LS_XSRC = 'ideco_mkt_kh_src_v1';
  var XC = { rows: [], file: '', sel: {}, q: '', st: {}, camps: [], timer: 0, dup: 0 };
  function xIsOn() { return !!XC && $('kh').classList.contains('xmode'); }
  function xKey(r) { return r.sdt || ('x' + r.i); }
  function xCust(r) { return { ma: '', ten: r.ten, lh: r.dd || '', dd: r.dd || '', dc: r.dc || '', sdt: r.sdt, xc: 1 }; }
  function xSelRows() { if (!XC) return []; return XC.rows.filter(function (r) { return XC.sel[xKey(r)] && r.sdt; }); }
  function xLoad() { try { var o = JSON.parse(lsGet(LS_XROWS, 'null')); if (o && Array.isArray(o.rows)) { XC.rows = o.rows; XC.file = o.file || ''; XC.dup = o.dup || 0; XC.sel = {}; (o.sel || []).forEach(function (k) { XC.sel[k] = 1; }); } } catch (_) {} }
  function xSave() { lsSet(LS_XROWS, JSON.stringify({ file: XC.file, dup: XC.dup, rows: XC.rows, sel: Object.keys(XC.sel) })); }
  function xPhone(v) {
    var d = String(v == null ? '' : v).replace(/\D/g, '');
    if (/^[35789]\d{8}$/.test(d)) d = '0' + d; // Excel lưu số → mất số 0 đầu
    return firstPhone(d) || firstPhone(v);
  }
  function xParse(rows) {
    var RD = /dai dien|phap luat|giam doc|chu (nha thuoc|doanh nghiep|so huu|co so|cua hang)|nguoi dung dau/,
      RT = /ten (khach|kh\b|cong ty|doanh nghiep|nha thuoc|don vi|cua hang|co so|quay)|^khach hang$|^ten$|^nha thuoc$|^cong ty$|^doanh nghiep$|^don vi$/,
      RP = /dien thoai|^sdt|so dt|phone|di dong|zalo|^dt\b|lien lac/, RA = /dia chi|address|tru so/;
    var start = -1, ci = { t: 0, d: 1, p: 2, a: 3 };
    for (var h = 0; h < Math.min(15, rows.length); h++) {
      var hdr = (rows[h] || []).map(function (c) { return fold(c); });
      var id = hdr.findIndex(function (c) { return RD.test(c); });
      var it = hdr.findIndex(function (c, i) { return i !== id && RT.test(c) && !RD.test(c); });
      var ip = hdr.findIndex(function (c, i) { return i !== id && i !== it && RP.test(c); });
      var ia = hdr.findIndex(function (c, i) { return i !== id && i !== it && i !== ip && RA.test(c); });
      if (it >= 0 && ip >= 0) { start = h + 1; ci = { t: it, d: id, p: ip, a: ia }; break; }
    }
    if (start < 0) { // không có dòng tiêu đề → theo thứ tự cột A–D: Tên KH · Đại diện · Điện thoại · Địa chỉ
      start = rows.findIndex(function (r) { return r && xPhone(r[2]); }); if (start < 0) return null;
    }
    var out = [], seen = {}, dup = 0, cell = function (r, i) { return i >= 0 && r[i] != null ? String(r[i]).replace(/\s+/g, ' ').trim() : ''; };
    for (var i = start; i < rows.length; i++) {
      var r = rows[i] || [], ten = cell(r, ci.t), raw = cell(r, ci.p);
      if (!ten && !raw) continue;
      var ph = xPhone(raw);
      if (ph && seen[ph]) { dup++; continue; } if (ph) seen[ph] = 1;
      out.push({ i: out.length + 1, ten: ten || ('Khách ' + raw), dd: cell(r, ci.d), sdt: ph, raw: raw, dc: cell(r, ci.a) });
    }
    return out.length ? { rows: out, dup: dup } : null;
  }
  async function xRead(file) {
    if (/\.csv$/i.test(file.name)) return xParse(parseCsv(await file.text()));
    var X = window.XLSX || (FW() && FW().XLSX);
    if (!X) X = await loadLib('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'XLSX');
    var wb = X.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    for (var s = 0; s < wb.SheetNames.length; s++) {
      var res = xParse(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[s]], { header: 1, defval: '', raw: false }));
      if (res) return res;
    }
    return null;
  }
  /* ---- trạng thái gửi theo SĐT (lấy từ các chiến dịch trong Extension) ---- */
  var XST = { ok: ['✅ Đã gửi', 'ok'], partial: ['✅ Đã gửi ảnh (lời nhắn chưa xác nhận)', 'ok'], skipped: ['⏭ Đã gửi trước đó', 'ok'], blocked: ['⛔ Bị chặn / không có Zalo', 'bad'], failed: ['❌ Không gửi được', 'bad'], invalid: ['❌ SĐT sai', 'bad'], uncertain: ['⚠️ Chưa rõ — kiểm tra Zalo', 'wait'], queued: ['⏳ Trong hàng chờ', 'wait'] };
  function xBuildSt() {
    var st = {};
    XC.camps.slice().reverse().forEach(function (c) { // cũ → mới: chiến dịch mới ghi đè
      (c.results || []).forEach(function (r) { if (r.phone) st[r.phone] = { s: r.status, at: r.at, why: r.reason }; });
      (c.queued || []).forEach(function (p) { if (p) st[p] = { s: 'queued' }; });
    });
    XC.st = st;
  }
  async function xRefresh() {
    try { XC.camps = await mkt1Queue('campList'); } catch (_) { return; }
    xBuildSt(); if ($('kh').classList.contains('show') && xIsOn()) { paintX(); xPaintProg(); }
  }
  function xStopTimer() { if (XC.timer) { clearInterval(XC.timer); XC.timer = 0; } }
  function xOpen() { paintX(); xRefresh(); xStopTimer(); XC.timer = setInterval(function () { if (!$('kh').classList.contains('show') || !xIsOn()) return xStopTimer(); xRefresh(); }, 6000); }
  function xSetSrc(src) {
    var on = src === 'x';
    $('kh').classList.toggle('xmode', on); $('xsX').classList.toggle('on', on); $('xsC').classList.toggle('on', !on);
    lsSet(LS_XSRC, on ? 'x' : 'c');
    if (on) xOpen(); else { xStopTimer(); paintKH(); }
    paintPrev();
  }
  function xRows() {
    var q = fold(XC.q).trim(), qd = q.replace(/\D/g, '');
    if (!q) return XC.rows;
    return XC.rows.filter(function (r) { return fold(r.ten + ' ' + r.dd + ' ' + r.dc).indexOf(q) >= 0 || (qd.length >= 3 && String(r.sdt || r.raw).replace(/\D/g, '').indexOf(qd) >= 0); });
  }
  function xSettings() {
    var n = function (id, lo, hi, d) { var v = Math.round(+$(id).value); v = isFinite(v) && $(id).value !== '' ? Math.min(hi, Math.max(lo, v)) : d; $(id).value = v; return v; };
    var tm = function (id, d) { var m = /^(\d{1,2}):(\d{2})/.exec($(id).value || ''); return m ? Math.min(1440, (+m[1]) * 60 + (+m[2])) : d; };
    var s = { batch: n('xB', 1, 10, 10), gapMin: n('xG1', 10, 600, 20), gapMax: n('xG2', 10, 600, 30), restMin: n('xR', 1, 180, 10), daily: n('xD', 1, 80, 80), startM: tm('xS', 450), endM: tm('xE', 1260) };
    if (s.gapMax < s.gapMin) { s.gapMax = s.gapMin; $('xG2').value = s.gapMax; }
    if (s.endM === 0) s.endM = 1440;
    if (s.endM <= s.startM + 29) { s.startM = 450; s.endM = 1260; $('xS').value = '07:30'; $('xE').value = '21:00'; }
    lsSet(LS_XSET, JSON.stringify(s));
    return s;
  }
  function xLoadSettings() {
    try { var s = JSON.parse(lsGet(LS_XSET, 'null')); if (!s) return; var hm = function (m) { m = Math.min(1439, m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
      $('xB').value = s.batch; $('xG1').value = s.gapMin; $('xG2').value = s.gapMax; $('xR').value = s.restMin; $('xD').value = s.daily; $('xS').value = hm(s.startM); $('xE').value = hm(s.endM); } catch (_) {}
  }
  function xEstimate() {
    var s = xSettings(), n = xSelRows().length;
    if (!n) { $('xEst').textContent = 'Tích chọn khách để xem ước tính thời gian chạy.'; return; }
    var batches = Math.ceil(n / s.batch), days = Math.ceil(n / s.daily);
    var perBatchMin = (s.batch * ((s.gapMin + s.gapMax) / 2 + 25)) / 60; // ~25 giây thao tác Zalo mỗi khách
    var per = Math.min(n, s.batch); perBatchMin = (per * ((s.gapMin + s.gapMax) / 2 + 25)) / 60;
    $('xEst').textContent = '≈ ' + n + ' khách → ' + batches + ' lượt' + (batches > 1 ? ' × ' + s.batch + ' khách (mỗi lượt ~' + Math.max(1, Math.round(perBatchMin)) + ' phút, nghỉ ' + s.restMin + ' phút giữa 2 lượt)' : ' (~' + Math.max(1, Math.round(perBatchMin)) + ' phút)') + ' · ' + (days > 1 ? 'chạy ' + days + ' ngày (tối đa ' + s.daily + ' khách/ngày), tự chạy tiếp sang ngày sau' : 'xong trong ngày') + '.';
  }
  function paintX() {
    var rows = xRows(), st = XC.st;
    $('xBody').innerHTML = rows.slice(0, 3000).map(function (r) {
      var k = xKey(r), on = !!XC.sel[k], x = r.sdt && st[r.sdt], q = x && x.s === 'queued', dis = !r.sdt || q, lab = x ? XST[x.s] || [x.s, ''] : null;
      return '<tr data-k="' + esc(k) + '" class="' + (on && !dis ? 'sel ' : '') + (dis ? 'dis' : '') + '"><td><input type="checkbox"' + (on && !dis ? ' checked' : '') + (dis ? ' disabled' : '') + '></td><td class="s">' + r.i + '</td><td class="m" style="max-width:220px;white-space:normal">' + esc(r.ten) + '</td><td>' + esc(r.dd || '') + '</td><td class="p">' + (r.sdt ? esc(r.sdt) : '<i style="color:#dc2626">' + (r.raw ? 'sai: ' + esc(r.raw) : 'thiếu SĐT') + '</i>') + '</td><td class="ad">' + esc(r.dc || '') + '</td>' +
        '<td class="xs ' + (lab ? lab[1] : '') + '" title="' + esc(x && x.why || '') + '">' + (lab ? lab[0] + (x.at ? ' ' + timeStr(x.at) : '') : (r.sdt ? '' : '—')) + '</td><td class="xd"><button data-xdel="' + esc(k) + '" title="Xóa dòng này khỏi danh sách">🗑</button></td></tr>';
    }).join('') || '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:18px">' + (XC.rows.length ? 'Không có khách khớp tìm kiếm' : 'Chưa có danh sách — bấm <b>📤 Tải Excel khách hàng</b> (cột: Tên khách hàng · Đại diện pháp luật · Điện thoại · Địa chỉ). Bấm ⬇ File mẫu để lấy mẫu.') + '</td></tr>';
    var sel = xSelRows().length, bad = XC.rows.filter(function (r) { return !r.sdt; }).length;
    $('xCnt').textContent = XC.rows.length ? 'Đã chọn ' + sel + '/' + XC.rows.length + ' khách' + (XC.file ? ' · ' + XC.file : '') + (bad ? ' · ' + bad + ' dòng thiếu/sai SĐT' : '') + (XC.dup ? ' · bỏ ' + XC.dup + ' SĐT trùng' : '') : 'Chưa tải danh sách';
    var vis = rows.filter(function (r) { return r.sdt && !(st[r.sdt] && st[r.sdt].s === 'queued'); });
    $('xAll').checked = vis.length > 0 && vis.every(function (r) { return XC.sel[xKey(r)]; });
    $('xGo').disabled = $('xSave').disabled = !sel || !!run;
    $('xGo').textContent = run ? '⏳ Huyền đang làm việc…' : '🚀 Gửi ngay' + (sel ? ' (' + sel + ' khách)' : '');
    $('xSave').textContent = '💾 Lưu hẹn & tự chạy' + (sel ? ' (' + sel + ' khách)' : '');
    xEstimate(); paintPrev();
  }
  var XSTATUS = { pending: '⏳ Sắp chạy', sending: '📨 Đang gửi', resting: '☕ Nghỉ giữa lượt', waiting_day: '🌙 Đủ hạn mức hôm nay — chờ ngày sau', waiting_hours: '🕗 Ngoài khung giờ — chờ', paused: '⏸ Tạm dừng', cancelled: '⏹ Đã hủy', done: '✅ Hoàn tất', partial: '✅ Xong (có khách lỗi/bị chặn)', needs_review: '⚠️ Xong — cần kiểm tra' };
  function xLine(c) {
    var k = c.counts || {}, ok = (k.ok || 0) + (k.partial || 0);
    var stl = c.status === 'pending' && c.nextAt > Date.now() + 60000 ? '⏰ Đã hẹn — tự chạy lúc ' + esc(timeStr(c.nextAt)) : (XSTATUS[c.status] || esc(c.status));
    return '<b>' + esc(c.label) + '</b><br>' + stl + ' · ✅ ' + ok + ' · ⛔ chặn ' + (k.blocked || 0) + ' · ❌ lỗi ' + ((k.failed || 0) + (k.invalid || 0)) + ' · ⚠️ chưa rõ ' + (k.uncertain || 0) + ' · còn ' + (k.notSent || 0) + '/' + c.total +
      (c.progress && c.progress.step ? '<br>🔄 ' + esc(c.progress.step) : '') + (c.error ? '<br>⚠️ ' + esc(c.error) : '');
  }
  function xButtons(c) {
    var act = ['pending', 'sending', 'resting', 'waiting_day', 'waiting_hours'].indexOf(c.status) >= 0, k = c.counts || {};
    return '<div class="ch">' + (act && !c.pauseRequested ? '<button data-xa="campPause" data-id="' + esc(c.id) + '">⏸ Tạm dừng</button>' : '') + (c.status === 'paused' || c.pauseRequested ? '<button class="p" data-xa="campResume" data-id="' + esc(c.id) + '">▶ Tiếp tục</button>' : '') +
      (act || c.status === 'paused' ? '<button data-xa="campCancel" data-id="' + esc(c.id) + '">⏹ Hủy chiến dịch</button>' : '') +
      (!act && c.status !== 'paused' && k.failed ? '<button class="p" data-xa="campRetry" data-id="' + esc(c.id) + '">🔁 Gửi lại ' + k.failed + ' khách lỗi</button>' : '') +
      (!act && c.status !== 'paused' && k.blocked ? '<button data-xa="campRetryB" data-id="' + esc(c.id) + '">🔁 Gửi lại cả khách bị chặn</button>' : '') +
      '<button data-xa="csv" data-id="' + esc(c.id) + '">⬇ Báo cáo Excel</button>' + (!act && c.status !== 'paused' ? '<button data-xa="campDelete" data-id="' + esc(c.id) + '">🗑 Xóa</button>' : '') + '</div>';
  }
  function xPaintProg() {
    var a = XC.camps.filter(function (c) { return ['pending', 'sending', 'resting', 'waiting_day', 'waiting_hours', 'paused'].indexOf(c.status) >= 0; });
    var box = $('xProg'); box.classList.toggle('on', a.length > 0);
    if (!a.length) { box.innerHTML = ''; return; }
    var t = a[0].today || {};
    box.innerHTML = '🚀 <b>Chiến dịch đang chạy / đã hẹn: ' + a.length + '</b> · hôm nay đã gửi ' + (t.count || 0) + '/' + ((a[0].settings || {}).daily || 80) + ' khách' +
      a.slice(0, 5).map(function (c) { return '<div style="border-top:1px dashed #bfdbfe;margin-top:6px;padding-top:6px">' + xLine(c) + xButtons(c) + '</div>'; }).join('');
  }
  function xCsv(c) {
    var rows = [['STT', 'Tên khách hàng', 'Điện thoại', 'Trạng thái', 'Lý do', 'Thời gian']];
    (c.results || []).forEach(function (r, i) { rows.push([i + 1, r.name, r.phone, (XST[r.status] || [r.status])[0].replace(/^\S+\s/, ''), r.reason || '', r.at ? new Date(r.at).toLocaleString('vi-VN') : '']); });
    (c.queued || []).forEach(function (p) { var row = XC.rows.find(function (x) { return x.sdt === p; }); rows.push([rows.length, row ? row.ten : '', p, 'Chưa gửi (trong hàng chờ)', '', '']); });
    var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'BaoCao_ChienDich_' + new Date(c.createdAt).toISOString().slice(0, 10) + '_' + String(c.id).slice(0, 6) + '.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  async function xAction(b) {
    var a = b.dataset.xa, id = b.dataset.id, c = XC.camps.find(function (x) { return x.id === id; });
    if (a === 'csv') { if (c) xCsv(c); return; }
    if (a === 'campCancel' && !confirm('Hủy chiến dịch này? Khách chưa gửi sẽ không được gửi nữa.')) return;
    if (a === 'campDelete' && !confirm('Xóa chiến dịch và báo cáo này khỏi Extension?')) return;
    if (a === 'campRetryB' && !confirm('Gửi lại cả khách bị Zalo chặn / không có Zalo? Thường sẽ vẫn bị chặn.')) return;
    b.disabled = true;
    try {
      var r = await mkt1Queue(a === 'campRetryB' ? 'campRetry' : a, { id: id, includeBlocked: a === 'campRetryB' });
      say(a === 'campPause' ? '⏸ Đã tạm dừng chiến dịch.' : a === 'campResume' ? '▶ Chiến dịch chạy tiếp.' : a === 'campCancel' ? '⏹ Đã hủy chiến dịch.' : a === 'campDelete' ? '🗑 Đã xóa chiến dịch.' : '🔁 Đã tạo chiến dịch gửi lại: ' + esc(r && r.label || ''), a === 'campCancel' ? 'warn' : 'ok');
    } catch (e) { say('❌ ' + esc(e.message || e), 'err'); b.disabled = false; }
    xRefresh();
  }
  root.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button[data-xa]'); if (b) { e.preventDefault(); xAction(b); } });
  $('xsC').onclick = function () { xSetSrc('c'); };
  $('xsX').onclick = function () { xSetSrc('x'); };
  $('xUp').onclick = function () { $('xFile').click(); };
  $('xFile').onchange = async function () {
    var f = this.files && this.files[0]; this.value = ''; if (!f) return;
    try {
      var res = await xRead(f);
      if (!res) throw new Error('Không đọc được danh sách. File cần các cột: Tên khách hàng · Đại diện pháp luật · Điện thoại · Địa chỉ (hoặc đúng thứ tự cột A–D).');
      XC.rows = res.rows; XC.dup = res.dup; XC.file = f.name; XC.sel = {}; XC.q = ''; $('xQ').value = '';
      XC.rows.forEach(function (r) { if (r.sdt && !(XC.st[r.sdt] && XC.st[r.sdt].s === 'queued')) XC.sel[xKey(r)] = 1; }); // mặc định chọn hết khách có SĐT hợp lệ
      xSave(); paintX();
      var bad = res.rows.filter(function (r) { return !r.sdt; }).length;
      say('📥 Đã nạp <b>' + res.rows.length + '</b> khách từ <b>' + esc(f.name) + '</b>' + (bad ? ' · <b>' + bad + '</b> dòng thiếu/sai SĐT (không gửi được)' : '') + (res.dup ? ' · bỏ ' + res.dup + ' dòng trùng SĐT' : '') + '. Đã tích chọn sẵn mọi khách có SĐT — anh bỏ tích khách không muốn gửi.', 'ok');
    } catch (e) { say('❌ ' + esc(e.message || e), 'err'); }
  };
  $('xTpl').onclick = function () {
    var csv = '﻿Tên khách hàng,Đại diện pháp luật,Điện thoại,Địa chỉ\r\nNhà thuốc Bạch Liên,Nguyễn Thị Liên,0932064151,"12 Lê Lợi, Q.1, TP.HCM"\r\n';
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'Mau_DanhSach_KhachHang_ChienDich.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  $('xDel').onclick = function () { if (!XC.rows.length || !confirm('Xóa danh sách Excel đang nạp trên máy này? (Không ảnh hưởng chiến dịch đang chạy)')) return; XC.rows = []; XC.sel = {}; XC.file = ''; XC.dup = 0; xSave(); paintX(); };
  $('xQ').addEventListener('input', function () { XC.q = this.value; clearTimeout(khQT); khQT = setTimeout(paintX, 150); });
  $('xBody').addEventListener('click', function (e) {
    var del = e.target.closest('button[data-xdel]');
    if (del) { var dk = del.getAttribute('data-xdel'), row = XC.rows.find(function (r) { return xKey(r) === dk; }); if (row && confirm('Xóa khách “' + row.ten + '” khỏi danh sách?')) xRemove([dk]); return; }
    var tr = e.target.closest('tr[data-k]'); if (!tr || tr.classList.contains('dis')) return;
    var k = tr.getAttribute('data-k'), want = e.target.type === 'checkbox' ? e.target.checked : !XC.sel[k];
    if (want) XC.sel[k] = 1; else delete XC.sel[k];
    tr.classList.toggle('sel', want); var cb = tr.querySelector('input'); if (cb) cb.checked = want;
    xSave(); paintX();
  });
  $('xAll').onchange = function () { var on = this.checked; xRows().forEach(function (r) { if (!r.sdt || (XC.st[r.sdt] && XC.st[r.sdt].s === 'queued')) return; if (on) XC.sel[xKey(r)] = 1; else delete XC.sel[xKey(r)]; }); xSave(); paintX(); };
  $('xClear').onclick = function () { XC.sel = {}; xSave(); paintX(); };
  $('xUnsent').onclick = function () { XC.sel = {}; XC.rows.forEach(function (r) { var x = r.sdt && XC.st[r.sdt]; if (r.sdt && !(x && /^(ok|partial|skipped|blocked|queued)$/.test(x.s))) XC.sel[xKey(r)] = 1; }); xSave(); paintX(); };
  ['xB', 'xG1', 'xG2', 'xR', 'xD', 'xS', 'xE'].forEach(function (id) { $(id).addEventListener('change', xEstimate); });
  function xRemove(keys) {
    var set = {}; keys.forEach(function (k) { set[k] = 1; delete XC.sel[k]; });
    var before = XC.rows.length; XC.rows = XC.rows.filter(function (r) { return !set[xKey(r)]; });
    XC.rows.forEach(function (r, i) { r.i = i + 1; });
    xSave(); paintX(); say('🗑 Đã xóa ' + (before - XC.rows.length) + ' dòng khách khỏi danh sách (còn ' + XC.rows.length + ').', 'ok');
  }
  $('xDelSel').onclick = function () {
    var ks = Object.keys(XC.sel).filter(function (k) { return XC.rows.some(function (r) { return xKey(r) === k; }); });
    if (!ks.length) { say('Chưa tích dòng nào để xóa.', 'warn'); return; }
    if (confirm('Xóa ' + ks.length + ' dòng khách đang tích chọn khỏi danh sách?')) xRemove(ks);
  };
  $('xRef').onclick = function () { XC.sel = {}; XC.q = ''; $('xQ').value = ''; xSave(); paintX(); xRefresh(); };
  (function () { var d = new Date(Date.now() + 7 * 3600e3 + 3600e3); d.setUTCMinutes(0, 0, 0); if (!$('xWhen').value) $('xWhen').value = d.toISOString().slice(0, 16); })();
  $('xClose').onclick = stageCustomers;
  $('xRep').onclick = async function () {
    await xRefresh();
    if (!XC.camps.length) { say('Chưa có chiến dịch Excel nào.'); return; }
    say('<b>📋 CHIẾN DỊCH EXCEL · TIẾN ĐỘ & BÁO CÁO</b>' + XC.camps.slice(0, 10).map(function (c) {
      var det = (c.results || []).filter(function (r) { return r.status !== 'ok'; });
      return '<div style="margin:8px 0;border-top:1px solid #ddd;padding-top:8px">' + xLine(c) + '<br><small>Tạo lúc ' + esc(timeStr(c.createdAt)) + ' · ' + (c.settings ? c.settings.batch + ' khách/lượt · nghỉ ' + c.settings.gapMin + '–' + c.settings.gapMax + ' giây · nghỉ lượt ' + c.settings.restMin + ' phút · ' + c.settings.daily + ' khách/ngày' : '') + '</small>' +
        (det.length ? '<details><summary>' + det.length + ' khách bị chặn / lỗi / chưa rõ</summary>' + det.map(function (r) { return '<div>' + (XST[r.status] || [r.status])[0].split(' ')[0] + ' ' + esc(r.name) + ' · ' + esc(r.phone) + ' — ' + esc(r.reason || '') + '</div>'; }).join('') + '</details>' : '') + xButtons(c) + '</div>';
    }).join(''), 'warn');
  };
  $('xGo').onclick = function () { xLaunch(0); };
  $('xSave').onclick = function () {
    var raw = $('xWhen').value, when = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? Date.parse(raw + ':00+07:00') : NaN;
    if (!Number.isFinite(when) || when < Date.now() + 30000) { say('⚠️ Chọn <b>ngày giờ bắt đầu</b> ở tương lai (giờ Việt Nam) rồi bấm 💾 Lưu hẹn. Muốn chạy luôn thì bấm 🚀 Gửi ngay.', 'warn'); $('xWhen').focus(); return; }
    xLaunch(when);
  };
  async function xLaunch(when,edited) {
    if (run) { say('Huyền đang làm việc khác — chờ xong rồi bấm lại.', 'warn'); return; }
    var sel = xSelRows().filter(function (r) { return !(XC.st[r.sdt] && XC.st[r.sdt].s === 'queued'); });
    if (!sel.length) { say('Chưa chọn khách nào có SĐT hợp lệ trong danh sách Excel.', 'warn'); return; }
    if (sel.length > CAMP_MAX) { say('Mỗi chiến dịch tối đa ' + CAMP_MAX + ' khách — anh chia file nhỏ hơn.', 'warn'); return; }
    var s = xSettings();
    var what = $('xWhat').value, cap = edited==null?$('khCap').value.trim():edited;
    if (!cap && what !== 'free') say('ℹ️ Thư đi kèm đang để trống — Huyền chỉ gửi ảnh.', 'warn');
    CAMP = { settings: s, sendAt: when || Date.now(), label: (when ? '⏰ HẸN ' + new Date(when).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) + ' · ' : '') + 'EXCEL · ' + (XC.file || 'danh sách') + ' · ' + sel.length + ' khách', created: null };
    closeKH();
    var made = null;
    try { await runPreset(what, sel.map(xCust), cap); made = CAMP && CAMP.created; }
    finally { CAMP = null; }
    if (made) { XC.sel = {}; xSave(); xRefresh(); }
  }
  async function campCreate(jobs, caption, filePrefix) {
    var C = CAMP, id = crypto.randomUUID(), media = new Map(), n = 0;
    var targets = jobs.map(function (j) {
      var mk = ''; if (j.dataUrl) { mk = media.get(j.dataUrl); if (!mk) { mk = 'm' + (++n); media.set(j.dataUrl, mk); } }
      return { name: String(j.c && j.c.ten || ''), phone: String(j.phone || custPhone(j.c) || ''), contact: custContact(j.c), caption: personalize(caption || '', j.c), fileName: (filePrefix || 'IDECO_') + String(j.c && j.c.ten || 'KH').replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40) + '.jpg', mk: mk, err: j.err || '' };
    });
    var sp = step('Nạp ' + media.size + ' ảnh vào Extension cho chiến dịch'), k = 0;
    for (var e of media) { checkAbort(); await mkt1Queue('campMedia', { id: id, key: e[1], dataUrl: e[0] }); sp.note(++k + '/' + media.size); }
    sp.ok(media.size + ' ảnh đã lưu trong Extension');
    var job = await mkt1Queue('campCreate', { id: id, sendAt: C.sendAt, label: C.label, settings: C.settings, targets: targets });
    C.created = job;
    var S = job.settings || C.settings, days = Math.ceil(job.total / S.daily);
    say('🚀 <b>Đã tạo chiến dịch ' + job.total + ' khách</b> — Extension tự gửi, anh có thể chuyển tab làm việc khác.<br>' +
      '• Bắt đầu: ' + esc(new Date(job.sendAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })) + ' · khung giờ ' + ('0' + Math.floor(S.startM / 60)).slice(-2) + ':' + ('0' + S.startM % 60).slice(-2) + '–' + ('0' + Math.floor(Math.min(S.endM, 1439) / 60)).slice(-2) + ':' + ('0' + Math.min(S.endM, 1439) % 60).slice(-2) + '<br>' +
      '• Mỗi lượt tối đa <b>' + S.batch + '</b> khách, nghỉ <b>' + S.gapMin + '–' + S.gapMax + ' giây</b> giữa 2 khách, nghỉ <b>' + S.restMin + ' phút</b> giữa 2 lượt<br>' +
      '• Tối đa <b>' + S.daily + ' khách/ngày</b>' + (days > 1 ? ' → chạy khoảng <b>' + days + ' ngày</b>, đủ hạn mức thì tự chờ sang ngày sau' : '') + '<br>' +
      '• Khách bị chặn / không có Zalo / lỗi: ghi báo cáo, <b>bỏ qua và gửi tiếp</b> khách sau.<br>Giữ Chrome mở và Zalo Web đăng nhập. Xem tiến độ: 👥 → 📥 Excel chiến dịch → <b>📋 Tiến độ & báo cáo</b>.', 'ok');
    return [];
  }
  xLoad(); xLoadSettings();
  if (lsGet(LS_XSRC, 'c') === 'x') { $('kh').classList.add('xmode'); $('xsX').classList.add('on'); $('xsC').classList.remove('on'); }
  root.querySelectorAll('#kh > *').forEach(function (el) { if (!/^(xsw|xc)$/.test(el.id) && !el.classList.contains('khcap') && !el.classList.contains('xonly')) el.classList.add('conly'); });

  /* Giọng nói */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null;
  $('bMic').onclick = function () {
    if (!SR) { say('Trình duyệt này chưa hỗ trợ nhận giọng nói. Anh dùng Chrome bản mới nhé.', 'warn'); return; }
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false;
    var base = $('tx').value ? $('tx').value + ' ' : '';
    rec.onresult = function (e) { var s = ''; for (var i = 0; i < e.results.length; i++) s += e.results[i][0].transcript; $('tx').value = base + s; autoH(); };
    rec.onend = function () { $('bMic').classList.remove('on'); rec = null; };
    rec.onerror = function (e) { say('Micro: ' + esc(e.error || 'lỗi'), 'warn'); };
    $('bMic').classList.add('on'); rec.start();
  };

  function setBusy(b) { $('ft').classList.toggle('busy', !!b); $('tx').disabled = !!b; if (b) acHide(); try { if ($('sp').classList.contains('show')) paintSP(); else spPaintInfo(); } catch (_) {} }

  /* ===================== HIỂU LỆNH ===================== */
  var TEMPLATES = [
    { key: 'packshot', label: 'Packshot', re: /pack ?shot|\b3d\b/ },
    { key: 'doctor', label: 'Bác sĩ', re: /bac si/ },
    { key: 'patient', label: 'bệnh nhân', re: /benh nhan/ }
  ];
  var FILLER = ('huyen em oi hay giup lam tao thiet ke ve mot cac nhung poster posters anh quang cao cho san pham sp thuoc voi kieu mau ' +
    'chon nut bat len luon tu dong nhe nha di ok giu cung ca toi minh nhan vien marketing cua idecco ideco tim tra hinh muon can them ' +
    'xong sau do roi va phai duoc giup do bang gia danh muc du lieu chu bac sep dum gium nhen nghen ne').split(' ');
  /* % chiết khấu trong lệnh (v2.15.4): ƯU TIÊN số đứng SAU chữ chiết khấu/CK/giảm giá/KM —
     "Ciclopirox 8% CK mới 42%" → CK 42 (8% là hàm lượng thuốc, không phải chiết khấu).
     Hiểu: "chiết khấu 40%", "CK40", "ck mới: 12,5 %", "giảm giá 30%", "KM 15%", "mức chiết khấu 42%", "áp dụng CK 20%",
     "chiết khấu bốn mươi hai phần trăm"; chỉ khi không có dạng trên mới đọc "30% chiết khấu". */
  var DISC_KW = '(?:chiet khau|\\bck|giam gia|\\bgiam|khuyen mai|\\bkm)';
  var DISC_CONN = '(?:\\s*(?:moi|la|con|muc|ap dung|chi|:|=)\\b|\\s*[:=])*';
  var DISC_FWD = new RegExp(DISC_KW + DISC_CONN + '\\s*(\\d{1,2}(?:[.,]\\d+)?)(?!\\d)\\s*(?:%|phan tram)?');
  var DISC_REV = new RegExp('(?:^|[^\\d.,])(\\d{1,2}(?:[.,]\\d+)?)\\s*(?:%|phan tram)\\s*' + DISC_KW + '(?!' + DISC_CONN + '\\s*\\d)');
  var NUMW = { khong: 0, mot: 1, mo: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9 };
  function numWords(ws) { // "bon muoi hai" → 42, "muoi lam" → 15, "bay" → 7
    if (!ws.length || ws.length > 3) return null;
    if (ws[0] === 'muoi') { if (ws.length === 1) return 10; return ws.length === 2 && NUMW[ws[1]] != null ? 10 + NUMW[ws[1]] : null; }
    if (NUMW[ws[0]] == null) return null;
    if (ws.length === 1) return NUMW[ws[0]];
    if (ws[1] !== 'muoi') return null;
    if (ws.length === 2) return NUMW[ws[0]] * 10;
    return NUMW[ws[2]] != null ? NUMW[ws[0]] * 10 + NUMW[ws[2]] : null;
  }
  function spelledPct(f) { // đổi số đọc bằng chữ trước "phần trăm" thành số
    return String(f || '').replace(/((?:[a-z]+ ){1,4})phan tram/g, function (m, pre) {
      var ws = pre.trim().split(' ');
      for (var k = Math.min(3, ws.length); k >= 1; k--) {
        var n = numWords(ws.slice(ws.length - k));
        if (n != null && n > 0 && n < 100) return ws.slice(0, ws.length - k).concat([n + '%']).join(' ');
      }
      return m;
    });
  }
  function findDisc(s) {
    var m = s.match(DISC_FWD);
    if (m) return { raw: m[0], v: m[1].replace(',', '.') };
    m = s.match(DISC_REV);
    if (m) return { raw: m[0].slice(m[0].indexOf(m[1])), v: m[1].replace(',', '.') };
    return null;
  }
  var DISC_RE = DISC_FWD; // giữ tên cũ cho mã khác
  function parseLocal(text) {
    var raw = String(text || '').normalize('NFC');
    var low = raw.toLowerCase();
    var f = fold(raw);
    var o = { raw: raw, products: [], template: null, etc: null, aspect: null, res: null, publish: null, newImage: false, pickImage: false, publishName: '', note: '' };
    TEMPLATES.forEach(function (t) { if (!o.template && t.re.test(f)) o.template = t.key; });
    if (/(khong|bo|tat|go) ?(nut )?(ke toa|etc)|\botc\b/.test(f)) o.etc = false;
    else if (/ke toa|ke toan|\betc\b|thuoc ke don/.test(f)) o.etc = true;
    if (/9 ?[:x\/] ?16|\b(kho|khung|anh|poster|dang) doc\b/.test(f)) o.aspect = 'vertical';
    else if (/1 ?[:x\/] ?1|\bvuong\b/.test(f)) o.aspect = 'square';
    else if (/16 ?[:x\/] ?9|\bngang\b/.test(f)) o.aspect = 'horizontal';
    var r = f.match(/\b([124]) ?k\b/); if (r) o.res = r[1] + 'K';
    if (/(không|chưa|đừng|khoan|khỏi) ?đăng/.test(low)) o.publish = 'create';
    else if (/duyệt|xem trước|cho (anh|em|tôi|mình) xem/.test(low)) o.publish = 'review';
    else if (/đăng/.test(low)) o.publish = 'publish';
    if (/(tim|doi|lay) ?(anh|hinh) ?(khac|moi)/.test(f)) o.newImage = true;
    if (/(cho|de) (anh|toi|minh|em) chon anh|tu chon anh/.test(f)) o.pickImage = true;
    var nm = raw.match(/tên\s*(?:đăng|ảnh|poster|hiển thị)\s*[:：=]\s*([^,;\n]+)/i); if (nm) o.publishName = nm[1].trim();
    var nt = raw.match(/(?:bối cảnh|ghi chú|mô tả)\s*[:：=]\s*([^\n]+)/i); if (nt) o.note = nt[1].trim();

    // Tách cụm tên thuốc: bỏ phần tuỳ chọn, cắt theo dấu phẩy / "và" / "rồi" / "+"
    var body = f.replace(/ten (dang|anh|poster|hien thi) *[:=].*$/, '').replace(/(boi canh|ghi chu|mo ta) *[:=].*$/, '');
    body = spelledPct(body);
    var segs = body.split(/,(?!\d)|[;+\n]| va | roi | sau do | xong /), loneDisc = null;
    segs.forEach(function (s) {
      var disc = null, m = findDisc(s);
      if (m) { disc = m.v; s = s.replace(m.raw, ' '); }
      s = s.replace(/\b(trong lenh|thay (cho |vi )?(muc )?mac dinh|(muc )?mac dinh|ap dung|chiet khau|\bck)\b/g, ' ');
      s = s.replace(/pack ?shot( 3d)?|\b3d\b|bac si( tu van)?|nu benh nhan|benh nhan|(khong |bo |tat )?(nut )?(ke toa|ke toan|etc)|thuoc ke don|\botc\b/g, ' ')
        .replace(/9 ?[:x\/] ?16|16 ?[:x\/] ?9|1 ?[:x\/] ?1|\b(kho|khung) (doc|vuong|ngang)\b|\b(vuong|ngang)\b|\b[124] ?k\b/g, ' ')
        .replace(/\b((khong|chua|dung|khoan|khoi) )?dang( luon| len| bai)?\b|\bduyet\b|xem truoc|(tim|doi|lay) ?(anh|hinh) ?(khac|moi)|(cho|de) (anh|toi|minh|em) chon anh|tu chon anh|tim anh thuoc/g, ' ')
        .replace(/\b(tat ca|ca hai|ca 2|deu)\b/g, ' ');
      var toks = s.split(/\s+/).filter(function (w) { return w && FILLER.indexOf(w) < 0; });
      var q = toks.join(' ').trim();
      if (q && /[a-z0-9]/.test(q) && q.replace(/[^a-z0-9]/g, '').length >= 2) o.products.push({ query: q, discount: disc });
      else if (disc != null) loneDisc = disc; // "Hapacol 650, Zeskin, chiết khấu 20%" → CK đứng riêng
    });
    // CK nói 1 lần cho cả lệnh ("…, chiết khấu 20%" / "tất cả CK 20%") → áp cho mọi thuốc chưa có CK riêng
    var allDisc = loneDisc;
    if (allDisc == null && /(tat ca|deu|cung|chung|ca hai|ca 2)\b[^,;]{0,30}(chiet khau|\bck|giam)|(chiet khau|\bck|giam)[^,;]{0,30}(tat ca|deu|cung|chung)/.test(f)) {
      var ds = o.products.map(function (p) { return p.discount; }).filter(function (d) { return d != null; });
      if (ds.length === 1) allDisc = ds[0];
    }
    if (allDisc != null) o.products.forEach(function (p) { if (p.discount == null) p.discount = allDisc; });
    return o;
  }
  /* Danh mục thuốc gửi kèm để AI chọn ĐÚNG Y TÊN (giới hạn dung lượng) */
  function catHintForAI() {
    var items = LISTS.prod.items; if (!items.length) return '';
    var out = [], len = 0;
    for (var i = 0; i < items.length; i++) { var t = items[i].ten + (items[i].hl ? ' ' + items[i].hl : ''); len += t.length + 3; if (len > 14000) break; out.push(t); }
    return ' DANH MỤC THUỐC CÔNG TY (nếu thuốc sếp nói có trong đây thì "query" ghi ĐÚNG Y tên trong danh mục, kể cả khi sếp gõ sai/thiếu dấu/thêm mô tả): ' + out.join(' | ');
  }
  async function parseAI(text) {
    if (!kieOnlyKey()) return null;
    var sys = 'Bạn chuyển lệnh tiếng Việt của sếp thành JSON để tạo poster thuốc. Chỉ trả JSON, không giải thích. Lược đồ: ' +
      '{"products":[{"query":"tên thuốc như sếp nói (giữ hàm lượng)","discount":null|số % chiết khấu mới}],"template":null|"packshot"|"doctor"|"patient",' +
      '"etc":null|true|false (true khi nói kê toa/ETC),"aspect":null|"vertical"|"square"|"horizontal","res":null|"1K"|"2K"|"4K",' +
      '"publish":null|"publish"|"review"|"create" (create = không đăng),"newImage":false,"pickImage":false (true nếu sếp muốn tự chọn ảnh),"publishName":"","note":"bối cảnh thêm nếu có"}. Tối đa 6 sản phẩm.' +
      ' QUY TẮC tên thuốc: bỏ từ xưng hô/thừa (chú, anh, em, nhé, giúp, cho, sản phẩm, poster…); chiết khấu/CK X% đưa vào discount, KHÔNG để trong query; sửa lỗi gõ theo danh mục. % đứng liền tên thuốc (VD Ciclopirox 8%) là HÀM LƯỢNG, KHÔNG phải chiết khấu; discount chỉ lấy số đứng sau chữ chiết khấu/CK/giảm giá.' +
      catHintForAI();
    var ctl = new AbortController(); var tm = setTimeout(function () { ctl.abort(); }, 20000);
    if (run) run.ctl = ctl;
    try {
      var c = await kieOnlyCompletion([{role:'system',content:sys},{role:'user',content:text}],ctl.signal);
      var j = JSON.parse(c.slice(c.indexOf('{'), c.lastIndexOf('}') + 1));
      if (!j || !Array.isArray(j.products)) throw new Error('JSON thiếu products');
      j.products = j.products.filter(function (p) { return p && p.query; }).map(function (p) { return { query: fold(p.query), discount: p.discount == null || p.discount === '' ? null : String(p.discount) }; });
      return j;
    } finally { clearTimeout(tm); }
  }

  /* ====== Đối chiếu tên trong lệnh với DANH SÁCH THUỐC ĐÃ LƯU TRONG CÀI ĐẶT (tự sửa lỗi gõ, bỏ cụm không phải thuốc) ====== */
  function lev(a, b) {
    if (a === b) return 0; var m = a.length, n = b.length; if (!m || !n) return m || n;
    var v = []; for (var j = 0; j <= n; j++) v[j] = j;
    for (var i = 1; i <= m; i++) { var prev = v[0]; v[0] = i; for (var k = 1; k <= n; k++) { var tmp = v[k]; v[k] = Math.min(v[k] + 1, v[k - 1] + 1, prev + (a[i - 1] === b[k - 1] ? 0 : 1)); prev = tmp; } }
    return v[n];
  }
  function tokSim(t, n) {
    if (t === n) return 1;
    if (t.length >= 4 && n.indexOf(t) === 0) return 0.9;
    if (t.length === 3 && n.indexOf(t) === 0) return n.length <= 6 ? 0.8 : 0.55;
    if (n.length >= 4 && t.indexOf(n) === 0) return 0.85;
    if (/^\d/.test(t) || /^\d/.test(n)) return 0;
    var d = lev(t, n), L = Math.max(t.length, n.length);
    if (L >= 4 && d === 1) return 0.85; if (L >= 7 && d === 2) return 0.75; if (L >= 10 && d === 3) return 0.6;
    return 0;
  }
  /* v2.15.1 — HIỂU TÊN THUỐC THÔNG MINH HƠN
     Trước đây điểm = trung bình mọi từ trong lệnh, nên các từ thừa ("chú", "trị nấm", "nhé"…) kéo điểm xuống dưới ngưỡng
     → "DẦU GỘI TRỊ NẤM CICLOPIROX" bị bỏ qua dù có trong danh sách. Nay:
       • chấm theo độ "hiếm" của từ trong danh mục (Ciclopirox nặng hơn hẳn "dầu", "gội");
       • từ không có trong danh mục (xưng hô, mô tả) gần như không tính;
       • chấm 2 chiều: lệnh phủ được tên thuốc bao nhiêu + tên thuốc phủ được lệnh bao nhiêu;
       • chịu lỗi gõ (ciclipiroc → Ciclopirox), không phạt hàm lượng khi danh mục không ghi hàm lượng;
       • chưa chắc thì HỎI LẠI với danh sách gợi ý thay vì bỏ qua. */
  function isNumTok(t) { return /^\d/.test(t); }
  function isWordTok(t) { return !isNumTok(t) && !/^(mg|g|ml|mcg|ug|ui|iu|kg|l)$/.test(t) && t.length >= 2; }
  function uniqA(a) { var s = {}; return a.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }
  var CATIDX = null;
  function catIndex() {
    var items = LISTS.prod.items;
    if (CATIDX && CATIDX.src === items && CATIDX.n === items.length) return CATIDX;
    var df = {}, rows = items.map(function (it) {
      var nt = toks(it.ten + ' ' + (it.hl || ''));
      var r = { it: it, nw: uniqA(nt.filter(isWordTok)), nn: uniqA(nt.filter(isNumTok)), fc: fold(it.ten).replace(/[^a-z0-9]/g, '') };
      r.nw.forEach(function (t) { df[t] = (df[t] || 0) + 1; });
      return r;
    }).filter(function (r) { return r.nw.length; });
    var N = Math.max(rows.length, 1);
    CATIDX = { src: items, n: items.length, rows: rows, df: df, N: N, vocab: Object.keys(df), idf: function (t) { return Math.log(1 + N / (df[t] || 1)); } };
    return CATIDX;
  }
  function catRank(q) {
    var X = catIndex(); if (!X.rows.length) return [];
    var qt = toks(q), qw = uniqA(qt.filter(isWordTok)), qn = uniqA(qt.filter(isNumTok));
    if (!qw.length) return [];
    var fq = fold(q).replace(/[^a-z0-9]/g, '');
    var simT = {}, qWt = {};
    qw.forEach(function (t) {
      var m = {}, best = 0, bv = '';
      X.vocab.forEach(function (v) { var s = tokSim(t, v); if (s > 0) { m[v] = s; if (s > best || (s === best && X.idf(v) > X.idf(bv))) { best = s; bv = v; } } });
      simT[t] = m;
      qWt[t] = best ? X.idf(bv) * best : 0.2; // từ lạ (chú, nhé, mô tả…) gần như không ảnh hưởng
    });
    var rare = Math.max(2, Math.round(X.N * 0.03));
    var out = X.rows.map(function (r) {
      var rs = 0, rt = 0, anchor = false;
      r.nw.forEach(function (n) {
        var w = X.idf(n), s = 0;
        qw.forEach(function (t) { var v = simT[t][n] || 0; if (v > s) s = v; });
        rs += w * s; rt += w;
        if (s >= 0.7 && X.df[n] <= rare && n.length >= 4) anchor = true;
      });
      var ps = 0, pt = 0;
      qw.forEach(function (t) {
        var s = 0; r.nw.forEach(function (n) { var v = simT[t][n] || 0; if (v > s) s = v; });
        ps += qWt[t] * s; pt += qWt[t];
      });
      var recall = rt ? rs / rt : 0, prec = pt ? ps / pt : 0;
      var sc = recall * 0.6 + prec * 0.4;
      if (qn.length && r.nn.length) sc += qn.every(function (x) { return r.nn.indexOf(x) >= 0; }) ? 0.12 : -0.5;
      var exact = r.fc.length >= 4 && fq.indexOf(r.fc) >= 0;
      if (exact) sc += 0.25;
      if (anchor) sc += 0.05;
      return { it: r.it, sc: sc, recall: recall, prec: prec, anchor: anchor, exact: exact };
    }).filter(function (x) { return x.sc > 0.2 && x.recall > 0; });
    out.sort(function (a, b) { return b.sc - a.sc || a.it.ten.length - b.it.ten.length; });
    return out;
  }
  function catMatch(q) { var r = catRank(q); return r[0] || null; }
  function catLabel(it) { return it.ten + (it.hl ? ' · ' + it.hl : '') + (it.ma ? ' (' + it.ma + ')' : ''); }
  async function resolveCatalogPlan(plan, text) {
    var f = fold(text || plan.raw || '');
    var cm = f.match(/\b(\d{1,2}) ?(poster|posters|san pham|sp|thuoc|mat hang|anh)\b/), want = cm ? +cm[1] : 0;
    plan.products.forEach(function (p) { p.query = String(p.query || '').replace(/^\d{1,2} (?=[a-z])/, '').replace(/\b(poster|posters)\b/g, ' ').replace(/\s+/g, ' ').trim(); });
    if (!LISTS.prod.items.length) { if (want && plan.products.length > want) plan.products = plan.products.slice(0, want); return; }
    var kept = [], dropped = [], fixed = [], asked = [];
    function keep(p, x) {
      var nm = x.it.ten;
      if (kept.some(function (k) { return fold(k.catName) === fold(nm) && fold(k.catHl || '') === fold(x.it.hl || ''); })) return;
      if (fold(nm).replace(/\s+/g, '').indexOf(fold(p.query).replace(/\s+/g, '')) !== 0) fixed.push(p.query + ' → ' + nm + (x.it.hl ? ' ' + x.it.hl : ''));
      kept.push({ query: fold(nm), discount: p.discount, catName: nm, catHl: x.it.hl || '', catMa: x.it.ma || '', sc: x.sc, typed: p.query });
    }
    for (var i = 0; i < plan.products.length; i++) {
      var p = plan.products[i], r = catRank(p.query), b = r[0], s2 = r[1];
      var margin = b ? b.sc - (s2 ? s2.sc : 0) : 0;
      if (b && b.sc >= 0.6 && (margin >= 0.06 || b.exact && (!s2 || !s2.exact))) { keep(p, b); continue; }
      // ⚡ tự động: thuốc có từ đặc trưng (VD "Ciclopirox") khớp rõ và bỏ xa phương án 2 → nhận luôn
      if (b && mode === 'auto' && b.anchor && b.sc >= 0.5 && margin >= 0.12) { keep(p, b); continue; }
      var cands = r.filter(function (x) { return x.sc >= 0.35 && b && x.sc >= b.sc - 0.25; }).slice(0, 5);
      if (cands.length) {
        var opts = cands.map(function (x, k) { return { label: catLabel(x.it), value: String(k), primary: k === 0 }; });
        opts.push({ label: 'Bỏ qua', value: 'skip' });
        var a = await ask((cands.length > 1 ? 'Có nhiều thuốc gần giống' : 'Huyền chưa chắc') + ' <b>“' + esc(p.query) + '”</b>' + (p.discount != null ? ' (CK ' + esc(p.discount) + '%)' : '') + ' trong danh sách thuốc. Anh chọn đúng sản phẩm:', opts);
        if (a !== 'skip') { keep(p, cands[+a]); asked.push(p.query); continue; }
      }
      dropped.push(p.query);
    }
    // Không tách được cụm nào khớp → đọc cả câu lệnh, tìm tên thuốc nằm trong câu
    if (!kept.length && !asked.length) {
      var dm = findDisc(spelledPct(f)), whole = dm ? spelledPct(f).replace(dm.raw, ' ') : f;
      var disc = dm ? dm.v : null;
      var w = catRank(whole)[0];
      if (w && (w.exact || (w.anchor && w.recall >= 0.6))) { keep({ query: whole, discount: disc ? disc.replace(',', '.') : null }, w); dropped = []; }
    }
    if (want && kept.length > want) { kept.sort(function (a, b) { return b.sc - a.sc; }); kept = kept.slice(0, want); }
    plan.products = kept;
    var msg = [];
    if (kept.length) msg.push('📋 Huyền đối chiếu <b>danh sách thuốc trong Cài đặt</b> → làm đúng <b>' + kept.length + ' poster</b>: ' + kept.map(function (k, i) { return (i + 1) + ') <b>' + esc(k.catName) + '</b>' + (k.catHl ? ' ' + esc(k.catHl) : '') + (k.catMa ? ' <span style="color:#64748b">(' + esc(k.catMa) + ')</span>' : '') + (k.discount != null ? ' · CK <b>' + esc(k.discount) + '%</b>' : ''); }).join(' · '));
    if (fixed.length) msg.push('✏️ Tự sửa tên: ' + fixed.map(esc).join(', '));
    if (dropped.length) msg.push('🚫 Bỏ qua (không tìm thấy trong danh sách thuốc): ' + dropped.map(function (d) { return '“' + esc(d) + '”'; }).join(', ') + '. Anh gõ vài chữ đầu tên thuốc để Huyền gợi ý đúng tên.');
    if (want && kept.length < want) msg.push('⚠️ Lệnh nói ' + want + ' poster nhưng chỉ nhận ra ' + kept.length + ' thuốc trong danh sách.');
    if (msg.length) say(msg.join('<br>'), dropped.length || (want && kept.length < want) ? 'warn' : 'ok');
  }

  /* ===================== ĐỐI CHIẾU DANH MỤC ===================== */
  function toks(s) { return fold(s).replace(/([0-9])([a-z])/g, '$1 $2').replace(/([a-z])([0-9])/g, '$1 $2').split(/[^a-z0-9.]+/).map(function (t) { return t.replace(/^\.+|\.+$/g, ''); }).filter(Boolean); }
  function matchProduct(query, rows) {
    var qt = toks(query); if (!qt.length) return { list: [] };
    var fq = fold(query);
    var scored = rows.map(function (r) {
      var nt = toks(r.name + ' ' + r.dosage), nn = toks(r.name);
      var hit = 0;
      qt.forEach(function (t) {
        if (nt.indexOf(t) >= 0) hit++;
        else if (t.length >= 3 && nt.some(function (n) { return n.indexOf(t) === 0 || (n.length >= 4 && t.indexOf(n) === 0); })) hit += 0.85;
      });
      // số (hàm lượng) trong lệnh phải có đúng trong tên: "8 mg" không được khớp "16 mg"
      if (qt.some(function (t) { return /^\d/.test(t) && nt.indexOf(t) < 0; })) return { r: r, s: 0, cover: 0 };
      var cover = hit / qt.length;
      var prec = nn.length ? Math.min(1, hit / nn.length) : 0;
      var fn = fold(r.name);
      var s = cover * 0.75 + prec * 0.25 + (fn.indexOf(qt[0]) === 0 ? 0.05 : 0) + (fn === fq ? 0.2 : 0);
      return { r: r, s: s, cover: cover };
    }).filter(function (x) { return x.cover >= 0.6; }).sort(function (a, b) { return b.s - a.s; });
    // gộp các dòng cùng tên (cùng thuốc, nhiều dòng giá)
    var seen = {}, list = [];
    scored.forEach(function (x) { var k = fold(x.r.name + '|' + x.r.dosage + '|' + (x.r.pack || '') + '|' + (x.r.ideco || '')); if (!seen[k]) { seen[k] = 1; list.push(x); } });
    var best = list[0], second = list[1];
    var ambiguous = !!(best && second && best.s - second.s < 0.05);
    // cùng tên + hàm lượng, chỉ khác quy cách/giá → vẫn cho chọn ở 👀 Duyệt, nhưng ⚡ Tự động lấy dòng đầu
    var sameDrug = !!(best && second && fold(best.r.name + '|' + best.r.dosage) === fold(second.r.name + '|' + second.r.dosage));
    return { list: list.slice(0, 10), best: best, ambiguous: ambiguous, sameDrug: sameDrug };
  }


  /* ===================== v2.15.2 — CHIẾT KHẤU MỚI NGOÀI DỮ LIỆU =====================
     Lệnh có "chiết khấu X%" → Huyền: (1) tích chọn dòng thuốc rồi ghi X% vào ô CK của bảng Danh Mục Thuốc, đọc lại EX.discounts,
     sai thì ghi thẳng; (2) sau NHẬP DỮ LIỆU đồng bộ % CK / giá sau CK vào dữ liệu sản phẩm; (3) đưa khối "CK MỚI" vào Bối cảnh
     (mẫu prompt) và (4) sau khi tạo prompt kiểm lại: còn giá/CK mặc định thì thay bằng mức mới, thiếu thì thêm dòng bắt buộc.
     Giá sau CK = Giá niêm yết × (1 − X%). */
  var CK_MARK_RE = /\n?\[CK MỚI[^\]]*\][^\n]*/g;
  function vnd(s) { var d = String(s == null ? '' : s).replace(/[^\d]/g, ''); return d ? +d : 0; }
  function fmtVnd(n, like) { var sep = /\d,\d{3}(?!\d)/.test(String(like || '')) && !/\d\.\d{3}(?!\d)/.test(String(like || '')) ? ',' : '.'; return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep); }
  function ckNum(d) { if (d == null || d === '') return null; var n = parseFloat(String(d).replace(',', '.').replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; }
  function ckInfo(p) {
    var d = ckNum(p && p.discount); if (d == null || !p.row) return null;
    var list = vnd(p.row.list), old = vnd(p.row.ideco), price = list ? Math.round(list * (1 - d / 100)) : 0;
    return { d: d, list: list, old: old, price: price, listS: list ? fmtVnd(list, p.row.list) : '', priceS: price ? fmtVnd(price, p.row.list || p.row.ideco) : '', oldS: old ? fmtVnd(old, p.row.ideco) : '' };
  }
  function ckPromptLine(p) {
    var c = ckInfo(p); if (!c) return '';
    var dS = String(c.d).replace('.', ',');
    return '[CK MỚI ' + dS + '% — BẮT BUỘC] Poster dùng mức chiết khấu MỚI ' + dS + '% (không dùng mức chiết khấu mặc định trong bảng giá)' +
      (c.price ? ': Giá niêm yết ' + c.listS + ' đồng → GIÁ BÁN TỪ IDECO CHỈ CÒN ĐẾN: ' + c.priceS + ' đồng.' : '.');
  }
  function exDisc(oi) { try { return fx('(function(){var v=EX.discounts&&EX.discounts[' + oi + '];return v==null?null:String(v);})()'); } catch (_) { return null; } }
  function forceRowDiscount(oi, d) {
    try { fx('(function(){EX.discounts=EX.discounts||{};EX.discounts[' + oi + ']=' + JSON.stringify(ckNum(d)) + ';try{renderExTable();}catch(e){}try{renderExFoot();}catch(e){}})()'); } catch (_) {}
  }
  async function setRowDiscount(oi, d) {
    var inp = $f('#xtBody [data-dc="' + oi + '"]');
    if (inp) {
      await typeInto(inp, String(ckNum(d)), '% chiết khấu');
      try { inp.dispatchEvent(new (FW().Event)('blur', { bubbles: true })); inp.dispatchEvent(new (FW().KeyboardEvent)('keyup', { bubbles: true, key: 'Enter' })); } catch (_) {}
      await sleep(150);
    }
    var shown=$f('#xtBody [data-dc="'+oi+'"]');
    if (ckNum(exDisc(oi)) === ckNum(d) && (!shown || ckNum(shown.value)===ckNum(d))) return true;
    forceRowDiscount(oi, d); await sleep(150);
    return false;
  }
  /* Sau NHẬP DỮ LIỆU: tìm trong dữ liệu sản phẩm các ô % CK / giá bán và ghi mức mới (giữ nguyên giá niêm yết) */
  function syncProductCk(order) {
    var touched = [];
    order.forEach(function (p) {
      var c = ckInfo(p); if (!c) return;
      var idx = p.tab - 1;
      var fields;
      try { fields = fx('(function(){var p=products[' + idx + '],o={};if(!p)return o;Object.keys(p).forEach(function(k){var v=p[k];if(v==null||typeof v==="object"||typeof v==="function"||typeof v==="boolean")return;if(typeof v==="string"&&v.length>40)return;if(/disc|chiet|^ck|ck$|percent|pct|giam/i.test(k)||/price|gia|cost|sale/i.test(k))o[k]=v;});return o;})()') || {}; } catch (_) { fields = {}; }
      var set = {};
      Object.keys(fields).forEach(function (k) {
        var v = fields[k];
        if (/disc|chiet|^ck|ck$|percent|pct|giam/i.test(k) && !/price|gia(?!m)/i.test(k)) {
          if (ckNum(v) !== c.d) set[k] = typeof v === 'number' ? c.d : (/%/.test(String(v)) ? c.d + '%' : String(c.d));
        } else if (c.price && !/list|niem|goc|retail|orig|ref/i.test(k)) {
          var n = vnd(v);
          if (n && n !== c.price && n !== c.list && (n === c.old || /ideco|sale|final|after|giaban|gia_ban|new|moi/i.test(k)) && /price|gia|cost|sale/i.test(k))
            set[k] = typeof v === 'number' ? c.price : String(v).replace(/\d[\d.,]*/, c.priceS);
        }
      });
      if (Object.keys(set).length) {
        try { fx('(function(){var p=products[' + idx + '];var s=' + JSON.stringify(set) + ';Object.keys(s).forEach(function(k){p[k]=s[k];});})()'); touched.push('SP' + p.tab + ' ' + Object.keys(set).join('/')); } catch (_) {}
      }
    });
    if (touched.length) { try { fx('try{loadForm();}catch(e){}'); } catch (_) {} }
    return touched;
  }
  /* Sau khi tạo prompt: prompt phải mang đúng CK mới & giá sau CK */
  function enforceCkInPrompts(list) {
    var rep = [];
    list.forEach(function (p) {
      var c = ckInfo(p); if (!c) return;
      var R = 'results.find(function(r){return r.id===' + p.tab + '})', pr;
      try { pr = String(fx(R + '&&' + R + '.prompt') || ''); } catch (_) { return; }
      if (!pr) return;
      var dS = String(c.d).replace('.', ','), np = pr;
      // % chiết khấu cũ đứng cạnh chữ chiết khấu/CK/giảm → thay bằng % mới
      np = np.replace(/((?:chiết khấu|chiet khau|CK|giảm(?: giá)?|discount)[^%\d\n]{0,25})(\d{1,2}(?:[.,]\d+)?)(\s*%)/gi, function (m, a, n, b) { return a + dS + b; })
             .replace(/(\d{1,2}(?:[.,]\d+)?)(\s*%\s*(?:off|chiết khấu|CK|giảm))/gi, function (m, n, b) { return dS + b; });
      // giá IDECO mặc định → giá sau CK mới
      if (c.price && c.old && c.old !== c.price && c.old !== c.list)
        np = np.replace(/\d{1,3}(?:[.,]\d{3})+|\d{4,}/g, function (m) { return vnd(m) === c.old ? c.priceS : m; });
      var nums = (np.match(/\d{1,3}(?:[.,]\d{3})+|\d{4,}/g) || []).map(vnd);
      var hasPrice = !c.price || nums.indexOf(c.price) >= 0;
      var hasPct = new RegExp('(^|[^\\d.,])' + dS.replace(/[.,]/, '[.,]') + '\\s*%').test(np);
      if (!hasPrice || !hasPct) np = np.replace(/\s+$/, '') + '\n\n' + ckPromptLine(p);
      if (np === pr) { rep.push('SP' + p.tab + ' ✓'); return; }
      try {
        fx(R + '.prompt=' + JSON.stringify(np));
        var card = resultCard(p.tab);
        if (card) card.querySelectorAll('textarea').forEach(function (ta) { if (ta.value === pr) { ta.value = np; ta.dispatchEvent(new (FW().Event)('input', { bubbles: true })); } });
        rep.push('SP' + p.tab + ' đã chỉnh');
      } catch (_) { rep.push('SP' + p.tab + ' ⚠️ không ghi được'); }
    });
    if (rep.length) {
      var st = step('Kiểm prompt theo chiết khấu mới');
      /⚠️/.test(rep.join()) ? st.warn(rep.join(' · ')) : st.ok(rep.join(' · '));
    }
  }

  /* ===================== CÁC BƯỚC TRÊN TRANG ===================== */
  async function ensurePosterApp() {
    // Không chạy đăng nhập trước khi cầu nối đọc xong cấu hình Extension.
    for (var cfgTry = 0; !cfgReady && cfgTry < 20; cfgTry++) await sleep(150);
    var s = step('Mở tab TẠO POSTER');
    if (!frameEl()) { s.fail(); throw new Error('Trang này không có khung TẠO POSTER. Anh mở đúng https://duocphamideco.github.io/baogia-poster/ nhé.'); }
    var tab = $p('#btn-poster');
    if (tab && !tab.classList.contains('active')) await click(tab, 'TẠO POSTER');
    await waitFor(function () { var d = FD(); return d && d.readyState === 'complete' && d.getElementById('btnGenPrompts') && fx('typeof products') === 'object' && fx('typeof EX') === 'object'; }, { timeout: 45000, what: 'TAOPOSTER khởi động' });
    var lock = $f('#lock');
    if (lock && !lock.classList.contains('hide') && CFG.pass) {
      s.note('TAOPOSTER đang khoá — tự điền mật khẩu…');
      var lp = $f('#lockPass'); if ($f('#lockLogin') && $f('#lockLogin').style.display === 'none') { var tl = $f('#lockToLogin'); if (tl) tl.click(); }
      if (lp && $f('#lockGo')) {
        await typeInto(lp, CFG.pass, 'mật khẩu'); await click($f('#lockGo'), 'MỞ KHÓA');
        await waitFor(function () { return $f('#lock').classList.contains('hide'); }, { timeout: 5500, what: 'xác nhận mở khoá TAOPOSTER' }).catch(function () {});
      }
      if (!$f('#lock').classList.contains('hide')) say('🔐 Không thể tự mở khóa TAOPOSTER. Có thể mật khẩu trang đã thay đổi hoặc giao diện đăng nhập khác phiên bản.', 'warn');
    }
    if (lock && !lock.classList.contains('hide')) {
      s.note('TAOPOSTER đang khoá — chờ anh nhập mật khẩu…');
      say('🔐 TAOPOSTER đang <b>khoá mật khẩu</b>. Anh nhập mật khẩu ở khung TẠO POSTER, Huyền sẽ tự chạy tiếp (chờ tối đa 3 phút).', 'warn');
      await waitFor(function () { return $f('#lock').classList.contains('hide'); }, { timeout: 180000, what: 'mở khoá TAOPOSTER' });
    }
    var tp = $f('#tabProduct'); if (tp && !tp.classList.contains('on')) await click(tp, 'Prompt Sản Phẩm');
    s.ok();
  }

  async function openCatalog() {
    var s = step('Mở bảng tra cứu 📊 Danh Mục Thuốc (TRACUU_BAOGIA_V9)');
    if (!$f('#excelMask').classList.contains('show')) await click($f('#btnExcel'), 'Danh Mục Thuốc');
    await waitFor(function () { return $f('#excelMask').classList.contains('show'); }, { what: 'mở Danh Mục Thuốc' });
    // v2.18.0: KHÔNG dùng bản lưu tạm (có thể cũ/thiếu trên điện thoại) — tải lại TOÀN BỘ danh mục từ máy chủ rồi mới chọn thuốc.
    var rt = null; try { rt = FW().__DANHMUC_RT; } catch (_) {}
    var fresh = false, total = 0;
    if (rt && rt.FB && typeof rt.refresh === 'function') {
      var chip = $f('#fbChipFb'); if (chip && !chip.classList.contains('on')) await click(chip, 'nguồn realtime');
      s.note('Đang tải danh mục MỚI NHẤT, đầy đủ từ máy chủ…');
      var at0 = rt.FB.at;
      for (var tr = 0; tr < 2 && !fresh; tr++) {
        try { await Promise.race([Promise.resolve(rt.refresh(false)), sleep(25000)]); } catch (_) {}
        fresh = rt.FB.state !== 'error' && rt.FB.state !== 'loading' && rt.FB.rows.length > 0 && (rt.FB.at !== at0 || rt.FB.state === 'live' || rt.FB.state === 'poll');
        checkAbort();
      }
      total = rt.FB.rows.length;
      if (total) { try { rt.loadIntoEX(false); } catch (_) {} }
    }
    var clickedAt = 0;
    await waitFor(function () {
      if (fx('EX.step') === 2 && fx('EX.data.length') > 0 && (!total || fx('EX.data.length') >= total)) return true;
      var go = $f('#fbCardGo'), rt2 = FW().__DANHMUC_RT;
      if (go && !go.disabled && visible(go) && Date.now() - clickedAt > 4000 && (!rt2 || rt2.FB.rows.length || !clickedAt)) { clickedAt = Date.now(); flash(go); go.click(); }
      if (rt2 && total && rt2.FB.rows.length && fx('EX.data.length') < rt2.FB.rows.length) { try { rt2.loadIntoEX(false); } catch (_) {} }
      s.note(rt2 ? (rt2.FB.state === 'loading' ? 'Đang tải danh mục…' : rt2.FB.rows.length + ' sản phẩm') : '');
      return false;
    }, { timeout: 70000, interval: 400, what: 'tải danh mục thuốc' });
    // Bỏ chọn cũ & % CK cũ để không lẫn sản phẩm lần trước
    fx('EX.discounts={}');
    var clr = $f('#btnClearSel'); if (clr) await click(clr, 'LÀM MỚI'); else fx('EX.selected=new Set();renderExTable();renderExFoot();');
    try { fx('EX.search="";'); } catch (_) {}
    var n = fx('EX.data.length');
    s.ok(n + ' dòng sản phẩm' + (rt ? (fresh ? ' · bản mới nhất từ máy chủ ✓' : ' · ⚠️ chưa tải được máy chủ, đang dùng bản lưu tạm') : ''));
    return fx('EX.data.map(function(r,i){var m=EX.mapping;return {i:i,name:String(r[m.name]||"").trim(),dosage:String(r[m.dosage]||"").trim(),pack:String(r[m.packaging]||"").trim(),maker:String(r[m.manufacturer]||"").trim(),list:String(r[m.listPrice]||"").trim(),ideco:String(r[m.idecoPrice]||"").trim()};}).filter(function(x){return x.name;})');
  }

  async function chooseRows(plan, rows) {
    var picked = [];
    for (var k = 0; k < plan.products.length; k++) {
      var item = plan.products[k];
      var m = matchProduct(item.query, rows);
      var row = null;
      // v2.15.1: danh mục Cài đặt có hàm lượng (VD 8%) → ưu tiên đúng dòng hàm lượng đó trên bảng Danh Mục Thuốc
      if (m.best && m.list.length > 1 && item.catHl) {
        var hn = toks(item.catHl).filter(isNumTok);
        var hm = hn.length ? m.list.filter(function (x) { var t = toks(x.r.name + ' ' + x.r.dosage); return hn.every(function (n) { return t.indexOf(n) >= 0; }); }) : [];
        if (hm.length) { m.list = hm.concat(m.list.filter(function (x) { return hm.indexOf(x) < 0; })); m.best = hm[0]; m.ambiguous = hm.length > 1 && hm[0].s - hm[1].s < 0.05; }
      }
      // tên ở Cài đặt khác tên trên bảng Danh Mục → thử tên anh gõ, rồi so khớp mềm
      if (!m.best && item.typed) m = matchProduct(item.typed, rows);
      if (!m.best) {
        var ranked = rows.map(function (r) {
          var nt = toks(r.name + ' ' + r.dosage).filter(isWordTok), qw = toks((item.catName || '') + ' ' + (item.typed || item.query)).filter(isWordTok);
          var hit = 0; qw.forEach(function (t) { if (t.length >= 4 && nt.some(function (n) { return tokSim(t, n) >= 0.75; })) hit++; });
          return { r: r, s: hit };
        }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
        var seenR = {}; ranked = ranked.filter(function (x) { var k = fold(x.r.name + '|' + x.r.dosage); if (seenR[k]) return false; seenR[k] = 1; return true; }).slice(0, 10);
        if (ranked.length === 1 && mode === 'auto') { picked.push({ row: ranked[0].r, discount: item.discount }); continue; }
        if (ranked.length) {
          var ro = ranked.map(function (x, i) { return { label: x.r.name + (x.r.dosage ? ' · ' + x.r.dosage : '') + (x.r.pack ? ' · ' + x.r.pack : '') + (x.r.ideco ? ' · ' + x.r.ideco : ''), value: String(i), primary: i === 0 }; });
          ro.push({ label: 'Bỏ qua', value: 'skip' });
          var ra = await ask('Trên bảng Danh Mục Thuốc chưa có đúng tên <b>' + esc(item.catName || item.query) + '</b>. Anh chọn dòng đúng:', ro);
          if (ra !== 'skip') { var rr = ranked[+ra].r; if (!picked.some(function (p) { return p.row.i === rr.i; })) picked.push({ row: rr, discount: item.discount }); }
          continue;
        }
      }
      if (!m.best) {
        // thử tìm tên thuốc nằm trọn trong câu lệnh gốc
        var fr = fold(plan.raw || '');
        var inCmd = rows.filter(function (r) { var n = fold(r.name); return n.length >= 4 && fr.indexOf(n) >= 0 && !picked.some(function (p) { return p.row.i === r.i; }); })
          .sort(function (a, b) { return b.name.length - a.name.length; })[0];
        if (inCmd) { picked.push({ row: inCmd, discount: item.discount }); continue; }
        say('🔍 Không tìm thấy <b>' + esc(item.query) + '</b> trong Danh Mục Thuốc — Huyền bỏ qua SP này và làm tiếp (không dừng).', 'warn');
        continue;
      }
      if (m.ambiguous && !m.sameDrug && (mode !== 'auto' || m.best.s - m.list[1].s < 0.01)) {
        var html = 'Có ' + m.list.length + ' dòng khớp <b>' + esc(item.query) + '</b> trong Danh Mục Thuốc. Anh chọn đúng sản phẩm:';
        var opts = m.list.map(function (x, i) { return { label: x.r.name + (x.r.dosage ? ' · ' + x.r.dosage : '') + (x.r.pack ? ' · ' + x.r.pack : '') + (x.r.ideco ? ' · ' + x.r.ideco : ''), value: String(i), primary: i === 0 }; });
        opts.push({ label: 'Bỏ qua', value: 'skip' });
        var a = await ask(html, opts);
        if (a === 'skip') continue;
        row = m.list[+a].r;
      } else row = m.best.r;
      if (picked.some(function (p) { return p.row.i === row.i; })) continue;
      picked.push({ row: row, discount: item.discount });
    }
    return picked;
  }

  async function tickRows(picked) {
    var s = step('Tích chọn sản phẩm & khai báo % chiết khấu');
    for (var k = 0; k < picked.length; k++) {
      var p = picked[k], oi = p.row.i;
      s.note(p.row.name);
      await typeInto($f('#excelSearch'), p.row.name, 'tìm kiếm danh mục');
      await sleep(350); // bảng lọc lại sau 140ms — tránh bấm vào dòng cũ
      var ck = await waitFor(function () { return $f('#xtBody [data-ck="' + oi + '"]'); }, { timeout: 8000, what: 'dòng ' + p.row.name });
      // v2.15.2: TÍCH CHỌN TRƯỚC rồi mới ghi % CK mới — tích chọn sau có thể làm trang đặt lại CK mặc định (mức 12 hộp)
      if (!fx('EX.selected.has(' + oi + ')')) await click(ck, 'CHỌN');
      await waitFor(function () { return fx('EX.selected.has(' + oi + ')'); }, { timeout: 4000, what: 'tích chọn ' + p.row.name });
      if(p.discount==null){
        var defField=$f('#xtBody [data-dc="'+oi+'"]');
        var defCk=ckNum(defField&&defField.value);
        if(defCk==null)defCk=ckNum(exDisc(oi));
        if(defCk!=null)p.catalogRate=defCk;
      }
      if (p.discount != null) {
        var okd = await setRowDiscount(oi, p.discount);
        if (!fx('EX.selected.has(' + oi + ')')) { var ck2 = $f('#xtBody [data-ck="' + oi + '"]'); if (ck2) await click(ck2, 'CHỌN'); }
        s.note(p.row.name + ' · CK mới ' + p.discount + '%' + (okd ? ' ✓' : ' (ghi thẳng vào bảng)'));
      }
    }
    await typeInto($f('#excelSearch'), '', 'tìm kiếm danh mục');
    // Kiểm lại lần cuối trước NHẬP DỮ LIỆU: bảng vẽ lại có thể làm mất % vừa nhập
    await sleep(220);
    var ckBad = picked.filter(function (p) { return p.discount != null && ckNum(exDisc(p.row.i)) !== ckNum(p.discount); });
    for (var kb = 0; kb < ckBad.length; kb++) forceRowDiscount(ckBad[kb].row.i, ckBad[kb].discount);
    var ckList = picked.filter(function (p) { return p.discount != null; });
    var ckFail = ckList.filter(function (p) { return ckNum(exDisc(p.row.i)) !== ckNum(p.discount); });
    ckList.forEach(function(p){
      var field=$f('#xtBody [data-dc="'+p.row.i+'"]');
      if(field && 'value' in field && ckNum(field.value)!==ckNum(p.discount) && !ckFail.includes(p))ckFail.push(p);
    });
    if(ckFail.length)throw Error('Chưa lưu đúng chiết khấu, đã dừng trước khi nhập dữ liệu: '+ckFail.map(function(p){return p.row.name;}).join(', '));
    s.ok('Đã chọn ' + picked.length + ' sản phẩm' + picked.filter(function(p){return p.catalogRate!=null;}).map(function(p){return ' · '+p.row.name+' CK theo bảng '+p.catalogRate+'%';}).join('') + (ckList.length ? ' · CK mới trong bảng: ' + ckList.map(function (p) { return p.row.name + ' ' + p.discount + '%' + (ckFail.indexOf(p) >= 0 ? ' ⚠️' : ' ✓'); }).join(', ') : ''));
    var s2 = step('Bấm NHẬP DỮ LIỆU ✓');
    var btn = await waitFor(function () { var b = $f('#btnApplyExcel'); return b && !b.disabled && b; }, { what: 'nút NHẬP DỮ LIỆU' });
    await click(btn, 'NHẬP DỮ LIỆU');
    await waitFor(function () { return !$f('#excelMask').classList.contains('show'); }, { what: 'đóng Danh Mục' });
    var n = picked.length;
    // dọn các tab thừa từ lần làm trước để không tạo prompt dư
    fx('products.forEach(function(p,i){if(i>=' + n + ')Object.assign(p,emptyProduct(i+1));});renderPTabs();loadForm();');
    // NHẬP DỮ LIỆU xếp sản phẩm theo thứ tự dòng trong danh mục → ánh xạ tab theo tên
    var names = fx('products.slice(0,' + n + ').map(function(p){return p.name;})');
    var order = picked.slice().sort(function (a, b) { return a.row.i - b.row.i; });
    order.forEach(function (p, idx) { p.tab = idx + 1; p.formName = names[idx] || p.row.name; });
    s2.ok(order.map(function (p) { return 'SP' + p.tab + ': ' + p.formName; }).join(' · '));
    syncProductCk(order);
    return order;
  }

  async function gotoTab(id) {
    var b = $f('#ptabs .ptab[data-id="' + id + '"]');
    if (fx('activeTab') !== id) await click(b, 'Sản phẩm ' + id);
    await waitFor(function () { return fx('activeTab') === id; }, { what: 'chuyển Sản phẩm ' + id });
  }

  async function prepareProduct(p, plan) {
    var s = step('SP' + p.tab + ' · ' + p.formName + ': khai báo poster');
    await gotoTab(p.tab);
    if (plan.aspect) { var ab = $f('#aspectSeg button[data-a="' + plan.aspect + '"]'); if (ab && !ab.classList.contains('on')) await click(ab, 'khổ ảnh'); }
    var wantEtc = plan.etc == null ? true : !!plan.etc; // mặc định BẬT Thuốc kê toa trước khi tạo prompt (trừ khi lệnh nói "không kê toa"/OTC)
    if (!!fx('cur().isETC') !== wantEtc) { await click($f('#etcSw'), 'Thuốc kê toa (ETC)'); await sleep(250); }
    if (!!fx('cur().isETC') !== wantEtc) { await click($f('#etcSw'), 'Thuốc kê toa (ETC)'); await sleep(250); }
    var notes = [];
    if (plan.template) {
      var t = TEMPLATES.filter(function (x) { return x.key === plan.template; })[0];
      var chip = Array.prototype.filter.call(FD().querySelectorAll('#tplChips .tpl'), function (b) { return fold(b.textContent).indexOf(fold(t.label)) >= 0; })[0];
      if (chip) { await click(chip, t.label); notes.push(chip.textContent.replace('❝', '').trim()); }
      else notes.push('không thấy mẫu ' + t.label);
    }
    var dsc = $f('#f_description'), ckLine = ckPromptLine(p);
    if (plan.note || ckLine || (dsc && CK_MARK_RE.test(dsc.value))) {
      var curD = dsc.value.replace(CK_MARK_RE, '').trim();
      if (plan.note && curD.indexOf(plan.note) < 0) curD = (curD ? curD + ' ' : '') + plan.note;
      await typeInto(dsc, (curD ? curD + (ckLine ? '\n' : '') : '') + ckLine, ckLine ? 'Bối cảnh + CK mới' : 'Bối cảnh');
      if (ckLine) notes.push('CK mới ' + p.discount + '% đưa vào mẫu prompt');
    }
    notes.push(fx('cur().isETC') ? 'Kê toa: BẬT ✓' : 'Kê toa: TẮT');
    s.ok(notes.join(' · '));
    await pickImage(p, plan);
  }

  /* v2.6.2 — tự nhận dạng nhiều lượt, nếu AI chưa chắc: chờ người dùng chọn ảnh/tải ảnh lên rồi TIẾP TỤC đúng sản phẩm. */
  function drugImageCandidates() {
    try { return fx('drugImgState.results.map(function(c,i){return {i:i,url:c.url,rel:c.rel==null?null:+c.rel,w:c.w||0,h:c.h||0,src:c.src||"",title:c.title||""};})') || []; }
    catch (_) { return []; }
  }
  function closeDrugImageMask() {
    var mask = $f('#drugImgMask');
    if (mask && mask.classList.contains('show')) {
      var b = $f('#drugImgMask [data-close="drugImgMask"]');
      if (b) b.click();
    }
  }
  /* Khác với ask(): bấm ảnh là ĐÁNH DẤU, chỉ nút Tiếp tục mới xác nhận.
     Giữ Promise đang chạy và kết quả người dùng lựa chọn khi ở chế độ ⚡ tự động. */
  function askImageRecovery(p, why, candidates) {
    return new Promise(function (resolve, reject) {
      var safe = (candidates || []).filter(function (c) { return /^https?:\/\//i.test(c.url || '') || /^data:image\//i.test(c.url || ''); }).slice(0, 18);
      var box = say('🖼 <b>Chọn ảnh hộp thuốc cho ' + esc(p.formName) +
        (p.row && p.row.dosage ? ' · ' + esc(p.row.dosage) : '') + '</b>.<br>' +
        esc(why || 'AI chưa nhận diện chắc chắn tên và hàm lượng.') +
        '<br><b>Bấm 1 ảnh đúng là Huyền gắn ảnh và chạy tiếp ngay</b> (hoặc tải ảnh hộp thuốc từ máy).', 'warn');
      var pane = document.createElement('div');
      pane.innerHTML = '<div style="font-size:12px;color:#64748b;margin:7px 0">' +
        (safe.length ? 'Ảnh tìm được (' + safe.length + ' ảnh) — bấm vào ảnh đúng:' : 'Chưa có ảnh phù hợp trong kết quả tìm kiếm.') + '</div>' +
        '<div class="gr" style="max-height:260px;overflow:auto;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px">' + safe.map(function (c, k) {
          return '<button type="button" data-recover-k="' + k + '" title="' + esc(c.title || c.src || 'Chọn ảnh này') +
            '" style="min-height:86px;border:2px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#fff;cursor:pointer;position:relative">' +
            '<img src="' + esc(c.url) + '" referrerpolicy="no-referrer" loading="lazy" style="width:100%;height:76px;object-fit:contain;background:#fff">' +
            '<span style="display:block;font-size:10px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Ảnh ' + (k + 1) + ' · ' + esc(c.src || 'Web') + '</span></button>';
        }).join('') + '</div>' +
        '<label style="display:flex;align-items:center;gap:8px;padding:10px;margin-top:10px;background:#fff7ed;border:1.5px dashed #fb923c;border-radius:10px;cursor:pointer;font-weight:750;color:#9a3412">' +
        '📎 Tải ảnh hộp thuốc từ máy <input data-recover-file type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/*" style="display:none"></label>' +
        '<div data-recover-status style="margin:6px 0;font-size:12px;font-weight:700;color:#166534">Chưa chọn ảnh</div>' +
        '<div class="ch" style="display:flex;flex-wrap:wrap;gap:6px">' +
        '<button type="button" data-recover-act="retry">🔍 Tìm rộng hơn</button>' +
        '<button type="button" data-recover-act="skip">Bỏ qua sản phẩm</button>' +
        '<button type="button" data-recover-act="stop">⏹ Dừng</button></div>';
      box.appendChild(pane); scroll();
      var ended = false, watch = 0;
      var status = pane.querySelector('[data-recover-status]');
      var before = ''; try { before = String(fx('cur().imageBase64||""')).slice(-64); } catch (_) {}
      var siteSel = -2, busySince = 0;
      function finish(v) {
        if (ended) return;
        ended = true; clearInterval(watch); clearPending(box);
        pane.querySelectorAll('button, input').forEach(function (b) { b.disabled = true; });
        if (run) run.pending = null;
        if (v === 'stop') reject(AbortErr()); else resolve(v);
      }
      function pickK(k) {
        var c = safe[k]; if (!c) return;
        pane.querySelectorAll('[data-recover-k]').forEach(function (b) { var on = +b.dataset.recoverK === k; b.style.borderColor = on ? '#ea580c' : '#e2e8f0'; b.style.boxShadow = on ? '0 0 0 2px #fed7aa' : 'none'; });
        status.textContent = '⏳ Đã chọn ảnh ' + (k + 1) + ' — Huyền đang gắn ảnh và chạy tiếp…';
        finish({ type: 'candidate', candidate: Object.assign({}, c, { pos: k }) });
      }
      pane.querySelectorAll('[data-recover-k]').forEach(function (b) { b.onclick = function () { pickK(+b.dataset.recoverK); }; });
      pane.querySelector('[data-recover-file]').onchange = function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        if (!/^image\//i.test(f.type) || f.size > 15 * 1024 * 1024) { status.textContent = '⚠️ Chỉ chọn ảnh JPG, PNG, WebP (tối đa 15 MB).'; return; }
        status.textContent = '⏳ Đã nhận ' + f.name + ' — Huyền đang gắn ảnh…';
        finish({ type: 'upload', file: f });
      };
      pane.querySelectorAll('[data-recover-act]').forEach(function (b) { b.onclick = function () { finish(b.dataset.recoverAct === 'stop' ? 'stop' : { type: b.dataset.recoverAct }); }; });
      // Trả lời từ tab Chat / HUYỀN LIVE: "Ảnh 2", "tìm rộng hơn", "bỏ qua", "dừng"
      var opts = safe.slice(0, 9).map(function (c, k) { return { label: 'Ảnh ' + (k + 1), value: 'k' + k, primary: k === 0 }; })
        .concat([{ label: '🔍 Tìm rộng hơn', value: 'retry' }, { label: 'Bỏ qua sản phẩm', value: 'skip' }, { label: '⏹ Dừng', value: 'stop' }]);
      setPending(box, opts, function (v) {
        if (/^k\d+$/.test(String(v))) pickK(+String(v).slice(1));
        else finish(v === 'stop' ? 'stop' : { type: v });
      }, { kind: 'image', thumbs: safe.slice(0, 9).map(function (c) { return c.url; }) });
      if (run) run.pending = function () { finish('stop'); };
      // Anh chọn ảnh/bấm DÙNG ẢNH ĐÃ CHỌN ngay trên trang TẠO POSTER → Huyền nhận biết và chạy tiếp, không treo.
      watch = setInterval(function () {
        if (ended) return;
        try {
          var nowImg = String(fx('cur().imageBase64||""'));
          if (nowImg && nowImg.slice(-64) !== before && +fx('activeTab') === +p.tab) { status.textContent = '✅ Đã nhận ảnh anh gắn trên trang — chạy tiếp.'; finish({ type: 'applied' }); return; }
          var si = +fx('drugImgState.selectedIndex'), busy = !!fx('drugImgState.busy');
          if (si >= 0 && busy) {
            if (!busySince) busySince = Date.now();
            if (Date.now() - busySince > 10000) { // trang lấy ảnh gốc quá lâu → Huyền tự lấy ảnh qua đường nhanh
              var live = drugImageCandidates().find(function (x) { return x.i === si; });
              if (live) { status.textContent = '⚡ Trang lấy ảnh quá lâu — Huyền lấy ảnh ' + (si + 1) + ' qua đường nhanh…'; finish({ type: 'candidate', candidate: live }); return; }
            }
          } else busySince = 0;
          if (si !== siteSel) { siteSel = si; if (si >= 0) status.textContent = 'Anh đã chọn ảnh ' + (si + 1) + ' trên trang — bấm DÙNG ẢNH ĐÃ CHỌN hoặc bấm ảnh ở đây.'; }
        } catch (_) {}
      }, 700);
    });
  }
  /* Dùng đúng lựa chọn trên trang, kiểm tra ảnh đã được ghi vào sản phẩm trước khi cho chạy prompt. */
  function blobToDataUrl(b) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(b); }); }
  async function fetchImgData(u, ms) {
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, ms);
    try {
      var r = await fetch(u, { cache: 'no-store', signal: ctl.signal, referrerPolicy: 'no-referrer' });
      if (!r.ok) return '';
      var b = await r.blob();
      if (!b || !b.size || (b.type && !/^image\//i.test(b.type))) return '';
      var d = await blobToDataUrl(b);
      return /^data:image\//i.test(d) ? d : (/^data:/i.test(d) ? d.replace(/^data:[^;,]*/, 'data:image/jpeg') : '');
    } catch (_) { return ''; } finally { clearTimeout(tm); }
  }
  function okImgData(v) { v = String(v || ''); if (/^data:image\//i.test(v)) return v; if (/^[A-Za-z0-9+/=\s]{300,}$/.test(v.slice(0, 400))) return 'data:image/png;base64,' + v.replace(/\s+/g, ''); return ''; }
  function firstOk(list, ms) {
    return new Promise(function (res) {
      var left = list.length, over = false;
      var tm = setTimeout(function () { if (!over) { over = true; res(''); } }, ms);
      function one(v) { if (over) return; if (v) { over = true; clearTimeout(tm); res(v); return; } if (--left <= 0) { over = true; clearTimeout(tm); res(''); } }
      list.forEach(function (pr) { Promise.resolve(pr).then(one, function () { one(''); }); });
    });
  }
  /* v2.18.0: lấy ảnh gốc qua 4 đường SONG SONG (bộ tìm ảnh của trang, tải thẳng, 2 máy chủ chuyển ảnh) — đường nào xong trước dùng luôn, tối đa 25 giây. */
  async function fetchImageDataUrl(url) {
    if (/^data:image\//i.test(url || '')) return url;
    var W = FW(), enc = encodeURIComponent(url), list = [];
    try { if (W && W.MIE && W.MIE.toBase64) list.push(Promise.resolve().then(function () { return W.MIE.toBase64(url); }).then(okImgData)); } catch (_) {}
    list.push(fetchImgData(url, 15000));
    list.push(sleep(300).then(function () { return fetchImgData('https://wsrv.nl/?url=' + enc + '&output=jpg&w=1600&we', 20000); }));
    list.push(sleep(800).then(function () { return fetchImgData('https://images.weserv.nl/?url=' + enc + '&output=jpg&w=1600&we', 20000); }));
    return firstOk(list, 25000);
  }
  /* Ảnh quá lớn làm bước tạo prompt chậm/treo trên điện thoại → thu về tối đa 1600px. */
  async function shrinkDataUrl(d) {
    try {
      var img = await new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = d; });
      var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
      if (!W0 || !H0) return d;
      var k = Math.min(1, 1600 / Math.max(W0, H0));
      if (k >= 1 && d.length < 1800000) return d;
      var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(W0 * k)); cv.height = Math.max(1, Math.round(H0 * k));
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', 0.92);
    } catch (_) { return d; }
  }
  function setImageDirect(data, idx) {
    var W = FW(); W.__hkpiImg = data;
    fx('(function(){var d=window.__hkpiImg;delete window.__hkpiImg;try{if(' + (+idx) + '>=0)drugImgState.selectedIndex=' + (+idx) + ';}catch(_){}setProductImage(d,drugImgMimeFromDataUrl(d));try{drugImgState.busy=false;}catch(_){}try{closeMask("drugImgMask");}catch(_){}try{toast("Đã gắn ảnh vào Sản phẩm "+activeTab+" ✓");}catch(_){}return true;})()');
  }
  /* Dùng đúng lựa chọn, kiểm tra ảnh đã được ghi vào sản phẩm trước khi cho chạy prompt. */
  async function applyFoundDrugImage(p, c, s) {
    if (!c) return false;
    try {
      if (+fx('activeTab') !== +p.tab) await gotoTab(p.tab);
      var no = (c.pos != null ? c.pos : c.i) + 1;
      s.note('⚡ Đang lấy ảnh gốc ' + no + '…');
      var data = await fetchImageDataUrl(c.url);
      checkAbort();
      if (!data) { // đường dự phòng: nút DÙNG ẢNH ĐÃ CHỌN của trang (giới hạn 20 giây, không chờ mãi)
        try { fx('drugImgState.busy=false'); } catch (_) {}
        var card = $f('#drugImgGrid [data-imgidx="' + c.i + '"]');
        if (!card) { s.note('Không tải được ảnh này. Anh chọn ảnh khác hoặc tải ảnh từ máy.'); return false; }
        await click(card, 'ảnh thuốc ' + (c.i + 1)); await sleep(300);
        var use = $f('#drugImgUse');
        if (!use || use.disabled) return false;
        var prev = String(fx('cur().imageBase64||""')).slice(-64);
        await click(use, 'DÙNG ẢNH ĐÃ CHỌN');
        var ok = await waitFor(function () { var u = String(fx('cur().imageBase64||""')); return !!u && u.slice(-64) !== prev; }, { timeout: 20000, interval: 350, what: 'gắn ảnh' }).catch(function (e) { if (e.abort) throw e; return false; });
        try { fx('drugImgState.busy=false'); } catch (_) {}
        if (!ok) return false;
      } else {
        data = await shrinkDataUrl(data);
        setImageDirect(data, c.i);
        if (!fx('!!cur().imageBase64')) return false;
      }
      closeDrugImageMask();
      p.imgPicked = c;
      delete p.deferredImage; // xác nhận đã có ảnh, mở khóa bước tạo prompt của hàng chờ
      s.ok('Đã gắn ảnh ' + no + ' · ' + (c.src || 'nguồn tìm kiếm'));
      return true;
    } catch (e) {
      if (e.abort) throw e;
      s.note('Chưa lấy được ảnh gốc (' + (e.message || e) + '). Anh có thể thử ảnh khác hoặc tải từ máy.');
      return false;
    }
  }
  async function pickImage(p, plan) {
    var has = !!fx('!!cur().imageBase64');
    if (has && !plan.newImage) { step('SP' + p.tab + ': đã có ảnh sản phẩm').ok('Giữ ảnh hiện có'); return; }
    var s = step('SP' + p.tab + ': 🔎 TÌM ẢNH THUỐC');
    await click($f(has ? '#btnDrugImageSearch2' : '#btnDrugImageSearch1'), 'TÌM ẢNH THUỐC');
    await waitFor(function () { var mask = $f('#drugImgMask'); return mask && mask.classList.contains('show'); }, { what: 'mở khung tìm ảnh' });
    async function searched(relax) {
      if (relax) { var btn = $f('#drugImgRelax'); if (!btn) throw new Error('Trang chưa có nút TÌM RỘNG HƠN.'); await click(btn, 'TÌM RỘNG HƠN'); }
      await sleep(600);
      await waitFor(function () { var btn = $f('#drugImgGo'); return !fx('drugImgState.busy') && btn && !btn.disabled; },
        { timeout: 120000, interval: 400, what: 'quét ảnh đa nguồn', tick: function () { s.note(drugImageCandidates().length + ' ảnh…'); } });
      return drugImageCandidates();
    }
    var list = [], reason = '';
    try { list = await searched(false); } catch (e) { if (e.abort) throw e; reason = e.message || 'Tìm ảnh gặp lỗi mạng'; }
    if (!list.length) {
      s.note('Chưa có kết quả — đang thử tìm rộng hơn…');
      try { list = await searched(true); } catch (e) { if (e.abort) throw e; reason = e.message || 'Không tìm rộng hơn được'; }
    }
    var want = p.formName || (p.row && p.row.name) || '';
    var dosage = p.row && p.row.dosage || '';
    var maker = p.row && p.row.maker || '';
    // Đánh giá TẤT CẢ ảnh theo văn bản để xếp thứ tự; không loại trước khi AI xem ảnh.
    // Xem nhiều lượt 6 ảnh, tối đa 18 ảnh thay vì chỉ 8 ảnh đầu như bản cũ.
    var verifiedTried = false, triedRelax = false;
    for (;;) {
      checkAbort();
      var ranked = list.slice().map(function (c) { c.ts = imgTextScore(c, want + (dosage ? ' ' + dosage : '')); return c; })
        .sort(function (a, b) { return (b.ts + (b.rel || 0)) - (a.ts + (a.rel || 0)) || a.i - b.i; });
      if (ranked.length && !plan.pickImage && !verifiedTried) {
        var ep = visionEndpoint();
        if (ep) {
          for (var k = 0; k < Math.min(ranked.length, 12); k += 6) {
            checkAbort();
            var batch = ranked.slice(k, k + 6);
            s.note('🧠 AI xem ảnh ' + (k + 1) + '–' + (k + batch.length) + '/' + Math.min(ranked.length, 12) + ' (ảnh rõ hơn để đọc hàm lượng)…');
            var ai = await aiPickImage(batch, want + (dosage ? ' · Hàm lượng/quy cách: ' + dosage : '') + (maker ? ' · Nhà sản xuất: ' + maker : ''));
            if (ai && ai.types) ai.types.forEach(function (t, ii) { if (batch[ii] && /^(vi|to|khac)$/.test(t)) batch[ii].bad = true; if (batch[ii] && /^(hop|chai)$/.test(t)) batch[ii].boxy = true; });
            if (!ai) { reason = 'Dịch vụ AI chưa phản hồi hoặc không đọc được ảnh. Chọn ảnh thủ công để tiếp tục.'; break; }
            if (ai.best > 0) {
              var approved = [batch[ai.best - 1]].concat((ai.ok || []).map(function (n) { return batch[n - 1]; }).filter(Boolean));
              for (var ix = 0; ix < approved.length; ix++) {
                if (await applyFoundDrugImage(p, approved[ix], s)) return;
              }
              reason = 'AI nhận ra ảnh phù hợp nhưng nguồn ảnh không tải được. Anh chọn ảnh khác hoặc tải trực tiếp.';
            }
          }
          if (!reason) reason = 'AI chưa đọc rõ tên/hàm lượng trên các ảnh đã xem; các ảnh vẫn được giữ để anh chọn.';
        } else reason = 'Chưa kết nối được AI thị giác; anh có thể chọn ảnh tìm được hoặc tải ảnh lên.';
      }
      verifiedTried = true;
      // Nếu website đã tự đóng hộp tìm ảnh sau một lần tải thất bại, mở lại để người dùng chọn ảnh.
      var mask = $f('#drugImgMask');
      if (!mask || !mask.classList.contains('show')) {
        try {
          await click($f('#btnDrugImageSearch2') || $f('#btnDrugImageSearch1'), 'mở lại ảnh tìm kiếm');
          await waitFor(function () { return $f('#drugImgMask') && $f('#drugImgMask').classList.contains('show'); },
            { timeout: 10000, what: 'mở lại danh sách ảnh' });
          var fresh = drugImageCandidates();
          if (fresh.length) { list = fresh; ranked = fresh.slice().map(function (c) { c.ts = imgTextScore(c, want + ' ' + dosage); return c; })
            .sort(function (a, b) { return (b.ts + (b.rel || 0)) - (a.ts + (a.rel || 0)) || a.i - b.i; }); }
        } catch (e) { if (e.abort) throw e; reason = 'Đang chờ người dùng tải ảnh từ máy. ' + (e.message || e); }
      }
      if (!list.length && !reason) reason = 'Chưa có ảnh trong kết quả tìm kiếm.';
      if (!plan.pickImage) {
        // v2.18.0 — TỰ CHỌN ẢNH ở MỌI chế độ: không hỏi, không dừng. Ưu tiên ảnh AI thấy là hộp/chai, bỏ ảnh AI thấy là vỉ/tờ rơi, rồi theo điểm tên + hàm lượng.
        var pool = ranked.filter(function (c) { return c.boxy; }).concat(ranked.filter(function (c) { return !c.boxy && !c.bad; }), ranked.filter(function (c) { return c.bad; })).slice(0, 8);
        for (var ai2 = 0; ai2 < pool.length; ai2++) {
          checkAbort();
          s.note('⚡ Tự chọn ảnh khớp nhất (' + (ai2 + 1) + '/' + pool.length + ')…');
          if (await applyFoundDrugImage(p, pool[ai2], s)) { p.imgAuto = true; s.ok('⚡ Tự chọn ảnh ' + (pool[ai2].i + 1) + (pool[ai2].boxy ? ' (AI thấy là hộp thuốc)' : ' (khớp tên/hàm lượng nhất)') + ' → tạo prompt luôn'); return; }
        }
        if (!triedRelax) {
          triedRelax = true; reason = '';
          s.note('Chưa có ảnh tải được — tự TÌM RỘNG HƠN…');
          try { list = await searched(true); verifiedTried = false; } catch (e) { if (e.abort) throw e; list = []; }
          continue;
        }
        p.error = 'Không tìm được ảnh hộp thuốc tải được'; p.noBox = true;
        closeDrugImageMask();
        s.warn('⏭ Không có ảnh tải được — bỏ qua SP này, Huyền làm tiếp sản phẩm khác (không dừng)');
        return;
      }
      s.warn('⏸ Chờ chọn ảnh đúng — không bỏ qua sản phẩm');
      var picked = await askImageRecovery(p, reason, ranked);
      if (picked.type === 'applied') {
        closeDrugImageMask(); delete p.deferredImage; p.imgByUser = true;
        p.imgPicked = { manual: true, src: 'Ảnh anh gắn trên trang' }; s.ok('✅ Đã nhận ảnh anh chọn — tiếp tục tạo prompt'); return;
      }
      if (picked.type === 'skip') {
        p.error = 'Người dùng chọn bỏ qua vì không có ảnh phù hợp'; p.noBox = true;
        closeDrugImageMask(); s.warn('Đã bỏ qua theo yêu cầu'); return;
      }
      if (picked.type === 'retry') {
        reason = '';
        try { list = await searched(true); verifiedTried = false; }
        catch (e) { if (e.abort) throw e; reason = 'Không tìm thêm được: ' + (e.message || e); }
        continue;
      }
      if (picked.type === 'upload') {
        var added = false;
        try { added = await useUploadedImage(p, picked.file); }
        catch (e) { if (e.abort) throw e; reason = e.message || 'Trang không đọc được ảnh'; }
        if (added) { closeDrugImageMask(); delete p.deferredImage; p.imgByUser = true; p.imgPicked = { manual: true, src: 'Ảnh người dùng tải lên', title: picked.file.name }; s.ok('✅ Đã nhận ảnh ' + picked.file.name + ' — tiếp tục tạo prompt'); return; }
        reason = 'Trang TẠO POSTER chưa nhận được ảnh tải lên. Anh thử ảnh JPG/PNG khác.';
        continue;
      }
      if (picked.type === 'candidate') {
        if (await applyFoundDrugImage(p, picked.candidate, s)) { p.imgByUser = true; return; }
        reason = 'Không lấy được ảnh đã chọn từ website nguồn. Anh thử ảnh khác hoặc tải ảnh từ máy.';
        // Trang ảnh có thể đóng mask khi tải thất bại; mở lại để chọn tiếp mà không làm lại toàn bộ poster.
        if (!$f('#drugImgMask') || !$f('#drugImgMask').classList.contains('show')) {
          await click($f('#btnDrugImageSearch2') || $f('#btnDrugImageSearch1'), 'TÌM ẢNH THUỐC');
          await waitFor(function () { return $f('#drugImgMask') && $f('#drugImgMask').classList.contains('show'); }, { what: 'mở lại khung tìm ảnh' });
          list = drugImageCandidates(); verifiedTried = true;
        }
      }
    }
  }

  async function useUploadedImage(p, file) {
    try { if (+fx('activeTab') !== +p.tab) await gotoTab(p.tab); var d0 = await shrinkDataUrl(await blobToDataUrl(file)); if (/^data:image\//i.test(d0)) { setImageDirect(d0, -1); if (fx('!!cur().imageBase64')) return true; } } catch (e) { if (e.abort) throw e; }
    var W = FW(), inp = $f('#upInput'); if (!inp || !W) return false;
    var before = fx('cur().imageBase64||""');
    try { var dt = new W.DataTransfer(); dt.items.add(new W.File([file], file.name || 'hop_thuoc.jpg', { type: file.type || 'image/jpeg' })); inp.files = dt.files; } catch (e) { return false; }
    inp.dispatchEvent(new W.Event('change', { bubbles: true }));
    var ok = await waitFor(function () { var b = fx('cur().imageBase64||""'); return b && b !== before; }, { timeout: 15000, interval: 300, what: 'gắn ảnh đính kèm', soft: true }).catch(function () { return false; });
    return !!ok;
  }
  /* Metadata chỉ dùng XẾP HẠNG; không chặn ảnh trước khi AI đọc. Hàm lượng khác bị trừ điểm. */
  function imgTextScore(c, name) {
    var decoded = String(c.url || '');
    try { decoded = decodeURIComponent(decoded.replace(/%(?![0-9a-f]{2})/gi, '')); } catch (_) {}
    var hay = fold((c.title || '') + ' ' + decoded.replace(/[-_/.+]/g, ' '));
    var baseName = String(name || '').replace(/\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|iu|ui|%)\b/gi, ' ');
    var words = toks(baseName).filter(function (t) { return t.length > 2 && !/^(hop|box|chai|vi|vien|thuoc|mg|ml|quy|cach|nha|san|xuat)$/.test(t); });
    var hit = words.filter(function (t) { return hay.indexOf(t) >= 0; }).length / Math.max(1, words.length);
    var normStrength = function (str) { return fold(str).replace(/\s+/g, '').replace(/,/g, '.'); };
    var strength = (String(name).match(/\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|iu|ui|%)\b/gi) || []).map(normStrength);
    var strengthInMeta = (hay.match(/\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|iu|ui|%)\b/gi) || []).map(normStrength);
    var strengthScore = strength.length && strengthInMeta.length ?
      (strength.some(function (x) { return strengthInMeta.indexOf(x) >= 0; }) ? 0.7 : -1.8) : 0;
    var kind = 0;
    if (/\b(hop|box|pack|packshot|carton)\b/.test(hay)) kind += 0.3;
    if (/to huong dan|huong dan su dung|\bhdsd\b|leaflet|insert|to roi|brochure|catalog|poster|banner|quang cao|khuyen mai|\bsale\b/.test(hay)) kind -= 0.6;
    if (/\b(vi thuoc|vi nhom|blister|strip)\b/.test(hay)) kind -= 0.45;
    if (c.w && c.h) { var ar = c.w / c.h; if (ar > 2.2 || ar < 0.45) kind -= 0.35; if (c.w < 220 || c.h < 220) kind -= 0.2; }
    return hit + strengthScore + kind;
  }
  function visionEndpoint() {
    var k = ''; try { k = FW() && FW().eval('typeof KIE_API_KEY!=="undefined"?KIE_API_KEY:""'); } catch (_) {}
    if (k) return { base: KIE_TERRA_ENDPOINT, model: 'gpt-6-2-sol', key: k };
    return CFG.key ? aiEndpoint() : null;
  }
  async function thumbData(url) {
    try {
      var src = url;
      try { var b = FW().MIE && FW().MIE.toBase64 ? await Promise.race([FW().MIE.toBase64(url), sleep(9000).then(function () { return null; })]) : null; if (b) src = String(b).indexOf('data:') === 0 ? b : 'data:image/png;base64,' + b; } catch (_) {}
      if (src.indexOf('data:') !== 0) return url;
      var img = await new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; });
      var k = Math.min(1, 960 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', 0.88);
    } catch (_) { return url; }
  }
  async function aiPickImage(cands, name) {
    var ep = visionEndpoint(); if (!ep || !cands.length) return null;
    var thumbs = await Promise.all(cands.map(function (c) { return thumbData(c.url); }));
    var content = [{ type: 'text', text: 'Bạn là dược sĩ chọn ảnh làm poster bán hàng. Thuốc cần tìm: "' + name + '". Có ' + cands.length + ' ảnh đánh số 1..' + cands.length + '. ' +
      'Phân loại TỪNG ảnh: "hop" = ảnh chụp HỘP GIẤY bao bì thuốc (packshot, thấy mặt hộp, có thể kèm vỉ/chai bên cạnh); "chai" = chai/lọ/tuýp/gói (chỉ hợp lệ khi thuốc dạng siro, kem, gói…); "vi" = chỉ có vỉ thuốc/viên thuốc, KHÔNG có hộp; "to" = tờ hướng dẫn sử dụng, tờ rơi, brochure, poster, banner quảng cáo, bảng giá, ảnh có nhiều chữ; "khac" = người, logo, ảnh khác. ' +
      'Chỉ chọn "hop" hoặc "chai" nếu thấy chính xác tên thương mại và hàm lượng, kể cả ảnh hộp nghiêng, có vỉ thuốc đặt bên cạnh. So khớp đơn vị mg/g/ml, không nhầm 10mg với 20mg. Nếu chữ mờ/không đọc được, KHÔNG khẳng định ảnh sai; đánh dấu không chắc chắn bằng best=0 để người dùng duyệt. Không chọn "vi", "to", "khac" nếu có hộp đúng. Ưu tiên hình hộp đủ rõ, nền sạch. ' +
      'Chỉ trả JSON một dòng: {"types":["hop"|"chai"|"vi"|"to"|"khac" cho từng ảnh theo thứ tự],"best":số ảnh tốt nhất hoặc 0 nếu không có ảnh hộp/chai đúng tên,"ok":[các ảnh hộp đúng khác],"why":"ghi chú ngắn"}' }];
    cands.forEach(function (c, i) { content.push({ type: 'text', text: 'Ảnh ' + (i + 1) + (c.title ? ' — tiêu đề: ' + c.title : '') }); content.push({ type: 'image_url', image_url: { url: thumbs[i] || c.url } }); });
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 30000);
    try {
      var t = await kieOnlyCompletion([{role:'user',content:content}],ctl.signal);
      var m = String(t).match(/\{[\s\S]*\}/); if (!m) return null;
      var o = JSON.parse(m[0]); o.best = +o.best || 0; if (o.best < 0 || o.best > cands.length) return null;
      o.ok = (Array.isArray(o.ok) ? o.ok : []).map(Number).filter(function (k) { return k >= 1 && k <= cands.length; });
      o.why = String(o.why || '').slice(0, 80);
      var ty = Array.isArray(o.types) ? o.types.map(function (x) { return String(x || '').toLowerCase(); }) : [];
      // Thiếu phân loại thì không xem là ảnh đã được xác nhận.
      var okType = function (k) { var t = ty[k - 1]; return t === 'hop' || t === 'chai'; };
      if (o.best && !okType(o.best)) o.best = 0; // AI lỡ chọn vỉ/tờ rơi → không nhận
      o.ok = o.ok.filter(okType);
      if (!o.best) { var boxes = ty.map(function (t, i) { return t === 'hop' ? i + 1 : 0; }).filter(Boolean); if (boxes.length && o.ok.length) o.best = o.ok[0]; }
      o.types = ty;
      return o;
    } catch (_) { return null; } finally { clearTimeout(tm); }
  }
  /* Cổng kiểm tra trước khi tạo prompt: xem lại ảnh đã gắn cho từng SP */
  async function reviewImages(order, plan) {
    var ok = order.filter(function (p) { return !p.error; }); if (!ok.length) return;
    for (;;) {
      if (!plan.pickImage) return; // v2.18.0: chọn ảnh xong là tạo prompt + tạo ảnh LUÔN (chỉ dừng xem ảnh khi lệnh nói "cho anh chọn ảnh")
      if (ok.every(function (p) { return p.imgByUser; })) { step('Ảnh do anh chọn').ok('Bỏ qua bước hỏi lại — tạo prompt ngay'); return; }
      var imgs = ok.map(function (p) { return { p: p, b64: fx('(products.find(function(x){return x.id===' + p.tab + '})||{}).imageBase64||""') || '' }; });
      var grid = '<div class="gr">' + imgs.map(function (x) { return '<button data-pick="' + x.p.tab + '" title="Bấm để chọn lại ảnh SP' + x.p.tab + '">' + (x.b64 ? '<img src="' + esc(String(x.b64).indexOf('data:') === 0 ? x.b64 : 'data:image/png;base64,' + x.b64) + '">' : '<span style="font-size:11px">chưa có ảnh</span>') + '<em>SP' + x.p.tab + ' · ' + esc(x.p.formName).slice(0, 18) + '</em></button>'; }).join('') + '</div>';
      var a = await ask('🛑 Huyền <b>dừng lại trước khi tạo prompt</b>. Ảnh đã gắn đúng bao bì chưa? (bấm vào ảnh sai để chọn lại)', [{ label: '✅ Đúng hết — tạo prompt', value: 'go', primary: true }, { label: '⏹ Dừng', value: 'stop' }], grid);
      if (a === 'stop') throw AbortErr();
      if (a === 'go') return;
      var p = ok.find(function (x) { return String(x.tab) === String(a); }); if (!p) return;
      await gotoTab(p.tab);
      await pickImage(p, Object.assign({}, plan, { newImage: true, pickImage: true }));
    }
  }

  async function producePosterForProduct(p, plan, publishMode, index, total) {
    var autoRetry = 1;
    for (;;) {
      try { await makeImage(p, plan); }
      catch (e) {
        if (e.abort) throw e;
        if (autoRetry-- > 0) { say('🔁 SP' + p.tab + ': tạo ảnh lỗi (' + esc(e.message || e) + ') — Huyền tự thử lại 1 lần.', 'warn'); continue; }
        if (true) { p.error = e.message || 'Không tạo được ảnh'; say('⚠️ SP' + p.tab + ': ' + esc(p.error) + ' — Huyền chuyển sang sản phẩm kế tiếp.', 'warn'); break; }
        var r1 = await ask('❌ SP' + p.tab + ' ' + esc(p.formName) + ': ' + esc(e.message), [{ label: '🔁 Thử tạo lại', value: 'retry', primary: true }, { label: 'Bỏ qua SP này', value: 'skip' }, { label: '⏹ Dừng', value: 'stop' }]);
        if (r1 === 'stop') throw AbortErr();
        if (r1 === 'retry') continue;
        p.error = e.message; break;
      }
      if (publishMode === 'review') {
        var r2 = await ask('Poster <b>' + esc(p.formName) + '</b> đã xong. Anh duyệt:', [{ label: '✅ Đăng lên Quản trị', value: 'pub', primary: true }, { label: '🔁 Tạo lại ảnh', value: 'again' }, { label: 'Không đăng', value: 'no' }], '<div class="pv"><img src="' + esc(p.imageUrl) + '"></div>');
        if (r2 === 'again') continue;
        if (r2 === 'no') { p.skipPub = true; }
      }
      break;
    }
    if (p.error || !p.imageUrl) return;
    if (publishMode !== 'create' && !p.skipPub) {
      try { await publish(p, plan); }
      catch (e) { if (e.abort) throw e; p.error = e.message; say('❌ Đăng SP' + p.tab + ' lỗi: ' + esc(e.message), 'err'); }
      if (typeof index === 'number' && typeof total === 'number' && index < total - 1) {
        var tb = $p('#btn-poster'); if (tb) await click(tb, 'TẠO POSTER');
      }
    }
  }

  /* v2.6.5 — Bảng điều khiển hàng chờ: xem toàn lượt, lọc lỗi, xử lý một mục, xử lý lần lượt và bỏ qua mục không có ảnh. */
  function askDeferredManager(order) {
    return new Promise(function (resolve, reject) {
      var box = say('📋 <b>DANH SÁCH CHỜ XỬ LÝ ẢNH</b> · các poster đã xong không bị chạy lại.', 'warn');
      var pane = document.createElement('div');
      pane.style.cssText = 'margin-top:9px;padding:10px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:11px';
      pane.innerHTML = '<div data-dm-count style="font-weight:800;color:#334155;font-size:12px;margin-bottom:7px"></div>' +
        '<label style="display:flex;gap:7px;align-items:center;font-size:12px;font-weight:700;cursor:pointer;margin:8px 0"><input data-dm-only type="checkbox"> Chỉ hiện các sản phẩm còn lỗi / chờ ảnh</label>' +
        '<div data-dm-list style="max-height:290px;overflow:auto"></div>' +
        '<div data-dm-actions class="ch" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:10px"></div>';
      box.appendChild(pane); scroll();
      var only = pane.querySelector('[data-dm-only]');
      var content = pane.querySelector('[data-dm-list]');
      var actions = pane.querySelector('[data-dm-actions]');
      var ended = false;
      function pendingItems() { return order.filter(function (p) { return !p.error && p.deferredImage; }); }
      function finish(action) {
        if (ended) return;
        ended = true;
        pane.querySelectorAll('button,input').forEach(function (b) { b.disabled = true; });
        if (run) run.pending = null;
        if (action === 'stop') reject(AbortErr());
        else resolve(action);
      }
      function button(label, action, primary, disabled) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = label;
        if (primary) b.className = 'p';
        b.disabled = !!disabled;
        b.onclick = function () { finish(action); };
        actions.appendChild(b);
      }
      function render() {
        var wait = pendingItems();
        var miss = wait.filter(function (p) { return p.deferredImage.kind === 'missing'; });
        var successes = order.filter(function (p) { return !p.error && !p.deferredImage && (p.published || p.imageUrl); }).length;
        var failed = order.filter(function (p) { return !!p.error; }).length;
        pane.querySelector('[data-dm-count]').textContent = '✅ Đã tạo: ' + successes + '   ·   ⏳ Chờ ảnh: ' + wait.length + '   ·   ❌ Lỗi/bỏ qua: ' + failed;
        var show = only.checked ? order.filter(function (p) { return p.error || p.deferredImage; }) : order;
        content.innerHTML = show.map(function (p) {
          var deferred = p.deferredImage;
          var state = deferred ? (deferred.kind === 'missing' ? '🔍 Chưa tìm thấy ảnh' : '🟠 AI chưa chắc ảnh') : p.error ? '❌ Lỗi / bỏ qua' : p.published ? '✅ Đã đăng' : p.imageUrl ? '✅ Đã tạo' : '✅ Đã có ảnh';
          var desc = deferred ? deferred.reason : p.error || (p.published ? String(p.published) : 'Xong phần tự động');
          return '<div style="padding:9px;margin:6px 0;border:1px solid ' + (deferred ? '#fed7aa' : '#e2e8f0') + ';border-radius:9px;background:#fff">' +
            '<b>SP' + p.tab + ' · ' + esc(p.formName) + '</b>' +
            (p.row && p.row.dosage ? '<div style="font-size:11px;color:#64748b">' + esc(p.row.dosage) + '</div>' : '') +
            '<div style="font-size:12px;font-weight:700;margin-top:4px">' + state + '</div>' +
            '<div style="font-size:11px;color:#64748b;overflow-wrap:anywhere">' + esc(desc) + '</div>' +
            (deferred ? '<button type="button" data-dm-one="' + p.tab + '" style="border:0;background:#be123c;color:#fff;border-radius:7px;padding:7px 10px;font-weight:750;cursor:pointer;margin-top:6px">🖼 Xử lý ảnh sản phẩm này</button>' : '') + '</div>';
        }).join('') || '<p style="color:#64748b">Không có sản phẩm còn lỗi hoặc chờ ảnh.</p>';
        content.querySelectorAll('[data-dm-one]').forEach(function (b) { b.onclick = function () { finish('one:' + b.dataset.dmOne); }; });
        actions.innerHTML = '';
        button('▶ Xử lý tất cả lần lượt (' + wait.length + ')', 'all', true, !wait.length);
        button('⏭ Bỏ qua ' + miss.length + ' mục chưa có ảnh', 'skipMissing', false, !miss.length);
        button('📌 Để sau · giữ danh sách chờ', 'later', false, !wait.length);
        button('⏹ Dừng', 'stop', false, false);
        scroll();
      }
      only.onchange = render;
      render();
      var _fin = finish; finish = function (a) { clearPending(box); _fin(a); };
      setPending(box, [{ label: '▶ Xử lý tất cả lần lượt', value: 'all', primary: true }, { label: '⏭ Bỏ qua mục chưa có ảnh', value: 'skipMissing' }, { label: '📌 Để sau', value: 'later' }, { label: '⏹ Dừng', value: 'stop' }], function (v) { finish(v); });
      if (run) run.pending = function () { finish('stop'); };
    });
  }

  async function processOneDeferred(p, plan, publishMode) {
    if (!p || !p.deferredImage || p.error) return;
    await gotoTab(p.tab);
    await pickImage(p, Object.assign({}, plan, { newImage: true, pickImage: true }));
    if (p.error) { delete p.deferredImage; return; }
    if (p.deferredImage) return; // Chỉ tạo sau khi ảnh thực sự được gắn vào sản phẩm.
    try {
      await makePrompts([p]);
      if (!p.error) {
        await producePosterForProduct(p, plan, publishMode, 0, 1);
        // Đăng ảnh chuyển giao diện sang Quản trị; quay về TẠO POSTER trước mục chờ kế tiếp.
        if (p.published) { var backToPoster = $p('#btn-poster'); if (backToPoster) await click(backToPoster, 'TẠO POSTER'); }
      }
    } catch (e) {
      if (e.abort) throw e;
      p.error = e.message || 'Không thể tiếp tục tạo poster';
      say('❌ SP' + p.tab + ' ' + esc(p.formName) + ': ' + esc(p.error) + ' — không ảnh hưởng các SP còn lại.', 'err');
    }
  }

  async function resolveDeferredProducts(order, plan, publishMode) {
    lastDeferredJob = { order: order, plan: plan, publishMode: publishMode };
    for (;;) {
      var pending = order.filter(function (p) { return !p.error && p.deferredImage; });
      if (!pending.length) return;
      var action = await askDeferredManager(order);
      if (action === 'later') {
        say('📌 Đã giữ ' + pending.length + ' sản phẩm ở hàng chờ trong phiên trang này. Bấm nút <b>📋</b> trên thanh Huyền để mở lại. Không tạo lại các poster đã hoàn thành.', 'warn');
        return;
      }
      if (action === 'skipMissing') {
        var removed = 0;
        pending.forEach(function (p) {
          if (p.deferredImage && p.deferredImage.kind === 'missing') {
            p.noBox = true;
            p.error = 'Bỏ qua theo yêu cầu — không tìm thấy ảnh nguồn';
            delete p.deferredImage;
            removed++;
          }
        });
        say('⏭ Đã bỏ qua ' + removed + ' sản phẩm không có ảnh trong kết quả. Các sản phẩm AI chưa chắc ảnh vẫn nằm trong hàng chờ.', 'warn');
        continue;
      }
      if (action === 'all') {
        // Nhận danh sách hiện tại; nếu người dùng chọn bỏ qua ở một SP thì tự chuyển SP kế tiếp.
        for (var i = 0; i < pending.length; i++) {
          checkAbort();
          if (pending[i].deferredImage && !pending[i].error) await processOneDeferred(pending[i], plan, publishMode);
        }
        continue;
      }
      if (action.indexOf('one:') === 0) {
        var p = pending.find(function (x) { return String(x.tab) === action.slice(4); });
        await processOneDeferred(p, plan, publishMode);
      }
    }
  }

  /* Hàng chờ có thể mở lại ở thanh Huyền trong cùng phiên trang, miễn các tab sản phẩm không bị thay. */
  $('bPend').onclick = async function () {
    if (run) { say('Huyền đang chạy. Danh sách chờ sẽ hiển thị sau khi làm xong sản phẩm có ảnh đúng.', 'warn'); return; }
    var job = lastDeferredJob;
    if (!job || !job.order.some(function (p) { return p.deferredImage && !p.error; })) {
      say('✅ Hiện không có sản phẩm chờ xử lý ảnh trong phiên này.', 'ok'); return;
    }
    run = { aborted: false, alerts: [], toasts: [], pending: null, queueOk: false };
    setBusy(true);
    var unhook = function () {};
    try {
      await ensurePosterApp();
      var current = fx('products.map(function(p){return {id:p.id,name:p.name};})');
      var valid = job.order.every(function (p) { return !p.deferredImage || current.some(function (x) { return +x.id === +p.tab && fold(x.name) === fold(p.formName); }); });
      if (!valid) {
        say('⚠️ Dữ liệu tab TẠO POSTER đã thay đổi. Để tránh chọn nhầm ảnh cho thuốc khác, anh vui lòng tạo một lượt mới.', 'warn');
        return;
      }
      unhook = hookRun();
      await resolveDeferredProducts(job.order, job.plan, job.publishMode);
    } catch (e) {
      if (e.abort) say('⏹ Đã dừng xử lý hàng chờ. Những sản phẩm đã làm vẫn giữ nguyên.', 'warn');
      else say('❌ Không mở được hàng chờ: ' + esc(e.message || e), 'err');
    } finally { unhook(); run = null; setBusy(false); }
  };

  async function makePrompts(order) {
    var s = step('Bấm ✨ Tạo Prompt Chuyên Nghiệp');
    var ids = order.map(function (p) { return p.tab; });
    fx('results.forEach(function(r){if(' + JSON.stringify(ids) + '.indexOf(r.id)>=0){r.status="pending";}})');
    closeDrugImageMask(); try { fx('drugImgState.busy=false'); } catch (_) {}
    try { if ($f('#excelMask') && $f('#excelMask').classList.contains('show')) fx('closeMask("excelMask")'); } catch (_) {}
    var t0 = Date.now();
    await click($f('#btnGenPrompts'), 'Tạo Prompt');
    await waitFor(function () {
      var st = fx('results.filter(function(r){return ' + JSON.stringify(ids) + '.indexOf(r.id)>=0;}).map(function(r){return r.status;})');
      var busy = fx('genBusy');
      if (!busy && st.every(function (x) { return x === 'success' || x === 'error'; })) return true;
      if (!busy && Date.now() - t0 > 15000 && st.every(function (x) { return x === 'pending'; })) throw new Error(lastErrToast(t0) || 'TAOPOSTER không tạo prompt (có thể chưa có QR báo giá trong ⚙️ Cài đặt).');
      s.note(st.filter(function (x) { return x === 'success'; }).length + '/' + ids.length + ' prompt');
      return false;
    }, { timeout: 240000, interval: 500, what: 'tạo prompt' }).catch(function (e) { s.fail(e.message); throw e; });
    var bad = order.filter(function (p) { return fx('results.find(function(r){return r.id===' + p.tab + '}).status') !== 'success'; });
    bad.forEach(function (p) { p.error = 'Lỗi tạo prompt: ' + fx('results.find(function(r){return r.id===' + p.tab + '}).prompt'); });
    if (bad.length === order.length) { s.fail(bad[0].error); throw new Error(bad[0].error); }
    bad.length ? s.warn((order.length - bad.length) + '/' + order.length + ' prompt OK') : s.ok(order.length + ' prompt sẵn sàng');
    enforceCkInPrompts(order.filter(function (p) { return bad.indexOf(p) < 0; }));
  }

  function resultCard(id) { var b = $f('#resultsWrap [data-genimg="' + id + '"]'); return b && b.closest('.ritem'); }

  async function makeImage(p, plan) {
    var s = step('SP' + p.tab + ': 🎨 TẠO ẢNH poster');
    var card = resultCard(p.tab); if (!card) throw new Error('Không thấy ô kết quả SP' + p.tab + '.');
    if (plan.res) { var sel = card.querySelector('[data-res="' + p.tab + '"]'); if (sel && sel.value !== plan.res) { sel.value = plan.res; sel.dispatchEvent(new (FW().Event)('change', { bubbles: true })); } }
    var t0 = Date.now();
    await click(card.querySelector('[data-genimg="' + p.tab + '"]'), 'TẠO ẢNH');
    var R = 'results.find(function(r){return r.id===' + p.tab + '})';
    await waitFor(function () {
      if (fx(R + '.imgBusy')) return true;
      if (Date.now() - t0 > 30000) throw new Error(lastErrToast(t0) || 'TAOPOSTER không bắt đầu tạo ảnh.');
      return false;
    }, { timeout: 35000, what: 'bắt đầu tạo ảnh' }).catch(function (e) { s.fail(e.message); throw e; });
    await waitFor(function () { return !fx(R + '.imgBusy'); }, {
      timeout: 720000, interval: 1000, what: 'Kie.ai tạo ảnh',
      tick: function (ms) { var ps = $f('#pstate' + p.tab); s.note(Math.round(ms / 1000) + 's · ' + ((ps && ps.textContent) || 'đang tạo…')); }
    });
    var url = fx(R + '.imageUrl');
    if (!url) { var m = lastErrToast(t0) || 'Tạo ảnh không thành công.'; s.fail(m); throw new Error(m); }
    p.imageUrl = url;
    s.ok('Xong sau ' + Math.round((Date.now() - t0) / 1000) + 's');
  }

  function queueCount() { return P.querySelectorAll('#filesList .file-item-new').length; }

  /* Đưa 1 ảnh (nút ➕ THÊM VÀO BẢNG GIÁ của TAOPOSTER) sang Quản trị, đánh tên rồi Upload */
  async function publishImage(add, name, label) {
    var s = step((label ? label + ': ' : '') + '➕ THÊM VÀO BẢNG GIÁ → Quản trị');
    var before = queueCount();
    if (before > 0 && !run.queueOk) {
      if (mode === 'auto') { run.queueOk = true; say('ℹ️ Hàng chờ Upload đang có sẵn ' + before + ' ảnh khác — chế độ Tự động nên Huyền đăng chung luôn.', 'warn'); }
      else {
        var v = await ask('Hàng chờ Upload ở tab QUẢN TRỊ đang có sẵn <b>' + before + ' ảnh khác</b>. Nút Upload sẽ đăng <b>tất cả</b>. Anh muốn:', [{ label: 'Đăng chung luôn', value: 'go' }, { label: '⏹ Dừng để tự xử lý', value: 'stop', primary: true }]);
        if (v === 'stop') throw AbortErr();
        run.queueOk = true;
      }
    }
    var t0 = Date.now();
    await click(add, 'THÊM VÀO BẢNG GIÁ');
    await waitFor(function () {
      if (queueCount() > before) return true;
      var al = lastAlert(t0); if (al) throw new Error(al.split('\n')[0] + ' ' + (al.split('\n')[1] || ''));
      return false;
    }, { timeout: 90000, interval: 400, what: 'ảnh chuyển sang Hàng chờ Upload' }).catch(function (e) { s.fail(e.message); throw e; });
    s.ok('Ảnh đã vào Hàng chờ Upload');
    var s2 = step('Quản trị: đánh tên “' + name + '” → bấm Upload');
    var inputs = P.querySelectorAll('#filesList .drug-name-input-upload');
    await typeInto(inputs[inputs.length - 1], name, 'tên thuốc');
    var up = await waitFor(function () { var b = $p('#uploadBtn'); return b && !b.disabled && b; }, { what: 'nút Upload' });
    await click(up, 'Upload');
    var msg = await waitFor(function () {
      var st = $p('#statusMessage');
      var t = st ? (st.textContent || '').trim() : '';
      return queueCount() === 0 && /Hoàn thành|Lỗi/i.test(t) ? t : false;
    }, { timeout: 120000, interval: 500, what: 'upload lên Firebase' }).catch(function (e) { s2.fail(e.message); throw e; });
    if (/Đã thêm 0 ảnh|Lỗi/i.test(msg)) { s2.fail(msg); throw new Error(msg); }
    s2.ok(msg);
    return name;
  }
  async function publish(p, plan) {
    var card = resultCard(p.tab);
    p.published = await publishImage(card && card.querySelector('[data-addprice]'), plan.publishName || p.formName, 'SP' + p.tab);
  }

  /* ===================== ĐIỀU PHỐI ===================== */
  /* ===================== BÁO GIÁ ===================== */
  var QFILL = ('lam tao bao gia cho gom co cac thuoc san pham sp anh hinh moi nhat gan vua dang xuat file kieu kho khung doc vuong ngang png jpg jpeg pdf ' +
    'giup em huyen oi nhe nha voi gui mot nhung toi minh hay chon khach hang kh lay dua vao bang de nhe a ah nhe nay hien tai vua dang lam zalo qua bang tren roi sau do xong cac pc web may tinh desktop ung dung app').split(' ');
  function cleanCust(t) {
    return String(t || '').replace(/\s+(xuất|gồm|có|với|ảnh|khổ|kiểu|file|cho mình|cho em|giúp|nhé|nha|nhá|sản phẩm|chọn|lấy|rồi|sau đó|xong|gửi|qua zalo|bằng zalo|zalo)(?![\p{L}\p{M}])[\s\S]*$/iu, '')
      .replace(/\s+\d+\s*(ảnh|sản phẩm|sp)(?![\p{L}\p{M}])[\s\S]*$/iu, '').replace(/[.!?]+$/, '').trim();
  }
  function parseQuote(text) {
    var raw = String(text || '').normalize('NFC');
    var o = { customer: '', custCands: [], count: null, ratio: null, fmt: null, content: '', products: [], newest: false, rest: '' };
    var ct = raw.match(/(?:nội dung|ghi chú|lời nhắn)\s*[:：]\s*([\s\S]+)$/i);
    if (ct) { o.content = ct[1].trim(); raw = raw.slice(0, ct.index); }
    // Tìm mọi chỗ nhắc khách hàng; bỏ "khách hàng sản phẩm…" (đó là nói về sản phẩm, không phải tên khách)
    var re = /(?<![\p{L}\p{M}])(kính gửi|cho khách hàng|khách hàng|cho khách|khách|kh|nhà thuốc|quầy thuốc|phòng khám|công ty|cty)(?![\p{L}\p{M}])\s*[:：]?\s*([^,;\n]*)/giu, m, spans = [], lastEnd = -1;
    while ((m = re.exec(raw))) {
      if (m.index < lastEnd) continue;
      var cue = m[1].toLowerCase(), after = m[2].trim();
      if (/^(kính gửi|cho khách hàng|khách hàng|cho khách|khách|kh)$/.test(cue) && (!after || /^(sản phẩm|thuốc|sp|poster|ảnh|nhé|nha)(?![\p{L}\p{M}])/iu.test(after))) { spans.push([m.index, m.index + m[1].length]); continue; }
      var name = /^(nhà thuốc|quầy thuốc|phòng khám|công ty|cty)$/.test(cue) ? m[1] + ' ' + after : after;
      name = cleanCust(name);
      if (name && fold(name).replace(/[^a-z0-9]/g, '').length >= 2) { o.custCands.push(name); spans.push([m.index, m.index + m[0].length]); lastEnd = m.index + m[0].length; }
    }
    for (var k = spans.length - 1; k >= 0; k--) raw = raw.slice(0, spans[k][0]) + ' , ' + raw.slice(spans[k][1]);
    o.customer = o.custCands.length ? o.custCands[o.custCands.length - 1] : '';
    var f = fold(raw);
    o.rest = f;
    var c = f.match(/\b(\d+)\s*(anh|hinh|poster|san pham|sp)\b/); if (c) o.count = +c[1];
    if (/\b(vuong|1 ?[:x\/] ?1)\b/.test(f)) o.ratio = '1/1'; else if (/\b(ngang|4 ?[:x\/] ?3)\b/.test(f)) o.ratio = '4/3'; else if (/\b(doc|3 ?[:x\/] ?4)\b/.test(f)) o.ratio = '3/4';
    if (/\bpdf\b/.test(f)) o.fmt = 'pdf'; else if (/\bpng\b/.test(f)) o.fmt = 'png'; else if (/\bjpe?g\b/.test(f)) o.fmt = 'jpg';
    if (/moi nhat|gan nhat|vua dang|moi dang/.test(f)) o.newest = true;
    f.replace(/\b\d+\s*(anh|hinh|poster|san pham|sp)\b/g, ' ').replace(/\b(1|3|4) ?[:x\/] ?(1|3|4)\b/g, ' ').split(/[,;+\n]| va | gom | voi /).forEach(function (s) {
      var tk = s.split(/\s+/).filter(function (w) { return w && QFILL.indexOf(w) < 0 && FILLER.indexOf(w) < 0; });
      var q = tk.join(' ').trim();
      if (q && q.replace(/[^a-z0-9]/g, '').length >= 2) o.products.push({ query: q });
    });
    return o;
  }

  /* So tên khách hàng: bỏ chữ loại hình (nhà thuốc, công ty TNHH, dược phẩm…) để "Nhà Thuốc Cẩm Ản" khớp "Công Ty Tnhh Dược Phẩm Cẩm Ân" */
  var CUST_GENERIC = /\b(nha thuoc|quay thuoc|hieu thuoc|phong kham|cong ty|cty|tnhh|mtv|co phan|cp|duoc pham|duoc|thiet bi y te|chi nhanh|cn|nt|dp|cua hang|tap doan|xnk|thuong mai|tm|dv|dich vu|mot thanh vien)\b/g;
  function custCore(t) { return fold(t).replace(/[^a-z0-9 ]+/g, ' ').replace(CUST_GENERIC, ' ').replace(/\s+/g, ' ').trim(); }
  function custMatch(name) {
    var items = LISTS.cust.items, qc = custCore(name), fc = fold(name).replace(/\s+/g, '');
    if (!items.length || !qc) return { list: [] };
    var byCode = items.find(function (x) { return x.ma && fold(x.ma).replace(/\s+/g, '') === fc; });
    if (byCode) return { best: { x: byCode, s: 9 }, list: [{ x: byCode, s: 9 }] };
    var qt = qc.split(' ');
    var sc = items.map(function (x) {
      var nc = custCore(x.ten), nt = nc.split(' ');
      var hit = qt.filter(function (t) { return nt.indexOf(t) >= 0 || (t.length >= 3 && nt.some(function (h) { return h.indexOf(t) === 0; })); }).length;
      var cover = hit / qt.length, prec = nt.length ? hit / nt.length : 0;
      return { x: x, s: cover * 0.7 + prec * 0.3 + (nc === qc ? 0.3 : 0), cover: cover };
    }).filter(function (r) { return r.cover >= 0.75; }).sort(function (a, b) { return b.s - a.s; });
    return { best: sc[0], list: sc.slice(0, 6), ambiguous: !!(sc[1] && sc[0].s - sc[1].s < 0.05) };
  }
  async function chooseCustomer(name, cands) {
    if (cands && cands.length > 1 && LISTS.cust.items.length) {
      var bestS = -1; cands.forEach(function (c) { var mm = custMatch(c); if (mm.best && mm.best.s > bestS) { bestS = mm.best.s; name = c; } });
    }
    if (!name) return '';
    if (!LISTS.cust.items.length) return name;
    var m = custMatch(name);
    if (!m.best) { say('ℹ️ Không thấy <b>' + esc(name) + '</b> trong danh sách khách hàng — ghi đúng như anh gõ.', 'warn'); return name; }
    if (m.ambiguous) { say('⚠️ Tên khách '+esc(name)+' trùng nhiều hồ sơ. Huyền bỏ qua, không tự gửi sai người.', 'warn');return ''; }
    if (custCore(m.best.x.ten) !== custCore(name) || fold(m.best.x.ten) !== fold(name)) say('👥 Khách hàng: <b>' + esc(m.best.x.ten) + '</b>' + (m.best.x.ma ? ' <code>' + esc(m.best.x.ma) + '</code>' : '') + ' (theo danh sách, anh gõ “' + esc(name) + '”)');
    return m.best.x.ten;
  }

  /* ===================== GỬI ZALO WEB ===================== */
  function firstPhone(t) {
    var m = String(t == null ? '' : t).replace(/[.\s\-()]/g, '').match(/(?:\+?84|0)\d{9,10}/);
    if (!m) return '';
    var d = m[0].replace(/^\+/, ''); if (/^84/.test(d)) d = '0' + d.slice(2);
    return d;
  }
  function custPhone(x) { return (x && (x.sdt || firstPhone(x.hl))) || ''; }
  /* Thư đi kèm cá nhân hoá: {ten} {lienhe} {xungho} {ma} {sdt} {ngay} (nhận cả {tên khách hàng}, {người liên hệ}, {người phụ trách}…) */
  function cleanContact(t) { var s = String(t || '').replace(/\s*[-–(].*$/, '').replace(/\s+/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function xungHo(contact) { var w = fold(contact).split(' ')[0] || ''; return ({ anh: 'anh', chi: 'chị', co: 'cô', chu: 'chú', em: 'em', ong: 'ông', ba: 'bà', bac: 'bác', thay: 'thầy' })[w] || ''; }
  function personalize(tpl, c) {
    if (!tpl || !c) return tpl || '';
    var lh = cleanContact(custContact(c)), xh = xungHo(lh), d = new Date();
    var map = { ten: c.ten, lienhe: lh || 'Quý khách', xungho: xh || (lh ? 'anh/chị' : 'Quý khách'), ma: c.ma || '', nv: String(c.nv || '').replace(/\s*[-–].*$/, '').trim() || 'IDECO', sdt: custPhone(c), ngay: ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(), daidien: c.dd || lh || 'Quý khách', diachi: c.dc || '' };
    var alias = { ten: 'ten', tenkhachhang: 'ten', khachhang: 'ten', tenkh: 'ten', nhathuoc: 'ten', lienhe: 'lienhe', nguoilienhe: 'lienhe', nguoiphutrach: 'lienhe', phutrach: 'lienhe', xungho: 'xungho', danhxung: 'xungho', ma: 'ma', makh: 'ma', makhachhang: 'ma', sdt: 'sdt', sodienthoai: 'sdt', dienthoai: 'sdt', ngay: 'ngay', ngaygui: 'ngay', nv: 'nv', nhanvien: 'nv', nvphutrach: 'nv', nhanvienphutrach: 'nv', daidien: 'daidien', daidienpl: 'daidien', daidienphapluat: 'daidien', nguoidaidien: 'daidien', diachi: 'diachi' };
    return String(tpl).replace(/\{([^{}]{1,30})\}/g, function (m, k) { var key = alias[fold(k).replace(/[^a-z]/g, '')]; return key ? map[key] : m; });
  }
  function custContact(x) { if (!x) return ''; if (x.lh) return x.lh; return (x.hl || '').split(' · ').filter(function (p) { return p.replace(/\D/g, '').length < 8; })[0] || ''; }
  function custByName(ten) { return LISTS.cust.items.find(function (x) { return fold(x.ten) === fold(ten); }) || null; }
  var zaloSeq = 0, zaloWait = {}, zaloProgress = {};
  window.addEventListener('message', onZaloResult);
  function onZaloResult(e) {
    if(e.source===window&&e.data?.type==='IDECO_MKT_ZALO_PROGRESS'){
      const w=zaloProgress[e.data.id];if(w)w(e.data.step);return;
    }
    if (e.source !== window || !e.data || e.data.type !== 'IDECO_MKT_ZALO_RESULT') return;
    var w = zaloWait[e.data.id]; if (!w) return; delete zaloWait[e.data.id]; w(e.data.r || { ok: false, error: 'Không có phản hồi' });
  }
  function zaloSend(payload,onProgress) {
    return new Promise(function (resolve) {
      var id = 'z' + Date.now() + '_' + (++zaloSeq);
      if(onProgress)zaloProgress[id]=onProgress;
      payload._jobId=id;
      var tm = setTimeout(function () { if (zaloWait[id]) { delete zaloWait[id];delete zaloProgress[id]; resolve({ ok: true, result: { sent: false, uncertain: true, reason: 'Quá 3 phút không có phản hồi từ Zalo Web; kiểm tra hội thoại trước khi gửi lại' } }); } }, 180000);
      zaloWait[id] = function (r) { clearTimeout(tm);delete zaloProgress[id];resolve(r); };
      window.postMessage({ type: 'IDECO_MKT_ZALO_SEND', id: id, payload: payload }, location.origin);
    });
  }
  /* Nhiều khách: "gửi zalo cho khách hàng A, B và C" */
  function parseZaloCustomers(text) {
    var m = String(text).normalize('NFC').match(/(?:cho|gửi|tới|đến)\s+(?:các\s+|những\s+)?(?:khách hàng|khách|kh|nhà thuốc)\s*[:：]?\s*([\s\S]+?)(?:\s+(?:qua|bằng|trên)\s+(?:ứng dụng\s+|app\s+)?zalo[\s\S]*|\s*,?\s*(?:xuất|khổ|nội dung|tin nhắn|lời nhắn)[\s\S]*)?$/iu);
    if (!m) return null;
    var parts = m[1].split(/\s*[,;]\s*|\s+và\s+/u).map(function (x) { return cleanCust(x); }).filter(function (x) { return x && fold(x).replace(/[^a-z0-9]/g, '').length >= 2; });
    return parts.length >= 2 ? { list: parts, span: m[0] } : null;
  }
  function showDiag(c, z) {
    var txt = 'ZALO CHẨN ĐOÁN · ' + new Date().toLocaleString('vi-VN') + '\nKhách: ' + c.ten + ' · ' + custPhone(c) + '\nLý do: ' + (z.reason || '') + '\n' + JSON.stringify(z.diag, null, 1);
    var d = say('🔎 <b>Chẩn đoán Zalo Web</b> cho ' + esc(c.ten) + ':<br><span style="font-size:11.5px;color:#475569">' + esc(z.reason || '') + '<br>Ô tìm kiếm: ' + esc(z.diag.search) + ' · Ô soạn tin: ' + esc(z.diag.composer) + ' · Kết quả tìm: ' + esc((z.diag.rows || []).join(' | ') || 'không có') + '</span><div class="ch"><button class="p">📋 Copy chẩn đoán gửi kỹ thuật</button></div>', 'warn');
    var b = d.querySelector('button');
    b.onclick = function () { navigator.clipboard.writeText(txt).then(function () { b.textContent = '✓ Đã copy — dán gửi cho kỹ thuật'; }, function () { b.textContent = 'Không copy được'; }); };
  }
  async function sendQuoteZalo(custs, caption) {
    var tp = $p('#captureArea .title-box p');
    var oldTitle = tp ? tp.textContent : '';
    var res = [];
    custs = custs.slice(0, CAMP ? CAMP_MAX : ZMAX);
    var genericHook = typeof window.__HUYEN_MKT_GENERIC_QUOTE === 'function' && window.__HUYEN_MKT_GENERIC_QUOTE(custs.length); // 📱 điện thoại: nhiều khách → 1 ảnh dùng chung
    if ((CAMP && custs.length > CAMP_PERSONAL_MAX) || genericHook) {
      // Chiến dịch Excel lớn: 1 ảnh báo giá dùng chung (Kính gửi: Quý Khách hàng) — lời nhắn vẫn ghi tên/đại diện từng khách.
      var spS = step('Dựng 1 ảnh báo giá dùng chung cho ' + custs.length + ' khách');
      if (tp) tp.textContent = 'Kính gửi: Quý Khách hàng';
      await sleep(250);
      var duS = (await (0, eval)('renderQuoteCanvas()')).toDataURL('image/jpeg', 0.92);
      if (tp) tp.textContent = oldTitle;
      spS.ok('Ảnh sẵn sàng · thư đi kèm vẫn cá nhân hoá theo từng khách');
      return sendJobsZalo(custs.map(function (c) { var ph = custPhone(c); return ph ? { c: c, phone: ph, dataUrl: duS } : { c: c, err: 'thiếu SĐT' }; }), caption, 'BaoGia_IDECO_');
    }
    // 1) VẼ SẴN ảnh báo giá cho từng khách khi tab này còn đang hiển thị
    //    (sang Zalo rồi, Chrome tạm dừng việc vẽ ở tab chạy ngầm → trước đây khách thứ 2 bị treo)
    var jobs = [];
    var sp = step('Chuẩn bị ảnh báo giá cho ' + custs.length + ' khách');
    for (var i = 0; i < custs.length; i++) {
      checkAbort();
      var c = custs[i], phone = custPhone(c);
      if (!phone) { jobs.push({ c: c, err: 'thiếu SĐT trong danh sách khách hàng' }); continue; }
      try {
        if (tp) tp.textContent = 'Kính gửi: ' + c.ten;
        await sleep(200);
        var cv = await (0, eval)('renderQuoteCanvas()');
        jobs.push({ c: c, phone: phone, dataUrl: cv.toDataURL('image/jpeg', 0.92) });
        sp.note((i + 1) + '/' + custs.length + ' · ' + c.ten);
      } catch (e) { jobs.push({ c: c, err: 'không dựng được ảnh báo giá: ' + (e.message || e) }); }
    }
    if (tp) tp.textContent = custs.length === 1 ? 'Kính gửi: ' + custs[0].ten : oldTitle;
    sp.ok(jobs.filter(function (j) { return j.dataUrl; }).length + ' ảnh sẵn sàng');
    return sendJobsZalo(jobs, caption, 'BaoGia_IDECO_');
  }
  /* Gửi lần lượt danh sách {c, phone, dataUrl | err} qua Zalo Web */
  var ZMAX = 100, ZCOOL_SEC = 8, LS_COOL = 'ideco_mkt_zalo_cool_until_v1', LS_SENT = 'ideco_mkt_zalo_sentlog_v1';
  var forceAuto = false, PRESET_TARGETS = null, PRESET_CH = '', PRESET_CAPTION = null;
  var lastZaloRetry=[],lastZaloUncertain=[];
  function isAuto() { return forceAuto || mode === 'auto'; }
  function coolLeft() { var u = +lsGet(LS_COOL, 0) || 0; return Math.max(0, u - Date.now()); }
  function mmss(ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function sentLog() { try { return JSON.parse(lsGet(LS_SENT, '{}')) || {}; } catch (_) { return {}; } }
  function markSent(phone) { var m = sentLog(); m[phone] = Date.now(); var ks = Object.keys(m); if (ks.length > 3000) ks.sort(function (a, b) { return m[a] - m[b]; }).slice(0, ks.length - 3000).forEach(function (k) { delete m[k]; }); lsSet(LS_SENT, JSON.stringify(m)); }
  async function sendJobsZalo(jobs, caption, filePrefix) {
    /* v2.13.3: mỗi khách (SĐT) chỉ gửi đúng 1 lượt cho cùng 1 tệp — chọn trùng thì gộp lại, không gửi lặp. */
    (function () { var seen = {}, before = jobs.length; jobs = jobs.filter(function (j) { if (!j || !j.phone) return true; var k = String(j.phone).replace(/\D/g, '').replace(/^84/, '0') + '|' + String(j.dataUrl || '').length + '|' + String(j.dataUrl || '').slice(-48); if (seen[k]) return false; seen[k] = 1; return true; }); if (jobs.length < before) say('ℹ️ Đã gộp ' + (before - jobs.length) + ' lượt chọn trùng số điện thoại — mỗi khách chỉ nhận 1 lần.', 'warn'); })();
    var res = [], failedJobs = [], uncertainJobs = [];
    // Auto mode: create persistent alarm job. File images are rendered beforehand,
    // so the user may switch tabs without destroying the scheduled payload.
    if(isAuto()){
      if (CAMP) return campCreate(jobs, caption, filePrefix); // 📥 chiến dịch Excel: gửi theo lượt trong Extension
      var sendAt=NEXT_POSTER_SEND_AT||Date.now(); NEXT_POSTER_SEND_AT=0;
      var targets=jobs.map(function(j){return {
        name:String(j.c?.ten||''),phone:String(j.phone||''),contact:custContact(j.c),
        dataUrl:j.dataUrl||'',err:j.err||'',caption:personalize(caption||'',j.c),
        fileName:(filePrefix||'IDECO_')+String(j.c?.ten||'KH').replace(/[^\p{L}\p{N}]+/gu,'_').slice(0,40)+'.jpg'
      };});
      var queued=await mkt1Queue('create',{id:crypto.randomUUID(),sendAt:sendAt,targets:targets,label:'POSTER · '+targets.length+' khách · '+new Date(sendAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),batchSize:15,batchDelaySec:8});
      posterLastQueueId=queued.id;
      if(queued.createdAt&&Date.now()-queued.createdAt>5000)say('ℹ️ Đợt gửi này đã có sẵn (vừa bấm gửi lần nữa) — Huyền KHÔNG tạo đợt thứ 2 để khách không nhận 2 lần.','warn');
      say('📅 <b>Đã lưu '+(sendAt>Date.now()+2000?'lịch gửi':'đợt gửi')+' '+targets.length+' khách.</b><br>'+esc(new Date(sendAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}))+' (Việt Nam). Tự gửi 15 khách, nghỉ 8 giây rồi tiếp tục. Bấm <b>📋 Lịch gửi & báo cáo</b> để xem kết quả, gửi lại khách lỗi.','ok');
      return [];
    }
    if (coolLeft()>0){say('⏳ Chờ '+mmss(coolLeft())+' giữa hai đợt để hạn chế lỗi gửi quá nhanh.','warn');await sleep(coolLeft());}
    if (jobs.length > ZMAX) { say('Mỗi lịch tối đa ' + ZMAX + ' khách — Huyền gửi ' + ZMAX + ' khách đầu.', 'warn'); jobs = jobs.slice(0, ZMAX); }
    var sendable = jobs.filter(function (j) { return j.dataUrl; });
    var lastIdx = jobs.lastIndexOf(sendable[sendable.length - 1]);
    // 2) GỬI LẦN LƯỢT — khoảng nghỉ giữa các khách do Extension (background) đếm, không phụ thuộc tab này
    var sentCount = 0;
    for (var j = 0; j < jobs.length; j++) {
      checkAbort();
      var jb = jobs[j], s = step('Zalo · ' + jb.c.ten + (jb.phone ? ' · ' + jb.phone : '') + ' (' + (j + 1) + '/' + jobs.length + ')');
      if (jb.err) { s.warn(jb.err + ' — bỏ qua'); res.push({ c: jb.c, sent: false, reason: jb.err }); failedJobs.push(jb); continue; }
      var delay = sentCount > 0 ? 8 + Math.floor(Math.random() * 7) : 0;
      s.note(delay ? 'Nghỉ ' + delay + 's (tránh Zalo chặn) rồi mở Zalo Web, tìm ' + jb.phone + '…' : 'Đang mở Zalo Web, tìm ' + jb.phone + '…');
      var payload = { phone: jb.phone, name: jb.c.ten, contact: custContact(jb.c), dataUrl: jb.dataUrl, fileName: (filePrefix || 'IDECO_') + jb.c.ten.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40) + '.jpg', caption: personalize(caption || '', jb.c), confirm: false, auto: true, delayBefore: delay, back: j === lastIdx };
      var r;
      try {
        r = await zaloSend(payload,function(msg){s.note(esc(msg));});
        if (!r.ok && /port closed|Receiving end|context invalidated|disconnected|No SW|Frame with ID|frame.*removed/i.test(r.error || '')) {
          r = { ok: true, result: { sent: false, uncertain: true, reason: 'Kết nối với Zalo Web bị ngắt khi đang gửi. Chưa xác nhận ảnh đã gửi hay chưa. Hãy kiểm tra khung chat trước khi thử lại; Huyền không gửi trùng tự động.' } };
        }
      } catch (e) { r = { ok: false, error: String(e.message || e) }; }
      sentCount++;
      if (!r.ok) {
        s.fail(r.error);
        res.push({ c: jb.c, sent: false, reason: r.error });failedJobs.push(jb);
        if (/F5|tải lại trang|cập nhật/.test(r.error || '')) { say('❌ ' + esc(r.error), 'err'); break; }
        continue; // khách lỗi → vẫn gửi tiếp khách sau
      }
      var z = r.result || {};
      if (z.uncertain) {
        s.warn('⚠️ ' + (z.reason || 'Chưa xác định được trạng thái gửi. Anh kiểm tra Zalo trước khi thử lại.'));
        res.push({ c: jb.c, sent: false, uncertain: true, reason: z.reason || 'Cần kiểm tra trước khi gửi lại' });uncertainJobs.push(jb);
        continue;
      }
      if (!z.sent && z.diag) showDiag(jb.c, z);
      if(z.sent&&z.unsure){s.warn('⚠️ Chưa xác minh tên người nhận. Kiểm tra Zalo trước khi gửi tiếp.');res.push({c:jb.c,sent:false,uncertain:true,reason:'Ảnh đã được gửi nhưng chưa xác minh đúng tên khách; không tự gửi lại.'});uncertainJobs.push(jb);continue;}
      if (z.sent) markSent(jb.phone);
      if (z.sent && z.unsure) { /* trường hợp chưa xác định đã được xử lý phía trên */ }
      else if (z.sent) { s.ok((z.textOk===false?'Đã gửi ảnh, lời nhắn chưa xác nhận':'Đã gửi') + (z.exact ? ' (đúng SĐT)' : z.nameOk ? ' (khung chat “' + (z.title || '') + '” khớp tên khách)' : z.single ? ' (Zalo tìm thấy đúng 1 tài khoản của SĐT này' + (z.title ? ': ' + z.title : '') + ')' : ' (anh đã xác nhận)') + (caption && z.textOk === false ? ' · lời nhắn chưa chắc đã gửi' : '') + (z.fileUnverified ? ' · Zalo đã nhận tệp, đang tải lên' : '')); res.push({ c: jb.c, sent: true,partial:z.textOk===false }); }
      else { s.warn(z.reason || 'Chưa gửi'); res.push({ c: jb.c, sent: false, reason: z.reason });failedJobs.push(jb); if (z.stop) break; }
    }
    var ok = res.filter(function (x) { return x.sent; });
    if (ok.length) { lsSet(LS_COOL, String(Date.now() + ZCOOL_SEC * 1000)); paintKH(); }
    lastZaloRetry=failedJobs.slice();lastZaloUncertain=uncertainJobs.slice();
    var sum=say('📨 <b>HUYỀN AGENT · Kết quả Zalo: '+ok.length+'/'+res.length+' khách có ảnh.</b><br>'+res.map(function(x){
      return (x.uncertain?'⚠️ ':x.sent?(x.partial?'⚠️ ':'✅ '):'❌ ')+esc(x.c.ten)+
        (x.uncertain?' — CHƯA RÕ: '+esc(x.reason||'Cần kiểm tra hội thoại'):
         x.sent?(x.partial?' — đã thấy ảnh, chưa xác minh lời nhắn':' — ảnh và lời nhắn đã xác nhận'):' — '+esc(x.reason||'Chưa gửi'));
    }).join('<br>')+(failedJobs.length?'<br><br>🔁 <b>'+failedJobs.length+' khách chưa gửi</b> có thể gửi lại.':'')+
      (uncertainJobs.length?'<br>⚠️ <b>'+uncertainJobs.length+' khách chưa rõ</b>: kiểm tra hội thoại trước để không gửi trùng.':''),
      failedJobs.length||uncertainJobs.length?'warn':'ok');
    if(failedJobs.length){
      var btn=document.createElement('button');btn.className='p';btn.textContent='🔁 GỬI LẠI '+failedJobs.length+' KHÁCH LỖI';
      var ch=document.createElement('div');ch.className='ch';ch.appendChild(btn);sum.appendChild(ch);
      btn.onclick=async function(){
        if(run){say('Huyền đang thực hiện tác vụ khác. Chờ kết thúc rồi gửi lại.','warn');return;}
        btn.disabled=true;btn.textContent='Đã tạo lượt gửi lại';
        try{await sendJobsZalo(failedJobs,caption,filePrefix);}catch(e){say('Không thể gửi lại: '+esc(e.message||e),'err');}
      };
    }
    if(uncertainJobs.length){
      var check=document.createElement('button');check.textContent='🧐 Đã kiểm tra Zalo: những khách chưa rõ đều CHƯA GỬI';
      var ch2=sum.querySelector('.ch');if(!ch2){ch2=document.createElement('div');ch2.className='ch';sum.appendChild(ch2);}ch2.appendChild(check);
      check.onclick=async function(){
        if(!confirm('Anh đã mở từng hội thoại Zalo và xác minh TẤT CẢ '+uncertainJobs.length+' khách chưa rõ đều KHÔNG nhận ảnh? Nếu ảnh đã xuất hiện, KHÔNG gửi lại để tránh gửi trùng.'))return;
        check.disabled=true;check.textContent='Đã xác nhận — gửi lại khách chưa rõ';
        try{await sendJobsZalo(uncertainJobs,caption,filePrefix);}catch(e){say('Gửi lại bị lỗi: '+esc(e.message||e),'err');}
      };
    }
    return res;
  }
  /* ----- Zalo PC (ứng dụng trên máy): Huyền copy ảnh + mở đúng khung chat, anh chỉ Ctrl+V → Enter ----- */
  var LS_ZCH = 'ideco_mkt_zalo_channel_v1';
  function zaloChannelFromText(f) {
    // Agent tự chọn Zalo Web, không hỏi Zalo PC / Web.
    return 'web';
    if (/zalo (pc|may tinh|desktop|ung dung|app)|ung dung zalo|app zalo/.test(f)) return 'pc';
    if (/zalo web|chat zalo|chat\.zalo|zalo tren (web|trinh duyet)/.test(f)) return 'web';
    return '';
  }
  async function copyCanvasForZaloPC(cv) {
    var c = cv, maxH = 3800; // Zalo PC báo lỗi xử lý ảnh khi cao quá ~4.000px
    if (cv.height > maxH) { var k = maxH / cv.height; c = document.createElement('canvas'); c.width = Math.round(cv.width * k); c.height = maxH; c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); }
    var blob = await new Promise(function (r) { c.toBlob(r, 'image/png'); });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }
  function openZaloPC(phone) { try { window.location.href = 'zalo://conversation?phone=' + phone; } catch (_) {} }
  function dataUrlToCanvas(u) {
    return new Promise(function (resolve, reject) { var im = new Image(); im.onload = function () { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); resolve(c); }; im.onerror = function () { reject(new Error('Không đọc được ảnh')); }; im.src = u; });
  }
  async function sendQuoteZaloPC(custs, caption, fixedDataUrl) {
    var tp = $p('#captureArea .title-box p'), oldTitle = tp ? tp.textContent : '', res = [];
    custs = custs.slice(0, 20);
    for (var i = 0; i < custs.length; i++) {
      checkAbort();
      var c = custs[i], phone = custPhone(c), capC = personalize(caption, c);
      var s = step('Zalo PC · ' + c.ten + (phone ? ' · ' + phone : ''));
      if (!phone) { s.warn('Không có số điện thoại — bỏ qua'); res.push({ c: c, sent: false, reason: 'thiếu SĐT' }); continue; }
      var cv;
      if (fixedDataUrl) cv = await dataUrlToCanvas(fixedDataUrl);
      else { if (tp) tp.textContent = 'Kính gửi: ' + c.ten; await sleep(250); cv = await (0, eval)('renderQuoteCanvas()'); }
      var copied = false;
      try { await copyCanvasForZaloPC(cv); copied = true; } catch (_) {}
      if (!copied) {
        var g = await ask('Bấm nút dưới để Huyền copy ảnh báo giá cho <b>' + esc(c.ten) + '</b> (trình duyệt cần anh bấm 1 lần mới cho copy).', [{ label: '📋 Copy ảnh & mở Zalo PC', value: 'go', primary: true }, { label: '⏭ Bỏ qua', value: 'skip' }, { label: '⏹ Dừng', value: 'stop' }]);
        if (g === 'stop') throw AbortErr(); if (g === 'skip') { s.warn('Bỏ qua'); res.push({ c: c, sent: false, reason: 'bỏ qua' }); continue; }
        try { await copyCanvasForZaloPC(cv); copied = true; } catch (e) { s.fail('Trình duyệt không cho copy ảnh: ' + (e.message || e)); res.push({ c: c, sent: false, reason: 'không copy được ảnh' }); continue; }
      }
      openZaloPC(phone);
      s.note('Đã copy ảnh + mở Zalo PC — chờ anh Ctrl+V, Enter');
      var outcome = '';
      for (;;) {
        var a = await ask('🖥 Đã mở <b>Zalo PC</b> khung chat <b>' + esc(c.ten) + '</b> (' + esc(phone) + ') và <b>đã copy ảnh</b>.<br>Anh sang Zalo: kiểm tra đúng khách → <b>Ctrl+V</b> → <b>Enter</b>.' + (capC ? '<br>Muốn gửi kèm lời nhắn: bấm <b>📋 Copy lời nhắn</b> rồi Ctrl+V → Enter.' : '') + '<br>Xong quay lại bấm <b>Đã gửi</b>.',
          [{ label: '✅ Đã gửi' + (i < custs.length - 1 ? ' → khách tiếp' : ''), value: 'done', primary: true }].concat(capC ? [{ label: '📋 Copy lời nhắn', value: 'text' }] : []).concat([{ label: '🔁 Copy lại ảnh & mở lại Zalo', value: 'again' }, { label: '⏭ Bỏ qua', value: 'skip' }, { label: '⏹ Dừng', value: 'stop' }]),
          '<div class="pv"><img src="' + cv.toDataURL('image/jpeg', 0.6) + '"></div>');
        if (a === 'stop') throw AbortErr();
        if (a === 'text') { try { await navigator.clipboard.writeText(capC); say('📋 Đã copy lời nhắn — sang Zalo Ctrl+V → Enter.', 'ok'); } catch (e) { say('Không copy được lời nhắn: ' + esc(e.message || e), 'warn'); } continue; }
        if (a === 'again') { try { await copyCanvasForZaloPC(cv); } catch (_) {} openZaloPC(phone); continue; }
        outcome = a; break;
      }
      if (outcome === 'done') { s.ok('Anh đã xác nhận gửi'); res.push({ c: c, sent: true }); } else { s.warn('Bỏ qua'); res.push({ c: c, sent: false, reason: 'bỏ qua' }); }
    }
    if (tp && !fixedDataUrl) tp.textContent = custs.length === 1 ? 'Kính gửi: ' + custs[0].ten : oldTitle;
    var ok = res.filter(function (x) { return x.sent; });
    say('🖥 <b>Zalo PC xong: ' + ok.length + '/' + res.length + ' khách.</b><br>' + res.map(function (x) { return (x.sent ? '✅ ' : '❌ ') + esc(x.c.ten) + (x.sent ? '' : ' — ' + esc(x.reason || '')); }).join('<br>'), ok.length ? 'ok' : 'warn');
    return res;
  }

  /* Tên thuốc trong Danh Mục Thuốc (TRACUU_BAOGIA_V9 đã lưu tạm) + danh sách sản phẩm tải lên — để biết thuốc nào tạo được poster */
  function catalogNames() {
    var seen = {}, out = [];
    tpCatalog().concat(LISTS.prod.items).forEach(function (x) { var k = fold(x.ten); if (!k || seen[k]) return; seen[k] = 1; out.push({ i: out.length, name: x.ten, dosage: '' }); });
    return out;
  }
  async function execQuote(text, useCatalogSelection) {
    text = normCmd(text);
    var f0 = fold(text), wantZalo = /\bzalo\b/.test(f0), caption = '';
    var cap = text.match(/(?:tin nhắn|kèm lời|lời chào)\s*[:：]\s*([\s\S]+)$/iu);
    if (cap) { caption = cap[1].trim(); text = text.slice(0, cap.index); }
    var multi = wantZalo ? parseZaloCustomers(text) : null;
    var qtext = (multi ? text.replace(multi.span, ' ') : text).replace(/\s*(?:qua|bằng|trên)?\s*(?:ứng dụng\s+|app\s+)?zalo(?:\s+(?:pc|web|máy tính|desktop|trên máy|trên web))?(?![\p{L}])/giu, ' ').replace(/gửi\s+zalo/giu, ' gửi ');
    if (multi) qtext += ', khách hàng ' + multi.list[0];
    var q = parseQuote(qtext);
    var selCount = 0; try { selCount = (0, eval)('selectedImages.length'); } catch (_) {}
    var reuse = useCatalogSelection ? (selCount > 0 && selCount <= 8) : (!q.products.length && selCount > 0);
    if (useCatalogSelection && !reuse) throw new Error('Không đọc được 1–8 poster đã chọn. Huyền chưa gửi để tránh dùng sai báo giá.');
    var sel, n, all, chosen = [], missing = [];
    if (!reuse && !useCatalogSelection && !q.products.length) { var qs0 = quoteSel(); if (qs0.length) { q.products = qs0.slice(0, 8).map(function (x) { return { query: fold(x.ten) }; }); step('Dùng thuốc đang chọn trên màn hình').ok(qs0.map(function (x) { return x.ten; }).join(' · ')); } }
    if (reuse) { sel = (0, eval)('selectedImages.map(function(s){return s.drugName||"";})'); step('Dùng bảng giá đang có').ok(sel.join(' · ')); }
    else {
    var s0 = step('Mở DANH MỤC SẢN PHẨM (poster đã đăng)');
    await click($p('#btn-catalog'), 'DANH MỤC SẢN PHẨM');
    await waitFor(function () { return posters().length > 0; }, { timeout: 20000, what: 'tải danh sách poster' });
    all = posters();
    s0.ok(all.length + ' poster');
    var names = posterNames().map(function (x, i) { return { i: i, name: x.ten, dosage: '' }; });
    // 1) tên poster xuất hiện nguyên văn trong câu lệnh (dài trước)
    var restT = ' ' + q.rest.replace(/[^a-z0-9.]+/g, ' ') + ' ';
    names.slice().sort(function (x, y) { return y.name.length - x.name.length; }).forEach(function (nn) {
      var core = ' ' + fold(nn.name).replace(/[^a-z0-9.]+/g, ' ').trim() + ' ';
      if (core.trim().length >= 4 && restT.indexOf(core) >= 0) {
        var pst = all.find(function (d) { return fold(d.drugName) === fold(nn.name); });
        if (pst && !chosen.some(function (c) { return c.id === pst.id || fold(c.drugName).indexOf(fold(nn.name)) >= 0; })) chosen.push(pst);
      }
    });
    var covered = function (query) { var qt = toks(query); return chosen.some(function (c) { var ct = toks(c.drugName); return qt.every(function (t) { return ct.some(function (h) { return h === t || (t.length >= 3 && h.indexOf(t) === 0); }); }); }); };
    // 2) từng cụm còn lại → đối chiếu gần đúng
    for (var k = 0; k < q.products.length; k++) {
      if (covered(q.products[k].query)) continue;
      var m = matchProduct(q.products[k].query, names);
      if (!m.best) {
        // chưa có poster → tra Danh Mục Thuốc (TRACUU_BAOGIA_V9 / danh sách sản phẩm) để tạo poster mới
        var cat = catalogNames(), cm = matchProduct(q.products[k].query, cat);
        if (cm.best && !missing.some(function (x) { return fold(x) === fold(cm.best.r.name); })) missing.push(cm.best.r.name);
        else if (!cm.best && q.products[k].query.split(' ').length <= 6) say('🔍 <b>' + esc(q.products[k].query) + '</b> không có poster và cũng không có trong Danh Mục Thuốc — bỏ qua.', 'warn');
        continue;
      }
      var nm = m.best.r.name;
      if (m.ambiguous && m.best.s - m.list[1].s < 0.03) {
        var a = await ask('Có nhiều poster khớp <b>' + esc(q.products[k].query) + '</b>. Anh chọn:', m.list.map(function (x, i) { return { label: x.r.name, value: String(i), primary: i === 0 }; }).concat([{ label: 'Bỏ qua', value: 'skip' }]));
        if (a === 'skip') continue; nm = m.list[+a].r.name;
      }
      var poster = all.find(function (d) { return fold(d.drugName) === fold(nm); }); // allDrugs xếp mới nhất trước
      if (poster && !chosen.some(function (c) { return c.id === poster.id; })) chosen.push(poster);
    }
    if (missing.length) {
      missing = missing.slice(0, MAX_RUN);
      var lst = missing.map(esc).join(', ');
      var go = mode === 'auto' ? 'go' : await ask('Danh mục chưa có poster cho <b>' + lst + '</b>. Huyền sang <b>TẠO POSTER</b> tạo & đăng poster rồi quay lại làm báo giá?', [{ label: '🎨 Tạo poster rồi làm tiếp', value: 'go', primary: true }, { label: 'Bỏ qua, dùng ảnh đã có', value: 'skip' }, { label: '⏹ Dừng', value: 'stop' }]);
      if (go === 'stop') throw AbortErr();
      if (go === 'go') {
        var pp = parseLocal(text);
        pp.products = missing.map(function (n) { return { query: fold(n), discount: null }; });
        if (!pp.template) pp.template = 'packshot';
        pp.aspect = null; pp.publish = null; pp.publishName = ''; pp.note = '';
        say('🎨 Chuyển sang <b>TẠO POSTER</b> cho: <b>' + lst + '</b> (mẫu ' + (pp.template === 'packshot' ? 'Packshot 3D' : pp.template) + ').');
        await ensurePosterApp();
        var made = await posterPipeline(pp, true);
        var pub = made.filter(function (p) { return p.published; });
        if (pub.length) {
          var sw = step('Quay lại DANH MỤC SẢN PHẨM — chờ poster mới hiện lên');
          await click($p('#btn-catalog'), 'DANH MỤC SẢN PHẨM');
          for (var w = 0; w < pub.length; w++) {
            var np = null;
            try { np = await waitFor(function () { return posters().find(function (d) { return fold(d.drugName) === fold(pub[w].published); }); }, { timeout: 30000, what: 'poster ' + pub[w].published + ' xuất hiện trong danh mục' }); }
            catch (e) { if (e.abort) throw e; say('⚠️ Chưa thấy poster <b>' + esc(pub[w].published) + '</b> trong danh mục — bỏ qua khỏi báo giá.', 'warn'); }
            if (np && !chosen.some(function (c) { return c.id === np.id; })) chosen.push(np);
          }
          all = posters();
          sw.ok(pub.map(function (p) { return p.published; }).join(' · '));
        }
      }
    }
    if (!chosen.length && !missing.length && (q.newest || !q.products.length)) {
      var n0 = Math.min(8, q.count || 8);
      chosen = all.slice(0, n0);
      say('Anh chưa nêu tên thuốc → Huyền lấy <b>' + chosen.length + ' poster mới nhất</b>.');
    }
    if (!chosen.length) throw new Error('Không chọn được poster nào cho báo giá.');
    chosen = chosen.slice(0, 8);
    var s1 = step('Chọn ' + chosen.length + ' ảnh vào bảng giá');
    try { (0, eval)('clearAllSelections()'); } catch (_) {}
    for (var j = 0; j < chosen.length; j++) {
      var card = $p('#galleryContainer .gallery-item[data-id="' + chosen[j].id + '"]');
      if (card && !card.hidden) await click(card, chosen[j].drugName); else (0, eval)('toggleImageSelection(' + JSON.stringify(chosen[j].id) + ')');
      s1.note(chosen[j].drugName);
    }
    sel = (0, eval)('selectedImages.map(function(s){return s.drugName||"";})');
    s1.ok(sel.join(' · '));
    }
    var s2 = step('Mở TẠO BÁO GIÁ · chọn số ảnh, khổ ảnh');
    await click($p('#btn-quotation'), 'TẠO BÁO GIÁ');
    var allowed = [1, 2, 4, 6, 8];
    // 2.17.1: khung LUÔN theo số poster đã chọn (1→1 · 2→2 · 3–4→4 · 5–6→6 · 7–8→8); chỉ dùng số anh gõ khi đủ chỗ cho mọi poster.
    n = q.count && allowed.indexOf(q.count) >= 0 && q.count >= sel.length ? q.count : quoteFrame(sel.length);
    var fr = await setQuoteFrame(n);
    if (!fr.ok) { s2.fail(fr.why); throw new Error('Chưa chọn được khung ' + n + ' ảnh trên tab TẠO BÁO GIÁ (' + fr.why + '). Huyền dừng để không gửi báo giá sai khung.'); }
    if (q.ratio) { var rb = Array.prototype.find.call(P.querySelectorAll('#quotation .ratio-btn'), function (b) { return (b.getAttribute('onclick') || '').indexOf(q.ratio) >= 0; }); if (rb) await click(rb, 'khổ ảnh'); }
    s2.ok(n + ' ảnh' + (q.ratio ? ' · khổ ' + ({ '3/4': 'Dọc', '1/1': 'Vuông', '4/3': 'Ngang' })[q.ratio] : ''));
    var cust = PRESET_TARGETS && PRESET_TARGETS.length ? PRESET_TARGETS[0].ten : await chooseCustomer(q.customer, q.custCands);
    var tp = $p('#captureArea .title-box p');
    if (tp) { tp.textContent = 'Kính gửi: ' + (cust || 'Quý khách hàng & Đối tác'); flash(tp); }
    if (cust) step('Ghi khách hàng').ok('Kính gửi: ' + cust);
    if (q.content) { var ta = $p('#quoteText'); await typeInto(ta, q.content, 'nội dung báo giá'); try { (0, eval)('autoFitTextarea()'); } catch (_) {} }
    await sleep(500);
    var fmt = q.fmt;
    if (wantZalo) {
      if (PRESET_TARGETS && PRESET_CAPTION != null) caption = PRESET_CAPTION;
      // Queue owns the cooldown; never throw or require a second click.
      var names2 = PRESET_TARGETS ? [] : multi ? multi.list : (cust ? [cust] : []);
      var targets = PRESET_TARGETS ? PRESET_TARGETS.slice() : [];
      for (var zi = 0; zi < names2.length; zi++) {
        var nm2 = zi === 0 && !multi ? cust : await chooseCustomer(names2[zi]);
        var item = custByName(nm2);
        if (item) { if (!targets.some(function (t) { return t === item; })) targets.push(item); }
        else say('⚠️ <b>' + esc(nm2) + '</b> không có trong danh sách khách hàng nên Huyền không biết số Zalo — bỏ qua. (⚙ → 👥 Khách hàng để tải danh sách có cột Điện thoại)', 'warn');
      }
      if (!targets.length) throw new Error('Chưa xác định được khách hàng (có số điện thoại) để gửi Zalo. Ví dụ: "gửi báo giá … cho khách hàng Nhà Thuốc Bạch Liên qua Zalo".');
      if (fmt) { await click($p(fmt === 'pdf' ? '#exportPdf' : fmt === 'png' ? '#exportPng' : '#exportJpg'), 'XUẤT ' + fmt.toUpperCase()); await sleep(1500); step('Xuất báo giá ' + fmt.toUpperCase()).ok('Đã tải về'); }
      // Lệnh 'gửi Zalo' trực tiếp được ưu tiên: không chờ chuyển chế độ bằng tay.
      // Agent mode: Zalo Web only. No channel prompts regardless of historic settings.
      var ch = 'web';
      say('📨 Gửi qua <b>Zalo Web</b> cho ' + targets.length + ' khách' + ' — ⚡ Huyền tự thao tác, tự kiểm tra và tiếp tục khách sau' + '.');
      await sendQuoteZalo(targets, caption);
      return;
    }
    if (!fmt && mode === 'auto') fmt = 'jpg'; // Tự động 100%: không hỏi định dạng, mặc định JPG
    var thumb = '';
    try { var cv = await (0, eval)('renderQuoteCanvas()'); thumb = cv.toDataURL('image/jpeg', 0.75); } catch (_) {}
    if (mode !== 'auto' || !fmt) {
      if (mode === 'create' && !fmt) { say('🖼 Báo giá đã sẵn sàng trên tab <b>TẠO BÁO GIÁ</b> (chế độ Chỉ tạo — chưa xuất file).' + (thumb ? '<div class="pv"><img src="' + thumb + '"></div>' : ''), 'ok'); return; }
      if (mode === 'review' || !fmt) {
        var pick = await ask('Báo giá đã dựng xong' + (cust ? ' cho <b>' + esc(cust) + '</b>' : '') + '. Anh xuất file dạng:', [{ label: '🖼 JPG', value: 'jpg', primary: !fmt || fmt === 'jpg' }, { label: 'PNG', value: 'png', primary: fmt === 'png' }, { label: 'PDF', value: 'pdf', primary: fmt === 'pdf' }, { label: 'Chưa xuất', value: 'no' }], thumb ? '<div class="pv"><img src="' + thumb + '"></div>' : '');
        if (pick === 'no') { say('Báo giá vẫn để sẵn trên tab TẠO BÁO GIÁ.', 'ok'); return; }
        fmt = pick;
      }
    }
    var s3 = step('Xuất báo giá ' + fmt.toUpperCase());
    var t0 = Date.now();
    await click($p(fmt === 'pdf' ? '#exportPdf' : fmt === 'png' ? '#exportPng' : '#exportJpg'), 'XUẤT ' + fmt.toUpperCase());
    await sleep(2500);
    var al = lastAlert(t0); if (al) { s3.fail(al); throw new Error(al); }
    s3.ok('File IDECO_BaoGia_….' + fmt + ' đã tải về (thư mục Tải về / Downloads)');
    say('🎉 <b>Hoàn tất báo giá</b>' + (cust ? ' cho <b>' + esc(cust) + '</b>' : '') + ': ' + sel.length + ' ảnh, khung ' + n + ' ảnh, file ' + fmt.toUpperCase() + '. Muốn gửi Zalo, anh gõ: <code>gửi báo giá này qua Zalo cho khách hàng …</code>', 'ok');
  }

  /* ===================== ĐÍNH KÈM FILE ===================== */
  var ATT = [], LAST_FREE = null;
  function attKind(f) { var n = (f.name || '').toLowerCase(); if (/^image\//.test(f.type)) return 'img'; if (/\.pdf$/.test(n) || f.type === 'application/pdf') return 'pdf'; if (/\.docx$/.test(n)) return 'docx'; if (/\.txt$/.test(n) || f.type === 'text/plain') return 'txt'; if (/\.doc$/.test(n)) return 'doc'; return 'other'; }
  function paintAtts() {
    var box = $('atts');
    box.classList.toggle('on', ATT.length > 0);
    box.innerHTML = ATT.map(function (a, i) {
      return '<div class="att">' + (a.kind === 'img' ? '<img src="' + a.thumb + '">' : '<i>' + ({ pdf: '📕', docx: '📘', doc: '📘', txt: '📄' }[a.kind] || '📎') + '</i>') + '<span title="' + esc(a.name) + '">' + esc(a.name) + '</span><b data-i="' + i + '" title="Bỏ file">✕</b></div>';
    }).join('');
    box.querySelectorAll('b[data-i]').forEach(function (b) { b.onclick = function () { var a = ATT.splice(+b.dataset.i, 1)[0]; if (a && a.thumb) URL.revokeObjectURL(a.thumb); paintAtts(); }; });
  }
  function addFiles(list) {
    Array.prototype.slice.call(list || []).forEach(function (f) {
      if (ATT.length >= 16) return;
      if (f.size > 30 * 1024 * 1024) { say('⚠️ ' + esc(f.name) + ' quá 30MB — bỏ qua.', 'warn'); return; }
      var k = attKind(f);
      if (k === 'doc') say('⚠️ <b>' + esc(f.name) + '</b> là Word đời cũ (.doc) — anh lưu lại thành <b>.docx</b> hoặc PDF để Huyền đọc được.', 'warn');
      if (k === 'other') { say('⚠️ Chưa đọc được loại file ' + esc(f.name) + ' (chỉ nhận ảnh, PDF, DOCX, TXT).', 'warn'); return; }
      ATT.push({ name: f.name || ('anh_' + Date.now() + '.png'), kind: k, file: f, thumb: k === 'img' ? URL.createObjectURL(f) : '' });
    });
    paintAtts();
  }
  $('bAtt').onclick = function () { $('attFile').click(); };
  $('attFile').onchange = function () { addFiles(this.files); this.value = ''; };
  $('tx').addEventListener('paste', function (e) {
    var fs = e.clipboardData && e.clipboardData.files;
    if (fs && fs.length) { e.preventDefault(); addFiles(fs); }
  });
  $('pn').addEventListener('dragover', function (e) { e.preventDefault(); });
  $('pn').addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });

  /* Thư viện đọc PDF / Word nạp khi cần (cdnjs) */
  var LIBS = {};
  function loadLib(url, glob) {
    if (window[glob]) return Promise.resolve(window[glob]);
    if (LIBS[url]) return LIBS[url];
    LIBS[url] = new Promise(function (resolve, reject) {
      var sc = document.createElement('script'); sc.src = url; sc.async = true;
      sc.onload = function () { window[glob] ? resolve(window[glob]) : reject(new Error('Không nạp được ' + glob)); };
      sc.onerror = function () { delete LIBS[url]; reject(new Error('Không tải được thư viện đọc file (' + glob + ') — kiểm tra mạng')); };
      document.head.appendChild(sc);
    });
    return LIBS[url];
  }
  async function readAttachments(atts) {
    var out = { images: [], texts: [], notes: [] };
    for (var i = 0; i < atts.length; i++) {
      var a = atts[i];
      try {
        if (a.kind === 'img') out.images.push(a.file);
        else if (a.kind === 'txt') out.texts.push({ name: a.name, text: (await a.file.text()).slice(0, 20000) });
        else if (a.kind === 'docx') {
          var mm = await loadLib('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js', 'mammoth');
          var rr = await mm.extractRawText({ arrayBuffer: await a.file.arrayBuffer() });
          out.texts.push({ name: a.name, text: String(rr.value || '').replace(/\n{3,}/g, '\n\n').slice(0, 20000) });
        } else if (a.kind === 'pdf') {
          var pj = await loadLib('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'pdfjsLib');
          try { pj.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; } catch (_) {}
          var doc = await pj.getDocument({ data: new Uint8Array(await a.file.arrayBuffer()) }).promise;
          var txt = '';
          for (var pg = 1; pg <= Math.min(doc.numPages, 20) && txt.length < 20000; pg++) {
            var tc = await (await doc.getPage(pg)).getTextContent();
            txt += tc.items.map(function (it) { return it.str; }).join(' ') + '\n';
          }
          if (txt.replace(/\s/g, '').length >= 80) out.texts.push({ name: a.name, text: txt.slice(0, 20000) });
          else { // PDF dạng ảnh scan → lấy trang làm ảnh tham chiếu
            for (var pg2 = 1; pg2 <= Math.min(doc.numPages, 3); pg2++) {
              var page = await doc.getPage(pg2), vp = page.getViewport({ scale: 1.6 });
              var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
              await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
              var bl = await new Promise(function (r) { cv.toBlob(r, 'image/png'); });
              out.images.push(new File([bl], a.name.replace(/\.pdf$/i, '') + '_trang' + pg2 + '.png', { type: 'image/png' }));
            }
            out.notes.push(a.name + ': PDF dạng ảnh → dùng ' + Math.min(doc.numPages, 3) + ' trang đầu làm ảnh tham chiếu');
          }
        } else if (a.kind === 'doc') out.notes.push(a.name + ': .doc cũ — chưa đọc được, cần lưu thành .docx/PDF');
      } catch (e) { out.notes.push(a.name + ': lỗi đọc — ' + (e.message || e)); }
    }
    return out;
  }

  /* ===================== TẠO ẢNH TỰ DO ===================== */
  async function aiCompose(sys, user) {
    var ep = aiEndpoint(); if (!ep) return '';
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 60000);
    try {
      var t = await kieOnlyCompletion([{role:'system',content:sys},{role:'user',content:user}],ctl.signal);
      return String(t).trim();
    } catch (_) { return ''; } finally { clearTimeout(tm); }
  }
  function setSelect(el, v) { if (!el || v == null) return; var o = Array.prototype.find.call(el.options, function (x) { return x.value === v; }); if (!o) return; el.value = v; el.dispatchEvent(new (el.ownerDocument.defaultView.Event)('change', { bubbles: true })); flash(el); }
  function parseFree(text) {
    var raw = String(text).normalize('NFC'), f = fold(raw), low = raw.toLowerCase();
    var o = { aspect: null, res: null, transparent: false, publish: false, zalo: /\bzalo\b/.test(f), name: '', caption: '', prompt: '' };
    if (/9 ?[:x\/] ?16|\bstory\b|kho doc|anh doc|khung doc/.test(f)) o.aspect = '9:16'; else if (/1 ?[:x\/] ?1|\bvuong\b/.test(f)) o.aspect = '1:1';
    else if (/16 ?[:x\/] ?9|\bbanner\b|\bngang\b/.test(f)) o.aspect = '16:9'; else if (/3 ?[:x\/] ?4/.test(f)) o.aspect = '3:4'; else if (/4 ?[:x\/] ?3/.test(f)) o.aspect = '4:3';
    var r = f.match(/\b([124]) ?k\b/); if (r) o.res = r[1] + 'K';
    if (/trong suot|transparent|tach nen|xoa nen/.test(f)) o.transparent = true;
    if (/đăng/.test(low) && !/(không|chưa|đừng|khỏi) ?đăng/.test(low)) o.publish = true;
    var nm = raw.match(/tên(?:\s*(?:đăng|ảnh|hiển thị))?\s*[:：=]\s*([^,;\n]+)/iu); if (nm) o.name = nm[1].trim();
    var cp = raw.match(/(?:tin nhắn|kèm lời|lời chào)\s*[:：]\s*([\s\S]+)$/iu); if (cp) o.caption = cp[1].trim();
    var pr = raw;
    if (cp) pr = pr.slice(0, cp.index);
    pr = pr.replace(/tên(?:\s*(?:đăng|ảnh|hiển thị))?\s*[:：=]\s*[^,;\n]+/iu, ' ');
    pr = pr.replace(/[,;.]?\s*(?:rồi|sau đó|xong|và)?\s*(?:đăng|gửi)(?:\s+(?:lên|vào|qua|cho))?\s*(?:quản trị|zalo|bảng giá|khách|kh)[\s\S]*$/iu, '');
    pr = pr.replace(/^\s*(?:huyền(?:\s+ơi)?[,\s]*)?(?:hãy\s+|giúp\s+(?:anh|em|tôi|mình)\s+)?(?:tạo|vẽ|thiết kế|làm|sửa|chỉnh)\s+(?:cho\s+(?:anh|tôi|mình)\s+)?(?:một\s+|1\s+)?(?:ảnh|hình|banner)(?:\s+tự do)?\s*[:：,\-–]?\s*/iu, '');
    o.prompt = pr.replace(/\s+/g, ' ').trim();
    return o;
  }
  async function imageUrlToDataUrl(url) {
    var blob;
    try { blob = await FW().fetchPosterBlob(url); } catch (_) { blob = await (await fetch(url)).blob(); }
    var bu = URL.createObjectURL(blob);
    try { var cv = await dataUrlToCanvas(bu); return cv.toDataURL('image/jpeg', 0.92); } finally { URL.revokeObjectURL(bu); }
  }
  async function zaloTargets(text, single) {
    var multi = parseZaloCustomers(text), names = multi ? multi.list : [];
    if (!names.length) { var pq = parseQuote(text); if (pq.customer) names = [pq.customer]; }
    if (!names.length && single) names = [single];
    var out = [];
    for (var i = 0; i < names.length; i++) {
      var nm = await chooseCustomer(names[i]), it = custByName(nm);
      if (it) { if (out.indexOf(it) < 0) out.push(it); }
      else say('⚠️ <b>' + esc(nm) + '</b> không có trong danh sách khách hàng nên Huyền không biết số Zalo — bỏ qua.', 'warn');
    }
    return out;
  }
  async function sendImageZalo(text, dataUrl, caption) {
    var targets = await zaloTargets(text);
    if (!targets.length) { say('Anh cho Huyền biết gửi cho ai, ví dụ: <code>gửi ảnh vừa tạo qua Zalo cho khách hàng Bạch Liên, Ngọc Tuyết</code>', 'warn'); return; }
    // Lệnh gửi Zalo là yêu cầu thực hiện; không chờ người dùng đổi chế độ.
    // Agent mode: always Zalo Web, no manual Zalo PC branch.
    var ch = 'web';
    say('📨 Gửi ảnh qua <b>Zalo Web</b> cho ' + targets.length + ' khách' + (mode === 'auto' ? ' — ⚡ lần lượt, tự bấm gửi' : '') + '.');
    return sendJobsZalo(targets.map(function (c) { var ph = custPhone(c); return ph ? { c: c, phone: ph, dataUrl: dataUrl } : { c: c, err: 'thiếu SĐT trong danh sách khách hàng' }; }), caption, 'Anh_IDECO_');
  }
  function freeName(o) {
    if (o.name) return o.name;
    var w = o.prompt.replace(/["“”'‘’]/g, '').split(/\s+/).slice(0, 8).join(' ');
    var d = new Date();
    return (w || 'Ảnh IDECO') + ' ' + ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
  }
  async function execFree(text) {
    var o = parseFree(text);
    var atts = ATT.slice(); ATT = []; paintAtts();
    var rd = { images: [], texts: [], notes: [] };
    if (atts.length) {
      var sa = step('Đọc ' + atts.length + ' file đính kèm');
      rd = await readAttachments(atts);
      sa.ok(rd.images.length + ' ảnh tham chiếu · ' + rd.texts.length + ' tài liệu' + (rd.notes.length ? ' · ' + rd.notes.join('; ') : ''));
    }
    if (!o.prompt && !rd.texts.length && !rd.images.length) { say('Anh mô tả ảnh cần tạo nhé, ví dụ: <code>Tạo ảnh tự do: banner khuyến mãi tháng 11 tông đỏ trắng, chữ "IDECO ƯU ĐÃI 20%", khổ ngang</code>. Có thể bấm 📎 đính kèm ảnh mẫu hoặc file Word/PDF.', 'warn'); return; }
    // viết prompt
    var prompt = o.prompt;
    if (rd.texts.length || !prompt) {
      var docs = rd.texts.map(function (t) { return '### ' + t.name + '\n' + t.text.slice(0, 6000); }).join('\n\n');
      var sp = step('AI viết prompt từ yêu cầu' + (rd.texts.length ? ' + tài liệu' : ''));
      var ai = await aiCompose('Bạn là chuyên gia viết prompt tạo ảnh quảng cáo cho IDECO (phân phối dược phẩm, mỹ phẩm). Viết MỘT prompt tiếng Việt chi tiết để AI vẽ ảnh: bố cục, chủ thể, phong cách, ánh sáng, màu sắc; mọi chữ hiển thị trên ảnh đặt trong ngoặc kép, tiếng Việt có dấu, ngắn gọn, chính xác theo tài liệu (tên sản phẩm, hàm lượng, giá, công dụng nếu có). ' + (rd.images.length ? 'Có ảnh tham chiếu đính kèm: giữ đúng sản phẩm/bao bì/logo trong ảnh tham chiếu. ' : '') + 'Chỉ trả về prompt, không giải thích.',
        'YÊU CẦU CỦA SẾP: ' + (o.prompt || '(không nêu — tự đề xuất ảnh quảng cáo phù hợp nhất với tài liệu)') + (docs ? '\n\nTÀI LIỆU:\n' + docs : ''));
      if (ai) { prompt = ai; sp.ok('Đã viết prompt'); }
      else { prompt = (o.prompt || 'Ảnh quảng cáo chuyên nghiệp cho IDECO') + (docs ? '\n\nThông tin tham khảo (từ tài liệu): ' + rd.texts.map(function (t) { return t.text.replace(/\s+/g, ' ').slice(0, 1200); }).join(' | ') : ''); sp.warn('Không gọi được AI — ghép trực tiếp nội dung tài liệu vào prompt'); }
      say('📝 <b>Prompt:</b><br><span style="font-size:12px">' + esc(prompt).replace(/\n/g, '<br>') + '</span>');
    }
    await ensurePosterApp();
    var st = step('Mở tab ✨ Tạo Ảnh Tự Do');
    await click($f('#tabFree'), 'Tạo Ảnh Tự Do');
    await waitFor(function () { return visible($f('#viewFree')); }, { what: 'mở tab Tạo Ảnh Tự Do' });
    st.ok();
    if (rd.images.length) {
      var si = step('Tải ' + rd.images.length + ' ảnh tham chiếu lên (chế độ Sửa từ ảnh mẫu)');
      await click($f('#modeI2I'), 'Sửa từ ảnh mẫu');
      fx('refUploaded=[];renderRefThumbs();');
      var W = FW(), dt = new W.DataTransfer();
      rd.images.slice(0, 16).forEach(function (fl) { dt.items.add(new W.File([fl], fl.name, { type: fl.type || 'image/png' })); });
      var inp = $f('#refFile'); inp.files = dt.files; inp.dispatchEvent(new W.Event('change', { bubbles: true }));
      var t0 = Date.now(), need = Math.min(16, rd.images.length);
      await waitFor(function () {
        var n = fx('refUploaded.length'); si.note(n + '/' + need + ' ảnh');
        if (n >= need) return true;
        if (Date.now() - t0 > 8000 && !visible($f('#refThumbs')) ) return false;
        return false;
      }, { timeout: 60000 * need, interval: 500, what: 'tải ảnh tham chiếu lên Kie.ai' }).catch(function (e) { var n = fx('refUploaded.length'); if (!n) { si.fail(lastErrToast(t0) || e.message); throw new Error(lastErrToast(t0) || e.message); } });
      si.ok(fx('refUploaded.length') + ' ảnh tham chiếu');
    } else { await click($f('#modeT2I'), 'Tạo từ mô tả'); fx('refUploaded=[];renderRefThumbs();'); }
    await typeInto($f('#freePrompt'), prompt, 'mô tả ảnh');
    if (o.aspect) setSelect($f('#freeAspect'), o.aspect);
    if (o.res) setSelect($f('#freeRes'), o.res);
    setSelect($f('#freeBg'), o.transparent ? 'transparent' : 'auto');
    var url = '';
    for (;;) {
      var sg = step('🎨 TẠO ẢNH tự do (Kie.ai)');
      var t1 = Date.now();
      var prevUrl = (($f('#freeResult [data-addprice]') || {}).dataset || {}).addprice || '';
      await click($f('#btnFreeGo'), 'TẠO ẢNH');
      try {
        await waitFor(function () { if (fx('freeBusy')) return true; if (Date.now() - t1 > 30000) throw new Error(lastErrToast(t1) || 'TAOPOSTER không bắt đầu tạo ảnh.'); return false; }, { timeout: 35000, what: 'bắt đầu tạo ảnh' });
        await waitFor(function () { return !fx('freeBusy'); }, { timeout: 720000, interval: 1000, what: 'Kie.ai tạo ảnh', tick: function (ms) { var j = $f('#freeJobState'); sg.note(Math.round(ms / 1000) + 's · ' + ((j && j.textContent) || 'đang tạo…')); } });
      } catch (e) { sg.fail(e.message); throw e; }
      var addB = $f('#freeResult [data-addprice]');
      url = (addB && addB.dataset.addprice) || (($f('#freeResult img') || {}).src) || '';
      if (!url || url === prevUrl && !$f('#freeResult img')) { var m = lastErrToast(t1) || 'Tạo ảnh không thành công.'; sg.fail(m); throw new Error(m); }
      sg.ok('Xong sau ' + Math.round((Date.now() - t1) / 1000) + 's');
      LAST_FREE = { url: url, prompt: prompt, name: freeName(o) };
      var acts = { pub: o.publish, zalo: o.zalo };
      if (mode !== 'auto' || (!o.publish && !o.zalo)) {
        var opts = [{ label: '📤 Đăng lên Quản trị', value: 'pub', primary: o.publish || !o.zalo }, { label: '📨 Gửi Zalo cho khách', value: 'zalo', primary: o.zalo }];
        if (o.publish && o.zalo) opts.unshift({ label: '📤 Đăng + 📨 Gửi Zalo', value: 'both', primary: true });
        opts.push({ label: '🔁 Tạo lại', value: 'again' }, { label: '✅ Xong, để vậy', value: 'done' });
        var a = await ask('Ảnh đã tạo xong. Anh muốn:', opts, '<div class="pv"><img src="' + esc(url) + '"></div>');
        if (a === 'again') continue;
        acts = { pub: a === 'pub' || a === 'both', zalo: a === 'zalo' || a === 'both' };
      }
      if (acts.pub) {
        var name = freeName(o);
        await publishImage($f('#freeResult [data-addprice]'), name, 'Ảnh tự do');
        LAST_FREE.published = name;
        say('✅ Đã đăng ảnh lên Quản trị với tên <b>' + esc(name) + '</b> — có ngay trong DANH MỤC SẢN PHẨM để làm báo giá.', 'ok');
        if (acts.zalo) { var tb = $p('#btn-poster'); if (tb) await click(tb, 'TẠO POSTER'); }
      }
      if (acts.zalo) {
        var sz = step('Chuẩn bị ảnh để gửi Zalo');
        var du = await imageUrlToDataUrl(url); sz.ok();
        LAST_FREE.dataUrl = du;
        if (!parseZaloCustomers(text) && !parseQuote(text).customer) { say('Muốn gửi cho ai, anh gõ: <code>gửi ảnh vừa tạo qua Zalo cho khách hàng A, B</code>', 'warn'); }
        else await sendImageZalo(text, du, o.caption);
      }
      if (!acts.pub && !acts.zalo) say('🖼 Ảnh đã nằm trong tab Tạo Ảnh Tự Do và Thư viện ảnh. Muốn đăng/gửi sau, anh gõ: <code>đăng ảnh vừa tạo, tên: …</code> hoặc <code>gửi ảnh vừa tạo qua Zalo cho khách hàng …</code>', 'ok');
      break;
    }
  }
  /* Lệnh theo sau: "đăng ảnh vừa tạo…", "gửi ảnh vừa tạo qua Zalo cho…" */
  async function execFreeFollow(text) {
    if (!LAST_FREE) { say('Chưa có ảnh tự do nào vừa tạo trong phiên này.', 'warn'); return; }
    var o = parseFree(text), low = String(text).normalize('NFC').toLowerCase();
    if (/đăng/.test(low)) {
      await ensurePosterApp(); await click($f('#tabFree'), 'Tạo Ảnh Tự Do');
      var add = $f('#freeResult [data-addprice="' + LAST_FREE.url.replace(/"/g, '\\"') + '"]') || $f('#freeResult [data-addprice]');
      if (!add) throw new Error('Không còn thấy ảnh vừa tạo trong tab Tạo Ảnh Tự Do.');
      var name = o.name || LAST_FREE.name;
      await publishImage(add, name, 'Ảnh tự do');
      LAST_FREE.published = name;
      say('✅ Đã đăng ảnh lên Quản trị với tên <b>' + esc(name) + '</b>.', 'ok');
    }
    if (/\bzalo\b/.test(fold(text))) {
      var du = LAST_FREE.dataUrl || await imageUrlToDataUrl(LAST_FREE.url);
      LAST_FREE.dataUrl = du;
      await sendImageZalo(text, du, o.caption);
    }
  }

  /* ===================== HỎI ĐÁP / PHÂN TÍCH (AI) ===================== */
  var CHAT = [];
  function aiEndpoint(){var k=kieOnlyKey();return k?{base:KIE_TERRA_ENDPOINT,model:'gpt-6-2-sol',key:k,name:'HUYỀN OPUS 5.6 (dự phòng HUYỀN OPUS 5.6 · Nhanh)'}:null;}

  function catalogContext() {
    try {
      var c = JSON.parse(localStorage.getItem('fbCatalogCache_tracuu_v9_v1') || 'null');
      if (!c || !Array.isArray(c.rows) || !c.rows.length) return '';
      var cols = c.columns || Object.keys(c.rows[0]);
      var pick = function (re) { return cols.find(function (h) { return re.test(fold(h)); }); };
      var want = [pick(/^ma\b|ma sp/), pick(/ten thuoc|ten san pham|ten hang|biet duoc|^ten\b/), pick(/ham luong/), pick(/quy cach|dong goi/), pick(/cong dung/), pick(/nien yet|don gia hop|gia ban/), pick(/gia ideco|gia mua|chiet khau|gia dai ly/), pick(/nha san xuat|don vi sx/), pick(/nhom/)].filter(Boolean);
      var out = 'DANH MỤC THUỐC (TRACUU_BAOGIA_V9) — cột: ' + want.join(' | ') + '\n', n = 0;
      for (var i = 0; i < c.rows.length && out.length < 45000; i++) { out += want.map(function (h) { return String(c.rows[i][h] == null ? '' : c.rows[i][h]).replace(/\s+/g, ' ').trim(); }).join(' | ') + '\n'; n++; }
      if (n < c.rows.length) out += '(… còn ' + (c.rows.length - n) + ' dòng không đưa vào)\n';
      return out;
    } catch (_) { return ''; }
  }
  function md(t) {
    var h = esc(t);
    h = h.replace(/^### (.*)$/gm, '<b>$1</b>').replace(/^## (.*)$/gm, '<b>$1</b>').replace(/^# (.*)$/gm, '<b>$1</b>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/^\s*[-*] (.*)$/gm, '• $1').replace(/\n/g, '<br>');
    return h;
  }
  async function execChat(text) {
    if (ATT.length) {
      var atts = ATT.slice(); ATT = []; paintAtts();
      var sr = step('Đọc ' + atts.length + ' file đính kèm');
      var rd = await readAttachments(atts);
      sr.ok(rd.texts.length + ' tài liệu' + (rd.images.length ? ' · ' + rd.images.length + ' ảnh (hỏi đáp chỉ đọc chữ trong tài liệu)' : '') + (rd.notes.length ? ' · ' + rd.notes.join('; ') : ''));
      if (rd.texts.length) text += '\n\nTÀI LIỆU ĐÍNH KÈM:\n' + rd.texts.map(function (t) { return '### ' + t.name + '\n' + t.text.slice(0, 12000); }).join('\n\n');
    }
    var ep = aiEndpoint();
    if (!ep) { say('Chưa có AI để hỏi đáp: không đọc được key Kie.ai của TAOPOSTER. Anh vào ⚙ → <b>Đăng nhập & AI</b> để nhập API key.', 'warn'); return; }
    var ps = posterNames(), cust = LISTS.cust.items;
    var sys = 'Bạn là Huyền – nhân viên phụ trách Marketing của IDECO (Công ty TNHH TM DV Kết Giao Phát Triển Quốc Tế), phân phối dược phẩm & mỹ phẩm. Nếu được hỏi bạn là AI/model gì: chỉ trả lời "HUYỀN OPUS 5.6 – trợ lý AI của IDECO"; không nêu tên model, nhà cung cấp hay API. ' +
      'Trả lời tiếng Việt, ngắn gọn, chính xác, dùng gạch đầu dòng khi liệt kê; con số phải lấy đúng từ dữ liệu bên dưới, không bịa. Nếu dữ liệu không có thì nói rõ. ' +
      'Bạn còn tự làm được trên trang này (người dùng ra lệnh): (1) "Tạo poster <thuốc>, packshot, kê toa rồi đăng"; (2) "Làm báo giá <thuốc A>, <thuốc B> cho khách hàng <tên>, xuất JPG". Gợi ý câu lệnh khi phù hợp.\n\n' +
      (catalogContext() || ('DANH SÁCH SẢN PHẨM ĐÃ TẢI LÊN (' + LISTS.prod.items.length + '): ' + LISTS.prod.items.slice(0, 1200).map(function (x) { return (x.ma ? x.ma + ' ' : '') + x.ten; }).join('; ') + '\n')) +
      '\nPOSTER ĐÃ ĐĂNG (' + ps.length + '): ' + ps.slice(0, 400).map(function (x) { return x.ten; }).join('; ') +
      '\n\nKHÁCH HÀNG TRONG DANH SÁCH (' + cust.length + '): ' + cust.slice(0, 300).map(function (x) { return (x.ma ? x.ma + ' ' : '') + x.ten; }).join('; ');
    var msgs = [{ role: 'system', content: sys }].concat(CHAT.slice(-12)).concat([{ role: 'user', content: text }]);
    var s = step('Huyền đang phân tích…');
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 90000);
    var stopWatch = setInterval(function () { if (run && run.aborted) ctl.abort(); }, 300);
    try {
      var ans = await kieOnlyCompletion(msgs,ctl.signal);
      s.ok(ep.name);
      CHAT.push({ role: 'user', content: text }, { role: 'assistant', content: ans });
      say(md(ans));
    } catch (e) {
      s.fail(e.name === 'AbortError' ? 'Đã dừng / quá thời gian' : String(e.message || e));
      if (e.name !== 'AbortError') say('❌ Không hỏi được AI: ' + esc(e.message || e), 'err');
    } finally { clearTimeout(tm); clearInterval(stopWatch); }
  }

  function helpText() {
    return '<b>Huyền làm được (giống nhân viên marketing):</b><br>' +
      '1. Mở tab TẠO POSTER → 📊 Danh Mục Thuốc → tìm & tích sản phẩm, nhập % chiết khấu → NHẬP DỮ LIỆU ✓<br>' +
      '2. Từng sản phẩm: bật/tắt <b>Thuốc kê toa</b>, chọn mẫu <b>Packshot 3D / Bác sĩ tư vấn / Nữ bệnh nhân</b>, khổ dọc/vuông/ngang, TÌM ẢNH THUỐC; nếu AI chưa chắc, cho anh chọn ảnh hoặc đính kèm ảnh → Tiếp tục tạo poster<br>' +
      '3. ✨ Tạo prompt → 🎨 TẠO ẢNH (chờ Kie.ai)<br>' +
      '4. ➕ THÊM VÀO BẢNG GIÁ → tab QUẢN TRỊ đánh tên thuốc → <b>Upload</b><br><br>' +
      '<b>Ví dụ lệnh:</b><br><code>Tạo poster Hapacol 650, packshot, kê toa rồi đăng</code><br>' +
      '<code>Poster Panadol Extra mẫu bác sĩ, khổ vuông, 2K, chưa đăng</code><br>' +
      '<code>Tạo poster Ameflu ck 12%, Decolgen ck 10%, packshot, cho anh chọn ảnh</code><br>' +
      '<code>Poster Hapacol 650 packshot, tên đăng: Hapacol 650 - Giá tốt</code><br><br>' +
      '<br><b>📄 Báo giá:</b> chọn poster vào bảng giá → TẠO BÁO GIÁ → số ảnh, khổ → ghi “Kính gửi: khách hàng” → xuất JPG/PNG/PDF<br>' +
      '<code>Làm báo giá Hapacol 650, Panadol Extra cho khách hàng Nhà thuốc Bạch Liên, xuất JPG</code><br>' +
      '<code>Làm báo giá 8 ảnh mới nhất cho KH DP-NT-BACHLIEN.23, khổ vuông, PNG</code><br><br>' +
      '<b>📨 Gửi Zalo Web:</b> <code>Gửi báo giá này qua Zalo cho khách hàng Bạch Liên, Ngọc Tuyết</code> · <code>Làm báo giá Zeskin cho KH Bạch Liên rồi gửi Zalo, tin nhắn: Chào anh chị…</code> — <b>Zalo Web</b>: Huyền tự gửi (cần đăng nhập chat.zalo.me trong Chrome, tối đa 10 khách/lịch, chia nhóm 15 và nghỉ 8–14 giây). <b>Zalo PC</b>: Huyền copy ảnh + mở đúng khung chat, anh Ctrl+V → Enter. Ghi <code>qua Zalo PC</code> / <code>qua Zalo Web</code> để chọn kênh, hoặc đặt mặc định trong ⚙. SĐT lấy từ danh sách khách hàng.<br><br>' +
      '<b>🎨 Tạo ảnh tự do:</b> bấm 📎 đính kèm ảnh mẫu / Word / PDF (hoặc dán ảnh vào ô chat) rồi gõ <code>Tạo ảnh tự do: banner khuyến mãi tháng 11, chữ "IDECO ƯU ĐÃI 20%", khổ ngang, rồi đăng lên quản trị, tên: Banner T11</code> · <code>… rồi gửi Zalo cho khách hàng Bạch Liên</code>. Ảnh đính kèm → ảnh tham chiếu; Word/PDF → AI đọc để viết prompt. Sau đó: <code>đăng ảnh vừa tạo, tên: …</code> / <code>gửi ảnh vừa tạo qua Zalo cho …</code><br><br>' +
      '<b>👥 Bảng khách hàng:</b> bấm 👥 trên thanh tiêu đề → tìm, tích chọn tối đa ' + 15 + ' khách (có SĐT), ➕ thêm khách thủ công (lưu Firebase), chọn nội dung (báo giá đang có / ảnh tự do vừa tạo), lời nhắn → <b>Soạn tin Zalo</b>. Xong mỗi lượt nghỉ 10 giây chống spam.<br><br>' +
      '<b>💬 Hỏi đáp / phân tích:</b> hỏi tự do về danh mục, giá, poster, khách hàng — VD <code>Thuốc nào nhóm tim mạch có giá IDECO dưới 100.000đ?</code><br><br>' +
      'Trong <b>Danh mục sản phẩm</b> của trang: tích 1–8 poster → bấm nút <b>📨 Tạo báo giá & gửi Zalo</b> mới → chọn khách hàng trong Huyền → gửi. Gõ vài chữ tên thuốc, hoặc gõ <code>khách hàng</code> + tên → có gợi ý để chọn đúng. Chế độ phía trên: <b>👀 Duyệt</b> (dừng cho anh xem trước khi đăng/xuất), <b>⚡ Tự động 100%</b>, <b>🎨 Chỉ tạo</b>. Poster tối đa ' + MAX_RUN + ' sản phẩm/lệnh, báo giá tối đa 8 ảnh. Chế độ ⚡ ưu tiên ảnh đúng, ảnh chưa chắc đưa vào danh sách 📋 xử lý sau; có lọc lỗi, xử lý tất cả, bỏ qua mục không tìm thấy ảnh.';
  }

  function summaryPlan(plan, picked) {
    var tl = { packshot: '📦 Packshot 3D', doctor: '👨‍⚕️ Bác sĩ tư vấn', patient: '👩 Nữ bệnh nhân' };
    var asp = { vertical: 'Dọc 9:16', square: 'Vuông', horizontal: 'Ngang' };
    var pub = plan.publish==='review'?'Duyệt rồi đăng':plan.publish === 'create' ? 'Chỉ tạo, chưa đăng' : (plan.publish === 'publish' ? (mode === 'review' ? 'Duyệt rồi đăng' : 'Tự đăng') : (mode === 'auto' ? 'Tự đăng' : mode === 'review' ? 'Duyệt rồi đăng' : 'Chỉ tạo, chưa đăng'));
    return '<b>Kế hoạch:</b><br>' + picked.map(function (p) { return '• ' + esc(p.row.name) + (p.row.dosage ? ' <span style="color:#64748b">' + esc(p.row.dosage) + '</span>' : '') + (p.discount != null ? ' · CK mới <b>' + esc(p.discount) + '%</b>' + (function (c) { return c && c.price ? ' → giá IDECO <b>' + esc(c.priceS) + ' đ</b> (niêm yết ' + esc(c.listS) + ' đ' + (c.oldS ? ', mặc định ' + esc(c.oldS) + ' đ' : '') + ')' : ' <span style="color:#b45309">(chưa có giá niêm yết để tính giá sau CK)</span>'; })(ckInfo(p)) : ''); }).join('<br>') +
      '<br>Mẫu: ' + (plan.template ? tl[plan.template] : 'giữ mặc định') + ' · Kê toa: ' + (plan.etc === false ? 'TẮT' : 'BẬT') +
      (plan.aspect ? ' · Khổ: ' + asp[plan.aspect] : '') + (plan.res ? ' · ' + plan.res : '') + '<br>Sau khi tạo: <b>' + pub + '</b>';
  }

  async function posterPipeline(plan, forcePublish) {
    // Mỗi lệnh poster mới thay các tab sản phẩm; không cho tái sử dụng hàng chờ cũ.
    lastDeferredJob = null;
    plan.products.forEach(function(p){if(p.discount!=null)p.discount=validRate(p.discount);});
    var chosenMode=mode;
    if(plan.products.some(function(p){return p.discount==null;}))say('Sản phẩm không yêu cầu CK mới sẽ giữ mức chiết khấu trong bảng dữ liệu.','ok');
    var rows = await openCatalog();
    var picked = await chooseRows(plan, rows);
    if (!picked.length) { await click($f('#excelMask [data-close="excelMask"]'), 'ĐÓNG'); say('Không có sản phẩm nào để làm.', 'warn'); return []; }
    say(summaryPlan(plan, picked));
    var order = await tickRows(picked);
    for (var i = 0; i < order.length; i++) await prepareProduct(order[i], plan);
    var publishMode = !forcePublish && plan.publish==='review'?'review':forcePublish ? (chosenMode === 'auto' ? 'auto' : 'review') : plan.publish === 'create' ? 'create' : (chosenMode === 'create' && plan.publish !== 'publish' ? 'create' : (chosenMode === 'review' || plan.publish === 'review' ? 'review' : 'auto'));
    var ready = order.filter(function (p) { return !p.error && !p.deferredImage; });
    if (ready.length) {
      await reviewImages(ready, plan);
      try { await makePrompts(ready); }
      catch (e) {
        if (e.abort) throw e;
        say('⚠️ Lượt tạo prompt gặp lỗi: ' + esc(e.message || e) + ' — các sản phẩm còn ảnh chưa chắc vẫn sẽ được xử lý sau.', 'warn');
        ready.forEach(function (p) { if (!p.error && fx('results.find(function(r){return r.id===' + p.tab + '})?.status') !== 'success') p.error = 'Lỗi tạo prompt: ' + (e.message || e); });
      }
      var credit = $f('#creditVal'); if (credit && /\d/.test(credit.textContent)) say('💳 Credits Kie.ai hiện có: <b>' + esc(credit.textContent) + '</b>');
      for (var j = 0; j < ready.length; j++) {
        if (!ready[j].error) await producePosterForProduct(ready[j], plan, publishMode, j, ready.length);
      }
    }
    await resolveDeferredProducts(order, plan, publishMode);
    var ok = order.filter(function (p) { return p.imageUrl && !p.error; });
    say('🎉 <b>Hoàn tất.</b><br>' + order.map(function (p) {
      return (p.published ? '✅ Đã đăng: <b>' + esc(p.published) + '</b>' : p.imageUrl && !p.error ? '🖼 Đã tạo (chưa đăng): ' + esc(p.formName) : p.deferredImage ? '⏳ Chờ xử lý ảnh: ' + esc(p.formName) : '❌ ' + esc(p.formName) + (p.error ? ' — ' + esc(p.error) : ''));
    }).join('<br>') + (order.some(function (p) { return p.noBox; }) ? '<br><b style="color:#b45309">⚠️ Chưa tạo vì không tìm được ảnh hộp thuốc đúng: ' + order.filter(function (p) { return p.noBox; }).map(function (p) { return esc(p.formName); }).join(', ') + '</b><br><span style="color:#64748b">Có thể bấm 📋 để xử lý các sản phẩm còn chờ trên trang hiện tại.</span>' : '') + (ok.some(function (p) { return !p.published; }) ? '<br><span style="color:#64748b">Link ảnh Kie.ai hết hạn sau 24h — tải về hoặc đăng sớm.</span>' : ''), ok.length ? 'ok' : 'err');
    return order;
  }

  /* v2.13.2: "gởi"/"gời"/"goi báo giá" = GỬI. Trước đây bỏ dấu "gởi" → "goi" trùng "Gội" (Gội Đen 3-1 Hamifa)
     nên Huyền tưởng anh yêu cầu sản phẩm dầu gội và chạy nhầm. "dầu gội" vẫn giữ nguyên là tên sản phẩm. */
  function normCmd(t) {
    return String(t || '').normalize('NFC')
      .replace(/(^|[^\p{L}\p{M}])([gG])(ở|ờ|ỡ|Ở|Ờ|Ỡ)i(?![\p{L}\p{M}])/gu, function (_, a, g) { return a + g + 'ửi'; })
      .replace(/(^|[^\p{L}\p{M}])([gG])oi(?=\s+(?:báo giá|bao gia|bảng giá|bang gia|zalo|qua|cho|tin nhắn|tin nhan|ảnh|anh|poster|file|excel|lại|lai)(?![\p{L}\p{M}]))/gu, function (_, a, g) { return a + g + 'ửi'; });
  }
  /* AI trả thuốc nhưng quên % CK → lấy CK bộ phân tích nội bộ đã đọc được (theo thứ tự, hoặc CK chung) */
  function keepLocalDisc(local, ai) {
    if (!ai || !Array.isArray(ai.products) || !ai.products.length) return;
    var ld = local.products.map(function (p) { return p.discount; });
    var uniq = ld.filter(function (d, i) { return d != null && ld.indexOf(d) === i; });
    var saidCk = /chiet khau|\bck|giam gia|\bgiam|khuyen mai|\bkm\b/.test(fold(local.raw || ''));
    ai.products.forEach(function (p, i) {
      var loc = (ai.products.length === ld.length && ld[i] != null) ? ld[i] : (uniq.length === 1 ? uniq[0] : null);
      if (loc != null) { p.discount = loc; return; } // % gõ rõ sau chữ "chiết khấu/CK" luôn thắng AI
      if (p.discount != null && saidCk) { p.discount = String(p.discount).replace(',', '.').replace(/%/g, '').trim(); return; }
      p.discount = null; // lệnh không nói chiết khấu → không lấy hàm lượng (VD 8%) làm CK
    });
  }

  /* ===================== v2.16 — NHÓM THUỐC / NHÓM KHÔNG PHẢI THUỐC · KHÁCH MỚI =====================
     • Sản phẩm: cột "Nhóm" (hoặc dòng tiêu đề "► NHÓM …") trong Excel danh sách thuốc → nhóm của SP.
     • Khách hàng: cột "Nhóm" trong Excel danh sách khách hàng (Thuốc / Không phải thuốc / Cả hai).
     • "Gửi báo giá nhóm thuốc qua Zalo cho khách đang hợp tác" → poster thuộc nhóm thuốc (mới nhất, ≤8) → khách thuộc nhóm thuốc.
     • "Gửi poster đã chọn qua Zalo cho khách mới …" → poster đang tích trong Danh mục → khách mới (SĐT nói/gõ, Excel chiến dịch, hoặc khách đã lưu).
     Luôn hỏi xác nhận trước khi gửi (gửi Zalo không thu hồi được). */
  function grpKind(label) {
    var f = fold(label); if (!f) return '';
    var other = /khong (phai|la) thuoc|phi thuoc|ngoai thuoc|non ?thuoc|tpcn|thuc pham|my pham|thiet bi|vat tu|dung cu|cham soc|hoa my pham|sinh pham/.test(f);
    var drug = /(^|[^a-z])thuoc([^a-z]|$)/.test(f.replace(/khong (phai|la) thuoc|phi thuoc|ngoai thuoc|non ?thuoc/g, ' '));
    if (/ca hai|tat ca|ca 2|both/.test(f) || (other && drug)) return 'ca';
    return other ? 'khac' : drug ? 'thuoc' : '';
  }
  function grpName(g) { return g === 'thuoc' ? 'nhóm thuốc' : 'nhóm không phải thuốc'; }
  function grpOfText(f) {
    if (/khong (phai|la) thuoc|phi thuoc|ngoai thuoc|non ?thuoc|tpcn|thuc pham chuc nang|my pham/.test(f)) return 'khac';
    if (/nhom thuoc|danh muc thuoc|cac (san pham )?thuoc|hang thuoc/.test(f)) return 'thuoc';
    return '';
  }
  var NON_DRUG_NAME = /\b(kem|gel|serum|sua rua|sua tam|dau goi|xit|lotion|toner|mat na|son|tpcn|thuc pham|vitamin|collagen|my pham|nuoc suc|ban chai|khau trang|bang|gac|bong|que thu|may|nhiet ke|tra|keo|siro an|cream|spray|shampoo)\b/;
  function prodKind(name) {
    var f = fold(name), best = null;
    LISTS.prod.items.forEach(function (x) { if (!x.nhom) return; var t = fold(x.ten); if (t === f || (t.length >= 4 && (f.indexOf(t) >= 0 || t.indexOf(f) >= 0))) { if (!best || t.length > fold(best.ten).length) best = x; } });
    if (best) { var k = grpKind(best.nhom); if (k && k !== 'ca') return k; }
    return null; // chưa có dữ liệu nhóm cho SP này
  }
  /* Nhóm theo BẢNG BÁO GIÁ (duocphamideco.github.io/bangbaogia — cùng tên miền): đọc danh mục sản phẩm của trang (products[].category). */
  var BBG = { map: null, at: 0, loading: null }, LS_BBG = 'ideco_mkt_bbg_cat_v1';
  try { var bc = JSON.parse(lsGet(LS_BBG, 'null')); if (bc && bc.at > Date.now() - 12 * 3600e3) { BBG.map = bc.map; BBG.at = bc.at; } } catch (_) {}
  function loadBbgCategories() {
    if (BBG.map) return Promise.resolve(BBG.map);
    if (BBG.loading) return BBG.loading;
    BBG.loading = new Promise(function (resolve) {
      var fr = document.createElement('iframe'), done = false;
      fr.style.cssText = 'position:fixed;width:1px;height:1px;left:-9999px;top:0;opacity:0;pointer-events:none';
      fr.src = location.origin + '/bangbaogia/?huyen_cat=1';
      var finish = function (map) { if (done) return; done = true; clearInterval(iv); clearTimeout(tm); try { fr.remove(); } catch (_) {} BBG.loading = null; if (map) { BBG.map = map; BBG.at = Date.now(); lsSet(LS_BBG, JSON.stringify({ map: map, at: BBG.at })); } resolve(map); };
      var iv = setInterval(function () { try { var w = fr.contentWindow, ps = w && w.eval('typeof products!=="undefined"?products:null'); if (Array.isArray(ps) && ps.length) { var m = {}; ps.forEach(function (x) { var n = fold(x && x.name); if (n && x.category) m[n] = String(x.category); }); finish(m); } } catch (_) {} }, 500);
      var tm = setTimeout(function () { finish(null); }, 20000);
      (document.body || document.documentElement).appendChild(fr);
    });
    return BBG.loading;
  }
  function bbgKind(name) {
    if (!BBG.map) return null;
    var f = fold(name), best = null, bl = 0;
    Object.keys(BBG.map).forEach(function (n) { if (n === f) { best = n; bl = 1e9; return; } if (n.length >= 4 && f.length >= 4 && (f.indexOf(n) >= 0 || n.indexOf(f) >= 0) && n.length > bl) { best = n; bl = n.length; } });
    if (!best) { var ft = toks(name); Object.keys(BBG.map).forEach(function (n) { var nt = toks(n), hit = ft.filter(function (t) { return t.length >= 4 && nt.indexOf(t) >= 0; }).length; if (hit >= 1 && hit * 10 > bl) { best = n; bl = hit * 10; } }); }
    if (!best) return null;
    var k = grpKind(BBG.map[best]); return k && k !== 'ca' ? k : null;
  }
  function prodKindGuess(name) {
    var k = prodKind(name); if (k) return { k: k, guess: false };
    k = bbgKind(name); if (k) return { k: k, guess: false };
    return { k: NON_DRUG_NAME.test(fold(name)) ? 'khac' : 'thuoc', guess: true };
  }
  function custKind(c) { return grpKind(c && c.nhom); }
  function captionOf(text) { var cap = String(text).match(/(?:tin nhắn|kèm lời|lời chào|lời nhắn)\s*[:：]\s*([\s\S]+)$/iu); return cap ? cap[1].trim() : ''; }
  async function confirmSend(html) {
    var a = await ask(html + '<br><small>Gửi Zalo không thu hồi được — anh xác nhận nhé.</small>', [{ label: '📨 Gửi ngay', value: 'go', primary: true }, { label: 'Huỷ', value: 'stop' }]);
    if (a !== 'go') { say('Đã huỷ — Huyền chưa gửi gì.', 'warn'); return false; }
    return true;
  }
  async function selectPostersForQuote(list) {
    var s1 = step('Chọn ' + list.length + ' poster vào bảng giá');
    try { (0, eval)('clearAllSelections()'); } catch (_) {}
    for (var j = 0; j < list.length; j++) {
      checkAbort();
      var card = $p('#galleryContainer .gallery-item[data-id="' + list[j].id + '"]');
      if (card && !card.hidden) await click(card, list[j].drugName); else (0, eval)('toggleImageSelection(' + JSON.stringify(list[j].id) + ')');
    }
    var sel = catalogSelection(); s1.ok(sel.map(function (x) { return x.name; }).join(' · '));
    return sel;
  }
  async function quoteToTargets(targets, caption, useCatalog) {
    var oldM = mode; mode = 'auto'; forceAuto = true; PRESET_TARGETS = targets; PRESET_CH = 'web'; PRESET_CAPTION = caption || '';
    try { if (useCatalog) { catalogDraft = catalogSelection(); restoreCatalogDraft(); } await execQuote('gửi báo giá này qua zalo', !!useCatalog); }
    finally { mode = oldM; forceAuto = false; PRESET_TARGETS = null; PRESET_CAPTION = null; catalogDraft = null; }
  }
  async function execGroupQuote(text, g) {
    if (!LISTS.cust.items.length) { try { await listLoad(LISTS.cust); } catch (_) {} }
    if (!LISTS.prod.items.length) { try { await listLoad(LISTS.prod); } catch (_) {} }
    var tagged = LISTS.cust.items.filter(function (c) { return custKind(c); });
    if (!tagged.length) { say('Danh sách khách hàng <b>chưa có cột Nhóm</b> nên Huyền chưa biết khách nào hợp tác ' + grpName(g) + '. Anh thêm cột <b>Nhóm</b> (Thuốc / Không phải thuốc / Cả hai) vào Excel khách hàng → ⚙ → 👥 Khách hàng → tải lên → Lưu.', 'warn'); return; }
    var targets = tagged.filter(function (c) { var k = custKind(c); return (k === g || k === 'ca') && custPhone(c); });
    if (!targets.length) { say('Không có khách nào thuộc <b>' + grpName(g) + '</b> có số điện thoại trong danh sách.', 'warn'); return; }
    var s0 = step('Mở DANH MỤC SẢN PHẨM — lấy poster ' + grpName(g));
    await click($p('#btn-catalog'), 'DANH MỤC SẢN PHẨM');
    await waitFor(function () { return posters().length > 0; }, { timeout: 20000, what: 'tải danh sách poster' });
    try { await loadBbgCategories(); } catch (_) {}
    var all = posters(), guessed = 0, seenName = {};
    var picked = all.filter(function (d) { var key = fold(d.drugName); if (!key || seenName[key]) return false; var pk = prodKindGuess(d.drugName); if (pk.k !== g) return false; seenName[key] = 1; if (pk.guess) guessed++; return true; }).slice(0, 8);
    if (!picked.length) { s0.warn('không có poster'); say('Chưa có poster nào thuộc <b>' + grpName(g) + '</b> trong Danh mục.', 'warn'); return; }
    s0.ok(picked.length + ' poster' + (guessed ? ' (' + guessed + ' SP chưa có cột Nhóm — Huyền đoán theo tên)' : ''));
    var cap = captionOf(text), more = targets.length > ZMAX ? ' (lượt này gửi ' + ZMAX + ' khách đầu)' : '';
    if (!await confirmSend('📨 Gửi báo giá <b>' + picked.length + ' poster ' + grpName(g) + '</b> (' + esc(picked.map(function (d) { return d.drugName; }).join(', ')) + ') qua Zalo cho <b>' + targets.length + ' khách đang hợp tác ' + grpName(g) + '</b>' + more + '?')) return;
    await selectPostersForQuote(picked);
    await quoteToTargets(targets.slice(0, ZMAX), cap, true);
  }
  function newCustFromText(text) {
    var ph = firstPhone(text); if (!ph) return null;
    var raw = String(text).normalize('NFC'), m = raw.match(/(?:khách(?:\s+hàng)?(?:\s+mới)?|nhà thuốc|quầy thuốc|anh|chị|cô|chú)\s+([^,;:\d]{2,60}?)\s*(?:,|\s)\s*(?:số|sđt|sdt|điện thoại|đt|zalo|sđt zalo|\+?84|0\d)/iu);
    var ten = m ? cleanCust(m[1]).replace(/\s+(số|sđt|sdt|điện thoại)$/iu, '').trim() : '';
    if (!ten || /^(mới|moi)$/i.test(ten)) ten = 'Khách hàng mới ' + ph.slice(-4);
    return { ma: '', ten: ten, hl: '', sdt: ph, add: 1 };
  }
  async function execSendChosen(text) {
    var chosen = catalogSelection();
    if (!chosen.length) { say('Chưa có poster nào đang chọn trong <b>Danh mục sản phẩm</b>. Anh tích 1–8 poster rồi nói lại nhé.', 'warn'); return; }
    if (chosen.length > 8) { say('Báo giá tối đa 8 poster — anh bỏ bớt rồi nói lại nhé.', 'warn'); return; }
    var f = fold(text), targets = [], from = '';
    var nc = newCustFromText(text);
    if (nc) { targets = [nc]; from = 'khách mới ' + esc(nc.ten) + ' · ' + nc.sdt; }
    else if (/excel|chien dich|danh sach moi|danh sach khach moi/.test(f)) {
      var rows = xSelRows(); if (!rows.length) rows = (XC.rows || []).filter(function (r) { return r.sdt; });
      if (!rows.length) { say('Chưa có danh sách <b>📥 Chiến dịch Excel</b>. Anh tải Excel khách mới ở 👥 Khách hàng → Chiến dịch Excel.', 'warn'); return; }
      targets = rows.map(xCust); from = targets.length + ' khách trong danh sách Excel chiến dịch' + (xSelRows().length ? ' (đang tích chọn)' : '');
    } else {
      var multi = parseZaloCustomers(text), names = multi ? multi.list : [];
      if (!names.length) { var q = parseQuote(text); if (q.customer) names = [q.customer]; }
      for (var i = 0; i < names.length; i++) { var nm = await chooseCustomer(names[i]); var it = nm && custByName(nm); if (it && custPhone(it)) targets.push(it); else if (nm) say('⚠️ <b>' + esc(nm) + '</b> chưa có số Zalo trong danh sách — bỏ qua.', 'warn'); }
      from = targets.map(function (c) { return esc(c.ten); }).join(', ');
    }
    if (!targets.length) { say('Huyền chưa biết gửi cho ai. Anh nói rõ: <i>"cho khách mới Nhà thuốc An Bình số 0909…"</i>, <i>"cho danh sách Excel chiến dịch"</i> hoặc tên khách đã lưu.', 'warn'); return; }
    if (targets.length > ZMAX) targets = targets.slice(0, ZMAX);
    var quick = HOST_MOBILE && targets.length <= 3;
    if (quick) say('⚡ Gửi nhanh <b>' + chosen.length + ' poster đã chọn</b> → báo giá khung ' + quoteFrame(chosen.length) + ' ảnh cho <b>' + from + '</b>.', 'ok');
    else if (!await confirmSend('📨 Gửi <b>' + chosen.length + ' poster đã chọn</b> (' + esc(chosen.map(function (x) { return x.name; }).join(', ')) + ') qua Zalo cho <b>' + from + '</b>?')) return;
    await quoteToTargets(targets, captionOf(text), true);
  }
  async function execute(text) {
    text = normCmd(text);
    var f = fold(text);
    if (/^(huong dan|help|tro giup|lam duoc gi|\?)/.test(f)) { say(helpText()); return; }
    if (/^(xoa|don) (lich su|chat|het|tro chuyen)|^lam lai( tu dau)?$|^clear$/.test(f)) { clearHistory(true); return; }
    var low = String(text).normalize('NFC').toLowerCase();
    var isFollow = !!LAST_FREE && /(anh|hinh) (nay|vua tao|vua roi|tu do vua|vua lam|moi tao)/.test(f) && /(dang|gui|zalo)/.test(f);
    var isFree = /anh tu do|hinh tu do/.test(f) || (/(tao|ve|thiet ke|lam|sua|chinh)( cho (anh|toi|minh))?( mot| 1)? (anh|hinh|banner)/.test(f) && !/poster|bao gia/.test(f)) || (ATT.length > 0 && /(tao|ve|thiet ke|lam|sua|chinh)/.test(f) && !/poster|bao gia/.test(f));
    var isPoster = /poster|pack ?shot|ke toa/.test(f) || (/đăng/.test(low) && /tao|lam/.test(f) && !/bao gia|anh tu do/.test(f));
    var intent = isFollow ? 'follow' : isFree ? 'free' : isPoster ? 'poster' : (/bao gia|bang gia/.test(f) || /\bzalo\b/.test(f) && /gui/.test(f) ? 'quote' : 'chat');
    var gq = grpOfText(f);
    if (gq && /bao gia|bang gia|poster/.test(f) && /gui|zalo/.test(f) && !/tao poster|lam poster/.test(f)) intent = 'gquote';
    else if (/(poster|anh|hinh|san pham) (da|dang) (chon|tich)|(da|dang) (chon|tich) (poster|anh)/.test(f) && /gui|zalo/.test(f)) intent = 'chosen';
    // v2.18.0: đã tích poster trong Danh mục + lệnh "gửi … khách/nhà thuốc/Zalo/SĐT" → làm báo giá từ poster đã chọn và gửi ngay
    if (intent !== 'gquote' && intent !== 'chosen' && intent !== 'free' && intent !== 'follow') {
      var selN = catalogSelection().length;
      var sendCue = /\bgui\b/.test(f) && /khach|\bkh\b|nha thuoc|quay thuoc|phong kham|cong ty|zalo|(?:^|\D)(?:0|84)\d{8,10}(?:\D|$)/.test(f);
      var makeCue = /(tao|lam|ve|thiet ke|dung) (moi )?(poster|anh|hinh)/.test(f);
      if (selN > 0 && selN <= 8 && sendCue && !makeCue) {
        var pq0 = parseQuote(text);
        var named0 = pq0.products.filter(function (x) { return !/^(poster|anh|hinh|nay|bao gia|bang gia|da chon|dang chon)\b/.test(x.query) && !(LISTS.cust.items.length && custMatch(x.query).best); });
        if (intent === 'poster' || !named0.length || /(poster|anh|hinh|bao gia|bang gia) (nay|da chon|dang chon|da tich)/.test(f)) intent = 'chosen';
      }
    }
    if (intent !== 'poster') {
      run = { aborted: false, alerts: [], toasts: [], pending: null, queueOk: false };
      setBusy(true);
      var unq = function () {};
      try {
        if (intent === 'gquote') { unq = frameEl() ? hookRun() : unq; await execGroupQuote(text, gq); }
        else if (intent === 'chosen') { unq = frameEl() ? hookRun() : unq; await execSendChosen(text); }
        else if (intent === 'quote') { unq = frameEl() ? hookRun() : unq; await execQuote(text); }
        else if (intent === 'free') { unq = frameEl() ? hookRun() : unq; await execFree(text); }
        else if (intent === 'follow') { unq = frameEl() ? hookRun() : unq; await execFreeFollow(text); }
        else await execChat(text);
      } catch (e) {
        if (!e.abort) say('❌ ' + esc(e.message || e), 'err');
      } finally { var stopped = !!(run && run.aborted); unq(); run = null; setBusy(false); if (stopped) resetAfterStop(text); }
      return;
    }
    // Poster: từ lúc hiểu lệnh đã có nút ⏹ Dừng (trước đây phải chờ AI hiểu lệnh xong mới dừng được)
    run = { aborted: false, alerts: [], toasts: [], pending: null, queueOk: false, ctl: null };
    setBusy(true);
    var plan;
    try { plan = await preparePosterPlan(text); }
    catch (e) { if (!e.abort) say('❌ ' + esc(e.message || e), 'err'); }
    finally { var stopped0 = !!(run && run.aborted); run = null; setBusy(false); if (stopped0) { resetAfterStop(text); return; } }
    if (!plan) return;
    await runPosterPlan(plan, text);
  }
  /* v2.15.5 — ĐƯỜNG NHANH: lệnh rõ ràng (thuốc khớp chắc danh mục, % CK & kiểu đăng đọc được, không có ý mô tả tự do)
     → Huyền làm ngay, KHÔNG chờ AI phân tích (tiết kiệm 3–20 giây/lệnh). Lệnh mơ hồ/tự do mới gọi AI. */
  var FREE_CUE = /phong cach|mau (sac|nen|chu|chu dao)|nen (xanh|do|trang|vang|hong|tim|den)|mua (dong|he|xuan|thu)|\btet\b|noel|giang sinh|trung thu|8\/3|20\/10|20\/11|black friday|chu de|slogan|tieu de|khau hieu|dong chu|nguoi mau|em be|gia dinh|phu nu|nam gioi|sang trong|hien dai|tre trung|vui nhon|nhe nhang|noi bat|giong (mau|poster|anh)|nhu (mau|poster|anh)|them (chu|dong|logo|qr)|bo (chu|logo|qr)|doi (mau|nen|chu)|khong (can|dung) (anh|nen)/;
  function localPlanConfident(plan, text) {
    if (!plan.products.length || !LISTS.prod.items.length) return false;
    var f = fold(text || '');
    if (FREE_CUE.test(f.replace(/(?:boi canh|ghi chu|mo ta)\s*[:=].*$/, ''))) return false;
    return plan.products.every(function (p) {
      var r = catRank(p.query), b = r[0], s2 = r[1];
      if (!b) return false;
      var margin = b.sc - (s2 ? s2.sc : 0);
      return b.sc >= 0.62 && (margin >= 0.08 || (b.exact && !(s2 && s2.exact))) && b.recall >= 0.6 && b.prec >= 0.7;
    });
  }
  async function preparePosterPlan(text) {
    text=text.replace(/(?:chế độ )?tự động\s*(?:100\s*(?:%|phần trăm))?/gi,' ').replace(/(?:giữ |lấy |dùng )?(?:mức )?(?:chiết khấu|ck) (?:theo (?:bảng )?(?:dữ liệu|bảng giá|bảng)|mặc định|gốc|trong bảng)/gi,' ');
    text=text.replace(/(chiết khấu|chiet khau|\bck)\s+(?:khác|khac|thành|thanh|lên|len|xuống|xuong)(?=\s*\d)/gi,'$1');
    if(/(?:chiet khau|\bck|giam gia)\s*(?:(?:moi|la|muc|[:=])\s*)*(?:[-+]\s*\d|\d{3,}\s*%)/.test(fold(text)))throw Error('Chiết khấu không hợp lệ.');
    var plan = parseLocal(text);
    if (!LISTS.prod.items.length) { try { await listLoad(LISTS.prod); } catch (_) {} }
    var fast = localPlanConfident(plan, text);
    if (fast) say('⚡ Huyền hiểu ngay lệnh — bắt tay làm luôn, không chờ AI phân tích.', 'ok');
    if (CFG.key && !fast) {
      try { var ai = await parseAI(text); checkAbort(); if (ai) { keepLocalDisc(plan, ai); plan = Object.assign({}, plan, Object.keys(ai).reduce(function (o, k) { if (ai[k] != null && ai[k] !== '' && !(Array.isArray(ai[k]) && !ai[k].length)) o[k] = ai[k]; return o; }, {})); } }
      catch (e) { if (e.abort || (run && run.aborted)) throw AbortErr(); say('AI hiểu lệnh lỗi (' + esc(e.message) + ') → dùng bộ phân tích nội bộ.', 'warn'); }
    }
    checkAbort();
    resolveCodes(plan);
    if (!LISTS.prod.items.length) { try { await listLoad(LISTS.prod); } catch (_) {} }
    await resolveCatalogPlan(plan, text);
    if(!findDisc(spelledPct(fold(text))))plan.products.forEach(function(p){p.discount=null;});
    if(/chỉ tạo|không đăng|chưa đăng|đừng đăng|khoan đăng/i.test(text))plan.publish='create';
    else if(/duyệt|xem trước/i.test(text))plan.publish='review';
    else if(!/đăng/i.test(text))plan.publish=null;
    checkAbort();
    if (!plan.products.length) { say('Huyền chưa thấy <b>tên thuốc</b> trong lệnh. Anh nói rõ tên sản phẩm, ví dụ: <code>Tạo poster Hapacol 650, packshot, kê toa rồi đăng</code>. Gõ <code>hướng dẫn</code> để xem thêm.', 'warn'); return null; }
    if (plan.products.length > MAX_RUN) { say('Mỗi lệnh tối đa ' + MAX_RUN + ' sản phẩm (TAOPOSTER có ' + MAX_RUN + ' ô kết quả). Huyền làm ' + MAX_RUN + ' sản phẩm đầu.', 'warn'); plan.products = plan.products.slice(0, MAX_RUN); }
    return plan;
  }
  async function runPosterPlan(plan, cmd) {
    run = { aborted: false, alerts: [], toasts: [], pending: null, queueOk: false, ctl: null };
    setBusy(true);
    var unhook = function () {};
    try {
      await ensurePosterApp();
      unhook = hookRun();
      await posterPipeline(plan, false);
    } catch (e) {
      if (!e.abort) say('❌ ' + esc(e.message || e), 'err');
    } finally {
      var stopped = !!(run && run.aborted);
      unhook(); run = null; setBusy(false);
      if (stopped) resetAfterStop(cmd || (plan && plan.raw) || '');
    }
  }

  function submit() {
    if (run || locked) return;
    acHide();
    if(pendingDraft)return submitDraft();
    var t = $('tx').value.trim().replace(/[,\s]+$/, ''); if (!t) return;
    say(esc(t), 'u'); $('tx').value = ''; autoH();
    execute(t);
  }

  function dispose() {
    if (run) { run.aborted = true; if (run.pending) try { run.pending(); } catch (_) {} }
    try { if (rec) rec.stop(); } catch (_) {}
    Object.keys(LISTS).forEach(function (k) { try { if (LISTS[k].es) LISTS[k].es.close(); } catch (_) {} });
    try { if (AUTH.es) AUTH.es.close(); } catch (_) {}
    window.removeEventListener('message', onCfgMsg);
    window.removeEventListener('message', onZaloResult);
    window.removeEventListener('resize', onResize);
    P.removeEventListener('click', updateCatalogBarLater, true);
    P.removeEventListener('change', updateCatalogBarLater, true);
    if (catalogBarTimer) clearInterval(catalogBarTimer);
    if (catalogBar) catalogBar.remove();
    host.remove();
    if (window.__IDECO_MKT_AGENT === api) delete window.__IDECO_MKT_AGENT;
  }
  function voiceDraft(q) {
    if(locked)return {error:'Huyền Poster đang khóa.'};
    var f=fold(q).replace(/[.!?]+$/,'');
    if(run){
      if(/^(?:huyen oi )?(?:dung lai|dung tao poster|huy tac vu|dung cong viec|dung gui)$/.test(f)){
        $('bStop').click();return {text:'Đã yêu cầu dừng. Tin đã gửi trước đó không thể thu hồi.'};
      }
      return {text:api.pending()?'Huyền đang chờ lựa chọn của chú.':('Đang thực hiện. '+api.logText(Math.max(0,api.logCount()-2)).slice(-240))};
    }
    var make=/\b(tao|lam|ve|thiet ke)\b.*poster/.test(f)&&!/(khong|chua|khoan|dung|huy) (tao|lam|ve)/.test(f);
    if(/^(?:khong|chua|khoan|dung|huy) (?:tao|lam|gui|goi|dang)/.test(f))return {text:'Dạ, con chưa thực hiện.'};
    if(!pendingDraft&&make&&SP.purpose==='poster'&&SP.order.length&&/(da chon|dang chon|vua chon|da tich|nay|trong danh sach)/.test(f))posterChoice(true);
    if(!pendingDraft&&$('kh').classList.contains('show')&&/\b(gui|goi)\b/.test(f)&&/(da chon|dang chon|vua chon|da tich)/.test(f)){
      stageCustomers();
      if(!pendingDraft)return {error:'Chưa chọn khách nhận Zalo.'};
      return {text:'Đã soạn bản nháp. '+pendingDraft.head+'. Chưa gửi. Chú kiểm tra và nói “gửi bản nháp” hoặc bấm gửi nhé.'};
    }
    if(!pendingDraft&&make&&/da chon|dang chon|vua chon|da tich|ban nhap/.test(f))return {error:'Chú chọn sản phẩm hoặc nói tên sản phẩm trước nhé.'};
    if(!pendingDraft&&/^(xac nhan )?(gui|goi) (ban nhap|tin nhan da soan)/.test(f))return {error:'Không có bản nháp Zalo chờ gửi.'};
    if(!pendingDraft){api.run(q);return null;}
    if(/^(?:huy|bo) (?:ban )?nhap$/.test(f)){resetDraft();return {text:'Đã hủy bản nháp.'};}
    var d=pendingDraft,t=$('tx');
    if(t.value!==d.head&&!t.value.startsWith(d.head+'\n'))return {error:'Danh sách đã sửa. Chú mở lại bảng chọn giúp con.'};
    if(d.items&&make&&/da chon|dang chon|vua chon|da tich|ban nhap|poster nay/.test(f)){
      var extra=String(q).replace(/^.*?poster\s*(?:(?:cho )?(?:các |những )?(?:sản phẩm |thuốc |mã )?(?:đã chọn|đang chọn|vừa chọn|đã tích|này|bản nháp))?[,.: ]*/i,'');
      if(extra)t.value+='\n'+extra;
      submitDraft();return pendingDraft?{error:'Chưa tạo. '+api.logText(Math.max(0,api.logCount()-1))}:null;
    }
    if(!d.items&&/^(?:xac nhan )?(?:gui|goi) (?:ban nhap|tin nhan da soan)(?: ngay| di| qua zalo)?$/.test(f)){
      submitDraft();return pendingDraft?{error:'Chưa gửi. '+api.logText(Math.max(0,api.logCount()-1))}:null;
    }
    if(/^(bo sung|them vao ban nhap|sua noi dung)\b/.test(f)){
      var body=String(q).replace(/^(bổ sung|thêm vào bản nháp|sửa nội dung)\s*[:：,]?\s*/i,'');
      t.value=(/^sua/.test(f)?d.head:t.value)+'\n'+body;autoH();
      return {text:'Đã cập nhật nháp. '+d.head+'. Chưa thực hiện.'};
    }
    return {text:'Đang có bản nháp. '+d.head+'. '+(d.items?'Nói “tạo poster đã chọn” để chạy.':'Chỉ nói “gửi bản nháp” sau khi kiểm tra người nhận.')};
  }
  var api = {
    voiceDraft:voiceDraft,
    ver: VER,
    open: function () { showPanel(); loadAllLists(); authLoad().then(function () { if (!rememberedOk() && !locked) setLocked(true, 'Phiên đăng nhập đã hết hạn hoặc mật khẩu vừa được đổi — anh nhập lại.'); }); setTimeout(function () { (locked ? $('lgPass') : $('tx')).focus(); }, 30); },
    dispose: dispose,
    run: function (t) { if(pendingDraft){say('Hãy gửi hoặc hủy bản nháp đang mở trước.','warn');return;} $('tx').value = t; submit(); },
    /* v2.16 — HUYỀN LIVE */
    pending: function () { return PENDING_ASK ? { q: PENDING_ASK.q, kind: PENDING_ASK.kind || '', thumbs: (PENDING_ASK.thumbs || []).slice(), options: PENDING_ASK.options.map(function (o) { return { label: o.label, value: o.value, primary: o.primary }; }) } : null; },
    selectionCount: function () { return catalogSelection().length; },
    answer: function (v) { if (!PENDING_ASK) return false; var p = PENDING_ASK; p.done(v); return true; },
    logCount: function () { return lg.children.length; },
    logText: function (from) {
      return Array.prototype.slice.call(lg.children, from || 0).filter(function (d) { return !d.getAttribute('data-live') && !(PENDING_ASK && PENDING_ASK.box === d); }).map(function (d) {
        if (d.classList.contains('st')) { var ic = d.querySelector('i'), sp = d.querySelector('span'), sm = d.querySelector('small'); return ((ic ? ic.textContent + ' ' : '') + (sp && sp.firstChild ? sp.firstChild.textContent : '') + (sm && sm.textContent ? ' — ' + sm.textContent : '')).replace(/\s+/g, ' ').trim(); }
        var c = d.cloneNode(true); c.querySelectorAll('.ch,button').forEach(function (x) { x.remove(); }); return c.textContent.replace(/\s+/g, ' ').trim();
      }).filter(Boolean).join('\n');
    },
    note: function (role, text) { var d = say((role === 'user' ? '🎙 ' : '🔊 ') + esc(text), role === 'user' ? 'u' : 'live'); d.setAttribute('data-live', '1'); },
    show: function () { showPanel(); },
    header: function () { return $('hd'); },

    state: function () { return { locked: locked, running: !!run, mode: mode, products: LISTS.prod.items.length, customers: LISTS.cust.items.length, coolMs: coolLeft() }; }
  };
  window.__IDECO_MKT_AGENT = api;

  /* Khởi động: hiện nút M thu nhỏ; bấm icon M trên thanh Extension (hoặc nút M) để mở khung chat. */
  Object.keys(LISTS).forEach(function (k) {
    var L = LISTS[k];
    try { var cc = JSON.parse(localStorage.getItem(L.ls) || 'null'); if (cc) { L.items = listNorm(cc.items); L.at = +cc.updatedAt || 0; L.file = cc.file || ''; } } catch (_) {}
    listLoad(L); listStream(L);
  });
  showBubble();
  setLocked(!rememberedOk());
  authLoad().then(function () { if (!locked && !rememberedOk()) setLocked(true); }); authStream();
  welcome();
  if (!frameEl()) say('⚠️ Trang hiện tại không có khung TẠO POSTER. Huyền làm việc trên <b>duocphamideco.github.io/baogia-poster</b>.', 'warn');
})();

