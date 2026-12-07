'use client';

import { useEffect, useMemo, useState } from 'react';
import type { COBEOptions } from 'cobe';
import { Globe } from '@/components/ui/globe';
import { useDarkMode } from '@/context/DarkModeContext';

const ACTIVE_MARKERS: COBEOptions['markers'] = [
    // Sacramento, CA
    { location: [38.5816, -121.4944], size: 0.1 },
    // Dallas, TX
    { location: [32.7767, -96.797], size: 0.1 },
    // Jalandhar, India
    { location: [31.326, 75.5762], size: 0.1 },
];

const stats = [
    { value: '2', label: 'Countries' },
    { value: '50+', label: 'Students' },
    { value: '1,000+', label: 'Hours' },
];

export default function UserReachSection() {
    const { isDark } = useDarkMode();
    const [reducedMotion, setReducedMotion] = useState(false);

    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const checkReducedMotion = () => {
            setReducedMotion(
                mediaQuery.matches ||
                    document.body.classList.contains('reduce-motion'),
            );
        };

        checkReducedMotion();
        mediaQuery.addEventListener('change', checkReducedMotion);

        const observer = new MutationObserver(checkReducedMotion);
        observer.observe(document.body, {
            attributes: true,
            attributeFilter: ['class'],
        });

        return () => {
            mediaQuery.removeEventListener('change', checkReducedMotion);
            observer.disconnect();
        };
    }, []);

    const globeConfig = useMemo<COBEOptions>(
        () => ({
            width: 800,
            height: 800,
            onRender: () => {},
            devicePixelRatio: 2,
            phi: 0.33,
            theta: 0.42,
            dark: isDark ? 1 : 0,
            diffuse: isDark ? 1.2 : 0.4,
            mapSamples: 16000,
            mapBrightness: isDark ? 6 : 1.2,
            baseColor: isDark ? [0.32, 0.26, 0.36] : [1, 0.96, 0.99],
            markerColor: isDark
                ? [240 / 255, 171 / 255, 252 / 255]
                : [192 / 255, 38 / 255, 211 / 255],
            glowColor: isDark ? [0.48, 0.22, 0.52] : [0.99, 0.91, 0.98],
            markers: ACTIVE_MARKERS,
        }),
        [isDark],
    );

    return (
        <section className="py-24 md:py-32 bg-fuchsia-50 dark:bg-zinc-950/50 overflow-hidden">
            <div className="max-w-6xl mx-auto px-5 md:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-2 items-center gap-12 lg:gap-16">
                    {/* ── Left Column: Header & Stats ──────────────── */}
                    <div className="text-center lg:text-left">
                        <span className="inline-block px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] text-fuchsia-700 dark:text-fuchsia-300 bg-fuchsia-600/5 dark:bg-fuchsia-400/10 border border-fuchsia-600/15 dark:border-fuchsia-400/20 rounded-full mb-4">
                            Growing Fast
                        </span>
                        <h2 className="text-3xl md:text-5xl font-semibold text-fuchsia-700 dark:text-fuchsia-300 tracking-tight leading-[1.15] mb-4">
                            Students everywhere.
                        </h2>
                        <p className="text-base md:text-lg text-fuchsia-950/80 dark:text-fuchsia-200 font-medium max-w-lg mx-auto lg:mx-0 leading-relaxed mb-10 md:mb-12">
                            From Sacramento and Dallas to Jalandhar, India, TaskTornado helps students around the world stay on top of their education.
                        </p>

                        <div className="grid grid-cols-3 gap-6 md:gap-10 max-w-lg mx-auto lg:mx-0">
                            {stats.map((stat, i) => (
                                <div key={i} className="text-center lg:text-left">
                                    <p className="text-3xl md:text-5xl font-bold text-fuchsia-700 dark:text-fuchsia-300 tracking-tight mb-1">
                                        {stat.value}
                                    </p>
                                    <p className="text-xs md:text-sm font-semibold text-fuchsia-900/80 dark:text-fuchsia-300 uppercase tracking-widest">
                                        {stat.label}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* ── Right Column: Transparent Globe ─────────── */}
                    <div className="relative w-full max-w-[480px] lg:max-w-[540px] aspect-square mx-auto">
                        <Globe
                            config={globeConfig}
                            reducedMotion={reducedMotion}
                            ariaLabel="Interactive 3D globe highlighting TaskTornado student communities in Sacramento, California; Dallas, Texas; and Jalandhar, India"
                        />
                    </div>
                </div>
            </div>
        </section>
    );
}
