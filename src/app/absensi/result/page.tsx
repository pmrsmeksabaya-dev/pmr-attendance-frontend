'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  History,
  Home,
  ShieldCheck,
  Clock,
  Calendar,
  User,
  Award,
  MapPin,
  Copy,
  Check,
  AlertTriangle,
  Share2,
  Printer,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatWitaDate, formatWitaTime } from '@/lib/time-client';
import { STATUS_COLORS, StatusKehadiran } from '@/lib/constants';
import { isLoggedIn, getUser, getJwt } from '@/lib/auth';
import { OrgLogos } from '@/components/OrgLogos';

interface SessionMemberInfo {
  nama?: string;
  kelas?: string;
  jenis_kelamin?: string;
  status_anggota?: string;
  role?: string;
}

function readJwtStatus(token?: string | null): string | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    const status = String(json?.status_anggota || '').trim().toUpperCase();
    return status || null;
  } catch {
    return null;
  }
}

function formatJenisKelamin(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === 'L' || upper === 'LAKI-LAKI') return 'Laki-laki';
  if (upper === 'P' || upper === 'PEREMPUAN') return 'Perempuan';
  return raw || '-';
}

function buildReceiptCode(waktu: string, nama: string): string {
  const cleanTs = waktu.replace(/[^0-9]/g, '').slice(-8);
  const initials = nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
  return `PMR-${initials || 'WIRA'}-${cleanTs || 'VALID'}`;
}

function ResultContent() {
  const params = useSearchParams();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionMemberInfo | null>(null);
  const [isAlumniAccount, setIsAlumniAccount] = useState(false);

  const rawNama = params.get('nama') || '';
  const rawKelas = params.get('kelas') || '';
  const rawJk = params.get('jk') || '';
  const kegiatan = params.get('kegiatan') || '';
  const lokasi = params.get('lokasi') || '';
  const tanggal = params.get('tanggal') || '';
  const waktu = params.get('waktu') || '';
  const status = (params.get('status') || 'HADIR').toUpperCase();

  useEffect(() => {
    if (!isLoggedIn()) {
      router.replace('/absensi/login');
      return;
    }

    const current = getUser() as SessionMemberInfo | null;
    setSessionUser(current);

    const effectiveStatus = String(
      current?.status_anggota || readJwtStatus(getJwt()) || 'AKTIF'
    )
      .trim()
      .toUpperCase();

    if (effectiveStatus === 'ALUMNI') {
      setIsAlumniAccount(true);
      router.replace('/absensi');
      return;
    }

    // Jika halaman dibuka langsung tanpa parameter hasil scan, kembalikan ke beranda
    if (!rawNama && !kegiatan) {
      router.replace('/absensi');
    }
  }, [rawNama, kegiatan, router]);

  if (isAlumniAccount || (!rawNama && !kegiatan)) {
    return (
      <div className="flex items-center justify-center py-14">
        <Loader2 className="text-[#D32F2F] dark:text-red-400 animate-spin" size={32} />
      </div>
    );
  }

  const nama = rawNama || sessionUser?.nama || 'Anggota PMR';
  const kelas =
    rawKelas && rawKelas !== '-' ? rawKelas : sessionUser?.kelas || '-';
  const jk = formatJenisKelamin(
    rawJk && rawJk !== '-' ? rawJk : sessionUser?.jenis_kelamin || '-'
  );

  const effectiveDate = tanggal || waktu;
  const isLate = status === 'TERLAMBAT';
  const isPresent = status === 'HADIR';
  const receiptCode = buildReceiptCode(waktu || tanggal, nama);

  const bannerGradient = isLate
    ? 'from-amber-500 via-orange-600 to-amber-700'
    : isPresent
      ? 'from-emerald-500 via-green-600 to-teal-700'
      : 'from-[#D32F2F] via-red-700 to-red-950';

  const badgeStyle =
    STATUS_COLORS[status as StatusKehadiran] ??
    (isPresent
      ? 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800/70'
      : 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/70');

  const buildReceiptText = () => {
    const lines = [
      '*BUKTI PRESENSI PMR WIRA SMKN 1 PRINGGABAYA*',
      `• Kode Bukti: ${receiptCode}`,
      `• Nama: ${nama}`,
      `• Kelas: ${kelas}`,
      `• Kegiatan: ${kegiatan}`,
      lokasi ? `• Lokasi: ${lokasi}` : null,
      effectiveDate ? `• Tanggal: ${formatWitaDate(effectiveDate)}` : null,
      waktu ? `• Waktu Scan: ${formatWitaTime(waktu)} WITA` : null,
      `• Status: *${status}*`,
    ].filter(Boolean);

    return lines.join('\n');
  };

  const handleCopyReceipt = async () => {
    try {
      await navigator.clipboard.writeText(buildReceiptText());
      setCopied(true);
      toast.success('Bukti absensi disalin ke clipboard');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Gagal menyalin bukti absensi');
    }
  };

  const handleShareReceipt = async () => {
    const text = buildReceiptText();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Bukti Presensi PMR Wira SMKN 1 Pringgabaya',
          text,
        });
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyReceipt();
  };

  const handlePrintReceipt = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* Kartu Bukti Kehadiran Bergaya Digital Receipt */}
      <div className="relative overflow-hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 print:bg-white print:text-slate-900 print:shadow-none print:border-slate-300">
        {/* Top Banner Sukses */}
        <div
          className={`relative bg-gradient-to-br ${bannerGradient} px-6 pt-6 pb-8 text-center text-white`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/15 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 -left-10 w-32 h-32 rounded-full bg-black/15 blur-2xl"
          />

          {/* Baris Logo Resmi Terpisah di Atas Badge & Judul (Latar Putih Permanen) */}
          <div className="relative mb-4 flex justify-center">
            <div className="inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2 shadow-md border border-white/40">
              <OrgLogos size="sm" shape="circle" />
            </div>
          </div>

          <div className="relative w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl ring-1 ring-white/35 flex items-center justify-center mx-auto mb-3 shadow-lg">
            {isLate ? (
              <AlertTriangle className="text-white" size={32} />
            ) : (
              <CheckCircle2 className="text-white" size={34} />
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black/20 border border-white/15 text-[11px] font-bold tracking-wide uppercase mb-1.5">
            <ShieldCheck size={12} />
            <span>Tercatat di Sistem</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {isLate ? 'Absensi Tercatat (Terlambat)' : 'Absensi Berhasil'}
          </h1>
          <p className="text-xs sm:text-sm text-white/85 mt-1">
            Bukti kehadiran digital PMR Wira SMKN 1 Pringgabaya
          </p>
        </div>

        {/* Garis Sobekan Tiket (Perforated Divider) */}
        <div className="relative flex items-center justify-between -mt-3 px-0">
          <div className="w-6 h-6 rounded-full bg-slate-50 dark:bg-slate-950 border-r border-slate-200/80 dark:border-slate-800 -ml-3 print:bg-white" />
          <div className="flex-1 border-t-2 border-dashed border-slate-200 dark:border-slate-800 mx-2" />
          <div className="w-6 h-6 rounded-full bg-slate-50 dark:bg-slate-950 border-l border-slate-200/80 dark:border-slate-800 -mr-3 print:bg-white" />
        </div>

        {/* Detail Informasi Peserta & Kegiatan */}
        <div className="p-5 sm:p-6 pt-4 space-y-4">
          {/* Blok Identitas */}
          <div className="bg-slate-50/90 dark:bg-slate-950/80 rounded-2xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-3 print:bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                <User size={12} className="text-[#D32F2F] dark:text-red-400" />
                <span>Data Anggota</span>
              </div>

              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
                >
                  {copied ? (
                    <>
                      <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Tersalin
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Salin</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleShareReceipt}
                  title="Bagikan bukti presensi"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200/80 dark:border-red-900/50 text-[11px] font-bold text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white dark:hover:bg-[#D32F2F] dark:hover:text-white transition"
                >
                  <Share2 size={12} />
                  <span>Bagikan</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  title="Cetak atau simpan PDF bukti presensi"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
                >
                  <Printer size={12} />
                  <span className="hidden sm:inline">Cetak</span>
                </button>
              </div>
            </div>

            <Row label="Nama Lengkap" value={nama} bold />
            <Row label="Kelas" value={kelas} />
            <Row label="Jenis Kelamin" value={jk} />
          </div>

          {/* Blok Detail Kegiatan */}
          <div className="bg-slate-50/90 dark:bg-slate-950/80 rounded-2xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-3 print:bg-slate-50">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                <Award size={12} className="text-[#D32F2F] dark:text-red-400" />
                <span>Detail Sesi Kegiatan</span>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                {receiptCode}
              </span>
            </div>

            <Row label="Kegiatan" value={kegiatan} bold />
            {lokasi && (
              <Row
                label="Lokasi"
                value={lokasi}
                icon={<MapPin size={13} className="text-slate-400 shrink-0" />}
              />
            )}
            {effectiveDate && (
              <Row
                label="Tanggal"
                value={formatWitaDate(effectiveDate)}
                icon={<Calendar size={13} className="text-slate-400 shrink-0" />}
              />
            )}
            {waktu && (
              <Row
                label="Waktu Scan"
                value={`${formatWitaTime(waktu)} WITA`}
                highlight
                mono
                icon={<Clock size={13} className="text-[#D32F2F] dark:text-red-400 shrink-0" />}
              />
            )}
            <Row label="Status" value={status} badge={badgeStyle} />
          </div>
        </div>
      </div>

      {/* Tombol Navigasi */}
      <div className="grid grid-cols-2 gap-3.5 print:hidden">
        <Link
          href="/absensi/history"
          className="inline-flex items-center justify-center gap-2 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 py-3.5 px-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-sm font-bold shadow-2xs hover:border-[#D32F2F]/60 dark:hover:border-red-500/60 hover:text-[#D32F2F] dark:hover:text-red-400 active:scale-[0.98] transition-all"
        >
          <History size={16} />
          <span>Lihat Riwayat</span>
        </Link>
        <Link
          href="/absensi"
          className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white py-3.5 px-4 rounded-2xl text-sm font-bold shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.98] transition-all"
        >
          <Home size={16} />
          <span>Ke Beranda</span>
        </Link>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  highlight,
  bold,
  mono,
  badge,
  icon,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  bold?: boolean;
  mono?: boolean;
  badge?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-start gap-4">
      <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 shrink-0">
        {label}
      </span>
      {badge ? (
        <span
          className={`text-xs px-3 py-1 rounded-full font-bold border shrink-0 ${badge}`}
        >
          {value}
        </span>
      ) : (
        <span
          className={`inline-flex items-center justify-end gap-1.5 min-w-0 text-xs sm:text-sm text-right break-words ${
            highlight
              ? 'text-[#D32F2F] dark:text-red-400 font-bold'
              : bold
                ? 'text-slate-900 dark:text-white font-bold'
                : 'text-slate-800 dark:text-slate-200 font-semibold'
          } ${mono ? 'font-mono tabular-nums' : ''}`}
        >
          {icon}
          <span className="break-words">{value}</span>
        </span>
      )}
    </div>
  );
}

export default function ResultPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-14">
          <Loader2 className="text-[#D32F2F] dark:text-red-400 animate-spin" size={32} />
        </div>
      }
    >
      <ResultContent />
    </Suspense>
  );
}