/**
 * pages/transport.ts — Daftar Permintaan Transportasi.
 *
 * Kolom tabel dan field drawer keduanya dibaca dari TRANSPORT_FIELDS,
 * jadi menambah kolom cukup di schema.ts.
 */

import { api } from '../api';
import {
  TRANSPORT_COLUMNS,
  TRANSPORT_FIELDS,
  type EditableTransportKey,
  type TransportItem,
  type TransportKey,
} from '../schema';
import { store } from '../store';
import { PAGE_SIZE, clampPage, slicePage, pagerHtml, bindPager, virtualize } from '../pagination';
import {
  $,
  actionBtn,
  actionCell,
  cardActions,
  drawer,
  emptyCard,
  emptyRow,
  errorText,
  esc,
  field$,
  formField,
  loadingRow,
  MSG,
  tableHead,
  orDash,
  print,
  readForm,
  must,
  report,
  signatureHtml,
  type Signatures,
  statusBadge,
  slashToIso,
  toast,
  todayISO,
  validateRequired,
} from '../ui';

const COL_LABEL: Record<(typeof TRANSPORT_COLUMNS)[number], string> = {
  noSurat: 'No.',
  nama: 'Nama',
  dept: 'Divisi',
  ijn: 'IJN',
  tujuan: 'Tujuan',
  tglJam: 'Hari / Tanggal / Jam',
  tglPengajuan: 'Tanggal Pengajuan',
  nopol: 'Plat No.',
  keperluan: 'Keperluan',
  status: 'Status',
};

/* ---------- Daftar ---------- */

let transportPage = 1;

function visible(): TransportItem[] {
  const q = (field$('q')?.value ?? '').trim().toLowerCase();

  return store.transport
    .filter((item) => {
      if (!q) return true;
      return [item.noSurat, item.nama, item.dept, item.tujuan, item.nopol, item.keperluan, item.driver]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .slice()
    .sort((a, b) => b.rowId - a.rowId);
}

export function renderList(): void {
  const filtered = visible();
  transportPage = clampPage(transportPage, filtered.length);
  const rowsAll = slicePage(filtered, transportPage);
  const vis = virtualize(rowsAll, (transportPage - 1) * PAGE_SIZE);
  const rows = vis.items;
  void vis.start;
  const tbody = $('tbody');
  const cards = $('cards');
  if (!tbody || !cards) return;

  if (!filtered.length) {
    tbody.innerHTML = emptyRow(TRANSPORT_COLUMNS.length + 2, 'Tidak ada permintaan yang cocok.');
    cards.innerHTML = emptyCard('Tidak ada permintaan yang cocok.');
    must('count').textContent = `${filtered.length} dari ${store.transport.length} permintaan`;
    const pager = $('pager');
    if (pager) pager.innerHTML = '';
    return;
  }

  tbody.innerHTML = rows
    .map(
      (item, i) => `<tr data-action="detail" data-id="${item.rowId}">
      <td class="text-center text-xs text-surface-500">${(transportPage - 1) * PAGE_SIZE + i + 1}</td>
      ${TRANSPORT_COLUMNS.map((key) => cell(item, key)).join('')}
      ${actionCell(
        actionBtn('detail', { id: item.rowId }),
        actionBtn('print', { id: item.rowId }),
        actionBtn('email', { id: item.rowId }),
        actionBtn('delete', { id: item.rowId }),
      )}
    </tr>`,
    )
    .join('');

  cards.innerHTML = rows
    .map(
      (item) => `<div class="card p-4" data-action="detail" data-id="${item.rowId}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-primary-700 break-words">${esc(item.noSurat)}</div>
          <div class="text-[11px] text-surface-400">${esc(item.tglPengajuan)}</div>
        </div>
        ${statusBadge(item.status)}
      </div>
      <div class="mt-2">
        <div class="font-bold break-words">${esc(item.nama)}</div>
        <div class="text-xs text-surface-500">${esc(item.dept)} · ${esc(item.ijn)}</div>
      </div>
      <div class="mt-1 text-sm">
        <div class="font-semibold break-words">${esc(item.tujuan)}</div>
        <div class="text-xs text-surface-500 break-words">${esc(item.keperluan)}</div>
      </div>
      <div class="mt-2 text-xs text-surface-500">
        ${esc(item.tglJam)} ·
        <span class="font-mono uppercase font-semibold">${esc(item.nopol)}</span>
      </div>
      ${cardActions(
        actionBtn('detail', { id: item.rowId }),
        actionBtn('print', { id: item.rowId }),
        actionBtn('email', { id: item.rowId }),
        actionBtn('delete', { id: item.rowId }),
      )}
    </div>`,
    )
    .join('');

  must('count').textContent = `${filtered.length} dari ${store.transport.length} permintaan`;
  const pager = $('pager');
  if (pager) {
    pager.innerHTML = pagerHtml('pager-inner', transportPage, filtered.length);
    bindPager('pager-inner', () => { transportPage--; renderList(); }, () => { transportPage++; renderList(); });
  }
}

function padTime24(raw: string): string {
  const m = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(AM|PM)?$/i.exec(raw.trim());
  if (!m) return raw.trim();
  let h = Number(m[1]);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

function dateTimeCellHtml(value: string): string {
  const text = orDash(value).trim();
  if (text === '-') return '-';
  const m = /^(.*?)(?:\s+|T)(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*(?:AM|PM))?)$/i.exec(text);
  if (!m || !m[1] || !m[2]) return esc(text);
  const datePart = m[1].trim();
  const timePart = padTime24(m[2]);
  return `<div>${esc(datePart)}</div><div class="text-[11px] font-mono text-surface-400">${esc(timePart)}</div>`;
}

function cell(item: TransportItem, key: TransportKey): string {
  const base = 'px-4 py-3 text-sm text-surface-700';
  if (key === 'status') {
    return `<td class="${base} whitespace-nowrap">${statusBadge(item.status)}</td>`;
  }
  if (key === 'nopol') {
    return `<td class="${base} whitespace-nowrap">
      <span class="rounded-md border border-surface-200 bg-surface-100 px-2 py-0.5 font-mono text-xs font-bold uppercase">${esc(item.nopol)}</span>
    </td>`;
  }
  if (key === 'noSurat' || key === 'nama') {
    return `<td class="px-4 py-3 text-sm font-bold whitespace-nowrap">${esc(orDash(item[key]))}</td>`;
  }
  if (key === 'tglJam' || key === 'tglPengajuan') {
    return `<td class="${base} whitespace-nowrap leading-tight">${dateTimeCellHtml(item[key])}</td>`;
  }
  const wide = key === 'tujuan' || key === 'keperluan' ? ' min-w-44' : ' whitespace-nowrap';
  return `<td class="${base}${wide}">${esc(orDash(item[key]))}</td>`;
}

export function resetPage(): void {
  transportPage = 1;
}

export function renderHeader(): void {
  const thead = $('thead');
  if (!thead) return;
  thead.innerHTML = tableHead([
    { label: 'No.', className: 'w-12 text-center' },
    ...TRANSPORT_COLUMNS.map((key) => ({ label: COL_LABEL[key] })),
    { label: 'Aksi', className: 'text-right' },
  ]);
}

export async function refresh(): Promise<void> {
  const tbody = $('tbody');
  const cards = $('cards');
  if (tbody) tbody.innerHTML = loadingRow(TRANSPORT_COLUMNS.length + 2);
  if (cards) cards.innerHTML = '';
  try {
    const page = await api.listRequests();
    store.transport = page.items;
    transportPage = 1;
    renderList();
  } catch (error) {
    report(error);
    const el = $('tbody');
    if (el) el.innerHTML = emptyRow(TRANSPORT_COLUMNS.length + 1, errorText(error));
    if (cards) cards.innerHTML = emptyCard(errorText(error));
  }
}

/* ---------- Drawer ---------- */

export function openDrawer(rowId: number): void {
  const item = store.transport.find((i) => i.rowId === rowId);
  if (!item) return;

  const missingStatus = store.missingFields.includes('status');

  drawer.open({
    title: 'Permintaan Transportasi',
    body: `
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        ${TRANSPORT_FIELDS.map((f) => formField(f, isoFor(f.key, item))).join('')}
      </div>
      ${
        missingStatus
          ? `<p class="text-[11px] text-amber-700">Spreadsheet belum punya kolom STATUS, perubahan status tidak akan tersimpan.</p>`
          : ''
      }`,
    footer: `
      <div class="flex gap-2">
        ${actionBtn('print', { id: rowId, extra: 'px-4 py-2', attrs: 'data-from="drawer"' })}
        ${actionBtn('email', { id: rowId, extra: 'px-4 py-2' })}
      </div>
      ${actionBtn('save', { id: rowId })}`,
  });
}

/** Isi awal tiap field drawer. Jam diambil dari teks HARI/TANGGAL/JAM. */
function isoFor(key: EditableTransportKey, item: TransportItem): string {
  if (key === 'jam') return jamFor(item.tglJam);
  if (key === 'tanggal') {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(item.tglJam || item.tanggal || '');
    if (m) return `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    return slashToIso(item.tanggal) || '';
  }
  return item[key];
}

/** Ambil jam 'HH:MM' dari teks HARI/TANGGAL/JAM kalau ada. */
function jamFor(value: string): string {
  const m = /(\d{1,2}):(\d{2})/.exec(value);
  return m ? `${String(Number(m[1])).padStart(2, '0')}:${m[2]}` : '';
}

export async function save(rowId: number): Promise<void> {
  const item = store.transport.find((i) => i.rowId === rowId);
  if (!item) return;

  if (!validateRequired([
    { id: 'f-nama', label: 'Nama' },
    { id: 'f-tujuan', label: 'Tujuan' },
  ])) return;

  const patch = readForm<Record<string, string>>(TRANSPORT_FIELDS);

  drawer.close();
  toast(MSG.saving);
  try {
    await api.updateRequest({ rowId, sig: item.sig, ...patch });
    toast(MSG.saved);
    await refresh();
  } catch (error) {
    report(error);
  }
}

/* ---------- Tambah (create) ---------- */

/** Drawer form baru: isian sama persis dengan drawer Detail. */
export function openAddDrawer(): void {
  const missingStatus = store.missingFields.includes('status');

  drawer.open({
    title: 'Tambah Permintaan Transportasi — Baru',
    body: `
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        ${TRANSPORT_FIELDS.map((f) =>
          formField(f, f.key === 'tanggal' ? todayISO() : f.key === 'status' ? 'Pending' : ''),
        ).join('')}
      </div>
      ${
        missingStatus
          ? `<p class="text-[11px] text-amber-700">Spreadsheet belum punya kolom STATUS, status tidak akan tersimpan.</p>`
          : ''
      }`,
    footer: `
      <button class="btn-slate px-4 py-2" type="button" data-action="close-drawer">Batal</button>
      ${actionBtn('save-new')}`,
  });
}

export async function saveCreate(): Promise<void> {
  if (!validateRequired([
    { id: 'f-nama', label: 'Nama' },
    { id: 'f-tujuan', label: 'Tujuan' },
  ])) return;

  const patch = readForm<Record<string, string>>(TRANSPORT_FIELDS);
  const body: Record<string, string> = { idemKey: `${Date.now()}-${Math.random()}` };
  for (const [key, value] of Object.entries(patch)) body[key] = value;
  // createRequest_ membaca tglJam; susun dari tanggal + jam seperti update.
  const jam = body.jam ? padTime24(String(body.jam)) : '';
  delete body.jam;
  if (body.tanggal) {
    const d = new Date(`${body.tanggal}T00:00:00`);
    if (!isNaN(d.getTime())) {
      const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][d.getDay()];
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      body.tglJam = `${hari}, ${dd}/${mm}/${d.getFullYear()}${jam ? ' ' + jam : ''}`;
    }
  }

  drawer.close();
  toast(MSG.saving);
  try {
    await api.createRequest(body);
    toast(MSG.saved);
    await refresh();
  } catch (error) {
    report(error);
  }
}

/* ---------- Cetak ---------- */

export function printRow(rowId: number, fromDrawer = false, sigs?: Signatures): void {
  const item = store.transport.find((i) => i.rowId === rowId);
  if (!item) {
    toast('Data permintaan tidak ditemukan.', 'error');
    return;
  }

  // Cetak dari dalam drawer memakai isian yang belum disimpan.
  const patch = readForm<Record<string, string>>(TRANSPORT_FIELDS);
  const source: TransportItem = fromDrawer ? { ...item, ...patch } : item;

  print.show('transport');
  print.set('p-nosurat', source.noSurat);
  print.set('p-nama', source.nama);
  print.set('p-dept', source.dept);
  print.set('p-ijn', source.ijn);
  print.set('p-tujuan', source.tujuan);
  print.set('p-tgljam', orDash(source.tglJam));
  print.set('p-nopol', source.nopol);
  print.set('p-keperluan', source.keperluan);
  print.set('p-tglcetak', todayLong());
  print.setHtml('p-ttd-approve', signatureHtml(sigs?.disetujui));
  print.setHtml('p-ttd-pemohon', signatureHtml(sigs?.pemohon));
  print.run();
}

/* ---------- Email ---------- */

export async function email(rowIds: number[], button?: HTMLButtonElement): Promise<void> {
  if (!rowIds.length) {
    toast('Pilih minimal satu permintaan.', 'error');
    return;
  }
  if (!confirm(`Kirim ${rowIds.length} permintaan lewat email (dengan lampiran PDF)?`)) return;

  const label = button?.innerHTML ?? '';
  if (button) {
    button.disabled = true;
    button.textContent = 'Mengirim...';
  }
  try {
    await api.sendEmail(rowIds);
    toast('Email terkirim');
  } catch (error) {
    report(error);
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = label;
    }
  }
}

export async function remove(rowId: number): Promise<void> {
  const item = store.transport.find((i) => i.rowId === rowId);
  if (!item) return;
  if (!confirm(`Hapus permintaan ${item.noSurat} (${item.nama})?\nBaris di spreadsheet akan dihapus.`)) {
    return;
  }
  try {
    await api.deleteRequest(rowId);
    toast('Dihapus');
    await refresh();
  } catch (error) {
    report(error);
  }
}

/* ---------- Bantuan ---------- */
function todayLong(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}


