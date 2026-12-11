/* ATS CV formatter: extraction, structuring and export.
 * Runs entirely in the browser. The text of the CV is never rewritten:
 * only reading order, line breaks, bullet markers, separators and styling change. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers

  const PUA = /[-]/gu; // icon fonts (Font Awesome etc.)
  const PICTO = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B00}-\u{2BFF}️‍]/gu;
  const BULLET_RE = /^\s*([•●▪■◆◇○◦‣⁃∙·►▶▸➢➤➔→✓✔☐❖♦\-–—*»]|o(?=\s))\s*/u;
  const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
  const PHONE_RE = /(\+?\d[\d\s().-]{6,}\d)/;
  const URL_RE = /(https?:\/\/|www\.|linkedin\.com|github\.com)/i;

  const SECTION_WORDS = [
    // svenska
    'profil', 'personlig profil', 'sammanfattning', 'om mig', 'presentation', 'kort om mig',
    'erfarenhet', 'arbetslivserfarenhet', 'yrkeserfarenhet', 'arbetserfarenhet', 'anställningar', 'tidigare anställningar', 'karriär',
    'utbildning', 'utbildningar', 'kurser', 'kurser och certifikat', 'vidareutbildning', 'utbildning och kurser',
    'kompetenser', 'kompetens', 'nyckelkompetenser', 'färdigheter', 'kunskaper', 'it-kunskaper', 'tekniska kunskaper', 'datorkunskaper', 'styrkor',
    'språk', 'språkkunskaper', 'certifikat', 'certifieringar', 'körkort', 'referenser', 'projekt', 'uppdrag', 'ideellt arbete', 'ideella uppdrag',
    'förtroendeuppdrag', 'styrelseuppdrag', 'meriter', 'övriga meriter', 'övrigt', 'intressen', 'fritidsintressen', 'fritid',
    'kontakt', 'kontaktuppgifter', 'personuppgifter', 'personlig information', 'publikationer', 'utmärkelser', 'priser', 'verktyg', 'system',
    // english
    'profile', 'summary', 'professional summary', 'about me', 'about', 'objective', 'career objective', 'personal statement',
    'experience', 'work experience', 'professional experience', 'employment', 'employment history', 'work history', 'career history', 'relevant experience',
    'education', 'education and training', 'training', 'courses', 'qualifications',
    'skills', 'key skills', 'technical skills', 'core competencies', 'competencies', 'expertise', 'tools', 'technologies', 'strengths',
    'languages', 'certifications', 'certificates', 'licenses', 'references', 'projects', 'volunteer', 'volunteering', 'volunteer experience',
    'achievements', 'accomplishments', 'awards', 'honors', 'publications', 'interests', 'hobbies', 'contact', 'contact information',
    'personal details', 'personal information', 'additional information', 'other', 'leadership', 'memberships', 'affiliations'
  ];
  const SECTION_SET = new Set(SECTION_WORDS);

  function normKey(s) {
    return s.toLowerCase().replace(/[:：]\s*$/, '').replace(/\s+/g, ' ').replace(/&/g, 'och').trim();
  }

  function words(s) { return s.trim().split(/\s+/).filter(Boolean); }

  function median(arr) {
    if (!arr.length) return 0;
    const a = arr.slice().sort((x, y) => x - y);
    return a[Math.floor(a.length / 2)];
  }

  // ---------------------------------------------------------------- PDF

  async function extractPdf(buf, stats) {
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const pdf = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const out = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      try { await page.getOperatorList(); } catch (e) { /* fonts only used for bold detection */ }
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 });
      const boldCache = {};
      const isBold = (fontName) => {
        if (fontName in boldCache) return boldCache[fontName];
        let b = false;
        try {
          const f = page.commonObjs.get(fontName);
          b = !!(f && (f.bold || f.black || /bold|black|heavy|semibold|demi/i.test(f.name || '')));
        } catch (e) { b = false; }
        const fam = (tc.styles[fontName] || {}).fontFamily || '';
        if (/bold|black|heavy/i.test(fam)) b = true;
        return (boldCache[fontName] = b);
      };
      const items = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const h = Math.abs(it.transform[3]) || it.height || 10;
        items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h, bold: isBold(it.fontName) });
      }
      if (!items.length) continue;
      const cols = splitColumns(items, vp.width);
      if (cols.length > 1) stats.columnsPages++;
      for (const col of cols) {
        const lines = buildLines(col);
        lines.forEach((l) => (l.page = p));
        out.push(...lines);
      }
    }
    return out;
  }

  // Detect a two-column layout (sidebar CVs) and return item groups in reading order.
  function splitColumns(items, pageW) {
    const BIN = 2;
    const n = Math.ceil(pageW / BIN) + 1;
    const cover = new Array(n).fill(0);
    for (const it of items) {
      const a = Math.max(0, Math.floor(it.x / BIN));
      const b = Math.min(n - 1, Math.ceil((it.x + it.w) / BIN));
      for (let i = a; i <= b; i++) cover[i]++;
    }
    const lo = Math.floor((pageW * 0.18) / BIN), hi = Math.ceil((pageW * 0.82) / BIN);
    const limit = Math.max(1, Math.floor(items.length * 0.04)); // a few spanning header items are fine
    let best = null, start = -1;
    for (let i = lo; i <= hi + 1; i++) {
      const free = i <= hi && cover[i] <= limit;
      if (free && start < 0) start = i;
      if (!free && start >= 0) {
        const len = i - start;
        if (!best || len > best.len) best = { start, len };
        start = -1;
      }
    }
    if (!best || best.len * BIN < 8) return [items];
    const gx = (best.start + best.len / 2) * BIN;
    const left = [], right = [], span = [];
    for (const it of items) {
      if (it.x + it.w <= gx) left.push(it);
      else if (it.x >= gx) right.push(it);
      else span.push(it);
    }
    if (left.length < items.length * 0.12 || right.length < items.length * 0.12) return [items];
    // Right-aligned dates in a single-column CV look like a second column, but the
    // right-hand text shares baselines with the left. True columns do not.
    const leftYs = left.map((i) => i.y);
    let shared = 0;
    for (const r of right) if (leftYs.some((y) => Math.abs(y - r.y) < 2)) shared++;
    if (shared / right.length > 0.5) return [items];
    const colTop = Math.max(...left.map((i) => i.y), ...right.map((i) => i.y));
    const above = span.filter((i) => i.y >= colTop - 1);
    const below = span.filter((i) => i.y < colTop - 1);
    return [above, left, right, below].filter((g) => g.length);
  }

  function buildLines(items) {
    const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - it.y) < Math.max(last.h, it.h) * 0.5) {
        last.items.push(it);
        last.h = Math.max(last.h, it.h);
      } else {
        lines.push({ y: it.y, h: it.h, items: [it] });
      }
    }
    const res = [];
    let prev = null;
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      let text = '', end = null, boldChars = 0, chars = 0;
      for (const it of ln.items) {
        if (end !== null) {
          const gap = it.x - end;
          if (gap > ln.h * 2.2) text = text.replace(/\s+$/, '') + '\t';
          else if (gap > ln.h * 0.12 && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
        }
        text += it.str;
        end = it.x + it.w;
        const c = it.str.replace(/\s/g, '').length;
        chars += c;
        if (it.bold) boldChars += c;
      }
      const gapBefore = prev ? (prev.y - ln.y) > Math.max(prev.h, ln.h) * 1.65 : false;
      res.push({
        text: text.replace(/[  ]+/g, ' ').replace(/ ?\t ?/g, '\t').trim(),
        size: ln.h,
        bold: chars > 0 && boldChars / chars > 0.6,
        x: ln.items[0].x,
        gapBefore,
        src: 'pdf'
      });
      prev = ln;
    }
    return res;
  }

  // ---------------------------------------------------------------- DOCX

  async function extractDocx(buf) {
    const result = await window.mammoth.convertToHtml({ arrayBuffer: buf });
    const doc = new DOMParser().parseFromString(result.value, 'text/html');
    const body = [];
    walkHtml(doc.body, body, 0);

    // mammoth ignores headers/footers, where many templates keep name + contact details.
    let headerLines = [], footerLines = [];
    try {
      const parts = await readDocxHeaderFooter(buf);
      headerLines = parts.header;
      footerLines = parts.footer;
    } catch (e) { /* not fatal */ }
    const bodyText = new Set(body.map((l) => l.text));
    const hdr = headerLines.filter((t) => !bodyText.has(t)).map((t) => ({ text: t, src: 'docx' }));
    const ftr = footerLines
      .filter((t) => !bodyText.has(t) && !/^(sida|page)?\s*\d+(\s*(av|of|\/)\s*\d+)?$/i.test(t))
      .map((t, i) => ({ text: t, src: 'docx', gapBefore: i === 0 }));
    return [...hdr, ...body, ...ftr];
  }

  function walkHtml(node, out, depth) {
    for (const el of node.children) {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        pushText(el, out, { heading: true });
      } else if (tag === 'p') {
        const strong = el.querySelectorAll('strong').length > 0 &&
          textOf(el).replace(/\s/g, '') === Array.from(el.querySelectorAll('strong')).map(textOf).join('').replace(/\s/g, '');
        pushText(el, out, { bold: strong });
      } else if (tag === 'ul' || tag === 'ol') {
        for (const li of el.children) {
          if (li.tagName.toLowerCase() !== 'li') continue;
          const clone = li.cloneNode(true);
          clone.querySelectorAll('ul,ol').forEach((n) => n.remove());
          const t = textOf(clone);
          if (t.trim()) out.push({ text: t.trim(), bullet: true, level: depth, src: 'docx', ordered: tag === 'ol' });
          for (const sub of li.querySelectorAll(':scope > ul, :scope > ol')) walkHtml({ children: [sub] }, out, depth + 1);
        }
      } else if (tag === 'table') {
        // Layout tables: read each cell's content in row order.
        for (const row of el.querySelectorAll('tr')) {
          const cells = Array.from(row.children);
          const simple = cells.every((c) => c.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,table').length <= 1);
          if (simple && cells.length > 1) {
            const parts = cells.map((c) => textOf(c).trim()).filter(Boolean);
            const firstCell = cells.find((c) => textOf(c).trim());
            const bold = !!firstCell && !!firstCell.querySelector('strong') &&
              textOf(firstCell).replace(/\s/g, '') === Array.from(firstCell.querySelectorAll('strong')).map(textOf).join('').replace(/\s/g, '');
            if (parts.length) out.push({ text: parts.join('\t'), src: 'docx', bold });
          } else {
            for (const c of cells) walkHtml(c, out, depth);
          }
        }
      } else {
        walkHtml(el, out, depth);
      }
    }
  }

  function textOf(el) {
    let s = '';
    el.childNodes.forEach((n) => {
      if (n.nodeType === 3) s += n.nodeValue;
      else if (n.nodeName === 'BR') s += '\n';
      else s += textOf(n);
    });
    return s;
  }

  function pushText(el, out, flags) {
    const parts = textOf(el).split('\n');
    parts.forEach((t) => {
      if (t.trim()) out.push(Object.assign({ text: t.replace(/[  ]+/g, ' ').trim(), src: 'docx' }, flags));
    });
  }

  // Minimal ZIP reader (central directory + raw deflate via DecompressionStream).
  async function readDocxHeaderFooter(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return { header: [], footer: [] };
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const local = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      entries.push({ name, method, csize, local });
      off += 46 + nlen + elen + clen;
    }
    async function read(e) {
      const lnlen = dv.getUint16(e.local + 26, true), lelen = dv.getUint16(e.local + 28, true);
      const start = e.local + 30 + lnlen + lelen;
      const data = u8.slice(start, start + e.csize);
      if (e.method === 0) return dec.decode(data);
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([data]).stream().pipeThrough(ds);
      return await new Response(stream).text();
    }
    const paras = (xml) => {
      const d = new DOMParser().parseFromString(xml, 'application/xml');
      const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      const res = [];
      for (const p of d.getElementsByTagNameNS(W, 'p')) {
        if (p.getElementsByTagNameNS(W, 'p').length) continue; // nested (text box) handled itself
        let t = '';
        const walk = (n) => {
          for (const c of n.childNodes) {
            if (c.namespaceURI === W && c.localName === 't') t += c.textContent;
            else if (c.namespaceURI === W && c.localName === 'tab') t += '\t';
            else if (c.namespaceURI === W && (c.localName === 'br' || c.localName === 'cr')) t += '\n';
            else if (c.nodeType === 1) walk(c);
          }
        };
        walk(p);
        t.split('\n').forEach((x) => { x = x.replace(/[  ]+/g, ' ').trim(); if (x) res.push(x); });
      }
      return res;
    };
    const header = [], footer = [];
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const isH = /^word\/header\d*\.xml$/.test(e.name), isF = /^word\/footer\d*\.xml$/.test(e.name);
      if (!isH && !isF) continue;
      const lines = paras(await read(e));
      const target = isH ? header : footer;
      for (const l of lines) if (!target.includes(l)) target.push(l);
    }
    return { header, footer };
  }

  // ---------------------------------------------------------------- TXT

  function extractTxt(text) {
    const out = [];
    let blank = false;
    for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
      if (!raw.trim()) { blank = true; continue; }
      out.push({ text: raw.replace(/^﻿/, '').replace(/[  ]+/g, ' ').trim(), gapBefore: blank, src: 'txt' });
      blank = false;
    }
    return out;
  }

  // ---------------------------------------------------------------- structure

  function isSectionHeading(line, bodySize) {
    const t = line.text.trim();
    if (!t || t.length > 48 || t.includes('\t')) return false;
    const w = words(t);
    if (w.length > 6) return false;
    if (EMAIL_RE.test(t) || URL_RE.test(t)) return false;
    const key = normKey(t);
    if (SECTION_SET.has(key)) return true;
    if (line.heading) return true;
    if (/[.,;]$/.test(t)) return false;
    const letters = t.replace(/[^\p{L}]/gu, '');
    const isCaps = letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    if (isCaps && w.length <= 4 && !/\d/.test(t)) return true;
    if (bodySize && line.size && line.size >= bodySize * 1.18 && w.length <= 4 && !/\d/.test(t)) return true;
    return false;
  }

  function looksLikeContact(t) {
    return EMAIL_RE.test(t) || URL_RE.test(t) || PHONE_RE.test(t) || /\b\d{3}\s?\d{2}\b/.test(t) || t.split(/[|•·]/).length > 1;
  }

  /** Turn extracted lines into blocks: name, contact, heading, para, bullet. */
  function structure(lines) {
    const stats = { icons: 0, bullets: 0, merged: 0, separators: 0, tabs: 0 };
    // 1) clean icons, detect bullets
    const clean = [];
    for (const l of lines) {
      let text = l.text;
      let bullet = !!l.bullet;
      const m = !bullet && text.match(BULLET_RE);
      if (m && text.length > m[0].length) {
        // "-" / "o" need a following space to count as bullets
        if (!/^[-*]$/.test(m[1]) || /\s$/.test(m[0])) {
          bullet = true;
          text = text.slice(m[0].length);
        }
      }
      if (bullet) stats.bullets++;
      const before = text;
      text = text.replace(PUA, '').replace(PICTO, '').replace(/^[\s|•·:]+/, '').replace(/[ ]{2,}/g, ' ').trim();
      if (text !== before.trim() && (before.match(PUA) || before.match(PICTO))) stats.icons++;
      if (!text) continue;
      clean.push(Object.assign({}, l, { text, bullet }));
    }
    if (!clean.length) return { blocks: [], stats };

    const sizes = [];
    clean.forEach((l) => { if (l.size) for (let i = 0; i < Math.min(l.text.length, 60); i += 10) sizes.push(l.size); });
    const bodySize = median(sizes);

    // 2) classify
    const blocks = [];
    let i = 0;
    // name: first line, short, no contact details
    const first = clean[0];
    if (words(first.text).length <= 6 && !looksLikeContact(first.text) && !SECTION_SET.has(normKey(first.text))) {
      const name = { type: 'name', text: first.text };
      i = 1;
      // A long name that wrapped in a narrow sidebar: same large font on the next line.
      while (i < clean.length && first.size && bodySize && first.size >= bodySize * 1.3 &&
             Math.abs(clean[i].size - first.size) < 0.6 && !clean[i].gapBefore &&
             words(name.text + ' ' + clean[i].text).length <= 6 && !looksLikeContact(clean[i].text)) {
        name.text += ' ' + clean[i].text;
        i++;
      }
      blocks.push(name);
    }
    // contact block: lines until first section heading that look like contact details / short headline
    let headerDone = false;
    for (; i < clean.length && !headerDone; i++) {
      const l = clean[i];
      if (isSectionHeading(l, bodySize) || l.bullet) { headerDone = true; break; }
      if (looksLikeContact(l.text) || (blocks.length && i <= 3 && words(l.text).length <= 8 && !/[.]$/.test(l.text))) {
        const t = l.text.split('\t').map((s) => s.trim()).filter(Boolean).join(' | ');
        const norm = t.replace(/\s+[•·▪◦|]\s+/g, ' | ');
        if (norm !== l.text) stats.separators++;
        blocks.push({ type: 'contact', text: norm });
      } else { headerDone = true; break; }
    }

    for (; i < clean.length; i++) {
      const l = clean[i];
      const prev = blocks[blocks.length - 1];
      if (isSectionHeading(l, bodySize) && !l.bullet) {
        blocks.push({ type: 'heading', text: l.text });
        continue;
      }
      // Re-join lines that a PDF wrapped mid-sentence.
      if (l.src === 'pdf' && prev && (prev.type === 'para' || prev.type === 'bullet') && !l.bullet && !l.gapBefore &&
          !l.text.includes('\t') && !prev.text.includes('\t') && !!prev.bold === !!l.bold) {
        const cont = (prev.type === 'bullet' && prev.x != null && l.x > prev.x + 3) ||
          (/^[\p{Ll}(]/u.test(l.text)) || /[,&/–-]$|\b(och|and|samt|of|the|för|med|i|på|av|to)$/i.test(prev.text);
        if (cont && !/[.!?:]$/.test(prev.text) || (prev.type === 'bullet' && prev.x != null && l.x > prev.x + 3)) {
          prev.text = /\p{L}-$/u.test(prev.text) ? prev.text + l.text : prev.text + ' ' + l.text;
          stats.merged++;
          continue;
        }
      }
      if (l.text.includes('\t')) stats.tabs++;
      const block = {
        type: l.bullet ? 'bullet' : 'para',
        text: l.text,
        bold: !!l.bold && !l.bullet,
        gap: !!l.gapBefore && prev && prev.type !== 'heading',
        level: l.level || 0,
        x: l.x
      };
      blocks.push(block);
    }
    blocks.forEach((b) => delete b.x);
    return { blocks, stats };
  }

  // ---------------------------------------------------------------- verification

  function tokens(s) {
    return (s.replace(PUA, '').replace(PICTO, '').match(/[\p{L}\p{N}]+/gu) || []).map((t) => t.toLowerCase());
  }
  function countMap(arr) { const m = new Map(); arr.forEach((t) => m.set(t, (m.get(t) || 0) + 1)); return m; }

  /** Compare the words of the original extraction with the output. */
  function verify(lines, blocks) {
    const a = countMap(lines.flatMap((l) => tokens(l.text)));
    const b = countMap(blocks.flatMap((x) => tokens(x.text)));
    let missing = 0, extra = 0, total = 0;
    a.forEach((n, k) => { total += n; const d = n - (b.get(k) || 0); if (d > 0) missing += d; });
    b.forEach((n, k) => { const d = n - (a.get(k) || 0); if (d > 0) extra += d; });
    // hyphen joins ("Projekt-" + "ledare") count as one change each, not lost content
    return { total, missing, extra };
  }

  // ---------------------------------------------------------------- tab lines

  /** Split a line with tab separators into {left, right} (right-aligned) or a joined string. */
  function tabParts(text) {
    const parts = text.split('\t').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 2 && parts[1].length <= 40) return { left: parts[0], right: parts[1] };
    return { joined: parts.join(' | ') };
  }

  // ---------------------------------------------------------------- export: DOCX

  async function toDocx(blocks, title) {
    const D = window.docx;
    const A4W = 11906, MARGIN = 1134; // 2 cm
    const RIGHT = A4W - 2 * MARGIN;
    const children = [];
    const runs = (text, opts) => [new D.TextRun(Object.assign({ text }, opts || {}))];

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.type === 'name') {
        children.push(new D.Paragraph({ children: runs(b.text, { bold: true, size: 36 }), spacing: { after: 60 } }));
      } else if (b.type === 'contact') {
        children.push(new D.Paragraph({ children: runs(b.text, { size: 21 }), spacing: { after: 0 } }));
      } else if (b.type === 'heading') {
        children.push(new D.Paragraph({
          heading: D.HeadingLevel.HEADING_1,
          children: runs(b.text),
          keepNext: true,
          border: { bottom: { color: '000000', style: D.BorderStyle.SINGLE, size: 6, space: 1 } },
          spacing: { before: 280, after: 100 }
        }));
      } else if (b.type === 'bullet') {
        const tp = b.text.includes('\t') ? tabParts(b.text) : { joined: b.text };
        children.push(new D.Paragraph({
          children: runs(tp.joined != null ? tp.joined : tp.left + ' | ' + tp.right),
          numbering: { reference: 'cv-bullets', level: Math.min(b.level || 0, 2) },
          spacing: { after: 40 }
        }));
      } else {
        const opts = { bold: b.bold };
        const spacing = { before: b.gap ? 140 : 0, after: 40 };
        if (b.text.includes('\t')) {
          const tp = tabParts(b.text);
          if (tp.right != null) {
            children.push(new D.Paragraph({
              children: [new D.TextRun(Object.assign({ text: tp.left }, opts)), new D.TextRun({ text: '\t' + tp.right })],
              tabStops: [{ type: D.TabStopType.RIGHT, position: RIGHT }],
              keepNext: b.bold, spacing
            }));
            continue;
          }
          children.push(new D.Paragraph({ children: runs(tp.joined, opts), spacing, keepNext: b.bold }));
          continue;
        }
        children.push(new D.Paragraph({ children: runs(b.text, opts), spacing, keepNext: b.bold }));
      }
    }

    const doc = new D.Document({
      creator: '',
      title: title || 'CV',
      styles: {
        default: { document: { run: { font: 'Calibri', size: 22, color: '000000' }, paragraph: { spacing: { line: 264 } } } },
        paragraphStyles: [{
          id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { font: 'Calibri', size: 25, bold: true, color: '000000' },
          paragraph: { spacing: { before: 280, after: 100 }, keepNext: true }
        }]
      },
      numbering: {
        config: [{
          reference: 'cv-bullets',
          levels: [0, 1, 2].map((lvl) => ({
            level: lvl, format: D.LevelFormat.BULLET, text: lvl === 1 ? '◦' : '•', alignment: D.AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 360 + lvl * 360, hanging: 260 } } }
          }))
        }]
      },
      sections: [{
        properties: { page: { size: { width: A4W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
        children
      }]
    });
    return D.Packer.toBlob(doc);
  }

  // ---------------------------------------------------------------- export: PDF

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Kunde inte läsa in ' + src));
      document.head.appendChild(s);
    });
  }

  async function toPdf(blocks, title) {
    if (!window.CV_FONTS || !window.CV_FONTS.regular) await loadScript('vendor/font-regular.js');
    if (!window.CV_FONTS.bold) await loadScript('vendor/font-bold.js');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
    pdf.addFileToVFS('Carlito-Regular.ttf', window.CV_FONTS.regular);
    pdf.addFont('Carlito-Regular.ttf', 'Carlito', 'normal');
    pdf.addFileToVFS('Carlito-Bold.ttf', window.CV_FONTS.bold);
    pdf.addFont('Carlito-Bold.ttf', 'Carlito', 'bold');
    pdf.setProperties({ title: title || 'CV', subject: 'CV' });

    const PW = pdf.internal.pageSize.getWidth(), PH = pdf.internal.pageSize.getHeight();
    const M = 56.7; // 2 cm
    const W = PW - 2 * M;
    let y = M;
    const lh = (size) => size * 1.28;
    const ensure = (h) => { if (y + h > PH - M) { pdf.addPage(); y = M; } };
    const write = (text, size, style, x, width) => {
      pdf.setFont('Carlito', style); pdf.setFontSize(size);
      const lines = pdf.splitTextToSize(text, width);
      for (const ln of lines) { ensure(lh(size)); pdf.text(ln, x, y + size * 0.9); y += lh(size); }
    };

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.type === 'name') { write(b.text, 18, 'bold', M, W); y += 3; }
      else if (b.type === 'contact') write(b.text, 10.5, 'normal', M, W);
      else if (b.type === 'heading') {
        y += 14;
        ensure(lh(12.5) + 4 + lh(11) * 2); // keep heading with following text
        write(b.text, 12.5, 'bold', M, W);
        pdf.setLineWidth(0.6); pdf.line(M, y + 1, M + W, y + 1);
        y += 6;
      } else if (b.type === 'bullet') {
        const ind = 14 + (b.level || 0) * 14;
        const tp = b.text.includes('\t') ? tabParts(b.text) : { joined: b.text };
        const text = tp.joined != null ? tp.joined : tp.left + ' | ' + tp.right;
        pdf.setFont('Carlito', 'normal'); pdf.setFontSize(11);
        const lines = pdf.splitTextToSize(text, W - ind);
        lines.forEach((ln, k) => {
          ensure(lh(11));
          if (k === 0) pdf.text(b.level === 1 ? '◦' : '•', M + ind - 10, y + 11 * 0.9);
          pdf.text(ln, M + ind, y + 11 * 0.9);
          y += lh(11);
        });
        y += 1.5;
      } else {
        if (b.gap) y += 6;
        const style = b.bold ? 'bold' : 'normal';
        if (b.bold) ensure(lh(11) * 3);
        if (b.text.includes('\t')) {
          const tp = tabParts(b.text);
          if (tp.right != null) {
            pdf.setFontSize(11);
            pdf.setFont('Carlito', 'normal');
            const rw = pdf.getTextWidth(tp.right);
            pdf.setFont('Carlito', style);
            const lines = pdf.splitTextToSize(tp.left, W - rw - 14);
            ensure(lh(11));
            pdf.setFont('Carlito', 'normal');
            pdf.text(tp.right, M + W, y + 11 * 0.9, { align: 'right' });
            pdf.setFont('Carlito', style);
            lines.forEach((ln) => { ensure(lh(11)); pdf.text(ln, M, y + 11 * 0.9); y += lh(11); });
            y += 1.5;
            continue;
          }
          write(tp.joined, 11, style, M, W);
        } else write(b.text, 11, style, M, W);
        y += 1.5;
      }
    }
    return pdf.output('blob');
  }

  // ---------------------------------------------------------------- export: TXT

  function toTxt(blocks) {
    const out = [];
    for (const b of blocks) {
      const text = b.text.includes('\t') ? (() => { const tp = tabParts(b.text); return tp.joined != null ? tp.joined : tp.left + ' | ' + tp.right; })() : b.text;
      if (b.type === 'heading') { if (out.length) out.push(''); out.push(text); }
      else if (b.type === 'bullet') out.push('  '.repeat(b.level || 0) + '- ' + text);
      else if (b.type === 'para' && b.gap) { out.push(''); out.push(text); }
      else out.push(text);
    }
    return out.join('\r\n') + '\r\n';
  }

  // ---------------------------------------------------------------- HTML preview

  function toHtml(blocks) {
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let html = '', inList = false;
    for (const b of blocks) {
      if (b.type !== 'bullet' && inList) { html += '</ul>'; inList = false; }
      const tp = b.text.includes('\t') ? tabParts(b.text) : null;
      const inner = tp ? (tp.joined != null ? esc(tp.joined) : `<span>${esc(tp.left)}</span><span>${esc(tp.right)}</span>`) : esc(b.text);
      const tabCls = tp && tp.right != null ? ' cv-tab' : '';
      if (b.type === 'name') html += `<p class="cv-name">${inner}</p>`;
      else if (b.type === 'contact') html += `<p class="cv-contact">${inner}</p>`;
      else if (b.type === 'heading') html += `<h2 class="cv-heading">${inner}</h2>`;
      else if (b.type === 'bullet') {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li style="margin-left:${(b.level || 0) * 14}pt">${tp && tp.right != null ? esc(tp.left + ' | ' + tp.right) : inner}</li>`;
      } else html += `<p class="cv-para${b.bold ? ' cv-bold' : ''}${b.gap ? ' gap' : ''}${tabCls}">${inner}</p>`;
    }
    if (inList) html += '</ul>';
    return html;
  }

  // ---------------------------------------------------------------- entry

  async function processFile(file) {
    const name = file.name || 'cv';
    const ext = (name.split('.').pop() || '').toLowerCase();
    const extract = { columnsPages: 0 };
    let lines;
    if (ext === 'pdf' || file.type === 'application/pdf') {
      lines = await extractPdf(await file.arrayBuffer(), extract);
    } else if (ext === 'docx') {
      lines = await extractDocx(await file.arrayBuffer());
    } else if (ext === 'txt' || ext === 'md' || file.type.startsWith('text/')) {
      lines = extractTxt(await file.text());
    } else if (ext === 'doc') {
      throw new Error('Gamla .doc-filer stöds inte. Spara om filen som .docx eller PDF i Word och försök igen.');
    } else {
      throw new Error('Filtypen stöds inte. Använd PDF, .docx eller .txt.');
    }
    lines = lines.filter((l) => l.text && l.text.trim());
    if (!lines.length) {
      throw new Error(ext === 'pdf'
        ? 'Ingen text hittades i PDF:en. Den verkar vara en inskannad bild, och då kan inte heller ett ATS läsa den. Exportera CV:t som PDF direkt från Word/Google Docs i stället.'
        : 'Ingen text hittades i filen.');
    }
    const { blocks, stats } = structure(lines);
    const check = verify(lines, blocks);
    const changes = [];
    if (extract.columnsPages) changes.push(`Flerkolumnslayout på ${extract.columnsPages} sida/sidor gjordes om till en kolumn i läsordning.`);
    if (ext === 'docx') changes.push('Tabeller, textrutor och sidhuvud/sidfot lästes ut till vanlig löptext.');
    if (stats.icons) changes.push(`Ikoner/symboler borttagna på ${stats.icons} rad(er).`);
    if (stats.bullets) changes.push(`${stats.bullets} punkter gjordes om till standardpunktlistor.`);
    if (stats.merged) changes.push(`${stats.merged} radbrytningar mitt i meningar togs bort.`);
    if (stats.separators) changes.push('Kontaktuppgifter samlades med enkla avgränsare ( | ).');
    if (stats.tabs) changes.push(`${stats.tabs} rader med datum/ort till höger fick en ren högertabb i stället för tabell/spalter.`);
    changes.push(`${blocks.filter((b) => b.type === 'heading').length} rubriker markerades som riktiga rubriker.`);
    changes.push('Ett typsnitt (Calibri/Carlito), svart text, inga färger, bilder, tabeller eller grafik.');
    const nameBlock = blocks.find((b) => b.type === 'name');
    return { blocks, changes, check, title: nameBlock ? nameBlock.text : name.replace(/\.[^.]+$/, ''), baseName: name.replace(/\.[^.]+$/, '') };
  }

  window.CV = { processFile, structure, toDocx, toPdf, toTxt, toHtml, verify, _extractTxt: extractTxt };
})();
