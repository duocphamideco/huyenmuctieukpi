/* IDECO SUITE — BRAND GUARD dùng chung cho các trang của extension và file tổng. Người dùng chỉ thấy "HUYỀN OPUS 5.6".
   Chỉ đổi chữ hiển thị; mã kết nối API bên trong giữ nguyên. Tự gắn vào mọi shadow DOM (widget nhúng). */
(function () {
  'use strict';
  if (window.idecoBrand) return;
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
  window.idecoBrand = idecoBrand; window.idecoBrandGuard = idecoBrandGuard;
  idecoBrandHookShadows();
  function start() { try { idecoBrandGuard(document.documentElement); } catch (e) {} try { if (document.title) document.title = idecoBrand(document.title); } catch (e) {} }
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
})();
