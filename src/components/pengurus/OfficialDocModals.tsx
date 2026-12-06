'use client';

import React, { useEffect, useState } from 'react';
import { ClipboardList, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { exportDaftarHadirWord } from '@/lib/wordExport';

interface SessionOption {
  id: number | string;
  nama_kegiatan: string;
  tanggal_kegiatan: string;
  waktu_mulai?: string;
  waktu_selesai?: string | null;
  lokasi?: string | null;
  status?: string;
}

interface OfficialDocActionsProps {
  apiFetch: <T = any>(path: string, init?: any) => Promise<T>;
}

export function OfficialDocActions({ apiFetch }: OfficialDocActionsProps) {
  const [openModal, setOpenModal] = useState(false);
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [namaPembina, setNamaPembina] = useState('');
  const [nipPembina, setNipPembina] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!openModal) return;

    let active = true;
    setLoadingSessions(true);

    apiFetch<{ data?: SessionOption[] }>('/api/pengurus/attendance-sessions')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setSessions(list);
        if (list.length > 0 && list[0]?.id !== undefined) {
          setSelectedSessionId(String(list[0].id));
        } else {
          setSelectedSessionId('');
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setSessions([]);
        setSelectedSessionId('');
        toast.error(err?.message || 'Gagal memuat daftar sesi kegiatan.');
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, [openModal, apiFetch]);

  async function handleDownloadDaftarHadir() {
    if (!selectedSessionId) {
      toast.error('Pilih sesi kegiatan terlebih dahulu.');
      return;
    }

    setLoading(true);
    try {
      const detail = await apiFetch(
        `/api/pengurus/attendance-sessions/${selectedSessionId}/export-detail`
      );

      exportDaftarHadirWord({
        sessionId: detail.session.id,
        namaKegiatan: detail.session.nama_kegiatan,
        tanggalKegiatan: detail.session.tanggal_kegiatan,
        waktuMulai: detail.session.waktu_mulai,
        waktuSelesai: detail.session.waktu_selesai,
        lokasi: detail.session.lokasi,
        peserta: detail.peserta ?? [],
        kop: {
          ...(detail.pejabat || {}),
          namaPembina: namaPembina.trim() || undefined,
          nipPembina: nipPembina.trim() || undefined,
        },
      });

      toast.success('Daftar Hadir Word (.doc) berhasil diunduh.');
      setOpenModal(false);
    } catch (e: any) {
      toast.error(e?.message || 'Gagal mengunduh daftar hadir.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenModal(true)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition"
      >
        <ClipboardList size={14} />
        <span>Cetak Daftar Hadir (.doc)</span>
      </button>

      {openModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-red-900 bg-white dark:bg-[#230709] p-5 text-xs space-y-3.5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <div>
                <h3 className="text-base font-extrabold">
                  Ekspor Daftar Hadir Resmi (Word .doc)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-red-200/70">
                  Dokumen dilengkapi kop PMR Wira Unit SMKN 1 Pringgabaya &amp; kolom pengesahan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950 transition"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-bold">
                  Pilih Sesi Kegiatan
                </label>
                {loadingSessions ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-red-900 bg-slate-50 dark:bg-red-950/50 px-3 py-2.5 text-slate-500 dark:text-red-200/75">
                    <Loader2 size={14} className="animate-spin text-[#D32F2F]" />
                    <span>Memuat daftar sesi kegiatan...</span>
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2.5 text-amber-800 dark:text-amber-200">
                    Belum ada sesi kegiatan absensi yang tersedia untuk dicetak.
                  </div>
                ) : (
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 dark:bg-red-950/50 dark:border-red-900 px-3 py-2 font-semibold"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        #{s.id} — {s.nama_kegiatan} ({s.tanggal_kegiatan})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold">
                    Nama Pembina PMR (Opsional)
                  </label>
                  <input
                    type="text"
                    value={namaPembina}
                    onChange={(e) => setNamaPembina(e.target.value)}
                    placeholder="Kosongkan untuk titik-titik"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 dark:bg-red-950/50 dark:border-red-900 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold">
                    NIP Pembina (Opsional)
                  </label>
                  <input
                    type="text"
                    value={nipPembina}
                    onChange={(e) => setNipPembina(e.target.value)}
                    placeholder="Contoh: 19850101..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 dark:bg-red-950/50 dark:border-red-900 px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 dark:border-red-900/60">
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="rounded-xl border border-slate-200 dark:border-red-900/60 px-4 py-2 font-bold hover:bg-slate-50 dark:hover:bg-red-950/50 transition"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  loading ||
                  loadingSessions ||
                  !selectedSessionId ||
                  sessions.length === 0
                }
                onClick={handleDownloadDaftarHadir}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                <span>Unduh Word (.doc)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default OfficialDocActions;