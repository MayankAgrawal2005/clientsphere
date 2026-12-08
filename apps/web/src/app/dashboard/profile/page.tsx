'use client';

import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { notify } from '@/lib/notify';
import { ROLE_LABELS, UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { PearlButton } from '@/components/ui/pearl-button';

export default function ProfilePage() {
  const { user, refetch } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  const profileMut = useMutation({
    mutationFn: () => apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ fullName, phone: phone || null }) }),
    onSuccess: async () => {
      await refetch();
      notify.success('Profile updated');
    },
    onError: (e: any) => notify.error(e.message),
  });

  const pwMut = useMutation({
    mutationFn: () => apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }),
    onSuccess: () => {
      notify.success('Password updated');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (e: any) => notify.error(e.message),
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">My Profile</h1>
        <p className="text-sm text-[var(--cs-text-muted)]">Manage your personal details and account security.</p>
      </div>

      <div className="cs-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--cs-divider)] pb-4">
          <div>
            <div className="font-bold text-base">{user?.fullName}</div>
            <div className="text-xs text-[var(--cs-text-muted)]">{user?.email}</div>
          </div>
          <span className="cs-inset rounded-full px-3 py-1 text-xs font-semibold text-[var(--cs-accent)]">
            {ROLE_LABELS[user?.role as UserRole] || 'Team Member'}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="cs-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Phone Number</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" className="cs-input" />
          </div>
        </div>

        <PearlButton onClick={() => profileMut.mutate()} loading={profileMut.isPending} variant="violet">
          Save Profile
        </PearlButton>
      </div>

      <div className="cs-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold">Change Password</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Current Password</label>
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="cs-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">New Password (min 8 chars)</label>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="cs-input" />
          </div>
        </div>
        <PearlButton
          onClick={() => pwMut.mutate()}
          disabled={!currentPassword || newPassword.length < 8}
          loading={pwMut.isPending}
          variant="indigo"
        >
          Update Password
        </PearlButton>
      </div>
    </div>
  );
}
