'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck, AlertTriangle, CheckCircle2, Loader2, ExternalLink } from 'lucide-react';
import { useRequireAuth } from '@/hooks/use-require-auth';

interface ScopeInfo {
  scope: string;
  category: string;
  label: string;
  description: string;
  destructive: boolean;
  sensitive: boolean;
}

interface ConsentInfo {
  client: {
    client_id: string;
    client_name: string;
    client_uri?: string | null;
  };
  scopes: ScopeInfo[];
  resource?: string | null;
}

export default function OAuthAuthorizePage() {
  const { authenticated } = useRequireAuth();
  const searchParams = useSearchParams();
  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/oauth/authorize?${searchParams.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || 'Invalid authorization request.');
        }
        if (!active) return;
        setInfo(data);
        setSelectedScopes(new Set(data.scopes.map((s: ScopeInfo) => s.scope)));
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [authenticated, searchParams]);

  async function submitDecision(decision: 'approve' | 'deny') {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: searchParams.get('client_id'),
          redirect_uri: searchParams.get('redirect_uri'),
          response_type: searchParams.get('response_type') || 'code',
          scopes: Array.from(selectedScopes),
          code_challenge: searchParams.get('code_challenge'),
          code_challenge_method: searchParams.get('code_challenge_method') || 'S256',
          resource: searchParams.get('resource'),
          state: searchParams.get('state') || undefined,
          decision,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Authorization failed.');
      }
      window.location.href = data.redirect_to;
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  if (!authenticated) return null;

  return (
    <div className="min-h-screen bg-[#fffaf4] dark:bg-gray-950 px-4 pt-28 pb-16">
      <div className="mx-auto max-w-xl rounded-3xl border border-sky-100 bg-white/90 p-6 shadow-sm dark:border-sky-900/50 dark:bg-gray-900/90 sm:p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-sky-950 dark:text-white">
              Authorize Integration Access
            </h1>
            <p className="text-xs text-sky-700/70 dark:text-sky-300/70">
              OAuth 2.1 + PKCE Scoped Access Request
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-sky-700 dark:text-sky-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Verifying client request…</span>
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
            {error}
          </div>
        ) : info ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-sky-950/30">
              <p className="text-sm font-semibold text-sky-950 dark:text-white">
                {info.client.client_name}
              </p>
              <p className="mt-1 text-xs text-sky-700/80 dark:text-sky-300/80">
                wants permission to access your TaskTornado account. You can adjust scopes below and revoke access anytime in Settings.
              </p>
              {info.client.client_uri && (
                <a
                  href={info.client.client_uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-sky-600 underline dark:text-sky-400"
                >
                  {info.client.client_uri}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-700/70 dark:text-sky-300/70">
                Requested Permissions
              </p>
              <div className="space-y-2">
                {info.scopes.map((item) => {
                  const checked = selectedScopes.has(item.scope);
                  return (
                    <label
                      key={item.scope}
                      className="flex items-start gap-3 rounded-xl border border-sky-100 p-3 hover:bg-sky-50/40 dark:border-sky-900/50 dark:hover:bg-sky-950/20 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedScopes((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.scope)) next.delete(item.scope);
                            else next.add(item.scope);
                            return next;
                          });
                        }}
                        className="mt-1 h-4 w-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                      />
                      <div className="flex-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sky-950 dark:text-white">
                            {item.label}
                          </span>
                          <code className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                            {item.scope}
                          </code>
                          {item.destructive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              <AlertTriangle className="h-3 w-3" /> Destructive
                            </span>
                          )}
                          {item.sensitive && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Grades
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-sky-700/75 dark:text-sky-300/75">
                          {item.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision('deny')}
                className="rounded-xl border border-sky-200 px-4 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40"
              >
                Deny
              </button>
              <button
                type="button"
                disabled={submitting || selectedScopes.size === 0}
                onClick={() => void submitDecision('approve')}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Approve Access
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
