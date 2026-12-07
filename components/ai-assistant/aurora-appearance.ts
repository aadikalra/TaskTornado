'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '@/context/AuthContext';

export const AURORA_SHAPES = [
  { id: 'kite', label: 'Kite' },
  { id: 'pebble', label: 'Pebble' },
  { id: 'capsule', label: 'Capsule' },
  { id: 'drop', label: 'Drop' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'bloom', label: 'Bloom' },
  { id: 'shield', label: 'Shield' },
] as const;

export const AURORA_PALETTES = [
  { id: 'violet', label: 'Twilight', body: '#8955ed', eyes: '#fff9ff' },
  { id: 'blue', label: 'Tornado Crystal', body: '#6198f9', eyes: '#152a55' },
  { id: 'jade', label: 'Jade Mist', body: '#38c0a4', eyes: '#0e342f' },
  { id: 'rose', label: 'Rose Quartz', body: '#ec81ac', eyes: '#4e1536' },
  { id: 'amber', label: 'Starlight Gold', body: '#f1b764', eyes: '#50300c' },
] as const;

export const AURORA_TEXTURES = [
  { id: 'classic', label: 'Classic' },
  { id: 'glass', label: 'Glass' },
  { id: 'prism', label: 'Prism' },
] as const;

export const AURORA_EYES = [
  { id: 'soft', label: 'Soft' },
  { id: 'round', label: 'Round' },
  { id: 'slanted', label: 'Slanted' },
  { id: 'star', label: 'Star' },
] as const;

export const AURORA_EXPRESSIONS = [
  { id: 'idle', label: 'Idle' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'working', label: 'Working' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'done', label: 'Done' },
  { id: 'blocked', label: 'Blocked' },
] as const;

export type AuroraExpression = (typeof AURORA_EXPRESSIONS)[number]['id'];

export type AuroraAppearance = {
  shape: (typeof AURORA_SHAPES)[number]['id'];
  palette: (typeof AURORA_PALETTES)[number]['id'];
  eyes: (typeof AURORA_EYES)[number]['id'];
  blink: boolean;
  texture: (typeof AURORA_TEXTURES)[number]['id'];
};

export const DEFAULT_AURORA_APPEARANCE: AuroraAppearance = {
  shape: 'kite',
  palette: 'violet',
  eyes: 'soft',
  blink: true,
  texture: 'classic',
};

export const FREE_AURORA_PALETTES = [AURORA_PALETTES[1], AURORA_PALETTES[0]] as const;
export const FREE_AURORA_EYES = [AURORA_EYES[0], AURORA_EYES[1]] as const;
type FreeAppearance = {
  palette: (typeof FREE_AURORA_PALETTES)[number]['id'];
  eyes: (typeof FREE_AURORA_EYES)[number]['id'];
};
const FREE_APPEARANCE: FreeAppearance = { palette: 'blue', eyes: 'soft' };

const STORAGE_KEY = 'aurora-avatar-appearance';
const FREE_STORAGE_KEY = 'aurora-free-avatar-appearance';
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach(listener => listener());
}

function handleStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === FREE_STORAGE_KEY || event.key === null) notifyListeners();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', handleStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', handleStorage);
  };
}

function readAppearance(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const serverAppearance = () => null;

function parseAppearance(saved: string | null): AuroraAppearance {
  if (!saved) return DEFAULT_AURORA_APPEARANCE;
  try {
    const stored = JSON.parse(saved);
    return {
      shape: AURORA_SHAPES.find(option => option.id === stored?.shape)?.id ?? DEFAULT_AURORA_APPEARANCE.shape,
      palette: AURORA_PALETTES.find(option => option.id === stored?.palette)?.id ?? DEFAULT_AURORA_APPEARANCE.palette,
      eyes: AURORA_EYES.find(option => option.id === stored?.eyes)?.id ?? DEFAULT_AURORA_APPEARANCE.eyes,
      blink: typeof stored?.blink === 'boolean' ? stored.blink : DEFAULT_AURORA_APPEARANCE.blink,
      texture: AURORA_TEXTURES.find(option => option.id === stored?.texture)?.id ?? DEFAULT_AURORA_APPEARANCE.texture,
    };
  } catch {
    return DEFAULT_AURORA_APPEARANCE;
  }
}

export function useAuroraAppearance() {
  const saved = useSyncExternalStore(subscribe, () => readAppearance(STORAGE_KEY), serverAppearance);
  return useMemo(() => parseAppearance(saved), [saved]);
}

export function useFreeAuroraAppearance() {
  const saved = useSyncExternalStore(subscribe, () => readAppearance(FREE_STORAGE_KEY), serverAppearance);
  return useMemo(() => {
    if (!saved) return FREE_APPEARANCE;
    try {
      const stored = JSON.parse(saved);
      return {
        palette: FREE_AURORA_PALETTES.find(option => option.id === stored?.palette)?.id ?? FREE_APPEARANCE.palette,
        eyes: FREE_AURORA_EYES.find(option => option.id === stored?.eyes)?.id ?? FREE_APPEARANCE.eyes,
      };
    } catch {
      return FREE_APPEARANCE;
    }
  }, [saved]);
}

export function useAuroraPro() {
  return useAuth().hasAuroraPro;
}

export function saveAuroraAppearance(value: AuroraAppearance) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  notifyListeners();
}

export function saveFreeAuroraAppearance(value: FreeAppearance) {
  window.localStorage.setItem(FREE_STORAGE_KEY, JSON.stringify(value));
  notifyListeners();
}
