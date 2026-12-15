'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  FileDown,
  Plus,
  Loader2,
  Download,
  Pencil,
  Trash2,
  Search,
  Calendar,
  MapPin,
  Users,
  Copy,
  Eye,
  X,
  CheckCircle2,
  FileEdit,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { getUser } from '@/lib/auth';
import { exportToExcel } from '@/lib/exportExcel';
import { exportNotulensiToWord } from '@/lib/exportDoc';

interface NotulensiItem {
  id: number;
  tanggal_rapat: string;
  waktu_mulai: string | null;
  waktu_selesai: string | null;
  tempat: string;
  jenis_rapat: string;
  agenda: string;
  pimpinan_rapat: string | null;
  jumlah_hadir: number;
  isi_notulensi: string;
  keputusan_tindak_lanjut: string | null;
  status: 'DRAFT' | 'FINAL';
  notulis?: { nama: string; jabatan?: string | null } | null;
}

interface JenisRapatOption {
  value: string;
  label: string;
  description: string;
}

const JENIS_RAPAT_OPTIONS: JenisRapatOption[] = [
  {
    value: 'Rapat Rutin',
    label: 'Rapat Rutin — Berkala',
    description: 'Rapat berkala mingguan/bulanan pengurus dan anggota PMR.',
  },
  {
    value: 'Rapat Kegiatan',
    label: 'Rapat Kegiatan — Ketika Mau Melakukan Kegiatan',
    description: 'Persiapan, pembagian panitia, dan teknis pelaksanaan kegiatan.',
  },
  {
    value: 'Rapat Khusus',
    label: 'Rapat Khusus — Untuk Hal Penting/Mendesak',
    description: 'Pembahasan hal penting, darurat, atau keputusan mendesak.',
  },
  {
    value: 'Rapat Tahunan',
    label: 'Rapat Tahunan — Evaluasi Kegiatan & Keuangan',
    description: 'Evaluasi menyeluruh program kerja, kegiatan, dan laporan keuangan.',
  },
  {
    value: 'Lain-lain',
    label: 'Lain-lain — Jenis Rapat Lainnya',
    description: 'Jenis rapat di luar empat kategori utama di atas.',
  },
];

const CORE_JENIS_VALUES = [
  'Rapat Rutin',
  'Rapat Kegiatan',
  'Rapat Khusus',
  'Rapat Tahunan',
];

function getTodayWitaDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatTanggalRapat(
  dateStr?: string | null,
  withWeekday = false
): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    ...(withWeekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: withWeekday ? 'long' : 'short',
    year: 'numeric',
  }).format(parsed);
}

function normalizeTimeInput(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).slice(0, 5);
}

export default function PengurusNotulensiPage() {
  const [items, setItems] = useState<NotulensiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Filter & Search
  const [filterJenis, setFilterJenis] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'FINAL' | 'DRAFT'>(
    'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Form Tambah Notulensi
  const [form, setForm] = useState({
    tanggal_rapat: getTodayWitaDate(),
    waktu_mulai: '15:30',
    waktu_selesai: '17:00',
    tempat: 'Ruang UKS PMR',
    jenis_rapat: 'Rapat Rutin',
    jenis_rapat_lainnya: '',
    agenda: '',
    pimpinan_rapat: '',
    jumlah_hadir: '15',
    isi_notulensi: '',
    keputusan_tindak_lanjut: '',
    status: 'FINAL' as 'DRAFT' | 'FINAL',
  });

  // Modal Detail & Edit
  const [viewingItem, setViewingItem] = useState<NotulensiItem | null>(null);
  const [editingItem, setEditingItem] = useState<
    (NotulensiItem & { jenis_rapat_lainnya?: string }) | null
  >(null);
  const [updating, setUpdating] = useState(false);

  const loadData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await apiFetch<{ data: NotulensiItem[] }>(
        '/api/pengurus/notulensi'
      );
      setItems(res.data || []);
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat data notulensi.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewingItem) setViewingItem(null);
        else if (editingItem && !updating) setEditingItem(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewingItem, editingItem, updating]);

  const summary = useMemo(() => {
    const currentMonth = getTodayWitaDate().slice(0, 7);
    const bulanIni = items.filter((i) =>
      (i.tanggal_rapat || '').startsWith(currentMonth)
    ).length;
    const finalCount = items.filter((i) => i.status === 'FINAL').length;
    const draftCount = items.filter((i) => i.status === 'DRAFT').length;
    return { total: items.length, bulanIni, finalCount, draftCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchJenis =
        filterJenis === 'ALL'
          ? true
          : filterJenis === 'Lain-lain'
            ? !CORE_JENIS_VALUES.includes(item.jenis_rapat)
            : item.jenis_rapat === filterJenis;
      const matchStatus =
        filterStatus === 'ALL' || item.status === filterStatus;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        item.agenda.toLowerCase().includes(q) ||
        item.jenis_rapat.toLowerCase().includes(q) ||
        item.isi_notulensi.toLowerCase().includes(q) ||
        (item.tempat || '').toLowerCase().includes(q) ||
        (item.pimpinan_rapat || '').toLowerCase().includes(q) ||
        (item.keputusan_tindak_lanjut || '').toLowerCase().includes(q);
      return matchJenis && matchStatus && matchQuery;
    });
  }, [items, filterJenis, filterStatus, searchQuery]);

  const selectedJenisInfo = useMemo(
    () =>
      JENIS_RAPAT_OPTIONS.find((opt) => opt.value === form.jenis_rapat) ||
      JENIS_RAPAT_OPTIONS[0],
    [form.jenis_rapat]
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.agenda.trim() || !form.isi_notulensi.trim()) {
      toast.error('Agenda dan hasil pembahasan wajib diisi.');
      return;
    }

    const finalJenisRapat =
      form.jenis_rapat === 'Lain-lain'
        ? form.jenis_rapat_lainnya.trim() || 'Lain-lain'
        : form.jenis_rapat;

    setSubmitting(true);
    try {
      const { jenis_rapat_lainnya: _unused, ...restForm } = form;
      await apiFetch('/api/pengurus/notulensi', {
        method: 'POST',
        body: JSON.stringify({
          ...restForm,
          jenis_rapat: finalJenisRapat,
          agenda: form.agenda.trim(),
          tempat: form.tempat.trim(),
          pimpinan_rapat: form.pimpinan_rapat.trim() || null,
          isi_notulensi: form.isi_notulensi.trim(),
          keputusan_tindak_lanjut: form.keputusan_tindak_lanjut.trim() || null,
          jumlah_hadir: Number(form.jumlah_hadir) || 0,
        }),
      });
      toast.success('Notulensi rapat berhasil disimpan.');
      setForm({
        tanggal_rapat: getTodayWitaDate(),
        waktu_mulai: '15:30',
        waktu_selesai: '17:00',
        tempat: 'Ruang UKS PMR',
        jenis_rapat: 'Rapat Rutin',
        jenis_rapat_lainnya: '',
        agenda: '',
        pimpinan_rapat: '',
        jumlah_hadir: '15',
        isi_notulensi: '',
        keputusan_tindak_lanjut: '',
        status: 'FINAL',
      });
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal menyimpan notulensi.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (item: NotulensiItem) => {
    const isCoreJenis = CORE_JENIS_VALUES.includes(item.jenis_rapat);
    setEditingItem({
      ...item,
      jenis_rapat: isCoreJenis ? item.jenis_rapat : 'Lain-lain',
      jenis_rapat_lainnya:
        !isCoreJenis && item.jenis_rapat !== 'Lain-lain'
          ? item.jenis_rapat
          : '',
      tanggal_rapat: String(item.tanggal_rapat || '').slice(0, 10),
      waktu_mulai: normalizeTimeInput(item.waktu_mulai),
      waktu_selesai: normalizeTimeInput(item.waktu_selesai),
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editingItem.agenda.trim() || !editingItem.isi_notulensi.trim()) {
      toast.error('Agenda dan hasil pembahasan wajib diisi.');
      return;
    }

    const finalJenisRapat =
      editingItem.jenis_rapat === 'Lain-lain'
        ? (editingItem.jenis_rapat_lainnya || '').trim() || 'Lain-lain'
        : editingItem.jenis_rapat;

    setUpdating(true);
    try {
      const { jenis_rapat_lainnya: _unused, ...restEditing } = editingItem;
      await apiFetch(`/api/pengurus/notulensi/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...restEditing,
          jenis_rapat: finalJenisRapat,
          agenda: editingItem.agenda.trim(),
          tempat: editingItem.tempat.trim(),
          pimpinan_rapat: editingItem.pimpinan_rapat?.trim() || null,
          waktu_mulai: editingItem.waktu_mulai || null,
          waktu_selesai: editingItem.waktu_selesai || null,
          isi_notulensi: editingItem.isi_notulensi.trim(),
          keputusan_tindak_lanjut:
            editingItem.keputusan_tindak_lanjut?.trim() || null,
        }),
      });
      toast.success('Notulensi rapat diperbarui.');
      setEditingItem(null);
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal memperbarui notulensi.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (item: NotulensiItem) => {
    if (!window.confirm(`Hapus notulensi "${item.agenda}"?`)) return;
    try {
      await apiFetch(`/api/pengurus/notulensi/${item.id}`, {
        method: 'DELETE',
      });
      toast.success('Notulensi dihapus.');
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal menghapus notulensi.');
    }
  };

  const handleDownloadWord = (item: NotulensiItem) => {
    const currentUser = getUser();
    exportNotulensiToWord({
      ...item,
      notulis_nama: item.notulis?.nama || currentUser?.nama || null,
    });
    toast.success(`Dokumen Word "${item.agenda}" berhasil diunduh.`);
  };

  const handleCopyForWhatsapp = (item: NotulensiItem) => {
    const tglFormatted = formatTanggalRapat(item.tanggal_rapat, true);
    const mulai = normalizeTimeInput(item.waktu_mulai);
    const selesai = normalizeTimeInput(item.waktu_selesai);
    const jam =
      mulai && selesai ? `${mulai} - ${selesai} WITA` : mulai || '-';

    const text = [
      `📋 *NOTULENSI RAPAT PMR WIRA*`,
      `*Unit SMKN 1 Pringgabaya*`,
      ``,
      `• *Agenda:* ${item.agenda}`,
      `• *Jenis:* ${item.jenis_rapat}`,
      `• *Hari/Tgl:* ${tglFormatted}`,
      `• *Waktu:* ${jam}`,
      `• *Tempat:* ${item.tempat}`,
      `• *Pimpinan Rapat:* ${item.pimpinan_rapat || '-'}`,
      `• *Peserta Hadir:* ${item.jumlah_hadir} orang`,
      ``,
      `*Hasil Pembahasan:*`,
      item.isi_notulensi,
      ...(item.keputusan_tindak_lanjut
        ? [``, `*Keputusan & Tindak Lanjut:*`, item.keputusan_tindak_lanjut]
        : []),
    ].join('\n');

    navigator.clipboard.writeText(text);
    toast.success('Format notulensi WhatsApp disalin ke clipboard.');
  };

  const handleExport = () => {
    if (filteredItems.length === 0) {
      toast.error('Tidak ada data notulensi untuk diekspor.');
      return;
    }

    exportToExcel('Notulensi_Rapat_PMR_Wira', 'Notulensi Rapat', filteredItems, [
      { header: 'Tanggal', key: (r) => formatTanggalRapat(r.tanggal_rapat), width: 16 },
      { header: 'Jenis Rapat', key: 'jenis_rapat', width: 22 },
      { header: 'Agenda Rapat', key: 'agenda', width: 32 },
      { header: 'Tempat', key: 'tempat', width: 20 },
      { header: 'Pimpinan', key: (r) => r.pimpinan_rapat || '-', width: 20 },
      { header: 'Hadir', key: 'jumlah_hadir', width: 10 },
      { header: 'Hasil Pembahasan', key: 'isi_notulensi', width: 45 },
      {
        header: 'Keputusan / Tindak Lanjut',
        key: (r) => r.keputusan_tindak_lanjut || '-',
        width: 40,
      },
      { header: 'Status', key: 'status', width: 12 },
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <FileText className="text-[#D32F2F]" /> Notulensi &amp; Agenda Rapat
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            Sekretaris PMR Wira — Dokumentasi hasil rapat, keputusan program
            kerja, dan tindak lanjut pengurus.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition"
          >
            <Download size={15} className="text-[#D32F2F]" />
            <span>Ekspor Notulensi (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Statistik */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Total Notulensi</span>
            <FileText size={16} className="text-[#D32F2F]" />
          </div>
          <p className="text-xl font-extrabold mt-1.5">{summary.total}</p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Rapat Bulan Ini</span>
            <Calendar size={16} className="text-sky-600" />
          </div>
          <p className="text-xl font-extrabold text-sky-600 mt-1.5">
            {summary.bulanIni}
          </p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Status Final</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-600 mt-1.5">
            {summary.finalCount}
          </p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Masih Draft</span>
            <FileEdit size={16} className="text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-600 mt-1.5">
            {summary.draftCount}
          </p>
        </div>
      </div>

      {/* Form Tambah Notulensi */}
      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs"
      >
        <p className="font-extrabold text-sm text-[#D32F2F] dark:text-red-200">
          + Catat Notulensi Rapat Baru
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="font-bold block mb-1">Tanggal Rapat</label>
            <input
              type="date"
              required
              disabled={submitting}
              value={form.tanggal_rapat}
              onChange={(e) =>
                setForm({ ...form, tanggal_rapat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Jenis Rapat</label>
            <select
              disabled={submitting}
              value={form.jenis_rapat}
              onChange={(e) =>
                setForm({ ...form, jenis_rapat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            >
              {JENIS_RAPAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-500 dark:text-red-200/70 mt-1 leading-snug">
              {selectedJenisInfo.description}
            </p>
            {form.jenis_rapat === 'Lain-lain' && (
              <input
                type="text"
                disabled={submitting}
                placeholder="Sebutkan jenis rapat (opsional)..."
                value={form.jenis_rapat_lainnya}
                onChange={(e) =>
                  setForm({ ...form, jenis_rapat_lainnya: e.target.value })
                }
                className="w-full mt-1.5 px-3 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            )}
          </div>
          <div>
            <label className="font-bold block mb-1">Tempat Rapat</label>
            <input
              required
              disabled={submitting}
              placeholder="Ruang UKS PMR"
              value={form.tempat}
              onChange={(e) => setForm({ ...form, tempat: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1">Mulai</label>
              <input
                type="time"
                disabled={submitting}
                value={form.waktu_mulai}
                onChange={(e) =>
                  setForm({ ...form, waktu_mulai: e.target.value })
                }
                className="w-full px-2.5 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Selesai</label>
              <input
                type="time"
                disabled={submitting}
                value={form.waktu_selesai}
                onChange={(e) =>
                  setForm({ ...form, waktu_selesai: e.target.value })
                }
                className="w-full px-2.5 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="font-bold block mb-1">Judul / Agenda Rapat</label>
            <input
              required
              disabled={submitting}
              placeholder="Misal: Persiapan Pelantikan Anggota Baru & Simulasi P3K"
              value={form.agenda}
              onChange={(e) => setForm({ ...form, agenda: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Pimpinan Rapat</label>
            <input
              disabled={submitting}
              placeholder="Nama Ketua / Pembina"
              value={form.pimpinan_rapat}
              onChange={(e) =>
                setForm({ ...form, pimpinan_rapat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold block mb-1">Jml Hadir</label>
              <input
                type="number"
                min={0}
                disabled={submitting}
                value={form.jumlah_hadir}
                onChange={(e) =>
                  setForm({ ...form, jumlah_hadir: e.target.value })
                }
                className="w-full px-2.5 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Status</label>
              <select
                disabled={submitting}
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as 'DRAFT' | 'FINAL',
                  })
                }
                className="w-full px-2.5 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
              >
                <option value="FINAL">FINAL</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div>
            <label className="font-bold block mb-1">
              Pembahasan &amp; Catatan Notulensi
            </label>
            <textarea
              required
              rows={3}
              disabled={submitting}
              placeholder="Tuliskan poin-poin pembahasan rapat..."
              value={form.isi_notulensi}
              onChange={(e) =>
                setForm({ ...form, isi_notulensi: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">
              Keputusan &amp; Tindak Lanjut (Opsional)
            </label>
            <textarea
              rows={3}
              disabled={submitting}
              placeholder="Tuliskan kesepakatan final dan penanggung jawab divisi..."
              value={form.keputusan_tindak_lanjut}
              onChange={(e) =>
                setForm({ ...form, keputusan_tindak_lanjut: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="py-2.5 px-5 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            <span>{submitting ? 'Menyimpan...' : 'Simpan Notulensi'}</span>
          </button>
        </div>
      </form>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterJenis}
            onChange={(e) => setFilterJenis(e.target.value)}
            className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
          >
            <option value="ALL">Semua Jenis Rapat</option>
            {JENIS_RAPAT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.value}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
          >
            <option value="ALL">Semua Status</option>
            <option value="FINAL">FINAL</option>
            <option value="DRAFT">DRAFT</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari agenda, pembahasan, pimpinan..."
            className="w-full pl-8 pr-8 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Daftar Notulensi */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white dark:bg-[#330C0F] rounded-2xl p-10 text-center border border-slate-200/80 dark:border-red-900/60">
            <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={24} />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white dark:bg-[#330C0F] rounded-2xl p-10 text-center text-xs text-slate-500 dark:text-red-200/75 border border-slate-200/80 dark:border-red-900/60">
            Belum ada catatan notulensi rapat yang sesuai filter.
          </div>
        ) : (
          filteredItems.map((item) => {
            const jamMulai = normalizeTimeInput(item.waktu_mulai);
            const jamSelesai = normalizeTimeInput(item.waktu_selesai);

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        item.status === 'FINAL'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
                      }`}
                    >
                      {item.status}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-red-50 text-[#D32F2F] dark:bg-red-950 dark:text-red-200">
                      {item.jenis_rapat}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-red-200/70 inline-flex items-center gap-1">
                      <Calendar size={12} />
                      {formatTanggalRapat(item.tanggal_rapat)}
                      {jamMulai
                        ? jamSelesai
                          ? ` (${jamMulai}-${jamSelesai})`
                          : ` (${jamMulai})`
                        : ''}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-red-200/70 inline-flex items-center gap-1">
                      <MapPin size={12} /> {item.tempat}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-red-200/70 inline-flex items-center gap-1">
                      <Users size={12} /> {item.jumlah_hadir} hadir
                    </span>
                  </div>

                  <h3 className="font-extrabold text-sm">{item.agenda}</h3>
                  <p className="text-xs text-slate-600 dark:text-red-100/85 line-clamp-2 whitespace-pre-line">
                    {item.isi_notulensi}
                  </p>

                  {item.notulis?.nama && (
                    <p className="text-[11px] text-slate-400">
                      Notulis:{' '}
                      <span className="font-semibold">{item.notulis.nama}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadWord(item)}
                    title="Unduh Dokumen Word Ber-Kop (.doc)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-950/70 dark:text-sky-300"
                  >
                    <FileDown size={13} />
                    <span>Word (.doc)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyForWhatsapp(item)}
                    title="Salin format WhatsApp"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300"
                  >
                    <Copy size={13} />
                    <span>Salin WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    title="Lihat Lengkap"
                    className="p-2 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:text-red-200 dark:hover:bg-red-950"
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    title="Edit Notulensi"
                    className="p-2 rounded-lg text-slate-500 hover:text-[#D32F2F] hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    title="Hapus Notulensi"
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-red-200 dark:hover:bg-rose-950"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal Detail Notulensi */}
      {viewingItem && (
        <div
          onClick={() => setViewingItem(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#230709] rounded-2xl p-6 space-y-4 border border-slate-200 dark:border-red-900 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-red-900/60 pb-3">
              <div>
                <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-red-950 text-[#D32F2F] font-bold text-[10px]">
                  {viewingItem.jenis_rapat}
                </span>
                <h2 className="font-extrabold text-base mt-1">
                  {viewingItem.agenda}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-red-950/40">
              <div>
                <span className="text-slate-400 block">Tanggal</span>
                <span className="font-bold">
                  {formatTanggalRapat(viewingItem.tanggal_rapat)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Waktu</span>
                <span className="font-bold">
                  {normalizeTimeInput(viewingItem.waktu_mulai) || '-'} -{' '}
                  {normalizeTimeInput(viewingItem.waktu_selesai) || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Tempat</span>
                <span className="font-bold">{viewingItem.tempat}</span>
              </div>
              <div>
                <span className="text-slate-400 block">
                  Pimpinan &amp; Hadir
                </span>
                <span className="font-bold">
                  {viewingItem.pimpinan_rapat || '-'} ({viewingItem.jumlah_hadir})
                </span>
              </div>
            </div>

            <div>
              <p className="font-extrabold text-[#D32F2F] mb-1">
                Hasil Pembahasan:
              </p>
              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-red-900/50 whitespace-pre-line leading-relaxed">
                {viewingItem.isi_notulensi}
              </div>
            </div>

            {viewingItem.keputusan_tindak_lanjut && (
              <div>
                <p className="font-extrabold text-emerald-600 mb-1">
                  Keputusan &amp; Tindak Lanjut:
                </p>
                <div className="p-3.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 whitespace-pre-line leading-relaxed">
                  {viewingItem.keputusan_tindak_lanjut}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleDownloadWord(viewingItem)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold inline-flex items-center gap-1.5"
              >
                <FileDown size={14} />
                <span>Unduh Word (.doc)</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyForWhatsapp(viewingItem)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
              >
                <Copy size={14} />
                <span>Salin Teks WA</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-red-950 font-bold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Notulensi */}
      {editingItem && (
        <div
          onClick={() => !updating && setEditingItem(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleUpdate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#230709] rounded-2xl p-6 space-y-3 border border-slate-200 dark:border-red-900 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <h2 className="font-extrabold text-base">Edit Notulensi Rapat</h2>
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditingItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Tanggal Rapat</label>
                <input
                  type="date"
                  required
                  disabled={updating}
                  value={editingItem.tanggal_rapat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      tanggal_rapat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Jenis Rapat</label>
                <select
                  disabled={updating}
                  value={editingItem.jenis_rapat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      jenis_rapat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  {JENIS_RAPAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {editingItem.jenis_rapat === 'Lain-lain' && (
                  <input
                    type="text"
                    disabled={updating}
                    placeholder="Sebutkan jenis rapat (opsional)..."
                    value={editingItem.jenis_rapat_lainnya || ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        jenis_rapat_lainnya: e.target.value,
                      })
                    }
                    className="w-full mt-1.5 px-3 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Waktu Mulai</label>
                  <input
                    type="time"
                    disabled={updating}
                    value={editingItem.waktu_mulai || ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        waktu_mulai: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Waktu Selesai</label>
                  <input
                    type="time"
                    disabled={updating}
                    value={editingItem.waktu_selesai || ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        waktu_selesai: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Tempat</label>
                <input
                  required
                  disabled={updating}
                  value={editingItem.tempat}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, tempat: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Agenda Rapat</label>
                <input
                  required
                  disabled={updating}
                  value={editingItem.agenda}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, agenda: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Pimpinan Rapat</label>
                <input
                  disabled={updating}
                  value={editingItem.pimpinan_rapat || ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      pimpinan_rapat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Jumlah Hadir</label>
                  <input
                    type="number"
                    min={0}
                    disabled={updating}
                    value={editingItem.jumlah_hadir}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        jumlah_hadir: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Status</label>
                  <select
                    disabled={updating}
                    value={editingItem.status}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        status: e.target.value as 'DRAFT' | 'FINAL',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
                  >
                    <option value="FINAL">FINAL</option>
                    <option value="DRAFT">DRAFT</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="font-bold block mb-1">Hasil Pembahasan</label>
              <textarea
                required
                rows={4}
                disabled={updating}
                value={editingItem.isi_notulensi}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    isi_notulensi: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">
                Keputusan &amp; Tindak Lanjut
              </label>
              <textarea
                rows={3}
                disabled={updating}
                value={editingItem.keputusan_tindak_lanjut || ''}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    keputusan_tindak_lanjut: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-red-900/60 font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updating}
                className="px-4 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {updating && <Loader2 size={14} className="animate-spin" />}
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}