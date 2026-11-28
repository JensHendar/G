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

const PACKS = { 30: { name: 'Litet paket', plates: 1, price: 199 }, 60: { name: 'Stort paket', plates: 4, price: 349 } };
const SHIPPING = 49, FREE_SHIPPING_OVER = 499;
const KEYS = 'ABCDEFGHJKLMNPQRSTUVWXYZ234567';
const STATUSES = ['Väntar på betalning', 'Betald', 'Packad', 'Skickad', 'Makulerad'];
const SHEET = 'Ordrar';
const HEAD = ['Ordernummer', 'Skapad', 'Status', 'Namn', 'E-post', 'Telefon', 'Adress', 'Postnummer', 'Ort',
  'Paket', 'Varor', 'Frakt', 'Totalt', 'Mönster (JSON)', 'Fraktnummer', 'Anteckning', 'Uppdaterad', 'Godkända villkor'];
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
    return { size, name: clean(it.name, 60) || 'Mönster', grid, price: pack.price };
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
    const packs = items.map(i => PACKS[i.size].name).join(', ');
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
  }
  if (req.tracking != null) sh.getRange(row, COL['Fraktnummer']).setValue(clean(req.tracking, 60));
  if (req.note != null) sh.getRange(row, COL['Anteckning']).setValue(clean(req.note, 500));
  sh.getRange(row, COL['Uppdaterad']).setValue(new Date());

  const order = rowToOrder(sh.getRange(row, 1, 1, HEAD.length).getValues()[0]);
  if (req.status && req.status !== before) {
    if (req.status === 'Betald') sendMail(order.email, `Betalning mottagen – ${order.orderId}`,
      `Hej ${order.name}!\n\nVi har tagit emot din betalning för order ${order.orderId}. Nu packar vi ditt pärlpaket.\n\n${footer()}`);
    if (req.status === 'Skickad') sendMail(order.email, `Ditt pärlpaket är skickat – ${order.orderId}`,
      `Hej ${order.name}!\n\nDin order ${order.orderId} är skickad.` + (order.tracking ? `\nFraktnummer: ${order.tracking}` : '') + `\n\n${footer()}`);
  }
  return { ok: true, order };
}

/* ---------------- e-mail ---------------- */

function kr(n) { return (Math.round(n * 100) / 100).toString().replace('.', ',') + ' kr'; }
function swishFmt(n) { return String(n).replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4'); }

function footer() {
  return 'Hälsningar\nPlattifiera.se\nHendar Ventures AB, org.nr 559503-1773\nEnbärsvägen 28, 448 37 Floda';
}

function sendMail(to, subject, body) {
  try { MailApp.sendEmail({ to, subject, body, name: 'Plattifiera' }); } catch (e) { console.error(e); }
}

function sendOrderEmails(orderId, c, items, sub, ship, total) {
  const lines = items.map(i => `- ${PACKS[i.size].name} (${i.size} × ${i.size} pärlor): ${i.name}, ${kr(i.price)}`).join('\n');
  const swish = prop('SWISH_NUMBER') || '1234567890';
  const body =
`Hej ${c.name}!

Tack för din beställning hos Plattifiera.

Order: ${orderId}
${lines}
Frakt: ${ship ? kr(ship) : 'Fri frakt'}
Totalt att betala: ${kr(total)} (inkl. moms)

Betala med Swish
Swish-nummer: ${swishFmt(swish)}
Belopp: ${kr(total)}
Meddelande: ${orderId}

Skriv ordernumret som meddelande. Betala inom 3 dagar, annars makuleras ordern.
Vi skickar paketet när betalningen har kommit in, normalt inom 3–7 arbetsdagar.

Leveransadress:
${c.name}
${c.address}
${c.zip} ${c.city}

Pärlpaketet tillverkas efter ditt mönster och ångerrätten gäller därför inte, enligt köpvillkoren som du godkände vid beställningen. Fel på varan omfattas av reklamationsrätten.

${footer()}`;
  sendMail(c.email, `Orderbekräftelse ${orderId} – betala med Swish`, body);
  const owner = prop('OWNER_EMAIL');
  if (owner) sendMail(owner, `Ny order ${orderId}: ${kr(total)}`, `${c.name}, ${c.email}, ${c.phone}\n${c.address}, ${c.zip} ${c.city}\n\n${lines}\nFrakt: ${kr(ship)}\nTotalt: ${kr(total)}`);
}
