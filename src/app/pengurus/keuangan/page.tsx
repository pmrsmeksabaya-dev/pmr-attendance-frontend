'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Wallet,
  Plus,
  Loader2,
  Download,
  Pencil,
  Trash2,
  Search,
  X,
  Paperclip,
  Eye,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportLaporanKasExcel } from '@/lib/export-kas-excel';

interface KasRecord {
  id: number;
  tanggal: string;
  jenis: 'MASUK' | 'KELUAR';
  kategori: string;
  keterangan: string;
  nominal: number;
  bukti_url?: string | null;
  pencatat?: { nama: string; jabatan?: string } | null;
}

interface PreviewBuktiState {
  url: string;
  keterangan: string;
  tanggal: string;
  nominal: number;
  jenis: 'MASUK' | 'KELUAR';
  isPdf: boolean;
}

const KATEGORI_MASUK_OPTIONS = [
  'Kas Rutin Anggota',
  'Dana Sekolah / Bantuan OSIS',
  'Donasi / Sumbangan',
  'Dana Kegiatan / Lomba',
  'Lainnya (Pemasukan)',
];

const KATEGORI_KELUAR_OPTIONS = [
  'Obat & Perlengkapan P3K',
  'Perlengkapan & Logistik UKS',
  'Konsumsi Latihan / Kegiatan',
  'Transportasi & Lomba',
  'Administrasi & Cetak Dokumen',
  'Lainnya (Pengeluaran)',
];

const KATEGORI_BY_JENIS: Record<'MASUK' | 'KELUAR', string[]> = {
  MASUK: KATEGORI_MASUK_OPTIONS,
  KELUAR: KATEGORI_KELUAR_OPTIONS,
};

function resolveApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    ''
  )
    .trim()
    .replace(/\/$/, '');

  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:3001';
    }
    // Di domain produksi (pmr-attendance.vercel.app), gunakan relative path (/api/...)
    // agar diteruskan oleh Next.js rewrite/proxy jika NEXT_PUBLIC_API_URL belum diset
    return '';
  }

  return '';
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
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

function getStoredToken(): string {
  if (typeof window === 'undefined') return '';
  const priorityKeys = [
    'pmr_pengurus_token',
    'pmr_admin_token',
    'pmr_token',
    'pmr_jwt',
    'pengurus_token',
    'admin_token',
    'pmr_session',
    'pmr_auth',
    'token',
    'jwt',
    'auth_token',
    'access_token',
  ];

  for (const key of priorityKeys) {
    const raw =
      localStorage.getItem(key) || sessionStorage.getItem(key) || '';
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const cleanJwt = trimmed.replace(/^"|"$/g, '');
    if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cleanJwt)) {
      return cleanJwt;
    }

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const candidate =
          parsed?.jwt ||
          parsed?.token ||
          parsed?.access_token ||
          parsed?.accessToken ||
          parsed?.session?.access_token;
        if (typeof candidate === 'string' && candidate.startsWith('eyJ')) {
          return candidate.trim();
        }
      } catch {
        // Abaikan jika bukan JSON valid
      }
    }
  }

  return '';
}

function getSafeAttachmentUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function isPdfAttachment(url: string): boolean {
  return url.split('?')[0].toLowerCase().endsWith('.pdf');
}

function formatTanggalIndonesia(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

// Kompres foto besar dari kamera HP agar unggahan via jaringan seluler cepat & anti-timeout
async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 700 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      let { width, height } = img;

      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.82
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function PengurusKeuanganPage() {
  const [rows, setRows] = useState<KasRecord[]>([]);
  const [summary, setSummary] = useState({
    totalMasuk: 0,
    totalKeluar: 0,
    saldo: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // State Form Tambah Cepat
  const addFileInputRef = useRef<HTMLInputElement | null>(null);
  const [tanggal, setTanggal] = useState(getTodayWitaDate);
  const [jenis, setJenis] = useState<'MASUK' | 'KELUAR'>('MASUK');
  const [kategori, setKategori] = useState(KATEGORI_MASUK_OPTIONS[0]);
  const [keterangan, setKeterangan] = useState('');
  const [nominal, setNominal] = useState('');
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // State Filter & Pencarian
  const [filterJenis, setFilterJenis] = useState<'ALL' | 'MASUK' | 'KELUAR'>(
    'ALL'
  );
  const [filterBulan, setFilterBulan] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // State Modal Edit
  const editFileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingRow, setEditingRow] = useState<KasRecord | null>(null);
  const [editForm, setEditForm] = useState({
    tanggal: '',
    jenis: 'MASUK' as 'MASUK' | 'KELUAR',
    kategori: KATEGORI_MASUK_OPTIONS[0],
    keterangan: '',
    nominal: '',
    bukti_url: '' as string | null,
  });
  const [editBuktiFile, setEditBuktiFile] = useState<File | null>(null);
  const [updating, setUpdating] = useState(false);

  // State Modal Pratinjau Bukti
  const [previewBukti, setPreviewBukti] = useState<PreviewBuktiState | null>(
    null
  );

  const handleJenisChange = (nextJenis: 'MASUK' | 'KELUAR') => {
    setJenis(nextJenis);
    const options = KATEGORI_BY_JENIS[nextJenis];
    if (!options.includes(kategori)) {
      setKategori(options[0]);
    }
  };

  const handleEditJenisChange = (nextJenis: 'MASUK' | 'KELUAR') => {
    const options = KATEGORI_BY_JENIS[nextJenis];
    setEditForm((prev) => ({
      ...prev,
      jenis: nextJenis,
      kategori: options.includes(prev.kategori) ? prev.kategori : options[0],
    }));
  };

  const loadKas = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await apiFetch<{ data: KasRecord[]; summary: typeof summary }>(
        '/api/pengurus/kas'
      );
      setRows(res.data || []);
      setSummary(res.summary || { totalMasuk: 0, totalKeluar: 0, saldo: 0 });
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat data kas.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadKas();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewBukti) setPreviewBukti(null);
        else if (editingRow && !updating) setEditingRow(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewBukti, editingRow, updating]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const matchJenis = filterJenis === 'ALL' || r.jenis === filterJenis;
      const matchBulan = !filterBulan || r.tanggal?.startsWith(filterBulan);
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        r.keterangan.toLowerCase().includes(q) ||
        r.kategori.toLowerCase().includes(q) ||
        (r.pencatat?.nama || '').toLowerCase().includes(q);
      return matchJenis && matchBulan && matchSearch;
    });
  }, [rows, filterJenis, filterBulan, searchQuery]);

  const filteredTotals = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const r of filteredRows) {
      const nom = Number(r.nominal || 0);
      if (r.jenis === 'MASUK') masuk += nom;
      else keluar += nom;
    }
    return { masuk, keluar, net: masuk - keluar };
  }, [filteredRows]);

  const validateAndSelectFile = (
    file: File | undefined,
    setter: (f: File | null) => void,
    inputEl: HTMLInputElement | null
  ) => {
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      toast.error('Format bukti harus berupa JPG, PNG, WEBP, atau PDF.');
      if (inputEl) inputEl.value = '';
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error('Ukuran file bukti maksimal 5 MB.');
      if (inputEl) inputEl.value = '';
      return;
    }
    setter(file);
  };

  const uploadBuktiKasFile = async (file: File): Promise<string> => {
    const token = getStoredToken();
    const baseUrl = resolveApiBaseUrl();
    const readyFile = await compressImageIfNeeded(file);

    const formData = new FormData();
    formData.append('file', readyFile);

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/pengurus/kas/upload-bukti`, {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });
    } catch {
      throw new Error(
        'Tidak dapat terhubung ke server backend. Pastikan server & Cloudflare Tunnel aktif lalu muat ulang halaman.'
      );
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload?.url) {
      throw new Error(
        payload?.error ||
          payload?.message ||
          `Gagal mengunggah bukti transaksi (HTTP ${res.status}).`
      );
    }
    return String(payload.url);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keterangan.trim() || Number(nominal) < 100) {
      toast.error('Isi keterangan dan nominal minimal Rp100.');
      return;
    }
    if (!buktiFile) {
      toast.error(
        `Bukti transaksi ${jenis === 'MASUK' ? 'pemasukan' : 'pengeluaran'} wajib diunggah sebelum menyimpan.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const uploadedBuktiUrl = await uploadBuktiKasFile(buktiFile);

      await apiFetch('/api/pengurus/kas', {
        method: 'POST',
        body: JSON.stringify({
          tanggal,
          jenis,
          kategori,
          keterangan: keterangan.trim(),
          nominal: Number(nominal),
          bukti_url: uploadedBuktiUrl,
        }),
      });
      toast.success('Transaksi kas & bukti berhasil tercatat.');
      setKeterangan('');
      setNominal('');
      setBuktiFile(null);
      if (addFileInputRef.current) addFileInputRef.current.value = '';
      loadKas();
    } catch (e: any) {
      toast.error(e.message || 'Gagal mencatat transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (row: KasRecord) => {
    setEditingRow(row);
    setEditBuktiFile(null);
    if (editFileInputRef.current) editFileInputRef.current.value = '';
    setEditForm({
      tanggal: row.tanggal?.slice(0, 10) || getTodayWitaDate(),
      jenis: row.jenis,
      kategori: row.kategori,
      keterangan: row.keterangan,
      nominal: String(row.nominal),
      bukti_url: getSafeAttachmentUrl(row.bukti_url),
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    if (!editForm.keterangan.trim() || Number(editForm.nominal) < 100) {
      toast.error('Isi keterangan dan nominal minimal Rp100.');
      return;
    }
    if (!editBuktiFile && !getSafeAttachmentUrl(editForm.bukti_url)) {
      toast.error('Bukti transaksi wajib tersedia sebelum menyimpan perubahan.');
      return;
    }

    setUpdating(true);
    try {
      let finalBuktiUrl = getSafeAttachmentUrl(editForm.bukti_url);
      if (editBuktiFile) {
        finalBuktiUrl = await uploadBuktiKasFile(editBuktiFile);
      }

      await apiFetch(`/api/pengurus/kas/${editingRow.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          tanggal: editForm.tanggal,
          jenis: editForm.jenis,
          kategori: editForm.kategori,
          keterangan: editForm.keterangan.trim(),
          nominal: Number(editForm.nominal),
          bukti_url: finalBuktiUrl,
        }),
      });
      toast.success('Transaksi kas diperbarui.');
      setEditingRow(null);
      setEditBuktiFile(null);
      loadKas();
    } catch (e: any) {
      toast.error(e.message || 'Gagal memperbarui transaksi.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (row: KasRecord) => {
    if (
      !window.confirm(
        `Hapus transaksi "${row.keterangan}" (${formatRp(Number(row.nominal))})?`
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/api/pengurus/kas/${row.id}`, {
        method: 'DELETE',
      });
      toast.success('Transaksi kas dihapus.');
      loadKas();
    } catch (e: any) {
      toast.error(
        e.message || 'Gagal menghapus transaksi (memerlukan akses Admin/Owner).'
      );
    }
  };

  const handleExportExcel = () => {
    if (filteredRows.length === 0) {
      toast.error('Tidak ada data transaksi untuk diekspor.');
      return;
    }

    const activeFilters: string[] = [];
    if (filterJenis !== 'ALL') activeFilters.push(`Jenis: ${filterJenis}`);
    if (filterBulan) activeFilters.push(`Bulan: ${filterBulan}`);
    if (searchQuery.trim()) activeFilters.push(`Cari: "${searchQuery.trim()}"`);

    exportLaporanKasExcel(filteredRows, {
      unitName: 'PMR Wira Unit SMKN 1 Pringgabaya',
      filterLabel:
        activeFilters.length > 0 ? activeFilters.join(' • ') : undefined,
    });

    toast.success('Laporan Kas PMR (.xlsx) berhasil diunduh.');
  };

  const formatRp = (n: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(n);

  const hasActiveFilter =
    filterJenis !== 'ALL' ||
    Boolean(filterBulan) ||
    searchQuery.trim().length > 0;

  const canSubmitAdd =
    !submitting &&
    keterangan.trim().length > 0 &&
    Number(nominal) >= 100 &&
    Boolean(buktiFile);

  const canSubmitEdit =
    !updating &&
    editForm.keterangan.trim().length > 0 &&
    Number(editForm.nominal) >= 100 &&
    Boolean(editBuktiFile || getSafeAttachmentUrl(editForm.bukti_url));

  const currentKategoriOptions = KATEGORI_BY_JENIS[jenis];
  const editKategoriOptions = useMemo(() => {
    const base = KATEGORI_BY_JENIS[editForm.jenis];
    if (editForm.kategori && !base.includes(editForm.kategori)) {
      return [editForm.kategori, ...base];
    }
    return base;
  }, [editForm.jenis, editForm.kategori]);

  return (
    <div className="space-y-5">
      {/* Header & Tombol Ekspor */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">
            Kas &amp; Keuangan PMR
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            Bendahara PMR — Pencatatan uang kas rutin, donasi, dan belanja
            operasional wajib disertai bukti transaksi.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadKas(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition"
          >
            <Download size={15} className="text-[#D32F2F]" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Total Pemasukan</span>
            <ArrowDownCircle size={18} className="text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-600 mt-2">
            {formatRp(summary.totalMasuk)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Total Pengeluaran</span>
            <ArrowUpCircle size={18} className="text-rose-600" />
          </div>
          <p className="text-xl font-extrabold text-rose-600 mt-2">
            {formatRp(summary.totalKeluar)}
          </p>
        </div>
        <div className="bg-gradient-to-r from-[#D32F2F] to-red-800 text-white p-5 rounded-2xl shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-white/80">
            <span>Saldo Kas Aktif</span>
            <Wallet size={18} />
          </div>
          <p className="text-2xl font-extrabold mt-2">
            {formatRp(summary.saldo)}
          </p>
        </div>
      </div>

      {/* Form Input Cepat */}
      <form
        onSubmit={handleAdd}
        className={`bg-white dark:bg-[#330C0F] p-5 rounded-2xl border-2 transition-colors space-y-3 text-xs ${
          jenis === 'MASUK'
            ? 'border-emerald-200/90 dark:border-emerald-900/60'
            : 'border-rose-200/90 dark:border-rose-900/60'
        }`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <div>
            <label className="font-bold block mb-1">Tanggal</label>
            <input
              type="date"
              required
              disabled={submitting}
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Jenis Transaksi</label>
            <select
              disabled={submitting}
              value={jenis}
              onChange={(e) =>
                handleJenisChange(e.target.value as 'MASUK' | 'KELUAR')
              }
              className={`w-full px-3 py-2.5 rounded-xl border font-bold ${
                jenis === 'MASUK'
                  ? 'bg-emerald-50/70 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50/70 border-rose-300 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200'
              }`}
            >
              <option value="MASUK">Pemasukan (+)</option>
              <option value="KELUAR">Pengeluaran (-)</option>
            </select>
          </div>
          <div>
            <label className="font-bold block mb-1">
              {jenis === 'MASUK'
                ? 'Kategori Pemasukan'
                : 'Kategori Pengeluaran'}
            </label>
            <select
              key={jenis}
              disabled={submitting}
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            >
              {currentKategoriOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="font-bold block mb-1">Keterangan</label>
            <input
              required
              disabled={submitting}
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder={
                jenis === 'MASUK'
                  ? 'Misal: Iuran kas rutin latihan Kamis'
                  : 'Misal: Pembelian betadine, kasa steril & plester'
              }
              className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
          <div>
            <label className="font-bold block mb-1">Nominal (Rp)</label>
            <input
              type="number"
              min={100}
              required
              disabled={submitting}
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              placeholder="50000"
              className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
        </div>

        {/* Bar Lampiran Bukti Wajib & Tombol Simpan */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-red-900/40">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={addFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={submitting}
              onChange={(e) =>
                validateAndSelectFile(
                  e.target.files?.[0],
                  setBuktiFile,
                  addFileInputRef.current
                )
              }
              className="hidden"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => addFileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-dashed font-bold transition ${
                buktiFile
                  ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-300 dark:border-red-800/80 bg-red-50/50 dark:bg-red-950/40 hover:border-[#D32F2F] text-slate-800 dark:text-red-100'
              }`}
            >
              <Paperclip size={14} className="text-[#D32F2F]" />
              <span>
                {buktiFile
                  ? 'Ganti Bukti Transaksi'
                  : jenis === 'MASUK'
                    ? 'Unggah Bukti Pemasukan *'
                    : 'Unggah Bukti Pengeluaran *'}
              </span>
            </button>

            {buktiFile ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-semibold max-w-xs">
                <span className="truncate">{buktiFile.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setBuktiFile(null);
                    if (addFileInputRef.current)
                      addFileInputRef.current.value = '';
                  }}
                  aria-label="Hapus lampiran"
                  className="hover:text-rose-600"
                >
                  <X size={13} />
                </button>
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {jenis === 'MASUK'
                  ? 'Wajib melampirkan bukti setoran kas / transfer / tanda terima (JPG, PNG, WEBP, PDF maks. 5 MB)'
                  : 'Wajib melampirkan foto nota / struk / kwitansi belanja (JPG, PNG, WEBP, PDF maks. 5 MB)'}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmitAdd}
            title={
              !buktiFile
                ? 'Unggah bukti transaksi terlebih dahulu'
                : 'Simpan transaksi kas'
            }
            className={`py-2.5 px-5 rounded-xl text-white font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed ${
              jenis === 'MASUK'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-[#D32F2F] hover:bg-red-700'
            }`}
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            <span>
              {submitting
                ? 'Mengunggah & Menyimpan...'
                : jenis === 'MASUK'
                  ? 'Catat Pemasukan'
                  : 'Catat Pengeluaran'}
            </span>
          </button>
        </div>
      </form>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'MASUK', 'KELUAR'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterJenis(tab)}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  filterJenis === tab
                    ? 'bg-[#D32F2F] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-red-50 dark:bg-red-950/60 dark:text-red-200'
                }`}
              >
                {tab === 'ALL' ? 'Semua' : tab}
              </button>
            ))}
            <input
              type="month"
              value={filterBulan}
              onChange={(e) => setFilterBulan(e.target.value)}
              aria-label="Filter Bulan"
              className="px-3 py-1.5 rounded-lg border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
            {filterBulan && (
              <button
                type="button"
                onClick={() => setFilterBulan('')}
                className="text-[11px] font-bold text-[#D32F2F] hover:underline"
              >
                Reset Bulan
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari keterangan, kategori..."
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

        {/* Ringkasan Hasil Filter */}
        {hasActiveFilter && filteredRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-red-900/40 text-[11px] text-slate-500 dark:text-red-200/75">
            <span>
              Menampilkan <strong>{filteredRows.length}</strong> transaksi
              sesuai filter
            </span>
            <div className="flex flex-wrap items-center gap-3 font-bold">
              <span className="text-emerald-600">
                Masuk: +{formatRp(filteredTotals.masuk)}
              </span>
              <span className="text-rose-600">
                Keluar: -{formatRp(filteredTotals.keluar)}
              </span>
              <span className="text-slate-800 dark:text-white">
                Selisih: {formatRp(filteredTotals.net)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Tabel Riwayat Transaksi */}
      <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
        {loading ? (
          <div className="py-10 text-center">
            <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={24} />
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-red-200/75">
            Tidak ada transaksi kas yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-red-950/70 font-bold text-slate-500 dark:text-red-200/80">
                <tr>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3">Bukti</th>
                  <th className="px-4 py-3">Pencatat</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                {filteredRows.map((r) => {
                  const safeBukti = getSafeAttachmentUrl(r.bukti_url);
                  const docIsPdf = safeBukti
                    ? isPdfAttachment(safeBukti)
                    : false;

                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-red-950/40 transition"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatTanggalIndonesia(r.tanggal)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            r.jenis === 'MASUK'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                          }`}
                        >
                          {r.jenis}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{r.kategori}</td>
                      <td className="px-4 py-3">{r.keterangan}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {safeBukti ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewBukti({
                                url: safeBukti,
                                keterangan: r.keterangan,
                                tanggal: formatTanggalIndonesia(r.tanggal),
                                nominal: Number(r.nominal),
                                jenis: r.jenis,
                                isPdf: docIsPdf,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/80 text-[#D32F2F] dark:text-red-300 border border-red-200/70 dark:border-red-800/60 font-bold hover:bg-red-100 transition"
                          >
                            {docIsPdf ? (
                              <FileText size={12} />
                            ) : (
                              <ImageIcon size={12} />
                            )}
                            <span>Lihat</span>
                          </button>
                        ) : (
                          <span className="text-slate-400 dark:text-red-200/40">
                            -
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-red-200/75 whitespace-nowrap">
                        {r.pencatat?.nama || '-'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-extrabold whitespace-nowrap ${
                          r.jenis === 'MASUK'
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                        }`}
                      >
                        {r.jenis === 'MASUK' ? '+' : '-'}{' '}
                        {formatRp(Number(r.nominal))}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            title="Edit Transaksi"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#D32F2F] hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r)}
                            title="Hapus Transaksi (Admin/Owner)"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-red-200 dark:hover:bg-rose-950"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Edit Transaksi */}
      {editingRow && (
        <div
          onClick={() => !updating && setEditingRow(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#230709] border border-slate-200 dark:border-red-900/70 p-5 shadow-xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">Edit Transaksi Kas</h2>
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditingRow(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    disabled={updating}
                    value={editForm.tanggal}
                    onChange={(e) =>
                      setEditForm({ ...editForm, tanggal: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Jenis</label>
                  <select
                    disabled={updating}
                    value={editForm.jenis}
                    onChange={(e) =>
                      handleEditJenisChange(
                        e.target.value as 'MASUK' | 'KELUAR'
                      )
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-bold ${
                      editForm.jenis === 'MASUK'
                        ? 'bg-emerald-50/70 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-50/70 border-rose-300 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200'
                    }`}
                  >
                    <option value="MASUK">Pemasukan (+)</option>
                    <option value="KELUAR">Pengeluaran (-)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">
                  {editForm.jenis === 'MASUK'
                    ? 'Kategori Pemasukan'
                    : 'Kategori Pengeluaran'}
                </label>
                <select
                  key={editForm.jenis}
                  disabled={updating}
                  value={editForm.kategori}
                  onChange={(e) =>
                    setEditForm({ ...editForm, kategori: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  {editKategoriOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold block mb-1">Keterangan</label>
                <input
                  required
                  disabled={updating}
                  value={editForm.keterangan}
                  onChange={(e) =>
                    setEditForm({ ...editForm, keterangan: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min={100}
                  required
                  disabled={updating}
                  value={editForm.nominal}
                  onChange={(e) =>
                    setEditForm({ ...editForm, nominal: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>

              <div>
                <label className="font-bold block mb-1">
                  Bukti Transaksi (Wajib){' '}
                  <span className="text-[#D32F2F]">*</span>
                </label>
                <input
                  ref={editFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={updating}
                  onChange={(e) =>
                    validateAndSelectFile(
                      e.target.files?.[0],
                      setEditBuktiFile,
                      editFileInputRef.current
                    )
                  }
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => editFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-red-800 bg-slate-50 dark:bg-red-950/50 font-bold hover:border-[#D32F2F]"
                  >
                    <Paperclip size={13} className="text-[#D32F2F]" />
                    <span>
                      {editBuktiFile || editForm.bukti_url
                        ? 'Ganti File Bukti'
                        : 'Unggah Bukti Wajib'}
                    </span>
                  </button>

                  {editBuktiFile ? (
                    <span className="text-[11px] font-semibold text-emerald-600 truncate max-w-[200px]">
                      {editBuktiFile.name}
                    </span>
                  ) : editForm.bukti_url ? (
                    <a
                      href={editForm.bukti_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D32F2F] hover:underline"
                    >
                      <Eye size={12} />
                      <span>Lihat Bukti Saat Ini</span>
                    </a>
                  ) : (
                    <span className="text-[11px] font-semibold text-amber-600">
                      Wajib unggah bukti transaksi
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-red-900/60 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!canSubmitEdit}
                  className="px-4 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {updating && <Loader2 size={14} className="animate-spin" />}
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Bukti Transaksi */}
      {previewBukti && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewBukti(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#230709] border border-slate-200 dark:border-red-900/70 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-red-900/60 bg-slate-50 dark:bg-red-950/70">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold truncate">
                  Bukti Kas ({previewBukti.jenis}) — {previewBukti.keterangan}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-red-200/75">
                  {previewBukti.tanggal} • {formatRp(previewBukti.nominal)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={previewBukti.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#D32F2F] text-white hover:bg-red-700"
                >
                  <ExternalLink size={13} />
                  <span>Tab Baru</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewBukti(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-red-200 dark:hover:bg-red-900/70"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-900/95 flex items-center justify-center p-3 min-h-[320px]">
              {previewBukti.isPdf ? (
                <iframe
                  src={previewBukti.url}
                  title={`Bukti Kas ${previewBukti.keterangan}`}
                  className="w-full h-[70vh] rounded-lg bg-white"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewBukti.url}
                  alt={`Bukti kas ${previewBukti.keterangan}`}
                  className="max-h-[72vh] w-auto object-contain rounded-lg shadow-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}