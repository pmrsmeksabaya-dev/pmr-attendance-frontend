import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#D32F2F' },
    { media: '(prefers-color-scheme: dark)', color: '#020617' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://pmr-attendance.vercel.app'),
  title: {
    default: 'PMR Attendance — SMKN 1 Pringgabaya',
    template: '%s | PMR Attendance',
  },
  description:
    'Sistem Absensi Digital Terintegrasi Bot WhatsApp — Palang Merah Remaja (PMR Wira) Unit SMKN 1 Pringgabaya.',
  applicationName: 'PMR Attendance',
  authors: [{ name: 'KyyTech' }],
  creator: 'KyyTech',
  publisher: 'PMR Wira Unit SMKN 1 Pringgabaya',
  keywords: [
    'PMR Wira',
    'SMKN 1 Pringgabaya',
    'Absensi Digital',
    'Palang Merah Remaja',
    'PMR Smeksabaya',
    'KyyTech',
  ],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'PMR Attendance',
  },
  icons: {
    icon: '/logo-pmr.png',
    shortcut: '/logo-pmr.png',
    apple: '/logo-pmr.png',
  },
  openGraph: {
    title: 'PMR Attendance — SMKN 1 Pringgabaya',
    description:
      'Sistem Absensi Digital Terintegrasi Bot WhatsApp — Palang Merah Remaja (PMR Wira) Unit SMKN 1 Pringgabaya.',
    url: 'https://pmr-attendance.vercel.app',
    siteName: 'PMR Attendance SMKN 1 Pringgabaya',
    locale: 'id_ID',
    type: 'website',
    images: [
      {
        url: '/opengraph-image?v=2',
        width: 512,
        height: 512,
        alt: 'Logo PMR Wira SMKN 1 Pringgabaya',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'PMR Attendance — SMKN 1 Pringgabaya',
    description:
      'Sistem Absensi Digital Terintegrasi Bot WhatsApp — Palang Merah Remaja (PMR Wira) Unit SMKN 1 Pringgabaya.',
    images: ['/opengraph-image?v=2'],
  },
};

const themeInitScript = `
  (function() {
    try {
      var saved = localStorage.getItem('pmr_theme');
      if (saved === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch (e) {}
  })();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${jakarta.variable} ${jetbrainsMono.variable} scroll-smooth`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 antialiased transition-colors duration-200 selection:bg-red-100 selection:text-[#D32F2F] dark:selection:bg-red-950 dark:selection:text-red-200 print:bg-white print:text-slate-900">
        {children}
        <div className="print:hidden">
          <Toaster
            position="top-center"
            richColors
            closeButton
            toastOptions={{
              className:
                '!rounded-2xl !border !border-slate-200/80 dark:!border-slate-800 dark:!bg-slate-900 dark:!text-slate-100 !shadow-lg !font-sans !text-sm',
            }}
          />
        </div>
      </body>
    </html>
  );
}