/*!
 * UD-Cost Hub — pricing-v2.js
 * v2 (21 พ.ย. 2569 · Earth): ห้ามแปลงราคาระหว่างหน่วยนับต่างชนิด (เช่น ราคา/เส้น ใช้กับแถว แผ่น) — แถวนั้น "ยังไม่มีราคา" ให้ผูกเอง
 *   ยอม: มวล ปริมาตร ความยาว พื้นที่ (ฐานเดียวกัน) · หีบห่อที่ชื่อบอกขนาด · "144 แผ่น" → แผ่น · โหล → คำนับใดก็ได้ (÷ 12)
 *   ยกเว้น: แถวหน่วย "จุด" (ไฟฟ้า) รับราคาคำนับใดก็ได้ 1:1 (1 จุด = อุปกรณ์ 1 ชิ้น/ชุด) · v1 คงไว้ไม่แก้
 * โค้ดคิดราคากลางที่ใช้ร่วมกันระหว่าง UD-Cost Hub และ UD-Total-Station
 *
 * มีแต่การคำนวณ ไม่แตะหน้าจอ ใช้ได้ทั้งในเบราว์เซอร์ (window.UDPrice) และ Node (module.exports)
 *
 * ข้อมูลที่ใช้:
 *   ชีต A (SHEET_ID)      totaldata = ราคาวัสดุพาณิชย์ 7 จังหวัด + "ราคาที่ใช้"
 *                         work_STR/ARC/SN/EE/AC = ค่าแรง ว480 (คอลัมน์ G = รหัสแถว)
 *   ชีต B (COMP_SHEET_ID) mat_ref, comp_list, comp_items = วัสดุมวลรวมตามเล่มหลักเกณฑ์ 2569
 *
 * กฎสำคัญ:
 *   - ราคาวัสดุใช้คอลัมน์ "ราคาที่ใช้" ของชีต (จังหวัดที่ตั้งโครงการก่อน ไม่มีจึงใช้จังหวัดข้างเคียง ตามประกาศข้อ 9.3)
 *   - รหัสพาณิชย์หลายรหัส (คั่น , ) ใช้รหัสแรกที่มีราคา
 *   - แปลงหน่วยไม่ได้ = ไม่ใส่ราคา (ไม่เดา)
 *   - ราคาต่อหน่วยวัสดุมวลรวม ปัดทศนิยม 2 ตำแหน่งแบบปัดปกติ (round half up)
 *
 * การเปลี่ยนที่ทำให้ผลเดิมเปลี่ยน ให้ออกเป็นไฟล์เวอร์ชันใหม่ (pricing-v2.js) ห้ามแก้ไฟล์นี้ทับ
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.UDPrice = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = '1.0.0';

  // ============================================================
  // CONFIG
  // ============================================================
  const CONFIG = {
    SHEET_ID: '1eU_2iNI4_Y6Hnuj5_-9BgjBQ9Ga7QAkRJ-CQk1Dve78',
    COMP_SHEET_ID: '1Kw4rcFvpscpIrdnIUUxWW8ZhQvT17uky0sdAqyfYWZg',
    SH_DATA: 'totaldata',
    SH_CAT: 'หมวด',
    PROVS: [
      { name: 'อุดรธานี', c: 5 }, { name: 'หนองคาย', c: 6 }, { name: 'เลย', c: 7 },
      { name: 'สกลนคร', c: 8 }, { name: 'หนองบัวลำภู', c: 9 }, { name: 'กาฬสินธุ์', c: 10 }, { name: 'ขอนแก่น', c: 11 }
    ],
    WAGE_SHEETS: [
      { sheet: 'work_STR', label: 'งานโครงสร้างวิศวกรรม' },
      { sheet: 'work_ARC', label: 'งานสถาปัตยกรรม' },
      { sheet: 'work_SN', label: 'งานระบบสุขาภิบาลและดับเพลิง' },
      { sheet: 'work_EE', label: 'งานระบบไฟฟ้าและสื่อสาร' },
      { sheet: 'work_AC', label: 'งานระบบปรับอากาศและระบายอากาศ' },
    ],
    // ราคาตายตัว: item_code → ราคา (บาท/หน่วย)
    FIXED_PRICES: {
      '8': 0.0164, // น้ำ บาท/ลิตร
      '58': 300,   // ค่ายก บาท/เที่ยว
      '59': 1,     // ค่าวาง หน่วย/เมตร
    },
    COMP_GROUPS: {
      '1': '1. งานคอนกรีตส่วนผสมต่างๆ (ผสมเอง)', '2': '2. งานคอนกรีตตามมาตรฐานกรมโยธาฯ (ผสมเอง)',
      '3': '3. งานคอนกรีตเททับหน้าพื้นสำเร็จรูป', '4': '4. งานคอนกรีตเสาเอ็น คานทับหลัง และเคาน์เตอร์ คสล.',
      '5': '5. งานทำฝ้าเพดาน', '6': '6. งานก่อผนัง',
      '7': '7. งานฉาบปูน, งานทำผิวผนัง และงานบุผนัง', '8': '8. งานทำผนังเบา',
      '9': '9. งานปูพื้น', '10': '10. งานทาสี',
      '11': '11. งานท่อระบายน้ำ', '12': '12. งานอื่นๆ',
    },
    MAX_SUB_DEPTH: 4,
  };

  // ============================================================
  // UTILITY
  // ============================================================
  function cv(c) { return (!c || c.v === null || c.v === undefined) ? '' : String(c.v).trim(); }
  function nv(c) {
    if (!c || c.v === null || c.v === undefined) return null;
    const n = parseFloat(String(c.v).replace(/,/g, ''));
    return isNaN(n) || n <= 0 ? null : n;
  }
  // ปัดทศนิยม 2 ตำแหน่งแบบปัดปกติ (0.005 ขึ้น) กันเศษทศนิยมของเลขฐานสอง เช่น 1.005
  function round2(x) {
    if (x === null || x === undefined || !isFinite(x)) return x;
    const s = x < 0 ? -1 : 1;
    return s * Math.round(+(Math.abs(x) * 100).toFixed(6)) / 100;
  }
  function gvizURL(sheetId, sh) {
    return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?sheet=${encodeURIComponent(sh)}&tqx=out:json`;
  }
  function parseGviz(text) {
    return JSON.parse(text.replace(/^[^{]+/, '').replace(/[^}]+$/, '')).table;
  }
  async function fetchSheet(sheetId, sh, fetchFn) {
    const f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) throw new Error('ไม่มี fetch');
    const r = await f(gvizURL(sheetId, sh));
    return parseGviz(await r.text());
  }

  // ============================================================
  // PARSE — แปลงตาราง gviz เป็นข้อมูล (โครงสร้างเดียวกับที่ UD-Cost Hub ใช้)
  // ============================================================
  const parse = {
    cats(table) {
      const out = [];
      if (table && table.rows) table.rows.forEach(row => {
        const id = cv(row.c[0]), nm = cv(row.c[1]);
        if (id) out.push({ id, name: nm });
      });
      return out;
    },
    materials(table) {
      const out = [];
      if (table && table.rows) table.rows.forEach(row => {
        const catId = cv(row.c[0]);
        if (!catId) return;
        out.push({
          catId, catName: cv(row.c[1]),
          code: cv(row.c[2]), name: cv(row.c[3]), unit: cv(row.c[4]),
          provinces: CONFIG.PROVS.map(p => ({ name: p.name, val: nv(row.c[p.c]) })),
          price: nv(row.c[12]), province: cv(row.c[13]),
          period: cv(row.c[14]), dlDate: cv(row.c[15]),
        });
      });
      return out;
    },
    // ws = {sheet, label}
    wages(table, ws) {
      const out = [];
      if (table && table.rows) table.rows.forEach(row => {
        const h1 = cv(row.c[0]);
        if (!h1) return;
        out.push({
          code: cv(row.c[6]),
          sheet: ws.sheet,
          sheetLabel: ws.label,
          h1, h2: cv(row.c[1]), h3: cv(row.c[2]), h4: cv(row.c[3]),
          unit: cv(row.c[4]),
          rawPrice: cv(row.c[5]),
          price: nv(row.c[5]),
        });
      });
      return out;
    },
    matRef(table) {
      const map = {};
      if (table && table.rows) table.rows.forEach(row => {
        const code = cv(row.c[0]);
        if (!code || code === 'รหัส' || !cv(row.c[1])) return;
        map[String(code).trim()] = {
          name: cv(row.c[1]), unit: cv(row.c[2]), commodityCode: cv(row.c[3]),
          compRef: cv(row.c[4]), // คอลัมน์ E: ดึงราคาจากส่วนผสม เช่น 123 หรือ 12.3
        };
      });
      return map;
    },
    compList(table) {
      const out = [];
      if (table && table.rows) table.rows.forEach(row => {
        const id = cv(row.c[0]);
        if (!id || id === 'comp_id') return;
        out.push({ id: String(id).trim(), group: cv(row.c[1]), sub: cv(row.c[2]), name: cv(row.c[3]), unit: cv(row.c[4]) });
      });
      return out;
    },
    compItems(table) {
      const out = [];
      if (table && table.rows) table.rows.forEach(row => {
        const cid = cv(row.c[0]);
        if (!cid || cid === 'comp_id') return;
        const itemCode = String(cv(row.c[2])).trim();
        const fixedPrice = itemCode && CONFIG.FIXED_PRICES[itemCode] ? CONFIG.FIXED_PRICES[itemCode] : null;
        const commodityCode = cv(row.c[6]).replace(/^="?|"?$/g, '').trim(); // ตัด ="..." ที่ติดมาจาก CSV
        out.push({
          compId: String(cid).trim(),
          seq: cv(row.c[1]),
          itemCode,
          itemName: cv(row.c[3]),
          qty: (() => { const v = cv(row.c[4]).trim(); return v === '' || v === null ? null : parseFloat(v) || 0; })(),
          unit: cv(row.c[5]),
          commodityCode,
          userInput: cv(row.c[7]),
          fixedPrice,
        });
      });
      return out;
    },
  };

  // ============================================================
  // UNIT CONVERSION — แปลงราคาจากหน่วยพาณิชย์ → หน่วยของวัสดุมวลรวม
  // ใช้ทั้งหน่วยและขนาดบรรจุในชื่อสินค้า เช่น "ขนาด 2.1 ลิตร", "บรรจุ 50 กก./ถุง", "ยาว 10 เมตร"
  // ถ้าแปลงไม่ได้จะคืน ok:false ไม่เดาราคา
  // ============================================================
  const UNIT_TABLE = {
    // มวล (ฐาน กก.)
    'กก.': ['mass', 1], 'กก': ['mass', 1], 'กิโลกรัม': ['mass', 1], 'kg': ['mass', 1], 'ตัน': ['mass', 1000], 'กรัม': ['mass', 0.001],
    // ปริมาตร (ฐาน ลิตร)
    'ลิตร': ['vol', 1], 'l': ['vol', 1], 'มล.': ['vol', 0.001], 'ซีซี': ['vol', 0.001],
    'gl.': ['vol', 3.785], 'gl': ['vol', 3.785], 'แกลลอน': ['vol', 3.785], 'แกลอน': ['vol', 3.785],
    'ลบ.ม.': ['vol', 1000], 'ลบ.ซม.': ['vol', 0.001], 'cc': ['vol', 0.001], 'ลบ.ฟ.': ['vol', 28.3168], 'ลบ.ฟุต': ['vol', 28.3168],
    // ความยาว (ฐาน ม.)
    'ม.': ['len', 1], 'ม': ['len', 1], 'เมตร': ['len', 1], 'ซม.': ['len', 0.01], 'มม.': ['len', 0.001], 'ฟุต': ['len', 0.3048],
    // พื้นที่ (ฐาน ตร.ม.)
    'ตร.ม.': ['area', 1], 'ตร.ซม.': ['area', 0.0001], 'ตร.ฟุต': ['area', 0.092903], 'ตร.ฟ.': ['area', 0.092903],
    // นับจำนวน
    'โหล': ['count', 12],
  };
  const ANY_COUNT = new Set(['โหล']);   // คำนับกลาง: แปลงเข้า/ออกจากคำนับใดก็ได้ (v2)
  const POINT = 'จุด';                   // แถว ปร. ไฟฟ้า: รับราคาคำนับใดก็ได้ 1:1 (v2 · Earth 21 พ.ย. 2569)
  const COUNT_UNITS = ['แผ่น', 'ก้อน', 'อัน', 'ตัว', 'ชิ้น', 'ท่อน', 'บาน', 'ชุด', 'ใบ', 'ดวง', 'หลอด', 'เส้น', 'ลูก', 'ดอก', 'หัว', 'ต้น'];
  const UNIT_ALIAS = { 'ม.': 'เมตร', 'ม': 'เมตร', 'เมตร': 'เมตร', 'กก': 'กก.', 'ตรม.': 'ตร.ม.', 'ลบม.': 'ลบ.ม.' };

  function _num(x) { return parseFloat(String(x).replace(/,/g, '')); }
  function normUnit(u) { u = String(u || '').trim(); return UNIT_ALIAS[u] || u; }
  // อ่านขนาดบรรจุจากชื่อสินค้า
  function pkgContents(name) {
    const n = String(name || '').replace(/\s+/g, ' ');
    const out = {};
    let m;
    if ((m = n.match(/([\d.,]+)\s*(?:ลิตร|ลิตร\.)/))) out.vol = _num(m[1]);
    else if ((m = n.match(/([\d.,]+)\s*(?:มล\.|ml|ซีซี)/i))) out.vol = _num(m[1]) * 0.001;
    else if ((m = n.match(/([\d.,]+)\s*แกลลอน/))) out.vol = _num(m[1]) * 3.785;
    if (massRange(n)) { /* น้ำหนักเป็นช่วง เช่น "30 -33 กก." — ไม่ใช้ (v2.1 · Earth 30 พ.ย. 2569) */ }
    else if ((m = n.match(/([\d.,]+)\s*(?:กก\.?|กิโลกรัม)\s*(?:\/|ต่อ)?\s*(?:ถุง|กระป๋อง|ถัง|กล่อง|ลัง|ม้วน|ท่อน|แผ่น)?/))) out.mass = _num(m[1]);
    else if ((m = n.match(/([\d.,]+)\s*กรัม/))) out.mass = _num(m[1]) * 0.001;
    if ((m = n.match(/ยาว\s*([\d.,]+)\s*(?:เมตร|ม\.)/))) out.len = _num(m[1]);
    else if ((m = n.match(/ยาว\s*([\d.,]+)\s*ซม\./))) out.len = _num(m[1]) * 0.01;
    for (const k in out) if (!(out[k] > 0)) delete out[k];
    return out;
  }
  function massRange(name) {
    const m = String(name || '').replace(/\s+/g, ' ').match(/([\d.,]+)\s*[-–]\s*([\d.,]+)\s*(?:กก\.?|กิโลกรัม)/);
    return m ? m[1] + '–' + m[2] + ' กก.' : '';
  }
  // ============================================================
  // น้ำหนักท่อเหล็กตามมาตรฐาน เมื่อชื่อสินค้าไม่ระบุน้ำหนัก (v2.1 · Earth 30 พ.ย. 2569)
  // มอก.107-2566 ภาคผนวก จ. (JIS G 3444 / G 3466) ปัด 3 ตำแหน่งนัยสำคัญ = ค่าตาราง ก.1 ข.1 ค.1 ทุกขนาด
  //   ท่อกลม 0.02466 t (D − t) · ท่อเหลี่ยม 0.0157 t (A + B − 3.287 t)  [มม. → กก./ม.]
  // ขนาดนิ้ว: ท่อกลมใช้ OD ตาม JIS (1" = 34.0) · ท่อเหลี่ยมเทียบด้านตามตาราง ข.1 ที่ห่างไม่เกิน 2 มม. (2" → 50, 3" → 75) ไม่มีใช้ × 25.4 (1½" → 38.1)
  // ท่อเคลือบสังกะสี (ประปา) ไม่คิด — คนละมาตรฐาน
  // ============================================================
  const PIPE_OD = { '1/2': 21.7, '3/4': 27.2, '1': 34.0, '1 1/4': 42.7, '1 1/2': 48.6, '2': 60.5, '2 1/2': 76.3, '3': 89.1, '3 1/2': 101.6, '4': 114.3, '5': 139.8, '6': 165.2, '8': 216.3 };
  const BOX_MM = [40, 50, 60, 75, 80, 90, 100, 125, 150, 175, 200, 250, 300, 350];   // ด้านท่อเหลี่ยมจัตุรัสใน มอก.107 ตาราง ข.1
  function _inch(s) {
    s = String(s || '').trim().replace(/\s+/g, ' ');
    let m;
    if ((m = s.match(/^(\d+) (\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if ((m = s.match(/^\d+(?:\.\d+)?$/))) return +m[0];
    return NaN;
  }
  const _sig3 = x => +(+x).toPrecision(3);
  const _boxMM = inch => { const mm = inch * 25.4, b = BOX_MM.find(x => Math.abs(x - mm) <= 2); return b !== undefined ? b : Math.round(mm * 10) / 10; };
  function steelStdMass(name) {
    const n = String(name || '').replace(/\s+/g, ' ').replace(/[″“”]/g, '"');
    if (!/ท่อเหล็ก/.test(n) || /สังกะสี/.test(n)) return null;
    const tm = n.match(/หนา\s*([\d.]+)\s*มม/), L = pkgContents(n).len;
    if (!tm || !(L > 0)) return null;
    const t = +tm[1];
    if (!(t > 0)) return null;
    let kgm = 0, sec = '';
    const dim = '((?:\\d+ )?\\d+(?:\\/\\d+)?(?:\\.\\d+)?)\\s*';
    if (/ท่อเหล็กกลม/.test(n)) {
      const m = n.match(/(?:ศก\.|เส้นผ่า\S*)\s*((?:\d+ )?\d+(?:\/\d+)?)\s*(?:นิ้ว|")/);
      const D = m && PIPE_OD[m[1].trim()];
      if (!D) return null;
      kgm = _sig3(0.02466 * t * (D - t)); sec = 'ท่อกลม Ø' + D.toFixed(1) + '×' + t + ' มม.';
    } else if (/สี่เหลี่ยม/.test(n)) {
      let A, B, m;
      if ((m = n.match(new RegExp('ขนาด\\s*' + dim + '"\\s*[x×]\\s*' + dim + '"')))) { A = _boxMM(_inch(m[1])); B = _boxMM(_inch(m[2])); }
      else if ((m = n.match(/ขนาด\s*([\d.]+)\s*[x×]\s*([\d.]+)\s*มม/))) { A = +m[1]; B = +m[2]; }
      if (!(A > 0 && B > 0)) return null;
      kgm = _sig3(0.0157 * t * (A + B - 3.287 * t)); sec = 'ท่อเหลี่ยม ' + A + '×' + B + '×' + t + ' มม.';
    } else return null;
    if (!(kgm > 0)) return null;
    return { kg: +(kgm * L).toFixed(4), kgm, len: L, sec };
  }
  function unitOpts(unit, name) {
    const raw = String(unit || '').trim();
    const u = raw.toLowerCase();
    if (UNIT_TABLE[u]) return [{ dim: UNIT_TABLE[u][0], f: UNIT_TABLE[u][1], w: ANY_COUNT.has(raw) ? '*' : undefined }];
    if (raw === POINT) return [{ dim: 'u:' + raw, f: 1 }, { dim: 'count', f: 1, w: '*' }];
    // หน่วยแบบมีจำนวน เช่น "144 แผ่น" (คำนับ = แผ่น)
    const m = raw.match(/^([\d.,]+)\s*(\S+)$/);
    if (m && COUNT_UNITS.includes(m[2])) return [{ dim: 'count', f: _num(m[1]), w: m[2] }, { dim: 'u:' + raw, f: 1 }];
    // หน่วยบรรจุภัณฑ์/ชิ้น → ดูขนาดในชื่อ
    const c = pkgContents(name);
    const opts = [{ dim: 'u:' + raw, f: 1 }];
    if (COUNT_UNITS.includes(raw)) opts.push({ dim: 'count', f: 1, w: raw });
    for (const d in c) opts.push({ dim: d, f: c[d] });
    if (!c.mass) { const st = steelStdMass(name); if (st) opts.push({ dim: 'mass', f: st.kg, std: st }); }
    return opts;
  }
  function fmtQty(v, dim) {
    const u = { mass: 'กก.', vol: 'ลิตร', len: 'ม.', area: 'ตร.ม.', count: 'ชิ้น' }[dim] || '';
    return (+v.toFixed(4)) + ' ' + u;
  }
  // คืน {price, ok, how}
  function convertPrice(price, fromUnit, toUnit, fromName, toName) {
    if (price === null || price === undefined) return { price: null, ok: false, how: '' };
    const f = String(fromUnit || '').trim(), t = String(toUnit || '').trim();
    if (!f || !t || normUnit(f) === normUnit(t)) return { price, ok: true, how: '' };
    const A = unitOpts(f, fromName), B = unitOpts(t, toName);
    // ใช้หน่วยตรงก่อน แล้วค่อยมิติ มวล/ปริมาตร/ความยาว/พื้นที่/จำนวน
    const order = ['u:', 'mass', 'vol', 'len', 'area', 'count'];
    let countKind = false;
    for (const key of order) {
      for (const a of A) for (const b of B) {
        if (a.dim !== b.dim) continue;
        if (key === 'u:' ? !a.dim.startsWith('u:') : a.dim !== key) continue;
        if (key === 'count' && a.w !== b.w && a.w !== '*' && b.w !== '*') { countKind = true; continue; }   // คำนับต่างชนิด: ห้ามแปลง (v2)
        const v = price * b.f / a.f;
        const fa = a.std ? ` (≈${+a.std.kg.toFixed(2)} กก. = ${a.std.kgm} กก./ม. × ${a.std.len} ม. ตามสูตร มอก.107 ${a.std.sec})` : (!UNIT_TABLE[f.toLowerCase()] && !a.dim.startsWith('u:') && a.f !== 1) ? ` (${fmtQty(a.f, a.dim)})` : '';
        const tb = (!UNIT_TABLE[t.toLowerCase()] && !b.dim.startsWith('u:') && b.f !== 1) ? ` (${fmtQty(b.f, b.dim)})` : '';
        return { price: v, ok: true, how: `${f}${fa} → ${t}${tb}` };
      }
    }
    const rg = massRange(fromName);
    return { price: null, ok: false, how: countKind ? `${f} กับ ${t} เป็นหน่วยนับต่างชนิด — ไม่แปลงราคาให้ ผูกราคาเอง` : rg ? `แปลง ${f} → ${t} ไม่ได้ — น้ำหนักในชื่อเป็นช่วง (${rg}) และยังไม่มีตารางมาตรฐานของรายการนี้` : `แปลง ${f} → ${t} ไม่ได้`, countKind };
  }
  // ============================================================
  // ปริมาณของแถวต่อ 1 หน่วยพาณิชย์ (v2.2 · Earth 15 ธ.ค. 2569)
  // แถว ตร.ม. / ม. แต่ราคาพาณิชย์เป็นแผ่น/ก้อน/บาน — อ่านขนาดจากชื่อ แล้วให้ผู้ใช้แก้ได้ (ref.per)
  // ไม่แตะ convertPrice เดิม: ราคาวัสดุมวลรวมและแถวที่แปลงได้อยู่แล้วไม่เปลี่ยน
  // วัสดุที่มีระยะทับซ้อน/แนวปูน (กระเบื้องหลังคา ลอน ครอบ บล็อก อิฐ) ไม่เสนอค่า — พื้นที่ตามชื่อ ≠ พื้นที่ที่ปูได้จริง
  // ============================================================
  const DIM_U = { 'มม': 0.001, 'ซม': 0.01, 'ม': 1, 'เมตร': 1, 'ฟุต': 0.3048, 'นิ้ว': 0.0254, '"': 0.0254 };
  const DIM_RE = '(มม\\.?|ซม\\.?|เมตร|ม\\.|ฟุต|นิ้ว|")';
  const _du = u => { u = String(u || '').replace(/\.$/, ''); return DIM_U[u] || null; };
  const LAPPED_RE = /กระเบื้อง\S*\s*(?:\S+\s*)?(?:หลังคา|ลอน|มุง)|ลอนคู่|ลอนเล็ก|ลอนสเลท|ครอบ|บล็อก|บล๊อก|อิฐ|เมทัลชีท|เมทัลชีต|แผ่นลอน/;
  /** ขนาดแผ่นจากชื่อ: "กว้าง 35 ซม. ยาว 3 เมตร" · "ขนาด 120 x 240 ซม." · "1200 x 2400 x 15 มม." · "4 x 8 ฟุต" · "66 ซม. x 4 ม."
   *  คืน {w, l (ม.), area (ตร.ม.), how} หรือ null */
  function pkgSize(name) {
    const n = String(name || '').replace(/\s+/g, ' ').replace(/[″“”]/g, '"').replace(/×/g, 'x');
    const N = '([\\d.,]+)';
    let m, w, l, how;
    if ((m = n.match(new RegExp('กว้าง\\s*' + N + '\\s*' + DIM_RE + '?\\s*(?:x|และ|,)?\\s*ยาว\\s*' + N + '\\s*' + DIM_RE)))) {
      const fl = _du(m[4]), fw = _du(m[2]) || fl;
      if (fw && fl) { w = _num(m[1]) * fw; l = _num(m[3]) * fl; how = `กว้าง ${_num(m[1])} ${m[2] || m[4]} × ยาว ${_num(m[3])} ${m[4]}`; }
    }
    if (!how && (m = n.match(new RegExp(N + '\\s*' + DIM_RE + '?\\s*x\\s*' + N + '\\s*' + DIM_RE + '?(?:\\s*x\\s*' + N + '\\s*' + DIM_RE + '?)?')))) {
      const tail = m[4] || m[6] || null, fb = _du(m[4]) || _du(m[6]), fa = _du(m[2]) || fb;
      if (fa && fb) { w = _num(m[1]) * fa; l = _num(m[3]) * fb; how = `${_num(m[1])}${m[2] ? ' ' + m[2] : ''} x ${_num(m[3])} ${m[4] || tail}`; }
    }
    if (!how || !(w > 0 && l > 0)) return null;
    const area = w * l;
    if (!(area >= 0.0005 && area <= 60)) return null;
    return { w: +w.toFixed(6), l: +l.toFixed(6), area: +area.toFixed(6), how };
  }
  /** แถวหน่วย toUnit (พื้นที่/ความยาว) ผูกราคาพาณิชย์หน่วย fromUnit (หน่วยนับ/หีบห่อ) → ช่อง "ปริมาณต่อหน่วยพาณิชย์"
   *  คืน null (ไม่เกี่ยว) หรือ {dim:'area'|'len', per (ค่าเสนอ หน่วยแถวต่อ 1 หน่วยพาณิชย์ หรือ 0), how, lapped, warn} */
  function perSuggest(fromUnit, fromName, toUnit) {
    const f = String(fromUnit || '').trim(), t = String(toUnit || '').trim();
    if (!f || !t || normUnit(f) === normUnit(t)) return null;
    const T = UNIT_TABLE[t.toLowerCase()], F = UNIT_TABLE[f.toLowerCase()];
    if (!T || (T[0] !== 'area' && T[0] !== 'len')) return null;
    if (F && F[0] !== 'count') return null;   // ต้นทางเป็นหน่วยวัดอยู่แล้ว (มวล/ปริมาตร/ความยาว/พื้นที่) — ใช้ convertPrice
    const dim = T[0], lapped = dim === 'area' && LAPPED_RE.test(String(fromName || '').replace(/\s+/g, ' '));
    let per = 0, how = '';
    if (dim === 'area') { const z = pkgSize(fromName); if (z) { per = z.area / T[1]; how = z.how; } }
    else { const c = pkgContents(fromName); if (c.len) { per = c.len / T[1]; how = 'ยาว ' + c.len + ' ม.'; } else { const z = pkgSize(fromName); if (z && z.l >= 1 && z.w < 0.5) { per = z.l / T[1]; how = 'ยาว ' + z.l + ' ม.'; } } }
    per = per > 0 ? +per.toFixed(4) : 0;
    const what = dim === 'area' ? 'พื้นที่' : 'ความยาว';
    let warn = '';
    if (lapped) { warn = `${f} → ${t}: วัสดุมีระยะทับซ้อน/แนวปูน — กรอก${what}ที่ปูได้จริงต่อ 1 ${f} เอง`; per = 0; }
    else if (!per) warn = `${f} → ${t}: ชื่อสินค้าไม่บอกขนาด — กรอก${what} (${t}) ต่อ 1 ${f}`;
    return { dim, per, how, lapped, warn, from: f, to: t };
  }
  /** ราคาต่อ toUnit จากราคาต่อ fromUnit และ per = ปริมาณ toUnit ต่อ 1 fromUnit → {price, ok, how} */
  function convertPer(price, fromUnit, toUnit, per, note) {
    if (price === null || price === undefined || !(+per > 0)) return { price: null, ok: false, how: '' };
    return { price: price / +per, ok: true, how: `${fromUnit} (${+(+per).toFixed(4)} ${toUnit}${note ? ' ' + note : ''}) → ${toUnit}` };
  }
  function splitCodes(s) {
    return String(s || '').split(/[,;\s]+/).map(x => x.replace(/^="?|"?$/g, '').trim()).filter(x => x.length > 5);
  }

  // ============================================================
  // SMART SEARCH — multi-word token + weighted scoring
  // ============================================================
  function tokenize(q) {
    return q.trim().toLowerCase().split(/[\s,]+/).map(t => t.trim()).filter(t => t.length >= 2);
  }
  // คืน score > 0 ถ้าตรงทุก token, 0 ถ้าพลาดแม้ token เดียว; fields = [{text, weight}]
  function score(tokens, fields) {
    if (!tokens.length) return 1;
    let total = 0;
    for (const tok of tokens) {
      let best = 0;
      for (const f of fields) {
        if (!f.text) continue;
        const t = f.text.toLowerCase();
        const wordStart = t === tok || t.startsWith(tok) || t.includes(' ' + tok) || t.includes('\t' + tok);
        if (wordStart) { best = Math.max(best, f.weight * 1.5); continue; }
        if (t.includes(tok)) best = Math.max(best, f.weight);
      }
      if (best === 0) return 0;
      total += best;
    }
    return total;
  }
  function filter(items, q, getFields, limit = 40) {
    const tokens = tokenize(q);
    if (!tokens.length) return [];
    const scored = [];
    for (const it of items) {
      const s = score(tokens, getFields(it));
      if (s > 0) scored.push({ it, s });
    }
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, limit).map(x => x.it);
  }

  // ============================================================
  // DB — ฐานข้อมูลราคา
  // กำหนด materials / wages / matRef / compList / compItems ใหม่ได้ตลอด (เช่น หลังโหลดชีตใหม่)
  // ============================================================
  class DB {
    constructor(data = {}) {
      this.cats = data.cats || [];
      this.materials = data.materials || [];
      this.wages = data.wages || [];
      this.matRef = data.matRef || {};
      this.compList = data.compList || [];
      this.compItems = data.compItems || [];
    }
    // ---- วัสดุพาณิชย์ ----
    material(code) {
      return this.materials.find(d => d.code === code) || null;
    }
    get period() { return this.materials.length ? this.materials[0].period : ''; }
    // ---- mat_ref ----
    itemCodes(it) {
      const r = this.matRef[it.itemCode];
      return splitCodes(r && r.commodityCode ? r.commodityCode : it.commodityCode);
    }
    itemFullName(it) {
      const r = this.matRef[it.itemCode];
      return (it.itemName || '') + ' ' + (r ? r.name : '');
    }
    // รหัสพาณิชย์ตัวแรกที่มีราคา → {matItem, codes, missing}
    resolveMat(it) {
      const codes = this.itemCodes(it), missing = [];
      let matItem = null;
      for (const c of codes) {
        const m = this.material(c);
        if (m && m.price !== null) { matItem = m; break; }
        missing.push(c);
      }
      return { matItem, codes, missing };
    }
    // ---- ส่วนผสม ----
    comp(id) { return this.compList.find(c => c.id === String(id)) || null; }
    findComp(ref) {
      const v = String(ref || '').trim();
      if (!v) return null;
      return this.compList.find(c => c.id === v) || this.compList.find(c => c.sub === v) || null;
    }
    resolveCompRef(it) {
      const r = this.matRef[it.itemCode];
      return r ? this.findComp(r.compRef) : null;
    }
    itemsOf(compId) { return this.compItems.filter(d => d.compId === String(compId)); }

    /**
     * ราคาต่อหน่วยของวัสดุมวลรวม
     * opts.subPrices {compId: ราคา}  ราคาส่วนผสมที่ผู้ใช้คิดไว้แล้ว (ใช้ก่อนคำนวณเอง ทั้งตัวเองและส่วนผสมย่อย)
     * opts.qty       {index: ปริมาณ} ปริมาณที่เล่มเว้นว่าง (index = ลำดับแถวในส่วนผสม เริ่ม 0)
     * opts.prices    {index: ราคา}   ราคาที่ผู้ใช้กรอกเอง
     * opts.partial   true = ถ้าบางบรรทัดไม่มีราคา ให้รวมเฉพาะบรรทัดที่มี (complete=false, partial=true, missing=[index])
     * คืน {compId, unit, price (ปัด 2 ตำแหน่ง), raw, complete, source, lines[]}
     *   line.source: 'user' | 'fixed' | 'commerce' | 'commerce-fallback' | 'sub-comp' | null
     */
    compPrice(compId, opts = {}, _depth = 0) {
      const comp = typeof compId === 'object' ? compId : this.comp(compId);
      if (!comp) return null;
      const subPrices = opts.subPrices || {};
      if (subPrices[comp.id] !== undefined && subPrices[comp.id] !== null) {
        const p = subPrices[comp.id];
        return { compId: comp.id, unit: comp.unit, price: p, raw: p, complete: true, source: 'list', lines: [] };
      }
      if (_depth > CONFIG.MAX_SUB_DEPTH) {
        return { compId: comp.id, unit: comp.unit, price: null, raw: null, complete: false, source: 'auto', lines: [] };
      }
      const userQty = (_depth === 0 && opts.qty) || {};
      const userPrice = (_depth === 0 && opts.prices) || {};
      let total = 0, complete = true;
      const lines = this.itemsOf(comp.id).map((it, i) => {
        const line = {
          index: i, seq: it.seq, itemCode: it.itemCode, name: it.itemName, unit: it.unit,
          qty: it.qty, unitPrice: null, amount: null, source: null,
          province: '', commodityCode: '', how: '', warnings: [],
        };
        if (userQty[i] !== undefined && userQty[i] !== null && userQty[i] !== '') line.qty = +userQty[i];
        if (line.qty === null) { line.warnings.push('missing_qty'); complete = false; }

        let p = null;
        if (userPrice[i] !== undefined && userPrice[i] !== null && userPrice[i] !== '') {
          p = +userPrice[i]; line.source = 'user';
        } else if (it.fixedPrice !== null) {
          p = it.fixedPrice; line.source = 'fixed';
        } else {
          const { matItem, codes, missing } = this.resolveMat(it);
          if (matItem) {
            const cx = convertPrice(matItem.price, matItem.unit, it.unit, matItem.name, this.itemFullName(it));
            line.how = cx.how;
            line.commodityCode = matItem.code;
            line.province = matItem.province;
            if (cx.ok) { p = cx.price; line.source = missing.length ? 'commerce-fallback' : 'commerce'; }
            else line.warnings.push('unit_conversion_failed');
          } else {
            if (codes.length) line.warnings.push('no_commerce_price');
            const sc = this.resolveCompRef(it);
            if (sc && sc.id !== comp.id) {
              if (normUnit(sc.unit) === normUnit(it.unit)) {
                const r = this.compPrice(sc, { subPrices }, _depth + 1);
                if (r && r.price !== null) { p = r.price; line.source = 'sub-comp'; line.subComp = sc.sub || sc.id; }
              } else line.warnings.push('sub_comp_unit_mismatch');
            }
          }
        }
        if (p === null) { line.warnings.push('missing_price'); complete = false; }
        line.unitPrice = p;
        if (p !== null && line.qty !== null) { line.amount = line.qty * p; total += line.amount; }
        return line;
      });
      return {
        compId: comp.id, unit: comp.unit,
        price: (complete || opts.partial) ? round2(total) : null, raw: (complete || opts.partial) ? total : null,
        complete, partial: !complete && !!opts.partial,
        missing: lines.filter(l => l.warnings.includes('missing_price') || l.warnings.includes('missing_qty')).map(l => l.index),
        source: 'auto', lines,
      };
    }

    // ---- ค่าแรง ว480 ----
    wage(code) { return this.wages.find(w => w.code === code) || null; }

    // ---- ตรวจรหัสพาณิชย์ใน mat_ref ----
    // คืน {dead:[{key, ref, codes, suggestions}], fallback:[{key, ref, codes, used}]}
    checkCodes(suggestLimit = 3) {
      const dead = [], fallback = [];
      Object.entries(this.matRef).forEach(([key, r]) => {
        const codes = splitCodes(r.commodityCode);
        if (!codes.length) return;
        const okIdx = codes.findIndex(c => { const m = this.material(c); return m && m.price !== null; });
        if (okIdx < 0) dead.push({ key, ref: r, codes, suggestions: this.suggest(r.name, codes, suggestLimit) });
        else if (okIdx > 0) fallback.push({ key, ref: r, codes, used: codes[okIdx] });
      });
      return { dead, fallback };
    }
    // วัสดุพาณิชย์ที่มีราคาและชื่อใกล้เคียง
    suggest(name, excludeCodes = [], limit = 3) {
      const used = new Set(excludeCodes);
      const pool = this.materials.filter(x => x.price !== null && !used.has(x.code));
      const fields = x => [{ text: x.name, weight: 6 }, { text: x.catName, weight: 1 }];
      const q1 = String(name || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
      let sug = filter(pool, q1, fields, limit);
      if (!sug.length) sug = filter(pool, q1.split(' ')[0], fields, limit);
      return sug;
    }
  }

  // ============================================================
  // LOAD — ดึงทุกชีตแล้วคืน DB
  // ============================================================
  async function load(options = {}) {
    const f = options.fetch;
    const A = options.sheetId || CONFIG.SHEET_ID, B = options.compSheetId || CONFIG.COMP_SHEET_ID;
    const [catT, matT, refT, listT, itemT, ...wageT] = await Promise.all([
      fetchSheet(A, CONFIG.SH_CAT, f), fetchSheet(A, CONFIG.SH_DATA, f),
      fetchSheet(B, 'mat_ref', f), fetchSheet(B, 'comp_list', f), fetchSheet(B, 'comp_items', f),
      ...CONFIG.WAGE_SHEETS.map(ws => fetchSheet(A, ws.sheet, f)),
    ]);
    return new DB({
      cats: parse.cats(catT),
      materials: parse.materials(matT),
      matRef: parse.matRef(refT),
      compList: parse.compList(listT),
      compItems: parse.compItems(itemT),
      wages: wageT.flatMap((t, i) => parse.wages(t, CONFIG.WAGE_SHEETS[i])),
    });
  }

  return {
    VERSION, CONFIG, DB, load, parse,
    util: { cv, nv, round2, gvizURL, parseGviz, fetchSheet },
    units: { V: 2, POINT, ANY_COUNT, UNIT_TABLE, COUNT_UNITS, UNIT_ALIAS, normUnit, pkgContents, unitOpts, convertPrice, fmtQty, splitCodes, steelStdMass, massRange, pkgSize, perSuggest, convertPer },
    search: { tokenize, score, filter },
  };
});
