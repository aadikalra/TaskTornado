import type { Metadata } from 'next';
import DeveloperDocsClient from '@/components/developers/DeveloperDocsClient';

export const metadata: Metadata = {
  title: 'Developer & Autonomous Agent API | TaskTornado',
  description:
    'REST API v1, OAuth 2.1 PKCE, remote MCP server, incremental sync cursors, and signed webhooks for TaskTornado.',
};

export default function DevelopersPage() {
  return <DeveloperDocsClient />;
}
