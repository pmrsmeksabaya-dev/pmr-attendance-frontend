'use client';

import { STORAGE_KEYS } from './constants';

export type MemberRole = 'anggota' | 'pengurus' | 'admin' | 'owner';
export type MemberStatus = 'AKTIF' | 'NONAKTIF' | 'ALUMNI';

const PRIVILEGED_ALUMNI_ROLES = new Set<MemberRole>(['owner', 'admin']);

export interface AuthUser {
  member_id: number;
  nama: string;
  role: MemberRole;
  status_anggota?: MemberStatus | string | null;
  nis?: string;
  kelas?: string;
  jurusan?: string | null;
  jabatan?: string | null;
  golongan_darah?: string | null;
  tingkatan_pmr?: string | null;
  nomor_whatsapp?: string | null;
}

function normalizeRole(role?: string | null): MemberRole {
  const normalized = String(role || 'anggota')
    .trim()
    .toLowerCase();
  if (
    normalized === 'owner' ||
    normalized === 'admin' ||
    normalized === 'pengurus' ||
    normalized === 'anggota'
  ) {
    return normalized;
  }
  return 'anggota';
}

function normalizeStatus(status?: string | null): MemberStatus | undefined {
  if (!status) return undefined;
  const upper = String(status).trim().toUpperCase();
  if (upper === 'AKTIF' || upper === 'NONAKTIF' || upper === 'ALUMNI') {
    return upper;
  }
  return undefined;
}

/**
 * Validasi kelayakan akses portal:
 * - AKTIF  : diizinkan untuk semua role.
 * - ALUMNI : dikecualikan dari absen, namun tetap diizinkan khusus role owner & admin.
 * - NONAKTIF / ALUMNI non-pengelola : ditolak.
 */
export function canAccessPortal(user?: Partial<AuthUser> | null): boolean {
  if (!user) return false;

  const status = normalizeStatus(user.status_anggota);
  // Kompatibel dengan sesi lama yang belum menyertakan status_anggota
  if (!status) return true;

  if (status === 'AKTIF') return true;

  if (status === 'ALUMNI') {
    const role = normalizeRole(user.role);
    return PRIVILEGED_ALUMNI_ROLES.has(role);
  }

  return false;
}

/**
 * Mengecek apakah akun wajib/berhak mengikuti absensi & pengajuan izin.
 * Akun ALUMNI (termasuk owner/admin) mengembalikan false.
 */
export function isAttendanceParticipant(
  user?: Partial<AuthUser> | null
): boolean {
  if (!user) return false;
  const status = normalizeStatus(user.status_anggota);
  if (!status) return true;
  return status === 'AKTIF';
}

/**
 * Mengecek apakah user memiliki akses portal yang sah sekaligus role yang diizinkan.
 */
export function hasPortalRole(
  user: Partial<AuthUser> | null | undefined,
  allowedRoles: MemberRole[]
): boolean {
  if (!user || !canAccessPortal(user)) return false;
  const role = normalizeRole(user.role);
  return allowedRoles.includes(role);
}

export function saveSession(jwt: string, user: AuthUser) {
  if (typeof window === 'undefined') return;
  const normalizedUser: AuthUser = {
    ...user,
    role: normalizeRole(user.role),
    ...(user.status_anggota !== undefined
      ? {
          status_anggota:
            normalizeStatus(user.status_anggota) ?? user.status_anggota,
        }
      : {}),
  };
  localStorage.setItem(STORAGE_KEYS.JWT, jwt);
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(normalizedUser));
}

export function getJwt(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEYS.JWT);
}

export function getUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(STORAGE_KEYS.USER);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...parsed,
      role: normalizeRole(parsed.role),
      ...(parsed.status_anggota !== undefined
        ? {
            status_anggota:
              normalizeStatus(parsed.status_anggota) ?? parsed.status_anggota,
          }
        : {}),
    };
  } catch {
    return null;
  }
}

export function clearSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEYS.JWT);
  localStorage.removeItem(STORAGE_KEYS.USER);
}

export function isLoggedIn(): boolean {
  const jwt = getJwt();
  if (!jwt) return false;

  const user = getUser();
  if (user && !canAccessPortal(user)) {
    return false;
  }

  return true;
}