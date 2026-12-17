'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CalendarCheck2,
  Calendar,
  MapPin,
  QrCode,
  Clock,
  TrendingUp,
  Filter,
  Search,
  Download,
  FilePlus2,
  ReceiptText,
  Info,
  ChevronDown,
  X,
  RefreshCw,
  RotateCcw,
  GraduationCap,
  ShieldCheck,
  Award,
  IdCard,
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { api, HistoryResponse, ProfileResponse, ApiError } from '@/lib/api';
import { isLoggedIn, clearSession, getUser, saveSession, getJwt } from '@/lib/auth';
import { formatWitaDateTime } from '@/lib/time-client';
import { formatKelasJurusan } from '@/lib/jurusan';
import { STATUS_COLORS, StatusKehadiran } from '@/lib/constants';

function readJwtClaims(token?: string | null): {
  status_anggota?: string;
  role?: string;
} {
  if (!token) return {};
  try {
    const parts = token.split('.');
    if (parts.length < 2) return {};
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    return {
      status_anggota: json?.status_anggota
        ? String(json.status_anggota).trim().toUpperCase()
        : undefined,
      role: json?.role ? String(json.role).trim().toLowerCase() : undefined,
    };
  } catch {
    return {};
  }
}

// Mapping class statis agar aman saat Tailwind production build + Dark Mode
const SUMMARY_STYLES = [
  {
    key: 'HADIR',
    label: 'Hadir',
    card: 'bg-emerald-50/90 border-emerald-200/80 dark:bg-emerald-950/35 dark:border-emerald-800/60',
    activeRing: 'ring-2 ring-emerald-500 shadow-sm',
    count: 'text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  {
    key: 'TERLAMBAT',
    label: 'Terlambat',
    card: 'bg-amber-50/90 border-amber-200/80 dark:bg-amber-950/35 dark:border-amber-800/60',
    activeRing: 'ring-2 ring-amber-500 shadow-sm',
    count: 'text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  {
    key: 'IZIN',
    label: 'Izin',
    card: 'bg-sky-50/90 border-sky-200/80 dark:bg-sky-950/35 dark:border-sky-800/60',
    activeRing: 'ring-2 ring-sky-500 shadow-sm',
    count: 'text-sky-600 dark:text-sky-400',
    dot: 'bg-sky-500',
  },
  {
    key: 'SAKIT',
    label: 'Sakit',
    card: 'bg-purple-50/90 border-purple-200/80 dark:bg-purple-950/35 dark:border-purple-800/60',
    activeRing: 'ring-2 ring-purple-500 shadow-sm',
    count: 'text-purple-600 dark:text-purple-400',
    dot: 'bg-purple-500',
  },
  {
    key: 'ALPA',
    label: 'Alpa',
    card: 'bg-red-50/90 border-red-200/80 dark:bg-red-950/40 dark:border-red-800/60',
    activeRing: 'ring-2 ring-red-500 shadow-sm',
    count: 'text-red-600 dark:text-red-400',
    dot: 'bg-red-500',
  },
  {
    key: 'TOTAL',
    label: 'Total Sesi',
    card: 'bg-white/95 border-slate-200/90 dark:bg-slate-900 dark:border-slate-800',
    activeRing: 'ring-2 ring-[#D32F2F] dark:ring-red-500 shadow-sm',
    count: 'text-slate-900 dark:text-white',
    dot: 'bg-[#D32F2F]',
  },
] as const;

const STATUS_LEFT_ACCENT: Record<string, string> = {
  HADIR: 'border-l-emerald-500',
  TERLAMBAT: 'border-l-amber-500',
  IZIN: 'border-l-sky-500',
  SAKIT: 'border-l-purple-500',
  ALPA: 'border-l-red-500',
};

const FILTER_TABS = ['SEMUA', 'HADIR', 'TERLAMBAT', 'IZIN', 'SAKIT', 'ALPA'] as const;

function getWitaYearMonth(isoOrDate?: string | null): string {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
    return isoOrDate.trim().slice(0, 7);
  }
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoOrDate.slice(0, 7);
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(parsed);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    // Fallback jika Intl timezone tidak tersedia
  }
  return isoOrDate.slice(0, 7);
}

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

function formatSessionDateWita(dateStr?: string | null): string {
  if (!dateStr) return 'Tercatat otomatis oleh sistem';
  const clean = String(dateStr).slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export default function HistoryPage() {
  const router = useRouter();
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<(typeof FILTER_TABS)[number]>('SEMUA');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterBulan, setFilterBulan] = useState('');
  const [showStatusGuide, setShowStatusGuide] = useState(false);
  const [showKtaModal, setShowKtaModal] = useState(false);

  const loadHistory = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const [historyRes, profileRes] = await Promise.allSettled([
          api.getHistory(),
          api.getProfile(),
        ]);

        if (historyRes.status === 'rejected') {
          const err = historyRes.reason;
          if (err instanceof ApiError && err.status === 401) {
            clearSession();
            toast.error('Sesi login telah berakhir, silakan masuk kembali.');
            router.replace('/absensi/login');
            return;
          }
          toast.error(err?.message || 'Gagal memuat riwayat absensi');
        } else {
          setHistory(historyRes.value);
        }

        if (profileRes.status === 'fulfilled') {
          const prof = profileRes.value;
          setProfile(prof);

          const jwt = getJwt();
          const existingUser = getUser();
          if (jwt && existingUser) {
            saveSession(jwt, {
              ...existingUser,
              nama: prof.nama || existingUser.nama,
              ...(prof.kelas ? { kelas: prof.kelas } : {}),
              ...(prof.jenis_kelamin ? { jenis_kelamin: prof.jenis_kelamin } : {}),
              ...(prof.jabatan ? { jabatan: prof.jabatan } : {}),
              ...((prof as { status_anggota?: string }).status_anggota
                ? { status_anggota: (prof as { status_anggota?: string }).status_anggota }
                : {}),
              ...((prof as { role?: string }).role
                ? { role: (prof as { role?: string }).role }
                : {}),
            } as any);
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router]
  );

  useEffect(() => {
    if (!isLoggedIn()) {
      router.replace('/absensi/login');
      return;
    }

    loadHistory();
  }, [router, loadHistory]);

  const { memberStatus, memberRole, isAlumniExempt } = useMemo(() => {
    const existingUser = getUser() as {
      status_anggota?: string;
      role?: string;
    } | null;
    const claims = readJwtClaims(getJwt());

    const resolvedStatus = String(
      (profile as { status_anggota?: string } | null)?.status_anggota ||
        existingUser?.status_anggota ||
        claims.status_anggota ||
        'AKTIF'
    )
      .trim()
      .toUpperCase();

    const resolvedRole = String(
      (profile as { role?: string } | null)?.role ||
        existingUser?.role ||
        claims.role ||
        'anggota'
    )
      .trim()
      .toLowerCase();

    return {
      memberStatus: resolvedStatus,
      memberRole: resolvedRole,
      isAlumniExempt: resolvedStatus === 'ALUMNI',
    };
  }, [profile]);

  const filteredData = useMemo(() => {
    if (!history) return [];
    const q = searchQuery.toLowerCase().trim();

    return history.data.filter((item) => {
      const matchStatus =
        activeFilter === 'SEMUA' ||
        item.status_kehadiran?.toUpperCase() === activeFilter;

      const sessionTanggal = (
        item.attendance_sessions as { tanggal_kegiatan?: string } | undefined
      )?.tanggal_kegiatan;
      const itemYearMonth =
        getWitaYearMonth(sessionTanggal) || getWitaYearMonth(item.waktu_absen);
      const matchMonth = !filterBulan || itemYearMonth === filterBulan;

      const kegiatan = (item.attendance_sessions?.nama_kegiatan || '').toLowerCase();
      const lokasi = (item.attendance_sessions?.lokasi || '').toLowerCase();
      const ket = ((item as { keterangan?: string | null }).keterangan || '').toLowerCase();
      const matchSearch =
        !q || kegiatan.includes(q) || lokasi.includes(q) || ket.includes(q);

      return matchStatus && matchMonth && matchSearch;
    });
  }, [history, activeFilter, filterBulan, searchQuery]);

  const { attendanceRate, presentCount, totalCount, poinKeaktifan, predikatKeaktifan } =
    useMemo(() => {
      if (!history || !history.summary.TOTAL) {
        return {
          attendanceRate: 0,
          presentCount: 0,
          totalCount: 0,
          poinKeaktifan: 0,
          predikatKeaktifan: 'Anggota Terdaftar',
        };
      }
      const hadir = history.summary.HADIR ?? 0;
      const terlambat = history.summary.TERLAMBAT ?? 0;
      const izinSakit = (history.summary.IZIN ?? 0) + (history.summary.SAKIT ?? 0);
      const alfa = history.summary.ALPA ?? 0;
      const present = hadir + terlambat;
      const total = history.summary.TOTAL;
      const rate = Math.round((present / total) * 100);
      const poin = Math.max(
        0,
        hadir * 10 + terlambat * 7 + izinSakit * 4 - alfa * 5
      );
      const predikat =
        rate >= 85
          ? 'Sangat Aktif • Layak Pelantikan'
          : rate >= 70
            ? 'Aktif • Memenuhi Syarat'
            : 'Perlu Peningkatan Kehadiran';

      return {
        attendanceRate: rate,
        presentCount: present,
        totalCount: total,
        poinKeaktifan: poin,
        predikatKeaktifan: predikat,
      };
    }, [history]);

  const hasActiveFilters =
    activeFilter !== 'SEMUA' || searchQuery.trim() !== '' || filterBulan !== '';

  const resetAllFilters = () => {
    setActiveFilter('SEMUA');
    setSearchQuery('');
    setFilterBulan('');
  };

  const handleCardFilter = (key: (typeof SUMMARY_STYLES)[number]['key']) => {
    if (key === 'TOTAL') {
      setActiveFilter('SEMUA');
      return;
    }
    setActiveFilter((prev) => (prev === key ? 'SEMUA' : key));
  };

  const handleExportExcel = () => {
    if (filteredData.length === 0) {
      toast.error('Tidak ada data riwayat absensi untuk diekspor.');
      return;
    }

    const rows = filteredData.map((item, idx) => {
      const sessionTanggal = (
        item.attendance_sessions as { tanggal_kegiatan?: string } | undefined
      )?.tanggal_kegiatan;

      return {
        No: idx + 1,
        'Nama Kegiatan': item.attendance_sessions?.nama_kegiatan ?? 'Kegiatan PMR',
        Lokasi: item.attendance_sessions?.lokasi ?? '-',
        'Waktu Absen (WITA)': item.waktu_absen
          ? formatWitaDateTime(item.waktu_absen)
          : formatSessionDateWita(sessionTanggal),
        'Status Kehadiran': item.status_kehadiran,
        Keterangan: (item as { keterangan?: string | null }).keterangan || '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 30 },
      { wch: 22 },
      { wch: 22 },
      { wch: 18 },
      { wch: 28 },
    ];

    const currentUser = getUser();
    const rawName = profile?.nama || currentUser?.nama || 'Anggota';
    const safeMemberName = rawName.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Riwayat Absensi');
    const suffix = filterBulan || getTodayWitaDate();
    XLSX.writeFile(wb, `Rekap_Absensi_PMR_${safeMemberName}_${suffix}.xlsx`);
    toast.success('Rekap Absensi (.xlsx) berhasil diunduh.');
  };

  const buildReceiptHref = (item: HistoryResponse['data'][number]): string => {
    const currentUser = getUser() as {
      nama?: string;
      kelas?: string;
      jenis_kelamin?: string;
    } | null;
    const session = item.attendance_sessions as
      | {
          nama_kegiatan?: string;
          lokasi?: string;
          tanggal_kegiatan?: string;
        }
      | undefined;

    const qs = new URLSearchParams({
      nama: profile?.nama || currentUser?.nama || 'Anggota PMR',
      kelas: profile?.kelas || currentUser?.kelas || '-',
      jk: profile?.jenis_kelamin || currentUser?.jenis_kelamin || '-',
      kegiatan: session?.nama_kegiatan || 'Kegiatan PMR',
      waktu: item.waktu_absen || '',
      status: (item.status_kehadiran || 'HADIR').toUpperCase(),
    });

    if (session?.lokasi) qs.set('lokasi', session.lokasi);
    if (session?.tanggal_kegiatan) qs.set('tanggal', session.tanggal_kegiatan);

    return `/absensi/result?${qs.toString()}`;
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-40 bg-slate-200/80 dark:bg-slate-800 rounded-3xl" />
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="h-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800"
            />
          ))}
        </div>
        <div className="h-10 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800" />
        <div className="space-y-2.5">
          <div className="h-24 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800" />
          <div className="h-24 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800" />
        </div>
      </div>
    );
  }

  const rateBarColor =
    attendanceRate >= 85
      ? 'bg-emerald-400'
      : attendanceRate >= 70
        ? 'bg-amber-400'
        : 'bg-rose-300';

  const currentUserObj = getUser() as {
    member_id?: string | number;
    nama?: string;
    nis?: string;
    kelas?: string;
    jabatan?: string;
  } | null;
  const profExtra = profile as (ProfileResponse & {
    id?: string | number;
    nis?: string;
  }) | null;

  const memberNamaVal = profile?.nama || currentUserObj?.nama || 'Anggota PMR';
  const memberNisVal = profExtra?.nis || currentUserObj?.nis || '-';
  const memberKelasVal = profile
    ? formatKelasJurusan(profile.kelas, profile.jurusan)
    : currentUserObj?.kelas || '-';
  const ktaQrPayload = JSON.stringify({
    unit: 'PMR-WIRA-SMKN1-PGB',
    member_id: profExtra?.id ?? currentUserObj?.member_id ?? '-',
    nis: memberNisVal,
    nama: memberNamaVal,
  });
  const ktaQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    ktaQrPayload
  )}`;

  return (
    <div className="space-y-5">
      {/* Header + Tingkat Kehadiran + Aksi Cepat */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#D32F2F] via-red-700 to-red-950 p-5 sm:p-6 text-white shadow-xl shadow-red-950/20 dark:shadow-black/40 ring-1 ring-white/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-white/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-10 w-36 h-36 rounded-full bg-rose-400/20 blur-2xl"
        />

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white/95">
              <CalendarCheck2 size={11} />
              <span>Rekap Presensi Pribadi</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Riwayat Absensi
            </h2>
            <p className="text-xs text-white/85">
              {isAlumniExempt
                ? 'Akun berstatus Alumni • Dikecualikan dari kewajiban presensi aktif'
                : history?.data.length
                  ? `Total ${history.data.length} kegiatan PMR tercatat`
                  : 'Belum ada sesi latihan atau kegiatan yang tercatat'}
            </p>
          </div>

          {!isAlumniExempt && history && totalCount > 0 && (
            <div className="bg-black/20 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 text-left sm:text-right shrink-0 min-w-[144px]">
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-200">
                <TrendingUp size={12} />
                <span>Tingkat Kehadiran</span>
              </div>
              <div className="flex sm:justify-end items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-extrabold font-mono tabular-nums">
                  {attendanceRate}%
                </span>
                <span className="text-[11px] text-white/75 font-medium">
                  ({presentCount}/{totalCount})
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${rateBarColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, attendanceRate))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Bar Tombol Aksi Cepat */}
        <div className="relative mt-4 pt-3.5 border-t border-white/15 flex flex-wrap items-center gap-2">
          {!isAlumniExempt && memberStatus === 'AKTIF' ? (
            <>
              <Link
                href="/absensi/scan"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] text-xs font-extrabold shadow-sm transition"
              >
                <QrCode size={14} />
                <span>Scan QR</span>
              </Link>
              <Link
                href="/absensi/izin"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 active:scale-[0.98] text-white text-xs font-bold border border-white/20 transition"
              >
                <FilePlus2 size={14} />
                <span>Ajukan Izin</span>
              </Link>
            </>
          ) : (
            (memberRole === 'admin' || memberRole === 'owner') && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] text-xs font-extrabold shadow-sm transition"
              >
                <ShieldCheck size={14} />
                <span>Buka Dashboard Admin</span>
              </Link>
            )
          )}

          <button
            type="button"
            onClick={() => setShowKtaModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 text-xs font-extrabold border border-amber-300/40 transition"
          >
            <IdCard size={14} />
            <span>KTA QR</span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => loadHistory(true)}
              disabled={refreshing}
              title="Muat ulang riwayat absensi"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>

            {history && history.data.length > 0 && (
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition"
              >
                <Download size={14} />
                <span className="hidden sm:inline">Unduh Excel</span>
                <span className="sm:hidden">.xlsx</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Banner Informasi Pengecualian Alumni */}
      {isAlumniExempt && (
        <div className="rounded-3xl bg-white/95 dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 p-4 sm:p-5 flex items-start gap-3.5 shadow-2xs">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-300">
            <GraduationCap size={20} />
          </div>
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-extrabold text-slate-900 dark:text-white">
              Status Keanggotaan: ALUMNI (Dikecualikan dari Absensi)
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Akun Anda tidak diwajibkan melakukan pemindaian QR kehadiran maupun
              pengajuan izin, serta tidak akan tercatat <strong>ALPA</strong> pada sesi baru.
            </p>
          </div>
        </div>
      )}

      {/* A.2 Kartu Poin Keaktifan & Predikat Pelantikan */}
      {history && !isAlumniExempt && totalCount > 0 && (
        <div className="rounded-2xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Award size={18} />
            </div>
            <div>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                Poin Keaktifan:{' '}
                <span className="text-[#D32F2F] dark:text-red-400">
                  {poinKeaktifan} pts
                </span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {predikatKeaktifan} (Syarat pelantikan min. 85%)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowKtaModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-300 border border-red-200/70 dark:border-red-900/60 text-[11px] font-extrabold hover:bg-[#D32F2F] hover:text-white transition"
          >
            <IdCard size={13} />
            <span>Lihat KTA Digital</span>
          </button>
        </div>
      )}

      {/* Ringkasan Statistik (Klik kartu untuk filter cepat) */}
      {history && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {SUMMARY_STYLES.map(({ key, label, card, activeRing, count, dot }) => {
              const isSelected =
                (key === 'TOTAL' && activeFilter === 'SEMUA') ||
                activeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleCardFilter(key)}
                  className={`${card} ${
                    isSelected ? activeRing : ''
                  } backdrop-blur-sm border rounded-2xl p-3 text-center shadow-2xs transition-all hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer`}
                >
                  <div
                    className={`text-xl sm:text-2xl font-extrabold font-mono tabular-nums ${count}`}
                  >
                    {history.summary[key as keyof typeof history.summary] ?? 0}
                  </div>
                  <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                    <span>{label}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Info Cara Kerja Terlambat & Alpa (Collapsible) */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowStatusGuide((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <Info size={13} />
              <span>Cara pencatatan Terlambat &amp; Alpa</span>
              <ChevronDown
                size={13}
                className={`transition-transform duration-200 ${
                  showStatusGuide ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {showStatusGuide && (
            <div className="rounded-2xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2 shadow-2xs">
              <p>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  Terlambat:
                </span>{' '}
                Tercatat otomatis apabila Anda melakukan Scan QR melewati batas waktu toleransi yang ditetapkan panitia setelah kegiatan dimulai.
              </p>
              <p>
                <span className="font-bold text-red-600 dark:text-red-400">
                  Alpa:
                </span>{' '}
                Tercatat otomatis untuk anggota berstatus <strong>AKTIF</strong> ketika sesi kegiatan ditutup tanpa pemindaian QR maupun pengajuan Izin/Sakit yang disetujui pengurus (akun <strong>ALUMNI</strong> dikecualikan).
              </p>
            </div>
          )}
        </div>
      )}

      {/* Filter Pills + Pencarian + Filter Bulan */}
      {history && history.data.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 mr-1 shrink-0">
              <Filter size={12} />
            </span>
            {FILTER_TABS.map((tab) => {
              const isActive = activeFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveFilter(tab)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shrink-0 ${
                    isActive
                      ? 'bg-[#D32F2F] text-white shadow-xs shadow-red-600/20'
                      : 'bg-white/95 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/50 dark:hover:border-red-500/60 hover:text-[#D32F2F] dark:hover:text-red-400'
                  }`}
                >
                  {tab === 'SEMUA'
                    ? 'Semua'
                    : tab.charAt(0) + tab.slice(1).toLowerCase()}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 text-xs">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama kegiatan, lokasi, atau catatan..."
                className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/30 focus:border-[#D32F2F] transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 sm:flex-initial">
                <Calendar
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="month"
                  value={filterBulan}
                  onChange={(e) => setFilterBulan(e.target.value)}
                  aria-label="Filter Bulan"
                  className="w-full sm:w-auto pl-8 pr-3 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/30 focus:border-[#D32F2F] transition"
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  title="Reset semua filter"
                  className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-200/70 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 font-bold shrink-0 hover:bg-red-100 dark:hover:bg-red-950 transition"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {hasActiveFilters && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
              Menampilkan{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {filteredData.length}
              </strong>{' '}
              dari {history.data.length} catatan presensi
            </p>
          )}
        </div>
      )}

      {/* Empty State (Belum Ada Data Sama Sekali) */}
      {history?.data.length === 0 && (
        <div className="bg-white/95 dark:bg-slate-900 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-slate-800 p-8 text-center shadow-sm">
          <div className="w-16 h-16 bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 rounded-2xl flex items-center justify-center mx-auto mb-3.5">
            <CalendarCheck2 className="text-[#D32F2F]" size={30} />
          </div>
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {isAlumniExempt ? 'Tidak Ada Riwayat Presensi' : 'Belum Ada Riwayat'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
            {isAlumniExempt
              ? 'Akun berstatus Alumni dikecualikan dari kewajiban absensi sehingga tidak memiliki catatan presensi baru.'
              : 'Catatan kehadiran latihan rutin maupun kegiatan PMR Anda akan muncul di sini.'}
          </p>
          {!isAlumniExempt && memberStatus === 'AKTIF' && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
              <Link
                href="/absensi/scan"
                className="inline-flex items-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white text-xs font-semibold px-5 py-3 rounded-xl shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.98] transition-all"
              >
                <QrCode size={15} />
                <span>Scan QR Sekarang</span>
              </Link>
              <Link
                href="/absensi/izin"
                className="inline-flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold px-4 py-3 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
              >
                <FilePlus2 size={15} />
                <span>Ajukan Izin</span>
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Empty State untuk Filter Tertentu */}
      {history && history.data.length > 0 && filteredData.length === 0 && (
        <div className="bg-white/95 dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2.5">
          <p>
            Tidak ada catatan presensi yang cocok dengan filter{' '}
            <strong className="text-slate-800 dark:text-white">{activeFilter}</strong>
            {filterBulan ? ` pada bulan ${filterBulan}` : ''}.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-300 font-bold hover:bg-red-100 transition"
          >
            <RotateCcw size={12} />
            <span>Tampilkan Semua Riwayat</span>
          </button>
        </div>
      )}

      {/* Daftar Riwayat */}
      <div className="space-y-2.5">
        {filteredData.map((item) => {
          const keterangan = (item as { keterangan?: string | null }).keterangan;
          const upperStatus = (item.status_kehadiran || '').toUpperCase();
          const hasDigitalReceipt =
            upperStatus === 'HADIR' || upperStatus === 'TERLAMBAT';
          const sessionTanggal = (
            item.attendance_sessions as { tanggal_kegiatan?: string } | undefined
          )?.tanggal_kegiatan;
          const leftAccent =
            STATUS_LEFT_ACCENT[upperStatus] || 'border-l-slate-300 dark:border-l-slate-700';

          return (
            <div
              key={item.id}
              className={`bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-2xl p-4 shadow-2xs border border-slate-200/80 dark:border-slate-800 border-l-4 ${leftAccent} hover:border-slate-300 dark:hover:border-slate-700 transition-all flex justify-between items-start gap-3`}
            >
              <div className="min-w-0 flex-1">
                <p className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  {item.attendance_sessions?.nama_kegiatan ?? 'Kegiatan PMR'}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} className="text-[#D32F2F] shrink-0" />
                    <span>
                      {item.waktu_absen
                        ? `${formatWitaDateTime(item.waktu_absen)} WITA`
                        : formatSessionDateWita(sessionTanggal)}
                    </span>
                  </span>
                  {item.attendance_sessions?.lokasi && (
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <MapPin size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate">
                        {item.attendance_sessions.lokasi}
                      </span>
                    </span>
                  )}
                </div>
                {keterangan && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-2 bg-slate-50 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/70 px-2.5 py-1 rounded-lg inline-block">
                    Catatan: {keterangan}
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                <span
                  className={`text-[11px] px-3 py-1 rounded-full font-bold tracking-wide ${
                    STATUS_COLORS[item.status_kehadiran as StatusKehadiran] ??
                    'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {item.status_kehadiran}
                </span>

                {hasDigitalReceipt && (
                  <Link
                    href={buildReceiptHref(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/50 text-[11px] font-bold text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white dark:hover:bg-[#D32F2F] dark:hover:text-white transition"
                  >
                    <ReceiptText size={12} />
                    <span>Bukti</span>
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* A.1 Modal Kartu Anggota Digital (KTA) & QR Code Pribadi */}
      {showKtaModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowKtaModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl overflow-hidden bg-gradient-to-br from-[#B71C1C] via-[#D32F2F] to-[#7F0000] text-white shadow-2xl border border-white/20 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/20 pb-3">
              <div>
                <p className="text-[10px] font-extrabold tracking-widest uppercase text-red-100">
                  Kartu Tanda Anggota Digital
                </p>
                <h3 className="text-sm font-extrabold">
                  PMR WIRA SMKN 1 PRINGGABAYA
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowKtaModal(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                aria-label="Tutup KTA"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-col items-center text-center space-y-3">
              <div className="bg-white p-3 rounded-2xl shadow-lg">
                <img
                  src={ktaQrUrl}
                  alt={`QR Code KTA ${memberNamaVal}`}
                  className="w-40 h-40 object-contain"
                />
              </div>

              <div className="space-y-1">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold uppercase">
                  {profile?.jabatan || currentUserObj?.jabatan || memberRole} •{' '}
                  {memberStatus}
                </span>
                <h4 className="text-lg font-extrabold tracking-tight">
                  {memberNamaVal}
                </h4>
                <p className="text-xs text-red-100 font-mono">
                  NIS: {memberNisVal} • {memberKelasVal}
                </p>
                <p className="text-[11px] text-amber-300 font-bold">
                  Poin Keaktifan: {poinKeaktifan} pts ({attendanceRate}%)
                </p>
              </div>
            </div>

            <p className="text-[10px] text-center text-red-100/80 border-t border-white/15 pt-2.5">
              Tunjukkan QR Code ini kepada pengurus saat verifikasi piket UKS,
              peminjaman alat P3K, atau kegiatan unit.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}