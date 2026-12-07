'use client';

import { useEffect, useRef, useState } from 'react';
import createGlobe, { type COBEOptions } from 'cobe';
import { useMotionValue, useSpring } from 'motion/react';

import { cn } from '@/lib/utils';

const MOVEMENT_DAMPING = 200;

export function locationToAngles(lat: number, lng: number): [number, number] {
  return [
    Math.PI - ((lng * Math.PI) / 180 - Math.PI / 2),
    (lat * Math.PI) / 180,
  ];
}

export const GLOBE_CONFIG: COBEOptions = {
  width: 800,
  height: 800,
  onRender: () => {},
  devicePixelRatio: 2,
  phi: 0,
  theta: 0.3,
  dark: 0,
  diffuse: 0.4,
  mapSamples: 16000,
  mapBrightness: 1.2,
  baseColor: [1, 1, 1],
  markerColor: [251 / 255, 100 / 255, 21 / 255],
  glowColor: [1, 1, 1],
  markers: [
    { location: [38.5816, -121.4944], size: 0.1 },
    { location: [32.7767, -96.797], size: 0.1 },
    { location: [31.326, 75.5762], size: 0.1 },
  ],
};

export interface GlobeProps {
  className?: string;
  config?: COBEOptions;
  focusLocation?: [number, number] | null;
  paused?: boolean;
  reducedMotion?: boolean;
  onManualInteract?: () => void;
  ariaLabel?: string;
}

export function Globe({
  className,
  config = GLOBE_CONFIG,
  focusLocation = null,
  paused = false,
  reducedMotion = false,
  onManualInteract,
  ariaLabel = 'Interactive 3D globe',
}: GlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phiRef = useRef(config.phi ?? 0);
  const thetaRef = useRef(config.theta ?? 0.3);
  const targetThetaRef = useRef<number | null>(null);
  const widthRef = useRef(0);
  const isVisibleRef = useRef(true);
  const pointerInteracting = useRef<number | null>(null);
  const pausedRef = useRef(paused);
  const reducedMotionRef = useRef(reducedMotion);
  const hasFocusRef = useRef(Boolean(focusLocation));
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  const r = useMotionValue(0);
  const rs = useSpring(r, {
    mass: 1,
    damping: 30,
    stiffness: 100,
  });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    hasFocusRef.current = Boolean(focusLocation);
    if (!focusLocation) {
      targetThetaRef.current = config.theta ?? 0.3;
      return;
    }

    const [targetPhi, targetTheta] = locationToAngles(
      focusLocation[0],
      focusLocation[1],
    );
    const twoPi = Math.PI * 2;
    const currentPhi = phiRef.current + rs.get();
    const diff =
      ((((targetPhi - currentPhi) % twoPi) + twoPi + Math.PI) % twoPi) -
      Math.PI;

    if (reducedMotionRef.current) {
      phiRef.current += diff;
      thetaRef.current = targetTheta;
      targetThetaRef.current = null;
    } else {
      r.set(rs.get() + diff);
      targetThetaRef.current = targetTheta;
    }
  }, [focusLocation, config.theta, r, rs]);

  const updatePointerInteraction = (value: number | null) => {
    pointerInteracting.current = value;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = value !== null ? 'grabbing' : 'grab';
    }
  };

  const updateMovement = (clientX: number) => {
    if (pointerInteracting.current !== null) {
      const delta = clientX - pointerInteracting.current;
      pointerInteracting.current = clientX;
      r.set(r.get() + delta / MOVEMENT_DAMPING);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          isVisibleRef.current = entries[0].isIntersecting;
        }
      },
      { threshold: 0.05 },
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = config.devicePixelRatio || 2;

    const onResize = () => {
      if (canvasRef.current) {
        widthRef.current = canvasRef.current.offsetWidth;
      }
    };

    onResize();
    window.addEventListener('resize', onResize);

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(canvas);
    }

    let globe: ReturnType<typeof createGlobe> | undefined;
    try {
      const initialSize = Math.max(widthRef.current, 1) * dpr;
      globe = createGlobe(canvas, {
        ...config,
        width: initialSize,
        height: initialSize,
        onRender: (state) => {
          if (
            pointerInteracting.current === null &&
            !pausedRef.current &&
            !reducedMotionRef.current &&
            !hasFocusRef.current &&
            isVisibleRef.current
          ) {
            phiRef.current += 0.005;
          }

          if (targetThetaRef.current !== null) {
            if (reducedMotionRef.current) {
              thetaRef.current = targetThetaRef.current;
            } else {
              thetaRef.current +=
                (targetThetaRef.current - thetaRef.current) * 0.08;
              if (Math.abs(targetThetaRef.current - thetaRef.current) < 0.0005) {
                thetaRef.current = targetThetaRef.current;
              }
            }
          }

          state.phi = phiRef.current + rs.get();
          state.theta = thetaRef.current;
          const renderSize = Math.max(widthRef.current, 1) * dpr;
          state.width = renderSize;
          state.height = renderSize;
        },
      });
    } catch {
      setWebglUnsupported(true);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      return;
    }

    const revealTimer = window.setTimeout(() => {
      if (canvasRef.current) {
        canvasRef.current.style.opacity = '1';
      }
    }, 0);

    return () => {
      window.clearTimeout(revealTimer);
      globe?.destroy();
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
    };
  }, [rs, config]);

  if (webglUnsupported) {
    return (
      <div
        ref={containerRef}
        role="img"
        aria-label={ariaLabel}
        className={cn(
          'relative mx-auto flex aspect-square w-full max-w-[600px] items-center justify-center rounded-full border border-fuchsia-300/40 bg-gradient-to-br from-fuchsia-100/70 via-white to-fuchsia-200/40 dark:border-fuchsia-700/40 dark:from-fuchsia-950/50 dark:via-zinc-900 dark:to-fuchsia-900/30',
          className,
        )}
      >
        <span className="px-6 text-center text-xs font-medium text-fuchsia-900/75 dark:text-fuchsia-200/80">
          3D globe preview unavailable in this browser
        </span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'absolute inset-0 mx-auto aspect-square w-full max-w-[600px]',
        className,
      )}
    >
      <canvas
        role="img"
        aria-label={ariaLabel}
        className="size-full cursor-grab touch-none select-none opacity-0 transition-opacity duration-500 contain-[layout_paint_size]"
        ref={canvasRef}
        onPointerDown={(e) => {
          targetThetaRef.current = null;
          updatePointerInteraction(e.clientX);
          onManualInteract?.();
        }}
        onPointerUp={() => updatePointerInteraction(null)}
        onPointerCancel={() => updatePointerInteraction(null)}
        onPointerOut={() => updatePointerInteraction(null)}
        onMouseMove={(e) => updateMovement(e.clientX)}
        onTouchMove={(e) => {
          if (e.touches[0]) {
            updateMovement(e.touches[0].clientX);
          }
        }}
      />
    </div>
  );
}
