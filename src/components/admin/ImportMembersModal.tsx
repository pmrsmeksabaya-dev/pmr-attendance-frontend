'use client';

import { useState, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  UserPlus,
  RefreshCw,
  SkipForward,
  FileCheck2,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { api, AdminMember, ApiError } from '@/lib/api';
import {
  JurusanEntry,
  formatKelasDenganSingkatan,
  formatNamaKapital,
  isValidNis,
  isValidNisn,
  resolveJabatan,
  resolveJurusanKepanjangan,
  sanitizeNisInput,
  sanitizeNisnInput,
} from '@/lib/member-format';

export type ExtendedMemberRecord = AdminMember & {
  nisn?: string | null;
  jabatan?: string | null;
  jenis_kelamin?: string | null;
  role?: string | null;
};

type ImportActionType = 'CREATE' | 'FILL_EMPTY' | 'SKIP_COMPLETE' | 'INVALID';

interface ParsedImportRow {
  rowNumber: number;
  nis: string;
  nisn: string;
  nama: string;
  jenis_kelamin: string;
  kelas: string;
  jurusan: string;
  angkatan: string;
  jabatan: string;
  nomor_whatsapp: string;
  status_anggota: string;
  action: ImportActionType;
  existingMember?: ExtendedMemberRecord;
  fieldsToFill: string[];
  patchPayload: Record<string, unknown>;
  invalidReason?: string;
}

interface ImportMembersModalProps {
  open: boolean;
  existingMembers: ExtendedMemberRecord[];
  jurusanList: JurusanEntry[];
  onClose: () => void;
  onSuccess: () => void;
  onUnauthorized?: (err: unknown) => boolean;
}

function isBlankValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const s = String(val).trim();
  return (
    s === '' ||
    s === '-' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'undefined'
  );
}

function normalizeNameKey(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePhone(raw: unknown): string {
  if (isBlankValue(raw)) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  return digits.length >= 9 ? digits : '';
}

function normalizeGender(raw: unknown): string {
  if (isBlankValue(raw)) return '';
  const val = String(raw).trim().toUpperCase();
  if (val === 'L' || val.startsWith('LAKI') || val === 'M' || val === 'MALE') return 'L';
  if (
    val === 'P' ||
    val.startsWith('PEREMPUAN') ||
    val === 'WANITA' ||
    val === 'F' ||
    val === 'FEMALE'
  ) {
    return 'P';
  }
  return '';
}

function normalizeStatus(raw: unknown, kelas: string): string {
  if (kelas.toUpperCase() === 'ALUMNI') return 'ALUMNI';
  if (isBlankValue(raw)) return 'AKTIF';
  const val = String(raw).trim().toUpperCase();
  if (val === 'ALUMNI' || val === 'LULUS') return 'ALUMNI';
  if (val === 'NONAKTIF' || val === 'NON-AKTIF' || val === 'TIDAK AKTIF') return 'NONAKTIF';
  return 'AKTIF';
}

function pickColumn(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const target = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [k, v] of entries) {
      const normalizedKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalizedKey === target && !isBlankValue(v)) {
        return String(v).trim();
      }
    }
  }
  return '';
}

export function ImportMembersModal({
  open,
  existingMembers,
  jurusanList,
  onClose,
  onSuccess,
  onUnauthorized,
}: ImportMembersModalProps) {
  const [fileName, setFileName] = useState<string>('');
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Indeks pencarian anggota eksisting (berdasarkan NIS, NISN, dan Nama)
  const existingIndex = useMemo(() => {
    const byNis = new Map<string, ExtendedMemberRecord>();
    const byNisn = new Map<string, ExtendedMemberRecord>();
    const byName = new Map<string, ExtendedMemberRecord>();

    for (const m of existingMembers) {
      const nis = sanitizeNisInput(String(m.nis ?? '')).trim();
      if (nis) byNis.set(nis, m);

      const nisn = sanitizeNisnInput(String(m.nisn ?? '')).trim();
      if (nisn && nisn.length === 10) byNisn.set(nisn, m);

      const nameKey = normalizeNameKey(String(m.nama ?? ''));
      if (nameKey) byName.set(nameKey, m);
    }

    return { byNis, byNisn, byName };
  }, [existingMembers]);

  // Analisis & klasifikasi setiap baris terhadap data eksisting
  const parsedRows: ParsedImportRow[] = useMemo(() => {
    const seenInFile = new Set<string>();

    return rawRows.map((raw, idx) => {
      const rowNumber = idx + 2; // Baris ke-1 adalah header Excel

      const rawNis = pickColumn(raw, ['NIS', 'No Induk', 'Nomor Induk']);
      const rawNisn = pickColumn(raw, ['NISN']);
      const rawNama = pickColumn(raw, [
        'Nama',
        'Nama Lengkap',
        'Nama Siswa',
        'Full Name',
      ]);
      const rawJk = pickColumn(raw, ['Jenis Kelamin', 'JK', 'Gender', 'L/P']);
      const rawKelas = pickColumn(raw, ['Kelas', 'Class', 'Rombel']);
      const rawJurusan = pickColumn(raw, [
        'Jurusan',
        'Kompetensi Keahlian',
        'Konsentrasi Keahlian',
        'Prodi',
      ]);
      const rawAngkatan = pickColumn(raw, [
        'Angkatan',
        'Tahun Angkatan',
        'Tahun Masuk',
      ]);
      const rawJabatan = pickColumn(raw, ['Jabatan', 'Posisi']);
      const rawWa = pickColumn(raw, [
        'Nomor WhatsApp',
        'No WA',
        'No. WA',
        'WhatsApp',
        'No HP',
        'HP',
        'Telepon',
      ]);
      const rawStatus = pickColumn(raw, ['Status', 'Status Anggota']);

      const nis = sanitizeNisInput(rawNis).trim();
      const nisn = sanitizeNisnInput(rawNisn).trim();
      const nama = formatNamaKapital(rawNama, true);
      const jenis_kelamin = normalizeGender(rawJk);
      const jurusan = resolveJurusanKepanjangan(rawJurusan, rawKelas, jurusanList);
      const kelas =
        formatKelasDenganSingkatan(rawKelas, jurusan || rawJurusan, jurusanList) ||
        rawKelas.toUpperCase();
      const angkatan = rawAngkatan.replace(/\D/g, '').slice(0, 4);
      const jabatan = rawJabatan ? resolveJabatan(rawJabatan) : 'Anggota';
      const nomor_whatsapp = normalizePhone(rawWa);
      const status_anggota = normalizeStatus(rawStatus, kelas);

      if (!nama) {
        return {
          rowNumber,
          nis,
          nisn,
          nama: '-',
          jenis_kelamin,
          kelas,
          jurusan,
          angkatan,
          jabatan,
          nomor_whatsapp,
          status_anggota,
          action: 'INVALID',
          fieldsToFill: [],
          patchPayload: {},
          invalidReason: 'Nama kosong',
        };
      }

      // Cek duplikat di dalam file Excel itu sendiri
      const dedupKey = nis ? `nis:${nis}` : `name:${normalizeNameKey(nama)}`;
      if (seenInFile.has(dedupKey)) {
        return {
          rowNumber,
          nis,
          nisn,
          nama,
          jenis_kelamin,
          kelas,
          jurusan,
          angkatan,
          jabatan,
          nomor_whatsapp,
          status_anggota,
          action: 'INVALID',
          fieldsToFill: [],
          patchPayload: {},
          invalidReason: 'Duplikat baris di dalam file Excel',
        };
      }
      seenInFile.add(dedupKey);

      // Cari kecocokan anggota di database (NIS -> NISN -> Nama Lengkap)
      const matched =
        (nis ? existingIndex.byNis.get(nis) : undefined) ||
        (nisn.length === 10 ? existingIndex.byNisn.get(nisn) : undefined) ||
        existingIndex.byName.get(normalizeNameKey(nama));

      // JIKA ANGGOTA SUDAH ADA: gabungkan data lama + hanya isi kolom yang masih kosong
      if (matched) {
        const fieldsToFill: string[] = [];

        const existingNis = sanitizeNisInput(String(matched.nis ?? '')).trim();
        const finalNis =
          isBlankValue(existingNis) && nis && isValidNis(nis)
            ? (fieldsToFill.push('NIS'), nis)
            : existingNis || nis;

        const existingNisn = sanitizeNisnInput(String(matched.nisn ?? '')).trim();
        const finalNisn =
          isBlankValue(existingNisn) && nisn && isValidNisn(nisn, false)
            ? (fieldsToFill.push('NISN'), nisn)
            : existingNisn;

        const finalJenisKelamin =
          isBlankValue(matched.jenis_kelamin) && jenis_kelamin
            ? (fieldsToFill.push('Jenis Kelamin'), jenis_kelamin)
            : String(matched.jenis_kelamin ?? '').trim();

        const finalKelas =
          isBlankValue(matched.kelas) && kelas
            ? (fieldsToFill.push('Kelas'), kelas)
            : String(matched.kelas ?? '').trim();

        const finalJurusan =
          isBlankValue(matched.jurusan) && jurusan
            ? (fieldsToFill.push('Jurusan'), jurusan)
            : String(matched.jurusan ?? '').trim();

        const existingAngkatan = String(matched.angkatan ?? '').trim();
        const finalAngkatan =
          isBlankValue(existingAngkatan) && angkatan
            ? (fieldsToFill.push('Angkatan'), angkatan)
            : existingAngkatan;

        const finalJabatan =
          isBlankValue(matched.jabatan) && rawJabatan
            ? (fieldsToFill.push('Jabatan'), jabatan)
            : resolveJabatan(matched.jabatan);

        const existingWa = String(matched.nomor_whatsapp ?? '').trim();
        const finalWa =
          isBlankValue(existingWa) && nomor_whatsapp
            ? (fieldsToFill.push('No. WA'), nomor_whatsapp)
            : existingWa;

        const finalStatus =
          isBlankValue(matched.status_anggota) && status_anggota
            ? (fieldsToFill.push('Status'), status_anggota)
            : String(matched.status_anggota || 'AKTIF').trim().toUpperCase();

        // Kirim payload lengkap (data lama dipertahankan + kolom kosong diisi)
        // agar endpoint PUT /api/admin/members/:id tidak gagal akibat field wajib kosong
        const patchPayload: Record<string, unknown> = {
          nama: formatNamaKapital(String(matched.nama ?? nama), true) || nama,
          kelas: finalKelas || kelas,
          status_anggota: finalStatus,
          jabatan: finalJabatan,
        };

        if (finalNis) patchPayload.nis = finalNis;
        if (finalNisn) patchPayload.nisn = finalNisn;
        if (finalJenisKelamin) patchPayload.jenis_kelamin = finalJenisKelamin;
        if (finalJurusan) patchPayload.jurusan = finalJurusan;
        if (finalAngkatan) {
          const parsedYear = Number(finalAngkatan);
          patchPayload.angkatan = Number.isFinite(parsedYear) ? parsedYear : finalAngkatan;
        }
        if (finalWa) patchPayload.nomor_whatsapp = finalWa;

        return {
          rowNumber,
          nis,
          nisn,
          nama,
          jenis_kelamin,
          kelas,
          jurusan,
          angkatan,
          jabatan,
          nomor_whatsapp,
          status_anggota,
          action: fieldsToFill.length > 0 ? 'FILL_EMPTY' : 'SKIP_COMPLETE',
          existingMember: matched,
          fieldsToFill,
          patchPayload,
        };
      }

      // JIKA ANGGOTA BARU: validasi NIS minimal
      if (!isValidNis(nis)) {
        return {
          rowNumber,
          nis,
          nisn,
          nama,
          jenis_kelamin,
          kelas,
          jurusan,
          angkatan,
          jabatan,
          nomor_whatsapp,
          status_anggota,
          action: 'INVALID',
          fieldsToFill: [],
          patchPayload: {},
          invalidReason: 'Anggota baru wajib memiliki NIS (5–20 karakter)',
        };
      }

      return {
        rowNumber,
        nis,
        nisn,
        nama,
        jenis_kelamin,
        kelas,
        jurusan,
        angkatan,
        jabatan,
        nomor_whatsapp,
        status_anggota,
        action: 'CREATE',
        fieldsToFill: [],
        patchPayload: {},
      };
    });
  }, [rawRows, existingIndex, jurusanList]);

  const summary = useMemo(() => {
    let createCount = 0;
    let fillEmptyCount = 0;
    let skipCount = 0;
    let invalidCount = 0;

    for (const r of parsedRows) {
      if (r.action === 'CREATE') createCount++;
      else if (r.action === 'FILL_EMPTY') fillEmptyCount++;
      else if (r.action === 'SKIP_COMPLETE') skipCount++;
      else invalidCount++;
    }

    return { createCount, fillEmptyCount, skipCount, invalidCount };
  }, [parsedRows]);

  if (!open) return null;

  const resetState = () => {
    setFileName('');
    setRawRows([]);
    setProgressText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCloseModal = () => {
    if (submitting) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = () => {
    const sampleRows = [
      {
        NIS: '24101',
        NISN: '0081234567',
        Nama: 'Contoh Siswa Pmr',
        'Jenis Kelamin': 'L',
        Kelas: 'XI TJKT 1',
        Jurusan: 'Teknik Jaringan Komputer dan Telekomunikasi',
        Angkatan: '2026',
        Jabatan: 'Anggota',
        'Nomor WhatsApp': '6281234567890',
        Status: 'AKTIF',
      },
      {
        NIS: '22089',
        NISN: '0069876543',
        Nama: 'Contoh Alumni Pmr',
        'Jenis Kelamin': 'P',
        Kelas: 'ALUMNI',
        Jurusan: 'Teknik Jaringan Komputer dan Telekomunikasi',
        Angkatan: '2024',
        Jabatan: 'Alumni',
        'Nomor WhatsApp': '6289876543210',
        Status: 'ALUMNI',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 14 },
      { wch: 26 },
      { wch: 15 },
      { wch: 14 },
      { wch: 44 },
      { wch: 11 },
      { wch: 22 },
      { wch: 18 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Anggota');
    XLSX.writeFile(wb, 'Template_Import_Anggota_PMR.xlsx');
    toast.success('Template Excel berhasil diunduh.');
  };

  const handleFileSelected = async (file?: File | null) => {
    if (!file) return;
    setParsingFile(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        toast.error('File tidak memiliki sheet yang valid.');
        return;
      }

      const sheet = workbook.Sheets[firstSheet];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
        raw: false,
      });

      if (jsonRows.length === 0) {
        toast.error('File Excel/CSV kosong atau tidak memiliki baris data.');
        return;
      }

      setFileName(file.name);
      setRawRows(jsonRows);
    } catch {
      toast.error('Gagal membaca file. Pastikan format .xlsx, .xls, atau .csv valid.');
    } finally {
      setParsingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExecuteImport = async () => {
    const rowsToCreate = parsedRows.filter((r) => r.action === 'CREATE');
    const rowsToUpdate = parsedRows.filter((r) => r.action === 'FILL_EMPTY');

    if (rowsToCreate.length === 0 && rowsToUpdate.length === 0) {
      toast.info('Tidak ada data baru atau kolom kosong yang perlu diperbarui.');
      return;
    }

    setSubmitting(true);
    let createdSuccess = 0;
    let updatedSuccess = 0;
    let failedCount = 0;
    const errorDetails: string[] = [];

    try {
      // 1. Update anggota eksisting (menggabungkan data lama + HANYA field yang kosong)
      for (let i = 0; i < rowsToUpdate.length; i++) {
        const item = rowsToUpdate[i];
        if (!item.existingMember) continue;
        setProgressText(
          `Melengkapi kolom kosong (${i + 1}/${rowsToUpdate.length}): ${item.nama}...`
        );
        try {
          const sanitizedPatch: Record<string, unknown> = {
            ...item.patchPayload,
          };
          if (sanitizedPatch.nis == null || sanitizedPatch.nis === '') {
            delete sanitizedPatch.nis;
          }

          await api.updateAdminMember(
            item.existingMember.id,
            sanitizedPatch as Parameters<typeof api.updateAdminMember>[1]
          );
          updatedSuccess++;
        } catch (err: unknown) {
          if (onUnauthorized?.(err)) return;
          failedCount++;
          const msg =
            err instanceof ApiError || err instanceof Error ? err.message : 'Gagal update';
          errorDetails.push(`Baris ${item.rowNumber} (${item.nama}): ${msg}`);
        }
      }

      // 2. Tambahkan anggota baru melalui file Excel bersih (hanya baris CREATE)
      if (rowsToCreate.length > 0) {
        setProgressText(`Menambahkan ${rowsToCreate.length} anggota baru...`);

        const cleanSheetRows = rowsToCreate.map((r) => ({
          NIS: r.nis,
          NISN: r.nisn && r.nisn.length === 10 ? r.nisn : '',
          Nama: r.nama,
          'Jenis Kelamin': r.jenis_kelamin,
          Kelas: r.kelas,
          Jurusan: r.jurusan,
          Angkatan: r.angkatan,
          Jabatan: r.jabatan,
          'Nomor WhatsApp': r.nomor_whatsapp,
          Status: r.status_anggota,
        }));

        const ws = XLSX.utils.json_to_sheet(cleanSheetRows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Anggota Baru');
        const outBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const cleanFile = new File([outBuffer], 'import_anggota_baru.xlsx', {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });

        try {
          const res = (await api.importAdminMembers(cleanFile)) as {
            inserted?: number;
            imported?: number;
            success?: number;
            failed?: number;
            errors?: Array<string | { row?: number; message?: string; error?: string }>;
          };
          createdSuccess +=
            res.inserted ?? res.imported ?? res.success ?? rowsToCreate.length;
          if (res.failed && res.failed > 0) {
            failedCount += res.failed;
            if (Array.isArray(res.errors)) {
              for (const e of res.errors) {
                errorDetails.push(
                  typeof e === 'string'
                    ? e
                    : e.message || e.error || 'Gagal menyimpan baris'
                );
              }
            }
          }
        } catch (err: unknown) {
          if (onUnauthorized?.(err)) return;
          failedCount += rowsToCreate.length;
          const msg =
            err instanceof ApiError || err instanceof Error ? err.message : 'Gagal import';
          errorDetails.push(msg);
        }
      }

      if (failedCount > 0) {
        console.warn('Detail error import anggota:', errorDetails);
        toast.warning(
          `Selesai: ${createdSuccess} baru, ${updatedSuccess} dilengkapi, ${summary.skipCount} dilewati, ${failedCount} gagal (${errorDetails[0] || 'cek console'}).`,
          { duration: 7500 }
        );
      } else {
        toast.success(
          `Import sukses! ${createdSuccess} anggota baru, ${updatedSuccess} anggota dilengkapi kolom kosongnya, ${summary.skipCount} sudah lengkap (anti-duplikat).`,
          { duration: 6000 }
        );
      }

      if (createdSuccess > 0 || updatedSuccess > 0) {
        resetState();
        onSuccess();
        onClose();
      }
    } finally {
      setSubmitting(false);
      setProgressText('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* HEADER */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#D32F2F] to-red-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/15 border border-white/20">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 id="import-modal-title" className="text-sm sm:text-base font-extrabold">
                Import Anggota PMR (Smart Anti-Duplikat)
              </h2>
              <p className="text-[11px] text-white/85">
                Anggota yang sudah terdaftar tidak akan diduplikat — hanya kolom yang masih kosong yang diisi otomatis.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleCloseModal}
            aria-label="Tutup modal import"
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white disabled:opacity-50 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* INFO ATURAN SMART MERGE + TEMPLATE */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60">
            <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
              <Sparkles
                size={16}
                className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
              />
              <div className="space-y-0.5">
                <p className="font-bold">Mode Gabung Cerdas (Tanpa Duplikat)</p>
                <p className="text-[11px] opacity-90">
                  Pencocokan otomatis lewat <b>NIS</b>, <b>NISN</b>, atau <b>Nama Lengkap</b>. Data lama yang sudah terisi (No. WA, Kelas, Jabatan, Status) <b>tidak akan ditimpa</b>; hanya field yang kosong yang dilengkapi.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-amber-100/60 dark:hover:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700 font-bold transition"
            >
              <Download size={14} />
              <span>Unduh Template</span>
            </button>
          </div>

          {/* DROPZONE FILE */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />

          <div
            onClick={() => !submitting && fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!submitting) handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#D32F2F] dark:hover:border-red-500 bg-slate-50/70 dark:bg-slate-950/60 p-6 text-center transition"
          >
            {parsingFile ? (
              <div className="flex flex-col items-center gap-2 text-slate-600 dark:text-slate-300">
                <Loader2 size={24} className="animate-spin text-[#D32F2F]" />
                <span className="font-bold">Membaca &amp; mencocokkan data file...</span>
              </div>
            ) : fileName ? (
              <div className="flex flex-col items-center gap-1.5">
                <FileCheck2 size={26} className="text-emerald-600 dark:text-emerald-400" />
                <p className="font-extrabold text-sm text-slate-900 dark:text-white">
                  {fileName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Klik di sini jika ingin mengganti file Excel / CSV lain
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <Upload size={26} className="text-[#D32F2F]" />
                <p className="font-extrabold text-sm text-slate-900 dark:text-white">
                  Klik untuk pilih file Excel (.xlsx / .xls) atau CSV
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Atau seret dan lepas (drag &amp; drop) file ke area ini
                </p>
              </div>
            )}
          </div>

          {/* RINGKASAN & TABEL PRATINJAU */}
          {parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60">
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-bold">
                    <UserPlus size={14} />
                    <span>Anggota Baru</span>
                  </div>
                  <p className="text-lg font-extrabold text-emerald-800 dark:text-emerald-200 mt-0.5">
                    {summary.createCount}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60">
                  <div className="flex items-center gap-1.5 text-sky-700 dark:text-sky-300 font-bold">
                    <RefreshCw size={14} />
                    <span>Isi Kolom Kosong</span>
                  </div>
                  <p className="text-lg font-extrabold text-sky-800 dark:text-sky-200 mt-0.5">
                    {summary.fillEmptyCount}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-bold">
                    <SkipForward size={14} />
                    <span>Sudah Lengkap</span>
                  </div>
                  <p className="text-lg font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                    {summary.skipCount}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60">
                  <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-bold">
                    <AlertTriangle size={14} />
                    <span>Perlu Perbaikan</span>
                  </div>
                  <p className="text-lg font-extrabold text-amber-800 dark:text-amber-200 mt-0.5">
                    {summary.invalidCount}
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-extrabold uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Baris</th>
                        <th className="py-2.5 px-3">NIS / NISN</th>
                        <th className="py-2.5 px-3">Nama</th>
                        <th className="py-2.5 px-3">Kelas</th>
                        <th className="py-2.5 px-3">Tindakan Sistem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2 px-3 font-mono text-slate-500">
                            #{row.rowNumber}
                          </td>
                          <td className="py-2 px-3 font-mono whitespace-nowrap">
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {row.nis || '-'}
                            </span>
                            {row.nisn && (
                              <span className="block text-[10px] text-slate-400">
                                NISN: {row.nisn}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                            {row.nama}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {row.kelas || '-'}
                          </td>
                          <td className="py-2 px-3">
                            {row.action === 'CREATE' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800">
                                <CheckCircle2 size={11} /> Tambah Anggota Baru
                              </span>
                            )}
                            {row.action === 'FILL_EMPTY' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800">
                                <RefreshCw size={11} /> Isi Kosong: {row.fieldsToFill.join(', ')}
                              </span>
                            )}
                            {row.action === 'SKIP_COMPLETE' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                <SkipForward size={11} /> Sudah Ada &amp; Lengkap (Lewati)
                              </span>
                            )}
                            {row.action === 'INVALID' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800">
                                <AlertTriangle size={11} /> {row.invalidReason}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {progressText && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/60 text-[#D32F2F] dark:text-red-300 font-bold">
              <Loader2 size={15} className="animate-spin shrink-0" />
              <span>{progressText}</span>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Total baris terbaca: <b>{parsedRows.length}</b>
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleCloseModal}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
            >
              Batal
            </button>

            <button
              type="button"
              disabled={
                submitting ||
                (summary.createCount === 0 && summary.fillEmptyCount === 0)
              }
              onClick={handleExecuteImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-extrabold shadow-md shadow-red-900/20 disabled:opacity-50 transition"
            >
              {submitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Upload size={15} />
              )}
              <span>
                Proses Import ({summary.createCount + summary.fillEmptyCount} Data)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}