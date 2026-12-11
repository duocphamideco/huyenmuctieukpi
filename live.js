/* ======================================================================
 * 🎙 HUYỀN LIVE trong HUYỀN KPI MOBILE (1.0.26 · lõi 2.4.0 — giọng nữ miền Nam cố định, 1 chạm vào cuộc gọi, tự báo tiến độ) — giao diện & giọng GIỐNG HUYỀN CHATBOT
 *  - Màn hình gọi có ảnh Huyền, KHÔNG hiện chữ trả lời; lời nói 2 bên được ghi vào khung chat (bấm 💬 Xem chat).
 *  - Giọng khóa cứng: nữ miền Nam, dịu dàng, tự nhiên (lõi dùng chung huyen-live-core.js).
 *  - Nghe yêu cầu → bộ não Huyền KPI (HDA.voiceAsk) → Huyền báo cáo lại bằng giọng nói.
 *  - Dùng chung 8 khóa HUYỀN LIVE (Firebase ideco_gemini_live_config) với file tổng.
 * ====================================================================== */
(function () {
  'use strict';
  if (window.__HUYEN_KPI_LIVE__ || !window.HuyenLiveCore) return; window.__HUYEN_KPI_LIVE__ = true;
  const CFG_URL = HuyenLiveCore.CFG_URL;
  const $ = s => document.querySelector(s);
  async function loadCfg() { const r = await fetch(CFG_URL + '?_=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.json()) || {}; }
  function shrink(f) {
    return new Promise((res, rej) => {
      const fr = new FileReader(); fr.onerror = rej;
      fr.onload = () => { const img = new Image(); img.onerror = rej; img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.85)); }; img.src = fr.result; };
      fr.readAsDataURL(f);
    });
  }
  const picker = document.createElement('input'); picker.type = 'file'; picker.multiple = true; picker.hidden = true;
  picker.accept = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.xlsm,.csv,.txt'; document.body.appendChild(picker);
  const live = HuyenLiveCore.create({
    avatar: new URL('huyen-avatar.webp', location.href).href,
    subtitle: 'Trợ lý IDECO · Trò chuyện trực tiếp',
    workletUrl: () => new URL('live-pcm.js', location.href).href,
    mountLauncher(btn) { const tpl = $('#tplBtn'); if (tpl && tpl.parentNode) tpl.parentNode.insertBefore(btn, tpl.nextSibling); else document.body.appendChild(btn); btn.style.cssText += ';margin-left:6px'; },
    role: ['VAI TRÒ: Huyền là NHÂN VIÊN trợ lý Ban giám đốc trong ứng dụng HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG trên điện thoại — làm việc thật thay cho việc gõ chat: nghe việc → xác nhận ngắn → tự thao tác → báo cáo lại như đồng nghiệp.',
      'Việc thường gặp: khách hàng chưa đặt hàng (theo ngày hoặc cả kỳ, nhóm thuốc / không thuốc), đánh giá KPI tháng, doanh số, công nợ, hoạt động bán hàng, nhắc khách đặt hàng qua Zalo, tạo poster, gửi báo giá Zalo, xuất Excel/Word/PowerPoint.',
      'NHÂN VIÊN KINH DOANH hiện có: Nguyễn Hương (gọi "Hương", "cô Hương") và Nguyễn Thị Diệu Ái (gọi "Ái", "Diệu Ái", "chị Ái"). Nghe tên gần giống thì hiểu là một trong hai người này.',
      'CÁCH GIAO VIỆC cho ask_huyen: viết lại thành câu lệnh rõ, giữ NGUYÊN mốc ngày người dùng nói ("hôm qua", "hôm nay", "ngày 8/12") và tên NV. Ví dụ "khách của Hương hôm qua chưa ai đặt" → "Lọc khách hàng của Nguyễn Hương chưa đặt hàng hôm qua".',
      'POSTER & BÁO GIÁ (tab 🖼 Poster): câu lệnh rõ như "Tạo poster UVS Oral Gel kê toa, packshot, chờ duyệt", "Gửi báo giá UVS Kids Plus cho khách Bạch Liên qua Zalo". Thiếu chiết khấu / kiểu poster / chờ duyệt hay đăng luôn thì hỏi từng ý ngắn, tóm tắt một câu rồi mới giao việc. Gửi Zalo: đọc lại tên khách và hỏi xác nhận trước.',
      'NHẮC KH QUA ZALO: Huyền chỉ LẬP DANH SÁCH chờ duyệt, đọc tóm tắt số KH theo nhóm ưu tiên và nói rõ CHƯA gửi; người dùng bấm Duyệt & gửi trên máy. Không bao giờ nói là đã gửi Zalo khi chưa có kết quả.',
      'KẾT QUẢ DANH SÁCH: đọc tổng số trước, rồi 3–5 mục đầu, hỏi "anh/chị muốn nghe tiếp, xuất Excel hay nhắc Zalo luôn ạ?".'].join('\n'),
    progress: () => (window.HuyenPosterHost && HuyenPosterHost.progressText && HuyenPosterHost.progressText()) || (window.HDA && HDA.lastStep) || '',
    toolDescription: 'Giao việc cho bộ não Huyền KPI trên điện thoại — lọc KH chưa đặt hàng, lập danh sách nhắc Zalo chờ duyệt, đánh giá KPI, doanh số, công nợ, tạo poster / gửi báo giá Zalo (tab Poster), xuất file… Trả về kết quả để Huyền báo cáo bằng lời.',
    greeting: 'Chào người dùng thật ngắn gọn, tự nhiên như trợ lý ban giám đốc (một câu) và hỏi hôm nay cần Huyền báo cáo gì.',
    userName: () => (window.HDA && HDA.settings && HDA.settings.user && HDA.settings.user.name) || '',
    isAdmin: () => false,
    ask: q => (window.HuyenPosterHost && (HuyenPosterHost.busy() || HuyenPosterHost.isPosterRequest(q))) ? HuyenPosterHost.voiceAsk(q) : HDA.voiceAsk(q), // poster / báo giá Zalo → Huyền Poster
    note: (role, text) => { try { HDA.voiceNote && HDA.voiceNote(role, text); } catch (_) {} },
    openChat: () => { const t = document.querySelector('[data-view="chat"]'); if (t) t.click(); },
    pickFiles(done) {
      picker.value = '';
      picker.onchange = async () => {
        const files = Array.from(picker.files || []).filter(f => f.size <= 25 * 1048576).slice(0, 6);
        if (!files.length) return;
        try { HDA.attachFiles(files); } catch (_) {}
        const imgs = []; for (const f of files.filter(f => /^image\//.test(f.type)).slice(0, 3)) { try { imgs.push(await shrink(f)); } catch (_) {} }
        done(files, imgs);
      };
      picker.click();
    },
    micDeniedText: 'Cần cho phép micro: vào Cài đặt điện thoại → Chrome/Safari (hoặc ứng dụng Huyền KPI) → Micro → Cho phép, rồi bấm lại 🎙 LIVE.'
  });
  // Kéo-thả / dán tệp khi đang ở màn hình gọi
  live.overlay.addEventListener('dragover', e => e.preventDefault());
  live.overlay.addEventListener('drop', e => { e.preventDefault(); const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []); if (fs.length) { try { HDA.attachFiles(fs); } catch (_) {} } });

  HDA.liveOpen = () => live.open();
})();
