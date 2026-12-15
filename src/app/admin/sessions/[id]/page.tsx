'use client';

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Lock,
  CheckCircle2,
  UserX,
  RefreshCw,
  Loader2,
  Copy,
  Check,
  Trash2,
  Maximize2,
  X,
  Search,
  Download,
  Calendar,
  Clock,
  MapPin,
  QrCode,
  Radio,
  UserCheck,
  Timer,
  BellRing,
  GraduationCap,
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { api, AdminSession, ApiError } from '@/lib/api';
import { getUser, clearSession } from '@/lib/auth';
import { formatWitaDate, formatWitaTime } from '@/lib/time-client';
import { STATUS_COLORS, StatusKehadiran } from '@/lib/constants';
import { ConfirmModal } from '@/components/admin/ConfirmModal';
import { OrgLogos } from '@/components/OrgLogos';

interface PresentRow {
  id: string | number;
  waktu_absen?: string | null;
  status_kehadiran?: string | null;
  keterangan?: string | null;
  members?: {
    id?: string | number;
    nis?: string;
    nama?: string;
    kelas?: string;
    jurusan?: string;
    status_anggota?: string | null;
  } | null;
}

interface AbsentMemberRow {
  id: string | number;
  nis?: string;
  nama?: string;
  kelas?: string;
  jurusan?: string;
  status_anggota?: string | null;
  status_kehadiran?: string | null;
}

interface SessionAdminUser {
  nama?: string;
  role?: string;
}

type ExtendedAdminSession = AdminSession & {
  qr_expires_at?: string | null;
  expires_at?: string | null;
  qr_ttl_minutes?: number | null;
};

type GradeFilter = 'ALL' | 'X' | 'XI' | 'XII';

function isExemptAlumniMember(
  statusAnggota?: string | null,
  kelas?: string | null
): boolean {
  const statusUpper = String(statusAnggota || '').trim().toUpperCase();
  const kelasUpper = String(kelas || '').trim().toUpperCase();
  return statusUpper === 'ALUMNI' || kelasUpper === 'ALUMNI';
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function extractGrade(kelas?: string): GradeFilter | null {
  if (!kelas) return null;
  const upper = kelas.trim().toUpperCase();
  if (upper.startsWith('XII')) return 'XII';
  if (upper.startsWith('XI')) return 'XI';
  if (upper.startsWith('X')) return 'X';
  return null;
}

function isSessionOpenStatus(status?: string | null): boolean {
  const upper = String(status || '').trim().toUpperCase();
  return upper === 'OPEN' || upper === 'TERBUKA' || upper === 'AKTIF';
}

function resolveSessionExpiryMs(
  session: ExtendedAdminSession | null,
  explicitExpiry?: string | null
): number | null {
  const rawExpiry =
    explicitExpiry ?? session?.qr_expires_at ?? session?.expires_at;
  if (rawExpiry) {
    const parsed = Date.parse(String(rawExpiry));
    if (!Number.isNaN(parsed)) return parsed;
  }

  if (session?.tanggal_kegiatan && session?.waktu_mulai) {
    const hhmm = String(session.waktu_mulai).slice(0, 5);
    const startMs = Date.parse(`${session.tanggal_kegiatan}T${hhmm}:00+08:00`);
    if (!Number.isNaN(startMs)) {
      const ttlMinutes = Number(session.qr_ttl_minutes || 30);
      return startMs + ttlMinutes * 60_000;
    }
  }

  return null;
}

function formatRemainingCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function QrWithCenterLogo({
  qrImageUrl,
  alt,
  sizeClass,
  logoBoxClass,
}: {
  qrImageUrl: string;
  alt: string;
  sizeClass: string;
  logoBoxClass: string;
}) {
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="relative inline-flex items-center justify-center select-none">
      <img src={qrImageUrl} alt={alt} className={`${sizeClass} object-contain`} />
      {/* Badge Logo PMR di tengah QR (aman karena QR memakai ecc=H) */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className={`${logoBoxClass} rounded-xl bg-white p-1.5 shadow-md ring-2 ring-[#D32F2F]/25 flex items-center justify-center`}
        >
          {!logoError ? (
            <img
              src="/logo-pmr.png"
              alt="Logo PMR"
              onError={() => setLogoError(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <svg
              viewBox="0 0 64 64"
              aria-label="Logo PMR"
              className="w-full h-full"
            >
              <circle
                cx="32"
                cy="32"
                r="30"
                fill="#FFF5F5"
                stroke="#D32F2F"
                strokeWidth="3"
              />
              <path
                d="M26 14h12v12h12v12H38v12H26V38H14V26h12V14z"
                fill="#D32F2F"
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminSessionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = Number(params.id);

  const [currentUser, setCurrentUser] = useState<SessionAdminUser | null>(null);
  const isOwner = (currentUser?.role || '').toLowerCase() === 'owner';

  const [session, setSession] = useState<ExtendedAdminSession | null>(null);
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<string | null>(null);
  const [present, setPresent] = useState<PresentRow[]>([]);
  const [absent, setAbsent] = useState<AbsentMemberRow[]>([]);
  const [excludedAlumniCount, setExcludedAlumniCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const warned5MinRef = useRef(false);
  const warned1MinRef = useRef(false);
  const expiredSyncTriggeredRef = useRef(false);

  const [memberSearch, setMemberSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('ALL');
  const [markingMemberId, setMarkingMemberId] = useState<string | null>(null);

  const [copiedType, setCopiedType] = useState<'url' | 'token' | 'absent' | null>(
    null
  );
  const [qrFullscreen, setQrFullscreen] = useState(false);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setCurrentUser(getUser() as SessionAdminUser | null);
  }, []);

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

  const fetchDetail = useCallback(
    async (silent = false) => {
      if (!sessionId || Number.isNaN(sessionId)) {
        setLoading(false);
        return;
      }

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const res = await api.getAdminSessionDetail(sessionId);
        const detailPayload = res as typeof res & {
          qr_expires_at?: string | null;
          expires_at?: string | null;
          alumni_excluded_count?: number;
        };

        const rawAbsent = (res.absent || []) as AbsentMemberRow[];
        // Pastikan anggota berstatus ALUMNI dikecualikan dari daftar belum hadir & perhitungan alpa
        const activeAbsentOnly = rawAbsent.filter(
          (m) => !isExemptAlumniMember(m.status_anggota, m.kelas)
        );
        const filteredOutAlumni = rawAbsent.length - activeAbsentOnly.length;

        setSession(res.session as ExtendedAdminSession);
        setQrToken(res.qr_token);
        setQrExpiresAt(
          detailPayload.qr_expires_at ??
            detailPayload.expires_at ??
            (res.session as ExtendedAdminSession)?.qr_expires_at ??
            null
        );
        setPresent((res.present || []) as PresentRow[]);
        setAbsent(activeAbsentOnly);
        setExcludedAlumniCount(
          typeof detailPayload.alumni_excluded_count === 'number'
            ? detailPayload.alumni_excluded_count
            : filteredOutAlumni
        );
      } catch (e: unknown) {
        if (handleUnauthorized(e)) return;
        if (!silent) {
          toast.error(getErrorMessage(e, 'Gagal memuat detail sesi'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sessionId, handleUnauthorized]
  );

  useEffect(() => {
    fetchDetail(false);
  }, [fetchDetail]);

  const isOpen = isSessionOpenStatus(session?.status);

  // Live countdown sisa waktu + notifikasi peringatan otomatis 5 menit & 1 menit
  useEffect(() => {
    if (!isOpen || !session) {
      setRemainingSeconds(null);
      return;
    }

    const expiryMs = resolveSessionExpiryMs(session, qrExpiresAt);
    if (!expiryMs) {
      setRemainingSeconds(null);
      return;
    }

    const updateCountdown = () => {
      const diffSec = Math.max(0, Math.floor((expiryMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);

      if (diffSec > 0 && diffSec <= 60 && !warned1MinRef.current) {
        warned1MinRef.current = true;
        warned5MinRef.current = true;
        toast.warning(
          `🚨 Peringatan Terakhir: Sesi "${session.nama_kegiatan}" tersisa kurang dari 1 menit!`,
          { duration: 8000 }
        );
      } else if (diffSec > 60 && diffSec <= 300 && !warned5MinRef.current) {
        warned5MinRef.current = true;
        toast.warning(
          `⏳ Perhatian: Sisa waktu absensi "${session.nama_kegiatan}" tinggal 5 menit lagi.`,
          { duration: 6000 }
        );
      } else if (diffSec <= 0 && !expiredSyncTriggeredRef.current) {
        expiredSyncTriggeredRef.current = true;
        toast.info('Waktu sesi absensi telah berakhir. Memperbarui status sesi...');
        window.setTimeout(() => {
          void fetchDetail(true);
        }, 2500);
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, session, qrExpiresAt, fetchDetail]);

  // Auto-refresh setiap 15 detik selama sesi masih OPEN
  useEffect(() => {
    if (!isOpen || !autoRefresh) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchDetail(true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isOpen, autoRefresh, fetchDetail]);

  // Tutup modal fullscreen dengan tombol Escape
  useEffect(() => {
    if (!qrFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qrFullscreen]);

  const handleManualAttendance = async (
    member: AbsentMemberRow,
    status: 'HADIR' | 'IZIN' | 'SAKIT'
  ) => {
    const memberIdStr = String(member.id);
    if (markingMemberId) return;

    setMarkingMemberId(memberIdStr);
    try {
      await api.markAdminManualAttendance(sessionId, {
        member_id: member.id,
        status_kehadiran: status,
        keterangan: `Dicatat manual oleh ${currentUser?.nama || 'Admin'}`,
      });
      toast.success(`${member.nama || 'Anggota'} dicatat sebagai ${status}`);
      await fetchDetail(true);
    } catch (e: unknown) {
      if (!handleUnauthorized(e)) {
        toast.error(getErrorMessage(e, 'Gagal mencatat kehadiran manual'));
      }
    } finally {
      setMarkingMemberId(null);
    }
  };

  const confirmCloseSession = async () => {
    setClosing(true);
    try {
      await api.closeAdminSession(sessionId);
      toast.success('Sesi absensi berhasil ditutup');
      setCloseModalOpen(false);
      setQrFullscreen(false);
      fetchDetail(true);
    } catch (e: unknown) {
      if (!handleUnauthorized(e)) {
        toast.error(getErrorMessage(e, 'Gagal menutup sesi'));
      }
    } finally {
      setClosing(false);
    }
  };

  const confirmDeleteSession = async () => {
    setDeleting(true);
    try {
      await api.deleteAdminSession(sessionId);
      toast.success('Sesi absensi berhasil dihapus');
      setDeleteModalOpen(false);
      router.replace('/admin/sessions');
    } catch (e: unknown) {
      if (!handleUnauthorized(e)) {
        toast.error(getErrorMessage(e, 'Gagal menghapus sesi'));
      }
      setDeleting(false);
    }
  };

  const filteredPresent = useMemo(() => {
    const q = memberSearch.toLowerCase().trim();
    return present.filter((r) => {
      if (gradeFilter !== 'ALL' && extractGrade(r.members?.kelas) !== gradeFilter) {
        return false;
      }
      if (!q) return true;
      const nama = (r.members?.nama || '').toLowerCase();
      const nis = (r.members?.nis || '').toLowerCase();
      const kelas = (r.members?.kelas || '').toLowerCase();
      return nama.includes(q) || nis.includes(q) || kelas.includes(q);
    });
  }, [present, memberSearch, gradeFilter]);

  const filteredAbsent = useMemo(() => {
    const q = memberSearch.toLowerCase().trim();
    return absent.filter((m) => {
      if (gradeFilter !== 'ALL' && extractGrade(m.kelas) !== gradeFilter) {
        return false;
      }
      if (!q) return true;
      const nama = (m.nama || '').toLowerCase();
      const nis = (m.nis || '').toLowerCase();
      const kelas = (m.kelas || '').toLowerCase();
      return nama.includes(q) || nis.includes(q) || kelas.includes(q);
    });
  }, [absent, memberSearch, gradeFilter]);

  const stats = useMemo(() => {
    const totalActiveMembers = present.length + absent.length;
    const lateCount = present.filter(
      (r) => (r.status_kehadiran || '').toUpperCase() === 'TERLAMBAT'
    ).length;
    const onTimeCount = present.filter(
      (r) => (r.status_kehadiran || 'HADIR').toUpperCase() === 'HADIR'
    ).length;
    const rate =
      totalActiveMembers > 0
        ? Math.round((present.length / totalActiveMembers) * 100)
        : 0;

    return {
      totalMembers: totalActiveMembers,
      onTimeCount,
      lateCount,
      rate,
    };
  }, [present, absent]);

  const handleCopy = async (text: string, type: 'url' | 'token' | 'absent') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      const messages: Record<'url' | 'token' | 'absent', string> = {
        url: 'Link scan disalin ke clipboard',
        token: 'Token QR disalin ke clipboard',
        absent: 'Daftar anggota belum hadir disalin ke clipboard',
      };
      toast.success(messages[type]);
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      toast.error('Gagal menyalin ke clipboard');
    }
  };

  const handleCopyAbsentList = () => {
    if (!session || filteredAbsent.length === 0) return;
    const gradeLabel =
      gradeFilter !== 'ALL' ? ` (Kelas ${gradeFilter})` : '';
    const header = `*REKAP BELUM ABSEN${gradeLabel} — ${session.nama_kegiatan.toUpperCase()}*\nTanggal: ${formatWitaDate(session.tanggal_kegiatan)}\n\n`;
    const lines = filteredAbsent
      .map((m, i) => `${i + 1}. ${m.nama || '-'} (${m.kelas || '-'})`)
      .join('\n');
    handleCopy(`${header}${lines}`, 'absent');
  };

  const handleExportSessionExcel = () => {
    if (!session) return;
    if (present.length === 0 && absent.length === 0) {
      toast.error('Belum ada data anggota pada sesi ini.');
      return;
    }

    const rows: Record<string, string | number>[] = [];
    let no = 1;

    present.forEach((r) => {
      rows.push({
        No: no++,
        NIS: r.members?.nis || '-',
        'Nama Anggota': r.members?.nama || '-',
        Kelas: r.members?.kelas || '-',
        'Status Kehadiran': (r.status_kehadiran || 'HADIR').toUpperCase(),
        'Waktu Scan (WITA)': r.waktu_absen
          ? formatWitaTime(r.waktu_absen)
          : '-',
        Keterangan: r.keterangan || '-',
      });
    });

    absent.forEach((m) => {
      rows.push({
        No: no++,
        NIS: m.nis || '-',
        'Nama Anggota': m.nama || '-',
        Kelas: m.kelas || '-',
        'Status Kehadiran': (m.status_kehadiran || 'ALPA / BELUM').toUpperCase(),
        'Waktu Scan (WITA)': '-',
        Keterangan: '-',
      });
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 28 },
      { wch: 14 },
      { wch: 18 },
      { wch: 18 },
      { wch: 26 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Presensi Sesi');
    const safeTitle = session.nama_kegiatan
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 30);
    XLSX.writeFile(
      wb,
      `Absensi_${safeTitle}_${session.tanggal_kegiatan}.xlsx`
    );
    toast.success('Rekap presensi sesi (.xlsx) berhasil diunduh.');
  };

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
          <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
          <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
          <div className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
        </div>
        <div className="h-52 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
          <div className="h-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800" />
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="text-center py-12 bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Sesi absensi tidak ditemukan.
        </p>
        <button
          type="button"
          onClick={() => router.push('/admin/sessions')}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#D32F2F] dark:text-red-400 underline"
        >
          <ArrowLeft size={14} />
          <span>Kembali ke daftar sesi</span>
        </button>
      </div>
    );
  }

  const scanUrl = qrToken
    ? `https://pmr-attendance.vercel.app/absensi/scan?token=${encodeURIComponent(
        qrToken
      )}`
    : '';
  // ecc=H (High Error Correction 30%) wajib agar QR dengan logo PMR di tengah tetap mudah dipindai
  const qrImageUrl = scanUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&ecc=H&margin=6&data=${encodeURIComponent(
        scanUrl
      )}`
    : '';

  const hasActiveFilter = Boolean(memberSearch.trim() || gradeFilter !== 'ALL');
  const isCritical1Min =
    isOpen && remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 60;
  const isWarning5Min =
    isOpen &&
    remainingSeconds !== null &&
    remainingSeconds > 60 &&
    remainingSeconds <= 300;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Link
            href="/admin/sessions"
            aria-label="Kembali ke daftar sesi"
            className="p-2.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] dark:hover:border-red-500 hover:text-[#D32F2F] dark:hover:text-red-400 shrink-0 transition"
          >
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white truncate">
                {session.nama_kegiatan}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  isOpen
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {session.status}
              </span>

              {isOpen && remainingSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold border shrink-0 ${
                    isCritical1Min
                      ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/80 dark:text-red-300 dark:border-red-700 animate-pulse'
                      : isWarning5Min
                        ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700'
                        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Timer size={12} />
                  <span>Sisa {formatRemainingCountdown(remainingSeconds)}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="text-[#D32F2F] dark:text-red-400" />
                <span>{formatWitaDate(session.tanggal_kegiatan)}</span>
              </span>
              {session.waktu_mulai && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} className="text-[#D32F2F] dark:text-red-400" />
                  <span>{session.waktu_mulai.slice(0, 5)} WITA</span>
                </span>
              )}
              {session.lokasi && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={12} className="text-slate-400 dark:text-slate-500" />
                  <span>{session.lokasi}</span>
                </span>
              )}
              {excludedAlumniCount > 0 && (
                <span
                  title="Anggota berstatus ALUMNI dikecualikan dari wajib presensi & auto-alpa"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/60 text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                >
                  <GraduationCap size={11} />
                  <span>{excludedAlumniCount} Alumni Bebas Presensi</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isOpen && (
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              title="Pembaruan otomatis setiap 15 detik"
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition ${
                autoRefresh
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white/95 dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Radio
                size={13}
                className={
                  autoRefresh
                    ? 'animate-pulse text-emerald-600 dark:text-emerald-400'
                    : ''
                }
              />
              <span>{autoRefresh ? 'Live 15d' : 'Auto Off'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={refreshing}
            onClick={() => fetchDetail(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] dark:hover:border-red-500 disabled:opacity-50 transition"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportSessionExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] dark:hover:border-red-500 transition"
          >
            <Download size={14} />
            <span>Export Excel</span>
          </button>

          {isOpen && (
            <button
              type="button"
              onClick={() => setCloseModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white text-xs font-bold shadow-md shadow-red-600/20 transition"
            >
              <Lock size={14} />
              <span>Tutup Sesi</span>
            </button>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              title="Hapus Sesi (Khusus Owner)"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/50 text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white dark:hover:bg-[#D32F2F] dark:hover:text-white text-xs font-bold transition"
            >
              <Trash2 size={14} />
              <span>Hapus</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner Peringatan Otomatis 5 Menit / 1 Menit */}
      {(isCritical1Min || isWarning5Min) && (
        <div
          className={`rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-xs ${
            isCritical1Min
              ? 'bg-red-50 dark:bg-red-950/70 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
              : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <BellRing
              size={16}
              className={`shrink-0 ${
                isCritical1Min
                  ? 'text-red-600 dark:text-red-400 animate-bounce'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            <div>
              <p className="font-extrabold">
                {isCritical1Min
                  ? 'Peringatan Terakhir! Sisa waktu sesi kurang dari 1 menit.'
                  : 'Perhatian! Sisa waktu sesi absensi tinggal 5 menit lagi.'}
              </p>
              <p className="opacity-90 mt-0.5">
                Setelah waktu habis, sesi akan ditutup otomatis dan anggota aktif yang belum hadir (tanpa izin disetujui) akan tercatat ALPA. Status ALUMNI otomatis dikecualikan.
              </p>
            </div>
          </div>
          {remainingSeconds !== null && (
            <span className="font-mono font-extrabold text-sm px-3 py-1 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-current/20 shrink-0">
              {formatRemainingCountdown(remainingSeconds)}
            </span>
          )}
        </div>
      )}

      {/* Ringkasan Kehadiran Sesi */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            Total Hadir / Izin
          </p>
          <p className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {present.length}
            <span className="text-xs font-normal text-slate-400 dark:text-slate-500 ml-1">
              / {stats.totalMembers}
            </span>
          </p>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${stats.rate}%` }}
            />
          </div>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            Tepat Waktu
          </p>
          <p className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-1">
            {stats.onTimeCount}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            Status HADIR
          </p>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            Terlambat
          </p>
          <p className="text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 mt-1">
            {stats.lateCount}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            Melewati batas waktu
          </p>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            Belum / Tidak Hadir
          </p>
          <p className="text-2xl font-extrabold font-mono text-[#D32F2F] dark:text-red-400 mt-1">
            {absent.length}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            Persentase tercatat: {stats.rate}%
          </p>
        </div>
      </div>

      {/* QR Code Card saat Sesi Aktif */}
      {isOpen && qrToken && (
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center gap-6">
          <div className="bg-white p-3 rounded-2xl border-2 border-[#D32F2F] shadow-sm shrink-0">
            <QrWithCenterLogo
              qrImageUrl={qrImageUrl}
              alt="QR Code Sesi Absensi"
              sizeClass="w-44 h-44"
              logoBoxClass="w-11 h-11"
            />
          </div>

          <div className="space-y-2.5 text-center sm:text-left min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 dark:bg-red-950/70 border border-red-200/70 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 text-[11px] font-extrabold">
                <QrCode size={12} />
                <span>SCAN UNTUK ABSENSI</span>
              </div>

              {remainingSeconds !== null && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-mono font-extrabold ${
                    isCritical1Min
                      ? 'bg-red-100 dark:bg-red-950/80 border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 animate-pulse'
                      : isWarning5Min
                        ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Timer size={12} />
                  <span>Berakhir dalam {formatRemainingCountdown(remainingSeconds)}</span>
                </div>
              )}
            </div>

            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Tampilkan QR Code ini kepada Anggota
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg leading-relaxed">
              Anggota aktif dapat memindai QR langsung dari kamera HP atau menu{' '}
              <b className="text-slate-700 dark:text-slate-200">Scan QR</b> di portal PMR Attendance, maupun memasukkan kode
              token manual{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 font-mono font-bold text-[#D32F2F] dark:text-red-300">
                {qrToken}
              </code>
              .
            </p>

            <div className="pt-1 flex flex-wrap justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => handleCopy(scanUrl, 'url')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/50 text-[#D32F2F] dark:text-red-300 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-950 transition"
              >
                {copiedType === 'url' ? (
                  <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                <span>
                  {copiedType === 'url' ? 'Link Tersalin' : 'Salin Link Scan'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(qrToken, 'token')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-[#D32F2F] dark:hover:border-red-500 transition"
              >
                {copiedType === 'token' ? (
                  <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                <span>
                  {copiedType === 'token' ? 'Token Tersalin' : 'Salin Token'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setQrFullscreen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white text-xs font-bold shadow-xs transition"
              >
                <Maximize2 size={13} />
                <span>Layar Penuh</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Kelas & Pencarian Peserta */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'ALL', label: 'Semua Kelas' },
              { key: 'X', label: 'Kelas X' },
              { key: 'XI', label: 'Kelas XI' },
              { key: 'XII', label: 'Kelas XII' },
            ] as { key: GradeFilter; label: string }[]
          ).map((tab) => {
            const active = gradeFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setGradeFilter(tab.key)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-[#D32F2F] text-white shadow-2xs'
                    : 'bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#D32F2F] dark:hover:border-red-500'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            type="text"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Cari nama, NIS, atau kelas..."
            className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
          />
          {memberSearch && (
            <button
              type="button"
              onClick={() => setMemberSearch('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Dua Kolom: Hadir & Tidak Hadir */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Daftar Hadir */}
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
          <div className="px-5 py-3.5 bg-emerald-50/70 dark:bg-emerald-950/35 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="font-extrabold text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 size={15} /> Sudah Hadir / Tercatat (
              {filteredPresent.length}
              {hasActiveFilter ? ` / ${present.length}` : ''})
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-96 overflow-y-auto">
            {filteredPresent.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                {hasActiveFilter
                  ? 'Tidak ada anggota hadir yang cocok dengan filter aktif.'
                  : 'Belum ada yang absen.'}
              </p>
            ) : (
              filteredPresent.map((r) => {
                const statusUpper = (
                  r.status_kehadiran || 'HADIR'
                ).toUpperCase();
                return (
                  <div
                    key={r.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-emerald-50/20 dark:hover:bg-slate-800/45 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {r.members?.nama || '-'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {r.members?.nis || '-'} • {r.members?.kelas || '-'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          STATUS_COLORS[statusUpper as StatusKehadiran] ??
                          'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {statusUpper}
                      </span>
                      {r.waktu_absen && (
                        <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                          {formatWitaTime(r.waktu_absen)} WITA
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Daftar Tidak Hadir + Aksi Catat Manual */}
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
          <div className="px-5 py-3.5 bg-red-50/70 dark:bg-red-950/35 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="font-extrabold text-xs text-[#D32F2F] dark:text-red-300 flex items-center gap-1.5">
              <UserX size={15} /> Belum / Tidak Hadir ({filteredAbsent.length}
              {hasActiveFilter ? ` / ${absent.length}` : ''})
            </span>

            {filteredAbsent.length > 0 && (
              <button
                type="button"
                onClick={handleCopyAbsentList}
                title="Salin daftar untuk dikirim ke grup WhatsApp"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-red-200/80 dark:border-red-900/60 text-[10px] font-bold text-[#D32F2F] dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 transition"
              >
                {copiedType === 'absent' ? (
                  <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy size={11} />
                )}
                <span>
                  {copiedType === 'absent' ? 'Tersalin' : 'Salin Daftar WA'}
                </span>
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-96 overflow-y-auto">
            {filteredAbsent.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                {hasActiveFilter
                  ? 'Tidak ada anggota belum hadir yang cocok dengan filter aktif.'
                  : 'Semua anggota aktif hadir!'}
              </p>
            ) : (
              filteredAbsent.map((m) => {
                const isRowMarking = markingMemberId === String(m.id);
                return (
                  <div
                    key={m.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-red-50/20 dark:hover:bg-slate-800/45 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {m.nama || '-'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {m.nis || '-'} • {m.kelas || '-'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isRowMarking ? (
                        <Loader2
                          size={14}
                          className="animate-spin text-[#D32F2F] dark:text-red-400 mx-2"
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleManualAttendance(m, 'HADIR')}
                            title="Catat hadir manual"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 text-[10px] font-bold hover:bg-emerald-600 hover:text-white transition"
                          >
                            <UserCheck size={11} />
                            <span>Hadir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualAttendance(m, 'IZIN')}
                            title="Catat izin"
                            className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60 text-[10px] font-bold hover:bg-sky-600 hover:text-white transition"
                          >
                            Izin
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualAttendance(m, 'SAKIT')}
                            title="Catat sakit"
                            className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 text-[10px] font-bold hover:bg-amber-600 hover:text-white transition"
                          >
                            Sakit
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Modal QR Layar Penuh untuk Proyektor */}
      {qrFullscreen && isOpen && qrToken && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setQrFullscreen(false)}
        >
          <div
            className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQrFullscreen(false)}
              aria-label="Tutup tampilan layar penuh"
              className="absolute right-4 top-4 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <X size={18} />
            </button>

            {/* Baris Logo Organisasi Terpisah dengan Latar Putih Permanen */}
            <div className="pt-1 flex justify-center">
              <div className="inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2 shadow-xs border border-slate-200/80 dark:border-white/15">
                <OrgLogos size="md" />
              </div>
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-red-50 dark:bg-red-950/70 border border-red-200/70 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 text-[11px] font-extrabold uppercase tracking-wider">
                Presensi PMR Wira SMKN 1 Pringgabaya
              </span>
              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white mt-2">
                {session.nama_kegiatan}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatWitaDate(session.tanggal_kegiatan)}
                {session.lokasi ? ` • ${session.lokasi}` : ''}
              </p>

              {remainingSeconds !== null && (
                <div
                  className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-extrabold border ${
                    isCritical1Min
                      ? 'bg-red-100 dark:bg-red-950/80 border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 animate-pulse'
                      : isWarning5Min
                        ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Timer size={13} />
                  <span>Sisa Waktu: {formatRemainingCountdown(remainingSeconds)}</span>
                </div>
              )}
            </div>

            <div className="bg-white p-4 rounded-3xl border-4 border-[#D32F2F] inline-block shadow-md">
              <QrWithCenterLogo
                qrImageUrl={qrImageUrl}
                alt="QR Code Layar Penuh"
                sizeClass="w-64 h-64 sm:w-72 sm:h-72"
                logoBoxClass="w-16 h-16"
              />
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kode Token Manual:
              </p>
              <p className="text-lg font-mono font-extrabold tracking-widest text-[#D32F2F] dark:text-red-400 mt-0.5">
                {qrToken}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Tutup Sesi */}
      <ConfirmModal
        open={closeModalOpen}
        title="Tutup Sesi Absensi Sekarang?"
        detailBadge={`#${session.id} • ${session.nama_kegiatan}`}
        description="Setelah sesi ditutup, token QR akan dinonaktifkan, anggota aktif yang belum hadir tanpa izin akan tercatat ALPA (status ALUMNI dikecualikan), dan tidak ada scan baru yang diterima."
        confirmText="Ya, Tutup Sesi"
        loading={closing}
        onConfirm={confirmCloseSession}
        onClose={() => setCloseModalOpen(false)}
      />

      {/* Modal Konfirmasi Hapus Sesi (Khusus Owner) */}
      <ConfirmModal
        open={deleteModalOpen}
        title="Hapus Sesi Absensi Permanen?"
        detailBadge={`#${session.id} • ${session.nama_kegiatan} (${formatWitaDate(session.tanggal_kegiatan)})`}
        description="Tindakan ini tidak dapat dibatalkan. Seluruh riwayat kehadiran anggota dan token QR yang terhubung dengan sesi ini akan ikut terhapus permanen."
        confirmText="Ya, Hapus Sesi"
        loading={deleting}
        onConfirm={confirmDeleteSession}
        onClose={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}