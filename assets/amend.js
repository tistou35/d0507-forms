/* ── ฉบับแก้ไขของใบที่ออกไปแล้ว (amend) ─────────────────────────────
   เปิดจากหน้าดูใบ: fill/?c=MOC&amend=<id ของใบเดิม>
   ฉบับใหม่ใช้ข้อความเดิมทั้งหมด ผู้แก้ไข "ทำเครื่องหมาย" ส่วนที่ต้องแก้ (ลากเลือกข้อความ → ✎)
   แล้วพิมพ์ข้อความใหม่ในกล่องที่ขึ้นใต้ช่องนั้น ค่าในใบคำนวณจากต้นฉบับ + รายการแก้ไขทุกครั้ง
   จึงย้อนกลับได้เสมอ (เอารายการแก้ไขออก = กลับเป็นข้อความเดิม)

   data.amendments = [{ no, kind, k, r, c, start, end, before, after, row }]
     kind 'text'   ข้อความช่วงหนึ่งในช่องข้อความ / เซลล์ตาราง (start..end ของต้นฉบับ)
          'value'  เปลี่ยนค่าทั้งช่อง — ตัวเลือก วันที่ ระดับความเสี่ยง
          'delRow' ลบแถวของตาราง   · 'addRow' เพิ่มแถวใหม่ (row = ค่าของแถว)
   ช่องที่ไม่แก้ผ่านเครื่องหมาย: ตั้ง amendFree (ผู้เสนอ วันที่เสนอ ลายเซ็น) หรือ amendSys (ระบบเติม) ในนิยามฟอร์ม */
(function () {
  const FK = window.FormKit;
  if (!FK) return;
  const P = FK.prototype;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = (o, lang) => o == null ? '' : typeof o === 'string' ? o : (o[lang] || o.th || o.en || '');
  const SKIP = ['static', 'sign', 'attachments', 'grid', 'scan', 'pull', 'file', 'riskmatrix'];
  const TX = (th, en, lang) => lang === 'en' ? en : th;
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));

  P.amendable = function (f) {
    return !!this.amend && !!f.__sec && f.__sec.party === this.party
      && !f.amendFree && !f.amendSys && SKIP.indexOf(f.type) < 0;
  };
  P.amendList = function () {
    if (!Array.isArray(this.data.amendments)) this.data.amendments = [];
    return this.data.amendments;
  };
  const same = (a, k, r, c) => a.k === k && (a.r == null ? null : a.r) === (r == null ? null : r)
                            && (a.c || null) === (c || null);

  function applyText(s, list) {
    s = String(s == null ? '' : s);
    list.slice().sort((a, b) => b.start - a.start)
      .forEach(a => { s = s.slice(0, a.start) + (a.after || '') + s.slice(a.end); });
    return s;
  }

  /* คอลัมน์ระดับความเสี่ยงของตาราง — rowKey/colKey เป็นค่าเลือก · level คำนวณจากสองค่า */
  function riskOf(f, ck) {
    for (const rk of (f.risk || [])) {
      if (rk.rowKey === ck) return { rk, part: 'row', opts: rk.rows };
      if (rk.colKey === ck) return { rk, part: 'col', opts: rk.cols };
      if (rk.level === ck) return { rk, part: 'level' };
    }
    return null;
  }
  const colsOf = (self, f) => (f.cols || []).filter(c => !c.hidden);
  const colRo = (self, c) => c.party && c.party !== self.party;

  /* ค่าในใบ = ต้นฉบับ + รายการแก้ไข */
  P.amendApply = function () {
    const o = this.amend.orig || {}, A = this.amendList();
    Object.keys(this.fields).forEach(k => {
      const f = this.fields[k];
      if (!this.amendable(f)) return;
      const mine = A.filter(a => a.k === k);
      if (f.type === 'table') {
        let rows = (Array.isArray(o[k]) ? o[k] : []).map(r => Object.assign({}, r));
        const touched = {};
        mine.forEach(a => { if (a.r != null && (a.kind === 'text' || a.kind === 'value')) touched[a.r] = 1; });
        Object.keys(touched).forEach(ri => {
          const row = rows[ri]; if (!row) return;
          const cellA = mine.filter(a => a.r == ri);
          const byCol = {};
          cellA.forEach(a => { (byCol[a.c] = byCol[a.c] || []).push(a); });
          Object.keys(byCol).forEach(c => {
            const v = byCol[c].find(a => a.kind === 'value');
            row[c] = v ? v.after : applyText(row[c], byCol[c].filter(a => a.kind === 'text'));
          });
          (f.risk || []).forEach(rk => {
            if (rk.level && (byCol[rk.rowKey] || byCol[rk.colKey]))
              row[rk.level] = row[rk.rowKey] && row[rk.colKey] ? String(row[rk.rowKey]) + String(row[rk.colKey]) : '';
          });
        });
        const del = {};
        mine.forEach(a => { if (a.kind === 'delRow') del[a.r] = 1; });
        rows = rows.filter((r, i) => !del[i]);
        mine.filter(a => a.kind === 'addRow').forEach(a => {
          const row = Object.assign({}, a.row || {});
          (f.risk || []).forEach(rk => {
            if (rk.level) row[rk.level] = row[rk.rowKey] && row[rk.colKey] ? String(row[rk.rowKey]) + String(row[rk.colKey]) : '';
          });
          rows.push(row);
        });
        this.data[k] = rows;
      } else {
        const v = mine.find(a => a.kind === 'value');
        this.data[k] = v ? v.after : (mine.length ? applyText(o[k], mine) : clone(o[k]));
      }
    });
  };

  /* ข้อความต้นฉบับพร้อมไฮไลต์ส่วนที่ทำเครื่องหมายแล้ว — เลขแก้ไขเป็น ::before จึงไม่ปนกับข้อความที่เลือก */
  function marked(text, list) {
    text = String(text == null ? '' : text);
    const xs = list.filter(a => a.kind === 'text').sort((a, b) => a.start - b.start);
    let out = '', at = 0;
    xs.forEach(a => {
      out += esc(text.slice(at, a.start))
        + `<mark data-an="${a.no}">${esc(text.slice(a.start, a.end))}</mark>`;
      at = a.end;
    });
    return out + esc(text.slice(at));
  }

  P.amendWhere = function (a) {
    const f = this.fields[a.k] || {};
    let w = this.labelOf ? this.labelOf(f) : L(f.label, this.lang);
    if (f.type === 'table') {
      if (a.kind === 'addRow') return w + ' · ' + TX('แถวใหม่', 'new row', this.lang);
      w += ' · ' + TX('แถวที่ ', 'row ', this.lang) + (Number(a.r) + 1);
      const c = (f.cols || []).find(x => x.k === a.c);
      if (c) w += ' · ' + L(c.label, this.lang);
    }
    return w;
  };

  P.amendShow = function (f, c, v) {
    const spec = c || f;
    if (v == null || v === '') return '—';
    if (spec.type === 'select' || spec.type === 'radio') {
      const o = (spec.opt || []).find(x => x.v == v);
      return o ? (L(o.n, this.lang) || o.v) : String(v);
    }
    if (spec.type === 'check') return v ? TX('ใช่', 'Yes', this.lang) : TX('ไม่', 'No', this.lang);
    if (spec.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) {
      const m = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
      const [y, mo, d] = String(v).split('-');
      return d + ' ' + m[Number(mo) - 1] + ' ' + y;
    }
    return String(v);
  };

  /* ช่องกรอกของค่าใหม่ — ตามชนิดของช่องเดิม */
  P.amendInput = function (f, c, v, attr) {
    const spec = c || f;
    const rsk = c ? riskOf(f, c.k) : null;
    const opts = rsk && rsk.opts ? rsk.opts.map(o => ({ v: o.v, n: o.v + ' · ' + L(o.n, this.lang) }))
      : (spec.opt || []).map(o => ({ v: o.v, n: L(o.n, this.lang) || o.v }));
    if (opts.length || spec.type === 'select' || spec.type === 'radio')
      return `<select ${attr}><option value="">—</option>${opts.map(o =>
        `<option value="${esc(o.v)}"${o.v == v ? ' selected' : ''}>${esc(o.n)}</option>`).join('')}</select>`;
    if (spec.type === 'check')
      return `<select ${attr}><option value="true"${v ? ' selected' : ''}>${TX('ใช่', 'Yes', this.lang)}</option>
        <option value=""${v ? '' : ' selected'}>${TX('ไม่', 'No', this.lang)}</option></select>`;
    if (spec.type === 'date') return `<input type="date" ${attr} value="${esc(v || '')}">`;
    if (spec.type === 'number') return `<input type="number" ${attr} value="${esc(v == null ? '' : v)}">`;
    if ((spec.type || 'text') === 'text') return `<input type="text" ${attr} value="${esc(v == null ? '' : v)}">`;
    return `<textarea ${attr} rows="2">${esc(v == null ? '' : v)}</textarea>`;
  };

  P.amendCard = function (a) {
    const f = this.fields[a.k] || {};
    const c = a.c ? (f.cols || []).find(x => x.k === a.c) : null;
    const en = this.lang === 'en';
    let body = '';
    if (a.kind === 'text') {
      body = `<div class="old"><span>${en ? 'Original' : 'เดิม'}</span><del>${esc(a.before) || '&nbsp;'}</del></div>
        <label>${en ? 'Replace with' : 'แก้เป็น'}</label>
        <textarea data-aaft="${a.no}" rows="2" placeholder="${en ? 'Leave empty to delete the marked text' : 'เว้นว่าง = ลบข้อความที่ทำเครื่องหมาย'}">${esc(a.after)}</textarea>`;
    } else if (a.kind === 'value') {
      body = `<div class="old"><span>${en ? 'Original' : 'เดิม'}</span><del>${esc(this.amendShow(f, c, a.before))}</del></div>
        <label>${en ? 'New value' : 'ค่าใหม่'}</label>${this.amendInput(f, c, a.after, `data-aaft="${a.no}"`)}`;
    } else if (a.kind === 'delRow') {
      const row = ((this.amend.orig || {})[a.k] || [])[a.r] || {};
      body = `<div class="old"><span>${en ? 'Delete row' : 'ลบแถว'}</span><del>${esc(colsOf(this, f)
        .map(x => row[x.k]).filter(x => x != null && x !== '').join(' · '))}</del></div>`;
    } else if (a.kind === 'addRow') {
      body = colsOf(this, f).filter(x => !colRo(this, x) && !((riskOf(f, x.k) || {}).part === 'level')).map(x =>
        `<label>${esc(L(x.label, this.lang) || x.k)}</label>${this.amendInput(f, x, (a.row || {})[x.k],
          `data-aaddr="${a.no}" data-col="${esc(x.k)}"`)}`).join('');
    }
    return `<div class="fk-amd-card" data-an="${a.no}">
      <div class="h"><span class="no">${a.no}</span><span class="w">${esc(this.amendWhere(a))}</span>
        <button type="button" class="fb sm" data-arm="${a.no}">${en ? 'Undo' : 'เอาออก'}</button></div>${body}</div>`;
  };

  P.amendHtml = function (f) {
    const k = f.k, o = (this.amend.orig || {})[k], en = this.lang === 'en';
    const list = this.amendList().filter(a => a.k === k);
    const lab = `<label>${esc(this.labelOf ? this.labelOf(f) : L(f.label, this.lang))}</label>`;
    const cards = list.map(a => this.amendCard(a)).join('');
    if (f.type === 'table') {
      const cols = colsOf(this, f);
      const rows = Array.isArray(o) ? o : [];
      const head = cols.map(c => `<th>${esc(L(c.label, this.lang) || c.k)}</th>`).join('');
      const body = rows.map((row, ri) => {
        const gone = list.some(a => a.kind === 'delRow' && a.r === ri);
        return `<tr class="${gone ? 'gone' : ''}"><td class="n">${ri + 1}</td>${cols.map(c => {
          const cl = list.filter(a => same(a, k, ri, c.k));
          const rsk = riskOf(f, c.k);
          if (colRo(this, c) || (rsk && rsk.part === 'level'))
            return `<td><div class="fk-amd-val">${esc(row[c.k] == null ? '' : row[c.k])}</div></td>`;
          if ((c.type || 'text') === 'text' || c.type === 'textarea') {
            if (!rsk) return `<td><div class="fk-amd-src" data-ak="${esc(k)}" data-ar="${ri}" data-ac="${esc(c.k)}">${marked(row[c.k], cl)}</div></td>`;
          }
          const vA = cl.find(a => a.kind === 'value');
          return `<td><div class="fk-amd-val${vA ? ' hit' : ''}"${vA ? ` data-an="${vA.no}"` : ''}>${esc(this.amendShow(f, c, row[c.k]))}</div>
            ${vA || gone ? '' : `<button type="button" class="fk-amd-pen" data-aval="${esc(k)}" data-ar="${ri}" data-ac="${esc(c.k)}" title="${en ? 'Change this value' : 'แก้ค่านี้'}">✎</button>`}</td>`;
        }).join('')}<td class="n"><button type="button" class="fb sm" data-adel="${esc(k)}" data-ar="${ri}">${gone
          ? (en ? 'Keep' : 'คงแถวนี้') : (en ? 'Delete row' : 'ลบแถว')}</button></td></tr>`;
      }).join('');
      return `<div class="fk-f fk-amdf" data-fk="${esc(k)}">${lab}
        <div class="fk-tw"><table class="fk-tbl fk-amd-tbl"><thead><tr><th class="n">#</th>${head}<th></th></tr></thead>
        <tbody>${body || `<tr><td colspan="${cols.length + 2}" class="n">—</td></tr>`}</tbody></table></div>
        ${f.max && rows.length + list.filter(a => a.kind === 'addRow').length >= f.max ? ''
          : `<button type="button" class="fb sm fk-amd-add" data-aadd="${esc(k)}">+ ${en ? 'Add a row' : 'เพิ่มแถวใหม่'}</button>`}
        ${cards}</div>`;
    }
    if (f.type === 'text' || f.type === 'textarea') {
      const v = this.data[k];
      return `<div class="fk-f fk-amdf" data-fk="${esc(k)}">${lab}
        <div class="fk-amd-src${f.type === 'textarea' ? ' ml' : ''}" data-ak="${esc(k)}">${marked(o, list) || '<span class="fk-amd-empty">—</span>'}</div>
        ${cards}${list.length ? `<div class="fk-amd-prev"><b>${en ? 'After amendment' : 'หลังแก้ไข'}</b><span data-aprev="${esc(k)}">${esc(v == null ? '' : v)}</span></div>` : ''}</div>`;
    }
    const vA = list.find(a => a.kind === 'value');
    return `<div class="fk-f fk-amdf" data-fk="${esc(k)}">${lab}
      <div class="fk-amd-valrow"><div class="fk-amd-val${vA ? ' hit' : ''}"${vA ? ` data-an="${vA.no}"` : ''}>${esc(this.amendShow(f, null, o))}</div>
      ${vA ? '' : `<button type="button" class="fk-amd-pen" data-aval="${esc(k)}" title="${en ? 'Change this value' : 'แก้ค่านี้'}">✎ ${en ? 'Change' : 'แก้ค่านี้'}</button>`}</div>
      ${cards}</div>`;
  };

  /* ── การโต้ตอบ ─────────────────────────────────────────────── */
  function renumber(list) { list.forEach((a, i) => { a.no = i + 1; }); }

  function offsetIn(src, node, off) {
    const r = document.createRange();
    r.selectNodeContents(src);
    try { r.setEnd(node, off); } catch (e) { return -1; }
    return r.toString().length;
  }

  let fab = null;
  function getFab(lang) {
    if (!fab) {
      fab = document.createElement('button');
      fab.type = 'button';
      fab.className = 'fk-amd-fab';
      fab.hidden = true;
      fab.addEventListener('mousedown', e => e.preventDefault());   // ไม่ให้การคลิกล้างข้อความที่เลือก
      document.body.appendChild(fab);
    }
    fab.textContent = '✎ ' + TX('แก้ไขข้อความที่เลือก', 'Amend the selected text', lang);
    return fab;
  }

  P.bindAmend = function (el, rerender) {
    const self = this;
    const after = () => { self.amendApply(); self.onChange(self.data); };
    const focusCard = no => setTimeout(() => {
      const c = el.querySelector(`.fk-amd-card[data-an="${no}"]`);
      if (!c) return;
      c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const i = c.querySelector('textarea,select,input');
      if (i) { i.focus(); if (i.select && i.tagName === 'TEXTAREA') i.select(); }
    }, 30);
    const flash = (msg) => {
      const b = getFab(self.lang);
      b.textContent = msg; b.classList.add('warn');
      setTimeout(() => { b.hidden = true; b.classList.remove('warn'); }, 2200);
    };

    /* เลือกข้อความในต้นฉบับ → ปุ่ม ✎ ลอยใต้ข้อความที่เลือก */
    if (!el._amdSel) {
      el._amdSel = true;
      let pending = null;
      const check = () => {
        const b = getFab(self.lang);
        const s = window.getSelection();
        if (!s || s.isCollapsed || !s.rangeCount) { if (!b.classList.contains('warn')) b.hidden = true; pending = null; return; }
        const r = s.getRangeAt(0);
        const host = n => (n && (n.nodeType === 1 ? n : n.parentElement) || {}).closest
          ? (n.nodeType === 1 ? n : n.parentElement).closest('.fk-amd-src') : null;
        const src = host(r.startContainer);
        if (!src || src !== host(r.endContainer) || !el.contains(src)) { b.hidden = true; pending = null; return; }
        const start = offsetIn(src, r.startContainer, r.startOffset), end = offsetIn(src, r.endContainer, r.endOffset);
        if (start < 0 || end <= start) { b.hidden = true; pending = null; return; }
        pending = { src, start, end };
        const rc = r.getBoundingClientRect();
        b.style.left = Math.max(8, Math.min(window.innerWidth - 240, rc.left + window.scrollX)) + 'px';
        b.style.top = (rc.bottom + window.scrollY + 6) + 'px';
        b.hidden = false;
      };
      document.addEventListener('selectionchange', () => { clearTimeout(el._amdT); el._amdT = setTimeout(check, 120); });
      getFab(self.lang).addEventListener('click', () => {
        if (!pending || !el.isConnected) return;
        const { src, start, end } = pending;
        const k = src.dataset.ak, r = src.dataset.ar != null ? Number(src.dataset.ar) : null, c = src.dataset.ac || null;
        const f = self.fields[k];
        const orig = self.amend.orig || {};
        const text = String((f && f.type === 'table' ? ((orig[k] || [])[r] || {})[c] : orig[k]) == null ? ''
          : (f && f.type === 'table' ? ((orig[k] || [])[r] || {})[c] : orig[k]));
        const list = self.amendList();
        const clash = list.find(a => a.kind === 'text' && same(a, k, r, c) && !(end <= a.start || start >= a.end));
        if (clash) { flash(TX('ส่วนนี้ทำเครื่องหมายไว้แล้ว — แก้ไขที่ ', 'Already marked — amendment ', self.lang) + clash.no); return; }
        if (self.fields[k] && self.fields[k].type === 'table' && list.some(a => a.kind === 'delRow' && a.k === k && a.r === r)) {
          flash(TX('แถวนี้ทำเครื่องหมายลบไว้แล้ว', 'This row is marked for deletion', self.lang)); return;
        }
        const before = text.slice(start, end);
        const a = { no: list.length + 1, kind: 'text', k, r, c, start, end, before, after: before };
        list.push(a);
        window.getSelection().removeAllRanges();
        getFab(self.lang).hidden = true;
        pending = null;
        after(); rerender(); focusCard(a.no);
      });
    }

    el.querySelectorAll('[data-aaft]').forEach(i => {
      const upd = () => {
        const a = self.amendList().find(x => x.no == i.dataset.aaft);
        if (!a) return;
        a.after = i.tagName === 'SELECT' && i.querySelector('option[value="true"]') ? (i.value === 'true') : i.value;
        after();
        const pv = el.querySelector(`[data-aprev="${a.k}"]`);
        if (pv) pv.textContent = self.data[a.k] == null ? '' : self.data[a.k];
      };
      i.addEventListener('input', upd);
      i.addEventListener('change', upd);
    });
    el.querySelectorAll('[data-aaddr]').forEach(i => {
      const upd = () => {
        const a = self.amendList().find(x => x.no == i.dataset.aaddr);
        if (!a) return;
        a.row = a.row || {};
        a.row[i.dataset.col] = i.value;
        after();
      };
      i.addEventListener('input', upd);
      i.addEventListener('change', upd);
    });
    el.querySelectorAll('[data-arm]').forEach(b => b.addEventListener('click', () => {
      const list = self.amendList(), ix = list.findIndex(x => x.no == b.dataset.arm);
      if (ix < 0) return;
      list.splice(ix, 1); renumber(list); after(); rerender();
    }));
    el.querySelectorAll('[data-aval]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.aval, r = b.dataset.ar != null ? Number(b.dataset.ar) : null, c = b.dataset.ac || null;
      const orig = self.amend.orig || {};
      const v = r != null ? ((orig[k] || [])[r] || {})[c] : orig[k];
      const list = self.amendList();
      const a = { no: list.length + 1, kind: 'value', k, r, c, before: v == null ? '' : v, after: v == null ? '' : v };
      list.push(a); after(); rerender(); focusCard(a.no);
    }));
    el.querySelectorAll('[data-adel]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.adel, r = Number(b.dataset.ar), list = self.amendList();
      const ix = list.findIndex(a => a.kind === 'delRow' && a.k === k && a.r === r);
      if (ix >= 0) list.splice(ix, 1);
      else {
        // แถวที่ลบ ไม่ต้องเก็บการแก้ในเซลล์ของแถวนั้นไว้
        for (let i = list.length - 1; i >= 0; i--) if (list[i].k === k && list[i].r === r) list.splice(i, 1);
        list.push({ no: 0, kind: 'delRow', k, r });
      }
      renumber(list); after(); rerender();
    }));
    el.querySelectorAll('[data-aadd]').forEach(b => b.addEventListener('click', () => {
      const list = self.amendList();
      const a = { no: list.length + 1, kind: 'addRow', k: b.dataset.aadd, r: null, row: {} };
      list.push(a); after(); rerender(); focusCard(a.no);
    }));
    el.querySelectorAll('mark[data-an],.fk-amd-val[data-an]').forEach(m => m.addEventListener('click', () => focusCard(m.dataset.an)));
  };

  /* ข้อความสรุปรายการแก้ไข — ใช้ทั้งในใบที่ส่ง (amendText → PDF) และกล่องสรุปบนหน้าอนุมัติ */
  P.amendTextOf = function () {
    const en = this.lang === 'en';
    return this.amendList().map(a => {
      const f = this.fields[a.k] || {};
      const c = a.c ? (f.cols || []).find(x => x.k === a.c) : null;
      const w = this.amendWhere(a);
      if (a.kind === 'delRow') return `${a.no}. [${w}] ${en ? 'row deleted' : 'ลบแถว'}`;
      if (a.kind === 'addRow') return `${a.no}. [${w}] ${en ? 'added' : 'เพิ่ม'}: ` + colsOf(this, f)
        .map(x => (a.row || {})[x.k] ? (L(x.label, this.lang) || x.k) + ' = ' + this.amendShow(f, x, a.row[x.k]) : '')
        .filter(Boolean).join(' · ');
      const show = v => a.kind === 'value' ? this.amendShow(f, c, v) : (v === '' ? '(—)' : v);
      return `${a.no}. [${w}] ${en ? 'was' : 'เดิม'}: «${show(a.before)}» → ${en ? 'now' : 'ใหม่'}: «${a.after === '' ? (en ? '(deleted)' : '(ลบออก)') : show(a.after)}»`;
    }).join('\n');
  };

  /* กล่องสรุปสำหรับหน้าอนุมัติ / หน้าดูใบ — อ่านจาก data.amendments โดยไม่ต้องมีต้นฉบับ */
  FK.amendSummary = function (def, data, lang, origHref) {
    const fk = new FK(def, { readonly: true, lang, data: Object.assign({}, data) });
    const list = Array.isArray(data.amendments) ? data.amendments : [];
    const en = lang === 'en';
    const items = list.map(a => {
      const f = fk.fields[a.k] || {};
      const c = a.c ? (f.cols || []).find(x => x.k === a.c) : null;
      let body;
      if (a.kind === 'delRow') body = `<del>${en ? 'Row deleted' : 'ลบแถวนี้'}</del>`;
      else if (a.kind === 'addRow') body = `<ins>${esc(colsOf(fk, f).map(x => (a.row || {})[x.k]
        ? (L(x.label, lang) || x.k) + ': ' + fk.amendShow(f, x, a.row[x.k]) : '').filter(Boolean).join(' · '))}</ins>`;
      else {
        const sh = v => a.kind === 'value' ? fk.amendShow(f, c, v) : v;
        body = `<del>${esc(sh(a.before)) || '&nbsp;'}</del> <span class="ar">→</span> <ins>${a.after === '' ? `<i>${en ? '(deleted)' : '(ลบออก)'}</i>` : esc(sh(a.after))}</ins>`;
      }
      return `<li><span class="no">${a.no}</span><div><div class="w">${esc(fk.amendWhere(a))}</div><div class="d">${body}</div></div></li>`;
    }).join('');
    return `<section class="fk-amd-sum">
      <h3>${en ? 'Amendment of' : 'ฉบับแก้ไขของ'} ${origHref ? `<a href="${esc(origHref)}" target="_blank" rel="noopener">${esc(data.amendOf || '')}</a>` : esc(data.amendOf || '')}
        <span>${list.length} ${en ? 'change(s)' : 'รายการ'}</span></h3>
      ${data.amendReason ? `<p class="why"><b>${en ? 'Reason' : 'เหตุผล'}</b> ${esc(data.amendReason)}</p>` : ''}
      <ol>${items}</ol></section>`;
  };
})();
