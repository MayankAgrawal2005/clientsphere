'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { notify } from '@/lib/notify';
import { formatStatusLabel } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { PearlButton } from '@/components/ui/pearl-button';
import { NeumorphicLoader } from '@/components/ui/neumorphic-loader';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-views';

const SAMPLE_CSV = `fullName,email,phone,companyName,jobTitle,estimatedBudgetINR,consentMarketing
Aarav Patel,aarav.patel@techcorp.example.com,9876543299,TechCorp India,CTO,150000,true
Meera Nair,meera.nair@cloudops.example.com,9822334455,CloudOps Ltd,VP Sales,90000,true`;

export default function ImportsPage() {
  const qc = useQueryClient();
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [previewJob, setPreviewJob] = useState<any>(null);

  const { data: jobsRes, isLoading: loadingJobs, isError: errorJobs, refetch: refetchJobs } = useQuery({
    queryKey: ['imports'],
    queryFn: () => apiFetch('/imports'),
  });

  const previewMut = useMutation({
    mutationFn: () => apiFetch('/imports/preview', { method: 'POST', body: JSON.stringify({ csvText }) }),
    onSuccess: (res) => {
      setPreviewJob(res.data);
      notify.success('CSV validated and scored');
    },
    onError: (e: any) => notify.error(e.message),
  });

  const commitMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/imports/${id}/commit`, { method: 'POST', body: JSON.stringify({ duplicateStrategy: 'SKIP' }) }),
    onSuccess: (res) => {
      notify.success(`Imported ${res.data.importedCount} leads (Skipped ${res.data.skippedCount})`);
      setPreviewJob(null);
      qc.invalidateQueries({ queryKey: ['imports'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => notify.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">CSV Lead Import</h1>
          <p className="text-sm text-[var(--cs-text-muted)]">Validate, deduplicate, and score leads before importing into your workspace.</p>
        </div>
        <a href="/api/v1/imports/sample-csv" className="cs-btn-secondary text-xs">
          <Download className="h-3.5 w-3.5" /> Sample CSV
        </a>
      </div>

      <div className="cs-card rounded-2xl p-6 space-y-4">
        <label className="block text-xs font-semibold">Paste CSV Content</label>
        <textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="cs-input font-mono text-xs" />
        <PearlButton onClick={() => previewMut.mutate()} loading={previewMut.isPending} variant="violet">
          <Upload className="h-4 w-4" /> Preview &amp; Validate
        </PearlButton>
        {previewMut.isPending && (
          <div className="pt-2"><NeumorphicLoader label="Importing leads..." /></div>
        )}
      </div>

      {previewJob && (
        <div className="cs-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">Preview ({previewJob.totalRows} rows)</h2>
            <PearlButton onClick={() => commitMut.mutate(previewJob.id)} loading={commitMut.isPending} variant="emerald">
              Import Valid Leads (Skip Duplicates)
            </PearlButton>
          </div>
          <div className="space-y-2">
            {previewJob.rows?.map((r: any) => (
              <div key={r.id} className="cs-inset flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs">
                <span>Row {r.rowNumber}: <strong>{r.normalized?.fullName || 'Invalid'}</strong> ({r.normalized?.email || '—'})</span>
                <span className={r.status === 'VALID' ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-amber-600 dark:text-amber-400'}>
                  {formatStatusLabel(r.status)} · Score {r.score} {r.errorText ? `(${r.errorText})` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="cs-card rounded-2xl p-6">
        <h2 className="text-sm font-bold mb-3">Import History</h2>
        {loadingJobs ? (
          <LoadingState label="Loading import history..." />
        ) : errorJobs ? (
          <ErrorState message="Unable to load import history." onRetry={refetchJobs} />
        ) : (jobsRes?.data || []).length === 0 ? (
          <EmptyState
            icon={Upload}
            title="No import history available"
            description="Preview and commit a CSV file above to see your import jobs here."
          />
        ) : (
          <div className="space-y-2">
            {(jobsRes?.data || []).map((j: any) => (
              <div key={j.id} className="cs-inset flex items-center justify-between rounded-xl px-4 py-2.5 text-xs">
                <span className="font-semibold">{j.fileName}</span>
                <span className="text-[var(--cs-text-muted)]">
                  {formatStatusLabel(j.status)} · Imported: {j.importedCount} · Skipped: {j.skippedCount} · Failed: {j.failedCount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
