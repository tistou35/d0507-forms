/**
 * บันทึกข้อความภายใน — PDF
 *
 * อ่านตัวหนังสือจาก Firestore เอง ด้วย idToken ของผู้เรียก (ผ่าน security rules ตัวเดียวกับหน้าเว็บ)
 * ไม่รับเนื้อหาจากเบราว์เซอร์ — ไม่งั้นเจ้าหน้าที่คนไหนก็ส่งข้อความอะไรมาก็ได้
 * แล้วได้ PDF ที่มีเลขที่และลายเซ็นเหมือนหนังสือที่ออกจริง
 *
 * สองฉบับต่อหนังสือหนึ่งเรื่อง
 *   proposed  ผู้เสนอลงนามแล้ว รอผู้สั่งการ — ผู้สั่งการใช้หน้า 1 เป็นพื้นหลังตอนวางบล็อกสั่งการ
 *   final     ผู้สั่งการลงนามแล้ว — บล็อกสั่งการวางเป็นภาพลอยที่ตำแหน่งเดียวกับที่ลากไว้
 * หน้ากระดาษ A4 ขอบบน 54 pt ซ้าย 64 pt — หน้าเว็บคำนวณตำแหน่งบล็อกจากขอบชุดเดียวกัน
 * เก็บที่ <PARENT>/MEMO/<ปี พ.ศ.>/ · สร้างซ้ำได้ ของเดิมย้ายลงถังขยะ
 */
var MEMO_PAGE = { w: 595.28, h: 841.89, top: 54, bottom: 54, left: 64, right: 64 };
/* Helvetica ไม่มีใน Google Docs — ใช้ Arial ซึ่งความกว้างตัวอักษรเท่ากันทุกตัว */
var MEMO_FONT = { Helvetica: 'Arial', Arial: 'Arial', Courier: 'Courier New' };

function memoPdf_(body) {
  var id = String(body.memoId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('memoId ไม่ถูกต้อง');
  var m = fsGet_('memos/' + id, body.idToken);
  var finalSt = ['issued', 'declined', 'superseded', 'expired'];
  if (m.status !== 'proposed' && finalSt.indexOf(m.status) < 0)
    throw new Error('ยังไม่มีผู้เสนอลงนาม (สถานะ ' + m.status + ')');
  /* ออกเลขและลงวันที่ภายหลัง (dateLater) — ฉบับรอสั่งการยังไม่มีเลข · ฉบับสมบูรณ์ทำหลังออกเลขเท่านั้น
     วันที่ของหนังสือ = docDate ที่ผู้จัดทำเลือกตอนออกเลข (firestore.rules ตรวจช่วงแล้ว)
     บล็อกลายเซ็นไม่พิมพ์วันที่ทั้งสองฉบับ — จัดหน้าเหมือนกัน บล็อกสั่งการจึงไม่เลื่อน */
  var later = !!m.dateLater;
  if (later && m.status === 'signed') throw new Error('ลงนามครบแล้ว รอออกเลขและลงวันที่ — PDF ฉบับสมบูรณ์ทำหลังออกเลข');
  if (!later && (!m.number || !m.issuedAt)) throw new Error('หนังสือไม่มีเลขที่หรือวันที่ออก');
  if (later && m.status !== 'proposed' && (!m.number || !m.docDate)) throw new Error('หนังสือยังไม่ได้ออกเลขและลงวันที่');
  var stage = m.status === 'proposed' ? 'proposed' : 'final';
  var r = m.render || {}, S = m.signers || {}, P = S.proposer || {}, E = S.endorser || {};

  var tz = 'Asia/Bangkok';
  var issued = m.issuedAt ? new Date(m.issuedAt) : new Date();
  var MONS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  var dd = later && /^\d{4}-\d{2}-\d{2}$/.test(m.docDate || '') ? m.docDate : '';
  var issueLong = later ? (dd ? dd.slice(8, 10) + ' ' + MONS[+dd.slice(5, 7) - 1] + ' ' + dd.slice(0, 4) : '(dated on issue)')
                        : Utilities.formatDate(issued, tz, 'dd MMM yyyy').toUpperCase();
  var issueYmd = later ? (dd || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd')) : Utilities.formatDate(issued, tz, 'yyyy-MM-dd');
  var signedAt = Utilities.formatDate(issued, tz, 'dd MMM yyyy HH:mm').toUpperCase() + ' (UTC+7)';
  // วันมีผลก่อนวันที่ออก = ออกหนังสือยืนยันย้อนหลัง · ตัดสินที่นี่จากวันที่ลงนามจริง
  var retro = m.effectiveFrom && m.effectiveFrom < issueYmd ? (r.retro || '') : '';

  var name = (m.number ? String(m.number).replace(/[\/\\]/g, '_') : 'MEMO-' + id + ' (unnumbered)') + (stage === 'proposed' ? ' (awaiting endorsement)' : '');
  var doc = DocumentApp.create(name);
  var b = doc.getBody();
  b.setPageWidth(MEMO_PAGE.w).setPageHeight(MEMO_PAGE.h)
   .setMarginTop(MEMO_PAGE.top).setMarginBottom(MEMO_PAGE.bottom)
   .setMarginLeft(MEMO_PAGE.left).setMarginRight(MEMO_PAGE.right);
  var F = MEMO_FONT[m.font] || 'Arial';
  var first = b.getParagraphs()[0], used = false;
  var para = function (t, o) {
    o = o || {};
    var p;
    if (!used && t) { first.setText(t); p = first; used = true; }   // ใช้ย่อหน้าแรกที่ Docs ใส่มา — ไม่ให้มีบรรทัดว่างบนสุด
    else p = b.appendParagraph(t || ' ');
    p.setFontFamily(F).setFontSize(o.size || 10.5).setBold(!!o.bold).setItalic(!!o.italic)
     .setSpacingAfter(o.after == null ? 6 : o.after).setSpacingBefore(0).setIndentStart(0).setIndentFirstLine(0)
     .setLineSpacing(o.line || 1.1);
    p.setAlignment(o.center ? DocumentApp.HorizontalAlignment.CENTER : DocumentApp.HorizontalAlignment.LEFT);
    p.setForegroundColor(o.color || '#000000');
    return p;
  };
  var anchor = null;
  if (m.test) anchor = para('TEST — NOT A VALID MEMORANDUM', { bold: true, center: true, color: '#B91C1C' });
  var org = para('D-0507 FLIGHT TRAINING CO., LTD.', { bold: true, center: true, size: 13, after: 0 });
  anchor = anchor || org;
  para('Approved Training Organisation', { center: true, size: 9, after: 10, color: '#444444' });
  para('INTERNAL MEMORANDUM', { bold: true, center: true, size: 15, after: 10 });

  var who = function (x) { return [x.title, x.name].filter(function (v) { return v; }).join(' — '); };
  var rows = [['No.', m.number || '(assigned on issue)'], ['Date of issue', issueLong], ['From', who(P)], ['To', who(E)]];
  if (m.board && m.acm) rows.push(['For action', 'Accountable Manager — ' + (m.acm.name || '')]);
  if (r.cc) rows.push(['CC', r.cc]);
  rows.push(['Subject', m.subject || '']);
  rows.push(['Purpose', r.purpose || '']);
  if (r.reference) rows.push(['Reference', r.reference]);
  if (r.circ) rows.push(['Circulation', r.circ]);
  rows = rows.map(function (x) { return [x[0], String(x[1] || '—')]; });   // ช่องว่างแทรกไม่ได้
  var t = b.appendTable(rows);
  t.setBorderColor('#999999').setBorderWidth(0.75);
  for (var i = 0; i < t.getNumRows(); i++) {
    for (var j = 0; j < 2; j++) {
      var c = t.getRow(i).getCell(j);
      c.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(5).setPaddingRight(5);
      var tx = c.editAsText(); tx.setFontFamily(F).setFontSize(9.5).setItalic(false);
      if (j === 0) { tx.setBold(true); c.setBackgroundColor('#F2F2F2'); }
      else tx.setBold(rows[i][0] === 'No.' || rows[i][0] === 'Subject');   // ตัวหนาเฉพาะเลขที่และเรื่อง
    }
  }
  t.setColumnWidth(0, 92);
  para('', { after: 4 });

  if (retro) {
    var rt = b.appendTable([[retro]]);
    rt.setBorderColor('#B45309').setBorderWidth(1.5);
    var rc = rt.getRow(0).getCell(0);
    rc.setBackgroundColor('#FFF7ED').setPaddingTop(6).setPaddingBottom(6).setPaddingLeft(8).setPaddingRight(8);
    rc.editAsText().setFontFamily(F).setFontSize(9.5).setBold(false);
    para('', { after: 4 });
  }

  (m.body || []).forEach(function (p, k) { para((r.plainBody ? '' : (k + 1) + '.  ') + p, { after: 8, line: 1.15 }); });
  if (r.validity) para(r.validity, { bold: true, after: 6 });
  if (r.note) para(r.note, { italic: true, size: 9.5, after: 14 });

  // ผู้เสนอ
  para('', { after: 2 });
  if (m.proposerSig && /^data:image\/png;base64,/.test(m.proposerSig)) {
    var img = b.appendParagraph(' ').setSpacingAfter(0).appendInlineImage(pngBlob_(m.proposerSig));
    var w = img.getWidth(), h = img.getHeight(), sc = Math.min(1, 160 / w, 54 / h);
    img.setWidth(Math.round(w * sc)).setHeight(Math.round(h * sc));
  }
  para('______________________________', { after: 0 });
  para(P.name || '', { bold: true, after: 0 });
  para(P.title || '', { after: 0 });
  // วันที่อยู่ในบล็อกลายเซ็นเอง ไม่ใช่แค่ในหัวหนังสือ — เหมือนบล็อกสั่งการที่มีวันที่ของผู้สั่งการ
  if (later) {
    para('Signed electronically in the D-0507 Forms system. The number and date of issue are assigned when ' +
         'the memorandum is issued; signature times are kept in the system record.', { size: 8, color: '#555555', after: 0 });
  } else {
    para('Date: ' + issueLong, { after: 4 });
    para('Proposed and signed electronically on ' + signedAt + ' in the D-0507 Forms system. ' +
         'The date of issue is the time of this signature and cannot be altered.', { size: 8, color: '#555555', after: 0 });
  }

  // กรรมการบริษัทผู้ลงนามร่วม — เมื่อผู้สั่งการลงนามในตำแหน่ง ACM
  // ลงนามในระบบ: ภาพลายเซ็นกับวันที่จากเวลาเซิร์ฟเวอร์ · ลงนามบนกระดาษ: ช่องว่างให้เซ็นด้วยมือ
  // ช่องลายเซ็นสูงเท่ากันทุกช่องทั้งฉบับรอสั่งการและฉบับสมบูรณ์ — ไม่งั้นเนื้อหาเลื่อน
  // แล้วบล็อกสั่งการที่ ACM วางไว้บนหน้า 1 จะไม่ตรงกับที่ลากไว้
  var D = m.directors || [], DS = m.dsigs || {};
  if (D.length) {
    para('', { after: 2 });
    para(m.board ? 'APPROVED BY THE BOARD OF DIRECTORS' : 'BOARD OF DIRECTORS', { bold: true, size: 9.5, after: 4 });
    var cells = [];
    for (var di = 0; di < D.length; di += 2) cells.push([' ', di + 1 < D.length ? ' ' : ' ']);
    var dt = b.appendTable(cells);
    dt.setBorderWidth(0);
    D.forEach(function (d, k) {
      var c = dt.getRow(Math.floor(k / 2)).getCell(k % 2), sg = d.uid ? DS[d.uid] : null;
      c.setPaddingTop(2).setPaddingBottom(8).setPaddingLeft(0).setPaddingRight(10);
      var p0 = c.getChild(0).asParagraph();
      var src = sg && /^data:image\/png;base64,/.test(sg.sig || '') ? pngBlob_(sg.sig) : pngBlob_(MEMO_BLANK_PNG);
      var im = p0.appendInlineImage(src), iw = im.getWidth() || 1, ih = im.getHeight() || 1;
      var hh = 40, ww = Math.min(150, Math.round(hh * iw / ih));
      im.setHeight(hh).setWidth(sg ? ww : 150);
      var line = function (t, o) {
        o = o || {};
        var q = c.appendParagraph(t);
        q.setFontFamily(F).setFontSize(o.size || 9.5).setBold(!!o.bold).setSpacingAfter(0).setSpacingBefore(0)
         .setForegroundColor(o.color || '#000000');
        return q;
      };
      line('______________________________');
      line(d.name || '', { bold: true });
      line(d.title || 'Director');
      // ออกเลขภายหลัง — บล็อกลายเซ็นไม่พิมพ์วันที่ (ทั้งฉบับรอและฉบับสมบูรณ์ จัดหน้าเท่ากัน)
      if (!later) line('Date: ' + (sg && sg.at ? Utilities.formatDate(new Date(sg.at), tz, 'dd MMM yyyy').toUpperCase() : '____________'));
      line(sg ? (later ? 'Signed electronically in the D-0507 Forms system'
                       : 'Signed electronically on ' + Utilities.formatDate(new Date(sg.at), tz, 'dd MMM yyyy HH:mm').toUpperCase() + ' (UTC+7)')
              : d.mode === 'paper' ? 'Sign by hand on the printed copy' : 'Awaiting signature in the D-0507 Forms system',
           { size: 7.5, color: sg ? '#555555' : '#B45309' });
    });
    if (D.length % 2) dt.getRow(dt.getNumRows() - 1).getCell(1).editAsText().setText(' ');
  }

  // ACM รับทราบคำสั่งของกรรมการ — ลำดับสุดท้าย ไม่ใช่การอนุมัติ · ช่องสูงคงที่เหมือนช่องกรรมการ
  if (m.board && m.acm) {
    var K = m.acmAck || null;
    para('', { after: 2 });
    para('ACKNOWLEDGED — RECEIVED FOR ACTION', { bold: true, size: 9.5, after: 4 });
    var kim = b.appendParagraph(' ').setSpacingAfter(0)
      .appendInlineImage(pngBlob_(K && /^data:image\/png;base64,/.test(K.sig || '') ? K.sig : MEMO_BLANK_PNG));
    var kw = kim.getWidth() || 1, kh = kim.getHeight() || 1;
    kim.setHeight(40).setWidth(K ? Math.min(150, Math.round(40 * kw / kh)) : 150);
    para('______________________________', { after: 0, size: 9.5 });
    para(m.acm.name || '', { bold: true, after: 0, size: 9.5 });
    para('Accountable Manager', { after: 0, size: 9.5 });
    para('Date: ' + (K && K.at ? Utilities.formatDate(new Date(K.at), tz, 'dd MMM yyyy').toUpperCase() : '____________'), { after: 0, size: 9.5 });
    para(K ? 'Acknowledged electronically on ' + Utilities.formatDate(new Date(K.at), tz, 'dd MMM yyyy HH:mm').toUpperCase() + ' (UTC+7)'
           : 'Awaiting acknowledgement after the Board has signed', { size: 7.5, color: K ? '#555555' : '#B45309', after: 0 });
  }

  // ผู้รับทราบ/สั่งการ
  var en = m.endorsement || {};
  if (m.board) {
    // โหมดกรรมการไม่มีบล็อกสั่งการ — สถานะอยู่ในบล็อกกรรมการและบล็อกรับทราบแล้ว
  } else if (stage === 'proposed') {
    para('Awaiting endorsement by ' + who(E) + '.', { size: 8, color: '#B45309', after: 0 });
  } else if (m.endorsementImg && /^data:image\/png;base64,/.test(m.endorsementImg)) {
    // ภาพลอยเหนือข้อความ ผูกกับย่อหน้าแรกของหน้า 1 (ซึ่งเริ่มที่ขอบบนและขอบซ้ายพอดี)
    var bw = Number(en.w) || 250, bh = Number(m.endorsementH) || 120;
    var host = anchor, topOff = (Number(en.y) || 0) - MEMO_PAGE.top;
    /* หน้า 2 ขึ้นไป — ภาพลอยผูกกับย่อหน้าและอยู่หน้าเดียวกับย่อหน้านั้น
       หน้าเว็บส่งบรรทัดของหน้านั้นจาก PDF ฉบับรอสั่งการมา (ข้อความ · เส้นฐาน · ขนาด · ตัวอักษรก่อนหน้า)
       ที่นี่หาย่อหน้าที่ขึ้นต้นด้วยบรรทัดนั้น แล้ววัดระยะจากขอบบนของย่อหน้า
       ฉบับสมบูรณ์จัดหน้าเหมือนฉบับรอสั่งการ (ต่างกันแค่บรรทัด Awaiting endorsement ท้ายสุด) */
    if ((Number(en.page) || 1) > 1) {
      var hit = memoAnchor_(b, en.lines || [], Number(en.y) || 0);
      if (hit) { host = hit.el; topOff = (Number(en.y) || 0) - hit.top; }
      else host = null;
    }
    if (host) {
      var pi = host.addPositionedImage(pngBlob_(m.endorsementImg));
      // ขนาดภาพใน Docs เป็นพิกเซล (1 px = 0.75 pt) ส่วนตำแหน่งเป็นพอยต์ — แปลงให้กว้างเท่าที่ลากไว้จริง
      pi.setWidth(Math.round(bw / 0.75)).setHeight(Math.round(bh / 0.75))
        .setLeftOffset((Number(en.x) || 0) - MEMO_PAGE.left).setTopOffset(topOff)
        .setLayout(DocumentApp.PositionedLayout.ABOVE_TEXT);
    } else {
      // หาย่อหน้าบนหน้านั้นไม่เจอ — ต่อท้ายเป็นภาพในบรรทัด ไม่ทิ้งบล็อกสั่งการ และไม่ย้ายไปหน้า 1
      para('', { after: 4 });
      var ip = b.appendParagraph('').appendInlineImage(pngBlob_(m.endorsementImg));
      ip.setWidth(Math.round(bw / 0.75)).setHeight(Math.round(bh / 0.75));
    }
  } else if (m.endorsedAt) {
    // ยังไม่มีภาพบล็อก — พิมพ์เป็นข้อความต่อท้ายแทน ข้อมูลครบเท่ากัน
    var ed = Utilities.formatDate(new Date(m.endorsedAt), tz, 'dd MMM yyyy HH:mm').toUpperCase() + ' (UTC+7)';
    para('', { after: 6 });
    para(en.action || '', { bold: true, after: 2 });
    if (en.text) para(en.text, { after: 4 });
    para(who(E) + ' — signed electronically on ' + ed, { size: 8.5, after: 0 });
  }
  doc.saveAndClose();

  var file = DriveApp.getFileById(doc.getId());
  var pdf = file.getAs('application/pdf').setName(name + '.pdf');
  var folder = memoFolder_(m.year || Utilities.formatDate(issued, tz, 'yyyy') * 1 + 543, !!m.test);
  var old = folder.getFilesByName(name + '.pdf');
  while (old.hasNext()) old.next().setTrashed(true);
  var out = folder.createFile(pdf);
  file.setTrashed(true);                            // Doc ชั่วคราว — ฉบับที่เก็บคือ PDF
  var res = { id: out.getId(), url: out.getUrl(), name: out.getName(), stage: stage };
  // ตรวจด้วยการเปิดไฟล์: bytes:true คืน PDF มาด้วย · ฉบับทดสอบ discard:true แล้วทิ้งไฟล์ทันที
  if (body.bytes) res.bytes = Utilities.base64Encode(out.getBlob().getBytes());
  if (body.discard && m.test) {
    // ฉบับทดสอบ: ทิ้งทุกไฟล์ของเลขนี้ในโฟลเดอร์ TEST (รวมฉบับรอสั่งการ) — ใช้ได้กับ test เท่านั้น
    var base = m.number ? String(m.number).replace(/[\/\\]/g, '_') : '\u0000', all = folder.getFiles(), n = 0, ub = 'MEMO-' + id + ' ';
    while (all.hasNext()) { var f = all.next(), fn = f.getName(); if (fn.indexOf(base) === 0 || fn.indexOf(ub) === 0) { f.setTrashed(true); n++; } }
    res.discarded = n;
  }
  return res;
}

/* PDF ที่สร้างไว้แล้วของหนังสือหนึ่งฉบับ — ใช้เป็นพื้นหลังตอนผู้สั่งการวางบล็อก
   คืนเฉพาะไฟล์ที่ id ตรงกับที่บันทึกในเอกสาร (อ่านด้วยสิทธิ์ของผู้เรียก) ไม่ใช่ไฟล์อะไรก็ได้ */
function memoPdfBytes_(body) {
  var id = String(body.memoId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('memoId ไม่ถูกต้อง');
  var m = fsGet_('memos/' + id, body.idToken);
  var ref = m.status === 'proposed' ? m.pdfProposed : m.pdf;
  // เอกสารอัปโหลด — ต้นฉบับที่อัปโหลด (ยังไม่มีลายเซ็น) ใช้ประกอบฉบับลงนามในเบราว์เซอร์
  if (m.mode === 'upload' && body.which === 'src') ref = m.src;
  if (!ref || !ref.id) throw new Error('ยังไม่มี PDF');
  var f = DriveApp.getFileById(ref.id);
  if (f.isTrashed()) throw new Error('ไฟล์ PDF ถูกย้ายลงถังขยะแล้ว');
  return { name: f.getName(), bytes: Utilities.base64Encode(f.getBlob().getBytes()) };
}

/* ช่องลายเซ็นว่าง — PNG โปร่งใส 1×1 ขยายเป็นขนาดช่อง ให้สูงเท่ากับช่องที่มีลายเซ็น */
var MEMO_BLANK_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function pngBlob_(dataUrl) {
  return Utilities.newBlob(Utilities.base64Decode(String(dataUrl).split(',')[1]), 'image/png', 'img.png');
}

/* แชร์ PDF ฉบับสมบูรณ์ให้คนที่เกี่ยวข้อง — ผู้จัดทำ · ผู้เสนอ · ผู้สั่งการ · ผู้ดูแลระบบ (ดูอย่างเดียว)
   ไม่เปิด "ทุกคนที่มีลิงก์" เพราะเป็นหนังสือที่ลงนามแล้ว · อีเมลอ่านจาก users ด้วย token ของผู้เรียก
   อีเมลที่ไม่ใช่บัญชี Google เพิ่มไม่ได้ (Drive ปฏิเสธ) — ข้ามไปและรายงานกลับ คนกลุ่มนี้เปิด PDF ในระบบได้อยู่แล้ว */
function memoShare_(body) {
  var id = String(body.memoId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('memoId ไม่ถูกต้อง');
  var m = fsGet_('memos/' + id, body.idToken);
  if (!m.pdf || !m.pdf.id) throw new Error('ยังไม่มี PDF ฉบับสมบูรณ์');
  var file = DriveApp.getFileById(m.pdf.id);
  var S = m.signers || {}, uids = [m.createdBy, S.proposer && S.proposer.uid, S.endorser && S.endorser.uid];
  // กรรมการลงนามแทนผู้สั่งการ — แชร์ให้กรรมการที่ลงนามในระบบและ ACM ผู้รับทราบด้วย
  (m.directorUids || []).forEach(function (u) { uids.push(u); });
  if (m.acm && m.acm.uid) uids.push(m.acm.uid);
  // เอกสารอัปโหลด — ผู้ลงนามทุกคนตามลำดับ
  (m.usignerUids || []).forEach(function (u) { uids.push(u); });
  try { (fsGet_('config/admins', body.idToken).uids || []).forEach(function (u) { uids.push(u); }); } catch (e) {}
  var seen = {}, shared = [], skipped = [];
  uids.filter(function (u) { return u && !seen[u] && (seen[u] = true); }).forEach(function (u) {
    var em = '';
    try { em = fsGet_('users/' + u, body.idToken).email || ''; } catch (e) {}
    if (!em) return;
    try { file.addViewer(em); shared.push(em); } catch (e) { skipped.push(em); }
  });
  var folder = file.getParents().hasNext() ? file.getParents().next() : null, path = [];
  for (var f = folder, i = 0; f && i < 3; i++) { path.unshift(f.getName()); var ps = f.getParents(); f = ps.hasNext() ? ps.next() : null; }
  return { url: file.getUrl(), name: file.getName(), folderUrl: folder ? folder.getUrl() : '',
           folderPath: path.join(' › '), shared: shared, skipped: skipped };
}

function memoFolder_(yearBE, test) {
  var top = subFolder_('MEMO');
  var nm = test ? 'TEST' : String(yearBE);
  var it = top.getFoldersByName(nm);
  return it.hasNext() ? it.next() : top.createFolder(nm);
}

/* ── Firestore REST ด้วย idToken ของผู้เรียก ──────────────────
   กติกาการอ่านเหมือนในหน้าเว็บทุกอย่าง — สคริปต์ไม่ได้สิทธิ์เกินคนที่กด */
function fsGet_(path, idToken) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + cfg_('FIREBASE_PROJECT') +
            '/databases/(default)/documents/' + path;
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (res.getResponseCode() === 404) throw new Error('ไม่พบ ' + path);
  if (res.getResponseCode() !== 200) throw new Error('อ่าน ' + path + ' ไม่ได้ (' + res.getResponseCode() + ')');
  return fsFields_(JSON.parse(res.getContentText()).fields || {});
}
function fsFields_(f) { var o = {}; Object.keys(f).forEach(function (k) { o[k] = fsVal_(f[k]); }); return o; }
function fsVal_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return fsFields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal_);
  return null;
}


/**
 * ย่อหน้าที่ใช้ผูกบล็อกสั่งการบนหน้า 2 ขึ้นไป
 * lines  บรรทัดของหน้านั้นจาก PDF ฉบับรอสั่งการ [{ t, base, size, before }]
 *        base = เส้นฐานจากขอบบน (pt) · before = จำนวนตัวอักษร (ตัด space/เครื่องหมาย) ที่มาก่อนบรรทัดนี้ทั้งเล่ม
 * ย่อหน้าต้องขึ้นต้นด้วยข้อความของบรรทัดนั้น (บรรทัดที่ต่อจากหน้าก่อนจึงไม่ถูกเลือก) และอยู่ใกล้
 * ตำแหน่ง before ที่สุด — ข้อความซ้ำอย่าง "Date:" จึงไม่ไปจับย่อหน้าผิดตัว
 * เลือกบรรทัดสุดท้ายที่อยู่เหนือบล็อก ระยะจากย่อหน้าถึงบล็อกจึงเป็นบวก
 * ขอบบนของย่อหน้า = เส้นฐาน − 0.938 × ขนาดตัวอักษร (วัดจาก PDF จริง: 13 pt → 12.19 · 9 pt → 8.46)
 */
function memoAnchor_(b, lines, y) {
  var nm = function (t) { return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); };
  var paras = [], off = 0;
  for (var i = 0; i < b.getNumChildren(); i++) {
    var ch = b.getChild(i), ty = ch.getType(), txt = nm(ch.getText ? ch.getText() : '');
    if (ty === DocumentApp.ElementType.PARAGRAPH || ty === DocumentApp.ElementType.LIST_ITEM)
      paras.push({ el: ty === DocumentApp.ElementType.PARAGRAPH ? ch.asParagraph() : ch.asListItem(), t: txt, off: off });
    off += txt.length;
  }
  var found = [];
  (lines || []).forEach(function (l) {
    var t = nm(l.t);
    if (t.length < 3) return;
    var best = null;
    paras.forEach(function (p) {
      if (p.t.indexOf(t) !== 0) return;
      var d = Math.abs(p.off - (Number(l.before) || 0));
      if (!best || d < best.d) best = { p: p, d: d };
    });
    if (best && best.d <= Math.max(40, t.length)) {
      found.push({ el: best.p.el, top: (Number(l.base) || 0) - 0.938 * (Number(l.size) || 10) });
    }
  });
  if (!found.length) return null;
  var above = found.filter(function (f) { return f.top <= y + 1; });
  return above.length ? above[above.length - 1] : found[0];
}


/* ══════════ เอกสารอัปโหลด (mode: upload) ══════════
   PDF ที่จัดทำนอกระบบ แล้วเข้ามาให้ลงนามตามลำดับที่ผู้จัดทำกำหนด
   ลายเซ็นแต่ละคน (ภาพบล็อก ตำแหน่ง หน้า เวลาเซิร์ฟเวอร์) เก็บใน Firestore ภายใต้กติกาที่บังคับลำดับ
   ฉบับลงนาม = ต้นฉบับ + บันทึกลายเซ็นทั้งหมด ประกอบในเบราว์เซอร์ด้วย pdf-lib — ทำซ้ำได้ทุกเมื่อ
   ที่นี่เก็บไฟล์อย่างเดียว ไม่แชร์แบบทุกคนที่มีลิงก์ (ต่างจาก attach ของฟอร์ม) */

/** ผู้เรียกต้องเป็นเจ้าหน้าที่ — อ่านเอกสารที่ไม่มีอยู่จริงใน memos: เจ้าหน้าที่ได้ 404 คนอื่นได้ 403
    (id ห้ามขึ้นต้นและลงท้ายด้วย __ — Firestore สงวนไว้ ตอบ 400 ทุกคน) */
function memoStaff_(idToken) {
  try { fsGet_('memos/zz-staff-probe', idToken); } catch (e) {
    if (/^ไม่พบ/.test(String(e.message))) return true;
    throw new Error('ต้องเป็นเจ้าหน้าที่');
  }
  return true;
}

function memoSha_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function memoSubFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

/** อัปโหลดต้นฉบับ — ตรวจว่าเป็น PDF และ hash ตรงกับที่เบราว์เซอร์คำนวณ */
function memoSrcUp_(body) {
  memoStaff_(body.idToken);
  var bytes = Utilities.base64Decode(String(body.b64 || ''));
  if (!bytes.length) throw new Error('ไม่มีไฟล์');
  if (bytes.length > 12 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 12 MB');
  if (String.fromCharCode.apply(null, bytes.slice(0, 5).map(function (b) { return b & 0xff; })) !== '%PDF-')
    throw new Error('ไฟล์นี้ไม่ใช่ PDF');
  var sha = memoSha_(bytes);
  if (body.sha256 && body.sha256 !== sha) throw new Error('ไฟล์เสียระหว่างส่ง (hash ไม่ตรง) — ลองอีกครั้ง');
  var yearBE = Number(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy')) + 543;
  var folder = memoSubFolder_(memoFolder_(yearBE, !!body.test), 'Uploaded sources');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
  var name = String(body.name || 'document.pdf').replace(/[\\\/:*?"<>|]/g, '-').slice(0, 120);
  var f = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', stamp + ' ' + name));
  return { id: f.getId(), url: f.getUrl(), name: name, size: bytes.length, sha256: sha };
}

/** ฉบับลงนามครบ — เก็บที่ MEMO/<ปี> ข้างฉบับอื่น · ครั้งเดียว ถ้ามีแล้วคืนของเดิม */
function memoFinalUp_(body) {
  var id = String(body.memoId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('memoId ไม่ถูกต้อง');
  var m = fsGet_('memos/' + id, body.idToken);
  if (m.mode !== 'upload') throw new Error('ไม่ใช่เอกสารอัปโหลด');
  if (m.status !== 'issued') throw new Error('ยังลงนามไม่ครบ (สถานะ ' + m.status + ')');
  var bytes = Utilities.base64Decode(String(body.b64 || ''));
  var sha = memoSha_(bytes);
  if (body.sha256 !== sha) throw new Error('ไฟล์เสียระหว่างส่ง (hash ไม่ตรง)');
  var yearBE = m.year || (Number(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy')) + 543);
  var folder = memoFolder_(yearBE, !!m.test);
  var name = String(m.number || m.docNumber || ('UPLOAD ' + id)).replace(/[\/\\]/g, '_') + '.pdf';
  var old = folder.getFilesByName(name);
  while (old.hasNext()) {
    var o = old.next();
    if (memoSha_(o.getBlob().getBytes()) === sha) return { id: o.getId(), url: o.getUrl(), name: name, sha256: sha, reused: true };
    o.setTrashed(true);
  }
  var f = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', name));
  return { id: f.getId(), url: f.getUrl(), name: name, sha256: sha };
}
