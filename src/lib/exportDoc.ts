export interface NotulensiDocPayload {
  tanggal_rapat: string;
  waktu_mulai?: string | null;
  waktu_selesai?: string | null;
  tempat: string;
  jenis_rapat: string;
  agenda: string;
  pimpinan_rapat?: string | null;
  jumlah_hadir: number;
  isi_notulensi: string;
  keputusan_tindak_lanjut?: string | null;
  notulis_nama?: string | null;
}

export interface SuratDocPayload {
  nomor_surat: string;
  tanggal_surat: string;
  kategori_surat: string;
  pengirim_tujuan: string;
  perihal: string;
  ringkasan_isi?: string | null;
  sekretaris_nama?: string | null;
}

const SCHOOL_LOGO_CANDIDATES = [
  process.env.NEXT_PUBLIC_SCHOOL_LOGO_URL,
  '/logo-smkn1.png',
  '/logo-smk.png',
  '/logo-sekolah.png',
].filter(Boolean) as string[];

const PMR_LOGO_CANDIDATES = [
  process.env.NEXT_PUBLIC_PMR_LOGO_URL,
  '/logo-pmr.png',
  '/logo-pmr-smeksabaya.png',
  '/logo-pmi.png',
].filter(Boolean) as string[];

const logoDataUrlCache = new Map<string, string | null>();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nl2br(text?: string | null): string {
  if (!text || !text.trim()) return '-';
  return escapeHtml(text.trim()).replace(/\n/g, '<br/>');
}

function formatTanggalIndo(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Mengonversi logo lokal dari folder /public menjadi Data URL PNG Base64
 * agar tetap tampil tajam saat dokumen .doc dibuka offline di Microsoft Word.
 */
async function imageUrlToPngDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar logo'));
        el.src = objectUrl;
      });

      const targetSize = 180;
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;

      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.clearRect(0, 0, targetSize, targetSize);

      const scale = Math.min(targetSize / img.width, targetSize / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const offsetX = (targetSize - drawW) / 2;
      const offsetY = (targetSize - drawH) / 2;

      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

async function resolveFirstAvailableLogo(
  cacheKey: string,
  candidates: string[]
): Promise<string | null> {
  if (logoDataUrlCache.has(cacheKey)) {
    return logoDataUrlCache.get(cacheKey) ?? null;
  }

  for (const url of candidates) {
    const dataUrl = await imageUrlToPngDataUrl(url);
    if (dataUrl) {
      logoDataUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    }
  }

  logoDataUrlCache.set(cacheKey, null);
  return null;
}

function buildKopSuratHtml(
  schoolLogoDataUrl: string | null,
  pmrLogoDataUrl: string | null
): string {
  const leftLogoCell = schoolLogoDataUrl
    ? `<img src="${schoolLogoDataUrl}" width="74" height="74" alt="Logo SMKN 1 Pringgabaya" style="width:74px;height:74px;object-fit:contain;" />`
    : `<div style="width:74px;height:74px;border:1px dashed #999;font-size:8pt;color:#666;line-height:74px;text-align:center;">SMKN 1</div>`;

  const rightLogoCell = pmrLogoDataUrl
    ? `<img src="${pmrLogoDataUrl}" width="74" height="74" alt="Logo PMR SMKN 1 Pringgabaya" style="width:74px;height:74px;object-fit:contain;" />`
    : `<div style="width:74px;height:74px;border:1px dashed #999;font-size:8pt;color:#666;line-height:74px;text-align:center;">PMR</div>`;

  return `
    <table style="width:100%;border-collapse:collapse;border-bottom:2px solid #000000;margin-bottom:16px;">
      <tr>
        <td style="width:15%;text-align:center;vertical-align:middle;padding-bottom:6px;">
          ${leftLogoCell}
        </td>
        <td style="width:70%;text-align:center;vertical-align:middle;padding:0 4px 6px 4px;font-family:'Times New Roman',Times,serif;">
          <p style="margin:0;font-size:15pt;font-weight:bold;text-transform:uppercase;color:#000000;line-height:1.15;">
            PALANG MERAH REMAJA (PMR) WIRA
          </p>
          <p style="margin:0;font-size:15pt;font-weight:bold;text-transform:uppercase;color:#000000;line-height:1.15;">
            UNIT SMKN 1 PRINGGABAYA
          </p>
          <p style="margin:3px 0 0 0;font-size:9.5pt;color:#000000;line-height:1.25;">
            Jln.Jurusan Lb.Lombok Km.3 Pringgabaya Telp.(0376) 2991557 KP. 83654
          </p>
          <p style="margin:1px 0 0 0;font-size:9.5pt;color:#000000;line-height:1.25;">
            Email: <a href="mailto:pmrsmeksabaya@gmail.com" style="color:#1155CC;text-decoration:underline;">pmrsmeksabaya@gmail.com</a>, Website : <a href="https://pmr-smeksabaya.vercel.app/" style="color:#1155CC;text-decoration:underline;">https://pmr-smeksabaya.vercel.app/</a>
          </p>
        </td>
        <td style="width:15%;text-align:center;vertical-align:middle;padding-bottom:6px;">
          ${rightLogoCell}
        </td>
      </tr>
    </table>
  `;
}

async function downloadWordHtml(fileName: string, bodyHtml: string): Promise<void> {
  const [schoolLogo, pmrLogo] = await Promise.all([
    resolveFirstAvailableLogo('school_logo', SCHOOL_LOGO_CANDIDATES),
    resolveFirstAvailableLogo('pmr_logo', PMR_LOGO_CANDIDATES),
  ]);

  const kopHtml = buildKopSuratHtml(schoolLogo, pmrLogo);

  const fullHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(fileName)}</title>
        <style>
          @page { size: A4; margin: 1.5cm 2cm 2cm 2cm; }
          body { font-family: "Times New Roman", Times, serif; font-size: 12pt; line-height: 1.45; color: #000000; }
          .title { text-align: center; font-weight: bold; text-transform: uppercase; text-decoration: underline; margin: 12px 0 14px; font-size: 12.5pt; }
          table.meta { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
          table.meta td { padding: 2.5px 4px; vertical-align: top; }
          .box { border: 1px solid #444; padding: 9px 12px; margin-top: 5px; margin-bottom: 12px; }
          table.ttd { width: 100%; margin-top: 28px; text-align: center; border-collapse: collapse; }
          table.ttd td { width: 50%; vertical-align: top; }
        </style>
      </head>
      <body>
        ${kopHtml}
        ${bodyHtml}
      </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', fullHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Ekspor Notulensi Rapat menjadi dokumen Word resmi (.doc) ber-kop
 */
export async function exportNotulensiToWord(item: NotulensiDocPayload): Promise<void> {
  const jam =
    item.waktu_mulai && item.waktu_selesai
      ? `${item.waktu_mulai} – ${item.waktu_selesai} WITA`
      : item.waktu_mulai || '-';

  const bodyHtml = `
    <div class="title">Notulensi ${escapeHtml(item.jenis_rapat)}</div>

    <table class="meta">
      <tr><td style="width: 170px;"><strong>Agenda Rapat</strong></td><td style="width: 14px;">:</td><td>${escapeHtml(item.agenda)}</td></tr>
      <tr><td><strong>Hari / Tanggal</strong></td><td>:</td><td>${formatTanggalIndo(item.tanggal_rapat)}</td></tr>
      <tr><td><strong>Waktu</strong></td><td>:</td><td>${escapeHtml(jam)}</td></tr>
      <tr><td><strong>Tempat</strong></td><td>:</td><td>${escapeHtml(item.tempat)}</td></tr>
      <tr><td><strong>Pimpinan Rapat</strong></td><td>:</td><td>${escapeHtml(item.pimpinan_rapat || '-')}</td></tr>
      <tr><td><strong>Jumlah Peserta</strong></td><td>:</td><td>${item.jumlah_hadir} orang</td></tr>
    </table>

    <p style="margin-bottom: 4px;"><strong>I. Hasil Pembahasan Rapat:</strong></p>
    <div class="box">${nl2br(item.isi_notulensi)}</div>

    <p style="margin-bottom: 4px;"><strong>II. Keputusan &amp; Tindak Lanjut:</strong></p>
    <div class="box">${nl2br(item.keputusan_tindak_lanjut)}</div>

    <table class="ttd">
      <tr>
        <td>
          Mengetahui,<br/>
          <strong>Ketua PMR Wira SMKN 1 Pringgabaya</strong>
          <br/><br/><br/><br/>
          <u>( ........................................ )</u>
        </td>
        <td>
          Pringgabaya, ${formatTanggalIndo(item.tanggal_rapat)}<br/>
          <strong>Sekretaris / Notulis</strong>
          <br/><br/><br/><br/>
          <u>${escapeHtml(item.notulis_nama || '( ........................................ )')}</u>
        </td>
      </tr>
    </table>
  `;

  const slug = item.agenda
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 30);
  await downloadWordHtml(`Notulensi_${slug}_${item.tanggal_rapat}`, bodyHtml);
}

/**
 * Ekspor Draf Surat Keluar menjadi dokumen Word resmi (.doc) ber-kop
 */
export async function exportSuratToWord(item: SuratDocPayload): Promise<void> {
  const bodyHtml = `
    <p style="text-align: right; margin-bottom: 10px;">
      Pringgabaya, ${formatTanggalIndo(item.tanggal_surat)}
    </p>

    <table class="meta">
      <tr><td style="width: 110px;">Nomor</td><td style="width: 14px;">:</td><td>${escapeHtml(item.nomor_surat)}</td></tr>
      <tr><td>Lampiran</td><td>:</td><td>-</td></tr>
      <tr><td>Perihal</td><td>:</td><td><strong>${escapeHtml(item.perihal)}</strong></td></tr>
    </table>

    <p style="margin: 12px 0;">
      Kepada Yth.<br/>
      <strong>${escapeHtml(item.pengirim_tujuan)}</strong><br/>
      di Tempat
    </p>

    <p><em>Assalamu'alaikum Warahmatullahi Wabarakatuh,</em></p>
    <p style="text-align: justify; text-indent: 32px;">
      Dengan hormat, sehubungan dengan program kerja dan kegiatan operasional <strong>PMR Wira Unit SMKN 1 Pringgabaya</strong> dalam kategori <em>${escapeHtml(item.kategori_surat)}</em>, bersama surat ini kami sampaikan hal berikut:
    </p>

    <div class="box">${nl2br(item.ringkasan_isi || item.perihal)}</div>

    <p style="text-align: justify; text-indent: 32px;">
      Demikian surat ini kami sampaikan. Atas perhatian, dukungan, dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.
    </p>
    <p><em>Wassalamu'alaikum Warahmatullahi Wabarakatuh.</em></p>

    <table class="ttd">
      <tr>
        <td>
          <strong>Ketua PMR Wira</strong>
          <br/><br/><br/><br/>
          <u>( ........................................ )</u>
        </td>
        <td>
          <strong>Sekretaris PMR Wira</strong>
          <br/><br/><br/><br/>
          <u>${escapeHtml(item.sekretaris_nama || '( ........................................ )')}</u>
        </td>
      </tr>
    </table>
  `;

  const cleanNomor = item.nomor_surat.replace(/[^a-zA-Z0-9]+/g, '_');
  await downloadWordHtml(`Surat_${cleanNomor}`, bodyHtml);
}