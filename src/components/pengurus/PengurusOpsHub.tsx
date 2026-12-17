'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Pill,
  FileSpreadsheet,
  Plus,
  Loader2,
  Send,
  FileDown,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportToExcel } from '@/lib/exportExcel';

export function PengurusOpsHub() {
  const [earlyWarnings, setEarlyWarnings] = useState<any[]>([]);
  const [piketList, setPiketList] = useState<any[]>([]);
  const [obatAlerts, setObatAlerts] = useState<any[]>([]);
  const [laporan, setLaporan] = useState<any>(null);
  const [bulanLaporan, setBulanLaporan] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [loading, setLoading] = useState(true);

  const [piketForm, setPiketForm] = useState({
    tanggal: new Date().toISOString().slice(0, 10),
    shift: 'Pagi (07:30 - 12:30)',
    jenis_tugas: 'Piket Harian UKS',
    petugas_nama: '',
    kelas: '',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ewRes, piketRes, invRes, lapRes] = await Promise.all([
        apiFetch<{ data: any[] }>('/api/pengurus/analytics/early-warning'),
        apiFetch<{ data: any[] }>('/api/pengurus/piket-uks'),
        apiFetch<{ data: any[] }>('/api/pengurus/inventaris/alerts'),
        apiFetch<{ data: any }>(
          `/api/pengurus/laporan-bulanan?bulan=${bulanLaporan}`
        ),
      ]);
      setEarlyWarnings(ewRes.data || []);
      setPiketList(piketRes.data || []);
      setObatAlerts(
        (invRes.data || []).filter((i) => i.alert_status !== 'AMAN')
      );
      setLaporan(lapRes.data || null);
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat analitik operasional.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulanLaporan]);

  const handleTambahPiket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!piketForm.petugas_nama.trim()) return;
    try {
      await apiFetch('/api/pengurus/piket-uks', {
        method: 'POST',
        body: JSON.stringify(piketForm),
      });
      toast.success('Jadwal piket UKS ditambahkan.');
      setPiketForm({ ...piketForm, petugas_nama: '', kelas: '' });
      loadAll();
    } catch (err: any) {
      toast.error(err.message || 'Gagal menambah jadwal piket.');
    }
  };

  const handleExportLaporanBulanan = () => {
    if (!laporan) return;
    const rows = [
      {
        Kategori: 'Presensi Hadir',
        Jumlah: laporan.presensi.hadir,
        Keterangan: `Periode ${laporan.periode}`,
      },
      {
        Kategori: 'Presensi Alfa',
        Jumlah: laporan.presensi.alfa,
        Keterangan: 'Perlu tindak lanjut Sekretaris',
      },
      {
        Kategori: 'Kas Masuk (Rp)',
        Jumlah: laporan.keuangan.pemasukan,
        Keterangan: 'Iuran & pemasukan kas',
      },
      {
        Kategori: 'Kas Keluar (Rp)',
        Jumlah: laporan.keuangan.pengeluaran,
        Keterangan: 'Operasional kegiatan & UKS',
      },
      {
        Kategori: 'Pasien Ditangani UKS',
        Jumlah: laporan.layanan_uks.total_pasien,
        Keterangan: 'Log pelayanan ruang UKS',
      },
      {
        Kategori: 'Arsip Surat Tercatat',
        Jumlah: laporan.administrasi_surat.total_surat,
        Keterangan: 'Surat masuk & keluar',
      },
    ];
    exportToExcel(
      `Laporan_Bulanan_PMR_${laporan.periode}`,
      'Rekap Bulanan',
      rows,
      [
        { header: 'Kategori Laporan', key: 'Kategori', width: 28 },
        { header: 'Nilai / Jumlah', key: 'Jumlah', width: 20 },
        { header: 'Keterangan', key: 'Keterangan', width: 35 },
      ]
    );
  };

  if (loading) {
    return (
      <div className="p-8 text-center">
        <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={24} />
      </div>
    );
  }

  return (
    <div className="space-y-5 text-xs">
      {/* B.1 Early Warning Anggota Alfa -> Rekomendasi SP */}
      <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm flex items-center gap-2 text-[#D32F2F] dark:text-red-200">
            <AlertTriangle size={16} />
            <span>Early Warning Ketidakhadiran ({earlyWarnings.length})</span>
          </h3>
          <span className="text-[11px] text-slate-400">
            Rekomendasi Penerbitan SP Otomatis
          </span>
        </div>

        {earlyWarnings.length === 0 ? (
          <p className="text-slate-500">
            Seluruh anggota aktif memiliki kehadiran baik (tidak ada ambang batas SP).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-red-950/60 font-bold">
                <tr>
                  <th className="px-3 py-2">Nama Anggota</th>
                  <th className="px-3 py-2">Kelas</th>
                  <th className="px-3 py-2">Alfa Beruntun</th>
                  <th className="px-3 py-2">Total Alfa</th>
                  <th className="px-3 py-2">Rekomendasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                {earlyWarnings.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 font-bold">{m.nama}</td>
                    <td className="px-3 py-2">{m.kelas || '-'}</td>
                    <td className="px-3 py-2 font-extrabold text-rose-600">
                      {m.alfa_beruntun}x
                    </td>
                    <td className="px-3 py-2">{m.total_alfa}x</td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-extrabold text-[10px]">
                        {m.rekomendasi_sp}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* B.2 Jadwal Piket UKS & B.3 Peringatan Stok/Kedaluwarsa Obat */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3">
          <h3 className="font-extrabold text-sm flex items-center gap-2 text-sky-600">
            <CalendarClock size={16} />
            <span>Jadwal Piket UKS &amp; Tugas Kesehatan</span>
          </h3>

          <form onSubmit={handleTambahPiket} className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={piketForm.tanggal}
              onChange={(e) =>
                setPiketForm({ ...piketForm, tanggal: e.target.value })
              }
              className="px-2.5 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
            <input
              placeholder="Shift / Acara (misal: Upacara)"
              value={piketForm.jenis_tugas}
              onChange={(e) =>
                setPiketForm({ ...piketForm, jenis_tugas: e.target.value })
              }
              className="px-2.5 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
            <input
              required
              placeholder="Nama Petugas PMR"
              value={piketForm.petugas_nama}
              onChange={(e) =>
                setPiketForm({ ...piketForm, petugas_nama: e.target.value })
              }
              className="px-2.5 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
            <div className="flex gap-1.5">
              <input
                placeholder="Kelas"
                value={piketForm.kelas}
                onChange={(e) =>
                  setPiketForm({ ...piketForm, kelas: e.target.value })
                }
                className="w-full px-2.5 py-1.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#D32F2F] text-white font-bold shrink-0"
              >
                <Plus size={14} />
              </button>
            </div>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {piketList.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-red-950/40"
              >
                <div>
                  <span className="font-bold">{p.petugas_nama}</span>{' '}
                  <span className="text-slate-400">({p.kelas || '-'})</span>
                  <span className="block text-[10px] text-slate-500">
                    {p.tanggal} • {p.jenis_tugas}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-bold text-[10px]">
                  {p.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* B.3 Stok Opname & Peringatan Kedaluwarsa Obat */}
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3">
          <h3 className="font-extrabold text-sm flex items-center gap-2 text-amber-600">
            <Pill size={16} />
            <span>Peringatan Stok &amp; Kedaluwarsa Obat UKS</span>
          </h3>

          {obatAlerts.length === 0 ? (
            <p className="text-slate-500">
              Seluruh stok obat &amp; alat P3K dalam batas aman dan belum kedaluwarsa.
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {obatAlerts.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 flex items-center justify-between"
                >
                  <div>
                    <p className="font-extrabold">{item.nama_barang}</p>
                    <p className="text-[11px] text-slate-500">
                      Sisa: <b>{item.jumlah}</b> • Exp:{' '}
                      {item.tanggal_kedaluwarsa || '-'}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-extrabold text-[10px]">
                    {item.alert_status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* B.4 Generator Laporan Bulanan Terpadu */}
      {laporan && (
        <div className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-extrabold text-sm flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-emerald-600" />
              <span>Rekap Laporan Bulanan Terpadu ({laporan.periode})</span>
            </h3>
            <p className="text-slate-500 dark:text-red-200/75">
              Hadir: <b>{laporan.presensi.hadir}</b> • Kas Bersih:{' '}
              <b>Rp {laporan.keuangan.selisih.toLocaleString('id-ID')}</b> •
              Pasien UKS: <b>{laporan.layanan_uks.total_pasien}</b> • Surat:{' '}
              <b>{laporan.administrasi_surat.total_surat}</b>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="month"
              value={bulanLaporan}
              onChange={(e) => setBulanLaporan(e.target.value)}
              className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
            />
            <button
              type="button"
              onClick={handleExportLaporanBulanan}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
            >
              <FileDown size={14} />
              <span>Unduh Rekap (.xlsx)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}