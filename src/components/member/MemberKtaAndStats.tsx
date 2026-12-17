'use client';

import { useEffect, useState } from 'react';
import {
  QrCode,
  Award,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

export function MemberKtaAndStats() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ data: any }>('/api/member/portal-summary')
      .then((res) => setData(res.data))
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-8 text-center">
        <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={24} />
      </div>
    );
  }

  if (!data) return null;

  const { profile, qr_payload, statistik, riwayat_terbaru } = data;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
    qr_payload
  )}`;

  return (
    <div className="space-y-5 text-xs">
      {/* A.1 Kartu Anggota Digital & QR Code Pribadi */}
      <div className="rounded-2xl overflow-hidden border border-red-200 dark:border-red-900 bg-gradient-to-br from-[#B71C1C] via-[#D32F2F] to-[#7F0000] text-white p-5 shadow-lg">
        <div className="flex items-center justify-between border-b border-white/20 pb-3">
          <div>
            <p className="text-[10px] tracking-widest uppercase font-bold text-red-100">
              Palang Merah Remaja — Wira
            </p>
            <h2 className="text-sm sm:text-base font-extrabold">
              UNIT SMKN 1 PRINGGABAYA
            </h2>
          </div>
          <ShieldCheck size={24} className="text-amber-300" />
        </div>

        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1.5 text-center sm:text-left">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold">
              {profile.jabatan || 'ANGGOTA AKTIF'}
            </span>
            <h3 className="text-lg font-extrabold tracking-tight">
              {profile.nama}
            </h3>
            <p className="text-red-100 font-mono">
              NIS: {profile.nis || '-'} • {profile.kelas || '-'}
            </p>
            <p className="text-red-100/90 text-[11px]">
              Angkatan {profile.angkatan || '2026'} • Poin Keaktifan:{' '}
              <b className="text-amber-300">{statistik.poin_keaktifan} pts</b>
            </p>
          </div>

          <div className="bg-white p-2.5 rounded-xl shadow-md shrink-0 text-center">
            <img
              src={qrImageUrl}
              alt={`QR Presensi ${profile.nama}`}
              className="w-28 h-28 object-contain"
            />
            <span className="text-[9px] font-extrabold text-slate-700 block mt-1">
              SCAN PRESENSI
            </span>
          </div>
        </div>
      </div>

      {/* A.2 Rekap Kehadiran & Poin Keaktifan */}
      <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm flex items-center gap-1.5">
            <Award size={16} className="text-[#D32F2F]" />
            <span>Rekap Kehadiran &amp; Keaktifan</span>
          </h3>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-extrabold text-[11px]">
            {statistik.persentase_kehadiran}% • {statistik.predikat}
          </span>
        </div>

        {/* Progress Bar Kehadiran */}
        <div className="w-full h-2.5 bg-slate-100 dark:bg-red-950 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#D32F2F] rounded-full transition-all"
            style={{ width: `${statistik.persentase_kehadiran}%` }}
          />
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40">
            <span className="block text-[10px] font-bold text-slate-500">Hadir</span>
            <span className="text-base font-extrabold text-emerald-600">{statistik.hadir}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/40">
            <span className="block text-[10px] font-bold text-slate-500">Izin</span>
            <span className="text-base font-extrabold text-sky-600">{statistik.izin}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40">
            <span className="block text-[10px] font-bold text-slate-500">Sakit</span>
            <span className="text-base font-extrabold text-amber-600">{statistik.sakit}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/40">
            <span className="block text-[10px] font-bold text-slate-500">Alfa</span>
            <span className="text-base font-extrabold text-rose-600">{statistik.alfa}</span>
          </div>
        </div>

        {/* Riwayat 5 Presensi Terakhir */}
        <div className="space-y-1.5">
          <p className="font-bold text-slate-500">Riwayat Latihan / Piket Terakhir:</p>
          {riwayat_terbaru.slice(0, 5).map((r: any) => (
            <div
              key={r.id}
              className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-red-950/40"
            >
              <span className="font-semibold">{r.tanggal}</span>
              <span
                className={`px-2 py-0.5 rounded font-extrabold text-[10px] ${
                  r.status === 'HADIR'
                    ? 'bg-emerald-100 text-emerald-700'
                    : r.status === 'ALFA'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-700'
                }`}
              >
                {r.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}