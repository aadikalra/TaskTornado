'use client';

import { useState, type ComponentPropsWithoutRef } from 'react';
import {
  PreviewLinkCard,
  PreviewLinkCardImage,
  PreviewLinkCardPopup,
  PreviewLinkCardPortal,
  PreviewLinkCardPositioner,
  PreviewLinkCardTrigger,
} from '@animate-ui/react/primitives/base-ui/preview-link-card';
import { ExternalLink } from 'lucide-react';

const emptyPreview = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const workspaceHost = /^(docs|drive|classroom|mail|calendar|meet|tasks)\.google\.com$/i;

type ResourcePreviewLinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'href'> & {
  href: string;
  label: string;
};

export function ResourcePreviewLink({ href, label, children, ...props }: ResourcePreviewLinkProps) {
  const [requestedUrl, setRequestedUrl] = useState<string>();
  const [failedUrl, setFailedUrl] = useState<string>();

  let destination: URL;
  try {
    destination = new URL(href);
  } catch {
    return <a href={href} {...props}>{children}</a>;
  }

  if (destination.protocol !== 'https:' && destination.protocol !== 'http:') {
    return <a href={href} {...props}>{children}</a>;
  }

  const hostname = destination.hostname.replace(/^www\./, '');
  // Keep URL parameters and private Workspace destinations out of screenshot requests.
  const canRequestScreenshot = !destination.search && !destination.username &&
    !destination.password && hostname.includes('.') && !workspaceHost.test(hostname);
  destination.hash = '';
  const screenshotUrl = destination.href;
  const showScreenshot = canRequestScreenshot &&
    requestedUrl === screenshotUrl && failedUrl !== screenshotUrl;

  return (
    <PreviewLinkCard
      href={showScreenshot ? screenshotUrl : href}
      src={showScreenshot ? undefined : emptyPreview}
      onOpenChange={open => {
        if (open && canRequestScreenshot && destination.origin !== window.location.origin) {
          setRequestedUrl(screenshotUrl);
        }
      }}
    >
      <PreviewLinkCardTrigger href={href} {...props}>{children}</PreviewLinkCardTrigger>
      {/* Use the local preload source until a screenshot is requested. */}
      {!showScreenshot && <PreviewLinkCardImage alt="" hidden />}
      <PreviewLinkCardPortal>
        <PreviewLinkCardPositioner align="start" sideOffset={8} className="z-[120]">
          <PreviewLinkCardPopup
            href={href}
            target={props.target}
            rel={props.rel}
            className="w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-sky-100 bg-white text-sky-950 shadow-xl focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-gray-700 dark:bg-gray-900 dark:text-sky-50"
          >
            {showScreenshot && (
              <PreviewLinkCardImage
                alt=""
                referrerPolicy="no-referrer"
                className="aspect-video w-full border-b border-sky-100 bg-sky-50 object-cover object-top dark:border-gray-800 dark:bg-gray-800"
                onError={() => setFailedUrl(screenshotUrl)}
              />
            )}
            <span className="flex items-center gap-3 px-3.5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{label}</span>
                <span className="mt-0.5 block truncate text-[11px] text-sky-700 dark:text-sky-300">{hostname}</span>
              </span>
              <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
            </span>
          </PreviewLinkCardPopup>
        </PreviewLinkCardPositioner>
      </PreviewLinkCardPortal>
    </PreviewLinkCard>
  );
}
