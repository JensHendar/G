/**
 * Plattifiera – orderlagring i Google Kalkylark.
 *
 * Installera (se backend/README.md):
 *  1. Skapa ett nytt Google Kalkylark. Tillägg → Apps Script. Klistra in den här filen.
 *  2. Projektinställningar → Skriptegenskaper: lägg till
 *       ADMIN_KEY     en lång hemlig nyckel (minst 24 tecken) som du loggar in i admin med
 *       OWNER_EMAIL   adressen som ska få en kopia av varje ny order
 *       SWISH_NUMBER  ert Swish-nummer för handel, bara siffror (1231234567)
 *  3. Distribuera → Ny distribution → Webbapp. Kör som: Jag. Åtkomst: Alla.
 *  4. Kopiera webbappens URL till config.js (apiUrl).
 *
 * Priser räknas alltid om här, så ingen kan ändra beloppet i webbläsaren.
 */

const PACKS = { 29: { name: 'Litet paket', plates: 1, price: 199 }, 58: { name: 'Stort paket', plates: 4, price: 349 } };
// test orders placed before plates were corrected to 29 × 29 pegs; shown in e-mails/admin but not sold
const OLD_PACKS = { 30: { name: 'Litet paket', plates: 1, price: 199 }, 60: { name: 'Stort paket', plates: 4, price: 349 } };
const SHIPPING = 49, FREE_SHIPPING_OVER = 499;
const NO_PLATES_DISCOUNT = 25;
function packInfo(size) { return PACKS[size] || OLD_PACKS[size] || { name: 'Paket', plates: 1, price: 0 }; }   // customer already has plates
const KEYS = 'ABCDEFGHJKLMNPQRSTUVWXYZ234567';
const STATUSES = ['Väntar på betalning', 'Betald', 'Packad', 'Skickad', 'Makulerad'];
const SHEET = 'Ordrar';
const HEAD = ['Ordernummer', 'Skapad', 'Status', 'Namn', 'E-post', 'Telefon', 'Adress', 'Postnummer', 'Ort',
  'Paket', 'Varor', 'Frakt', 'Totalt', 'Mönster (JSON)', 'Fraktnummer', 'Anteckning', 'Uppdaterad', 'Godkända villkor', 'Betald'];
const COL = Object.fromEntries(HEAD.map((h, i) => [h, i + 1]));

function prop(name) { return PropertiesService.getScriptProperties().getProperty(name) || ''; }

function sheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight('bold');
    sh.hideColumns(COL['Mönster (JSON)']);
  }
  // sheets made by an earlier version lack the newer columns: add their headers
  if (sh.getLastColumn() < HEAD.length) sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  return sh;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return json({ ok: true, service: 'plattifiera' }); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Ogiltig förfrågan' }); }
  try {
    if (req.action === 'createOrder') return json(createOrder(req));
    if (req.action === 'adminList') { requireAdmin(req); return json(adminList()); }
    if (req.action === 'adminUpdate') { requireAdmin(req); return json(adminUpdate(req)); }
    return json({ ok: false, error: 'Okänd åtgärd' });
  } catch (err) {
    return json({ ok: false, error: String(err.message || err) });
  }
}

function requireAdmin(req) {
  const key = prop('ADMIN_KEY');
  if (!key || key.length < 24) throw new Error('ADMIN_KEY saknas eller är för kort i skriptegenskaperna');
  if (req.key !== key) { Utilities.sleep(800); throw new Error('Fel admin-nyckel'); }
}

/* ---------------- orders ---------------- */

function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

function createOrder(req) {
  const c = req.customer || {};
  const customer = {
    name: clean(c.name, 100), email: clean(c.email, 120), phone: clean(c.phone, 30),
    address: clean(c.address, 120), zip: clean(c.zip, 10), city: clean(c.city, 60),
  };
  if (!customer.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email) || !customer.address || !customer.zip || !customer.city || !customer.phone)
    throw new Error('Kunduppgifter saknas');
  if (!req.acceptedTerms || !req.acceptedNoWithdrawal) throw new Error('Villkoren måste godkännas');

  const items = (req.items || []).slice(0, 20).map(it => {
    const size = Number(it.size), pack = PACKS[size];
    if (!pack) throw new Error('Okänt paket');
    const grid = String(it.grid || '');
    if (grid.length !== size * size || /[^A-HJ-NP-Z2-7.]/.test(grid)) throw new Error('Ogiltigt mönster');
    const plates = it.plates !== false;
    return { size, name: clean(it.name, 60) || 'Mönster', grid, plates, price: pack.price - (plates ? 0 : NO_PLATES_DISCOUNT) };
  });
  if (!items.length) throw new Error('Varukorgen är tom');

  const sub = items.reduce((s, i) => s + i.price, 0);
  const ship = sub > FREE_SHIPPING_OVER ? 0 : SHIPPING;
  const total = sub + ship;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let orderId;
  try {
    const props = PropertiesService.getScriptProperties();
    const next = Number(props.getProperty('NEXT_ORDER') || 1001);
    props.setProperty('NEXT_ORDER', String(next + 1));
    orderId = 'PL-' + next;
    const now = new Date();
    const packs = items.map(i => packInfo(i.size).name + (i.plates ? '' : ' (utan plattor)')).join(', ');
    sheet().appendRow([orderId, now, STATUSES[0], customer.name, customer.email, customer.phone, customer.address,
      customer.zip, customer.city, packs, sub, ship, total, JSON.stringify(items), '', '', now,
      'Köpvillkor + undantag från ångerrätt godkända ' + Utilities.formatDate(now, 'Europe/Stockholm', 'yyyy-MM-dd HH:mm')]);
  } finally { lock.releaseLock(); }

  sendOrderEmails(orderId, customer, items, sub, ship, total);
  return { ok: true, orderId, total };
}

function rowToOrder(r) {
  const o = {};
  HEAD.forEach((h, i) => o[h] = r[i]);
  let items = [];
  try { items = JSON.parse(o['Mönster (JSON)'] || '[]'); } catch (e) {}
  return {
    orderId: o['Ordernummer'], created: o['Skapad'] instanceof Date ? o['Skapad'].toISOString() : String(o['Skapad']),
    status: o['Status'], name: o['Namn'], email: o['E-post'], phone: String(o['Telefon']), address: o['Adress'],
    zip: String(o['Postnummer']), city: o['Ort'], packs: o['Paket'], subtotal: Number(o['Varor']), shipping: Number(o['Frakt']),
    total: Number(o['Totalt']), items, tracking: String(o['Fraktnummer'] || ''), note: String(o['Anteckning'] || ''),
    updated: o['Uppdaterad'] instanceof Date ? o['Uppdaterad'].toISOString() : String(o['Uppdaterad'] || ''),
    paidAt: o['Betald'] instanceof Date ? o['Betald'].toISOString() : String(o['Betald'] || ''),
  };
}

function adminList() {
  const sh = sheet(), n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, orders: [] };
  const rows = sh.getRange(2, 1, n, HEAD.length).getValues();
  return { ok: true, orders: rows.filter(r => r[0]).map(rowToOrder).reverse() };
}

function adminUpdate(req) {
  const sh = sheet(), n = sh.getLastRow() - 1;
  const ids = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => r[0]) : [];
  const idx = ids.indexOf(req.orderId);
  if (idx < 0) throw new Error('Ordern finns inte');
  const row = idx + 2;
  const before = sh.getRange(row, COL['Status']).getValue();
  if (req.status) {
    if (STATUSES.indexOf(req.status) < 0) throw new Error('Okänd status');
    sh.getRange(row, COL['Status']).setValue(req.status);
    // payment date for the books: set once, the first time the order is marked paid
    if (req.status === 'Betald' && !sh.getRange(row, COL['Betald']).getValue()) sh.getRange(row, COL['Betald']).setValue(new Date());
  }
  if (req.tracking != null) sh.getRange(row, COL['Fraktnummer']).setValue(clean(req.tracking, 60));
  if (req.note != null) sh.getRange(row, COL['Anteckning']).setValue(clean(req.note, 500));
  sh.getRange(row, COL['Uppdaterad']).setValue(new Date());

  const order = rowToOrder(sh.getRange(row, 1, 1, HEAD.length).getValues()[0]);
  if (req.status && req.status !== before) {
    sendStatusEmail(order);
  }
  return { ok: true, order };
}

/* ---------------- e-mail ---------------- */

const SITE = 'https://plattifiera.se';
const C = { bg: '#F2F4F8', card: '#FFFFFF', ink: '#1D2331', muted: '#5C6578', line: '#DCE1EA', accent: '#2B54D6', soft: '#E6ECFD', ok: '#1F7A45', okSoft: '#DDF3E5' };
const BEAD_HEX = ['#F1F1EE','#F0E6BE','#F2C200','#F5EB8C','#EE6A2B','#C8282E','#9E2A33','#F3857B','#EE95B4','#66292F','#B9395E','#6E4C9A','#B07A3E','#2B4EA2','#3D86CF','#44A8D8','#5BB0C6','#1F7A45','#49AE89','#A3DCA6','#2A4535','#5A3A28','#A0663A','#E2BE8F','#E8A899','#7E3326','#B8BCBD','#868B8E','#4B4F55','#1E1F22'];  // same order as the shop's palette (keys A–Z, 2–7)

function kr(n) { return (Math.round(n * 100) / 100).toString().replace('.', ',') + ' kr'; }
function swishFmt(n) { return String(n).replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4'); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function footerText() {
  return 'Hälsningar\nPlattifiera.se\nHendar Ventures AB, org.nr 559503-1773\nEnbärsvägen 28, 448 37 Floda';
}

function sendMail(to, subject, body, htmlBody, inlineImages, attachments) {
  try {
    const msg = { to, subject, body, name: 'Plattifiera' };
    if (htmlBody) msg.htmlBody = htmlBody;
    if (attachments && attachments.length) msg.attachments = attachments;
    if (inlineImages && Object.keys(inlineImages).length) msg.inlineImages = inlineImages;
    MailApp.sendEmail(msg);
  } catch (e) { console.error(e); }
}

/* --- a small PNG of the pattern, drawn as beads, for the e-mail (no canvas in Apps Script) --- */
function hexRgb(h) { return [1, 3, 5].map(o => parseInt(h.slice(o, o + 2), 16)); }
function patternPng(item) {
  const S = item.size, cell = S > 30 ? 6 : 10, W = S * cell;  // 29 → 290 px, 58 → 348 px
  const board = [238, 241, 246], peg = [201, 209, 222];
  const raw = new Uint8Array((W * 3 + 1) * W);
  for (let y = 0; y < W; y++) {
    const row = y * (W * 3 + 1); raw[row] = 0;
    for (let x = 0; x < W; x++) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell), ch = item.grid[gy * S + gx], k = KEYS.indexOf(ch);
      const dx = (x % cell) - (cell - 1) / 2, dy = (y % cell) - (cell - 1) / 2, d = Math.sqrt(dx * dx + dy * dy);
      let col = board;
      if (k < 0) { if (d < cell * .12) col = peg; }
      else if (d <= cell * .48) col = d < cell * .16 ? board : hexRgb(BEAD_HEX[k]);
      raw.set(col, row + 1 + x * 3);
    }
  }
  return encodePng(W, W, raw);
}
function crc32(bytes) {
  let c, crc = 0xFFFFFFFF;
  for (let n = 0; n < bytes.length; n++) { c = (crc ^ bytes[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function adler32(bytes) { let a = 1, b = 0; for (let i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; }
function u32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function deflateRaw(bytes) {
  // Apps Script has gzip but no raw deflate: gzip it and lift the deflate stream out of the gzip wrapper
  const signed = Array.from(bytes, b => b > 127 ? b - 256 : b);
  const gz = Utilities.gzip(Utilities.newBlob(signed)).getBytes().map(b => b & 255);
  let p = 10; const flg = gz[3];
  if (flg & 4) p += 2 + gz[p] + (gz[p + 1] << 8);
  if (flg & 8) { while (gz[p++]) {} }
  if (flg & 16) { while (gz[p++]) {} }
  if (flg & 2) p += 2;
  return gz.slice(p, gz.length - 8);
}
function encodePng(w, h, raw) {
  const chunk = (type, data) => { const t = Array.from(type, c => c.charCodeAt(0)), td = t.concat(data); return u32(data.length).concat(td, u32(crc32(td))); };
  const ihdr = u32(w).concat(u32(h), [8, 2, 0, 0, 0]);
  const z = [0x78, 0x9C].concat(deflateRaw(raw), u32(adler32(raw)));
  const png = [137, 80, 78, 71, 13, 10, 26, 10].concat(chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', []));
  return Utilities.newBlob(png.map(b => b > 127 ? b - 256 : b), 'image/png', 'monster.png');
}

/* --- shared HTML layout; tables and inline styles so it holds up in Gmail, Outlook and Apple Mail --- */
function beadRow() {
  return ['#C8282E', '#EE6A2B', '#F2C200', '#5DBB63', '#3D86CF', '#6E4C9A'].map(c =>
    `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${c};border:3px solid ${c};box-shadow:inset 0 0 0 3px #ffffff;margin-right:3px"></span>`).join('');
}
function layout(preheader, inner) {
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:${C.ink};">
  <tr><td style="padding:4px 4px 18px;">
    <div style="font-family:'Trebuchet MS','Segoe UI',Arial,sans-serif;font-size:28px;font-weight:700;letter-spacing:-.5px;color:${C.ink};">Plattifiera<span style="color:${C.accent};font-size:16px;font-weight:600;">.se</span></div>
    <div style="margin-top:6px;line-height:0;">${beadRow()}</div>
  </td></tr>
  ${inner}
  <tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:${C.muted};">
    Hendar Ventures AB · Org.nr 559503-1773 · Enbärsvägen 28, 448 37 Floda<br>
    <a href="${SITE}/villkor.html" style="color:${C.muted};">Köpvillkor</a> · <a href="${SITE}/integritet.html" style="color:${C.muted};">Integritetspolicy</a> · <a href="mailto:hej@plattifiera.se" style="color:${C.muted};">hej@plattifiera.se</a>
  </td></tr>
</table></td></tr></table></body></html>`;
}
function card(html, bg) { return `<tr><td style="background:${bg || C.card};border-radius:16px;padding:24px;${bg ? '' : `border:1px solid ${C.line};`}">${html}</td></tr><tr><td style="height:12px;line-height:12px;font-size:0;">&nbsp;</td></tr>`; }
function kv(label, value, strong) {
  return `<tr><td style="padding:7px 0;color:${C.muted};font-size:15px;border-bottom:1px solid ${C.line};">${label}</td><td align="right" style="padding:7px 0;font-size:${strong ? 17 : 15}px;font-weight:${strong ? 700 : 600};border-bottom:1px solid ${C.line};">${value}</td></tr>`;
}
function itemsHtml(items, inline) {
  return items.map((it, i) => {
    const cid = 'monster' + i; inline[cid] = patternPng(it);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;"><tr>
      <td width="96" valign="top"><img src="cid:${cid}" width="88" height="88" alt="Ditt mönster" style="display:block;border-radius:10px;border:1px solid ${C.line};"></td>
      <td valign="top" style="padding-left:12px;font-size:15px;line-height:1.45;">
        <div style="font-weight:700;">${esc(packInfo(it.size).name)}</div>
        <div style="color:${C.muted};">${esc(it.name)}<br>${it.size} × ${it.size} pärlor, ${it.plates === false ? 'utan plattor (du har egna)' : packInfo(it.size).plates + ' ' + (packInfo(it.size).plates > 1 ? 'plattor' : 'platta')}</div>
      </td>
      <td valign="top" align="right" style="font-size:15px;font-weight:600;white-space:nowrap;">${kr(it.price != null ? it.price : packInfo(it.size).price)}</td>
    </tr></table>`;
  }).join('');
}

function sendOrderEmails(orderId, c, items, sub, ship, total) {
  const swish = prop('SWISH_NUMBER') || '1230976480', first = esc(String(c.name).split(' ')[0]);
  const inline = {};
  const inner =
    card(`<div style="font-size:24px;font-weight:700;line-height:1.25;">Tack för din beställning, ${first}!</div>
      <p style="margin:10px 0 0;font-size:15px;line-height:1.55;color:${C.muted};">Betala med Swish så packar vi ditt pärlpaket. Du får ett mejl när betalningen har kommit in och när paketet är skickat.</p>
      <div style="margin-top:16px;padding:12px 16px;background:${C.soft};border-radius:12px;font-size:13px;color:${C.muted};text-transform:uppercase;letter-spacing:1px;">Ordernummer
        <div style="font-size:26px;font-weight:700;color:${C.ink};letter-spacing:1px;text-transform:none;margin-top:2px;">${esc(orderId)}</div></div>`) +
    card(`<div style="font-size:18px;font-weight:700;margin-bottom:4px;">Betala med Swish</div>
      <div style="font-size:14px;color:${C.muted};margin-bottom:10px;">Öppna Swish, välj Betala och fyll i:</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${kv('Swish-nummer', esc(swishFmt(swish)), true)}${kv('Belopp', kr(total), true)}${kv('Meddelande', esc(orderId), true)}
      </table>
      <p style="margin:12px 0 0;font-size:14px;line-height:1.5;">Skriv <strong>${esc(orderId)}</strong> som meddelande, annars kan vi inte koppla betalningen till din order. Betala inom 3 dagar, annars makuleras ordern.</p>`, C.soft) +
    card(`<div style="font-size:18px;font-weight:700;margin-bottom:12px;">Din beställning</div>
      ${itemsHtml(items, inline)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${kv('Varor', kr(sub))}${kv('Frakt', ship ? kr(ship) : 'Fri frakt')}${kv('Totalt inkl. moms', kr(total), true)}
      </table>`) +
    card(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td valign="top" style="font-size:15px;line-height:1.5;padding-right:12px;"><div style="font-weight:700;margin-bottom:4px;">Leveransadress</div>${esc(c.name)}<br>${esc(c.address)}<br>${esc(c.zip)} ${esc(c.city)}</td>
      <td valign="top" style="font-size:15px;line-height:1.5;"><div style="font-weight:700;margin-bottom:4px;">Leverans</div>Vi skickar inom 3–7 arbetsdagar efter betalning.</td>
      </tr></table>
      <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${C.muted};">Pärlpaketet tillverkas efter ditt mönster, och därför gäller inte ångerrätten (se köpvillkoren som du godkände). Fel på varan omfattas alltid av reklamationsrätten.</p>`);

  const text = `Hej ${c.name}!\n\nTack för din beställning hos Plattifiera.\n\nOrder: ${orderId}\n` +
    items.map(i => `- ${packInfo(i.size).name} (${i.size} × ${i.size} pärlor${i.plates ? '' : ', utan plattor'}): ${i.name}, ${kr(i.price)}`).join('\n') +
    `\nFrakt: ${ship ? kr(ship) : 'Fri frakt'}\nTotalt: ${kr(total)} inkl. moms\n\nBetala med Swish\nSwish-nummer: ${swishFmt(swish)}\nBelopp: ${kr(total)}\nMeddelande: ${orderId}\n\n` +
    `Skriv ordernumret som meddelande. Betala inom 3 dagar, annars makuleras ordern. Vi skickar inom 3–7 arbetsdagar efter betalning.\n\n` +
    `Leveransadress:\n${c.name}\n${c.address}\n${c.zip} ${c.city}\n\nPärlpaketet tillverkas efter ditt mönster och ångerrätten gäller därför inte. Fel på varan omfattas av reklamationsrätten.\n\n${footerText()}`;
  sendMail(c.email, `Orderbekräftelse ${orderId} – betala med Swish`, text, layout(`Betala ${kr(total)} med Swish, meddelande ${orderId}`, inner), inline);

  const owner = prop('OWNER_EMAIL');
  if (owner) sendMail(owner, `Ny order ${orderId}: ${kr(total)}`,
    `${c.name}, ${c.email}, ${c.phone}\n${c.address}, ${c.zip} ${c.city}\n\n` + items.map(i => `- ${packInfo(i.size).name}${i.plates ? '' : ' (utan plattor)'}: ${i.name}`).join('\n') +
    `\nFrakt: ${kr(ship)}\nTotalt: ${kr(total)}\n\nAdmin: ${SITE}/admin.html`);
}

function sendStatusEmail(order) {
  const first = esc(String(order.name).split(' ')[0]), inline = {};
  let subject, head, text, body;
  if (order.status === 'Betald') {
    subject = `Betalning mottagen – ${order.orderId}`;
    head = `Tack ${first}, betalningen har kommit in!`;
    body = `Nu räknar vi pärlor och packar ditt paket. Vi skickar inom 3–7 arbetsdagar och mejlar dig när det är på väg.`;
  } else if (order.status === 'Skickad') {
    subject = `Ditt pärlpaket är skickat – ${order.orderId}`;
    head = `Ditt pärlpaket är på väg, ${first}!`;
    body = `Paketet är skickat till ${esc(order.address)}, ${esc(order.zip)} ${esc(order.city)}.` +
      (order.tracking ? `<div style="margin-top:14px;padding:12px 16px;background:${C.soft};border-radius:12px;font-size:13px;color:${C.muted};text-transform:uppercase;letter-spacing:1px;">Fraktnummer<div style="font-size:20px;font-weight:700;color:${C.ink};letter-spacing:.5px;text-transform:none;margin-top:2px;">${esc(order.tracking)}</div></div>` : '') +
      `<p style="margin:14px 0 0;">Tips: lägg mönsterarket under plattan, och för stora paket: vik arken längs de streckade linjerna och lägg dem kant i kant. Stryk med strykpapper på medelvärme tills pärlorna smält ihop.</p>`;
  } else return;
  text = `Hej ${order.name}!\n\n${head.replace(/<[^>]+>/g, '')}\n${body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n\nOrder: ${order.orderId}\n\n${footerText()}`;
  const inner = card(`<div style="display:inline-block;padding:4px 12px;border-radius:999px;background:${C.okSoft};color:${C.ok};font-size:13px;font-weight:700;">${esc(order.status)}</div>
      <div style="font-size:24px;font-weight:700;line-height:1.25;margin-top:12px;">${head}</div>
      <div style="margin-top:10px;font-size:15px;line-height:1.55;color:${C.muted};">${body}</div>
      <div style="margin-top:16px;font-size:13px;color:${C.muted};">Order ${esc(order.orderId)}</div>`) +
    card(`<div style="font-size:18px;font-weight:700;margin-bottom:12px;">Din beställning</div>${itemsHtml(order.items, inline)}`);
  let att = [];
  if (order.status === 'Betald') { try { att = [receiptPdf(order)]; } catch (e) { console.error(e); } }
  sendMail(order.email, subject, text + (att.length ? '\n\nKvittot finns som PDF i mejlet.' : ''), layout(subject, inner), inline, att);
}

/* ---------------- receipt (förenklad faktura) ---------------- */
const COMPANY = { name: 'Hendar Ventures AB', orgnr: '559503-1773', vat: 'SE559503177301', address: 'Enbärsvägen 28, 448 37 Floda', email: 'hej@plattifiera.se', web: 'plattifiera.se' };
const VAT_RATE = 0.25;
function money(n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' kr'; }
function vatSplit(total) { const ex = Math.round(total / (1 + VAT_RATE) * 100) / 100; return { ex, vat: Math.round((total - ex) * 100) / 100 }; }
function receiptPdf(order) {
  const paid = order.paidAt ? new Date(order.paidAt) : new Date();
  const date = Utilities.formatDate(paid, 'Europe/Stockholm', 'yyyy-MM-dd');
  const lines = (order.items || []).map(it => ({ text: `${packInfo(it.size).name} ${it.size} × ${it.size}${it.plates === false ? ', utan plattor' : ''}: ${it.name}`, price: it.price != null ? it.price : packInfo(it.size).price }));
  if (order.shipping) lines.push({ text: 'Frakt', price: order.shipping });
  const v = vatSplit(order.total);
  const row = l => `<tr><td style="padding:6px 0;border-bottom:1px solid #DCE1EA;">${esc(l.text)}</td><td style="padding:6px 0;border-bottom:1px solid #DCE1EA;text-align:right;">1</td><td style="padding:6px 0;border-bottom:1px solid #DCE1EA;text-align:right;">${money(l.price)}</td></tr>`;
  const html = `<html><body style="font-family:Arial,sans-serif;color:#1D2331;font-size:12px;">
<table width="100%"><tr><td><div style="font-size:24px;font-weight:bold;">Plattifiera<span style="color:#2B54D6;font-size:14px;">.se</span></div></td>
<td style="text-align:right;"><div style="font-size:20px;font-weight:bold;">Kvitto</div><div>Kvittonummer: ${esc(order.orderId)}</div><div>Datum: ${date}</div></td></tr></table>
<table width="100%" style="margin-top:24px;"><tr>
<td valign="top"><b>Säljare</b><br>${COMPANY.name}<br>Org.nr ${COMPANY.orgnr}<br>Momsreg.nr ${COMPANY.vat}<br>${COMPANY.address}<br>${COMPANY.email}</td>
<td valign="top"><b>Kund</b><br>${esc(order.name)}<br>${esc(order.address)}<br>${esc(order.zip)} ${esc(order.city)}<br>${esc(order.email)}</td></tr></table>
<table width="100%" style="margin-top:24px;border-collapse:collapse;"><tr><th style="text-align:left;border-bottom:2px solid #1D2331;padding:6px 0;">Beskrivning</th><th style="text-align:right;border-bottom:2px solid #1D2331;">Antal</th><th style="text-align:right;border-bottom:2px solid #1D2331;">Pris inkl. moms</th></tr>
${lines.map(row).join('')}</table>
<table width="45%" align="right" style="margin-top:16px;">
<tr><td>Summa exkl. moms</td><td style="text-align:right;">${money(v.ex)}</td></tr>
<tr><td>Moms 25 %</td><td style="text-align:right;">${money(v.vat)}</td></tr>
<tr><td style="font-size:15px;font-weight:bold;padding-top:6px;">Totalt</td><td style="text-align:right;font-size:15px;font-weight:bold;padding-top:6px;">${money(order.total)}</td></tr>
<tr><td>Betalt med</td><td style="text-align:right;">Swish</td></tr></table>
<div style="clear:both;padding-top:40px;color:#5C6578;">Tack för din beställning! Pärlpaketet är tillverkat efter ditt mönster. Reklamation: ${COMPANY.email}. Köpvillkor: ${COMPANY.web}/villkor.html</div>
</body></html>`;
  return Utilities.newBlob(html, 'text/html', 'kvitto.html').getAs('application/pdf').setName(`Kvitto ${order.orderId}.pdf`);
}
