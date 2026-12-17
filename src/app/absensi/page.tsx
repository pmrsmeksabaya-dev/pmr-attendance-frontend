'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  History,
  QrCode,
  LogOut,
  ShieldCheck,
  ClipboardList,
  ShieldAlert,
  ChevronRight,
  Clock,
  Sparkles,
  ArrowUpRight,
  FilePlus2,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  FileCheck2,
  Layers,
  GraduationCap,
  Award,
  IdCard,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ProfileResponse, HistoryResponse, ApiError } from '@/lib/api';
import { isLoggedIn, getUser, clearSession, saveSession, getJwt } from '@/lib/auth';
import { formatWitaDate } from '@/lib/time-client';
import { formatKelasJurusan } from '@/lib/jurusan';

interface SessionMember {
  member_id?: string | number;
  nama?: string;
  nis?: string;
  role?: string;
  kelas?: string;
  jenis_kelamin?: string;
  jabatan?: string;
  status_anggota?: string;
}

function readJwtClaims(token?: string | null): {
  status_anggota?: string;
  role?: string;
} {
  if (!token) return {};
  try {
    const parts = token.split('.');
    if (parts.length < 2) return {};
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64));
    return {
      status_anggota: parsed?.status_anggota
        ? String(parsed.status_anggota).trim().toUpperCase()
        : undefined,
      role: parsed?.role ? String(parsed.role).trim().toLowerCase() : undefined,
    };
  } catch {
    return {};
  }
}

const ROLE_BADGES: Record<string, { label: string; style: string }> = {
  owner: {
    label: 'Owner',
    style: 'bg-amber-400/20 text-amber-100 border-amber-300/40',
  },
  admin: {
    label: 'Admin',
    style: 'bg-white/20 text-white border-white/35',
  },
  pengurus: {
    label: 'Pengurus',
    style: 'bg-sky-400/20 text-sky-100 border-sky-300/40',
  },
  anggota: {
    label: 'Anggota',
    style: 'bg-white/15 text-white/95 border-white/25',
  },
};

export default function BerandaPage() {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<SessionMember | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [historySummary, setHistorySummary] = useState<HistoryResponse['summary'] | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [showKtaModal, setShowKtaModal] = useState(false);

  useEffect(() => {
    if (!isLoggedIn()) {
      router.replace('/absensi/login');
      return;
    }

    const initialUser = getUser() as SessionMember | null;
    const claims = readJwtClaims(getJwt());
    setSessionUser({
      ...initialUser,
      status_anggota:
        initialUser?.status_anggota || claims.status_anggota || 'AKTIF',
      role: initialUser?.role || claims.role || 'anggota',
    });

    let cancelled = false;

    Promise.allSettled([api.getProfile(), api.getHistory()])
      .then(([profileRes, historyRes]) => {
        if (cancelled) return;

        if (profileRes.status === 'rejected') {
          const err = profileRes.reason;
          if (err instanceof ApiError && err.status === 401) {
            clearSession();
            toast.error('Sesi login telah berakhir, silakan masuk kembali.');
            router.replace('/absensi/login');
            return;
          }
          toast.error(
            err instanceof Error ? err.message : 'Gagal memuat profil anggota.'
          );
        } else {
          const prof = profileRes.value;
          setProfile(prof);

          // Sinkronkan atribut kelas/jabatan/status_anggota ke sesi lokal
          const jwt = getJwt();
          const existingUser = getUser();
          if (jwt && existingUser) {
            const profWithStatus = prof as ProfileResponse & {
              status_anggota?: string;
              role?: string;
              nis?: string;
            };
            const updatedSession = {
              ...existingUser,
              nama: prof.nama || existingUser.nama,
              ...(profWithStatus.nis ? { nis: profWithStatus.nis } : {}),
              ...(prof.kelas ? { kelas: prof.kelas } : {}),
              ...(prof.jenis_kelamin ? { jenis_kelamin: prof.jenis_kelamin } : {}),
              ...(prof.jabatan ? { jabatan: prof.jabatan } : {}),
              ...(profWithStatus.status_anggota
                ? { status_anggota: profWithStatus.status_anggota }
                : {}),
              ...(profWithStatus.role ? { role: profWithStatus.role } : {}),
            };
            saveSession(jwt, updatedSession as never);
            setSessionUser(updatedSession as SessionMember);
          }
        }

        if (historyRes.status === 'fulfilled' && historyRes.value?.summary) {
          setHistorySummary(historyRes.value.summary);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleLogout = () => {
    clearSession();
    toast.success('Logout berhasil');
    router.replace('/absensi/login');
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-52 bg-slate-200/80 dark:bg-slate-800/80 rounded-3xl" />
        <div className="grid grid-cols-4 gap-2.5">
          <div className="h-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
          <div className="h-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
          <div className="h-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
          <div className="h-20 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          <div className="col-span-2 sm:col-span-1 h-32 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
          <div className="h-32 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
          <div className="h-32 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
        </div>
        <div className="h-28 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800" />
      </div>
    );
  }

  const claims = readJwtClaims(getJwt());
  const profWithStatus = profile as (ProfileResponse & {
    id?: string | number;
    nis?: string;
    status_anggota?: string;
    role?: string;
  }) | null;

  const currentRole = String(
    profWithStatus?.role || sessionUser?.role || claims.role || 'anggota'
  )
    .trim()
    .toLowerCase();

  const memberStatus = String(
    profWithStatus?.status_anggota ||
      sessionUser?.status_anggota ||
      claims.status_anggota ||
      'AKTIF'
  )
    .trim()
    .toUpperCase();

  const isAlumniExempt = memberStatus === 'ALUMNI';
  const isActiveMember = memberStatus === 'AKTIF';

  const badge = ROLE_BADGES[currentRole] || ROLE_BADGES.anggota;
  const canAccessPengurus = ['pengurus', 'admin', 'owner'].includes(currentRole);
  const canAccessAdmin = ['admin', 'owner'].includes(currentRole);

  const kelasJurusanLabel = profile
    ? formatKelasJurusan(profile.kelas, profile.jurusan)
    : sessionUser?.kelas || '';

  const summaryMap = (historySummary ?? {}) as Record<string, number | undefined>;
  const hadirCount = summaryMap.HADIR ?? 0;
  const terlambatCount = summaryMap.TERLAMBAT ?? 0;
  const izinSakitCount = (summaryMap.IZIN ?? 0) + (summaryMap.SAKIT ?? 0);
  const alfaCount = summaryMap.ALFA ?? summaryMap.ALPHA ?? 0;
  const totalSessions = summaryMap.TOTAL ?? 0;

  const presentSessions = hadirCount + terlambatCount;
  const attendancePercent =
    totalSessions > 0 ? Math.round((presentSessions / totalSessions) * 100) : null;

  // A.2 Skema Poin Keaktifan & Predikat Kelayakan Pelantikan
  const poinKeaktifan = Math.max(
    0,
    hadirCount * 10 + terlambatCount * 7 + izinSakitCount * 4 - alfaCount * 5
  );
  const predikatKeaktifan =
    attendancePercent === null
      ? 'Anggota Terdaftar'
      : attendancePercent >= 85
        ? 'Sangat Aktif • Layak Pelantikan'
        : attendancePercent >= 70
          ? 'Aktif • Memenuhi Syarat'
          : 'Perlu Peningkatan Kehadiran';

  // A.1 Payload QR KTA Digital Anggota
  const memberIdVal = profWithStatus?.id ?? sessionUser?.member_id ?? '-';
  const memberNisVal = profWithStatus?.nis ?? sessionUser?.nis ?? '-';
  const memberNamaVal = profile?.nama ?? sessionUser?.nama ?? 'Anggota PMR';
  const ktaQrPayload = JSON.stringify({
    unit: 'PMR-WIRA-SMKN1-PGB',
    member_id: memberIdVal,
    nis: memberNisVal,
    nama: memberNamaVal,
  });
  const ktaQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    ktaQrPayload
  )}`;

  return (
    <div className="space-y-5">
      {/* HERO CARD: Digital Member ID + Live WITA Clock */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#D32F2F] via-red-700 to-red-950 p-5 sm:p-6 text-white shadow-xl shadow-red-950/25 dark:shadow-black/40 ring-1 ring-white/15">
        {/* Dekorasi Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/15 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-12 h-44 w-44 rounded-full bg-rose-400/20 blur-2xl"
        />

        {/* Baris Atas: Role Badge, KTA Digital & Tombol Logout */}
        <div className="relative flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border backdrop-blur-md ${badge.style}`}
            >
              <ShieldCheck size={13} />
              <span>{badge.label}</span>
            </span>
            {isAlumniExempt && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/30 text-indigo-100 border border-indigo-300/40 backdrop-blur-md">
                <GraduationCap size={12} />
                <span>Alumni • Bebas Presensi</span>
              </span>
            )}
            {profile?.angkatan && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/20 text-white/90 border border-white/15">
                Angkatan {profile.angkatan}
              </span>
            )}
            {!isAlumniExempt && attendancePercent !== null && (
              <Link
                href="/absensi/history"
                title="Lihat rekap riwayat presensi"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400/20 hover:bg-emerald-400/30 text-emerald-100 border border-emerald-300/35 transition"
              >
                <TrendingUp size={11} />
                <span>Kehadiran {attendancePercent}%</span>
              </Link>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowKtaModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 active:scale-95 text-xs font-bold text-amber-100 ring-1 ring-amber-300/40 transition-all"
              title="Tampilkan Kartu Anggota & QR Code"
            >
              <IdCard size={14} />
              <span>KTA QR</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-95 text-xs font-bold text-white/95 ring-1 ring-white/20 transition-all"
              title="Keluar dari akun"
              aria-label="Logout"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* Identitas Anggota */}
        <div className="relative mt-4">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-white/80">
            Palang Merah Remaja Wira • SMKN 1 Pringgabaya
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-0.5 truncate">
            {memberNamaVal}
          </h2>
          {(kelasJurusanLabel || profile?.jabatan || sessionUser?.jabatan) && (
            <p className="text-xs sm:text-sm text-white/90 font-medium mt-1">
              {kelasJurusanLabel}
              {profile?.jabatan || sessionUser?.jabatan
                ? `${kelasJurusanLabel ? ' • ' : ''}${profile?.jabatan || sessionUser?.jabatan}`
                : ''}
            </p>
          )}
        </div>

        {/* Pembatas Kaca */}
        <div className="relative my-4 h-px bg-gradient-to-r from-white/25 via-white/15 to-transparent" />

        {/* Baris Bawah: Jam Digital WITA & Tanggal */}
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs text-white/85 font-medium">
              <Calendar size={13} />
              <span>{now ? formatWitaDate(now) : 'Memuat tanggal...'}</span>
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono tracking-tight tabular-nums mt-0.5">
              {now
                ? now.toLocaleTimeString('id-ID', {
                    timeZone: 'Asia/Makassar',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: false,
                  })
                : '--:--:--'}
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/20 backdrop-blur-md border border-white/15 text-xs font-semibold text-white/95">
            <Clock size={13} className="text-emerald-300" />
            <span>WITA • Asia/Makassar</span>
          </div>
        </div>
      </section>

      {/* KARTU INFO STATUS ALUMNI */}
      {isAlumniExempt && (
        <section className="rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-indigo-200/80 dark:border-indigo-800/60 p-4 sm:p-5 shadow-2xs flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-300">
            <GraduationCap size={22} />
          </div>
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-extrabold text-slate-900 dark:text-white">
              Status Keanggotaan: ALUMNI
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Akun alumni dikecualikan dari kewajiban pemindaian QR absensi
              harian/latihan serta tidak tercatat <strong>ALPA</strong>. Anda
              tetap dapat melihat arsip riwayat dan mengakses portal sesuai hak
              akses role Anda.
            </p>
          </div>
        </section>
      )}

      {/* A.2 REKAP KEHADIRAN, POIN KEAKTIFAN & PROGRESS KELAYAKAN */}
      {historySummary && (!isAlumniExempt || totalSessions > 0) && (
        <section aria-label="Rekap Kehadiran dan Poin Keaktifan" className="space-y-3">
          <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                  <Award size={17} />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Poin Keaktifan: <span className="text-[#D32F2F] dark:text-red-400">{poinKeaktifan} pts</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {predikatKeaktifan}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowKtaModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-300 border border-red-200/70 dark:border-red-900/60 text-[11px] font-extrabold hover:bg-[#D32F2F] hover:text-white transition"
              >
                <IdCard size={13} />
                <span>Buka KTA Digital</span>
              </button>
            </div>

            {attendancePercent !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span>Target Kehadiran Pelantikan (Min. 85%)</span>
                  <span className="font-extrabold text-slate-800 dark:text-white">
                    {attendancePercent}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      attendancePercent >= 85
                        ? 'bg-emerald-500'
                        : attendancePercent >= 70
                          ? 'bg-amber-500'
                          : 'bg-[#D32F2F]'
                    }`}
                    style={{ width: `${Math.min(100, attendancePercent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            <Link
              href="/absensi/history"
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3 text-center hover:border-emerald-400/60 transition"
            >
              <div className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 mb-1">
                <CheckCircle2 size={14} />
              </div>
              <p className="text-base sm:text-lg font-extrabold font-mono text-slate-900 dark:text-white leading-tight">
                {hadirCount}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                Hadir
              </p>
            </Link>

            <Link
              href="/absensi/history"
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3 text-center hover:border-amber-400/60 transition"
            >
              <div className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 mb-1">
                <AlertTriangle size={14} />
              </div>
              <p className="text-base sm:text-lg font-extrabold font-mono text-slate-900 dark:text-white leading-tight">
                {terlambatCount}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                Terlambat
              </p>
            </Link>

            <Link
              href={isActiveMember ? '/absensi/izin' : '/absensi/history'}
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3 text-center hover:border-sky-400/60 transition"
            >
              <div className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 mb-1">
                <FileCheck2 size={14} />
              </div>
              <p className="text-base sm:text-lg font-extrabold font-mono text-slate-900 dark:text-white leading-tight">
                {izinSakitCount}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                Izin/Sakit
              </p>
            </Link>

            <Link
              href="/absensi/history"
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3 text-center hover:border-[#D32F2F]/50 transition"
            >
              <div className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-400 mb-1">
                <Layers size={14} />
              </div>
              <p className="text-base sm:text-lg font-extrabold font-mono text-slate-900 dark:text-white leading-tight">
                {totalSessions}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                Total Sesi
              </p>
            </Link>
          </div>
        </section>
      )}

      {/* MENU AKSI UTAMA */}
      {isActiveMember ? (
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          {/* Tombol Scan QR (Primary Action) */}
          <Link
            href="/absensi/scan"
            className="col-span-2 sm:col-span-1 group relative overflow-hidden rounded-2xl bg-gradient-to-br from-red-50/90 via-white to-white dark:from-red-950/35 dark:via-slate-900 dark:to-slate-900 backdrop-blur-sm p-5 shadow-sm border border-red-200/90 dark:border-red-900/60 hover:border-[#D32F2F] dark:hover:border-red-500 hover:shadow-md active:scale-[0.98] transition-all"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-[#D32F2F] text-white shadow-md shadow-red-600/20 flex items-center justify-center group-hover:scale-105 transition-transform">
                <QrCode size={24} />
              </div>
              <ArrowUpRight
                size={18}
                className="text-[#D32F2F]/70 dark:text-red-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </div>
            <div className="mt-4">
              <div className="flex items-center gap-1.5">
                <p className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white">
                  Scan QR
                </p>
                <span className="px-1.5 py-0.5 rounded-md bg-red-100 dark:bg-red-950/80 text-[#D32F2F] dark:text-red-300 text-[10px] font-bold">
                  Utama
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Catat kehadiran sesi
              </p>
            </div>
          </Link>

          {/* Tombol Riwayat */}
          <Link
            href="/absensi/history"
            className="group rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/60 dark:hover:border-red-500/70 hover:shadow-md active:scale-[0.98] transition-all"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center text-[#D32F2F] dark:text-red-400 group-hover:bg-[#D32F2F] group-hover:text-white transition-colors">
                <History size={24} />
              </div>
              <ArrowUpRight
                size={18}
                className="text-slate-300 dark:text-slate-600 group-hover:text-[#D32F2F] dark:group-hover:text-red-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </div>
            <div className="mt-4">
              <p className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                Riwayat
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {totalSessions > 0 ? `${totalSessions} sesi tercatat` : 'Rekap absensi saya'}
              </p>
            </div>
          </Link>

          {/* Tombol Ajukan Izin */}
          <Link
            href="/absensi/izin"
            className="group rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/60 dark:hover:border-red-500/70 hover:shadow-md active:scale-[0.98] transition-all"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center text-[#D32F2F] dark:text-red-400 group-hover:bg-[#D32F2F] group-hover:text-white transition-colors">
                <FilePlus2 size={24} />
              </div>
              <ArrowUpRight
                size={18}
                className="text-slate-300 dark:text-slate-600 group-hover:text-[#D32F2F] dark:group-hover:text-red-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </div>
            <div className="mt-4">
              <p className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                Ajukan Izin
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Izin &amp; sakit latihan
              </p>
            </div>
          </Link>
        </section>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Tombol Arsip Riwayat */}
          <Link
            href="/absensi/history"
            className="group rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-5 shadow-sm border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/60 dark:hover:border-red-500/70 hover:shadow-md active:scale-[0.98] transition-all"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center text-[#D32F2F] dark:text-red-400 group-hover:bg-[#D32F2F] group-hover:text-white transition-colors">
                <History size={24} />
              </div>
              <ArrowUpRight
                size={18}
                className="text-slate-300 dark:text-slate-600 group-hover:text-[#D32F2F] dark:group-hover:text-red-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </div>
            <div className="mt-4">
              <p className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                Arsip Riwayat
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {totalSessions > 0 ? `${totalSessions} catatan terdahulu` : 'Catatan keanggotaan'}
              </p>
            </div>
          </Link>

          {/* Pintasan Portal Admin untuk Alumni Admin/Owner */}
          {canAccessAdmin && (
            <Link
              href="/admin"
              className="group rounded-2xl bg-gradient-to-br from-red-50/90 via-white to-white dark:from-red-950/35 dark:via-slate-900 dark:to-slate-900 backdrop-blur-sm p-5 shadow-sm border border-red-200/90 dark:border-red-900/60 hover:border-[#D32F2F] dark:hover:border-red-500 hover:shadow-md active:scale-[0.98] transition-all"
            >
              <div className="flex items-start justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#D32F2F] text-white shadow-md shadow-red-600/20 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <ShieldAlert size={24} />
                </div>
                <ArrowUpRight
                  size={18}
                  className="text-[#D32F2F]/70 dark:text-red-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
                />
              </div>
              <div className="mt-4">
                <p className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white">
                  Portal Admin
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kelola anggota, sesi &amp; sistem
                </p>
              </div>
            </Link>
          )}
        </section>
      )}

      {/* PINTASAN PORTAL PENGURUS & ADMIN */}
      {canAccessPengurus && (
        <section className="space-y-2.5">
          <Link
            href="/pengurus"
            className="group relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-4 shadow-sm border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/70 dark:hover:border-red-500/70 hover:shadow-md active:scale-[0.99] transition-all flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-50 to-red-50 dark:from-red-950/70 dark:to-slate-800 border border-red-200/60 dark:border-red-900/50 flex items-center justify-center text-[#D32F2F] dark:text-red-400 shrink-0 group-hover:scale-105 transition-transform">
                <ClipboardList size={21} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                    Portal Pengurus PMR
                  </p>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-300 text-[10px] font-bold shrink-0">
                    <Sparkles size={10} />
                    Operasional
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Kelola anggota, verifikasi izin, surat, kas, inventaris &amp; log UKS
                </p>
              </div>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-50 dark:bg-slate-800 group-hover:bg-[#D32F2F] text-slate-400 dark:text-slate-400 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
              <ChevronRight size={17} />
            </div>
          </Link>

          {canAccessAdmin && (
            <Link
              href="/admin"
              className="group relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-4 shadow-sm border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/70 dark:hover:border-red-500/70 hover:shadow-md active:scale-[0.99] transition-all flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-50 to-red-50 dark:from-red-950/70 dark:to-slate-800 border border-red-200/60 dark:border-red-900/50 flex items-center justify-center text-[#D32F2F] dark:text-red-400 shrink-0 group-hover:scale-105 transition-transform">
                  <ShieldAlert size={21} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                      Portal Admin &amp; Pembina
                    </p>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
                      <ShieldCheck size={10} />
                      {currentRole === 'owner' ? 'Owner' : 'Admin'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    Manajemen data anggota
                    {currentRole === 'owner' ? ', hak akses role' : ''} &amp; rekap
                    sistem
                  </p>
                </div>
              </div>
              <div className="w-8 h-8 rounded-full bg-slate-50 dark:bg-slate-800 group-hover:bg-[#D32F2F] text-slate-400 dark:text-slate-400 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                <ChevronRight size={17} />
              </div>
            </Link>
          )}
        </section>
      )}

      {/* PANDUAN SINGKAT */}
      {isActiveMember && (
        <section className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-2xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 mb-3">
            Cara Melakukan Absensi
          </p>
          <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[11px] ring-1 ring-red-200/70 dark:ring-red-900/60">
                1
              </span>
              <span>
                Tekan kartu <strong>Scan QR</strong> untuk mengaktifkan kamera
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[11px] ring-1 ring-red-200/70 dark:ring-red-900/60">
                2
              </span>
              <span>
                Arahkan kamera ke QR Code sesi latihan atau kegiatan dari pengurus
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[11px] ring-1 ring-red-200/70 dark:ring-red-900/60">
                3
              </span>
              <span>Kehadiran dan status waktu tercatat otomatis ke sistem</span>
            </div>
          </div>
        </section>
      )}

      {/* A.1 MODAL KARTU ANGGOTA DIGITAL (KTA) & QR CODE PRIBADI */}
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
                  {profile?.jabatan || sessionUser?.jabatan || badge.label} • {memberStatus}
                </span>
                <h4 className="text-lg font-extrabold tracking-tight">
                  {memberNamaVal}
                </h4>
                <p className="text-xs text-red-100 font-mono">
                  NIS: {memberNisVal} • {kelasJurusanLabel || '-'}
                </p>
                <p className="text-[11px] text-amber-300 font-bold">
                  Poin Keaktifan: {poinKeaktifan} pts ({attendancePercent ?? 100}%)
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