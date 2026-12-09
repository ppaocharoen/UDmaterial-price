/**
 * UD Total Station — คลังราคาสืบกลาง (Google Apps Script Web App)
 * ข้อมูลราคาสืบเก็บในชีต "library" · ภาพหลักฐานเก็บในโฟลเดอร์ Drive "UD Survey Images" (ส่วนตัว ไม่แชร์ลิงก์)
 * การเข้าถึง (3 แบบ):
 *   1) รหัสทีม (TEAM_KEY, แบบเดิม — ใช้ได้ทุกคำสั่ง; Total Station ยังใช้อยู่) · เดาผิดเกิน 20 ครั้งใน 10 นาที → ปิดรับ 10 นาที
 *   2) ล็อกอิน Google ผ่าน Firebase (ส่ง token): ผู้ใช้ทุกคนที่ล็อกอินอ่านรายการ+หลักฐาน+ภาพได้ ·
 *      แก้ไข/เพิ่มได้เมื่อมีเอกสาร access/{uid} ใน Firestore = {status:'approved', role:'editor'|'admin'} · ลบได้เฉพาะ admin
 *   3) ไม่ล็อกอิน: คำสั่ง list ได้มุมมองสาธารณะ (ราคา/จำนวนราย/วันที่) ไม่มีชื่อร้าน ช่องทางติดต่อ หมายเหตุ ภาพ ผู้บันทึก
 *
 * วิธีติดตั้ง (ครั้งเดียว):
 *  1) script.google.com → New project → วางไฟล์นี้ → Project Settings → ติ๊ก Show "appsscript.json" → วาง appsscript.json (ท้ายไฟล์นี้) → Save
 *  2) เลือกฟังก์ชัน setup → ▷ เรียกใช้ (อนุญาตสิทธิ์) — สร้างชีต "UD คลังราคาสืบ" + โฟลเดอร์ภาพให้เอง
 *  3) Project Settings → Script properties → Add: TEAM_KEY = <รหัสทีม อย่างน้อย 12 ตัว>
 *  4) Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone → Deploy → คัดลอก Web app URL
 *  5) เอา URL ใส่ใน lib/version.js (LIB_URL) หรือในเว็บ (แท็บราคาสืบ → ตั้งค่าคลังกลาง)
 *
 * เว็บเรียกแบบ POST text/plain (ไม่มี preflight, รหัสไม่อยู่ใน URL): list / img / ping / whoami / put / del / alias
 *
 * ติดตั้งเพิ่มสำหรับการล็อกอิน: ใช้ appsscript.json ฉบับใหม่ (เพิ่ม scope script.external_request) แล้ว Deploy → Manage deployments → แก้ไขเวอร์ชันของ deployment เดิม (URL เดิมไม่เปลี่ยน)
 *
 * ย้ายคลังไปบัญชี Google ใหม่ (9 ธ.ค. 2569 · ย้ายทั้งชีตและภาพ ไม่เหลือข้อมูลในบัญชีเดิม):
 *  ก) บัญชีเดิม: วางไฟล์นี้ทับ → Deploy → Manage deployments → แก้ไข → New version (URL เดิม) → Script properties: READONLY = 1 (ปิดรับการแก้ไข)
 *  ข) บัญชีใหม่: ติดตั้งข้อ 1–3 ด้านบน (TEAM_KEY ค่าเดิม) + Script properties: OLD_URL = <Web app URL เดิม>
 *     → เลือกฟังก์ชัน migrate → ▷ เรียกใช้ ซ้ำจนบันทึก (Execution log) ขึ้น "ย้ายเสร็จ" (ครั้งละ ~5 นาที ทำต่อจากจุดเดิมเอง)
 *     → ตรวจจำนวนแถว/ภาพในบันทึก → ข้อ 4 Deploy → เอา URL ใหม่ใส่ lib/version.js (LIB_URL) + LIB_MOVED ใน lib/survey.js ทั้งสองเว็บ
 *  ค) ใช้งานจริงสักระยะ แล้วจึงลบชีต โฟลเดอร์ภาพ และสคริปต์ในบัญชีเดิม
 *
 * appsscript.json (จำกัดสิทธิ์: ชีต + เฉพาะไฟล์ Drive ที่สคริปต์สร้างเอง) — ไฟล์เต็มอยู่ที่ tools/survey_lib.appsscript.json:
 * { "timeZone": "Asia/Bangkok", "exceptionLogging": "STACKDRIVER", "runtimeVersion": "V8",
 *   "oauthScopes": ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive.file"],
 *   "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" } }
 */
const SHEET = 'library', TRASH = 'deleted', FOLDER = 'UD Survey Images';
const SHEET_ID = '';   // ว่างไว้ได้: ใช้ชีตที่ setup() สร้าง (เก็บ id ใน Script properties)
const HEAD = ['key', 'name', 'unit', 'quotes', 'reason', 'updated', 'project', 'by', 'imgs', 'ref', 'aliases', 'cat'];   // ref = รหัสพาณิชย์/รหัสแถวมาตรฐาน · aliases = ชื่ออื่นที่ผูกไว้ · cat = ชนิด mat/eq/sp (ว่าง = วัสดุ)
const TRASH_AT = 11;   // ชีต deleted: เวลาที่ลบอยู่คอลัมน์ที่ 12 เสมอ (ต่อจาก aliases) — คอลัมน์ที่เพิ่มทีหลัง (cat) ต่อท้ายเวลาที่ลบ
const CATS = ['mat', 'eq', 'sp'];
function trashRow_(r) { return r.slice(0, TRASH_AT).concat([new Date().toISOString()], r.slice(TRASH_AT)); }
const IMG_MAX = 2.8e6, IMG_PER_PUT = 10, IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const FAIL_MAX = 20, FAIL_WIN = 600;   // เดาผิดได้ 20 ครั้ง / 10 นาที
const FB_KEY = 'AIzaSyBCu-4j-j0CUzeghcifinApGAjdZoYBgAI', FB_PROJECT = 'ud-cost-hub-88a5a';   // ค่าสาธารณะของโปรเจกต์ Firebase (ความปลอดภัยอยู่ที่การตรวจ token + กฎ Firestore)
/** วัสดุมวลรวมที่ผู้ใช้สร้างเอง (ใช้ร่วมกันทั้งทีม) — ชีต comps · ลบแล้วย้ายไป comps_deleted */
const COMPS = 'comps', COMPS_TRASH = 'comps_deleted', CHEAD = ['id', 'name', 'unit', 'group', 'lines', 'updated', 'by', 'created'];
const CLINES_MAX = 60;
const LOG = 'log', USER_TTL = 120;   // ผลตรวจผู้ใช้เก็บในแคช 2 นาที (อนุมัติ/ถอนสิทธิ์มีผลภายใน 2 นาที)

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() {
  const id = SHEET_ID || props_().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function tab_(name) {
  const ss = ss_(); let sh = ss.getSheetByName(name);
  if (!sh && (name === COMPS || name === COMPS_TRASH)) { sh = ss.insertSheet(name); sh.appendRow(name === COMPS_TRASH ? CHEAD.concat(['deleted_at']) : CHEAD); sh.setFrozenRows(1); sh.getRange('A:I').setNumberFormat('@'); return sh; }
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(name === TRASH ? trashRow_(HEAD).map((h, i) => i === TRASH_AT ? 'deleted_at' : h) : HEAD); sh.setFrozenRows(1); sh.getRange('A:M').setNumberFormat('@'); }
  else if (name === SHEET && sh.getLastColumn() < HEAD.length) { sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]); sh.getRange('A:L').setNumberFormat('@'); }   // เพิ่มคอลัมน์ใหม่ให้ชีตเดิม
  return sh;
}
/** ที่เก็บภาพของสคริปต์นี้: Script property STORE (ว่าง = 'main' = แบบเดิม ค่าภาพเป็นรหัสไฟล์เปล่า ๆ)
 *  ถ้าย้ายไปสคริปต์/บัญชี Drive ใหม่ ตั้ง STORE เป็นชื่ออื่น (เช่น s2) ภาพใหม่จะบันทึกเป็น "s2:รหัสไฟล์" และเว็บจะรู้ว่าต้องถามสคริปต์ไหน */
const store_ = () => props_().getProperty('STORE') || 'main';
function imgRef_(v) { const m = String(v).match(/^([A-Za-z0-9_-]{1,20}):(.+)$/); return m ? { store: m[1], file: m[2] } : { store: 'main', file: String(v) }; }
function folder_() {
  const id = props_().getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* สร้างใหม่ */ } }
  const it = DriveApp.getFoldersByName(FOLDER);   // โฟลเดอร์เดิมที่สคริปต์นี้สร้างไว้
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER); props_().setProperty('FOLDER_ID', f.getId()); return f;
}
/** รันในตัวแก้ไข (▷ เรียกใช้ setup): สร้างชีต/โฟลเดอร์ + ปิดแชร์ภาพเดิม — รันซ้ำได้ */
function setup() {
  let ss = null; try { ss = ss_(); } catch (e) { ss = null; }
  if (!ss) { ss = SpreadsheetApp.create('UD คลังราคาสืบ'); props_().setProperty('SHEET_ID', ss.getId()); }
  tab_(SHEET).getRange('A:I').setNumberFormat('@'); tab_(TRASH);
  const fd = folder_(), it = fd.getFiles(); let n = 0;
  while (it.hasNext()) { const f = it.next(); if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) { f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); n++; } }
  const k = props_().getProperty('TEAM_KEY') || '';
  Logger.log('ชีตคลัง: ' + ss.getUrl() + ' · ปิดแชร์ภาพ ' + n + ' ไฟล์' + (k.length < 12 ? ' · คำเตือน: TEAM_KEY ควรยาวอย่างน้อย 12 ตัว' : ''));
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
/** กันข้อความกลายเป็นสูตรในชีต (= + - @) */
function txt_(v) { const s = String(v == null ? '' : v); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; }
function rows_(sh) {
  const v = (sh || tab_(SHEET)).getDataRange().getValues(); v.shift();
  const un = s => String(s).replace(/^'/, '');
  return v.map((r, i) => ({ row: i + 2, r })).filter(x => x.r[0]).map(({ row, r }) => ({ row, key: un(r[0]), name: un(r[1]), unit: un(r[2]), quotes: JSON.parse(r[3] || '[]'), reason: un(r[4]), updated: un(r[5]), project: un(r[6]), by: un(r[7]), imgs: JSON.parse(r[8] || '{}'), ref: un(r[9] || ''), aliases: JSON.parse(r[10] || '[]'), cat: CATS.indexOf(un(r[11] || '')) >= 0 ? un(r[11]) : '' }));
}
/** รายการที่ลบไปแล้ว [{key, at}] — ให้เว็บล้างสำเนาเก่าในเครื่อง ไม่ส่งขึ้นคลังซ้ำ (ชีต deleted: คอลัมน์ HEAD + เวลาที่ลบ) */
function trashKeys_() {
  const ss = ss_(), sh = ss.getSheetByName(TRASH); if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, TRASH_AT + 1).getValues(), un = s => String(s).replace(/^'/, '');
  return v.filter(r => r[0]).map(r => ({ key: un(r[0]), at: r[TRASH_AT] instanceof Date ? r[TRASH_AT].toISOString() : String(r[TRASH_AT] || '') })).slice(-2000);
}
function same_(a, b) {   // เทียบแบบเวลาคงที่
  a = String(a); b = String(b); let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function auth_(team) {
  const c = CacheService.getScriptCache(), fails = +(c.get('fails') || 0);
  if (fails >= FAIL_MAX) return 'ใส่รหัสผิดหลายครั้ง ปิดรับชั่วคราว 10 นาที';
  const key = props_().getProperty('TEAM_KEY');
  if (key && team && same_(team, key)) return '';
  c.put('fails', String(fails + 1), FAIL_WIN);
  return 'รหัสทีมไม่ถูกต้อง';
}

/* ---------- ล็อกอินผ่าน Firebase ---------- */
function hex_(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function fsStr_(doc, k) { const f = doc && doc.fields && doc.fields[k]; return f && f.stringValue !== undefined ? String(f.stringValue) : ''; }
function fsGet_(path, token) {   // อ่านเอกสาร Firestore ด้วยสิทธิ์ของผู้ใช้เอง (ผ่านกฎความปลอดภัย)
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + FB_PROJECT + '/databases/(default)/documents/' + path,
    { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error('อ่านข้อมูลผู้ใช้ไม่ได้ (' + r.getResponseCode() + ')');
  return JSON.parse(r.getContentText());
}
/** ตรวจ ID token ของ Firebase → {uid, email, name, position, agency, status, role} หรือ null ถ้า token ไม่ถูกต้อง/หมดอายุ */
function user_(token) {
  token = String(token || ''); if (token.length < 100 || token.length > 4000) return null;
  const c = CacheService.getScriptCache(), ck = 'u:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const hit = c.get(ck); if (hit) return JSON.parse(hit);
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_KEY,
    { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  const u = (JSON.parse(r.getContentText()).users || [])[0];
  if (!u || !u.localId || !u.email || !u.emailVerified) return null;
  const acc = fsGet_('access/' + u.localId, token) , pro = fsGet_('profiles/' + u.localId, token);
  const st = fsStr_(acc, 'status'), role = fsStr_(acc, 'role');
  const out = { uid: u.localId, email: u.email, name: fsStr_(pro, 'name') || u.displayName || '', position: fsStr_(pro, 'position'), agency: fsStr_(pro, 'agency'),
    status: st === 'approved' ? 'approved' : 'pending', role: ['admin', 'editor', 'viewer'].indexOf(role) >= 0 ? role : 'viewer' };
  c.put(ck, JSON.stringify(out), USER_TTL);
  return out;
}
const canWrite_ = u => u.status === 'approved' && (u.role === 'editor' || u.role === 'admin');
const canDel_ = u => u.status === 'approved' && u.role === 'admin';
/** ข้อความผู้บันทึกที่เซิร์ฟเวอร์ตั้งเอง (ไม่เชื่อค่าที่เว็บส่งมา) */
const by_ = u => (u.name || u.email) + (u.position ? ' (' + u.position + (u.agency ? ', ' + u.agency : '') + ')' : (u.agency ? ' (' + u.agency + ')' : '')) + ' <' + u.email + '>';
/** มุมมองสาธารณะ (ไม่ล็อกอิน): ราคาและจำนวนราย ไม่มีชื่อร้าน/ช่องทางติดต่อ/หมายเหตุ/ภาพ/ผู้บันทึก */
function pub_(x) {
  return { key: x.key, name: x.name, unit: x.unit, reason: '', updated: x.updated, project: '', by: '', imgs: {}, ref: x.ref, aliases: x.aliases, cat: x.cat,
    quotes: (x.quotes || []).map(q => ({ id: q.id, channel: q.channel, date: q.date, price: q.price, qunit: q.qunit, factor: q.factor, vat: q.vat })) };
}
function log_(act, key, who) {
  try {
    const ss = ss_(); let sh = ss.getSheetByName(LOG);
    if (!sh) { sh = ss.insertSheet(LOG); sh.appendRow(['time', 'action', 'key', 'who']); sh.setFrozenRows(1); }
    sh.appendRow([new Date().toISOString(), act, txt_(key), txt_(who)]);
  } catch (e) { /* บันทึกประวัติไม่สำเร็จไม่ควรทำให้คำสั่งหลักล้ม */ }
}

function doGet() { return out_({ ok: true, app: 'ud-survey-lib', note: 'ใช้ POST (รหัสทีม หรือ token ล็อกอิน)' }); }

function crows_(sh) {
  const v = (sh || tab_(COMPS)).getDataRange().getValues(); v.shift();
  const un = s => String(s).replace(/^'/, '');
  return v.map((r, i) => ({ row: i + 2, r })).filter(x => x.r[0]).map(({ row, r }) => ({ row, id: un(r[0]), name: un(r[1]), unit: un(r[2]), group: un(r[3]) || '12', lines: JSON.parse(r[4] || '[]'), updated: un(r[5]), by: un(r[6]), created: un(r[7]) }));
}
/** ตรวจ/ทำความสะอาดบรรทัดวัสดุของมวลรวม: {name, qty, unit, src: mat|fixed|comp|none, code, price, comp} */
function clines_(a) {
  if (!Array.isArray(a) || !a.length) throw new Error('ต้องมีรายการวัสดุอย่างน้อย 1 บรรทัด');
  if (a.length > CLINES_MAX) throw new Error('รายการวัสดุเกิน ' + CLINES_MAX + ' บรรทัด');
  const num = v => (v === '' || v === null || v === undefined || !isFinite(+v)) ? null : +v;
  return a.map(l => {
    const src = ['mat', 'fixed', 'comp', 'none'].indexOf(l && l.src) >= 0 ? l.src : 'none';
    const o = { name: String(l.name || '').slice(0, 200), qty: num(l.qty), unit: String(l.unit || '').slice(0, 40), src };
    if (!o.name) throw new Error('บรรทัดวัสดุต้องมีชื่อ');
    if (src === 'mat') o.code = String(l.code || '').replace(/[^0-9A-Za-z,\s-]/g, '').slice(0, 80);
    if (src === 'fixed') o.price = num(l.price);
    if (src === 'comp') o.comp = String(l.comp || '').slice(0, 40);
    return o;
  });
}
function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'คำขอไม่ถูกต้อง' }); }
  let ctx = { kind: 'anon' };   // team = รหัสทีม · user = ล็อกอิน · anon = ไม่ล็อกอิน
  if (b.team) { const bad = auth_(b.team); if (bad) return out_({ ok: false, error: bad, auth: true }); ctx = { kind: 'team', who: 'รหัสทีม' }; }
  else if (b.token) {
    let u = null; try { u = user_(b.token); } catch (err) { return out_({ ok: false, error: String(err.message || err) }); }
    if (!u) return out_({ ok: false, error: 'การล็อกอินหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่', auth: true });
    ctx = { kind: 'user', user: u, who: by_(u) };
  }
  const isWrite = ['put', 'del', 'alias', 'cput', 'cdel'].indexOf(b.action) >= 0;
  if (isWrite && props_().getProperty('READONLY') === '1') return out_({ ok: false, error: 'คลังกลางกำลังย้าย/ปิดรับการแก้ไข — ลองใหม่ภายหลัง หรือโหลดหน้าเว็บใหม่เพื่อใช้คลังใหม่' });
  if (b.action === 'export') {   // ส่งข้อมูลดิบทุกชีตให้คลังใหม่ (migrate) — เฉพาะรหัสทีม
    if (ctx.kind !== 'team') return out_({ ok: false, error: 'export ใช้ได้เฉพาะรหัสทีม', auth: true });
    const tabs = {}; ss_().getSheets().forEach(sh => { tabs[sh.getName()] = sh.getDataRange().getValues().map(r => r.map(v => v instanceof Date ? v.toISOString() : v)); });
    return out_({ ok: true, name: ss_().getName(), store: store_(), tabs });
  }
  if (ctx.kind === 'anon' && ['list', 'whoami', 'clist'].indexOf(b.action) < 0) return out_({ ok: false, error: 'ต้องเข้าสู่ระบบก่อน', auth: true });
  if (ctx.kind === 'user' && isWrite) {
    const isDel = b.action === 'del' || b.action === 'cdel';
    if (isDel ? !canDel_(ctx.user) : !canWrite_(ctx.user)) return out_({ ok: false, error: isDel ? 'เฉพาะผู้ดูแลระบบที่ลบรายการได้' : 'บัญชีนี้ยังไม่ได้รับอนุมัติให้แก้ไขคลังกลาง กรุณาติดต่อผู้ดูแลระบบ', auth: true, status: ctx.user.status });
  }
  try {
    if (b.action === 'whoami') return out_({ ok: true, kind: ctx.kind, user: ctx.user ? { email: ctx.user.email, name: ctx.user.name, status: ctx.user.status, role: ctx.user.role } : null });
    if (b.action === 'ping') return out_({ ok: true, name: ss_().getName() });
    if (b.action === 'list') return out_({ ok: true, items: rows_().map(x => { delete x.row; return ctx.kind === 'anon' ? pub_(x) : x; }), view: ctx.kind === 'anon' ? 'public' : 'full', deleted: trashKeys_() });
    if (b.action === 'img') {   // คืนภาพเป็น data URL — เฉพาะไฟล์ในโฟลเดอร์คลัง
      const ref = imgRef_(b.file);
      if (ref.store !== store_()) return out_({ ok: false, error: 'ภาพอยู่ที่เก็บ "' + ref.store + '" ไม่ใช่ที่เก็บนี้' });
      const f = DriveApp.getFileById(ref.file), fid = folder_().getId();
      let inLib = false; const ps = f.getParents(); while (ps.hasNext()) if (ps.next().getId() === fid) inLib = true;
      if (!inLib) return out_({ ok: false, error: 'ไม่ใช่ภาพในคลัง' });
      return out_({ ok: true, data: 'data:' + f.getMimeType() + ';base64,' + Utilities.base64Encode(f.getBlob().getBytes()) });
    }
    if (b.action === 'clist') return out_({ ok: true, comps: crows_().map(x => { delete x.row; return x; }) });
    if (b.action === 'cput' || b.action === 'cdel') {
      const lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        const sh = tab_(COMPS), all = crows_(sh), cur = b.id ? all.find(x => x.id === b.id) : null;
        if (b.action === 'cdel') {
          if (cur) { const r = sh.getRange(cur.row, 1, 1, CHEAD.length).getValues()[0]; tab_(COMPS_TRASH).appendRow(r.concat([new Date().toISOString()])); sh.deleteRow(cur.row); }
          log_('cdel', b.id, ctx.who); return out_({ ok: true });
        }
        const c = b.comp || {};
        if (b.id && !cur) return out_({ ok: false, error: 'ไม่พบวัสดุมวลรวม ' + b.id + ' (อาจถูกลบไปแล้ว)' });
        if (cur && cur.updated && c.base && String(cur.updated) !== String(c.base)) return out_({ ok: false, error: 'มีผู้แก้ไขวัสดุมวลรวมนี้หลังจากที่คุณเปิด กรุณาโหลดใหม่แล้วแก้อีกครั้ง', comp: cur });
        const name = String(c.name || '').trim().slice(0, 300), unit = String(c.unit || '').trim().slice(0, 40);
        if (!name || !unit) return out_({ ok: false, error: 'ต้องมีชื่อและหน่วย' });
        const lines = clines_(c.lines);
        const id = cur ? cur.id : 'U-' + (all.concat(crows_(tab_(COMPS_TRASH))).reduce((m, x) => Math.max(m, +(String(x.id).match(/^U-(\d+)$/) || [0, 0])[1]), 0) + 1);   // ไม่ใช้รหัสของรายการที่ลบไปแล้วซ้ำ (โครงการเดิมอาจอ้างอยู่)
        const now = new Date().toISOString();
        const row = [txt_(id), txt_(name), txt_(unit), '12', JSON.stringify(lines), now, txt_(ctx.who || ''), cur ? txt_(cur.created) : now];
        if (cur) sh.getRange(cur.row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
        log_(cur ? 'cedit' : 'cadd', id, ctx.who);
        return out_({ ok: true, comp: { id, name, unit, group: '12', lines, updated: now, by: ctx.who || '', created: cur ? cur.created : now } });
      } finally { lock.releaseLock(); }
    }
    if (['put', 'del', 'alias'].indexOf(b.action) < 0) return out_({ ok: false, error: 'unknown action' });
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const sh = tab_(SHEET), cur = rows_(sh).find(x => x.key === b.key);
      if (b.action === 'del') {   // ย้ายไปชีต deleted (กู้คืนได้)
        if (cur) { const r = sh.getRange(cur.row, 1, 1, HEAD.length).getValues()[0]; tab_(TRASH).appendRow(trashRow_(r)); sh.deleteRow(cur.row); }
        log_('del', b.key, ctx.who); return out_({ ok: true });
      }
      if (b.action === 'alias') {   // จำชื่ออื่นของรายการ (ไม่เปลี่ยนวันที่สืบ)
        if (!cur) return out_({ ok: false, error: 'ไม่พบรายการในคลัง' });
        const al = String(b.alias || '').slice(0, 300); if (!al) return out_({ ok: false, error: 'alias ว่าง' });
        const list = cur.aliases.indexOf(al) < 0 ? cur.aliases.concat([al]).slice(-50) : cur.aliases;
        sh.getRange(cur.row, 11).setValue(JSON.stringify(list)); log_('alias', b.key, ctx.who); return out_({ ok: true, aliases: list });
      }
      const it = b.item || {}; if (ctx.kind === 'user') it.by = ctx.who;
      if (!b.key || String(b.key).length > 300) return out_({ ok: false, error: 'key ไม่ถูกต้อง' });
      if (cur && cur.updated && it.updated && String(cur.updated) > String(it.updated)) return out_({ ok: false, error: 'คลังมีข้อมูลใหม่กว่า', item: cur });
      const add = Object.keys(b.imgs || {}).filter(id => !(cur && cur.imgs[id]));
      if (add.length > IMG_PER_PUT) return out_({ ok: false, error: 'ภาพเกิน ' + IMG_PER_PUT + ' ภาพต่อครั้ง' });
      const imgs = cur ? cur.imgs : {}, fd = add.length ? folder_() : null;
      for (const id of add) {
        const m = String(b.imgs[id]).match(/^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/);
        if (!m || IMG_TYPES.indexOf(m[1]) < 0) return out_({ ok: false, error: 'รับเฉพาะภาพ JPEG/PNG/WebP' });
        if (m[2].length > IMG_MAX) return out_({ ok: false, error: 'ภาพใหญ่เกิน 2 MB' });
        if (!/^[A-Za-z0-9_-]{1,60}$/.test(id)) return out_({ ok: false, error: 'id ภาพไม่ถูกต้อง' });
        { const fileId = fd.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], id + '.jpg')).getId(); imgs[id] = store_() === 'main' ? fileId : store_() + ':' + fileId; }   // ไม่แชร์ลิงก์ (ส่วนตัว)
      }
      const row = [txt_(b.key), txt_(it.name), txt_(it.unit), JSON.stringify(it.quotes || []), txt_(it.reason), txt_(it.updated || new Date().toISOString()), txt_(it.project), txt_(it.by), JSON.stringify(imgs), txt_(String(it.ref || '').slice(0, 120)), JSON.stringify(Array.from(new Set((cur ? cur.aliases : []).concat(Array.isArray(it.aliases) ? it.aliases.map(a => String(a).slice(0, 300)) : []))).slice(-50)), CATS.indexOf(it.cat) >= 0 ? it.cat : (cur ? cur.cat : '')];   // เว็บรุ่นเดิมไม่ส่ง cat → คงค่าเดิม
      if (cur) sh.getRange(cur.row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
      log_(cur ? 'edit' : 'add', b.key, ctx.who);
      return out_({ ok: true, imgs });
    } finally { lock.releaseLock(); }
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

/* ---------- ย้ายคลังจากบัญชีเดิม (รันในคลังใหม่ · ▷ migrate ซ้ำจนเสร็จ) ----------
 * ขั้น rows: ดึง export จาก OLD_URL → เขียนทุกชีตแบบข้อความดิบ (ชีตใหม่ต้องว่าง)
 * ขั้น imgs: คัดลอกภาพทีละไฟล์ (img ของคลังเดิม) → โฟลเดอร์คลังนี้ · จดคู่รหัสในชีต migmap (ทำต่อได้)
 * ขั้น rewrite: เปลี่ยนรหัสภาพในชีต library/deleted เป็นรหัสไฟล์ใหม่ → "ย้ายเสร็จ" */
const MIG = 'migmap', MIG_SEC = 300;
function oldCall_(body) {
  const url = props_().getProperty('OLD_URL'), team = props_().getProperty('TEAM_KEY');
  if (!url || !team) throw new Error('ตั้ง Script properties OLD_URL และ TEAM_KEY (ค่าเดียวกับคลังเดิม) ก่อน');
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(Object.assign({ team }, body)), muteHttpExceptions: true, followRedirects: true });
  const d = JSON.parse(r.getContentText()); if (!d.ok) throw new Error('คลังเดิม: ' + d.error); return d;
}
function imgCols_(name) { return name === SHEET || name === TRASH ? 8 : -1; }   // คอลัมน์ imgs (index 8) ทั้ง library และ deleted
function migrate() {
  const t0 = Date.now(), P = props_(), ss = ss_(); let st = P.getProperty('MIG_PHASE') || 'rows';
  if (st === 'done') { Logger.log('ย้ายเสร็จไปแล้ว (ลบ Script property MIG_PHASE ถ้าจะย้ายใหม่)'); return; }
  if (st === 'rows') {
    const lib = ss.getSheetByName(SHEET);
    if (lib && lib.getLastRow() > 1) throw new Error('ชีต library ของคลังใหม่มีข้อมูลอยู่แล้ว — หยุดเพื่อกันเขียนทับ');
    const d = oldCall_({ action: 'export' }); let n = 0;
    Object.keys(d.tabs).forEach(name => {
      const v = d.tabs[name]; if (!v.length) return;
      const w = Math.max.apply(null, v.map(r => r.length)), rows = v.map(r => r.concat(Array(w - r.length).fill('')));
      let sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name); else sh.clear();
      const rg = sh.getRange(1, 1, rows.length, w); rg.setNumberFormat('@'); rg.setValues(rows.map(r => r.map(x => x === null ? '' : String(x))));
      sh.setFrozenRows(1); n += rows.length - 1;
      Logger.log('ชีต ' + name + ': ' + (rows.length - 1) + ' แถว');
    });
    const m = ss.getSheetByName(MIG) || ss.insertSheet(MIG); m.clear(); m.appendRow(['old', 'new']); m.getRange('A:B').setNumberFormat('@');
    P.setProperty('MIG_PHASE', 'imgs'); st = 'imgs'; Logger.log('ขั้น rows เสร็จ ' + n + ' แถว (คลังเดิม: ' + d.name + ')');
  }
  const refs = () => {   // รหัสภาพทั้งหมดในชีต library + deleted
    const out = [];
    [SHEET, TRASH].forEach(name => { const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return;
      sh.getRange(2, imgCols_(name) + 1, sh.getLastRow() - 1, 1).getValues().forEach(r => { try { Object.values(JSON.parse(String(r[0]).replace(/^'/, '') || '{}')).forEach(v => out.push(String(v))); } catch (e) { /* */ } }); });
    return Array.from(new Set(out.filter(Boolean)));
  };
  const map_ = () => { const sh = ss.getSheetByName(MIG), o = {}; if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => { o[r[0]] = r[1]; }); return o; };
  if (st === 'imgs') {
    const all = refs(), map = map_(), todo = all.filter(r => !map[r]), fd = folder_(), mg = ss.getSheetByName(MIG); let n = 0, bad = 0;
    for (const r of todo) {
      if (Date.now() - t0 > MIG_SEC * 1000) { Logger.log('ภาพ ' + (all.length - todo.length + n) + '/' + all.length + ' — หมดเวลารอบนี้ ▷ migrate อีกครั้ง'); return; }
      let d; try { d = oldCall_({ action: 'img', file: r }); } catch (e) { mg.appendRow([r, 'ERR: ' + e.message]); bad++; continue; }
      const m = String(d.data).match(/^data:(image\/[a-z]+);base64,(.+)$/); if (!m) { mg.appendRow([r, 'ERR: ข้อมูลภาพไม่ถูกต้อง']); bad++; continue; }
      const id = fd.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], imgRef_(r).file + '.jpg')).getId();
      mg.appendRow([r, store_() === 'main' ? id : store_() + ':' + id]); n++;
    }
    P.setProperty('MIG_PHASE', 'rewrite'); st = 'rewrite'; Logger.log('ขั้น imgs เสร็จ ' + all.length + ' ภาพ' + (bad ? ' · ผิดพลาด ' + bad + ' (ดูชีต migmap คอลัมน์ new ที่ขึ้นต้น ERR)' : ''));
  }
  if (st === 'rewrite') {
    const map = map_(); let n = 0, miss = 0;
    [SHEET, TRASH].forEach(name => { const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return;
      const rg = sh.getRange(2, imgCols_(name) + 1, sh.getLastRow() - 1, 1), v = rg.getValues();
      v.forEach(r => { let o; try { o = JSON.parse(String(r[0]).replace(/^'/, '') || '{}'); } catch (e) { return; }
        Object.keys(o).forEach(k => { const nw = map[o[k]]; if (nw && !/^ERR/.test(nw)) { o[k] = nw; n++; } else miss++; }); r[0] = JSON.stringify(o); });
      rg.setValues(v); });
    P.setProperty('MIG_PHASE', 'done');
    const cnt = name => { const sh = ss.getSheetByName(name); return sh ? Math.max(0, sh.getLastRow() - 1) : 0; };
    Logger.log('ย้ายเสร็จ · library ' + cnt(SHEET) + ' · deleted ' + cnt(TRASH) + ' · comps ' + cnt(COMPS) + ' · comps_deleted ' + cnt(COMPS_TRASH) + ' · log ' + cnt(LOG) + ' แถว · ภาพเปลี่ยนรหัส ' + n + (miss ? ' · ไม่พบคู่ ' + miss + ' (ดู migmap)' : ''));
  }
}
