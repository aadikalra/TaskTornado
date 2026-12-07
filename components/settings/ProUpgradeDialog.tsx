'use client';

import Link from 'next/link';
import { LockKeyhole } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

export function ProUpgradeDialog({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-3xl border-sky-100 bg-white p-6 dark:border-slate-700 dark:bg-slate-950 sm:max-w-sm">
        <LockKeyhole className="size-5 text-sky-600 dark:text-sky-300" aria-hidden="true" />
        <DialogTitle>Unlock with TaskTornado Pro</DialogTitle>
        <DialogDescription>
          Pro includes the full Aurora avatar collection, animated textures, expressive eyes, and Tornado Crystal icons. Pro checkout is pending.
        </DialogDescription>
        <div className="flex flex-wrap-reverse items-center justify-end gap-2">
          <DialogClose className="rounded-lg px-3 py-2 text-sm font-medium">Not now</DialogClose>
          <Link href="/pricing#pro" className="rounded-full bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">
            See Pro details
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
