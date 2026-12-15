'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mail,
  Plus,
  Loader2,
  Download,
  Pencil,
  Trash2,
  Search,
  Send,
  Inbox,
  Clock,
  Sparkles,
  X,
  Upload,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  RefreshCw,
  Wand2,
  FileDown,
  Copy,
  FileText,
  FolderOpen,
  FileWarning,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportToExcel } from '@/lib/exportExcel';
import { OfficialDocActions } from '@/components/pengurus/OfficialDocModals';

interface SuratItem {
  id: number;
  jenis_surat: 'MASUK' | 'KELUAR';
  nomor_surat: string;
  lampiran?: string | null;
  tanggal_surat: string;
  kategori_surat: string;
  pengirim_tujuan: string;
  perihal: string;
  ringkasan_isi: string | null;
  status_disposisi: string;
  file_url?: string | null;
  file_name?: string | null;
  pencatat?: { nama: string; jabatan?: string | null } | null;
}

interface ExtractedHeaderFields {
  nomor?: string;
  lampiran?: string;
  perihal?: string;
  rawText: string;
}

interface SuratTemplateSpec {
  id: string;
  group:
    | 'Sanksi & Pembinaan'
    | 'Dispensasi & Perizinan'
    | 'Undangan & Pemberitahuan'
    | 'Tugas & Logistik';
  title: string;
  description: string;
  kategori_surat: string;
  lampiranDefault: string;
  perihalDefault: string;
  tujuanDefault: string;
}

interface UploadedMasterTemplate {
  template_id: string;
  file_name: string;
  file_url?: string | null;
  file_size?: number;
  uploaded_at?: string;
}

interface DownloadedNotice {
  templateTitle: string;
  nomorSurat: string;
  lampiran: string;
  kategori: string;
  perihal: string;
  tujuanDefault: string;
}

const KATEGORI_SURAT_LIST = [
  'Surat Peringatan (SP)',
  'Dispensasi Kegiatan',
  'Undangan',
  'Permohonan Alat / Bantuan',
  'Surat Tugas',
  'Pemberitahuan',
  'Laporan / LPJ',
  'Lainnya',
];

const STATUS_SURAT_LIST = [
  { value: 'ARSIP', label: 'Tersimpan / Arsip' },
  { value: 'MENUNGGU_TTD', label: 'Menunggu TTD Pembina/Kepsek' },
  { value: 'TERKIRIM', label: 'Sudah Terkirim' },
  { value: 'TINDAK_LANJUT', label: 'Perlu Tindak Lanjut' },
];

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

const SURAT_TEMPLATE_SPECS: SuratTemplateSpec[] = [
  {
    id: 'sp-1',
    group: 'Sanksi & Pembinaan',
    title: 'Surat Peringatan I (SP I)',
    description:
      'Teguran tertulis pertama atas ketidakhadiran latihan tanpa keterangan.',
    kategori_surat: 'Surat Peringatan (SP)',
    lampiranDefault: '-',
    perihalDefault: 'Surat Peringatan I (SP I) Ketidakhadiran Latihan Rutin',
    tujuanDefault: 'Sdr/i [Nama Anggota] (Kelas [Kelas])',
  },
  {
    id: 'sp-2',
    group: 'Sanksi & Pembinaan',
    title: 'Surat Peringatan II (SP II)',
    description: 'Teguran lanjutan & kewajiban menghadap Pembina PMR.',
    kategori_surat: 'Surat Peringatan (SP)',
    lampiranDefault: '-',
    perihalDefault: 'Surat Peringatan II (SP II) & Panggilan Pembinaan',
    tujuanDefault: 'Sdr/i [Nama Anggota] (Kelas [Kelas])',
  },
  {
    id: 'sp-3',
    group: 'Sanksi & Pembinaan',
    title: 'Surat Peringatan III / Panggilan Orang Tua',
    description:
      'Peringatan terakhir sebelum pencabutan status keanggotaan aktif.',
    kategori_surat: 'Surat Peringatan (SP)',
    lampiranDefault: '-',
    perihalDefault:
      'Surat Peringatan III (SP III) & Pemberitahuan Orang Tua/Wali',
    tujuanDefault: 'Bapak/Ibu Orang Tua/Wali dari [Nama Anggota]',
  },
  {
    id: 'dispen-kegiatan',
    group: 'Dispensasi & Perizinan',
    title: 'Surat Permohonan Dispensasi Siswa',
    description:
      'Izin meninggalkan KBM untuk tugas posko kesehatan, lomba, atau kegiatan PMI.',
    kategori_surat: 'Dispensasi Kegiatan',
    lampiranDefault: '1 lembar',
    perihalDefault: 'Permohonan Dispensasi Mengikuti Kegiatan PMR Wira',
    tujuanDefault:
      'Yth. Bapak/Ibu Wakil Kepala Sekolah Bidang Kesiswaan / Guru Mapel',
  },
  {
    id: 'undangan-rapat',
    group: 'Undangan & Pemberitahuan',
    title: 'Surat Undangan Rapat / Kegiatan',
    description:
      'Undangan resmi untuk Pembina, Pengurus, Alumni, atau Unit PMR tamu.',
    kategori_surat: 'Undangan',
    lampiranDefault: '-',
    perihalDefault:
      'Undangan Rapat Koordinasi & Evaluasi Program Kerja PMR Wira',
    tujuanDefault: 'Yth. [Pembina / Pengurus / Tamu Undangan]',
  },
  {
    id: 'pemberitahuan-ortu',
    group: 'Undangan & Pemberitahuan',
    title: 'Surat Pemberitahuan & Izin Orang Tua',
    description:
      'Pemberitahuan kegiatan pelantikan, diklatsar, atau bakti sosial beserta lembar izin wali.',
    kategori_surat: 'Pemberitahuan',
    lampiranDefault: '1 lembar',
    perihalDefault: 'Pemberitahuan Kegiatan & Permohonan Izin Orang Tua/Wali',
    tujuanDefault: 'Yth. Bapak/Ibu Orang Tua/Wali Anggota PMR Wira',
  },
  {
    id: 'surat-tugas',
    group: 'Tugas & Logistik',
    title: 'Surat Tugas Tim Kesehatan / Delegasi',
    description:
      'Penugasan anggota PMR untuk piket upacara, event sekolah, atau delegasi lomba.',
    kategori_surat: 'Surat Tugas',
    lampiranDefault: '-',
    perihalDefault: 'Surat Tugas Tim Pertolongan Pertama (PP) PMR Wira',
    tujuanDefault: 'Anggota Tim Kesehatan PMR Wira SMKN 1 Pringgabaya',
  },
  {
    id: 'permohonan-alat',
    group: 'Tugas & Logistik',
    title: 'Surat Permohonan Alat / Obat P3K',
    description:
      'Permohonan peminjaman perlengkapan atau pengadaan stok obat ruang UKS.',
    kategori_surat: 'Permohonan Alat / Bantuan',
    lampiranDefault: '1 lembar',
    perihalDefault:
      'Permohonan Peminjaman Perlengkapan / Pengadaan Obat P3K UKS',
    tujuanDefault: 'Yth. Wakil Kepala Sekolah Bidang Sarana & Prasarana',
  },
];

const TEMPLATE_GROUPS = [
  'Semua',
  'Sanksi & Pembinaan',
  'Dispensasi & Perizinan',
  'Undangan & Pemberitahuan',
  'Tugas & Logistik',
] as const;

const MAX_SURAT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

// MIME type eksplisit agar HP Android membuka System Document Picker (bukan langsung terlempar ke Galeri)
const SAFE_MOBILE_SURAT_ACCEPT =
  'application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/jpeg,image/png,image/webp';

function getTodayWitaDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatTanggalSurat(dateStr?: string | null): string {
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

function getSafeFileUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function normalizeCompareText(val?: string | null): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseHeaderFromText(rawText: string): ExtractedHeaderFields {
  const clean = String(rawText || '').replace(/\r\n/g, '\n');
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let nomor: string | undefined;
  let lampiran: string | undefined;
  let perihal: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!nomor) {
      const nomorMatch = line.match(/^nomor\s*[:\-]\s*(.*)$/i);
      if (nomorMatch) {
        nomor = (nomorMatch[1] || lines[i + 1] || '').trim();
      }
    }

    if (!lampiran) {
      const lampiranMatch = line.match(/^lampiran\s*[:\-]\s*(.*)$/i);
      if (lampiranMatch) {
        lampiran = (lampiranMatch[1] || lines[i + 1] || '').trim();
      }
    }

    if (!perihal) {
      const perihalMatch = line.match(/^(?:perihal|hal)\s*[:\-]\s*(.*)$/i);
      if (perihalMatch) {
        perihal = (perihalMatch[1] || lines[i + 1] || '').trim();
      }
    }
  }

  return { nomor, lampiran, perihal, rawText: clean };
}

function stripMarkupToLines(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(tr|p|div|li|h[1-6]|br|w:p|w:tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

// Perkecil gambar beresolusi tinggi dari kamera HP agar browser/WebView tidak crash OOM saat OCR & upload
async function downscaleImageForMobile(
  file: File,
  maxDim = 1400,
  quality = 0.8
): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width <= maxDim && height <= maxDim && file.size <= 900 * 1024) {
        resolve(file);
        return;
      }

      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

// Ekstrak word/document.xml dari file .docx (ZIP) menggunakan DecompressionStream bawaan browser
async function extractDocxXmlText(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = 0;

  while (offset + 30 < bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) break; // Local file header signature

    const compressionMethod = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLen = view.getUint16(offset + 26, true);
    const extraFieldLen = view.getUint16(offset + 28, true);

    const nameStart = offset + 30;
    const nameEnd = nameStart + fileNameLen;
    const entryName = new TextDecoder('utf-8').decode(
      bytes.slice(nameStart, nameEnd)
    );
    const dataStart = nameEnd + extraFieldLen;
    const dataEnd = dataStart + compressedSize;

    if (entryName === 'word/document.xml' && dataEnd <= bytes.length) {
      const compressedSlice = bytes.slice(dataStart, dataEnd);
      if (compressionMethod === 0) {
        return new TextDecoder('utf-8').decode(compressedSlice);
      }
      if (
        compressionMethod === 8 &&
        typeof DecompressionStream !== 'undefined'
      ) {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressedSlice);
        writer.close();
        const decompressedBuf = await new Response(ds.readable).arrayBuffer();
        return new TextDecoder('utf-8').decode(decompressedBuf);
      }
    }

    if (compressedSize === 0) break;
    offset = dataEnd;
  }

  return '';
}

async function scanDocumentHeader(file: File): Promise<ExtractedHeaderFields> {
  const lowerName = file.name.toLowerCase();
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp)$/.test(lowerName);

  if (isImage) {
    // Perkecil dimensi gambar dulu agar hemat memori HP & tidak crash
    const lightImage = await downscaleImageForMobile(file, 1280, 0.8);
    const tesseractModule: any = await import('tesseract.js');
    const createWorker =
      tesseractModule.createWorker || tesseractModule.default?.createWorker;
    const worker = await createWorker('ind');
    try {
      const { data } = await worker.recognize(lightImage);
      return parseHeaderFromText(data?.text || '');
    } finally {
      await worker.terminate();
    }
  }

  if (lowerName.endsWith('.docx')) {
    try {
      const buffer = await file.arrayBuffer();
      const xmlText = await extractDocxXmlText(buffer);
      if (xmlText) {
        return parseHeaderFromText(stripMarkupToLines(xmlText));
      }
    } catch {
      // Lanjut fallback pembacaan teks standar
    }
  }

  if (
    lowerName.endsWith('.pdf') ||
    file.type === 'application/pdf' ||
    lowerName.endsWith('.doc')
  ) {
    // Ekstrak teks ASCII/UTF-8 yang terbaca pada header PDF/DOC
    const buffer = await file.arrayBuffer();
    const decoded = new TextDecoder('latin1').decode(buffer);
    const parensMatches = decoded.match(/\(([^()]{2,120})\)/g);
    const joined = parensMatches
      ? parensMatches.map((m) => m.slice(1, -1)).join('\n')
      : decoded;
    return parseHeaderFromText(stripMarkupToLines(joined));
  }

  const textContent = await file.text();
  return parseHeaderFromText(stripMarkupToLines(textContent));
}

export default function PengurusSuratPage() {
  const [items, setItems] = useState<SuratItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scanningFile, setScanningFile] = useState(false);

  // Filter & Search
  const [filterJenis, setFilterJenis] = useState<'ALL' | 'KELUAR' | 'MASUK'>(
    'ALL'
  );
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Master Template Surat (Upload Dulu Baru Bisa Download)
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedTemplateGroup, setSelectedTemplateGroup] =
    useState<(typeof TEMPLATE_GROUPS)[number]>('Semua');
  const [masterTemplates, setMasterTemplates] = useState<
    Record<string, UploadedMasterTemplate>
  >({});
  const [uploadingTemplateId, setUploadingTemplateId] = useState<string | null>(
    null
  );
  const [missingTemplateWarning, setMissingTemplateWarning] = useState<
    string | null
  >(null);
  const [downloadedNotice, setDownloadedNotice] =
    useState<DownloadedNotice | null>(null);
  const templateFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Form Catat Surat
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState({
    jenis_surat: 'KELUAR' as 'MASUK' | 'KELUAR',
    nomor_surat: '',
    lampiran: '-',
    tanggal_surat: getTodayWitaDate(),
    kategori_surat: 'Surat Peringatan (SP)',
    pengirim_tujuan: '',
    perihal: '',
    ringkasan_isi: '',
    status_disposisi: 'ARSIP',
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [scannedHeader, setScannedHeader] =
    useState<ExtractedHeaderFields | null>(null);
  const [bypassHeaderCheck, setBypassHeaderCheck] = useState(false);

  // Modal Edit
  const [editingItem, setEditingItem] = useState<SuratItem | null>(null);
  const [updating, setUpdating] = useState(false);

  const loadMasterTemplates = async () => {
    try {
      const res = await apiFetch<{ data: UploadedMasterTemplate[] }>(
        '/api/pengurus/surat/templates'
      );
      const map: Record<string, UploadedMasterTemplate> = {};
      for (const tpl of res.data || []) {
        if (tpl.template_id) map[tpl.template_id] = tpl;
      }
      setMasterTemplates(map);
    } catch {
      if (typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('pmr_surat_master_templates');
          if (cached) {
            setMasterTemplates(JSON.parse(cached));
          }
        } catch {
          // Abaikan error parse
        }
      }
    }
  };

  const loadData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await apiFetch<{ data: SuratItem[] }>('/api/pengurus/surat');
      setItems(res.data || []);
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat arsip surat.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    loadMasterTemplates();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (templateModalOpen) {
          setTemplateModalOpen(false);
          setMissingTemplateWarning(null);
        } else if (editingItem && !updating) {
          setEditingItem(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [templateModalOpen, editingItem, updating]);

  const computeNextNomorSurat = (dateStr?: string) => {
    const baseDate = dateStr || form.tanggal_surat || getTodayWitaDate();
    const parsed = new Date(`${baseDate.slice(0, 10)}T00:00:00+08:00`);
    const year = Number.isNaN(parsed.getTime())
      ? new Date().getFullYear()
      : parsed.getFullYear();
    const monthIndex = Number.isNaN(parsed.getTime())
      ? new Date().getMonth()
      : parsed.getMonth();
    const romanMonth = ROMAN_MONTHS[monthIndex];

    const keluarYearItems = items.filter(
      (i) =>
        i.jenis_surat === 'KELUAR' &&
        (i.tanggal_surat || '').startsWith(String(year))
    );

    const maxSeq = keluarYearItems.reduce((max, item) => {
      const match = String(item.nomor_surat || '').match(/^(\d{1,4})\//);
      const num = match ? parseInt(match[1], 10) : 0;
      return num > max ? num : max;
    }, 0);

    const nextNumber =
      keluarYearItems.length === 0
        ? 53
        : Math.max(keluarYearItems.length, maxSeq) + 1;
    const seq = String(nextNumber).padStart(3, '0');
    return `${seq}/A/-/PMR/SMKN.1/Pr.By/${romanMonth}/${year}`;
  };

  const nextNomorPreview = useMemo(
    () => computeNextNomorSurat(form.tanggal_surat),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, form.tanggal_surat]
  );

  const filteredTemplates = useMemo(() => {
    if (selectedTemplateGroup === 'Semua') return SURAT_TEMPLATE_SPECS;
    return SURAT_TEMPLATE_SPECS.filter(
      (t) => t.group === selectedTemplateGroup
    );
  }, [selectedTemplateGroup]);

  const uploadedTemplateCount = useMemo(
    () =>
      SURAT_TEMPLATE_SPECS.filter((t) => Boolean(masterTemplates[t.id]))
        .length,
    [masterTemplates]
  );

  const handleUploadMasterTemplate = async (
    spec: SuratTemplateSpec,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    if (rawFile.size > MAX_SURAT_FILE_BYTES) {
      toast.error('Ukuran file template maksimal 10 MB.');
      e.target.value = '';
      return;
    }

    setUploadingTemplateId(spec.id);
    setMissingTemplateWarning(null);

    try {
      const file = await downscaleImageForMobile(rawFile);
      const formData = new FormData();
      formData.append('template_id', spec.id);
      formData.append('title', spec.title);
      formData.append('kategori_surat', spec.kategori_surat);
      formData.append('file', file);

      let savedRecord: UploadedMasterTemplate = {
        template_id: spec.id,
        file_name: file.name,
        file_size: file.size,
        uploaded_at: new Date().toISOString(),
      };

      try {
        const res = await apiFetch<{ data?: UploadedMasterTemplate }>(
          '/api/pengurus/surat/templates',
          {
            method: 'POST',
            body: formData,
          }
        );
        if (res?.data) {
          savedRecord = { ...savedRecord, ...res.data };
        }
      } catch {
        savedRecord.file_url = URL.createObjectURL(file);
      }

      setMasterTemplates((prev) => {
        const next = { ...prev, [spec.id]: savedRecord };
        if (
          typeof window !== 'undefined' &&
          !savedRecord.file_url?.startsWith('blob:')
        ) {
          try {
            localStorage.setItem(
              'pmr_surat_master_templates',
              JSON.stringify(next)
            );
          } catch {
            // Abaikan error storage
          }
        }
        return next;
      });

      toast.success(
        `Master template "${spec.title}" berhasil diunggah dan siap diunduh.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengunggah master template surat.');
    } finally {
      setUploadingTemplateId(null);
      e.target.value = '';
    }
  };

  const handleDeleteMasterTemplate = async (spec: SuratTemplateSpec) => {
    if (
      !window.confirm(`Hapus file master template untuk "${spec.title}"?`)
    ) {
      return;
    }

    try {
      await apiFetch(`/api/pengurus/surat/templates/${spec.id}`, {
        method: 'DELETE',
      }).catch(() => null);

      setMasterTemplates((prev) => {
        const next = { ...prev };
        delete next[spec.id];
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(
              'pmr_surat_master_templates',
              JSON.stringify(next)
            );
          } catch {
            // Abaikan
          }
        }
        return next;
      });

      toast.success(`Master template "${spec.title}" dihapus.`);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menghapus template.');
    }
  };

  const handleDownloadMasterTemplate = (spec: SuratTemplateSpec) => {
    const uploaded = masterTemplates[spec.id];

    if (!uploaded) {
      const msg = `Template "${spec.title}" belum diupload! Silakan upload file master suratnya terlebih dahulu sebelum mengunduh.`;
      setMissingTemplateWarning(msg);
      toast.error(msg, { duration: 6000 });
      return;
    }

    setMissingTemplateWarning(null);
    const nomorRekomendasi = computeNextNomorSurat(getTodayWitaDate());

    if (uploaded.file_url) {
      const link = document.createElement('a');
      link.href = uploaded.file_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = uploaded.file_name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      toast.error(
        'URL file master belum tersedia. Silakan unggah ulang file template.'
      );
      return;
    }

    setDownloadedNotice({
      templateTitle: spec.title,
      nomorSurat: nomorRekomendasi,
      lampiran: spec.lampiranDefault,
      kategori: spec.kategori_surat,
      perihal: spec.perihalDefault,
      tujuanDefault: spec.tujuanDefault,
    });

    setTemplateModalOpen(false);

    toast.success(
      `Surat "${spec.title}" berhasil diunduh! Gunakan Nomor Surat: ${nomorRekomendasi}`,
      { duration: 9000 }
    );
  };

  const handleApplyDownloadedToForm = () => {
    if (!downloadedNotice) return;
    setForm((prev) => ({
      ...prev,
      jenis_surat: 'KELUAR',
      nomor_surat: downloadedNotice.nomorSurat,
      lampiran: downloadedNotice.lampiran,
      kategori_surat: downloadedNotice.kategori,
      perihal: downloadedNotice.perihal,
      pengirim_tujuan: prev.pengirim_tujuan || downloadedNotice.tujuanDefault,
    }));
    toast.success(
      `Form arsip diisi otomatis dengan Nomor Surat ${downloadedNotice.nomorSurat}.`
    );
  };

  const summary = useMemo(() => {
    const keluar = items.filter((i) => i.jenis_surat === 'KELUAR').length;
    const masuk = items.filter((i) => i.jenis_surat === 'MASUK').length;
    const pending = items.filter((i) =>
      ['MENUNGGU_TTD', 'TINDAK_LANJUT'].includes(i.status_disposisi)
    ).length;
    return { total: items.length, keluar, masuk, pending };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchJenis =
        filterJenis === 'ALL' || item.jenis_surat === filterJenis;
      const matchStatus =
        filterStatus === 'ALL' || item.status_disposisi === filterStatus;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        item.nomor_surat.toLowerCase().includes(q) ||
        item.perihal.toLowerCase().includes(q) ||
        item.pengirim_tujuan.toLowerCase().includes(q) ||
        item.kategori_surat.toLowerCase().includes(q) ||
        (item.ringkasan_isi || '').toLowerCase().includes(q);
      return matchJenis && matchStatus && matchQuery;
    });
  }, [items, filterJenis, filterStatus, searchQuery]);

  // Validasi kecocokan 3 hal penting bagian atas: Nomor, Lampiran, Perihal
  const headerValidation = useMemo(() => {
    if (!selectedFile) {
      return {
        isValid: false,
        canAutoFill: false,
        mismatches: ['File surat wajib diunggah terlebih dahulu.'],
        detected: null,
      };
    }
    if (scanningFile) {
      return {
        isValid: false,
        canAutoFill: false,
        mismatches: [
          'Sedang memindai Nomor, Lampiran, dan Perihal pada file...',
        ],
        detected: null,
      };
    }
    if (bypassHeaderCheck) {
      return {
        isValid: true,
        canAutoFill: false,
        mismatches: [],
        detected: scannedHeader,
      };
    }
    if (!scannedHeader) {
      return {
        isValid: false,
        canAutoFill: false,
        mismatches: ['Hasil pindai file belum tersedia.'],
        detected: null,
      };
    }

    const mismatches: string[] = [];

    const inputNomor = normalizeCompareText(form.nomor_surat);
    const docNomor = normalizeCompareText(scannedHeader.nomor);
    if (!docNomor) {
      mismatches.push('Bagian "Nomor" tidak terdeteksi di dalam file.');
    } else if (inputNomor !== docNomor) {
      mismatches.push(
        `Nomor berbeda — Form: "${form.nomor_surat || '-'}" vs File: "${scannedHeader.nomor}"`
      );
    }

    const inputLampiran = normalizeCompareText(form.lampiran);
    const docLampiran = normalizeCompareText(scannedHeader.lampiran);
    if (!docLampiran) {
      mismatches.push('Bagian "Lampiran" tidak terdeteksi di dalam file.');
    } else if (inputLampiran !== docLampiran) {
      mismatches.push(
        `Lampiran berbeda — Form: "${form.lampiran || '-'}" vs File: "${scannedHeader.lampiran}"`
      );
    }

    const inputPerihal = normalizeCompareText(form.perihal);
    const docPerihal = normalizeCompareText(scannedHeader.perihal);
    if (!docPerihal) {
      mismatches.push('Bagian "Perihal" tidak terdeteksi di dalam file.');
    } else if (inputPerihal !== docPerihal) {
      mismatches.push(
        `Perihal berbeda — Form: "${form.perihal || '-'}" vs File: "${scannedHeader.perihal}"`
      );
    }

    const canAutoFill = Boolean(
      scannedHeader.nomor || scannedHeader.lampiran || scannedHeader.perihal
    );

    return {
      isValid: mismatches.length === 0,
      canAutoFill,
      mismatches,
      detected: scannedHeader,
    };
  }, [
    selectedFile,
    scanningFile,
    bypassHeaderCheck,
    scannedHeader,
    form.nomor_surat,
    form.lampiran,
    form.perihal,
  ]);

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setScannedHeader(null);
    setBypassHeaderCheck(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleApplyScannedFields = () => {
    if (!scannedHeader) return;
    setForm((prev) => ({
      ...prev,
      ...(scannedHeader.nomor ? { nomor_surat: scannedHeader.nomor } : {}),
      ...(scannedHeader.lampiran ? { lampiran: scannedHeader.lampiran } : {}),
      ...(scannedHeader.perihal ? { perihal: scannedHeader.perihal } : {}),
    }));
    toast.success('Field form disinkronkan dengan hasil pindai dokumen.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0] || null;
    setSelectedFile(null);
    setScannedHeader(null);
    setBypassHeaderCheck(false);

    if (!rawFile) return;

    if (rawFile.size > MAX_SURAT_FILE_BYTES) {
      toast.error('Ukuran file surat maksimal 10 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Kompres foto besar dari HP terlebih dahulu agar upload & pindai ringan
    const readyFile = await downscaleImageForMobile(rawFile);
    setSelectedFile(readyFile);
    setScanningFile(true);

    try {
      const extracted = await scanDocumentHeader(readyFile);
      setScannedHeader(extracted);
      toast.success(
        'Pemindaian bagian atas surat (Nomor, Lampiran, Perihal) selesai.'
      );
    } catch (err: any) {
      toast.error(
        err?.message ||
          'Pemindaian otomatis dilewati. Anda tetap dapat melanjutkan verifikasi manual.'
      );
      setScannedHeader({
        nomor: undefined,
        lampiran: undefined,
        perihal: undefined,
        rawText: '',
      });
    } finally {
      setScanningFile(false);
    }
  };

  const generateNextNomorSurat = () => {
    const generated = computeNextNomorSurat(form.tanggal_surat);
    setForm((prev) => ({ ...prev, nomor_surat: generated }));
    toast.info(`Nomor surat berikutnya disiapkan: ${generated}`);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedFile) {
      toast.error('File surat wajib diunggah sebelum menyimpan arsip.');
      return;
    }

    if (!headerValidation.isValid) {
      toast.error(
        'Data Nomor, Lampiran, atau Perihal tidak sesuai dengan isi file surat.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payloadData = new FormData();
      payloadData.append('jenis_surat', form.jenis_surat);
      payloadData.append('nomor_surat', form.nomor_surat.trim());
      payloadData.append('lampiran', form.lampiran.trim());
      payloadData.append('tanggal_surat', form.tanggal_surat);
      payloadData.append('kategori_surat', form.kategori_surat);
      payloadData.append('pengirim_tujuan', form.pengirim_tujuan.trim());
      payloadData.append('perihal', form.perihal.trim());
      payloadData.append('ringkasan_isi', form.ringkasan_isi.trim());
      payloadData.append('status_disposisi', form.status_disposisi);
      payloadData.append('file', selectedFile);

      await apiFetch('/api/pengurus/surat', {
        method: 'POST',
        body: payloadData,
      });

      toast.success(`Arsip ${form.jenis_surat} & file berhasil diunggah.`);
      setForm({
        jenis_surat: 'KELUAR',
        nomor_surat: '',
        lampiran: '-',
        tanggal_surat: getTodayWitaDate(),
        kategori_surat: 'Surat Peringatan (SP)',
        pengirim_tujuan: '',
        perihal: '',
        ringkasan_isi: '',
        status_disposisi: 'ARSIP',
      });
      setDownloadedNotice(null);
      clearSelectedFile();
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal menyimpan arsip surat.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (item: SuratItem) => {
    setEditingItem({
      ...item,
      tanggal_surat: String(item.tanggal_surat || '').slice(0, 10),
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setUpdating(true);
    try {
      await apiFetch(`/api/pengurus/surat/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...editingItem,
          nomor_surat: editingItem.nomor_surat.trim(),
          lampiran: editingItem.lampiran?.trim() || '-',
          pengirim_tujuan: editingItem.pengirim_tujuan.trim(),
          perihal: editingItem.perihal.trim(),
          ringkasan_isi: editingItem.ringkasan_isi?.trim() || null,
        }),
      });
      toast.success('Arsip surat diperbarui.');
      setEditingItem(null);
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal memperbarui arsip surat.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (item: SuratItem) => {
    if (!window.confirm(`Hapus arsip surat [${item.nomor_surat}]?`)) return;
    try {
      await apiFetch(`/api/pengurus/surat/${item.id}`, { method: 'DELETE' });
      toast.success('Arsip surat dihapus.');
      loadData();
    } catch (e: any) {
      toast.error(e.message || 'Gagal menghapus arsip surat.');
    }
  };

  const handleExport = () => {
    if (filteredItems.length === 0) {
      toast.error('Tidak ada data surat untuk diekspor.');
      return;
    }

    exportToExcel('Buku_Agenda_Surat_PMR_Wira', 'Agenda Surat', filteredItems, [
      { header: 'Jenis', key: 'jenis_surat', width: 12 },
      { header: 'Nomor Surat', key: 'nomor_surat', width: 32 },
      { header: 'Lampiran', key: (r) => r.lampiran || '-', width: 18 },
      {
        header: 'Tanggal Surat',
        key: (r) => formatTanggalSurat(r.tanggal_surat),
        width: 16,
      },
      { header: 'Kategori', key: 'kategori_surat', width: 22 },
      { header: 'Pengirim / Tujuan', key: 'pengirim_tujuan', width: 28 },
      { header: 'Perihal', key: 'perihal', width: 35 },
      { header: 'Status', key: 'status_disposisi', width: 18 },
      { header: 'Catatan', key: (r) => r.ringkasan_isi || '-', width: 35 },
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <Mail className="text-[#D32F2F]" /> Arsip Surat Menyurat PMR
          </h1>
          <p className="text-xs text-slate-500 dark:text-red-200/75">
            Sekretaris PMR Wira — Master template surat (SP, Dispensasi,
            Undangan, Tugas), buku agenda, dan verifikasi Nomor, Lampiran &amp;
            Perihal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => {
              setMissingTemplateWarning(null);
              setTemplateModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white text-xs font-bold shadow-sm transition"
          >
            <FileDown size={14} />
            <span>
              Template Surat ({uploadedTemplateCount}/
              {SURAT_TEMPLATE_SPECS.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              loadData(true);
              loadMasterTemplates();
            }}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>

          <OfficialDocActions apiFetch={apiFetch} />

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-red-900/60 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950/70 text-xs font-bold shadow-sm transition"
          >
            <Download size={14} className="text-[#D32F2F]" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Pemberitahuan Nomor Surat Setelah Download Template */}
      {downloadedNotice && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-900 dark:text-amber-200">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>
                Template &ldquo;{downloadedNotice.templateTitle}&rdquo; berhasil
                diunduh!
              </span>
            </div>
            <p className="text-amber-800 dark:text-amber-100/90 leading-relaxed">
              Cantumkan Nomor Surat resmi berikut di bagian atas dokumen sebelum
              diunggah kembali ke arsip:{' '}
              <span className="inline-block px-2 py-0.5 rounded bg-white dark:bg-red-950 border border-amber-300 dark:border-amber-700 font-mono font-extrabold text-[#D32F2F] dark:text-red-200">
                {downloadedNotice.nomorSurat}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(downloadedNotice.nomorSurat);
                toast.success(
                  `Nomor surat ${downloadedNotice.nomorSurat} disalin.`
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#330C0F] border border-amber-300 dark:border-amber-800 font-bold text-amber-900 dark:text-amber-100 hover:bg-amber-100 transition"
            >
              <Copy size={13} />
              <span>Salin No. Surat</span>
            </button>

            <button
              type="button"
              onClick={handleApplyDownloadedToForm}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold transition"
            >
              <Wand2 size={13} />
              <span>Isi ke Form Arsip</span>
            </button>

            <button
              type="button"
              onClick={() => setDownloadedNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-200/60 dark:text-amber-200"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Total Arsip</span>
            <Mail size={16} className="text-[#D32F2F]" />
          </div>
          <p className="text-xl font-extrabold mt-1.5">{summary.total}</p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Surat Keluar</span>
            <Send size={16} className="text-sky-600" />
          </div>
          <p className="text-xl font-extrabold text-sky-600 mt-1.5">
            {summary.keluar}
          </p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Surat Masuk</span>
            <Inbox size={16} className="text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-emerald-600 mt-1.5">
            {summary.masuk}
          </p>
        </div>
        <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-red-200/75">
            <span>Menunggu TTD / Proses</span>
            <Clock size={16} className="text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-600 mt-1.5">
            {summary.pending}
          </p>
        </div>
      </div>

      {/* Form Catat & Upload Surat */}
      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-[#330C0F] p-5 rounded-2xl border border-slate-200/80 dark:border-red-900/60 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-extrabold text-sm text-[#D32F2F] dark:text-red-200">
            + Catat &amp; Upload Arsip Surat Baru
          </p>

          {form.jenis_surat === 'KELUAR' && (
            <button
              type="button"
              disabled={submitting}
              onClick={generateNextNomorSurat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950 text-[#D32F2F] dark:text-red-200 font-bold hover:bg-red-100 transition disabled:opacity-50"
            >
              <Sparkles size={13} />
              <span>Generate Nomor Surat ({nextNomorPreview})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="font-bold block mb-1">Jenis Surat</label>
            <select
              disabled={submitting}
              value={form.jenis_surat}
              onChange={(e) =>
                setForm({
                  ...form,
                  jenis_surat: e.target.value as 'MASUK' | 'KELUAR',
                })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
            >
              <option value="KELUAR">SURAT KELUAR</option>
              <option value="MASUK">SURAT MASUK</option>
            </select>
          </div>

          <div>
            <label className="font-bold block mb-1">Nomor Surat</label>
            <input
              required
              disabled={submitting}
              placeholder="053/A/-/PMR/SMKN.1/Pr.By/XII/2026"
              value={form.nomor_surat}
              onChange={(e) =>
                setForm({ ...form, nomor_surat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
            />
          </div>

          <div>
            <label className="font-bold block mb-1">Lampiran</label>
            <input
              required
              disabled={submitting}
              placeholder="Misal: 1 lembar atau -"
              value={form.lampiran}
              onChange={(e) => setForm({ ...form, lampiran: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>

          <div>
            <label className="font-bold block mb-1">Tanggal Surat</label>
            <input
              type="date"
              required
              disabled={submitting}
              value={form.tanggal_surat}
              onChange={(e) =>
                setForm({ ...form, tanggal_surat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>

          <div>
            <label className="font-bold block mb-1">Kategori Surat</label>
            <select
              disabled={submitting}
              value={form.kategori_surat}
              onChange={(e) =>
                setForm({ ...form, kategori_surat: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            >
              {KATEGORI_SURAT_LIST.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="font-bold block mb-1">
              {form.jenis_surat === 'KELUAR'
                ? 'Tujuan Penerima'
                : 'Instansi / Pengirim'}
            </label>
            <input
              required
              disabled={submitting}
              placeholder={
                form.jenis_surat === 'KELUAR'
                  ? 'Misal: Anggota / Orang Tua / Waka Kesiswaan'
                  : 'Misal: PMI Kabupaten Lombok Timur'
              }
              value={form.pengirim_tujuan}
              onChange={(e) =>
                setForm({ ...form, pengirim_tujuan: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="font-bold block mb-1">Perihal Surat</label>
            <input
              required
              disabled={submitting}
              placeholder="Misal: Surat Peringatan (SP I) Ketidakhadiran Latihan Rutin"
              value={form.perihal}
              onChange={(e) => setForm({ ...form, perihal: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>

          <div>
            <label className="font-bold block mb-1">Status Surat</label>
            <select
              disabled={submitting}
              value={form.status_disposisi}
              onChange={(e) =>
                setForm({ ...form, status_disposisi: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
            >
              {STATUS_SURAT_LIST.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Upload File Surat (Wajib) — Tombol Eksplisit Anti-Crash HP */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          <div>
            <label className="font-bold block mb-1">
              Upload File Surat (Wajib — PDF / DOCX / Gambar maks. 10 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              disabled={submitting}
              accept={SAFE_MOBILE_SURAT_ACCEPT}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-red-800 bg-slate-50 dark:bg-red-950/40 hover:border-[#D32F2F] transition text-left"
              >
                <span className="truncate font-medium text-slate-600 dark:text-red-100">
                  {selectedFile
                    ? `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`
                    : 'Pilih dokumen / scan surat (PDF, DOCX, JPG)...'}
                </span>
                <Upload size={15} className="text-[#D32F2F] shrink-0" />
              </button>

              {selectedFile && !submitting && (
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  title="Hapus file terpilih"
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-red-900/60 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-red-950 transition"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="font-bold block mb-1">
              Ringkasan Isi / Catatan Arsip (Opsional)
            </label>
            <input
              disabled={submitting}
              placeholder="Misal: Disimpan di Map Arsip Sekretaris Rak 1"
              value={form.ringkasan_isi}
              onChange={(e) =>
                setForm({ ...form, ringkasan_isi: e.target.value })
              }
              className="w-full px-3 py-2.5 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
            />
          </div>
        </div>

        {/* Hasil Pindai & Validasi 3 Hal Penting: Nomor, Lampiran, Perihal */}
        {selectedFile && (
          <div
            className={`p-3.5 rounded-xl border space-y-2 ${
              scanningFile
                ? 'bg-slate-50 dark:bg-red-950/40 border-slate-200 dark:border-red-900'
                : headerValidation.isValid
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                  : 'bg-rose-50/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800'
            }`}
          >
            {scanningFile ? (
              <div className="flex items-center gap-2 font-bold text-slate-600 dark:text-red-100">
                <Loader2 size={15} className="animate-spin text-[#D32F2F]" />
                <span>
                  Memindai bagian atas file (Nomor, Lampiran, Perihal)...
                </span>
              </div>
            ) : headerValidation.isValid ? (
              <div className="space-y-1 text-emerald-800 dark:text-emerald-200">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <CheckCircle2 size={15} />
                  <span>
                    {bypassHeaderCheck
                      ? 'Verifikasi manual dikonfirmasi — file surat siap diunggah.'
                      : 'Cocok: Nomor, Lampiran, dan Perihal pada file sesuai dengan input form.'}
                  </span>
                </div>
                {!bypassHeaderCheck && (
                  <div className="text-[11px] font-mono opacity-90">
                    Nomor: {scannedHeader?.nomor} • Lampiran:{' '}
                    {scannedHeader?.lampiran} • Perihal: {scannedHeader?.perihal}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-rose-800 dark:text-rose-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <AlertTriangle size={15} />
                    <span>
                      Peringatan: Data belum cocok dengan hasil pindai otomatis
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {headerValidation.canAutoFill && (
                      <button
                        type="button"
                        onClick={handleApplyScannedFields}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold transition"
                      >
                        <Wand2 size={12} />
                        <span>Gunakan Hasil Pindai File</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setBypassHeaderCheck(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-400 bg-white dark:bg-red-950 text-rose-800 dark:text-rose-200 text-[11px] font-bold hover:bg-rose-100 transition"
                    >
                      <CheckCircle2 size={12} />
                      <span>Konfirmasi Sudah Sesuai</span>
                    </button>
                  </div>
                </div>

                <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                  {headerValidation.mismatches.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={submitting || scanningFile || !headerValidation.isValid}
            className="py-2.5 px-5 rounded-xl bg-[#D32F2F] hover:bg-red-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold inline-flex items-center justify-center gap-1.5 transition"
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            <span>
              {submitting ? 'Mengunggah Arsip...' : 'Upload & Simpan Arsip'}
            </span>
          </button>
        </div>
      </form>

      {/* Filter & Search */}
      <div className="bg-white dark:bg-[#330C0F] p-4 rounded-2xl border border-slate-200/80 dark:border-red-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'KELUAR', 'MASUK'] as const).map((j) => (
            <button
              key={j}
              type="button"
              onClick={() => setFilterJenis(j)}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                filterJenis === j
                  ? 'bg-[#D32F2F] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-red-50 dark:bg-red-950/60 dark:text-red-200'
              }`}
            >
              {j === 'ALL'
                ? 'Semua Surat'
                : j === 'KELUAR'
                  ? 'Surat Keluar'
                  : 'Surat Masuk'}
            </button>
          ))}

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 rounded-lg border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
          >
            <option value="ALL">Semua Status</option>
            {STATUS_SURAT_LIST.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor surat, perihal, tujuan..."
            className="w-full pl-8 pr-8 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Tabel Arsip Surat */}
      <div className="bg-white dark:bg-[#330C0F] rounded-2xl border border-slate-200/80 dark:border-red-900/60 overflow-hidden">
        {loading ? (
          <div className="py-10 text-center">
            <Loader2 className="animate-spin mx-auto text-[#D32F2F]" size={24} />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-red-200/75">
            Belum ada arsip surat yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-red-950/70 font-bold text-slate-500 dark:text-red-200/80">
                <tr>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Nomor Surat</th>
                  <th className="px-4 py-3">Lampiran</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Pengirim / Tujuan</th>
                  <th className="px-4 py-3">Perihal</th>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-red-900/40">
                {filteredItems.map((item) => {
                  const safeUrl = getSafeFileUrl(item.file_url);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-red-950/40 transition"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] ${
                            item.jenis_surat === 'KELUAR'
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                          }`}
                        >
                          {item.jenis_surat}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold whitespace-nowrap">
                        {item.nomor_surat}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.lampiran || '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatTanggalSurat(item.tanggal_surat)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.kategori_surat}
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {item.pengirim_tujuan}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold">{item.perihal}</div>
                        {item.ringkasan_isi && (
                          <div className="text-[11px] text-slate-400">
                            {item.ringkasan_isi}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#D32F2F] dark:text-red-300 font-bold hover:underline"
                          >
                            <FileCheck2 size={13} />
                            <span>{item.file_name || 'Lihat File'}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            ['MENUNGGU_TTD', 'TINDAK_LANJUT'].includes(
                              item.status_disposisi
                            )
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-red-950 dark:text-red-200'
                          }`}
                        >
                          {item.status_disposisi.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit Surat"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#D32F2F] hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title="Hapus Surat"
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

      {/* Modal Pusat Master Template Surat (Upload Dulu Baru Download) */}
      {templateModalOpen && (
        <div
          onClick={() => {
            setTemplateModalOpen(false);
            setMissingTemplateWarning(null);
          }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#230709] rounded-2xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-red-900 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-red-900/60 pb-3">
              <div>
                <h2 className="font-extrabold text-base flex items-center gap-2">
                  <FolderOpen size={18} className="text-[#D32F2F]" />
                  <span>Master Template Surat Resmi PMR Wira</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-red-200/75 mt-0.5">
                  Upload file master surat terlebih dahulu pada tiap kategori
                  agar dapat diunduh. Nomor agenda berikutnya:{' '}
                  <span className="font-mono font-bold text-[#D32F2F] dark:text-red-200">
                    {nextNomorPreview}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTemplateModalOpen(false);
                  setMissingTemplateWarning(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950"
              >
                <X size={17} />
              </button>
            </div>

            {missingTemplateWarning && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 flex items-start justify-between gap-2 text-rose-800 dark:text-rose-200">
                <div className="flex items-start gap-2">
                  <FileWarning size={16} className="shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">
                      File Master Surat Belum Diupload
                    </p>
                    <p className="text-[11px] mt-0.5">
                      {missingTemplateWarning}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissingTemplateWarning(null)}
                  className="p-1 rounded hover:bg-rose-200/60"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {TEMPLATE_GROUPS.map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setSelectedTemplateGroup(group)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    selectedTemplateGroup === group
                      ? 'bg-[#D32F2F] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-red-50 dark:bg-red-950/60 dark:text-red-200'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredTemplates.map((spec) => {
                const uploaded = masterTemplates[spec.id];
                const isUploading = uploadingTemplateId === spec.id;

                return (
                  <div
                    key={spec.id}
                    className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition ${
                      uploaded
                        ? 'border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/30 dark:bg-emerald-950/20'
                        : 'border-slate-200/80 dark:border-red-900/60 bg-slate-50/70 dark:bg-red-950/35'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-red-50 text-[#D32F2F] dark:bg-red-950 dark:text-red-200">
                          {spec.group}
                        </span>

                        {uploaded ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            <CheckCircle2 size={11} />
                            <span>Siap Unduh</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <AlertTriangle size={11} />
                            <span>Belum Diupload</span>
                          </span>
                        )}
                      </div>

                      <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                        <FileText
                          size={14}
                          className="text-[#D32F2F] shrink-0"
                        />
                        <span>{spec.title}</span>
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-red-200/75 leading-relaxed">
                        {spec.description}
                      </p>

                      {uploaded && (
                        <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-white/80 dark:bg-red-950/60 px-2.5 py-1.5 rounded-lg border border-emerald-200/70 dark:border-emerald-900/50 truncate">
                          File: <b>{uploaded.file_name}</b>
                        </div>
                      )}
                    </div>

                    <input
                      ref={(el) => {
                        templateFileRefs.current[spec.id] = el;
                      }}
                      type="file"
                      accept={SAFE_MOBILE_SURAT_ACCEPT}
                      onChange={(e) => handleUploadMasterTemplate(spec, e)}
                      className="hidden"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() =>
                          templateFileRefs.current[spec.id]?.click()
                        }
                        className="flex-1 py-2 px-3 rounded-xl border border-slate-300 dark:border-red-800 bg-white dark:bg-[#330C0F] hover:bg-red-50 dark:hover:bg-red-950 font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                      >
                        {isUploading ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Upload size={13} className="text-[#D32F2F]" />
                        )}
                        <span>
                          {uploaded ? 'Ganti Master' : 'Upload Master'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadMasterTemplate(spec)}
                        className={`flex-1 py-2 px-3 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 transition ${
                          uploaded
                            ? 'bg-[#D32F2F] hover:bg-red-700 text-white'
                            : 'bg-slate-200 dark:bg-red-950/70 text-slate-600 dark:text-red-200/70 hover:bg-amber-100 hover:text-amber-900'
                        }`}
                      >
                        <FileDown size={13} />
                        <span>Download Surat</span>
                      </button>

                      {uploaded && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMasterTemplate(spec)}
                          title="Hapus file master"
                          className="p-2 rounded-xl border border-slate-200 dark:border-red-900/60 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-red-950 transition"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Surat */}
      {editingItem && (
        <div
          onClick={() => !updating && setEditingItem(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleUpdate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#230709] rounded-2xl p-5 space-y-3 border border-slate-200 dark:border-red-900 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-red-900/60 pb-2.5">
              <h2 className="font-extrabold text-base">Edit Arsip Surat</h2>
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditingItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-red-950"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Jenis Surat</label>
                <select
                  disabled={updating}
                  value={editingItem.jenis_surat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      jenis_surat: e.target.value as 'MASUK' | 'KELUAR',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
                >
                  <option value="KELUAR">SURAT KELUAR</option>
                  <option value="MASUK">SURAT MASUK</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Tanggal Surat</label>
                <input
                  type="date"
                  required
                  disabled={updating}
                  value={editingItem.tanggal_surat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      tanggal_surat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Nomor Surat</label>
                <input
                  required
                  disabled={updating}
                  value={editingItem.nomor_surat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      nomor_surat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Lampiran</label>
                <input
                  disabled={updating}
                  value={editingItem.lampiran || ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      lampiran: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Kategori</label>
                <select
                  disabled={updating}
                  value={editingItem.kategori_surat}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      kategori_surat: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
                >
                  {KATEGORI_SURAT_LIST.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Status Surat</label>
                <select
                  disabled={updating}
                  value={editingItem.status_disposisi}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      status_disposisi: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900 font-bold"
                >
                  {STATUS_SURAT_LIST.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-bold block mb-1">Pengirim / Tujuan</label>
              <input
                required
                disabled={updating}
                value={editingItem.pengirim_tujuan}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    pengirim_tujuan: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">Perihal</label>
              <input
                required
                disabled={updating}
                value={editingItem.perihal}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, perihal: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">Catatan Arsip</label>
              <input
                disabled={updating}
                value={editingItem.ringkasan_isi || ''}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    ringkasan_isi: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-red-950/50 dark:border-red-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-red-900/60 font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updating}
                className="px-4 py-2 rounded-xl bg-[#D32F2F] hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {updating && <Loader2 size={14} className="animate-spin" />}
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}