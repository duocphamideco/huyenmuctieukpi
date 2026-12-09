/* Cầu nối Huyền Poster ↔ Huyền KPI Mobile (chạy TRONG khung trang Báo giá & Poster, thay cho bridge.js của extension).
   Cài đặt AI, hàng đợi gửi Zalo và lệnh gửi 1 khách được chuyển ra ứng dụng (window.parent.HuyenPosterHost). */
(function () {
  'use strict';
  if (window.__HUYEN_MKT_MOBILE_SHIM) return; window.__HUYEN_MKT_MOBILE_SHIM = true;
  var H = function () { try { return window.parent && window.parent !== window && window.parent.HuyenPosterHost; } catch (_) { return null; } };
  window.__HUYEN_MKT_GENERIC_QUOTE = function (n) { var h = H(); return !!(h && h.genericQuote && h.genericQuote(n)); };
  document.documentElement.setAttribute('data-ideco-mkt-owner', 'huyenkpi-mobile');
  function reply(type, id, r) { window.postMessage(id ? { type: type, id: id, r: r } : r, location.origin); }
  window.addEventListener('message', function (e) {
    if (e.source !== window || e.origin !== location.origin || !e.data) return;
    var d = e.data, h = H();
    if (d.type === 'IDECO_MKT_GET_CFG' || d.type === 'IDECO_MKT_SAVE_CFG') {
      if (!h) return;
      window.postMessage({ type: 'IDECO_MKT_CFG', cfg: h.cfg(d.type === 'IDECO_MKT_SAVE_CFG' ? d.cfg : null) }, location.origin);
    } else if (d.type === 'IDECO_MKT_QUEUE_REQ' && d.id) {
      if (!h) { reply('IDECO_MKT_QUEUE_RESP', d.id, { ok: false, error: 'Mở trang qua ứng dụng Huyền KPI Mobile để gửi Zalo.' }); return; }
      Promise.resolve().then(function () { return h.queue(d.action, d.payload || {}); }).then(function (x) { reply('IDECO_MKT_QUEUE_RESP', d.id, { ok: true, result: x }); }, function (err) { reply('IDECO_MKT_QUEUE_RESP', d.id, { ok: false, error: String(err && err.message || err) }); });
    } else if (d.type === 'IDECO_MKT_ZALO_SEND' && d.id) {
      if (!h) { reply('IDECO_MKT_ZALO_RESULT', d.id, { ok: false, error: 'Mở trang qua ứng dụng Huyền KPI Mobile để gửi Zalo.' }); return; }
      Promise.resolve().then(function () { return h.zaloOne(d.payload || {}); }).then(function (x) { reply('IDECO_MKT_ZALO_RESULT', d.id, { ok: true, result: x }); }, function (err) { reply('IDECO_MKT_ZALO_RESULT', d.id, { ok: false, error: String(err && err.message || err) }); });
    }
  });
})();
