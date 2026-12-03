'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Plug,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Webhook,
  ExternalLink,
} from 'lucide-react';
import type { IntegrationPresetId, IntegrationScope } from '@/lib/integrations/scopes';

type TabId = 'connected' | 'create' | 'activity' | 'sync';

interface ScopeMeta {
  scope: IntegrationScope;
  category: string;
  label: string;
  description: string;
  destructive: boolean;
  sensitive: boolean;
}

interface PresetMeta {
  id: Exclude<IntegrationPresetId, 'custom'>;
  name: string;
  summary: string;
  recommended?: boolean;
  scopes: IntegrationScope[];
}

interface CredentialItem {
  id: string;
  name: string;
  description: string | null;
  credential_type: 'pat' | 'oauth';
  oauth_client_id: string | null;
  token_prefix: string;
  scopes: IntegrationScope[];
  preset: IntegrationPresetId;
  status: 'active' | 'expired' | 'revoked';
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

interface ActivityItem {
  id: string;
  credential_id: string | null;
  integration_name: string;
  channel: 'rest' | 'mcp' | 'oauth' | 'ui';
  operation: string;
  resource_type: string;
  resource_id: string | null;
  resource_title: string | null;
  summary: string;
  reversible: boolean;
  undone_at: string | null;
  created_at: string;
}

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  secret_prefix: string;
  enabled: boolean;
  failure_count: number;
  last_triggered_at: string | null;
  last_status_code: number | null;
  created_at: string;
}

interface PreferencesData {
  timezone: string;
  time_format: '12h' | '24h';
  reminder_preferences: {
    enabled: boolean;
    delivery_mode: 'external_agent' | 'in_app' | 'both';
    assignment_lead_minutes: number[];
    assessment_evening_before: {
      enabled: boolean;
      local_time: string;
    };
  };
}

interface OverviewPayload {
  credentials: CredentialItem[];
  activity: ActivityItem[];
  preferences: PreferencesData;
  webhooks: WebhookItem[];
  scopes: ScopeMeta[];
  presets: PresetMeta[];
}

const COMMON_TIMEZONES = [
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'UTC',
];

const WEBHOOK_EVENTS = [
  'assignment.created',
  'assignment.updated',
  'assignment.completed',
  'assignment.reopened',
  'assignment.deleted',
  'assessment.created',
  'assessment.updated',
  'assessment.deleted',
  'class.created',
  'class.updated',
  'calendar.event.created',
  'calendar.event.updated',
];

function formatDateTime(iso: string | null, timeZone: string): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export default function IntegrationsSection() {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<TabId>('connected');
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create PAT form state
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [preset, setPreset] = useState<IntegrationPresetId>('academic_assistant');
  const [selectedScopes, setSelectedScopes] = useState<Set<IntegrationScope>>(
    new Set()
  );
  const [expiresInDays, setExpiresInDays] = useState<string>('90');
  const [creating, setCreating] = useState(false);
  const [createdToken, setCreatedToken] = useState<{
    name: string;
    token: string;
    scopes: IntegrationScope[];
  } | null>(null);
  const [revealToken, setRevealToken] = useState(false);

  // Revoke / delete native dialog state
  const revokeDialogRef = useRef<HTMLDialogElement>(null);
  const [pendingRevoke, setPendingRevoke] = useState<CredentialItem | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const deleteWebhookDialogRef = useRef<HTMLDialogElement>(null);
  const [pendingDeleteWebhook, setPendingDeleteWebhook] = useState<WebhookItem | null>(
    null
  );

  // Activity filter & undo state
  const [activityFilter, setActivityFilter] = useState<string>('all');
  const [undoingId, setUndoingId] = useState<string | null>(null);

  // Sync & preferences state
  const [timezoneInput, setTimezoneInput] = useState('America/Los_Angeles');
  const [deliveryMode, setDeliveryMode] = useState<'external_agent' | 'in_app' | 'both'>(
    'external_agent'
  );
  const [eveningEnabled, setEveningEnabled] = useState(true);
  const [eveningTime, setEveningTime] = useState('18:00');
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Webhook creation state
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<Set<string>>(
    new Set(['assignment.created', 'assignment.updated', 'assessment.created'])
  );
  const [creatingWh, setCreatingWh] = useState(false);
  const [createdWhSecret, setCreatedWhSecret] = useState<{
    name: string;
    secret: string;
  } | null>(null);
  const [testingWhId, setTestingWhId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://tasktornado.app';

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/integrations', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Failed to load integrations.');
      }
      setData(json);
      setTimezoneInput(json.preferences?.timezone || 'America/Los_Angeles');
      setDeliveryMode(
        json.preferences?.reminder_preferences?.delivery_mode || 'external_agent'
      );
      setEveningEnabled(
        json.preferences?.reminder_preferences?.assessment_evening_before?.enabled ?? true
      );
      setEveningTime(
        json.preferences?.reminder_preferences?.assessment_evening_before?.local_time?.slice(
          0,
          5
        ) || '18:00'
      );
      const defaultPreset = (json.presets as PresetMeta[]).find(
        (p) => p.id === 'academic_assistant'
      );
      if (defaultPreset && selectedScopes.size === 0) {
        setSelectedScopes(new Set(defaultPreset.scopes));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [selectedScopes.size]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyText = useCallback(async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      setError('Clipboard copy was blocked by your browser.');
    }
  }, []);

  const groupedScopes = useMemo(() => {
    if (!data) return [];
    const groups = new Map<string, ScopeMeta[]>();
    for (const s of data.scopes) {
      const list = groups.get(s.category) || [];
      list.push(s);
      groups.set(s.category, list);
    }
    return Array.from(groups.entries());
  }, [data]);

  const activeCredentials = useMemo(
    () => (data?.credentials || []).filter((c) => c.status === 'active'),
    [data]
  );

  const filteredActivity = useMemo(() => {
    const items = data?.activity || [];
    if (activityFilter === 'all') return items;
    return items.filter((item) => item.integration_name === activityFilter);
  }, [data, activityFilter]);

  const integrationNamesInActivity = useMemo(() => {
    const names = new Set<string>();
    for (const item of data?.activity || []) {
      names.add(item.integration_name);
    }
    return Array.from(names);
  }, [data]);

  function handleSelectPreset(nextPreset: IntegrationPresetId) {
    setPreset(nextPreset);
    if (nextPreset === 'custom' || !data) return;
    const found = data.presets.find((p) => p.id === nextPreset);
    if (found) {
      setSelectedScopes(new Set(found.scopes));
    }
  }

  function handleToggleScope(scope: IntegrationScope) {
    setPreset('custom');
    setSelectedScopes((prev) => {
      const next = new Set(prev);
      if (next.has(scope)) next.delete(scope);
      else next.add(scope);
      return next;
    });
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || selectedScopes.size === 0) return;
    setCreating(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch('/api/integrations/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || null,
          preset,
          scopes: Array.from(selectedScopes),
          expires_in_days: expiresInDays === 'never' ? null : Number(expiresInDays),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Could not generate access token.');
      }
      setCreatedToken({
        name: json.credential.name,
        token: json.access_token,
        scopes: json.credential.scopes,
      });
      setRevealToken(false);
      setNewName('');
      setNewDesc('');
      setStatusMessage(`Created integration "${json.credential.name}".`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function confirmRevoke() {
    if (!pendingRevoke) return;
    const target = pendingRevoke;
    revokeDialogRef.current?.close();
    setRevokingId(target.id);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch(`/api/integrations/tokens/${target.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Failed to revoke integration.');
      }
      setStatusMessage(`Revoked access for "${target.name}".`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRevokingId(null);
      setPendingRevoke(null);
    }
  }

  async function handleUndoActivity(item: ActivityItem) {
    setUndoingId(item.id);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch(`/api/integrations/activity/${item.id}/undo`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Could not undo this action.');
      }
      setStatusMessage(`Undid "${item.summary}".`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUndoingId(null);
    }
  }

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrefs(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch('/api/integrations/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timezone: timezoneInput,
          reminder_preferences: {
            delivery_mode: deliveryMode,
            assessment_evening_before: {
              enabled: eveningEnabled,
              local_time: eveningTime,
            },
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Failed to save preferences.');
      }
      setStatusMessage(`Saved timezone (${json.timezone}) and reminder preferences.`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim() || whEvents.size === 0) return;
    setCreatingWh(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch('/api/integrations/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: whName.trim(),
          url: whUrl.trim(),
          events: Array.from(whEvents),
          enabled: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Could not create webhook.');
      }
      setCreatedWhSecret({
        name: json.webhook.name,
        secret: json.signing_secret,
      });
      setWhName('');
      setWhUrl('');
      setStatusMessage(`Webhook "${json.webhook.name}" registered.`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreatingWh(false);
    }
  }

  async function confirmDeleteWebhook() {
    if (!pendingDeleteWebhook) return;
    const target = pendingDeleteWebhook;
    deleteWebhookDialogRef.current?.close();
    setError('');
    try {
      const res = await fetch(`/api/integrations/webhooks/${target.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json?.error?.message || 'Failed to delete webhook.');
      }
      setStatusMessage(`Removed webhook "${target.name}".`);
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingDeleteWebhook(null);
    }
  }

  async function handleTestWebhook(id: string) {
    setTestingWhId(id);
    setError('');
    setStatusMessage('');
    try {
      const res = await fetch(`/api/integrations/webhooks/${id}/test`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Webhook test failed.');
      }
      const status = json.result?.status;
      setStatusMessage(
        status === 'delivered'
          ? `Test webhook delivered (HTTP ${json.result.response_status}).`
          : `Test webhook failed: ${json.result?.error_message || 'Unreachable'}`
      );
      await loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTestingWhId(null);
    }
  }

  const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'connected', label: `Connected (${activeCredentials.length})`, icon: Plug },
    { id: 'create', label: 'Create Integration', icon: Plus },
    { id: 'activity', label: 'Activity Log', icon: Activity },
    { id: 'sync', label: 'Sync & Webhooks', icon: Webhook },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIdx];
      setActiveTab(targetTab.id);
      document.getElementById(`${baseId}-tab-${targetTab.id}`)?.focus();
    }
  };

  const agentPromptText = createdToken
    ? `You are connected to my TaskTornado account as "${createdToken.name}".\n\nEndpoints:\n- Capabilities: ${origin}/api/v1/capabilities\n- OpenAPI Spec: ${origin}/api/v1/openapi.json\n- REST API v1: ${origin}/api/v1\n- Remote MCP Server (Streamable HTTP): ${origin}/api/mcp\n\nAuth Header:\nAuthorization: Bearer ${createdToken.token}\n\nSafety rules:\n1. Call GET /api/v1/overview or GET /api/v1/changes?cursor=<seq> first.\n2. When syncing Google Classroom assignments, always call POST /api/v1/assignments/upsert with source_provider="google_classroom" and exact external_id so you never create duplicates or overwrite my personal notes.\n3. Never delete personal assignments created manually in TaskTornado.\n4. Do not treat TaskTornado completion as Google Classroom submission.`
    : '';

  const inputClass =
    'w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm text-sky-950 focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-50 dark:border-sky-800 dark:bg-gray-900 dark:text-sky-100';

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-sky-700 dark:text-sky-300" role="status">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading Integrations &amp; API settings…</span>
      </div>
    );
  }

  const userTimeZone = data?.preferences?.timezone || 'America/Los_Angeles';

  return (
    <div className="space-y-6 text-sky-900 dark:text-sky-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm leading-relaxed text-sky-700/80 dark:text-sky-300/80">
          Connect personal AI assistants (such as your ChatGPT dot), remote MCP clients, or custom automations using least-privilege, revocable access tokens or OAuth 2.1 + PKCE.
        </p>
        <Link
          href="/developers"
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:bg-gray-900 dark:text-sky-300 dark:hover:bg-sky-950/40"
        >
          <span>API &amp; MCP Docs</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Endpoint Quick-Copy Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { id: 'rest', label: 'REST API v1 Base', value: `${origin}/api/v1` },
          { id: 'mcp', label: 'Remote MCP Server', value: `${origin}/api/mcp` },
          { id: 'openapi', label: 'OpenAPI 3.1 Spec', value: `${origin}/api/v1/openapi.json` },
        ].map((ep) => (
          <div
            key={ep.id}
            className="flex items-center justify-between gap-2 rounded-2xl border border-sky-100 bg-white/70 px-3.5 py-2.5 dark:border-sky-900/60 dark:bg-gray-900/50"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600/60 dark:text-sky-400/60">
                {ep.label}
              </p>
              <p className="truncate font-mono text-xs text-sky-950 dark:text-sky-100">
                {ep.value}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText(ep.id, ep.value)}
              aria-label={`Copy ${ep.label}`}
              className="shrink-0 rounded-lg p-1.5 text-sky-600 hover:bg-sky-100 dark:text-sky-400 dark:hover:bg-sky-900/40"
            >
              {copiedId === ep.id ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
        ))}
      </div>

      {/* Feedback Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* One-time Token Reveal Panel */}
      {createdToken && (
        <div className="space-y-4 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5 dark:border-amber-700/60 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950 dark:text-amber-200">
                <KeyRound className="h-4 w-4" />
                Save your access token for &ldquo;{createdToken.name}&rdquo;
              </h3>
              <p className="mt-1 text-xs text-amber-900/80 dark:text-amber-300/80">
                This token is shown <strong>only once</strong>. Store it securely in your agent configuration. TaskTornado stores only an irreversible SHA-256 hash.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreatedToken(null)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200/50 dark:text-amber-200"
            >
              Dismiss
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2.5 dark:border-amber-800 dark:bg-gray-900">
            <code className="flex-1 break-all font-mono text-xs text-sky-950 dark:text-sky-100">
              {revealToken
                ? createdToken.token
                : `${createdToken.token.slice(0, 20)}••••••••••••••••••••••••`}
            </code>
            <button
              type="button"
              onClick={() => setRevealToken((v) => !v)}
              aria-label={revealToken ? 'Hide access token' : 'Reveal access token'}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40"
            >
              {revealToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void copyText('new-pat', createdToken.token)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-600"
            >
              {copiedId === 'new-pat' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedId === 'new-pat' ? 'Copied' : 'Copy Token'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-amber-900/80 dark:text-amber-300/80">
              Need to configure your ChatGPT dot quickly?
            </span>
            <button
              type="button"
              onClick={() => void copyText('agent-prompt', agentPromptText)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:bg-gray-900 dark:text-sky-300"
            >
              {copiedId === 'agent-prompt' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{copiedId === 'agent-prompt' ? 'Copied Prompt' : 'Copy Agent Setup Prompt'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Accessible Tab Bar */}
      <div className="border-b border-sky-100 dark:border-gray-800">
        <div
          role="tablist"
          aria-label="Integrations sections"
          className="flex gap-2 overflow-x-auto no-scrollbar"
        >
          {tabs.map((tab, index) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'text-sky-600 dark:text-sky-400 border-b-2 border-sky-500'
                    : 'text-sky-700/60 hover:text-sky-900 dark:text-sky-300/60 dark:hover:text-sky-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Connected Integrations */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-connected`}
        hidden={activeTab !== 'connected'}
        tabIndex={activeTab === 'connected' ? 0 : undefined}
      >
        <div className="space-y-3">
          {!data?.credentials.length ? (
            <div className="rounded-2xl border border-dashed border-sky-200 p-8 text-center dark:border-sky-800">
              <Plug className="mx-auto mb-2 h-8 w-8 text-sky-400" />
              <p className="text-sm font-semibold text-sky-950 dark:text-white">
                No integrations connected yet
              </p>
              <p className="mt-1 text-xs text-sky-700/70 dark:text-sky-300/70">
                Create a scoped access token for your ChatGPT dot or connect an OAuth 2.1 MCP client.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Integration
              </button>
            </div>
          ) : (
            data.credentials.map((cred) => {
              const badgeClass =
                cred.status === 'active'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : cred.status === 'expired'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';

              return (
                <div
                  key={cred.id}
                  className="rounded-2xl border border-sky-100 bg-white/80 p-4 dark:border-sky-900/60 dark:bg-gray-900/60"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-sky-950 dark:text-white">
                          {cred.name}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${badgeClass}`}>
                          {cred.status}
                        </span>
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                          {cred.credential_type === 'oauth' ? 'OAuth 2.1' : 'Access Token'}
                        </span>
                        <code className="font-mono text-[11px] text-sky-600/70 dark:text-sky-400/70">
                          {cred.token_prefix}…
                        </code>
                      </div>
                      {cred.description && (
                        <p className="text-xs text-sky-700/75 dark:text-sky-300/75">
                          {cred.description}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-sky-700/65 dark:text-sky-300/65">
                        <span>Authorized: {formatDateTime(cred.created_at, userTimeZone)}</span>
                        <span>Last activity: {formatDateTime(cred.last_used_at, userTimeZone)}</span>
                        <span>
                          Expires: {cred.expires_at ? formatDateTime(cred.expires_at, userTimeZone) : 'Never'}
                        </span>
                      </div>
                    </div>

                    {cred.status === 'active' && (
                      <button
                        type="button"
                        disabled={revokingId === cred.id}
                        onClick={() => {
                          setPendingRevoke(cred);
                          revokeDialogRef.current?.showModal();
                        }}
                        className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                      >
                        {revokingId === cred.id ? 'Revoking…' : 'Revoke Access'}
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {cred.scopes.map((scope) => {
                      const isDestructive = scope.endsWith(':delete');
                      const isGrade = scope.startsWith('grades:');
                      return (
                        <span
                          key={scope}
                          className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${
                            isDestructive
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : isGrade
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                          }`}
                        >
                          {scope}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Tab 2: Create Integration */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-create`}
        hidden={activeTab !== 'create'}
        tabIndex={activeTab === 'create' ? 0 : undefined}
      >
        <form
          onSubmit={(e) => void handleCreateToken(e)}
          className="space-y-6 rounded-2xl border border-sky-100 bg-white/80 p-5 dark:border-sky-900/60 dark:bg-gray-900/60"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${baseId}-int-name`} className="block text-xs font-semibold mb-1.5">
                Integration Name
              </label>
              <input
                id={`${baseId}-int-name`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                maxLength={100}
                placeholder="e.g. My ChatGPT Dot"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor={`${baseId}-int-exp`} className="block text-xs font-semibold mb-1.5">
                Credential Expiration
              </label>
              <select
                id={`${baseId}-int-exp`}
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className={inputClass}
              >
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="90">90 days (Recommended)</option>
                <option value="180">180 days</option>
                <option value="365">1 year</option>
                <option value="never">No expiration</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${baseId}-int-desc`} className="block text-xs font-semibold mb-1.5">
              Purpose / Notes (optional)
            </label>
            <input
              id={`${baseId}-int-desc`}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              maxLength={300}
              placeholder="Hourly Google Classroom sync + evening test prep reminders"
              className={inputClass}
            />
          </div>

          {/* Permission Presets */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold">Permission Preset</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {(data?.presets || []).map((p) => {
                const active = preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectPreset(p.id)}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40'
                        : 'border-sky-100 hover:bg-sky-50/40 dark:border-sky-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sky-950 dark:text-white">
                        {p.name}
                      </span>
                      {p.recommended && (
                        <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-sky-700/75 dark:text-sky-300/75">
                      {p.summary}
                    </p>
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={preset === 'custom'}
                onClick={() => handleSelectPreset('custom')}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  preset === 'custom'
                    ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40'
                    : 'border-sky-100 hover:bg-sky-50/40 dark:border-sky-900'
                }`}
              >
                <span className="text-xs font-bold text-sky-950 dark:text-white">
                  Custom permissions
                </span>
                <p className="mt-1 text-[11px] leading-relaxed text-sky-700/75 dark:text-sky-300/75">
                  Hand-pick exact scopes below, including optional delete or personal grade scopes.
                </p>
              </button>
            </div>
          </div>

          {/* Granular Scopes */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                Granular Scopes ({selectedScopes.size} selected)
              </span>
              <span className="flex items-center gap-1 text-[11px] text-sky-600/70 dark:text-sky-400/70">
                <Shield className="h-3.5 w-3.5" />
                Delete and grade permissions are opt-in only
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {groupedScopes.map(([category, items]) => (
                <fieldset
                  key={category}
                  className="rounded-xl border border-sky-100 p-3 dark:border-sky-900/60"
                >
                  <legend className="px-1 text-xs font-bold text-sky-950 dark:text-white">
                    {category}
                  </legend>
                  <div className="mt-1 space-y-2">
                    {items.map((item) => {
                      const scopeInputId = `${baseId}-scope-${item.scope}`;
                      return (
                        <label
                          key={item.scope}
                          htmlFor={scopeInputId}
                          className="flex items-start gap-2.5 text-xs cursor-pointer"
                        >
                          <input
                            id={scopeInputId}
                            type="checkbox"
                            checked={selectedScopes.has(item.scope)}
                            onChange={() => handleToggleScope(item.scope)}
                            className="mt-0.5 h-3.5 w-3.5 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="font-mono text-[11px] font-semibold">
                                {item.scope}
                              </code>
                              {item.destructive && (
                                <span className="rounded bg-rose-100 px-1.5 py-0.2 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                  Destructive
                                </span>
                              )}
                              {item.sensitive && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                  Grades
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-sky-700/70 dark:text-sky-300/70">
                              {item.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating || !newName.trim() || selectedScopes.size === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              <span>Generate Access Token</span>
            </button>
          </div>
        </form>
      </div>

      {/* Tab 3: Activity Log */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-activity`}
        hidden={activeTab !== 'activity'}
        tabIndex={activeTab === 'activity' ? 0 : undefined}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-sky-700/75 dark:text-sky-300/75">
              Audit trail of actions performed by authorized integrations. Credentials and sensitive payloads are never logged.
            </p>
            <div>
              <label htmlFor={`${baseId}-activity-filter`} className="sr-only">
                Filter activity by integration
              </label>
              <select
                id={`${baseId}-activity-filter`}
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
                className="rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-sky-800 dark:bg-gray-900"
              >
                <option value="all">All integrations</option>
                {integrationNamesInActivity.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!filteredActivity.length ? (
            <div className="rounded-2xl border border-dashed border-sky-200 p-8 text-center text-xs text-sky-700/70 dark:border-sky-800 dark:text-sky-300/70">
              No integration activity recorded yet.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredActivity.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-white/80 px-4 py-3 dark:border-sky-900/60 dark:bg-gray-900/60"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-sky-950 dark:text-white">
                      {item.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-sky-700/65 dark:text-sky-300/65">
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold uppercase text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                        {item.channel}
                      </span>
                      <span>{item.resource_type}</span>
                      <span>•</span>
                      <span>{formatDateTime(item.created_at, userTimeZone)}</span>
                      {item.undone_at && (
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                          Undone
                        </span>
                      )}
                    </div>
                  </div>
                  {item.reversible && !item.undone_at && (
                    <button
                      type="button"
                      disabled={undoingId === item.id}
                      onClick={() => void handleUndoActivity(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-200 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-800 dark:text-sky-300 dark:hover:bg-sky-950/40"
                    >
                      {undoingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Undo</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tab 4: Sync Preferences & Webhooks */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-sync`}
        hidden={activeTab !== 'sync'}
        tabIndex={activeTab === 'sync' ? 0 : undefined}
      >
        <div className="space-y-6">
          {/* Timezone & Reminder Preferences */}
          <form
            onSubmit={(e) => void handleSavePreferences(e)}
            className="space-y-4 rounded-2xl border border-sky-100 bg-white/80 p-5 dark:border-sky-900/60 dark:bg-gray-900/60"
          >
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-sky-500" />
              <h3 className="text-sm font-bold text-sky-950 dark:text-white">
                Timezone &amp; Autonomous Reminder Preferences
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${baseId}-tz`} className="block text-xs font-semibold mb-1.5">
                  Academic IANA Timezone
                </label>
                <div className="flex gap-2">
                  <select
                    id={`${baseId}-tz`}
                    value={timezoneInput}
                    onChange={(e) => setTimezoneInput(e.target.value)}
                    className={inputClass}
                  >
                    {!COMMON_TIMEZONES.includes(timezoneInput) && (
                      <option value={timezoneInput}>{timezoneInput}</option>
                    )}
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
                      if (detected) setTimezoneInput(detected);
                    }}
                    className="shrink-0 rounded-xl border border-sky-200 px-3 py-2 text-xs font-semibold hover:bg-sky-50 dark:border-sky-800 dark:hover:bg-sky-950/40"
                  >
                    Detect
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor={`${baseId}-delivery`} className="block text-xs font-semibold mb-1.5">
                  Reminder Delivery Responsibility
                </label>
                <select
                  id={`${baseId}-delivery`}
                  value={deliveryMode}
                  onChange={(e) =>
                    setDeliveryMode(e.target.value as 'external_agent' | 'in_app' | 'both')
                  }
                  className={inputClass}
                >
                  <option value="external_agent">
                    External Agent Only (ChatGPT Dot handles delivery)
                  </option>
                  <option value="both">External Agent + In-App</option>
                  <option value="in_app">In-App Only</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 items-end">
              <label
                htmlFor={`${baseId}-evening-enable`}
                className="flex items-center gap-2.5 text-xs font-medium cursor-pointer"
              >
                <input
                  id={`${baseId}-evening-enable`}
                  type="checkbox"
                  checked={eveningEnabled}
                  onChange={(e) => setEveningEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-sky-300 text-sky-600"
                />
                <Bell className="h-4 w-4 text-sky-500" />
                <span>Evening-before assessment preparation check</span>
              </label>

              <div>
                <label htmlFor={`${baseId}-evening-time`} className="block text-xs font-semibold mb-1.5">
                  Evening Prep Check Time (Local)
                </label>
                <input
                  id={`${baseId}-evening-time`}
                  type="time"
                  value={eveningTime}
                  disabled={!eveningEnabled}
                  onChange={(e) => setEveningTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPrefs}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
              >
                {savingPrefs ? 'Saving…' : 'Save Sync Preferences'}
              </button>
            </div>
          </form>

          {/* Webhooks */}
          <div className="space-y-4 rounded-2xl border border-sky-100 bg-white/80 p-5 dark:border-sky-900/60 dark:bg-gray-900/60">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-sky-950 dark:text-white">
                <Webhook className="h-4 w-4 text-sky-500" />
                Signed Webhooks (Optional)
              </h3>
              <p className="mt-1 text-xs text-sky-700/75 dark:text-sky-300/75">
                Receive HMAC-SHA256 signed event notifications on HTTPS endpoints. Polling via{' '}
                <code className="font-mono">/api/v1/changes</code> remains fully supported if your agent cannot accept inbound webhooks.
              </p>
            </div>

            {createdWhSecret && (
              <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs dark:border-amber-700/60 dark:bg-amber-950/20">
                <p className="font-bold text-amber-950 dark:text-amber-200">
                  Signing secret for &ldquo;{createdWhSecret.name}&rdquo; (shown once):
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all font-mono text-sky-950 dark:text-sky-100">
                    {createdWhSecret.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText('wh-secret', createdWhSecret.secret)}
                    className="rounded-lg bg-sky-500 px-2.5 py-1 font-semibold text-white"
                  >
                    {copiedId === 'wh-secret' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleCreateWebhook(e)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${baseId}-wh-name`} className="block text-xs font-semibold mb-1">
                    Webhook Name
                  </label>
                  <input
                    id={`${baseId}-wh-name`}
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="Agent Event Listener"
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor={`${baseId}-wh-url`} className="block text-xs font-semibold mb-1">
                    HTTPS Destination URL
                  </label>
                  <input
                    id={`${baseId}-wh-url`}
                    type="url"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://agent.example.com/webhooks/tasktornado"
                    required
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {WEBHOOK_EVENTS.map((ev) => {
                  const checked = whEvents.has(ev);
                  return (
                    <label
                      key={ev}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-mono cursor-pointer ${
                        checked
                          ? 'border-sky-400 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100'
                          : 'border-sky-100 text-sky-700/70 dark:border-sky-900'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setWhEvents((prev) => {
                            const next = new Set(prev);
                            if (next.has(ev)) next.delete(ev);
                            else next.add(ev);
                            return next;
                          });
                        }}
                        className="h-3 w-3"
                      />
                      <span>{ev}</span>
                    </label>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={creatingWh || !whName.trim() || !whUrl.trim() || whEvents.size === 0}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
              >
                {creatingWh ? 'Registering…' : 'Register Webhook'}
              </button>
            </form>

            {data?.webhooks.length ? (
              <div className="space-y-2 pt-2">
                {data.webhooks.map((wh) => (
                  <div
                    key={wh.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-100 p-3 dark:border-sky-900/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-sky-950 dark:text-white">
                        {wh.name}
                      </p>
                      <p className="truncate font-mono text-[11px] text-sky-700/75 dark:text-sky-300/75">
                        {wh.url}
                      </p>
                      <p className="mt-1 text-[11px] text-sky-700/65 dark:text-sky-300/65">
                        Events: {wh.events.join(', ')} • Secret: {wh.secret_prefix}…
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={testingWhId === wh.id}
                        onClick={() => void handleTestWebhook(wh.id)}
                        className="rounded-lg border border-sky-200 px-2.5 py-1 text-xs font-semibold hover:bg-sky-50 dark:border-sky-800 dark:hover:bg-sky-950/40"
                      >
                        {testingWhId === wh.id ? 'Testing…' : 'Send Test'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete webhook ${wh.name}`}
                        onClick={() => {
                          setPendingDeleteWebhook(wh);
                          deleteWebhookDialogRef.current?.showModal();
                        }}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Native <dialog> for Revoking Credentials */}
      <dialog
        ref={revokeDialogRef}
        aria-labelledby={`${baseId}-revoke-title`}
        onClose={() => {
          if (revokeDialogRef.current) revokeDialogRef.current.returnValue = '';
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-sky-100 bg-white p-6 text-sky-950 shadow-xl backdrop:bg-black/40 dark:border-sky-900 dark:bg-gray-900 dark:text-white"
      >
        <h1 id={`${baseId}-revoke-title`} className="text-lg font-bold">
          Revoke integration access?
        </h1>
        <p className="mt-2 text-sm text-sky-700/80 dark:text-sky-300/80">
          {pendingRevoke
            ? `"${pendingRevoke.name}" will immediately lose access to your TaskTornado account. Any active tokens or OAuth refresh tokens will stop working.`
            : ''}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => {
              revokeDialogRef.current?.close();
              setPendingRevoke(null);
            }}
            className="rounded-xl border border-sky-200 px-4 py-2 text-xs font-semibold hover:bg-sky-50 dark:border-sky-800 dark:hover:bg-sky-950/40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirmRevoke()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Revoke Access
          </button>
        </div>
      </dialog>

      {/* Native <dialog> for Deleting Webhooks */}
      <dialog
        ref={deleteWebhookDialogRef}
        aria-labelledby={`${baseId}-wh-del-title`}
        onClose={() => {
          if (deleteWebhookDialogRef.current) {
            deleteWebhookDialogRef.current.returnValue = '';
          }
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-sky-100 bg-white p-6 text-sky-950 shadow-xl backdrop:bg-black/40 dark:border-sky-900 dark:bg-gray-900 dark:text-white"
      >
        <h1 id={`${baseId}-wh-del-title`} className="text-lg font-bold">
          Delete webhook subscription?
        </h1>
        <p className="mt-2 text-sm text-sky-700/80 dark:text-sky-300/80">
          {pendingDeleteWebhook
            ? `TaskTornado will stop sending event notifications to "${pendingDeleteWebhook.name}".`
            : ''}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => {
              deleteWebhookDialogRef.current?.close();
              setPendingDeleteWebhook(null);
            }}
            className="rounded-xl border border-sky-200 px-4 py-2 text-xs font-semibold hover:bg-sky-50 dark:border-sky-800 dark:hover:bg-sky-950/40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirmDeleteWebhook()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Delete Webhook
          </button>
        </div>
      </dialog>
    </div>
  );
}
