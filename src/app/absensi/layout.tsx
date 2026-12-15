'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  Loader2,
  Code2,
  Home,
  QrCode,
  FileCheck2,
  History,
  ShieldCheck,
} from 'lucide-react';
import { OrgLogos } from '@/components/OrgLogos';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getUser, getJwt } from '@/lib/auth';

type NavItem = {
  href: string;
  label: string;
  icon: typeof Home;
  exact: boolean;
  requiresActiveMember?: boolean;
  adminOnly?: boolean;
};

const ALL_NAV_ITEMS: NavItem[] = [
  {
    href: '/absensi',
    label: 'Beranda',
    icon: Home,
    exact: true,
  },
  {
    href: '/absensi/scan',
    label: 'Scan QR',
    icon: QrCode,
    exact: false,
    requiresActiveMember: true,
  },
  {
    href: '/absensi/izin',
    label: 'Izin',
    icon: FileCheck2,
    exact: false,
    requiresActiveMember: true,
  },
  {
    href: '/absensi/history',
    label: 'Riwayat',
    icon: History,
    exact: false,
  },
  {
    href: '/admin',
    label: 'Admin',
    icon: ShieldCheck,
    exact: false,
    adminOnly: true,
  },
];

function readJwtClaims(token?: string | null): {
  status_anggota?: string;
  role?: string;
} {
  if (!token) return {};
  try {
    const parts = token.split('.');
    if (parts.length < 2) return {};
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64));
    return {
      status_anggota: parsed?.status_anggota
        ? String(parsed.status_anggota).trim().toUpperCase()
        : undefined,
      role: parsed?.role ? String(parsed.role).trim().toLowerCase() : undefined,
    };
  } catch {
    return {};
  }
}

export default function AbsensiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuthPage =
    pathname?.includes('/login') || pathname?.includes('/verify');
  const isDashboardRoot = pathname === '/absensi' || pathname === '/absensi/';
  const showBackButton = !isAuthPage && !isDashboardRoot;

  const [isDeparting, setIsDeparting] = useState(false);
  const [memberStatus, setMemberStatus] = useState<string>('AKTIF');
  const [memberRole, setMemberRole] = useState<string>('anggota');

  const openTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncSessionIdentity = () => {
      const storedUser = getUser() as {
        status_anggota?: string;
        role?: string;
      } | null;
      const claims = readJwtClaims(getJwt());

      const resolvedStatus = String(
        storedUser?.status_anggota || claims.status_anggota || 'AKTIF'
      )
        .trim()
        .toUpperCase();

      const resolvedRole = String(
        storedUser?.role || claims.role || 'anggota'
      )
        .trim()
        .toLowerCase();

      setMemberStatus(resolvedStatus);
      setMemberRole(resolvedRole);
    };

    syncSessionIdentity();
    window.addEventListener('storage', syncSessionIdentity);
    return () => {
      window.removeEventListener('storage', syncSessionIdentity);
      if (openTimerRef.current) window.clearTimeout(openTimerRef.current);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, [pathname]);

  const navItems = useMemo(() => {
    const isAlumniOrInactive = memberStatus !== 'AKTIF';
    const isAdminOrOwner = memberRole === 'admin' || memberRole === 'owner';

    return ALL_NAV_ITEMS.filter((item) => {
      if (item.requiresActiveMember && isAlumniOrInactive) {
        return false;
      }
      if (item.adminOnly && !(isAlumniOrInactive && isAdminOrOwner)) {
        return false;
      }
      return true;
    });
  }, [memberStatus, memberRole]);

  const handleGoToMainWeb = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (isDeparting) return;

    setIsDeparting(true);
    openTimerRef.current = window.setTimeout(() => {
      window.open(
        'https://pmr-smeksabaya.vercel.app',
        '_blank',
        'noopener,noreferrer'
      );
      resetTimerRef.current = window.setTimeout(() => {
        setIsDeparting(false);
      }, 600);
    }, 320);
  };

  const isNavActive = (href: string, exact: boolean) => {
    if (!pathname) return false;
    if (exact) {
      return pathname === href || pathname === `${href}/`;
    }
    return pathname.startsWith(href);
  };

  const mobileGridColsClass =
    navItems.length === 2
      ? 'grid-cols-2'
      : navItems.length === 3
        ? 'grid-cols-3'
        : 'grid-cols-4';

  return (
    <div
      className={`min-h-dvh flex flex-col relative overflow-x-clip transition-colors duration-200 ${
        isAuthPage
          ? 'bg-slate-50 dark:bg-slate-950'
          : 'bg-gradient-to-b from-slate-50 via-slate-50/95 to-red-50/30 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900'
      }`}
    >
      {/* Aksen cahaya halus di bagian atas (halaman non-autentikasi) */}
      {!isAuthPage && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-[#D32F2F]/[0.07] dark:from-[#D32F2F]/[0.14] to-transparent"
        />
      )}

      {/* Glassmorphism Header */}
      <header className="sticky top-0 z-50 bg-gradient-to-r from-[#D32F2F]/95 via-red-700/95 to-red-900/95 backdrop-blur-md text-white shadow-lg shadow-red-950/15 border-b border-white/15 print:hidden">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {showBackButton && (
              <Link
                href="/absensi"
                className="p-2 rounded-xl bg-white/12 hover:bg-white/22 active:scale-95 ring-1 ring-white/20 transition-all shrink-0"
                aria-label="Kembali ke Beranda"
                title="Kembali ke Beranda"
              >
                <ArrowLeft size={17} />
              </Link>
            )}

            {/* Tiga Logo Organisasi (Wadah Putih Permanen) + Judul */}
            <Link
              href={isAuthPage ? '/absensi/login' : '/absensi'}
              className="flex items-center gap-2.5 group min-w-0"
            >
              <div className="bg-white/95 px-2.5 py-1 rounded-full ring-1 ring-white/40 shadow-xs shrink-0 group-hover:bg-white transition-colors">
                <OrgLogos size="sm" shape="circle" inline />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-extrabold text-sm sm:text-base tracking-tight leading-tight truncate">
                    PMR Attendance
                  </h1>
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)] shrink-0"
                    title="Sistem Online"
                  />
                </div>
                <p className="text-[11px] text-white/85 font-medium leading-tight truncate">
                  SMKN 1 Pringgabaya
                </p>
              </div>
            </Link>
          </div>

          {/* Navigasi Cepat Desktop */}
          {!isAuthPage && (
            <nav
              aria-label="Navigasi Utama"
              className="hidden md:flex items-center gap-1 bg-black/15 p-1 rounded-full border border-white/15"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                      active
                        ? 'bg-white text-[#D32F2F] shadow-xs'
                        : 'text-white/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {/* Tautan Website Utama dengan Animasi Pergi */}
            <a
              href="https://pmr-smeksabaya.vercel.app"
              onClick={handleGoToMainWeb}
              className="group relative overflow-hidden inline-flex items-center gap-1.5 text-xs font-bold text-white bg-white/15 hover:bg-white hover:text-[#D32F2F] active:scale-95 px-3 sm:px-3.5 py-1.5 rounded-full ring-1 ring-white/30 shadow-xs transition-all duration-300 shrink-0"
            >
              {/* Efek kilau (shimmer) melintas saat hover */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out bg-gradient-to-r from-transparent via-white/35 to-transparent"
              />

              <span className="relative z-10">
                {isDeparting ? (
                  'Membuka...'
                ) : (
                  <>
                    <span className="hidden sm:inline">Website Utama</span>
                    <span className="sm:hidden">Web PMR</span>
                  </>
                )}
              </span>

              {isDeparting ? (
                <Loader2 size={13} className="relative z-10 animate-spin" />
              ) : (
                <ArrowUpRight
                  size={14}
                  className="relative z-10 transition-transform duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              )}
            </a>

            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`relative flex-1 w-full max-w-4xl mx-auto px-4 py-6 ${
          isAuthPage ? 'pb-12' : 'pb-24 md:pb-16'
        }`}
      >
        {children}
      </main>

      {/* Glass Footer */}
      <footer
        className={`relative text-center text-xs text-slate-500 dark:text-slate-400 py-4 px-4 border-t border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/90 backdrop-blur-sm print:hidden ${
          !isAuthPage ? 'pb-20 md:pb-4' : ''
        }`}
      >
        <p className="font-semibold text-slate-700 dark:text-slate-200">
          © {new Date().getFullYear()} PMR Wira Unit SMKN 1 Pringgabaya
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
          Sistem Absensi Digital Terintegrasi WhatsApp
        </p>
        <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100/90 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-[10px] font-medium text-slate-500 dark:text-slate-300">
          <Code2 size={11} className="text-[#D32F2F] dark:text-red-400" />
          <span>Developed by</span>
          <span className="font-mono font-extrabold tracking-wide text-[#D32F2F] dark:text-red-400">
            KyyTech🖥️
          </span>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (Khusus Halaman Terautentikasi) */}
      {!isAuthPage && (
        <nav
          aria-label="Navigasi Cepat Mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)] pb-[env(safe-area-inset-bottom)] print:hidden"
        >
          <div className={`max-w-md mx-auto grid ${mobileGridColsClass} gap-1 px-2 py-1.5`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-2xl text-[11px] font-bold transition-all active:scale-95 ${
                    active
                      ? 'bg-red-50 dark:bg-red-950/60 text-[#D32F2F] dark:text-red-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    size={18}
                    className={
                      active
                        ? 'text-[#D32F2F] dark:text-red-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }
                  />
                  <span className="leading-none">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}