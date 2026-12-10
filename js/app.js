'use strict';
/* Navigasi & dispatch acara */
const NAV = [['dash', 'Utama'], ['settings', 'Tetapan'], ['calc', 'Kalkulator'], ['subjects', 'Subjek'], ['teachers', 'Guru'],
  ['classes', 'Kelas'], ['lessons', 'Pelajaran'], ['tt', 'Jadual'], ['relief', 'Relief'], ['print', 'Cetak'], ['data', 'Data']];

const App = {
  view: 'dash',
  go(v) { if (location.hash !== '#' + v) location.hash = v; else this.render(); },
  render() {
    const v = VIEWS[this.view] ? this.view : 'dash';
    $('#nav').innerHTML = NAV.map(([k, n]) => `<a href="#${k}" class="${k === v ? 'on' : ''}">${n}</a>`).join('');
    $('#school-label').textContent = `${S().school.name} · ${S().school.year}`;
    const y = window.scrollY;
    try { $('#view').innerHTML = VIEWS[v](); }
    catch (e) { console.error(e); $('#view').innerHTML = `<p class="err">Ralat: ${esc(e.message)}</p>`; }
    window.scrollTo(0, y);
  },
};

function onHash() { App.view = location.hash.slice(1) || 'dash'; App.render(); }

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  if (ev.target === $('#modal-bg')) return;
  const fn = ACTS[el.dataset.act];
  if (fn) fn(el, ev);
});
document.addEventListener('change', ev => {
  const el = ev.target.closest('[data-chg]');
  if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, ev);
});
$('#modal-bg').addEventListener('click', ev => { if (ev.target.id === 'modal-bg') closeModal(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { closeModal(); if (TT.sel) { TT.sel = null; App.render(); } } });

// Seret & lepas kad jadual
document.addEventListener('dragstart', ev => {
  const c = ev.target.closest && ev.target.closest('.card[data-card]');
  if (!c) return;
  TT.sel = c.dataset.card;
  ev.dataTransfer.setData('text/plain', c.dataset.card);
  const tg = moveTargets(S(), TT.sel);
  $$('td.cell[data-d]').forEach(td => { const k = tg[td.dataset.d + '-' + td.dataset.s]; if (k) td.classList.add('tgt-' + k); });
});
document.addEventListener('dragover', ev => { if (ev.target.closest && ev.target.closest('td.cell[data-d]')) ev.preventDefault(); });
document.addEventListener('drop', ev => {
  const td = ev.target.closest && ev.target.closest('td.cell[data-d]');
  if (!td) return;
  ev.preventDefault();
  TT.sel = ev.dataTransfer.getData('text/plain') || TT.sel;
  ttMoveTo(Number(td.dataset.d), Number(td.dataset.s));
});
document.addEventListener('dragend', () => { if (TT.sel) { TT.sel = null; App.render(); } });

// Lukis semula bila bertukar antara saiz telefon dan desktop (contoh pusing skrin)
let wasPhone = isPhone();
window.addEventListener('resize', () => { if (isPhone() !== wasPhone) { wasPhone = isPhone(); App.render(); } });

Store.load();
window.addEventListener('hashchange', onHash);
onHash();
