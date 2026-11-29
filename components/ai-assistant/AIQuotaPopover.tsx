'use client';

import { Gauge } from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import Link from 'next/link';
import { AI_PROVIDERS, type AiConnectionSummary } from '@/lib/ai/providers';
import { AI_DAILY_ALLOWANCE_ENABLED, type AiAction, type ServerPlanTier } from '@/lib/ai/config';

export type AIUsageSummary = {
  tier: ServerPlanTier;
  dailyAllowanceEnabled?: boolean;
  connection?: AiConnectionSummary;
  limits: Record<AiAction | 'combined', number>;
  usage: {
    combined: number;
    actions: Record<AiAction, number>;
  };
  burst: {
    limit: number;
    windowSeconds: number;
  };
  resetAt: string;
  source: 'database' | 'local-fallback';
};

type Props = {
  summary: AIUsageSummary | null;
  loading: boolean;
  selectedAction: 'quick' | 'tutor';
};

const ACTION_GROUPS = [
  {
    label: 'Chat',
    actions: [
      { action: 'quick', label: 'Quick chat' },
      { action: 'tutor', label: 'Deep chat' },
    ],
  },
  {
    label: 'Tools',
    actions: [
      { action: 'bulk_generation', label: 'Study sets' },
      { action: 'translation', label: 'Translation' },
      { action: 'grader', label: 'Grading help' },
      { action: 'copilot', label: 'Writing help' },
      { action: 'guardian', label: 'Guardian chat' },
    ],
  },
] as const;

function remaining(used: number, limit: number) {
  return Math.max(0, limit - used);
}

function formatReset(resetAt?: string) {
  if (!resetAt) return 'tomorrow';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(resetAt));
}

export function AIQuotaPopover({
  summary,
  loading,
  selectedAction,
}: Props) {
  if (!AI_DAILY_ALLOWANCE_ENABLED || summary?.dailyAllowanceEnabled === false) return null;
  const ownKey = Boolean(summary?.connection?.enabled);
  const provider = summary?.connection?.provider;
  const combinedLimit = summary?.limits.combined || 0;
  const combinedUsed = summary?.usage.combined || 0;
  const combinedLeft = remaining(combinedUsed, combinedLimit);
  const usedPercent = combinedLimit > 0 ? Math.min(100, (combinedUsed / combinedLimit) * 100) : 0;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="View AI allowance"
          className="flex h-9 items-center gap-1.5 rounded-xl border border-sky-100/50 bg-white/50 px-2.5 shadow-sm backdrop-blur-md transition hover:bg-white/80 dark:border-white/5 dark:bg-gray-900/50 dark:hover:bg-gray-900/80 text-sky-400 hover:text-sky-900 dark:text-sky-500 dark:hover:text-white"
        >
          <Gauge className="h-4 w-4 shrink-0" />
          <span className="text-[13px] font-medium tabular-nums">
            {loading || !summary ? '...' : ownKey ? 'BYOK' : combinedLeft}
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[min(25rem,calc(100vw-2rem))] gap-0 overflow-y-auto overscroll-contain rounded-[28px] border-sky-100 bg-white p-0 shadow-2xl dark:border-gray-800 dark:bg-gray-900">
        <div className="border-b border-sky-100 px-6 py-4 pr-12 dark:border-gray-800">
          <DialogTitle className="text-base font-bold leading-snug text-sky-950 dark:text-white">
            {ownKey ? 'Your own API key' : 'AI allowance'}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {ownKey && provider ? AI_PROVIDERS[provider].name : 'Free plan'}
            {summary && <> · {ownKey ? 'Free allowance resets' : 'Resets'} {formatReset(summary.resetAt)}</>}
          </DialogDescription>
        </div>

        {ownKey && (
          <div className="border-b border-sky-100 px-6 py-4 text-sm text-sky-950 dark:border-gray-800 dark:text-sky-100">
            <p className="font-semibold">{summary?.connection?.model}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Requests with your key use your provider’s limits and may incur charges. The free allowance below is separate. Ramblr uses your key with Groq and otherwise uses the free speech allowance.
            </p>
          </div>
        )}

        {summary ? (
          <div className="px-6 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-sm font-semibold text-sky-950 dark:text-sky-50">
                <span className="tabular-nums">{combinedLeft}</span> actions left today
              </p>
              <p className="text-xs tabular-nums text-slate-600 dark:text-slate-400">
                {combinedUsed} / {combinedLimit} used
              </p>
            </div>
            <div aria-hidden="true" className="mt-2.5 h-1 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-500/15">
              <div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: `${usedPercent}%` }} />
            </div>

            <table className="mt-5 w-full text-sm">
              <caption className="sr-only">Remaining AI actions by feature</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col">Remaining</th>
                </tr>
              </thead>
              {ACTION_GROUPS.map(({ label, actions }, index) => (
                <tbody key={label}>
                  <tr className="border-b border-sky-100 text-xs font-semibold text-slate-600 dark:border-gray-800 dark:text-slate-400">
                    <th scope="rowgroup" className="py-2 text-left font-semibold">{label}</th>
                    <td aria-hidden="true" className="py-2 pl-3 text-right">{index === 0 && 'Remaining'}</td>
                  </tr>
                  {actions.map(({ action, label: actionLabel }) => {
                    const limit = summary.limits[action];
                    const left = remaining(summary.usage.actions[action], limit);
                    return (
                      <tr key={action} className="border-b border-sky-100/70 last:border-b-0 dark:border-gray-800">
                        <th scope="row" className="py-2 text-left text-[13px] font-medium text-sky-950 dark:text-sky-100">
                          {actionLabel}
                          {action === selectedAction && (
                            <span className="ml-2 text-[11px] font-normal text-sky-700 dark:text-sky-400">Active</span>
                          )}
                        </th>
                        <td className="py-2 pl-3 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {limit > 0 ? `${left} / ${limit}` : 'Not included'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        ) : (
          <p role="status" className="px-6 py-5 text-sm text-slate-600 dark:text-slate-400">
            {loading ? 'Loading allowance…' : 'Allowance is temporarily unavailable.'}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-sky-100 px-6 py-3 dark:border-gray-800">
          {summary && (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Up to {summary.burst.limit} requests per minute
            </p>
          )}
          <DialogClose asChild>
            <Link href="/settings#ai" className="ml-auto rounded-sm text-xs font-semibold text-sky-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-400 dark:text-sky-300">
              {ownKey ? 'Manage key' : 'Use your own key'}
            </Link>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
