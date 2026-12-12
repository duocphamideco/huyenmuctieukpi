/* ======================================================================
 * 🎙 HUYỀN LIVE trong HUYỀN KPI MOBILE (1.0.27 — 📋 Mẫu lệnh, báo cáo/kế hoạch NV, phân tích kế hoạch BGĐ; 1.0.26 · lõi 2.4.0 — giọng nữ miền Nam cố định, 1 chạm vào cuộc gọi, tự báo tiến độ) — giao diện & giọng GIỐNG HUYỀN CHATBOT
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
    role: () => (window.HDA && HDA.persona ? HDA.persona() + '\n' : '') + ['VAI TRÒ: Huyền là NHÂN VIÊN trợ lý Ban giám đốc trong ứng dụng HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG trên điện thoại — làm việc thật thay cho việc gõ chat: nghe việc → xác nhận ngắn → tự thao tác → báo cáo lại như đồng nghiệp.',
      'Việc thường gặp: khách hàng chưa đặt hàng (theo ngày hoặc cả kỳ, nhóm thuốc / không thuốc), đánh giá KPI tháng, doanh số, công nợ, hoạt động bán hàng, nhắc khách đặt hàng qua Zalo, tạo poster, gửi báo giá Zalo, xuất Excel/Word/PowerPoint.',
      'NHÂN VIÊN KINH DOANH hiện có: Nguyễn Hương (gọi "Hương", "cô Hương") và Nguyễn Thị Diệu Ái (gọi "Ái", "Diệu Ái", "chị Ái"). Nghe tên gần giống thì hiểu là một trong hai người này.',
      'CÁCH GIAO VIỆC cho ask_huyen: viết lại thành câu lệnh rõ, giữ NGUYÊN mốc ngày người dùng nói ("hôm qua", "hôm nay", "ngày 8/12") và tên NV. Ví dụ "khách của Hương hôm qua chưa ai đặt" → "Lọc khách hàng của Nguyễn Hương chưa đặt hàng hôm qua".',
      'POSTER & BÁO GIÁ (tab 🖼 Poster): câu lệnh rõ như "Tạo poster UVS Oral Gel kê toa, packshot, chờ duyệt", "Gửi báo giá UVS Kids Plus cho khách Bạch Liên qua Zalo". Thiếu chiết khấu / kiểu poster / chờ duyệt hay đăng luôn thì hỏi từng ý ngắn, tóm tắt một câu rồi mới giao việc. Gửi Zalo: đọc lại tên khách và hỏi xác nhận trước.',
      'NHẮC KH QUA ZALO: Huyền chỉ LẬP DANH SÁCH chờ duyệt, đọc tóm tắt số KH theo nhóm ưu tiên và nói rõ CHƯA gửi; người dùng bấm Duyệt & gửi trên máy. Không bao giờ nói là đã gửi Zalo khi chưa có kết quả.',
      'BÁO CÁO TUẦN / THÁNG CỦA NHÂN VIÊN (bảng Kế hoạch & Báo cáo): người dùng nói "báo cáo tuần của Hương", "báo cáo tháng 11 của Ái", "báo cáo tuần trước tất cả nhân viên"… → gọi ask_huyen với request "Báo cáo tuần|tháng <kỳ nếu có> của <tên NV hoặc tất cả nhân viên>". Huyền tự mở trang, bấm tab, đọc và tóm tắt. Kết quả trả về là lời báo cáo đã viết sẵn: ĐỌC LẠI gần như nguyên văn, tự nhiên, nhấn vào phần CẦN HOÀN THIỆN; không thêm số liệu khác.',
      'KẾ HOẠCH LÀM VIỆC của NV ("kế hoạch tuần này của Hương", "kế hoạch tháng của Ái", "kế hoạch của tất cả nhân viên") → ask_huyen request "Kế hoạch làm việc tuần|tháng … của <NV>". PHÂN TÍCH KẾ HOẠCH TUẦN CỦA BAN GIÁM ĐỐC ("phân tích kế hoạch tuần", "xem phân tích kế hoạch BGĐ") → request "Phân tích kế hoạch tuần của Ban Giám đốc, tóm tắt ý chính"; chỉ khi người dùng nói rõ "phân tích lại / phân tích mới" mới thêm chữ "phân tích lại" (tốn credit, vài phút). Kết quả là lời đã viết sẵn: đọc lại tự nhiên.',
      'Lệnh bắt đầu bằng "📋" là người dùng bấm MẪU LỆNH — xử lý như lời nói.',
      'KẾT QUẢ DANH SÁCH: đọc tổng số trước, rồi 3–5 mục đầu, hỏi "anh/chị muốn nghe tiếp, xuất Excel hay nhắc Zalo luôn ạ?".'].join('\n'),
    /* 2.6.0 — 📋 MẪU LỆNH kế bên 📎 Đính kèm: chọn tên NV ở trên, bấm mẫu để Huyền làm ngay hoặc đọc theo */
    templateNames: () => (window.HDA && HDA._staff && HDA._staff.list && HDA._staff.list.length ? HDA._staff.list : ['Nguyễn Hương', 'Nguyễn Thị Diệu Ái']),
    templates: () => [
      { group: 'Báo cáo của nhân viên', text: 'Báo cáo tuần này của {NV}', note: 'Tóm tắt ngắn, nêu nội dung cần hoàn thiện' },
      { group: 'Báo cáo của nhân viên', text: 'Báo cáo tuần trước của {NV}' },
      { group: 'Báo cáo của nhân viên', text: 'Báo cáo tuần ngày 8/12 của {NV}', note: 'Đổi ngày cho đúng — Huyền đọc tuần chứa ngày đó' },
      { group: 'Báo cáo của nhân viên', text: 'Trong báo cáo tuần này của {NV}, việc nào cần hoàn thiện gấp?' },
      { group: 'Báo cáo của nhân viên', text: 'Báo cáo tháng này của {NV}' },
      { group: 'Báo cáo của nhân viên', text: 'Báo cáo tháng trước của {NV}' },
      { group: 'Báo cáo cả nhóm', text: 'Báo cáo tuần này của tất cả nhân viên, ai chưa nộp báo cáo?' },
      { group: 'Báo cáo cả nhóm', text: 'Báo cáo tuần trước của tất cả nhân viên' },
      { group: 'Báo cáo cả nhóm', text: 'Báo cáo tháng này của tất cả nhân viên' },
      { group: 'Kế hoạch làm việc', text: 'Kế hoạch làm việc tuần này của {NV}', note: 'Mục tiêu, việc trọng tâm, điểm cần bổ sung' },
      { group: 'Kế hoạch làm việc', text: 'Kế hoạch làm việc tuần trước của {NV}' },
      { group: 'Kế hoạch làm việc', text: 'Kế hoạch tháng này của {NV}' },
      { group: 'Kế hoạch làm việc', text: 'Kế hoạch làm việc tuần này của tất cả nhân viên' },
      { group: 'Ban Giám đốc', text: 'Phân tích kế hoạch tuần của Ban Giám đốc, tóm tắt ý chính', note: 'Đọc bản đã lưu — không tốn credit' },
      { group: 'Ban Giám đốc', text: 'Phân tích kế hoạch tháng trước của Ban Giám đốc, tóm tắt ý chính' },
      { group: 'Ban Giám đốc', text: 'Phân tích lại kế hoạch tuần của Ban Giám đốc', note: 'Chạy phân tích mới trên trang (vài phút, tốn credit)' },
      { group: 'Khách hàng & KPI', text: 'Khách hàng của {NV} hôm qua chưa đặt hàng' },
      { group: 'Khách hàng & KPI', text: 'Nhắc khách hàng chưa đặt hàng của {NV} qua Zalo', note: 'Huyền chỉ lập danh sách chờ duyệt, chưa gửi' },
      { group: 'Khách hàng & KPI', text: 'Đánh giá KPI tháng này của {NV}' }
    ],
    busyText: () => (window.HDA && HDA.REPORT_WAIT) || 'Hãy chờ Huyền xem dữ liệu cẩn thận một chút nhé', // 2.5.0: dòng chữ chờ khi Huyền tra cứu, tự bấm, tổng hợp
    progress: () => (window.HuyenPosterHost && HuyenPosterHost.progressText && HuyenPosterHost.progressText()) || (window.HDA && HDA.lastStep) || '',
    toolDescription: 'Giao việc cho bộ não Huyền KPI trên điện thoại — lọc KH chưa đặt hàng, lập danh sách nhắc Zalo chờ duyệt, đánh giá KPI, doanh số, công nợ, tạo poster / gửi báo giá Zalo (tab Poster), xuất file… Trả về kết quả để Huyền báo cáo bằng lời.',
    greeting: () => (window.HDA && HDA.isDirector && HDA.isDirector()) ? 'Chào chú Triết thật ngắn, ấm áp (một câu, xưng con) rồi hỏi hôm nay chú cần con hỗ trợ việc gì.' : 'Chào người dùng thật ngắn gọn, thân thiện (một câu, xưng Huyền) rồi hỏi hôm nay cần Huyền hỗ trợ việc gì.',
    userName: () => (window.HDA && HDA.who) ? (HDA.isDirector() ? 'Chú Triết — Giám đốc IDECO' : (HDA.who().name || 'nhân viên IDECO')) : '',
    addressRule: () => (window.HDA && HDA.addressRule) ? HDA.addressRule() : '',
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

  setTimeout(() => { try { HDA.currentStaff && HDA.currentStaff().catch(() => {}); } catch (_) {} }, 3000);
  HDA.liveOpen = () => live.open();

  /* 2.7.0 — 👤 NGƯỜI DÙNG MÁY NÀY: Chú Triết (Giám đốc) hay nhân viên → Huyền xưng hô đúng (chú–con / anh chị–Huyền) */
  function mountWho() {
    const body = $('#settingsBody'); if (!body || $('#hlWho')) return;
    const c = document.createElement('div'); c.className = 'card'; c.id = 'hlWho';
    const w = (window.HDA && HDA.who) ? HDA.who() : { who: 'triet', name: '' };
    c.innerHTML = '<h3>👤 Người dùng máy này</h3><p class="muted">Huyền là trợ lý cấp cao của Giám đốc. Máy của Chú Triết: Huyền gọi "chú", xưng "con". Máy nhân viên: Huyền gọi "anh/chị", xưng "Huyền".</p>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="radio" name="hlwho" value="triet"' + (w.who === 'triet' ? ' checked' : '') + '> Chú Triết — Giám đốc</label>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="radio" name="hlwho" value="staff"' + (w.who === 'staff' ? ' checked' : '') + '> Nhân viên — tên: <input data-who="name" type="text" placeholder="VD: Hương" style="flex:1;min-width:0" value="' + String(w.name || '').replace(/"/g, '&quot;') + '"></label>' +
      '<p class="muted" data-who="msg"></p>';
    body.insertBefore(c, body.firstChild);
    const save = () => { const v = (c.querySelector('input[name="hlwho"]:checked') || {}).value || 'triet'; HDA.setWho({ who: v, name: v === 'staff' ? c.querySelector('[data-who="name"]').value.trim() : '' }); c.querySelector('[data-who="msg"]').textContent = '✅ Đã lưu — áp dụng cho câu hỏi và cuộc gọi tiếp theo.'; };
    c.querySelectorAll('input[name="hlwho"]').forEach(r => r.addEventListener('change', save));
    c.querySelector('[data-who="name"]').addEventListener('change', () => { c.querySelector('input[value="staff"]').checked = true; save(); });
  }
  mountWho(); setTimeout(mountWho, 1500);
  document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('[data-view="settings"]')) setTimeout(mountWho, 60); });
})();
