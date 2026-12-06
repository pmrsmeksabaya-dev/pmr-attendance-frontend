'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Loader2,
  LogOut,
  LayoutDashboard,
  FileSpreadsheet,
  Users,
  Wallet,
  HeartPulse,
  Package,
  ClipboardList,
  Mail,
  History,
  Menu,
  X,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { getJwt, getUser, clearSession } from '@/lib/auth';
import { apiFetch } from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  desc: string;
  icon: LucideIcon;
  badgeKey?: 'pendingIzin';
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Utama',
    items: [
      {
        href: '/pengurus',
        label: 'Ringkasan & Divisi',
        desc: 'Koordinasi pengurus',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: 'Menu Sekretaris',
    items: [
      {
        href: '/pengurus/sekretaris',
        label: 'Menu Sekretaris',
        desc: 'Workspace & statistik',
        icon: FileSpreadsheet,
      },
      {
        href: '/pengurus/anggota',
        label: 'Buku Induk Anggota',
        desc: 'Biodata, goldar & izin ortu',
        icon: Users,
      },
      {
        href: '/pengurus/izin',
        label: 'Persetujuan Izin',
        desc: 'Izin & sakit anggota',
        icon: ClipboardList,
        badgeKey: 'pendingIzin',
      },
      {
        href: '/pengurus/surat',
        label: 'Arsip & Template Surat',
        desc: 'Surat keluar, masuk & master',
        icon: Mail,
      },
    ],
  },
  {
    title: 'Divisi & Keuangan',
    items: [
      {
        href: '/pengurus/keuangan',
        label: 'Kas Bendahara',
        desc: 'Pemasukan & pengeluaran',
        icon: Wallet,
      },
      {
        href: '/pengurus/uks',
        label: 'Pelayanan UKS',
        desc: 'Log pasien & P3K',
        icon: HeartPulse,
      },
      {
        href: '/pengurus/inventaris',
        label: 'Inventaris Alat',
        desc: 'Divisi Perlengkapan',
        icon: Package,
      },
    ],
  },
  {
    title: 'Sistem',
    items: [
      {
        href: '/pengurus/audit-log',
        label: 'Audit Log',
        desc: 'Jejak aktivitas sistem',
        icon: History,
      },
    ],
  },
];

export default function PengurusLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isLoginPage = pathname === '/pengurus/login';

  const [authorized, setAuthorized] = useState(false);
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState('');
  const [userJabatan, setUserJabatan] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pendingIzinCount, setPendingIzinCount] = useState(0);

  // Muat status collapse sidebar desktop dari localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('pmr_pengurus_sidebar_collapsed');
      if (saved === '1') setCollapsed(true);
    } catch {
      // Abaikan jika localStorage tidak tersedia
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pmr_pengurus_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Abaikan
      }
      return next;
    });
  };

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Tutup drawer mobile dengan tombol Escape & kunci scroll latar belakang
  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (isLoginPage) {
      setAuthorized(true);
      return;
    }

    const token = getJwt();
    const user = getUser();

    if (!token || !user) {
      router.replace('/pengurus/login');
      return;
    }

    const role = (user.role || '').toLowerCase();
    if (role !== 'pengurus' && role !== 'admin' && role !== 'owner') {
      toast.error('Akses ditolak. Halaman ini khusus Pengurus PMR.');
      clearSession();
      router.replace('/pengurus/login');
      return;
    }

    setUserName(user.nama || 'Pengurus');
    setUserRole(role.toUpperCase());
    setUserJabatan(String((user as any).jabatan || '').trim());
    setAuthorized(true);
  }, [router, pathname, isLoginPage]);

  // Ambil jumlah izin PENDING untuk badge notifikasi di sidebar
  useEffect(() => {
    if (!authorized || isLoginPage) return;

    let cancelled = false;
    const fetchPendingCount = async () => {
      try {
        const res = await apiFetch<{ data: unknown[] }>(
          '/api/pengurus/izin?status=PENDING'
        );
        if (!cancelled) {
          setPendingIzinCount(Array.isArray(res.data) ? res.data.length : 0);
        }
      } catch {
        // Abaikan error jaringan latar belakang
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchPendingCount();
      }
    };

    fetchPendingCount();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [authorized, isLoginPage, pathname]);

  const handleLogout = () => {
    clearSession();
    router.replace('/pengurus/login');
  };

  if (isLoginPage) return <>{children}</>;

  if (!authorized) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50">
        <Loader2 className="animate-spin text-[#D32F2F]" size={30} />
      </div>
    );
  }

  const SidebarContent = ({ isMini = false }: { isMini?: boolean }) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header */}
      <div
        className={`p-4 flex items-center border-b border-slate-100 ${
          isMini ? 'justify-center' : 'justify-between'
        }`}
      >
        <Link
          href="/pengurus"
          title="Portal Pengurus PMR"
          className="flex items-center gap-3 min-w-0"
        >
          <div className="w-10 h-10 rounded-xl bg-red-50 p-1.5 border border-red-200/70 shrink-0">
            <img
              src="/logo-pmr.png"
              alt="Logo PMR"
              className="w-full h-full object-contain"
            />
          </div>
          {!isMini && (
            <div className="min-w-0">
              <p className="font-extrabold text-xs tracking-wide text-[#D32F2F] truncate">
                PORTAL PENGURUS
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                PMR Wira SMKN 1 Pringgabaya
              </p>
            </div>
          )}
        </Link>

        {/* Tombol tutup khusus drawer mobile */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Tutup menu"
        >
          <X size={18} />
        </button>

        {/* Tombol toggle mini sidebar khusus desktop saat mode lebar */}
        {!isMini && (
          <button
            type="button"
            onClick={toggleCollapsed}
            title="Perkecil Sidebar"
            aria-label="Perkecil Sidebar"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-[#D32F2F] hover:bg-red-50 transition"
          >
            <ChevronLeft size={16} />
          </button>
        )}
      </div>

      {/* Tombol expand saat mode mini */}
      {isMini && (
        <div className="hidden lg:flex justify-center pt-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            title="Perluas Sidebar"
            aria-label="Perluas Sidebar"
            className="p-2 rounded-xl text-slate-500 hover:text-[#D32F2F] bg-slate-100/80 hover:bg-red-50 transition"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* Daftar Menu Navigasi Berdasarkan Bidang & Sekretaris */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {NAV_SECTIONS.map((section, sectionIdx) => (
          <div
            key={section.title}
            className={`space-y-1.5 ${
              isMini && sectionIdx > 0
                ? 'pt-2 border-t border-slate-100'
                : ''
            }`}
          >
            {!isMini && (
              <p className="px-3 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {section.title}
              </p>
            )}

            {section.items.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/pengurus'
                  ? pathname === '/pengurus'
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              const badgeCount =
                item.badgeKey === 'pendingIzin' ? pendingIzinCount : 0;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  title={
                    isMini
                      ? `${item.label}${badgeCount > 0 ? ` (${badgeCount} pending)` : ''} — ${item.desc}`
                      : undefined
                  }
                  className={`group relative flex items-center rounded-xl transition-all ${
                    isMini ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2.5'
                  } ${
                    active
                      ? 'bg-[#D32F2F] text-white shadow-md shadow-red-600/20'
                      : 'text-slate-700 hover:bg-red-50/80 hover:text-[#D32F2F]'
                  }`}
                >
                  <div
                    className={`relative p-1.5 rounded-lg transition-colors shrink-0 ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-[#D32F2F] group-hover:bg-red-100'
                    }`}
                  >
                    <Icon size={17} />
                    {isMini && badgeCount > 0 && (
                      <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-amber-500 text-[9px] font-extrabold text-white flex items-center justify-center shadow">
                        {badgeCount}
                      </span>
                    )}
                  </div>
                  {!isMini && (
                    <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold truncate">
                          {item.label}
                        </p>
                        <p
                          className={`text-[10px] truncate ${
                            active ? 'text-white/85' : 'text-slate-400'
                          }`}
                        >
                          {item.desc}
                        </p>
                      </div>
                      {badgeCount > 0 && (
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            active
                              ? 'bg-white text-[#D32F2F]'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        {/* Pintasan ke Admin jika role ADMIN / OWNER */}
        {(userRole === 'ADMIN' || userRole === 'OWNER') && (
          <div className="pt-3 border-t border-slate-100">
            <Link
              href="/admin"
              title={isMini ? 'Buka Panel Admin' : undefined}
              className={`flex items-center rounded-xl text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200/70 hover:bg-amber-100 transition ${
                isMini ? 'justify-center p-2.5' : 'gap-2.5 px-3.5 py-2.5'
              }`}
            >
              <ShieldCheck size={17} className="shrink-0" />
              {!isMini && <span>Buka Panel Admin</span>}
            </Link>
          </div>
        )}
      </div>

      {/* Footer Akun & Logout */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/80">
        {isMini ? (
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handleLogout}
              title={`Keluar Portal (${userName})`}
              aria-label="Keluar Portal"
              className="p-2.5 rounded-xl text-[#D32F2F] bg-red-50 hover:bg-[#D32F2F] hover:text-white transition"
            >
              <LogOut size={16} />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-3 px-1">
              <p className="text-xs font-extrabold text-slate-900 truncate">
                {userName}
              </p>
              <div className="flex flex-wrap items-center gap-1 mt-1">
                <span className="inline-block px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-red-100 text-[#D32F2F]">
                  {userRole || 'PENGURUS'}
                </span>
                {userJabatan && (
                  <span className="inline-block px-2 py-0.5 rounded-md text-[9px] font-bold bg-slate-200/80 text-slate-700 truncate max-w-32">
                    {userJabatan}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold text-[#D32F2F] bg-red-50 hover:bg-[#D32F2F] hover:text-white transition"
            >
              <LogOut size={14} />
              <span>Keluar Portal</span>
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Topbar Sticky khusus Mobile & Tablet (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="relative p-2 rounded-xl bg-red-50 text-[#D32F2F] hover:bg-red-100 transition"
            aria-label="Buka menu sidebar"
          >
            <Menu size={20} />
            {pendingIzinCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-amber-500 text-[9px] font-extrabold text-white flex items-center justify-center">
                {pendingIzinCount}
              </span>
            )}
          </button>
          <div className="flex items-center gap-2">
            <img
              src="/logo-pmr.png"
              alt="Logo PMR"
              className="w-7 h-7 object-contain"
            />
            <div>
              <p className="font-extrabold text-xs text-[#D32F2F] leading-none">
                PORTAL PENGURUS
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                PMR Wira SMKN 1 Pringgabaya
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Overlay & Slide-over Drawer Sidebar Mobile */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigasi Portal Pengurus"
          className="lg:hidden fixed inset-0 z-50 flex"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl border-r border-slate-200 z-10">
            <SidebarContent isMini={false} />
          </aside>
        </div>
      )}

      {/* Sidebar Sticky Desktop (>= lg) dengan transisi lebar */}
      <aside
        className={`hidden lg:block lg:sticky lg:top-0 lg:h-dvh bg-white border-r border-slate-200/80 shrink-0 transition-all duration-200 ${
          collapsed ? 'lg:w-20' : 'lg:w-68'
        }`}
      >
        <SidebarContent isMini={collapsed} />
      </aside>

      {/* Konten Utama */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}