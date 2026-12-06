'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileSpreadsheet,
  Printer,
  Filter,
  Loader2,
  Download,
  RefreshCw,
  RotateCcw,
  X,
  BarChart3,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { api, AdminSession, ApiError } from '@/lib/api';
import {
  API_BASE_URL,
  STATUS_COLORS,
  StatusKehadiran,
} from '@/lib/constants';
import { getJwt, clearSession } from '@/lib/auth';
import { formatWitaDate, formatWitaTime } from '@/lib/time-client';
import { OrgLogos } from '@/components/OrgLogos';

interface ReportRow {
  id: string | number;
  waktu_absen?: string | null;
  status_kehadiran?: string | null;
  keterangan?: string | null;
  attendance_sessions?: {
    nama_kegiatan?: string;
    tanggal_kegiatan?: string;
    lokasi?: string;
  } | null;
  members?: {
    nis?: string;
    nama?: string;
    kelas?: string;
    jurusan?: string;
  } | null;
}

const STATUS_FILTER_OPTIONS = [
  'ALL',
  'HADIR',
  'TERLAMBAT',
  'IZIN',
  'SAKIT',
  'ALPA',
] as const;

type StatusFilterType = (typeof STATUS_FILTER_OPTIONS)[number];

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function AdminReportsPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [kelas, setKelas] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('ALL');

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

  useEffect(() => {
    api
      .getAdminSessions()
      .then((res) => setSessions(res.data || []))
      .catch((err: unknown) => {
        handleUnauthorized(err);
      });
  }, [handleUnauthorized]);

  const fetchPreview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminReports({
        startDate,
        endDate,
        sessionId,
        kelas: kelas.trim(),
      });
      setRows((res.data || []) as ReportRow[]);
    } catch (e: unknown) {
      if (handleUnauthorized(e)) return;
      toast.error(getErrorMessage(e, 'Gagal memuat laporan'));
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, sessionId, kelas, handleUnauthorized]);

  useEffect(() => {
    const timer = window.setTimeout(fetchPreview, 250);
    return () => window.clearTimeout(timer);
  }, [fetchPreview]);

  const summary = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        acc.TOTAL += 1;
        const st = (r.status_kehadiran || '').toUpperCase();
        if (st === 'HADIR') acc.HADIR += 1;
        else if (st === 'TERLAMBAT') acc.TERLAMBAT += 1;
        else if (st === 'IZIN') acc.IZIN += 1;
        else if (st === 'SAKIT') acc.SAKIT += 1;
        else if (st === 'ALPA') acc.ALPA += 1;
        return acc;
      },
      { TOTAL: 0, HADIR: 0, TERLAMBAT: 0, IZIN: 0, SAKIT: 0, ALPA: 0 }
    );
  }, [rows]);

  const displayedRows = useMemo(() => {
    if (statusFilter === 'ALL') return rows;
    return rows.filter(
      (r) => (r.status_kehadiran || '').toUpperCase() === statusFilter
    );
  }, [rows, statusFilter]);

  const activeFilterCount = [
    startDate,
    endDate,
    sessionId,
    kelas.trim(),
    statusFilter !== 'ALL' ? statusFilter : '',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setSessionId('');
    setKelas('');
    setStatusFilter('ALL');
  };

  const exportClientXlsx = (todayWita: string) => {
    const sheetRows = displayedRows.map((r, idx) => ({
      No: idx + 1,
      Tanggal: r.attendance_sessions?.tanggal_kegiatan
        ? formatWitaDate(r.attendance_sessions.tanggal_kegiatan)
        : '-',
      Kegiatan: r.attendance_sessions?.nama_kegiatan || '-',
      NIS: r.members?.nis || '-',
      'Nama Anggota': r.members?.nama || '-',
      Kelas: r.members?.kelas || '-',
      'Waktu (WITA)': r.waktu_absen ? formatWitaTime(r.waktu_absen) : '-',
      Status: (r.status_kehadiran || 'HADIR').toUpperCase(),
      Keterangan: r.keterangan || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(sheetRows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 22 },
      { wch: 28 },
      { wch: 14 },
      { wch: 26 },
      { wch: 14 },
      { wch: 14 },
      { wch: 13 },
      { wch: 26 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Laporan Absensi');
    const statusSuffix = statusFilter !== 'ALL' ? `_${statusFilter.toLowerCase()}` : '';
    XLSX.writeFile(wb, `laporan-absensi-pmr${statusSuffix}-${todayWita}.xlsx`);
  };

  const handleDownloadExcel = async () => {
    if (exporting) return;
    setExporting(true);
    const todayWita = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
    }).format(new Date());

    try {
      // Jika filter status spesifik aktif, ekspor langsung dari baris yang tersaring
      if (statusFilter !== 'ALL') {
        exportClientXlsx(todayWita);
        toast.success(
          `File Excel status ${statusFilter} (${displayedRows.length} baris) berhasil diunduh`
        );
        return;
      }

      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (sessionId) qs.set('sessionId', sessionId);
      if (kelas.trim()) qs.set('kelas', kelas.trim());

      const token = getJwt();
      const res = await fetch(
        `${API_BASE_URL}/api/admin/reports/export?${qs.toString()}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      if (res.status === 401) {
        clearSession();
        toast.error('Sesi admin telah berakhir, silakan login kembali.');
        router.replace('/admin/login');
        return;
      }

      if (!res.ok) {
        let msg = 'Gagal mengunduh file Excel';
        try {
          const errJson = await res.json();
          if (errJson?.message) msg = errJson.message;
        } catch {
          // Abaikan jika respons bukan JSON
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-absensi-pmr-${todayWita}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('File Excel (.xlsx) berhasil diunduh');
    } catch (e: unknown) {
      toast.error(getErrorMessage(e, 'Gagal export file Excel'));
    } finally {
      setExporting(false);
    }
  };

  const selectedSession = useMemo(
    () => sessions.find((s) => String(s.id) === String(sessionId)),
    [sessions, sessionId]
  );

  const printedDateLabel = useMemo(() => {
    try {
      return formatWitaDate(new Date());
    } catch {
      return '';
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Kop Laporan Khusus Mode Cetak / PDF */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <div className="flex items-center justify-between gap-4">
          <div className="bg-white p-1.5 rounded-xl">
            <OrgLogos size="md" />
          </div>
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Palang Merah Remaja (PMR) Wira
            </p>
            <h2 className="text-lg font-extrabold text-slate-900">
              SMKN 1 PRINGGABAYA
            </h2>
            <p className="text-[11px] text-slate-500">
              Laporan Rekapitulasi Presensi Anggota
            </p>
          </div>
        </div>
        <div className="mt-3 pt-2 border-t border-slate-300 flex flex-wrap justify-between gap-2 text-[11px] text-slate-700">
          <span>
            Periode:{' '}
            <strong>
              {startDate ? formatWitaDate(startDate) : 'Awal'} s/d{' '}
              {endDate ? formatWitaDate(endDate) : 'Sekarang'}
            </strong>
            {selectedSession
              ? ` • Kegiatan: ${selectedSession.nama_kegiatan}`
              : ''}
            {kelas.trim() ? ` • Kelas: ${kelas.trim()}` : ''}
            {statusFilter !== 'ALL' ? ` • Status: ${statusFilter}` : ''}
          </span>
          <span>Total Data: {displayedRows.length} baris</span>
        </div>
      </div>

      {/* HERO HEADER */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#D32F2F] via-red-700 to-red-950 p-5 sm:p-6 text-white shadow-xl shadow-red-950/20 dark:shadow-black/40 ring-1 ring-white/15 print:hidden">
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
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Rekapitulasi &amp; Pelaporan • PMR Wira</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Laporan Rekap Absensi
            </h1>
            <p className="text-xs sm:text-sm text-white/85 max-w-xl">
              Filter data kehadiran berdasarkan periode, kegiatan, atau kelas, lalu ekspor ke Excel (.xlsx) atau cetak PDF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={fetchPreview}
              title="Muat ulang data laporan"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              disabled={exporting || displayedRows.length === 0}
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 text-white text-xs font-extrabold shadow-md shadow-emerald-950/20 transition"
            >
              {exporting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={15} />
              )}
              <span>{exporting ? 'Menyiapkan Excel...' : 'Export Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              disabled={displayedRows.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] disabled:opacity-50 text-xs font-extrabold shadow-md shadow-black/15 transition"
            >
              <Printer size={15} />
              <span>Cetak / PDF</span>
            </button>
          </div>
        </div>
      </section>

      {/* FILTER PANEL */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3 print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label
              htmlFor="report-start-date"
              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
            >
              Dari Tanggal
            </label>
            <input
              id="report-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            />
          </div>

          <div>
            <label
              htmlFor="report-end-date"
              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
            >
              Sampai Tanggal
            </label>
            <input
              id="report-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            />
          </div>

          <div>
            <label
              htmlFor="report-session-select"
              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
            >
              Kegiatan
            </label>
            <select
              id="report-session-select"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            >
              <option value="">Semua Kegiatan</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.tanggal_kegiatan} — {s.nama_kegiatan}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-kelas-input"
              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
            >
              Kelas
            </label>
            <div className="relative">
              <input
                id="report-kelas-input"
                type="text"
                value={kelas}
                onChange={(e) => setKelas(e.target.value)}
                placeholder="Contoh: XI TJKT 1"
                className="w-full pl-3 pr-7 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
              />
              {kelas && (
                <button
                  type="button"
                  onClick={() => setKelas('')}
                  aria-label="Hapus filter kelas"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="report-status-select"
              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
            >
              Status Kehadiran
            </label>
            <select
              id="report-status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterType)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            >
              <option value="ALL">Semua Status</option>
              <option value="HADIR">HADIR</option>
              <option value="TERLAMBAT">TERLAMBAT</option>
              <option value="IZIN">IZIN</option>
              <option value="SAKIT">SAKIT</option>
              <option value="ALPA">ALPA</option>
            </select>
          </div>
        </div>

        {activeFilterCount > 0 && (
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal size={12} className="text-[#D32F2F] dark:text-red-400" />
              <span>
                Menampilkan hasil laporan ({activeFilterCount} filter aktif).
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

      {/* RINGKASAN STATISTIK CEPAT */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 print:grid-cols-6">
          {[
            {
              key: 'ALL' as const,
              label: 'Total Data',
              value: summary.TOTAL,
              color: 'text-slate-900 dark:text-white',
            },
            {
              key: 'HADIR' as const,
              label: 'Hadir',
              value: summary.HADIR,
              color: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              key: 'TERLAMBAT' as const,
              label: 'Terlambat',
              value: summary.TERLAMBAT,
              color: 'text-amber-600 dark:text-amber-400',
            },
            {
              key: 'IZIN' as const,
              label: 'Izin',
              value: summary.IZIN,
              color: 'text-sky-600 dark:text-sky-400',
            },
            {
              key: 'SAKIT' as const,
              label: 'Sakit',
              value: summary.SAKIT,
              color: 'text-purple-600 dark:text-purple-400',
            },
            {
              key: 'ALPA' as const,
              label: 'Alpa',
              value: summary.ALPA,
              color: 'text-rose-600 dark:text-rose-400',
            },
          ].map((stat) => {
            const isSelected = statusFilter === stat.key;
            return (
              <button
                key={stat.key}
                type="button"
                onClick={() =>
                  setStatusFilter((prev) =>
                    prev === stat.key && stat.key !== 'ALL' ? 'ALL' : stat.key
                  )
                }
                className={`bg-white/95 dark:bg-slate-900/95 rounded-2xl border p-3 text-center transition print:bg-white print:border-slate-300 ${
                  isSelected
                    ? 'border-[#D32F2F] dark:border-red-500 ring-2 ring-[#D32F2F]/25'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/50 dark:hover:border-red-500/60'
                }`}
              >
                <div
                  className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums ${stat.color} print:text-slate-900`}
                >
                  {stat.value}
                </div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 print:text-slate-600">
                  {stat.label}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* PREVIEW DATA: MOBILE CARDS + DESKTOP TABLE */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs print:bg-white print:border-slate-300 print:rounded-none">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs print:hidden">
          <span className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
            <Filter size={14} className="text-[#D32F2F] dark:text-red-400" />
            <span>
              Preview Data ({displayedRows.length}
              {statusFilter !== 'ALL' ? ` dari ${rows.length}` : ''} baris)
            </span>
          </span>
          <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
            <Download size={12} /> Format .xlsx siap unduh
          </span>
        </div>

        {/* TAMPILAN MOBILE (< md, disembunyikan saat cetak) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 print:hidden">
          {loading ? (
            <div className="p-4 space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-950/90 border border-slate-200/60 dark:border-slate-800"
                />
              ))}
            </div>
          ) : displayedRows.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              Tidak ada data kehadiran pada rentang filter ini.
            </div>
          ) : (
            displayedRows.map((r) => {
              const statusUpper = (r.status_kehadiran || 'HADIR').toUpperCase();
              const sessionDate = r.attendance_sessions?.tanggal_kegiatan;
              return (
                <div key={r.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                        {r.members?.nama || '-'}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        NIS: {r.members?.nis || '-'} • {r.members?.kelas || '-'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        STATUS_COLORS[statusUpper as StatusKehadiran] ??
                        'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {statusUpper}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200/60 dark:border-slate-800 px-3 py-2 text-[11px] space-y-0.5">
                    <p className="font-bold text-slate-800 dark:text-slate-200">
                      {r.attendance_sessions?.nama_kegiatan || '-'}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono">
                      {sessionDate ? formatWitaDate(sessionDate) : '-'}
                      {r.waktu_absen ? ` • ${formatWitaTime(r.waktu_absen)} WITA` : ''}
                    </p>
                    {r.keterangan && (
                      <p className="text-slate-600 dark:text-slate-400 pt-0.5">
                        Ket: {r.keterangan}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* TAMPILAN DESKTOP & CETAK (>= md atau print) */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 print:bg-slate-100 print:text-slate-900">
                <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4">Kegiatan</th>
                <th className="py-3 px-4 whitespace-nowrap">NIS</th>
                <th className="py-3 px-4">Nama Anggota</th>
                <th className="py-3 px-4 whitespace-nowrap">Kelas</th>
                <th className="py-3 px-4 whitespace-nowrap">Waktu (WITA)</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs print:divide-slate-200">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3 px-4">
                      <div className="h-4 w-24 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-36 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-16 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-32 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-20 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-16 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-5 w-16 rounded-full bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-24 rounded bg-slate-200/80 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : displayedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-slate-400 dark:text-slate-500"
                  >
                    Tidak ada data kehadiran pada rentang filter ini.
                  </td>
                </tr>
              ) : (
                displayedRows.map((r) => {
                  const statusUpper = (r.status_kehadiran || 'HADIR').toUpperCase();
                  const sessionDate = r.attendance_sessions?.tanggal_kegiatan;
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-red-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300 print:text-slate-900">
                        {sessionDate ? formatWitaDate(sessionDate) : '-'}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-200 print:text-slate-900">
                        {r.attendance_sessions?.nama_kegiatan || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-700 dark:text-slate-300 print:text-slate-900">
                        {r.members?.nis || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white print:text-slate-900">
                        {r.members?.nama || '-'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300 print:text-slate-900">
                        {r.members?.kelas || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-600 dark:text-slate-400 print:text-slate-900">
                        {r.waktu_absen ? formatWitaTime(r.waktu_absen) : '-'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            STATUS_COLORS[statusUpper as StatusKehadiran] ??
                            'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {statusUpper}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-[200px] truncate print:max-w-none print:whitespace-normal print:text-slate-800">
                        {r.keterangan || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Blok Tanda Tangan Pengesahan Khusus Mode Cetak / PDF */}
      <div className="hidden print:grid grid-cols-2 gap-8 pt-8 text-xs text-slate-800">
        <div className="text-center">
          <p>Mengetahui,</p>
          <p className="font-bold">Pembina PMR Wira SMKN 1 Pringgabaya</p>
          <div className="h-16" />
          <p className="font-bold underline">______________________________</p>
          <p className="text-[11px] text-slate-500">NIP.</p>
        </div>
        <div className="text-center">
          <p>Pringgabaya, {printedDateLabel}</p>
          <p className="font-bold">Ketua / Sekretaris PMR Wira</p>
          <div className="h-16" />
          <p className="font-bold underline">______________________________</p>
          <p className="text-[11px] text-slate-500">NIS.</p>
        </div>
      </div>
    </div>
  );
}