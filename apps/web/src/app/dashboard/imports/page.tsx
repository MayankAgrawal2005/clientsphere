'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

const SAMPLE_CSV = `fullName,email,phone,companyName,jobTitle,estimatedBudgetINR,consentMarketing
Aarav Patel,aarav.patel@techcorp.example.com,9876543299,TechCorp India,CTO,150000,true
Meera Nair,meera.nair@cloudops.example.com,9822334455,CloudOps Ltd,VP Sales,90000,true`;

export default function ImportsPage() {
  const qc = useQueryClient();
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [previewJob, setPreviewJob] = useState<any>(null);

  const { data: jobsRes } = useQuery({ queryKey: ['imports'], queryFn: () => apiFetch('/imports') });

  const previewMut = useMutation({
    mutationFn: () => apiFetch('/imports/preview', { method: 'POST', body: JSON.stringify({ csvText }) }),
    onSuccess: (res) => {
      setPreviewJob(res.data);
      toast.success('CSV validated & scored via Intelligence service');
    },
    onError: (e: any) => toast.error(e.message),
  });

  const commitMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/imports/${id}/commit`, { method: 'POST', body: JSON.stringify({ duplicateStrategy: 'SKIP' }) }),
    onSuccess: (res) => {
      toast.success(`Imported ${res.data.importedCount} leads (Skipped ${res.data.skippedCount})`);
      setPreviewJob(null);
      qc.invalidateQueries({ queryKey: ['imports'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['dashboard', 'reports'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Marketing CSV Import Wizard</h1>
          <p className="text-sm text-slate-400">Normalize, deduplicate, and score leads before committing.</p>
        </div>
        <a href="/api/v1/imports/sample-csv" className="cs-btn-secondary text-xs">
          <Download className="h-3.5 w-3.5" /> Sample CSV
        </a>
      </div>

      <div className="cs-card rounded-xl p-6 space-y-4">
        <label className="block text-xs font-medium text-slate-300">Paste CSV Content (or upload below)</label>
        <textarea
          rows={5}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="cs-input font-mono text-xs"
        />
        <button onClick={() => previewMut.mutate()} disabled={previewMut.isPending} className="cs-btn-primary">
          <Upload className="h-4 w-4" /> Preview &amp; Deduplicate
        </button>
      </div>

      {previewJob && (
        <div className="cs-card rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Preview ({previewJob.totalRows} rows)</h2>
            <button onClick={() => commitMut.mutate(previewJob.id)} disabled={commitMut.isPending} className="cs-btn-primary">
              Commit Valid Leads (Skip Duplicates)
            </button>
          </div>
          <div className="space-y-2">
            {previewJob.rows?.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
                <span>Row {r.rowNumber}: {r.normalized?.fullName || 'Invalid'} ({r.normalized?.email || '—'})</span>
                <span className={r.status === 'VALID' ? 'text-emerald-400' : 'text-amber-400'}>
                  {r.status} · Score {r.score} {r.errorText ? `(${r.errorText})` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="cs-card rounded-xl p-6">
        <h2 className="text-sm font-semibold text-white mb-3">Import History</h2>
        <div className="space-y-2">
          {(jobsRes?.data || []).map((j: any) => (
            <div key={j.id} className="flex items-center justify-between text-xs border-b border-white/5 pb-2">
              <span className="text-slate-200">{j.fileName}</span>
              <span className="text-slate-400">
                {j.status} · Imported: {j.importedCount} · Skipped: {j.skippedCount} · Failed: {j.failedCount}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
