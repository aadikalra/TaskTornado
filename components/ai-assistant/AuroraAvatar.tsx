'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AURORA_PALETTES,
  useAuroraAppearance,
  useAuroraPro,
  useFreeAuroraAppearance,
  type AuroraAppearance,
  type AuroraExpression,
} from './aurora-appearance';
import styles from './AuroraAvatar.module.css';

interface AuroraAvatarProps {
  expression?: AuroraExpression;
  appearance?: AuroraAppearance;
  motionEnabled?: boolean;
  celebrateCompletion?: boolean;
  layoutId?: string;
  className?: string;
}

export function AuroraAvatar({
  expression = 'idle',
  appearance,
  motionEnabled = true,
  celebrateCompletion = false,
  layoutId,
  className = 'size-8',
}: AuroraAvatarProps) {
  const savedAppearance = useAuroraAppearance();
  const freeAppearance = useFreeAuroraAppearance();
  const hasPro = useAuroraPro();
  const isFree = !appearance && !hasPro;
  const { shape, palette, eyes, blink, texture } = isFree
    ? { ...freeAppearance, shape: 'free', blink: false, texture: 'classic' }
    : appearance ?? savedAppearance;
  const colors = AURORA_PALETTES.find(option => option.id === palette) ?? AURORA_PALETTES[0];
  const reduceMotion = useReducedMotion();
  const animates = motionEnabled && !isFree;
  const animateEntry = animates && !layoutId && !reduceMotion;
  const previousExpression = useRef(expression);
  const [justFinished, setJustFinished] = useState(false);

  useEffect(() => {
    const wasWorking = previousExpression.current === 'working' || previousExpression.current === 'thinking';
    previousExpression.current = expression;
    if (!celebrateCompletion || !wasWorking || expression !== 'idle') {
      setJustFinished(false);
      return;
    }
    setJustFinished(true);
    const timeout = window.setTimeout(() => setJustFinished(false), 1800);
    return () => window.clearTimeout(timeout);
  }, [celebrateCompletion, expression]);

  const activeExpression = isFree
    ? expression === 'thinking' || expression === 'working' ? 'working' : 'idle'
    : justFinished && expression === 'idle' ? 'done' : expression;

  return (
    <motion.span
      aria-hidden="true"
      data-slot="aurora-avatar"
      data-shape={shape}
      data-palette={palette}
      data-texture={texture}
      data-free={isFree}
      data-eyes={eyes}
      data-expression={activeExpression}
      data-motion={animates}
      data-blink={animates && blink}
      layoutId={reduceMotion ? undefined : layoutId}
      initial={animateEntry ? { scale: 0.86, opacity: 0 } : false}
      animate={animateEntry ? { scale: 1, opacity: 1 } : undefined}
      className={`${styles.avatar} ${className}`}
      style={{ '--aurora-body': colors.body, '--aurora-eye': colors.eyes } as CSSProperties}
    >
      <span className={styles.shell}>
        <span className={styles.body}>
          {texture !== 'classic' && <span className={styles.reflection} />}
          <span className={styles.face}>
            <span className={styles.lid}><span className={styles.eye} /></span>
            <span className={styles.lid}><span className={styles.eye} /></span>
          </span>
        </span>
      </span>
    </motion.span>
  );
}
