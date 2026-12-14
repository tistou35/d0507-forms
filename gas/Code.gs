/**
 * D-0507 Forms — ตัวส่งออกไป Google Drive และ Google Sheet
 * Apps Script Web App · deploy แบบ "Execute as: Me" + "Who has access: Anyone"
 *
 * โครงที่สร้างให้อัตโนมัติ
 *   <PARENT_FOLDER>/
 *     <ABBR>/                              ← subfolder ชื่อเดียวกับตัวย่อฟอร์ม
 *       <ABBR> — Records          (Sheet)  ← 1 แถวต่อ 1 ใบที่จบแล้ว
 *       <ABBR>_TEMPLATE           (Doc)    ← แม่แบบ PDF (อัปโหลดเอง ดู README)
 *       <tracking>.pdf                     ← ฉบับสมบูรณ์ของแต่ละใบ
 *
 * เขียนเมื่อ "จบ" เท่านั้น — จบที่ submit หรือจบทั้ง flow
 * ระหว่างรออนุมัติไม่เขียน กันเอกสารครึ่ง ๆ กลาง ๆ ปนในแฟ้ม
 */

// ── ตั้งค่า ─────────────────────────────────────────────────
// ใส่ค่าที่ Project Settings → Script Properties (อย่า hardcode ลงไฟล์นี้)
//   PARENT_FOLDER_ID   1osUg2ReIT_mqll6BbDSUR-FBAg4zSEp6
//   FIREBASE_API_KEY   apiKey ของโปรเจกต์ d0507-forms
//   FIREBASE_PROJECT   d0507-forms
function cfg_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('ยังไม่ได้ตั้ง Script Property: ' + k);
  return v;
}

// ── จุดรับ POST ─────────────────────────────────────────────
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    /* PIN ชั่วคราวของ Audit Portal — token มาจากโปรเจกต์ d0507-audit ตรวจในตัวเอง (AuditPin.gs) */
    if (body.action === 'auditTempPin') return json_({ ok: true, result: auditTempPin_(body) });
    var who = verifyToken_(body.idToken);          // ตรวจว่า token มาจากโปรเจกต์เราจริง

    /* งานดึงแผนภูมิ AIP — เจ้าหน้าที่ที่ล็อกอินแล้วเท่านั้น
       เว็บแอปนี้เปิดแบบ ANYONE_ANONYMOUS เพราะนักเรียนต้องส่งฟอร์มได้
       แต่ปุ่มนี้ลบและเขียนทับไฟล์กว่า 350 ใบใน Drive ปล่อยให้ใครก็กดได้ไม่ได้
       นักเรียนที่ล็อกอินแบบ anonymous จึงต้องกันออกด้วย ไม่ใช่แค่ "มี token" */
    if (body.action === 'aipSync' || body.action === 'aipStatus') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      if (body.action === 'aipStatus') return json_({ ok: true, result: aipStatusJson_() });
      var msg = aipBegin_();
      return json_({ ok: true, result: { note: msg, status: aipStatusJson_() } });
    }

    /* ── ไฟล์แนบ ─────────────────────────────────────────────
       บางฟอร์มไม่ได้ให้กรอกผลทีละหัวข้อ แต่แนบรายงานที่ออกจากระบบอื่นมาแทน
       (EFC แนบรายงานรายวิชาจาก TrainHub)

       ทำไมไม่เก็บใน Firestore: เอกสารหนึ่งใบจำกัด 1 MiB ไฟล์รายงานใหญ่กว่านั้น
       ทำไมไม่ผ่าน Firebase Storage: ระบบนี้เก็บเอกสารทุกอย่างไว้ที่ Drive อยู่แล้ว
       ไฟล์แนบต้องอยู่ที่เดียวกับ PDF ของใบนั้น ไม่งั้นตอนตรวจสอบต้องไล่หาสองที่ */
    if (body.action === 'attach') {
      if (who.anonymous && !body.code) throw new Error('ไม่ได้ระบุฟอร์ม');
      return json_({ ok: true, result: attach_(body, who) });
    }
    /* หลังส่งใบ — โฟลเดอร์ไฟล์แนบที่จองไว้ก่อนส่ง (_draft-<id>) เปลี่ยนชื่อเป็นเลขที่ของใบ */
    if (body.action === 'attachDir') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
      var dAbbr = String(body.code || '').replace(/[^A-Za-z0-9_-]/g, '');
      var dId = String(body.subId || '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(dId)) throw new Error('subId ไม่ถูกต้อง');
      var dF = recordDir_(dAbbr, dId, body.idToken);
      return json_({ ok: true, result: { id: dF.getId(), name: dF.getName() } });
    }

    /* ── แจ้งผลกลับระบบต้นทาง ────────────────────────────────
       ใบบางใบถูกเปิดมาจากระบบอื่นที่รอผลอยู่ (ตอนนี้: ระบบทำแผนการบิน
       ส่งผู้โดยสารมาลงนาม PWR แล้วรอรู้ว่าลงนามแล้วหรือยัง)

       ทำไมต้องผ่านที่นี่ ไม่ยิงตรงจากเบราว์เซอร์: กุญแจร่วมระหว่างสองระบบ
       ต้องไม่อยู่ในหน้าเว็บที่ host สาธารณะ ใครเปิด view-source ก็เห็น
       และถ้าใครถือกุญแจได้ ก็ปลอมสถานะ "ลงนามแล้ว" ให้ผู้โดยสารที่ไม่เคยลงนามได้

       นักเรียน/ผู้โดยสารที่ล็อกอินแบบ anonymous เรียกได้ — ผู้กรอกฟอร์มคือ
       คนกลุ่มนี้ทั้งหมด สิ่งที่กันไว้คือคนนอกที่ไม่มี token ของโปรเจกต์นี้เลย */
    if (body.action === 'extNotify') {
      return json_({ ok: true, result: extNotify_(body) });
    }

    /* สะพานกับระบบอื่นตั้งครบหรือยัง — เจ้าหน้าที่เท่านั้น
       คืนแค่ "ตั้งแล้ว/ยังไม่ตั้ง" ไม่คืนค่า URL หรือกุญแจออกไป
       มีไว้เพราะเดิมไม่มีทางรู้เลยว่าตั้งครบไหม นอกจากรอให้ผู้โดยสารกรอกจริง
       แล้วเห็นข้อความว่าแจ้งกลับไม่สำเร็จ ซึ่งสายไปแล้ว */
    if (body.action === 'extStatus') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var pr = PropertiesService.getScriptProperties();
      var out = {};
      Object.keys(EXT_SYSTEMS).forEach(function (k) {
        var t = EXT_SYSTEMS[k];
        out[k] = { url: !!pr.getProperty(t.url), key: !!pr.getProperty(t.key),
                   urlKey: t.url, keyKey: t.key };
      });
      return json_({ ok: true, result: out });
    }

    /* รายงานเช็กลิสต์ — เจ้าหน้าที่ที่ล็อกอินแล้วเท่านั้น (ดู Checklist.gs)
       เก็บเฉพาะแผ่นที่มีชื่อผู้ทำและวันที่ ไม่เก็บกระดาษเปล่ากับแบบฟอร์ม */
    /* ฟอร์มเปล่าจากแม่แบบ — เจ้าหน้าที่ที่ล็อกอินแล้วเท่านั้น (ดู BlankForm.gs)
       คืน PDF เป็น base64 ให้เครื่องที่สั่งเอาไปเก็บลงรีโป ไม่ได้เขียนลง Drive */
    /* เปิดบัญชีเจ้าหน้าที่ใหม่ — เจ้าหน้าที่ที่ล็อกอินแล้วเท่านั้น
       ทำที่นี่เพราะถ้าสร้างจากเบราว์เซอร์ ผู้ดูแลจะถูกสลับไปเป็นบัญชีใหม่ทันที */
    if (body.action === 'createStaff') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: createStaff_(body.email, body.password) });
    }

    if (body.action === 'blankForm') {
      if (!who || !who.email) throw new Error('ต้องเข้าสู่ระบบก่อน');
      return json_({ ok: true, result: blankForm_(body.abbr) });
    }

    /* ฉบับร่างของต้นฉบับระหว่างขอแก้ไข (ดู Revision.gs) — เจ้าหน้าที่เท่านั้น
       คัดลอก/ย้าย/เปลี่ยนชื่อเอกสารควบคุม นักเรียนที่ล็อกอินแบบ anonymous ต้องกันออก */
    if (body.action === 'revDraft' || body.action === 'revPromote' || body.action === 'revReject') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var fn = { revDraft: revDraft_, revPromote: revPromote_, revReject: revReject_ }[body.action];
      return json_({ ok: true, result: fn(body) });
    }

    /* สร้างแม่แบบ PDF ของใบหนึ่งจาก .docx + TokenMap (ดู ImportTemplate.gs)
       เดิมต้องเปิดตัวแก้ไข Apps Script แล้วกด Run เอง ซึ่งเครื่องที่ทำงานอัตโนมัติทำไม่ได้
       ⚠️ สร้างใหม่ทับของเดิม การวาง token ด้วยมือในแม่แบบเก่าจะหายไป */
    if (body.action === 'importTpl') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      /* ไม่ระบุ abbr = สร้างแม่แบบใหม่ทุกใบ ซึ่งลบ token ที่วางด้วยมือทิ้งทั้งชุด
         เคยเกิดจริงเพราะส่งชื่อพารามิเตอร์ผิด (formCode) — บังคับให้ขอทั้งชุดอย่างจงใจเท่านั้น */
      if (!body.abbr && body.all !== true)
        throw new Error('ต้องระบุ abbr ของใบที่จะสร้างแม่แบบ (หรือส่ง all: true ถ้าตั้งใจสร้างใหม่ทุกใบ)');
      return json_({ ok: true, result: importTemplate(String(body.abbr || '')) });
    }

    /* ดึง PDF ของใบที่ส่งออกไปแล้วกลับมาเป็น base64 — ใช้ตรวจว่าเอกสารที่ได้หน้าตาถูกต้อง
       (กฎของโครงการ: ตรวจด้วยการเปิดไฟล์ ไม่ใช่อ่าน log) เครื่องมือในรีโปถือสิทธิ์ drive.file
       จึงมองไม่เห็นไฟล์ที่สคริปต์นี้สร้าง ต้องขอผ่านทางนี้

       จำกัดไว้ที่โฟลเดอร์ของฟอร์มเท่านั้น และต้องระบุเลขที่ใบให้ตรง —
       ไม่ใช่ช่องทางดึงไฟล์อะไรก็ได้ในไดรฟ์ของเจ้าของสคริปต์ */
    if (body.action === 'formPdf') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var pf = subFolder_(String(body.abbr || '')).getFilesByName(String(body.tracking || '') + '.pdf');
      if (!pf.hasNext()) throw new Error('ไม่พบ PDF ของใบนี้');
      var pfile = pf.next();
      return json_({ ok: true, result: { name: pfile.getName(),
        bytes: Utilities.base64Encode(pfile.getBlob().getBytes()) } });
    }

    /* PDF ของบันทึกข้อความที่ออกแล้ว (ดู Memo.gs) — อ่านตัวหนังสือจาก Firestore ด้วย token
       ของผู้เรียก ไม่รับเนื้อหาจากหน้าเว็บ กันการทำ PDF "ฉบับลงนาม" ที่ไม่ตรงกับที่ออกจริง */
    /* ตั้งรหัสผ่านชั่วคราว (ดู Password.gs) — ตรวจผู้ดูแลจาก config/admins ด้วย token ของผู้เรียก */
    if (body.action === 'setTempPw') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: setTempPw_(body, who) });
    }

    /* ใบสรุปการเข้าเรียนของคาบที่ปิดแล้ว (ดู Attendance.gs) */
    if (body.action === 'attPdf') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: attPdf_(body, who) });
    }

    if (body.action === 'listAccts') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: listAccounts_(body, who) });
    }

    /* แจ้งเตือน LINE (ดู Line.gs) — ผู้ดูแลระบบเท่านั้น ตรวจใน lineAdmin_ */
    if (body.action === 'line') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: lineAdmin_(body, who) });
    }

    if (body.action === 'mergeAcct') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: mergeAccount_(body, who) });
    }

    if (body.action === 'memoPdf') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: memoPdf_(body) });
    }
    if (body.action === 'memoShare') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: memoShare_(body) });
    }
    if (body.action === 'memoSrcUp') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: memoSrcUp_(body) });
    }
    if (body.action === 'memoFinalUp') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: memoFinalUp_(body) });
    }
    if (body.action === 'memoPdfBytes') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: memoPdfBytes_(body) });
    }

    if (body.action === 'dropTest') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      if (!/TEST/i.test(String(body.tracking || ''))) throw new Error('ใช้ลบได้เฉพาะใบที่มีคำว่า TEST ในเลขที่ใบ');
      var dropped = dropTestRecord(String(body.abbr || ''), String(body.tracking || ''));
      // ใบทดสอบที่แนบไฟล์ไว้ ต้องเก็บไฟล์แนบด้วย ไม่งั้นค้างอยู่ใน Attachments ตลอดไป
      if (body.attachId) dropped.push(dropAttachment(String(body.abbr || ''), String(body.attachId)));
      return json_({ ok: true, result: dropped });
    }

    /* ข้อความในแม่แบบ — ใช้ตรวจว่า token ไปลงช่องไหนจริง เวลาผลลัพธ์ไม่ตรงที่คิด */
    if (body.action === 'tplText') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var tf = subFolder_(String(body.abbr || '')).getFilesByName(String(body.abbr || '') + '_TEMPLATE');
      if (!tf.hasNext()) throw new Error('ยังไม่มีแม่แบบของใบนี้');
      return json_({ ok: true, result: { text: DocumentApp.openById(tf.next().getId()).getBody().getText() } });
    }

    /* โครงตารางในแม่แบบ — กี่แถว กี่ช่อง ช่องไหนมีข้อความอะไร ใช้ไล่หาว่า token ไปลงช่องไหน */
    if (body.action === 'tplCells') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var cf = subFolder_(String(body.abbr || '')).getFilesByName(String(body.abbr || '') + '_TEMPLATE');
      if (!cf.hasNext()) throw new Error('ยังไม่มีแม่แบบของใบนี้');
      var cb = DocumentApp.openById(cf.next().getId()).getBody(), outT = [];
      var tbs = cb.getTables();
      for (var ti = 0; ti < tbs.length; ti++) {
        for (var rr = 0; rr < tbs[ti].getNumRows(); rr++) {
          var rw = tbs[ti].getRow(rr), cells = [];
          for (var cc = 0; cc < rw.getNumCells(); cc++) {
            var w = null; try { w = rw.getCell(cc).getWidth(); } catch (e) {}
            cells.push({ t: rw.getCell(cc).getText().slice(0, 40), w: w });
          }
          if (String(body.find || '') && rw.getText().indexOf(body.find) < 0) continue;
          outT.push({ t: ti, r: rr, cells: cells });
        }
      }
      return json_({ ok: true, result: outT.slice(0, 40) });
    }

    /* ทดลองแทนค่าลงแม่แบบแล้วดูผลทันที — ใช้ไล่หาว่า token ตัวไหนไม่ถูกแทนและเพราะอะไร */
    if (body.action === 'tplTry') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      var yf = subFolder_(String(body.abbr || '')).getFilesByName(String(body.abbr || '') + '_TEMPLATE');
      if (!yf.hasNext()) throw new Error('ยังไม่มีแม่แบบของใบนี้');
      var ycopy = yf.next().makeCopy('tplTry-tmp', subFolder_(String(body.abbr || '')));
      var ydoc = DocumentApp.openById(ycopy.getId()), yb = ydoc.getBody();
      // sigs: { key: data URL } — วางรูปลายเซ็นด้วยตัวเดียวกับตอนออกเอกสารจริง ดูตำแหน่งรูปได้โดยไม่ต้องส่งใบ
      if (body.sigs) signatures_(yb, body.sigs);
      var hit = {};
      Object.keys(body.values || {}).forEach(function (k) {
        var before = yb.getText().indexOf('{{' + k + '}}') >= 0;
        yb.replaceText('\\{\\{' + reEsc_(k) + '\\}\\}', String(body.values[k]));
        var after = yb.getText().indexOf('{{' + k + '}}') >= 0;
        hit[k] = { inTemplate: before, stillThere: after };
      });
      ydoc.saveAndClose();
      var ytxt = ydoc.getBody().getText();
      var ii = ytxt.indexOf('SECTION 5');
      /* pdf: true — คืน PDF ของแม่แบบที่เติมค่าทดลองแล้ว ไว้เปิดดูว่าแต่ละค่าลงช่องไหน
         ตรวจตำแหน่งได้โดยไม่ต้องส่งใบจริงทีละฟอร์ม (กฎ: ตรวจด้วยการเปิดไฟล์) */
      var ypdf = body.pdf ? Utilities.base64Encode(ycopy.getAs('application/pdf').getBytes()) : '';
      ycopy.setTrashed(true);
      return json_({ ok: true, result: { hit: hit, around: ytxt.slice(ii, ii + 200), pdf: ypdf } });
    }

    // ใบเสร็จค่าใช้จ่ายสำหรับ MRF ส่วนที่ 4 (gas/Receipt.gs) — ไฟล์ไม่เปิดแชร์ เปิดดูผ่าน rcptGet เท่านั้น
    if (body.action === 'rcptUpload') return json_({ ok: true, result: rcptUpload_(body, who) });
    if (body.action === 'rcptGet') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
      return json_({ ok: true, result: rcptGet_(body, who) });
    }
    if (body.action === 'rcptDel') return json_({ ok: true, result: rcptDel_(body, who) });

    // D-0507-MRF-001 — ดึงตารางเวลาเดือนที่เลือกจาก Flight Logs ของผู้เรียกเอง (gas/Mrf.gs)
    if (body.action === 'mrfPull') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
      return json_({ ok: true, result: mrfPull_(body, who) });
    }
    if (body.action === 'mrfNames') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
      return json_({ ok: true, result: mrfNames_(body, who) });
    }

    // PDF ตามแบบฟอร์มควบคุมของใบที่ส่งแล้ว — อนุมัติแล้วคืนฉบับที่ออกจริง · ยังไม่จบสร้างฉบับร่างจากแม่แบบเดียวกัน
    /* ออก PDF ฉบับจริงใหม่หลังแก้แม่แบบ (ดู reissuePdf_) — ผู้ดูแลเท่านั้น */
    if (body.action === 'reissuePdf') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบเจ้าหน้าที่ก่อน');
      return json_({ ok: true, result: reissuePdf_(body, who) });
    }
    if (body.action === 'subPdf') {
      if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
      return json_({ ok: true, result: subPdf_(body) });
    }

    if (body.action === 'checklistReport') {
      return json_({ ok: true, result: checklistReport_(body, who) });
    }

    var out = exportSubmission_(body.submission, who);
    return json_({ ok: true, result: out });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return json_({ ok: true, service: 'D-0507 Forms exporter', at: new Date().toISOString() });
}

// ── สะพานแจ้งผลกลับระบบต้นทาง ───────────────────────────────
//
// ระบบต้นทางที่รู้จัก และ Script Property ที่เก็บค่าของแต่ละราย
//   flightplan   FLIGHTPLAN_EXEC_URL   /exec ของ D0507 Flight Plan
//                FLIGHTPLAN_KEY        กุญแจร่วม ต้องตรงกับ PWR_SHARED_KEY ฝั่งโน้น
//   trainhub     TRAINHUB_EFC_URL      https://www.361vision.org/api/ext/efc
//                TRAINHUB_KEY          กุญแจร่วม ต้องตรงกับ EFC_BRIDGE_KEY ฝั่งโน้น
//
// เพิ่มระบบใหม่ = เพิ่มบรรทัดข้างล่าง + ตั้ง Script Property สองตัว ไม่ต้องแตะฟอร์ม
//
// รายชื่อเป็น allowlist ตายตัว ไม่ใช่ URL ที่ส่งมาจากหน้าเว็บ — ไม่งั้นใครก็
// สั่งให้สคริปต์นี้ยิง POST ไปที่ไหนก็ได้ในนามของบัญชีที่ deploy มันไว้
var EXT_SYSTEMS = {
  flightplan: { url: 'FLIGHTPLAN_EXEC_URL', key: 'FLIGHTPLAN_KEY', api: 'paxpwr' },
  // TrainHub ส่งหัวหน้าครูฝึกมาลงนาม EFC พร้อมผลรายวิชาที่เติมมาให้แล้ว
  // แล้วรอรู้ว่าใบถูกยื่นจริงหรือยัง — เป็น Next.js route ไม่ใช่ Apps Script
  // แต่พูดภาษาเดียวกัน (query string เดิม) เพราะสะพานควรมีสำเนียงเดียว
  trainhub: { url: 'TRAINHUB_EFC_URL', key: 'TRAINHUB_KEY', api: '' },
};

/** สถานะที่ยอมให้ส่งออกไปได้ — กันคำที่ปลายทางไม่รู้จักไม่ให้ออกจากที่นี่ */
var EXT_STATUSES = { submitted: true, approved: true, rejected: true };

function extNotify_(body) {
  var sys = String(body.sys || '');
  var target = EXT_SYSTEMS[sys];
  if (!target) throw new Error('ไม่รู้จักระบบต้นทาง: ' + sys);

  var status = String(body.status || '');
  if (!EXT_STATUSES[status]) throw new Error('สถานะไม่ถูกต้อง: ' + status);

  var ref = String(body.ref || '');
  if (!ref || ref.length > 120) throw new Error('ref ไม่ถูกต้อง');

  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty(target.url);
  var key = props.getProperty(target.key);
  if (!url || !key) throw new Error('ยังไม่ได้ตั้ง Script Property: ' + target.url + ' / ' + target.key);

  // ปลายทางที่เป็น Apps Script ต้องมี api= เพื่อเลือก endpoint · ปลายทางที่เป็น
  // REST route มี path ของตัวเองอยู่แล้ว ส่ง api= เปล่าไปจะกลายเป็นพารามิเตอร์ขยะ
  var q = [];
  if (target.api) q.push('api=' + encodeURIComponent(target.api));
  q = q.concat([
    'op=status',
    'ref=' + encodeURIComponent(ref),
    'status=' + encodeURIComponent(status),
    'tracking=' + encodeURIComponent(String(body.tracking || '')),
    'form=' + encodeURIComponent(String(body.formCode || '')),
    'key=' + encodeURIComponent(key),
  ]).join('&');

  // followRedirects: Apps Script web app ตอบ 302 ไป googleusercontent เสมอ
  // muteHttpExceptions: ปลายทางล่มต้องได้ข้อความจริง ไม่ใช่ exception เปล่า
  var res = UrlFetchApp.fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + q, {
    method: 'get', followRedirects: true, muteHttpExceptions: true,
  });
  var text = res.getContentText();
  if (res.getResponseCode() !== 200) {
    throw new Error('ระบบต้นทางตอบ ' + res.getResponseCode() + ': ' + text.slice(0, 200));
  }
  var out;
  try { out = JSON.parse(text); } catch (e) { throw new Error('ระบบต้นทางตอบไม่ใช่ JSON: ' + text.slice(0, 200)); }
  if (!out.ok) throw new Error('ระบบต้นทางปฏิเสธ: ' + (out.error || ''));
  return { system: sys, status: status, remote: out };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * ตรวจ Firebase ID token ผ่าน Identity Toolkit
 * ได้ทั้งการยืนยันว่า token ยังไม่หมดอายุ และว่าเป็นของโปรเจกต์นี้จริง
 * (นักเรียนที่ล็อกอินแบบ anonymous ก็มี token จึงใช้กติกาเดียวกัน)
 */
function verifyToken_(idToken) {
  if (!idToken) throw new Error('ไม่มี idToken');
  var res = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + cfg_('FIREBASE_API_KEY'),
    { method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('idToken ไม่ผ่านการตรวจสอบ');
  var u = (JSON.parse(res.getContentText()).users || [])[0];
  if (!u) throw new Error('ไม่พบผู้ใช้ของ idToken นี้');
  return {
    uid: u.localId,
    email: u.email || '',
    anonymous: !u.email,
  };
}

// ── ตัวช่วยเรื่องโฟลเดอร์ / ชีต ─────────────────────────────
function subFolder_(abbr) {
  var parent = DriveApp.getFolderById(cfg_('PARENT_FOLDER_ID'));
  var it = parent.getFoldersByName(abbr);
  return it.hasNext() ? it.next() : parent.createFolder(abbr);
}

/** เปิดหรือสร้างชีตชื่อ name ในโฟลเดอร์ พร้อมหัวคอลัมน์ */
function recordSheet_(folder, name, headers) {
  var it = folder.getFilesByName(name), ss;
  if (it.hasNext()) {
    ss = SpreadsheetApp.open(it.next());
  } else {
    ss = SpreadsheetApp.create(name);
    // SpreadsheetApp.create วางไฟล์ไว้ที่ My Drive — ย้ายเข้า subfolder
    var f = DriveApp.getFileById(ss.getId());
    folder.addFile(f);
    DriveApp.getRootFolder().removeFile(f);
  }
  var sh = ss.getSheets()[0];
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold')
      .setBackground('#0D1B2A').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return { ss: ss, sh: sh };
}

/** ถ้ามีหัวคอลัมน์ใหม่ที่ชีตยังไม่มี ให้ต่อท้าย ไม่เขียนทับของเดิม */
function alignHeaders_(sh, headers) {
  var cur = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0]
    .filter(function (x) { return x !== ''; });
  var add = headers.filter(function (h) { return cur.indexOf(h) < 0; });
  if (add.length) {
    sh.getRange(1, cur.length + 1, 1, add.length).setValues([add])
      .setFontWeight('bold').setBackground('#0D1B2A').setFontColor('#ffffff');
    cur = cur.concat(add);
  }
  return cur;
}

// ── ส่งออกหนึ่งใบ ───────────────────────────────────────────
function exportSubmission_(s, who) {
  if (!s || !s.formCode) throw new Error('payload ไม่มี formCode');
  if (!s.tracking) throw new Error('payload ไม่มี tracking');
  if (s.status !== 'complete') throw new Error('ใบนี้ยังไม่จบ — ส่งออกเมื่อจบเท่านั้น');

  var abbr = String(s.formCode).replace(/[^A-Za-z0-9\-]/g, '');
  var folder = subFolder_(abbr);

  // ── 1. แถวในชีต ──
  var flat = flatten_(s.data || {});

  /* ค่าที่คำนวณได้ต้องลงชีตด้วย ไม่ใช่ลงแต่ใน PDF
     FRAE เป็นใบประเมินความเสี่ยง คะแนนรวมคือสาระของทั้งใบ แต่ชีตเดิมเก็บแค่
     คำตอบดิบกับผลตัดสิน GO/NO-GO — คนตรวจย้อนหลังจึงตอบไม่ได้ว่าคะแนนเท่าไร
     ถ้าไม่เปิด PDF ทีละใบ
     ชื่อคอลัมน์เอาจาก computedLabels ที่หน้าเว็บส่งมา ('TOTAL RISK SCORE')
     ไม่มีชื่อก็ใช้คีย์ไปก่อน ดีกว่าไม่มีคอลัมน์เลย */
  var comp = s.computed || {}, cLab = s.computedLabels || {};
  var cKeys = Object.keys(comp).map(function (k) { return cLab[k] || k; });

  var base = ['เลขที่', 'วันที่บันทึก', 'Doc code', 'Issue/Rev', 'defRev',
              'ผู้ส่ง', 'อีเมลผู้ส่ง', 'สถานะ', 'ผู้ลงนาม', 'PDF'];
  var extra = cKeys.concat(Object.keys(flat).filter(function (k) {
    return cKeys.indexOf(k) < 0;          // คีย์ซ้ำกับชื่อผลคำนวณ อย่าให้มีสองคอลัมน์
  }));
  var r = recordSheet_(folder, abbr + ' — Records', base.concat(extra));
  var headers = alignHeaders_(r.sh, base.concat(extra));

  // ── 2. PDF ──
  // noPdf — ใบที่ลงแค่แถวในชีต (ARF ลงชื่อเข้าเรียนรายคน · เอกสารของคาบคือใบสรุปตอนปิดคาบ)
  var pdf = s.noPdf ? null : makePdf_(folder, abbr, s);

  var byKey = {
    'เลขที่': s.tracking,
    'วันที่บันทึก': new Date(),
    'Doc code': s.doc || '',
    'Issue/Rev': (s.issue || '') + '/' + (s.rev || ''),
    'defRev': s.defRev || '',
    'ผู้ส่ง': s.submitterName || '',
    'อีเมลผู้ส่ง': s.submitterEmail || '',
    'สถานะ': s.status,
    'ผู้ลงนาม': (s.signedBy || []).join(', '),
    'PDF': pdf ? pdf.getUrl() : '',
  };
  Object.keys(flat).forEach(function (k) { byKey[k] = flat[k]; });
  Object.keys(comp).forEach(function (k) { byKey[cLab[k] || k] = comp[k]; });

  // กันบันทึกซ้ำถ้ายิงมาสองครั้ง
  var trkCol = headers.indexOf('เลขที่') + 1;
  if (trkCol > 0 && r.sh.getLastRow() > 1) {
    var col = r.sh.getRange(2, trkCol, r.sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < col.length; i++) {
      if (String(col[i][0]) === String(s.tracking)) {
        return { duplicate: true, tracking: s.tracking,
                 sheet: r.ss.getUrl(), pdf: pdf ? pdf.getUrl() : '', folder: folder.getUrl() };
      }
    }
  }

  r.sh.appendRow(headers.map(function (h) { return byKey[h] === undefined ? '' : byKey[h]; }));

  return { tracking: s.tracking, sheet: r.ss.getUrl(),
           pdf: pdf ? pdf.getUrl() : '', folder: folder.getUrl(),
           verifiedUid: who.uid, verifiedEmail: who.email };
}

/**
 * YYYY-MM-DD -> DD MMM YYYY ตามรูปแบบวันที่ของเอกสารควบคุม (OMA style guide)
 * ค่าที่เว็บเก็บเป็น ISO เพราะ <input type="date"> ให้มาแบบนั้น
 */
var MON_ = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function docDate_(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  return m ? m[3] + ' ' + MON_[Number(m[2]) - 1] + ' ' + m[1] : v;
}

/** รับ ISO datetime ด้วย (เวลาที่ส่ง) — คืนรูปแบบวันที่ของเอกสารควบคุม */
function docStamp_(v) {
  var d = v ? new Date(v) : new Date();
  if (isNaN(d.getTime())) return String(v || '');
  return ('0' + d.getDate()).slice(-2) + ' ' + MON_[d.getMonth()] + ' ' + d.getFullYear();
}

/** แผ่คำตอบให้เป็นคอลัมน์เดียว — checklist และ array กลายเป็นข้อความอ่านได้ */
function flatten_(data) {
  var out = {};
  Object.keys(data).forEach(function (k) {
    var v = data[k];
    if (v === null || v === undefined) { out[k] = ''; return; }

    /* ตารางแถวซ้ำ — แตกเป็น <key>_<แถว>_<คอลัมน์> เริ่มนับที่ 1 ให้ตรงเลขแถวบนกระดาษ
       ถ้าปล่อยเป็นก้อนเดียว DRC จะได้เอกสารทั้งแปดบรรทัดยัดในช่องเดียว */
    /* เอกสารแนบหลายรายการ (attachments) — ในเอกสารพิมพ์เป็นรายการ ชื่อ — ลิงก์ ไม่ใช่จำนวนแถว */
    if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && v[0].kind && (v[0].url || v[0].id)) {
      out[k] = v.map(function (it, i) {
        return (it.no || i + 1) + '. ' + (it.name || it.url || '') + (it.url ? ' — ' + it.url : '');   // เลขเดียวกับที่อ้างในข้อความ
      }).join('\n');
      return;
    }
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
      v.forEach(function (row, i) {
        Object.keys(row || {}).forEach(function (c) {
          var cv = row[c];
          out[k + '_' + (i + 1) + '_' + c] = typeof cv === 'string' ? docDate_(cv) : (cv == null ? '' : cv);
        });
        /* ชื่อวิชาพร้อมผล — กระดาษมีคอลัมน์เดียวสำหรับ "Subject / Course Content"
           จึงต้องรวมชื่อกับผลไว้ในช่องเดียว ให้อ่านได้ว่าผ่านด้วยอะไร

           มีผลสอบท้ายวิชา      → "ชื่อวิชา [(90): pass]"
           ไม่มีผลสอบท้ายวิชา
           แต่สอบท้ายคอร์สผ่าน  → "ชื่อวิชา [Completed]"
           นอกนั้น              → ชื่อวิชาเปล่า ๆ ไม่เติมอะไรที่ไม่มีหลักฐานรองรับ */
        out[k + '_' + (i + 1) + '_shown'] = rowShown_(row, data);
        out[k + '_' + (i + 1) + '_mark'] = rowMark_(row, data);
      });
      out[k] = v.length;                       // ไว้ใช้เป็นจำนวนแถวที่กรอกจริง
      return;
    }
    if (Array.isArray(v)) { out[k] = v.join(', '); return; }

    /* ไฟล์แนบ — ในเอกสารต้องเห็น "ชื่อไฟล์" ไม่ใช่ id หรือขนาด
       ถ้าปล่อยให้ตกไปเข้าเงื่อนไข checklist ข้างล่าง จะได้ข้อความแบบ
       id=1AbC · name=report.pdf · size=204800 พิมพ์ลงเอกสารควบคุม */
    if (v && typeof v === 'object' && v.id && v.name) {
      out[k] = v.name;
      out[k + '_url'] = v.url || '';
      out[k + '_id'] = v.id;
      return;
    }

    /* checklist — แตกเป็น <key>_<ข้อ> เพื่อให้แม่แบบอ้างทีละข้อได้
       ส่วนช่องติ๊กของแต่ละข้อสร้างใน ticks_ */
    if (typeof v === 'object') {
      Object.keys(v).forEach(function (i) { out[k + '_' + i] = v[i]; });
      out[k] = Object.keys(v).map(function (i) { return i + '=' + v[i]; }).join(' · ');
      return;
    }
    if (typeof v === 'string' && v.indexOf('data:image') === 0) { out[k] = '(ลายเซ็น)'; return; }
    out[k] = typeof v === 'string' ? docDate_(v) : v;
  });
  return out;
}

// ── PDF ─────────────────────────────────────────────────────
/**
 * ถ้ามีแม่แบบ <ABBR>_TEMPLATE (Google Doc) ใน subfolder จะใช้แม่แบบนั้น
 * แทนค่า {{key}} ด้วยคำตอบ แล้ว export เป็น PDF — ได้หน้าตาตรงฟอร์มต้นฉบับ
 * ถ้ายังไม่มีแม่แบบ จะสร้าง PDF สำรองจาก HTML เพื่อให้ระบบเดินต่อได้
 */
function makePdf_(folder, abbr, s) {
  var name = s.tracking + '.pdf';
  var old = folder.getFilesByName(name);
  if (old.hasNext()) return old.next();          // มีแล้ว ไม่สร้างซ้ำ
  return folder.createFile(makePdfBlob_(folder, abbr, s, ''));
}

/**
 * PDF ของใบที่ส่งแล้ว สำหรับเปิดดู/พิมพ์จากหน้าดูใบ
 * อ่านใบจาก Firestore ด้วย idToken ของผู้เรียก — เปิดได้เฉพาะใบที่คนนั้นอ่านได้อยู่แล้ว (rules ตัวเดียวกับหน้าเว็บ)
 * อนุมัติแล้ว: คืน <เลขที่>.pdf ที่ออกจริงในแฟ้มของฟอร์ม (ไม่สร้างใหม่ ไม่แก้ฉบับที่ออกแล้ว)
 * ยังไม่จบ/ไม่อนุมัติ: สร้างจากแม่แบบเดียวกันพร้อมแถบ DRAFT บนสุด ไม่เก็บไฟล์ — ไม่ใช่เอกสารควบคุม
 */
function subPdf_(body) {
  var id = String(body.subId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('subId ไม่ถูกต้อง');
  var s = fsGet_('submissions/' + id, body.idToken);
  if (!s.formCode || !s.tracking) throw new Error('ใบนี้ไม่มีรหัสฟอร์มหรือเลขที่');
  var abbr = String(s.formCode).replace(/[^A-Za-z0-9\-]/g, '');
  var folder = subFolder_(abbr);
  if (s.status === 'complete') {
    var f = folder.getFilesByName(s.tracking + '.pdf');
    if (f.hasNext()) {
      var x = f.next();
      return { final: true, name: x.getName(), url: x.getUrl(), bytes: Utilities.base64Encode(x.getBlob().getBytes()) };
    }
  }
  var note = s.status === 'complete' ? 'COPY GENERATED ON REQUEST — the issued PDF was not found in the form folder'
    : s.status === 'rejected' ? 'NOT APPROVED — not a controlled record'
    : s.closurePending ? 'APPROVED — CLOSURE PENDING' + (s.step ? ' (awaiting step ' + s.step + (s.assignTo ? ' · ' + s.assignTo : '') + ')' : '') + ' — the final record issues after closure is verified'
    : 'DRAFT — NOT YET APPROVED' + (s.step ? ' (awaiting step ' + s.step + (s.assignTo ? ' · ' + s.assignTo : '') + ')' : '') + ' — not a controlled record';
  var blob = makePdfBlob_(folder, abbr, s, note);
  return { final: false, name: s.tracking + ' (draft).pdf', bytes: Utilities.base64Encode(blob.getBytes()) };
}

/**
 * ออก PDF ฉบับจริงของใบที่อนุมัติแล้วใหม่ — ใช้เมื่อแก้แม่แบบ (layout) หลังออกเอกสารไปแล้ว
 * ผู้ดูแลระบบเท่านั้น · ต้องระบุเหตุผล · อ่านใบจาก Firestore ด้วย token ของผู้เรียก ไม่รับเนื้อหาจากหน้าเว็บ
 * ฉบับเดิมไม่ลบ — เปลี่ยนชื่อเป็น "<เลขที่> (superseded <วันเวลา>).pdf" และจดเหตุผลไว้ในคำอธิบายไฟล์
 * วันที่ประทับในเอกสารเป็นเวลาที่อนุมัติ (closedAt) ไม่ใช่วันนี้ · แถวในชีตชี้ไปไฟล์ใหม่
 */
function reissuePdf_(body, who) {
  var admins = {};
  try { admins = fsGet_('config/admins', body.idToken); } catch (e) { throw new Error('ตรวจสิทธิ์ผู้ดูแลไม่ได้: ' + e.message); }
  if ((admins.uids || []).indexOf(who.uid) < 0) throw new Error('ต้องเป็นผู้ดูแลระบบ');
  var reason = String(body.reason || '').trim();
  if (reason.length < 5 || reason.length > 300) throw new Error('ต้องระบุเหตุผล 5–300 ตัวอักษร');
  var id = String(body.subId || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('subId ไม่ถูกต้อง');
  var s = fsGet_('submissions/' + id, body.idToken);
  if (s.status !== 'complete') throw new Error('ออกใหม่ได้เฉพาะใบที่อนุมัติแล้ว');
  if (!s.formCode || !s.tracking) throw new Error('ใบนี้ไม่มีรหัสฟอร์มหรือเลขที่');
  var abbr = String(s.formCode).replace(/[^A-Za-z0-9\-]/g, '');
  var folder = subFolder_(abbr), name = s.tracking + '.pdf';
  var olds = folder.getFilesByName(name), oldList = [];
  while (olds.hasNext()) oldList.push(olds.next());
  if (!oldList.length) throw new Error('ยังไม่มี ' + name + ' — ใช้การส่งออกปกติ ไม่ใช่การออกใหม่');
  if (s.closedAt) s.submittedAt = s.closedAt;
  var blob = makePdfBlob_(folder, abbr, s, '');          // สร้างก่อน ถ้าล้มฉบับเดิมยังอยู่ชื่อเดิม
  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HHmm');
  var renamed = oldList.map(function (f, i) {
    var nm = s.tracking + ' (superseded ' + stamp + (oldList.length > 1 ? ' #' + (i + 1) : '') + ').pdf';
    f.setName(nm);
    f.setDescription('Superseded ' + stamp + ' by ' + (who.email || who.uid) + ' — ' + reason);
    return nm;
  });
  var pdf = folder.createFile(blob.setName(name));
  pdf.setDescription('Reissued ' + stamp + ' by ' + (who.email || who.uid) + ' — ' + reason);
  var row = false, sh = folder.getFilesByName(abbr + ' — Records');
  if (sh.hasNext()) {
    var sheet = SpreadsheetApp.open(sh.next()).getSheets()[0];
    var head = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    var tc = head.indexOf('เลขที่') + 1, pc = head.indexOf('PDF') + 1;
    if (tc > 0 && pc > 0 && sheet.getLastRow() > 1) {
      var col = sheet.getRange(2, tc, sheet.getLastRow() - 1, 1).getValues();
      for (var r = 0; r < col.length; r++) if (String(col[r][0]) === String(s.tracking)) {
        sheet.getRange(r + 2, pc).setValue(pdf.getUrl()); row = r + 2;
      }
    }
  }
  return { tracking: s.tracking, pdf: pdf.getUrl(), superseded: renamed, sheetRow: row };
}

function makePdfBlob_(folder, abbr, s, draftNote) {
  var name = s.tracking + '.pdf';
  var tpl = folder.getFilesByName(abbr + '_TEMPLATE');
  var blob;
  if (tpl.hasNext()) {
    var copy = tpl.next().makeCopy(s.tracking + (draftNote ? ' (draft view)' : ' (working)'), folder);
    var doc = DocumentApp.openById(copy.getId());
    var b = doc.getBody();
    if (draftNote) {
      var dp = b.insertParagraph(0, draftNote);
      dp.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setBold(true).setFontSize(10)
        .setForegroundColor('#B91C1C').setSpacingAfter(4);
    }
    var data = s.data || {};
    var flat = flatten_(data);
    // ค่าคำนวณทุกตัว ไม่ใช่แค่ score — SDF ใช้ t7 / t28 / t365 ในแม่แบบ
    // ถ้าดึงเฉพาะ score ช่องสรุปชั่วโมงในเอกสารจะว่างโดยไม่มีอะไรฟ้อง
    // ติ๊กจากค่าคำนวณด้วย — HIF ติ๊กระดับความเสี่ยง High/Medium/Low ที่มาจากตาราง
    // ไม่ใช่ช่องที่ผู้กรอกเลือกเอง ถ้าไม่รวมตรงนี้ ช่องติ๊กในเอกสารจะว่างเสมอ
    var all = Object.assign({}, flat, ticks_(Object.assign({}, data, s.computed || {})),
                            s.computed || {}, {
      tracking: s.tracking, doc: s.doc || '', issue: s.issue || '', rev: s.rev || '',
      defRev: s.defRev || '', submitter: s.submitterName || '',
      submittedAt: docStamp_(s.submittedAt),
      score: (s.computed && s.computed.score) || 0,
      delegatedFrom: s.delegatedFrom || '',
    });
    // MOC — ช่อง MoC Reference Number ว่างเมื่อผู้จัดทำไม่ได้ตั้งเลขเอง ใช้เลขที่ของระบบแทน (เลขเดียวกับที่ทะเบียนใช้อ้าง)
    if (abbr === 'MOC' && !String(all.mocRef || '').trim()) all.mocRef = s.tracking;
    // ลายเซ็นต้องทำก่อนล้าง token ที่เหลือ มิฉะนั้น {{sig_…}} จะถูกลบไปก่อน
    signatures_(b, data);

    // หัวและท้ายกระดาษเป็นคนละส่วนกับเนื้อ — replaceText บน body ไม่แตะให้
    // ถ้าลืม จะเห็น {{submittedAt}} ค้างอยู่ท้ายทุกหน้าของเอกสารจริง
    var parts = [b];
    try { var hd = doc.getHeader(); if (hd) parts.push(hd); } catch (e) {}
    try { var ft = doc.getFooter(); if (ft) parts.push(ft); } catch (e) {}

    /* ขยายตารางตามจำนวนข้อมูลก่อนแทนค่า — ตารางใน Word ขยายเองไม่ได้
       แต่ Apps Script แทรกแถวตอนสร้างเอกสารได้ แม่แบบจึงมีแถวตัวอย่างแค่แถวเดียว */
    expandRows_(b, data);

    parts.forEach(function (part) {
      Object.keys(all).forEach(function (k) {
        part.replaceText('\\{\\{' + reEsc_(k) + '\\}\\}', String(all[k]));
      });
      // ช่องติ๊กที่ผู้กรอกไม่ได้แตะเลยจะไม่มีใน data — ต้องเป็น ☐ ไม่ใช่ช่องว่าง
      part.replaceText('\\{\\{k_[a-zA-Z0-9_\\-]+\\}\\}', '☐');
      part.replaceText('\\{\\{[a-zA-Z0-9_]+\\}\\}', '');   // token อื่นที่เหลือให้ว่างไว้
    });
    overflowNote_(b, data);
    dropEmptyRows_(b);
    dropEmptyComments_(b);
    doc.saveAndClose();
    blob = copy.getAs('application/pdf').setName(name);
    copy.setTrashed(true);
  } else {
    blob = Utilities.newBlob((draftNote ? '<p style="color:#B91C1C;font-weight:bold;text-align:center">' + draftNote + '</p>' : '') +
      fallbackHtml_(abbr, s), 'text/html', 'x.html').getAs('application/pdf').setName(name);
  }
  return blob;
}

/**
 * token ช่องติ๊ก — แทนที่อักขระเดียวในตำแหน่งเดิม เลย์เอาต์จึงไม่ขยับ
 *   {{k_s1Thunder}}        ช่องติ๊กเดี่ยว        → ☑ เมื่อ data.s1Thunder เป็นจริง
 *   {{k_s1Icing_moderate}} ตัวเลือกในกลุ่ม      → ☑ เมื่อ data.s1Icing === 'moderate'
 */
/**
 * key ที่เอาไปต่อเป็น regex ของ replaceText ต้อง escape ก่อน — ticks_ สร้าง key จากค่าที่ผู้กรอกพิมพ์
 * (เช่นรายการข้อความของ DRF: k_curText_[1] OMM 1.1.1 (page 1-2) …) ถ้าไม่ escape วงเล็บในข้อความ
 * ทำให้ "Invalid regular expression pattern" แล้วออก PDF ไม่ได้ทั้งใบ
 */
function reEsc_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function ticks_(data) {
  var TICK = '☑', BOX = '☐', out = {};
  Object.keys(data).forEach(function (k) {
    var v = data[k];
    if (typeof v === 'boolean') { out['k_' + k] = v ? TICK : BOX; return; }
    // เกรดเก็บเป็นตัวเลข ไม่ใช่สตริง — ถ้าเช็คแค่ string ช่องติ๊กเกรดของ PCR จะว่างทั้งใบ
    if (typeof v === 'number') { out['k_' + k + '_' + v] = TICK; return; }
    if (typeof v === 'string' && v && v.indexOf('data:image') !== 0) {
      out['k_' + k + '_' + v] = TICK;               // ตัวที่เลือก
    }
    if (Array.isArray(v)) v.forEach(function (x) {
      if (typeof x !== 'object') out['k_' + k + '_' + x] = TICK;
    });
    /* checklist — หนึ่งข้อหนึ่งแถว หลายคอลัมน์ ต้องได้ ☑ ตรงคอลัมน์ที่เลือก
       token: k_<field>_<ข้อ>_<ค่า>  เช่น k_teach_TheCourseAsA_excellent */
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.keys(v).forEach(function (i) {
        if (v[i]) out['k_' + k + '_' + i + '_' + v[i]] = TICK;
      });
    }
  });
  return out;
}

/**
 * ฝังรูปลายเซ็นแทน {{sig_<key>}}
 * ค่าที่เว็บส่งมาเป็น data URL จาก canvas ใน formkit.js
 * ตัวที่ไม่มีลายเซ็นปล่อยให้ตัวล้าง token จัดการต่อ
 */
function signatures_(b, data) {
  Object.keys(data).forEach(function (k) {
    var v = data[k];
    if (typeof v !== 'string' || v.indexOf('data:image') !== 0) return;
    var blob;
    try {
      var m = v.match(/^data:([^;]+);base64,(.*)$/);
      if (!m) return;
      blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], k + '.png');
    } catch (err) { return; }

    var tok = '\\{\\{sig_' + k + '\\}\\}';
    var r = b.findText(tok);
    while (r) {
      var el = r.getElement().asText();
      var s0 = r.getStartOffset(), e0 = r.getEndOffsetInclusive(), full = el.getText();
      var img;
      if (s0 === 0 && e0 === full.length - 1) {
        // token อยู่เดี่ยว ๆ ในย่อหน้า — ทางเดิม
        el.deleteText(s0, e0);
        img = el.getParent().asParagraph().insertInlineImage(0, blob);
      } else {
        /* มีป้ายอยู่หน้า token ในย่อหน้าเดียวกัน ("Instructor Signature:  {{sig_insSign}}")
           ทางเดิมวางรูปไว้ต้นย่อหน้า รูปจึงไปอยู่หน้าป้าย — วางตรงตำแหน่ง token แทน */
        var rest = full.slice(e0 + 1);
        el.deleteText(s0, full.length - 1);
        var par = el.getParent(), at = par.getChildIndex(el);
        img = par.insertInlineImage(at + 1, blob);
        if (rest) par.insertText(at + 2, rest);
      }
      /* กว้าง 110pt — เดิม 150 ทำให้แถวลายเซ็นของใบที่มีสามช่อง (MRF) สูงจนถูกตัดข้ามหน้า
         รูปไปอยู่คนละหน้ากับชื่อผู้ลงนาม ซึ่งอ่านแล้วแยกไม่ออกว่าใครเซ็นอันไหน */
      var w = 110, h = img.getHeight() * w / img.getWidth();
      img.setWidth(w).setHeight(Math.round(h));
      r = b.findText(tok);
    }
  });
}

/**
 * PDF ของฟอร์มที่ยังไม่มีแม่แบบ Google Doc ของตัวเอง
 *
 * 15 จาก 17 ฟอร์มที่มีนิยามแล้วมาทางนี้ และทุกใบมีช่องลายเซ็น เดิมทางนี้พิมพ์
 * `data` ดิบเป็นตารางคีย์-ค่า ผลคือ PDF ที่หัวข้อเป็นชื่อตัวแปร เรียงตามลำดับ
 * ที่คนกรอกบังเอิญแตะ และลายเซ็นกลายเป็น base64 ยาวสามหน้ากองอยู่กลางเอกสาร
 * เอกสารควบคุมที่ใช้เป็นหลักฐานไม่ได้
 *
 * ตอนนี้เว็บส่ง `render` มาให้ (FormKit.docSpec) — หัวข้อ ป้ายชื่อ ค่าที่อ่านออก
 * และลายเซ็นแยกไว้ต่างหาก ที่นี่จึงจัดหน้าให้เป็นเอกสารจริงได้ ไม่ต้องรอใครทำ
 * แม่แบบครบ 17 ใบก่อน
 *
 * ใบเก่าที่ส่งมาก่อนหน้านี้ไม่มี `render` — ยังตกไปทางตารางเดิม แต่ลายเซ็นถูก
 * แปลงเป็นรูปเสมอ ไม่ปล่อยให้เป็นข้อความ base64 อีก
 */
function fallbackHtml_(abbr, s) {
  var esc = function (x) {
    return String(x === undefined || x === null ? '' : x)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };
  // ขึ้นบรรทัดใหม่ในค่า (ตารางติ๊ก / ตารางแถวซ้ำ) ต้องเป็นบรรทัดจริงใน PDF
  var escML = function (x) { return esc(x).replace(/\n/g, '<br>'); };
  var isSig = function (v) {
    return typeof v === 'string' && v.indexOf('data:image') === 0;
  };

  var body = '', signatures = [];

  if (s.render && s.render.sections) {
    (s.render.sections || []).forEach(function (sec) {
      body += '<h2>' + esc(sec.title) + '</h2><table>';
      (sec.rows || []).forEach(function (row) {
        body += '<tr><td class="k">' + esc(row.label) + '</td><td>' +
          (row.value === '' ? '<span class="blank">—</span>' : escML(row.value)) + '</td></tr>';
      });
      body += '</table>';
    });
    signatures = s.render.signatures || [];
  } else {
    // ใบเก่าก่อนมี render — อย่างน้อยอย่าพิมพ์ base64 ออกมาเป็นตัวหนังสือ
    var flat = flatten_(s.data || {});
    body += '<table>';
    Object.keys(flat).forEach(function (k) {
      if (isSig(flat[k])) { signatures.push({ label: k, image: flat[k] }); return; }
      body += '<tr><td class="k">' + esc(k) + '</td><td>' + escML(flat[k]) + '</td></tr>';
    });
    body += '</table>';
  }

  var sigHtml = '';
  if (signatures.length) {
    sigHtml = '<div class="sigs"><div class="sigsh">ลายมือชื่อ · Signatures</div><div class="sigrow">';
    signatures.forEach(function (g) {
      sigHtml += '<div class="sig">' +
        (g.image
          ? '<img src="' + esc(g.image) + '">'
          : '<div class="nosig">ยังไม่ได้ลงนาม<br>not signed</div>') +
        '<div class="sigline"></div>' +
        '<div class="sigcap">' + esc(g.label) + '</div></div>';
    });
    sigHtml += '</div></div>';
  }

  return '<html><head><meta charset="utf-8"><style>' +
    '@page{size:A4;margin:16mm 14mm}' +
    'body{font-family:Sarabun,"Noto Sans Thai",Arial,sans-serif;font-size:10.5pt;margin:0;color:#12202f}' +
    '.band{background:#0D1B2A;color:#fff;padding:12px 16px}' +
    '.band h1{font-size:15pt;margin:0;font-weight:700}' +
    '.band .sub{color:#cfe0f5;font-size:8.5pt;margin-top:2px}' +
    '.meta{display:table;width:100%;border-bottom:2px solid #0D1B2A;margin-bottom:12px}' +
    '.meta div{display:table-cell;padding:6px 10px 7px 0;font-size:8.5pt;color:#4a5b6d}' +
    '.meta b{display:block;color:#12202f;font-size:10pt;font-weight:600}' +
    'h2{font-size:10.5pt;margin:15px 0 0;padding:5px 9px;background:#eef3f8;' +
      'border-left:3px solid #0D1B2A;font-weight:700}' +
    'table{width:100%;border-collapse:collapse;margin:0}' +
    'td{border-bottom:1px solid #e2e8ef;padding:5px 9px;vertical-align:top;font-size:10pt}' +
    'td.k{width:42%;color:#4a5b6d}' +
    '.blank{color:#9aa8b6}' +
    // หน้าลายเซ็นห้ามขาดกลาง — ลายเซ็นที่โดนตัดคนละหน้ากับชื่อคือหลักฐานที่โต้แย้งได้
    '.sigs{margin-top:22px;page-break-inside:avoid}' +
    '.sigsh{font-size:9pt;color:#4a5b6d;border-bottom:1px solid #0D1B2A;padding-bottom:4px;margin-bottom:10px}' +
    '.sigrow{display:table;width:100%;table-layout:fixed;border-spacing:14px 0}' +
    '.sig{display:table-cell;width:1%;text-align:center;vertical-align:bottom}' +
    '.sig img{max-height:64px;max-width:100%}' +
    '.nosig{height:64px;color:#9aa8b6;font-size:8.5pt;padding-top:24px;box-sizing:border-box}' +
    '.sigline{border-bottom:1px solid #12202f;margin:3px 0 5px}' +
    '.sigcap{font-size:8.5pt;color:#4a5b6d}' +
    '.foot{margin-top:16px;border-top:1px solid #e2e8ef;padding-top:6px;' +
      'font-size:7.5pt;color:#7d8b99;text-align:center}' +
    '</style></head><body>' +
    '<div class="band"><h1>' + esc(s.title || abbr) + '</h1>' +
    '<div class="sub">D-0507 Flight Training Co., Ltd. · Controlled Document</div></div>' +
    '<div class="meta">' +
      '<div>เลขที่ · Record no.<b>' + esc(s.tracking) + '</b></div>' +
      '<div>รหัสเอกสาร · Doc<b>' + esc(s.doc || abbr) + '</b></div>' +
      '<div>ฉบับ/แก้ไข<b>' + esc(s.issue) + ' / ' + esc(s.rev) + '</b></div>' +
      '<div>วันที่บันทึก<b>' + esc(docStamp_(s.submittedAt)) + '</b></div>' +
    '</div>' +
    body + sigHtml +
    '<div class="foot">' + esc(s.tracking) + ' · ออกโดยระบบฟอร์มออนไลน์ D-0507 · ' +
      'ผู้ลงนาม: ' + esc((s.signedBy || []).join(', ') || '—') + '</div>' +
    '</body></html>';
}

// ── ทดสอบจากใน editor โดยไม่ต้องยิงจากเว็บ ──────────────────
/** ใบตัวอย่างที่คะแนนรวม 7 = MODERATE — ใช้ทั้งทดสอบและดูหน้าตา PDF */
function sampleFrae_() {
  return {
    formCode: 'FRAE', tracking: 'FRAE-TEST-0001', status: 'complete',
    doc: 'D-0507-FRAE-001', issue: '01', rev: '00', defRev: 1,
    title: 'การประเมินความเสี่ยงก่อนทำการบิน',
    submitterName: 'ทดสอบ ระบบ', submitterEmail: 'test@example.com',
    submittedAt: '14 AUG 2026',
    signedBy: ['ทดสอบ ระบบ'],
    computed: { score: 7 },
    data: {
      picFirst: 'ทดสอบ', picLast: 'ระบบ', evalDate: '2026-08-14',
      flightNo: 'AS-202608-4',
      aircraftReg: 'HS-VVD', flightType: 'VFR',
      s1AfterMx: true,                       // 1
      s1Icing: 'none', s1PrevFlight: '3rd',  // 0 + 2
      s2Fatigue: true,                       // 3
      s3Runway: 'wet',                       // 1
      s5Runway: 'dry',                       // 0
      s3Night: false, s3Wind: false,
      decision: 'GO',
      mitigation: 'เลื่อนเวลาออกเดินทางเป็นช่วงบ่าย และพักก่อนบิน 2 ชั่วโมง',
      fiName: 'ครูการบิน ตัวอย่าง', fiDate: '2026-08-14',
      fiComment: 'อนุญาต — ให้ทบทวนแผนสำรองก่อนขึ้นบิน',
    },
  };
}

function testExport() {
  var out = exportSubmission_(sampleFrae_(), { uid: 'test', email: 'editor@local' });
  Logger.log(JSON.stringify(out, null, 2));
}

/** สร้างแม่แบบแล้วออกใบตัวอย่างทันที — ใช้ดูหน้าตา PDF จริงในครั้งเดียว */
function testFraeTemplate() {
  Logger.log('แม่แบบ: ' + buildFraeTemplate());
  var folder = subFolder_('FRAE');
  var old = folder.getFilesByName('FRAE-TEST-0001.pdf');
  while (old.hasNext()) old.next().setTrashed(true);   // ให้สร้างใหม่ทุกครั้ง
  testExport();
}


/**
 * รับไฟล์แนบเข้าโฟลเดอร์ของฟอร์มนั้น — คืนข้อมูลย่อไว้เก็บในใบ
 *
 * เก็บแค่ id/ชื่อ/ขนาดไว้ใน Firestore ตัวไฟล์อยู่ Drive ที่เดียวกับ PDF ของใบ
 * ตั้งชื่อไฟล์นำหน้าด้วยรหัสฟอร์มและเวลา จะได้เรียงตามลำดับและไม่ทับกัน
 */
function attach_(body, who) {
  var MAX = 12 * 1024 * 1024;                 // 12 MB — เผื่อ base64 พองขึ้น ~33%
  var name = String(body.name || 'attachment');
  var b64 = String(body.b64 || '');
  if (!b64) throw new Error('ไม่มีข้อมูลไฟล์');

  var bytes = Utilities.base64Decode(b64);
  if (bytes.length > MAX)
    throw new Error('ไฟล์ใหญ่เกิน ' + Math.round(MAX / 1048576) + ' MB (ได้มา ' +
                    Math.round(bytes.length / 1048576 * 10) / 10 + ' MB)');

  var code = String(body.code || 'MISC').replace(/[^A-Za-z0-9_-]/g, '');
  var sub;
  /* subId = ไฟล์ของใบนี้ลงโฟลเดอร์ของใบเอง (MOC) ข้างไฟล์ PDF ในโฟลเดอร์ของฟอร์ม
     ไม่มี subId = โฟลเดอร์ Attachments รวมของฟอร์มแบบเดิม (EFC) */
  if (body.subId) {
    if (who.anonymous) throw new Error('ต้องเข้าสู่ระบบก่อน');
    var sid = String(body.subId);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(sid)) throw new Error('subId ไม่ถูกต้อง');
    sub = recordDir_(code, sid, body.idToken);
  } else {
    var folder = subFolder_(code);
    sub = folder.getFoldersByName('Attachments');
    sub = sub.hasNext() ? sub.next() : folder.createFolder('Attachments');
  }

  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
  var safe = name.replace(/[\\\/:*?"<>|]/g, '-').slice(0, 120);
  var blob = Utilities.newBlob(bytes, body.mime || 'application/octet-stream',
                               code + '-' + stamp + '-' + safe);
  var f = sub.createFile(blob);
  try {
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    // บางบัญชีปิดการแชร์แบบลิงก์ไว้ — ไฟล์ยังอยู่ เจ้าหน้าที่เปิดผ่าน Drive ได้
  }
  Logger.log('แนบไฟล์ %s (%s ไบต์) โดย %s', f.getName(), bytes.length, who.email || 'anonymous');
  return { id: f.getId(), name: name, size: bytes.length, url: f.getUrl(), dir: sub.getId() };
}

/**
 * โฟลเดอร์ไฟล์แนบของใบหนึ่งใบ — อยู่ในโฟลเดอร์ของฟอร์ม (ที่เดียวกับ PDF ของใบ)
 *   ใบที่ส่งแล้ว   → ชื่อ "<เลขที่>" หรือ "<เลขที่> — <เลขอ้างอิง MoC>" ถ้าผู้จัดทำตั้งเลขเอง
 *   ใบที่ยังไม่ส่ง → "_draft-<id ที่จองไว้>" แล้วเปลี่ยนชื่อเมื่อส่ง (attachDir) หรือครั้งแรกที่มีคนแนบหลังส่ง
 * อ่านใบด้วย token ของผู้เรียก — ใบที่อ่านไม่ได้ (ยังไม่มีอยู่จริง หรือไม่ใช่ของคนนั้น) ได้โฟลเดอร์ร่างเท่านั้น
 */
function recordDir_(abbr, subId, idToken) {
  var folder = subFolder_(abbr);
  var draft = '_draft-' + subId;
  var s = null;
  try { s = fsGet_('submissions/' + subId, idToken); } catch (e) { s = null; }
  if (s && s.tracking) {
    if (String(s.formCode || '') !== abbr) throw new Error('ใบนี้ไม่ใช่ฟอร์ม ' + abbr);
    var trk = String(s.tracking).replace(/[^A-Za-z0-9_-]/g, '');
    var ref = String((s.data && s.data.mocRef) || '').replace(/[\\\/:*?"<>|\r\n]/g, '-').trim().slice(0, 60);
    var name = trk + (ref && ref !== trk ? ' — ' + ref : '');
    var hit = folder.getFoldersByName(name);
    if (hit.hasNext()) return hit.next();
    var d = folder.getFoldersByName(draft);
    if (d.hasNext()) { var df = d.next(); df.setName(name); return df; }
    var same = folder.searchFolders('title contains "' + trk + '"');   // เลขอ้างอิงถูกแก้ภายหลัง — ใช้โฟลเดอร์เดิม
    while (same.hasNext()) { var x = same.next(); if (x.getName().indexOf(trk) === 0) return x; }
    return folder.createFolder(name);
  }
  var it = folder.getFoldersByName(draft);
  return it.hasNext() ? it.next() : folder.createFolder(draft);
}


/**
 * ชื่อวิชาพร้อมผลสอบ สำหรับคอลัมน์เดียวบนกระดาษ
 *
 * ── ทำไมต้องเป็นรายการที่อนุญาต ไม่ใช่การอนุมานจากคะแนน ──────
 * TrainHub ส่ง result มา 5 สถานะ และสองในนั้นมาพร้อม score เป็น null เหมือนกัน
 *   Completed  วิชานี้ไม่มีชุดข้อสอบของตัวเอง และดูวิดีโอครบแล้ว
 *   รอสอบ      มีข้อสอบ ดูวิดีโอครบ แต่ยังไม่ได้สอบเลยสักครั้ง
 *
 * ถ้าตัดสินจาก "ไม่มีคะแนน" อย่างเดียว รอสอบ จะถูกพิมพ์เป็น [Completed]
 * กลายเป็นบันทึกว่าเรียนจบวิชานั้นแล้ว ทั้งที่ยังไม่เคยสอบ
 * เป็นเอกสารที่ CAAT ตรวจ จึงต้องดูค่าที่ระบบต้นทางบอกมาตรง ๆ เท่านั้น
 *
 * สถานะที่ไม่รู้จักตกไปที่ "ชื่อวิชาเปล่า" เสมอ — ถ้า TrainHub เพิ่มสถานะใหม่
 * แล้วไม่มีใครบอก เอกสารจะเงียบไว้ ดีกว่าพิมพ์สิ่งที่ไม่จริง
 */
function rowShown_(row, data) {
  var name = String((row || {}).subject || (row || {}).learner || '').trim();
  if (!name) return '';
  var m = rowMark_(row, data);
  return m ? name + ' ' + m : name;
}

/**
 * เฉพาะส่วนผลสอบ สำหรับคอลัมน์ที่สองของตาราง — คืน '' เมื่อไม่มีผลที่ยืนยันได้
 *
 * ── ทำไมต้องเป็นรายการที่อนุญาต ไม่ใช่การอนุมานจากคะแนน ──────
 * TrainHub ส่ง result มา 5 สถานะ และสองในนั้นมาพร้อม score เป็น null เหมือนกัน
 *   Completed  วิชานั้นไม่มีชุดข้อสอบของตัวเอง และดูวิดีโอครบแล้ว
 *   รอสอบ      มีข้อสอบ ดูวิดีโอครบ แต่ยังไม่เคยสอบเลยสักครั้ง
 *
 * ถ้าตัดสินจาก "ไม่มีคะแนน" อย่างเดียว รอสอบ จะถูกพิมพ์เป็น [Completed]
 * กลายเป็นบันทึกว่าเรียนจบวิชานั้นแล้ว ทั้งที่ยังไม่เคยสอบ
 * เป็นเอกสารที่ CAAT ตรวจ จึงต้องดูค่าที่ระบบต้นทางบอกมาตรง ๆ เท่านั้น
 *
 * สถานะที่ไม่รู้จักคืนค่าว่างเสมอ — ถ้า TrainHub เพิ่มสถานะใหม่แล้วไม่มีใครบอก
 * ช่องผลจะว่างไว้ ดีกว่าพิมพ์สิ่งที่ไม่จริง
 */
function rowMark_(row, data) {
  row = row || {}; data = data || {};
  var res = String(row.result || '').trim();
  var sc = row.score;
  var hasScore = sc !== null && sc !== undefined && sc !== '';

  /* สถานะที่ต้นทางบอกว่ายังไม่จบ — ไม่พิมพ์อะไรเลย ต้องเช็กก่อนทุกกรณี
     รวมถึงกรณีที่มีเกรดติดมาแล้ว แต่ระบบยังถือว่ายังไม่จบ */
  if (/^(รอสอบ|ยังไม่จบ)$/.test(res)) return '';

  /* เกรดตัวอักษร A–F จากระบบบันทึกการฝึกภาคอากาศ (FTMS)
     เกณฑ์ผ่านที่เจ้าของงานกำหนด: C ขึ้นไปถือว่าผ่าน
     ที่นั่นไม่มีช่องผ่าน/ไม่ผ่านแยกต่างหาก เกรดคือผลโดยตรง จึงตัดสินจากเกรดได้
     ต่างจากฝั่ง TrainHub ที่เป็นเปอร์เซ็นต์และมีช่องผลมาให้ */
  var L = String(sc == null ? '' : sc).trim().toUpperCase();
  if (/^[A-F]$/.test(L)) return '[(' + L + '): ' + ('ABC'.indexOf(L) >= 0 ? 'pass' : 'fail') + ']';

  if (res === 'ผ่าน')    return hasScore ? '[(' + sc + '): pass]' : '[pass]';
  if (res === 'ไม่ผ่าน')  return hasScore ? '[(' + sc + '): fail]' : '[fail]';
  if (/^completed$/i.test(res)) return '[Completed]';

  /* ไม่มีผลจากต้นทางเลย (แถวที่คนกรอกเองจากรายวิชาที่ระบบเติมให้)
     ใช้กติกาที่เจ้าของงานกำหนด — จบด้วยการสอบท้ายคอร์ส/ท้ายขั้นที่ผ่านแล้ว */
  if (!res && !hasScore) {
    var ct = String(data.examType || '');
    var done = (ct === 'endcourse' || ct === 'endflight' || ct === 'stage')
               && String(data.result || '') === 'passed';
    return done ? '[Completed]' : '';
  }
  return '';                          // สถานะที่ยังไม่รู้จัก
}


/**
 * ลบแถวตารางที่ว่างเปล่าหลังแทนค่าแล้ว
 *
 * ตารางใน Word ขยายเองไม่ได้ แม่แบบจึงต้องเผื่อแถวไว้เกินจำนวนจริง
 * (EFC เผื่อ 18 แถวสำหรับรายวิชา แต่หลักสูตรส่วนใหญ่มี 5–15 วิชา)
 * ถ้าไม่ลบ จะได้เอกสารที่มีแถวว่างต่อท้ายทุกใบ ดูเหมือนกรอกไม่ครบ
 *
 * ลบเฉพาะแถวที่ "ทุกช่องว่างหมด" — แถวที่มีข้อความคงที่อย่างหัวตาราง
 * หรือช่องติ๊ก ☐ ที่ยังไม่ได้ติ๊ก จะไม่ถูกแตะ เพราะไม่ได้ว่าง
 * เก็บอย่างน้อยหนึ่งแถวไว้เสมอ ตารางที่ไม่มีแถวเลยทำให้เอกสารเสีย
 */
function dropEmptyRows_(body) {
  var tables = body.getTables(), gone = 0;
  for (var t = 0; t < tables.length; t++) {
    var tb = tables[t];
    for (var r = tb.getNumRows() - 1; r >= 1; r--) {
      if (tb.getNumRows() <= 1) break;
      var row = tb.getRow(r), blank = true;
      for (var c = 0; c < row.getNumCells(); c++) {
        if (row.getCell(c).getText().replace(/\s/g, '') !== '') { blank = false; break; }
      }
      if (blank) { tb.removeRow(r); gone++; }
    }
  }
  if (gone) Logger.log('ลบแถวว่างในเอกสาร %s แถว', gone);
}


/**
 * บล็อกต่อท้ายเอกสาร (APPROVAL / ADDITIONAL) — แถว "Comment / ความเห็น" ที่ไม่มีใครเขียน
 * ไม่ใช่ข้อมูล ตัดทิ้ง ถ้าตารางไม่เหลือแถวเลย ตัดหัวบล็อกด้วย
 * ของจริง: DRF-20261204-QLRN ลายเซ็นย้ายเข้าช่องของกระดาษแล้ว บล็อกท้ายเหลือแต่ความเห็นว่างสองแถว
 * ซึ่งล้นไปเป็นหน้า 3 อยู่คนเดียว ส่วนหัวบล็อกค้างที่ท้ายหน้า 2
 * แถวอื่น (ลายเซ็น วันที่) คงไว้แม้ว่าง — ช่องลงนามที่ว่างบอกว่าใครยังไม่ได้ลงนาม
 */
function dropEmptyComments_(body) {
  for (var i = body.getNumChildren() - 1; i >= 1; i--) {
    // ลบตารางกับหัวบล็อกไปแล้วจำนวนลูกลดลง — ตำแหน่งที่วนอยู่อาจเลยท้ายเอกสาร
    if (i >= body.getNumChildren()) continue;
    var ch = body.getChild(i);
    if (ch.getType() !== DocumentApp.ElementType.TABLE) continue;
    var head = body.getChild(i - 1);
    if (head.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
    var ht = head.asParagraph().getText().trim();
    if (ht !== 'APPROVAL / การอนุมัติ' && ht !== 'ADDITIONAL / เพิ่มเติม') continue;
    var tb = ch.asTable();
    for (var r = tb.getNumRows() - 1; r >= 0; r--) {
      var row = tb.getRow(r);
      if (row.getNumCells() < 2) continue;
      if (!/^Comment\b/i.test(row.getCell(0).getText().trim())) continue;
      if (row.getCell(1).getText().replace(/\s/g, '') !== '') continue;
      if (tb.getNumRows() > 1) tb.removeRow(r);
      else {
        try {
          tb.removeFromParent();
          head.removeFromParent();
          var gap = body.getChild(i - 2);
          if (gap && gap.getType() === DocumentApp.ElementType.PARAGRAPH && !gap.asParagraph().getText().trim()
              && i - 2 < body.getNumChildren() - 1) gap.removeFromParent();
        } catch (e) { Logger.log('dropEmptyComments_: ' + e); }
        break;
      }
    }
  }
}

/**
 * เตือนเมื่อข้อมูลมีมากกว่าที่กระดาษรองรับ
 *
 * ตารางใน Word ขยายเองไม่ได้ แม่แบบเผื่อแถวไว้จำนวนหนึ่ง (EFC เผื่อ 18 แถว)
 * ถ้าหลักสูตรไหนมีวิชามากกว่านั้น แถวส่วนเกินจะไม่ถูกพิมพ์ และไม่มีอะไรบอก
 * เอกสารจะดูสมบูรณ์ทั้งที่ขาดข้อมูล ซึ่งอันตรายกว่าเอกสารที่ขาดแล้วรู้ตัว
 *
 * นับ token ที่แม่แบบมีจริง เทียบกับจำนวนแถวข้อมูล แล้วเขียนบรรทัดเตือนลงเอกสาร
 * ให้คนที่เปิดอ่านเห็น ไม่ใช่แค่ขึ้นใน log ที่ไม่มีใครดู
 */
function overflowNote_(body, data) {
  var txt = body.getText();
  Object.keys(data || {}).forEach(function (k) {
    var v = data[k];
    if (!Array.isArray(v) || !v.length || typeof v[0] !== 'object') return;
    var slots = 0;
    for (var i = 1; i <= 200; i++) {
      if (txt.indexOf('{{' + k + '_' + i + '_') >= 0) slots = i; else if (i > 1) break;
    }
    if (!slots || v.length <= slots) return;
    var over = v.length - slots;
    body.appendParagraph('⚠️ มีข้อมูลเกินที่เอกสารรองรับ ' + over + ' รายการ ' +
      '(ตาราง ' + k + ' มี ' + v.length + ' แถว แต่แบบฟอร์มพิมพ์ได้ ' + slots + ') ' +
      '— ต้องแนบต่อท้ายหรือขยายแบบฟอร์ม')
      .setAttributes({ FOREGROUND_COLOR: '#B42318', BOLD: true, FONT_SIZE: 9 });
    Logger.log('🔴 %s มี %s แถว เกินที่แม่แบบรองรับ %s', k, v.length, slots);
  });
}


/**
 * ขยายตารางให้มีแถวเท่าจำนวนข้อมูลจริง — เรียกก่อนแทนค่า token
 *
 * ── ทำไมถึงทำแบบนี้ ─────────────────────────────────────────
 * ตารางใน Word ขยายเองไม่ได้ วิธีเดิมคือเผื่อแถวไว้ในแม่แบบ (EFC เผื่อ 18)
 * แล้วลบแถวที่ไม่ได้ใช้ทิ้ง ซึ่งมีเพดานตายตัว หลักสูตรที่ยาวกว่านั้นจะขาด
 *
 * Apps Script แทรกแถวตอนสร้างเอกสารได้ แม่แบบจึงเก็บแถวตัวอย่างไว้แถวเดียว
 * ที่เขียน {{key_1_...}} แล้วให้ตัวนี้ทำสำเนาเป็น {{key_2_...}} ไปจนครบจำนวนข้อมูล
 * ได้ตารางที่ยาวเท่าที่ข้อมูลมีจริง ไม่มีเพดาน ไม่มีแถวว่างเหลือ
 *
 * สำเนามาจากแถวเดิม รูปแบบ เส้นขอบ ความกว้างคอลัมน์จึงเหมือนกันทั้งหมด
 */
function expandRows_(body, data) {
  var TOK = /\{\{([A-Za-z0-9]+)_1_([A-Za-z0-9]+)\}\}/;
  var tables = body.getTables();
  for (var t = 0; t < tables.length; t++) {
    var tb = tables[t];
    for (var r = 0; r < tb.getNumRows(); r++) {
      var row = tb.getRow(r), txt = row.getText(), m = txt.match(TOK);
      if (!m) continue;
      var key = m[1], arr = data ? data[key] : null;
      if (!Array.isArray(arr) || arr.length < 2) continue;

      /* แม่แบบที่เผื่อแถวไว้แล้ว (มี {{key_2_...}} เขียนไว้ในเอกสาร) ห้ามขยาย
         ไม่งั้นจะได้แถวสำเนาทับซ้อนกับแถวที่มีอยู่ ข้อมูลชุดเดียวโผล่สองรอบ
         ของจริงที่ต้องกัน: DRC เผื่อ 8 แถว · MOC เผื่อ 3–5 แถวในสี่ตาราง
         แม่แบบพวกนั้นใช้วิธีเดิมคือลบแถวว่างทิ้งตอนท้าย ซึ่งยังทำงานได้ปกติ */
      if (body.getText().indexOf('{{' + key + '_2_') >= 0) continue;

      // แทรกจากท้ายมาหน้า ตำแหน่งของแถวต้นแบบจึงไม่ขยับระหว่างทาง
      for (var i = arr.length; i >= 2; i--) {
        var copy = tb.insertTableRow(r + 1, row.copy());
        copy.replaceText('\\{\\{' + key + '_1_', '{{' + key + '_' + i + '_');
      }
      Logger.log('ขยายตาราง %s เป็น %s แถว', key, arr.length);
      r += arr.length - 1;            // ข้ามแถวที่เพิ่งสร้าง
    }
  }
}
