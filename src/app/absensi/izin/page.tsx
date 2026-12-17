'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CalendarDays,
  FileText,
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  ArrowLeft,
  Info,
  Stethoscope,
  FileCheck2,
  History,
  AlertTriangle,
  UploadCloud,
  Trash2,
  ExternalLink,
  Image as ImageIcon,
  GraduationCap,
  ShieldCheck,
  IdCard,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, IzinRequestItem } from '@/lib/api';
import { isLoggedIn, clearSession, getJwt, getUser } from '@/lib/auth';
import { formatWitaDate, formatWitaDateTime } from '@/lib/time-client';
import { formatKelasJurusan } from '@/lib/jurusan';

type MyIzinDisplayItem = IzinRequestItem & {
  keterangan?: string | null;
  bukti_url?: string | null;
  review_note?: string | null;
  reviewed_at?: string | null;
};

type StatusFilter = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
).replace(/\/$/, '');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

const STATUS_LEFT_ACCENT: Record<string, string> = {
  APPROVED: 'border-l-emerald-500',
  REJECTED: 'border-l-rose-500',
  PENDING: 'border-l-amber-500',
};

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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readStatusFromJwt(token?: string | null): string | null {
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

export default function MemberIzinPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [history, setHistory] = useState<MyIzinDisplayItem[]>([]);
  const [memberStatus, setMemberStatus] = useState<string>('AKTIF');
  const [memberRole, setMemberRole] = useState<string>('anggota');
  const [memberProfile, setMemberProfile] = useState<{
    id?: string | number;
    nis?: string;
    nama?: string;
    kelas?: string;
    jurusan?: string;
    jabatan?: string;
  } | null>(null);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStep, setUploadStep] = useState<'IDLE' | 'UPLOADING' | 'SAVING'>(
    'IDLE'
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [showKtaModal, setShowKtaModal] = useState(false);

  const [form, setForm] = useState({
    tanggal: getTodayWitaDate(),
    jenis: 'IZIN' as 'IZIN' | 'SAKIT',
    alasan: '',
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);

  const isAlumniExempt = memberStatus === 'ALUMNI';
  const isNonAktif = memberStatus !== 'AKTIF' && !isAlumniExempt;

  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith('image/')) {
      setFilePreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  const loadHistory = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getMyIzin();
      const rawList = Array.isArray(res?.data) ? res.data : [];
      const normalized: MyIzinDisplayItem[] = rawList.map((item) => {
        const raw = item as MyIzinDisplayItem & Record<string, unknown>;
        return {
          ...raw,
          tanggal: String(raw.tanggal || raw.tanggal_izin || ''),
          tanggal_izin: String(raw.tanggal_izin || raw.tanggal || ''),
          jenis: String(raw.jenis || 'IZIN').toUpperCase() as 'IZIN' | 'SAKIT',
          alasan: String(raw.alasan ?? raw.keterangan ?? ''),
          bukti_url: raw.bukti_url ? String(raw.bukti_url).trim() : null,
          status: String(raw.status || 'PENDING').toUpperCase() as
            | 'PENDING'
            | 'APPROVED'
            | 'REJECTED',
        };
      });
      setHistory(normalized);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        toast.error('Sesi login telah berakhir, silakan masuk kembali.');
        router.replace('/absensi/login');
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Gagal memuat riwayat izin.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadProfileAndData = useCallback(async () => {
    const token = getJwt();
    const jwtStatus = readStatusFromJwt(token);
    if (jwtStatus) {
      setMemberStatus(jwtStatus);
    }

    try {
      setCheckingProfile(true);
      const meRes = await fetch(`${API_BASE_URL}/api/public/me`, {
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (meRes.status === 401) {
        clearSession();
        toast.error('Sesi login telah berakhir, silakan masuk kembali.');
        router.replace('/absensi/login');
        return;
      }

      if (meRes.ok) {
        const mePayload = await meRes.json().catch(() => ({}));
        const profile = mePayload?.data ?? mePayload;
        const resolvedStatus = String(
          profile?.status_anggota || jwtStatus || 'AKTIF'
        )
          .trim()
          .toUpperCase();
        const resolvedRole = String(profile?.role || 'anggota')
          .trim()
          .toLowerCase();

        setMemberStatus(resolvedStatus);
        setMemberRole(resolvedRole);
        setMemberProfile({
          id: profile?.id,
          nis: profile?.nis,
          nama: profile?.nama,
          kelas: profile?.kelas,
          jurusan: profile?.jurusan,
          jabatan: profile?.jabatan,
        });

        if (resolvedStatus !== 'AKTIF') {
          setLoading(false);
          return;
        }
      }
    } catch {
      if (jwtStatus && jwtStatus !== 'AKTIF') {
        setLoading(false);
        return;
      }
    } finally {
      setCheckingProfile(false);
    }

    await loadHistory();
  }, [router, loadHistory]);

  useEffect(() => {
    if (!isLoggedIn()) {
      router.replace('/absensi/login');
      return;
    }
    loadProfileAndData();
  }, [router, loadProfileAndData]);

  const counts = useMemo(() => {
    return history.reduce(
      (acc, item) => {
        acc.ALL += 1;
        const st = (item.status || 'PENDING').toUpperCase();
        if (st === 'PENDING') acc.PENDING += 1;
        else if (st === 'APPROVED') acc.APPROVED += 1;
        else if (st === 'REJECTED') acc.REJECTED += 1;
        return acc;
      },
      { ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 }
    );
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (statusFilter === 'ALL') return history;
    return history.filter(
      (item) => (item.status || 'PENDING').toUpperCase() === statusFilter
    );
  }, [history, statusFilter]);

  const existingSameDateSubmission = useMemo(() => {
    if (!form.tanggal) return null;
    return (
      history.find((item) => {
        const itemDate = (item.tanggal || item.tanggal_izin || '').slice(0, 10);
        const st = (item.status || 'PENDING').toUpperCase();
        return (
          itemDate === form.tanggal && (st === 'PENDING' || st === 'APPROVED')
        );
      }) || null
    );
  }, [history, form.tanggal]);

  const validateAndSelectFile = (file?: File | null): boolean => {
    if (!file) return false;

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      toast.error(
        'Format file tidak didukung. Gunakan foto JPG, PNG, WEBP, atau dokumen PDF.'
      );
      return false;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error('Ukuran file maksimal 5 MB.');
      return false;
    }

    setSelectedFile(file);
    return true;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!validateAndSelectFile(file)) {
      e.target.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!submitting) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (submitting) return;
    const file = e.dataTransfer.files?.[0];
    validateAndSelectFile(file);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isAlumniExempt) {
      toast.error(
        'Akun berstatus ALUMNI dikecualikan dari absensi dan tidak perlu mengajukan izin.'
      );
      return;
    }

    if (isNonAktif) {
      toast.error(
        'Hanya anggota berstatus AKTIF yang dapat mengajukan izin.'
      );
      return;
    }

    const cleanAlasan = form.alasan.trim();

    if (!form.tanggal) {
      toast.error('Pilih tanggal kegiatan atau latihan terlebih dahulu.');
      return;
    }

    if (cleanAlasan.length < 5) {
      toast.error('Tuliskan alasan izin/sakit minimal 5 karakter.');
      return;
    }

    if (!selectedFile) {
      toast.error(
        'Dokumentasi izin (surat dokter, surat keterangan orang tua, atau bukti perjalanan) wajib dilampirkan.'
      );
      return;
    }

    try {
      setSubmitting(true);
      const token = getJwt() || '';

      setUploadStep('UPLOADING');
      const formData = new FormData();
      formData.append('file', selectedFile);

      const uploadRes = await fetch(
        `${API_BASE_URL}/api/public/me/izin/upload-bukti`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: formData,
        }
      );

      const uploadPayload = await uploadRes.json().catch(() => ({}));
      if (uploadRes.status === 401) {
        clearSession();
        toast.error('Sesi login telah berakhir, silakan masuk kembali.');
        router.replace('/absensi/login');
        return;
      }
      if (!uploadRes.ok || !uploadPayload?.url) {
        throw new Error(
          uploadPayload?.error ||
            uploadPayload?.message ||
            'Gagal mengunggah file dokumentasi izin.'
        );
      }

      setUploadStep('SAVING');
      const submitRes = await fetch(`${API_BASE_URL}/api/public/me/izin`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          tanggal: form.tanggal,
          tanggal_izin: form.tanggal,
          jenis: form.jenis,
          alasan: cleanAlasan,
          bukti_url: uploadPayload.url,
        }),
      });

      const submitPayload = await submitRes.json().catch(() => ({}));
      if (submitRes.status === 401) {
        clearSession();
        toast.error('Sesi login telah berakhir, silakan masuk kembali.');
        router.replace('/absensi/login');
        return;
      }
      if (!submitRes.ok) {
        throw new Error(
          submitPayload?.error ||
            submitPayload?.message ||
            'Gagal mengirim pengajuan izin.'
        );
      }

      toast.success(
        'Pengajuan & dokumentasi terkirim! Menunggu verifikasi Pengurus.'
      );
      setForm((prev) => ({ ...prev, alasan: '' }));
      clearSelectedFile();
      setStatusFilter('ALL');
      await loadHistory();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal mengirim pengajuan izin.';
      toast.error(message);
    } finally {
      setSubmitting(false);
      setUploadStep('IDLE');
    }
  };

  const renderStatusBadge = (status: string) => {
    const normalized = (status || 'PENDING').toUpperCase();
    if (normalized === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 border border-emerald-200/80 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800/60">
          <CheckCircle2 className="h-3.5 w-3.5" /> Disetujui
        </span>
      );
    }
    if (normalized === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-800 border border-rose-200/80 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-800/60">
          <XCircle className="h-3.5 w-3.5" /> Ditolak
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 border border-amber-200/80 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800/60">
        <Clock className="h-3.5 w-3.5" /> Menunggu Verifikasi
      </span>
    );
  };

  const trimmedLen = form.alasan.trim().length;
  const canSubmit = !submitting && trimmedLen >= 5 && Boolean(selectedFile);

  const sessionObj = getUser() as {
    member_id?: string | number;
    nis?: string;
    nama?: string;
    kelas?: string;
    jabatan?: string;
  } | null;

  const memberNamaVal = memberProfile?.nama || sessionObj?.nama || 'Anggota PMR';
  const memberNisVal = memberProfile?.nis || sessionObj?.nis || '-';
  const memberKelasVal = memberProfile?.kelas
    ? formatKelasJurusan(memberProfile.kelas, memberProfile.jurusan)
    : sessionObj?.kelas || '-';
  const ktaQrPayload = JSON.stringify({
    unit: 'PMR-WIRA-SMKN1-PGB',
    member_id: memberProfile?.id ?? sessionObj?.member_id ?? '-',
    nis: memberNisVal,
    nama: memberNamaVal,
  });
  const ktaQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    ktaQrPayload
  )}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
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

        <div className="relative flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white/95">
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Presensi PMR Wira • SMKN 1 Pringgabaya</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Pengajuan Izin &amp; Sakit
            </h1>
            <p className="text-xs sm:text-sm text-white/85 max-w-xl leading-relaxed">
              Ajukan ketidakhadiran latihan atau piket UKS beserta dokumentasi
              pendukung. Status otomatis tersinkron ke rekap absensi setelah
              disetujui pengurus.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            <Link
              href="/absensi"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 active:scale-[0.98] border border-white/20 text-xs font-bold text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Beranda</span>
            </Link>

            <button
              type="button"
              onClick={() => setShowKtaModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 active:scale-[0.98] border border-amber-300/40 text-xs font-extrabold text-amber-100 transition"
            >
              <IdCard className="h-3.5 w-3.5" />
              <span>KTA QR</span>
            </button>

            <Link
              href="/absensi/history"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] text-xs font-extrabold shadow-sm transition"
            >
              <History className="h-3.5 w-3.5" />
              <span>Riwayat</span>
            </Link>
          </div>
        </div>
      </section>

      {/* PANEL PENGECUALIAN ALUMNI */}
      {!checkingProfile && isAlumniExempt ? (
        <section className="rounded-3xl border border-indigo-200/80 dark:border-indigo-800/60 bg-white/95 dark:bg-slate-900/95 p-6 sm:p-7 shadow-sm space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200/70 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-300">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Status Alumni • Dikecualikan dari Absensi</span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Pengajuan Izin Tidak Diperlukan
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Akun Anda tercatat berstatus <strong>ALUMNI</strong> sehingga
                dikecualikan dari kewajiban presensi latihan maupun piket UKS
                dan tidak akan ditandai <strong>ALPA</strong> oleh sistem.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Link
              href="/absensi"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-4 py-2.5 text-xs font-extrabold text-white dark:text-slate-900 hover:opacity-90 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Beranda</span>
            </Link>
            {(memberRole === 'admin' || memberRole === 'owner') && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D32F2F] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-red-700 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Buka Dashboard Admin</span>
              </Link>
            )}
          </div>
        </section>
      ) : !checkingProfile && isNonAktif ? (
        <section className="rounded-3xl border border-rose-200/80 dark:border-rose-800/60 bg-white/95 dark:bg-slate-900/95 p-6 shadow-sm space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Akses Pengajuan Izin Tidak Tersedia
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Status keanggotaan Anda saat ini tercatat sebagai{' '}
            <strong>{memberStatus}</strong>. Hanya anggota berstatus{' '}
            <strong>AKTIF</strong> yang dapat mengajukan izin atau sakit.
          </p>
          <Link
            href="/absensi"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D32F2F] px-4 py-2 text-xs font-extrabold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Beranda</span>
          </Link>
        </section>
      ) : (
        <>
          {/* FORM PENGAJUAN */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-3xl border border-slate-200/80 bg-white/95 p-5 sm:p-6 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="izin-tanggal"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <CalendarDays className="h-4 w-4 text-[#D32F2F] dark:text-red-400" />
                  <span>Tanggal Kegiatan / Latihan</span>
                </label>
                <input
                  id="izin-tanggal"
                  type="date"
                  required
                  disabled={submitting}
                  value={form.tanggal}
                  onChange={(e) =>
                    setForm({ ...form, tanggal: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#D32F2F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950 dark:text-white dark:focus:border-red-500 transition"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Kategori Ketidakhadiran
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setForm({ ...form, jenis: 'IZIN' })}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-extrabold transition ${
                      form.jenis === 'IZIN'
                        ? 'bg-[#D32F2F] text-white shadow-md shadow-red-600/20'
                        : 'border border-slate-200 bg-slate-50/80 text-slate-700 hover:border-[#D32F2F]/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-red-500/50'
                    }`}
                  >
                    <Info className="h-4 w-4" />
                    <span>IZIN</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setForm({ ...form, jenis: 'SAKIT' })}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-extrabold transition ${
                      form.jenis === 'SAKIT'
                        ? 'bg-[#D32F2F] text-white shadow-md shadow-red-600/20'
                        : 'border border-slate-200 bg-slate-50/80 text-slate-700 hover:border-[#D32F2F]/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-red-500/50'
                    }`}
                  >
                    <Stethoscope className="h-4 w-4" />
                    <span>SAKIT</span>
                  </button>
                </div>
              </div>
            </div>

            {existingSameDateSubmission && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/45 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Anda sudah memiliki pengajuan{' '}
                  <strong>{existingSameDateSubmission.jenis}</strong> pada
                  tanggal ini dengan status{' '}
                  <strong>
                    {existingSameDateSubmission.status === 'APPROVED'
                      ? 'Disetujui'
                      : 'Menunggu Verifikasi'}
                  </strong>
                  .
                </span>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="izin-alasan"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <FileText className="h-4 w-4 text-[#D32F2F] dark:text-red-400" />
                  <span>Alasan / Keterangan Lengkap</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    trimmedLen > 0 && trimmedLen < 5
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {form.alasan.length}/500
                </span>
              </div>
              <textarea
                id="izin-alasan"
                rows={3}
                required
                maxLength={500}
                disabled={submitting}
                placeholder={
                  form.jenis === 'SAKIT'
                    ? 'Contoh: Demam dan pusing sejak tadi malam, saat ini sedang beristirahat di rumah.'
                    : 'Contoh: Ada keperluan keluarga mendadak di luar daerah sehingga belum bisa mengikuti latihan.'
                }
                value={form.alasan}
                onChange={(e) => setForm({ ...form, alasan: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#D32F2F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-red-500 transition"
              />
            </div>

            {/* Upload Dokumentasi Wajib */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="izin-dokumentasi"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <UploadCloud className="h-4 w-4 text-[#D32F2F] dark:text-red-400" />
                  <span>
                    Lampiran Dokumentasi Izin{' '}
                    <span className="text-[#D32F2F] dark:text-red-400">*</span>
                  </span>
                </label>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  JPG, PNG, WEBP, PDF • Maks. 5 MB
                </span>
              </div>

              <input
                ref={fileInputRef}
                id="izin-dokumentasi"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={submitting}
                onChange={handleFileChange}
                className="hidden"
              />

              {!selectedFile ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`w-full rounded-2xl border-2 border-dashed p-5 text-center transition group disabled:opacity-60 ${
                    isDragging
                      ? 'border-[#D32F2F] bg-red-50/80 dark:border-red-500 dark:bg-red-950/35'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/80 hover:border-[#D32F2F] hover:bg-red-50/40 dark:hover:border-red-500/70 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-100 dark:border-red-900/60 text-[#D32F2F] dark:text-red-400 group-hover:scale-105 transition">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white">
                    {isDragging
                      ? 'Lepaskan file di sini...'
                      : 'Klik atau seret foto / dokumen PDF ke sini'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                    {form.jenis === 'SAKIT'
                      ? 'Wajib lampirkan foto surat keterangan dokter, resep/obat, atau surat izin orang tua.'
                      : 'Wajib lampirkan foto surat izin orang tua/wali, surat tugas, atau bukti perjalanan.'}
                  </p>
                </button>
              ) : (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300">
                        {selectedFile.type === 'application/pdf' ? (
                          <FileText className="h-4 w-4" />
                        ) : (
                          <ImageIcon className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {selectedFile.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatFileSize(selectedFile.size)} • Siap diunggah
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-[#D32F2F] transition disabled:opacity-50"
                      >
                        Ganti
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={clearSelectedFile}
                        aria-label="Hapus file"
                        className="rounded-lg bg-rose-100 dark:bg-rose-950/80 p-1.5 text-rose-700 dark:text-rose-300 hover:bg-rose-200 transition disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {filePreviewUrl && (
                    <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-950 flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={filePreviewUrl}
                        alt="Pratinjau dokumentasi izin"
                        className="max-h-52 w-auto object-contain"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pengajuan tanpa lampiran dokumentasi tidak dapat dikirimkan.
              </p>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D32F2F] to-red-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-red-600/20 hover:brightness-105 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>
                  {uploadStep === 'UPLOADING'
                    ? 'Mengunggah Dokumentasi...'
                    : uploadStep === 'SAVING'
                      ? 'Menyimpan Pengajuan...'
                      : 'Kirim Pengajuan'}
                </span>
              </button>
            </div>
          </form>

          {/* RIWAYAT PENGAJUAN */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Riwayat Pengajuan Saya
              </h2>
              <button
                type="button"
                onClick={loadHistory}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#D32F2F] dark:hover:text-red-400 disabled:opacity-50 transition"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span>Muat Ulang</span>
              </button>
            </div>

            {/* Filter Status Pill */}
            {history.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {(
                  [
                    { key: 'ALL', label: 'Semua' },
                    { key: 'PENDING', label: 'Menunggu' },
                    { key: 'APPROVED', label: 'Disetujui' },
                    { key: 'REJECTED', label: 'Ditolak' },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition shrink-0 ${
                        active
                          ? 'bg-[#D32F2F] text-white shadow-xs shadow-red-600/20'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-[#D32F2F]/50 dark:hover:border-red-500/60'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {counts[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {loading ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="h-24 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900" />
                <div className="h-24 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900" />
              </div>
            ) : history.length === 0 ? (
              <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-7 text-center text-xs sm:text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Belum ada riwayat pengajuan izin atau sakit.
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 space-y-2">
                <p>Tidak ada pengajuan pada kategori filter yang dipilih.</p>
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className="font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
                >
                  Tampilkan Semua Pengajuan
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((item) => {
                  const displayDate = item.tanggal || item.tanggal_izin;
                  const displayReason = item.alasan || item.keterangan || '-';
                  const reviewerNote =
                    item.catatan_pengurus || item.review_note;
                  const verifiedTimestamp =
                    item.reviewed_at ||
                    (item.status !== 'PENDING' ? item.updated_at : null);
                  const safeBuktiUrl =
                    item.bukti_url && /^https?:\/\//i.test(item.bukti_url)
                      ? item.bukti_url
                      : null;
                  const upperStatus = (item.status || 'PENDING').toUpperCase();
                  const leftAccent =
                    STATUS_LEFT_ACCENT[upperStatus] || 'border-l-amber-500';

                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900/95 border-l-4 ${leftAccent} sm:flex-row sm:items-start transition`}
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {displayDate ? formatWitaDate(displayDate) : '-'}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                              item.jenis === 'SAKIT'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200/70 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/60'
                                : 'bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60'
                            }`}
                          >
                            {item.jenis}
                          </span>

                          {safeBuktiUrl && (
                            <a
                              href={safeBuktiUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-red-50 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/50 px-2 py-0.5 text-[11px] font-bold text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white dark:hover:bg-[#D32F2F] dark:hover:text-white transition"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>Lihat Dokumentasi</span>
                            </a>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {displayReason}
                        </p>

                        {reviewerNote && (
                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-bold text-slate-800 dark:text-white">
                              Catatan Pengurus:{' '}
                            </span>
                            <span>{reviewerNote}</span>
                          </div>
                        )}

                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          Diajukan: {formatWitaDateTime(item.created_at)} WITA
                          {verifiedTimestamp
                            ? ` • Diverifikasi: ${formatWitaDateTime(verifiedTimestamp)} WITA`
                            : ''}
                        </p>
                      </div>

                      <div className="shrink-0 self-start">
                        {renderStatusBadge(item.status)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* MODAL KARTU ANGGOTA DIGITAL (KTA) & QR CODE PRIBADI */}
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ktaQrUrl}
                  alt={`QR Code KTA ${memberNamaVal}`}
                  className="w-40 h-40 object-contain"
                />
              </div>

              <div className="space-y-1">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold uppercase">
                  {memberProfile?.jabatan || sessionObj?.jabatan || memberRole} •{' '}
                  {memberStatus}
                </span>
                <h4 className="text-lg font-extrabold tracking-tight">
                  {memberNamaVal}
                </h4>
                <p className="text-xs text-red-100 font-mono">
                  NIS: {memberNisVal} • {memberKelasVal}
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