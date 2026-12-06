'use client';

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Loader2,
  CheckCircle2,
  XCircle,
  KeyRound,
  ClipboardPaste,
  ArrowRight,
  ShieldCheck,
  MessageSquare,
  ClipboardList,
  ShieldAlert,
  X,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { saveSession, isLoggedIn } from '@/lib/auth';
import { OrgLogos } from '@/components/OrgLogos';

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

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenFromUrl = params.get('token');

  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'input'>('loading');
  const [message, setMessage] = useState('Memverifikasi kode...');
  const [manualToken, setManualToken] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasProcessedUrlRef = useRef(false);

  // Fungsi untuk memproses token Magic Link (!login) maupun kode OTP 6-digit (!otp)
  const processToken = useCallback(async (rawInput: string) => {
    const cleanToken = extractToken(rawInput, true);
    if (!cleanToken) {
      setStatus('error');
      setMessage('Kode login atau OTP tidak boleh kosong.');
      return;
    }

    setStatus('loading');
    setMessage('Memverifikasi akses anggota...');
    setIsSubmitting(true);

    try {
      const res = await api.verifyMagic(cleanToken, 'member');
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
        role: userPayload.role as never,
        ...(userPayload.kelas ? { kelas: userPayload.kelas } : {}),
        ...(userPayload.jenis_kelamin
          ? { jenis_kelamin: userPayload.jenis_kelamin }
          : {}),
        ...(userPayload.jabatan ? { jabatan: userPayload.jabatan } : {}),
      } as never);

      setStatus('success');
      setMessage(`Selamat datang, ${res.user.nama}!`);
      toast.success('Login berhasil');
    } catch (e: unknown) {
      setStatus('error');
      setMessage(
        e instanceof ApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Gagal verifikasi. Minta link atau kode baru via Bot WhatsApp.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  // Redirect otomatis dengan cleanup timer saat status berubah menjadi success
  useEffect(() => {
    if (status !== 'success') return;
    const timer = window.setTimeout(() => {
      router.replace('/absensi');
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [status, router]);

  // Cek sesi atau token dari URL saat pertama kali load
  useEffect(() => {
    if (tokenFromUrl) {
      if (hasProcessedUrlRef.current) return;
      hasProcessedUrlRef.current = true;
      processToken(tokenFromUrl);
    } else if (isLoggedIn()) {
      router.replace('/absensi');
    } else {
      setStatus('input');
    }
  }, [tokenFromUrl, router, processToken]);

  // Handle input change (otomatis ekstrak jika user paste full URL Magic Link)
  const handleTokenChange = (value: string) => {
    const extracted = extractToken(value, false);
    setManualToken(extracted);

    if (value.includes('token=') && extracted.length >= 6 && !isSubmitting) {
      processToken(extracted);
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const extracted = extractToken(pasted, true);
    if (extracted && extracted !== pasted) {
      e.preventDefault();
      setManualToken(extracted);
      if (extracted.length >= 6 && !isSubmitting) {
        processToken(extracted);
      }
    }
  };

  // Handle submit form manual
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualToken.trim().length >= 6 && !isSubmitting) {
      processToken(manualToken.trim());
    }
  };

  // Tempel kode atau URL dari clipboard
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const extracted = extractToken(text, true);
      if (extracted) {
        setManualToken(extracted);
        toast.success('Kode ditempel dari clipboard');
        if (extracted.length >= 6 && !isSubmitting) {
          processToken(extracted);
        }
      } else {
        toast.error('Clipboard kosong');
      }
    } catch {
      toast.error('Izinkan akses clipboard atau tempel manual (Ctrl+V / Tekan Lama)');
    }
  };

  const handleRetryManual = () => {
    setStatus('input');
    setManualToken('');
    if (tokenFromUrl) {
      router.replace('/absensi/login');
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[75vh] px-4 py-6 text-slate-900 dark:text-white text-center">
      {status === 'loading' && (
        <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 p-8 flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center mb-4">
            <Loader2 className="w-8 h-8 text-[#D32F2F] dark:text-red-400 animate-spin" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Memproses...
          </h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1.5 text-xs sm:text-sm">
            {message}
          </p>
        </div>
      )}

      {status === 'success' && (
        <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-emerald-200 dark:border-emerald-800/60 p-8 flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center mb-4">
            <CheckCircle2 className="w-9 h-9 text-emerald-500 dark:text-emerald-400" />
          </div>
          <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold mb-1.5">
            <ShieldCheck size={12} />
            <span>Terverifikasi</span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Login Berhasil
          </h2>
          <p className="text-slate-600 dark:text-slate-300 mt-1.5 text-sm">
            {message}
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
            Mengalihkan ke dashboard absensi...
          </p>

          <Link
            href="/absensi"
            className="mt-5 w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white py-3 px-4 rounded-2xl text-sm font-bold shadow-md shadow-emerald-600/20 transition-all"
          >
            <span>Lanjut ke Dashboard</span>
            <ArrowRight size={16} />
          </Link>
        </div>
      )}

      {status === 'error' && (
        <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-red-200 dark:border-red-900/60 p-8 flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 flex items-center justify-center mb-4">
            <XCircle className="w-9 h-9 text-red-500 dark:text-red-400" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Login Gagal
          </h2>
          <p className="text-slate-600 dark:text-slate-300 mt-2 text-xs sm:text-sm leading-relaxed max-w-sm">
            {message}
          </p>
          <button
            type="button"
            onClick={handleRetryManual}
            className="mt-6 w-full bg-gradient-to-r from-[#D32F2F] to-red-600 text-white py-3 px-4 rounded-2xl text-sm font-bold shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.98] transition-all"
          >
            Masukkan Kode Manual
          </button>
        </div>
      )}

      {status === 'input' && (
        <div className="relative overflow-hidden w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
          {/* Aksen Garis Atas Merah PMR */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#D32F2F] via-red-600 to-rose-700"
          />

          {/* Header Vertikal: Baris Logo terpisah di atas badge & judul */}
          <div className="flex flex-col items-center text-center pt-1">
            <div className="mb-4 inline-flex items-center justify-center rounded-2xl bg-white px-4 py-2.5 shadow-xs border border-slate-200/80 dark:border-white/15">
              <OrgLogos size="lg" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-red-50 dark:bg-red-950/70 border border-red-200/80 dark:border-red-900/60 text-[#D32F2F] dark:text-red-300 text-[11px] font-bold uppercase tracking-wider mb-2.5">
              <KeyRound size={12} />
              <span>Autentikasi Anggota</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              PMR Wira Smeksabaya
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 mb-6 leading-relaxed">
              Masukkan <b className="text-slate-700 dark:text-slate-200">Kode OTP (6 digit)</b>,{' '}
              <b className="text-slate-700 dark:text-slate-200">Token (8 karakter)</b>, atau tempel{' '}
              <b className="text-slate-700 dark:text-slate-200">Magic Link</b> dari Bot WhatsApp PMR.
            </p>
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-4">
            <div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  autoCapitalize="off"
                  aria-label="Kode OTP atau Token Login"
                  value={manualToken}
                  onChange={(e) => handleTokenChange(e.target.value)}
                  onPaste={handleInputPaste}
                  placeholder="482910 / uqFe1dME"
                  className="w-full px-10 py-3.5 bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-600 border border-slate-200 dark:border-slate-800 rounded-2xl focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 outline-none text-center text-lg sm:text-xl font-bold tracking-[0.18em] font-mono transition-all"
                  autoFocus
                />
                {manualToken.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualToken('')}
                    aria-label="Hapus kode"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between mt-2 px-1">
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {manualToken.trim().length > 0
                    ? `${manualToken.trim().length} karakter terdeteksi`
                    : 'OTP 6 digit / Token 8 karakter'}
                </span>
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
                >
                  <ClipboardPaste size={12} />
                  <span>Tempel Kode</span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || manualToken.trim().length < 6}
              className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D32F2F] to-red-600 text-white py-3.5 rounded-2xl text-sm font-bold shadow-lg shadow-red-600/20 hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all"
            >
              <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk Sekarang'}</span>
              {!isSubmitting && <ArrowRight size={16} />}
            </button>
          </form>

          {/* Panduan Mendapatkan Kode */}
          <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800 rounded-2xl text-left">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 mb-2.5">
              <MessageSquare size={14} className="text-[#D32F2F] dark:text-red-400" />
              <span>Cara Mendapatkan Kode Login</span>
            </div>
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-red-100 dark:bg-red-950/80 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5 ring-1 ring-red-200/60 dark:ring-red-900/60">
                  1
                </span>
                <span>Buka chat pribadi WhatsApp resmi Bot PMR Wira</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-red-100 dark:bg-red-950/80 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5 ring-1 ring-red-200/60 dark:ring-red-900/60">
                  2
                </span>
                <span>
                  Kirim perintah{' '}
                  <code className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded font-mono text-[#D32F2F] dark:text-red-300 font-semibold">
                    !login
                  </code>{' '}
                  atau{' '}
                  <code className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded font-mono text-[#D32F2F] dark:text-red-300 font-semibold">
                    !otp
                  </code>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-red-100 dark:bg-red-950/80 text-[#D32F2F] dark:text-red-400 font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5 ring-1 ring-red-200/60 dark:ring-red-900/60">
                  3
                </span>
                <span>Klik tautan langsung atau tempel kode balasan bot di kolom atas</span>
              </li>
            </ol>
          </div>

          {/* Tautan Pindah Portal */}
          <div className="mt-5 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Link
              href="/pengurus/login"
              className="inline-flex items-center gap-1 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <ClipboardList size={13} />
              <span>Portal Pengurus</span>
            </Link>
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1 hover:text-[#D32F2F] dark:hover:text-red-400 transition"
            >
              <ShieldAlert size={13} />
              <span>Portal Admin</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[75vh]">
          <Loader2 className="animate-spin text-[#D32F2F] dark:text-red-400" size={32} />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}