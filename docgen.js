/* HUYỀN — XUẤT FILE SLIDE (.pptx) · WORD (.docx) · PDF từ khung chat.
 * Thư viện nạp khi cần (lần đầu ~1–2 giây): pptxgen.bundle.js · docx.iife.js · pdfmake.min.js + vfs_fonts.js (Roboto, đủ dấu tiếng Việt).
 * Đặc tả (spec) chung cho cả 3 định dạng:
 *   { format:'pptx'|'docx'|'pdf', title, subtitle, filename, landscape,
 *     sections:[{ heading, text, bullets:[…], kpis:[{label,value}], table: {columns:[…], rows:[[…]]} | "LAST" | {from:'LAST'|n, columns:[…]} , note }] } */
'use strict';
(function () {
  const RED = 'EE3A23', DARK = '1F2937', MUTED = '6B7280';
  const libBase = () => { const s = [...document.scripts].map(x => x.getAttribute('src') || '').find(x => /xlsx\.full\.min\.js/.test(x)); return s ? s.replace(/xlsx\.full\.min\.js.*$/, '') : ''; };
  const loaded = {};
  function loadScript(file) {
    if (loaded[file]) return loaded[file];
    return (loaded[file] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = libBase() + file; s.async = true;
      s.onload = () => res(); s.onerror = () => { delete loaded[file]; rej(new Error('Không tải được thư viện ' + file)); };
      document.head.appendChild(s);
    }));
  }
  const str = v => v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
  const clean = s => str(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/`/g, '');
  const safeName = (n, ext) => (String(n || 'Huyen_IDECO').normalize('NFC').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '_').slice(0, 80) || 'Huyen_IDECO').replace(/\.(pptx|docx|pdf)$/i, '') + '.' + ext;
  const fmtCell = v => { if (typeof v === 'number' && Number.isFinite(v)) return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('vi-VN') : String(Math.round(v * 100) / 100).replace('.', ','); return clean(v); };

  /** Bảng từ kết quả js gần nhất ("LAST") hoặc chỉ số kết quả. */
  async function resolveTable(t) {
    if (!t) return null;
    if (t === 'LAST' || t.from != null) {
      const idx = t === 'LAST' || t.from === 'LAST' ? null : Number(t.from);
      const r = await HDA.sbCall({ cmd: 'result', index: idx });
      let v = r && r.value; if (v && !Array.isArray(v) && typeof v === 'object') v = Object.values(v).find(Array.isArray) || [v];
      const arr = Array.isArray(v) ? v : [];
      if (!arr.length) return null;
      if (Array.isArray(arr[0])) return { columns: (t.columns || arr[0].map((_, i) => 'Cột ' + (i + 1))), rows: arr };
      const cols = (t.columns && t.columns.length ? t.columns : Object.keys(arr[0])).slice(0, 12);
      return { columns: cols, rows: arr.slice(0, t.max || 500).map(o => cols.map(c => o[c])) };
    }
    if (Array.isArray(t.rows)) {
      let rows = t.rows;
      if (rows.length && !Array.isArray(rows[0]) && typeof rows[0] === 'object') { const cols = t.columns && t.columns.length ? t.columns : Object.keys(rows[0]); return { columns: cols, rows: rows.map(o => cols.map(c => o[c])) }; }
      return { columns: t.columns || (rows[0] || []).map((_, i) => 'Cột ' + (i + 1)), rows };
    }
    return null;
  }
  async function normalize(spec) {
    const s = Object.assign({ title: 'Báo cáo Huyền · IDECO', sections: [] }, spec);
    s.format = String(s.format || 'pdf').toLowerCase().replace('ppt', 'pptx').replace('pptxx', 'pptx').replace(/^word$|^doc$/, 'docx').replace(/^slide.*|^powerpoint$/, 'pptx');
    if (!/^(pptx|docx|pdf)$/.test(s.format)) throw new Error('Định dạng chưa hỗ trợ: ' + s.format + ' (dùng pptx, docx hoặc pdf)');
    s.sections = await Promise.all((s.sections || []).map(async x => Object.assign({}, x, { table: await resolveTable(x.table) })));
    s.date = new Date().toLocaleDateString('vi-VN');
    return s;
  }
  const textLines = t => clean(t).split(/\n+/).map(x => x.trim()).filter(Boolean);

  /* ============================ SLIDE .pptx ============================ */
  async function makePptx(s) {
    await loadScript('pptxgen.bundle.js');
    const P = new window.PptxGenJS(); P.layout = 'LAYOUT_WIDE'; P.author = 'HUYỀN OPUS 5.6 · IDECO'; P.company = 'IDECO'; P.title = s.title;
    const W = 13.33, font = 'Arial';
    const head = (sl, t) => {
      sl.addShape(P.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.9, fill: { color: RED } });
      sl.addText(clean(t), { x: 0.5, y: 0.12, w: W - 1, h: 0.66, fontFace: font, fontSize: 24, bold: true, color: 'FFFFFF', valign: 'middle', fit: 'shrink' });
      sl.addText('IDECO · ' + s.date, { x: W - 3.6, y: 7.05, w: 3.2, h: 0.3, fontFace: font, fontSize: 10, color: MUTED, align: 'right' });
    };
    // trang bìa
    const c = P.addSlide();
    c.background = { color: 'FFFFFF' };
    c.addShape(P.ShapeType.rect, { x: 0, y: 0, w: W, h: 7.5, fill: { color: RED } });
    c.addShape(P.ShapeType.rect, { x: 0.6, y: 2.2, w: 0.12, h: 2.2, fill: { color: 'FFFFFF' } });
    c.addText(clean(s.title), { x: 0.95, y: 2.1, w: W - 1.8, h: 1.5, fontFace: font, fontSize: 38, bold: true, color: 'FFFFFF', fit: 'shrink' });
    c.addText(clean(s.subtitle || 'HUYỀN OPUS 5.6 · Trợ lý AI IDECO'), { x: 0.95, y: 3.6, w: W - 1.8, h: 0.8, fontFace: font, fontSize: 18, color: 'FFE4E0' });
    c.addText('IDECO · ' + s.date, { x: 0.95, y: 6.5, w: 6, h: 0.4, fontFace: font, fontSize: 12, color: 'FFFFFF' });
    for (const x of s.sections) {
      const lines = [].concat(textLines(x.text || ''), (x.bullets || []).map(clean));
      const hasTable = x.table && x.table.rows && x.table.rows.length;
      if (x.kpis && x.kpis.length) {
        const sl = P.addSlide(); head(sl, x.heading || 'Chỉ số chính');
        const k = x.kpis.slice(0, 8), n = k.length, per = Math.min(4, n), cw = (W - 1 - (per - 1) * 0.3) / per;
        k.forEach((it, i) => {
          const row = Math.floor(i / per), col = i % per, X = 0.5 + col * (cw + 0.3), Y = 1.3 + row * 2.4;
          sl.addShape(P.ShapeType.roundRect, { x: X, y: Y, w: cw, h: 2.1, fill: { color: 'FFF1EE' }, line: { color: 'F6C2B9' }, rectRadius: 0.12 });
          sl.addText(clean(it.value), { x: X, y: Y + 0.25, w: cw, h: 1.0, fontFace: font, fontSize: 30, bold: true, color: RED, align: 'center', fit: 'shrink' });
          sl.addText(clean(it.label), { x: X + 0.1, y: Y + 1.25, w: cw - 0.2, h: 0.7, fontFace: font, fontSize: 13, color: DARK, align: 'center', fit: 'shrink' });
        });
        if (lines.length) sl.addText(lines.slice(0, 3).join('   ·   '), { x: 0.5, y: 6.3, w: W - 1, h: 0.6, fontFace: font, fontSize: 13, color: MUTED });
        if (!hasTable) continue;
      } else if (lines.length) {
        // tách nhiều slide nếu dài (tối đa 8 ý / slide)
        for (let i = 0; i < lines.length; i += 8) {
          const sl = P.addSlide(); head(sl, (x.heading || s.title) + (i ? ' (tiếp)' : ''));
          sl.addText(lines.slice(i, i + 8).map(t => ({ text: t, options: { bullet: { code: '25CF' }, breakLine: true, paraSpaceAfter: 8 } })),
            { x: 0.6, y: 1.2, w: W - 1.2, h: 5.6, fontFace: font, fontSize: 18, color: DARK, valign: 'top', fit: 'shrink' });
          if (x.note) sl.addNotes(clean(x.note));
        }
      }
      if (hasTable) {
        const t = x.table, per = 11, cols = t.columns.map(clean);
        for (let i = 0; i < t.rows.length; i += per) {
          const sl = P.addSlide(); head(sl, (x.heading || 'Bảng số liệu') + (t.rows.length > per ? ' (' + (i / per + 1) + '/' + Math.ceil(t.rows.length / per) + ')' : ''));
          const rows = [cols.map(h => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: RED } } }))]
            .concat(t.rows.slice(i, i + per).map((r, j) => r.map(v => ({ text: fmtCell(v), options: { fill: { color: j % 2 ? 'FFFFFF' : 'FFF7F5' } } }))));
          sl.addTable(rows, { x: 0.4, y: 1.15, w: W - 0.8, fontFace: font, fontSize: cols.length > 7 ? 10 : cols.length > 5 ? 12 : 14, color: DARK, border: { type: 'solid', color: 'E5E7EB', pt: 0.75 }, autoPage: false, valign: 'middle' });
        }
      }
    }
    const blob = await P.write({ outputType: 'blob' });
    return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }

  /* ============================ WORD .docx ============================ */
  async function makeDocx(s) {
    await loadScript('docx.iife.js');
    const D = window.docx;
    const run = (t, o) => new D.TextRun(Object.assign({ text: clean(t), font: 'Arial', size: 23 }, o));
    const kids = [
      new D.Paragraph({ alignment: D.AlignmentType.LEFT, spacing: { after: 60 }, children: [run('IDECO · ' + s.date, { color: MUTED, size: 18 })] }),
      new D.Paragraph({ heading: D.HeadingLevel.TITLE, spacing: { after: 120 }, children: [run(s.title, { bold: true, size: 40, color: RED })] })
    ];
    if (s.subtitle) kids.push(new D.Paragraph({ spacing: { after: 240 }, children: [run(s.subtitle, { italics: true, color: MUTED, size: 22 })] }));
    const border = { style: D.BorderStyle.SINGLE, size: 4, color: 'D1D5DB' };
    for (const x of s.sections) {
      if (x.heading) kids.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, spacing: { before: 280, after: 120 }, children: [run(x.heading, { bold: true, size: 28, color: DARK })] }));
      if (x.kpis && x.kpis.length) kids.push(new D.Paragraph({ spacing: { after: 120 }, children: x.kpis.flatMap((k, i) => [run((i ? '   ·   ' : '') + clean(k.label) + ': ', { color: MUTED }), run(k.value, { bold: true, color: RED })]) }));
      textLines(x.text || '').forEach(t => kids.push(new D.Paragraph({ spacing: { after: 100 }, children: [run(t)] })));
      (x.bullets || []).forEach(t => kids.push(new D.Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [run(t)] })));
      if (x.table && x.table.rows && x.table.rows.length) {
        const cols = x.table.columns;
        const cell = (t, hdr, shade) => new D.TableCell({ children: [new D.Paragraph({ children: [run(hdr ? clean(t) : fmtCell(t), { bold: !!hdr, color: hdr ? 'FFFFFF' : DARK, size: cols.length > 6 ? 18 : 20 })] })],
          shading: hdr ? { type: D.ShadingType.CLEAR, color: 'auto', fill: RED } : shade ? { type: D.ShadingType.CLEAR, color: 'auto', fill: 'FFF7F5' } : undefined,
          margins: { top: 60, bottom: 60, left: 80, right: 80 }, borders: { top: border, bottom: border, left: border, right: border } });
        kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE },
          rows: [new D.TableRow({ tableHeader: true, children: cols.map(c => cell(c, true)) })].concat(x.table.rows.map((r, i) => new D.TableRow({ children: cols.map((_, j) => cell(r[j], false, i % 2 === 1)) }))) }));
        kids.push(new D.Paragraph({ children: [] }));
      }
      if (x.note) kids.push(new D.Paragraph({ spacing: { after: 100 }, children: [run('Ghi chú: ' + x.note, { italics: true, color: MUTED, size: 20 })] }));
    }
    kids.push(new D.Paragraph({ spacing: { before: 360 }, children: [run('Tạo bởi HUYỀN OPUS 5.6 · Trợ lý AI IDECO', { color: MUTED, size: 18, italics: true })] }));
    const wide = s.landscape || s.sections.some(x => x.table && x.table.columns.length > 6);
    const doc = new D.Document({ creator: 'HUYỀN OPUS 5.6 · IDECO', title: s.title, styles: { default: { document: { run: { font: 'Arial' } } } },
      sections: [{ properties: { page: { size: { orientation: wide ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } }, children: kids }] });
    return D.Packer.toBlob(doc);
  }

  /* ============================ PDF ============================ */
  async function makePdf(s) {
    await loadScript('pdfmake.min.js'); await loadScript('vfs_fonts.js');
    const pm = window.pdfMake;
    const content = [
      { text: 'IDECO · ' + s.date, color: '#6B7280', fontSize: 9, margin: [0, 0, 0, 4] },
      { text: clean(s.title), fontSize: 20, bold: true, color: '#' + RED, margin: [0, 0, 0, 4] },
      s.subtitle ? { text: clean(s.subtitle), italics: true, color: '#6B7280', margin: [0, 0, 0, 10] } : null,
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: (s.landscape || s.sections.some(x => x.table && x.table.columns.length > 5)) ? 770 : 523, y2: 0, lineWidth: 1.5, lineColor: '#' + RED }], margin: [0, 2, 0, 10] }
    ].filter(Boolean);
    for (const x of s.sections) {
      if (x.heading) content.push({ text: clean(x.heading), fontSize: 14, bold: true, color: '#' + DARK, margin: [0, 10, 0, 6] });
      if (x.kpis && x.kpis.length) content.push({ columns: x.kpis.slice(0, 6).map(k => ({ stack: [{ text: clean(k.value), fontSize: 16, bold: true, color: '#' + RED, alignment: 'center' }, { text: clean(k.label), fontSize: 9, color: '#6B7280', alignment: 'center' }], margin: [2, 4, 2, 8] })) });
      textLines(x.text || '').forEach(t => content.push({ text: t, margin: [0, 0, 0, 5], lineHeight: 1.25 }));
      if (x.bullets && x.bullets.length) content.push({ ul: x.bullets.map(clean), margin: [0, 0, 0, 6], lineHeight: 1.2 });
      if (x.table && x.table.rows && x.table.rows.length) {
        const cols = x.table.columns;
        content.push({ table: { headerRows: 1, widths: cols.map(() => '*'), body: [cols.map(c => ({ text: clean(c), bold: true, color: '#FFFFFF', fillColor: '#' + RED }))].concat(x.table.rows.map(r => cols.map((_, j) => ({ text: fmtCell(r[j]) })))) },
          layout: { fillColor: i => i > 0 && i % 2 === 0 ? '#FFF7F5' : null, hLineColor: () => '#E5E7EB', vLineColor: () => '#E5E7EB' }, fontSize: cols.length > 7 ? 7.5 : 9, margin: [0, 2, 0, 10] });
      }
      if (x.note) content.push({ text: 'Ghi chú: ' + clean(x.note), italics: true, color: '#6B7280', fontSize: 9, margin: [0, 0, 0, 6] });
    }
    const wide = s.landscape || s.sections.some(x => x.table && x.table.columns.length > 5);
    const dd = { pageSize: 'A4', pageOrientation: wide ? 'landscape' : 'portrait', pageMargins: [36, 36, 36, 42], content,
      defaultStyle: { font: 'Roboto', fontSize: 10.5, color: '#1F2937' },
      footer: (p, n) => ({ columns: [{ text: 'HUYỀN OPUS 5.6 · Trợ lý AI IDECO', color: '#9CA3AF', fontSize: 8 }, { text: p + '/' + n, alignment: 'right', color: '#9CA3AF', fontSize: 8 }], margin: [36, 10, 36, 0] }) };
    const doc = pm.createPdf(dd);
    const b = doc.getBlob.length ? await new Promise(res => doc.getBlob(res)) : await doc.getBlob();
    return b;
  }

  async function save(blob, fn) {
    if (HDA.saveBlob) { await HDA.saveBlob(blob, fn); return; }
    const url = URL.createObjectURL(blob);
    window.HDA_LAST_FILE = { blob, filename: fn };
    try { if (window.chrome && chrome.downloads) { await chrome.downloads.download({ url, filename: fn, saveAs: false }); return; } } catch (e) {}
    const a = document.createElement('a'); a.href = url; a.download = fn; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  HDA.makeDoc = async function (spec) {
    const s = await normalize(spec || {});
    if (!s.sections.length) throw new Error('Thiếu nội dung (sections) để xuất file');
    HDA.ui && HDA.ui.progress && HDA.ui.progress('📄 Đang dựng file ' + s.format.toUpperCase() + '…');
    const blob = s.format === 'pptx' ? await makePptx(s) : s.format === 'docx' ? await makeDocx(s) : await makePdf(s);
    const filename = safeName(s.filename || s.title, s.format);
    if (!HDA.saveBlob) window.HDA_LAST_FILE = { blob, filename };
    await save(blob, filename);
    const rows = s.sections.reduce((n, x) => n + (x.table ? x.table.rows.length : 0), 0);
    const label = s.format === 'pptx' ? 'slide PowerPoint' : s.format === 'docx' ? 'Word' : 'PDF';
    return { ok: true, filename, format: s.format, size: blob.size, sections: s.sections.length, tableRows: rows, label };
  };
  HDA.tools = HDA.tools || {};
  HDA.tools.doc = async a => { const r = await HDA.makeDoc(a); HDA.onFile && HDA.onFile({ filename: r.filename, rows: r.tableRows, label: r.label + ' · ' + r.sections + ' mục', kind: r.format }); return r; };
})();
