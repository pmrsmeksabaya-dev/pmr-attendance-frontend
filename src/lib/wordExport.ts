export interface KopSuratConfig {
  namaSekolah?: string;
  namaUnit?: string;
  alamatSekolah?: string;
  namaKetua?: string;
  nisKetua?: string;
  namaSekretaris?: string;
  nisSekretaris?: string;
  namaPembina?: string;
  nipPembina?: string;
}

export interface DaftarHadirPesertaItem {
  nis: string;
  nama: string;
  kelas: string;
  jurusan?: string | null;
  status_kehadiran: string;
  waktu_absen?: string | null;
  keterangan?: string | null;
}

export interface DaftarHadirExportPayload {
  sessionId: number | string;
  namaKegiatan: string;
  tanggalKegiatan: string; // YYYY-MM-DD
  waktuMulai: string;
  waktuSelesai?: string | null;
  lokasi?: string | null;
  peserta: DaftarHadirPesertaItem[];
  kop?: KopSuratConfig;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getOriginUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://pmr-smeksabaya.vercel.app';
}

function formatTanggalIndonesia(dateStr?: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

function formatHariTanggalIndonesia(dateStr?: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00+08:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

function formatJamWita(isoOrTime?: string | null): string {
  if (!isoOrTime) return '-';
  if (/^\d{2}:\d{2}/.test(isoOrTime)) return `${isoOrTime.slice(0, 5)} WITA`;

  const parsed = new Date(isoOrTime);
  if (Number.isNaN(parsed.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(parsed) + ' WITA'
  );
}

function buildKopSuratHtml(kop?: KopSuratConfig): string {
  const origin = getOriginUrl();
  const logoSekolahUrl = `${origin}/images/logo-smkn1-pringgabaya.png`;
  const logoPmrUrl = `${origin}/images/logo-pmr-wira.png`;

  const namaUnit = kop?.namaUnit || 'PALANG MERAH REMAJA (PMR) WIRA';
  const namaInstansi = kop?.namaSekolah || 'UNIT SMKN 1 PRINGGABAYA';
  const alamat =
    kop?.alamatSekolah ||
    'Jln.Jurusan Lb.Lombok Km.3 Pringgabaya Telp.(0376) 2991557 KP. 83654';

  return `
    <table style="width:100%; border-collapse:collapse; border-bottom:1.5px solid #000000; margin-bottom:10px;">
      <tr>
        <td style="width:78px; text-align:left; vertical-align:middle; padding-bottom:6px;">
          <img src="${escapeHtml(logoSekolahUrl)}" alt="Logo SMKN 1 Pringgabaya" width="70" height="70" style="width:70px; height:70px; object-fit:contain;" />
        </td>
        <td style="text-align:center; vertical-align:middle; padding:0 6px 6px 6px;">
          <div style="font-size:14pt; font-weight:bold; line-height:1.15; letter-spacing:0.2px;">${escapeHtml(namaUnit)}</div>
          <div style="font-size:14pt; font-weight:bold; line-height:1.15; letter-spacing:0.2px;">${escapeHtml(namaInstansi)}</div>
          <div style="font-size:9pt; line-height:1.25; margin-top:3px;">${escapeHtml(alamat)}</div>
          <div style="font-size:9pt; line-height:1.25;">
            Email: <span style="color:#0000ff; text-decoration:underline;">pmrsmeksabaya@gmail.com</span>, Website : <span style="color:#0000ff; text-decoration:underline;">https://pmr-smeksabaya.vercel.app/</span>
          </div>
        </td>
        <td style="width:78px; text-align:right; vertical-align:middle; padding-bottom:6px;">
          <img src="${escapeHtml(logoPmrUrl)}" alt="Logo PMR Wira SMKN 1 Pringgabaya" width="70" height="70" style="width:70px; height:70px; object-fit:contain;" />
        </td>
      </tr>
    </table>
  `;
}

function wrapWordDocument(title: string, bodyHtml: string): string {
  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)}</title>
      <style>
        @page WordSection1 {
          size: 21.0cm 29.7cm;
          margin: 1.5cm 2.0cm 1.5cm 2.0cm;
          mso-header-margin: 1.0cm;
          mso-footer-margin: 1.0cm;
        }
        div.WordSection1 {
          page: WordSection1;
          font-family: "Times New Roman", Times, serif;
          font-size: 11pt;
          color: #000000;
          line-height: 1.25;
        }
        p {
          margin: 0 0 8px 0;
          line-height: 1.25;
        }
        table.data-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 8px;
          font-size: 10pt;
        }
        table.data-table th,
        table.data-table td {
          border: 1px solid #000000;
          padding: 4px 6px;
          vertical-align: middle;
          line-height: 1.2;
        }
        table.data-table th {
          background-color: #f1f5f9;
          font-weight: bold;
          text-align: center;
        }
        table.ttd-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 14px;
          font-size: 11pt;
          text-align: center;
        }
        table.ttd-table td {
          vertical-align: top;
          line-height: 1.25;
          padding: 2px 6px;
        }
        .ttd-space {
          height: 54px;
        }
      </style>
    </head>
    <body>
      <div class="WordSection1">
        ${bodyHtml}
      </div>
    </body>
    </html>
  `;
}

function triggerWordDownload(filename: string, htmlContent: string): void {
  const blob = new Blob(['\ufeff', htmlContent], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function normalizeAttendanceStatus(
  raw?: string | null
): 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'SAKIT' | 'ALPA' {
  const upper = String(raw || 'ALPA').trim().toUpperCase();
  if (
    upper === 'HADIR' ||
    upper === 'TERLAMBAT' ||
    upper === 'IZIN' ||
    upper === 'SAKIT'
  ) {
    return upper;
  }
  return 'ALPA';
}

// ============================================================================
// EKSPOR DAFTAR HADIR KEGIATAN BER-KOP RESMI (.DOC)
// ============================================================================
export function exportDaftarHadirWord(payload: DaftarHadirExportPayload): void {
  const sortedPeserta = [...payload.peserta].sort((a, b) =>
    a.nama.localeCompare(b.nama, 'id')
  );

  const counts = {
    HADIR: 0,
    TERLAMBAT: 0,
    IZIN: 0,
    SAKIT: 0,
    ALPA: 0,
  };

  for (const p of sortedPeserta) {
    const st = normalizeAttendanceStatus(p.status_kehadiran);
    counts[st] += 1;
  }

  const rowsHtml =
    sortedPeserta.length > 0
      ? sortedPeserta
          .map((item, idx) => {
            const statusUpper = normalizeAttendanceStatus(item.status_kehadiran);
            const isPresent =
              statusUpper === 'HADIR' || statusUpper === 'TERLAMBAT';
            const parafText = isPresent
              ? `${idx + 1}. ✓ (QR)`
              : `${idx + 1}. (${statusUpper})`;

            return `
              <tr>
                <td style="text-align:center; width:34px;">${idx + 1}</td>
                <td style="text-align:center; width:82px;">${escapeHtml(item.nis || '-')}</td>
                <td>${escapeHtml(item.nama)}</td>
                <td style="text-align:center; width:95px;">${escapeHtml(item.kelas || '-')}</td>
                <td style="text-align:center; width:88px; font-weight:bold;">${escapeHtml(statusUpper)}</td>
                <td style="text-align:center; width:88px;">${isPresent ? escapeHtml(formatJamWita(item.waktu_absen)) : '-'}</td>
                <td style="width:95px; font-size:9.5pt; text-align:${idx % 2 === 0 ? 'left' : 'right'};">${escapeHtml(parafText)}</td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="7" style="text-align:center; padding:12px;">Belum ada data peserta pada sesi ini.</td></tr>`;

  const tanggalCetak = formatTanggalIndonesia(payload.tanggalKegiatan);
  const ketuaNama =
    payload.kop?.namaKetua || '........................................';
  const sekretarisNama =
    payload.kop?.namaSekretaris || '........................................';
  const pembinaNama =
    payload.kop?.namaPembina || '........................................';

  const body = `
    ${buildKopSuratHtml(payload.kop)}

    <div style="text-align:center; margin-bottom:12px;">
      <div style="font-size:12.5pt; font-weight:bold; text-decoration:underline;">DAFTAR HADIR KEGIATAN</div>
      <div style="font-size:10pt;">Nomor Sesi Sistem: #${escapeHtml(payload.sessionId)}</div>
    </div>

    <table style="width:100%; border-collapse:collapse; margin-bottom:10px; font-size:11pt;">
      <tr>
        <td style="width:155px; padding:2px 0;">Nama Kegiatan</td>
        <td style="width:12px;">:</td>
        <td style="font-weight:bold;">${escapeHtml(payload.namaKegiatan)}</td>
      </tr>
      <tr>
        <td style="padding:2px 0;">Hari / Tanggal</td>
        <td>:</td>
        <td>${escapeHtml(formatHariTanggalIndonesia(payload.tanggalKegiatan))}</td>
      </tr>
      <tr>
        <td style="padding:2px 0;">Waktu Pelaksanaan</td>
        <td>:</td>
        <td>${escapeHtml(String(payload.waktuMulai || '').slice(0, 5))} WITA s.d. ${
          payload.waktuSelesai
            ? `${escapeHtml(String(payload.waktuSelesai).slice(0, 5))} WITA`
            : 'Selesai'
        }</td>
      </tr>
      <tr>
        <td style="padding:2px 0;">Tempat / Lokasi</td>
        <td>:</td>
        <td>${escapeHtml(payload.lokasi || 'Ruang UKS SMKN 1 Pringgabaya')}</td>
      </tr>
    </table>

    <table class="data-table">
      <thead>
        <tr>
          <th style="width:34px;">No</th>
          <th style="width:82px;">NIS</th>
          <th>Nama Lengkap Anggota</th>
          <th style="width:95px;">Kelas</th>
          <th style="width:88px;">Status</th>
          <th style="width:88px;">Waktu Scan</th>
          <th style="width:95px;">Paraf / Ket</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <table style="width:100%; border-collapse:collapse; margin-top:12px; font-size:10.5pt;">
      <tr>
        <td style="border:1px solid #000000; padding:6px 10px; background:#f8fafc;">
          <strong>Rekapitulasi Kehadiran:</strong>
          Hadir: <strong>${counts.HADIR}</strong> |
          Terlambat: <strong>${counts.TERLAMBAT}</strong> |
          Izin: <strong>${counts.IZIN}</strong> |
          Sakit: <strong>${counts.SAKIT}</strong> |
          Alpa: <strong>${counts.ALPA}</strong> |
          Total Anggota: <strong>${sortedPeserta.length}</strong>
        </td>
      </tr>
    </table>

    <table class="ttd-table">
      <tr>
        <td style="width:50%;">
          Mengetahui,<br/>
          Ketua PMR Wira Unit SMKN 1 Pringgabaya
          <div class="ttd-space"></div>
          <strong><u>${escapeHtml(ketuaNama)}</u></strong><br/>
          ${payload.kop?.nisKetua ? `NIS. ${escapeHtml(payload.kop.nisKetua)}` : ''}
        </td>
        <td style="width:50%;">
          Pringgabaya Utara, ${escapeHtml(tanggalCetak)}<br/>
          Sekretaris PMR Wira
          <div class="ttd-space"></div>
          <strong><u>${escapeHtml(sekretarisNama)}</u></strong><br/>
          ${payload.kop?.nisSekretaris ? `NIS. ${escapeHtml(payload.kop.nisSekretaris)}` : ''}
        </td>
      </tr>
      <tr>
        <td colspan="2" style="padding-top:14px;">
          Mengesahkan,<br/>
          Pembina PMR Wira SMKN 1 Pringgabaya
          <div class="ttd-space"></div>
          <strong><u>${escapeHtml(pembinaNama)}</u></strong><br/>
          ${payload.kop?.nipPembina ? `NIP. ${escapeHtml(payload.kop.nipPembina)}` : ''}
        </td>
      </tr>
    </table>
  `;

  const safeSlug = payload.namaKegiatan
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `Daftar-Hadir-PMR-${payload.tanggalKegiatan}-${safeSlug || payload.sessionId}.doc`;

  triggerWordDownload(
    filename,
    wrapWordDocument(`Daftar Hadir - ${payload.namaKegiatan}`, body)
  );
}