'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Loader2,
  Download,
  Pencil,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  Boxes,
  X,
  RefreshCw,
  RotateCcw,
  Pill,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarClock,
  History,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportInventarisExcel } from '@/lib/export-inventaris-excel';

type TingkatRusak = 'Rusak Ringan' | 'Rusak Sedang' | 'Rusak Berat';

interface InventarisItem {
  id: number;
  kode_barang: string;
  nama_barang: string;
  kategori: string;
  jumlah_total: number;
  jumlah_baik: number;
  jumlah_rusak: number;
  tingkat_rusak?: TingkatRusak | null;
  lokasi_simpan: string;
  catatan?: string | null;
  updated_at?: string;
}

interface ObatItem {
  id: number;
  kode_obat: string;
  nama_obat: string;
  satuan: string;
  stok_saat_ini: number;
  batas_minimum: number;
  tanggal_kadaluarsa?: string | null;
  lokasi_simpan: string;
  catatan?: string | null;
}

interface ObatMutasiItem {
  id: number;
  obat_id: number;
  kode_obat?: string;
  nama_obat?: string;
  satuan?: string;
  jenis: 'MASUK' | 'KELUAR';
  jumlah: number;
  tanggal: string;
  keterangan: string;
  dicatat_oleh?: string | null;
}

type ActiveTab = 'ALAT' | 'OBAT';
type ConditionFilter =
  | 'ALL'
  | 'ALL_GOOD'
  | 'HAS_DAMAGED'
  | 'RUSAK_RINGAN'
  | 'RUSAK_SEDANG'
  | 'RUSAK_BERAT';
type ObatStatusFilter = 'ALL' | 'LOW_STOCK' | 'EXPIRING' | 'EXPIRED';

const KATEGORI_ALAT_OPTIONS: { value: string; label: string }[] = [
  {
    value: 'Alat Medis & P3K',
    label: 'Alat Medis & P3K (Tensimeter, Stetoskop, Bidai, Tas P3K)',
  },
  {
    value: 'Alat Evakuasi & Tandu',
    label: 'Alat Evakuasi & Tandu (Tandu Lipat, Spinal, Tali)',
  },
  {
    value: 'Tenda & Perlengkapan Lapangan',
    label: 'Tenda & Lapangan (Tenda Regu, Matras, Velbed)',
  },
  {
    value: 'Atribut & Seragam PMR',
    label: 'Atribut & Seragam PMR (Rompi, Slayer, Topi, Bendera)',
  },
  {
    value: 'Elektronik & Komunikasi',
    label: 'Elektronik & Komunikasi (HT, Megaphone, Senter)',
  },
  {
    value: 'Kesekretariatan & ATK',
    label: 'Kesekretariatan & ATK (Papan Data, Stempel, Buku)',
  },
  {
    value: 'Perlengkapan Umum & Lainnya',
    label: 'Perlengkapan Umum & Lainnya',
  },
];

const TINGKAT_RUSAK_OPTIONS: TingkatRusak[] = [
  'Rusak Ringan',
  'Rusak Sedang',
  'Rusak Berat',
];

const SATUAN_OBAT_OPTIONS = [
  'Strip',
  'Tablet / Kapsul',
  'Botol',
  'Roll / Gulung',
  'Sachet',
  'Pcs / Lembar',
  'Box / Kotak',
  'Tube',
];

const DEFAULT_KATEGORI_ALAT = KATEGORI_ALAT_OPTIONS[0].value;

function getWitaTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getExpiryMeta(rawDate?: string | null): {
  status: 'NONE' | 'EXPIRED' | 'EXPIRING_SOON' | 'SAFE';
  daysLeft: number | null;
  formattedDate: string;
} {
  if (!rawDate) {
    return { status: 'NONE', daysLeft: null, formattedDate: '-' };
  }
  const datePart = String(rawDate).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return { status: 'NONE', daysLeft: null, formattedDate: datePart };
  }
  const [y, m, d] = datePart.split('-');
  const formattedDate = `${d}/${m}/${y}`;
  const todayMs = Date.parse(`${getWitaTodayStr()}T00:00:00Z`);
  const expMs = Date.parse(`${datePart}T00:00:00Z`);
  const daysLeft = Math.round((expMs - todayMs) / (24 * 60 * 60 * 1000));

  if (daysLeft < 0) return { status: 'EXPIRED', daysLeft, formattedDate };
  if (daysLeft <= 30)
    return { status: 'EXPIRING_SOON', daysLeft, formattedDate };
  return { status: 'SAFE', daysLeft, formattedDate };
}

function generateNextAutoCode(prefix: string, existingCodes: string[]): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = String(code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

function getDamageBadgeClass(tingkat?: TingkatRusak | null): string {
  if (tingkat === 'Rusak Berat') {
    return 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300';
  }
  if (tingkat === 'Rusak Sedang') {
    return 'bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-300';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300';
}

export default function PengurusInventarisPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('ALAT');

  // ============================================================================
  // STATE TAB 1: PERLENGKAPAN & ALAT TETAP
  // ============================================================================
  const [items, setItems] = useState<InventarisItem[]>([]);
  const [loadingAlat, setLoadingAlat] = useState(true);
  const [submittingAlat, setSubmittingAlat] = useState(false);

  const [filterKategori, setFilterKategori] = useState('ALL');
  const [conditionFilter, setConditionFilter] = useState<ConditionFilter>('ALL');
  const [searchAlat, setSearchAlat] = useState('');

  const [formAlat, setFormAlat] = useState<{
    nama_barang: string;
    kategori: string;
    jumlah_baik: string;
    jumlah_rusak: string;
    tingkat_rusak: TingkatRusak;
    lokasi_simpan: string;
    catatan: string;
  }>({
    nama_barang: '',
    kategori: DEFAULT_KATEGORI_ALAT,
    jumlah_baik: '1',
    jumlah_rusak: '0',
    tingkat_rusak: 'Rusak Ringan',
    lokasi_simpan: 'Ruang UKS PMR',
    catatan: '',
  });

  const [editingAlat, setEditingAlat] = useState<InventarisItem | null>(null);
  const [editAlatForm, setEditAlatForm] = useState<{
    nama_barang: string;
    kategori: string;
    jumlah_baik: string;
    jumlah_rusak: string;
    tingkat_rusak: TingkatRusak;
    lokasi_simpan: string;
    catatan: string;
  }>({
    nama_barang: '',
    kategori: DEFAULT_KATEGORI_ALAT,
    jumlah_baik: '0',
    jumlah_rusak: '0',
    tingkat_rusak: 'Rusak Ringan',
    lokasi_simpan: '',
    catatan: '',
  });
  const [updatingAlat, setUpdatingAlat] = useState(false);

  // ============================================================================
  // STATE TAB 2: OBAT-OBATAN & BAHAN HABIS PAKAI (MASUK / KELUAR)
  // ============================================================================
  const [obatList, setObatList] = useState<ObatItem[]>([]);
  const [mutasiList, setMutasiList] = useState<ObatMutasiItem[]>([]);
  const [loadingObat, setLoadingObat] = useState(true);
  const [submittingObatBaru, setSubmittingObatBaru] = useState(false);
  const [submittingMutasi, setSubmittingMutasi] = useState(false);

  const [obatFilter, setObatFilter] = useState<ObatStatusFilter>('ALL');
  const [searchObat, setSearchObat] = useState('');

  const [formObatBaru, setFormObatBaru] = useState({
    nama_obat: '',
    satuan: 'Strip',
    stok_awal: '10',
    batas_minimum: '5',
    tanggal_kadaluarsa: '',
    lokasi_simpan: 'Kotak Obat UKS',
    catatan: '',
  });

  const [formMutasi, setFormMutasi] = useState({
    obat_id: '',
    jenis: 'KELUAR' as 'MASUK' | 'KELUAR',
    jumlah: '1',
    tanggal: getWitaTodayStr(),
    keterangan: '',
  });

  const [editingObat, setEditingObat] = useState<ObatItem | null>(null);
  const [editObatForm, setEditObatForm] = useState({
    nama_obat: '',
    satuan: 'Strip',
    batas_minimum: '5',
    tanggal_kadaluarsa: '',
    lokasi_simpan: 'Kotak Obat UKS',
    catatan: '',
  });
  const [updatingObat, setUpdatingObat] = useState(false);

  // ============================================================================
  // LOAD DATA
  // ============================================================================
  const loadAlat = useCallback(async () => {
    setLoadingAlat(true);
    try {
      const res = await apiFetch<{ data: InventarisItem[] }>(
        '/api/pengurus/inventaris'
      );
      setItems(res.data || []);
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal memuat data perlengkapan.'
      );
    } finally {
      setLoadingAlat(false);
    }
  }, []);

  const loadObatData = useCallback(async () => {
    setLoadingObat(true);
    try {
      const [resObat, resMutasi] = await Promise.all([
        apiFetch<{ data: ObatItem[] }>('/api/pengurus/obat'),
        apiFetch<{ data: ObatMutasiItem[] }>('/api/pengurus/obat/mutasi'),
      ]);
      const fetchedObat = resObat.data || [];
      setObatList(fetchedObat);
      setMutasiList(resMutasi.data || []);
      if (fetchedObat.length > 0) {
        setFormMutasi((prev) =>
          prev.obat_id ? prev : { ...prev, obat_id: String(fetchedObat[0].id) }
        );
      }
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal memuat data stok obat UKS.'
      );
    } finally {
      setLoadingObat(false);
    }
  }, []);

  useEffect(() => {
    loadAlat();
    loadObatData();
  }, [loadAlat, loadObatData]);

  const nextKodeAlatPreview = useMemo(
    () =>
      generateNextAutoCode(
        'PMR-INV',
        items.map((i) => i.kode_barang)
      ),
    [items]
  );

  const nextKodeObatPreview = useMemo(
    () =>
      generateNextAutoCode(
        'PMR-OBT',
        obatList.map((o) => o.kode_obat)
      ),
    [obatList]
  );

  // ============================================================================
  // RINGKASAN & FILTER ALAT
  // ============================================================================
  const alatSummary = useMemo(() => {
    const totalJenis = items.length;
    const totalUnit = items.reduce((s, i) => s + Number(i.jumlah_total || 0), 0);
    const totalBaik = items.reduce((s, i) => s + Number(i.jumlah_baik || 0), 0);
    const totalRusak = items.reduce((s, i) => s + Number(i.jumlah_rusak || 0), 0);
    return { totalJenis, totalUnit, totalBaik, totalRusak };
  }, [items]);

  const allFilterCategories = useMemo(() => {
    const standardValues = KATEGORI_ALAT_OPTIONS.map((k) => k.value);
    const legacyValues = items
      .map((i) => i.kategori)
      .filter(
        (kat): kat is string => Boolean(kat) && !standardValues.includes(kat)
      );
    return Array.from(new Set([...standardValues, ...legacyValues]));
  }, [items]);

  const filteredAlat = useMemo(() => {
    const q = searchAlat.toLowerCase().trim();
    return items.filter((item) => {
      const rusakCount = Number(item.jumlah_rusak) || 0;
      const tingkat = item.tingkat_rusak || 'Rusak Ringan';

      const matchKat =
        filterKategori === 'ALL' || item.kategori === filterKategori;
      const matchCond =
        conditionFilter === 'ALL' ||
        (conditionFilter === 'HAS_DAMAGED' && rusakCount > 0) ||
        (conditionFilter === 'ALL_GOOD' && rusakCount === 0) ||
        (conditionFilter === 'RUSAK_RINGAN' &&
          rusakCount > 0 &&
          tingkat === 'Rusak Ringan') ||
        (conditionFilter === 'RUSAK_SEDANG' &&
          rusakCount > 0 &&
          tingkat === 'Rusak Sedang') ||
        (conditionFilter === 'RUSAK_BERAT' &&
          rusakCount > 0 &&
          tingkat === 'Rusak Berat');

      const matchQ =
        !q ||
        item.kode_barang.toLowerCase().includes(q) ||
        item.nama_barang.toLowerCase().includes(q) ||
        (item.kategori || '').toLowerCase().includes(q) ||
        (item.tingkat_rusak || '').toLowerCase().includes(q) ||
        (item.lokasi_simpan || '').toLowerCase().includes(q);
      return matchKat && matchCond && matchQ;
    });
  }, [items, filterKategori, conditionFilter, searchAlat]);

  // ============================================================================
  // RINGKASAN & FILTER OBAT
  // ============================================================================
  const obatSummary = useMemo(() => {
    const totalJenis = obatList.length;
    const stokMenipis = obatList.filter(
      (o) => Number(o.stok_saat_ini) <= Number(o.batas_minimum)
    ).length;
    const perluCekExp = obatList.filter((o) => {
      const m = getExpiryMeta(o.tanggal_kadaluarsa);
      return m.status === 'EXPIRED' || m.status === 'EXPIRING_SOON';
    }).length;
    const totalMasuk = mutasiList
      .filter((m) => m.jenis === 'MASUK')
      .reduce((s, m) => s + Number(m.jumlah || 0), 0);
    const totalKeluar = mutasiList
      .filter((m) => m.jenis === 'KELUAR')
      .reduce((s, m) => s + Number(m.jumlah || 0), 0);

    return { totalJenis, stokMenipis, perluCekExp, totalMasuk, totalKeluar };
  }, [obatList, mutasiList]);

  const filteredObat = useMemo(() => {
    const q = searchObat.toLowerCase().trim();
    return obatList.filter((obat) => {
      const expMeta = getExpiryMeta(obat.tanggal_kadaluarsa);
      const isLow = Number(obat.stok_saat_ini) <= Number(obat.batas_minimum);

      const matchStatus =
        obatFilter === 'ALL' ||
        (obatFilter === 'LOW_STOCK' && isLow) ||
        (obatFilter === 'EXPIRING' && expMeta.status === 'EXPIRING_SOON') ||
        (obatFilter === 'EXPIRED' && expMeta.status === 'EXPIRED');

      const matchQ =
        !q ||
        obat.kode_obat.toLowerCase().includes(q) ||
        obat.nama_obat.toLowerCase().includes(q) ||
        (obat.lokasi_simpan || '').toLowerCase().includes(q);

      return matchStatus && matchQ;
    });
  }, [obatList, obatFilter, searchObat]);

  // ============================================================================
  // HANDLER TAB 1: PERLENGKAPAN & ALAT
  // ============================================================================
  const hasRusakInput = (Number(formAlat.jumlah_rusak) || 0) > 0;
  const hasEditRusakInput = (Number(editAlatForm.jumlah_rusak) || 0) > 0;

  const handleAddAlat = async (e: React.FormEvent) => {
    e.preventDefault();
    const namaNormalized = formAlat.nama_barang.trim();
    const baik = Math.max(0, Number(formAlat.jumlah_baik) || 0);
    const rusak = Math.max(0, Number(formAlat.jumlah_rusak) || 0);

    if (!namaNormalized) {
      toast.error('Nama barang wajib diisi.');
      return;
    }
    if (baik + rusak <= 0) {
      toast.error('Jumlah kondisi baik atau rusak minimal 1 unit.');
      return;
    }

    setSubmittingAlat(true);
    try {
      const res = await apiFetch<{ data: InventarisItem }>(
        '/api/pengurus/inventaris',
        {
          method: 'POST',
          body: JSON.stringify({
            kode_barang: nextKodeAlatPreview,
            nama_barang: namaNormalized,
            kategori: formAlat.kategori,
            jumlah_total: baik + rusak,
            jumlah_baik: baik,
            jumlah_rusak: rusak,
            tingkat_rusak: rusak > 0 ? formAlat.tingkat_rusak : null,
            lokasi_simpan: formAlat.lokasi_simpan.trim() || 'Ruang UKS PMR',
            catatan: formAlat.catatan.trim() || null,
          }),
        }
      );
      toast.success(
        `Barang ditambahkan dengan kode otomatis ${res.data?.kode_barang || nextKodeAlatPreview}.`
      );
      setFormAlat({
        nama_barang: '',
        kategori: DEFAULT_KATEGORI_ALAT,
        jumlah_baik: '1',
        jumlah_rusak: '0',
        tingkat_rusak: 'Rusak Ringan',
        lokasi_simpan: 'Ruang UKS PMR',
        catatan: '',
      });
      loadAlat();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal menambah perlengkapan.'
      );
    } finally {
      setSubmittingAlat(false);
    }
  };

  const openEditAlat = (item: InventarisItem) => {
    setEditingAlat(item);
    setEditAlatForm({
      nama_barang: item.nama_barang,
      kategori: item.kategori || DEFAULT_KATEGORI_ALAT,
      jumlah_baik: String(item.jumlah_baik),
      jumlah_rusak: String(item.jumlah_rusak),
      tingkat_rusak: item.tingkat_rusak || 'Rusak Ringan',
      lokasi_simpan: item.lokasi_simpan || '',
      catatan: item.catatan || '',
    });
  };

  const handleUpdateAlat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAlat) return;

    const namaNormalized = editAlatForm.nama_barang.trim();
    const baik = Math.max(0, Number(editAlatForm.jumlah_baik) || 0);
    const rusak = Math.max(0, Number(editAlatForm.jumlah_rusak) || 0);

    if (!namaNormalized) {
      toast.error('Nama barang wajib diisi.');
      return;
    }
    if (baik + rusak <= 0) {
      toast.error('Jumlah baik atau rusak minimal 1 unit.');
      return;
    }

    setUpdatingAlat(true);
    try {
      await apiFetch(`/api/pengurus/inventaris/${editingAlat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          kode_barang: editingAlat.kode_barang,
          nama_barang: namaNormalized,
          kategori: editAlatForm.kategori,
          jumlah_total: baik + rusak,
          jumlah_baik: baik,
          jumlah_rusak: rusak,
          tingkat_rusak: rusak > 0 ? editAlatForm.tingkat_rusak : null,
          lokasi_simpan: editAlatForm.lokasi_simpan.trim() || 'Ruang UKS PMR',
          catatan: editAlatForm.catatan.trim() || null,
        }),
      });
      toast.success(`Inventaris ${editingAlat.kode_barang} diperbarui.`);
      setEditingAlat(null);
      loadAlat();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal memperbarui perlengkapan.'
      );
    } finally {
      setUpdatingAlat(false);
    }
  };

  const handleDeleteAlat = async (item: InventarisItem) => {
    if (
      !window.confirm(
        `Hapus barang "${item.nama_barang}" [${item.kode_barang}]?`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/pengurus/inventaris/${item.id}`, {
        method: 'DELETE',
      });
      toast.success('Barang dihapus.');
      loadAlat();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal menghapus perlengkapan.'
      );
    }
  };

  // ============================================================================
  // HANDLER TAB 2: OBAT-OBATAN (MASTER + MUTASI MASUK/KELUAR)
  // ============================================================================
  const handleAddObatBaru = async (e: React.FormEvent) => {
    e.preventDefault();
    const namaObat = formObatBaru.nama_obat.trim();
    const stokAwal = Math.max(0, Number(formObatBaru.stok_awal) || 0);
    const batasMin = Math.max(0, Number(formObatBaru.batas_minimum) || 0);

    if (!namaObat) {
      toast.error('Nama obat / bahan habis pakai wajib diisi.');
      return;
    }

    setSubmittingObatBaru(true);
    try {
      const res = await apiFetch<{ data: ObatItem }>('/api/pengurus/obat', {
        method: 'POST',
        body: JSON.stringify({
          kode_obat: nextKodeObatPreview,
          nama_obat: namaObat,
          satuan: formObatBaru.satuan,
          stok_awal: stokAwal,
          batas_minimum: batasMin,
          tanggal_kadaluarsa: formObatBaru.tanggal_kadaluarsa || null,
          lokasi_simpan: formObatBaru.lokasi_simpan.trim() || 'Kotak Obat UKS',
          catatan: formObatBaru.catatan.trim() || null,
        }),
      });
      toast.success(
        `Obat didaftarkan dengan kode otomatis ${res.data?.kode_obat || nextKodeObatPreview}.`
      );
      setFormObatBaru({
        nama_obat: '',
        satuan: 'Strip',
        stok_awal: '10',
        batas_minimum: '5',
        tanggal_kadaluarsa: '',
        lokasi_simpan: 'Kotak Obat UKS',
        catatan: '',
      });
      loadObatData();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal mendaftarkan jenis obat baru.'
      );
    } finally {
      setSubmittingObatBaru(false);
    }
  };

  const handleCatatMutasiObat = async (e: React.FormEvent) => {
    e.preventDefault();
    const obatId = Number(formMutasi.obat_id);
    const jumlah = Math.floor(Number(formMutasi.jumlah) || 0);
    const ket = formMutasi.keterangan.trim();

    if (!obatId) {
      toast.error('Pilih jenis obat terlebih dahulu.');
      return;
    }
    if (jumlah <= 0) {
      toast.error('Jumlah obat masuk/keluar harus lebih dari 0.');
      return;
    }
    if (!ket) {
      toast.error('Keterangan penggunaan / pengadaan wajib diisi.');
      return;
    }

    const targetObat = obatList.find((o) => o.id === obatId);
    if (
      formMutasi.jenis === 'KELUAR' &&
      targetObat &&
      jumlah > Number(targetObat.stok_saat_ini)
    ) {
      toast.error(
        `Stok ${targetObat.nama_obat} tidak mencukupi (tersisa ${targetObat.stok_saat_ini} ${targetObat.satuan}).`
      );
      return;
    }

    setSubmittingMutasi(true);
    try {
      await apiFetch('/api/pengurus/obat/mutasi', {
        method: 'POST',
        body: JSON.stringify({
          obat_id: obatId,
          jenis: formMutasi.jenis,
          jumlah,
          tanggal: formMutasi.tanggal,
          keterangan: ket,
        }),
      });
      toast.success(
        `Mutasi Obat ${formMutasi.jenis === 'MASUK' ? 'Masuk' : 'Keluar'} berhasil dicatat.`
      );
      setFormMutasi((prev) => ({
        ...prev,
        jumlah: '1',
        keterangan: '',
      }));
      loadObatData();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal mencatat mutasi obat.'
      );
    } finally {
      setSubmittingMutasi(false);
    }
  };

  const openEditObatModal = (obat: ObatItem) => {
    setEditingObat(obat);
    setEditObatForm({
      nama_obat: obat.nama_obat,
      satuan: obat.satuan,
      batas_minimum: String(obat.batas_minimum),
      tanggal_kadaluarsa: obat.tanggal_kadaluarsa
        ? String(obat.tanggal_kadaluarsa).slice(0, 10)
        : '',
      lokasi_simpan: obat.lokasi_simpan || 'Kotak Obat UKS',
      catatan: obat.catatan || '',
    });
  };

  const handleUpdateObat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingObat) return;

    const namaObat = editObatForm.nama_obat.trim();
    if (!namaObat) {
      toast.error('Nama obat wajib diisi.');
      return;
    }

    setUpdatingObat(true);
    try {
      await apiFetch(`/api/pengurus/obat/${editingObat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nama_obat: namaObat,
          satuan: editObatForm.satuan,
          batas_minimum: Math.max(0, Number(editObatForm.batas_minimum) || 0),
          tanggal_kadaluarsa: editObatForm.tanggal_kadaluarsa || null,
          lokasi_simpan: editObatForm.lokasi_simpan.trim() || 'Kotak Obat UKS',
          catatan: editObatForm.catatan.trim() || null,
        }),
      });
      toast.success(`Data obat ${editingObat.kode_obat} diperbarui.`);
      setEditingObat(null);
      loadObatData();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : 'Gagal memperbarui data obat.'
      );
    } finally {
      setUpdatingObat(false);
    }
  };

  const handleDeleteObat = async (obat: ObatItem) => {
    if (
      !window.confirm(
        `Hapus obat "${obat.nama_obat}" [${obat.kode_obat}] beserta seluruh riwayat mutasinya?`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/pengurus/obat/${obat.id}`, {
        method: 'DELETE',
      });
      toast.success('Data obat dihapus.');
      loadObatData();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Gagal menghapus obat.');
    }
  };

  const handleExportAlatExcel = () => {
    if (filteredAlat.length === 0) {
      toast.error('Tidak ada data perlengkapan untuk diekspor.');
      return;
    }
    try {
      exportInventarisExcel(filteredAlat, {
        unitName: 'PMR Wira Unit SMKN 1 Pringgabaya',
      });
      toast.success('Laporan Inventaris Alat (.xlsx) diunduh.');
    } catch {
      toast.error('Gagal mengekspor laporan Inventaris.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Switcher Tab */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            {activeTab === 'ALAT' ? (
              <Package className="text-[#D32F2F]" />
            ) : (
              <Pill className="text-[#D32F2F]" />
            )}
            <span>
              {activeTab === 'ALAT'
                ? 'Inventaris Perlengkapan & Alat PMR'
                : 'Logistik Obat-obatan & Bahan Habis Pakai UKS'}
            </span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            {activeTab === 'ALAT'
              ? 'Pendataan aset tetap (tandu, tensimeter, tenda, atribut) beserta kondisi & tingkat kerusakannya.'
              : 'Pencatatan stok obat masuk & keluar UKS beserta pemantauan tanggal kadaluarsa.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Tab Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-red-950/80 border border-slate-200/80 dark:border-red-900/60 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('ALAT')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                activeTab === 'ALAT'
                  ? 'bg-[#D32F2F] text-white shadow-xs'
                  : 'text-slate-600 dark:text-red-200 hover:text-[#D32F2F]'
              }`}
            >
              <Package size={14} />
              <span>Perlengkapan ({items.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('OBAT')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                activeTab === 'OBAT'
                  ? 'bg-[#D32F2F] text-white shadow-xs'
                  : 'text-slate-600 dark:text-red-200 hover:text-[#D32F2F]'
              }`}
            >
              <Pill size={14} />
              <span>Obat-obatan ({obatList.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={activeTab === 'ALAT' ? loadAlat : loadObatData}
            title="Muat ulang data"
            className="inline-flex items-center justify-center p-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition"
          >
            <RefreshCw
              size={15}
              className={
                (activeTab === 'ALAT' ? loadingAlat : loadingObat)
                  ? 'animate-spin text-[#D32F2F]'
                  : ''
              }
            />
          </button>

          {activeTab === 'ALAT' && (
            <button
              type="button"
              onClick={handleExportAlatExcel}
              disabled={loadingAlat || filteredAlat.length === 0}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
            >
              <Download size={15} className="text-[#D32F2F]" />
              <span>Ekspor Excel</span>
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* KONTEN TAB 1: PERLENGKAPAN & ALAT TETAP                               */}
      {/* ==================================================================== */}
      {activeTab === 'ALAT' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Jenis Alat</span>
                <Boxes size={16} className="text-[#D32F2F]" />
              </div>
              <p className="text-xl font-extrabold mt-1.5">
                {alatSummary.totalJenis}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Total Unit</span>
                <Package
                  size={16}
                  className="text-slate-600 dark:text-red-200"
                />
              </div>
              <p className="text-xl font-extrabold mt-1.5">
                {alatSummary.totalUnit}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Kondisi Baik</span>
                <CheckCircle2 size={16} className="text-emerald-600" />
              </div>
              <p className="text-xl font-extrabold text-emerald-600 mt-1.5">
                {alatSummary.totalBaik}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Kondisi Rusak</span>
                <AlertCircle size={16} className="text-rose-600" />
              </div>
              <p className="text-xl font-extrabold text-rose-600 mt-1.5">
                {alatSummary.totalRusak}
              </p>
            </div>
          </div>

          {/* Form Tambah Perlengkapan (Kode Otomatis + Tingkat Kerusakan) */}
          <form
            onSubmit={handleAddAlat}
            className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <div>
                <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                  <Package size={16} className="text-[#D32F2F]" />
                  <span>Input Perlengkapan &amp; Alat PMR Baru</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-red-200/75 mt-0.5">
                  Tambahkan aset peralatan baru ke daftar inventaris beserta kondisi baik, rusak, dan tingkat kerusakannya.
                </p>
              </div>
              <span className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-red-950 font-mono font-bold text-[11px]">
                Kode Otomatis: {nextKodeAlatPreview}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="font-bold block mb-1">
                  Kode Barang (Otomatis)
                </label>
                <input
                  readOnly
                  value={nextKodeAlatPreview}
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-100 dark:bg-red-950/80 dark:border-red-900 font-mono font-bold text-slate-600 dark:text-red-200 cursor-not-allowed"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Nama Barang</label>
                <input
                  required
                  placeholder="Misal: Tandu Lipat"
                  value={formAlat.nama_barang}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, nama_barang: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Kategori Alat</label>
                <select
                  value={formAlat.kategori}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, kategori: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-medium"
                >
                  {KATEGORI_ALAT_OPTIONS.map((kat) => (
                    <option key={kat.value} value={kat.value}>
                      {kat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Lokasi Penyimpanan
                </label>
                <input
                  required
                  placeholder="Ruang UKS PMR"
                  value={formAlat.lokasi_simpan}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, lokasi_simpan: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Jumlah Baik</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={formAlat.jumlah_baik}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, jumlah_baik: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Jumlah Rusak</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={formAlat.jumlah_rusak}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, jumlah_rusak: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Tingkat Kerusakan
                </label>
                <select
                  disabled={!hasRusakInput}
                  value={hasRusakInput ? formAlat.tingkat_rusak : ''}
                  onChange={(e) =>
                    setFormAlat({
                      ...formAlat,
                      tingkat_rusak: e.target.value as TingkatRusak,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {!hasRusakInput ? (
                    <option value="">- (Tidak Ada Rusak)</option>
                  ) : (
                    TINGKAT_RUSAK_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">
                  Catatan / Keterangan Alat
                </label>
                <input
                  placeholder="Opsional (misal: Engsel patah)"
                  value={formAlat.catatan}
                  onChange={(e) =>
                    setFormAlat({ ...formAlat, catatan: e.target.value })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                <button
                  type="submit"
                  disabled={submittingAlat}
                  className="w-full sm:w-auto py-2.5 px-5 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-70"
                >
                  {submittingAlat ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Plus size={15} />
                  )}
                  <span>Tambah Alat</span>
                </button>
              </div>
            </div>
          </form>

          {/* Filter & Tabel Perlengkapan */}
          <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterKategori}
                onChange={(e) => setFilterKategori(e.target.value)}
                className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
              >
                <option value="ALL">Semua Kategori ({items.length})</option>
                {allFilterCategories.map((kat) => (
                  <option key={kat} value={kat}>
                    {kat}
                  </option>
                ))}
              </select>

              <select
                value={conditionFilter}
                onChange={(e) =>
                  setConditionFilter(e.target.value as ConditionFilter)
                }
                className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
              >
                <option value="ALL">Semua Kondisi</option>
                <option value="ALL_GOOD">100% Baik</option>
                <option value="HAS_DAMAGED">Semua Rusak</option>
                <option value="RUSAK_RINGAN">Rusak Ringan</option>
                <option value="RUSAK_SEDANG">Rusak Sedang</option>
                <option value="RUSAK_BERAT">Rusak Berat</option>
              </select>

              {(filterKategori !== 'ALL' ||
                conditionFilter !== 'ALL' ||
                searchAlat.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterKategori('ALL');
                    setConditionFilter('ALL');
                    setSearchAlat('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl font-bold text-[#D32F2F] hover:bg-red-50 dark:hover:bg-red-950/70"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchAlat}
                onChange={(e) => setSearchAlat(e.target.value)}
                placeholder="Cari kode, nama, kondisi, lokasi..."
                className="w-full pl-8 pr-8 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-red-900/60 flex items-center justify-between">
              <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                <Package size={15} className="text-[#D32F2F]" />
                <span>Daftar Perlengkapan &amp; Alat PMR</span>
              </h3>
              <span className="text-[11px] text-slate-400">
                {filteredAlat.length} jenis barang ditampilkan
              </span>
            </div>
            {loadingAlat ? (
              <div className="py-10 text-center">
                <Loader2
                  className="animate-spin mx-auto text-[#D32F2F]"
                  size={24}
                />
              </div>
            ) : filteredAlat.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-red-200/75">
                Belum ada data perlengkapan yang sesuai.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-red-950/70 font-bold text-slate-500 dark:text-red-200/80">
                    <tr>
                      <th className="px-4 py-3">Kode</th>
                      <th className="px-4 py-3">Nama Barang</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Baik</th>
                      <th className="px-4 py-3">Rusak &amp; Tingkat</th>
                      <th className="px-4 py-3">Lokasi</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                    {filteredAlat.map((item) => {
                      const hasRusak = Number(item.jumlah_rusak) > 0;
                      const labelRusak =
                        item.tingkat_rusak || 'Rusak Ringan';

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-red-950/40 transition"
                        >
                          <td className="px-4 py-3 font-mono font-bold whitespace-nowrap">
                            {item.kode_barang}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold">{item.nama_barang}</div>
                            {item.catatan && (
                              <div className="text-[11px] text-slate-400">
                                {item.catatan}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-red-50/80 dark:bg-red-950/70 text-[#B71C1C] dark:text-red-200 font-semibold text-[11px]">
                              {item.kategori}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold">
                            {item.jumlah_total}
                          </td>
                          <td className="px-4 py-3 text-emerald-600 font-bold">
                            {item.jumlah_baik}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {hasRusak ? (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-rose-600 font-extrabold">
                                  {item.jumlah_rusak}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${getDamageBadgeClass(labelRusak)}`}
                                >
                                  {labelRusak}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400 font-semibold">
                                0
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {item.lokasi_simpan}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditAlat(item)}
                                title="Edit Barang"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#D32F2F] hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAlat(item)}
                                title="Hapus Barang"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-red-200 dark:hover:bg-rose-950"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ==================================================================== */}
      {/* KONTEN TAB 2: OBAT-OBATAN & BAHAN HABIS PAKAI (MASUK & KELUAR)        */}
      {/* ==================================================================== */}
      {activeTab === 'OBAT' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Jenis Obat</span>
                <Pill size={16} className="text-[#D32F2F]" />
              </div>
              <p className="text-xl font-extrabold mt-1.5">
                {obatSummary.totalJenis}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Obat Masuk</span>
                <ArrowDownCircle size={16} className="text-emerald-600" />
              </div>
              <p className="text-xl font-extrabold text-emerald-600 mt-1.5">
                +{obatSummary.totalMasuk}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Obat Keluar</span>
                <ArrowUpCircle size={16} className="text-rose-600" />
              </div>
              <p className="text-xl font-extrabold text-rose-600 mt-1.5">
                -{obatSummary.totalKeluar}
              </p>
            </div>
            <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Stok Menipis</span>
                <AlertCircle size={16} className="text-amber-600" />
              </div>
              <p className="text-xl font-extrabold text-amber-600 mt-1.5">
                {obatSummary.stokMenipis}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
                <span>Perlu Cek Exp</span>
                <CalendarClock size={16} className="text-rose-600" />
              </div>
              <p className="text-xl font-extrabold text-rose-600 mt-1.5">
                {obatSummary.perluCekExp}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Form 1: Transaksi Obat Masuk / Keluar */}
            <form
              onSubmit={handleCatatMutasiObat}
              className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs"
            >
              <div className="border-b border-slate-100 dark:border-red-900/60 pb-2.5">
                <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                  <History size={16} className="text-[#D32F2F]" />
                  <span>Mutasi Stok Obat Masuk &amp; Keluar</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-red-200/75 mt-0.5">
                  Catat penambahan stok (pengadaan) atau pengurangan stok (pemakaian pasien UKS / obat kadaluarsa).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">
                    Nama Obat Terdaftar
                  </label>
                  <select
                    required
                    value={formMutasi.obat_id}
                    onChange={(e) =>
                      setFormMutasi({ ...formMutasi, obat_id: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-medium"
                  >
                    {obatList.length === 0 && (
                      <option value="">-- Daftarkan obat dulu --</option>
                    )}
                    {obatList.map((o) => (
                      <option key={o.id} value={o.id}>
                        [{o.kode_obat}] {o.nama_obat} (Sisa: {o.stok_saat_ini}{' '}
                        {o.satuan})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold block mb-1">
                    Jenis Transaksi Stok
                  </label>
                  <select
                    value={formMutasi.jenis}
                    onChange={(e) =>
                      setFormMutasi({
                        ...formMutasi,
                        jenis: e.target.value as 'MASUK' | 'KELUAR',
                      })
                    }
                    className={`w-full px-3 py-2.5 rounded-xl border font-extrabold ${
                      formMutasi.jenis === 'MASUK'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    <option value="KELUAR">⬆️ OBAT KELUAR (Pemakaian / Exp)</option>
                    <option value="MASUK">⬇️ OBAT MASUK (Pengadaan / Restock)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold block mb-1">Jumlah Satuan</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formMutasi.jumlah}
                    onChange={(e) =>
                      setFormMutasi({ ...formMutasi, jumlah: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>

                <div>
                  <label className="font-bold block mb-1">
                    Tanggal Transaksi
                  </label>
                  <input
                    type="date"
                    required
                    value={formMutasi.tanggal}
                    onChange={(e) =>
                      setFormMutasi({ ...formMutasi, tanggal: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">
                  Keterangan Penggunaan / Sumber Masuk
                </label>
                <div className="flex gap-2">
                  <input
                    required
                    placeholder={
                      formMutasi.jenis === 'KELUAR'
                        ? 'Misal: Penanganan siswa pingsan upacara / Buang kadaluarsa'
                        : 'Misal: Pembelian apotek pakai dana kas PMR'
                    }
                    value={formMutasi.keterangan}
                    onChange={(e) =>
                      setFormMutasi({
                        ...formMutasi,
                        keterangan: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                  <button
                    type="submit"
                    disabled={submittingMutasi || obatList.length === 0}
                    className="shrink-0 py-2.5 px-4 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {submittingMutasi ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Plus size={15} />
                    )}
                    <span>Simpan Mutasi</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Form 2: Tambah Jenis Obat Baru (Kode Otomatis) */}
            <form
              onSubmit={handleAddObatBaru}
              className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-red-900/60 pb-2.5">
                <div>
                  <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                    <Pill size={16} className="text-[#D32F2F]" />
                    <span>Input Master Obat &amp; Bahan Habis Pakai Baru</span>
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-red-200/75 mt-0.5">
                    Daftarkan jenis obat baru beserta stok awal dan ambang batas peringatan.
                  </p>
                </div>
                <span className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-red-950 font-mono font-bold text-[11px]">
                  Kode Otomatis: {nextKodeObatPreview}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">
                    Nama Obat / Bahan Habis Pakai
                  </label>
                  <input
                    required
                    placeholder="Misal: Paracetamol 500mg / Betadine 60ml"
                    value={formObatBaru.nama_obat}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        nama_obat: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>

                <div>
                  <label className="font-bold block mb-1">Satuan Kemasan</label>
                  <select
                    value={formObatBaru.satuan}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        satuan: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  >
                    {SATUAN_OBAT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold block mb-1">
                    Stok Awal Masuk
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formObatBaru.stok_awal}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        stok_awal: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>

                <div>
                  <label className="font-bold block mb-1">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formObatBaru.batas_minimum}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        batas_minimum: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>

                <div>
                  <label className="font-bold block mb-1">
                    Tanggal Kadaluarsa
                  </label>
                  <input
                    type="date"
                    value={formObatBaru.tanggal_kadaluarsa}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        tanggal_kadaluarsa: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1">
                  Lokasi Penyimpanan Obat
                </label>
                <div className="flex gap-2">
                  <input
                    required
                    placeholder="Misal: Kotak Obat UKS / Lemari P3K"
                    value={formObatBaru.lokasi_simpan}
                    onChange={(e) =>
                      setFormObatBaru({
                        ...formObatBaru,
                        lokasi_simpan: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                  />
                  <button
                    type="submit"
                    disabled={submittingObatBaru}
                    className="shrink-0 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-red-800 dark:hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {submittingObatBaru ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Plus size={15} />
                    )}
                    <span>Daftar Obat</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Filter & Tabel Stok Obat Terkini */}
          <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={obatFilter}
                onChange={(e) =>
                  setObatFilter(e.target.value as ObatStatusFilter)
                }
                className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
              >
                <option value="ALL">Semua Obat ({obatList.length})</option>
                <option value="LOW_STOCK">Stok Menipis / Habis</option>
                <option value="EXPIRING">Hampir Kadaluarsa (≤30h)</option>
                <option value="EXPIRED">Sudah Kadaluarsa</option>
              </select>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchObat}
                onChange={(e) => setSearchObat(e.target.value)}
                placeholder="Cari kode atau nama obat..."
                className="w-full pl-8 pr-8 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-red-900/60 flex items-center justify-between">
              <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                <Pill size={15} className="text-[#D32F2F]" />
                <span>Daftar Stok Obat &amp; Bahan Habis Pakai UKS</span>
              </h3>
              <span className="text-[11px] text-slate-400">
                {filteredObat.length} jenis obat ditampilkan
              </span>
            </div>
            {loadingObat ? (
              <div className="py-10 text-center">
                <Loader2
                  className="animate-spin mx-auto text-[#D32F2F]"
                  size={24}
                />
              </div>
            ) : filteredObat.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-red-200/75">
                Belum ada data obat yang terdaftar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-red-950/70 font-bold text-slate-500 dark:text-red-200/80">
                    <tr>
                      <th className="px-4 py-3">Kode</th>
                      <th className="px-4 py-3">Nama Obat</th>
                      <th className="px-4 py-3">Sisa Stok</th>
                      <th className="px-4 py-3">Batas Min</th>
                      <th className="px-4 py-3">Kadaluarsa</th>
                      <th className="px-4 py-3">Lokasi</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                    {filteredObat.map((obat) => {
                      const isLow =
                        Number(obat.stok_saat_ini) <=
                        Number(obat.batas_minimum);
                      const expMeta = getExpiryMeta(obat.tanggal_kadaluarsa);

                      return (
                        <tr
                          key={obat.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-red-950/40 transition"
                        >
                          <td className="px-4 py-3 font-mono font-bold whitespace-nowrap">
                            {obat.kode_obat}
                          </td>
                          <td className="px-4 py-3 font-bold">
                            {obat.nama_obat}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 rounded-lg font-extrabold ${
                                obat.stok_saat_ini === 0
                                  ? 'bg-rose-100 text-rose-700'
                                  : isLow
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {obat.stok_saat_ini} {obat.satuan}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {obat.batas_minimum} {obat.satuan}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {expMeta.status === 'NONE' && (
                              <span className="text-slate-400">—</span>
                            )}
                            {expMeta.status === 'EXPIRED' && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]">
                                ⛔ {expMeta.formattedDate} (Lewat{' '}
                                {Math.abs(expMeta.daysLeft || 0)}h)
                              </span>
                            )}
                            {expMeta.status === 'EXPIRING_SOON' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                                ⏳ {expMeta.formattedDate} ({expMeta.daysLeft}h
                                lagi)
                              </span>
                            )}
                            {expMeta.status === 'SAFE' && (
                              <span>{expMeta.formattedDate}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {obat.lokasi_simpan}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditObatModal(obat)}
                                title="Edit Info Obat"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#D32F2F] hover:bg-red-50"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteObat(obat)}
                                title="Hapus Obat"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Buku Riwayat Mutasi Obat Masuk & Keluar */}
          <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-red-900/60 flex items-center justify-between">
              <h3 className="text-xs font-extrabold flex items-center gap-1.5">
                <History size={15} className="text-[#D32F2F]" />
                <span>Buku Riwayat Mutasi Obat Masuk &amp; Keluar</span>
              </h3>
              <span className="text-[11px] text-slate-400">
                {mutasiList.length} transaksi tercatat
              </span>
            </div>
            {mutasiList.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Belum ada riwayat obat masuk maupun keluar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-red-950/70 font-bold text-slate-500 dark:text-red-200/80">
                    <tr>
                      <th className="px-4 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Jenis</th>
                      <th className="px-4 py-2.5">Obat</th>
                      <th className="px-4 py-2.5">Jumlah</th>
                      <th className="px-4 py-2.5">Keterangan</th>
                      <th className="px-4 py-2.5">Dicatat Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                    {mutasiList.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {String(m.tanggal).slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {m.jenis === 'MASUK' ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                              ⬇️ MASUK
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]">
                              ⬆️ KELUAR
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-bold">
                          {m.kode_obat ? `[${m.kode_obat}] ` : ''}
                          {m.nama_obat || `Obat #${m.obat_id}`}
                        </td>
                        <td
                          className={`px-4 py-2.5 font-extrabold whitespace-nowrap ${
                            m.jenis === 'MASUK'
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {m.jenis === 'MASUK' ? '+' : '-'}
                          {m.jumlah} {m.satuan || ''}
                        </td>
                        <td className="px-4 py-2.5">{m.keterangan}</td>
                        <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                          {m.dicatat_oleh || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal Edit Perlengkapan */}
      {editingAlat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUpdateAlat}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#230709] border border-slate-200 dark:border-red-900/70 p-5 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <h2 className="text-base font-extrabold">
                Edit Alat: {editingAlat.kode_barang}
              </h2>
              <button
                type="button"
                onClick={() => setEditingAlat(null)}
                className="p-1 text-slate-400"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="font-bold block mb-1">Nama Barang</label>
              <input
                required
                value={editAlatForm.nama_barang}
                onChange={(e) =>
                  setEditAlatForm({
                    ...editAlatForm,
                    nama_barang: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Kategori</label>
              <select
                value={editAlatForm.kategori}
                onChange={(e) =>
                  setEditAlatForm({ ...editAlatForm, kategori: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              >
                {KATEGORI_ALAT_OPTIONS.map((kat) => (
                  <option key={kat.value} value={kat.value}>
                    {kat.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Jumlah Baik</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editAlatForm.jumlah_baik}
                  onChange={(e) =>
                    setEditAlatForm({
                      ...editAlatForm,
                      jumlah_baik: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Jumlah Rusak</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editAlatForm.jumlah_rusak}
                  onChange={(e) =>
                    setEditAlatForm({
                      ...editAlatForm,
                      jumlah_rusak: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">Tingkat Kerusakan</label>
              <select
                disabled={!hasEditRusakInput}
                value={hasEditRusakInput ? editAlatForm.tingkat_rusak : ''}
                onChange={(e) =>
                  setEditAlatForm({
                    ...editAlatForm,
                    tingkat_rusak: e.target.value as TingkatRusak,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {!hasEditRusakInput ? (
                  <option value="">- (Tidak Ada Rusak)</option>
                ) : (
                  TINGKAT_RUSAK_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Lokasi Simpan</label>
              <input
                required
                value={editAlatForm.lokasi_simpan}
                onChange={(e) =>
                  setEditAlatForm({
                    ...editAlatForm,
                    lokasi_simpan: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Catatan</label>
              <input
                value={editAlatForm.catatan}
                onChange={(e) =>
                  setEditAlatForm({ ...editAlatForm, catatan: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAlat(null)}
                className="px-4 py-2 rounded-xl border font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updatingAlat}
                className="px-4 py-2 rounded-xl bg-[#D32F2F] text-white font-bold inline-flex items-center gap-1.5"
              >
                {updatingAlat && <Loader2 size={14} className="animate-spin" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Master Obat */}
      {editingObat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUpdateObat}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#230709] border border-slate-200 dark:border-red-900/70 p-5 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <h2 className="text-base font-extrabold">
                Edit Obat: {editingObat.kode_obat}
              </h2>
              <button
                type="button"
                onClick={() => setEditingObat(null)}
                className="p-1 text-slate-400"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="font-bold block mb-1">Nama Obat</label>
              <input
                required
                value={editObatForm.nama_obat}
                onChange={(e) =>
                  setEditObatForm({
                    ...editObatForm,
                    nama_obat: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Satuan</label>
                <select
                  value={editObatForm.satuan}
                  onChange={(e) =>
                    setEditObatForm({ ...editObatForm, satuan: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  {SATUAN_OBAT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Batas Minimum</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editObatForm.batas_minimum}
                  onChange={(e) =>
                    setEditObatForm({
                      ...editObatForm,
                      batas_minimum: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Tgl Kadaluarsa</label>
                <input
                  type="date"
                  value={editObatForm.tanggal_kadaluarsa}
                  onChange={(e) =>
                    setEditObatForm({
                      ...editObatForm,
                      tanggal_kadaluarsa: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Lokasi Simpan</label>
                <input
                  required
                  value={editObatForm.lokasi_simpan}
                  onChange={(e) =>
                    setEditObatForm({
                      ...editObatForm,
                      lokasi_simpan: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingObat(null)}
                className="px-4 py-2 rounded-xl border font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updatingObat}
                className="px-4 py-2 rounded-xl bg-[#D32F2F] text-white font-bold inline-flex items-center gap-1.5"
              >
                {updatingObat && <Loader2 size={14} className="animate-spin" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}