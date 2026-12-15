/* ============================================================
   formkit.js — ตัวเรนเดอร์ฟอร์มตามแบบมาตรฐาน
   อ่านนิยามจาก formdefs/<CODE>.json (สเปกที่ formdefs/_SCHEMA.md)
   แล้วสร้างหน้ากรอก ตรวจความถูกต้อง คำนวณ เดิน gate และลำดับอนุมัติ

   เพิ่มฟอร์มใหม่ = เพิ่มไฟล์ JSON ไม่ต้องแตะไฟล์นี้
   ============================================================ */
(function (global) {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* {คีย์} ในข้อความ → ค่าที่กรอก/คำนวณ · {คีย์:$} = เงิน 2 ตำแหน่ง · {คีย์:n} = ตัวเลขมีจุลภาค
     ยังไม่มีค่า = — ไม่ปล่อยให้ {คีย์} โผล่ให้ผู้ใช้เห็น */
  const fmtVal = (v, how) => {
    if (v == null || v === '') return '—';
    const n = typeof v === 'number' ? v : (/^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v) : NaN);
    if (how === '$' && !isNaN(n)) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if ((how === 'n' || typeof v === 'number') && !isNaN(n)) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return String(v);
  };
  const fillText = (raw, ctx) => String(raw == null ? '' : raw)
    .replace(/\{([a-zA-Z0-9_]+)(?::([$n]))?\}/g, (m, k, how) => fmtVal(ctx[k], how));

  /* รับได้ทั้ง {th,en} และสตริงเปล่า ๆ · ขาดคำแปลก็ยังได้ข้อความ ไม่ใช่ช่องว่าง */
  const L = (o, lang) => typeof o === 'string' ? o
    : (o && (o[lang || 'th'] || o.th || o.en)) || '';

  /* ข้อความของตัวเรนเดอร์เอง — ที่ไม่ได้มาจากนิยามฟอร์ม */
  const UI = {
    yes:        { th: 'ใช่', en: 'Yes' },
    choose:     { th: '— เลือก —', en: '— Choose —' },
    readonly:   { th: 'อ่านอย่างเดียว', en: 'read only' },
    blind:      { th: 'ส่วนนี้ถูกซ่อนไว้จนกว่าคุณจะส่งส่วนของตัวเอง — ตามข้อกำหนดที่ให้แต่ละฝ่ายประเมินอย่างอิสระ',
                  en: 'Hidden until you submit your own part — each party assesses independently.' },
    rowAdd:     { th: 'เพิ่มแถว', en: 'Add row' },
    rowDel:     { th: 'ลบแถวที่', en: 'Delete row' },
    clearSign:  { th: 'ล้างลายเซ็น', en: 'Clear signature' },
    route:      { th: 'ลำดับอนุมัติ', en: 'Approval route' },
    step:       { th: 'ขั้นที่', en: 'Step' },
    mustSign:   { th: 'ต้องลงนาม', en: 'Signature required' },
    noSign:     { th: 'ไม่ต้องลงนาม', en: 'No signature' },
    within:     { th: 'ภายใน', en: 'within' },
    days:       { th: 'วัน', en: 'days' },
    riskTotal:  { th: 'คะแนนความเสี่ยงรวม', en: 'Total risk score' },
    scoreTotal: { th: 'คะแนนรวม', en: 'Total score' },
    scoreAuto:  { th: 'คำนวณอัตโนมัติจากคำตอบ', en: 'Calculated automatically from your answers' },
    answered:   { th: 'ตอบแล้ว', en: 'Answered' },
    sections:   { th: 'ส่วนของฟอร์ม', en: 'Form sections' },
    mustTag:    { th: 'ต้องกรอก', en: 'Your entry' },
    mustTagDone:{ th: 'กรอกแล้ว ✓', en: 'Done ✓' },
    mustAll:    { th: n => 'ต้องกรอก ' + n + ' จุด', en: n => n + ' to fill' },
    mustLeft:   { th: (n, t) => 'เหลือ ' + n + ' จาก ' + t + ' จุด', en: (n, t) => n + ' of ' + t + ' left' },
    mustDone:   { th: n => 'ครบ ' + n + ' จุด', en: n => 'all ' + n + ' done' },
    mustSum:    { th: (t, n) => 'ช่องกรอบเหลืองคือช่องที่คุณต้องกรอก รวม ' + t + ' จุด · ยังเหลือ ' + n + ' จุด',
                  en: (t, n) => 'Yellow-marked fields are yours to fill: ' + t + ' in total, ' + n + ' left' },
    mustSumDone:{ th: t => 'กรอกช่องของคุณครบทั้ง ' + t + ' จุดแล้ว', en: t => 'All ' + t + ' of your fields are filled' },
    stMiss:     { th: n => 'ยังไม่ครบ ' + n + ' ช่อง', en: n => n + ' field' + (n > 1 ? 's' : '') + ' still empty' },
    stScore:    { th: n => 'ได้ ' + n + ' คะแนน', en: n => n + ' risk point' + (n > 1 ? 's' : '') },
    stDone:     { th: 'ตอบครบแล้ว', en: 'Complete' },
    stIdle:     { th: 'ยังไม่ได้กรอก', en: 'Not started' },
    badFormat:  { th: 'รูปแบบไม่ตรงตัวอย่าง', en: 'Format does not match the example' },
    limit:      { th: 'เพดาน', en: 'limit' },
    fillFirst:  { th: n => 'ยังมีช่องบังคับที่ต้องกรอกก่อนส่ง ' + n + ' ช่อง — ทำเครื่องหมายไว้ ดูตัวเลขสีแดงบนหัวแท็บ',
                  en: n => n + ' required field(s) still empty before you can submit — marked; see the red counts on the tabs' },
  };
  const T = (k, lang, ...args) => {
    const v = L(UI[k], lang);
    return typeof v === 'function' ? v(...args) : v;
  };

  /* ── ตัวประเมินเงื่อนไข ──────────────────────────────────
     รองรับเท่าที่สเปกต้องใช้: เปรียบเทียบ ค่าคงที่ && || และ
     ฟังก์ชันช่วย anyStarBelow(n) · ไม่ใช้ eval กับข้อมูลผู้ใช้ */
  const OPS = ['>=', '<=', '==', '!=', '>', '<'];
  function evalCond(expr, ctx) {
    if (!expr) return true;
    if (expr.includes('||')) return expr.split('||').some(p => evalCond(p.trim(), ctx));
    if (expr.includes('&&')) return expr.split('&&').every(p => evalCond(p.trim(), ctx));

    /* "countBelow(3) > 2" — ฟังก์ชันเทียบกับตัวเลข
       OMA D.2.9.5 ไม่ได้ถามแค่ "มีข้อต่ำกว่าเกณฑ์ไหม" แต่ถามว่า "กี่ข้อ"
       เกรด 2 ในหนึ่งถึงสองข้อคือผ่านแบบมีเงื่อนไข เกินสองข้อคือไม่ผ่าน */
    const fnCmp = expr.match(/^(\w+)\(([^)]*)\)\s*(>=|<=|==|!=|>|<)\s*(-?[\d.]+|true|false)$/);
    if (fnCmp) {
      const a = callFn(ctx, fnCmp[1], fnCmp[2]);
      if (a === null) return false;
      /* "anyBelow(2) == false" — ให้เขียนกฎที่ต้อง *ไม่* เข้าเงื่อนไขอื่นได้
         ตัวประเมินไม่มี ! และไม่ควรมี เพราะกฎที่ต้องอ่านออกด้วยตาคนตรวจเอกสาร
         การเขียนเทียบกับ false ตรง ๆ อ่านง่ายกว่าเครื่องหมายปฏิเสธหน้าเงื่อนไข */
      if (fnCmp[4] === 'true' || fnCmp[4] === 'false') {
        const want = fnCmp[4] === 'true';
        return fnCmp[3] === '!=' ? !!a !== want : !!a === want;
      }
      const b = Number(fnCmp[4]);
      switch (fnCmp[3]) {
        case '>=': return Number(a) >= b;
        case '<=': return Number(a) <= b;
        case '==': return Number(a) === b;
        case '!=': return Number(a) !== b;
        case '>':  return Number(a) >  b;
        case '<':  return Number(a) <  b;
      }
    }
    const fn = expr.match(/^(\w+)\(([^)]*)\)$/);
    if (fn) {
      const r = callFn(ctx, fn[1], fn[2]);
      return r === null ? false : !!r;
    }
    /* "evType has other" — ใช้กับ multi ที่เก็บเป็น array
       ไม่มีตัวนี้ก็เขียนเงื่อนไข "ติ๊กข้อนี้ไหม" กับช่องเลือกหลายค่าไม่ได้เลย */
    const hasM = expr.match(/^(\w+)\s+has\s+(.+)$/);
    if (hasM) {
      const v = ctx[hasM[1]];
      const want = hasM[2].trim().replace(/^['"]|['"]$/g, '');
      return Array.isArray(v) ? v.indexOf(want) >= 0 : String(v) === want;
    }

    for (const op of OPS) {
      const i = expr.indexOf(op);
      if (i < 0) continue;
      const lhs = expr.slice(0, i).trim();
      let rhs = expr.slice(i + op.length).trim().replace(/^['"]|['"]$/g, '');
      let a = ctx[lhs];
      let b = rhs === 'true' ? true : rhs === 'false' ? false :
              (rhs !== '' && !isNaN(Number(rhs))) ? Number(rhs) : rhs;
      if (typeof b === 'number') a = Number(a);
      switch (op) {
        case '>=': return a >= b; case '<=': return a <= b;
        case '>':  return a > b;  case '<':  return a < b;
        case '==': return a == b; case '!=': return a != b;
      }
    }
    return !!ctx[expr.trim()];
  }

  /* ── คะแนนของฟิลด์ — "<8": 3 แปลว่า ถ้าค่าน้อยกว่า 8 ได้ 3 คะแนน ── */
  function fieldScore(f, v) {
    if (!f.score || v === undefined || v === '' || v === null) return 0;
    if (typeof f.score === 'number') return v ? f.score : 0;
    let s = 0;
    for (const key of Object.keys(f.score)) {
      const pts = f.score[key];
      const m = key.match(/^(>=|<=|>|<|==)?(.+)$/);
      const op = m[1] || '==';
      const raw = m[2];
      const b = isNaN(Number(raw)) ? raw : Number(raw);
      const a = typeof b === 'number' ? Number(v) : v;
      const hit = op === '<' ? a < b : op === '>' ? a > b :
                  op === '<=' ? a <= b : op === '>=' ? a >= b : a == b;
      if (hit) s += pts;
    }
    return s;
  }

  function FormKit(def, opts) {
    opts = opts || {};
    this.def = def;
    // ไม่ได้ส่งมาก็ตามภาษาที่ผู้ใช้เลือกไว้ทั้งเว็บ
    this.lang = opts.lang || (global.D0507 && global.D0507.lang) || 'th';
    this.upload = opts.upload || null;      // ฟังก์ชันอัปโหลดไฟล์แนบ มาจากหน้าที่เรียก
    /* โฟลเดอร์ของใบนี้ใน Drive สำหรับไฟล์แนบชนิด attachments — หน้าที่เรียกเป็นคนบอก
       (หน้ากรอก: id ของใบที่จองไว้ก่อนส่ง · หน้าอนุมัติ: id ของใบจริง) ไม่มี = โฟลเดอร์ Attachments รวมของฟอร์ม */
    this.attachSub = opts.attachSub || null;
    /* side:true — หน้านี้มีกล่องเอกสารแนบด้านขวา (renderSide) ช่องชนิด attachments ไม่วาดในแท็บ
       ไปอยู่ในกล่องแทน เห็นและแนบได้จากทุกแท็บ */
    this.side = !!opts.side;
    this.pull = opts.pull || null;          // ดึงข้อมูลจากระบบอื่นมาเติม (ฟิลด์ชนิด pull) — หน้าที่เรียกเป็นคนต่อระบบ
    this._pullMsg = {};
    this.data = opts.data || {};
    /* ข้อมูลของ "ตัวใบ" ที่ไม่ได้เป็นคำตอบ เช่น formRev = Rev ที่ใบนี้ถูกส่งมา
       ใช้ใน showIf ได้ แต่ไม่ปนเข้า data จึงไม่ถูกบันทึกกลับตอนอนุมัติ
       (FRAE Rev 01 เปลี่ยนข้อในส่วนที่ 2 — ใบเก่าต้องแสดงข้อชุดเดิมที่ถูกถามจริง) */
    this.meta = opts.meta || {};
    this.party = opts.party || null;          // party ที่ผู้ใช้ปัจจุบันกรอกได้
    this.readonly = !!opts.readonly;
    this.onChange = opts.onChange || function () {};
    this.fields = {};
    (def.sections || []).forEach(s => (s.fields || []).forEach(f => { this.fields[f.k] = f; f.__sec = s; }));
    /* ฉบับแก้ไขของใบที่ออกไปแล้ว (assets/amend.js) — { orig: ข้อมูลของใบเดิม } */
    this.amend = opts.amend || null;

    /* ใบเก่าที่ช่องนี้ยังเป็นไฟล์เดี่ยว (type file เดิม — EFC.attach) อ่านเป็นรายการเอกสารแนบหนึ่งรายการ
       ช่องเดิมที่ถอดออกจากนิยามแล้ว (VSR.photo1/2 · ติดธง legacy) ยังขึ้นในกล่องด้านขวาถ้ามีไฟล์ แต่ไม่วาดเป็นช่องในฟอร์ม */
    Object.keys(this.fields).forEach(k => {
      const v = this.data[k];
      if (this.fields[k].type === 'attachments' && v && !Array.isArray(v) && typeof v === 'object' && v.id)
        this.data[k] = [Object.assign({ kind: 'file', no: 1 }, v)];
    });

    // ค่าตั้งต้น — ใส่ตอนสร้าง ไม่ใช่ตอนเรนเดอร์
    // จะได้นับเป็น "ตอบแล้ว" และติดไปกับใบที่ส่งออกแม้ผู้กรอกไม่ได้แตะช่องนั้น
    Object.keys(this.fields).forEach(k => {
      if (this.data[k] !== undefined) return;
      const f = this.fields[k];
      if (f.prefill === 'today') this.data[k] = todayISO();
      else if (f.prefill === 'now') this.data[k] = clockHM();
      else if (f.def !== undefined) this.data[k] = f.def;
    });
  }

  /* วันที่ของเครื่องผู้ใช้ ไม่ใช่ UTC — toISOString() จะเพี้ยนไปหนึ่งวัน
     ที่ไทย (UTC+7) ทุกครั้งที่กรอกก่อนเจ็ดโมงเช้า */
  const p2 = n => String(n).padStart(2, '0');
  function todayISO(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }
  function clockHM(d) {
    d = d || new Date();
    return p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  /* แถวของ field ชนิด table — เติมให้ครบ rows ขั้นต่ำเสมอ
     กระดาษพิมพ์แถวว่างไว้ให้เขียน หน้าจอจึงควรมีแถวว่างรออยู่เท่ากัน ไม่ใช่เริ่มจากศูนย์ */
  /* ชุดตารางสีของตาราง — risk เป็น object (ชุดเดียว) หรือ array ก็ได้ */
  function riskSets(f) {
    return Array.isArray(f.risk) ? f.risk : (f.risk ? [f.risk] : []);
  }
  function tableRows(f, v, ro) {
    const arr = Array.isArray(v) ? v.slice() : [];
    /* แถวว่างมีไว้ให้คนเขียน — ตารางที่แก้ไม่ได้ไม่มีคนเขียน เติมไปก็เป็นช่องว่าง
       ที่ชวนให้เข้าใจว่ายังเติมรายการได้อีก ซึ่งบนใบรับเอกสารคือความหมายผิด */
    const min = ro ? Math.min(1, f.rows || 1) : (f.rows || 1);
    while (arr.length < min) arr.push({});
    return arr;
  }

  /* ISO -> DD/MM/YYYY · ช่อง <input type="date"> แสดงตาม locale ของเบราว์เซอร์
     ซึ่งบังคับไม่ได้ จึงต้องมีบรรทัดกำกับว่าวันที่ที่เลือกคือวันไหนกันแน่ */
  function dmy(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }
  /* {YYYYMM} ในตัวอย่างที่แสดงในช่อง — ให้เป็นเดือนปัจจุบันเสมอ ไม่ค้างเป็นเดือนเก่า */
  function ph(s) {
    const d = new Date();
    return String(s || '').replace(/\{YYYYMM\}/g, d.getFullYear() + p2(d.getMonth() + 1));
  }

  /* ช่องเดือน / ปี (type: month) — เก็บเป็น "NOV 2026" ตามรูปแบบวันที่ของเอกสารควบคุม
     ค่าที่เก็บพิมพ์ลงแม่แบบ PDF ได้ตรง ๆ ไม่ต้องแปลงฝั่งตัวส่งออก
     อ่านค่าเก่าที่พิมพ์เองไว้ได้ด้วย ("09/2026" · "2026-09" · "Sep 2026") */
  const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const MON_TH = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                  'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const MON_EN = ['January','February','March','April','May','June','July','August',
                  'September','October','November','December'];
  function monthParse(v) {
    const s = String(v || '').trim();
    let m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(s);
    if (m) { const i = MON.indexOf(m[1].toUpperCase()); return i < 0 ? null : { y: +m[2], m: i + 1 }; }
    m = /^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/.exec(s);
    if (m && +m[1] >= 1 && +m[1] <= 12) return { y: +m[2], m: +m[1] };
    m = /^(\d{4})-(\d{2})$/.exec(s);
    if (m && +m[2] >= 1 && +m[2] <= 12) return { y: +m[1], m: +m[2] };
    return null;
  }
  const monthIso = p => p ? p.y + '-' + p2(p.m) : '';

  /* ── mask: ใส่ตัวคั่นให้อัตโนมัติระหว่างพิมพ์ ──────────────
     "AAAA-999999-999"   A = ตัวอักษร (แปลงเป็นตัวใหญ่) · 9 = ตัวเลข · อื่น ๆ = ตัวคั่น

     กลุ่มที่ยาวไม่คงที่รองรับได้ — พิมพ์ตัวที่ไม่เข้าคลาสปัจจุบันเมื่อไร
     ให้ข้ามไปตัวคั่นถัดไป  เช่น AS แล้วพิมพ์ 2 ต่อ ได้ AS-2 ทันที
     ตัวคั่นโผล่พร้อมตัวถัดไป ไม่ค้างเป็น "AS-" ให้ลบทิ้งเอง */
  function maskVal(mask, raw) {
    if (!mask) return raw;
    const src = String(raw == null ? '' : raw).replace(/[^A-Za-z0-9]/g, '');
    const cls = m => m === 'A' ? /[A-Za-z]/ : m === '9' ? /[0-9]/ : null;
    let out = '', mi = 0, si = 0;
    while (si < src.length && mi < mask.length) {
      const c = cls(mask[mi]);
      if (!c) { out += mask[mi]; mi++; continue; }
      if (c.test(src[si])) {
        out += mask[mi] === 'A' ? src[si].toUpperCase() : src[si];
        si++; mi++; continue;
      }
      let nx = -1;
      for (let j = mi + 1; j < mask.length; j++) if (!cls(mask[j])) { nx = j; break; }
      if (nx < 0) break;                 // ไม่มีตัวคั่นเหลือแล้ว — ตัวที่พิมพ์เกินมาทิ้งไป
      mi = nx;
    }
    return out;
  }

  /* คืน null เมื่อไม่รู้จักชื่อฟังก์ชัน เพื่อให้ผู้เรียกแยกได้ระหว่าง
     "ฟังก์ชันตอบว่าไม่ใช่" กับ "ไม่มีฟังก์ชันนี้" — สองอย่างนี้ต่างกัน */
  function callFn(ctx, name, rawArg) {
    const arg = String(rawArg).trim().replace(/^['"]|['"]$/g, '');
    if (name === 'anyStarBelow') return ctx.__anyStarBelow(Number(arg));
    if (name === 'anyBelow')     return ctx.__anyBelow(Number(arg));
    if (name === 'countBelow')   return ctx.__countBelow(Number(arg));
    if (name === 'filled')
      return ctx[arg] !== undefined && ctx[arg] !== '' && ctx[arg] !== null;
    return null;
  }

  FormKit.prototype.ctx = function () {
    const c = Object.assign({}, this.meta, this.data, this.computed());
    const self = this;
    // เกรดที่ยังไม่ได้ให้ ไม่นับว่าต่ำกว่าเกณฑ์ — ไม่งั้นฟอร์มเปล่าจะขึ้นว่าไม่ผ่านทันที
    const below = (n, starOnly) => Object.keys(self.fields).some(k => {
      const f = self.fields[k];
      if (f.type !== 'grade' || (starOnly && !f.star)) return false;
      return self.data[k] !== undefined && self.data[k] !== '' && Number(self.data[k]) < n;
    });
    c.__anyStarBelow = n => below(n, true);
    c.__anyBelow = n => below(n, false);
    /* นับเฉพาะข้อที่ "ไม่ใช่" safety-critical
       ข้อ safety-critical มีกฎเด็ดขาดของตัวเองอยู่แล้ว (ต่ำกว่า 3 = ตกทันที)
       ถ้านับรวมเข้ามาด้วย ความผิดพลาดด้านความปลอดภัยครั้งเดียวจะไปทบกฎ
       "เกิน 2 ข้อ" อีกทาง แล้วข้อความที่ผู้ตรวจเห็นจะชี้ผิดเรื่อง */
    c.__countBelow = n => Object.keys(self.fields).filter(k => {
      const f = self.fields[k];
      if (f.type !== 'grade' || f.star) return false;
      const v = self.data[k];
      return v !== undefined && v !== '' && Number(v) < n;
    }).length;
    return c;
  };

  /* ค่าของตัวตั้งหนึ่งตัวในสูตร — เป็นคีย์ของคำตอบ คีย์ที่คำนวณไปแล้ว หรือตัวเลขคงที่ */
  function valOf(data, k, out) {
    if (data[k] !== undefined && data[k] !== '') return Number(data[k]) || 0;
    if (out && out[k] !== undefined) return Number(out[k]) || 0;
    const n = Number(k);
    return isFinite(n) ? n : 0;
  }

  FormKit.prototype.computed = function () {
    const val = (k, out) => valOf(this.data, k, out);
    const out = {};
    let sum = 0;
    for (const k of Object.keys(this.fields)) sum += fieldScore(this.fields[k], this.data[k]);
    out.score = sum;
    for (const c of this.def.compute || []) {
      if (c.op === 'sumScore') out[c.k] = sum;
      /* บวก/คูณต่อจากค่าที่คำนวณไว้ก่อนหน้าได้ และใส่ตัวเลขคงที่ตรง ๆ ได้
         ใบเบิกค่าใช้จ่ายคิดเป็นทอด ๆ — ชั่วโมงจากตาราง → ค่าตอบแทน → รวมรายได้ → หักภาษี 3%
         ถ้าอ่านได้แต่ this.data ทอดที่สองเป็นต้นไปจะได้ 0 ทั้งหมดโดยไม่มีอะไรฟ้อง */
      else if (c.op === 'sum') {
        out[c.k] = (c.of || []).reduce((a, k) => a + val(k, out), 0);
        if (c.round != null) out[c.k] = Math.round(out[c.k] * Math.pow(10, c.round)) / Math.pow(10, c.round);
      }
      else if (c.op === 'pct') out[c.k] = c.max ? Math.round((Number(out[c.of] ?? this.data[c.of]) || 0) / c.max * 100) : 0;
      else if (c.op === 'count') out[c.k] = (c.of || []).filter(k => this.data[k]).length;
      /* ค่าเดียวกันที่ต้องโผล่สองที่ในกระดาษ (ชื่อผู้โดยสารในส่วน ก และใต้ลายเซ็น)
         token ตัวเดียววางซ้ำสองที่ไม่ได้ — ตัววางแผนที่กันไม่ให้ token ซ้ำ
         และถ้าฝืนวาง ช่องหนึ่งจะว่างเงียบ ๆ โดยไม่มีใครรู้จนกว่าจะเปิด PDF ดู */
      /* คัดค่าจากช่องอื่น — รวมถึงค่าที่คำนวณไว้ก่อนหน้า
         ใบเบิกค่าใช้จ่ายพิมพ์ยอดเดียวกันสองที่ (ส่วนที่ 3 และส่วนสรุป) กระดาษมีช่องแยกกัน
         token เดียวลงได้ที่เดียว จึงต้องมีคีย์คู่ขนานให้แต่ละช่อง */
      else if (c.op === 'copy') out[c.k] = this.data[c.of] !== undefined ? this.data[c.of] : out[c.of];
      /* อายุจากวันเกิด — ผู้กรอกไม่ต้องคิดเอง และคิดผิดไม่ได้
         ยังไม่กรอกวันเกิดต้องคืน undefined ไม่ใช่ 0 ไม่งั้นเงื่อนไข "อายุ < 18"
         จะเป็นจริงตั้งแต่ฟอร์มยังว่าง แล้วขึ้นเตือนใส่คนที่ยังไม่ได้เริ่มกรอก */
      else if (c.op === 'age') {
        const raw = this.data[c.of];
        const d = raw ? new Date(raw + 'T00:00:00') : null;
        if (!d || isNaN(d)) { out[c.k] = undefined; }
        else {
          const n = new Date();
          let y = n.getFullYear() - d.getFullYear();
          const m = n.getMonth() - d.getMonth();
          if (m < 0 || (m === 0 && n.getDate() < d.getDate())) y -= 1;
          out[c.k] = y >= 0 && y < 130 ? y : undefined;
        }
      }
      /* รวมคอลัมน์หนึ่งของตารางแถวซ้ำ — ใบเบิกค่าใช้จ่ายรวมชั่วโมงและยอดเงินจากตาราง
           { k:'fltHours', op:'sumCol', of:'sheet', col:'flt', where:{ col:'type', in:['FLT'] } }
         รับทั้ง 1.5 และ 1:30 เพราะกระดาษเขียนเวลาแบบ ชม.:นาที ส่วนคนกรอกในเว็บมักพิมพ์ทศนิยม
         ตีความผิดแบบเดียวกันทั้งสองทางไม่ได้ — 1:30 ที่อ่านเป็น 1.30 คือค่าแรงหายไปสิบแปดนาที */
      else if (c.op === 'sumCol') {
        const rows = this.data[c.of];
        const num = v => {
          const t = String(v == null ? '' : v).trim();
          if (!t) return 0;
          const m = /^(\d+):([0-5]?\d)$/.exec(t);
          if (m) return Number(m[1]) + Number(m[2]) / 60;
          return Number(t.replace(/,/g, '')) || 0;
        };
        out[c.k] = !Array.isArray(rows) ? 0 : rows.reduce((a, r) => {
          if (!r) return a;
          if (c.where && c.where.in && !c.where.in.includes(String(r[c.where.col] || ''))) return a;
          // where.re — แถวที่ค่าในคอลัมน์ตรงรูปแบบ (MRF: หมายเหตุ "INCOME (WHT 3%)" ของใบเสร็จที่รับเป็นรายได้)
          if (c.where && c.where.re && !new RegExp(c.where.re).test(String(r[c.where.col] || ''))) return a;
          return a + num(r[c.col]);
        }, 0);
        if (c.round != null) out[c.k] = Math.round(out[c.k] * Math.pow(10, c.round)) / Math.pow(10, c.round);
      }
      /* ฟังก์ชันคำนวณเฉพาะใบ (FormKit.fns) — ใช้เมื่อสูตรมีเงื่อนไขเกินกว่า sum/mul จะบอกได้
         คืนค่าเป็นอ็อบเจกต์ ทุกคีย์ลงใน out ให้สูตรทอดถัดไปอ้างได้ (MRF: ค่าตอบแทนแยกภารกิจ) */
      else if (c.op === 'fn') {
        const fn = FormKit.fns[c.fn];
        const r = fn ? fn(Object.assign({}, this.data, out), c) : null;
        if (r) Object.keys(r).forEach(k => { out[k] = r[k]; });
        out[c.k] = !!fn;
      }
      else if (c.op === 'mul') {
        out[c.k] = (c.of || []).reduce((a, k) => a * val(k, out), 1);
        if (c.round != null) out[c.k] = Math.round(out[c.k] * Math.pow(10, c.round)) / Math.pow(10, c.round);
      }
      /* ตารางเปิดสองแกน — ใช้กับเมทริกซ์ความเสี่ยงที่ไม่ใช่ผลคูณ
         เมทริกซ์ใน HIF ถ่วงน้ำหนักความรุนแรงมากกว่าโอกาส
         คะแนน 8 เป็นได้ทั้งส้ม (รุนแรง4×โอกาส2) และเขียว (รุนแรง2×โอกาส4)
         ใช้สูตรคูณแล้วแบ่งช่วงจึงให้ผลผิดจากเอกสาร */
      else if (c.op === 'matrix') {
        const row = c.table && c.table[this.data[(c.of || [])[0]]];
        const col = Number(this.data[(c.of || [])[1]]);
        out[c.k] = (row && row[col - 1]) || '';
      }
    }
    return out;
  };

  /**
   * ฟอร์มนี้มีตัวเลขสรุปให้แสดงบนหัวไหม
   *   score จาก compute (FRAE รวมคะแนนความเสี่ยง) หรือ ui.headline (SDF ใช้ชั่วโมง FTL)
   * ใบที่ไม่มีทั้งสองอย่าง เช่น ASF DRC DRF ไม่ต้องมีแถบตัวเลข —
   * เคยขึ้น "0 คะแนนความเสี่ยงรวม" ซึ่งชวนให้เข้าใจว่าประเมินแล้วได้ศูนย์
   * ทั้งที่ใบนั้นไม่มีระบบคะแนนตั้งแต่แรก
   */
  FormKit.prototype.scored = function () {
    return !!(this.def.ui && this.def.ui.headline)
      || (this.def.compute || []).some(x => x.k === 'score' || x.op === 'sumScore');
  };

  /* gate ที่กำลังทำงานอยู่ตอนนี้ */
  FormKit.prototype.gates = function () {
    const ctx = this.ctx();
    return (this.def.gates || []).filter(g => evalCond(g.when, ctx));
  };
  FormKit.prototype.blocked = function () { return this.gates().some(g => g.level === 'stop'); };

  /**
   * ใบนี้ในรูปแบบที่พิมพ์ได้ — หัวข้อ ป้ายชื่อ ค่าที่อ่านออก และลายเซ็น
   *
   * ทำไมต้องสร้างที่นี่ ไม่ให้ตัวส่งออกไปประกอบเอง: ฝั่งโน้นได้แต่ `data`
   * ซึ่งเป็น { คีย์: ค่าดิบ } ไม่มีป้ายชื่อ ไม่มีลำดับ ไม่รู้ว่าช่องไหนถูกเงื่อนไขซ่อน
   * และไม่รู้ว่า 'S' แปลว่าอะไร PDF ที่ได้จึงเป็นตารางคีย์ดิบเรียงมั่ว
   * และลายเซ็นกลายเป็น base64 ยาวเหยียดกองอยู่กลางหน้า
   *
   * ที่นี่มีนิยามฟอร์ม ภาษาที่ผู้ใช้เลือก และเงื่อนไขครบอยู่แล้ว — เป็นที่เดียว
   * ที่ตอบได้ว่าใบนี้ "หน้าตาอย่างไร" จึงตอบให้เสร็จแล้วส่งไป
   *
   * ลายเซ็นแยกออกมาต่างหาก ไม่ปนกับแถวค่าอื่น เพราะมันคือสิ่งที่ทำให้เอกสารนี้
   * มีผล ไม่ใช่ค่าอีกช่องหนึ่ง
   */
  FormKit.prototype.docSpec = function (lang) {
    const lg = lang || this.lang;
    const ctx = this.ctx(), d = this.def;
    const label = o => L(o, lg);

    const sections = [];
    const signatures = [];

    (d.sections || []).forEach(sec => {
      if (!evalCond(sec.showIf, ctx)) return;
      const rows = [];
      (sec.fields || []).forEach(f => {
        if (f.type === 'static' || f.type === 'grid' || f.type === 'scan' || f.type === 'pull') return;
        if (!evalCond(f.showIf, ctx)) return;
        const v = this.data[f.k];

        if (f.type === 'sign') {
          // เก็บไว้ท้ายใบเสมอ แม้ยังไม่ได้เซ็น — ช่องลายเซ็นที่ว่างคือข้อมูล
          // ไม่ใช่ความว่างเปล่า คนตรวจต้องเห็นว่าใครยังไม่ได้ลงนาม
          signatures.push({
            label: this.labelOf(f, lg),
            image: (typeof v === 'string' && v.indexOf('data:image') === 0) ? v : '',
          });
          return;
        }
        rows.push({ label: this.labelOf(f, lg), type: f.type, value: this.showValue(f, v, lg) });
      });
      if (rows.length) sections.push({ title: label(sec.title), rows });
    });

    return { sections, signatures };
  };

  /** ค่าหนึ่งช่องในรูปแบบที่คนอ่านออก ไม่ใช่ค่าที่เครื่องเก็บ */
  FormKit.prototype.showValue = function (f, v, lang) {
    const lg = lang || this.lang;
    const label = o => L(o, lg);
    // ช่องติ๊กต้องบอกให้ชัดทั้งสองทาง — บนกระดาษ "ไม่ได้ติ๊ก" กับ "ไม่มีข้อมูล"
    // หน้าตาเหมือนกันหมดถ้าปล่อยว่าง แต่คนละความหมายกันคนละเรื่อง
    if (f.type === 'check') return v === true ? '☑' : '☐';
    if (v === undefined || v === null || v === '') return '';
    /* ไฟล์แนบ — ใบที่พิมพ์ออกมาต้องบอกว่าแนบอะไรไว้ ไม่ใช่ [object Object]
       ตัวไฟล์อยู่ใน Drive ของใบนั้น ชื่อไฟล์คือสิ่งที่ใช้ตามหาได้จริง */
    if (f.type === 'file') return (v && v.name) ? String(v.name) : '';
    if (f.type === 'attachments') return (Array.isArray(v) ? v : [])
      .map((it, i) => (it.no || i + 1) + '. ' + (it.name || it.url || '') + (it.url ? ' — ' + it.url : '')).join('\n');
    if (typeof v === 'boolean') return v ? '☑' : '☐';

    // ตารางติ๊ก — แสดงเฉพาะข้อที่ติ๊ก พร้อมผลของข้อนั้น
    if (f.type === 'checklist' && v && typeof v === 'object' && !Array.isArray(v)) {
      const on = (f.items || []).filter(it => v[it.id]).map(it => {
        const nm = label(it) || it.th || it.id;
        const opt = (f.opts || []).find(o => String(o.v) === String(v[it.id]));
        return (f.opts && f.opts.length > 1) ? nm + ' — ' + (opt ? label(opt.n) || opt.v : v[it.id]) : nm;
      });
      return on.length ? on.join('\n') + '  (' + on.length + '/' + (f.items || []).length + ')' : '';
    }

    // ตารางแถวซ้ำ — แถวว่างไม่ต้องพิมพ์ลงเอกสาร
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
      /* noText — คอลัมน์ที่ซ้ำกับคอลัมน์อื่น (โอกาส/ความรุนแรง อยู่ในรหัสระดับ 4C แล้ว)
         tag — ป้ายสั้นหน้าค่า ให้อ่านออกว่าระดับไหนเป็นก่อน/หลังมาตรการ */
      const ctx = this.ctx();
      const cols = (f.cols || []).filter(c => !c.noText && evalCond(c.showIf, ctx));
      return v.filter(r => r && Object.keys(r).some(k => String(r[k] || '').trim() !== ''))
        .map((r, i) => (i + 1) + '. ' + cols.map(c => (c.tag && String(r[c.k] || '').trim() !== '')
          ? L(c.tag, lg) + ' ' + r[c.k] : r[c.k])
          .filter(x => String(x || '').trim() !== '').join('  ·  '))
        .join('\n');
    }
    if (Array.isArray(v)) return v.join('  ·  ');
    if (f.opt) { const o = f.opt.find(x => String(x.v) === String(v)); if (o) return label(o.n) || o.v; }
    if (f.type === 'date') return String(v).split('-').reverse().join('/');
    return String(v);
  };

  /**
   * ข้อมูลที่จะบันทึกจริง — ตัดค่าของช่องที่เงื่อนไขซ่อนอยู่ออก
   *
   * ผู้กรอกเปลี่ยนใจได้ เช่น ASF เลือก "บินเดี่ยวกลางคืน" ติ๊กครบแล้วเปลี่ยนเป็น
   * "บินเดี่ยวครั้งแรก" — ส่วนกลางคืนหายไปจากจอ แต่ค่ายังค้างใน data
   * ถ้าบันทึกทั้งก้อน ใบที่ออกมาจะระบุว่าครูรับรองเกณฑ์กลางคืนไว้ ทั้งที่ไม่ได้รับรอง
   * เป็นเอกสารควบคุมที่ยืนยันสิ่งที่ไม่เคยเกิดขึ้น — ห้ามให้หลุดออกไป
   *
   * เก็บไว้ใน this.data ตามเดิม เพื่อให้สลับกลับมาแล้วค่าไม่หาย ตัดเฉพาะตอนบันทึก
   */
  FormKit.prototype.visibleData = function () {
    const ctx = this.ctx(), out = {};
    const keep = {};
    (this.def.sections || []).forEach(s => {
      if (!evalCond(s.showIf, ctx)) return;
      (s.fields || []).forEach(f => { if (evalCond(f.showIf, ctx)) keep[f.k] = true; });
    });
    Object.keys(this.data).forEach(k => {
      // คีย์ที่ไม่ใช่ฟิลด์ในนิยามฟอร์ม (ระบบใส่เอง) เก็บไว้เสมอ
      if (!this.fields[k] || keep[k]) out[k] = this.data[k];
    });
    return out;
  };

  /* ตรวจฟิลด์บังคับเฉพาะส่วนที่ party นี้รับผิดชอบ
     ส่ง secs มาได้เพื่อตรวจเฉพาะบางส่วน (ใช้นับตัวเลขค้างบนหัว tab) */
  FormKit.prototype.validate = function (secs) {
    const ctx = this.ctx(), miss = [];
    for (const s of secs || this.def.sections || []) {
      if (this.party && s.party !== this.party) continue;
      if (!evalCond(s.showIf, ctx)) continue;
      for (const f of s.fields || []) {
        if (!evalCond(f.showIf, ctx)) continue;
        const need = f.req || (f.reqIf && evalCond(f.reqIf, ctx));
        /* ตารางความเสี่ยง (riskmatrix) เก็บค่าในช่องแกนสองช่อง (of) ไม่ใช่ที่ f.k — ต้องดูทั้งสองช่อง
           ไม่งั้นกดเลือกแล้วยังขึ้นว่ายังไม่กรอกตลอด (HIF ผู้จัดการนิรภัยอนุมัติไม่ได้) */
        const v = f.type === 'riskmatrix' ? ((f.of || []).every(x => this.data[x] !== undefined && this.data[x] !== '' && this.data[x] !== null) ? 1 : '') : this.data[f.k];
        const empty = v === undefined || v === '' || v === null ||
                      (Array.isArray(v) && !v.length) ||
                      (f.type === 'checklist' && Object.keys(v || {}).length <
                        (f.items || []).length);
        if (need && empty) miss.push({ k: f.k, label: this.labelOf(f) });
      }
    }
    /* คอลัมน์บังคับของฝ่ายนี้ในตารางของฝ่ายอื่น (MOC: หลักฐานการปิดงาน) — ทุกแถวที่มีรายการต้องเติม
       ตารางทั้งตารางไม่ได้อยู่ในส่วนของฝ่ายนี้ วนข้างบนจึงไม่ได้ตรวจ */
    if (this.party) for (const s of secs || this.def.sections || []) {
      if (s.party === this.party || !evalCond(s.showIf, ctx)) continue;
      for (const f of s.fields || []) {
        if (f.type !== 'table' || !evalCond(f.showIf, ctx)) continue;
        const rows = Array.isArray(this.data[f.k]) ? this.data[f.k] : [];
        for (const c of f.cols || []) {
          if (c.party !== this.party || !c.req) continue;
          const blank = (r, k) => String(r[k] == null ? '' : r[k]).trim() === '';
          const n = rows.filter(r => r && (f.cols || []).some(x => !x.party && !blank(r, x.k)) && blank(r, c.k)).length;
          if (n) miss.push({ k: f.k, label: this.labelOf(f) + ' — ' + L(c.label, this.lang) + ' (' + n + ')' });
        }
      }
    }
    return miss;
  };

  /* ── แท็บ ──────────────────────────────────────────────
     ฟอร์มยาว ๆ อย่าง FRAE มี 40 ช่อง ถ้าเรียงหน้าเดียวต้องเลื่อนจนหลง
     แบ่งเป็นแท็บแล้วให้คะแนนรวมค้างอยู่บนหัวตลอด จะได้เห็นผลของทุกการติ๊ก */
  FormKit.prototype.filled = function (f) {
    if (f.type === 'riskmatrix') return (f.of || []).every(x => this.data[x] !== undefined && this.data[x] !== '' && this.data[x] !== null);
    const v = this.data[f.k];
    if (v === undefined || v === null || v === '') return false;
    if (Array.isArray(v)) return v.length > 0;
    if (f.type === 'checklist') return Object.keys(v || {}).length > 0;
    return true;
  };

  /* ช่องบังคับที่ยังว่าง จัดตามแท็บ — [{k, n, miss:[{k,label}]}] ใช้บอกผู้กรอกตอนกดส่ง */
  FormKit.prototype.missingByTab = function () {
    const tabs = this.tabs();
    if (!tabs) { const m = this.validate(); return m.length ? [{ k: '', n: '', miss: m }] : []; }
    return tabs.map(t => ({ k: t.k, n: t.n, miss: this.validate(t.secs) })).filter(t => t.miss.length);
  };
  /* กดส่งแล้วยังมีช่องบังคับว่าง — ทำเครื่องหมายทุกช่อง เปิดแท็บแรกที่ขาด เลื่อนไปช่องแรก */
  FormKit.prototype.showMissing = function (tabKey) {
    const groups = this.missingByTab();
    this.flagged = [].concat.apply([], groups.map(g => g.miss.map(m => m.k)));
    if (!this.flagged.length) { this.flagged = null; return 0; }
    const g = (tabKey && groups.find(x => x.k === tabKey)) || groups[0];
    if (g.k) this.tab = g.k;
    if (this._el) {
      this.render(this._el);
      const bad = this._el.querySelector('.fk-f.bad, .fk-row.bad');
      if (bad) bad.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return this.flagged.length;
  };

  /* ── ช่องที่ "คนที่เปิดหน้านี้" ต้องกรอก ────────────────────────
     ช่องบังคับในส่วนของฝ่ายตัวเอง + คอลัมน์บังคับของฝ่ายตัวเองในตารางของฝ่ายอื่น (MOC หลักฐานปิดงาน)
     ใช้ทำแถบเหลืองที่มุมกล่อง ป้ายจำนวนจุดบนแท็บ และบรรทัดสรุป — ทุกขั้นของทุกใบ (ผู้ส่ง · ผู้อนุมัติแต่ละลำดับ)
     ไม่มี party (หน้าดูใบ · ฟอร์มที่ไม่แยกฝ่าย) หรือ readonly = ไม่มีจุดของใคร */
  FormKit.prototype.mine = function (secs, ctx) {
    if (!this.party || this.readonly) return [];
    ctx = ctx || this.ctx();
    const miss = {};
    this.validate(secs).forEach(m => { miss[m.k] = true; });
    const out = [];
    (secs || this.def.sections || []).forEach(s => {
      if (!evalCond(s.showIf, ctx)) return;
      (s.fields || []).forEach(f => {
        if (!evalCond(f.showIf, ctx)) return;
        if (s.party === this.party) {
          if (['static', 'grid', 'scan', 'pull'].includes(f.type)) return;
          if (this.amend && (this.amendable(f) || f.amendSys)) return;   // ฉบับแก้ไข — ค่าเดิมมีอยู่แล้ว
          if (f.lockIf && evalCond(f.lockIf, ctx)) return;
          if (!(f.req || (f.reqIf && evalCond(f.reqIf, ctx)))) return;
          out.push({ k: f.k, done: !miss[f.k] });
        } else if (f.type === 'table' && (f.cols || []).some(c => c.party === this.party && c.req)) {
          out.push({ k: f.k, done: !miss[f.k] });
        }
      });
    });
    return out;
  };

  FormKit.prototype.mustSummary = function (tabs) {
    const tot = tabs.reduce((a, t) => a + (t.mineTot || 0), 0);
    if (!tot) return '';
    const left = tabs.reduce((a, t) => a + (t.mineLeft || 0), 0);
    const where = tabs.length < 2 ? '' : tabs.map((t, i) => t.mineLeft ? `${i + 1}. ${t.n} (${t.mineLeft})` : '').filter(Boolean).join(' · ');
    return `<div class="fk-mustsum${left ? '' : ' ok'}"><span class="sw" aria-hidden="true"></span>${esc(left
      ? T('mustSum', this.lang, tot, left) + (where ? ' — ' + where : '')
      : T('mustSumDone', this.lang, tot))}</div>`;
  };

  FormKit.prototype.tabs = function (ctx) {
    const defs = (this.def.ui && this.def.ui.tabs) || [];
    if (!defs.length) return null;
    ctx = ctx || this.ctx();
    const live = (this.def.sections || []).filter(s => evalCond(s.showIf, ctx));
    return defs.map(t => {
      const secs = live.filter(s => (s.tab || defs[0].k) === t.k)
        .filter(s => !(s.hideOthers && this.party && s.party !== this.party));
      let sc = 0, ans = 0, tot = 0;
      secs.forEach(s => (s.fields || []).forEach(f => {
        if (f.type === 'static' || f.type === 'grid' || f.type === 'scan' || f.type === 'pull' || !evalCond(f.showIf, ctx)) return;
        sc += fieldScore(f, this.data[f.k]);
        tot++;
        if (this.filled(f)) ans++;
      }));
      const miss = this.validate(secs).length;
      const mn = this.mine(secs, ctx);
      // สถานะที่หัวแท็บต้องบอกให้ตรง ไม่ใช่เขียวไว้ก่อน
      //   miss    ยังมีช่องบังคับว่าง        · warn  ตอบแล้วและมีคะแนน
      //   done    ตอบแล้วแต่ไม่มีคะแนน       · idle  ยังไม่ได้แตะเลย
      // miss เป็นสีแดงเฉพาะหลังกดส่งแล้ว (flagged) — ก่อนหน้านั้นเป็น todo สีเทา เพราะเปิดแท็บไหนก่อนก็ได้
      const st = miss ? (this.flagged ? 'miss' : 'todo') : !ans ? 'idle' : sc ? 'warn' : 'done';
      return { k: t.k, n: L(t, this.lang), secs: secs,
               score: sc, miss: miss, ans: ans, tot: tot, st: st,
               mineTot: mn.length, mineLeft: mn.filter(x => !x.done).length };
    }).filter(t => t.secs.length);
  };

  /* ระดับความเสี่ยงที่ใช้ระบายสี — เอาจาก gate ที่แรงที่สุดที่ทำงานอยู่ */
  FormKit.prototype.band = function () {
    const g = this.gates();
    const top = g.find(x => x.level === 'stop') || g.find(x => x.level === 'warn') || g[0];
    return { lv: top ? (top.level === 'info' ? 'ok' : top.level) : 'ok',
             n: top && top.short ? L(top.short, this.lang) : '' };
  };

  /* ── เรนเดอร์ ─────────────────────────────────────────── */

  /* แถวแบบกระชับ — ใช้กับช่องที่มีคะแนน จะได้ไม่กินความสูงช่องละ 3 บรรทัด
     คืน null เมื่อไม่เข้าเงื่อนไข ให้กลับไปใช้ตัวเรนเดอร์ปกติ */
  /* ป้ายของช่องหนึ่ง โดยคิด labelIf ให้แล้ว — ช่องเดียวกันแต่ความหมายต่างตามบริบท
     (FRAE: นักบินคนเดียวเห็น "ชื่อนักบิน (PIC)" · เที่ยวฝึกเห็น "ชื่อนักเรียน")
     ต้องผ่านที่นี่ทุกทาง ไม่งั้นบนจอเป็นป้ายหนึ่ง ในใบที่พิมพ์ออกมาเป็นอีกป้าย */
  FormKit.prototype.labelOf = function (f, lang) {
    const alt = (f.labelIf || []).find(x => evalCond(x.when, this.ctx()));
    return L(alt ? alt.label : f.label, lang || this.lang);
  };

  FormKit.prototype.row = function (f) {
    if (!(this.def.ui && this.def.ui.compact) || !f.score) return null;
    const v = this.data[f.k];
    const ro = this.readonly || (this.party && f.__sec.party !== this.party);
    const dis = ro ? ' aria-disabled="true"' : '';
    const flag = (this.flagged || []).indexOf(f.k) >= 0 ? ' bad' : '';
    const lab = esc(this.labelOf(f));

    if (f.type === 'check' && typeof f.score === 'number') {
      return `<div class="fk-row chk${flag}${this._mineMap && this._mineMap[f.k] ? ' fk-mine' + (this._mineMap[f.k].done ? ' ok' : '') : ''}" data-fk="${esc(f.k)}" data-toggle="${esc(f.k)}"
        role="checkbox" aria-checked="${!!v}" tabindex="${ro ? -1 : 0}"${dis}>
        <span class="box"></span><span class="t">${lab}</span>
        <span class="pt">${f.score}</span></div>`;
    }
    if ((f.type === 'select' || f.type === 'scale') && typeof f.score === 'object') {
      const opts = (f.opt || []).map(o =>
        `<button type="button" class="fk-opt" data-k="${esc(f.k)}" data-v="${esc(o.v)}"
           aria-pressed="${v == o.v}"${ro ? ' disabled' : ''}>${esc(L(o.n, this.lang) || o.v)}
           <em>${f.score[o.v] || 0}</em></button>`).join('');
      return `<div class="fk-row col${flag}${this._mineMap && this._mineMap[f.k] ? ' fk-mine' + (this._mineMap[f.k].done ? ' ok' : '') : ''}" data-fk="${esc(f.k)}">
        <span class="t">${lab}${f.req ? ' <span style="color:var(--red-500)">*</span>' : ''}</span>
        <div class="fk-opts sm">${opts}</div></div>`;
    }
    return null;
  };

  FormKit.prototype.field = function (f) {
    const v = this.data[f.k];
    /* lockIf — ช่องที่ค่ามาจากผู้ดูแล (อัตราค่าตอบแทนรายคนของ MRF) ผู้กรอกแก้ไม่ได้
       ผู้ตรวจสอบในขั้นถัดไปยังเห็นค่าเดิม ไม่ได้ซ่อน */
    const ro = this.readonly || (this.party && f.__sec.party !== this.party)
      || !!(f.lockIf && evalCond(f.lockIf, this.ctx()));
    const dis = ro ? ' disabled' : '';
    const id = 'fk_' + f.k;
    /* ป้ายที่เปลี่ยนตามคำตอบข้ออื่น — ช่องเดียวกันแต่ความหมายต่างตามบริบท
       EFC ช่องชั่วโมง: หลักสูตรภาคพื้นคือชั่วโมงเรียน ภาคอากาศคือชั่วโมงบิน
       ถ้าใช้ป้ายเดียวกันทั้งสองแบบ คนอ่านเอกสารจะเข้าใจผิดว่าเป็นชั่วโมงอะไร
       ใช้ป้ายแรกที่เงื่อนไขเป็นจริง ไม่มีตรงก็ใช้ label ปกติ */
    const lab = this.labelOf(f);
    const star = f.star ? ' <span class="star" title="safety-critical">★</span>' : '';
    let body = '';

    switch (f.type) {
      /* {คีย์} ในข้อความจะถูกแทนด้วยค่าที่กรอกไว้
         ใช้เมื่อคำอธิบายต้องอ้างถึงสิ่งที่ผู้ใช้เลือก เช่นแท็บรายวิชาของ EFC
         ต้องบอกว่ากำลังรายงานหลักสูตรไหน ไม่งั้นเห็นแต่รายชื่อวิชาลอย ๆ
         ยังไม่มีค่า = แทนด้วย — ไม่ปล่อยให้ {course} โผล่ให้ผู้ใช้เห็น */
      case 'static': {
        const raw = L(f.text || f.label, this.lang);
        const ctx = Object.assign({}, this.data, this.computed());
        const txt = esc(fillText(raw, ctx));
        /* fold = คำอธิบายยาวที่อ่านเฉพาะตอนสงสัย — พับไว้ ไม่กินที่ทุกครั้งที่เปิดแท็บ */
        if (f.fold) return `<div class="fk-f"><details class="fk-fold"><summary>${esc(L(f.fold, this.lang))}</summary>
          <div class="fk-static">${txt}</div></details></div>`;
        return `<div class="fk-f"><div class="fk-static">${txt}</div></div>`;
      }

      /* ตารางตัวเลขที่ระบบคิดให้ (อ่านอย่างเดียว) — แถวคือรายการ คอลัมน์คือกลุ่ม
         MRF ส่วนที่ 3: ค่าบิน/เดินทาง/เบี้ยเลี้ยง × ภารกิจ D0507/BSC เห็นทั้งก้อนในตารางเดียว
         แทนประโยคยาวที่ต้องอ่านทีละคำ
           head  [ป้ายคอลัมน์…]  rows [{label, cells:[ข้อความ…], cellsEn?, cls: sub|tot, showIf}]
           ในช่อง: บรรทัดแรก = ตัวเลขหลัก บรรทัดถัดไป (\n) = ที่มา ตัวเล็ก
           บรรทัดแรกเป็นศูนย์/ว่าง → แสดง – ช่องเดียว (ไม่มีรายการนี้) ยกเว้นแถวรวม */
      case 'grid': {
        const ctx = Object.assign({}, this.data, this.computed());
        const zero = t => { const x = String(t).trim(); return !x || x === '—' || /^0(\.0+)?$/.test(x.replace(/,/g, '')); };
        const head = (f.head || []).map((h, j) => `<th${j ? ' class="n"' : ''}>${esc(L(h, this.lang))}</th>`).join('');
        const rows = (f.rows || []).filter(r => evalCond(r.showIf, ctx)).map(r => {
          const cells = (this.lang === 'en' && r.cellsEn) ? r.cellsEn : (r.cells || []);
          return `<tr class="${esc(r.cls || '')}"><th>${esc(L(r.label, this.lang))}</th>${cells.map(c => {
            const lines = String(c || '').split('\n').map(x => fillText(x, ctx));
            if (!c || (zero(lines[0]) && !r.cls)) return '<td class="n z">–</td>';
            return `<td class="n"><b>${esc(lines[0])}</b>${lines.slice(1).map(x => `<small>${esc(x)}</small>`).join('')}</td>`;
          }).join('')}</tr>`;
        }).join('');
        return `<div class="fk-f fk-gridf">${lab ? `<label>${esc(lab)}</label>` : ''}<div class="fk-tw">
          <table class="fk-grid"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
      }

      /* ถ่ายรูปเอกสารแล้วกรอกให้ — ปุ่มลัด ไม่ใช่ช่องเก็บข้อมูล ใบที่ส่งไม่มีค่าของฟิลด์นี้
         map บอกว่าค่าที่อ่านได้ (name · dob · docNo) ไปลงช่องไหนของใบนี้
         รูปไม่ถูกเก็บและไม่ถูกส่งขึ้นระบบ — ดูเหตุผลใน assets/idscan.js
         ผู้อ่านอย่างเดียว (ผู้อนุมัติ · หน้าดูใบ) ไม่ต้องเห็นปุ่มนี้ */
      case 'scan': {
        if (ro) return '';
        const note = L(f.note, this.lang) || (this.lang === 'en'
          ? 'The photo is read on your device and discarded at once — no image of your ID or passport is uploaded, stored, or attached to this record.'
          : 'ระบบอ่านรูปในเครื่องของท่านแล้วทิ้งทันที — ไม่ส่งรูปขึ้นระบบ ไม่เก็บภาพบัตรประชาชนหรือหนังสือเดินทางไว้ที่ใด และไม่แนบไปกับใบนี้');
        return `<div class="fk-f fk-scan">
          <button type="button" class="fk-scan-b" data-scanb="${esc(f.k)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 9a2 2 0 0 1 2-2h2l1.2-1.8A2 2 0 0 1 9.9 4h4.2a2 2 0 0 1 1.7.9L17 7h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <circle cx="12" cy="13" r="3.2"/></svg>
            <span>${esc(lab)}</span></button>
          <p class="fk-scan-note">${esc(note)}</p></div>`;
      }

      /* ดึงข้อมูลจากระบบอื่นมาเติม — ปุ่มลัด ไม่ใช่ช่องเก็บข้อมูล (เหมือน scan)
         เลือกเดือนแล้วกด หน้าที่เรียก (opts.pull) ต่อระบบต้นทางแล้วคืนค่าที่จะเติม
         ผลและคำเตือนแสดงใต้ปุ่ม เพื่อให้ผู้กรอกเห็นว่าอะไรถูกเติม อะไรไม่ได้นับ */
      case 'pull': {
        if (ro) return '';
        /* monthFrom = ใช้เดือนจากช่องเดือน / ปี ของใบ ไม่มีตัวเลือกเดือนแยกที่ปุ่ม
           ใบเดียวจึงไม่มีสองเดือนที่ขัดกัน */
        if (f.monthFrom) {
          const iso = monthIso(monthParse(this.data[f.monthFrom]));
          const mf = this.fields[f.monthFrom], ml = mf ? this.labelOf(mf) : f.monthFrom;
          return `<div class="fk-f fk-pull" data-fk="${esc(f.k)}">
          <label>${esc(lab)}</label>${f.hint ? `<p class="hint">${esc(L(f.hint, this.lang))}</p>` : ''}
          <div class="fk-pull-row"><input type="hidden" data-pullm="${esc(f.k)}" value="${esc(iso)}">
            <button type="button" class="fb" data-pullb="${esc(f.k)}"${iso ? '' : ' disabled'}>${esc(L(f.button, this.lang) || (this.lang === 'en' ? 'Fetch' : 'ดึงข้อมูล'))}${
              iso ? ' — ' + esc(this.data[f.monthFrom]) : ''}</button>${
              iso ? '' : `<span class="hint" style="margin:0 0 0 8px">${esc((this.lang === 'en' ? 'Choose ' : 'เลือก ') + ml + (this.lang === 'en' ? ' first' : ' ก่อน'))}</span>`}</div>
          <div class="fk-pull-msg">${this._pullMsg[f.k] || ''}</div></div>`;
        }
        const mo = this._pullMonth || (() => { const d = new Date(); d.setMonth(d.getMonth() - 1);
          return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
        return `<div class="fk-f fk-pull" data-fk="${esc(f.k)}">
          <label>${esc(lab)}</label>${f.hint ? `<p class="hint">${esc(L(f.hint, this.lang))}</p>` : ''}
          <div class="fk-pull-row"><input type="month" data-pullm="${esc(f.k)}" value="${esc(mo)}">
            <button type="button" class="fb" data-pullb="${esc(f.k)}">${esc(L(f.button, this.lang) || (this.lang === 'en' ? 'Fetch' : 'ดึงข้อมูล'))}</button></div>
          <div class="fk-pull-msg">${this._pullMsg[f.k] || ''}</div></div>`;
      }

      /* ไฟล์แนบ — ใช้เมื่อผลลัพธ์ออกมาจากระบบอื่นแล้ว ไม่ต้องกรอกซ้ำทีละหัวข้อ
         เก็บเฉพาะข้อมูลย่อของไฟล์ (id ชื่อ ขนาด) ตัวไฟล์ขึ้นไปอยู่ Drive ทันทีที่เลือก
         อัปโหลดตอนเลือกไม่ใช่ตอนกดส่ง เพราะถ้าไฟล์ใหญ่หรือเน็ตหลุด
         คนกรอกต้องรู้ตั้งแต่ตอนนั้น ไม่ใช่ตอนกดส่งแล้วเสียงานทั้งใบ */
      /* ตารางความเสี่ยง — กดช่องเดียวตั้งได้ทั้งโอกาสและความรุนแรง
         ของเดิมเลือกตัวเลข 1–5 สองช่องแยกกัน คนกรอกจึงไม่เห็นว่าตัวเองอยู่ตรงไหน
         ของตาราง และไม่เห็นว่าขยับหนึ่งช่องแล้วข้ามจากเหลืองเป็นแดง
         ICAO Doc 9859 ใช้ตารางสีเป็นภาพหลักของการประเมินความเสี่ยง ไม่ใช่ผลคูณ */
      case 'riskmatrix': {
        const rows = f.rows || 5, cols = f.cols || 5;
        const kx = f.of && f.of[0], ky = f.of && f.of[1];   // [แกนนอน, แกนตั้ง]
        const vx = this.data[kx], vy = this.data[ky];
        const lvl = this.computed()[f.level] || '';
        const cls = { H: 'rm-h', A: 'rm-a', L: 'rm-l' };
        let g = '<div class="fk-rm"><table><tbody>';
        for (let y = rows; y >= 1; y--) {
          g += `<tr><th>${esc(L(f.yLab, this.lang) || '')} ${y}</th>`;
          for (let x = 1; x <= cols; x++) {
            const lv = (f.table && f.table[String(y)] || [])[x - 1] || '';
            const on = String(vx) === String(x) && String(vy) === String(y);
            g += `<td><button type="button" class="rm ${cls[lv] || ''}${on ? ' on' : ''}"
              data-rm="${esc(f.k)}" data-x="${x}" data-y="${y}"
              aria-pressed="${on}"${ro ? ' disabled' : ''}>${esc(lv)}</button></td>`;
          }
          g += '</tr>';
        }
        g += '<tr><th></th>';
        for (let x = 1; x <= cols; x++) g += `<td class="rm-x">${x}</td>`;
        g += '</tr></tbody></table>'
          + `<p class="rm-ax">${esc(L(f.xLab, this.lang) || '')} →</p></div>`;
        body = g + (vx && vy
          ? `<p class="rm-out"><b>${esc(L(f.pick, this.lang) || '')}</b> ${esc(vy)} × ${esc(vx)}
             = <b>${esc(String(Number(vx) * Number(vy)))}</b> · ${esc(lvl)}</p>` : '');
        break;
      }

      case 'file': {
        const at = v && v.id ? v : null;
        body = `<div class="fk-file" data-fk="${esc(f.k)}">
          ${at ? `<div class="fk-file-has">
              <a href="${esc(at.url || '#')}" target="_blank" rel="noopener">${esc(at.name)}</a>
              <span class="sz">${fileSize(at.size)}</span>
              ${ro ? '' : `<button type="button" class="fk-file-x" data-fx="${esc(f.k)}">${
                this.lang === 'en' ? 'Remove' : 'เอาออก'}</button>`}
            </div>`
            : ro ? `<span class="fk-file-none">${this.lang === 'en' ? 'No file' : 'ยังไม่มีไฟล์'}</span>`
            : `<label class="fk-file-pick">
                 <input type="file" data-fu="${esc(f.k)}" hidden${f.accept ? ` accept="${esc(f.accept)}"` : ''}>
                 <span>${this.lang === 'en' ? 'Choose file' : 'เลือกไฟล์'}</span>
               </label>`}
          <div class="fk-file-msg" data-fm="${esc(f.k)}"></div>
        </div>`;
        break;
      }

      /* เอกสารแนบหลายรายการ — ลิงก์ (URL) หรือไฟล์ที่อัปโหลดขึ้น Drive ของใบนั้น
         ค่าเป็น [{kind:'file'|'url', name, url, id?, size?, mime?, dir?, by?, at?}]
         ผู้อนุมัติเห็นในกล่องด้านข้าง (FormKit.viewer) เลือกดูทีละไฟล์และขยายเต็มจอได้ */
      case 'attachments': {
        const items = Array.isArray(v) ? v : [];
        const en = this.lang === 'en';
        const list = items.length ? `<ol class="fk-att-list">${items.map((it, ix) => `<li>
            <span class="ic">${it.kind === 'url' ? ICON_LINK : ICON_FILE}</span>
            <a href="${esc(it.url || '#')}" target="_blank" rel="noopener">${esc(it.name || it.url || '')}</a>
            ${it.size ? `<span class="sz">${fileSize(it.size)}</span>` : ''}
            ${ro ? '' : `<button type="button" class="fk-file-x" data-attx="${esc(f.k)}" data-ix="${ix}">${en ? 'Remove' : 'เอาออก'}</button>`}
          </li>`).join('')}</ol>`
          : `<span class="fk-file-none">${en ? 'No attachments' : 'ยังไม่มีเอกสารแนบ'}</span>`;
        body = `<div class="fk-att" data-fk="${esc(f.k)}">${list}${ro ? '' : `
          <div class="fk-att-add">
            <input type="url" data-atturl="${esc(f.k)}" placeholder="https://…" aria-label="URL">
            <input type="text" data-attnm="${esc(f.k)}" placeholder="${en ? 'Title (optional)' : 'ชื่อเอกสาร (ไม่บังคับ)'}" aria-label="${en ? 'Title' : 'ชื่อเอกสาร'}">
            <button type="button" class="fk-file-x" data-attadd="${esc(f.k)}">${en ? 'Add link' : 'เพิ่มลิงก์'}</button>
            <label class="fk-file-pick">
              <input type="file" data-attfu="${esc(f.k)}" hidden multiple${f.accept ? ` accept="${esc(f.accept)}"` : ''}>
              <span>${en ? 'Upload files' : 'อัปโหลดไฟล์'}</span>
            </label>
          </div>`}
          <div class="fk-file-msg" data-fm="${esc(f.k)}"></div>
        </div>`;
        break;
      }

      /* เดือน / ปี — เลือกจากเมนูสองอัน ไม่ให้พิมพ์เอง ได้รูปแบบเดียวทุกใบ
         ไม่ใช้ <input type="month"> เพราะ Safari บน Mac แสดงเป็นช่องพิมพ์ธรรมดา */
      case 'month': {
        const pv = monthParse(v), tmp = (this._monthTmp || {})[f.k] || {};
        const selM = pv ? pv.m : (tmp.m || ''), selY = pv ? pv.y : (tmp.y || '');
        const now = new Date().getFullYear();
        const ys = []; for (let y = now + 1; y >= now - 3; y--) ys.push(y);
        if (selY && ys.indexOf(+selY) < 0) ys.push(+selY);
        const names = this.lang === 'en' ? MON_EN : MON_TH;
        body = `<div class="fk-month">
          <select id="${id}" data-mk="${esc(f.k)}" data-mp="m"${dis}>
            <option value="">${esc(this.lang === 'en' ? 'Month' : 'เดือน')}</option>${
            names.map((n, i) => `<option value="${i + 1}"${+selM === i + 1 ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
          <select data-mk="${esc(f.k)}" data-mp="y"${dis}>
            <option value="">${esc(this.lang === 'en' ? 'Year' : 'ปี')}</option>${
            ys.map(y => `<option value="${y}"${+selY === y ? ' selected' : ''}>${y}</option>`).join('')}</select></div>`;
        if (v && !pv) body += `<p class="fk-soft">${esc((this.lang === 'en' ? 'Previously typed: ' : 'ค่าเดิมที่พิมพ์ไว้: ') + v)}</p>`;
        break;
      }

      case 'textarea':
        body = `<textarea id="${id}" data-k="${esc(f.k)}"${this.lists(f) ? ' data-list="1"' : ''}${dis}>${esc(v || '')}</textarea>`;
        if (!ro && this.lists(f)) body = `<div class="fk-ta">${listBar(this.lang)}${body}</div>`;
        break;

      case 'select':
        /* menu:true = เรนเดอร์เป็นเมนูดึงลงแทนแถวปุ่ม
           แถวปุ่มอ่านง่ายเมื่อมีไม่กี่ตัวเลือก แต่พังเมื่อมีเป็นสิบเป็นร้อย
           (เลขสำเนาควบคุมของ DRC มี 99 ตัวเลือก) — ตั้งเองในนิยามฟอร์ม
           ไม่ใช่ตัดสินจากจำนวนตัวเลือก ฟอร์มที่ทำไว้แล้วจะได้ไม่เปลี่ยนหน้าตาเอง */
        if (f.menu) {
          body = `<select id="${id}" data-k="${esc(f.k)}"${dis}>`
            + `<option value=""${v == null || v === '' ? ' selected' : ''}>${
                 esc(f.req ? T('choose', this.lang) : '—')}</option>`
            + (f.opt || []).map(o =>
                `<option value="${esc(o.v)}"${v == o.v ? ' selected' : ''}>${
                  esc(L(o.n, this.lang) || o.v)}</option>`).join('')
            + `</select>`;
          break;
        }
        body = `<div class="fk-opts">` + (f.opt || []).map(o =>
          `<button type="button" class="fk-opt" data-k="${esc(f.k)}" data-v="${esc(o.v)}"
             aria-pressed="${v == o.v}"${dis}>${esc(L(o.n, this.lang) || o.v)}</button>`).join('') + `</div>`;
        break;

      case 'multi': {
        const arr = Array.isArray(v) ? v : [];
        body = `<div class="fk-opts">` + (f.opt || []).map(o =>
          `<button type="button" class="fk-opt" data-multi="${esc(f.k)}" data-v="${esc(o.v)}"
             aria-pressed="${arr.includes(o.v)}"${dis}>${esc(L(o.n, this.lang) || o.v)}</button>`).join('') + `</div>`;
        break;
      }

      case 'check':
        body = `<div class="fk-opts"><button type="button" class="fk-opt" data-toggle="${esc(f.k)}"
          aria-pressed="${!!v}"${dis}>${esc(L(f.on, this.lang) || T('yes', this.lang))}</button></div>`;
        break;

      case 'scale':
        body = `<div class="fk-opts">` + (f.opt || []).map(o =>
          `<button type="button" class="fk-opt" data-k="${esc(f.k)}" data-v="${esc(o.v)}"
             aria-pressed="${v == o.v}"${dis}>${esc(L(o.n, this.lang) || o.v)}</button>`).join('') + `</div>`;
        break;

      case 'grade': {
        const mx = f.max || 5;
        body = `<div class="fk-grade">` + Array.from({ length: mx }, (_, i) => i + 1).map(n =>
          `<button type="button" data-k="${esc(f.k)}" data-v="${n}"
             aria-pressed="${Number(v) === n}"${dis}>${n}</button>`).join('') + `</div>`;
        break;
      }

      case 'checklist': {
        const st = v || {};
        /* ตารางให้คะแนน — หัวข้อเป็นแถว ตัวเลือกเป็นคอลัมน์
           จำนวนคอลัมน์ตั้งได้: FTR ใช้ 3 (ผ่าน/ไม่ผ่าน/ไม่ได้ทดสอบ)
           EFC ใช้ 2 · SEF กับ EFM ใช้ 6 (Excellent…N/A) ตามที่กระดาษวางไว้
           ไม่ระบุ = S/U/NA แบบเดิม ฟอร์มที่ทำไว้ก่อนหน้าจึงไม่ต้องแก้ */
        const cols = f.opts || [{ v: 'S' }, { v: 'U' }, { v: 'NA' }];
        /* score: true — มีช่องกรอกคะแนนต่อหัวข้อด้วย (EFC เอาคะแนนรายวิชามาจาก TrainHub)
           เก็บแยกคีย์ <k>__score เพื่อไม่ให้ปนกับผลผ่าน/ไม่ผ่านที่ผูกกับช่องติ๊กบนกระดาษ
           ปนกันเมื่อไร ตัวสร้าง token จะแยกไม่ออกว่าอันไหนคือช่อง ☐ */
        const sc = f.score ? (this.data[f.k + '__score'] || {}) : null;
        body = (f.items || []).map(it => `
          <div class="fk-item${f.score ? ' has-score' : ''}">
            <span class="txt">${it.id && !f.hideIds ? `<span class="id">${esc(it.id)}</span>` : ''}${esc(L(it, this.lang) || it.th || '')}
              ${it.how ? `<span class="how">${esc(it.how)}</span>` : ''}</span>
            ${it.how ? `<button type="button" class="fk-how" data-how="${esc(it.id)}"
                 aria-expanded="false" aria-label="${esc(this.lang === 'en' ? 'How to check' : 'วิธีตรวจ')}">i</button>` : ''}
            ${f.score ? `<input class="fk-score" type="number" inputmode="decimal"
                 data-sc="${esc(f.k)}" data-item="${esc(it.id)}"
                 value="${sc[it.id] == null ? '' : esc(sc[it.id])}"
                 placeholder="${esc(f.scorePh || (this.lang === 'en' ? 'Score' : 'คะแนน'))}"
                 ${f.scoreMax != null ? `max="${esc(f.scoreMax)}"` : ''} min="0"${dis}>` : ''}
            <span class="fk-suna${cols.length > 3 ? ' many' : ''}">${cols.map(c =>
              `<button type="button" data-cl="${esc(f.k)}" data-item="${esc(it.id)}" data-v="${esc(c.v)}"
                 aria-pressed="${st[it.id] === c.v}"${dis}>${esc(c.n ? L(c.n, this.lang) : c.v)}</button>`).join('')}</span>
          </div>`).join('');
        break;
      }

      case 'sign':
        body = `<div class="fk-signwrap"><canvas class="fk-sign" data-sign="${esc(f.k)}"></canvas>
          ${ro ? '' : `<button type="button" class="fb sm" data-clearsign>${esc(T('clearSign', this.lang))}</button>`}</div>`;
        break;

      /* แถวซ้ำ — DRC รายการเอกสารที่รับ · MOC แผนดำเนินการ
         ค่าเก็บเป็น array ของ object ทุกแถวมีคีย์ตาม cols[].k
         แถวว่างทั้งแถวไม่นับเป็นข้อมูล ตอนส่งออกจึงไม่กินบรรทัดในเอกสาร */
      case 'table': {
        const cols = f.cols || [];
        const rows = tableRows(f, v, ro);
        /* risk = ตารางสีในแถว — กดช่องสีช่องเดียวได้ทั้งโอกาส ความรุนแรง และระดับ
           ใช้กับตารางอันตรายหลายรายการ (MOC) ที่ riskmatrix ตัวเดียวทั้งใบใช้ไม่ได้
           สามคอลัมน์ยังเก็บแยกกันเหมือนเดิม PDF จึงลงช่องของกระดาษได้ตามเดิม
           แกนและสีมาจากนิยามฟอร์มทั้งหมด (MOC ใช้ Risk Tolerability Matrix ของ OMM)
             rows  แกนตั้ง บนลงล่าง  [{v, n}]   → เก็บใน rowKey
             cols  แกนนอน ซ้ายไปขวา [{v, n}]   → เก็บใน colKey
             cells { rowV: [zone…] }            zones { zone: { n, cls } } → level */
        /* ตารางหนึ่งมีตารางสีได้หลายชุด (risk เป็น array) — MOC Rev 01 ประเมินก่อนมาตรการ
           แล้วประเมินอีกครั้งหลังมาตรการ (residual) ว่าความเสี่ยงลดลงไประดับใด
           ชุดที่มี showIf ไม่ผ่าน (ใบ Rev 00 ที่ไม่เคยถามข้อนั้น) ซ่อนทั้งชุด ไม่ขึ้นว่า "ยังไม่ได้ประเมิน" */
        const ctx = this.ctx();
        const rks = riskSets(f).filter(r => evalCond(r.showIf, ctx));
        const hidden = riskSets(f).filter(r => rks.indexOf(r) < 0)
          .reduce((a, r) => a.concat([r.rowKey, r.colKey, r.level]), []);
        const rkOf = k => rks.find(r => [r.rowKey, r.colKey, r.level].indexOf(k) >= 0) || null;
        const rkFirst = r => cols.map(c => c.k).find(k => [r.rowKey, r.colKey, r.level].indexOf(k) >= 0);
        /* คอลัมน์ของอีกฝ่าย (party) — MOC Rev 01: หลักฐานการปิดงานในแผนการดำเนินการ
           ผู้จัดการนิรภัยเติมตอนปิดงาน หลัง ACM อนุมัติแล้ว ทั้งที่ตารางเป็นของผู้เสนอ
           ฝ่ายอื่นเห็นคอลัมน์นี้แบบอ่านอย่างเดียว และซ่อนไว้ระหว่างที่ยังไม่มีใครเติม
           ผู้เสนอจะได้ไม่เห็นช่องว่างที่ชวนให้เข้าใจว่าต้องกรอกตอนส่ง */
        const colMine = c => !this.readonly && !!this.party && c.party === this.party;
        const colRo = c => c.party ? !colMine(c) : ro;
        const vcols = cols.filter(c => hidden.indexOf(c.k) < 0)
          .filter(c => !c.party || colMine(c) || (Array.isArray(v) && v.some(r => r && String(r[c.k] == null ? '' : r[c.k]).trim() !== '')));
        /* riskOne — ทุกชุดใช้ตารางสีตารางเดียวในแถว (MOC Rev 01) กรอบของแต่ละชุดคนละแบบ
           มีเลข ①② ในช่องด้วย เพราะพื้นช่องเป็นสีอยู่แล้ว สีกรอบอย่างเดียวกลืนและคนตาบอดสีอ่านไม่ได้
           ปุ่มเหนือตารางบอกว่ากำลังกดชุดไหน ค่ายังเก็บแยกชุดละสามคอลัมน์เหมือนเดิม กระดาษไม่ต้องเปลี่ยน */
        const one = !!f.riskOne && rks.length > 1;
        const head = vcols.map(c => {
          const rk = rkOf(c.k);
          if (one && rk && rk !== rks[0]) return '';
          if (one && rk && c.k === rkFirst(rk))
            return `<th colspan="3" class="fk-trk-h">${esc(L(f.riskHead, this.lang) || L(rk.head, this.lang) || '')}</th>`;
          if (rk && c.k === rkFirst(rk))
            return `<th colspan="3" class="fk-trk-h">${esc(L(rk.head, this.lang) || '')}</th>`;
          if (rk) return '';
          return `<th${c.w ? ` style="width:${esc(c.w)}"` : ''}>${esc(L(c.label, this.lang))}</th>`;
        }).join('');
        const rkZone = (rk, rv, cv) => {
          const ci = (rk.cols || []).findIndex(c => String(c.v) === String(cv));
          return ci < 0 ? '' : ((rk.cells || {})[String(rv)] || [])[ci] || '';
        };
        const rkCell = (rk, ix, row, ri) => {
          const vr = row[rk.rowKey], vc = row[rk.colKey];
          let g = `<div class="fk-trk"><table><thead><tr><th></th>`
            + (rk.cols || []).map(c => `<th title="${esc(L(c.n, this.lang) || '')}">${esc(c.v)}</th>`).join('')
            + `</tr></thead><tbody>`;
          (rk.rows || []).forEach(r => {
            g += `<tr><th title="${esc(L(r.n, this.lang) || '')}">${esc(r.v)}</th>`;
            (rk.cols || []).forEach(c => {
              const z = rkZone(rk, r.v, c.v), zn = (rk.zones || {})[z] || {};
              const on = String(vr) === String(r.v) && String(vc) === String(c.v);
              g += `<td><button type="button" class="rm z-${esc(zn.cls || z)}${on ? ' on' : ''}"
                data-trk="${esc(f.k)}" data-rki="${ix}" data-tr="${ri}" data-r="${esc(r.v)}" data-c="${esc(c.v)}"
                title="${esc(r.v + c.v + ' · ' + (L(r.n, this.lang) || '') + ' × ' + (L(c.n, this.lang) || '') + ' · ' + (L(zn.n, this.lang) || ''))}"
                aria-label="${esc((L(rk.tag, this.lang) || '') + ' ' + r.v + c.v)}" aria-pressed="${on}"${ro ? ' disabled' : ''}></button></td>`;
            });
            g += '</tr>';
          });
          g += `</tbody></table>`;
          const z = rkZone(rk, vr, vc), zn = (rk.zones || {})[z];
          if (zn) {
            const rn = (rk.rows || []).find(r => String(r.v) === String(vr)) || {};
            const cn = (rk.cols || []).find(c => String(c.v) === String(vc)) || {};
            g += `<p class="fk-trk-out z-${esc(zn.cls || z)}"><b>${esc(String(vr) + vc)}</b> · ${
              esc(L(rn.n, this.lang) || '')} × ${esc(L(cn.n, this.lang) || '')}<br><b>${esc(L(zn.n, this.lang))}</b></p>`;
          } else if (vr || vc || row[rk.level]) {
            g += `<p class="fk-trk-out">${esc([vr, vc, row[rk.level]].filter(Boolean).join(' · '))}</p>`;
          } else {
            g += `<p class="fk-trk-out none">${esc(L(rk.pick, this.lang) || '')}</p>`;
          }
          return `<td colspan="3" class="fk-trk-td">${g}</div></td>`;
        };
        this._rkMode = this._rkMode || {};
        const zoneRank = (rk, row) => Object.keys(rk.zones || {}).indexOf(rkZone(rk, row[rk.rowKey], row[rk.colKey]));
        const rkOneCell = (row, ri) => {
          const key = f.k + ':' + ri;
          /* needs — ชุดนี้กดได้เมื่อช่องที่ระบุในแถวมีข้อความแล้ว
             (② หลังมาตรการ ประเมินได้เมื่อเขียนมาตรการลดความเสี่ยงแล้วเท่านั้น) */
          const ok = r => !r.needs || String(row[r.needs] == null ? '' : row[r.needs]).trim() !== '';
          let mode = this._rkMode[key];
          if (mode == null) mode = rks.findIndex(r => !row[r.level] && ok(r));
          if (mode < 0 || mode >= rks.length || !ok(rks[mode])) mode = 0;
          const base = rks[0];
          let g = `<div class="fk-trk fk-trk1">`;
          if (!ro) g += `<div class="fk-trk-mode" role="group">` + rks.map((r, i) =>
            `<button type="button" class="fb sm mk${i}${i === mode ? ' on' : ''}" data-rkmode="${esc(f.k)}" data-tr="${ri}"
              data-rki="${i}" aria-pressed="${i === mode}"${ok(r) ? '' : ` disabled title="${esc(L(r.needsMsg, this.lang) || '')}"`}>${
              esc(L(r.mark, this.lang) || String(i + 1))} ${esc(L(r.tag, this.lang) || '')}</button>`).join('') + `</div>`
            + rks.filter(r => !ok(r) && r.needsMsg).map(r =>
              `<p class="fk-trk-need" data-need="${esc(f.k)}:${ri}">${esc(L(r.needsMsg, this.lang))}</p>`).join('');
          g += `<table><thead><tr><th></th>`
            + (base.cols || []).map(c => `<th title="${esc(L(c.n, this.lang) || '')}">${esc(c.v)}</th>`).join('')
            + `</tr></thead><tbody>`;
          const act = rks[mode], ai = riskSets(f).indexOf(act);
          (base.rows || []).forEach(r => {
            g += `<tr><th title="${esc(L(r.n, this.lang) || '')}">${esc(r.v)}</th>`;
            (base.cols || []).forEach(c => {
              const z = rkZone(base, r.v, c.v), zn = (base.zones || {})[z] || {};
              const hits = rks.map((x, i) => (String(row[x.rowKey]) === String(r.v) && String(row[x.colKey]) === String(c.v)) ? i : -1)
                .filter(i => i >= 0);
              const marks = hits.map(i => `<i class="mk${i}">${esc(L(rks[i].mark, this.lang) || String(i + 1))}</i>`).join('');
              g += `<td><button type="button" class="rm z-${esc(zn.cls || z)}${hits.map(i => ' on' + i).join('')}"
                data-trk="${esc(f.k)}" data-rki="${ai}" data-tr="${ri}" data-r="${esc(r.v)}" data-c="${esc(c.v)}"
                title="${esc(r.v + c.v + ' · ' + (L(r.n, this.lang) || '') + ' × ' + (L(c.n, this.lang) || '') + ' · ' + (L(zn.n, this.lang) || ''))}"
                aria-label="${esc((L(act.tag, this.lang) || '') + ' ' + r.v + c.v)}" aria-pressed="${hits.indexOf(mode) >= 0}"${ro ? ' disabled' : ''}>${marks}</button></td>`;
            });
            g += '</tr>';
          });
          g += `</tbody></table>`;
          /* ผลเป็นข้อความ — ① 4C ยอมรับไม่ได้ → ② 2C ยอมรับได้ ใบที่พิมพ์ไม่มีสี ต้องอ่านได้จากข้อความ */
          const parts = rks.map((r, i) => {
            const z = rkZone(r, row[r.rowKey], row[r.colKey]), zn = (r.zones || {})[z];
            const m = L(r.mark, this.lang) || String(i + 1);
            if (!zn) return `<span class="fk-trk-out none">${esc(m)} ${esc(L(r.pick, this.lang) || '')}</span>`;
            return `<span class="fk-trk-out z-${esc(zn.cls || z)}"><b>${esc(m)} ${esc(String(row[r.rowKey]) + row[r.colKey])}</b> ${esc(L(zn.n, this.lang))}</span>`;
          });
          g += `<p class="fk-trk-pair">${parts.join(' <span class="ar">→</span> ')}</p>`;
          rks.forEach(r => { if (!ok(r) && row[r.level] && r.needsMsg)
            g += `<p class="fk-soft">${esc(L(r.tag, this.lang) || '')} ${esc(String(row[r.level]))} — ${esc(L(r.needsMsg, this.lang))}</p>`; });
          /* หลังมาตรการสูงกว่าก่อน — เป็นไปได้น้อยมาก น่าจะกดผิดชุด เตือนแต่ไม่ห้ามส่ง */
          for (let i = 1; i < rks.length; i++) {
            const a = zoneRank(rks[i - 1], row), b = zoneRank(rks[i], row);
            if (a >= 0 && b > a && rks[i].worse)
              g += `<p class="fk-soft">${esc(L(rks[i].worse, this.lang))}</p>`;
          }
          return `<td colspan="3" class="fk-trk-td">${g}</div></td>`;
        };
        const body_ = rows.map((row, ri) => `<tr>${vcols.map(c => {
          const rk = rkOf(c.k);
          if (one && rk && rk !== rks[0]) return '';
          if (one && rk && c.k === rkFirst(rk)) return rkOneCell(row, ri);
          if (rk && c.k === rkFirst(rk)) return rkCell(rk, riskSets(f).indexOf(rk), row, ri);
          if (rk) return '';
          const cv = row[c.k] == null ? '' : row[c.k];
          const cro = colRo(c);
          /* select — ค่าที่ต้องเลือกจากรายการ (MRF: ภารกิจ D0507 / BSC) พิมพ์เองแล้วสะกดต่างจะคิดเงินผิดภารกิจ */
          if (c.type === 'select') return `<td><select data-tk="${esc(f.k)}" data-tr="${ri}" data-tc="${esc(c.k)}"${cro ? ' disabled' : ''}>${
            (c.opt || []).map(o => { const ov = typeof o === 'object' ? o.v : o, on = typeof o === 'object' ? L(o.n, this.lang) : o;
              return `<option value="${esc(ov)}"${String(cv) === String(ov) ? ' selected' : ''}>${esc(on || '')}</option>`; }).join('')}</select></td>`;
          /* textarea — คำบรรยายยาวเป็นย่อหน้า (MOC อันตราย · มาตรการ) สูงเท่าตารางสีในแถว */
          if (c.type === 'textarea') {
            const lt = this.lists(c);
            const ta = `<textarea data-tk="${esc(f.k)}" data-tr="${ri}" data-tc="${esc(c.k)}"${lt ? ' data-list="1"' : ''}
            rows="4"${cro ? ' disabled' : ''}>${esc(cv)}</textarea>`;
            return `<td class="fk-tta">${lt && !cro ? `<div class="fk-ta">${listBar(this.lang)}${ta}</div>` : ta}</td>`;
          }
          const t = ['number', 'date', 'time'].includes(c.type) ? c.type : 'text';
          /* แถวที่ไม่มีรายการ ไม่ต้องให้ฝ่ายที่เติมคอลัมน์ของตัวเองเขียน — ไม่มีการดำเนินการให้ปิด */
          const empty = c.party && !cro && !cols.some(x => !x.party && String(row[x.k] == null ? '' : row[x.k]).trim() !== '');
          return `<td><input type="${t}" data-tk="${esc(f.k)}" data-tr="${ri}" data-tc="${esc(c.k)}"
            value="${esc(cv)}"${cro || empty ? ' disabled' : ''}${c.ph ? ` placeholder="${esc(L(c.ph, this.lang))}"` : ''}></td>`;
        }).join('')}${ro ? '' : `<td class="fk-trm"><button type="button" class="fb sm"
            data-tdel="${esc(f.k)}" data-tr="${ri}"
            aria-label="${esc(T('rowDel', this.lang))} ${ri + 1}">×</button></td>`}</tr>`).join('');
        let top = '';
        rks.forEach(rk => {
          /* ชุดที่ต้องประเมินต่อจากชุดก่อน (after) — แถวที่ประเมินก่อนมาตรการแล้ว แต่ยังไม่ประเมินหลัง
             บอกจำนวนแถวไว้ ไม่บล็อกการส่ง (ช่องบังคับของตารางนับทั้งตาราง ไม่ใช่รายแถว)
             ระหว่างที่ยังขาด ไม่แสดง "ระดับสูงสุดหลังมาตรการ" — แถวที่ยังไม่ประเมินอาจสูงกว่า
             ตัวเลขที่เห็นจึงจะบอกว่ายอมรับได้ทั้งที่ยังไม่รู้ */
          const pre = rk.after && rks.find(x => x.id === rk.after);
          const gap = pre ? rows.filter(r => r[pre.level] && !r[rk.level]).length : 0;
          if (gap && rk.missing) {
            top += `<p class="fk-soft">${esc(L(rk.missing, this.lang).replace('{n}', gap))}</p>`;
            return;
          }
          if (!rk.overall) return;
          /* ระดับสูงสุดในตาราง — บอกไว้ใต้ตาราง ไม่ไปเลือก "ผลโดยรวม" แทนคนกรอก */
          const order = Object.keys(rk.zones || {});
          let best = -1;
          rows.forEach(r => { const i = order.indexOf(rkZone(rk, r[rk.rowKey], r[rk.colKey])); if (i > best) best = i; });
          if (best >= 0) {
            const zn = rk.zones[order[best]];
            top += `<p class="fk-trk-max">${esc(L(rk.overall, this.lang))} <span class="fk-trk-out z-${
              esc(zn.cls || order[best])}"><b>${esc(L(zn.n, this.lang))}</b></span></p>`;
          }
        });
        body = `<div class="fk-tw"><table class="fk-tbl${rks.length ? ' has-rk' + (rks.length > 1 && !one ? ' has-rk2' : '') : ''}"><thead><tr>${head}${ro ? '' : '<th></th>'}</tr></thead>
          <tbody>${body_}</tbody></table></div>` + top
          + (ro || (f.max && rows.length >= f.max) ? '' :
            `<button type="button" class="fb sm" data-tadd="${esc(f.k)}">+ ${esc(T('rowAdd', this.lang))}</button>`);
        break;
      }

      default: {
        const t = ['number', 'date', 'time', 'email', 'tel'].includes(f.type) ? f.type : 'text';
        const rng = (f.min !== undefined ? ` min="${f.min}"` : '') + (f.max !== undefined ? ` max="${f.max}"` : '')
          // ชั่วโมงบินเป็นทศนิยม ถ้าไม่ใส่ step เบราว์เซอร์จะตีว่า 1.5 ไม่ถูกต้อง
          + (f.step !== undefined ? ` step="${f.step}"` : '');
        const hint = f.ph ? ` placeholder="${esc(ph(f.ph))}"` : '';
        body = `<input id="${id}" type="${t}" data-k="${esc(f.k)}" value="${esc(v == null ? '' : v)}"${rng}${hint}${dis}>`;
        if (f.type === 'date' && v) body += `<p class="fk-dmy">${esc(dmy(v))}</p>`;
        if (f.pattern && v && !new RegExp('^(?:' + f.pattern + ')$').test(v))
          body += `<p class="fk-soft">${esc(T('badFormat', this.lang))}${f.ph ? ' — ' + esc(ph(f.ph)) : ''}</p>`;
      }
    }

    const bad = (this.flagged || []).indexOf(f.k) >= 0 ? ' bad' : '';
    const mm = this._mineMap ? this._mineMap[f.k] : null;
    const must = mm ? ` fk-mine${mm.done ? ' ok' : ''}" data-must="${esc(T(mm.done ? 'mustTagDone' : 'mustTag', this.lang))}` : '';
    return `<div class="fk-f${bad}${must}" data-fk="${esc(f.k)}">
      <label for="${id}">${esc(lab)}${f.req ? ' <span style="color:var(--red-500)">*</span>' : ''}${star}</label>
      ${f.hint ? `<p class="hint">${esc(L(f.hint, this.lang))}</p>` : ''}
      ${body}</div>`;
  };

  FormKit.prototype.gateHtml = function (g) {
    return `<div class="fk-gate ${esc(g.level)}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"
        stroke-linejoin="round"><path d="M12 3l9.5 17H2.5z"/><path d="M12 9.5v4.5"/>
        <circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/></svg>
      <span>${esc(L(g.msg, this.lang))}</span></div>`;
  };

  FormKit.prototype.sectionHtml = function (s, ctx) {
    const mine = !this.party || s.party === this.party;
    // hideOthers = ฝ่ายอื่นไม่ต้องเห็นส่วนนี้เลย ต่างจาก blind ที่ยังขึ้นกล่องอธิบาย
    // ใช้กับส่วนอนุมัติ — คนกรอกไม่ต้องเห็นช่องที่ตัวเองแตะไม่ได้
    if (s.hideOthers && !mine) return '';
    if (this.side && (s.fields || []).length && (s.fields || []).every(f => f.type === 'attachments')) return '';
    const pn = (this.def.parties || []).find(p => p.k === s.party);
    const hidden = s.blind && !mine;
    return `<section class="fk-sec">
      <header><h3>${esc(L(s.title, this.lang))}</h3>
        <span class="party${mine ? '' : ' locked'}">${esc(pn ? L(pn.n, this.lang) : s.party || '')}${mine ? '' : ' · ' + esc(T('readonly', this.lang))}</span>
      </header>
      ${s.desc ? `<p class="desc">${esc(L(s.desc, this.lang))}</p>` : ''}
      ${hidden
        ? `<p class="fk-static">${esc(T('blind', this.lang))}</p>`
        : this.fieldsHtml(s, ctx)}
    </section>`;
  };

  /* ช่องที่ตั้ง half:true จะจับคู่กันเป็นสองคอลัมน์
     ใช้กับคู่ที่อ่านคู่กันถึงจะเข้าใจ เช่น เวลาออก–เวลาถึง */
  FormKit.prototype.fieldsHtml = function (s, ctx) {
    const live = (s.fields || []).filter(f => evalCond(f.showIf, ctx) && !(this.side && f.type === 'attachments') && !f.legacyFile
      && !(this.amend && f.amendSys));
    let out = '', pair = [];
    const flush = () => {
      if (!pair.length) return;
      out += `<div class="fk-2col">${pair.join('')}</div>`;
      pair = [];
    };
    for (const f of live) {
      const html = this.amend && this.amendable(f) ? this.amendHtml(f) : (this.row(f) || this.field(f));
      if (f.half) { pair.push(html); if (pair.length === 2) flush(); }
      else { flush(); out += html; }
    }
    flush();
    return out;
  };

  FormKit.prototype.routeHtml = function (ctx) {
    if (!(this.def.route || []).length) return '';
    return `<h3 style="font-family:var(--font-display);font-size:17px;margin:22px 0 10px">${esc(T('route', this.lang))}</h3>
      <div class="fk-route">` + this.def.route.filter(r => evalCond(r.onlyIf, ctx)).map(r => {
        const p = (this.def.parties || []).find(x => x.k === r.party);
        return `<div class="fk-step"><span class="k">${esc(T('step', this.lang))} ${r.step}</span>
          <span class="v">${esc(p ? L(p.n, this.lang) : r.party)}</span>
          <span class="m">${esc(T(r.sign ? 'mustSign' : 'noSign', this.lang))}${r.slaDays
            ? ' · ' + esc(T('within', this.lang)) + ' ' + r.slaDays + ' ' + esc(T('days', this.lang)) : ''}</span></div>`;
      }).join('') + `</div>`;
  };

  FormKit.prototype.render = function (el) {
    const ctx = this.ctx(), c = this.computed();
    this._mineMap = {};
    this.mine(null, ctx).forEach(m => { this._mineMap[m.k] = m; });
    /* แถบบนหัวแสดงตัวเลขที่ต้องเห็นตลอดขณะกรอก
       ฟอร์มที่มีคะแนนรวม (FRAE) ใช้ score · ฟอร์มอื่นระบุเองที่ ui.headline (SDF ใช้ชั่วโมง FTL) */
    const hl = this.def.ui && this.def.ui.headline;
    const scored = this.scored();
    const tabs = this.tabs(ctx);
    const other = this.lang === 'th' ? 'en' : 'th';
    let html = '';

    if (tabs) {
      if (!tabs.some(t => t.k === this.tab)) this.tab = tabs[0].k;
      const i = tabs.findIndex(t => t.k === this.tab), cur = tabs[i], last = i === tabs.length - 1;
      const b = this.band();

      const ans = tabs.reduce((a, t) => a + t.ans, 0);
      const tot = tabs.reduce((a, t) => a + t.tot, 0);
      const pct = tot ? Math.round(ans / tot * 100) : 0;

      // แถบคะแนน + ป้ายแท็บ ค้างอยู่บนหัวตลอด ไม่ว่าจะเลื่อนไปไหน
      html += `<div class="fk-tabwrap">
        ${scored ? `<div class="fk-bar ${b.lv}">
          <span class="n">${hl ? esc(String(c[hl.value] === undefined ? 0 : c[hl.value])) : c.score}</span>
          <span class="lbl">${hl
            ? `<b>${esc(L(hl, this.lang))}</b><br>${esc(T('limit', this.lang))} ${esc(String(hl.of))}`
            : `<b>${esc(T('riskTotal', this.lang))}</b><br>${esc(T('riskTotal', other))}`}</span>
          ${b.n ? `<span class="band">${esc(b.n)}</span>` : ''}
          <span class="prog"><span class="pct">${esc(T('answered', this.lang))} ${ans}/${tot}</span>
            <span class="tr"><i style="width:${pct}%"></i></span></span>
        </div>` : ''}
        <nav class="fk-tabbar" role="tablist" aria-label="${esc(T('sections', this.lang))}">` + tabs.map((t, n) => {
          const on = t.k === this.tab;
          /* ป้ายจำนวนจุดที่ผู้ใช้ขั้นนี้ต้องกรอกในแท็บนี้ — เหลืองยังไม่ครบ เขียวครบแล้ว แดงเมื่อกดส่งแล้วยังขาด */
          const must = !t.mineTot ? '' : !t.mineLeft
              ? `<span class="must ok">✓ ${esc(T('mustDone', this.lang, t.mineTot))}</span>`
              : `<span class="must${this.flagged && this.flagged.length ? ' bad' : ''}">${esc(t.mineLeft === t.mineTot
                  ? T('mustAll', this.lang, t.mineTot) : T('mustLeft', this.lang, t.mineLeft, t.mineTot))}</span>`;
          const tag = must ? must
                    : t.miss ? `<span class="b">${t.miss}</span>`
                    : t.score ? `<span class="b">+${t.score}</span>`
                    : t.st === 'done' ? `<span class="b tick" aria-hidden="true">✓</span>` : '';
          const say = t.mineTot ? (t.mineLeft ? T('mustLeft', this.lang, t.mineLeft, t.mineTot) : T('mustDone', this.lang, t.mineTot))
                    : t.miss ? T('stMiss', this.lang, t.miss)
                    : t.score ? T('stScore', this.lang, t.score)
                    : T(t.st === 'done' ? 'stDone' : 'stIdle', this.lang);
          return `<button type="button" role="tab" class="fk-tab ${t.st}" data-tab="${esc(t.k)}"
             aria-selected="${on}" tabindex="${on ? 0 : -1}"
             aria-label="${n + 1}. ${esc(t.n)} — ${say}">
             <span class="i">${n + 1}</span><span class="nm">${esc(t.n)}</span>${tag}</button>`;
        }).join('') + `</nav>${this.mustSummary(tabs)}${this.def.ui && this.def.ui.sumbar
          ? `<div class="fk-sumbar">${esc(fillText(L(this.def.ui.sumbar, this.lang), Object.assign({}, this.data, c)))}</div>` : ''}</div>`;

      // gate ระดับ stop ต้องเห็นทุกแท็บ ที่เหลือรวมไว้หน้าสรุป
      for (const g of this.gates()) {
        if (g.level === 'stop' || last) html += this.gateHtml(g);
      }

      html += cur.secs.map(s => this.sectionHtml(s, ctx)).join('');
      if (last) html += this.routeHtml(ctx);

      if (this.flagged && this.flagged.length)
        html += `<div class="fk-gate warn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9.5 17H2.5z"/>
          <path d="M12 9.5v4.5"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/></svg>
          <span>${esc(T('fillFirst', this.lang, this.flagged.length))}</span></div>`;

      html += `<div class="fk-nav">
        ${i > 0 ? `<button type="button" class="fb" data-go="${esc(tabs[i - 1].k)}">← ${esc(tabs[i - 1].n)}</button>` : '<span></span>'}
        ${!last ? `<button type="button" class="big pri" data-go="${esc(tabs[i + 1].k)}">${esc(tabs[i + 1].n)} →</button>` : '<span></span>'}
      </div>`;

    } else {
      const mn = this.mine(null, ctx);
      html += this.mustSummary([{ mineTot: mn.length, mineLeft: mn.filter(x => !x.done).length }]);
      for (const g of this.gates()) html += this.gateHtml(g);
      if (scored) {
        const b = this.band();
        html += `<div class="fk-score ${b.lv}"><span class="n">${c.score}</span>
          <span><b style="font-size:14.5px">${esc(T('scoreTotal', this.lang))}</b><br>
          <span style="font-size:12.5px;color:var(--g-500)">${esc(T('scoreAuto', this.lang))}</span></span></div>`;
      }
      html += (this.def.sections || []).filter(s => evalCond(s.showIf, ctx))
        .map(s => this.sectionHtml(s, ctx)).join('');
      html += this.routeHtml(ctx);
    }

    el.innerHTML = html;
    /* dense — ใบที่กรอกบนเครื่องบิน (FTR) ต้องเห็นทั้งหน้าโดยไม่ต้องเลื่อนมาก
       จัดแถวให้แน่นและซ่อนคำอธิบายวิธีตรวจไว้ใต้ปุ่ม ⓘ แทนที่จะกินบรรทัดของทุกข้อ */
    el.classList.toggle('fk-dense', !!(this.def.ui && this.def.ui.dense));
    this.bind(el);
  };

  FormKit.prototype.set = function (k, v) { this.data[k] = v; this.onChange(k, v, this); };

  function fileSize(n) {
    n = Number(n) || 0;
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB'
         : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
  }

  /* ลำดับเลข / หัวข้อย่อย ในช่องบรรยาย — ui.lists ทั้งใบ หรือ lists:true รายช่อง
     เก็บเป็นข้อความธรรมดา ("1. " · "• " หน้าบรรทัด) PDF จึงพิมพ์ตามที่เห็นโดยไม่ต้องรู้จักรูปแบบ */
  FormKit.prototype.lists = function (f) {
    return f.lists === true || (f.lists !== false && !!(this.def.ui && this.def.ui.lists));
  };
  const ICON_FILE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  const ICON_LINK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';
  function listBar(lang) {
    const en = lang === 'en';
    return `<div class="fk-lbar" role="toolbar" aria-label="${en ? 'List formatting' : 'รูปแบบรายการ'}">
      <button type="button" data-lb="n" title="${en ? 'Numbered list' : 'ใส่ลำดับเลข'}">1.</button>
      <button type="button" data-lb="b" title="${en ? 'Bullet list' : 'ใส่หัวข้อย่อย'}">•</button>
      <span>${en ? 'Enter continues the list · Enter on an empty item ends it' : 'กด Enter ต่อรายการให้ · Enter ที่ข้อว่างเพื่อจบรายการ'}</span></div>`;
  }
  const LIST_RE = /^(\s*)(?:(\d+)\.|•)\s+/;
  /* แปลงบรรทัดที่เลือก (หรือบรรทัดที่เคอร์เซอร์อยู่) เป็นรายการเลข/หัวข้อ — กดซ้ำชนิดเดิมคือเอาออก */
  function listApply(ta, kind) {
    const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
    const s0 = v.lastIndexOf('\n', a - 1) + 1;
    let e0 = v.indexOf('\n', Math.max(b - (b > a && v[b - 1] === '\n' ? 1 : 0), a));
    if (e0 < 0) e0 = v.length;
    const lines = v.slice(s0, e0).split('\n');
    const isKind = l => kind === 'n' ? /^\s*\d+\.\s+/.test(l) : /^\s*•\s+/.test(l);
    const on = lines.filter(l => l.trim()).every(isKind);
    let n = 0;
    const out = lines.map(l => {
      const body = l.replace(LIST_RE, '$1');
      if (on || !l.trim()) return on ? body : l;
      const ind = (body.match(/^\s*/) || [''])[0];
      return ind + (kind === 'n' ? (++n) + '. ' : '• ') + body.slice(ind.length);
    }).join('\n');
    ta.value = v.slice(0, s0) + out + v.slice(e0);
    ta.selectionStart = s0; ta.selectionEnd = s0 + out.length;
  }
  /* Enter ในบรรทัดรายการ — ขึ้นข้อถัดไปให้ · Enter ที่ข้อว่างคือจบรายการ (ลบเครื่องหมายของข้อนั้น) */
  function listEnter(ta, ev) {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing || ta.selectionStart !== ta.selectionEnd) return false;
    const v = ta.value, p = ta.selectionStart;
    const s0 = v.lastIndexOf('\n', p - 1) + 1;
    const line = v.slice(s0, p), m = LIST_RE.exec(line);
    if (!m) return false;
    ev.preventDefault();
    if (line.slice(m[0].length).trim() === '' && v.slice(p, (v.indexOf('\n', p) + 1 || v.length + 1) - 1).trim() === '') {
      ta.value = v.slice(0, s0) + v.slice(p);
      ta.selectionStart = ta.selectionEnd = s0;
      return true;
    }
    const mark = m[2] ? (Number(m[2]) + 1) + '. ' : '• ';
    const ins = '\n' + m[1] + mark;
    ta.value = v.slice(0, p) + ins + v.slice(p);
    ta.selectionStart = ta.selectionEnd = p + ins.length;
    return true;
  }

  /* ปุ่มของเอกสารแนบ (เพิ่มลิงก์ · อัปโหลด · เอาออก) — ใช้ทั้งในฟอร์มและในกล่องด้านข้าง */
  FormKit.prototype.bindAttach = function (el, rerender) {
    const self = this;
    /* เอกสารแนบหลายรายการ — ลิงก์ หรือไฟล์ (เลือกได้หลายไฟล์พร้อมกัน) ขึ้นโฟลเดอร์ของใบนั้นใน Drive */
  const attMsg = (k, t, bad) => { const m = el.querySelector(`[data-fm="${CSS.escape(k)}"]`);
      if (m) { m.textContent = t; m.className = 'fk-file-msg' + (bad ? ' bad' : ''); } };
    const attPush = (k, it) => {
      const cur = Array.isArray(self.data[k]) ? self.data[k].slice() : [];
      cur.push(Object.assign(it, { no: self.nextAttNo(), at: new Date().toISOString() }));
      self.set(k, cur);
    };
    el.querySelectorAll('[data-attadd]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.attadd;
        const u = el.querySelector(`[data-atturl="${CSS.escape(k)}"]`), n = el.querySelector(`[data-attnm="${CSS.escape(k)}"]`);
        const url = String(u && u.value || '').trim();
        if (!/^https?:\/\/[^\s]+$/i.test(url)) { attMsg(k, self.lang === 'en' ? 'Enter a link that starts with http:// or https://' : 'ใส่ลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://', true); return; }
        attPush(k, { kind: 'url', url, name: String(n && n.value || '').trim().slice(0, 160) || url });
        if (u) u.value = ''; if (n) n.value = '';
        attMsg(k, '');
        rerender();
      }));
    el.querySelectorAll('[data-attx]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.attx, cur = Array.isArray(self.data[k]) ? self.data[k].slice() : [];
        cur.splice(Number(b.dataset.ix), 1);
        self.set(k, cur); rerender();
      }));
    el.querySelectorAll('input[data-attfu]').forEach(i =>
      i.addEventListener('change', async () => {
        const k = i.dataset.attfu, files = Array.from(i.files || []);
        if (!files.length) return;
        if (!self.upload) { attMsg(k, 'หน้านี้ยังไม่ได้ตั้งตัวอัปโหลด', true); return; }
        const max = (self.fields[k] || {}).max || 12 * 1024 * 1024;
        const sub = typeof self.attachSub === 'function' ? self.attachSub() : self.attachSub;
        let done = 0; const errs = [];
        for (const file of files) {
          if (file.size > max) { errs.push(file.name + ': ' + (self.lang === 'en' ? 'larger than ' : 'ใหญ่เกิน ') + fileSize(max)); continue; }
          attMsg(k, (self.lang === 'en' ? 'Uploading ' : 'กำลังอัปโหลด ') + file.name + ' (' + (done + errs.length + 1) + '/' + files.length + ')…');
          try {
            const b64 = await new Promise((res, rej) => {
              const r = new FileReader();
              r.onload = () => res(String(r.result).split(',')[1] || '');
              r.onerror = () => rej(new Error('อ่านไฟล์ไม่ได้'));
              r.readAsDataURL(file);
            });
            const out = await self.upload({ name: file.name, mime: file.type, size: file.size, b64, subId: sub || '' });
            if (!out || !out.id) throw new Error((out && out.error) || 'อัปโหลดไม่สำเร็จ');
            attPush(k, { kind: 'file', id: out.id, name: out.name || file.name, size: out.size || file.size,
                         mime: file.type || '', url: out.url || '', dir: out.dir || '' });
            done++;
          } catch (e) { errs.push(file.name + ': ' + (e.message || String(e))); }
        }
        i.value = '';
        rerender();
        attMsg(k, errs.join(' · '), !!errs.length);
      }));
  };

  FormKit.prototype.bind = function (el) {
    const self = this;
    const rerender = () => self.render(el);
    self._el = el;
    if (self.amend && self.bindAmend) self.bindAmend(el, rerender);
    /* ช่องข้อความล่าสุดที่ผู้ใช้คลิก — ปุ่มเลขในกล่องเอกสารแนบแทรกข้อความอ้างอิงลงช่องนี้ */
    if (!el._fkFocus) {
      el._fkFocus = true;
      const mark = e => {
        const t = e.target;
        if (t && t.matches && t.matches(TEXT_SEL)) self._lastFocus = t;
      };
      ['focusin', 'pointerdown', 'keyup'].forEach(ev => el.addEventListener(ev, mark));
    }

    el.querySelectorAll('input[data-k],textarea[data-k]').forEach(i => {
      const f = self.fields[i.dataset.k] || {};
      if (f.mask) i.addEventListener('input', () => {
        const v = maskVal(f.mask, i.value);
        if (v !== i.value) i.value = v;      // เขียนทับในช่องเลย ไม่ rerender — กัน focus หลุด
        self.data[i.dataset.k] = v;
      });
      i.addEventListener('change', () => {
        const raw = f.mask ? maskVal(f.mask, i.value) : i.value;
        self.set(i.dataset.k, i.type === 'number' ? Number(raw) : raw);
        rerender();
      });
    });

    /* เดือน / ปี — เก็บค่าเมื่อเลือกครบทั้งสองเมนู ระหว่างนั้นจำไว้ใน _monthTmp
       ปุ่มดึงข้อมูลที่ผูกช่องนี้ (monthFrom) ใช้เดือนเดียวกันทันที */
    el.querySelectorAll('select[data-mk]').forEach(sel =>
      sel.addEventListener('change', () => {
        const k = sel.dataset.mk, box = sel.closest('.fk-month');
        const mv = +(box.querySelector('[data-mp="m"]').value || 0), yv = +(box.querySelector('[data-mp="y"]').value || 0);
        self._monthTmp = self._monthTmp || {};
        self._monthTmp[k] = { m: mv, y: yv };
        self.set(k, mv && yv ? MON[mv - 1] + ' ' + yv : '');
        // ผลดึงข้อมูลของเดือนเดิมไม่ใช่ของเดือนนี้แล้ว — ล้างทิ้ง ให้กดดึงใหม่
        Object.keys(self.fields).forEach(x => { if (self.fields[x].monthFrom === k) delete self._pullMsg[x]; });
        rerender();
      }));

    // select ที่ตั้ง menu:true — เก็บค่าจากเมนูดึงลง ('' = ยังไม่เลือก)
    el.querySelectorAll('select[data-k]').forEach(sel =>
      sel.addEventListener('change', () => {
        self.set(sel.dataset.k, sel.value);
        rerender();
      }));

    /* ไฟล์แนบ — ส่งขึ้น Drive ผ่านตัวส่งออก แล้วเก็บแค่ข้อมูลย่อไว้ในใบ
       ตัวอัปโหลดรับมาจากหน้าที่เรียก (opts.upload) formkit จึงไม่ผูกกับ Firebase เอง */
    el.querySelectorAll('input[data-fu]').forEach(i =>
      i.addEventListener('change', async () => {
        const k = i.dataset.fu, file = i.files && i.files[0];
        const msg = el.querySelector(`[data-fm="${CSS.escape(k)}"]`);
        if (!file) return;
        const say = (t, bad) => { if (msg) { msg.textContent = t; msg.className = 'fk-file-msg' + (bad ? ' bad' : ''); } };
        if (!self.upload) { say('หน้านี้ยังไม่ได้ตั้งตัวอัปโหลด', true); return; }
        const max = (self.fields[k] || {}).max || 12 * 1024 * 1024;
        if (file.size > max) { say('ไฟล์ใหญ่เกิน ' + fileSize(max), true); i.value = ''; return; }
        say(self.lang === 'en' ? 'Uploading…' : 'กำลังอัปโหลด…');
        try {
          const b64 = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result).split(',')[1] || '');
            r.onerror = () => rej(new Error('อ่านไฟล์ไม่ได้'));
            r.readAsDataURL(file);
          });
          const out = await self.upload({ name: file.name, mime: file.type, size: file.size, b64 });
          if (!out || !out.id) throw new Error((out && out.error) || 'อัปโหลดไม่สำเร็จ');
          self.set(k, { id: out.id, name: out.name || file.name, size: out.size || file.size, url: out.url || '' });
          rerender();
        } catch (e) {
          say(e.message || String(e), true);
          i.value = '';
        }
      }));

    /* คะแนนรายหัวข้อ — เขียนค่าโดยไม่ rerender ระหว่างพิมพ์ กัน focus หลุด
       เหมือนที่ทำกับ mask และตารางแถวซ้ำ */
    el.querySelectorAll('input[data-sc]').forEach(i =>
      i.addEventListener('change', () => {
        const k = i.dataset.sc + '__score';
        const cur = Object.assign({}, self.data[k] || {});
        if (i.value === '') delete cur[i.dataset.item];
        else cur[i.dataset.item] = Number(i.value);
        self.set(k, cur);
      }));

    /* ถ่ายรูปเอกสารแล้วกรอกให้ — เติมเฉพาะช่องที่อ่านได้จริง ช่องอื่นไม่แตะ
       ค่าที่ได้เขียนทับของเดิมได้ เพราะผู้กรอกเป็นคนกดปุ่มนี้เอง
       ไม่มี IDScan ในหน้านั้น (เช่นหน้าอนุมัติ) = ไม่ทำอะไร ไม่ใช่ขึ้นข้อผิดพลาด */
    el.querySelectorAll('[data-scanb]').forEach(b =>
      b.addEventListener('click', async () => {
        if (!global.IDScan) return;
        const f = self.fields[b.dataset.scanb] || {};
        b.disabled = true;
        try {
          const got = await global.IDScan.open({ lang: self.lang });
          if (!got) return;
          const map = f.map || { name: 'paxName', dob: 'paxDob', docNo: 'paxId' };
          let n = 0;
          Object.keys(map).forEach(src => {
            const k = map[src];
            if (k && got[src]) { self.set(k, got[src]); n++; }
          });
          if (n) rerender();
        } finally { b.disabled = false; }
      }));

    /* ปุ่มดึงข้อมูล และปุ่ม "คำนวณใหม่" ในผลลัพธ์ (data-pullre) — อย่างหลังส่งสิ่งที่ผู้กรอกเลือกในผลลัพธ์กลับไปด้วย
       input ที่มี data-pullopt="ชื่อ" และถูกเลือก รวมเป็น opts[ชื่อ] = [value…] หน้าที่เรียกเป็นคนตีความ */
    const runPull = async (k, b, opts) => {
      if (!self.pull) return;
      const f = self.fields[k] || {};
      const m = el.querySelector(`[data-pullm="${k}"]`);
      const month = f.monthFrom ? monthIso(monthParse(self.data[f.monthFrom]))
                                : ((self._pullMonth = (m && m.value) || self._pullMonth));
      if (!month) return;
      b.disabled = true; b.textContent = self.lang === 'en' ? 'Fetching…' : 'กำลังดึงข้อมูล…';
      try {
        const r = await self.pull(f, month, self, opts || null) || {};
        Object.keys(r.set || {}).forEach(x => self.set(x, r.set[x]));
        self._pullMsg[k] = r.html || '';
      } catch (e) {
        self._pullMsg[k] = `<div class="fk-gate stop"><span>${esc(e.message || e)}</span></div>`;
      }
      rerender();
    };
    el.querySelectorAll('[data-pullb]').forEach(b =>
      b.addEventListener('click', () => runPull(b.dataset.pullb, b, null)));
    el.querySelectorAll('[data-pullre]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.pullre, box = b.closest('.fk-pull-msg') || el, opts = {};
        box.querySelectorAll('input[data-pullopt]').forEach(i => {
          if (i.checked) (opts[i.dataset.pullopt] = opts[i.dataset.pullopt] || []).push(i.value);
        });
        runPull(k, b, opts);
      }));

    el.querySelectorAll('[data-fx]').forEach(b =>
      b.addEventListener('click', () => { self.set(b.dataset.fx, null); rerender(); }));

    /* ลำดับเลข / หัวข้อย่อย — ปุ่มบนแถบ และ Enter ต่อรายการ
       เขียนค่าผ่าน event 'change' ของช่องนั้นเอง ตัวบันทึกเดิม (ช่องเดี่ยว · ตาราง) จึงทำงานเหมือนผู้ใช้พิมพ์ */
    el.querySelectorAll('[data-lb]').forEach(b => {
      b.addEventListener('mousedown', e => e.preventDefault());   // ไม่ให้ช่องเสีย selection ก่อนกด
      b.addEventListener('click', () => {
        const ta = b.closest('.fk-ta') && b.closest('.fk-ta').querySelector('textarea');
        if (!ta || ta.disabled) return;
        listApply(ta, b.dataset.lb);
        ta.dispatchEvent(new Event('change'));
      });
    });
    el.querySelectorAll('textarea[data-list]').forEach(ta =>
      ta.addEventListener('keydown', e => { if (listEnter(ta, e)) ta.dispatchEvent(new Event('input')); }));

    self.bindAttach(el, rerender);

    /* ตารางความเสี่ยง — กดหนึ่งช่องตั้งสองค่า กดซ้ำช่องเดิมคือยกเลิก
       ต้อง rerender เพราะสีของช่องที่เลือกและข้อความสรุปเปลี่ยนพร้อมกัน */
    el.querySelectorAll('button[data-rm]').forEach(b =>
      b.addEventListener('click', () => {
        const f = self.fields[b.dataset.rm] || {};
        const kx = f.of && f.of[0], ky = f.of && f.of[1];
        if (!kx || !ky) return;
        const same = String(self.data[kx]) === b.dataset.x
                  && String(self.data[ky]) === b.dataset.y;
        self.set(kx, same ? '' : Number(b.dataset.x));
        self.set(ky, same ? '' : Number(b.dataset.y));
        rerender();
      }));

    /* ตารางสีในแถวของตาราง — ตั้งโอกาส ความรุนแรง และระดับ (ชื่ออังกฤษ ลงกระดาษได้ตรง)
       ของแถวนั้นพร้อมกัน กดช่องเดิมซ้ำคือล้าง */
    el.querySelectorAll('button[data-trk]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.trk, ri = Number(b.dataset.tr);
        const f = self.fields[k] || {}, rk = riskSets(f)[Number(b.dataset.rki) || 0];
        if (!rk) return;
        const arr = tableRows(f, self.data[k]).map(r => Object.assign({}, r));
        const row = arr[ri] || (arr[ri] = {});
        const same = String(row[rk.rowKey]) === b.dataset.r && String(row[rk.colKey]) === b.dataset.c;
        const ci = (rk.cols || []).findIndex(c => String(c.v) === b.dataset.c);
        const z = ((rk.cells || {})[b.dataset.r] || [])[ci] || '';
        row[rk.rowKey] = same ? '' : b.dataset.r;
        row[rk.colKey] = same ? '' : b.dataset.c;
        // ช่องระดับเก็บรหัสช่องของตาราง (4C) อย่างเดียว — ลงช่อง Risk Level ของกระดาษ
        // ระดับการยอมรับได้ดูจากรหัสในตาราง OMM ได้เสมอ หน้าจอแสดงสีและชื่อระดับให้เอง
        row[rk.level] = same ? '' : b.dataset.r + b.dataset.c;
        /* ตารางเดียวหลายชุด — กดชุดแรกแล้วเลื่อนไปชุดถัดไปที่ยังว่างให้เอง */
        if (f.riskOne && !same) {
          const sets = riskSets(f), i = sets.indexOf(rk), nx = sets[i + 1];
          self._rkMode = self._rkMode || {};
          const live = sets.filter(r => evalCond(r.showIf, self.ctx()));
          const met = !nx || !nx.needs || String(row[nx.needs] == null ? '' : row[nx.needs]).trim() !== '';
          if (nx && met && live.indexOf(nx) >= 0 && !row[nx.level]) self._rkMode[k + ':' + ri] = live.indexOf(nx);
        }
        self.set(k, arr); rerender();
      }));
    el.querySelectorAll('button[data-rkmode]').forEach(b =>
      b.addEventListener('click', () => {
        self._rkMode = self._rkMode || {};
        self._rkMode[b.dataset.rkmode + ':' + b.dataset.tr] = Number(b.dataset.rki);
        rerender();
      }));

    // ตารางแถวซ้ำ — เขียนค่าลงช่องโดยไม่ rerender ระหว่างพิมพ์ กัน focus หลุดเหมือน mask
    el.querySelectorAll('input[data-tk],select[data-tk],textarea[data-tk]').forEach(i => {
      i.addEventListener('change', () => {
        const k = i.dataset.tk, ri = Number(i.dataset.tr);
        const f = self.fields[k] || {};
        const arr = tableRows(f, self.data[k]).map(r => Object.assign({}, r));
        arr[ri][i.dataset.tc] = i.type === 'number' ? Number(i.value) : i.value;
        self.set(k, arr); rerender();
      });
      /* ช่องที่ชุดตารางสีรออยู่ (needs) — เปิดปุ่ม ② ทันทีที่พิมพ์ ไม่รอ blur
         ถ้ารอ change แล้ว rerender ตอนกดปุ่ม ② การกดครั้งแรกจะหายไปกับ DOM เก่า */
      if (i.tagName !== 'TEXTAREA') return;
      i.addEventListener('input', () => {
        const k = i.dataset.tk, ri = i.dataset.tr, f = self.fields[k] || {};
        if (!f.riskOne) return;
        const has = i.value.trim() !== '';
        riskSets(f).forEach((r, ix) => {
          if (r.needs !== i.dataset.tc) return;
          el.querySelectorAll(`button[data-rkmode="${k}"][data-tr="${ri}"][data-rki="${ix}"]`)
            .forEach(b => { b.disabled = !has; b.title = has ? '' : (L(r.needsMsg, self.lang) || ''); });
          el.querySelectorAll(`[data-need="${k}:${ri}"]`).forEach(p => { p.hidden = has; });
        });
      });
    });

    el.querySelectorAll('[data-tadd]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.tadd, f = self.fields[k] || {};
        self.set(k, tableRows(f, self.data[k]).concat([{}])); rerender();
      }));

    el.querySelectorAll('[data-tdel]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.tdel, f = self.fields[k] || {};
        const arr = tableRows(f, self.data[k]).slice();
        arr.splice(Number(b.dataset.tr), 1);
        // ไม่ให้เหลือศูนย์แถว ไม่งั้นตารางหายไปทั้งอันจนไม่รู้ว่ายังมีช่องนี้อยู่
        self.set(k, arr.length ? arr : [{}]); rerender();
      }));

    /* ── เลือกคอร์สแล้วเติมรายวิชาลงตาราง ────────────────────
       กติกาที่สำคัญที่สุด: เติมเฉพาะตอนตารางยังว่างจริง

       คนที่มาจากลิงก์ TrainHub จะได้ทั้งคอร์สและผลรายวิชามาพร้อมกัน
       ถ้าเติมทับ จะล้างคะแนน ผล และวันที่ที่ส่งมาทิ้ง เหลือแต่ชื่อวิชา
       กลายเป็นต้องกรอกเองทุกช่อง ซึ่งทำลายจุดประสงค์ทั้งหมด

       คนที่เปลี่ยนคอร์สเองทีหลังทั้งที่กรอกไปแล้ว ต้องถามก่อนล้าง */
    const blankRow = r => !r || Object.keys(r).every(c => r[c] === '' || r[c] == null);
    FormKit.prototype._seed = function (f, val, ask) {
      const tgt = f.seedInto, opt = (f.opt || []).find(o => String(o.v) === String(val));
      if (!tgt || !opt || !Array.isArray(opt.seed)) return;
      const cur = this.data[tgt];
      const empty = !Array.isArray(cur) || !cur.length || cur.every(blankRow);
      if (!empty) {
        if (!ask) return;                       // มาจากลิงก์ — ของที่ส่งมาสมบูรณ์กว่า ห้ามแตะ
        const msg = this.lang === 'en'
          ? 'Changing the course clears the subject results already entered. Continue?'
          : 'เปลี่ยนคอร์สจะล้างผลรายวิชาที่กรอกไว้ ยืนยันหรือไม่';
        if (!global.confirm(msg)) return;
      }
      this.set(tgt, opt.seed.map(r => Object.assign({}, r)));
    };

    el.querySelectorAll('.fk-opt[data-k],.fk-grade button[data-k]').forEach(b =>
      b.addEventListener('click', () => {
        const raw = b.dataset.v;
        const val = isNaN(Number(raw)) ? raw : Number(raw);
        self.set(b.dataset.k, val);
        // ผู้ใช้กดเลือกเอง จึงถามก่อนล้างได้ (ต่างจากค่าที่มาจากลิงก์)
        const f = self.fields[b.dataset.k];
        if (f && f.seedInto) self._seed(f, val, true);
        rerender();
      }));

    el.querySelectorAll('[data-multi]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.multi;
        const arr = Array.isArray(self.data[k]) ? self.data[k].slice() : [];
        const i = arr.indexOf(b.dataset.v);
        i < 0 ? arr.push(b.dataset.v) : arr.splice(i, 1);
        self.set(k, arr); rerender();
      }));

    el.querySelectorAll('[data-toggle]').forEach(b => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      const flip = () => { self.set(b.dataset.toggle, !self.data[b.dataset.toggle]); rerender(); };
      b.addEventListener('click', flip);
      // แถวกระชับเป็น div ไม่ใช่ปุ่ม จึงต้องผูกคีย์บอร์ดเอง
      if (b.getAttribute('role') === 'checkbox')
        b.addEventListener('keydown', e => {
          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
        });
    });

    // เปลี่ยนแท็บ — ขึ้นหัวฟอร์มทุกครั้ง จะได้ไม่ค้างกลางหน้าเดิม
    // viaKey เท่านั้นที่ย้าย focus — ถ้า focus ทุกครั้งที่คลิก
    // ป้ายจะขึ้นวงแหวน focus ค้างไว้ทั้งที่ผู้ใช้ใช้เมาส์
    const go = (k, viaKey) => {
      const list = self.tabs();
      const from = list.findIndex(t => t.k === self.tab);
      const to   = list.findIndex(t => t.k === k);
      // เปิดแท็บไหนก็ได้ตามลำดับที่สะดวก — ช่องบังคับตรวจรวมครั้งเดียวตอนกดส่ง (showMissing)
      // ถ้าเคยกดส่งแล้วมีช่องค้าง เครื่องหมายแดงยังอยู่เฉพาะช่องที่ยังว่าง
      if (self.flagged) {
        const still = self.validate().map(m => m.k);
        self.flagged = self.flagged.filter(x => still.indexOf(x) >= 0);
        if (!self.flagged.length) self.flagged = null;
      }
      self.tab = k;
      rerender();
      const sel = el.querySelector('.fk-tab[aria-selected="true"]');
      if (sel) {
        // บนมือถือแถบป้ายเลื่อนแนวนอน ป้ายที่เลือกอาจอยู่นอกจอ — ดึงเข้ามาเสมอ
        if (sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (viaKey) sel.focus({ preventScroll: true });
      }
      const top = el.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    };
    el.querySelectorAll('[data-tab],[data-go]').forEach(b =>
      b.addEventListener('click', () => go(b.dataset.tab || b.dataset.go)));

    // ลูกศรซ้าย/ขวา · Home · End ตามแบบ tablist มาตรฐาน
    const strip = Array.from(el.querySelectorAll('.fk-tab'));
    strip.forEach((b, i) => b.addEventListener('keydown', e => {
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: strip.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      go(strip[(j + strip.length) % strip.length].dataset.tab, true);
    }));

    /* ⓘ วิธีตรวจ — กางเฉพาะข้อที่กด ไม่ rerender เพราะสถานะกางไม่ใช่คำตอบ
       ถ้าเก็บลง data จะกลายเป็นคีย์ที่ต้องผ่าน rules และไปโผล่ในใบที่ส่งออก */
    el.querySelectorAll('.fk-how').forEach(b =>
      b.addEventListener('click', () => {
        const item = b.closest('.fk-item');
        const on = item.classList.toggle('how-on');
        b.setAttribute('aria-expanded', on);
      }));

    el.querySelectorAll('[data-cl]').forEach(b =>
      b.addEventListener('click', () => {
        const k = b.dataset.cl;
        const cur = Object.assign({}, self.data[k] || {});
        // กดค่าเดิมซ้ำ = ยกเลิก — ตารางช่องเดียว (ASF ที่ครูติ๊กยืนยันทีละข้อ)
        // ถ้าไม่มีทางถอน กดพลาดครั้งเดียวก็ลบไม่ได้ กลายเป็นการรับรองที่ไม่ได้ตั้งใจ
        if (cur[b.dataset.item] === b.dataset.v) delete cur[b.dataset.item];
        else cur[b.dataset.item] = b.dataset.v;
        self.set(k, cur); rerender();
      }));

    el.querySelectorAll('canvas[data-sign]').forEach(cv => bindSign(cv, self, rerender));
  };

  /* ลายเซ็นด้วยนิ้ว / Apple Pencil */
  function bindSign(cv, fk, rerender) {
    const dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr); g.lineWidth = 2; g.lineCap = 'round'; g.strokeStyle = '#0D1B2A';

    // ทุกครั้งที่เรนเดอร์ใหม่ canvas จะว่าง — วาดลายเซ็นเดิมกลับมา
    // ไม่งั้นพอเปลี่ยนแท็บกลับมาจะดูเหมือนลายเซ็นหาย ทั้งที่ข้อมูลยังอยู่
    const prev = fk.data[cv.dataset.sign];
    if (prev && String(prev).indexOf('data:image') === 0) {
      const im = new Image();
      im.onload = () => g.drawImage(im, 0, 0, r.width, r.height);
      im.src = prev;
    }

    const clear = cv.parentElement && cv.parentElement.querySelector('[data-clearsign]');
    if (clear) clear.addEventListener('click', () => {
      g.clearRect(0, 0, r.width, r.height);
      delete fk.data[cv.dataset.sign];
      fk.onChange(cv.dataset.sign, undefined, fk);
      if (rerender) rerender();
    });

    let drawing = false;
    const pt = e => {
      const b = cv.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return [t.clientX - b.left, t.clientY - b.top];
    };
    const down = e => { e.preventDefault(); drawing = true; const [x, y] = pt(e); g.beginPath(); g.moveTo(x, y); };
    const move = e => { if (!drawing) return; e.preventDefault(); const [x, y] = pt(e); g.lineTo(x, y); g.stroke(); };
    // ต้องผ่าน set() ไม่ใช่เขียน data ตรง ๆ — ไม่งั้นหน้าไม่รู้ว่าลงนามแล้ว
    // ปุ่มส่งจะยังปิดอยู่ทั้งที่เซ็นเสร็จแล้ว
    const up = () => {
      if (!drawing) return;
      drawing = false;
      fk.set(cv.dataset.sign, cv.toDataURL('image/png'));
      // ต้องวาดใหม่ด้วย ไม่งั้นป้ายบนหัวแท็บยังนับว่าช่องลงนามว่างอยู่
      // (ลายเซ็นถูกวาดกลับจากข้อมูลตอนเรนเดอร์ จึงไม่หาย)
      if (rerender) rerender();
    };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  /* ── D-0507-MRF-001: ค่าตอบแทนแยกตามภารกิจ (เจ้าของเครื่อง) ─────────────────
     ภารกิจของแถวในตารางเวลา = ทะเบียนในช่อง Aircraft (ตาม config/mrf.missions) หรือรหัสภารกิจที่พิมพ์เอง
     ไม่ตรงอะไรเลย = ภารกิจหลัก (D0507)
       ค่าบิน       ชั่วโมงบินของแต่ละภารกิจ × อัตราของภารกิจนั้น
       ค่าเดินทาง    วันแรกของแต่ละช่วงที่มาประจำ (หยุดคั่น ≤ gapDays วัน นับเป็นช่วงเดียว) · ขากลับ = วันสุดท้าย ถ้าเปิดไว้
       เบี้ยเลี้ยง    วันละครั้ง · ค่าแรงรายวัน (payType = daily) วันละครั้ง
       วันที่มีหลายภารกิจ — รายการรายวัน (เดินทาง เบี้ยเลี้ยง ค่าแรง) จ่ายครั้งเดียวตามอัตราที่สูงกว่า
       และคิดกับภารกิจที่อัตราสูงกว่า อีกภารกิจไม่จ่าย (ผู้ควบคุมเอกสารกำหนด 27 NOV 2026) · อัตราเท่ากัน คิดกับภารกิจหลัก
     ข้อมูลอัตราและภารกิจ (misCfg) มาจากปุ่มดึง Flight Log — ไม่มี = ไม่ใช้วิธีนี้ ใบคิดแบบเดิม */
  FormKit.fns = {};
  FormKit.fns.mrfMission = function (d) {
    /* คืนทุกช่องของตารางส่วนที่ 3 (กระดาษ Rev 01) — m1 = ภารกิจหลัก (D0507) · m2 = ภารกิจที่สอง (BSC)
       ต่อรายการ: N = จำนวน (ชม./ครั้ง/วัน) · R = อัตรา · ไม่มีต่อท้าย = ยอดเงิน · Sub = รวมของภารกิจ
       fltPay mTrv mAlw mDay = คอลัมน์ Total · misTot = รวมทุกภารกิจ (ไม่รวมภาคพื้น/SIM ซึ่งเป็นอัตราเดียว)
       ภารกิจที่สามขึ้นไป (ถ้าผู้ดูแลเพิ่ม) ไม่มีคอลัมน์บนกระดาษ — นับเข้ายอดรวม และบอกไว้ใน misNote */
    const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
    const hrs = v => { const t = String(v == null ? '' : v).trim(); if (!t) return 0;
      const m = /^(\d+):([0-5]?\d)$/.exec(t); return m ? +m[1] + +m[2] / 60 : (Number(t.replace(/,/g, '')) || 0); };
    const C = d.misCfg && d.misCfg.on ? d.misCfg : null;
    const base = (C && C.base) || 'D0507';
    const mis = (C && C.missions) || [{ code: 'D0507' }, { code: 'BSC' }];
    const second = (mis.find(m => m.code !== base) || { code: 'BSC' }).code;
    const z = { misOn: !!C, m1Code: base, m2Code: second, mFlt: 0, mTrv: 0, mAlw: 0, mDay: 0, misPay: 0, misTot: 0, fltPay: 0, misNote: '',
      payBasis: C && C.payType === 'daily' ? 'Daily wage' : 'Hourly', trvRetTxt: '' };
    ['m1', 'm2'].forEach(p => ['Flt', 'Trv', 'Alw', 'Day'].forEach(k => { z[p + k + 'N'] = 0; z[p + k + 'R'] = 0; z[p + k] = 0; }));
    z.m1Sub = 0; z.m2Sub = 0;
    const rows = (d.sheet || []).filter(r => r && (hrs(r.flt) > 0 || hrs(r.gnd) > 0));

    if (!C) {
      /* อัตราเดียว (ผู้ดูแลยังไม่ได้ตั้งอัตราแยกภารกิจ) — ชั่วโมงบินทั้งหมดอยู่คอลัมน์ D0507 ด้วย fltRate */
      const h = r2(rows.reduce((a, r) => a + hrs(r.flt), 0)), rt = Number(d.fltRate) || 0;
      z.m1FltN = h; z.m1FltR = rt; z.m1Flt = r2(h * rt);
      z.fltPay = z.m1Flt; z.m1Sub = z.m1Flt; z.misTot = z.m1Flt;
      return z;
    }

    const R = C.rates || {};
    const regOf = {}; mis.forEach(m => (m.regs || []).forEach(r => { regOf[String(r).toUpperCase().replace(/\s/g, '')] = m.code; }));
    const codes = mis.map(m => m.code);
    const misOf = row => {
      if (row.mis && codes.indexOf(row.mis) >= 0) return row.mis;       // เลือกในคอลัมน์ภารกิจ
      for (const part of String(row.place || '').toUpperCase().split(/[\/,;]+/)) {
        const p = part.replace(/\s/g, '');
        if (regOf[p]) return regOf[p];
        if (codes.indexOf(p) >= 0) return p;
      }
      return base;
    };
    const rate = (m, k) => Number((R[m] || {})[k]) || 0;
    const fl = {}, days = {}, warn = [];
    rows.forEach(r => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))) { warn.push('row without a date not counted for travel / allowance'); return; }
      const m = misOf(r);
      fl[m] = (fl[m] || 0) + hrs(r.flt);
      (days[r.date] = days[r.date] || []).indexOf(m) < 0 && days[r.date].push(m);
    });
    const dates = Object.keys(days).sort();
    // รายการรายวัน: อัตราสูงสุดของภารกิจในวันนั้น คิดกับภารกิจนั้น · เท่ากัน → ภารกิจหลัก
    const pick = (ms, k) => { let best = null;
      ms.forEach(m => { const v = rate(m, k); if (!best || v > best.v || (v === best.v && m === base)) best = { m, v }; });
      return best; };
    const by = {}; const B = m => (by[m] = by[m] || { flt: 0, fltN: 0, trv: 0, trvN: 0, alw: 0, alwN: 0, day: 0, dayN: 0 });
    Object.keys(fl).forEach(m => { B(m).fltN = fl[m]; B(m).flt = r2(fl[m] * rate(m, 'flt')); });
    const dn = y => Math.round(Date.UTC(+y.slice(0, 4), +y.slice(5, 7) - 1, +y.slice(8, 10)) / 864e5);
    const gap = C.gapDays == null ? 2 : Number(C.gapDays), trips = [];
    const ret = d.trvRet === true || (d.trvRet !== false && !!C.trvReturn);
    for (let a = 0; a < dates.length;) {
      let b = a;
      while (b + 1 < dates.length && dn(dates[b + 1]) - dn(dates[b]) - 1 <= gap) b++;
      trips.push({ d: dates[a], leg: 'arrival' });
      if (ret) trips.push({ d: dates[b], leg: 'return' });
      a = b + 1;
    }
    const tLines = [], mixed = [];
    trips.forEach(t => { const p = pick(days[t.d], 'trv'); if (p.v > 0) { B(p.m).trv += p.v; B(p.m).trvN++; tLines.push(t.d.slice(8) + ' ' + t.leg + ' ' + p.m); } });
    dates.forEach(dt => {
      const a = pick(days[dt], 'alw'); if (a.v > 0) { B(a.m).alw += a.v; B(a.m).alwN++; }
      if (C.payType === 'daily') { const w = pick(days[dt], 'day'); if (w.v > 0) { B(w.m).day += w.v; B(w.m).dayN++; } }
      if (days[dt].length > 1) mixed.push(dt.slice(8) + ' ' + days[dt].join('+') + ' → ' + a.m);
    });
    Object.keys(fl).forEach(m => { if (fl[m] > 0 && !rate(m, 'flt') && C.payType !== 'daily') warn.push('no flight rate for ' + m); });

    [['m1', base], ['m2', second]].forEach(([p, m]) => {
      const x = by[m] || B(m);
      z[p + 'FltN'] = r2(x.fltN); z[p + 'FltR'] = rate(m, 'flt'); z[p + 'Flt'] = r2(x.flt);
      z[p + 'TrvN'] = x.trvN; z[p + 'TrvR'] = rate(m, 'trv'); z[p + 'Trv'] = r2(x.trv);
      z[p + 'AlwN'] = x.alwN; z[p + 'AlwR'] = rate(m, 'alw'); z[p + 'Alw'] = r2(x.alw);
      z[p + 'DayN'] = x.dayN; z[p + 'DayR'] = rate(m, 'day'); z[p + 'Day'] = r2(x.day);
      z[p + 'Sub'] = r2(x.flt + x.trv + x.alw + x.day);
    });
    const sum = k => r2(Object.keys(by).reduce((s, m) => s + by[m][k], 0));
    z.fltPay = sum('flt'); z.mFlt = z.fltPay; z.mTrv = sum('trv'); z.mAlw = sum('alw'); z.mDay = sum('day');
    z.misPay = r2(z.mTrv + z.mAlw + z.mDay); z.misTot = r2(z.fltPay + z.misPay);
    z.trvRetTxt = ret ? 'Yes' : 'No';
    const extra = Object.keys(by).filter(m => m !== base && m !== second && (by[m].flt + by[m].trv + by[m].alw + by[m].day) > 0);
    const n2 = v => r2(v).toLocaleString('en-US', { minimumFractionDigits: 2 });
    z.misNote = []
      .concat(tLines.length ? ['Travel paid: ' + tLines.join(', ')] : [])
      .concat(mixed.length ? ['Days with more than one mission (paid once at the higher rate, charged to): ' + mixed.join(', ')] : [])
      .concat(extra.map(m => 'Other mission ' + m + ' (no column on the form, included in Total): '
        + n2(by[m].flt + by[m].trv + by[m].alw + by[m].day) + ' Baht'))
      .concat(warn.length ? ['Check: ' + warn.filter((w, i) => warn.indexOf(w) === i).join('; ')] : []).join('\n');
    return z;
  };
  /* ── เอกสารแนบทั้งใบ สำหรับกล่องด้านข้างของหน้าอนุมัติ / หน้าดูใบ ─────────────
     รวมทุกช่องชนิด attachments และ file ที่ผ่าน showIf พร้อมป้ายของช่อง (ใครแนบในส่วนไหน) */
  /* เลขเอกสารแนบ — ต่อจากเลขสูงสุดของทุกช่อง attachments ในใบ ไม่นำเลขที่เอาออกไปแล้วกลับมาใช้
     ข้อความที่อ้าง [เอกสารแนบ 3] ไว้แล้วจึงไม่ไปชี้เอกสารอื่นเมื่อมีการเอาฉบับก่อนหน้าออก */
  FormKit.prototype.nextAttNo = function () {
    let n = Number(this.data._attNo) || 0;
    Object.keys(this.fields).forEach(k => {
      if (this.fields[k].type !== 'attachments' || !Array.isArray(this.data[k])) return;
      this.data[k].forEach((it, i) => { n = Math.max(n, Number(it && it.no) || i + 1); });
    });
    this.data._attNo = n + 1;
    return n + 1;
  };

  /* แทรกข้อความอ้างอิงเอกสารแนบตรงเคอร์เซอร์ของช่องข้อความที่ใช้ล่าสุด
     เขียนค่าลงข้อมูลโดยไม่ rerender — เคอร์เซอร์ยังอยู่ในช่องพิมพ์ต่อได้ทันที */
  const TEXT_SEL = 'textarea:not([disabled]), input[type="text"]:not([disabled])';
  FormKit.prototype.insertRef = function (text) {
    // ช่องที่ยัง focus อยู่ (ปุ่มเลขกันไม่ให้เสีย focus) มาก่อน ไม่มีจึงใช้ช่องล่าสุดที่จำไว้
    const act = global.document.activeElement;
    let t = act && this._el && this._el.contains(act) && act.matches(TEXT_SEL) ? act : this._lastFocus;
    if (t && !t.isConnected && this._el) {
      const d = t.dataset, q = d.k ? `[data-k="${CSS.escape(d.k)}"]`
        : d.tk ? `[data-tk="${CSS.escape(d.tk)}"][data-tr="${d.tr}"][data-tc="${CSS.escape(d.tc)}"]` : '';
      t = q ? this._el.querySelector(q) : null;
    }
    if (!t || t.disabled || !t.isConnected) return false;
    const a = t.selectionStart == null ? t.value.length : t.selectionStart;
    const b = t.selectionEnd == null ? a : t.selectionEnd;
    const pre = t.value.slice(0, a), sp = pre && !/\s$/.test(pre) ? ' ' : '';
    t.value = pre + sp + text + t.value.slice(b);
    const pos = a + sp.length + text.length;
    t.focus(); try { t.setSelectionRange(pos, pos); } catch (e) {}
    if (t.dataset.k) this.set(t.dataset.k, t.value);
    else if (t.dataset.tk) {
      const f = this.fields[t.dataset.tk] || {};
      const arr = tableRows(f, this.data[t.dataset.tk]).map(r => Object.assign({}, r));
      if (arr[Number(t.dataset.tr)]) { arr[Number(t.dataset.tr)][t.dataset.tc] = t.value; this.set(t.dataset.tk, arr); }
    }
    return true;
  };

  FormKit.prototype.attachItems = function () {
    const ctx = this.ctx(), out = [];
    (this.def.sections || []).forEach(s => {
      if (!evalCond(s.showIf, ctx)) return;
      (s.fields || []).forEach(f => {
        if (!evalCond(f.showIf, ctx)) return;
        const v = this.data[f.k], src = this.labelOf(f);
        const can = !this.readonly && (!this.party || s.party === this.party);
        if (f.type === 'attachments' && Array.isArray(v)) v.forEach((it, i) => { if (it && (it.url || it.id)) out.push(Object.assign({ src, _k: f.k, _i: i, _rm: can }, it)); });
        if (f.type === 'file' && v && v.id) out.push(Object.assign({ kind: 'file', src }, v));
      });
    });
    out.forEach((it, i) => { if (!it.no) it.no = (it._i == null ? i : it._i) + 1; });
    return out.sort((x, y) => x.no - y.no);
  };

  /* ดูได้ในกรอบหรือไม่ — เฉพาะที่สร้าง URL ดูตัวอย่างเองจาก id ได้ (Drive · Google Docs/Sheets/Slides) และรูปภาพ
     เว็บอื่นส่วนใหญ่ห้ามแสดงในกรอบ (X-Frame-Options) ฝืนใส่จะได้หน้าข้อผิดพลาดของเบราว์เซอร์ — ให้เปิดแท็บใหม่แทน */
  function previewOf(it) {
    const ID = /^[A-Za-z0-9_-]{10,}$/;
    if (it.kind === 'file' && ID.test(it.id || '')) {
      if (/^image\//.test(it.mime || '')) return { img: 'https://drive.google.com/thumbnail?id=' + it.id + '&sz=w2000', frame: 'https://drive.google.com/file/d/' + it.id + '/preview' };
      return { frame: 'https://drive.google.com/file/d/' + it.id + '/preview' };
    }
    const u = String(it.url || '');
    let m = /^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{10,})/.exec(u);
    if (m) return { frame: 'https://drive.google.com/file/d/' + m[1] + '/preview' };
    m = /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{10,})/.exec(u);
    if (m) return { frame: 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview' };
    if (/^https?:\/\/[^\s?#]+\.(png|jpe?g|gif|webp)(\?[^\s]*)?$/i.test(u)) return { img: u };
    return null;
  }

  /* กล่องเอกสารแนบด้านขวา — หัวกล่อง · ช่องเพิ่มเอกสาร (ฝ่ายที่แนบได้) · รายการ · ดูตัวอย่าง · ขยายเต็มจอ
     โครงกล่องสร้างครั้งเดียว แต่ละส่วนวาดใหม่เฉพาะเมื่อเปลี่ยน — หน้าอนุมัติเรียกทุกครั้งที่พิมพ์
     ถ้าวาดทั้งกล่องทุกครั้ง กรอบดูตัวอย่างจะโหลดใหม่ตลอด และลิงก์ที่พิมพ์ค้างในช่องเพิ่มจะหาย
     จอแคบ (≤ 760px) กล่องเป็นแผ่นเลื่อนออกจากขวา เปิดด้วยปุ่มลอย "เอกสารแนบ" */
  FormKit.prototype.renderSide = function (el) {
    const self = this, ctx = this.ctx(), en = this.lang === 'en';
    const edit = [];
    if (!this.readonly) (this.def.sections || []).forEach(s => {
      if (this.party && s.party !== this.party) return;
      if (!evalCond(s.showIf, ctx)) return;
      (s.fields || []).forEach(f => { if (f.type === 'attachments' && evalCond(f.showIf, ctx)) edit.push(f); });
    });
    const items = this.attachItems();
    if (!items.length && !edit.length) { el.hidden = true; return; }
    el.hidden = false;
    if (!el.querySelector('.fk-side')) {
      el.innerHTML = `<button type="button" class="fk-side-handle"></button>
        <div class="fk-side"><div class="fk-side-h"></div><div class="fk-side-add"></div><div class="fk-side-v"></div></div>`;
      el._fkSig = el._fkAdd = null;
      /* ย่อ/กาง — จอแคบเริ่มแบบย่อเสมอ (กล่องจะทับฟอร์ม) · จอกว้างจำค่าที่ผู้ใช้เลือกไว้ */
      const narrow = () => global.innerWidth <= SIDE_NARROW;
      let saved = null; try { saved = global.localStorage.getItem('fk-side-off'); } catch (e) {}
      setSideOff(el, narrow() ? true : saved === '1');
      el.querySelector('.fk-side-handle').addEventListener('click', () => toggleSide(el, false));
      let wasNarrow = narrow();
      global.addEventListener('resize', () => { const n = narrow(); if (n && !wasNarrow) setSideOff(el, true); wasNarrow = n; });
    }
    const dir = (items.find(i => i.dir) || {}).dir;
    el.querySelector('.fk-side-handle').innerHTML = `<span class="ar" aria-hidden="true">«</span>${ICON_FILE}<span class="tx">${en ? 'Attachments' : 'เอกสารแนบ'} (${items.length})</span>`;
    el.querySelector('.fk-side-handle').setAttribute('aria-label', (en ? 'Show attachments' : 'แสดงเอกสารแนบ') + ' (' + items.length + ')');
    el.querySelector('.fk-side-h').innerHTML = `<b>${en ? 'Attachments' : 'เอกสารแนบ'} (${items.length})</b>${
      dir ? `<a href="https://drive.google.com/drive/folders/${esc(dir)}" target="_blank" rel="noopener">${en ? 'Drive folder' : 'โฟลเดอร์ใน Drive'} ↗</a>` : ''}
      <button type="button" class="fk-side-col" title="${en ? 'Collapse to the right' : 'ย่อไปทางขวา'}" aria-label="${en ? 'Collapse attachments' : 'ย่อกล่องเอกสารแนบ'}">»</button>`;
    el.querySelector('.fk-side-col').addEventListener('click', () => toggleSide(el, true));

    const rerender = () => {
      self.renderSide(el);
      if (self._el && self._el !== el) self.render(self._el);     // ตัวนับบนแท็บ / ข้อความสรุปของฟอร์มให้ตรง
    };
    const addSig = edit.map(f => f.k).join(',') + '|' + this.lang;
    const add = el.querySelector('.fk-side-add');
    if (el._fkAdd !== addSig) {
      el._fkAdd = addSig;
      add.hidden = !edit.length;
      add.innerHTML = edit.map(f => `<div class="fk-side-addf" data-fk="${esc(f.k)}">
        ${edit.length > 1 || f.label ? `<p class="lb">${esc(this.labelOf(f))}</p>` : ''}
        <div class="fk-att-add">
          <input type="url" data-atturl="${esc(f.k)}" placeholder="https://…" aria-label="URL">
          <input type="text" data-attnm="${esc(f.k)}" placeholder="${en ? 'Title (optional)' : 'ชื่อเอกสาร (ไม่บังคับ)'}" aria-label="${en ? 'Title' : 'ชื่อเอกสาร'}">
          <button type="button" class="fk-file-x" data-attadd="${esc(f.k)}">${en ? 'Add link' : 'เพิ่มลิงก์'}</button>
          <label class="fk-file-pick">
            <input type="file" data-attfu="${esc(f.k)}" hidden multiple${f.accept ? ` accept="${esc(f.accept)}"` : ''}>
            <span>${en ? 'Upload files' : 'อัปโหลดไฟล์'}</span>
          </label>
        </div>
        ${f.hint ? `<p class="hint">${esc(L(f.hint, this.lang))}</p>` : ''}
        <div class="fk-file-msg" data-fm="${esc(f.k)}"></div></div>`).join('');
      this.bindAttach(add, rerender);
    }
    FormKit.viewer(el.querySelector('.fk-side-v'), items, {
      lang: this.lang,
      /* ปุ่มเลข — แทรก [เอกสารแนบ n — ชื่อ] ลงช่องข้อความที่ใช้ล่าสุด (เฉพาะคนที่ยังแก้ช่องข้อความได้) */
      onRef: this.readonly ? null : it => {
        const ok = self.insertRef('[' + (en ? 'Attachment ' : 'เอกสารแนบ ') + it.no + ' — ' + (it.name || it.url || '') + ']');
        if (ok && global.innerWidth <= SIDE_NARROW) setSideOff(el, true);   // จอแคบ — ย่อกลับให้เห็นข้อความที่แทรก
        return ok;
      },
      onRemove: it => {
        const cur = Array.isArray(self.data[it._k]) ? self.data[it._k].slice() : [];
        cur.splice(it._i, 1); self.set(it._k, cur); rerender();
      },
    });
    /* ยึดกล่องกับจอ ตรงคอลัมน์ขวาของ grid — คำนวณใหม่ทุกครั้งที่ขนาดจอเปลี่ยน */
    const place = () => {
      const m = el.parentElement;
      if (!m || !m.classList.contains('withside') || global.innerWidth <= SIDE_NARROW) { el.style.left = el.style.width = ''; return; }
      const cs = getComputedStyle(m), cols = cs.gridTemplateColumns.split(' '), r = m.getBoundingClientRect();
      const w = parseFloat(cols[cols.length - 1]) || 360;
      el.style.width = w + 'px';
      el.style.left = (r.right - parseFloat(cs.paddingRight || 0) - w) + 'px';
    };
    if (!el._fkPlace) { el._fkPlace = place; global.addEventListener('resize', () => el._fkPlace()); }
    global.requestAnimationFrame(place);
  };

  /* ย่อกล่องเป็นแถบแคบติดขอบขวา / กางกลับ — คลาส off ที่กล่อง และ side-off ที่ grid ของหน้า (คอลัมน์ขวาแคบลง) */
  const SIDE_NARROW = 1100;
  function setSideOff(el, off) {
    el.classList.toggle('off', off);
    if (el.parentElement) el.parentElement.classList.toggle('side-off', off);
    if (el._fkPlace) global.requestAnimationFrame(el._fkPlace);
  }
  function toggleSide(el, off) {
    setSideOff(el, off);
    // จอแคบไม่จำ — เปิดครั้งหน้าก็เริ่มแบบย่อเพื่อไม่ทับฟอร์ม
    if (global.innerWidth > SIDE_NARROW) try { global.localStorage.setItem('fk-side-off', off ? '1' : '0'); } catch (e) {}
  }

  /* รายการ + ดูตัวอย่าง + ขยายเต็มจอ — วาดใหม่เฉพาะเมื่อรายการเปลี่ยน */
  FormKit.viewer = function (el, items, opts) {
    opts = opts || {};
    const lang = opts.lang || (global.D0507 && global.D0507.lang) || 'th', en = lang === 'en';
    const sig = JSON.stringify([lang, !!opts.onRef, items.map(i => [i.no, i.id || '', i.url || '', i.name || '', !!i._rm])]);
    if (el._fkSig === sig) return;
    el._fkSig = sig;
    if (!items.length) {
      el.innerHTML = `<p class="fk-side-empty">${en ? 'No attachments yet' : 'ยังไม่มีเอกสารแนบ'}</p>`;
      return;
    }
    let cur = Math.min(el._fkCur || 0, items.length - 1);
    el.innerHTML = `<ol class="fk-side-list">${items.map((it, ix) => `<li>${opts.onRef
        ? `<button type="button" class="no" data-vref="${ix}" title="${en ? 'Insert a reference to this document where you are typing' : 'แทรกการอ้างอิงเอกสารนี้ในช่องที่กำลังพิมพ์'}" aria-label="${en ? 'Reference attachment' : 'อ้างอิงเอกสารแนบ'} ${it.no}">${it.no}</button>`
        : `<span class="no">${it.no}</span>`}<button type="button" data-vi="${ix}" aria-current="${ix === cur}">
        <span class="ic">${it.kind === 'url' ? ICON_LINK : ICON_FILE}</span>
        <span class="nm">${esc(it.name || it.url || '')}<small>${esc(it.src || '')}${it.size ? ' · ' + fileSize(it.size) : ''}</small></span></button>${
        it._rm && opts.onRemove ? `<button type="button" class="rm" data-vr="${ix}" title="${en ? 'Remove' : 'เอาออก'}" aria-label="${en ? 'Remove' : 'เอาออก'} ${esc(it.name || '')}">✕</button>` : ''}</li>`).join('')}</ol>
      <div class="fk-side-bar"><span class="t"></span>
        <a class="op" target="_blank" rel="noopener">${en ? 'Open in new tab' : 'เปิดแท็บใหม่'} ↗</a>
        <button type="button" class="ex" title="${en ? 'Expand' : 'ขยาย'}">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
          ${en ? 'Expand' : 'ขยาย'}</button></div>
      <div class="fk-side-pv"></div>`;

    const pvHtml = it => {
      const p = previewOf(it);
      if (p && p.img && !p.frame) return `<img src="${esc(p.img)}" alt="${esc(it.name || '')}">`;
      if (p && p.frame) return `<iframe src="${esc(p.frame)}" title="${esc(it.name || '')}" loading="lazy" allow="autoplay"></iframe>`;
      return `<div class="fk-side-na"><p>${en ? 'This link cannot be shown inside the page.' : 'ลิงก์นี้แสดงในกรอบไม่ได้'}</p>
        <a href="${esc(it.url || '#')}" target="_blank" rel="noopener">${esc(it.url || '')}</a></div>`;
    };
    const show = ix => {
      cur = el._fkCur = ix;
      const it = items[ix];
      el.querySelectorAll('[data-vi]').forEach(b => b.setAttribute('aria-current', String(Number(b.dataset.vi) === ix)));
      el.querySelector('.fk-side-bar .t').textContent = it.name || it.url || '';
      el.querySelector('.fk-side-bar .op').href = it.url || '#';
      el.querySelector('.fk-side-pv').innerHTML = pvHtml(it);
    };
    el.querySelectorAll('[data-vi]').forEach(b => b.addEventListener('click', () => show(Number(b.dataset.vi))));
    el.querySelectorAll('[data-vref]').forEach(b => {
      b.addEventListener('mousedown', e => e.preventDefault());     // ไม่ให้ช่องที่กำลังพิมพ์เสียเคอร์เซอร์
      b.addEventListener('click', () => {
        const ok = opts.onRef(items[Number(b.dataset.vref)]);
        const t = el.querySelector('.fk-side-bar .t');
        if (!ok && t) { t.textContent = en ? 'Click in a text box first, then press the number' : 'คลิกในช่องข้อความก่อน แล้วกดเลขเอกสาร'; t.classList.add('warn'); }
        else if (t) { t.classList.remove('warn'); t.textContent = items[cur].name || items[cur].url || ''; }
      });
    });
    el.querySelectorAll('[data-vr]').forEach(b => b.addEventListener('click', () => {
      const it = items[Number(b.dataset.vr)];
      if (global.confirm((en ? 'Remove ' : 'เอา ') + (it.name || it.url || '') + (en ? ' from this form?' : ' ออกจากใบนี้?'))) opts.onRemove(it);
    }));
    el.querySelector('.ex').addEventListener('click', () => expand());
    show(cur);

    /* ขยายเต็มจอ — ลูกศรเลื่อนไปไฟล์ก่อน/ถัดไป · Esc หรือปุ่มปิดกลับมาที่เดิม */
    function expand() {
      const ov = document.createElement('div');
      ov.className = 'fk-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
      const paint = () => {
        const it = items[cur];
        ov.innerHTML = `<div class="fk-ov-h">
            <button type="button" data-mv="-1" ${cur === 0 ? 'disabled' : ''} aria-label="${en ? 'Previous' : 'ก่อนหน้า'}">‹</button>
            <span class="t">${cur + 1}/${items.length} · ${esc(it.name || it.url || '')}</span>
            <button type="button" data-mv="1" ${cur === items.length - 1 ? 'disabled' : ''} aria-label="${en ? 'Next' : 'ถัดไป'}">›</button>
            <a href="${esc(it.url || '#')}" target="_blank" rel="noopener">${en ? 'Open in new tab' : 'เปิดแท็บใหม่'} ↗</a>
            <button type="button" class="x" aria-label="${en ? 'Close' : 'ปิด'}">✕ ${en ? 'Close' : 'ปิด'}</button></div>
          <div class="fk-ov-b">${pvHtml(it)}</div>`;
        ov.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', () => { cur += Number(b.dataset.mv); show(cur); paint(); }));
        ov.querySelector('.x').addEventListener('click', close);
        ov.querySelector('.x').focus();
      };
      const key = e => { if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft' && cur > 0) { cur--; show(cur); paint(); }
        else if (e.key === 'ArrowRight' && cur < items.length - 1) { cur++; show(cur); paint(); } };
      function close() { document.removeEventListener('keydown', key); ov.remove(); document.body.style.overflow = ''; }
      document.addEventListener('keydown', key);
      document.body.appendChild(ov); document.body.style.overflow = 'hidden';
      paint();
    }
  };

  FormKit.evalCond = evalCond;
  FormKit.L = L;
  global.FormKit = FormKit;
})(window);
