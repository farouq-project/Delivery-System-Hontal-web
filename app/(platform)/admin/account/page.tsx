'use client';

import { UserCircle } from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { ChangePasswordForm } from '@/components/account/change-password-form';

/** The Hontal admin's own account: who is signed in, and the password */
export default function AdminAccountPage() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="flex flex-col gap-6 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><UserCircle className="h-6 w-6" /> My account</h1>
        <p className="mt-1 text-sm text-gray-500">{user?.name} · {user?.email}</p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
