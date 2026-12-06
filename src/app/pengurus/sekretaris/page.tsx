'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  ClipboardCheck,
  CalendarCheck2,
  FileText,
  Mail,
  ShieldCheck,
  ArrowUpRight,
  UserCheck,
  Clock,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

interface MemberLite {
  id: number;
  status_anggota: string;
  persetujuan_orang_tua: boolean;
}

interface IzinLite {
  id: number;
  status: string;
}

interface NotulensiLite {
  id: number;
  status: string;
}

interface SuratLite {
  id: number;
  jenis_surat: string;
}

interface MenuCardItem {
  key: 'anggota' | 'izin' | 'absensi' | 'notulensi' | 'surat' | 'audit';
  title: string;
  description: string;
  href: string;
  icon: typeof Users;
  tag: string;
}

const MENU_CARDS: MenuCardItem[] = [
  {
    key: 'anggota',
    title: 'Buku Induk Anggota PMR',
    description:
      'Kelola NIS/NISN, kelas, golongan darah, riwayat alergi, izin orang tua, dan ekspor Buku Induk (.xlsx).',
    href: '/pengurus/anggota',
    icon: Users,
    tag: 'Master Data',
  },
  {
    key: 'izin',
    title: 'Persetujuan Izin & Sakit',
    description:
      'Verifikasi pengajuan izin/sakit anggota dan sinkronkan otomatis ke rekap kehadiran latihan.',
    href: '/pengurus/izin',
    icon: ClipboardCheck,
    tag: 'Verifikasi',
  },
  {
    key: 'absensi',
    title: 'Sesi & Rekap Presensi',
    description:
      'Pantau kehadiran latihan rutin, buat sesi QR absensi baru, dan unduh rekap kehadiran.',
    href: '/pengurus/absensi',
    icon: CalendarCheck2,
    tag: 'Presensi',
  },
  {
    key: 'notulensi',
    title: 'Notulensi & Agenda Rapat',
    description:
      'Catat hasil rapat pengurus, daftar hadir rapat, dan keputusan program kerja PMR Wira.',
    href: '/pengurus/notulensi',
    icon: FileText,
    tag: 'Administrasi',
  },
  {
    key: 'surat',
    title: 'Arsip Surat Menyurat',
    description:
      'Penomoran surat keluar, pencatatan surat masuk, Surat Peringatan (SP), dan arsip file surat.',
    href: '/pengurus/surat',
    icon: Mail,
    tag: 'Persuratan',
  },
  {
    key: 'audit',
    title: 'Audit Log Operasional',
    description:
      'Pantau riwayat perubahan data anggota, izin, notulensi, dan arsip surat secara real-time.',
    href: '/pengurus/audit-log',
    icon: ShieldCheck,
    tag: 'Keamanan',
  },
];

export default function PengurusSekretarisMenuPage() {
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [izinList, setIzinList] = useState<IzinLite[]>([]);
  const [notulensiList, setNotulensiList] = useState<NotulensiLite[]>([]);
  const [suratList, setSuratList] = useState<SuratLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSummary = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const [memberRes, izinRes, notulensiRes, suratRes] =
        await Promise.allSettled([
          apiFetch<{ data: MemberLite[] }>('/api/pengurus/members'),
          apiFetch<{ data: IzinLite[] }>('/api/pengurus/izin?status=ALL'),
          apiFetch<{ data: NotulensiLite[] }>('/api/pengurus/notulensi'),
          apiFetch<{ data: SuratLite[] }>('/api/pengurus/surat'),
        ]);

      if (memberRes.status === 'fulfilled') {
        setMembers(memberRes.value.data || []);
      }
      if (izinRes.status === 'fulfilled') {
        setIzinList(izinRes.value.data || []);
      }
      if (notulensiRes.status === 'fulfilled') {
        setNotulensiList(notulensiRes.value.data || []);
      }
      if (suratRes.status === 'fulfilled') {
        setSuratList(suratRes.value.data || []);
      }

      if (
        memberRes.status === 'rejected' &&
        izinRes.status === 'rejected'
      ) {
        toast.error('Gagal memuat ringkasan kesekretariatan.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const stats = useMemo(() => {
    const aktif = members.filter(
      (m) => (m.status_anggota || '').toUpperCase() === 'AKTIF'
    ).length;
    const izinOrtuLengkap = members.filter(
      (m) => Boolean(m.persetujuan_orang_tua)
    ).length;
    const izinPending = izinList.filter(
      (i) => (i.status || '').toUpperCase() === 'PENDING'
    ).length;
    const notulensiDraft = notulensiList.filter(
      (n) => (n.status || '').toUpperCase() === 'DRAFT'
    ).length;

    return {
      totalAnggota: members.length,
      aktif,
      izinOrtuLengkap,
      izinPending,
      totalNotulensi: notulensiList.length,
      notulensiDraft,
      totalSurat: suratList.length,
    };
  }, [members, izinList, notulensiList, suratList]);

  const getDynamicBadge = (key: MenuCardItem['key']) => {
    if (loading) return null;

    if (key === 'izin' && stats.izinPending > 0) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          {stats.izinPending} Menunggu ACC
        </span>
      );
    }

    if (key === 'notulensi') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-red-950/70 dark:text-red-200">
          {stats.totalNotulensi} Arsip
          {stats.notulensiDraft > 0 ? ` (${stats.notulensiDraft} Draft)` : ''}
        </span>
      );
    }

    if (key === 'surat') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-red-950/70 dark:text-red-200">
          {stats.totalSurat} Dokumen
        </span>
      );
    }

    return null;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">
            Workspace Sekretaris PMR Wira
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            PMR Wira Unit SMKN 1 Pringgabaya — Administrasi keanggotaan,
            presensi, persuratan, dan dokumentasi rapat.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadSummary(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>

          <Link
            href="/pengurus/anggota"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white text-xs font-bold shadow-sm transition"
          >
            <FileSpreadsheet size={15} />
            <span>Buka Buku Induk</span>
          </Link>
        </div>
      </div>

      {/* Statistik Singkat Kesekretariatan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Total Tercatat</span>
            <Users size={16} className="text-[#D32F2F]" />
          </div>
          <p className="text-xl font-extrabold mt-1.5">
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              stats.totalAnggota
            )}
          </p>
        </div>

        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Anggota Aktif</span>
            <UserCheck size={16} className="text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-600 mt-1.5">
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              stats.aktif
            )}
          </p>
        </div>

        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Izin Ortu Lengkap</span>
            <ClipboardCheck size={16} className="text-sky-600" />
          </div>
          <p className="text-xl font-extrabold text-sky-600 mt-1.5">
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              stats.izinOrtuLengkap
            )}
          </p>
        </div>

        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Izin Menunggu ACC</span>
            <Clock size={16} className="text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-600 mt-1.5">
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              stats.izinPending
            )}
          </p>
        </div>
      </div>

      {/* Grid Menu Sekretaris */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {MENU_CARDS.map((menu) => {
          const Icon = menu.icon;
          const badge = getDynamicBadge(menu.key);

          return (
            <Link
              key={menu.href}
              href={menu.href}
              className="group bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 hover:border-[#D32F2F] dark:hover:border-red-500 shadow-xs transition flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950 text-[#D32F2F]">
                    <Icon size={20} />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {badge}
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 dark:bg-red-950/80 dark:text-red-200">
                      {menu.tag}
                    </span>
                  </div>
                </div>

                <div>
                  <h2 className="font-extrabold text-sm group-hover:text-[#D32F2F] transition flex items-center gap-1">
                    <span>{menu.title}</span>
                    <ArrowUpRight
                      size={15}
                      className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition"
                    />
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-red-200/75 mt-1 leading-relaxed">
                    {menu.description}
                  </p>
                </div>
              </div>

              <div className="text-[11px] font-bold text-[#D32F2F] pt-2 border-t border-slate-100 dark:border-red-900/40">
                Buka Modul →
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}