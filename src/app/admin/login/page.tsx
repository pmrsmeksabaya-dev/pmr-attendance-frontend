'use client';

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Loader2,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  ArrowRight,
  ClipboardPaste,
  UserCheck,
  ClipboardList,
  Terminal,
  X,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { saveSession, getUser, isLoggedIn } from '@/lib/auth';
import { OrgLogos } from '@/components/OrgLogos';
import { ThemeToggle } from '@/components/ThemeToggle';

function extractToken(raw: string, fromPaste = false): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // 1. Ekstrak parameter ?token=... atau &token=... dari URL Magic Link
  const urlMatch = trimmed.match(/[?&]token=([a-zA-Z0-9._-]+)/i);
  if (urlMatch?.[1]) return urlMatch[1];

  // 2. Hapus spasi pemisah jika pengguna menempel OTP berformat "482 910"
  const compact = trimmed.replace(/\s+/g, '');
  if (/^[a-zA-Z0-9._-]{4,64}$/.test(compact)) {
    return compact;
  }

  // 3. Jika ditempel dari teks pesan WhatsApp lengkap, cari kode OTP 6 digit
  if (fromPaste) {
    const otpMatch = trimmed.match(/\b(\d{6})\b/);
    if (otpMatch?.[1]) return otpMatch[1];
  }

  return trimmed;
}

function AdminLoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenFromUrl = params.get('token');

  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(Boolean(tokenFromUrl));
  const processedRef = useRef(false);
  const submittingRef = useRef(false);

  const handleVerify = useCallback(
    async (rawToken: string) => {
      const clean = extractToken(rawToken, true);
      if (!clean || submittingRef.current) return;

      submittingRef.current = true;
      setLoading(true);
      try {
        // Validasi khusus token/OTP dari perintah !loginadmin
        const res = await api.verifyMagic(clean, 'admin');
        const rawRole = res.user.role || '';
        const role = rawRole.toLowerCase();

        if (role !== 'admin' && role !== 'owner') {
          toast.error(
            `Akses ditolak. Akun Anda berstatus "${rawRole.toUpperCase() || 'ANGGOTA'}", bukan Admin atau Owner.`
          );
          router.replace(role === 'pengurus' ? '/pengurus' : '/absensi');
          return;
        }

        const userPayload = res.user as {
          member_id: string | number;
          nama: string;
          role: string;
          kelas?: string;
          jenis_kelamin?: string;
          jabatan?: string;
        };

        saveSession(res.jwt, {
          member_id: userPayload.member_id as never,
          nama: userPayload.nama,
          role: rawRole as never,
          ...(userPayload.kelas ? { kelas: userPayload.kelas } : {}),
          ...(userPayload.jenis_kelamin
            ? { jenis_kelamin: userPayload.jenis_kelamin }
            : {}),
          ...(userPayload.jabatan ? { jabatan: userPayload.jabatan } : {}),
        } as never);

        toast.success(`Selamat datang di Panel Admin, ${res.user.nama}!`);
        router.replace('/admin');
      } catch (e: unknown) {
        toast.error(
          e instanceof ApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Kode login tidak valid, salah portal, atau kedaluwarsa.'
        );
        setLoading(false);
        submittingRef.current = false;
        if (tokenFromUrl) {
          router.replace('/admin/login');
        }
      }
    },
    [router, tokenFromUrl]
  );

  useEffect(() => {
    if (tokenFromUrl) {
      if (processedRef.current) return;
      processedRef.current = true;
      setToken(extractToken(tokenFromUrl, true));
      handleVerify(tokenFromUrl);
      return;
    }

    if (isLoggedIn()) {
      const u = getUser();
      const role = (u?.role || '').toLowerCase();
      if (role === 'admin' || role === 'owner') {
        router.replace('/admin');
      } else if (role === 'pengurus') {
        router.replace('/pengurus');
      } else {
        router.replace('/absensi');
      }
    }
  }, [tokenFromUrl, router, handleVerify]);

  const handleInputChange = (value: string) => {
    const extracted = extractToken(value, false);
    setToken(extracted);

    if (
      (value.includes('token=') && extracted.length >= 6) ||
      /^\d{6}$/.test(extracted)
    ) {
      handleVerify(extracted);
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const extracted = extractToken(pasted, true);
    if (extracted && extracted !== pasted) {
      e.preventDefault();
      setToken(extracted);
      if (extracted.length >= 6) {
        handleVerify(extracted);
      }
    }
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        toast.error('Clipboard kosong.');
        return;
      }
      const extracted = extractToken(clip, true);
      setToken(extracted);
      toast.success('Kode ditempel dari clipboard.');

      if (extracted.length >= 6) {
        handleVerify(extracted);
      }
    } catch {
      toast.error(
        'Izin clipboard ditolak. Tempel manual menggunakan Ctrl+V / Tekan Lama.'
      );
    }
  };

  if (tokenFromUrl && loading) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-4">
        <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center">
          <Loader2 className="animate-spin text-[#D32F2F] dark:text-red-400" size={32} />
        </div>
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 text-center">
          Memverifikasi Magic Link Admin Control Portal...
        </p>
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 transition-colors duration-200">
      {/* Tombol Tema di Sudut Kanan Atas */}
      <div className="fixed top-4 right-4 z-40">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {/* Header dengan Baris Logo Terpisah (Latar Putih Permanen) */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#D32F2F] via-red-700 to-red-950 p-6 text-center text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-white/15 blur-2xl"
          />

          <div className="relative mb-3.5 flex justify-center">
            <div className="inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2 shadow-md border border-white/40">
              <OrgLogos size="lg" shape="circle" />
            </div>
          </div>

          <div className="relative inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black/20 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-white/95 mb-1.5">
            <ShieldAlert size={11} />
            <span>Akses Terbatas • Admin &amp; Owner</span>
          </div>

          <h1 className="relative text-xl sm:text-2xl font-extrabold tracking-tight">
            Admin Control Portal
          </h1>
          <p className="relative text-xs text-white/85 mt-1">
            Panel Manajemen &amp; Pembina — SMKN 1 Pringgabaya
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (token.trim().length >= 6 && !loading) {
              handleVerify(token);
            }
          }}
          className="p-6 sm:p-8 space-y-4"
        >
          <div className="flex items-start gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-red-50/80 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/50 px-3.5 py-3 rounded-2xl leading-relaxed">
            <ShieldAlert
              size={16}
              className="shrink-0 mt-0.5 text-[#D32F2F] dark:text-red-400"
            />
            <span>
              Kirim{' '}
              <code className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-950 border border-red-200/70 dark:border-slate-700 font-mono font-extrabold text-[#D32F2F] dark:text-red-300">
                !loginadmin
              </code>{' '}
              melalui <b className="text-slate-900 dark:text-white">Chat Pribadi (Japri)</b> ke Bot WhatsApp PMR untuk
              mendapatkan <b className="text-slate-900 dark:text-white">Magic Link</b> atau{' '}
              <b className="text-slate-900 dark:text-white">Kode OTP 6-Digit</b> (khusus
              Admin &amp; Owner).
            </span>
          </div>

          <div>
            <label
              htmlFor="admin-token-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Kode OTP (6 Digit) / Token Magic Link
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              />
              <input
                id="admin-token-input"
                type="text"
                autoComplete="one-time-code"
                spellCheck={false}
                autoCapitalize="off"
                required
                value={token}
                onChange={(e) => handleInputChange(e.target.value)}
                onPaste={handleInputPaste}
                placeholder="482910 / tempel link"
                className="w-full pl-10 pr-9 py-3 bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-sm sm:text-base font-bold tracking-wider text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition-all"
                autoFocus
              />
              {token.length > 0 && (
                <button
                  type="button"
                  onClick={() => setToken('')}
                  aria-label="Hapus kode"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between mt-2 px-0.5">
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {token.trim().length > 0
                  ? `${token.trim().length} karakter terdeteksi`
                  : 'OTP 6 digit / Token Magic Link'}
              </span>
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
              >
                <ClipboardPaste size={12} />
                <span>Tempel Kode</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || token.trim().length < 6}
            className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white font-bold py-3.5 rounded-xl text-xs sm:text-sm shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all"
          >
            {loading ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                <span>Memverifikasi Akses...</span>
              </>
            ) : (
              <>
                <span>Masuk ke Dashboard Admin</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>

          {/* Info Keamanan */}
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Akses terbatas &amp; tercatat di Audit Log sistem.</span>
          </div>

          {/* Tautan Pindah Portal */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Link
              href="/absensi/login"
              className="inline-flex items-center gap-1 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <UserCheck size={13} />
              <span>Login Anggota</span>
            </Link>

            <Link
              href="/pengurus/login"
              className="inline-flex items-center gap-1 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <ClipboardList size={13} />
              <span>Portal Pengurus</span>
            </Link>
          </div>
        </form>
      </div>

      {/* Developer Credit */}
      <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 dark:bg-slate-900/95 border border-slate-700/80 dark:border-slate-800 text-[10px] font-mono text-slate-300 shadow-2xs">
        <Terminal size={11} className="text-cyan-400 shrink-0" />
        <span>Built by</span>
        <span className="font-extrabold tracking-wide text-cyan-300">
          &lt;KyyTech /&gt;
        </span>
        <span aria-hidden="true">⚡</span>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
          <Loader2 className="animate-spin text-[#D32F2F] dark:text-red-400" size={32} />
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}