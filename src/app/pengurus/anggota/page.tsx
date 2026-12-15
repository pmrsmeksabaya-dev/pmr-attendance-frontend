'use client';

import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Search,
  Edit3,
  X,
  Save,
  Loader2,
  AlertTriangle,
  Download,
  Users,
  RotateCcw,
  RefreshCw,
  ArrowLeftRight,
  GraduationCap,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportBukuIndukMembersExcel } from '@/lib/export-members-excel';
import {
  DAFTAR_JABATAN,
  JurusanEntry,
  NIS_MAX_LENGTH,
  NIS_MIN_LENGTH,
  NISN_EXACT_LENGTH,
  buildJurusanMap,
  formatKelasDenganSingkatan,
  formatNamaKapital,
  isValidNis,
  isValidNisn,
  resolveJabatan,
  resolveJurusanKepanjangan,
  sanitizeNisInput,
  sanitizeNisnInput,
} from '@/lib/member-format';

interface MemberFull {
  id: number;
  nis: string;
  nisn: string | null;
  nama: string;
  kelas: string;
  jurusan: string | null;
  jenis_kelamin: 'L' | 'P';
  nomor_whatsapp: string;
  angkatan: string;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  email: string | null;
  nama_orang_tua: string | null;
  no_orang_tua: string | null;
  status_anggota: string;
  golongan_darah: string | null;
  tingkatan_pmr: string | null;
  alergi: string | null;
  persetujuan_orang_tua: boolean;
  jabatan?: string | null;
}

interface AdminSyncSource {
  id?: number | string;
  nis?: string | null;
  nisn?: string | null;
  nama?: string | null;
  kelas?: string | null;
  jurusan?: string | null;
  jabatan?: string | null;
  nomor_whatsapp?: string | null;
  angkatan?: string | number | null;
  status_anggota?: string | null;
}

const normalizeNullable = (val?: string | null): string | null => {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 && trimmed !== '-' ? trimmed : null;
};

const normalizePhoneNumber = (val?: string | null): string => {
  const digits = (val || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
};

const formatTanggalLahir = (dateStr?: string | null): string => {
  if (!dateStr) return '-';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day}/${month}/${year}`;
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime())
    ? dateStr
    : parsed.toLocaleDateString('id-ID');
};

function mergePengurusWithAdminRecord(
  pengurusItem: MemberFull,
  adminSource?: AdminSyncSource | null
): MemberFull {
  if (!adminSource) return pengurusItem;

  const pengurusNisn = sanitizeNisnInput(String(pengurusItem.nisn ?? ''));
  const adminNisn = sanitizeNisnInput(String(adminSource.nisn ?? ''));

  const resolvedNisn = isValidNisn(pengurusNisn)
    ? pengurusNisn
    : isValidNisn(adminNisn)
      ? adminNisn
      : pengurusNisn || adminNisn || null;

  const pengurusJabatan = (pengurusItem.jabatan || '').trim();
  const adminJabatan = (adminSource.jabatan || '').trim();

  return {
    ...pengurusItem,
    nisn: resolvedNisn,
    nama: pengurusItem.nama?.trim() || adminSource.nama?.trim() || pengurusItem.nama,
    kelas: pengurusItem.kelas?.trim() || adminSource.kelas?.trim() || pengurusItem.kelas,
    jurusan:
      pengurusItem.jurusan && pengurusItem.jurusan !== '-'
        ? pengurusItem.jurusan
        : adminSource.jurusan || pengurusItem.jurusan,
    jabatan: resolveJabatan(pengurusJabatan || adminJabatan),
    nomor_whatsapp:
      pengurusItem.nomor_whatsapp?.trim() ||
      adminSource.nomor_whatsapp?.trim() ||
      '',
    angkatan:
      String(pengurusItem.angkatan ?? '').trim() ||
      String(adminSource.angkatan ?? '').trim() ||
      '',
    status_anggota:
      pengurusItem.status_anggota?.trim() ||
      adminSource.status_anggota?.trim() ||
      'AKTIF',
  };
}

function normalizeMemberDisplay(
  m: MemberFull,
  jurusanList: JurusanEntry[]
): MemberFull {
  const cleanNis = String(m.nis ?? '').trim();
  const cleanNisn = sanitizeNisnInput(String(m.nisn ?? ''));
  const cleanNama = formatNamaKapital(m.nama || '', true);

  const rawJurusan =
    m.jurusan && m.jurusan.trim() !== '' && m.jurusan.trim() !== '-'
      ? m.jurusan.trim()
      : '';
  const resolvedJurusan = resolveJurusanKepanjangan(
    rawJurusan,
    m.kelas,
    jurusanList
  );
  const resolvedKelas = formatKelasDenganSingkatan(
    m.kelas,
    resolvedJurusan || rawJurusan,
    jurusanList
  );

  return {
    ...m,
    nis: cleanNis,
    nisn: cleanNisn || null,
    nama: cleanNama || m.nama,
    kelas: resolvedKelas || m.kelas,
    jurusan: resolvedJurusan || null,
    jabatan: resolveJabatan(m.jabatan),
    jenis_kelamin: m.jenis_kelamin === 'P' ? 'P' : 'L',
    tingkatan_pmr: normalizeNullable(m.tingkatan_pmr) || 'Wira',
    status_anggota: (m.status_anggota || 'AKTIF').toUpperCase(),
  };
}

export default function PengurusAnggotaPage() {
  const [members, setMembers] = useState<MemberFull[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'AKTIF' | 'NONAKTIF' | 'ALUMNI'
  >('ALL');
  const [goldarFilter, setGoldarFilter] = useState<
    'ALL' | 'A' | 'B' | 'AB' | 'O'
  >('ALL');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [editing, setEditing] = useState<MemberFull | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSeqRef = useRef(0);

  const loadData = useCallback(async (showSyncToast = false) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    if (showSyncToast) setSyncing(true);

    try {
      const [pengurusRes, adminRes] = await Promise.allSettled([
        apiFetch<{ data?: MemberFull[] } | MemberFull[]>(
          '/api/pengurus/members'
        ),
        apiFetch<{ data?: AdminSyncSource[] } | AdminSyncSource[]>(
          '/api/admin/members?page=1&limit=500'
        ),
      ]);

      if (seq !== loadSeqRef.current) return;

      if (pengurusRes.status === 'rejected') {
        throw pengurusRes.reason;
      }

      const rawPengurus = Array.isArray(pengurusRes.value)
        ? pengurusRes.value
        : pengurusRes.value?.data || [];

      const rawAdmin: AdminSyncSource[] =
        adminRes.status === 'fulfilled'
          ? Array.isArray(adminRes.value)
            ? adminRes.value
            : adminRes.value?.data || []
          : [];

      const adminById = new Map<string, AdminSyncSource>();
      const adminByNis = new Map<string, AdminSyncSource>();
      for (const a of rawAdmin) {
        if (a.id !== undefined && a.id !== null) adminById.set(String(a.id), a);
        const aNis = String(a.nis ?? '').trim();
        if (aNis) adminByNis.set(aNis, a);
      }

      const merged = rawPengurus.map((item) => {
        const matchedAdmin =
          adminById.get(String(item.id)) ||
          adminByNis.get(String(item.nis ?? '').trim()) ||
          null;
        return mergePengurusWithAdminRecord(item, matchedAdmin);
      });

      setMembers(merged);

      if (showSyncToast) {
        toast.success(
          `Sinkronisasi selesai (${merged.length} data anggota diperbarui).`
        );
      }
    } catch (e: unknown) {
      if (seq !== loadSeqRef.current) return;
      const message =
        e instanceof Error ? e.message : 'Gagal memuat biodata anggota';
      toast.error(message);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
        setSyncing(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Tutup modal dengan tombol Escape
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setEditing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, saving]);

  // Kamus jurusan gabungan dari daftar bawaan + data yang sudah masuk di database
  const jurusanList = useMemo(() => buildJurusanMap(members), [members]);

  // Seluruh data terformat seragam dengan aturan Admin Members
  const normalizedMembers = useMemo(
    () => members.map((m) => normalizeMemberDisplay(m, jurusanList)),
    [members, jurusanList]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedMembers.filter((m) => {
      const matchStatus =
        statusFilter === 'ALL' ||
        (m.status_anggota || '').toUpperCase() === statusFilter;

      const goldar = (m.golongan_darah || '').toUpperCase().trim();
      const matchGoldar =
        goldarFilter === 'ALL' ||
        (goldarFilter === 'A' ? goldar === 'A' : goldar.startsWith(goldarFilter));

      const matchQuery =
        !q ||
        (m.nis || '').toLowerCase().includes(q) ||
        (m.nisn || '').toLowerCase().includes(q) ||
        (m.nama || '').toLowerCase().includes(q) ||
        (m.kelas || '').toLowerCase().includes(q) ||
        (m.jurusan || '').toLowerCase().includes(q) ||
        (m.jabatan || '').toLowerCase().includes(q) ||
        (m.angkatan || '').toLowerCase().includes(q);

      return matchStatus && matchGoldar && matchQuery;
    });
  }, [normalizedMembers, statusFilter, goldarFilter, search]);

  const hasActiveFilter =
    statusFilter !== 'ALL' ||
    goldarFilter !== 'ALL' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setStatusFilter('ALL');
    setGoldarFilter('ALL');
    setSearch('');
  };

  const openEditModal = (member: MemberFull) => {
    const normalized = normalizeMemberDisplay(member, jurusanList);
    setEditing({
      ...normalized,
      nis: sanitizeNisInput(normalized.nis),
      nisn: sanitizeNisnInput(normalized.nisn || ''),
      jurusan: normalized.jurusan || '',
      jabatan: resolveJabatan(normalized.jabatan),
      tanggal_lahir: normalized.tanggal_lahir
        ? normalized.tanggal_lahir.slice(0, 10)
        : '',
    });
  };

  const handleEditKelasChange = (value: string) => {
    if (!editing) return;
    const kelasUpper = value.toUpperCase();
    const autoJurusan = resolveJurusanKepanjangan(
      editing.jurusan,
      kelasUpper,
      jurusanList
    );

    setEditing({
      ...editing,
      kelas: kelasUpper,
      jurusan: autoJurusan || editing.jurusan || '',
    });
  };

  const handleEditJurusanChange = (value: string) => {
    if (!editing) return;
    const kepanjangan = resolveJurusanKepanjangan(
      value,
      editing.kelas,
      jurusanList
    );
    const kelasOtomatis = formatKelasDenganSingkatan(
      editing.kelas,
      kepanjangan || value,
      jurusanList
    );

    setEditing({
      ...editing,
      jurusan: kepanjangan || value,
      kelas: kelasOtomatis,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;

    const cleanNis = sanitizeNisInput(editing.nis).trim();
    if (!isValidNis(cleanNis)) {
      toast.error(
        `NIS wajib minimal ${NIS_MIN_LENGTH} karakter dan maksimal ${NIS_MAX_LENGTH} karakter.`
      );
      return;
    }

    const cleanNisn = sanitizeNisnInput(editing.nisn || '');
    if (cleanNisn && !isValidNisn(cleanNisn)) {
      toast.error(`NISN harus tepat ${NISN_EXACT_LENGTH} digit angka.`);
      return;
    }

    const cleanNama = formatNamaKapital(editing.nama, true);
    if (!cleanNama) {
      toast.error('Nama Lengkap wajib diisi.');
      return;
    }

    const resolvedJurusan = resolveJurusanKepanjangan(
      editing.jurusan,
      editing.kelas,
      jurusanList
    );
    const resolvedKelas = formatKelasDenganSingkatan(
      editing.kelas,
      resolvedJurusan || editing.jurusan,
      jurusanList
    );

    if (!resolvedKelas) {
      toast.error('Kelas wajib diisi.');
      return;
    }

    const resolvedJabatan = resolveJabatan(editing.jabatan);
    const cleanWhatsapp = normalizePhoneNumber(editing.nomor_whatsapp);
    const cleanOrtuPhone = normalizePhoneNumber(editing.no_orang_tua);

    setSaving(true);
    try {
      const payload: MemberFull = {
        ...editing,
        nis: cleanNis,
        nisn: cleanNisn || null,
        nama: cleanNama,
        kelas: resolvedKelas,
        jurusan: normalizeNullable(resolvedJurusan),
        jenis_kelamin: editing.jenis_kelamin === 'P' ? 'P' : 'L',
        nomor_whatsapp: cleanWhatsapp,
        angkatan: editing.angkatan.trim(),
        tempat_lahir: normalizeNullable(
          editing.tempat_lahir ? formatNamaKapital(editing.tempat_lahir, true) : null
        ),
        tanggal_lahir: normalizeNullable(editing.tanggal_lahir),
        email: normalizeNullable(editing.email?.toLowerCase()),
        nama_orang_tua: normalizeNullable(
          editing.nama_orang_tua
            ? formatNamaKapital(editing.nama_orang_tua, true)
            : null
        ),
        no_orang_tua: normalizeNullable(cleanOrtuPhone),
        golongan_darah: normalizeNullable(editing.golongan_darah),
        tingkatan_pmr: normalizeNullable(editing.tingkatan_pmr) || 'Wira',
        alergi: normalizeNullable(editing.alergi),
        jabatan: resolvedJabatan,
        status_anggota: (editing.status_anggota || 'AKTIF').toUpperCase(),
      };

      const res = await apiFetch<{ data?: MemberFull }>(
        `/api/pengurus/members/${editing.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );

      // Sinkronisasi tambahan ke endpoint Admin jika dipisahkan di backend (best-effort)
      await apiFetch(`/api/admin/members/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nis: payload.nis,
          nisn: payload.nisn,
          nama: payload.nama,
          kelas: payload.kelas,
          jurusan: payload.jurusan,
          jabatan: payload.jabatan,
          nomor_whatsapp: payload.nomor_whatsapp,
          angkatan: payload.angkatan,
          status_anggota: payload.status_anggota,
        }),
      }).catch(() => null);

      const updatedMember = mergePengurusWithAdminRecord(
        res?.data ?? payload,
        payload
      );

      setMembers((prev) =>
        prev.map((item) => (item.id === editing.id ? updatedMember : item))
      );

      toast.success(`Biodata ${payload.nama} diperbarui & disinkronkan.`);
      setEditing(null);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Gagal menyimpan biodata.';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredMembers.length === 0) {
      toast.error('Tidak ada data anggota untuk diekspor.');
      return;
    }

    try {
      const activeFilters: string[] = [];
      if (statusFilter !== 'ALL') activeFilters.push(`Status: ${statusFilter}`);
      if (goldarFilter !== 'ALL') activeFilters.push(`Goldar: ${goldarFilter}`);
      if (search.trim()) activeFilters.push(`Cari: "${search.trim()}"`);

      exportBukuIndukMembersExcel(filteredMembers, {
        unitName: 'PMR Wira Unit SMKN 1 Pringgabaya',
        filterLabel:
          activeFilters.length > 0 ? activeFilters.join(' • ') : undefined,
      });

      toast.success('Buku Induk Anggota (.xlsx) berhasil diunduh.');
    } catch {
      toast.error('Gagal membuat file Excel Buku Induk.');
    }
  };

  const renderStatusBadge = (status: string) => {
    const normalized = (status || '').toUpperCase();
    if (normalized === 'AKTIF') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full font-extrabold text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
          AKTIF
        </span>
      );
    }
    if (normalized === 'ALUMNI') {
      return (
        <span
          title="Dikecualikan dari kewajiban presensi & auto-alpa"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-extrabold text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200/70 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800/60"
        >
          <GraduationCap size={11} />
          <span>ALUMNI</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full font-extrabold text-[10px] bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        {normalized || 'NONAKTIF'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Ekspor Excel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">
            Buku Induk Anggota PMR
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            Sekretaris &amp; Divisi Keanggotaan — Biodata lengkap, kesehatan,
            dan izin orang tua (status ALUMNI dikecualikan dari presensi).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => loadData(false)}
            disabled={loading}
            title="Muat ulang data"
            className="inline-flex items-center justify-center p-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <RefreshCw
              size={15}
              className={loading ? 'animate-spin text-[#D32F2F]' : ''}
            />
          </button>

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading || syncing}
            title="Sinkronkan ulang dengan Data Anggota Admin"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <ArrowLeftRight
              size={14}
              className={syncing ? 'animate-pulse text-[#D32F2F]' : 'text-[#D32F2F]'}
            />
            <span>Sync Admin</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={loading || filteredMembers.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <Download size={15} className="text-[#D32F2F]" />
            <span>Ekspor Buku Induk (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Filter Status, Goldar & Search Bar */}
      <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/70 text-[#D32F2F] dark:text-red-200 font-extrabold">
            <Users size={13} />
            {filteredMembers.length}
            {members.length !== filteredMembers.length
              ? ` / ${members.length}`
              : ''}{' '}
            Anggota
          </span>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as typeof statusFilter)
            }
            aria-label="Filter Status Anggota"
            className="px-3 py-1.5 rounded-lg border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
          >
            <option value="ALL">Semua Status</option>
            <option value="AKTIF">AKTIF</option>
            <option value="NONAKTIF">NONAKTIF</option>
            <option value="ALUMNI">ALUMNI</option>
          </select>

          <select
            value={goldarFilter}
            onChange={(e) =>
              setGoldarFilter(e.target.value as typeof goldarFilter)
            }
            aria-label="Filter Golongan Darah"
            className="px-3 py-1.5 rounded-lg border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
          >
            <option value="ALL">Semua Goldar</option>
            <option value="A">Goldar A</option>
            <option value="B">Goldar B</option>
            <option value="AB">Goldar AB</option>
            <option value="O">Goldar O</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-red-200 hover:bg-slate-100 dark:hover:bg-red-950/70 font-semibold transition"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS, NISN, Nama, Kelas, Jabatan..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-red-950/50 border border-slate-200 dark:border-red-900/70 text-xs focus:outline-none focus:ring-2 focus:ring-[#D32F2F]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Tabel Buku Induk */}
      <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
        {loading ? (
          <div className="py-12 text-center">
            <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={26} />
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-red-200/75 space-y-2">
            <p>Tidak ada data anggota yang sesuai filter.</p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[#D32F2F] font-bold hover:underline"
              >
                Tampilkan semua anggota
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] whitespace-nowrap">
              <thead className="bg-slate-50 dark:bg-red-950/70 text-slate-600 dark:text-red-200/80 font-extrabold">
                <tr>
                  <th className="px-3 py-3">Aksi</th>
                  <th className="px-3 py-3">NIS / NISN</th>
                  <th className="px-3 py-3">Nama Lengkap</th>
                  <th className="px-3 py-3">Kelas &amp; Jurusan</th>
                  <th className="px-3 py-3">L/P</th>
                  <th className="px-3 py-3">No. WA</th>
                  <th className="px-3 py-3">Angkatan</th>
                  <th className="px-3 py-3">TTL</th>
                  <th className="px-3 py-3">Email Aktif</th>
                  <th className="px-3 py-3">Orang Tua &amp; No. HP</th>
                  <th className="px-3 py-3">Goldar</th>
                  <th className="px-3 py-3">Tingkatan</th>
                  <th className="px-3 py-3">Alergi</th>
                  <th className="px-3 py-3">Izin Ortu</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                {filteredMembers.map((m) => {
                  const nisValid = isValidNis(m.nis);
                  const nisnValid = isValidNisn(m.nisn, true);
                  const jabatanDisplay = resolveJabatan(m.jabatan);

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-red-950/30"
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          title={`Edit biodata ${m.nama}`}
                          className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950 text-[#D32F2F] hover:bg-[#D32F2F] hover:text-white transition"
                        >
                          <Edit3 size={13} />
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        <div className="inline-flex items-center gap-1 font-bold">
                          <span>{m.nis || '-'}</span>
                          {!nisValid && (
                            <span
                              title={`NIS wajib ${NIS_MIN_LENGTH}–${NIS_MAX_LENGTH} karakter`}
                              className="text-amber-500"
                            >
                              <AlertTriangle size={11} />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          <span>{m.nisn || '-'}</span>
                          {!nisnValid && (
                            <span
                              title={`NISN harus tepat ${NISN_EXACT_LENGTH} digit angka`}
                              className="text-amber-500"
                            >
                              <AlertTriangle size={10} />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold">{m.nama}</div>
                        <div className="text-[10px] font-semibold text-[#D32F2F] dark:text-red-300">
                          {jabatanDisplay}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold">{m.kelas}</div>
                        {m.jurusan && m.jurusan !== '-' && (
                          <div className="text-[10px] text-slate-400">
                            {m.jurusan}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-bold">{m.jenis_kelamin}</td>
                      <td className="px-3 py-2.5 font-mono">
                        {m.nomor_whatsapp || '-'}
                      </td>
                      <td className="px-3 py-2.5">{m.angkatan || '-'}</td>
                      <td className="px-3 py-2.5">
                        {m.tempat_lahir || '-'},{' '}
                        {formatTanggalLahir(m.tanggal_lahir)}
                      </td>
                      <td className="px-3 py-2.5">{m.email || '-'}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold">
                          {m.nama_orang_tua || '-'}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {m.no_orang_tua || '-'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-extrabold text-[#D32F2F]">
                        {m.golongan_darah || '-'}
                      </td>
                      <td className="px-3 py-2.5">
                        {m.tingkatan_pmr || 'Wira'}
                      </td>
                      <td className="px-3 py-2.5">
                        {m.alergi ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 dark:bg-amber-950/70 dark:text-amber-300 px-2 py-0.5 rounded-md font-semibold">
                            <AlertTriangle size={11} /> {m.alergi}
                          </span>
                        ) : (
                          <span className="text-slate-400">Tidak ada</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-extrabold text-[10px] ${
                            m.persetujuan_orang_tua
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                          }`}
                        >
                          {m.persetujuan_orang_tua ? 'Ya' : 'Tidak'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {renderStatusBadge(m.status_anggota)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Edit Biodata */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#230709] rounded-3xl p-6 space-y-4 border border-slate-200 dark:border-red-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-3">
              <h2 className="font-extrabold text-base">
                Edit Biodata: {editing.nama}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">
                  NIS * ({NIS_MIN_LENGTH}–{NIS_MAX_LENGTH} karakter)
                </label>
                <input
                  required
                  minLength={NIS_MIN_LENGTH}
                  maxLength={NIS_MAX_LENGTH}
                  value={editing.nis || ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      nis: sanitizeNisInput(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
                />
                {editing.nis && !isValidNis(editing.nis) && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-300 mt-1">
                    Minimal {NIS_MIN_LENGTH} karakter (saat ini{' '}
                    {editing.nis.trim().length}).
                  </p>
                )}
              </div>
              <div>
                <label className="font-bold block mb-1">
                  NISN ({NISN_EXACT_LENGTH} digit)
                </label>
                <input
                  inputMode="numeric"
                  maxLength={NISN_EXACT_LENGTH}
                  value={editing.nisn || ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      nisn: sanitizeNisnInput(e.target.value),
                    })
                  }
                  placeholder="Contoh: 0081234567"
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
                />
                {editing.nisn && !isValidNisn(editing.nisn) && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-300 mt-1">
                    NISN harus tepat {NISN_EXACT_LENGTH} digit (saat ini{' '}
                    {editing.nisn.length}/10).
                  </p>
                )}
              </div>
              <div>
                <label className="font-bold block mb-1">Nama Lengkap *</label>
                <input
                  required
                  value={editing.nama || ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      nama: formatNamaKapital(e.target.value, false),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Kelas *</label>
                <input
                  required
                  value={editing.kelas || ''}
                  onChange={(e) => handleEditKelasChange(e.target.value)}
                  placeholder="Contoh: XI TJKT 1"
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Jurusan</label>
                <input
                  list="pengurus-jurusan-list"
                  value={editing.jurusan || ''}
                  onChange={(e) => handleEditJurusanChange(e.target.value)}
                  placeholder="Pilih atau ketik jurusan..."
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
                <datalist id="pengurus-jurusan-list">
                  {jurusanList.map((j) => (
                    <option key={j.singkatan} value={j.kepanjangan}>
                      {j.singkatan} — {j.kepanjangan}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="font-bold block mb-1">Jabatan</label>
                <select
                  value={resolveJabatan(editing.jabatan)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      jabatan: resolveJabatan(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  {DAFTAR_JABATAN.map((jab) => (
                    <option key={jab} value={jab}>
                      {jab}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Jenis Kelamin</label>
                <select
                  value={editing.jenis_kelamin || 'L'}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      jenis_kelamin: e.target.value as 'L' | 'P',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">No. WhatsApp</label>
                <input
                  value={editing.nomor_whatsapp || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, nomor_whatsapp: e.target.value })
                  }
                  placeholder="6281234567890"
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Angkatan</label>
                <input
                  value={editing.angkatan || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, angkatan: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email Aktif</label>
                <input
                  type="email"
                  value={editing.email || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, email: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Tempat Lahir</label>
                <input
                  value={editing.tempat_lahir || ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      tempat_lahir: formatNamaKapital(e.target.value, false),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={editing.tanggal_lahir || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, tanggal_lahir: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Nama Orang Tua</label>
                <input
                  value={editing.nama_orang_tua || ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      nama_orang_tua: formatNamaKapital(e.target.value, false),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">No. HP Orang Tua</label>
                <input
                  value={editing.no_orang_tua || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, no_orang_tua: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Golongan Darah</label>
                <select
                  value={editing.golongan_darah || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, golongan_darah: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  <option value="">Belum diketahui</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="AB">AB</option>
                  <option value="O">O</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Tingkatan PMR</label>
                <select
                  value={editing.tingkatan_pmr || 'Wira'}
                  onChange={(e) =>
                    setEditing({ ...editing, tingkatan_pmr: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  <option value="Mula">PMR Mula</option>
                  <option value="Madya">PMR Madya</option>
                  <option value="Wira">PMR Wira</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Riwayat Alergi</label>
                <input
                  value={editing.alergi || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, alergi: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Persetujuan Orang Tua
                </label>
                <select
                  value={editing.persetujuan_orang_tua ? 'YA' : 'TIDAK'}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      persetujuan_orang_tua: e.target.value === 'YA',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  <option value="YA">Ya (Disetujui)</option>
                  <option value="TIDAK">Tidak / Belum Ada</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Status Anggota</label>
                <select
                  value={editing.status_anggota || 'AKTIF'}
                  onChange={(e) =>
                    setEditing({ ...editing, status_anggota: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  <option value="AKTIF">AKTIF</option>
                  <option value="NONAKTIF">NONAKTIF</option>
                  <option value="ALUMNI">ALUMNI</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-red-900/60">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-red-950 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#D32F2F] text-white inline-flex items-center gap-1.5 disabled:opacity-70"
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                <span>Simpan Biodata</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}