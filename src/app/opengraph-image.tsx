import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const alt = 'Logo PMR Wira SMKN 1 Pringgabaya';
export const size = {
  width: 512,
  height: 512,
};
export const contentType = 'image/png';

export default async function Image() {
  const logoBuffer = await readFile(
    path.join(process.cwd(), 'public', 'logo-pmr.png')
  );
  const logoBase64 = `data:image/png;base64,${logoBuffer.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#FFFFFF',
          padding: '44px',
        }}
      >
        <img
          src={logoBase64}
          alt="Logo PMR Wira SMKN 1 Pringgabaya"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
          }}
        />
      </div>
    ),
    {
      ...size,
    }
  );
}