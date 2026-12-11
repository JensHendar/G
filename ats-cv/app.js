(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const drop = $('drop'), input = $('file'), status = $('status'), result = $('result');
  let current = null;

  function showStatus(msg, isError) {
    status.hidden = !msg;
    status.textContent = msg || '';
    status.className = 'status' + (isError ? ' error' : '');
  }

  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function handle(file) {
    if (!file) return;
    result.hidden = true;
    drop.classList.add('busy');
    showStatus('Läser ' + file.name + ' …');
    try {
      current = await window.CV.processFile(file);
      $('out-name').textContent = current.baseName + '-ATS';
      const c = current.check;
      const chk = $('check');
      if (c.missing === 0 && c.extra === 0) {
        chk.textContent = `Innehållet är oförändrat: alla ${c.total} ord finns kvar.`;
        chk.className = 'check ok';
      } else {
        chk.textContent = `Kontrollera resultatet: ${c.missing} ord saknas och ${c.extra} ord tillkom jämfört med originalet (oftast avstavningar eller ikoner).`;
        chk.className = 'check warn';
      }
      $('changes').innerHTML = '';
      current.changes.forEach((t) => { const li = document.createElement('li'); li.textContent = t; $('changes').appendChild(li); });
      $('preview').innerHTML = window.CV.toHtml(current.blocks);
      showStatus('');
      result.hidden = false;
      result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error(e);
      showStatus(e && e.message ? e.message : 'Något gick fel när filen lästes.', true);
    } finally {
      drop.classList.remove('busy');
      input.value = '';
    }
  }

  async function exportAs(kind, btn) {
    if (!current) return;
    btn.disabled = true;
    try {
      const base = current.baseName + '-ATS';
      if (kind === 'docx') download(await window.CV.toDocx(current.blocks, current.title), base + '.docx');
      if (kind === 'pdf') download(await window.CV.toPdf(current.blocks, current.title), base + '.pdf');
      if (kind === 'txt') download(new Blob([window.CV.toTxt(current.blocks)], { type: 'text/plain;charset=utf-8' }), base + '.txt');
    } catch (e) {
      console.error(e);
      showStatus('Kunde inte skapa filen: ' + (e.message || e), true);
    } finally {
      btn.disabled = false;
    }
  }

  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => handle(input.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'dragend'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
  // Dropping anywhere on the page should not open the file in the browser.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); if (e.target !== drop && !drop.contains(e.target)) handle(e.dataTransfer.files[0]); });

  $('dl-docx').addEventListener('click', (e) => exportAs('docx', e.currentTarget));
  $('dl-pdf').addEventListener('click', (e) => exportAs('pdf', e.currentTarget));
  $('dl-txt').addEventListener('click', (e) => exportAs('txt', e.currentTarget));
  $('reset').addEventListener('click', () => { current = null; result.hidden = true; showStatus(''); window.scrollTo({ top: 0, behavior: 'smooth' }); });
})();
