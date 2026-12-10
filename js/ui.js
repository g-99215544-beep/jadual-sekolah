'use strict';
/* Pembantu UI */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const VIEWS = {};  // nama -> fungsi render() pulangkan HTML
const ACTS = {};   // data-act="nama" (klik)
const CHG = {};    // data-chg="nama" (change)

function toast(msg, type) {
  const el = document.createElement('div');
  el.className = 'toast ' + (type || '');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal(title, body, foot) {
  $('#modal').innerHTML = `<h3>${esc(title)}</h3><div>${body}</div><div class="foot">${foot || '<button class="btn" data-act="closeModal">Tutup</button>'}</div>`;
  $('#modal-bg').classList.remove('hidden');
}
function closeModal() { $('#modal-bg').classList.add('hidden'); $('#modal').innerHTML = ''; }
ACTS.closeModal = closeModal;

const S = () => Store.state;
const subj = id => S().subjects.find(x => x.id === id);
const teacher = id => S().teachers.find(x => x.id === id);
const klass = id => S().classes.find(x => x.id === id);
const group = id => S().groups.find(x => x.id === id);
const lesson = id => S().lessons.find(x => x.id === id);

function teacherLoad(tid) { return S().lessons.filter(l => l.teacherIds.includes(tid)).reduce((a, l) => a + Number(l.perWeek || 0), 0); }
function classLoad(cid) { return S().lessons.filter(l => l.classIds.includes(cid)).reduce((a, l) => a + Number(l.perWeek || 0), 0); }
function groupTotal(gid) { const g = group(gid); return g ? g.periods.reduce((a, b) => a + Number(b || 0), 0) : 0; }

/* Nama kelas ringkas: 1B/1C/1G -> "1 BCG", semua kelas -> "Semua" */
function classNames(ids) {
  if (ids.length === S().classes.length && ids.length > 3) return 'Semua kelas';
  const names = ids.map(id => klass(id)?.name || '?');
  if (names.length > 1 && names.every(n => n[0] === names[0][0])) return names[0][0] + ' ' + names.map(n => n.slice(1)).join('');
  return names.join(', ');
}
function teacherShorts(ids) { return ids.length ? ids.map(id => teacher(id)?.short || '?').join(' & ') : '(belum ada guru)'; }
function slotLabel(s) { const x = S().slots[s]; return x ? x.start + '-' + x.end : ''; }

function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
function parseISO(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
function dateLabel(iso) { const dt = parseISO(iso); return `${HARI[dt.getDay()]}, ${dt.getDate()} ${BULAN[dt.getMonth()]} ${dt.getFullYear()}`; }
function todayISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function csvCell(v) { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function toCSV(rows) { return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'); }
