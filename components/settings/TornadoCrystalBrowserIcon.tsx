'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, LockKeyhole } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAuroraPro } from '@/components/ai-assistant/aurora-appearance';
import { ProUpgradeDialog } from './ProUpgradeDialog';

const ICONS = [
  { id: 'default', label: 'TaskTornado', src: '/favicon-light.png' },
  { id: 'kite', label: 'Tornado Crystal Kite', src: '/tornado-crystal/kite.png' },
  { id: 'pebble', label: 'Tornado Crystal Pebble', src: '/tornado-crystal/pebble.png' },
  { id: 'drop', label: 'Tornado Crystal Drop', src: '/tornado-crystal/drop.png' },
] as const;

const CHANGE_EVENT = 'tasktornado-browser-icon-change';
const defaultIcon = () => 'default';

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

function useBrowserIcon() {
  const { user } = useAuth();
  const hasPro = useAuroraPro();
  const key = user ? `tasktornado-browser-icon:${user.id}` : null;
  const selected = useSyncExternalStore(subscribe, () => {
    if (!hasPro || !key) return 'default';
    try {
      return window.localStorage.getItem(key) ?? 'default';
    } catch {
      return 'default';
    }
  }, defaultIcon);
  const icon = ICONS.find(option => option.id === selected) ?? ICONS[0];

  function selectIcon(option: (typeof ICONS)[number]) {
    if (!key || (!hasPro && option.id !== 'default')) return;
    if (option.id === 'default') window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, option.id);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return { icon, hasPro, selectIcon };
}

export function TornadoCrystalBrowserIconEffect() {
  const { icon } = useBrowserIcon();
  useEffect(() => {
    if (icon.id === 'default') return;
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    link.href = icon.src;
    document.head.appendChild(link);
    return () => link.remove();
  }, [icon]);
  return null;
}

export function TornadoCrystalBrowserIconSettings() {
  const { icon, hasPro, selectIcon } = useBrowserIcon();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [saveError, setSaveError] = useState(false);

  return (
    <fieldset className="my-2 space-y-2 rounded-2xl border border-sky-100/80 px-3 pb-3 pt-1 dark:border-slate-800">
      <legend className="px-1 text-sm font-medium text-sky-950 dark:text-sky-100">Browser tab icon</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ICONS.map(option => {
          const locked = !hasPro && option.id !== 'default';
          const selected = icon.id === option.id;
          return (
            <button
              type="button"
              key={option.id}
              aria-pressed={selected}
              aria-label={locked ? `${option.label}, locked` : option.label}
              onClick={() => {
                if (locked) {
                  setShowUpgrade(true);
                  return;
                }
                try {
                  selectIcon(option);
                  setSaveError(false);
                } catch {
                  setSaveError(true);
                }
              }}
              className={`relative flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center text-xs font-medium text-sky-950 hover:bg-sky-50 dark:text-sky-100 dark:hover:bg-slate-800 ${selected ? 'border-sky-400 bg-sky-50 dark:border-sky-500 dark:bg-sky-950' : 'border-sky-100 dark:border-slate-800'}`}
            >
              {/* Small local thumbnails already sized for icon previews. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={option.src} width={36} height={36} className="size-9 rounded-lg" alt="" />
              <span>{option.label}</span>
              {locked && <LockKeyhole aria-hidden="true" className="absolute right-2 top-2 size-3 opacity-60" />}
              {selected && <Check aria-hidden="true" className="absolute right-2 top-2 size-3 text-sky-600 dark:text-sky-300" />}
            </button>
          );
        })}
      </div>
      {saveError && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">This browser couldn’t save your icon.</p>}
      <ProUpgradeDialog open={showUpgrade} onOpenChange={setShowUpgrade} />
    </fieldset>
  );
}
