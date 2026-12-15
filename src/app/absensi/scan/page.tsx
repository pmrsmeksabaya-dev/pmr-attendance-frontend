'use client';

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  MapPin,
  QrCode,
  Keyboard,
  RefreshCw,
  ShieldCheck,
  ClipboardPaste,
  Clock,
  UserCheck,
  History,
  ArrowLeft,
  Info,
  X,
  Timer,
  BellRing,
  GraduationCap,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ValidateTokenResult, ApiError } from '@/lib/api';
import { isLoggedIn, clearSession, getUser, getJwt } from '@/lib/auth';
import { formatWitaDate } from '@/lib/time-client';
import { OrgLogos } from '@/components/OrgLogos';

const QRScanner = dynamic(
  () => import('@/components/absensi/QRScanner').then((m) => m.QRScanner),
  { ssr: false }
);

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
).replace(/\/$/, '');

interface SessionMemberInfo {
  nama?: string;
  kelas?: string;
  jenis_kelamin?: string;
  role?: string;
  status_anggota?: string;
}

function readJwtClaims(token?: string | null): {
  status_anggota?: string;
  role?: string;
  nama?: string;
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
      nama: json?.nama ? String(json.nama) : undefined,
    };
  } catch {
    return {};
  }
}

function extractQrToken(rawInput: string, fromPaste = false): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';

  const match = trimmed.match(/[?&]token=([^&#\s]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim().toUpperCase();
    } catch {
      return match[1].trim().toUpperCase();
    }
  }

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const paramToken = url.searchParams.get('token');
      if (paramToken) return paramToken.trim().toUpperCase();
    }
  } catch {
    // Perlakukan sebagai token mentah
  }

  const compact = trimmed.replace(/\s+/g, '').toUpperCase();
  if (/^[A-Z0-9._-]{4,64}$/.test(compact)) {
    return compact;
  }

  if (fromPaste) {
    const codeMatch = trimmed.toUpperCase().match(/\b([A-Z0-9]{6,12})\b/);
    if (codeMatch?.[1]) return codeMatch[1];
  }

  return compact;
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

type ExtendedSessionInfo = ValidateTokenResult & {
  jam_mulai?: string | null;
  jam_selesai?: string | null;
  keterangan?: string | null;
  expires_at?: string | null;
  remaining_seconds?: number | null;
};

function ScanContent() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenFromUrl = params.get('token');

  const [currentUser, setCurrentUser] = useState<SessionMemberInfo | null>(null);
  const [memberStatus, setMemberStatus] = useState<string>('AKTIF');
  const [memberRole, setMemberRole] = useState<string>('anggota');
  const [checkingProfile, setCheckingProfile] = useState<boolean>(true);

  const [token, setToken] = useState<string | null>(
    tokenFromUrl ? extractQrToken(tokenFromUrl, true) : null
  );
  const [sessionInfo, setSessionInfo] = useState<ExtendedSessionInfo | null>(null);
  const [status, setStatus] = useState<'scan' | 'validating' | 'valid' | 'error'>('scan');
  const [errorMsg, setErrorMsg] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // State hitung mundur sisa waktu sesi absen (detik)
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const expiryTimestampMsRef = useRef<number | null>(null);
  const warned5MinRef = useRef(false);
  const warned1MinRef = useRef(false);

  const isProcessingRef = useRef(false);
  const processedUrlTokenRef = useRef<string | null>(null);

  const isAlumniExempt = memberStatus === 'ALUMNI';
  const isNonAktif = memberStatus !== 'AKTIF' && !isAlumniExempt;

  const handleToken = useCallback(
    async (rawScanned: string) => {
      if (isAlumniExempt) {
        toast.error('Akun berstatus ALUMNI dikecualikan dari pencatatan absensi.');
        return;
      }
      if (isNonAktif) {
        toast.error('Hanya anggota berstatus AKTIF yang dapat melakukan presensi.');
        return;
      }
      if (isProcessingRef.current) return;

      const cleanToken = extractQrToken(rawScanned, true);
      if (!cleanToken) {
        toast.error('Kode QR tidak terbaca.');
        return;
      }

      isProcessingRef.current = true;
      setToken(cleanToken);
      setStatus('validating');

      try {
        const info = (await api.validateToken(cleanToken)) as ExtendedSessionInfo;
        setSessionInfo(info);

        // Hitung target timestamp kedaluwarsa dari expires_at atau remaining_seconds
        let targetExpiryMs: number | null = null;
        if (info.expires_at) {
          const parsed = Date.parse(info.expires_at);
          if (!Number.isNaN(parsed)) {
            targetExpiryMs = parsed;
          }
        }
        if (!targetExpiryMs && typeof info.remaining_seconds === 'number') {
          targetExpiryMs = Date.now() + Math.max(0, info.remaining_seconds) * 1000;
        }

        expiryTimestampMsRef.current = targetExpiryMs;
        warned5MinRef.current = false;
        warned1MinRef.current = false;

        if (targetExpiryMs) {
          const initialDiff = Math.max(
            0,
            Math.floor((targetExpiryMs - Date.now()) / 1000)
          );
          setRemainingSeconds(initialDiff);
        } else {
          setRemainingSeconds(null);
        }

        setStatus('valid');
      } catch (e: unknown) {
        if (e instanceof ApiError && e.status === 401) {
          clearSession();
          toast.error('Sesi login telah berakhir, silakan masuk kembali.');
          router.replace('/absensi/login');
          return;
        }
        const msg =
          e instanceof ApiError
            ? e.message
            : 'QR Code tidak valid atau sesi sudah ditutup.';
        setErrorMsg(msg);
        setStatus('error');
        toast.error(msg);
      } finally {
        isProcessingRef.current = false;
      }
    },
    [router, isAlumniExempt, isNonAktif]
  );

  useEffect(() => {
    let active = true;

    async function initScanGuard() {
      if (!isLoggedIn()) {
        router.replace('/absensi/login');
        return;
      }

      const storedUser = getUser() as SessionMemberInfo | null;
      const jwtToken = getJwt();
      const claims = readJwtClaims(jwtToken);

      setCurrentUser(storedUser);

      let resolvedStatus = String(
        storedUser?.status_anggota || claims.status_anggota || 'AKTIF'
      )
        .trim()
        .toUpperCase();
      let resolvedRole = String(storedUser?.role || claims.role || 'anggota')
        .trim()
        .toLowerCase();

      setMemberStatus(resolvedStatus);
      setMemberRole(resolvedRole);

      try {
        const meRes = await fetch(`${API_BASE_URL}/api/public/me`, {
          credentials: 'include',
          headers: {
            ...(jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {}),
          },
        });

        if (meRes.status === 401) {
          clearSession();
          toast.error('Sesi login telah berakhir, silakan masuk kembali.');
          router.replace('/absensi/login');
          return;
        }

        if (meRes.ok) {
          const payload = await meRes.json().catch(() => ({}));
          const profile = payload?.data ?? payload;
          if (profile?.status_anggota) {
            resolvedStatus = String(profile.status_anggota).trim().toUpperCase();
          }
          if (profile?.role) {
            resolvedRole = String(profile.role).trim().toLowerCase();
          }
          if (active) {
            setCurrentUser((prev) => ({
              ...prev,
              ...profile,
              status_anggota: resolvedStatus,
              role: resolvedRole,
            }));
            setMemberStatus(resolvedStatus);
            setMemberRole(resolvedRole);
          }
        }
      } catch {
        // Gunakan fallback status dari localStorage / JWT
      } finally {
        if (active) {
          setCheckingProfile(false);
        }
      }

      // Jangan auto-validasi token QR dari URL jika status bukan AKTIF (mis. ALUMNI)
      if (
        active &&
        resolvedStatus === 'AKTIF' &&
        tokenFromUrl &&
        processedUrlTokenRef.current !== tokenFromUrl
      ) {
        processedUrlTokenRef.current = tokenFromUrl;
        handleToken(tokenFromUrl);
      }
    }

    void initScanGuard();
    return () => {
      active = false;
    };
  }, [tokenFromUrl, router, handleToken]);

  // Timer hitung mundur real-time + peringatan otomatis di Web saat 5 menit & 1 menit tersisa
  useEffect(() => {
    if (status !== 'valid' || !expiryTimestampMsRef.current) return;

    const updateTimer = () => {
      const targetMs = expiryTimestampMsRef.current;
      if (!targetMs) return;

      const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);

      if (diffSec > 0 && diffSec <= 60 && !warned1MinRef.current) {
        warned1MinRef.current = true;
        warned5MinRef.current = true;
        toast.warning('Waktu absensi tinggal kurang dari 1 menit! Segera konfirmasi kehadiran.', {
          duration: 7000,
        });
      } else if (diffSec > 60 && diffSec <= 300 && !warned5MinRef.current) {
        warned5MinRef.current = true;
        toast.warning('Sisa waktu absensi tinggal 5 menit lagi!', {
          duration: 6000,
        });
      }

      if (diffSec <= 0) {
        setErrorMsg('Waktu sesi absensi telah habis. Silakan hubungi pengurus jika belum tercatat.');
        setStatus('error');
        toast.error('Waktu sesi absensi telah habis.');
      }
    };

    updateTimer();
    const timerId = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timerId);
  }, [status]);

  async function handleAttend() {
    if (!token || isSubmitting || isAlumniExempt || isNonAktif) return;
    setIsSubmitting(true);
    setStatus('validating');

    try {
      const result = await api.attend(token);
      toast.success('Absensi berhasil tercatat!');

      const resolvedLokasi =
        (result as { lokasi?: string }).lokasi || sessionInfo?.lokasi || '';
      const resolvedNama = result.nama || currentUser?.nama || 'Anggota PMR';
      const resolvedKelas = result.kelas || currentUser?.kelas || '-';
      const resolvedJk =
        result.jenis_kelamin || currentUser?.jenis_kelamin || '-';

      const qs = new URLSearchParams({
        nama: resolvedNama,
        kelas: resolvedKelas,
        jk: resolvedJk,
        kegiatan: result.nama_kegiatan || sessionInfo?.nama_kegiatan || 'Kegiatan PMR',
        tanggal: result.tanggal_kegiatan || sessionInfo?.tanggal_kegiatan || '',
        waktu: result.waktu_absen || '',
        status: result.status_kehadiran || 'HADIR',
      });

      if (resolvedLokasi) {
        qs.set('lokasi', resolvedLokasi);
      }

      router.push(`/absensi/result?${qs.toString()}`);
    } catch (e: unknown) {
      if (e instanceof ApiError && e.status === 401) {
        clearSession();
        toast.error('Sesi login telah berakhir, silakan masuk kembali.');
        router.replace('/absensi/login');
        return;
      }
      const msg = e instanceof ApiError ? e.message : 'Absensi gagal dicatat.';
      toast.error(msg);
      setErrorMsg(msg);
      setStatus('error');
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleResetScan = () => {
    isProcessingRef.current = false;
    processedUrlTokenRef.current = null;
    expiryTimestampMsRef.current = null;
    warned5MinRef.current = false;
    warned1MinRef.current = false;
    setRemainingSeconds(null);
    setStatus('scan');
    setToken(null);
    setSessionInfo(null);
    setErrorMsg('');
    setManualToken('');
    if (tokenFromUrl) {
      router.replace('/absensi/scan');
    }
  };

  const handleManualInputChange = (rawValue: string) => {
    const extracted = extractQrToken(rawValue, false);
    setManualToken(extracted);

    if (rawValue.includes('token=') && extracted.length >= 4) {
      handleToken(extracted);
    }
  };

  const handleManualInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const extracted = extractQrToken(pasted, true);
    if (extracted && extracted !== pasted) {
      e.preventDefault();
      setManualToken(extracted);
      if (extracted.length >= 4) {
        handleToken(extracted);
      }
    }
  };

  const handlePasteManual = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const extracted = extractQrToken(clip, true);
      if (extracted) {
        setManualToken(extracted);
        toast.success('Kode QR ditempel dari clipboard.');
        if (extracted.length >= 4) {
          handleToken(extracted);
        }
      } else {
        toast.error('Clipboard kosong.');
      }
    } catch {
      toast.error('Izin clipboard ditolak. Tempel manual pada kolom input.');
    }
  };

  const startTimeDisplay = sessionInfo?.jam_mulai || sessionInfo?.waktu_mulai;
  const isCritical1Min = remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 60;
  const isWarning5Min =
    remainingSeconds !== null && remainingSeconds > 60 && remainingSeconds <= 300;

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Bar Navigasi Cepat */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/absensi"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
        >
          <ArrowLeft size={14} />
          <span>Beranda</span>
        </Link>

        <Link
          href="/absensi/history"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
        >
          <History size={14} />
          <span>Riwayat</span>
        </Link>
      </div>

      {/* Header Judul Halaman */}
      <div className="flex flex-col items-center text-center">
        <div className="mb-3 inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2 shadow-xs border border-slate-200/80 dark:border-white/15">
          <OrgLogos size="sm" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-red-50 dark:bg-red-950/70 border border-red-200/80 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 text-xs font-bold mb-2">
          <QrCode size={13} />
          <span>Presensi Kegiatan PMR</span>
        </div>

        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Pindai QR Code
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xs sm:max-w-md">
          Arahkan kamera ke QR Code sesi latihan atau kegiatan dari pengurus
        </p>
      </div>

      {/* KARTU PENGECUALIAN ALUMNI */}
      {!checkingProfile && isAlumniExempt ? (
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-6 shadow-lg shadow-slate-900/5 dark:shadow-black/40 border border-indigo-200/80 dark:border-indigo-800/60 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-300">
              <GraduationCap size={24} />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                <ShieldCheck size={12} />
                <span>Status Alumni • Bebas Kewajiban Presensi</span>
              </div>
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                Tidak Perlu Melakukan Absensi
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Akun <strong>{currentUser?.nama || 'Anda'}</strong> berstatus{' '}
                <strong>ALUMNI</strong> sehingga dikecualikan dari pemindaian
                QR absensi maupun rekap <strong>ALPA</strong> otomatis.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Link
              href="/absensi"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-4 py-2.5 text-xs font-extrabold text-white dark:text-slate-900 hover:opacity-90 transition"
            >
              <ArrowLeft size={14} />
              <span>Kembali ke Beranda</span>
            </Link>
            {(memberRole === 'admin' || memberRole === 'owner') && (
              <Link
                href="/admin"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D32F2F] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-red-700 transition"
              >
                <ShieldCheck size={14} />
                <span>Dashboard Admin</span>
              </Link>
            )}
          </div>
        </div>
      ) : !checkingProfile && isNonAktif ? (
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-6 shadow-lg border border-red-200 dark:border-red-900/60 text-center space-y-3">
          <div className="w-12 h-12 bg-red-50 dark:bg-red-950/60 rounded-2xl flex items-center justify-center mx-auto">
            <AlertTriangle className="text-red-500 dark:text-red-400" size={24} />
          </div>
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            Presensi Tidak Tersedia
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Status keanggotaan Anda tercatat sebagai{' '}
            <strong>{memberStatus}</strong>. Hanya anggota berstatus{' '}
            <strong>AKTIF</strong> yang dapat mencatat kehadiran.
          </p>
          <Link
            href="/absensi"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D32F2F] px-4 py-2.5 text-xs font-extrabold text-white"
          >
            <ArrowLeft size={14} />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      ) : (
        <>
          {/* STATE 1: SCAN KAMERA & INPUT MANUAL */}
          {status === 'scan' && (
            <>
              <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-3.5 shadow-lg shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <QRScanner onScan={handleToken} />
              </div>

              <div className="relative flex items-center justify-center py-1">
                <div className="absolute inset-x-0 h-px bg-slate-200 dark:bg-slate-800" />
                <span className="relative px-3 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  atau input manual
                </span>
              </div>

              <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2.5">
                  <label
                    htmlFor="manual-qr-input"
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    <Keyboard size={14} className="text-[#D32F2F] dark:text-red-400" />
                    <span>Masukkan kode token (6 digit) atau tautan QR</span>
                  </label>
                  <button
                    type="button"
                    onClick={handlePasteManual}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
                  >
                    <ClipboardPaste size={12} />
                    <span>Paste</span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (manualToken.trim()) handleToken(manualToken);
                  }}
                  className="flex gap-2"
                >
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="manual-qr-input"
                      type="text"
                      spellCheck={false}
                      autoCapitalize="characters"
                      value={manualToken}
                      onChange={(e) => handleManualInputChange(e.target.value)}
                      onPaste={handleManualInputPaste}
                      placeholder="Contoh: A7X92M"
                      className="w-full pl-3.5 pr-8 py-2.5 bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-600 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition-all"
                    />
                    {manualToken && (
                      <button
                        type="button"
                        onClick={() => setManualToken('')}
                        aria-label="Hapus kode QR"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={!manualToken.trim()}
                    className="bg-gradient-to-r from-[#D32F2F] to-red-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm shadow-red-600/20 hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all shrink-0"
                  >
                    Cek
                  </button>
                </form>
              </div>
            </>
          )}

          {/* STATE 2: VALIDATING */}
          {status === 'validating' && (
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-10 shadow-lg shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 text-center">
              <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center mx-auto mb-4">
                <Loader2 className="text-[#D32F2F] dark:text-red-400 animate-spin" size={32} />
              </div>
              <p className="font-bold text-base text-slate-900 dark:text-white">
                {isSubmitting ? 'Mencatat Kehadiran...' : 'Memproses...'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isSubmitting
                  ? 'Menyimpan bukti presensi Anda ke sistem PMR Wira'
                  : 'Memvalidasi token sesi absensi PMR Wira'}
              </p>
            </div>
          )}

          {/* STATE 3: VALID & KONFIRMASI */}
          {status === 'valid' && sessionInfo && (
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-6 shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-emerald-200 dark:border-emerald-800/60">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="text-emerald-600 dark:text-emerald-400" size={26} />
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                      <ShieldCheck size={12} />
                      <span>Sesi Aktif</span>
                    </div>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white leading-tight">
                      QR Code Terverifikasi
                    </h3>
                  </div>
                </div>

                {/* Badge Sisa Waktu Live */}
                {remainingSeconds !== null && (
                  <div
                    className={`px-3 py-1.5 rounded-xl border text-right shrink-0 transition-colors ${
                      isCritical1Min
                        ? 'bg-red-50 dark:bg-red-950/80 border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 animate-pulse'
                        : isWarning5Min
                        ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wider flex items-center justify-end gap-1 opacity-80">
                      <Timer size={11} />
                      <span>Sisa Waktu</span>
                    </span>
                    <span className="font-mono font-extrabold text-sm block">
                      {formatRemainingCountdown(remainingSeconds)}
                    </span>
                  </div>
                )}
              </div>

              {/* Banner Peringatan Otomatis 5 Menit / 1 Menit */}
              {(isCritical1Min || isWarning5Min) && (
                <div
                  className={`mb-3.5 px-3.5 py-2.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                    isCritical1Min
                      ? 'bg-red-50 dark:bg-red-950/70 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
                      : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <BellRing
                    size={15}
                    className={`shrink-0 mt-0.5 ${
                      isCritical1Min
                        ? 'text-red-600 dark:text-red-400 animate-bounce'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div>
                    <p className="font-bold">
                      {isCritical1Min
                        ? 'Peringatan Terakhir! Sisa waktu kurang dari 1 menit.'
                        : 'Perhatian! Sisa waktu absensi tinggal 5 menit lagi.'}
                    </p>
                    <p className="opacity-90 mt-0.5">
                      Segera tekan tombol <b>Konfirmasi Hadir Sekarang</b> sebelum sesi ditutup otomatis.
                    </p>
                  </div>
                </div>
              )}

              {currentUser?.nama && (
                <div className="mb-3.5 px-3.5 py-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <UserCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Akun: <strong>{currentUser.nama}</strong>
                  </span>
                </div>
              )}

              <div className="bg-slate-50/90 dark:bg-slate-950/80 rounded-2xl p-4 space-y-2.5 text-sm border border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Nama Kegiatan
                  </span>
                  <span className="font-bold text-base text-slate-900 dark:text-white mt-0.5 block">
                    {sessionInfo.nama_kegiatan}
                  </span>
                </div>

                <div className="h-px bg-slate-200/80 dark:bg-slate-800" />

                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 text-xs font-medium">
                  <Calendar size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                  <span>{formatWitaDate(sessionInfo.tanggal_kegiatan)}</span>
                </div>

                {startTimeDisplay && (
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 text-xs font-medium">
                    <Clock size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                    <span>
                      {startTimeDisplay.slice(0, 5)}
                      {sessionInfo.jam_selesai
                        ? ` – ${sessionInfo.jam_selesai.slice(0, 5)}`
                        : ''}{' '}
                      WITA
                    </span>
                  </div>
                )}

                {sessionInfo.lokasi && (
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 text-xs font-medium">
                    <MapPin size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                    <span>{sessionInfo.lokasi}</span>
                  </div>
                )}

                {sessionInfo.keterangan && (
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400 text-xs pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <Info size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>{sessionInfo.keterangan}</span>
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={handleAttend}
                  disabled={isSubmitting}
                  className="w-full bg-gradient-to-r from-emerald-600 to-green-600 text-white py-3.5 rounded-2xl font-bold text-sm shadow-lg shadow-emerald-600/20 hover:brightness-105 active:scale-[0.99] disabled:opacity-50 transition-all"
                >
                  {isSubmitting ? 'Mencatat Kehadiran...' : 'Konfirmasi Hadir Sekarang'}
                </button>
                <button
                  type="button"
                  onClick={handleResetScan}
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 py-2.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition-all"
                >
                  <RefreshCw size={13} />
                  <span>Batal &amp; Pindai Ulang</span>
                </button>
              </div>
            </div>
          )}

          {/* STATE 4: ERROR */}
          {status === 'error' && (
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl p-6 shadow-lg shadow-slate-900/5 dark:shadow-black/40 border border-red-200 dark:border-red-900/60 text-center">
              <div className="w-14 h-14 bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 rounded-2xl flex items-center justify-center mx-auto mb-3.5">
                <AlertTriangle className="text-red-500 dark:text-red-400" size={28} />
              </div>
              <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                Gagal Memproses QR
              </h3>
              <p className="text-xs sm:text-sm text-red-600 dark:text-red-300 mt-1.5 leading-relaxed">
                {errorMsg}
              </p>
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white py-3 rounded-2xl text-sm font-bold shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.99] transition-all"
                >
                  <RefreshCw size={15} />
                  <span>Pindai Ulang</span>
                </button>

                <Link
                  href="/absensi/history"
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 py-2.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition-all"
                >
                  <History size={13} />
                  <span>Lihat Riwayat Absensi</span>
                </Link>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-14">
          <Loader2 className="text-[#D32F2F] dark:text-red-400 animate-spin" size={32} />
        </div>
      }
    >
      <ScanContent />
    </Suspense>
  );
}