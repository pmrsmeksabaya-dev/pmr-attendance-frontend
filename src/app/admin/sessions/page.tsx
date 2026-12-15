'use client';

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  PlusCircle,
  Calendar,
  Clock,
  MapPin,
  Users,
  Eye,
  X,
  Loader2,
  QrCode,
  Trash2,
  RefreshCw,
  Search,
  RotateCcw,
  Timer,
  Lock,
  CheckSquare,
  Square,
  CalendarClock,
  BellRing,
  GraduationCap,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, AdminSession, ApiError } from '@/lib/api';
import { getUser, clearSession } from '@/lib/auth';
import { formatWitaDate } from '@/lib/time-client';
import { ConfirmModal } from '@/components/admin/ConfirmModal';

type SessionFilterStatus = 'ALL' | 'OPEN' | 'CLOSED';

interface SessionAdminUser {
  role?: string;
}

interface CreatedSessionResponse {
  id?: string | number;
  data?: { id?: string | number } | null;
  session?: { id?: string | number } | null;
}

type ExtendedAdminSession = AdminSession & {
  qr_expires_at?: string | null;
  expires_at?: string | null;
  qr_ttl_minutes?: number | null;
};

const QUICK_ACTIVITY_PRESETS = [
  'Latihan Rutin PMR Wira',
  'Piket UKS & Pelayanan Kesehatan',
  'Rapat Koordinasi Pengurus',
  'Simulasi Pertolongan Pertama',
] as const;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getTodayWita(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
  }).format(new Date());
}

function getCurrentTimeWita(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '15:00';
  }
}

function isSessionOpenStatus(status?: string | null): boolean {
  const upper = String(status || '').trim().toUpperCase();
  return upper === 'OPEN' || upper === 'TERBUKA' || upper === 'AKTIF';
}

function resolveSessionExpiryMs(session: ExtendedAdminSession): number | null {
  const rawExpiry = session.qr_expires_at ?? session.expires_at;
  if (rawExpiry) {
    const parsed = Date.parse(String(rawExpiry));
    if (!Number.isNaN(parsed)) return parsed;
  }

  if (session.tanggal_kegiatan && session.waktu_mulai) {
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

export default function AdminSessionsPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<SessionAdminUser | null>(null);
  const isOwner = (currentUser?.role || '').toLowerCase() === 'owner';

  const [sessions, setSessions] = useState<ExtendedAdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SessionFilterStatus>('ALL');

  // State seleksi massal (Khusus Owner)
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [sessionToClose, setSessionToClose] =
    useState<ExtendedAdminSession | null>(null);
  const [closing, setClosing] = useState(false);

  const [sessionToDelete, setSessionToDelete] =
    useState<ExtendedAdminSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Pelacakan peringatan 5 menit / 1 menit agar tidak muncul berulang kali
  const warned5MinIdsRef = useRef<Set<number>>(new Set());
  const warned1MinIdsRef = useRef<Set<number>>(new Set());
  const expiredSyncTriggeredRef = useRef<Set<number>>(new Set());

  const [form, setForm] = useState({
    nama_kegiatan: '',
    tanggal_kegiatan: getTodayWita(),
    waktu_mulai: getCurrentTimeWita(),
    lokasi: 'Lapangan SMKN 1 Pringgabaya',
    batas_terlambat_menit: 15,
    qr_ttl_minutes: 30,
  });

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

  const loadSessions = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const res = await api.getAdminSessions();
        const data = (res.data || []) as ExtendedAdminSession[];
        setSessions(data);
        const validIdSet = new Set(data.map((item) => Number(item.id)));
        setSelectedIds((prev) => prev.filter((id) => validIdSet.has(id)));
      } catch (e: unknown) {
        if (handleUnauthorized(e)) return;
        toast.error(getErrorMessage(e, 'Gagal memuat daftar sesi'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    loadSessions(false);
  }, [loadSessions]);

  // Ticker real-time 1 detik + trigger peringatan Web saat sisa waktu 5 menit & 1 menit
  useEffect(() => {
    const hasAnyOpen = sessions.some((s) => isSessionOpenStatus(s.status));
    if (!hasAnyOpen) return;

    const tick = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      for (const s of sessions) {
        if (!isSessionOpenStatus(s.status)) continue;
        const sessionId = Number(s.id);
        const expiryMs = resolveSessionExpiryMs(s);
        if (!expiryMs) continue;

        const diffSec = Math.floor((expiryMs - currentNow) / 1000);

        if (diffSec > 0 && diffSec <= 60 && !warned1MinIdsRef.current.has(sessionId)) {
          warned1MinIdsRef.current.add(sessionId);
          warned5MinIdsRef.current.add(sessionId);
          toast.warning(
            `🚨 Sesi "${s.nama_kegiatan}" (#${sessionId}) tinggal kurang dari 1 menit sebelum ditutup otomatis!`,
            { duration: 8000 }
          );
        } else if (
          diffSec > 60 &&
          diffSec <= 300 &&
          !warned5MinIdsRef.current.has(sessionId)
        ) {
          warned5MinIdsRef.current.add(sessionId);
          toast.warning(
            `⏳ Sesi "${s.nama_kegiatan}" (#${sessionId}) tersisa 5 menit lagi.`,
            { duration: 6000 }
          );
        } else if (diffSec <= 0 && !expiredSyncTriggeredRef.current.has(sessionId)) {
          expiredSyncTriggeredRef.current.add(sessionId);
          toast.info(`Waktu sesi "${s.nama_kegiatan}" (#${sessionId}) telah habis.`);
          window.setTimeout(() => {
            void loadSessions(true);
          }, 2500);
        }
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [sessions, loadSessions]);

  useEffect(() => {
    if (!createOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setCreateOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createOpen, submitting]);

  const stats = useMemo(() => {
    let openCount = 0;
    let closedCount = 0;

    sessions.forEach((s) => {
      if (isSessionOpenStatus(s.status)) {
        openCount += 1;
      } else {
        closedCount += 1;
      }
    });

    return {
      total: sessions.length,
      openCount,
      closedCount,
    };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = search.toLowerCase().trim();
    return sessions.filter((s) => {
      const isOpen = isSessionOpenStatus(s.status);
      if (statusFilter === 'OPEN' && !isOpen) return false;
      if (statusFilter === 'CLOSED' && isOpen) return false;

      if (!q) return true;
      const nama = (s.nama_kegiatan || '').toLowerCase();
      const lokasi = (s.lokasi || '').toLowerCase();
      const idStr = `#${s.id}`;
      return nama.includes(q) || lokasi.includes(q) || idStr.includes(q);
    });
  }, [sessions, search, statusFilter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const allFilteredSelected =
    filteredSessions.length > 0 &&
    filteredSessions.every((s) => selectedSet.has(Number(s.id)));

  const toggleSelectSession = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    const filteredIds = filteredSessions.map((s) => Number(s.id));
    if (allFilteredSelected) {
      const filteredIdSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleOpenCreateModal = () => {
    setForm((prev) => ({
      ...prev,
      tanggal_kegiatan: getTodayWita(),
      waktu_mulai: getCurrentTimeWita(),
    }));
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama_kegiatan.trim()) {
      toast.error('Nama kegiatan wajib diisi.');
      return;
    }

    const toleransiMenit = Math.max(0, Number(form.batas_terlambat_menit) || 0);
    const masaAktifMenit = Math.max(5, Number(form.qr_ttl_minutes) || 30);

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        nama_kegiatan: form.nama_kegiatan.trim(),
        lokasi: form.lokasi.trim(),
        batas_terlambat_menit: toleransiMenit,
        qr_ttl_minutes: masaAktifMenit,
      };

      const res = (await api.createAdminSession(
        payload as Parameters<typeof api.createAdminSession>[0]
      )) as CreatedSessionResponse;

      toast.success('Sesi absensi baru berhasil dibuka!');
      setCreateOpen(false);
      setForm((prev) => ({
        ...prev,
        nama_kegiatan: '',
        tanggal_kegiatan: getTodayWita(),
        waktu_mulai: getCurrentTimeWita(),
      }));

      const createdId = res?.data?.id ?? res?.session?.id ?? res?.id;
      if (createdId) {
        router.push(`/admin/sessions/${createdId}`);
        return;
      }

      loadSessions(true);
    } catch (err: unknown) {
      if (!handleUnauthorized(err)) {
        toast.error(getErrorMessage(err, 'Gagal membuat sesi'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const confirmCloseSession = async () => {
    if (!sessionToClose) return;

    setClosing(true);
    try {
      await api.closeAdminSession(sessionToClose.id);
      toast.success(`Sesi "${sessionToClose.nama_kegiatan}" berhasil ditutup`);
      setSessions((prev) =>
        prev.map((item) =>
          item.id === sessionToClose.id ? { ...item, status: 'CLOSED' } : item
        )
      );
      setSessionToClose(null);
    } catch (err: unknown) {
      if (!handleUnauthorized(err)) {
        toast.error(getErrorMessage(err, 'Gagal menutup sesi'));
      }
    } finally {
      setClosing(false);
    }
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;

    setDeleting(true);
    try {
      await api.deleteAdminSession(sessionToDelete.id);
      toast.success(`Sesi "${sessionToDelete.nama_kegiatan}" berhasil dihapus`);
      setSessions((prev) =>
        prev.filter((item) => item.id !== sessionToDelete.id)
      );
      setSelectedIds((prev) =>
        prev.filter((id) => id !== Number(sessionToDelete.id))
      );
      setSessionToDelete(null);
    } catch (err: unknown) {
      if (!handleUnauthorized(err)) {
        toast.error(getErrorMessage(err, 'Gagal menghapus sesi'));
      }
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkDeleteSessions = async () => {
    if (selectedIds.length === 0) return;

    setBulkDeleting(true);
    const targetIds = [...selectedIds];
    const deletedIds: number[] = [];
    let failedCount = 0;

    try {
      for (const id of targetIds) {
        try {
          await api.deleteAdminSession(id);
          deletedIds.push(id);
        } catch (err: unknown) {
          if (handleUnauthorized(err)) {
            setBulkDeleteOpen(false);
            return;
          }
          failedCount += 1;
        }
      }

      if (deletedIds.length > 0) {
        const deletedSet = new Set(deletedIds);
        setSessions((prev) =>
          prev.filter((item) => !deletedSet.has(Number(item.id)))
        );
        setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      }

      if (failedCount === 0) {
        toast.success(`${deletedIds.length} sesi absensi berhasil dihapus.`);
      } else {
        toast.warning(
          `${deletedIds.length} sesi terhapus, ${failedCount} sesi gagal dihapus.`
        );
      }

      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(search.trim() || statusFilter !== 'ALL');

  return (
    <div className="space-y-5">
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

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white/95">
                <CalendarClock className="h-3.5 w-3.5" />
                <span>Jadwal &amp; QR Code • PMR Wira</span>
              </div>
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold text-white/95">
                <GraduationCap className="h-3 w-3" />
                <span>Alumni Bebas Presensi</span>
              </div>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Sesi Absensi Kegiatan
            </h1>
            <p className="text-xs sm:text-sm text-white/85">
              Kelola jadwal latihan/kegiatan, tampilkan QR Code, dan pantau kehadiran anggota aktif ({stats.openCount} aktif dari {stats.total} sesi).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => loadSessions(true)}
              title="Muat ulang daftar sesi"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-[0.98] border border-white/20 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              <RefreshCw
                size={14}
                className={loading || refreshing ? 'animate-spin' : ''}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center justify-center gap-2 bg-white text-[#D32F2F] hover:bg-red-50 active:scale-[0.98] font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-md shadow-black/15 transition"
            >
              <PlusCircle size={16} />
              <span>Buat Sesi Baru</span>
            </button>
          </div>
        </div>
      </section>

      {/* FILTER STATUS & PENCARIAN */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'ALL' as const, label: 'Semua Sesi', count: stats.total },
            { key: 'OPEN' as const, label: 'Aktif (OPEN)', count: stats.openCount },
            { key: 'CLOSED' as const, label: 'Ditutup', count: stats.closedCount },
          ].map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  active
                    ? 'bg-[#D32F2F] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-800 hover:border-[#D32F2F] dark:hover:border-red-500'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {isOwner && filteredSessions.length > 0 && (
            <button
              type="button"
              onClick={handleToggleSelectAllFiltered}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition shrink-0 ${
                allFilteredSelected
                  ? 'bg-red-50 dark:bg-red-950/60 border-[#D32F2F] dark:border-red-500 text-[#D32F2F] dark:text-red-300'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#D32F2F] dark:hover:border-red-500'
              }`}
            >
              {allFilteredSelected ? (
                <CheckSquare size={14} className="text-[#D32F2F] dark:text-red-400" />
              ) : (
                <Square size={14} />
              )}
              <span>
                {allFilteredSelected ? 'Batal Pilih Semua' : 'Pilih Semua'}
              </span>
            </button>
          )}

          <div className="relative flex-1 sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kegiatan atau lokasi..."
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BILAH AKSI HAPUS SEKALIGUS (MUNCUL SAAT ADA SESI DICENTANG) */}
      {isOwner && selectedIds.length > 0 && (
        <div className="bg-red-50/95 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#D32F2F] dark:text-red-300">
            <CheckSquare size={16} />
            <span>{selectedIds.length} sesi dipilih untuk dihapus</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-[#D32F2F] transition"
            >
              Batal
            </button>

            <button
              type="button"
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white text-xs font-bold shadow-xs transition"
            >
              <Trash2 size={14} />
              <span>Hapus Terpilih ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* GRID CARDS SESI */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div
              key={idx}
              className="h-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5"
            />
          ))}
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl p-10 text-center border border-slate-200/80 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 space-y-2">
          {sessions.length === 0 ? (
            <p>
              Belum ada sesi absensi. Klik <b className="text-slate-800 dark:text-white">Buat Sesi Baru</b> untuk memulai.
            </p>
          ) : (
            <>
              <p>Tidak ada sesi absensi yang cocok dengan filter aktif.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('ALL');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#D32F2F] dark:text-red-400 hover:underline"
                >
                  <RotateCcw size={12} />
                  <span>Reset Filter</span>
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSessions.map((s) => {
            const isOpen = isSessionOpenStatus(s.status);
            const isChecked = selectedSet.has(Number(s.id));
            const expiryMs = isOpen ? resolveSessionExpiryMs(s) : null;
            const remainingSec =
              expiryMs !== null
                ? Math.max(0, Math.floor((expiryMs - nowMs) / 1000))
                : null;
            const isCritical1Min =
              isOpen && remainingSec !== null && remainingSec > 0 && remainingSec <= 60;
            const isWarning5Min =
              isOpen &&
              remainingSec !== null &&
              remainingSec > 60 &&
              remainingSec <= 300;

            return (
              <div
                key={s.id}
                className={`bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-2xl p-5 border shadow-2xs flex flex-col justify-between gap-4 transition-all ${
                  isChecked
                    ? 'border-[#D32F2F] dark:border-red-500 ring-2 ring-[#D32F2F]/25 bg-red-50/20 dark:bg-red-950/25'
                    : isCritical1Min
                      ? 'border-red-400 dark:border-red-600 ring-1 ring-red-400/40'
                      : isWarning5Min
                        ? 'border-amber-300 dark:border-amber-600'
                        : isOpen
                          ? 'border-emerald-200/90 dark:border-emerald-800/60'
                          : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      {isOwner && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectSession(Number(s.id))}
                          aria-label={`Pilih sesi ${s.nama_kegiatan}`}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 accent-[#D32F2F] cursor-pointer"
                        />
                      )}
                      <span className="text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500">
                        #{s.id}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isOpen && remainingSec !== null && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold border ${
                            isCritical1Min
                              ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/80 dark:text-red-300 dark:border-red-700 animate-pulse'
                              : isWarning5Min
                                ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700'
                                : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Timer size={11} />
                          <span>{formatRemainingCountdown(remainingSec)}</span>
                        </span>
                      )}

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isOpen
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/60'
                            : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {isOpen ? '● AKTIF (OPEN)' : 'DITUTUP'}
                      </span>
                    </div>
                  </div>

                  {/* Banner Peringatan Sisa Waktu 5 Menit / 1 Menit pada Kartu Sesi */}
                  {(isCritical1Min || isWarning5Min) && (
                    <div
                      className={`mb-2.5 px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[11px] font-bold ${
                        isCritical1Min
                          ? 'bg-red-50 dark:bg-red-950/70 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                          : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      <BellRing size={13} className="shrink-0" />
                      <span>
                        {isCritical1Min
                          ? 'Sisa waktu < 1 menit! Segera ditutup otomatis.'
                          : 'Perhatian: Sisa waktu absensi ≤ 5 menit.'}
                      </span>
                    </div>
                  )}

                  <h2 className="font-extrabold text-base text-slate-900 dark:text-white line-clamp-2">
                    {s.nama_kegiatan}
                  </h2>

                  <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <p className="flex items-center gap-2">
                      <Calendar size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                      <span>{formatWitaDate(s.tanggal_kegiatan)}</span>
                    </p>
                    {s.waktu_mulai && (
                      <p className="flex items-center gap-2">
                        <Clock size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                        <span>Mulai {s.waktu_mulai.slice(0, 5)} WITA</span>
                      </p>
                    )}
                    {s.lokasi && (
                      <p className="flex items-center gap-2">
                        <MapPin size={14} className="text-[#D32F2F] dark:text-red-400 shrink-0" />
                        <span className="truncate">{s.lokasi}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Users size={15} className="text-[#D32F2F] dark:text-red-400" />
                    <span>{s.jumlah_hadir ?? 0} Hadir</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/admin/sessions/${s.id}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200/60 dark:border-red-900/50 text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white dark:hover:bg-[#D32F2F] dark:hover:text-white font-bold text-xs transition"
                    >
                      {isOpen ? <QrCode size={14} /> : <Eye size={14} />}
                      <span>{isOpen ? 'QR & Detail' : 'Lihat Rekap'}</span>
                    </Link>

                    {isOpen && (
                      <button
                        type="button"
                        onClick={() => setSessionToClose(s)}
                        title="Tutup Sesi Absensi"
                        className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition"
                      >
                        <Lock size={14} />
                      </button>
                    )}

                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setSessionToDelete(s)}
                        title="Hapus Sesi (Khusus Owner)"
                        className="p-2 rounded-xl bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-300 hover:bg-[#D32F2F] hover:text-white transition"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Konfirmasi Hapus Sekaligus */}
      <ConfirmModal
        open={bulkDeleteOpen}
        title={`Hapus ${selectedIds.length} Sesi Sekaligus?`}
        detailBadge={`${selectedIds.length} sesi absensi terpilih`}
        description="Tindakan ini tidak dapat dibatalkan. Seluruh riwayat kehadiran anggota dan token QR yang terhubung dengan semua sesi terpilih akan terhapus permanen."
        confirmText={`Ya, Hapus ${selectedIds.length} Sesi`}
        loading={bulkDeleting}
        onConfirm={confirmBulkDeleteSessions}
        onClose={() => !bulkDeleting && setBulkDeleteOpen(false)}
      />

      {/* Modal Konfirmasi Tutup Sesi */}
      <ConfirmModal
        open={Boolean(sessionToClose)}
        title="Tutup Sesi Absensi Sekarang?"
        detailBadge={
          sessionToClose
            ? `#${sessionToClose.id} • ${sessionToClose.nama_kegiatan}`
            : undefined
        }
        description="Setelah sesi ditutup, token QR akan dinonaktifkan, anggota aktif yang belum hadir tanpa izin akan tercatat ALPA (status ALUMNI dikecualikan), dan scan baru tidak diterima lagi."
        confirmText="Ya, Tutup Sesi"
        loading={closing}
        onConfirm={confirmCloseSession}
        onClose={() => setSessionToClose(null)}
      />

      {/* Modal Konfirmasi Hapus Sesi Tunggal */}
      <ConfirmModal
        open={Boolean(sessionToDelete)}
        title="Hapus Sesi Absensi Permanen?"
        detailBadge={
          sessionToDelete
            ? `#${sessionToDelete.id} • ${sessionToDelete.nama_kegiatan} (${formatWitaDate(sessionToDelete.tanggal_kegiatan)})`
            : undefined
        }
        description="Tindakan ini tidak dapat dibatalkan. Seluruh riwayat kehadiran anggota dan token QR yang terhubung dengan sesi ini akan ikut terhapus permanen."
        confirmText="Ya, Hapus Sesi"
        loading={deleting}
        onConfirm={confirmDeleteSession}
        onClose={() => setSessionToDelete(null)}
      />

      {/* Modal Buat Sesi Baru */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
            onClick={() => !submitting && setCreateOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="bg-gradient-to-r from-[#D32F2F] to-red-800 px-5 py-4 text-white flex items-center justify-between">
              <h2 className="font-extrabold text-base">Buat Sesi Absensi Baru</h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCreateOpen(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-50 transition"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              <div>
                <label
                  htmlFor="session-name-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Nama Kegiatan *
                </label>
                <input
                  id="session-name-input"
                  type="text"
                  required
                  value={form.nama_kegiatan}
                  onChange={(e) =>
                    setForm({ ...form, nama_kegiatan: e.target.value })
                  }
                  placeholder="Contoh: Latihan Rutin Pertolongan Pertama"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                  autoFocus
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {QUICK_ACTIVITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, nama_kegiatan: preset }))
                      }
                      className="px-2 py-0.5 rounded-md bg-red-50/80 dark:bg-red-950/60 border border-red-200/70 dark:border-red-900/50 text-[10px] font-semibold text-[#D32F2F] dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 transition"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="session-date-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Tanggal *
                  </label>
                  <input
                    id="session-date-input"
                    type="date"
                    required
                    value={form.tanggal_kegiatan}
                    onChange={(e) =>
                      setForm({ ...form, tanggal_kegiatan: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                  />
                </div>
                <div>
                  <label
                    htmlFor="session-time-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Jam Mulai (WITA) *
                  </label>
                  <input
                    id="session-time-input"
                    type="time"
                    required
                    value={form.waktu_mulai}
                    onChange={(e) =>
                      setForm({ ...form, waktu_mulai: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="session-location-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Lokasi
                </label>
                <input
                  id="session-location-input"
                  type="text"
                  value={form.lokasi}
                  onChange={(e) =>
                    setForm({ ...form, lokasi: e.target.value })
                  }
                  placeholder="Lapangan SMKN 1 Pringgabaya"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="session-late-input"
                    className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    <Clock size={12} className="text-amber-600 dark:text-amber-400" />
                    <span>Toleransi Telat (Mnt)</span>
                  </label>
                  <input
                    id="session-late-input"
                    type="number"
                    min={0}
                    max={180}
                    value={form.batas_terlambat_menit}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        batas_terlambat_menit: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                  />
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                    Lewat ini dicatat <b>TERLAMBAT</b>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="session-ttl-input"
                    className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    <Timer size={12} className="text-[#D32F2F] dark:text-red-400" />
                    <span>Masa Aktif Sesi (Mnt)</span>
                  </label>
                  <input
                    id="session-ttl-input"
                    type="number"
                    min={5}
                    max={360}
                    required
                    value={form.qr_ttl_minutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        qr_ttl_minutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 dark:focus:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] dark:focus:border-red-500 transition"
                  />
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                    Auto tutup &amp; peringatan 5m / 1m
                  </p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/45 border border-indigo-200/80 dark:border-indigo-800/60 flex items-center gap-2 text-[11px] text-indigo-800 dark:text-indigo-200">
                <GraduationCap size={14} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Anggota dengan status <b>ALUMNI</b> otomatis dikecualikan dari wajib presensi &amp; auto-alpa saat sesi ditutup.
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 bg-[#D32F2F] hover:bg-red-700 disabled:opacity-50 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md shadow-red-600/20 transition"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>Buka Sesi Sekarang</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}