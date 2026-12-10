/* ======================================================================
 * 🎙 HUYỀN LIVE trong HUYỀN KPI MOBILE (1.0.12) — giao diện & giọng GIỐNG HUYỀN CHATBOT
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
    role: 'VAI TRÒ: trợ lý Ban giám đốc trong ứng dụng HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG (bản điện thoại, có tab 🖼 Poster). Với poster & báo giá Zalo, gọi ask_huyen bằng câu lệnh rõ ràng như: "Tạo poster dầu gội Ciclopirox 8% chiết khấu 42% chờ duyệt", "Gửi báo giá nhóm thuốc qua Zalo cho khách đang hợp tác", "Gửi báo giá nhóm không phải thuốc qua Zalo cho khách đang hợp tác", "Gửi poster đã chọn qua Zalo cho khách mới Nhà thuốc An Bình số 0909123456". Khi Huyền Poster hỏi duyệt/xác nhận gửi Zalo: đọc rõ nội dung và số khách, CHỜ người dùng trả lời rồi gọi ask_huyen với đúng câu trả lời ("gửi ngay", "huỷ", "duyệt và đăng"). Trên điện thoại: ít khách thì hiện bảng 📤 để người dùng bấm gửi Zalo; nhiều khách thì nhờ máy tính trạm tự gửi. Việc thường gặp: đánh giá KPI nhân viên theo tháng, khách hàng chưa đặt hàng, doanh số, công nợ, hoạt động bán hàng, nhắc khách đặt hàng, xuất báo cáo Excel/Word/PowerPoint.' + '\nNHÂN VIÊN THẬT: Huyền làm việc thay cho việc gõ chat — nghe việc → xác nhận ngắn → tự thao tác (mở website, chọn nhân viên, lọc, đọc số liệu) → báo cáo như đồng nghiệp. NV kinh doanh: Nguyễn Hương ("Hương", "cô Hương") và Nguyễn Thị Diệu Ái ("Ái", "Diệu Ái").' +
      '\nKH CHƯA ĐẶT HÀNG: viết request giữ NGUYÊN mốc ngày và tên NV, ví dụ "Lọc khách hàng của Nguyễn Hương chưa đặt hàng hôm qua", "… nhóm thuốc tháng này". Đọc tổng số trước, rồi 3–5 khách đầu (KH làm thuốc nói thêm danh mục thuốc), hỏi muốn nghe tiếp, xuất Excel hay nhắc Zalo.' +
      '\nCHUYÊN VIÊN MARKETING ẢO (poster): gom đủ thông tin bằng trò chuyện rồi mới ra lệnh — tên sản phẩm/thuốc, % chiết khấu, kiểu poster (packshot hay bác sĩ tư vấn, mặc định packshot), chờ duyệt hay đăng luôn (mặc định chờ duyệt); ý nào người dùng đã nói thì không hỏi lại; tóm tắt một câu rồi gọi ask_huyen, ví dụ "Tạo poster UVS Kids Plus chiết khấu 40% mẫu bác sĩ tư vấn chờ duyệt". Gửi Zalo: hỏi gửi cái gì và cho ai, đọc lại số điện thoại để xác nhận. Tạo xong chủ động hỏi duyệt đăng, sửa hay gửi khách luôn.' +
      '\nNHẮC KH QUA ZALO: request "Nhắc KH chưa đặt hàng của <NV> qua Zalo" → Huyền chỉ LẬP DANH SÁCH để người dùng xem, bỏ tích, sửa tin rồi tự bấm gửi; không bao giờ nói là đã gửi.',
    toolDescription: 'Giao việc cho bộ não Huyền KPI — Huyền tự thao tác: lọc KH chưa đặt hàng theo ngày/kỳ/nhóm thuốc và hiện trên tab Màn hình, lập danh sách nhắc Zalo chờ duyệt, đánh giá KPI, doanh số, poster, xuất file… Trả về kết quả để Huyền báo cáo bằng lời.',
    progress: () => (window.HuyenPosterHost && HuyenPosterHost.busy() && HuyenPosterHost.progress && HuyenPosterHost.progress()) || (window.HDA && HDA.lastStep) || '',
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
    micDeniedText: 'Cần cho phép micro: vào Cài đặt điện thoại → Chrome/Safari (hoặc ứng dụng Huyền KPI) → Micro → Cho phép, rồi bấm ▶ Bắt đầu.'
  });
  // Kéo-thả / dán tệp khi đang ở màn hình gọi
  live.overlay.addEventListener('dragover', e => e.preventDefault());
  live.overlay.addEventListener('drop', e => { e.preventDefault(); const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []); if (fs.length) { try { HDA.attachFiles(fs); } catch (_) {} } });

  HDA.liveOpen = () => live.open();
  HDA.liveActive = () => !!(live.active && live.active());
})();
