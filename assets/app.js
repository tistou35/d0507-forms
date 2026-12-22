/* ============================================================
   app.js — โค้ดร่วมทุกหน้าของ d0507-forms
   · auth (โปรเจกต์ Firebase ของ d0507-forms เอง — แยกจาก d0507-audit)
   · ตัวจับคู่คำค้นที่รองรับภาษาไทย (ไม่มีช่องว่างระหว่างคำ)
   · ตัวช่วยเรื่องปลายทางของฟอร์ม
   ============================================================ */
(function (g) {
  'use strict';

  /* ── <dialog> สำหรับเบราว์เซอร์เก่า ─────────────────────
     iOS ก่อน 15.4 และ WebView รุ่นเก่าไม่มี showModal() — เรียกแล้ว error
     หน้าอนุมัติ · กรอกฟอร์ม · ใบเสร็จ · ตั้งค่าระบบ · ใบที่ส่งเข้ามา · จัดการฟอร์ม
     และตัวถ่ายรูปบัตรจะกดแล้วไม่มีอะไรเกิดขึ้น (พบจากการเข้าด้วยรหัสชั่วคราว 01 DEC 2026)
     เติมเฉพาะเมื่อไม่มีของจริง: showModal · show · close (+ event close) · open ·
     <form method="dialog"> ปิดหน้าต่างแทนการส่งฟอร์มไปโหลดหน้าใหม่ · Esc = cancel */
  (function dialogPoly() {
    if (typeof document === 'undefined') return;
    const probe = document.createElement('dialog');
    if (typeof probe.showModal === 'function') return;
    g.__d0507DialogPoly = true;
    const proto = Object.getPrototypeOf(probe);
    const st = document.createElement('style');
    st.textContent = 'dialog:not([open]){display:none}'
      + 'dialog[open]{display:block;position:fixed;top:50%;left:50%;-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%);'
      + 'margin:0;max-height:calc(100% - 32px);overflow:auto;z-index:1001;box-shadow:0 20px 60px rgba(0,0,0,.35)}'
      /* ความกว้าง ขอบ และระยะในกล่องปล่อยให้ CSS ของแต่ละหน้ากำหนด (selector เบากว่า dialog[open]) */
      + 'dialog{background:var(--surface,#fff);color:var(--fg-1,#111);border:0;border-radius:12px}'
      + '.d0507-backdrop{position:fixed;top:0;left:0;right:0;bottom:0;z-index:1000;background:rgba(0,0,0,.45)}';
    (document.head || document.documentElement).appendChild(st);
    const open = [];
    proto.show = function () { this.setAttribute('open', ''); };
    proto.showModal = function () {
      if (this.hasAttribute('open')) return;
      this.returnValue = '';
      const b = document.createElement('div'); b.className = 'd0507-backdrop';
      document.body.appendChild(b); this._d0507bd = b;
      this.setAttribute('open', ''); open.push(this);
      const f = this.querySelector('[autofocus],input,select,textarea,button');
      if (f) try { f.focus(); } catch (e) {}
    };
    proto.close = function (rv) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      if (this._d0507bd) { this._d0507bd.remove(); this._d0507bd = null; }
      const i = open.indexOf(this); if (i >= 0) open.splice(i, 1);
      if (rv !== undefined) this.returnValue = String(rv);
      this.dispatchEvent(new Event('close'));
    };
    if (!Object.getOwnPropertyDescriptor(proto, 'open')) {
      Object.defineProperty(proto, 'open', { configurable: true,
        get() { return this.hasAttribute('open'); },
        set(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); } });
    }
    let lastBtn = null;
    document.addEventListener('click', e => { lastBtn = e.target && e.target.closest ? e.target.closest('button,input[type=submit]') : null; }, true);
    document.addEventListener('submit', e => {
      const f = e.target;
      if (!f || !f.getAttribute || String(f.getAttribute('method') || '').toLowerCase() !== 'dialog') return;
      e.preventDefault();
      const d = f.closest('dialog');
      if (d) d.close(lastBtn && f.contains(lastBtn) ? lastBtn.value : undefined);
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !open.length) return;
      const d = open[open.length - 1], ev = new Event('cancel', { cancelable: true });
      d.dispatchEvent(ev);
      if (!ev.defaultPrevented) d.close();
    });
  })();

  const A = {};
  A.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  A.user = null;
  A.roles = [];
  A.reg = null;        // ตั้งค่าโดยหน้าเว็บ — เริ่มจากชุดสาธารณะ
  A.full = false;      // true เมื่อโหลดทะเบียนเต็มจาก Firestore สำเร็จ
  /* ── แผนกเจ้าของเอกสาร และคู่มือที่เอกสารสังกัด ─────────
     ทะเบียนเก็บไว้เป็นรหัสสองตัว (own) กับรายชื่อคู่มือ (lef) ซึ่งตรงกับ
     ตัวนำหน้าเลขกำกับบนกระดาษ เช่น IM-ECA-301-B เป็นของฝ่ายมาตรฐานการบิน
     เก็บชื่อไว้ที่เดียวตรงนี้ ทุกหน้าจะได้เรียกชื่อแผนกเหมือนกัน */
  A.DEPT = {
    OP: { th: 'ปฏิบัติการการบิน',  en: 'Flight Operations',  d: 'Ops · Dispatch' },
    IM: { th: 'มาตรฐานการบิน',     en: 'Instruction & Standards', d: 'HT · CFI · FIE' },
    ME: { th: 'ซ่อมบำรุง',         en: 'Maintenance',        d: 'CAMO · ช่างอากาศยาน' },
    QA: { th: 'ประกันคุณภาพ',      en: 'Quality Assurance',  d: 'CMM · ควบคุมเอกสาร' },
    SM: { th: 'นิรภัยการบิน',       en: 'Safety Management',  d: 'SM · SMS' },
    AD: { th: 'ธุรการและบุคคล',    en: 'Administration',     d: 'HR · ธุรการ' },
  };
  A.MANUAL = {
    OMA: { th: 'คู่มือปฏิบัติการ ภาค A', en: 'Operations Manual Part A' },
    OMM: { th: 'คู่มือปฏิบัติการ ภาค M', en: 'Operations Manual Part M' },
    TM:  { th: 'คู่มือการฝึกอบรม',       en: 'Training Manual' },
  };
  A.deptName   = k => A.L(A.DEPT[k]) || k || '—';
  A.manualName = k => A.L(A.MANUAL[k]) || k;

  A.isStaff = () => !!A.user && A.roles.some(r => A.STAFF_ROLES.indexOf(r) >= 0);
  /* ล็อกอินแล้ว — ไม่ว่าจะเป็นเจ้าหน้าที่หรือนักเรียน (ใช้ตัดสินว่าให้กรอกฟอร์มได้ไหม) */
  A.signedIn = () => !!A.user;
  /* ชื่อที่ใช้เติมให้อัตโนมัติในช่อง "ชื่อผู้กรอก" — โปรไฟล์ในทะเบียนมาก่อน
     เพราะเป็นชื่อที่ผู้ดูแลตั้งให้ตรงกับเอกสาร ส่วน displayName ผู้ใช้แก้เองได้ */
  A.myName = () => (A.profile && A.profile.name) || (A.user && (A.user.displayName || A.user.email)) || '';
  /* admin = แก้ทะเบียน นิยามฟอร์ม ผังผู้อนุมัติ ตั้งค่าระบบได้
     รายชื่ออยู่ที่ config/admins — ยังไม่มีเอกสารนั้น = เจ้าหน้าที่ทุกคนเป็น admin ชั่วคราว
     (ต้องตรงกับ rules ไม่งั้นหน้าจอโชว์ปุ่มที่กดแล้วโดนปฏิเสธ) */
  A.admins = null;
  A.isAdmin = () => A.isStaff() && !A.adminsErr && (A.admins === null || !A.admins.length
                                    || A.admins.indexOf(A.user.uid) >= 0);
  /* แถบบอกเมื่อโหลดข้อมูลบัญชีค้าง — ชื่อขั้นอยู่ท้ายข้อความให้แจ้งผู้ดูแลได้ */
  A.stuckBar = function () {
    if (typeof document === 'undefined' || !document.body) return;
    let b = document.getElementById('d0507-stuck');
    if (!b) { b = document.createElement('div'); b.id = 'd0507-stuck'; b.className = 'stalebar'; document.body.insertBefore(b, document.body.firstChild); }
    b.innerHTML = '<span>' + A.esc(A.L({ th: 'โหลดข้อมูลบัญชีไม่ครบ — ลองโหลดหน้าใหม่ ถ้ายังเป็นอยู่ให้ปิดแท็บอื่นของระบบนี้ก่อน',
      en: 'Account data did not finish loading — reload; if it persists, close other tabs of this site first' })) + ' (' + A.esc((A.stuck || []).join(', ')) + ')</span>'
      + '<button type="button" onclick="location.reload()">' + A.esc(A.L({ th: 'โหลดใหม่', en: 'Reload' })) + '</button>';
  };

  /* ── auth ─────────────────────────────────────────────── */
  A.initAuth = function (cfg, onChange) {
    if (!g.firebase) return;
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    /* Safari บางเครื่อง (22 DEC 2026 — บัญชี ACM เข้าใน Chrome ได้ Safari ไม่ได้): IndexedDB ไม่ตอบ
       Firebase Auth รุ่น compat ตรวจที่เก็บทุกแบบพร้อมกันด้วย Promise.all รวม IndexedDB เสมอ ถ้าตัวนั้นค้าง
       การเข้าสู่ระบบค้างทั้งหมด — เซิร์ฟเวอร์รับรหัสแล้วแต่หน้าไม่เคยได้คำตอบ ปุ่มจางค้าง
       (ทำซ้ำได้: ล็อก firebaseLocalStorageDb ด้วยการอัปเกรดที่ไม่จบ แล้ว signIn ค้างไม่จบ)
       เมื่อพบว่าค้าง จำไว้ 30 วันว่าเบราว์เซอร์นี้เก็บการเข้าสู่ระบบใน localStorage แทน
       ต้องตั้งก่อนอะไรก็ตามเรียก firebase.auth() / firestore() — ไม่งั้น Auth เริ่มด้วยค่าเดิมไปแล้ว */
    const AUTHLS = 'd0507-authls-until';
    A.authLocal = false;
    try {
      if (Number(localStorage.getItem(AUTHLS) || 0) > Date.now()) {
        const prov = firebase.app()._delegate.container.getProvider('auth');
        if (!prov.isInitialized()) {
          class LSPersist {
            constructor() { this.type = 'LOCAL'; }
            async _isAvailable() { try { localStorage.setItem('__d0507ls', '1'); localStorage.removeItem('__d0507ls'); return true; } catch (e) { return false; } }
            async _set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
            async _get(k) { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }
            async _remove(k) { localStorage.removeItem(k); }
            _addListener() {} _removeListener() {}
          }
          LSPersist.type = 'LOCAL';
          prov.initialize({ options: { persistence: [LSPersist] } });
          A.authLocal = true;
          console.info('[auth] เบราว์เซอร์นี้เก็บการเข้าสู่ระบบใน localStorage (IndexedDB เคยค้าง)');
        }
      }
    } catch (e) { console.warn('[auth] ตั้งที่เก็บการเข้าสู่ระบบสำรองไม่ได้', e); }
    /* เรียกเมื่อพบว่า Auth ค้าง — จำไว้ ปิดที่เก็บของ Firestore ด้วย (IndexedDB ตัวเดียวกัน) แล้วโหลดใหม่หนึ่งครั้ง */
    A.authHung = function () {
      if (A.authLocal) return false;                  // ใช้ localStorage อยู่แล้ว — ค้างด้วยเหตุอื่น
      try {
        const until = String(Date.now() + 30 * 86400e3);
        localStorage.setItem(AUTHLS, until); localStorage.setItem('d0507-nopersist-until', until);
        if (sessionStorage.getItem('d0507-authls-reloaded')) return false;
        sessionStorage.setItem('d0507-authls-reloaded', '1');
      } catch (e) { return false; }
      console.warn('[auth] การเข้าสู่ระบบค้าง (IndexedDB ไม่ตอบ) — เปลี่ยนไปใช้ localStorage แล้วโหลดใหม่');
      location.reload(); return true;
    };
    /* Auth ไม่เคยแจ้งสถานะเลยภายใน 10 วินาที = ค้างตั้งแต่เริ่ม (ไม่ว่าจะเข้าสู่ระบบอยู่หรือไม่ ปกติแจ้งในไม่กี่ร้อยมิลลิวินาที) */
    A._authFired = false;
    setTimeout(() => { if (!A._authFired) A.authHung(); }, 10000);
    A.db = firebase.firestore();
    /* เขียนตอนไม่มีเน็ตได้ แล้ว Firestore ส่งเองเมื่อสัญญาณกลับมา
       นักบินกรอกใบทดสอบการบินบนเครื่อง กดส่งตอนยังไม่มีสัญญาณ ใบต้องไม่หาย
       ล้มเหลวได้สองทางที่ยอมรับได้: เปิดหลายแท็บ (แท็บแรกได้สิทธิ์) หรือ
       เบราว์เซอร์ไม่รองรับ — ทั้งสองกรณีระบบยังทำงานปกติเมื่อมีเน็ต
       synchronizeTabs: false (01 DEC 2026) — เดิม true ทุกแท็บส่งงานผ่านแท็บหลักแท็บเดียว
       Safari พักแท็บเบื้องหลัง แท็บหลักถูกพักแล้วแท็บที่เปิดอยู่รอการอ่านข้อมูลไม่จบ
       (ปิดแท็บอื่นแล้วหาย) ตอนนี้แท็บแรกเก็บข้อมูลในเครื่อง แท็บอื่นทำงานเองแบบออนไลน์ ไม่รอกัน */
    /* Safari ของผู้ควบคุมเอกสาร 02 DEC 2026: การอ่านชุดแรกหลังเปิดหน้า (profile · admins · roleForms · registry)
       ค้างไม่จบ ทั้งที่เครือข่าย ใบผ่าน และ IndexedDB ปกติ และอ่านครั้งหลังจากตัวเดียวกันได้ใน 0.2 วินาที
       Chrome incognito (ไม่มีข้อมูลเก่า) ไม่เป็น — ค้างตอนตัวเชื่อมต่อหลักเริ่มทำงานกับที่เก็บข้อมูลเก่าในเครื่อง
       ถ้าการอ่านโปรไฟล์ตอนเปิดหน้าค้างเกิน 8 วินาที จำไว้ 7 วันว่าเบราว์เซอร์นี้ไม่ใช้ที่เก็บในเครื่อง
       แล้วโหลดหน้าใหม่ให้หนึ่งครั้ง — ไม่ลบที่เก็บ (ใบที่กรอกตอนออฟไลน์และยังไม่ได้ส่งอยู่ในนั้น)
       ระหว่าง 7 วันหน้าทำงานแบบออนไลน์ ส่งใบตอนไม่มีเน็ตไม่ได้ */
    const NOPERSIST = 'd0507-nopersist-until';
    let skip = false;
    try { skip = Number(localStorage.getItem(NOPERSIST) || 0) > Date.now(); } catch (e) {}
    A._persistSettled = skip;
    if (skip && !A._persist) {
      A._persist = Promise.resolve(); A.offlineReady = false; A.persistSkipped = true;
      console.info('[offline] ปิดที่เก็บข้อมูลในเครื่องของเบราว์เซอร์นี้ไว้ชั่วคราว (เคยค้าง)');
    }
    if (!A._persist) {
      A._persist = A.db.enablePersistence({ synchronizeTabs: false })
        .then(() => { A.offlineReady = true; A._persistSettled = true; })
        .catch(e => {
          A.offlineReady = false; A._persistSettled = true;
          console.warn('[offline] เก็บข้อมูลในเครื่องไม่ได้ — ต้องมีเน็ตตอนส่ง', e.code || e.message);
        });
    }
    A.persistHung = function () {
      if (A.persistSkipped) return false;             // ไม่ได้ใช้ที่เก็บในเครื่องอยู่แล้ว — ค้างด้วยเหตุอื่น
      try { localStorage.setItem(NOPERSIST, String(Date.now() + 7 * 86400e3)); } catch (e) { return false; }
      let again = false; try { again = !!sessionStorage.getItem('d0507-nopersist-reloaded'); sessionStorage.setItem('d0507-nopersist-reloaded', '1'); } catch (e) {}
      console.warn('[offline] อ่านข้อมูลตอนเปิดหน้าค้าง — ปิดที่เก็บข้อมูลในเครื่องไว้ 7 วันแล้วโหลดใหม่');
      if (!again) { location.reload(); return true; }
      return false;
    };
    /* ขั้นที่รอ Firestore — ถ้าขั้นใดค้างเกิน 8 วินาที (พบใน Safari 01 DEC 2026: เข้าสู่ระบบได้
       แต่หน้าไม่เคยวาดชื่อบัญชี เมนูผู้ดูแลค้างให้เห็น และงานของฉันว่าง) ให้เดินต่อ บอกผู้ใช้
       และบันทึกชื่อขั้นไว้ใน console ให้ตามต่อได้ ไม่ปล่อยหน้าค้างเงียบ */
    const STEP_MS = 8000;
    const step = (name, p) => new Promise(res => {
      let done = false;
      /* ขั้นก่อนหน้าค้างแล้ว = Firestore ไม่ตอบ ขั้นถัดไปไม่ต้องรอเต็ม 8 วินาที วาดหน้าให้เร็วที่สุด */
      const ms = (A.stuck && A.stuck.length) ? 1500 : STEP_MS;
      const tm = setTimeout(() => { if (done) return; done = true; A.stuck = (A.stuck || []).concat(name);
        console.warn('[auth] ค้างที่ขั้น ' + name + ' เกิน ' + STEP_MS / 1000 + ' วินาที — ข้ามไปก่อน');
        if (name === 'profile' && A.persistHung()) return;      // กำลังโหลดใหม่โดยไม่ใช้ที่เก็บในเครื่อง
        A.stuckBar(); res(undefined); }, ms);
      Promise.resolve(p).then(v => { if (done) return; done = true; clearTimeout(tm); res(v); },
                              e => { if (done) return; done = true; clearTimeout(tm); console.warn('[auth] ' + name, e); res(undefined); });
    });
    firebase.auth().onAuthStateChanged(async u => {
      A._authFired = true;
      A.user = (u && !u.isAnonymous) ? u : null;
      A.roles = [];
      A.profile = null;
      A.stuck = [];
      if (A.user) {
        const d = await step('profile', A.db.collection('users').doc(A.user.uid).get());
        if (d && d.exists) {
          A.profile = d.data();
          if (Array.isArray(A.profile.roles)) A.roles = A.profile.roles;
        } else if (d) {
          await step('ensureProfile', A.ensureProfile());
        }
      }
      A.admins = null;
      A.adminsErr = false;
      A.roleForms = null;
      if (A.user) {
        const d = await step('admins', A.db.collection('config').doc('admins').get());
        if (d) A.admins = (d.exists && d.data().uids) || [];
        else A.adminsErr = true;          // อ่านรายชื่อผู้ดูแลไม่ได้ ≠ ไม่มีรายชื่อ — ไม่เปิดเมนูผู้ดูแลให้
        await step('roleForms', A.loadRoleForms());
      }
      A.full = false;
      if (A.user && A.reg) await step('registry', A.hydrate());
      /* เข้าด้วยอีเมล + รหัสชั่วคราวที่ผู้ดูแลตั้งให้ → ต้องตั้งรหัสใหม่ก่อนใช้งาน
         เข้าด้วย Google ไม่ต้อง (รหัสชั่วคราวใช้กับการเข้าด้วยอีเมลเท่านั้น) */
      A.signInBy = '';
      if (A.user) { const r = await step('token', A.user.getIdTokenResult()); A.signInBy = (r && r.signInProvider) || ''; }
      A.paintAuth();
      A.paintFormCount();
      A.queueCount();
      A.notifyWatch();
      /* หน้าต่างตั้งรหัสใหม่ล้มเมื่อไร หน้าต้องเดินต่อได้ — ไม่งั้นหน้าเข้าสู่ระบบค้างทั้งหน้า */
      /* ผู้ใช้เลือก Later ได้ — ไม่ถามซ้ำทุกหน้าจนกว่าจะปิดเบราว์เซอร์ (sessionStorage) ธงยังอยู่ เข้าครั้งหน้าถามอีก */
      let later = false; try { later = !!(A.user && sessionStorage.getItem('d0507-pw-later-' + A.user.uid)); } catch (e) {}
      try { if (A.user && A.profile && A.profile.mustChangePw && A.signInBy === 'password' && !later) A.pwDialog(true); }
      catch (e) { console.error('[pw] เปิดหน้าต่างตั้งรหัสใหม่ไม่ได้', e); }
      if (onChange) onChange(A.user, A.roles);
    });
  };
  /* ทะเบียนเต็ม (มี control code · สถานะ LEF · หมายเหตุ) อ่านได้เฉพาะเจ้าหน้าที่
     เก็บที่ registry/current ใน Firestore ไม่ฝังในไฟล์ที่ host แบบสาธารณะ
     mutate ออบเจ็กต์เดิมเพื่อให้หน้าที่อ้างถึงอยู่แล้วเห็นค่าใหม่ทันที */
  A.hydrate = async function () {
    try {
      const d = await A.db.collection('registry').doc('current').get();
      if (!d.exists) return;
      const full = d.data();
      if (full.forms) { A.reg.forms.length = 0; full.forms.forEach(f => A.reg.forms.push(f)); }
      if (full.status) Object.assign(A.reg.status, full.status);
      if (full.lefcount) Object.assign(A.reg.lefcount, full.lefcount);
      A.full = true;
    } catch (e) { /* ยังไม่ได้อัปโหลดทะเบียน หรือ rule ไม่อนุญาต — ใช้ชุดสาธารณะต่อไป */ }
  };

  /* เครื่องหมาย G ของ Google — ตามข้อกำหนดการใช้ตราสัญลักษณ์ ปุ่มเข้าสู่ระบบต้องใช้ตัว G
     ไม่ใช่ไอคอนซองจดหมายของ Gmail ซึ่งเป็นคนละบริการกัน */
  A.googleMark = (size) => `<svg width="${size || 18}" height="${size || 18}" viewBox="0 0 48 48"
     aria-hidden="true" focusable="false" style="flex:none"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8
     C35.9 2.4 30.400 0 24 0 14.6 0 6.5 5.4 2.5 13.2l7.9 6.2C12.3 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4"
     d="M46.98 24.55c0-1.6-.15-3.15-.4-4.65H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36
     7.09-17.55z"/><path fill="#FBBC05" d="M10.39 28.62A14.5 14.5 0 0 1 9.64 24c0-1.61.29-3.16.75-4.62l-7.9-6.19A23.97
     23.97 0 0 0 0 24c0 3.88.93 7.54 2.49 10.81l7.9-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13
     15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

  /* ข้อความผิดพลาดตอนเข้าสู่ระบบ — Firebase ส่งมาเป็นอังกฤษปนรหัส เช่น
     "Firebase: Error (auth/invalid-credential)." ซึ่งคนกรอกอ่านแล้วไม่รู้ว่าต้องทำอะไรต่อ
     แปลเป็นประโยคที่บอกทางออก และคงรหัสไว้ท้ายข้อความสำหรับคนที่ต้องแจ้งปัญหา */
  A.AUTH_ERR = {
    'auth/invalid-credential':        { th: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', en: 'Wrong email or password' },
    'auth/wrong-password':            { th: 'รหัสผ่านไม่ถูกต้อง', en: 'Wrong password' },
    'auth/user-not-found':            { th: 'ยังไม่มีบัญชีของอีเมลนี้ — กดสมัครใหม่ก่อน', en: 'No account for this email — create one first' },
    'auth/invalid-email':             { th: 'รูปแบบอีเมลไม่ถูกต้อง', en: 'That email address is not valid' },
    'auth/missing-password':          { th: 'ยังไม่ได้กรอกรหัสผ่าน', en: 'Enter your password' },
    'auth/weak-password':             { th: 'รหัสผ่านสั้นเกินไป — อย่างน้อย 6 ตัว', en: 'Password too short — at least 6 characters' },
    'auth/email-already-in-use':      { th: 'อีเมลนี้มีบัญชีอยู่แล้ว — กดเข้าสู่ระบบด้วยอีเมลแทน', en: 'This email already has an account — sign in instead' },
    'auth/user-disabled':             { th: 'บัญชีนี้ถูกระงับ — ติดต่อผู้ดูแลระบบ', en: 'This account is disabled — contact the administrator' },
    'auth/too-many-requests':         { th: 'ลองผิดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่', en: 'Too many attempts — wait a moment and try again' },
    'auth/network-request-failed':    { th: 'เครือข่ายมีปัญหา — ตรวจสัญญาณแล้วลองใหม่', en: 'Network problem — check your connection and try again' },
    'auth/popup-closed-by-user':      { th: 'ปิดหน้าต่าง Google ก่อนเลือกบัญชี', en: 'The Google window closed before an account was chosen' },
    'auth/cancelled-popup-request':   { th: 'ยกเลิกการเข้าสู่ระบบด้วย Google', en: 'Google sign-in was cancelled' },
    'auth/popup-blocked':             { th: 'เบราว์เซอร์บล็อกหน้าต่าง Google — อนุญาต pop-up แล้วลองใหม่', en: 'The browser blocked the Google window — allow pop-ups and try again' },
    'auth/operation-not-allowed':     { th: 'ยังไม่ได้เปิดวิธีเข้าสู่ระบบนี้ในระบบ — แจ้งผู้ดูแล', en: 'This sign-in method is not enabled — tell the administrator' },
    'auth/unauthorized-domain':       { th: 'โดเมนนี้ยังไม่ได้รับอนุญาตให้เข้าสู่ระบบ — แจ้งผู้ดูแล', en: 'This domain is not authorised for sign-in — tell the administrator' },
  };
  A.authError = function (e) {
    const code = (e && e.code) || '';
    const m = A.AUTH_ERR[code];
    return m ? A.L(m) + (code ? ' (' + code.replace('auth/', '') + ')' : '')
             : (e && e.message) || String(e);
  };

  /* คืน promise เสมอ ให้หน้าที่เรียกเลือกเองว่าจะแสดงข้อความผิดพลาดตรงไหน
     เดิมดักด้วย alert() ในตัวมันเอง หน้าไหนอยากขึ้นข้อความในกล่องของตัวเองจึงทำไม่ได้ */
  A.login  = () => firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
  A.loginEmail = (em, pw) => firebase.auth().signInWithEmailAndPassword(em, pw);
  A.signup = (em, pw) => firebase.auth().createUserWithEmailAndPassword(em, pw);
  A.logout = () => firebase.auth().signOut();

  /* ตัวเลขบนเมนู "งานของฉัน" — งานที่ส่งถึงฉันและยังเปิดอยู่ ทุกหน้า
     เดิมมีแค่หน้างานของฉันที่นับ หน้าอื่นขึ้น 0 ที่เขียนไว้ในแม่แบบตลอด ·
     กรองด้วย assigneeUid อย่างเดียวแล้วนับ state ในเครื่อง — where สองช่องต้องมี composite index
     ซึ่งไม่มี คำค้นจึงล้มเงียบ ๆ (หน้าแรกเคยเป็นแบบนั้น) */
  A.queueCount = async function () {
    const els = document.querySelectorAll('[data-cnt="queue"]');
    if (!els.length) return;
    if (!A.user) { els.forEach(e => { e.textContent = ''; e.style.display = 'none'; }); return; }
    try {
      const s = await A.db.collection('tasks').where('assigneeUid', '==', A.user.uid).get();
      const n = s.docs.filter(d => d.data().state === 'open').length;
      els.forEach(e => { e.textContent = n; e.style.display = n ? '' : 'none'; });   // .pill เป็น display:grid ทับ hidden
      A.myOpenTasks = s.docs.filter(d => d.data().state === 'open').map(d => Object.assign({ id: d.id }, d.data()));
      return n;
    } catch (e) { els.forEach(el => { el.textContent = '—'; el.style.display = ''; }); }
  };

  /* ── การแจ้งเตือนในแอป (notifications) ──────────────────────
     เอกสาร: { uid ผู้รับ · title · body · link · kind · ref · fromUid · fromName · at · read }
     เขียนจากหน้าเว็บตอนเกิดเหตุ (กรรมการลงนาม · ใบอนุมัติ ฯลฯ) — firestore.rules: เจ้าหน้าที่สร้างได้
     ในนามตัวเองเท่านั้น · ผู้รับอ่าน ทำเครื่องหมายว่าอ่านแล้ว และลบของตัวเองได้
     ฟังแบบสด (onSnapshot) ตัวเลขบนกระดิ่งขึ้นทันทีที่มีเรื่องใหม่ ไม่ต้องโหลดหน้าใหม่
     ค้นด้วย uid ช่องเดียวแล้วเรียงในเครื่อง — where + orderBy ต้องมี composite index */
  A.NOTIF = [];
  A.notify = async function (uids, n) {
    if (!A.user) return;
    const me = A.user.uid, seen = {};
    const to = (uids || []).filter(u => u && u !== me && !seen[u] && (seen[u] = 1));
    for (const uid of to) {
      try {
        await A.db.collection('notifications').add({ uid, title: String(n.title || '').slice(0, 200),
          body: String(n.body || '').slice(0, 500), link: n.link ? new URL(n.link, location.href).href : '', kind: n.kind || '', ref: n.ref || '',
          fromUid: me, fromName: A.myName() || A.user.email || '', read: false,
          at: firebase.firestore.FieldValue.serverTimestamp() });
      } catch (e) { console.warn('[notify]', e.code || e.message); }
    }
  };
  A.notifyWatch = function () {
    if (A._notifUnsub) { A._notifUnsub(); A._notifUnsub = null; }
    A.NOTIF = [];
    if (!A.user) return;
    let first = true;
    A._notifUnsub = A.db.collection('notifications').where('uid', '==', A.user.uid).onSnapshot(s => {
      const ms = v => (v && v.toMillis ? v.toMillis() : Date.now());
      const before = new Set(A.NOTIF.map(x => x.id));
      A.NOTIF = s.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => ms(b.at) - ms(a.at));
      const unread = A.NOTIF.filter(x => !x.read);
      const el = document.getElementById('d0507-bellN');
      if (el) { el.textContent = unread.length > 99 ? '99+' : unread.length; el.style.display = unread.length ? '' : 'none'; }
      if (!first) unread.filter(x => !before.has(x.id)).slice(0, 3).forEach(x => A.notifyToast(x));
      first = false;
      if (document.getElementById('d0507-npanel')) A.notifyPanel(true);
    }, e => console.warn('[notify] ฟังการแจ้งเตือนไม่ได้', e.code || e.message));
  };
  A.notifyToast = function (x) {
    const t = document.createElement('a');
    t.href = x.link || '#'; t.className = 'ntoast';
    t.innerHTML = `<b>${A.esc(x.title)}</b>${x.body ? `<span>${A.esc(x.body)}</span>` : ''}`;
    t.onclick = () => { A.notifyRead(x.id); };
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('out'), 6500); setTimeout(() => t.remove(), 7000);
  };
  /* มือถือ — แถบบนเหลือแค่รูปย่อชื่อ กดแล้วเปิดเมนู: ชื่อ บทบาท เปลี่ยนรหัสผ่าน ออกจากระบบ
     จอกว้างไม่ทำอะไร (ปุ่มรหัสผ่านและออกจากระบบอยู่บนแถบแล้ว) */
  A.acctMenu = function () {
    if (window.innerWidth > 720 || !A.user) return;
    let p = document.getElementById('d0507-amenu');
    if (p) { p.remove(); return; }
    p = document.createElement('div'); p.id = 'd0507-amenu'; p.className = 'npanel';
    const pw = (A.user.providerData || []).some(x => x.providerId === 'password');
    p.innerHTML = `<div class="nh"><b>${A.esc(A.myName())}</b></div>
      <div class="ni" style="cursor:default"><span>${A.esc(A.roles.length ? A.roleNames().join(' · ') : A.t('noRole'))}</span></div>
      ${pw ? `<a class="ni" href="#" id="amPw"><b>${A.esc(A.L({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }))}</b></a>` : ''}
      <a class="ni" href="#" id="amOut"><b>${A.esc(A.t('signOut'))}</b></a>`;
    document.body.appendChild(p);
    if (pw) p.querySelector('#amPw').onclick = e => { e.preventDefault(); p.remove(); A.pwDialog(false); };
    p.querySelector('#amOut').onclick = e => { e.preventDefault(); p.remove(); A.logout(); };
    setTimeout(() => document.addEventListener('click', function off(e) {
      if (!p.contains(e.target) && !(e.target.closest && e.target.closest('.acct.me'))) { p.remove(); document.removeEventListener('click', off); }
    }), 0);
  };
  /* หน้าเปิดค้างไว้นานแล้วมีรุ่นใหม่ขึ้นเว็บ — บอกให้โหลดใหม่
     ตรวจเมื่อกลับมาที่แท็บ (ไม่ถี่กว่า 2 นาที) เทียบรหัสรุ่นในหน้ากับหน้าบนเซิร์ฟเวอร์ */
  A.buildCheck = async function () {
    const mine = document.querySelector('meta[name="d0507-build"]');
    if (!mine || document.getElementById('d0507-stale')) return;
    if (A._bcAt && Date.now() - A._bcAt < 120000) return;
    A._bcAt = Date.now();
    try {
      const t = await (await fetch(location.pathname + '?bc=' + Date.now(), { cache: 'no-store' })).text();
      const m = /<meta name="d0507-build" content="([0-9a-f]+)">/.exec(t);
      if (!m || m[1] === mine.content) return;
      const b = document.createElement('div'); b.id = 'd0507-stale'; b.className = 'stalebar';
      b.innerHTML = `<span>${A.esc(A.L({ th: 'มีระบบรุ่นใหม่ — โหลดหน้านี้ใหม่ก่อนลงนามหรือส่งใบ', en: 'A newer version is available — reload before signing or submitting' }))}</span>
        <button type="button" onclick="location.reload()">${A.esc(A.L({ th: 'โหลดใหม่', en: 'Reload' }))}</button>`;
      document.body.prepend(b);
    } catch (e) { /* ออฟไลน์ — ไม่ต้องบอก */ }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') A.buildCheck(); });
  setInterval(() => { if (document.visibilityState === 'visible') A.buildCheck(); }, 600000);

  A.notifyRead = function (id) {
    return A.db.collection('notifications').doc(id).update({ read: true, readAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
  };
  A.notifyPanel = function (refresh) {
    let p = document.getElementById('d0507-npanel');
    if (p && !refresh) { p.remove(); return; }
    if (!p) {
      p = document.createElement('div'); p.id = 'd0507-npanel'; p.className = 'npanel';
      document.body.appendChild(p);
      setTimeout(() => document.addEventListener('click', function off(e) {
        if (!p.contains(e.target) && !(e.target.closest && e.target.closest('#d0507-bell'))) { p.remove(); document.removeEventListener('click', off); }
      }), 0);
    }
    const L = A.L, esc = A.esc, list = A.NOTIF.slice(0, 30), unread = A.NOTIF.filter(x => !x.read).length;
    const when = v => { try { const d = v.toDate(), b = new Date(d.getTime() + 7 * 3600e3), M = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      return String(b.getUTCDate()).padStart(2, '0') + ' ' + M[b.getUTCMonth()] + ' ' + String(b.getUTCHours()).padStart(2, '0') + ':' + String(b.getUTCMinutes()).padStart(2, '0'); } catch (e) { return ''; } };
    p.innerHTML = `<div class="nh"><b>${esc(L({ th: 'การแจ้งเตือน', en: 'Notifications' }))}</b>
        ${unread ? `<button type="button" id="nAll">${esc(L({ th: 'อ่านทั้งหมดแล้ว', en: 'Mark all read' }))}</button>` : ''}</div>
      ${list.length ? list.map(x => `<a class="ni${x.read ? '' : ' un'}" href="${esc(x.link || '#')}" data-n="${esc(x.id)}">
          <b>${esc(x.title)}</b>${x.body ? `<span>${esc(x.body)}</span>` : ''}
          <i>${esc(when(x.at))}${x.fromName ? ' · ' + esc(x.fromName) : ''}</i></a>`).join('')
        : `<div class="ne">${esc(L({ th: 'ยังไม่มีการแจ้งเตือน', en: 'No notifications yet' }))}</div>`}`;
    p.querySelectorAll('[data-n]').forEach(a => a.addEventListener('click', () => A.notifyRead(a.dataset.n)));
    const all = p.querySelector('#nAll');
    if (all) all.onclick = async () => { for (const x of A.NOTIF.filter(y => !y.read)) await A.notifyRead(x.id); };
  };

  /* เปลี่ยนรหัสผ่าน — force = รหัสชั่วคราวจากผู้ดูแล ปิดไม่ได้จนกว่าจะตั้งใหม่ (หรือออกจากระบบ)
     ไม่ force = เปลี่ยนเอง ต้องใส่รหัสเดิมยืนยันตัวตนก่อน (Firebase บังคับเมื่อเข้าสู่ระบบมานาน) */
  A.pwDialog = function (force) {
    const L = A.L, esc = A.esc;
    let dlg = document.getElementById('d0507-pw');
    if (dlg) dlg.remove();
    /* เบราว์เซอร์เก่า (iOS ก่อน 15.4 · WebView รุ่นเก่า) ไม่มี <dialog>.showModal —
       เดิมเรียกแล้ว error ทั้งตัวจัดการเข้าสู่ระบบหยุด หน้าเข้าสู่ระบบค้างปุ่มกดไม่ได้
       (เกิดกับผู้ใช้รหัสชั่วคราว 01 DEC 2026) จึงใช้กล่องลอยแทนเมื่อไม่รองรับ */
    const native = !g.__d0507DialogPoly && typeof document.createElement('dialog').showModal === 'function';
    dlg = document.createElement(native ? 'dialog' : 'div'); dlg.id = 'd0507-pw';
    dlg.style.cssText = 'max-width:420px;width:calc(100% - 32px);border:0;border-radius:12px;padding:22px;margin:auto;inset:0;'
      + 'box-shadow:0 20px 60px rgba(0,0,0,.35);background:var(--surface,#fff);color:var(--fg-1,#111)';
    if (!native) {
      const veil = document.createElement('div');
      veil.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:1000;background:rgba(0,0,0,.45);'
        + 'display:flex;align-items:center;justify-content:center;overflow:auto;padding:16px 0';
      dlg.style.position = 'relative';
      dlg.showModal = () => { veil.appendChild(dlg); document.body.appendChild(veil); };
      dlg.close = () => { veil.remove(); };
      Object.defineProperty(dlg, 'open', { get: () => !!veil.parentNode });
    }
    dlg.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:12px">
      <b style="font-size:16px">${esc(force ? L({ th: 'ตั้งรหัสผ่านใหม่ก่อนใช้งาน', en: 'Set a new password to continue' })
                                     : L({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }))}</b>
      ${force ? `<p style="font-size:13.5px;margin:0;color:var(--fg-2)">${esc(L({ th: 'คุณเข้าด้วยรหัสชั่วคราวที่ผู้ดูแลตั้งให้ ควรตั้งรหัสของคุณเอง — หรือกด Later แล้วตั้งทีหลังได้ที่ปุ่มรหัสผ่านบนแถบบน', en: 'You signed in with a temporary password set by an administrator. Choose your own password, or press "Later" and change it from the password button in the top bar.' }))}</p>`
              : `<label style="font-size:13px">${esc(L({ th: 'รหัสผ่านเดิม', en: 'Current password' }))}<input id="pwOld" type="password" autocomplete="current-password" style="width:100%;min-height:40px;margin-top:4px"></label>`}
      <label style="font-size:13px">${esc(L({ th: 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)', en: 'New password (at least 8 characters)' }))}<input id="pwNew" type="password" autocomplete="new-password" style="width:100%;min-height:40px;margin-top:4px"></label>
      <label style="font-size:13px">${esc(L({ th: 'ยืนยันรหัสผ่านใหม่', en: 'Confirm new password' }))}<input id="pwNew2" type="password" autocomplete="new-password" style="width:100%;min-height:40px;margin-top:4px"></label>
      <p id="pwErr" style="color:var(--red-600);font-size:13px;margin:0" hidden></p>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        ${force ? `<button type="button" class="big sec" id="pwOut">${esc(L({ th: 'ออกจากระบบ', en: 'Sign out' }))}</button>
                   <button type="button" class="big sec" id="pwLater">Later</button>`
                : `<button type="button" class="big sec" id="pwCancel">${esc(L({ th: 'ยกเลิก', en: 'Cancel' }))}</button>`}
        <button type="button" class="big pri" id="pwGo">${esc(L({ th: 'บันทึก', en: 'Save' }))}</button></div></form>`;
    document.body.appendChild(dlg);
    const $ = id => document.getElementById(id), err = t => { $('pwErr').hidden = !t; $('pwErr').textContent = t || ''; };
    const later = () => { try { sessionStorage.setItem('d0507-pw-later-' + firebase.auth().currentUser.uid, '1'); } catch (e) {} dlg.close(); };
    if (force) dlg.addEventListener('cancel', e => { e.preventDefault(); later(); });   // Esc = Later
    if ($('pwLater')) $('pwLater').onclick = later;
    if ($('pwOut')) $('pwOut').onclick = () => { dlg.close(); A.logout(); };
    if ($('pwCancel')) $('pwCancel').onclick = () => dlg.close();
    $('pwGo').onclick = async () => {
      const n = $('pwNew').value, n2 = $('pwNew2').value;
      if (n.length < 8) return err(L({ th: 'รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว', en: 'At least 8 characters' }));
      if (n !== n2) return err(L({ th: 'รหัสผ่านใหม่สองช่องไม่ตรงกัน', en: 'The two new passwords do not match' }));
      $('pwGo').disabled = true; err('');
      try {
        const u = firebase.auth().currentUser;
        if (!force) await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, $('pwOld').value));
        await u.updatePassword(n);
        try { await A.db.collection('users').doc(u.uid).set({ mustChangePw: false,
                pwChangedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); } catch (e) {}
        if (A.profile) A.profile.mustChangePw = false;
        dlg.close(); alert(L({ th: 'เปลี่ยนรหัสผ่านแล้ว', en: 'Password changed' }));
      } catch (e) {
        $('pwGo').disabled = false;
        err(e && e.code === 'auth/requires-recent-login'
          ? L({ th: 'เข้าสู่ระบบมานานแล้ว — ออกแล้วเข้าใหม่ก่อนเปลี่ยนรหัส', en: 'Please sign out and sign in again first' })
          : A.authError(e));
      }
    };
    dlg.showModal();
  };

  /* แถบผู้ใช้ + ซ่อนเมนูของเจ้าหน้าที่เมื่อยังไม่ login */
  A.paintAuth = function () {
    const box = document.getElementById('authbox');
    const base = (g.BASE || '');
    if (box) {
      /* ล็อกอินแล้วขึ้นชื่อผู้ใช้เสมอ ไม่ใช่เฉพาะเจ้าหน้าที่ — นักเรียนก็ล็อกอิน
         ถ้าเช็ก isStaff() ตรงนี้ นักเรียนที่ล็อกอินแล้วจะเห็นปุ่ม "เข้าสู่ระบบ" ค้างอยู่
         ทั้งที่ล็อกอินอยู่ กดแล้ววนกลับมาหน้าเดิมไม่รู้จบ */
      box.innerHTML = A.signedIn()
        ? `<button type="button" class="bell" id="d0507-bell" aria-label="${A.esc(A.L({ th: 'การแจ้งเตือน', en: 'Notifications' }))}"
             onclick="D0507.notifyPanel()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>
             <path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg><span class="b" id="d0507-bellN" style="display:none"></span></button>
           <span class="acct me" onclick="D0507.acctMenu()"><span class="av">${A.esc((A.myName() || '?').slice(0, 2).toUpperCase())}</span>
             <span class="who"><b>${A.esc(A.myName())}</b>
             <span>${A.roles.length ? A.esc(A.roleNames().join(' · ')) : A.esc(A.t('noRole'))}</span></span></span>
           ${(A.user.providerData || []).some(p => p.providerId === 'password')
             ? `<a class="acct pw" href="#" onclick="D0507.pwDialog(false);return false" style="padding:0 12px">
                  <span class="who"><b>${A.esc(A.L({ th: 'รหัสผ่าน', en: 'Password' }))}</b><span>${A.esc(A.L({ th: 'เปลี่ยน', en: 'Change' }))}</span></span></a>` : ''}
           <a class="acct out" href="#" onclick="D0507.logout();return false" style="padding:0 16px">
             <span class="who"><b>${A.esc(A.t('signOut'))}</b><span>${A.esc(A.t('signOutSub'))}</span></span></a>`
        : `<a class="acct" href="${base}staff-login/?next=${
             encodeURIComponent(location.pathname + location.search)}" style="padding:0 16px">
             <span class="who"><b>${A.esc(A.t('signIn'))}</b><span>${A.esc(A.t('signInSub'))}</span></span></a>`;
    }
    document.querySelectorAll('.staffonly').forEach(el => el.classList.toggle('hide', !A.isStaff()));
    /* useronly = ทุกคนที่ล็อกอิน รวมนักเรียน — งานของฉันมีใบที่ตัวเองส่งไปด้วย
       ใส่คู่กับ staffonly ไม่ได้ เพราะ staffonly ซ่อนทุกอย่างจากนักเรียน */
    document.querySelectorAll('.useronly').forEach(el => el.classList.toggle('hide', !A.signedIn()));
    document.querySelectorAll('.adminonly').forEach(el => el.classList.toggle('hide', !A.isAdmin()));
  };

  A.ROLE_N = {
    stu: { th: 'นักเรียน', en: 'Student' },
    ins: { th: 'ครูการบิน / ครูภาคทฤษฎี', en: 'Flight / theoretical knowledge instructor' },
    mnt: { th: 'ช่างอากาศยาน', en: 'Aircraft maintenance' },
    ops: { th: 'ฝ่ายปฏิบัติการ', en: 'Flight operations' },
    mgt: { th: 'ฝ่ายบริหาร', en: 'Management' },
    sms: { th: 'นิรภัยการบิน (SMS)', en: 'Safety management (SMS)' },
  };
  /* บทบาทที่ถือว่าเป็นเจ้าหน้าที่ — นักเรียน (stu) ล็อกอินได้เหมือนกันแต่ไม่ใช่เจ้าหน้าที่
     เดิมวัดจาก "ล็อกอินแล้วและไม่ใช่ anonymous" ซึ่งใช้ได้ตอนที่มีแต่เจ้าหน้าที่เท่านั้น
     ที่ล็อกอิน พอนักเรียนต้องล็อกอินด้วย เกณฑ์เดิมจะยกนักเรียนขึ้นเป็นเจ้าหน้าที่ทั้งกอง */
  A.STAFF_ROLES = ['ins', 'mnt', 'ops', 'mgt', 'sms'];
  A.roleNames = () => A.roles.map(r => A.L(A.ROLE_N[r]) || r);

  /* สถานะของใบที่ส่งแล้ว — ใช้คำเดียวกันทุกหน้า (งานของฉัน · หน้าดูใบ)
     complete ที่ไม่มีใครอนุมัติ (ใบขั้นเดียว) = "ส่งแล้ว" ไม่ใช่ "อนุมัติแล้ว"
     เรียกว่าอนุมัติทั้งที่ไม่มีใครดูคือคำที่ไม่จริง */
  A.subStatus = function (s) {
    const approved = (s.chain || []).some(c => c.action === 'approve');
    if (s.status === 'rejected') return { k: 'no',   cls: 'no',   label: { th: 'ไม่อนุมัติ', en: 'Rejected' } };
    if (s.status === 'complete') return approved
      ? { k: 'ok', cls: 'ok', label: { th: 'อนุมัติแล้ว', en: 'Approved' } }
      : { k: 'ok', cls: 'ok', label: { th: 'ส่งแล้ว', en: 'Submitted' } };
    return { k: 'wait', cls: 'wait', label: { th: 'รออนุมัติ', en: 'Awaiting approval' } };
  };

  /* ── บทบาทไหนเห็นฟอร์มอะไร ────────────────────────────────
     ค่าตั้งต้นมาจากช่อง r ในทะเบียน ซึ่งเก็บ "หน้าที่ของบทบาทนั้นในใบนี้" ไว้ด้วย
     ผู้ดูแลปรับได้ที่หน้าตั้งค่าระบบ > บทบาทและฟอร์ม เก็บไว้ที่ config/roleForms
     เป็นรายการตัวย่อต่อบทบาท — บทบาทที่ไม่มีในเอกสารนั้น ใช้ค่าจากทะเบียนต่อไป

     ทำไมไม่แก้ทะเบียนตรง ๆ: ทะเบียนมาจาก forms_register.json ในรีโป การกดในเว็บ
     แก้ไฟล์ในรีโปไม่ได้ ถ้าเขียนทับ registry/current ค่าจะหายทุกครั้งที่ build ใหม่ */
  A.roleForms = null;
  A.loadRoleForms = async function () {
    try {
      const d = await A.db.collection('config').doc('roleForms').get();
      A.roleForms = (d.exists && d.data().roles) || null;
    } catch (e) { A.roleForms = null; }
    return A.roleForms;
  };
  A.seesForm = function (f, role) {
    if (!f || !role) return false;
    const ov = A.roleForms && A.roleForms[role];
    if (Array.isArray(ov)) return ov.indexOf(f.abbr) >= 0;
    return !!(f.r && String(f.r[role] || '').length);
  };
  /* ใบที่บทบาทนี้เห็น (ไม่รวมเอกสารอ้างอิงซึ่งไม่ใช่ใบให้กรอก) */
  A.formsFor = (reg, role) => (reg.forms || []).filter(f => f.kind !== 'ref' && A.seesForm(f, role));
  /* ตัวเลขบนเมนู "คลังฟอร์ม" — นิยามเดียวทุกหน้า
     ใบให้กรอก (ไม่รวมเอกสารอ้างอิง/เช็กลิสต์ kind: ref) ที่คนนี้เห็นในคลังฟอร์ม
     เจ้าหน้าที่ = ทุกใบในทะเบียน · ไม่ได้เข้าสู่ระบบหรือนักเรียน = ใบที่ตั้ง public
     เดิมแต่ละหน้านับเอง (บางหน้ารวมเอกสารอ้างอิง บางหน้าใช้จำนวนใน LEF) ตัวเลขจึงเปลี่ยนไปมาตามหน้า */
  A.fillForms = reg => ((reg || A.reg || (typeof REG !== 'undefined' ? REG : null) || {}).forms || []).filter(f => f.kind !== 'ref');
  A.formCount = () => A.fillForms().filter(f => A.isStaff() || f.public).length;
  A.paintFormCount = function () {
    const has = !!A.reg || typeof REG !== 'undefined';
    const n = has ? A.formCount() : null;
    // หน้าที่ไม่ได้ฝังทะเบียน ใช้ตัวเลขที่ build เขียนไว้บนป้าย (data-fill / data-pub)
    document.querySelectorAll('[data-cnt="forms"]').forEach(e => {
      e.textContent = n !== null ? n : (A.isStaff() ? e.dataset.fill : e.dataset.pub) || e.textContent; });
  };

  /* ใครเปิดดูบันทึกที่ส่งเข้ามาของใบนี้ได้ (records ในทะเบียน)
     ผ่านอย่างใดอย่างหนึ่ง — บทบาทในระบบ (roles) หรือตำแหน่งในองค์กร (pos)
     ตำแหน่งต้องมีเพราะหลายคนถือบทบาทเดียวกันแต่หน้าที่ต่างกัน เช่น CFI กับ HT
     ต่างก็เป็นบทบาท ins/mgt แต่ใบอนุญาตบินเดี่ยวต้องให้สองตำแหน่งนี้เห็น
     ผู้ดูแลระบบเห็นทุกใบ · กติกาฝั่ง Firestore ให้เจ้าหน้าที่ทุกคนอ่านใบได้อยู่แล้ว
     ตัวนี้จึงเป็นการคัดว่าจะแสดงตารางให้ใคร ไม่ใช่ตัวกันข้อมูล */
  A.myPositions = () => ((A.profile && A.profile.positions) || []);
  A.canSeeRecords = function (spec) {
    if (!spec || !A.signedIn() || !A.isStaff()) return false;
    if (A.isAdmin()) return true;
    const r = spec.roles || [], p = spec.pos || [];
    return A.myRoles().some(x => r.indexOf(x) >= 0) || A.myPositions().some(x => p.indexOf(x) >= 0);
  };

  /* คนหนึ่งคนถือได้หลายตำแหน่ง — ครูที่เป็นผู้จัดการฝ่ายมาตรฐานด้วย, ช่างที่ทำ
     dispatch ด้วย users/{uid}.roles จึงเป็น array มาแต่แรก แต่หน้าหลักเดิม
     หยิบแค่ roles[0] ทั้งที่ป้ายบอกว่า "ตามบทบาท A · B" — เห็นแค่ครึ่งเดียว
     ของงานตัวเอง สองตัวนี้คือจุดเดียวที่ทั้งระบบใช้ตัดสินว่า "ของฉัน" คืออะไร */
  A.myRoles = () => A.roles.filter(r => A.ROLE_N[r]);

  /* หน้าที่ของ f สำหรับคนคนนี้ ถ้าถือหลายตำแหน่งและมีหน้าที่ต่างกันในใบเดียวกัน
     ให้ขึ้นชื่อตำแหน่งกำกับ จะได้รู้ว่ากำลังกรอกในฐานะอะไร
     roles ที่ส่งเข้ามาว่าง = ยังไม่ login ให้ใช้มุมนักเรียน */
  A.dutyFor = function (f, roles) {
    if (!f || !f.r) return '';
    /* ยังไม่ login = ชุดสาธารณะ ซึ่ง build.py เหลือหน้าที่ไว้บทบาทเดียวอยู่แล้ว
       ใช้บทบาทที่ติดมากับใบนั้น ไม่ใช่เดาว่าเป็น stu เสมอ — PWR เป็นของผู้โดยสาร
       EFM เป็นของผู้สมัครเป็นครู ไม่ใช่ของนักเรียนทั้งคู่ */
    const rr = (roles && roles.length ? roles : Object.keys(f.r)).filter(r => f.r[r]);
    if (!rr.length) return '';
    if (rr.length === 1) return f.r[rr[0]];
    const seen = [];
    rr.forEach(r => { if (seen.indexOf(f.r[r]) < 0) seen.push(f.r[r]); });
    if (seen.length === 1) return seen[0];
    return rr.map(r => (A.L(A.ROLE_N[r]) || r) + ': ' + f.r[r]).join(' · ');
  };

  /* ── ภาษา ──────────────────────────────────────────────
     เอกสารควบคุมของ CAAT เป็นภาษาอังกฤษ แต่คนกรอกอ่านไทย
     จึงต้องสลับได้ โดยที่ทะเบียนและนิยามฟอร์มเก็บทั้งสองภาษาไว้ในไฟล์เดียว

     L() รับได้ทั้ง {th,en} และสตริงเปล่า ๆ (ของเก่าที่ยังไม่ได้แปลง)
     และ fallback ไปภาษาที่มีเสมอ — ไม่มีทางได้ช่องว่างเพราะขาดคำแปล */
  A.LANGS = ['th', 'en'];
  A.lang = 'th';
  try {
    const s = localStorage.getItem('d0507_lang');
    if (A.LANGS.indexOf(s) >= 0) A.lang = s;
  } catch (e) { /* โหมดส่วนตัวปิด localStorage ไว้ — ใช้ค่าตั้งต้น */ }

  A.L = (o, lang) => typeof o === 'string' ? o
    : (o && (o[lang || A.lang] || o.th || o.en)) || '';
  A.t = (k, lang) => A.L(A.T[k], lang) || k;
  A.other = () => A.lang === 'th' ? 'en' : 'th';
  A.nm = f => A.lang === 'en' ? (f.t || f.th || f.abbr) : (f.th || f.t || f.abbr);
  /* ทะเบียนเก็บอังกฤษไว้ใน key แยก (n/en, d/den) ไม่ใช่ {th,en} — ของเดิมก่อนมีระบบสองภาษา */
  A.n2 = (o, k) => !o ? '' : (A.lang === 'en' ? (o[(k || 'n') === 'n' ? 'en' : 'den'] || o[k || 'n']) : o[k || 'n']) || '';

  A.T = {
    langTh:     { th: 'ไทย', en: 'ไทย' },
    langEn:     { th: 'EN', en: 'EN' },
    /* ทุกคนต้องเข้าสู่ระบบแล้ว ไม่ใช่เฉพาะเจ้าหน้าที่ — ป้ายเดิมทำให้นักเรียนคิดว่าไม่ใช่ปุ่มของตัวเอง */
    signIn:     { th: 'เข้าสู่ระบบ', en: 'Sign in' },
    signInSub:  { th: 'Sign in', en: 'เข้าสู่ระบบ' },
    signOut:    { th: 'ออก', en: 'Sign out' },
    signOutSub: { th: 'Sign out', en: 'ออกจากระบบ' },
    noRole:     { th: 'ยังไม่ได้กำหนดบทบาท', en: 'No role assigned yet' },
    helpTitle:  { th: 'หาฟอร์มที่ต้องใช้', en: 'Finding the right form' },
    helpBody:   { th: 'พิมพ์สิ่งที่อยากทำในช่องค้นหา ระบบจะหาให้ข้ามทุกระบบ',
                  en: 'Type what you want to do in the search box — it looks across every system.' },
    notFound:   { th: 'ไม่พบฟอร์มนี้', en: 'Form not found' },
    navPubs:    { th: 'เช็กลิสต์และเอกสาร', en: 'Checklists · Publications' },
    pubs:       { th: 'เช็กลิสต์และเอกสาร', en: 'Checklists & publications' },
    pubsSub:    { th: 'เอกสารที่ต้องพิมพ์ไปใช้ — ระบบคุมว่าฉบับไหนเป็นฉบับปัจจุบัน แผนภูมิการบินคุมตามรอบ AIRAC',
                  en: 'Documents you print and carry — the system tracks which edition is current. Charts follow the AIRAC cycle.' },
    printList:  { th: 'พิมพ์รายการ', en: 'Print list' },
    noDefTitle: { th: 'ฟอร์มนี้ยังไม่ได้ใส่ช่องกรอก', en: 'This form has no fields yet' },
    noDefBody:  { th: 'โครงระบบและตัวเรนเดอร์พร้อมแล้ว รอใส่นิยามฟอร์มที่',
                  en: 'The system and renderer are ready — waiting on a form definition at' },
    noDefBody2: { th: 'ตามแบบมาตรฐานใน', en: 'following the standard in' },
    noDefBody3: { th: '— เพิ่มไฟล์แล้ว build ก็ใช้ได้ทันที ไม่ต้องแก้โค้ด',
                  en: '— add the file, rebuild, and it works. No code change needed.' },
    backToForm: { th: 'กลับหน้าฟอร์ม', en: 'Back to form' },
    incomplete: { th: 'ยังกรอกไม่ครบ', en: 'Still incomplete' },
    send:       { th: 'ส่งฟอร์ม', en: 'Submit form' },
    cancel:     { th: 'ยกเลิก', en: 'Cancel' },
    docCode:    { th: 'รหัสเอกสาร', en: 'Doc code' },
    issueRev:   { th: 'ฉบับ / แก้ไข', en: 'Issue / Rev' },
    effective:  { th: 'วันที่มีผล', en: 'Effective' },

    /* เมนูและแบรนด์ — คู่ไทย/อังกฤษที่แสดงพร้อมกันสองบรรทัด
       data-t  = ภาษาที่เลือก (บรรทัดหลัก) · data-t2 = อีกภาษา (บรรทัดรอง) */
    brand:      { th: 'ระบบฟอร์มออนไลน์', en: 'Forms & Approvals' },
    menu:       { th: 'เมนู', en: 'Menu' },
    navHome:    { th: 'หน้าหลัก', en: 'Home' },
    navAll:     { th: 'คลังฟอร์ม', en: 'All forms' },
    navQueue:   { th: 'งานของฉัน', en: 'My queue' },
    navReg:     { th: 'ทะเบียนเอกสาร', en: 'Register · LEF' },
    navRegSh:   { th: 'ทะเบียน', en: 'Register' },
    navForms:   { th: 'จัดการฟอร์ม', en: 'Form management' },
    navSetup:   { th: 'ตั้งค่าระบบ', en: 'Admin setup' },
    navAprv:    { th: 'ผังผู้อนุมัติ', en: 'Approvals' },
    navSubs:    { th: 'ใบที่ส่งเข้ามา', en: 'Submitted records' },
    recsTitle:  { th: 'บันทึกที่ส่งเข้ามา', en: 'Submitted records' },
    navAudit:   { th: 'งานตรวจสอบ', en: 'Audit' },
    navDrc:     { th: 'แจกจ่ายเอกสาร', en: 'Distribution · DRC' },
    navMemo:    { th: 'บันทึกข้อความ', en: 'Internal memo' },
    navRcpt:    { th: 'ใบเสร็จของฉัน', en: 'My receipts' },
    navAtt:     { th: 'ลงเวลาเรียน', en: 'Attendance · QR' },
    auditNote:  { th: 'Audit ↗ login แยก', en: 'งานตรวจสอบ ↗ แยก login' },
    searchPh:   { th: 'ค้นหาฟอร์ม', en: 'Search forms' },
    thisSystem: { th: 'ระบบนี้', en: 'This system' },
    allForms:   { th: 'คลังฟอร์ม', en: 'All forms' },
    allFormsN:  { th: n => 'ฟอร์มทั้งหมด ' + n + ' ฟอร์ม', en: n => n + ' form' + (n === 1 ? '' : 's') },
    allSub:     { th: 'รายการเดียว กรองได้ตามกลุ่มผู้ใช้ ระบบที่ฟอร์มอยู่ และสถานะเอกสาร',
                  en: 'One list — filter by user group, host system, and document status.' },
    searchAll:  { th: 'ค้นหา — ชื่อฟอร์ม รหัสเอกสาร หรือสิ่งที่อยากทำ',
                  en: 'Search — form name, doc code, or what you want to do' },
    viewAs:     { th: 'มุมมอง', en: 'View' },
    viewCard:   { th: 'การ์ด', en: 'Cards' },
    viewTable:  { th: 'ตาราง', en: 'Table' },
    allGroups:  { th: 'ทุกกลุ่ม', en: 'All groups' },
    allSystems: { th: 'ทุกระบบ', en: 'All systems' },
    allStatus:  { th: 'ทุกสถานะ', en: 'All statuses' },
    stIssue:    { th: 'เฉพาะที่มีปัญหา', en: 'Issues only' },
    stInLef:    { th: 'อยู่ใน LEF', en: 'In LEF' },
    stNotLef:   { th: 'ยังไม่อยู่ใน LEF', en: 'Not in LEF' },
    viewStaff:  { th: 'มุมมองเจ้าหน้าที่ — เห็นทั้งทะเบียน', en: 'Staff view — the whole register' },
    viewPublic: { th: 'มุมมองสาธารณะ — เฉพาะฟอร์มของนักเรียน', en: 'Public view — student forms only' },
    noMatch:    { th: 'ไม่พบฟอร์มที่ตรงเงื่อนไข', en: 'No form matches these filters' },
    colName:    { th: 'ชื่อฟอร์ม', en: 'Form name' },
    colGroup:   { th: 'กลุ่มผู้ใช้', en: 'User group' },
    colSystem:  { th: 'ระบบ', en: 'System' },
    colStatus:  { th: 'สถานะ', en: 'Status' },
    openIn:     { th: 'เปิดใน', en: 'Open in' },
    goAudit:    { th: 'ไปงานตรวจสอบ', en: 'Go to Audit' },

    /* หน้าหลัก — เดิมเขียนเป็นข้อความไทยตรง ๆ ใน home.html ปุ่มสลับภาษา
       จึงเปลี่ยนได้แต่เมนู เนื้อหากลางหน้ายังเป็นไทยหมด */
    hiName:     { th: n => 'ฟอร์มและงานของคุณ', en: n => 'Your forms and tasks' },
    hiAnon:     { th: 'ฟอร์มที่กรอกได้ทันที', en: 'Forms you can fill in now' },
    subStaff:   { th: 'ค้นหาฟอร์ม เปิดงานที่รออยู่ หรือดูทะเบียนเอกสาร',
                  en: 'Search forms, open what is waiting on you, or read the register' },
    subAnon:    { th: 'เลือกฟอร์มที่ต้องการได้เลย — ไม่ต้องเข้าสู่ระบบ',
                  en: 'Pick the form you need — no sign-in required' },
    allBtnN:    { th: n => 'ดูฟอร์มทั้งหมด ' + n + ' ฟอร์ม', en: n => 'See all ' + n + ' forms' },
    qPhStaff:   { th: 'เช่น ‘ต้องยื่นแผนการบิน’ · ชื่อฟอร์ม หรือรหัสเอกสาร',
                  en: 'e.g. “file a flight plan” · form name or doc code' },
    qPhAnon:    { th: 'เช่น ‘พรุ่งนี้จะบินกับครู’ หรือ ‘อยากดูผลการฝึกของตัวเอง’',
                  en: 'e.g. “flying with an instructor tomorrow” or “see my training record”' },
    intentHd:   { th: 'บอกเราว่าคุณต้องการทำอะไร', en: 'Tell us what you need to do' },
    intentSub:  { th: 'ค้นข้ามทุกระบบ', en: 'Searches every connected system' },
    waitHd:     { th: 'งานที่รอคุณ', en: 'Waiting on you' },
    seeAll:     { th: 'ดูทั้งหมด →', en: 'See all →' },
    beforeHd:   { th: 'ขั้นตอนก่อนออกบิน', en: 'Before every flight' },
    yourForms:  { th: 'ฟอร์มของคุณ', en: 'Your forms' },
    byRoles:    { th: r => 'ตามบทบาท ' + r, en: r => 'By role · ' + r },
    commonHd:   { th: 'ฟอร์มที่ใช้บ่อย', en: 'Frequently used' },
    noRoleNote: { th: 'ยังไม่ได้กำหนดบทบาทให้บัญชีนี้ — แสดงฟอร์มที่กรอกในระบบนี้',
                  en: 'No role set on this account — showing forms hosted here' },
    /* ชุดสาธารณะไม่ใช่ "ฟอร์มของนักเรียน" ล้วน — มีใบของผู้โดยสาร (PWR)
       และใบรับเอกสารที่ใครก็ลงนามได้ (DRC) รวมอยู่ด้วย */
    openHd:     { th: 'ฟอร์มที่เปิดให้ทุกคน', en: 'Open to everyone' },
    openNote:   { th: n => n + ' ฟอร์ม · นักเรียน ผู้โดยสาร และผู้มาติดต่อ ใช้ได้โดยไม่ต้องเข้าสู่ระบบ',
                  en: n => n + ' forms · students, passengers and visitors — no sign-in required' },
    moreN:      { th: n => 'อีก ' + n + ' ฟอร์ม →', en: n => n + ' more →' },
    hitsN:      { th: (h, s) => 'ตรงกับคำค้น · ' + h + ' รายการ ข้าม ' + s + ' ระบบ',
                  en: (h, s) => h + ' match' + (h === 1 ? '' : 'es') + ' across ' + s + ' system' + (s === 1 ? '' : 's') },
    noHits:     { th: 'ไม่พบฟอร์มที่ตรงกับคำค้น', en: 'Nothing matched that search' },
    seeAllForms:{ th: 'ดูฟอร์มทั้งหมด', en: 'See all forms' },
    hereForm:   { th: 'ฟอร์มในระบบนี้', en: 'Form in this system' },
    openTask:   { th: 'เปิดงาน', en: 'Open' },
    noTasks:    { th: 'ไม่มีงานค้าง', en: 'Nothing waiting' },
    noTasksSub: { th: 'งานที่ถูกส่งถึงคุณจะมาโผล่ที่นี่', en: 'Anything routed to you shows up here' },
    queueDown:  { th: 'คิวงานยังไม่พร้อมใช้', en: 'Queue unavailable' },
    queueRules: { th: 'ยังไม่ได้วาง Security Rules ชุดใหม่ — ดู firebase/README.md',
                  en: 'Security rules not deployed yet — see firebase/README.md' },
    step1:      { th: 'ขั้นที่ 1', en: 'Step 1' },
    step1v:     { th: 'นักเรียนกรอกประเมินความเสี่ยง', en: 'The student fills in the risk assessment' },
    step1m:     { th: 'ต่างคนต่างกรอก ไม่เห็นคำตอบของอีกฝ่าย',
                  en: 'Each side answers alone — neither sees the other’s answers' },
    step2:      { th: 'ขั้นที่ 2', en: 'Step 2' },
    step2v:     { th: 'ครูกรอกฝั่งครู', en: 'The instructor fills in the instructor side' },
    step2m:     { th: 'ระบบรวมคะแนนความเสี่ยงให้อัตโนมัติ', en: 'The system totals the risk score' },
    step3:      { th: 'ขั้นที่ 3', en: 'Step 3' },
    step3v:     { th: 'ครูลงนามยืนยัน', en: 'The instructor signs' },
    step3m:     { th: 'จุดที่เอกสารกลายเป็นบันทึกควบคุม',
                  en: 'The point where the sheet becomes a controlled record' },
    step4:      { th: 'ขั้นที่ 4', en: 'Step 4' },
    step4v:     { th: 'ฝ่ายปฏิบัติการออกใบอนุญาต', en: 'Operations issues the release' },
    step4m:     { th: 'ต้องมีผลประเมินที่ผ่านแล้วแนบเสมอ',
                  en: 'A passed assessment must always be attached' },
    inSystem:   { th: 'อยู่ในระบบ', en: 'Hosted in' },
    confirmed:  { th: 'ยืนยันแล้ว', en: 'Confirmed' },
    whenWho:    { th: 'ฟอร์มนี้ใช้เมื่อไร · ใครเกี่ยวข้อง', en: 'When to use it · who is involved' },
    ctrlStatus: { th: 'สถานะเอกสารควบคุม', en: 'Controlled document status' },
    related:    { th: 'ฟอร์มที่เกี่ยวข้องในสายงานเดียวกัน', en: 'Related forms in the same chain' },
    noOnline:   { th: 'ยังไม่มีฟอร์มออนไลน์', en: 'No online form yet' },
    backToAll:  { th: 'กลับคลังฟอร์ม', en: 'Back to all forms' },
    noFields:   { th: 'ฟอร์มนี้ยังไม่มีช่องกรอกในระบบ — รอใส่ข้อมูลตามแบบมาตรฐาน',
                  en: 'This form has no fields in the system yet — waiting on a definition.' },
    withWhom:   { th: 'ทำร่วมกับ', en: 'Filled with' },
    sendTo:     { th: 'ส่งถึง', en: 'Sent to' },
    chain:      { th: 'สายงาน', en: 'Chain' },
    flowTitle:  { th: 'ลำดับการออกใบ', en: 'Where this form sits' },
    flowPrev:   { th: 'ออกก่อนใบนี้', en: 'Comes after' },
    flowNext:   { th: 'ออกต่อจากใบนี้', en: 'Leads to' },
    flowRefs:   { th: 'เกณฑ์ที่ใบนี้อ้างอิง', en: 'Criteria this form cites' },
    inLef:      { th: 'อยู่ใน LEF', en: 'In LEF' },
    notInLef:   { th: 'ยังไม่อยู่ใน LEF', en: 'Not in LEF yet' },
    srcFile:    { th: 'ไฟล์ต้นฉบับ', en: 'Source file' },
    docOwner:   { th: 'เจ้าของเอกสาร', en: 'Document owner' },
    jotDup:     { th: 'Jotform ฉบับซ้ำ', en: 'Duplicate Jotform' },
    sysOK:      { th: 'ยืนยันระบบ', en: 'System confirmed' },
    ctrlCode:   { th: 'Control code', en: 'Control code' },
    doFill:     { th: 'กรอกฟอร์ม', en: 'Fill in the form' },
    doSend:     { th: 'ส่งฟอร์ม', en: 'Submit the form' },
    doOpen:     { th: 'เปิดฟอร์ม', en: 'Open the form' },

    /* หน้าตรวจทานก่อนส่ง และผลการส่ง */
    reviewTitle: { th: 'ตรวจทานก่อนส่ง', en: 'Review before submitting' },
    reviewSub:   { th: 'ใบนี้เป็นเอกสารควบคุม — ส่งแล้วแก้ไม่ได้',
                   en: 'This is a controlled record — it cannot be edited after submission.' },
    goBack:      { th: 'กลับไปแก้', en: 'Go back and edit' },
    confirmSend: { th: 'ยืนยันและส่ง', en: 'Confirm and submit' },
    signed:      { th: 'ลงนามแล้ว', en: 'signed' },
    goesToApproval: { th: 'ส่งแล้วจะเข้าคิวรออนุมัติ', en: 'Goes to the approval queue' },
    goesToPool:  { th: 'ส่งแล้วเข้ากองรออนุมัติ ระบบจับคู่ผู้อนุมัติให้ภายหลัง',
                   en: 'Goes to the approval pool — an approver is matched afterwards' },
    endsHere:    { th: 'ส่งแล้วจบทันที บันทึกลงแฟ้มเลย', en: 'Complete on submit — filed immediately' },
    sending:     { th: 'กำลังส่ง…', en: 'Submitting…' },
    sentComplete:{ th: 'ส่งเรียบร้อยและบันทึกลงแฟ้มแล้ว', en: 'Submitted and filed' },
    sentPending: { th: 'ส่งเรียบร้อย — รอผู้มีอำนาจลงนามอนุมัติ',
                   en: 'Submitted — waiting for authorisation' },
    trackingNo:  { th: 'เลขที่ใบ', en: 'Record no.' },
    sendFailed:  { th: 'ส่งไม่สำเร็จ — ข้อมูลที่กรอกยังอยู่ในหน้านี้ ยังไม่หาย',
                   en: 'Submission failed — your answers are still on this page' },
    exportFailed:{ th: 'บันทึกลง Drive/Sheet ไม่สำเร็จ (ใบถูกบันทึกในระบบแล้ว):',
                   en: 'Could not write to Drive/Sheet (the record itself was saved):' },
    /* ใบที่ถูกเปิดมาจากระบบอื่น ระบบนั้นรอผลอยู่ ถ้าแจ้งกลับไม่ถึงต้องบอกผู้กรอก
       เพราะฝั่งโน้นจะยังเห็นว่า "ยังไม่ได้ลงนาม" ทั้งที่ลงนามไปแล้ว */
    extNotified: { th: 'แจ้งกลับระบบต้นทางเรียบร้อยแล้ว',
                   en: 'The system that sent you here has been told' },
    extNotifyFailed:{ th: 'ใบถูกบันทึกแล้ว แต่แจ้งกลับระบบต้นทางไม่สำเร็จ — โปรดแจ้งเลขที่ใบนี้กับเจ้าหน้าที่',
                   en: 'Saved, but the system that sent you here was not reached — please quote this record number to staff' },
    tryAgain:    { th: 'ลองส่งอีกครั้ง', en: 'Try again' },
    ticked:      { th: 'ติ๊กไว้', en: 'Ticked' },

    /* หน้าอนุมัติ */
    mustSignIn:  { th: 'ต้องเข้าสู่ระบบก่อน — หน้านี้เป็นของเจ้าหน้าที่', en: 'Staff sign-in required' },
    adminOnly:   { th: 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น',
                   en: 'This page is for system administrators only' },
    adminOnlySub:{ th: 'บัญชีของคุณยังไม่อยู่ในรายชื่อผู้ดูแลระบบ — ติดต่อผู้ดูแลเพื่อขอสิทธิ์',
                   en: 'Your account is not in the administrator list — ask an administrator for access.' },
    loading:     { th: 'กำลังโหลด…', en: 'Loading…' },
    noTask:      { th: 'ไม่ได้ระบุงานที่จะอนุมัติ — เข้าจากหน้าคิวงาน', en: 'No task specified — open it from your queue' },
    taskGone:    { th: 'ไม่พบงานนี้แล้ว อาจถูกดำเนินการไปแล้ว', en: 'Task not found — it may already be handled' },
    notYours:    { th: 'งานนี้ไม่ได้อยู่ในคิวของคุณ', en: 'This task is not assigned to you' },
    subGone:     { th: 'ไม่พบใบที่อ้างถึง', en: 'The referenced record no longer exists' },
    noDef:       { th: 'ฟอร์มนี้ยังไม่มีนิยามในระบบ', en: 'No form definition for this record' },
    approvalRequest: { th: 'คำขออนุมัติ', en: 'Approval request' },
    submittedBy: { th: 'ผู้ส่ง', en: 'Submitted by' },
    history:     { th: 'ประวัติการดำเนินการ', en: 'History' },
    blockedByGate: { th: 'ใบนี้ติดเงื่อนไขที่ห้ามผ่าน — อนุมัติไม่ได้', en: 'Blocked by a stop condition — cannot approve' },
    doApprove:   { th: 'อนุมัติ', en: 'Approve' },
    doDelegate:  { th: 'มอบหมายต่อ', en: 'Delegate' },
    doReject:    { th: 'ตีกลับ', en: 'Send back' },
    backToQueue: { th: 'กลับคิวงาน', en: 'Back to queue' },
    confirmApprove: { th: 'ตรวจทานก่อนอนุมัติ', en: 'Review before approving' },
    approveSub:  { th: 'อนุมัติแล้วใบจะถูกบันทึกลงแฟ้มทันที แก้ไม่ได้',
                   en: 'Once approved the record is filed immediately and cannot be edited.' },
    delegateSub: { th: 'เลือกผู้ที่จะอนุมัติแทน — ระบบจะย้ายงานไปคิวของเขาและแจ้งเตือนให้',
                   en: 'Choose who approves instead — the task moves to their queue and they are notified.' },
    rejectSub:   { th: 'ตีกลับให้ผู้ส่งแก้ไข ต้องระบุเหตุผล',
                   en: 'Send back for correction — a reason is required.' },
    noDelegate:  { th: 'ไม่มีผู้รับช่วงต่อในรายชื่อ — ต้องเพิ่มที่หน้าตั้งค่าระบบก่อน',
                   en: 'No one else available — add them in Admin setup first.' },
    reason:      { th: 'เหตุผล (ถ้ามี)', en: 'Reason (optional)' },
    reasonRequired: { th: 'เหตุผลที่ตีกลับ', en: 'Reason for sending back' },
    working:     { th: 'กำลังดำเนินการ…', en: 'Working…' },
    approved:    { th: 'อนุมัติแล้วและบันทึกลงแฟ้มเรียบร้อย', en: 'Approved and filed' },
    rejectedDone:{ th: 'ตีกลับเรียบร้อย — แจ้งผู้ส่งแล้ว', en: 'Sent back to the submitter' },
    delegated:   { th: 'มอบหมายต่อเรียบร้อย', en: 'Delegated' },
    actionFailed:{ th: 'ดำเนินการไม่สำเร็จ', en: 'Action failed' },
    poolTitle:   { th: 'กองรออนุมัติ', en: 'Approval pool' },
    poolSub:     { th: 'ใบที่ส่งมาโดยยังไม่ระบุผู้อนุมัติ — คุณมีสิทธิ์รับไปดำเนินการได้',
                   en: 'Submitted without a named approver — you are eligible to take these.' },
    fromWho:     { th: 'จาก', en: 'From' },
    claim:       { th: 'รับงานนี้', en: 'Take this' },
    limit:       { th: 'เพดาน', en: 'limit' },
    sendToWho:   { th: 'ส่งให้ครูการบินท่านใดลงนาม', en: 'Which instructor should authorise this?' },
    sendToWhoHint:{ th: 'ใบจะเข้าคิวงานของท่านนั้นทันทีที่ส่ง', en: 'It goes straight into their queue when you submit.' },
    noRecipient: { th: 'ยังไม่มีรายชื่อผู้รับฟอร์มในระบบ — ผู้ดูแลต้องตั้งค่าที่หน้าตั้งค่าระบบก่อน',
                   en: 'No recipients configured yet — an admin must set this up in Admin setup.' },
    needLoginTitle:{ th: 'ใบนี้ต้องเข้าสู่ระบบก่อนจึงจะส่งได้', en: 'Sign in required to submit this record' },
    needLoginSub: { th: 'เอกสารควบคุมต้องมีผู้รับผิดชอบที่ระบุตัวได้',
                    en: 'A controlled record must have an identifiable owner.' },
    needLoginBody:{ th: 'ใบนี้จบทันทีที่ส่ง ไม่มีขั้นอนุมัติต่อ จึงต้องเป็นเจ้าหน้าที่ที่เข้าสู่ระบบแล้วเป็นผู้ส่ง — หรือเลือกผู้ทำการประเมินเป็น Student เพื่อให้ครูการบินลงนามอนุญาต',
                    en: 'This record is complete on submission with no approval step, so it must be filed by a signed-in staff member — or set the assessor to Student so an instructor authorises it.' },
  };

  /* ── ผังผู้อนุมัติ ──────────────────────────────────────
     ใครอนุมัติฟอร์มไหนมาจาก config/approvals ที่ admin ตั้งได้
     ไม่ใช่ค่าที่ฝังตอน build — ย้ายตำแหน่งหรือเปลี่ยนคนไม่ต้อง build ใหม่
     อ่านไม่ได้ (ยังไม่ล็อกอิน หรือยังไม่เคยตั้ง) ก็ตกกลับไปใช้ค่าในนิยามฟอร์ม */
  A.APPROVALS = null;
  A.loadApprovals = async function () {
    if (A.APPROVALS) return A.APPROVALS;
    try {
      const d = await A.db.collection('config').doc('approvals').get();
      A.APPROVALS = (d.exists && d.data().byForm) || {};
    } catch (e) { A.APPROVALS = {}; }
    return A.APPROVALS;
  };
  /* คืนกติกาอนุมัติของฟอร์มหนึ่งใบ — def ใช้เป็นค่าสำรองเมื่อยังไม่ได้ตั้งใน config */
  /* ตำแหน่งที่รับงานได้ — pool อาจระบุหลายตำแหน่งคั่นด้วย / เช่น "CFI/HT"
     (ASF: initial solo ให้ CFI หรือ HT อนุญาต ตาม OMA A.4.2) */
  A.poolList = pool => String(pool || '').split('/').map(s => s.trim()).filter(Boolean);
  A.poolHas = (recv, pool) => A.poolList(pool).some(p => (recv || []).indexOf(p) >= 0);
  /* ขั้นถัดไปของใบ — ข้ามขั้นที่ onlyIf ไม่ผ่านกับคำตอบปัจจุบัน
     afterStep = เลข step ของขั้นที่เพิ่งเสร็จ (ขั้นแรกคือ route[0].step หรือ 1) */
  A.nextStep = function (def, ctx, afterStep) {
    const ev = (window.FormKit && FormKit.evalCond) || (() => true);
    return (def && def.route || []).map((r, i) => Object.assign({ step: i + 1 }, r))
      .filter(r => r.step > afterStep && ev(r.onlyIf, ctx || {}))
      .sort((a, b) => a.step - b.step)[0] || null;
  };
  A.approvalOf = function (abbr, def, regEntry, ctx) {
    const cfg = (A.APPROVALS || {})[abbr];
    if (cfg) return cfg;
    const step = ctx ? A.nextStep(def, ctx, (def.route && def.route[0] && def.route[0].step) || 1)
                     : def && (def.route || [])[1];
    if (!step) return { mode: 'none', position: '' };
    return {
      mode: step.assignedBy === 'submitter' ? 'pick' : 'pool',
      position: step.pool || (regEntry && regEntry.assignTo) || '',
      // ค่าตั้งต้นไม่มอบต่อ — ผู้ดูแลตั้งเองในหน้า Admin
      // เดาแทนไม่ได้ งานอนุมัติที่ไปถึงคนผิดตำแหน่งแย่กว่างานที่ค้างอยู่
      delegateTo: '',
      escalateDays: 2, rejectDays: 7,
    };
  };

  /* ── ทำงานตอนไม่มีเน็ต ─────────────────────────────────────
     นักบินเปิดใบทดสอบการบินบนเครื่องที่ไม่มีสัญญาณ ถ้าไม่แคชหน้าไว้
     หน้าจะเปิดไม่ขึ้นเลย ไม่ใช่แค่ส่งไม่ได้ */
  A.online = navigator.onLine;
  A.onNet = [];                      // หน้าเว็บลงทะเบียนไว้ให้เรียกเมื่อเน็ตเปลี่ยน
  function netChanged() {
    A.online = navigator.onLine;
    A.onNet.forEach(fn => { try { fn(A.online); } catch (e) { /* หน้าหนึ่งพังต้องไม่ลามหน้าอื่น */ } });
  }
  addEventListener('online', netChanged);
  addEventListener('offline', netChanged);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // scope เป็นรากของเว็บ ลงทะเบียนหน้าไหนก็ได้ ครอบทุกหน้า
    const swUrl = new URL((g.BASE || '') + 'sw.js', location).href;
    navigator.serviceWorker.register(swUrl, { scope: new URL(g.BASE || '', location).href })
      .catch(e => console.warn('[sw] ลงทะเบียนไม่สำเร็จ — หน้าจะใช้ได้เฉพาะตอนมีเน็ต', e.message));
  }

  /* ร่างที่ยังกรอกไม่เสร็จ — เก็บในเครื่อง ไม่ได้ส่งไปไหน
     ลงจากเครื่องแล้วมากรอกต่อได้ และปิดแท็บไปก็ไม่หาย */
  A.draftKey = code => 'd0507.draft.' + code;
  A.draftSave = function (code, data) {
    try { localStorage.setItem(A.draftKey(code),
      JSON.stringify({ at: Date.now(), data: data })); } catch (e) { /* เต็มก็ข้ามไป */ }
  };
  A.draftLoad = function (code) {
    try {
      const raw = localStorage.getItem(A.draftKey(code));
      if (!raw) return null;
      const o = JSON.parse(raw);
      // ร่างเก่าเกิน 30 วันน่าจะเป็นของเที่ยวบินอื่นไปแล้ว อย่าเอามาเติมให้สับสน
      if (!o || !o.data || Date.now() - (o.at || 0) > 30 * 864e5) return null;
      return o;
    } catch (e) { return null; }
  };
  A.draftClear = code => { try { localStorage.removeItem(A.draftKey(code)); } catch (e) {} };

  A.onLang = [];               // หน้าเว็บลงทะเบียนไว้ให้เรียกเมื่อเปลี่ยนภาษา

  A.setLang = function (l) {
    if (A.LANGS.indexOf(l) < 0 || l === A.lang) return;
    A.lang = l;
    try { localStorage.setItem('d0507_lang', l); } catch (e) { /* ไม่เก็บก็ยังใช้ได้ */ }
    A.paintLang();
    A.paintAuth();
    A.onLang.forEach(fn => { try { fn(l); } catch (e) { console.error(e); } });
  };

  A.paintLang = function () {
    document.documentElement.lang = A.lang;
    document.querySelectorAll('[data-lang]').forEach(b =>
      b.setAttribute('aria-pressed', b.dataset.lang === A.lang));
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = A.t(el.dataset.t); });
    // บรรทัดรองแสดงอีกภาษาเสมอ — ป้ายเมนูจึงอ่านได้ทั้งสองภาษาโดยไม่ต้องเพิ่มคำแปลซ้ำ
    document.querySelectorAll('[data-t2]').forEach(el => { el.textContent = A.t(el.dataset.t2, A.other()); });
  };

  function bindLang() {
    document.querySelectorAll('[data-lang]').forEach(b =>
      b.addEventListener('click', () => A.setLang(b.dataset.lang)));
    A.paintLang();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindLang);
  else bindLang();

  /* ── ค้นหา ─────────────────────────────────────────────
     ภาษาไทยไม่มีช่องว่างระหว่างคำ จึงเช็คสองทาง:
       1) คำสำคัญของฟอร์มอยู่ในประโยคที่พิมพ์ไหม
       2) คำที่พิมพ์อยู่ในข้อมูลฟอร์มไหม                    */
  A.score = function (f, q) {
    const keys = [f.abbr, f.doc, f.code, f.t, f.th].concat(f.kw || [])
      .filter(Boolean).map(x => String(x).toLowerCase());
    let s = 0;
    for (const k of keys) if (k.length >= 2 && q.includes(k)) s += (k.length >= 4 ? 3 : 1);
    const hay = keys.join(' ');
    for (const w of q.split(/\s+/)) if (w.length >= 2 && hay.includes(w)) s += 1;
    return s;
  };
  A.search = function (forms, q, n) {
    q = (q || '').trim().toLowerCase();
    if (!q) return [];
    return forms.map(f => ({ f, s: A.score(f, q) })).filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s).slice(0, n || 6).map(x => x.f);
  };

  /* ── ปลายทางของฟอร์ม ─────────────────────────────────── */
  A.sysOf = (reg, f) => reg.systems[f.sys] || reg.systems.here;
  A.target = function (reg, f) {
    const base = (g.BASE || '');
    const s = A.sysOf(reg, f);
    if (f.sys === 'audit') return { url: base + '../d0507-audit/', label: A.t('goAudit'), ext: false };
    if (f.sys !== 'here' && s.url) return { url: s.url, label: A.t('openIn') + ' ' + A.n2(s), ext: true };
    if (f.hasDef) return { url: base + 'fill/?c=' + encodeURIComponent(f.abbr), label: A.t('doFill'), ext: false };
    if (f.assignTo) return { url: base + 'submit/?f=' + encodeURIComponent(f.abbr), label: A.t('doSend'), ext: false };
    if (f.jot) return { url: 'https://form.jotform.com/' + encodeURIComponent(f.jot), label: A.t('doOpen'), ext: true };
    return null;
  };
  A.formUrl = f => (g.BASE || '') + 'f/' + encodeURIComponent(f.abbr) + '/';
  /* ที่อยู่ของหน้ากรอก — เต็มรูปแบบ (มี https://…) สำหรับเอาไปส่งต่อ */
  A.fillUrl = f => (g.BASE || '') + 'fill/?c=' + encodeURIComponent(f.abbr || f);
  A.absUrl  = u => new URL(u, location.href).href;

  /* ── ใบที่ผู้กรอก "ปิดเอง" ได้ ──────────────────────────
     ใบที่จบตั้งแต่ขั้นแรก ไม่มีใครต้องอนุมัติต่อ ระบบจึงเขียนใบเป็น complete ทันที

     รายการนี้ต้องตรงกับ newSoloOk() / newReceiptOk() ใน firebase/firestore.rules
     เสมอ — หน้าจอที่ห้ามในสิ่งที่เซิร์ฟเวอร์ยอม ทำให้คนกรอกจนจบแล้วส่งไม่ได้
     (เกิดกับ PWR ของผู้โดยสาร) ส่วนหน้าจอที่ยอมในสิ่งที่เซิร์ฟเวอร์ห้าม
     จะไปตายตอนเขียนลงฐานข้อมูล ซึ่งคนกรอกอ่านไม่ออกว่าเพราะอะไร */
  A.SOLO_FORMS = ['BCK'];
  /** abbr = ตัวย่อฟอร์ม · data = คำตอบปัจจุบัน · o.anon = ธง anon ในทะเบียน
      o.distId = ใบนี้มาจากประกาศแจกจ่าย (DRC) */
  A.canSelfClose = function (abbr, data, o) {
    o = o || {}; data = data || {};
    if (A.isStaff()) return true;                       // เจ้าหน้าที่ปิดใบของตัวเองได้อยู่แล้ว
    if (o.anon) return true;                            // PWR ผู้โดยสาร · VSR ผู้รายงาน
    if (abbr === 'DRC' && o.distId) return true;        // ใบรับเอกสารจากประกาศที่มีอยู่จริง
    if (abbr === 'ARF') return true;                    // ลงชื่อเข้าเรียน — จาก QR ของคาบ (newAttendOk) หรือกรอกเองทั้งใบ (newAttendSelfOk)
    if (A.SOLO_FORMS.indexOf(abbr) >= 0) return true;
    if (abbr === 'FRAE' && data.role === 'PIC') return true;
    if (abbr === 'ASF' && data.soloType && data.soloType !== 'initial') return true;
    return false;
  };

  /* ── ส่งลิงก์ให้คนนอกกรอก ───────────────────────────────
     ใบที่คนกรอกไม่ใช่คนในระบบ (PWR ผู้โดยสาร · VSR ผู้รายงานนิรภัย) ต้องมีทาง
     ส่งลิงก์ให้เขาโดยไม่ต้องพิมพ์ที่อยู่เอง — เจ้าหน้าที่เปิดหน้าเอกสาร กดปุ่มนี้
     แล้วส่งทางไลน์หรืออีเมล ผู้รับเปิดแล้วกรอกได้ทันที ไม่มีขั้นล็อกอิน */
  function shareDialog() {
    let d = document.getElementById('d0507-share');
    if (d) return d;
    const st = document.createElement('style');
    st.textContent = `
#d0507-share{border:0;border-radius:12px;padding:0;max-width:560px;width:calc(100% - 32px);margin:auto;
  box-shadow:0 20px 60px rgba(13,27,42,.35);background:var(--surface);color:var(--fg-1)}
#d0507-share::backdrop{background:rgba(13,27,42,.5)}
#d0507-share .dh{background:var(--navy-900);color:#fff;padding:16px 20px}
#d0507-share .dh h3{font-size:17px;font-weight:700;color:#fff;margin:0}
#d0507-share .dh p{font-size:12.5px;color:rgba(255,255,255,.72);margin:3px 0 0}
#d0507-share .db{padding:16px 20px}
#d0507-share .df{padding:12px 20px;border-top:1px solid var(--g-100);display:flex;justify-content:flex-end}
#d0507-share .url{width:100%;font-family:var(--font-mono);font-size:12.5px;padding:10px 12px;
  border:1px solid var(--border-med);border-radius:8px;background:var(--g-50);color:var(--fg-1)}
#d0507-share .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#d0507-share .btn{min-height:40px;padding:0 14px;border-radius:8px;border:1px solid var(--navy-900);
  background:var(--navy-900);color:#fff;font-size:13.5px;font-weight:600;cursor:pointer;
  font-family:var(--font-sans);display:inline-grid;place-items:center;text-decoration:none}
#d0507-share .btn.sec{background:var(--surface);color:var(--navy-900);border-color:var(--border-med)}
#d0507-share .hint{font-size:12.5px;color:var(--g-500);line-height:1.55;margin:10px 0 0}`;
    document.head.appendChild(st);
    d = document.createElement('dialog');
    d.id = 'd0507-share';
    d.innerHTML = '<div class="dh"><h3></h3><p></p></div><div class="db"></div>' +
      '<div class="df"><button class="btn sec" data-close type="button"></button></div>';
    document.body.appendChild(d);
    d.querySelector('[data-close]').onclick = () => d.close();
    return d;
  }

  /** f = ฟอร์มจากทะเบียน (ต้องมี abbr) · url = ที่อยู่ที่จะส่ง (ไม่ใส่ = หน้ากรอกของใบนี้) */
  A.shareForm = function (f, url) {
    const L = A.L, esc = A.esc;
    const link = A.absUrl(url || A.fillUrl(f));
    const name = A.nm(f) || f.abbr;
    const d = shareDialog();
    d.querySelector('h3').textContent = L({ th: 'ส่งลิงก์ให้กรอก', en: 'Share fill link' });
    d.querySelector('.dh p').textContent = name + (f.doc ? ' · ' + f.doc : '');
    d.querySelector('[data-close]').textContent = L({ th: 'ปิด', en: 'Close' });
    const msg = name + '\n' + link;
    d.querySelector('.db').innerHTML =
      `<input class="url" readonly value="${esc(link)}">
       <div class="row">
         <button class="btn" type="button" data-copy>${esc(L({ th: 'คัดลอกลิงก์', en: 'Copy link' }))}</button>
         ${navigator.share ? `<button class="btn sec" type="button" data-share>${
            esc(L({ th: 'ส่งต่อ…', en: 'Share…' }))}</button>` : ''}
         <a class="btn sec" href="https://line.me/R/msg/text/?${encodeURIComponent(msg)}"
            target="_blank" rel="noopener">LINE</a>
         <a class="btn sec" href="mailto:?subject=${encodeURIComponent(name)}&body=${
            encodeURIComponent(msg)}">${esc(L({ th: 'อีเมล', en: 'Email' }))}</a>
         <a class="btn sec" href="${esc(link)}" target="_blank" rel="noopener">${
            esc(L({ th: 'เปิดดู', en: 'Open' }))} ↗</a>
       </div>
       <p class="hint">${esc(L({
          th: 'ผู้รับลิงก์กรอกและลงนามได้ทันที ไม่ต้องเข้าสู่ระบบ — ใบที่ส่งเข้ามาจะอยู่ในระบบตามปกติ',
          en: 'Whoever opens this link can fill and sign it without signing in. The record arrives in the system as usual.' }))}</p>`;
    const cp = d.querySelector('[data-copy]');
    cp.onclick = async () => {
      const inp = d.querySelector('.url');
      try { await navigator.clipboard.writeText(link); }
      catch (e) { inp.select(); try { document.execCommand('copy'); } catch (e2) {} }
      cp.textContent = L({ th: 'คัดลอกแล้ว ✓', en: 'Copied ✓' });
      setTimeout(() => { cp.textContent = L({ th: 'คัดลอกลิงก์', en: 'Copy link' }); }, 2000);
    };
    const sh = d.querySelector('[data-share]');
    if (sh) sh.onclick = () => navigator.share({ title: name, url: link }).catch(() => {});
    if (!d.open) d.showModal();
  };


  /* ── วันที่ พ.ศ. ──────────────────────────────────────── */
  const DAY = ['วันอาทิตย์','วันจันทร์','วันอังคาร','วันพุธ','วันพฤหัสบดี','วันศุกร์','วันเสาร์'];
  const MON = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
               'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  A.today = function () {
    const n = new Date();
    return `${DAY[n.getDay()]}ที่ ${n.getDate()} ${MON[n.getMonth()]} ${n.getFullYear() + 543}`;
  };

  /* ── ส่งออกไป Google Drive + Sheet ────────────────────
     เรียกเมื่อใบ "จบ" เท่านั้น — จบที่ submit หรือจบทั้ง flow
     ปลายทางคือ Apps Script Web App (ดู gas/README.md)

     หมายเหตุเรื่อง CORS: Apps Script เปลี่ยนเส้นทางไป googleusercontent.com
     ทำให้บางเบราว์เซอร์อ่าน response ไม่ได้ ถึงแม้ POST จะถึงปลายทางแล้ว
     จึงถือว่า "ส่งแล้ว" เมื่อ fetch ไม่ throw และให้ผู้ใช้เปิดโฟลเดอร์ตรวจเองได้ */
  A.GAS_URL = '';        // ตั้งค่าโดย build.py จาก firebase/config.json

  /* เรียกงานฝั่ง Apps Script ที่ไม่ใช่การส่งออกใบฟอร์ม (เช่น ดึงแผนภูมิ AIP)
     ตัวนี้ต้องอ่าน response ให้ได้จริง ต่างจาก exportSubmission ที่ยอมรับว่าอ่านไม่ได้ */
  /* opt.timeout (ms) — ตัดรอเมื่อตัวส่งออกไม่ตอบ คืน { ok:false, timeout:true }
     ไม่ตั้งเป็นค่าตั้งต้น เพราะบางงานใช้เวลานานจริง (สร้างแม่แบบ · ฟอร์มเปล่า)
     เคยเกิด: Apps Script รับคำสั่งและทำเสร็จแล้ว แต่คำตอบไม่กลับมาหลายนาที
     ปุ่มจึงค้างที่ "กำลังสร้างบัญชี…" ตลอดไปโดยผู้ใช้ไม่รู้ว่าต้องทำอะไรต่อ */
  A.gas = async function (action, extra, opt) {
    if (!A.GAS_URL) return { ok: false, error: 'ยังไม่ได้ตั้ง URL ของตัวส่งออก' };
    const u = firebase.auth().currentUser;
    if (!u) return { ok: false, error: 'ต้องเข้าสู่ระบบก่อน' };
    const ctl = (opt && opt.timeout) ? new AbortController() : null;
    const tm = ctl ? setTimeout(() => ctl.abort(), opt.timeout) : null;
    try {
      const res = await fetch(A.GAS_URL, {
        method: 'POST', redirect: 'follow', signal: ctl ? ctl.signal : undefined,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ idToken: await u.getIdToken(), action }, extra || {})),
      });
      const out = await res.json();
      return out.ok ? { ok: true, result: out.result } : { ok: false, error: out.error };
    } catch (e) {
      if (e && e.name === 'AbortError')
        return { ok: false, timeout: true, error: 'ระบบหลังบ้านไม่ตอบภายใน ' + Math.round(opt.timeout / 1000) + ' วินาที' };
      return { ok: false, error: e.message };
    } finally { if (tm) clearTimeout(tm); }
  };

  /* ── สมัครบัญชีเอง (นักเรียน) ────────────────────────────
     ทุกคนที่กรอกฟอร์มต้องล็อกอิน ชื่อผู้กรอกจึงมาจากบัญชี ไม่ใช่จากที่พิมพ์เอง
     บัญชีที่สมัครเองได้บทบาท stu เท่านั้น — บทบาทเจ้าหน้าที่ต้องให้ผู้ดูแลตั้งให้
     (firestore.rules บังคับซ้ำอีกชั้น เปลี่ยนบทบาทตัวเองไม่ได้) */
  A.signupEmail = async function (email, pw, name) {
    const cred = await firebase.auth().createUserWithEmailAndPassword(email.trim(), pw);
    const u = cred.user;
    if (name) { try { await u.updateProfile({ displayName: name }); } catch (e) {} }
    try {
      await A.db.collection('users').doc(u.uid).set({
        email: u.email || '', name: name || '', roles: ['stu'], active: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(), self: true,
      });
    } catch (e) { console.warn('[signup] เขียนโปรไฟล์ไม่สำเร็จ', e); }
    return u;
  };

  /* บัญชี Google ที่เพิ่งเข้ามาครั้งแรกยังไม่มีโปรไฟล์ — สร้างให้เป็นนักเรียน
     ไม่งั้นจะล็อกอินได้แต่ไม่มีบทบาท กรอกฟอร์มได้แต่ไม่มีใครเห็นว่าเป็นใครในทะเบียน */
  A.ensureProfile = async function () {
    if (!A.user || A.profile) return A.profile;
    const ref = A.db.collection('users').doc(A.user.uid);
    const data = { email: A.user.email || '', name: A.user.displayName || '', roles: ['stu'], active: true };
    try {
      /* transaction อ่านจากเซิร์ฟเวอร์เสมอ — get() ธรรมดาอาจตอบจากแคชในเครื่องว่าไม่มีโปรไฟล์
         ทั้งที่ผู้ดูแลตั้งบทบาทให้แล้ว ถ้า set ทับไปตรง ๆ บทบาทเจ้าหน้าที่จะกลายเป็นนักเรียน */
      const got = await A.db.runTransaction(async t => {
        const s = await t.get(ref);
        if (s.exists) return s.data();
        t.set(ref, Object.assign({ createdAt: firebase.firestore.FieldValue.serverTimestamp(), self: true }, data));
        return data;
      });
      A.profile = got;
      if (Array.isArray(got.roles)) A.roles = got.roles;
    } catch (e) { console.warn('[profile] สร้างโปรไฟล์ไม่สำเร็จ', e); }
    return A.profile;
  };

  /* กล่องเข้าสู่ระบบสำหรับหน้ากรอกฟอร์ม — Google หรืออีเมล และสมัครเองได้
     แยกจากหน้า staff-login เพราะคนที่มาถึงตรงนี้ถือลิงก์ฟอร์มมาแล้ว
     ส่งไปหน้าอื่นแล้ววนกลับมาทำให้ค่าที่เติมมากับลิงก์หายระหว่างทาง */
  A.authGate = function (el, opts) {
    const o = opts || {}, esc = A.esc, L = A.L;
    el.innerHTML = `<div class="note" style="max-width:520px">
      <b style="font-size:16px">${esc(L({ th: 'เข้าสู่ระบบก่อนกรอกฟอร์ม', en: 'Sign in to fill this form' }))}</b>
      <p style="margin:8px 0 0;font-size:13.5px;color:var(--fg-2);line-height:1.6">${esc(o.why || L({
        th: 'ทุกใบต้องรู้ว่าใครเป็นคนกรอก ระบบจะเติมชื่อให้อัตโนมัติจากบัญชีของคุณ',
        en: 'Every record must show who filled it. Your name is filled in automatically from your account.' }))}</p>
      <div class="acts" style="margin-top:14px"><button class="big pri" type="button" id="ag-g"
        style="display:inline-flex;align-items:center;justify-content:center;gap:10px;background:var(--surface);
               color:var(--fg-1);border:1px solid var(--border-med)">${A.googleMark(18)}${
        esc(L({ th: 'เข้าสู่ระบบด้วย Google', en: 'Continue with Google' }))}</button></div>
      <div style="margin:16px 0 10px;border-top:1px solid var(--border-light)"></div>
      <div class="fk-f"><label for="ag-em">${esc(L({ th: 'อีเมล', en: 'Email' }))}</label>
        <input id="ag-em" type="email" autocomplete="email"></div>
      <div class="fk-f"><label for="ag-pw">${esc(L({ th: 'รหัสผ่าน', en: 'Password' }))}</label>
        <input id="ag-pw" type="password" autocomplete="current-password"></div>
      <div class="fk-f" id="ag-nmwrap" hidden><label for="ag-nm">${esc(L({ th: 'ชื่อ–นามสกุล', en: 'Full name' }))}</label>
        <input id="ag-nm" type="text" autocomplete="name"></div>
      <div class="acts">
        <button class="big pri" type="button" id="ag-in">${esc(L({ th: 'เข้าสู่ระบบ', en: 'Sign in' }))}</button>
        <button class="big sec" type="button" id="ag-up">${esc(L({ th: 'สมัครบัญชีใหม่', en: 'Create account' }))}</button></div>
      <p id="ag-err" style="color:var(--red-600);font-size:13px;margin-top:10px" hidden></p></div>`;
    const $ = id => document.getElementById(id);
    const err = m => { const e = $('ag-err'); e.hidden = !m; e.textContent = m || ''; };
    let signup = false;
    $('ag-g').onclick = () => A.login().catch(e => err(A.authError(e)));
    $('ag-in').onclick = async () => {
      err('');
      try { await A.loginEmail($('ag-em').value.trim(), $('ag-pw').value); }
      catch (e) { err(A.authError(e)); }
    };
    $('ag-up').onclick = async () => {
      err('');
      if (!signup) {                       // กดครั้งแรก = ขอชื่อก่อน ไม่ใช่สมัครทันที
        signup = true; $('ag-nmwrap').hidden = false; $('ag-nm').focus();
        $('ag-up').textContent = L({ th: 'สมัครและเข้าสู่ระบบ', en: 'Create account & sign in' });
        return;
      }
      const nm = $('ag-nm').value.trim();
      if (!nm) return err(L({ th: 'ใส่ชื่อ–นามสกุลก่อน', en: 'Enter your full name first' }));
      if (($('ag-pw').value || '').length < 6)
        return err(L({ th: 'รหัสผ่านอย่างน้อย 6 ตัว', en: 'Password must be at least 6 characters' }));
      try { await A.signupEmail($('ag-em').value, $('ag-pw').value, nm); }
      catch (e) { err(A.authError(e)); }
    };
  };

  /* ── แก้ต้นฉบับเอกสารควบคุม ─────────────────────────────────
     ปุ่ม "แก้ต้นฉบับ ✎" ไม่พาไป Google Docs ตรง ๆ แล้ว ถามก่อนว่าแก้แบบไหน

       แก้ไขเล็กน้อย   เปิดต้นฉบับที่ใช้อยู่ทันที ไม่เลื่อน Issue/Rev
                        แต่บันทึกไว้ใน revisions ว่าใครเปิดแก้เมื่อไร
       ออกฉบับใหม่     คัดลอกต้นฉบับเป็นฉบับร่าง (Revision.gs) เปิดฉบับร่างในแท็บใหม่
                        แล้วพาหน้านี้ไปกรอก DRF ที่เติมชื่อ/รหัส/ฉบับปัจจุบันไว้แล้ว

     ทำไมแก้ในฉบับร่าง ไม่ใช่ต้นฉบับ: ระหว่างรออนุมัติ ต้นฉบับยังเป็นของที่ทุกคน
     เปิดอ่านและเป็นต้นทางของฟอร์มเปล่า แก้ตรงนั้นก่อนอนุมัติ = ปล่อยฉบับที่ยังไม่อนุมัติ
     ออกไปใช้ และถ้าตีกลับก็ไม่มีฉบับเดิมให้ถอย

     หนึ่งเอกสารมีฉบับร่างเปิดอยู่ได้ทีละฉบับ — สองฉบับร่างของเอกสารเดียวกัน
     แยกกันแก้แล้วรวมกลับไม่ได้ และจะได้เลข Rev ซ้ำกัน */
  A.nextCode = function (code) {
    const m = /^(.*-)([A-Y])$/.exec(code || '');
    return m ? m[1] + String.fromCharCode(m[2].charCodeAt(0) + 1) : '';
  };
  const pad2 = n => String(parseInt(n, 10) || 0).padStart(2, '0');
  const b64u = o => btoa(String.fromCharCode.apply(null,
    new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const docUrl = id => 'https://docs.google.com/document/d/' + id + '/edit';
  const REV_OPEN = ['draft', 'submitted', 'approved'];
  A.REV_STATE = {
    draft:     { th: 'ร่างอยู่ — ยังไม่ได้ส่งคำขอแก้ไข', en: 'Draft — revision request not sent' },
    submitted: { th: 'ส่งคำขอแล้ว รออนุมัติ', en: 'Request sent — awaiting approval' },
    approved:  { th: 'อนุมัติแล้ว — รอปิดงานในทะเบียน (ยังใช้ฉบับเดิมอยู่)',
                 en: 'Approved — awaiting register close-out (current edition still in force)' },
    closed:    { th: 'ปิดงานแล้ว', en: 'Closed' },
    rejected:  { th: 'ไม่อนุมัติ', en: 'Rejected' },
    cancelled: { th: 'ยกเลิก', en: 'Cancelled' },
    logged:    { th: 'แก้ไขเล็กน้อยในฉบับเดิม', en: 'Minor edit in current edition' },
  };

  /** ฉบับร่างที่ยังค้างของเอกสารนี้ (ร่าง · รออนุมัติ · อนุมัติแล้วรอปิดงาน) */
  A.openRevision = async function (doc) {
    try {
      const qs = await A.db.collection('revisions').where('doc', '==', doc).get();
      return qs.docs.map(d => Object.assign({ id: d.id }, d.data()))
        .filter(r => REV_OPEN.includes(r.state))
        .sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0))[0] || null;
    } catch (e) { return null; }
  };

  function revDialog() {
    let d = document.getElementById('d0507-rev');
    if (d) return d;
    const st = document.createElement('style');
    st.textContent = `
#d0507-rev{border:0;border-radius:12px;padding:0;max-width:620px;width:calc(100% - 32px);margin:auto;
  box-shadow:0 20px 60px rgba(13,27,42,.35)}
#d0507-rev::backdrop{background:rgba(13,27,42,.5)}
#d0507-rev .dh{background:var(--navy-900);color:#fff;padding:16px 20px}
#d0507-rev .dh h3{font-size:17px;font-weight:700;color:#fff;margin:0}
#d0507-rev .dh p{font-size:12.5px;color:rgba(255,255,255,.72);margin:3px 0 0;font-family:var(--font-mono)}
#d0507-rev .db{padding:16px 20px;max-height:70vh;overflow:auto}
#d0507-rev .df{padding:12px 20px;border-top:1px solid var(--g-100);display:flex;justify-content:flex-end}
#d0507-rev .opt{border:1px solid var(--border-light);border-radius:10px;padding:14px 16px;margin-bottom:10px}
#d0507-rev .opt h4{margin:0 0 4px;font-size:15px}
#d0507-rev .opt p{margin:0 0 10px;font-size:13px;color:var(--fg-2);line-height:1.5}
#d0507-rev .opt.off{opacity:.55}
#d0507-rev .kinds{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
#d0507-rev .kind{text-align:left;border:1px solid var(--border-med);border-radius:8px;padding:9px 11px;
  background:var(--surface);cursor:pointer;font-family:var(--font-sans)}
#d0507-rev .kind b{display:block;font-size:13.5px}
#d0507-rev .kind span{display:block;font-size:11.5px;color:var(--g-500);font-family:var(--font-mono);margin-top:2px}
#d0507-rev .kind[aria-pressed="true"]{border-color:var(--navy-900);box-shadow:inset 0 0 0 1px var(--navy-900)}
#d0507-rev .btn{min-height:40px;padding:0 14px;border-radius:8px;border:1px solid var(--navy-900);
  background:var(--navy-900);color:#fff;font-size:13.5px;font-weight:600;cursor:pointer;font-family:var(--font-sans)}
#d0507-rev .btn.sec{background:var(--surface);color:var(--navy-900);border-color:var(--border-med)}
#d0507-rev .btn[disabled]{opacity:.5;cursor:not-allowed}
#d0507-rev .row{display:flex;gap:8px;flex-wrap:wrap}
#d0507-rev .cur{background:var(--amber-100);border-radius:10px;padding:12px 14px;margin-bottom:10px;font-size:13px;line-height:1.55}
#d0507-rev .err{color:var(--red-600);font-size:12.5px;margin-top:8px}
@media(max-width:520px){#d0507-rev .kinds{grid-template-columns:1fr}}`;
    document.head.appendChild(st);
    d = document.createElement('dialog');
    d.id = 'd0507-rev';
    d.innerHTML = '<div class="dh"><h3></h3><p></p></div><div class="db"></div>' +
      '<div class="df"><button class="btn sec" data-close type="button"></button></div>';
    document.body.appendChild(d);
    d.querySelector('[data-close]').onclick = () => d.close();
    return d;
  }

  /** o = { abbr, doc, title, code, iss, rev, edit } — ค่าจากทะเบียนฉบับเต็ม */
  A.editSource = async function (o) {
    if (!A.isAdmin() || !o || !o.edit) return;
    const L = A.L, esc = A.esc, base = g.BASE || '';
    const d = revDialog();
    d.querySelector('h3').textContent = L({ th: 'แก้ต้นฉบับ', en: 'Edit source' }) + ' · ' + (o.doc || o.abbr);
    d.querySelector('.dh p').textContent = L({ th: 'ฉบับที่ใช้อยู่ ', en: 'Current ' }) +
      'Issue ' + pad2(o.iss) + ' / Rev ' + pad2(o.rev) + (o.code ? ' · ' + o.code : '');
    d.querySelector('[data-close]').textContent = L({ th: 'ปิด', en: 'Close' });
    const db = d.querySelector('.db');
    db.innerHTML = '<p style="font-size:13px;color:var(--g-500)">…</p>';
    if (!d.open) d.showModal();

    const open = await A.openRevision(o.doc);
    const who = A.myName() || A.user.email;
    const stamp = () => firebase.firestore.FieldValue.serverTimestamp();

    /* ── มีฉบับร่างค้างอยู่ — ไม่ให้เปิดใหม่ และไม่ให้แก้ต้นฉบับข้าง ๆ ── */
    if (open) {
      db.innerHTML = `<div class="cur"><b>${esc(L(A.REV_STATE[open.state]))}</b><br>
          ${esc(L({ th: 'ขอออก', en: 'Proposed' }))} Issue ${esc(open.newIss)} / Rev ${esc(open.newRev)}
          ${open.newCode ? ' · ' + esc(open.newCode) : ''}<br>
          ${esc(L({ th: 'เปิดโดย ', en: 'Opened by ' }))}${esc(open.byName || '—')}
          ${open.tracking ? ' · DRF <span style="font-family:var(--font-mono)">' + esc(open.tracking) + '</span>' : ''}</div>
        <div class="opt"><p>${esc(L(open.state === 'approved'
            ? { th: 'ฉบับร่างนี้อนุมัติแล้ว ต้นฉบับใหม่จะสร้างจาก .docx ที่เลื่อนเลขกำกับแล้วตอนปิดงาน (tools/revision_close.py) · ระหว่างนี้แก้ต้นฉบับหรือเปิดฉบับร่างใหม่ไม่ได้ เพราะเลข Issue/Rev ถัดไปขึ้นกับการปิดงานนี้',
                en: 'This draft is approved. The new source is built from the renumbered .docx at close-out (tools/revision_close.py). No edits or new drafts until then — the next Issue/Rev depends on it.' }
            : { th: 'แก้ต่อในฉบับร่างนี้ ต้นฉบับที่ใช้อยู่ยังไม่เปลี่ยน และเปิดแก้ข้าง ๆ ไม่ได้ระหว่างนี้ — แก้ต้นฉบับตอนนี้ ฉบับร่างจะไม่ได้การแก้นั้นไปด้วย',
                en: 'Keep editing this draft. The current source stays unchanged and cannot be edited alongside — edits there would not reach the draft.' }))}</p>
          <div class="row">
            <a class="btn" style="display:inline-grid;place-items:center;text-decoration:none"
               href="${esc(docUrl(open.draftId))}" target="_blank" rel="noopener">${esc(L({ th: 'เปิดฉบับร่าง', en: 'Open draft' }))} ↗</a>
            ${open.state === 'draft' ? `<a class="btn sec" style="display:inline-grid;place-items:center;text-decoration:none"
               href="${esc(base)}fill/?c=DRF&rv=${encodeURIComponent(open.id)}&p=${b64u(open.prefill || {})}">${
               esc(L({ th: 'กรอกคำขอแก้ไข (DRF) ต่อ', en: 'Continue revision request (DRF)' }))}</a>
               <button class="btn sec" type="button" data-cancel>${esc(L({ th: 'ยกเลิกฉบับร่าง', en: 'Cancel draft' }))}</button>` : ''}
          </div></div>`;
      const cb = db.querySelector('[data-cancel]');
      if (cb) cb.onclick = async () => {
        if (!confirm(L({ th: 'ยกเลิกฉบับร่างนี้? ไฟล์จะถูกติดป้ายและเก็บไว้ ไม่ถูกลบ',
                         en: 'Cancel this draft? The file is labelled and kept, not deleted.' }))) return;
        cb.disabled = true;
        await A.gas('revReject', { draftId: open.draftId });
        await A.db.collection('revisions').doc(open.id).update({ state: 'cancelled', closedAt: stamp(), closedBy: who });
        d.close();
      };
      return;
    }

    /* ── สองทางเลือก ── */
    const next = {
      rev:   { iss: pad2(o.iss), rev: pad2((parseInt(o.rev, 10) || 0) + 1) },
      issue: { iss: pad2((parseInt(o.iss, 10) || 0) + 1), rev: '00' },
    };
    const newCode = A.nextCode(o.code);
    let kind = 'rev';
    db.innerHTML = `
      <div class="opt">
        <h4>${esc(L({ th: 'แก้ไขเล็กน้อย — ฉบับเดิม', en: 'Minor edit — same edition' }))}</h4>
        <p>${esc(L({ th: 'ขยับ layout · แก้คำผิด · จัด format เท่านั้น · Issue/Rev และเลขกำกับไม่เปลี่ยน · ไม่ต้องกรอกคำขอ แต่ระบบบันทึกว่าใครเปิดแก้เมื่อไร',
                     en: 'Layout adjustments, typo fixes, formatting only. Issue/Rev and control code stay. No request form, but the edit is logged.' }))}</p>
        <p style="font-size:12.5px;color:var(--g-500)">${esc(L({ th: 'เปลี่ยนข้อความที่มีความหมาย ค่าตัวเลข ขั้นตอน เพิ่มหรือลบหัวข้อ/ช่องกรอก → ใช้ "แก้เพื่อออกฉบับใหม่"',
                     en: 'Changing meaningful wording, values, steps, or adding/removing sections or fields → use "Edit for a new edition".' }))}</p>
        <div class="row"><button class="btn sec" type="button" data-minor>${esc(L({ th: 'เปิดต้นฉบับ', en: 'Open source' }))} ↗</button></div>
      </div>
      <div class="opt">
        <h4>${esc(L({ th: 'แก้เพื่อออกฉบับใหม่', en: 'Edit for a new edition' }))}</h4>
        <p>${esc(L({ th: 'แก้ในฉบับร่างที่คัดลอกจากต้นฉบับ ต้นฉบับที่ใช้อยู่ไม่เปลี่ยนจนกว่า DRF จะได้รับอนุมัติ · ฉบับร่างเปิดในแท็บใหม่ หน้านี้ไปกรอกคำขอแก้ไข',
                     en: 'Edit a draft copy. The current source is untouched until the DRF is approved. The draft opens in a new tab; this page moves on to the request form.' }))}</p>
        <div class="kinds">
          <button type="button" class="kind" data-k="rev" aria-pressed="true"><b>Revision</b>
            <span>Issue ${next.rev.iss} / Rev ${next.rev.rev}${newCode ? ' · ' + esc(newCode) : ''}</span></button>
          <button type="button" class="kind" data-k="issue" aria-pressed="false"><b>Issue</b>
            <span>Issue ${next.issue.iss} / Rev 00${newCode ? ' · ' + esc(newCode) : ''}</span></button>
        </div>
        <div class="row"><button class="btn" type="button" data-new>${esc(L({ th: 'สร้างฉบับร่างและกรอก DRF', en: 'Create draft & fill DRF' }))}</button></div>
        <div class="err" hidden></div>
      </div>`;
    db.querySelectorAll('.kind').forEach(b => b.onclick = () => {
      kind = b.dataset.k;
      db.querySelectorAll('.kind').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });

    db.querySelector('[data-minor]').onclick = () => {
      window.open(docUrl(o.edit), '_blank', 'noopener');     // เปิดก่อน await — กันเบราว์เซอร์บล็อกป๊อปอัป
      A.db.collection('revisions').add({
        kind: 'minor', state: 'logged', abbr: o.abbr || '', doc: o.doc, title: o.title || '',
        code: o.code || '', iss: pad2(o.iss), rev: pad2(o.rev), liveId: o.edit,
        byUid: A.user.uid, byName: who, createdAt: stamp(),
      }).catch(e => console.warn('[revisions] บันทึกการแก้เล็กน้อยไม่สำเร็จ', e));
      d.close();
    };

    db.querySelector('[data-new]').onclick = async ev => {
      const btn = ev.currentTarget, err = db.querySelector('.err');
      btn.disabled = true; err.hidden = true;
      /* เปิดแท็บไว้ก่อนตั้งแต่ตอนกด แล้วค่อยพาไปฉบับร่างเมื่อคัดลอกเสร็จ
         ถ้ารอ await ก่อนค่อย window.open เบราว์เซอร์จะนับว่าไม่ได้มาจากการกดแล้วบล็อก */
      const w = window.open('', '_blank');
      if (w) { try { w.document.write('<p style="font:15px system-ui;padding:24px">กำลังสร้างฉบับร่าง… · Creating draft…</p>'); } catch (e) {} }
      const n = next[kind];
      const again = await A.openRevision(o.doc);          // อีกคนอาจเพิ่งเปิดไปเมื่อกี้
      if (again) { if (w) w.close(); d.close(); return A.editSource(o); }
      const r = await A.gas('revDraft', { liveId: o.edit,
        name: `DRAFT — ${o.doc} Issue ${n.iss} Rev ${n.rev} — ${o.title || ''}` });
      if (!r.ok) {
        if (w) w.close();
        btn.disabled = false; err.hidden = false;
        err.textContent = L({ th: 'สร้างฉบับร่างไม่สำเร็จ: ', en: 'Could not create draft: ' }) + r.error;
        return;
      }
      const prefill = { docTitle: o.title || '', docCode: o.doc, curRev: `Issue ${pad2(o.iss)} / Rev ${pad2(o.rev)}` };
      const ref = await A.db.collection('revisions').add({
        kind: kind, state: 'draft', abbr: o.abbr || '', doc: o.doc, title: o.title || '',
        code: o.code || '', iss: pad2(o.iss), rev: pad2(o.rev),
        newIss: n.iss, newRev: n.rev, newCode: newCode,
        liveId: o.edit, draftId: r.result.draftId, prefill: prefill,
        byUid: A.user.uid, byName: who, createdAt: stamp(),
      });
      if (w) w.location.href = r.result.url; else window.open(r.result.url, '_blank');
      location.href = base + 'fill/?c=DRF&rv=' + encodeURIComponent(ref.id) + '&p=' + b64u(prefill);
    };
  };

  A.exportSubmission = async function (submission) {
    if (!A.GAS_URL) return { ok: false, error: 'ยังไม่ได้ตั้ง URL ของตัวส่งออก' };
    if (submission.status !== 'complete')
      return { ok: false, error: 'ใบนี้ยังไม่จบ — ส่งออกเมื่อจบเท่านั้น' };
    const u = firebase.auth().currentUser;
    if (!u) return { ok: false, error: 'ต้องเข้าสู่ระบบก่อน' };
    const idToken = await u.getIdToken();
    try {
      // text/plain เพื่อเลี่ยง preflight ที่ Apps Script ไม่ตอบ
      const res = await fetch(A.GAS_URL, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ idToken, submission }),
      });
      const out = await res.json();
      return out.ok ? Object.assign({ ok: true, sent: true }, out.result)
                    : { ok: false, error: out.error };
    } catch (e) {
      // อ่าน response ไม่ได้ แต่ POST ออกไปแล้ว
      return { ok: true, sent: true, unconfirmed: true, note: e.message };
    }
  };

  /* การ์ดฟอร์มมาตรฐาน — ใช้ร่วมทุกหน้า */
  A.card = function (reg, f, duty) {
    const s = A.sysOf(reg, f);
    const badge = f.sys === 'here' ? `<span class="ext here">${A.esc(A.t('thisSystem'))}</span>`
                                   : `<span class="ext">${A.esc(A.n2(s))}</span>`;
    const st = reg.status[f.st];
    const warn = (A.isStaff() && st && st.lv !== 'ok') ? `<span class="tag ${st.lv}">${A.esc(A.n2(st))}</span>` : '';
    return `<a class="fcard" href="${A.formUrl(f)}">
      <div class="row"><span class="tile ${f.sys === 'here' ? 'sky' : 'gry'}">${A.esc(f.abbr.slice(0, 4))}</span>
        <span><span class="ti">${A.esc(A.nm(f))}</span><span class="en">${A.esc(A.lang === 'en' ? (f.th || '') : (f.t || ''))}</span></span></div>
      ${duty ? `<div class="duty">${A.esc(duty)}</div>` : ''}
      <div class="meta">${f.doc ? `<span class="code">${A.esc(f.doc)}</span>` : ''}${badge}${warn}</div></a>`;
  };

  g.D0507 = A;
})(window);
