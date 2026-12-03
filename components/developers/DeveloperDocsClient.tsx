'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  KeyRound,
  Lock,
  Plug,
  RefreshCw,
  Shield,
  Sparkles,
  Terminal,
  Webhook,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { INTEGRATION_PRESETS, SCOPE_DEFINITIONS } from '@/lib/integrations/scopes';
import { MCP_TOOLS } from '@/lib/mcp/server';

type LangTab = 'curl' | 'typescript' | 'python';

const CODE_EXAMPLES: Record<
  'overview' | 'upsert' | 'changes' | 'mcp' | 'webhook',
  Record<LangTab, string>
> = {
  overview: {
    curl: `curl -sS https://tasktornado.app/api/v1/overview \\
  -H "Authorization: Bearer tt_pat_YOUR_TOKEN_HERE" \\
  -H "Accept: application/json"`,
    typescript: `const res = await fetch('https://tasktornado.app/api/v1/overview?days_ahead=14', {
  headers: {
    Authorization: \`Bearer \${process.env.TASKTORNADO_TOKEN}\`,
  },
});
const overview = await res.json();
console.log(overview.counts, overview.tomorrow_assessments);`,
    python: `import os, requests

res = requests.get(
    "https://tasktornado.app/api/v1/overview",
    params={"days_ahead": 14},
    headers={"Authorization": f"Bearer {os.environ['TASKTORNADO_TOKEN']}"},
    timeout=15,
)
res.raise_for_status()
overview = res.json()
print(overview["counts"])`,
  },
  upsert: {
    curl: `curl -sS -X POST https://tasktornado.app/api/v1/assignments/upsert \\
  -H "Authorization: Bearer tt_pat_YOUR_TOKEN_HERE" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: gcr-sync-coursework-987654" \\
  -d '{
    "source_provider": "google_classroom",
    "external_id": "coursework_987654",
    "external_course_id": "course_12345",
    "class_name": "AP Precalculus",
    "title": "Unit 2 Review Worksheet",
    "due_date": "2026-12-17",
    "due_time": "12:35",
    "due_timezone": "America/Los_Angeles",
    "external_url": "https://classroom.google.com/c/12345/a/987654",
    "external_submission_status": "not_submitted"
  }'`,
    typescript: `const res = await fetch('https://tasktornado.app/api/v1/assignments/upsert', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.TASKTORNADO_TOKEN}\`,
    'Content-Type': 'application/json',
    'Idempotency-Key': 'gcr-sync-coursework-987654',
  },
  body: JSON.stringify({
    source_provider: 'google_classroom',
    external_id: 'coursework_987654',
    external_course_id: 'course_12345',
    class_name: 'AP Precalculus',
    title: 'Unit 2 Review Worksheet',
    due_date: '2026-12-17',
    due_time: '12:35',
    due_timezone: 'America/Los_Angeles',
    external_url: 'https://classroom.google.com/c/12345/a/987654',
    external_submission_status: 'not_submitted',
  }),
});
const result = await res.json();`,
    python: `import os, requests

res = requests.post(
    "https://tasktornado.app/api/v1/assignments/upsert",
    headers={
        "Authorization": f"Bearer {os.environ['TASKTORNADO_TOKEN']}",
        "Idempotency-Key": "gcr-sync-coursework-987654",
    },
    json={
        "source_provider": "google_classroom",
        "external_id": "coursework_987654",
        "external_course_id": "course_12345",
        "class_name": "AP Precalculus",
        "title": "Unit 2 Review Worksheet",
        "due_date": "2026-12-17",
        "due_time": "12:35",
        "due_timezone": "America/Los_Angeles",
        "external_url": "https://classroom.google.com/c/12345/a/987654",
        "external_submission_status": "not_submitted",
    },
    timeout=15,
)
res.raise_for_status()
print(res.json()["action"])`,
  },
  changes: {
    curl: `curl -sS "https://tasktornado.app/api/v1/changes?cursor=42&limit=100" \\
  -H "Authorization: Bearer tt_pat_YOUR_TOKEN_HERE"`,
    typescript: `const res = await fetch('https://tasktornado.app/api/v1/changes?cursor=42&limit=100', {
  headers: { Authorization: \`Bearer \${process.env.TASKTORNADO_TOKEN}\` },
});
const { changes, next_cursor, has_more } = await res.json();`,
    python: `res = requests.get(
    "https://tasktornado.app/api/v1/changes",
    params={"cursor": last_cursor, "limit": 100},
    headers={"Authorization": f"Bearer {os.environ['TASKTORNADO_TOKEN']}"},
    timeout=15,
).json()`,
  },
  mcp: {
    curl: `curl -sS -X POST https://tasktornado.app/api/mcp \\
  -H "Authorization: Bearer tt_pat_YOUR_TOKEN_HERE" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "get_academic_overview",
      "arguments": { "days_ahead": 14 }
    }
  }'`,
    typescript: `const res = await fetch('https://tasktornado.app/api/mcp', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.TASKTORNADO_TOKEN}\`,
    'Content-Type': 'application/json',
    'MCP-Protocol-Version': '2025-11-25',
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'get_academic_overview',
      arguments: { days_ahead: 14 },
    },
  }),
});`,
    python: `res = requests.post(
    "https://tasktornado.app/api/mcp",
    headers={
        "Authorization": f"Bearer {os.environ['TASKTORNADO_TOKEN']}",
        "MCP-Protocol-Version": "2025-11-25",
    },
    json={
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": "get_academic_overview", "arguments": {"days_ahead": 14}},
    },
    timeout=15,
)`,
  },
  webhook: {
    curl: `# Webhook requests include:
# X-TaskTornado-Event: assignment.updated
# X-TaskTornado-Event-Id: <uuid>
# X-TaskTornado-Timestamp: <unix_seconds>
# X-TaskTornado-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex>`,
    typescript: `import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyTaskTornadoWebhook(rawBody: string, sigHeader: string, secret: string) {
  const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.trim().split('=')));
  const ts = Number(parts.t);
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const expected = createHmac('sha256', secret).update(\`\${ts}.\${rawBody}\`).digest('hex');
  return timingSafeEqual(Buffer.from(parts.v1, 'hex'), Buffer.from(expected, 'hex'));
}`,
    python: `import hashlib, hmac, time

def verify_tasktornado_webhook(raw_body: str, sig_header: str, secret: str) -> bool:
    parts = dict(p.strip().split("=", 1) for p in sig_header.split(",") if "=" in p)
    ts = int(parts.get("t", "0"))
    if abs(time.time() - ts) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{ts}.{raw_body}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(parts.get("v1", ""), expected)`,
  },
};

const AGENT_REFERENCE_MARKDOWN = `# TaskTornado Autonomous Agent Reference

Base REST URL: https://tasktornado.app/api/v1
OpenAPI 3.1 Spec: https://tasktornado.app/api/v1/openapi.json
Capabilities Discovery: https://tasktornado.app/api/v1/capabilities
Remote MCP Endpoint (Streamable HTTP): https://tasktornado.app/api/mcp
OAuth Discovery: https://tasktornado.app/.well-known/oauth-authorization-server

## Authentication
Send your Personal Access Token or OAuth 2.1 access token as:
Authorization: Bearer <YOUR_TOKEN>

## Recommended Workflow
1. Bootstrap: Call GET /api/v1/overview (or MCP get_academic_overview) to obtain classes, incomplete assignments, urgency buckets, tomorrow assessments, calendar events, and sync_cursor.
2. Incremental Hourly Sync: Call GET /api/v1/changes?cursor=<sync_cursor> to see manual user edits, completions, or deletions since the last run.
3. External Coursework Sync (e.g. Google Classroom):
   - Always call POST /api/v1/assignments/upsert with source_provider, external_id, title, due_date (and optional due_time + due_timezone), and Idempotency-Key.
   - Repeated calls never duplicate items and automatically preserve personal_notes, subtasks, and pinned status.
   - Never delete personal assignments (source_provider = "manual" or external_id = null).
   - Never equate TaskTornado completed=true with LMS submission; track external_submission_status separately.
4. Assessments (ALPHA, BETA, exams, quizzes):
   - Use /api/v1/assessments (not assignments) so preparation reminders include topics, study_materials, review_guide_links, and preparation_status.
   - At 6 PM local time, query GET /api/v1/assessments?tomorrow=true for evening-before study briefings.
5. Timezone & Date Accuracy:
   - Use due_date="YYYY-MM-DD" alone for date-only deadlines (never attach midnight UTC).
   - Use due_date="YYYY-MM-DD" + due_time="HH:MM" + due_timezone="America/Los_Angeles" for exact timed deadlines (handles PST/PDT automatically).`;

export default function DeveloperDocsClient() {
  const [lang, setLang] = useState<LangTab>('curl');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copy(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
  }

  const renderCodeBlock = (key: keyof typeof CODE_EXAMPLES, title: string) => (
    <div className="rounded-2xl border border-sky-100 bg-white/90 overflow-hidden dark:border-sky-900/60 dark:bg-gray-900/80">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 px-4 py-2.5 dark:border-sky-900/60">
        <span className="text-xs font-bold text-sky-950 dark:text-white">{title}</span>
        <div className="flex items-center gap-1">
          {(['curl', 'typescript', 'python'] as LangTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setLang(tab)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                lang === tab
                  ? 'bg-sky-500 text-white'
                  : 'text-sky-700/70 hover:bg-sky-50 dark:text-sky-300/70 dark:hover:bg-sky-950/40'
              }`}
            >
              {tab === 'curl' ? 'cURL' : tab === 'typescript' ? 'TypeScript' : 'Python'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void copy(key, CODE_EXAMPLES[key][lang])}
            aria-label={`Copy ${title} code`}
            className="ml-1 rounded-lg p-1.5 text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40"
          >
            {copiedKey === key ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto bg-zinc-950 p-4 text-xs leading-relaxed text-sky-100">
        <code>{CODE_EXAMPLES[key][lang]}</code>
      </pre>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#fffaf4] dark:bg-gray-950 text-sky-950 dark:text-sky-100 pt-24 pb-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Hero */}
        <header className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
            <Code2 className="h-3.5 w-3.5" />
            <span>TaskTornado Developer &amp; Autonomous Agent Platform</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#275085] dark:text-sky-300 sm:text-5xl">
            Build Autonomous Academic Assistants on TaskTornado
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-sky-900/75 dark:text-sky-200/80">
            Versioned REST API (<code className="font-mono">/api/v1</code>), OAuth 2.1 with PKCE, scoped Personal Access Tokens, a remote Streamable HTTP MCP server (<code className="font-mono">/api/mcp</code>), incremental sync cursors, and HMAC-signed webhooks.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/settings#integrations"
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-600"
            >
              <Plug className="h-4 w-4" />
              Manage Integrations in Settings
            </Link>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-gray-900 dark:text-sky-200"
            >
              <BookOpen className="h-4 w-4" />
              OpenAPI 3.1 JSON
            </a>
            <a
              href="/api/v1/capabilities"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:bg-gray-900 dark:text-sky-200"
            >
              <Terminal className="h-4 w-4" />
              Machine Capabilities
            </a>
          </div>
        </header>

        {/* Authentication & Security */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <KeyRound className="h-5 w-5" />
            Authentication &amp; Authorization
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-sky-100 bg-white/80 p-5 dark:border-sky-900/60 dark:bg-gray-900/60 space-y-2">
              <h3 className="text-sm font-bold">1. Personal Access Tokens (PAT)</h3>
              <p className="text-xs leading-relaxed text-sky-800/80 dark:text-sky-200/80">
                Best for personal assistants (such as your ChatGPT dot) or scripts. Generate a <code className="font-mono">tt_pat_...</code> token in <Link href="/settings#integrations" className="underline">Settings &rarr; Integrations &amp; API</Link>. Tokens are displayed once, stored as SHA-256 hashes, support expiration, and are independently revocable.
              </p>
            </div>
            <div className="rounded-2xl border border-sky-100 bg-white/80 p-5 dark:border-sky-900/60 dark:bg-gray-900/60 space-y-2">
              <h3 className="text-sm font-bold">2. OAuth 2.1 + PKCE (S256)</h3>
              <p className="text-xs leading-relaxed text-sky-800/80 dark:text-sky-200/80">
                Best for multi-user third-party apps and MCP clients. Supports RFC 9728 Protected Resource discovery (<code className="font-mono">/.well-known/oauth-protected-resource</code>), RFC 8414 server metadata (<code className="font-mono">/.well-known/oauth-authorization-server</code>), RFC 7591 Dynamic Client Registration (<code className="font-mono">/api/oauth/register</code>), rotating refresh tokens, and RFC 7009 revocation.
              </p>
            </div>
          </div>
        </section>

        {/* Permission Scopes Table */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <Shield className="h-5 w-5" />
            Permission Scopes &amp; Presets
          </h2>
          <p className="text-sm text-sky-800/80 dark:text-sky-200/80">
            TaskTornado strictly separates destructive delete permissions (<code className="font-mono">*:delete</code>) and personal grade permissions (<code className="font-mono">grades:*</code>) from standard read/write scopes.
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            {Object.values(INTEGRATION_PRESETS).map((preset) => (
              <div
                key={preset.id}
                className="rounded-2xl border border-sky-100 bg-white/80 p-4 dark:border-sky-900/60 dark:bg-gray-900/60"
              >
                <p className="text-xs font-bold">{preset.name}</p>
                <p className="mt-1 text-[11px] text-sky-800/75 dark:text-sky-200/75">
                  {preset.summary}
                </p>
                <p className="mt-2 font-mono text-[10px] text-sky-600 dark:text-sky-400">
                  {preset.scopes.join(', ')}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-sky-100 bg-white/80 dark:border-sky-900/60 dark:bg-gray-900/60">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">TaskTornado API permission scopes</caption>
              <thead className="border-b border-sky-100 bg-sky-50/70 dark:border-sky-900/60 dark:bg-sky-950/40">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Scope</th>
                  <th scope="col" className="px-4 py-3 font-bold">Category</th>
                  <th scope="col" className="px-4 py-3 font-bold">Access</th>
                  <th scope="col" className="px-4 py-3 font-bold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70 dark:divide-sky-900/40">
                {Object.values(SCOPE_DEFINITIONS).map((def) => (
                  <tr key={def.scope}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{def.scope}</td>
                    <td className="px-4 py-2.5">{def.category}</td>
                    <td className="px-4 py-2.5">
                      {def.destructive ? (
                        <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          Destructive
                        </span>
                      ) : def.sensitive ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Personal Grades
                        </span>
                      ) : (
                        <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
                          Standard
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-sky-800/80 dark:text-sky-200/80">
                      {def.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Code Examples & Sync */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <RefreshCw className="h-5 w-5" />
            Synchronization, Idempotency &amp; Incremental Changes
          </h2>
          <p className="text-sm text-sky-800/80 dark:text-sky-200/80">
            Use <code className="font-mono">POST /api/v1/assignments/upsert</code> for duplicate-free external synchronization that preserves user <code className="font-mono">personal_notes</code>, <code className="font-mono">subtasks</code>, and <code className="font-mono">pinned</code> state. Send <code className="font-mono">Idempotency-Key</code> on retries and <code className="font-mono">If-Match: &quot;v3&quot;</code> for optimistic concurrency.
          </p>
          <div className="space-y-4">
            {renderCodeBlock('overview', 'Consolidated Academic Overview')}
            {renderCodeBlock('upsert', 'Idempotent External Assignment Upsert')}
            {renderCodeBlock('changes', 'Incremental Change Sync (Cursor Polling)')}
          </div>
        </section>

        {/* Timezones & Dates */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <Clock className="h-5 w-5" />
            Timezone &amp; Date Semantics
          </h2>
          <div className="rounded-2xl border border-sky-100 bg-white/80 p-5 text-sm space-y-2 dark:border-sky-900/60 dark:bg-gray-900/60">
            <p>
              <strong>Date-only deadlines:</strong> Send <code className="font-mono">{`{ "due_date": "2026-12-17" }`}</code> (<code className="font-mono">due_date_only: true</code>). TaskTornado preserves the exact calendar day without shifting across UTC boundaries.
            </p>
            <p>
              <strong>Timed deadlines:</strong> Send <code className="font-mono">{`{ "due_date": "2026-12-17", "due_time": "12:35", "due_timezone": "America/Los_Angeles" }`}</code>. TaskTornado resolves PST (<code className="font-mono">-08:00</code>) vs PDT (<code className="font-mono">-07:00</code>) automatically and returns both <code className="font-mono">due_at</code> (<code className="font-mono">2026-12-17T20:35:00.000Z</code>) and <code className="font-mono">due_at_local</code> (<code className="font-mono">2026-12-17T12:35:00-08:00</code>).
            </p>
          </div>
        </section>

        {/* Remote MCP Server */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <Sparkles className="h-5 w-5" />
            Remote MCP Server (<code className="font-mono">/api/mcp</code>)
          </h2>
          <p className="text-sm text-sky-800/80 dark:text-sky-200/80">
            TaskTornado exposes a stateless Streamable HTTP JSON-RPC 2.0 MCP server at <code className="font-mono">https://tasktornado.app/api/mcp</code> with protocol versions <code className="font-mono">2025-11-25</code> / <code className="font-mono">2025-06-18</code> / <code className="font-mono">2025-03-26</code>, scope-filtered tool discovery, and standard MCP tool annotations (<code className="font-mono">readOnlyHint</code>, <code className="font-mono">destructiveHint</code>, <code className="font-mono">idempotentHint</code>).
          </p>
          {renderCodeBlock('mcp', 'Remote MCP JSON-RPC Tool Call')}
          <div className="overflow-x-auto rounded-2xl border border-sky-100 bg-white/80 dark:border-sky-900/60 dark:bg-gray-900/60">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">TaskTornado MCP tools</caption>
              <thead className="border-b border-sky-100 bg-sky-50/70 dark:border-sky-900/60 dark:bg-sky-950/40">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">MCP Tool</th>
                  <th scope="col" className="px-4 py-3 font-bold">Mode</th>
                  <th scope="col" className="px-4 py-3 font-bold">Required Scope</th>
                  <th scope="col" className="px-4 py-3 font-bold">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70 dark:divide-sky-900/40">
                {MCP_TOOLS.map((tool) => (
                  <tr key={tool.name}>
                    <td className="px-4 py-2 font-mono font-semibold">{tool.name}</td>
                    <td className="px-4 py-2">
                      {tool.annotations.readOnlyHint
                        ? 'Read-only'
                        : tool.annotations.destructiveHint
                          ? 'Destructive'
                          : 'Write'}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px]">
                      {(tool.requiredScopes || tool.anyOfScopes || ['any valid token']).join(' | ')}
                    </td>
                    <td className="px-4 py-2 text-sky-800/80 dark:text-sky-200/80">
                      {tool.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Webhooks */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <Webhook className="h-5 w-5" />
            Webhooks &amp; Signature Verification
          </h2>
          <p className="text-sm text-sky-800/80 dark:text-sky-200/80">
            Outbound webhooks require HTTPS, validate DNS resolution against private/loopback/metadata IPs (SSRF protection), retry transient failures up to 3 times, and sign every payload with HMAC-SHA256 (<code className="font-mono">X-TaskTornado-Signature</code>).
          </p>
          {renderCodeBlock('webhook', 'Verify X-TaskTornado-Signature')}
        </section>

        {/* Copyable Agent Reference */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
              <Lock className="h-5 w-5" />
              Copyable Autonomous Agent Guide
            </h2>
            <button
              type="button"
              onClick={() => void copy('agent-guide', AGENT_REFERENCE_MARKDOWN)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-600"
            >
              {copiedKey === 'agent-guide' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedKey === 'agent-guide' ? 'Copied Guide' : 'Copy Agent Markdown'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-2xl border border-sky-100 bg-zinc-950 p-5 text-xs leading-relaxed text-sky-100 dark:border-sky-900">
            <code>{AGENT_REFERENCE_MARKDOWN}</code>
          </pre>
        </section>

        {/* Error Reference & Troubleshooting */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-[#275085] dark:text-sky-300">
            <AlertCircle className="h-5 w-5" />
            Error Codes &amp; Troubleshooting
          </h2>
          <div className="overflow-x-auto rounded-2xl border border-sky-100 bg-white/80 dark:border-sky-900/60 dark:bg-gray-900/60">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">API error codes and resolutions</caption>
              <thead className="border-b border-sky-100 bg-sky-50/70 dark:border-sky-900/60 dark:bg-sky-950/40">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">HTTP</th>
                  <th scope="col" className="px-4 py-3 font-bold">Code</th>
                  <th scope="col" className="px-4 py-3 font-bold">Resolution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/70 dark:divide-sky-900/40">
                <tr><td className="px-4 py-2 font-mono">401</td><td className="px-4 py-2 font-mono">invalid_token / token_expired / token_revoked</td><td className="px-4 py-2">Refresh via OAuth or generate a new PAT in Settings.</td></tr>
                <tr><td className="px-4 py-2 font-mono">403</td><td className="px-4 py-2 font-mono">insufficient_scope</td><td className="px-4 py-2">Check <code className="font-mono">WWW-Authenticate</code> for missing scope and authorize a new credential.</td></tr>
                <tr><td className="px-4 py-2 font-mono">409</td><td className="px-4 py-2 font-mono">version_conflict / idempotency_key_mismatch</td><td className="px-4 py-2">Re-read the latest resource version or use a unique Idempotency-Key per distinct payload.</td></tr>
                <tr><td className="px-4 py-2 font-mono">429</td><td className="px-4 py-2 font-mono">rate_limited</td><td className="px-4 py-2">Respect the <code className="font-mono">Retry-After</code> header and prefer <code className="font-mono">/api/v1/changes</code> polling.</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
