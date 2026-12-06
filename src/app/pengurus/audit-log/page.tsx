'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Download,
  Globe,
  MessageSquare,
  Search,
  X,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { exportToExcel } from '@/lib/exportExcel';

interface AuditLogEntry {
  id: string;
  actor_nama: string;
  actor_role: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVE' | 'REJECT';
  module: 'KAS' | 'UKS' | 'INVENTARIS' | 'ANGGOTA' | 'IZIN';
  summary: string;
  metadata?: {
    source?: string;
    [key: string]: unknown;
  } | null;
  created_at: string;
}

type SourceFilter = 'ALL' | 'PORTAL' | 'BOT_WA';
type ActionFilter = 'ALL' | AuditLogEntry['action'];

const ACTION_BADGE: Record<string, string> = {
  CREATE:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  UPDATE: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  DELETE: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  APPROVE: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  REJECT: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
};

function getLogSource(log: AuditLogEntry): 'PORTAL' | 'BOT_WA' {
  if (
    log.metadata?.source === 'whatsapp_bot' ||
    (log.summary || '').trim().startsWith('[Bot WA]')
  ) {
    return 'BOT_WA';
  }
  return 'PORTAL';
}

function formatCleanSummary(summary: string): string {
  return (summary || '').replace(/^\[Bot WA\]\s*/i, '');
}

function formatRelativeTime(isoDate: string): string {
  const diffSec = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return '';
}

export default function PengurusAuditLogPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ data: AuditLogEntry[] }>(
        `/api/pengurus/audit-logs?module=${moduleFilter}&limit=100`
      );
      setLogs(res.data || []);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal memuat audit log.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [moduleFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const sourceCounts = useMemo(() => {
    let portal = 0;
    let botWa = 0;
    for (const item of logs) {
      if (getLogSource(item) === 'BOT_WA') {
        botWa += 1;
      } else {
        portal += 1;
      }
    }
    return { all: logs.length, portal, botWa };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      const matchSource =
        sourceFilter === 'ALL' || getLogSource(item) === sourceFilter;
      const matchAction =
        actionFilter === 'ALL' || item.action === actionFilter;
      const matchSearch =
        !q ||
        (item.actor_nama || '').toLowerCase().includes(q) ||
        (item.actor_role || '').toLowerCase().includes(q) ||
        formatCleanSummary(item.summary).toLowerCase().includes(q) ||
        (item.module || '').toLowerCase().includes(q);

      return matchSource && matchAction && matchSearch;
    });
  }, [logs, sourceFilter, actionFilter, search]);

  const hasActiveSubFilter =
    sourceFilter !== 'ALL' ||
    actionFilter !== 'ALL' ||
    search.trim().length > 0;

  const resetSubFilters = () => {
    setSourceFilter('ALL');
    setActionFilter('ALL');
    setSearch('');
  };

  const handleExport = () => {
    if (filteredLogs.length === 0) {
      toast.error('Tidak ada data audit log pada filter ini untuk diekspor.');
      return;
    }

    try {
      const suffixParts = [
        moduleFilter !== 'ALL' ? moduleFilter : null,
        sourceFilter !== 'ALL' ? sourceFilter : null,
      ].filter(Boolean);
      const fileName =
        suffixParts.length > 0
          ? `Audit_Log_PMR_Wira_${suffixParts.join('_')}`
          : 'Audit_Log_PMR_Wira';

      exportToExcel(fileName, 'Audit Log', filteredLogs, [
        {
          header: 'Waktu',
          key: (r) => new Date(r.created_at).toLocaleString('id-ID'),
          width: 22,
        },
        {
          header: 'Sumber',
          key: (r) => (getLogSource(r) === 'BOT_WA' ? 'Bot WA' : 'Portal Web'),
          width: 14,
        },
        { header: 'Pelaku', key: 'actor_nama', width: 22 },
        { header: 'Role', key: 'actor_role', width: 12 },
        { header: 'Modul', key: 'module', width: 14 },
        { header: 'Aksi', key: 'action', width: 12 },
        {
          header: 'Ringkasan Aktivitas',
          key: (r) => formatCleanSummary(r.summary),
          width: 50,
        },
      ]);

      toast.success('File Audit Log (.xlsx) berhasil diunduh.');
    } catch {
      toast.error('Gagal mengekspor file Audit Log.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white">
            <ShieldCheck className="h-6 w-6 text-[#D32F2F]" />
            Audit Log &amp; Keamanan Operasional
          </h1>
          <p className="text-sm text-gray-600 dark:text-red-200/70">
            Jejak rekam otomatis seluruh perubahan data di Portal Pengurus &amp;
            Bot WhatsApp.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-[#330C0F] dark:text-red-100"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#D32F2F]' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={loading || filteredLogs.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D32F2F] px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Ekspor Log
          </button>
        </div>
      </div>

      {/* Baris Filter Modul & Sumber (Portal vs Bot WA) */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Filter Modul */}
        <div className="flex flex-wrap gap-2">
          {['ALL', 'KAS', 'UKS', 'INVENTARIS', 'IZIN', 'ANGGOTA'].map((mod) => (
            <button
              key={mod}
              type="button"
              onClick={() => setModuleFilter(mod)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                moduleFilter === mod
                  ? 'bg-[#D32F2F] text-white'
                  : 'border border-red-100 bg-white text-gray-700 hover:bg-red-50 dark:border-red-900/40 dark:bg-[#330C0F] dark:text-red-200'
              }`}
            >
              {mod === 'ALL' ? 'Semua Modul' : mod}
            </button>
          ))}
        </div>

        {/* Filter Sumber: Portal Web vs Bot WA */}
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-red-100 bg-white p-1 dark:border-red-900/40 dark:bg-[#330C0F]">
          <button
            type="button"
            onClick={() => setSourceFilter('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              sourceFilter === 'ALL'
                ? 'bg-[#D32F2F] text-white'
                : 'text-gray-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/60'
            }`}
          >
            Semua ({sourceCounts.all})
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('PORTAL')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              sourceFilter === 'PORTAL'
                ? 'bg-slate-800 text-white dark:bg-red-800'
                : 'text-gray-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/60'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Portal Web ({sourceCounts.portal})
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('BOT_WA')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              sourceFilter === 'BOT_WA'
                ? 'bg-emerald-600 text-white'
                : 'text-gray-600 hover:bg-emerald-50 dark:text-red-200 dark:hover:bg-emerald-950/50'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Bot WA ({sourceCounts.botWa})
          </button>
        </div>
      </div>

      {/* Baris Filter Aksi & Pencarian */}
      <div className="flex flex-col gap-3 rounded-2xl border border-red-100 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/40 dark:bg-[#330C0F]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-gray-500 dark:text-red-200/70">
            Menampilkan {filteredLogs.length} dari {logs.length} log
          </span>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as ActionFilter)}
            aria-label="Filter Jenis Aksi"
            className="rounded-lg border border-red-100 bg-slate-50 px-2.5 py-1.5 font-semibold text-gray-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-100"
          >
            <option value="ALL">Semua Aksi</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
            <option value="APPROVE">APPROVE</option>
            <option value="REJECT">REJECT</option>
          </select>

          {hasActiveSubFilter && (
            <button
              type="button"
              onClick={resetSubFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-gray-600 hover:bg-red-50 dark:text-red-200 dark:hover:bg-red-950/60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pelaku atau aktivitas..."
            className="w-full rounded-xl border border-red-100 bg-slate-50 py-1.5 pl-9 pr-8 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#D32F2F] dark:border-red-900/50 dark:bg-red-950/50 dark:text-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* List Log */}
      <div className="overflow-hidden rounded-2xl border border-red-100 bg-white shadow-sm dark:border-red-900/40 dark:bg-[#330C0F]">
        <div className="divide-y divide-red-100/70 dark:divide-red-900/30">
          {loading ? (
            <div className="p-8 text-center text-sm text-gray-500 dark:text-red-200/70">
              Memuat jejak audit...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="space-y-2 p-8 text-center text-sm text-gray-500 dark:text-red-200/70">
              <p>
                {logs.length === 0
                  ? 'Belum ada aktivitas tercatat.'
                  : 'Tidak ada aktivitas yang cocok dengan filter saat ini.'}
              </p>
              {hasActiveSubFilter && (
                <button
                  type="button"
                  onClick={resetSubFilters}
                  className="text-xs font-bold text-[#D32F2F] hover:underline"
                >
                  Reset filter pencarian
                </button>
              )}
            </div>
          ) : (
            filteredLogs.map((log) => {
              const isBotWa = getLogSource(log) === 'BOT_WA';
              const relative = formatRelativeTime(log.created_at);

              return (
                <div
                  key={log.id}
                  className="flex flex-col gap-2 p-4 transition hover:bg-red-50/30 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-red-950/20"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          ACTION_BADGE[log.action] || ''
                        }`}
                      >
                        {log.action}
                      </span>

                      <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-[#D32F2F] dark:bg-[#230709] dark:text-red-300">
                        {log.module}
                      </span>

                      {isBotWa ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                          <MessageSquare className="h-3 w-3" />
                          Bot WA
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                          <Globe className="h-3 w-3" />
                          Portal
                        </span>
                      )}

                      <span className="text-xs font-semibold text-gray-800 dark:text-white">
                        {log.actor_nama}
                      </span>
                      <span className="text-[11px] uppercase text-gray-400">
                        ({log.actor_role})
                      </span>
                    </div>

                    <p className="text-sm text-gray-700 dark:text-red-100">
                      {formatCleanSummary(log.summary)}
                    </p>
                  </div>

                  <div className="flex flex-col items-start whitespace-nowrap text-xs text-gray-500 sm:items-end dark:text-red-200/60">
                    {relative && (
                      <span className="font-semibold text-gray-700 dark:text-red-200">
                        {relative}
                      </span>
                    )}
                    <span>
                      {new Date(log.created_at).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}