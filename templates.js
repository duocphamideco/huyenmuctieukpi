/* HUYỀN QUẢN LÝ KPI - KHÁCH HÀNG — Mẫu lệnh chọn sẵn.
 * {NV} nhân viên · {KH} khách hàng · {KY} kỳ (vd "tháng 11/2026", "từ 01/11/2026 đến 23/11/2026")
 * {TUAN} tuần · {EXCEL} câu "và xuất file Excel" khi tick. */
'use strict';
const HDA_TEMPLATES = [
{"id": "bgdReview0", "skill": "kpi", "group": "🎙 Trợ lý Ban Giám đốc · Giao dịch KH", "title": "Rà soát từng lần giao dịch", "text": "Huyền ơi, xem báo cáo giao dịch khách hàng của {NV} {KY}. Chỉ rõ chỗ còn chung chung và gợi ý cách sửa.", "need": ["NV", "KY"]},
{"id": "bgdReview1", "skill": "kpi", "group": "🎙 Trợ lý Ban Giám đốc · Giao dịch KH", "title": "Thời điểm nhân viên nhập báo cáo", "text": "Huyền ơi, {NV} đã nhập báo cáo giao dịch lúc mấy giờ {KY}? Phân biệt ngày giao dịch với giờ ghi nhận.", "need": ["NV", "KY"]},
{"id": "bgdReview2", "skill": "kpi", "group": "🎙 Trợ lý Ban Giám đốc · Giao dịch KH", "title": "Góp ý trực tiếp trong cuộc họp", "text": "Huyền ơi, trong cuộc họp này, góp ý nhẹ nhàng báo cáo giao dịch của {NV} {KY}. Nêu sản phẩm, chính sách, ý kiến khách và việc cần hỗ trợ.", "need": ["NV", "KY"]},
{"id": "bgdReview3", "skill": "kpi", "group": "🎙 Trợ lý Ban Giám đốc · Giao dịch KH", "title": "Kiểm tra buổi sáng", "text": "Huyền ơi, rà soát báo cáo giao dịch của {NV} theo giờ nhập từ 08:00 đến 12:00 {KY}.", "need": ["NV", "KY"]},
{"id": "bgdReview4", "skill": "kpi", "group": "🎙 Trợ lý Ban Giám đốc · Giao dịch KH", "title": "Tổng hợp cho Ban Giám đốc", "text": "Huyền ơi, rà soát báo cáo giao dịch của tất cả nhân viên {KY}. Nêu những điểm cần làm rõ trước khi Ban Giám đốc hỗ trợ.", "need": ["KY"]},
  /* ---------- KẾ HOẠCH & BÁO CÁO TUẦN ---------- */
  { id: 'kh1', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'Xem báo cáo kế hoạch tuần của 1 NV', need: ['NV', 'TUAN'],
    text: 'Xem báo cáo kế hoạch {TUAN} của {NV}: mục tiêu tuần, danh sách công việc theo ngày (đã hoàn thành / chuyển tiếp / chưa làm), tỉ lệ hoàn thành, nội dung báo cáo cuối tuần và nhận xét của Ban Giám đốc. Mở màn hình Kế hoạch & Báo cáo cho tôi xem.{EXCEL}' },
  { id: 'kh2', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'Tóm tắt báo cáo cuối tuần của TẤT CẢ NV + góp ý', need: ['TUAN'],
    text: 'Tóm tắt báo cáo kế hoạch cuối {TUAN} của từng nhân viên (mỗi người 3–5 dòng): mục tiêu, số việc, % hoàn thành, kết quả nổi bật, việc trễ. Sau đó góp ý từng người và đề xuất xử lý cụ thể cho Ban Giám đốc; nêu ai chưa nộp báo cáo cuối tuần.{EXCEL}' },
  { id: 'kh3', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'Kiểm tra kế hoạch tuần & KPI của 1 NV', need: ['NV', 'TUAN'],
    text: 'Kiểm tra kế hoạch {TUAN} của {NV} so với KPI tháng của bạn ấy: công việc nào bám KPI, KPI nào chưa có việc thực hiện, việc nào thiếu kết quả đo được, tỉ lệ hoàn thành. Kết luận mức độ đạt và đề xuất điều chỉnh kế hoạch tuần tới.' },
  { id: 'kh4', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'Bấm PHÂN TÍCH kế hoạch tuần BGĐ và LƯU', need: [],
    text: 'Vào Kế hoạch & Báo cáo, bấm "Ban Giám đốc · Phân tích tổng hợp kế hoạch tuần", nhập mật khẩu Ban Giám đốc, bấm "1. Nạp dữ liệu đúng kỳ" rồi "2. Huyền phân tích tổng hợp kế hoạch tuần", chờ xong và đảm bảo bản phân tích đã LƯU Firebase. Sau đó tóm tắt kết quả: điểm mạnh, điểm yếu, nhân viên cần nhắc nhở, đề xuất của Huyền.' },
  { id: 'kh5', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'Xem lại bản phân tích kế hoạch BGĐ đã lưu', need: [],
    text: 'Đọc bản "Phân tích tổng hợp kế hoạch tuần" của Ban Giám đốc đã lưu gần nhất và tóm tắt lại: nhận định chung, từng bộ phận, nhân viên cần lưu ý, việc BGĐ cần quyết định.' },
  { id: 'kh6', group: '📅 Kế hoạch & báo cáo tuần', skill: 'kpi', title: 'NV chưa lập kế hoạch / chưa báo cáo tuần', need: ['TUAN'],
    text: 'Liệt kê nhân viên CHƯA lập kế hoạch {TUAN} và nhân viên đã lập nhưng CHƯA viết báo cáo cuối tuần, kèm bộ phận.{EXCEL}' },

  /* ---------- GIAO DỊCH & LỊCH HẸN ---------- */
  { id: 'gd1', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Báo cáo giao dịch KH trong kỳ của 1 NV', need: ['NV', 'KY'],
    text: 'Tổng hợp báo cáo giao dịch khách hàng {KY} của {NV}: số KH đã khai báo, liệt kê từng KH (ngày giao dịch, trạng thái, nội dung báo cáo tóm tắt, phản hồi KH), KH đang theo dõi cần chốt, góp ý của BGĐ nếu có. Mở màn hình Báo cáo giao dịch khách hàng.{EXCEL}' },
  { id: 'gd2', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Hôm nay ai đã / chưa khai báo giao dịch', need: [],
    text: 'Hôm nay những nhân viên nào đã khai báo giao dịch khách hàng (bao nhiêu KH mỗi người) và nhân viên nào CHƯA khai báo?{EXCEL}' },
  { id: 'gd3', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Lịch hẹn KH trong kỳ của 1 NV', need: ['NV', 'KY'],
    text: 'Tổng hợp lịch hẹn khách hàng {KY} của {NV}: chia 3 nhóm Đã hoàn thành / Sắp tới / Quá hạn chưa hoàn thành; mỗi lịch ghi ngày giờ, khách hàng, nội dung. Nhắc những lịch quá hạn cần xử lý.{EXCEL}' },
  { id: 'gd4', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Lịch hẹn QUÁ HẠN toàn công ty', need: [],
    text: 'Liệt kê tất cả lịch hẹn khách hàng đã QUÁ HẠN mà chưa hoàn thành, nhóm theo nhân viên (số lượng mỗi người), sắp xếp quá hạn lâu nhất lên đầu.{EXCEL}' },
  { id: 'gd5', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Lịch sử giao dịch của 1 khách hàng', need: ['KH'],
    text: 'Xem toàn bộ lịch sử giao dịch của khách hàng {KH} (đoán đúng tên gần đúng): nhân viên phụ trách, các lần báo cáo theo thời gian, trạng thái hiện tại, lịch hẹn, góp ý BGĐ. Đề xuất bước tiếp theo để chốt đơn.' },
  { id: 'gd6', group: '🤝 Giao dịch & lịch hẹn KH', skill: 'kpi', title: 'Thống kê giao dịch trong kỳ theo NV', need: ['KY'],
    text: 'Thống kê báo cáo giao dịch {KY}: mỗi nhân viên có bao nhiêu KH đã khai báo, bao nhiêu lịch hẹn (hoàn thành / quá hạn), bao nhiêu KH theo trạng thái. Xếp hạng nhân viên tích cực nhất và cần nhắc nhở.{EXCEL}' },

  /* ---------- KHÁCH HÀNG & ĐƠN HÀNG ---------- */
  { id: 'dh1', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'Lọc KH CHƯA CÓ ĐƠN trong kỳ theo NV', need: ['NV'],
    text: 'Lọc danh sách khách hàng CHƯA có đơn hàng trong kỳ của {NV} (chưa đặt cả thuốc lẫn không thuốc): tên KH, mã, SĐT, khu vực, ghi chú. Hiện đúng danh sách đó trên bảng Module 02.{EXCEL}' },
  { id: 'dh2', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'KH chưa có đơn trong kỳ — TẤT CẢ NV', need: [],
    text: 'Thống kê khách hàng CHƯA có đơn trong kỳ theo từng nhân viên: tổng KH được giao, số KH đã đặt, số KH chưa đặt, % đã đặt; xếp hạng nhân viên có tỉ lệ thấp nhất.{EXCEL}' },
  { id: 'dh3', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'KH chưa lên đơn HÔM NAY của 1 NV', need: ['NV'],
    text: 'Khách hàng nào của {NV} chưa lên đơn hôm nay? Liệt kê và lọc trên màn hình Module 02.{EXCEL}' },
  { id: 'dh4', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'NV nào phụ trách khách hàng', need: ['KH'],
    text: 'Khách hàng {KH} do nhân viên nào phụ trách? Cho biết mã KH, SĐT, đã đặt hàng trong kỳ chưa.' },
  { id: 'dh5', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'SP + sản lượng KH lấy kỳ trước, kỳ này CHƯA lấy', need: ['KH'],
    text: 'Khách hàng {KH} kỳ trước đã lấy những sản phẩm nào, sản lượng và tiền bao nhiêu, mà kỳ này CHƯA lấy? So sánh tổng doanh thu 2 kỳ của KH này và gợi ý sản phẩm cần chào lại.{EXCEL}' },
  { id: 'dh6', group: '🛒 Khách hàng & đơn hàng', skill: 'bh', title: 'KH bỏ sản phẩm cũ của 1 NV', need: ['NV'],
    text: 'Liệt kê khách hàng của {NV} đã mua kỳ trước nhưng kỳ này bỏ sản phẩm (hoặc chưa đặt gì): tên KH, SĐT, sản phẩm bỏ, sản lượng kỳ trước.{EXCEL}' },

  /* ---------- KIỂM TRA KHAI BÁO GIAO DỊCH KH · HUYỀN PHÂN TÍCH NHANH ---------- */
  { id: 'gx1', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Khai báo giao dịch SƠ SÀI của [Tên] trong kỳ + gợi ý viết rõ', need: ['NV', 'KY'],
    text: 'Vào Báo cáo giao dịch khách hàng, kiểm tra các khai báo giao dịch {KY} của {NV}: liệt kê những khách hàng khai báo sơ sài / thiếu thông tin (ngày, nội dung đã khai, lỗi cụ thể), xếp từ sơ sài nhất; với từng KH gợi ý cách viết rõ hơn theo khung: gặp ai – trao đổi gì (SP, giá, CK) – KH phản hồi – kết quả – bước tiếp & ngày hẹn, kèm 1 câu mẫu viết lại.{EXCEL}' },
  { id: 'gx2', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Bảng chấm điểm khai báo giao dịch TẤT CẢ NV', need: ['KY'],
    text: 'Chấm điểm khai báo giao dịch khách hàng {KY} của tất cả nhân viên: mỗi NV có bao nhiêu khai báo, bao nhiêu khai báo sơ sài / cần bổ sung, điểm trung bình, lỗi hay gặp, NV cần nhắc viết rõ hơn; xuất file Excel danh sách khai báo sơ sài.' },
  { id: 'gx3', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Huyền PHÂN TÍCH NHANH cho KH [tên] rồi đọc kết quả', need: ['NV', 'KH'],
    text: 'Vào Báo cáo giao dịch khách hàng, chọn nhân viên {NV}, tự bấm "Huyền phân tích nhanh" cho khách hàng {KH}, chờ có kết quả rồi đọc lại cho tôi: tình trạng KH, điểm quyết định, việc cần làm ngay, câu nói gợi ý với KH, điều không được tự hứa.' },
  { id: 'gx4', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Phân tích nhanh KH [tên] + NGHE Huyền góp ý', need: ['NV', 'KH'],
    text: 'Vào Báo cáo giao dịch khách hàng, chọn nhân viên {NV}, tự bấm "Huyền phân tích nhanh" cho khách hàng {KH}, chờ kết quả, đọc lại nội dung cho tôi và bấm "Nghe Huyền góp ý" để tôi nghe (dùng audio đã lưu, chưa có thì báo tôi).' },
  { id: 'gx5', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Huyền PHÂN TÍCH SÂU cho KH [tên]', need: ['NV', 'KH'],
    text: 'Vào Báo cáo giao dịch khách hàng, chọn nhân viên {NV}, tự bấm phân tích SÂU (Huyền sẽ phân tích nhưng cần lâu thời gian) cho khách hàng {KH}, chờ kết quả rồi tóm tắt: nguyên nhân, phản đối của KH, kịch bản trao đổi, phương án chốt và phương án B.' },
  { id: 'gx6', group: '🗂️ Khai báo giao dịch KH · Huyền phân tích', skill: 'kpi', title: 'Tìm KH khai sơ sài nhất của [Tên] → phân tích nhanh luôn', need: ['NV', 'KY'],
    text: 'Kiểm tra khai báo giao dịch {KY} của {NV}, tìm khách hàng có khai báo sơ sài nhất, gợi ý nhân viên viết lại rõ hơn, sau đó tự bấm "Huyền phân tích nhanh" cho khách hàng đó và đọc kết quả cho tôi.' },

  /* ---------- HỎI NHANH THEO NHÂN VIÊN ---------- */
  { id: 'kd1', group: '⚡ Hỏi nhanh theo nhân viên', skill: 'bh', title: 'Bạn [Tên] đã lên đơn KH nào trong kỳ?', need: ['NV'],
    text: 'Hỏi thăm bạn {NV} đã lên đơn cho những khách hàng nào trong kỳ? Liệt kê KH, số đơn, doanh thu, ngày đặt gần nhất; và các KH bạn ấy phụ trách còn CHƯA đặt.{EXCEL}' },
  { id: 'kd2', group: '⚡ Hỏi nhanh theo nhân viên', skill: 'bh', title: 'KH chưa có đơn trong kỳ của [Tên]', need: ['NV'],
    text: 'Kiểm tra khách hàng CHƯA CÓ ĐƠN trong kỳ của {NV}: tên KH, người liên hệ, SĐT, lần đặt gần nhất; gợi ý KH cần gọi trước.{EXCEL}' },
  { id: 'kd3', group: '⚡ Hỏi nhanh theo nhân viên', skill: 'kpi', title: 'Bạn [Tên] lập kế hoạch tuần này thế nào?', need: ['NV'],
    text: 'Bạn {NV} lập kế hoạch tuần này thế nào? Mục tiêu tuần, công việc theo từng ngày, đã hoàn thành bao nhiêu, có báo cáo cuối tuần chưa, BGĐ đã nhận xét chưa; góp ý cho bạn ấy.' },
  { id: 'kd4', group: '⚡ Hỏi nhanh theo nhân viên', skill: 'kpi', title: 'Báo cáo tổng kết cuối tháng của [Tên] (để trống tên = tất cả)', need: ['NV', 'KY'],
    text: 'Báo cáo tổng kết cuối tháng {KY} của {NV}: kết quả từng đầu việc so với mục tiêu, tỉ lệ đạt, trạng thái báo cáo, nhận xét của Huyền/BGĐ, góp ý và đề xuất xử lý.{EXCEL}' },

  /* ---------- KẾ HOẠCH THÁNG · BÁO CÁO TỔNG KẾT · BGĐ (Huyền tự vào, tự bấm, xuất file) ---------- */
  { id: 'kt1', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Kiểm tra kế hoạch của 1 NV trong tháng', need: ['NV', 'KY'],
    text: 'Kiểm tra kế hoạch của nhân viên {NV} {KY}: số kế hoạch tuần đã lập, tuần nào thiếu báo cáo cuối tuần, có kế hoạch tháng chưa, tỉ lệ hoàn thành công việc, BGĐ đã đánh giá chưa, báo cáo tổng kết tháng. Nêu điểm cần nhắc và góp ý.{EXCEL}' },
  { id: 'kt2', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Bảng KIỂM TRA KẾ HOẠCH tất cả NV (xuất Excel)', need: ['KY'],
    text: 'Lập bảng kiểm tra kế hoạch của TẤT CẢ nhân viên {KY} (KH tuần đã lập, báo cáo cuối tuần, KH tháng, tỉ lệ hoàn thành, BGĐ đánh giá, báo cáo tháng, cần nhắc) và xuất file Excel.' },
  { id: 'kt3', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'BẢNG BÁO CÁO TỔNG KẾT THÁNG của NV (xuất Excel)', need: ['KY'],
    text: 'Tổng hợp BẢNG BÁO CÁO TỔNG KẾT THÁNG {KY} của từng nhân viên (tên báo cáo, trạng thái, số đầu việc, tỉ lệ đạt, tóm tắt) kèm nhận xét chung, và xuất file Excel.' },
  { id: 'kt4', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Báo cáo tổng kết tháng → file WORD', need: ['KY'],
    text: 'Tổng hợp báo cáo tổng kết tháng {KY} của các nhân viên thành file WORD: tổng quan, bảng tổng hợp từng NV, điểm mạnh, tồn tại, đề xuất hướng xử lý tháng tới.' },
  { id: 'kt5', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Báo cáo tổng kết tháng → SLIDE trình chiếu', need: ['KY'],
    text: 'Làm file SLIDE PowerPoint báo cáo tổng kết tháng {KY} để họp: slide chỉ số chính, kết quả từng nhân viên, bảng kiểm tra kế hoạch, điểm mạnh, tồn tại, kế hoạch hành động tháng tới.' },
  { id: 'kt6', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'BẢNG PHÂN TÍCH KẾ HOẠCH TỪ BGĐ → PDF', need: ['KY'],
    text: 'Lấy bảng phân tích kế hoạch từ Ban Giám đốc {KY} (bản Huyền-BGĐ đã lưu), tóm tắt các ý chính theo bộ phận/nhân viên và xuất file PDF.' },
  { id: 'kt7', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Tự BẤM phân tích kế hoạch BGĐ MỚI + xuất PDF', need: ['KY'],
    text: 'Vào Kế hoạch & Báo cáo, tự bấm Ban Giám đốc · Phân tích tổng hợp kế hoạch tuần, nạp dữ liệu đúng kỳ và cho Huyền phân tích MỚI {KY} (refresh), chờ lưu xong rồi tóm tắt kết quả và xuất file PDF.' },
  { id: 'kt8', group: '📊 Kế hoạch tháng & báo cáo tổng kết', skill: 'kpi', title: 'Báo cáo tháng của 1 NV + nhận xét BGĐ', need: ['NV', 'KY'],
    text: 'Xem báo cáo tổng kết tháng {KY} của nhân viên {NV}: kết quả từng đầu việc so với mục tiêu, nhận xét của Huyền/BGĐ, góp ý và đề xuất xử lý.{EXCEL}' },

  /* ---------- KHUYẾN MẠI ---------- */
  { id: 'km1', group: '🎁 Khuyến mại & chính sách', skill: 'bh', title: 'Chương trình khuyến mại đang chạy', need: [],
    text: 'Liệt kê các chương trình khuyến mại / chính sách sản phẩm ĐANG CHẠY hôm nay: tên chương trình, sản phẩm/nhóm áp dụng, đối tượng khách hàng, % chiết khấu, số lượng tối thiểu, thời gian bắt đầu – kết thúc; kèm các chương trình sắp chạy.{EXCEL}' },
  { id: 'km2', group: '🎁 Khuyến mại & chính sách', skill: 'bh', title: 'KM áp dụng cho 1 khách hàng', need: ['KH'],
    text: 'Khách hàng {KH} hiện được hưởng những chương trình khuyến mại / chính sách nào (theo đối tượng KH và sản phẩm KH hay lấy kỳ trước)? Gợi ý sản phẩm nên chào kèm khuyến mại.' },

  /* ---------- DOANH THU ---------- */
  { id: 'dt1', group: '💰 Doanh thu kỳ này vs kỳ trước', skill: 'bh', title: 'Doanh thu theo NV: kỳ này vs kỳ trước', need: [],
    text: 'So sánh doanh thu kỳ này với kỳ trước theo từng nhân viên: kỳ này, kỳ trước, chênh lệch, % tăng giảm, tách thuốc / không thuốc; nêu tổng công ty, nhân viên tăng mạnh nhất và giảm mạnh nhất. Mở Module 05 cho tôi xem.{EXCEL}' },
  { id: 'dt2', group: '💰 Doanh thu kỳ này vs kỳ trước', skill: 'bh', title: 'Top KH GIẢM doanh thu mạnh nhất', need: [],
    text: 'Liệt kê 20 khách hàng giảm doanh thu mạnh nhất kỳ này so với kỳ trước (kỳ trước, kỳ này, chênh lệch, %, nhân viên phụ trách), kèm KH mất đơn hoàn toàn.{EXCEL}' },
  { id: 'dt3', group: '💰 Doanh thu kỳ này vs kỳ trước', skill: 'bh', title: 'Doanh thu của 1 NV: chi tiết theo KH', need: ['NV'],
    text: 'Phân tích doanh thu kỳ này so với kỳ trước của {NV} theo từng khách hàng: KH tăng, KH giảm, KH mất đơn, KH mới; đề xuất 5 việc cần làm ngay để bù doanh thu.{EXCEL}' }
];

/** Ghép mẫu với giá trị người dùng chọn. */
function hdaFillTemplate(t, v) {
  const map = {
    NV: v.NV ? 'nhân viên ' + v.NV : 'tất cả nhân viên',
    KH: v.KH || '(khách hàng)',
    KY: v.KY || 'trong kỳ hiện tại (tháng này)',
    TUAN: v.TUAN || 'tuần này',
    EXCEL: v.EXCEL ? ' Xuất file Excel danh sách kết quả.' : '',
    SP: v.SP || '(tên sản phẩm, cách nhau dấu phẩy)',
    NHOM: v.NHOM || '(nhóm / danh mục)',
    MUC: v.MUC === '0' ? 'đầy đủ mức giá' : v.MUC === '6' ? 'mua từ 6 hộp' : 'mua từ 12 hộp trở lên',
    MSG: v.MSG ? ', tin nhắn: ' + v.MSG : ''
  };
  return String(t.text).replace(/\{(NV|KH|KY|TUAN|EXCEL|SP|NHOM|MUC|MSG)\}/g, (_, k) => map[k]);
}
