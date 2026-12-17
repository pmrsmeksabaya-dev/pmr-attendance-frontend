'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Users,
  Wallet,
  HeartPulse,
  Package,
  ArrowUpRight,
  ShieldCheck,
  Loader2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  ClipboardList,
  Mail,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, ApiError } from '@/lib/api';
import { clearSession } from '@/lib/auth';
import { OfficialDocActions } from '@/components/pengurus/OfficialDocModals';
import { PengurusOpsHub } from '@/components/pengurus/PengurusOpsHub';

interface DashboardSummary {
  totalAnggota: number;
  anggotaAktif: number;
  izinOrtuLengkap: number;
  saldoKas: number;
  totalMasuk: number;
  totalKeluar: number;
  totalLogUks: number;
  pasienBulanIni: number;
  totalJenisAlat: number;
  totalUnitBaik: number;
  totalUnitRusak: number;
  pendingIzinCount: number;
  totalSuratCount: number;
  recentKas: any[];
  recentUks: any[];
}

interface ModuleCardSpec {
  title: string;
  desc: string;
  href: string;
  icon: LucideIcon;
  badgeText?: string;
  badgeVariant?: 'amber' | 'neutral';
}

function getCurrentWitaMonthPrefix(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date()); // YYYY-MM
  } catch {
    return new Date().toISOString().slice(0, 7);
  }
}

function formatTanggalWita(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export default function PengurusHomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardSummary>({
    totalAnggota: 0,
    anggotaAktif: 0,
    izinOrtuLengkap: 0,
    saldoKas: 0,
    totalMasuk: 0,
    totalKeluar: 0,
    totalLogUks: 0,
    pasienBulanIni: 0,
    totalJenisAlat: 0,
    totalUnitBaik: 0,
    totalUnitRusak: 0,
    pendingIzinCount: 0,
    totalSuratCount: 0,
    recentKas: [],
    recentUks: [],
  });

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const [membersRes, kasRes, uksRes, invRes, izinRes, suratRes] =
        await Promise.allSettled([
          apiFetch<{ data: any[] }>('/api/pengurus/members'),
          apiFetch<{ data: any[]; summary: any }>('/api/pengurus/kas'),
          apiFetch<{ data: any[] }>('/api/pengurus/uks'),
          apiFetch<{ data: any[] }>('/api/pengurus/inventaris'),
          apiFetch<{ data: any[] }>('/api/pengurus/izin?status=PENDING'),
          apiFetch<{ data: any[] }>('/api/pengurus/surat'),
        ]);

      const settledList = [membersRes, kasRes, uksRes, invRes, izinRes, suratRes];
      const unauthorizedErr = settledList.find(
        (r) =>
          r.status === 'rejected' &&
          r.reason instanceof ApiError &&
          r.reason.status === 401
      );

      if (unauthorizedErr) {
        clearSession();
        toast.error('Sesi pengurus telah berakhir, silakan masuk kembali.');
        router.replace('/pengurus/login');
        return;
      }

      const allCoreFailed = [membersRes, kasRes, uksRes, invRes].every(
        (r) => r.status === 'rejected'
      );
      if (allCoreFailed) {
        const firstErr =
          membersRes.status === 'rejected'
            ? membersRes.reason?.message
            : 'Gagal memuat statistik pengurus';
        throw new Error(firstErr || 'Gagal memuat statistik pengurus');
      }

      const members =
        membersRes.status === 'fulfilled' ? membersRes.value.data || [] : [];
      const kasRows =
        kasRes.status === 'fulfilled' ? kasRes.value.data || [] : [];
      const kasSummary =
        kasRes.status === 'fulfilled' && kasRes.value.summary
          ? kasRes.value.summary
          : { totalMasuk: 0, totalKeluar: 0, saldo: 0 };
      const uksLogs =
        uksRes.status === 'fulfilled' ? uksRes.value.data || [] : [];
      const invItems =
        invRes.status === 'fulfilled' ? invRes.value.data || [] : [];
      const pendingIzinList =
        izinRes.status === 'fulfilled' ? izinRes.value.data || [] : [];
      const suratList =
        suratRes.status === 'fulfilled' ? suratRes.value.data || [] : [];

      const currentMonthPrefix = getCurrentWitaMonthPrefix();

      setStats({
        totalAnggota: members.length,
        anggotaAktif: members.filter((m) => m.status_anggota === 'AKTIF').length,
        izinOrtuLengkap: members.filter((m) => m.persetujuan_orang_tua).length,
        saldoKas: Number(kasSummary.saldo || 0),
        totalMasuk: Number(kasSummary.totalMasuk || 0),
        totalKeluar: Number(kasSummary.totalKeluar || 0),
        totalLogUks: uksLogs.length,
        pasienBulanIni: uksLogs.filter((l) =>
          String(l.tanggal || '').startsWith(currentMonthPrefix)
        ).length,
        totalJenisAlat: invItems.length,
        totalUnitBaik: invItems.reduce(
          (acc, item) => acc + Number(item.jumlah_baik || 0),
          0
        ),
        totalUnitRusak: invItems.reduce(
          (acc, item) => acc + Number(item.jumlah_rusak || 0),
          0
        ),
        pendingIzinCount: Array.isArray(pendingIzinList)
          ? pendingIzinList.length
          : 0,
        totalSuratCount: Array.isArray(suratList) ? suratList.length : 0,
        recentKas: kasRows.slice(0, 4),
        recentUks: uksLogs.slice(0, 4),
      });
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat statistik pengurus');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const formatRp = (n: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(n);

  const MODULES: ModuleCardSpec[] = [
    {
      title: 'Workspace Sekretaris',
      desc: 'Rekapitulasi kehadiran latihan, statistik keaktifan anggota, dan ekspor laporan sekretaris.',
      href: '/pengurus/sekretaris',
      icon: FileSpreadsheet,
    },
    {
      title: 'Buku Induk Anggota',
      desc: 'Kelola biodata anggota PMR Wira, golongan darah, riwayat alergi, dan status izin orang tua.',
      href: '/pengurus/anggota',
      icon: Users,
    },
    {
      title: 'Persetujuan Izin & Sakit',
      desc: 'Verifikasi pengajuan izin atau sakit latihan anggota beserta bukti keterangan pendukung.',
      href: '/pengurus/izin',
      icon: ClipboardList,
      badgeText:
        stats.pendingIzinCount > 0
          ? `${stats.pendingIzinCount} menunggu`
          : undefined,
      badgeVariant: 'amber',
    },
    {
      title: 'Arsip & Template Surat',
      desc: 'Kelola master template surat resmi, surat masuk/keluar, dan validasi Nomor, Lampiran & Perihal.',
      href: '/pengurus/surat',
      icon: Mail,
      badgeText:
        stats.totalSuratCount > 0
          ? `${stats.totalSuratCount} arsip`
          : undefined,
      badgeVariant: 'neutral',
    },
    {
      title: 'Kas Bendahara PMR',
      desc: 'Catat pemasukan kas rutin, pengeluaran operasional, dan pantau saldo kas aktif.',
      href: '/pengurus/keuangan',
      icon: Wallet,
    },
    {
      title: 'Divisi UKS & Perlengkapan',
      desc: 'Catat pelayanan pasien siswa di UKS serta pantau kondisi alat P3K dan tandu.',
      href: '/pengurus/uks',
      icon: HeartPulse,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Dashboard Pengurus PMR
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75 mt-1">
            Ringkasan statistik &amp; koordinasi Ketua, Wakil, Sekretaris,
            Bendahara, dan Ketua Divisi SMKN 1 Pringgabaya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <OfficialDocActions apiFetch={apiFetch} />

          <button
            type="button"
            onClick={loadStats}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#330C0F] border border-slate-200 dark:border-red-900/70 hover:border-[#D32F2F] transition disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {/* Banner Notifikasi Izin Pending */}
      {!loading && stats.pendingIzinCount > 0 && (
        <Link
          href="/pengurus/izin"
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 hover:border-amber-500 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ClipboardList size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold">
                Ada {stats.pendingIzinCount} pengajuan izin/sakit menunggu
                verifikasi
              </p>
              <p className="text-[11px] text-amber-700/90 dark:text-amber-300/80 truncate">
                Klik untuk meninjau keterangan dan menyetujui pengajuan anggota.
              </p>
            </div>
          </div>
          <ArrowUpRight size={17} className="shrink-0" />
        </Link>
      )}

      {/* 4 Kartu Statistik Utama */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-white dark:bg-[#330C0F] border border-slate-200/80 dark:border-red-900/60 flex items-center justify-center"
            >
              <Loader2 className="animate-spin text-[#D32F2F]" size={22} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: Anggota */}
          <Link
            href="/pengurus/anggota"
            className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 hover:border-[#D32F2F] transition space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-red-200/75">
                Anggota Aktif
              </span>
              <div className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950 text-[#D32F2F] flex items-center justify-center">
                <Users size={16} />
              </div>
            </div>
            <p className="text-2xl font-extrabold">
              {stats.anggotaAktif}{' '}
              <span className="text-xs font-semibold text-slate-400">
                / {stats.totalAnggota} total
              </span>
            </p>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
              <CheckCircle2 size={12} />
              <span>{stats.izinOrtuLengkap} memiliki izin orang tua</span>
            </p>
          </Link>

          {/* Card 2: Saldo Kas */}
          <Link
            href="/pengurus/keuangan"
            className="bg-gradient-to-br from-[#D32F2F] to-red-800 text-white p-5 rounded-2xl shadow-md hover:opacity-95 transition space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white/85">
                Saldo Kas Bendahara
              </span>
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
                <Wallet size={16} />
              </div>
            </div>
            <p className="text-2xl font-extrabold truncate">
              {formatRp(stats.saldoKas)}
            </p>
            <p className="text-[11px] text-white/80 font-medium truncate">
              Masuk {formatRp(stats.totalMasuk)} • Keluar{' '}
              {formatRp(stats.totalKeluar)}
            </p>
          </Link>

          {/* Card 3: Pelayanan UKS */}
          <Link
            href="/pengurus/uks"
            className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 hover:border-[#D32F2F] transition space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-red-200/75">
                Pelayanan UKS
              </span>
              <div className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950 text-[#D32F2F] flex items-center justify-center">
                <HeartPulse size={16} />
              </div>
            </div>
            <p className="text-2xl font-extrabold">
              {stats.pasienBulanIni}{' '}
              <span className="text-xs font-semibold text-slate-400">
                pasien bulan ini
              </span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-red-200/70 font-medium">
              Total riwayat tercatat: {stats.totalLogUks} penanganan
            </p>
          </Link>

          {/* Card 4: Inventaris Alat */}
          <Link
            href="/pengurus/inventaris"
            className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 hover:border-[#D32F2F] transition space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 dark:text-red-200/75">
                Logistik &amp; Alat PMR
              </span>
              <div className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950 text-[#D32F2F] flex items-center justify-center">
                <Package size={16} />
              </div>
            </div>
            <p className="text-2xl font-extrabold">
              {stats.totalUnitBaik}{' '}
              <span className="text-xs font-semibold text-emerald-600">
                unit siap pakai
              </span>
            </p>
            <p className="text-[11px] font-medium flex items-center gap-1 text-slate-500 dark:text-red-200/70">
              {stats.totalUnitRusak > 0 ? (
                <span className="text-amber-600 font-semibold inline-flex items-center gap-1">
                  <AlertTriangle size={12} /> {stats.totalUnitRusak} unit rusak
                  ({stats.totalJenisAlat} jenis)
                </span>
              ) : (
                <span>
                  {stats.totalJenisAlat} jenis barang • Seluruh unit kondisi baik
                </span>
              )}
            </p>
          </Link>
        </div>
      )}

      {/* Ringkasan Aktivitas Terbaru (Kas & UKS) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Transaksi Kas Terbaru */}
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Transaksi Kas Terbaru</h2>
            <Link
              href="/pengurus/keuangan"
              className="text-[11px] font-bold text-[#D32F2F] hover:underline"
            >
              Lihat Semua →
            </Link>
          </div>
          {stats.recentKas.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Belum ada transaksi kas tercatat.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-red-900/40 text-xs">
              {stats.recentKas.map((k) => (
                <div
                  key={k.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">{k.keterangan}</p>
                    <p className="text-[10px] text-slate-400">
                      {formatTanggalWita(k.tanggal)} • {k.kategori}
                    </p>
                  </div>
                  <span
                    className={`font-extrabold whitespace-nowrap ${
                      k.jenis === 'MASUK'
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {k.jenis === 'MASUK' ? '+' : '-'} {formatRp(k.nominal)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pelayanan UKS Terbaru */}
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Penanganan UKS Terbaru</h2>
            <Link
              href="/pengurus/uks"
              className="text-[11px] font-bold text-[#D32F2F] hover:underline"
            >
              Lihat Semua →
            </Link>
          </div>
          {stats.recentUks.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Belum ada catatan pelayanan UKS.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-red-900/40 text-xs">
              {stats.recentUks.map((u) => (
                <div
                  key={u.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {u.nama_pasien}{' '}
                      <span className="font-normal text-slate-400">
                        ({u.kelas_pasien})
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-red-200/70 truncate">
                      Keluhan: {u.keluhan} • Tindakan: {u.tindakan}
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap">
                    {formatTanggalWita(u.tanggal)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hub Operasional Pengurus (Early Warning Alfa, Piket UKS, Stok Obat & Laporan Bulanan) */}
      <PengurusOpsHub />

      {/* Akses Cepat Bidang & Divisi */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {MODULES.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.href}
              href={m.href}
              className="group bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 hover:border-[#D32F2F] transition flex items-start justify-between gap-4"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950 text-[#D32F2F] flex items-center justify-center shrink-0">
                    <Icon size={20} />
                  </div>
                  {m.badgeText && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        m.badgeVariant === 'amber'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-red-950 dark:text-red-200'
                      }`}
                    >
                      {m.badgeText}
                    </span>
                  )}
                </div>
                <h2 className="font-extrabold text-sm group-hover:text-[#D32F2F] transition">
                  {m.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-red-200/75 leading-relaxed">
                  {m.desc}
                </p>
              </div>
              <ArrowUpRight
                size={18}
                className="text-slate-400 group-hover:text-[#D32F2F] shrink-0"
              />
            </Link>
          );
        })}
      </div>

      <div className="p-4 rounded-2xl bg-red-50/80 dark:bg-red-950/50 border border-red-200/70 dark:border-red-900/60 flex items-center gap-3 text-xs text-slate-700 dark:text-red-100">
        <ShieldCheck size={18} className="text-[#D32F2F] shrink-0" />
        <span>
          Divisi Humas &amp; Divisi Media berkoordinasi melalui dokumentasi
          kegiatan dan pengumuman resmi WhatsApp tanpa perlu input data terpisah
          di portal ini.
        </span>
      </div>
    </div>
  );
}