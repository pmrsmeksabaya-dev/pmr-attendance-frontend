'use client';

import { useEffect, useId, useState } from 'react';
import {
  X,
  Loader2,
  Save,
  Phone,
  Sparkles,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, AdminMember } from '@/lib/api';
import {
  JURUSAN_OPTIONS,
  extractJurusanFromKelas,
  formatKelasJurusan,
} from '@/lib/jurusan';
import {
  DAFTAR_JABATAN,
  NISN_EXACT_LENGTH,
  NIS_MAX_LENGTH,
  NIS_MIN_LENGTH,
  formatNamaKapital,
  isValidNis,
  isValidNisn,
  resolveJabatan,
  sanitizeNisInput,
  sanitizeNisnInput,
} from '@/lib/member-format';

type ExtendedAdminMember = AdminMember & {
  nisn?: string | null;
  jabatan?: string | null;
  jenis_kelamin?: string | null;
  role?: string | null;
};

interface MemberFormModalProps {
  open: boolean;
  member: ExtendedAdminMember | null;
  onClose: () => void;
  onSuccess: () => void;
}

/**
 * Menormalkan nomor WhatsApp ke format internasional tanpa tanda '+' (628xxxx)
 * agar sinkron dengan format JID WhatsApp Bot PMR.
 */
function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

function getCurrentUserRole(): string {
  if (typeof window === 'undefined') return '';
  try {
    for (const key of ['pmr_user', 'user', 'auth_user', 'session_user']) {
      const raw =
        window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        const r = parsed?.role || parsed?.user?.role;
        if (typeof r === 'string' && r) return r.toLowerCase();
      }
    }
    const token =
      window.localStorage.getItem('token') ||
      window.localStorage.getItem('pmr_token') ||
      window.localStorage.getItem('access_token') ||
      window.sessionStorage.getItem('token') ||
      window.sessionStorage.getItem('pmr_token') ||
      window.sessionStorage.getItem('access_token');
    if (token && token.split('.').length === 3) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (typeof payload?.role === 'string') return payload.role.toLowerCase();
    }
  } catch {
    // Abaikan error parsing sesi
  }
  return '';
}

export function MemberFormModal({
  open,
  member,
  onClose,
  onSuccess,
}: MemberFormModalProps) {
  const isEdit = Boolean(member);
  const titleId = useId();
  const [loading, setLoading] = useState(false);
  const [currentRole, setCurrentRole] = useState<string>('');

  const [form, setForm] = useState({
    nis: '',
    nisn: '',
    nama: '',
    kelas: '',
    jurusan: '',
    jabatan: 'Anggota',
    jenis_kelamin: 'L' as 'L' | 'P',
    nomor_whatsapp: '',
    angkatan: String(new Date().getFullYear()),
    status_anggota: 'AKTIF' as 'AKTIF' | 'NONAKTIF' | 'ALUMNI',
  });

  useEffect(() => {
    setCurrentRole(getCurrentUserRole());
  }, []);

  // Hanya Admin & Owner yang dapat mengatur jabatan
  const canManageJabatan =
    currentRole === 'admin' || currentRole === 'owner' || currentRole === '';

  useEffect(() => {
    if (member) {
      const currentStatus = String(member.status_anggota || 'AKTIF')
        .trim()
        .toUpperCase();
      const rawJurusan =
        member.jurusan &&
        member.jurusan.trim() !== '' &&
        member.jurusan.trim() !== '-'
          ? member.jurusan
          : member.kelas;
      const resolvedJurusan = extractJurusanFromKelas(rawJurusan);
      const resolvedJabatan = resolveJabatan(member.jabatan);

      setForm({
        nis: sanitizeNisInput(String(member.nis || '')),
        nisn: sanitizeNisnInput(String(member.nisn || '')),
        nama: formatNamaKapital(member.nama || '', true) || member.nama || '',
        kelas: member.kelas || '',
        jurusan: resolvedJurusan,
        jabatan: resolvedJabatan,
        jenis_kelamin: member.jenis_kelamin === 'P' ? 'P' : 'L',
        nomor_whatsapp: member.nomor_whatsapp || '',
        angkatan: String(member.angkatan || new Date().getFullYear()),
        status_anggota:
          currentStatus === 'NONAKTIF' || currentStatus === 'ALUMNI'
            ? currentStatus
            : 'AKTIF',
      });
    } else {
      setForm({
        nis: '',
        nisn: '',
        nama: '',
        kelas: '',
        jurusan: '',
        jabatan: 'Anggota',
        jenis_kelamin: 'L',
        nomor_whatsapp: '',
        angkatan: String(new Date().getFullYear()),
        status_anggota: 'AKTIF',
      });
    }
  }, [member, open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, loading, onClose]);

  if (!open) return null;

  const normalizedWaPreview = normalizeWhatsappNumber(form.nomor_whatsapp);
  const hasCustomJurusan =
    Boolean(form.jurusan) &&
    !JURUSAN_OPTIONS.some((opt) => opt.value === form.jurusan);
  const hasCustomJabatan =
    Boolean(form.jabatan) &&
    !(DAFTAR_JABATAN as readonly string[]).includes(form.jabatan);

  const kelasJurusanPreview =
    form.kelas.trim() !== ''
      ? formatKelasJurusan(form.kelas.trim().toUpperCase(), form.jurusan)
      : '';

  const handleStatusChange = (nextStatus: 'AKTIF' | 'NONAKTIF' | 'ALUMNI') => {
    setForm((prev) => ({
      ...prev,
      status_anggota: nextStatus,
      // Otomatis sarankan jabatan 'Alumni' bila dialihkan ke status ALUMNI dari Anggota biasa
      jabatan:
        nextStatus === 'ALUMNI' &&
        (prev.jabatan === 'Anggota' || !prev.jabatan.trim()) &&
        (DAFTAR_JABATAN as readonly string[]).includes('Alumni')
          ? 'Alumni'
          : prev.jabatan,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanNis = sanitizeNisInput(form.nis).trim();
    if (!isValidNis(cleanNis)) {
      toast.error(
        `NIS wajib minimal ${NIS_MIN_LENGTH} karakter dan maksimal ${NIS_MAX_LENGTH} karakter.`
      );
      return;
    }

    const cleanNisn = sanitizeNisnInput(form.nisn);
    if (cleanNisn && !isValidNisn(cleanNisn)) {
      toast.error(`NISN harus tepat ${NISN_EXACT_LENGTH} digit angka.`);
      return;
    }

    const cleanNama = formatNamaKapital(form.nama, true);
    if (!cleanNama) {
      toast.error('Nama Lengkap wajib diisi.');
      return;
    }

    const cleanWa = normalizeWhatsappNumber(form.nomor_whatsapp);
    if (cleanWa.length < 10 || cleanWa.length > 15) {
      toast.error(
        'Nomor WhatsApp tidak valid (gunakan 10–15 digit, misal 628314...)'
      );
      return;
    }

    setLoading(true);
    const cleanKelas = form.kelas.trim().toUpperCase();
    const rawJurusan = form.jurusan.trim() || cleanKelas;
    const finalJurusan = extractJurusanFromKelas(rawJurusan);
    const finalJabatan = resolveJabatan(form.jabatan);

    try {
      if (isEdit && member) {
        const updatePayload: Record<string, unknown> = {
          nis: cleanNis,
          nisn: cleanNisn || null,
          nama: cleanNama,
          kelas: cleanKelas,
          jurusan: finalJurusan,
          jenis_kelamin: form.jenis_kelamin,
          nomor_whatsapp: cleanWa,
          angkatan: String(form.angkatan).trim(),
          status_anggota: form.status_anggota,
        };
        if (canManageJabatan) {
          updatePayload.jabatan = finalJabatan;
        }

        await api.updateAdminMember(member.id, updatePayload);
        toast.success(`Data ${cleanNama} berhasil diperbarui`);
      } else {
        const createPayload: Record<string, unknown> = {
          nis: cleanNis,
          nisn: cleanNisn || null,
          nama: cleanNama,
          kelas: cleanKelas,
          jurusan: finalJurusan,
          jenis_kelamin: form.jenis_kelamin,
          nomor_whatsapp: cleanWa,
          angkatan: String(form.angkatan).trim(),
          status_anggota: form.status_anggota,
        };
        if (canManageJabatan) {
          createPayload.jabatan = finalJabatan;
        }

        await api.createAdminMember(
          createPayload as unknown as Parameters<typeof api.createAdminMember>[0]
        );
        toast.success(`Anggota ${cleanNama} berhasil ditambahkan`);
      }
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan data anggota';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
        onClick={loading ? undefined : onClose}
      />

      <div className="relative z-10 w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden max-h-[92dvh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#D32F2F] to-red-800 px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 id={titleId} className="font-extrabold text-base">
              {isEdit ? 'Edit Data Anggota' : 'Tambah Anggota Baru'}
            </h2>
            <p className="text-[11px] text-white/85">
              {isEdit
                ? `NIS: ${member?.nis}${form.nisn ? ` • NISN: ${form.nisn}` : ''}`
                : 'Akun login & role anggota otomatis dibuat'}
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Tutup form anggota"
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                NIS *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                disabled={isEdit || loading}
                minLength={NIS_MIN_LENGTH}
                maxLength={NIS_MAX_LENGTH}
                value={form.nis}
                onChange={(e) =>
                  setForm({
                    ...form,
                    nis: sanitizeNisInput(e.target.value),
                  })
                }
                placeholder="Min. 5 digit"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                NISN (10 digit)
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={loading}
                maxLength={NISN_EXACT_LENGTH}
                value={form.nisn}
                onChange={(e) =>
                  setForm({
                    ...form,
                    nisn: sanitizeNisnInput(e.target.value),
                  })
                }
                placeholder="0081234567"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Angkatan *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                disabled={loading}
                minLength={4}
                maxLength={4}
                value={form.angkatan}
                onChange={(e) =>
                  setForm({
                    ...form,
                    angkatan: e.target.value.replace(/\D/g, ''),
                  })
                }
                placeholder="2026"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              />
            </div>
          </div>

          {form.nisn && !isValidNisn(form.nisn) && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 -mt-2">
              NISN harus tepat {NISN_EXACT_LENGTH} digit angka (terisi{' '}
              {form.nisn.length}/10).
            </p>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              disabled={loading}
              value={form.nama}
              onChange={(e) =>
                setForm({
                  ...form,
                  nama: formatNamaKapital(e.target.value, false),
                })
              }
              placeholder="Nama lengkap siswa"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Kelas *
              </label>
              <input
                type="text"
                required
                disabled={loading}
                value={form.kelas}
                onChange={(e) => {
                  const nextKelas = e.target.value;
                  const detected = extractJurusanFromKelas(nextKelas);
                  const isKnownJurusan = JURUSAN_OPTIONS.some(
                    (opt) => opt.value === detected
                  );

                  setForm((prev) => ({
                    ...prev,
                    kelas: nextKelas,
                    jurusan:
                      nextKelas.trim() === ''
                        ? ''
                        : isKnownJurusan
                          ? detected
                          : prev.jurusan,
                  }));
                }}
                placeholder="Contoh: XI TJKT 1"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                <span>Jurusan *</span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#D32F2F]">
                  <Sparkles size={10} /> Otomatis
                </span>
              </label>
              <select
                required
                disabled={loading}
                value={form.jurusan}
                onChange={(e) => setForm({ ...form, jurusan: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              >
                <option value="">-- Pilih Jurusan --</option>
                {hasCustomJurusan && (
                  <option value={form.jurusan}>{form.jurusan}</option>
                )}
                {JURUSAN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {kelasJurusanPreview && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 -mt-1.5">
              Tampilan profil:{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {kelasJurusanPreview}
              </span>
            </p>
          )}

          {/* Jabatan Pengurus / Anggota (Hanya Admin & Owner) */}
          <div>
            <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck size={12} className="text-[#D32F2F]" />
                <span>Jabatan Struktur PMR</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-400">
                Khusus Admin &amp; Owner
              </span>
            </label>
            <select
              disabled={loading || !canManageJabatan}
              value={form.jabatan}
              onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
            >
              {hasCustomJabatan && (
                <option value={form.jabatan}>{form.jabatan}</option>
              )}
              {DAFTAR_JABATAN.map((jab) => (
                <option key={jab} value={jab}>
                  {jab}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                <Phone size={11} className="text-[#D32F2F]" />
                <span>No. WhatsApp *</span>
              </label>
              <input
                type="tel"
                required
                disabled={loading}
                value={form.nomor_whatsapp}
                onChange={(e) =>
                  setForm({ ...form, nomor_whatsapp: e.target.value })
                }
                placeholder="08314xxxxxxx / 628314..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              />
              {form.nomor_whatsapp.trim() !== '' &&
                normalizedWaPreview !== form.nomor_whatsapp.trim() && (
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    Disimpan sebagai: {normalizedWaPreview}
                  </p>
                )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Jenis Kelamin
              </label>
              <select
                disabled={loading}
                value={form.jenis_kelamin}
                onChange={(e) =>
                  setForm({
                    ...form,
                    jenis_kelamin: e.target.value as 'L' | 'P',
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Status Anggota
            </label>
            <select
              disabled={loading}
              value={form.status_anggota}
              onChange={(e) =>
                handleStatusChange(
                  e.target.value as 'AKTIF' | 'NONAKTIF' | 'ALUMNI'
                )
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D32F2F]/25 focus:border-[#D32F2F] transition-all"
            >
              <option value="AKTIF">AKTIF (Wajib Presensi)</option>
              <option value="NONAKTIF">NONAKTIF</option>
              <option value="ALUMNI">ALUMNI (Bebas Presensi &amp; Auto-Alpa)</option>
            </select>

            {form.status_anggota === 'ALUMNI' && (
              <div className="mt-2 flex items-start gap-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/60 px-3 py-2 text-[11px] text-indigo-800 dark:text-indigo-200">
                <GraduationCap size={15} className="shrink-0 mt-0.5" />
                <span>
                  Anggota dengan status <b>ALUMNI</b> otomatis dikecualikan dari
                  kewajiban presensi latihan/piket, pengajuan izin, maupun
                  penandaan <b>ALPA</b> saat sesi ditutup.
                </span>
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 bg-[#D32F2F] hover:bg-red-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md shadow-red-600/20 disabled:opacity-50 transition"
            >
              {loading ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              <span>{isEdit ? 'Simpan Perubahan' : 'Simpan Anggota'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}