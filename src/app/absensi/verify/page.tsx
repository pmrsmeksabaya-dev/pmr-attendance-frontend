'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Loader2,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ArrowRight,
  KeyRound,
  MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { saveSession } from '@/lib/auth';
import { OrgLogos } from '@/components/OrgLogos';

type PortalType = 'member' | 'pengurus' | 'admin';

const PORTAL_CONFIG: Record<
  PortalType,
  {
    label: string;
    redirectPath: string;
    loginPath: string;
    botCommand: string;
    allowedRoles: string[] | null;
  }
> = {
  member: {
    label: 'Portal Anggota',
    redirectPath: '/absensi',
    loginPath: '/absensi/login',
    botCommand: '!login atau !otp',
    allowedRoles: null,
  },
  pengurus: {
    label: 'Portal Pengurus',
    redirectPath: '/pengurus',
    loginPath: '/pengurus/login',
    botCommand: '!loginpengurus',
    allowedRoles: ['pengurus', 'admin', 'owner'],
  },
  admin: {
    label: 'Portal Admin',
    redirectPath: '/admin',
    loginPath: '/admin/login',
    botCommand: '!loginadmin',
    allowedRoles: ['admin', 'owner'],
  },
};

function resolvePortal(rawPortal: string | null): PortalType {
  const val = (rawPortal || '').toLowerCase().trim();
  if (val === 'pengurus' || val === 'admin') return val;
  return 'member';
}

function cleanMagicToken(rawToken: string | null): string {
  const trimmed = (rawToken || '').trim();
  if (!trimmed) return '';
  const nestedMatch = trimmed.match(/[?&]token=([a-zA-Z0-9._-]+)/i);
  if (nestedMatch?.[1]) return nestedMatch[1];
  return trimmed.replace(/\s+/g, '');
}

function readJwtStatusAnggota(jwtToken?: string | null): string | undefined {
  if (!jwtToken) return undefined;
  try {
    const parts = jwtToken.split('.');
    if (parts.length < 2) return undefined;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64));
    const status = String(parsed?.status_anggota || '').trim().toUpperCase();
    return status || undefined;
  } catch {
    return undefined;
  }
}

function VerifyContent() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token');
  const portal = resolvePortal(params.get('portal'));
  const config = PORTAL_CONFIG[portal];

  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [userName, setUserName] = useState('');
  const [targetPath, setTargetPath] = useState(config.redirectPath);
  const [errorMsg, setErrorMsg] = useState('');

  // Cegah pemanggilan ganda pada React Strict Mode
  const hasVerifiedRef = useRef(false);

  useEffect(() => {
    const cleanToken = cleanMagicToken(token);
    if (!cleanToken) {
      setStatus('error');
      setErrorMsg('Tautan verifikasi tidak lengkap atau token tidak ditemukan.');
      return;
    }

    if (hasVerifiedRef.current) return;
    hasVerifiedRef.current = true;

    api
      .verifyMagic(cleanToken, portal)
      .then((res) => {
        const rawRole = res.user.role || 'anggota';
        const role = rawRole.toLowerCase();

        if (config.allowedRoles && !config.allowedRoles.includes(role)) {
          setStatus('error');
          setErrorMsg(
            `Akses ditolak. Akun Anda berstatus "${rawRole.toUpperCase()}", tidak memiliki izin untuk masuk ke ${config.label}.`
          );
          return;
        }

        const userPayload = res.user as {
          member_id: string | number;
          nama: string;
          role: string;
          kelas?: string;
          jenis_kelamin?: string;
          jabatan?: string;
          status_anggota?: string;
        };

        const resolvedStatusAnggota = (
          userPayload.status_anggota ||
          readJwtStatusAnggota(res.jwt) ||
          'AKTIF'
        )
          .trim()
          .toUpperCase();

        // Alumni yang memiliki hak akses admin/owner diarahkan langsung ke /admin
        // jika login melalui tautan portal member default
        const resolvedRedirect =
          portal === 'member' &&
          resolvedStatusAnggota === 'ALUMNI' &&
          (role === 'admin' || role === 'owner')
            ? '/admin'
            : config.redirectPath;

        setTargetPath(resolvedRedirect);

        saveSession(res.jwt, {
          member_id: userPayload.member_id as never,
          nama: userPayload.nama,
          role: rawRole as never,
          status_anggota: resolvedStatusAnggota as never,
          ...(userPayload.kelas ? { kelas: userPayload.kelas } : {}),
          ...(userPayload.jenis_kelamin
            ? { jenis_kelamin: userPayload.jenis_kelamin }
            : {}),
          ...(userPayload.jabatan ? { jabatan: userPayload.jabatan } : {}),
        } as never);

        setUserName(res.user.nama);
        setStatus('success');
        toast.success(`Selamat datang, ${res.user.nama}!`);
      })
      .catch((e: unknown) => {
        setStatus('error');
        setErrorMsg(
          e instanceof ApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Tautan sudah kedaluwarsa atau tidak valid. Silakan minta link baru via Bot WhatsApp.'
        );
      });
  }, [token, portal, config]);

  // Redirect otomatis dengan cleanup timer saat verifikasi berhasil
  useEffect(() => {
    if (status !== 'success') return;
    const timer = window.setTimeout(() => {
      router.replace(targetPath);
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [status, router, targetPath]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[75vh] px-4 py-6 text-slate-900 dark:text-white">
      <div className="relative overflow-hidden w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 text-center">
        {/* Aksen Garis Atas Merah PMR */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#D32F2F] via-red-600 to-rose-700"
        />

        {/* Baris Logo Organisasi Terpisah di Atas Badge & Judul (Latar Putih Permanen) */}
        <div className="pt-1 mb-5 flex justify-center">
          <div className="inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2.5 shadow-xs border border-slate-200/80 dark:border-white/15">
            <OrgLogos size="lg" />
          </div>
        </div>

        {/* Badge Identitas Portal */}
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-red-50 dark:bg-red-950/70 border border-red-200/80 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 text-[11px] font-bold uppercase tracking-wider mb-5">
          <ShieldCheck size={12} />
          <span>{config.label}</span>
        </div>

        {status === 'verifying' && (
          <div className="py-2">
            <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center mx-auto mb-4">
              <Loader2 className="w-8 h-8 text-[#D32F2F] dark:text-red-400 animate-spin" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Memverifikasi Tautan
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Menghubungkan sesi akun PMR Wira Anda...
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="py-1">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-500 dark:text-emerald-400" />
            </div>
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold mb-2">
              <ShieldCheck size={12} />
              <span>Akses Terverifikasi</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Login Berhasil
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
              Selamat datang kembali,{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {userName}
              </span>
              !
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
              Mengalihkan ke dashboard...
            </p>

            <Link
              href={targetPath}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white py-3.5 px-4 rounded-2xl text-sm font-bold shadow-md shadow-emerald-600/20 transition-all"
            >
              <span>Lanjut ke Dashboard</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div className="py-1">
            <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/60 flex items-center justify-center mx-auto mb-4">
              <XCircle className="w-9 h-9 text-red-500 dark:text-red-400" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Verifikasi Gagal
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              {errorMsg}
            </p>

            <div className="mt-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start text-left gap-2.5">
              <MessageSquare
                size={15}
                className="text-[#D32F2F] dark:text-red-400 shrink-0 mt-0.5"
              />
              <span>
                Kirim perintah{' '}
                <code className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-[#D32F2F] dark:text-red-300">
                  {config.botCommand}
                </code>{' '}
                ke Bot WhatsApp PMR untuk meminta tautan atau kode baru.
              </span>
            </div>

            <div className="mt-5 space-y-2.5">
              <Link
                href={config.loginPath}
                className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white py-3.5 px-4 rounded-2xl text-sm font-bold shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.99] transition-all"
              >
                <KeyRound size={15} />
                <span>Masuk ke {config.label}</span>
                <ArrowRight size={16} />
              </Link>

              {portal !== 'member' && (
                <Link
                  href="/absensi/login"
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 py-2.5 px-4 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 hover:border-[#D32F2F]/50 hover:text-[#D32F2F] dark:hover:text-red-400 transition-all"
                >
                  <span>Masuk sebagai Anggota Biasa</span>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[75vh]">
          <Loader2 className="animate-spin text-[#D32F2F] dark:text-red-400" size={32} />
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}