'use client';

import { useState, type ReactNode } from 'react';
import { LockKeyhole } from 'lucide-react';
import { AuroraAvatar } from '@/components/ai-assistant/AuroraAvatar';
import {
  AURORA_EXPRESSIONS,
  AURORA_EYES,
  AURORA_PALETTES,
  AURORA_SHAPES,
  AURORA_TEXTURES,
  DEFAULT_AURORA_APPEARANCE,
  FREE_AURORA_EYES,
  FREE_AURORA_PALETTES,
  saveAuroraAppearance,
  saveFreeAuroraAppearance,
  useAuroraAppearance,
  useAuroraPro,
  useFreeAuroraAppearance,
  type AuroraExpression,
} from '@/components/ai-assistant/aurora-appearance';
import { Switch } from '@/components/animate-ui/components/base/switch';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { ProUpgradeDialog } from './ProUpgradeDialog';

const choiceClass = 'cursor-pointer border border-sky-100 bg-white font-medium text-sky-900 hover:bg-sky-50 has-checked:border-sky-400 has-checked:bg-sky-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sky-500 dark:border-gray-700 dark:bg-gray-900 dark:text-sky-100 dark:hover:bg-sky-500/10 dark:has-checked:border-sky-400 dark:has-checked:bg-sky-500/15';
const avatarChoiceClass = `${choiceClass} flex min-w-0 flex-col items-center justify-center rounded-lg px-0.5 pb-1.5 pt-0.5 text-[11px]`;

export function AuroraAppearanceSettings() {
  const appearance = useAuroraAppearance();
  const freeAppearance = useFreeAuroraAppearance();
  const hasPro = useAuroraPro();
  const [draft, setDraft] = useState(appearance);
  const [expression, setExpression] = useState<AuroraExpression>('idle');
  const [open, setOpen] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft(appearance);
      setExpression('idle');
      setSaveError(false);
    }
    setOpen(nextOpen);
  }

  function handleSave() {
    if (!hasPro) {
      setUpgradeOpen(true);
      return;
    }
    try {
      saveAuroraAppearance(draft);
      setOpen(false);
    } catch {
      setSaveError(true);
    }
  }

  function updateFreeAppearance(value: Parameters<typeof saveFreeAuroraAppearance>[0]) {
    try {
      saveFreeAuroraAppearance(value);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }

  const showUpgrade = () => setUpgradeOpen(true);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <div id="aurora-avatar" className="flex items-center justify-between gap-3 rounded-xl px-1 py-3.5 transition-colors hover:bg-sky-500/[0.03]">
        <div className="flex items-center gap-2 text-[14px] font-medium text-sky-900 dark:text-sky-100">
          <AuroraAvatar className="size-6" motionEnabled={false} />
          Aurora Avatar
        </div>
        <DialogTrigger asChild>
          <button
            type="button"
            aria-label="Customize Aurora avatar"
            className="rounded-xl border border-sky-200/60 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800/40 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/50"
          >
            Customize
          </button>
        </DialogTrigger>
      </div>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[28px] border-sky-100 bg-white p-0 dark:border-gray-800 dark:bg-gray-900 sm:max-w-xl motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none">
        <div className="border-b border-sky-100 px-5 py-4 pr-12 dark:border-gray-800 sm:px-6">
          <DialogTitle className="text-base font-bold leading-snug text-sky-950 dark:text-white">
            Aurora Avatar
          </DialogTitle>
          <DialogDescription className="sr-only">
            Customize Aurora’s shape, color, eyes, and blinking. Try each chat expression in the preview.
          </DialogDescription>
        </div>

        {!hasPro ? (
          <div className="grid gap-5 p-5 text-sm text-sky-950 dark:text-sky-100 sm:p-6">
            <div className="flex items-center gap-3 rounded-2xl border border-sky-100 bg-sky-50/60 p-3 dark:border-slate-800 dark:bg-slate-950">
              <AuroraAvatar className="size-12" />
              <div>
                <p className="font-semibold">Free avatar</p>
                <p className="text-xs opacity-70">Choose a color and a basic eye style.</p>
              </div>
            </div>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-2 font-semibold">Color</legend>
              {FREE_AURORA_PALETTES.map(option => (
                <label key={option.id} className={`${choiceClass} flex min-h-11 items-center justify-center gap-2 rounded-xl px-2`}>
                  <input type="radio" name="aurora-free-color" className="sr-only"
                    checked={freeAppearance.palette === option.id}
                    onChange={() => updateFreeAppearance({ ...freeAppearance, palette: option.id })} />
                  <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: option.body }} aria-hidden="true" />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <fieldset className="grid grid-cols-3 gap-2">
              <legend className="mb-2 font-semibold">Pro shapes</legend>
              {AURORA_SHAPES.slice(0, 2).map(option => (
                <LockedChoice key={option.id} title={option.label} onClick={showUpgrade}>
                  <AuroraAvatar appearance={{ ...DEFAULT_AURORA_APPEARANCE, shape: option.id, palette: 'blue', texture: 'glass' }}
                    motionEnabled={false} className="size-10" />
                </LockedChoice>
              ))}
              <LockedChoice title="Rest are locked" onClick={showUpgrade} conceal>
                <span className="block h-8 w-10 rounded-full bg-sky-400/60" />
              </LockedChoice>
            </fieldset>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-2 font-semibold">Textures</legend>
              {AURORA_TEXTURES.slice(1).map(option => (
                <LockedChoice key={option.id} title={option.label} onClick={showUpgrade} conceal>
                  <AuroraAvatar appearance={{ ...DEFAULT_AURORA_APPEARANCE, palette: 'blue', texture: option.id }}
                    motionEnabled={false} className="size-10" />
                </LockedChoice>
              ))}
            </fieldset>
            <fieldset className="grid grid-cols-4 gap-2">
              <legend className="mb-2 font-semibold">Eyes</legend>
              {FREE_AURORA_EYES.map(option => (
                <label key={option.id} className={avatarChoiceClass}>
                  <input type="radio" name="aurora-free-eyes" className="sr-only"
                    checked={freeAppearance.eyes === option.id}
                    onChange={() => updateFreeAppearance({ ...freeAppearance, eyes: option.id })} />
                  <AuroraAvatar appearance={{ ...DEFAULT_AURORA_APPEARANCE, shape: 'orbit', eyes: option.id, palette: 'blue' }}
                    motionEnabled={false} className="size-10" />
                  {option.label}
                </label>
              ))}
              {AURORA_EYES.slice(2).map(option => (
                <LockedChoice key={option.id} title={option.label} onClick={showUpgrade} conceal>
                  <AuroraAvatar appearance={{ ...DEFAULT_AURORA_APPEARANCE, shape: 'orbit', eyes: option.id, palette: 'blue' }}
                    motionEnabled={false} className="size-10" />
                </LockedChoice>
              ))}
            </fieldset>
          </div>
        ) : (
        <div className="grid gap-5 p-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:p-6">
          <div className="self-start rounded-2xl border border-sky-100 bg-[#f5f9fc] p-3 dark:border-gray-800 dark:bg-slate-950/65">
            <div className="grid min-h-28 place-items-center">
              <AuroraAvatar appearance={draft} expression={expression} className="size-28" />
            </div>
            <fieldset className="grid grid-cols-3 gap-1 border-t border-sky-100 pt-2 dark:border-gray-800 sm:grid-cols-2">
              <legend className="sr-only">Preview expression</legend>
              {AURORA_EXPRESSIONS.map(option => (
                <label key={option.id} className={`${choiceClass} flex min-h-8 items-center justify-center rounded-lg px-1 text-center text-[11px]`}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="aurora-preview-expression"
                    value={option.id}
                    checked={expression === option.id}
                    onChange={() => setExpression(option.id)}
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
          </div>

          <div className="min-w-0 space-y-4 text-sm text-sky-950 dark:text-sky-100">
            <fieldset className="grid grid-cols-4 gap-1.5">
              <legend className="mb-2 font-semibold">Shape</legend>
              {AURORA_SHAPES.map(option => (
                <label key={option.id} className={avatarChoiceClass}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="aurora-avatar-shape"
                    value={option.id}
                    checked={draft.shape === option.id}
                    onChange={() => setDraft(previous => ({ ...previous, shape: option.id }))}
                  />
                  <AuroraAvatar appearance={{ ...draft, shape: option.id }} motionEnabled={false} className="size-8" />
                  {option.label}
                </label>
              ))}
            </fieldset>

            <fieldset className="grid grid-cols-3 gap-1.5">
              <legend className="mb-2 font-semibold">Texture</legend>
              {AURORA_TEXTURES.map(option => (
                <label key={option.id} className={avatarChoiceClass}>
                  <input className="sr-only" type="radio" name="aurora-avatar-texture" value={option.id}
                    checked={draft.texture === option.id}
                    onChange={() => setDraft(previous => ({ ...previous, texture: option.id }))} />
                  <AuroraAvatar appearance={{ ...draft, texture: option.id }} motionEnabled={false} className="size-9" />
                  {option.label}
                </label>
              ))}
            </fieldset>

            <fieldset className="flex flex-wrap gap-2">
              <legend className="mb-2 font-semibold">Color</legend>
              {AURORA_PALETTES.map(option => (
                <label key={option.id} title={option.label} className={`${choiceClass} grid size-9 place-items-center rounded-full`}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="aurora-avatar-color"
                    value={option.id}
                    checked={draft.palette === option.id}
                    onChange={() => setDraft(previous => ({ ...previous, palette: option.id }))}
                  />
                  <span aria-hidden="true" className="size-5 rounded-full" style={{ backgroundColor: option.body }} />
                  <span className="sr-only">{option.label}</span>
                </label>
              ))}
            </fieldset>

            <fieldset className="grid grid-cols-4 gap-1.5">
              <legend className="mb-2 font-semibold">Eyes</legend>
              {AURORA_EYES.map(option => (
                <label key={option.id} className={avatarChoiceClass}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="aurora-avatar-eyes"
                    value={option.id}
                    checked={draft.eyes === option.id}
                    onChange={() => setDraft(previous => ({ ...previous, eyes: option.id }))}
                  />
                  <AuroraAvatar appearance={{ ...draft, eyes: option.id }} motionEnabled={false} className="size-8" />
                  {option.label}
                </label>
              ))}
            </fieldset>

            <label className="flex items-center justify-between gap-3 border-t border-sky-100 pt-3 dark:border-gray-800">
              <span className="font-medium">Blink</span>
              <Switch
                aria-label="Blink"
                checked={draft.blink}
                onCheckedChange={blink => setDraft(previous => ({ ...previous, blink }))}
              />
            </label>
          </div>
        </div>
        )}

        {saveError && (
          <p role="alert" className="px-5 pb-3 text-xs text-rose-700 dark:text-rose-300 sm:px-6">
            This browser couldn’t save your avatar.
          </p>
        )}

        {hasPro && <div className="flex items-center justify-between gap-3 border-t border-sky-100 px-5 py-3 dark:border-gray-800 sm:px-6">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_AURORA_APPEARANCE)}
            className="rounded-lg px-2 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-500/10"
          >
            Reset to default
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-full bg-[#275085] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f3f6b] dark:bg-[#4a9cdb] dark:text-slate-950 dark:hover:bg-sky-300"
          >
            Save avatar
          </button>
        </div>}
        <ProUpgradeDialog open={upgradeOpen} onOpenChange={setUpgradeOpen} />
      </DialogContent>
    </Dialog>
  );
}

function LockedChoice({ title, onClick, children, conceal = false }: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  conceal?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${avatarChoiceClass} min-h-16 gap-0.5 text-center`}
      onClick={onClick}
      aria-label={title === 'Rest are locked' ? title : `${title}, locked`}
    >
      <span aria-hidden="true" className="relative grid h-10 w-full place-items-center overflow-hidden">
        {conceal ? (
          <span className="relative grid place-items-center [mask-image:linear-gradient(120deg,#000_18%,transparent_94%)]">
            <span className="grid place-items-center blur-[3px]">{children}</span>
            <span className="absolute inset-0 grid place-items-center blur-[9px] [mask-image:linear-gradient(120deg,transparent,#000)]">{children}</span>
          </span>
        ) : children}
      </span>
      <span className="flex items-center justify-center gap-1">
        <LockKeyhole aria-hidden="true" className="size-2.5 shrink-0" />
        {title}
      </span>
    </button>
  );
}
