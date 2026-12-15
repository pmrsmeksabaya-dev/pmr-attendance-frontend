export interface JurusanEntry {
  singkatan: string;
  kepanjangan: string;
}

export const DAFTAR_JURUSAN: JurusanEntry[] = [
  { singkatan: 'TKJ', kepanjangan: 'Teknik Komputer dan Jaringan' },
  { singkatan: 'TJKT', kepanjangan: 'Teknik Jaringan Komputer dan Telekomunikasi' },
  { singkatan: 'RPL', kepanjangan: 'Rekayasa Perangkat Lunak' },
  { singkatan: 'PPLG', kepanjangan: 'Pengembangan Perangkat Lunak dan Gim' },
  { singkatan: 'DPIB', kepanjangan: 'Desain Pemodelan dan Informasi Bangunan' },
  { singkatan: 'TPM', kepanjangan: 'Teknik Pemesinan' },
  { singkatan: 'TAV', kepanjangan: 'Teknik Audio Video' },
  { singkatan: 'TESHA', kepanjangan: 'Teknologi Energi Surya, Hidro, dan Angin' },
  { singkatan: 'TKR', kepanjangan: 'Teknik Kendaraan Ringan Otomotif' },
  { singkatan: 'TBSM', kepanjangan: 'Teknik dan Bisnis Sepeda Motor' },
  { singkatan: 'TITL', kepanjangan: 'Teknik Instalasi Tenaga Listrik' },
  { singkatan: 'BKP', kepanjangan: 'Bisnis Konstruksi dan Properti' },
  { singkatan: 'DKV', kepanjangan: 'Desain Komunikasi Visual' },
  { singkatan: 'MM', kepanjangan: 'Multimedia' },
];

export const DAFTAR_JABATAN = [
  'Ketua Umum',
  'Wakil Ketua',
  'Sekretaris',
  'Bendahara',
  'Ketua Divisi',
  'Divisi Keanggotaan',
  'Divisi Media',
  'Divisi Humas',
  'Divisi Perlengkapan',
  'Divisi UKS',
  'Anggota',
] as const;

export type JabatanOption = (typeof DAFTAR_JABATAN)[number];

export const NIS_MIN_LENGTH = 5;
export const NIS_MAX_LENGTH = 20;
export const NISN_EXACT_LENGTH = 10;

/**
 * Membersihkan input NIS saat mengetik:
 * Fleksibel, maksimal 20 karakter.
 */
export function sanitizeNisInput(value: string): string {
  return (value || '').replace(/\s+/g, ' ').trimStart().slice(0, NIS_MAX_LENGTH);
}

/**
 * Validasi NIS: minimal 5 karakter dan maksimal 20 karakter.
 */
export function isValidNis(value?: string | null): boolean {
  const cleaned = (value || '').trim();
  return cleaned.length >= NIS_MIN_LENGTH && cleaned.length <= NIS_MAX_LENGTH;
}

/**
 * Membersihkan input NISN saat mengetik:
 * Hanya angka, maksimal 10 digit.
 */
export function sanitizeNisnInput(value: string): string {
  return (value || '').replace(/\D/g, '').slice(0, NISN_EXACT_LENGTH);
}

/**
 * Validasi NISN: harus tepat 10 digit angka.
 * Set `allowEmpty = true` saat menampilkan baris lama yang belum memiliki NISN.
 */
export function isValidNisn(value?: string | null, allowEmpty = false): boolean {
  const cleaned = (value || '').trim();
  if (!cleaned) return allowEmpty;
  return /^\d{10}$/.test(cleaned);
}

/**
 * Mengubah setiap awal kata menjadi huruf Kapital (Title Case).
 */
export function formatNamaKapital(value: string, finalize = false): string {
  if (!value) return '';
  const formatted = value
    .toLowerCase()
    .replace(/(^|[\s.])\S/g, (char) => char.toUpperCase());

  return finalize ? formatted.trim().replace(/\s+/g, ' ') : formatted;
}

/**
 * Normalisasi Jabatan dari bot / impor Excel / database:
 * - Jika cocok (case-insensitive) dengan opsi dropdown, gunakan nilai baku dropdown.
 * - Jika kosong atau tidak ada dalam daftar dropdown, otomatis menjadi "Anggota".
 */
export function resolveJabatan(
  jabatanInput?: string | null,
  allowedOptions: readonly string[] = DAFTAR_JABATAN
): string {
  const raw = (jabatanInput || '').trim();
  if (!raw) return 'Anggota';

  const matched = allowedOptions.find(
    (opt) => opt.toLowerCase() === raw.toLowerCase()
  );

  return matched || 'Anggota';
}

/**
 * Menggabungkan kamus jurusan bawaan dengan data yang sudah masuk di tabel member.
 */
export function buildJurusanMap(
  existingMembers: Array<{ kelas?: string | null; jurusan?: string | null }> = []
): JurusanEntry[] {
  const map = new Map<string, JurusanEntry>();

  for (const item of DAFTAR_JURUSAN) {
    map.set(item.singkatan.toUpperCase(), item);
  }

  for (const m of existingMembers) {
    const rawJurusan = (m.jurusan || '').trim().replace(/\s+/g, ' ');
    const rawKelas = (m.kelas || '').trim().toUpperCase();
    if (!rawJurusan) continue;

    const isFullName = rawJurusan.includes(' ') || rawJurusan.length > 6;
    const kelasTokens = rawKelas
      .split(/\s+/)
      .filter((t) => !/^(X|XI|XII|10|11|12|\d+)$/.test(t));
    const abbrFromKelas = kelasTokens[0];

    if (isFullName && abbrFromKelas && !map.has(abbrFromKelas)) {
      const isUniformCase =
        rawJurusan === rawJurusan.toUpperCase() ||
        rawJurusan === rawJurusan.toLowerCase();

      map.set(abbrFromKelas, {
        singkatan: abbrFromKelas,
        kepanjangan: isUniformCase
          ? formatNamaKapital(rawJurusan, true)
          : rawJurusan,
      });
    } else if (!isFullName && !map.has(rawJurusan.toUpperCase())) {
      map.set(rawJurusan.toUpperCase(), {
        singkatan: rawJurusan.toUpperCase(),
        kepanjangan: rawJurusan.toUpperCase(),
      });
    }
  }

  return Array.from(map.values());
}

export function resolveJurusanKepanjangan(
  jurusanInput?: string | null,
  kelasInput?: string | null,
  dictionary: JurusanEntry[] = DAFTAR_JURUSAN
): string {
  const jTrim = (jurusanInput || '').trim();
  const kUpper = (kelasInput || '').trim().toUpperCase();

  if (jTrim) {
    const byAbbr = dictionary.find(
      (d) => d.singkatan.toUpperCase() === jTrim.toUpperCase()
    );
    if (byAbbr) return byAbbr.kepanjangan;

    const byFull = dictionary.find(
      (d) => d.kepanjangan.toLowerCase() === jTrim.toLowerCase()
    );
    if (byFull) return byFull.kepanjangan;
  }

  if (kUpper) {
    for (const token of kUpper.split(/\s+/)) {
      const found = dictionary.find((d) => d.singkatan.toUpperCase() === token);
      if (found) return found.kepanjangan;
    }
  }

  return jTrim;
}

export function resolveJurusanSingkatan(
  jurusanInput?: string | null,
  kelasInput?: string | null,
  dictionary: JurusanEntry[] = DAFTAR_JURUSAN
): string {
  const jTrim = (jurusanInput || '').trim();
  const kUpper = (kelasInput || '').trim().toUpperCase();

  if (jTrim) {
    const byAbbr = dictionary.find(
      (d) => d.singkatan.toUpperCase() === jTrim.toUpperCase()
    );
    if (byAbbr) return byAbbr.singkatan;

    const byFull = dictionary.find(
      (d) => d.kepanjangan.toLowerCase() === jTrim.toLowerCase()
    );
    if (byFull) return byFull.singkatan;
  }

  if (kUpper) {
    for (const token of kUpper.split(/\s+/)) {
      const found = dictionary.find((d) => d.singkatan.toUpperCase() === token);
      if (found) return found.singkatan;
    }
  }

  if (jTrim && !jTrim.includes(' ') && jTrim.length <= 6) {
    return jTrim.toUpperCase();
  }

  return '';
}

export function formatKelasDenganSingkatan(
  kelasInput?: string | null,
  jurusanInput?: string | null,
  dictionary: JurusanEntry[] = DAFTAR_JURUSAN
): string {
  const rawKelas = (kelasInput || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const singkatan = resolveJurusanSingkatan(jurusanInput, rawKelas, dictionary);

  if (!rawKelas && !singkatan) return '';
  if (!rawKelas) return singkatan;
  if (!singkatan) return rawKelas;

  const tokens = rawKelas.split(' ');
  const tingkat = tokens.find((t) => /^(X|XI|XII|10|11|12)$/.test(t)) || '';
  const rombel =
    [...tokens].reverse().find((t) => /^\d+$/.test(t) && t !== tingkat) || '';

  if (tingkat) {
    return [tingkat, singkatan, rombel].filter(Boolean).join(' ');
  }

  if (tokens.includes(singkatan)) {
    return rawKelas;
  }

  return `${rawKelas} ${singkatan}`.trim();
}

export interface PengurusMemberSyncSource {
  id?: number | string;
  nis?: string | null;
  nisn?: string | null;
  nama?: string | null;
  kelas?: string | null;
  jurusan?: string | null;
  jabatan?: string | null;
  nomor_whatsapp?: string | null;
  status_anggota?: string | null;
  angkatan?: string | number | null;
}

/**
 * Menyinkronkan field inti dari Portal Pengurus (terutama NISN 10 digit)
 * ke record Member Admin tanpa mengubah struktur kolom tabel Admin.
 */
export function mergeAdminWithPengurusRecord<
  T extends {
    id: number | string;
    nis?: string | null;
    nisn?: string | null;
    nama?: string | null;
    kelas?: string | null;
    jurusan?: string | null;
    jabatan?: string | null;
    nomor_whatsapp?: string | null;
    status_anggota?: string | null;
    angkatan?: string | number | null;
  },
>(adminRecord: T, pengurusSource?: PengurusMemberSyncSource | null): T {
  if (!pengurusSource) return adminRecord;

  const adminNisn = sanitizeNisnInput(String(adminRecord.nisn ?? ''));
  const pengurusNisn = sanitizeNisnInput(String(pengurusSource.nisn ?? ''));

  return {
    ...adminRecord,
    // Ambil NISN dari Portal Pengurus jika di Admin masih kosong atau belum 10 digit
    nisn: isValidNisn(adminNisn)
      ? adminNisn
      : pengurusNisn || adminNisn || adminRecord.nisn || null,
    nama: adminRecord.nama?.trim() || pengurusSource.nama || adminRecord.nama,
    kelas: adminRecord.kelas?.trim() || pengurusSource.kelas || adminRecord.kelas,
    jurusan:
      adminRecord.jurusan && adminRecord.jurusan !== '-'
        ? adminRecord.jurusan
        : pengurusSource.jurusan || adminRecord.jurusan,
    jabatan:
      adminRecord.jabatan && adminRecord.jabatan.trim()
        ? adminRecord.jabatan
        : pengurusSource.jabatan || 'Anggota',
    nomor_whatsapp:
      adminRecord.nomor_whatsapp || pengurusSource.nomor_whatsapp || null,
    angkatan: adminRecord.angkatan || pengurusSource.angkatan || undefined,
  };
}