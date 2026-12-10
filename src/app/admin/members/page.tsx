'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  UserPlus,
  Upload,
  Download,
  RefreshCw,
  Pencil,
  Trash2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  X,
  RotateCcw,
  Copy,
  FileSpreadsheet,
  Users,
  SlidersHorizontal,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { api, AdminMember, ApiError } from '@/lib/api';
import { clearSession } from '@/lib/auth';
import { MemberFormModal } from '@/components/admin/MemberFormModal';
import { ConfirmModal } from '@/components/admin/ConfirmModal';
import { extractJurusanFromKelas } from '@/lib/jurusan';

type ExtendedAdminMember = AdminMember & {
  jabatan?: string | null;
  jenis_kelamin?: string | null;
  role?: string | null;
};

const DEFAULT_PAGE_LIMIT = 50;
const PAGE_LIMIT_OPTIONS = [
  { label: '15', value: 15 },
  { label: '30', value: 30 },
  { label: '50', value: 50 },
  { label: '100', value: 100 },
  { label: 'Semua (500)', value: 500 },
] as const;

const JABATAN_OPTIONS = [
  'Anggota',
  'Ketua',
  'Wakil Ketua',
  'Sekretaris',
  'Bendahara',
  'Ketua Divisi / Koordinator',
  'Divisi Media',
  'Divisi Perlengkapan',
  'Divisi Humas',
  'Divisi UKS',
  'Divisi Keanggotaan',
] as const;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getCurrentUserRole(): string {
  if (typeof window === 'undefined') return '';
  try {
    for (const key of ['pmr_user', 'user', 'auth_user', 'session_user']) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        const r = parsed?.role || parsed?.user?.role;
        if (typeof r === 'string' && r) return r.toLowerCase();
      }
    }
    const token =
      window.localStorage.getItem('token') ||
      window.localStorage.getItem('pmr_token') ||
      window.localStorage.getItem('access_token');
    if (token && token.split('.').length === 3) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (typeof payload?.role === 'string') return payload.role.toLowerCase();
    }
  } catch {
    // Abaikan error parsing sesi
  }
  return '';
}

function getAuthToken(): string {
  if (typeof window === 'undefined') return '';
  return (
    window.localStorage.getItem('token') ||
    window.localStorage.getItem('pmr_token') ||
    window.localStorage.getItem('access_token') ||
    ''
  );
}

export default function AdminMembersPage() {
  const router = useRouter();
  const [members, setMembers] = useState<ExtendedAdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [updatingJabatanId, setUpdatingJabatanId] = useState<number | null>(null);
  const [currentRole, setCurrentRole] = useState<string>('');

  const [search, setSearch] = useState('');
  const [kelasFilter, setKelasFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [angkatanFilter, setAngkatanFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageLimit, setPageLimit] = useState<number>(DEFAULT_PAGE_LIMIT);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<ExtendedAdminMember | null>(null);

  const [memberToArchive, setMemberToArchive] = useState<AdminMember | null>(null);
  const [archiving, setArchiving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCurrentRole(getCurrentUserRole());
  }, []);

  // Hanya admin dan owner yang bisa menetapkan/mengubah jabatan
  const canManageJabatan =
    currentRole === 'admin' || currentRole === 'owner' || currentRole === '';

  const handleUnauthorized = useCallback(
    (err: unknown): boolean => {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        toast.error('Sesi admin telah berakhir, silakan login kembali.');
        router.replace('/admin/login');
        return true;
      }
      return false;
    },
    [router]
  );

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminMembers({
        page,
        limit: pageLimit,
        search: search.trim(),
        kelas: kelasFilter.trim(),
        status: statusFilter,
        angkatan: angkatanFilter.trim(),
      });
      const fetchedList = (res.data || []) as ExtendedAdminMember[];
      const resolvedTotal =
        typeof res.total === 'number' && res.total >= fetchedList.length
          ? res.total
          : fetchedList.length;
      const resolvedTotalPages = Math.max(
        1,
        res.totalPages || Math.ceil(resolvedTotal / pageLimit) || 1
      );

      setMembers(fetchedList);
      setTotal(resolvedTotal);
      setTotalPages(resolvedTotalPages);
    } catch (e: unknown) {
      if (handleUnauthorized(e)) return;
      toast.error(getErrorMessage(e, 'Gagal memuat data anggota'));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    pageLimit,
    search,
    kelasFilter,
    statusFilter,
    angkatanFilter,
    handleUnauthorized,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(fetchMembers, 250);
    return () => window.clearTimeout(timer);
  }, [fetchMembers]);

  const handleQuickChangeJabatan = async (
    member: ExtendedAdminMember,
    nextJabatan: string
  ) => {
    if (!canManageJabatan) {
      toast.error('Hanya Admin atau Owner yang dapat mengubah jabatan.');
      return;
    }

    const currentJabatan = member.jabatan || 'Anggota';
    if (currentJabatan === nextJabatan) return;

    setUpdatingJabatanId(member.id);
    try {
      const apiClient = api as unknown as {
        updateAdminMemberJabatan?: (id: number, jabatan: string) => Promise<unknown>;
        updateAdminMember?: (id: number, payload: { jabatan: string }) => Promise<unknown>;
      };

      if (typeof apiClient.updateAdminMemberJabatan === 'function') {
        await apiClient.updateAdminMemberJabatan(member.id, nextJabatan);
      } else if (typeof apiClient.updateAdminMember === 'function') {
        await apiClient.updateAdminMember(member.id, { jabatan: nextJabatan });
      } else {
        const baseUrl = (
          process.env.NEXT_PUBLIC_API_URL ||
          process.env.NEXT_PUBLIC_API_BASE_URL ||
          process.env.NEXT_PUBLIC_BACKEND_URL ||
          ''
        ).replace(/\/$/, '');
        const token = getAuthToken();

        const res = await fetch(`${baseUrl}/api/admin/members/${member.id}/jabatan`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ jabatan: nextJabatan }),
        });

        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 401) {
            clearSession();
            router.replace('/admin/login');
            return;
          }
          throw new Error(body?.error || body?.message || 'Gagal memperbarui jabatan');
        }
      }

      setMembers((prev) =>
        prev.map((item) =>
          item.id === member.id ? { ...item, jabatan: nextJabatan } : item
        )
      );
      toast.success(`Jabatan ${member.nama} diubah menjadi ${nextJabatan}`);
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      toast.error(getErrorMessage(err, 'Gagal mengubah jabatan anggota'));
    } finally {
      setUpdatingJabatanId(null);
    }
  };

  const activeFilterCount = [
    search.trim(),
    kelasFilter.trim(),
    statusFilter,
    angkatanFilter.trim(),
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setPage(1);
    setSearch('');
    setKelasFilter('');
    setAngkatanFilter('');
    setStatusFilter('');
  };

  const confirmArchiveMember = async () => {
    if (!memberToArchive) return;
    setArchiving(true);
    try {
      await api.archiveAdminMember(memberToArchive.id);
      toast.success(`Anggota ${memberToArchive.nama} berhasil dinonaktifkan`);
      setMemberToArchive(null);
      fetchMembers();
    } catch (e: unknown) {
      if (handleUnauthorized(e)) return;
      toast.error(getErrorMessage(e, 'Gagal menonaktifkan anggota'));
    } finally {
      setArchiving(false);
    }
  };

  const handleDownloadImportTemplate = () => {
    const sampleRows = [
      {
        NIS: '2401001',
        Nama: 'Contoh Siswa PMR',
        'Jenis Kelamin': 'L',
        Kelas: 'XI TJKT 1',
        Jurusan: 'TJKT',
        Angkatan: '2026',
        Jabatan: 'Anggota',
        'Nomor WhatsApp': '6281234567890',
        Status: 'AKTIF',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 15 },
      { wch: 14 },
      { wch: 14 },
      { wch: 11 },
      { wch: 26 },
      { wch: 18 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Anggota');
    XLSX.writeFile(wb, 'Template_Import_Anggota_PMR.xlsx');
    toast.success('Template Excel berhasil diunduh.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const res = await api.importAdminMembers(file);
      const insertedCount = res.inserted ?? res.imported ?? res.success ?? 0;
      const failedCount = res.failed ?? 0;
      toast.success(
        `Import selesai: ${insertedCount} berhasil, ${failedCount} gagal`
      );
      if (page !== 1) {
        setPage(1);
      } else {
        fetchMembers();
      }
    } catch (err: unknown) {
      if (!handleUnauthorized(err)) {
        toast.error(getErrorMessage(err, 'Gagal mengimpor file CSV/Excel'));
      }
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const firstPage = await api.getAdminMembers({
        page: 1,
        limit: 500,
        search: search.trim(),
        kelas: kelasFilter.trim(),
        status: statusFilter,
        angkatan: angkatanFilter.trim(),
      });

      const list = [...((firstPage.data || []) as ExtendedAdminMember[])];
      const maxPages = Math.max(1, firstPage.totalPages || 1);

      for (let p = 2; p <= maxPages; p++) {
        const nextRes = await api.getAdminMembers({
          page: p,
          limit: 500,
          search: search.trim(),
          kelas: kelasFilter.trim(),
          status: statusFilter,
          angkatan: angkatanFilter.trim(),
        });
        if (nextRes.data?.length) {
          list.push(...(nextRes.data as ExtendedAdminMember[]));
        }
      }

      if (list.length === 0) {
        toast.error('Tidak ada data anggota untuk diekspor.');
        return;
      }

      const rows = list.map((m, idx) => {
        const rawJurusan =
          m.jurusan && m.jurusan.trim() !== '' && m.jurusan.trim() !== '-'
            ? m.jurusan
            : m.kelas;
        const displayJurusan = extractJurusanFromKelas(rawJurusan) || '-';

        return {
          No: idx + 1,
          NIS: m.nis,
          'Nama Lengkap': m.nama,
          'Jenis Kelamin': m.jenis_kelamin || '-',
          Kelas: m.kelas,
          Jurusan: displayJurusan,
          Angkatan: m.angkatan || '-',
          Jabatan: m.jabatan || 'Anggota',
          Role: (m.role || 'anggota').toUpperCase(),
          'Nomor WhatsApp': m.nomor_whatsapp || '-',
          'Sync Bot (LID)': m.lid ? 'Tertaut' : 'Belum Chat Bot',
          'Status Anggota': m.status_anggota || 'NONAKTIF',
        };
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 14 },
        { wch: 28 },
        { wch: 14 },
        { wch: 14 },
        { wch: 16 },
        { wch: 11 },
        { wch: 26 },
        { wch: 12 },
        { wch: 18 },
        { wch: 16 },
        { wch: 15 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Data Anggota PMR');
      const dateStr = new Date().toISOString().slice(0, 10);
      const statusSuffix = statusFilter ? `_${statusFilter}` : '';
      XLSX.writeFile(wb, `Data_Anggota_PMR_Wira${statusSuffix}_${dateStr}.xlsx`);
      toast.success(`Berhasil mengekspor ${list.length} data anggota (.xlsx).`);
    } catch (err: unknown) {
      if (!handleUnauthorized(err)) {
        toast.error(getErrorMessage(err, 'Gagal mengekspor data anggota'));
      }
    } finally {
      setExporting(false);
    }
  };

  const handleCopyPhone = async (phone?: string | null) => {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(phone);
      toast.success(`Nomor ${phone} disalin`);
    } catch {
      toast.error('Gagal menyalin nomor WhatsApp');
    }
  };

  const renderStatusBadge = (status?: string | null) => {
    const upper = (status || '').toUpperCase();
    if (upper === 'AKTIF') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/60">
          AKTIF
        </span>
      );
    }
    if (upper === 'ALUMNI') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/60">
          ALUMNI
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
        {upper || 'NONAKTIF'}
      </span>
    );
  };

  const renderRoleBadge = (role?: string | null) => {
    const upper = (role || '').toUpperCase();
    if (!upper || upper === 'ANGGOTA') return null;

    const style =
      upper === 'OWNER'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/60'
        : upper === 'ADMIN'
          ? 'bg-red-50 text-[#D32F2F] border-red-200 dark:bg-red-950/80 dark:text-red-300 dark:border-red-800/60'
          : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/80 dark:text-sky-300 dark:border-sky-800/60';

    return (
      <span
        className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${style}`}
      >
        {upper}
      </span>
    );
  };

  const renderJabatanControl = (m: ExtendedAdminMember) => {
    const currentVal = m.jabatan && m.jabatan.trim() ? m.jabatan.trim() : 'Anggota';
    const isCustomOption = !(JABATAN_OPTIONS as readonly string[]).includes(currentVal);
    const isBusy = updatingJabatanId === m.id;

    if (!canManageJabatan) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 text-[#D32F2F] border border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800/60">
          <ShieldCheck size={12} />
          {currentVal}
        </span>
      );
    }

    return (
      <div className="inline-flex items-center gap-1.5">
        <select
          aria-label={`Jabatan ${m.nama}`}
          disabled={isBusy}
          value={currentVal}
          onChange={(e) => handleQuickChangeJabatan(m, e.target.value)}
          className="max-w-[205px] px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-white dark:bg-slate-950 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] disabled:opacity-50 transition"
        >
          {isCustomOption && (
            <option value={currentVal}>{currentVal}</option>
          )}
          {JABATAN_OPTIONS.map((jab) => (
            <option key={jab} value={jab}>
              {jab}
            </option>
          ))}
        </select>
        {isBusy && <Loader2 size={13} className="animate-spin text-[#D32F2F]" />}
      </div>
    );
  };

  const startItem = total === 0 ? 0 : (page - 1) * pageLimit + 1;
  const endItem = Math.min(page * pageLimit, total);

  return (
    <div className="space-y-5">
      {/* HERO HEADER */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#D32F2F] via-red-700 to-red-950 p-5 sm:p-6 text-white shadow-xl shadow-red-950/20 dark:shadow-black/40 ring-1 ring-white/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 -right-14 h-44 w-44 rounded-full bg-white/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-12 h-40 w-40 rounded-full bg-rose-400/20 blur-2xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white/95">
              <Users className="h-3.5 w-3.5" />
              <span>Manajemen Keanggotaan • PMR Wira</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Data Anggota PMR
            </h1>
            <p className="text-xs sm:text-sm text-white/85">
              Total terdaftar:{' '}
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-black/20 border border-white/15 font-mono font-extrabold text-white">
                {total}
              </span>{' '}
              anggota unit SMKN 1 Pringgabaya
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={fetchMembers}
              title="Muat ulang data & status LID"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              disabled={exporting || total === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              {exporting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadImportTemplate}
              title="Unduh format kolom Excel untuk import"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white transition"
            >
              <FileSpreadsheet size={14} className="text-emerald-300" />
              <span className="hidden md:inline">Template</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              {importing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Upload size={14} />
              )}
              <span>Import CSV / Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] text-xs font-extrabold shadow-md shadow-black/15 transition"
            >
              <UserPlus size={15} />
              <span>Tambah Anggota</span>
            </button>
          </div>
        </div>
      </section>

      {/* FILTER BAR */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Cari NIS, Nama, atau No. WA..."
              className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setSearch('');
                }}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <input
            type="text"
            value={kelasFilter}
            onChange={(e) => {
              setPage(1);
              setKelasFilter(e.target.value);
            }}
            placeholder="Filter Kelas (mis: XI TJKT 1)"
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
          />

          <input
            type="number"
            value={angkatanFilter}
            onChange={(e) => {
              setPage(1);
              setAngkatanFilter(e.target.value);
            }}
            placeholder="Angkatan (mis: 2026)"
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            aria-label="Filter Status Anggota"
            className="px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
          >
            <option value="">Semua Status</option>
            <option value="AKTIF">AKTIF</option>
            <option value="NONAKTIF">NONAKTIF</option>
            <option value="ALUMNI">ALUMNI</option>
          </select>
        </div>

        {activeFilterCount > 0 && (
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal size={12} className="text-[#D32F2F] dark:text-red-400" />
              <span>
                Menampilkan hasil penyaringan ({activeFilterCount} filter aktif).
              </span>
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
            >
              <RotateCcw size={12} />
              <span>Reset Filter</span>
            </button>
          </div>
        )}
      </div>

      {/* DATA VIEW: MOBILE CARDS + DESKTOP TABLE */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
        {/* TAMPILAN MOBILE (< md) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div className="p-4 space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-950/90 border border-slate-200/60 dark:border-slate-800"
                />
              ))}
            </div>
          ) : members.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              Tidak ada data anggota yang sesuai filter.
            </div>
          ) : (
            members.map((m) => {
              const rawJurusan =
                m.jurusan && m.jurusan.trim() !== '' && m.jurusan.trim() !== '-'
                  ? m.jurusan
                  : m.kelas;
              const displayJurusan = extractJurusanFromKelas(rawJurusan) || '-';

              return (
                <div key={m.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-y-1">
                        <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                          {m.nama}
                        </span>
                        {renderRoleBadge(m.role)}
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        NIS: {m.nis} • {m.kelas} ({displayJurusan})
                      </p>
                    </div>
                    <div className="shrink-0">{renderStatusBadge(m.status_anggota)}</div>
                  </div>

                  {/* Pengaturan Jabatan (Mobile) */}
                  <div className="flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-800">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      Jabatan:
                    </span>
                    {renderJabatanControl(m)}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Angkatan <b className="text-slate-700 dark:text-slate-300">{m.angkatan || '-'}</b>
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        m.lid
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {m.lid ? (
                        <>
                          <CheckCircle2 size={11} /> LID Tertaut
                        </>
                      ) : (
                        <>
                          <XCircle size={11} /> Belum Chat Bot
                        </>
                      )}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <span>{m.nomor_whatsapp || '-'}</span>
                      {m.nomor_whatsapp && (
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(m.nomor_whatsapp)}
                          title="Salin nomor WhatsApp"
                          className="p-1 rounded-md text-slate-400 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
                        >
                          <Copy size={12} />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMember({
                            ...m,
                            jurusan: displayJurusan === '-' ? '' : displayJurusan,
                            jabatan: m.jabatan || 'Anggota',
                          });
                          setModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/70 dark:text-amber-300 dark:hover:bg-amber-900/70 text-[11px] font-bold transition"
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>
                      {m.status_anggota === 'AKTIF' && (
                        <button
                          type="button"
                          onClick={() => setMemberToArchive(m)}
                          aria-label="Nonaktifkan Anggota"
                          className="p-1.5 rounded-lg bg-red-50 text-[#D32F2F] hover:bg-red-100 dark:bg-red-950/70 dark:text-red-300 dark:hover:bg-red-900/70 transition"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* TAMPILAN DESKTOP (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <th className="py-3.5 px-4 whitespace-nowrap">NIS</th>
                <th className="py-3.5 px-4">Nama</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Kelas</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Jurusan</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Jabatan</th>
                <th className="py-3.5 px-4 whitespace-nowrap">No. WA &amp; Sync</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-20 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-4 space-y-1.5">
                      <div className="h-4 w-40 rounded bg-slate-200/80 dark:bg-slate-800" />
                      <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800/60" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-20 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-16 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-7 w-36 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-4 space-y-1.5">
                      <div className="h-4 w-28 rounded bg-slate-200/80 dark:bg-slate-800" />
                      <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800/60" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-5 w-16 rounded-full bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-block h-7 w-16 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : members.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-slate-400 dark:text-slate-500"
                  >
                    Tidak ada data anggota yang sesuai filter.
                  </td>
                </tr>
              ) : (
                members.map((m) => {
                  const rawJurusan =
                    m.jurusan && m.jurusan.trim() !== '' && m.jurusan.trim() !== '-'
                      ? m.jurusan
                      : m.kelas;
                  const displayJurusan = extractJurusanFromKelas(rawJurusan) || '-';

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-red-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {m.nis}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center flex-wrap">
                          <span>{m.nama}</span>
                          {renderRoleBadge(m.role)}
                        </div>
                        <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-400 mt-0.5">
                          Angkatan {m.angkatan || '-'}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {m.kelas}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {displayJurusan}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {renderJabatanControl(m)}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                          <span>{m.nomor_whatsapp || '-'}</span>
                          {m.nomor_whatsapp && (
                            <button
                              type="button"
                              onClick={() => handleCopyPhone(m.nomor_whatsapp)}
                              title="Salin nomor WhatsApp"
                              className="p-1 rounded text-slate-400 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
                            >
                              <Copy size={11} />
                            </button>
                          )}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-sans font-medium ${
                            m.lid
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {m.lid ? (
                            <>
                              <CheckCircle2 size={10} /> LID Tertaut
                            </>
                          ) : (
                            <>
                              <XCircle size={10} /> Belum Chat Bot
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {renderStatusBadge(m.status_anggota)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMember({
                                ...m,
                                jurusan: displayJurusan === '-' ? '' : displayJurusan,
                                jabatan: m.jabatan || 'Anggota',
                              });
                              setModalOpen(true);
                            }}
                            className="p-2 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/70 dark:text-amber-300 dark:hover:bg-amber-900/70 transition"
                            title="Edit Anggota"
                          >
                            <Pencil size={14} />
                          </button>
                          {m.status_anggota === 'AKTIF' && (
                            <button
                              type="button"
                              onClick={() => setMemberToArchive(m)}
                              className="p-2 rounded-lg bg-red-50 text-[#D32F2F] hover:bg-red-100 dark:bg-red-950/70 dark:text-red-300 dark:hover:bg-red-900/70 transition"
                              title="Nonaktifkan Anggota"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
            <span>
              Menampilkan <b className="text-slate-800 dark:text-slate-200">{startItem}</b>–
              <b className="text-slate-800 dark:text-slate-200">{endItem}</b> dari{' '}
              <b className="text-slate-800 dark:text-slate-200">{total}</b> anggota
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">•</span>
            <label className="inline-flex items-center gap-1.5">
              <span>Per hal:</span>
              <select
                aria-label="Jumlah anggota per halaman"
                value={pageLimit}
                disabled={loading}
                onChange={(e) => {
                  setPage(1);
                  setPageLimit(Number(e.target.value));
                }}
                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D32F2F] transition"
              >
                {PAGE_LIMIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
              Hal. {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
              aria-label="Halaman sebelumnya"
              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] hover:text-[#D32F2F] dark:hover:text-red-400 disabled:opacity-40 transition"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              aria-label="Halaman berikutnya"
              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] hover:text-[#D32F2F] dark:hover:text-red-400 disabled:opacity-40 transition"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Modal Tambah / Edit */}
      <MemberFormModal
        open={modalOpen}
        member={editingMember}
        onClose={() => setModalOpen(false)}
        onSuccess={fetchMembers}
      />

      {/* Modal Konfirmasi Nonaktifkan Anggota */}
      <ConfirmModal
        open={Boolean(memberToArchive)}
        title="Nonaktifkan Anggota PMR?"
        detailBadge={
          memberToArchive
            ? `${memberToArchive.nama} • NIS: ${memberToArchive.nis} (${memberToArchive.kelas})`
            : undefined
        }
        description="Status anggota ini akan diubah menjadi NONAKTIF dan tidak akan muncul dalam daftar absensi aktif berikutnya. Riwayat absensi lama tetap tersimpan aman."
        confirmText="Ya, Nonaktifkan"
        loading={archiving}
        onConfirm={confirmArchiveMember}
        onClose={() => setMemberToArchive(null)}
      />
    </div>
  );
}