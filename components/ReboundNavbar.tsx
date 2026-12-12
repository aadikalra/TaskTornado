'use client';

import React, { useState, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { ChevronDown, Menu, X, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { setGlobalActiveView, emitViewChange } from '@/components/RoleSwitcher';

const NAV_ITEMS = [
    { label: 'Grades', href: '/grades' },
    { label: 'Word Counter', href: '/wordcount' },
    { label: 'Calendar', href: '/publiccalendar' },
    { label: 'Tutorials', href: '/tutorials' },
    { label: 'Blog', href: '/blog' },
    { label: 'Changelog', href: '/changelog' },
];

/** Content items shown directly in the pill */
const PRIMARY_ITEMS = NAV_ITEMS.filter(i => ['Tutorials', 'Blog', 'Changelog'].includes(i.label));
/** Tool items hidden behind the Tools/"More" dropdown */
const TOOL_ITEMS = NAV_ITEMS.filter(i => ['Grades', 'Word Counter', 'Calendar'].includes(i.label));

const ROLES = [
    { key: 'students', label: 'Students', path: '/' },
    { key: 'guardians', label: 'Guardians', path: '/guardians' },
    { key: 'teachers', label: 'Teachers', path: '/teachers' }
];

type Disclosure = {
    name: 'desktop-role' | 'tablet-role' | 'tools' | 'more';
    hover?: boolean;
};

const mobileButtonClass = 'flex items-center justify-center w-10 h-10 bg-[#275085]/90 backdrop-blur-md rounded-full shadow-[0_4px_24px_rgba(39,80,133,0.3)] border border-[#275085]/30 text-white active:scale-95 transition-transform';

function preserveLinkContextMenu(event: React.MouseEvent<HTMLElement>) {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (link && event.currentTarget.contains(link)) {
        event.stopPropagation();
    }
}

export default function ReboundNavbar() {
    const id = useId();
    const [disclosure, setDisclosure] = useState<Disclosure | null>(null);
    const [mobileOpen, setMobileOpen] = useState(false);
    const mobileToggleRef = useRef<HTMLButtonElement>(null);
    const mobileCloseRef = useRef<HTMLButtonElement>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const pathname = usePathname();
    const desktopToolsOpen = disclosure?.name === 'tools';
    const tabletMoreOpen = disclosure?.name === 'more';

    const [activeRole, setActiveRole] = useState(() => {
        if (pathname === '/guardians') return 'guardians';
        if (pathname === '/teachers') return 'teachers';
        return 'students';
    });

    useEffect(() => {
        if (pathname === '/guardians') setActiveRole('guardians');
        else if (pathname === '/teachers') setActiveRole('teachers');
        else if (pathname === '/') setActiveRole('students');
    }, [pathname]);

    useEffect(() => {
        setMobileOpen(false);
        setDisclosure(null);
    }, [pathname]);

    useEffect(() => {
        const tablet = window.matchMedia('(min-width: 48rem)');
        const desktop = window.matchMedia('(min-width: 64rem)');
        const handleBreakpointChange = () => {
            setDisclosure(null);
            if (tablet.matches) setMobileOpen(false);
        };
        tablet.addEventListener('change', handleBreakpointChange);
        desktop.addEventListener('change', handleBreakpointChange);
        return () => {
            tablet.removeEventListener('change', handleBreakpointChange);
            desktop.removeEventListener('change', handleBreakpointChange);
        };
    }, []);

    useEffect(() => {
        if (!disclosure) return;
        const trigger = document.getElementById(`${id}-${disclosure.name}-trigger`);
        const panel = document.getElementById(`${id}-${disclosure.name}`);
        const handleOutsideClick = (event: MouseEvent) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const target = event.target as Node;
            if (!trigger?.contains(target) && !panel?.contains(target)) setDisclosure(null);
        };
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || !trigger?.getClientRects().length) return;
            event.preventDefault();
            setDisclosure(null);
            trigger.focus();
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [disclosure, id]);

    useLayoutEffect(() => {
        if (!mobileOpen || !dialogRef.current) return;
        const dialog = dialogRef.current;
        const toggle = mobileToggleRef.current;
        const bodyStyle = document.body.style;
        const previousOverflow = ['overflow-x', 'overflow-y'].map(property => ({
            property,
            value: bodyStyle.getPropertyValue(property),
            priority: bodyStyle.getPropertyPriority(property),
        }));
        bodyStyle.setProperty('overflow', 'hidden', 'important');
        dialog.showModal();
        mobileCloseRef.current?.focus();
        return () => {
            dialog.close();
            bodyStyle.removeProperty('overflow');
            for (const { property, value, priority } of previousOverflow) {
                if (value) bodyStyle.setProperty(property, value, priority);
            }
            if (toggle?.getClientRects().length) toggle.focus({ preventScroll: true });
        };
    }, [mobileOpen]);

    const trapTab = (event: React.KeyboardEvent<HTMLDialogElement>) => {
        if (event.key !== 'Tab') return;
        const focusable = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const boundary = event.shiftKey ? first : last;
        if (document.activeElement === boundary) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
    };

    const closeSurfaces = () => {
        setMobileOpen(false);
        setDisclosure(null);
    };

    const handleRoleSelect = (key: string, path: string) => {
        setActiveRole(key);
        closeSurfaces();
        setGlobalActiveView(key);
        emitViewChange(key);
        window.history.pushState({}, '', path);
    };

    const toggleDisclosure = (name: Disclosure['name'], fromPointer: boolean) => {
        setDisclosure(previous => previous?.name === name && (!previous.hover || !fromPointer) ? null : { name });
    };

    const currentRole = ROLES.find(r => r.key === activeRole)!;
    const otherRoles = ROLES.filter(r => r.key !== activeRole);
    const isLandingPage = ['/', '/guardians', '/teachers'].includes(pathname);
    const isLoginPage = pathname === '/login';
    const isSignupPage = pathname === '/signup';
    const authHighlight = 'text-[#275085] bg-white/90 border border-white/50 shadow-[0_2px_8px_rgba(0,0,0,0.1),inset_0_1px_1px_rgba(255,255,255,0.3)] hover:bg-white active:scale-95';
    const authIdle = 'text-white hover:text-white';
    const mobileAuthIdle = 'text-white/85 hover:text-white hover:bg-white/10 active:scale-95';

    /* ──────────────────────────────────────────
       Shared: Role switcher block (desktop+tablet)
       ────────────────────────────────────────── */
    const renderRoleSwitcher = (compact = false) => {
        if (!isLandingPage) return null;
        const name = compact ? 'tablet-role' : 'desktop-role';
        const panelId = `${id}-${name}`;
        const roleOpen = disclosure?.name === name;
        return (
            <>
                <div
                    className="relative"
                    onPointerEnter={(event) => {
                        if (event.pointerType === 'mouse') setDisclosure(previous => previous ?? { name, hover: true });
                    }}
                    onPointerLeave={(event) => {
                        if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) {
                            setDisclosure(previous => previous?.name === name && previous.hover ? null : previous);
                        }
                    }}
                >
                    <button
                        type="button"
                        id={`${panelId}-trigger`}
                        aria-expanded={roleOpen}
                        aria-controls={panelId}
                        onClick={(event) => toggleDisclosure(name, event.detail > 0)}
                        className={`relative ${compact ? 'px-3 py-1.5 text-[12px]' : 'px-4 py-2 text-[13px]'} font-semibold text-[#275085] rounded-full`}
                    >
                        <div
                            className="absolute inset-0 bg-white/90 rounded-full border border-white/50 shadow-[0_2px_8px_rgba(0,0,0,0.1),inset_0_1px_1px_rgba(255,255,255,0.3)]"
                        />
                        <span className="relative z-10 flex items-center gap-1">
                            {currentRole.label}
                            <ChevronDown
                                aria-hidden="true"
                                className="w-3 h-3 opacity-50"
                                style={{
                                    transform: `rotate(${roleOpen ? 180 : 0}deg)`,
                                    transition: 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
                                }}
                            />
                        </span>
                    </button>

                    <div id={panelId} hidden={!roleOpen} className="absolute top-full left-1/2 -translate-x-1/2 pt-2 z-[100]">
                        <div className="flex items-center gap-1 p-1 bg-[#275085]/95 backdrop-blur-xl rounded-full border border-[#275085]/30 shadow-[0_8px_24px_rgba(39,80,133,0.35)]">
                            {otherRoles.map((role) => (
                                <button
                                    type="button"
                                    key={role.key}
                                    onClick={() => handleRoleSelect(role.key, role.path)}
                                    className={`${compact ? 'px-3 py-1.5 text-[12px]' : 'px-4 py-2 text-[13px]'} font-semibold text-white hover:bg-white/15 rounded-full transition-all duration-200 active:scale-95 whitespace-nowrap`}
                                >
                                    {role.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Divider */}
                <div className="w-px h-5 bg-white/20 mx-1" />
            </>
        );
    };

    const homeLink = (
        <Link href="/" prefetch={false} onNavigate={closeSurfaces} aria-label="TaskTornado Home" className="flex items-center gap-2 sm:gap-2.5 group cursor-pointer hover:opacity-90 transition-opacity">
            <div className="relative w-7 h-7 sm:w-8 sm:h-8">
                <picture className="block w-full h-full">
                    <source media="(prefers-color-scheme: dark)" srcSet="/logo-dark.webp" type="image/webp" />
                    <img
                        src="/logo-light.webp"
                        alt=""
                        width={32}
                        height={32}
                        decoding="async"
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[8deg]"
                    />
                </picture>
            </div>
            <span className="text-[#275085] dark:text-blue-200 font-bold text-base sm:text-lg tracking-tight md:hidden lg:inline">TaskTornado</span>
        </Link>
    );

    return (
        <>
            <nav
                aria-label="Primary navigation"
                data-pathname={pathname}
                onContextMenu={preserveLinkContextMenu}
                className={`fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 pointer-events-none ${mobileOpen ? 'opacity-0' : ''}`}
            >
                <div className="pointer-events-auto flex items-center justify-between w-full max-w-7xl mx-auto">
                    {/* Logo */}
                    {homeLink}

                    {/* ════════════════════════════════════════════
                        DESKTOP (lg+) — Full center pill
                       ════════════════════════════════════════════ */}
                    <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 items-center p-1 bg-[#275085]/90 backdrop-blur-md rounded-full shadow-[0_4px_24px_rgba(39,80,133,0.3)] border border-[#275085]/30">
                        {renderRoleSwitcher()}

                        {/* Primary nav links */}
                        {PRIMARY_ITEMS.map((item) => {
                            const isActive = item.href === '/blog' ? pathname.startsWith('/blog') : pathname === item.href;
                            return (
                                <Link
                                    key={item.label}
                                    href={item.href} prefetch={false} onNavigate={closeSurfaces}
                                    className={`relative px-4 py-2 text-[13px] font-semibold transition-all duration-300 rounded-full ${isActive ? 'text-white' : 'text-white hover:text-white/80'
                                        }`}
                                >
                                    <span className="relative z-10">{item.label}</span>
                                </Link>
                            );
                        })}

                        {/* Tools dropdown for desktop */}
                        <div className="relative ml-1">
                            <button
                                type="button"
                                id={`${id}-tools-trigger`}
                                aria-expanded={desktopToolsOpen}
                                aria-controls={`${id}-tools`}
                                onClick={() => toggleDisclosure('tools', false)}
                                className={`relative px-4 py-2 text-[13px] font-semibold flex items-center gap-1.5 transition-all duration-300 rounded-full ${desktopToolsOpen ? 'bg-white/15 text-white' : 'text-white hover:text-white/80'}`}
                            >
                                Tools
                                <ChevronDown className="w-3.5 h-3.5 opacity-70" style={{ transform: `rotate(${desktopToolsOpen ? 180 : 0}deg)`, transition: 'transform 0.3s' }} />
                            </button>

                            <div id={`${id}-tools`} hidden={!desktopToolsOpen} className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-[100]">
                                <div className="flex flex-col min-w-[140px] p-1.5 bg-[#275085]/95 backdrop-blur-xl rounded-2xl border border-[#275085]/30 shadow-[0_8px_24px_rgba(39,80,133,0.35)]">
                                    {TOOL_ITEMS.map((item) => {
                                        const isActive = item.href === '/blog' ? pathname.startsWith('/blog') : pathname === item.href;
                                        return (
                                            <Link
                                                key={item.label}
                                                href={item.href} prefetch={false} onNavigate={closeSurfaces}
                                                className={`block w-full text-left px-3.5 py-2 text-[13px] font-semibold rounded-xl transition-all duration-200 active:scale-[0.98] ${isActive
                                                    ? 'bg-white/15 text-white'
                                                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                                                    }`}
                                            >
                                                {item.label}
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ════════════════════════════════════════════
                        TABLET (md–lg) — Compact center pill
                       ════════════════════════════════════════════ */}
                    <div className="hidden md:flex lg:hidden absolute left-1/2 -translate-x-1/2 items-center p-1 bg-[#275085]/90 backdrop-blur-md rounded-full shadow-[0_4px_24px_rgba(39,80,133,0.3)] border border-[#275085]/30">
                        {renderRoleSwitcher(true)}

                        {/* Primary nav links (visible on tablet) */}
                        {PRIMARY_ITEMS.map((item) => {
                            const isActive = item.href === '/blog' ? pathname.startsWith('/blog') : pathname === item.href;
                            return (
                                <Link
                                    key={item.label}
                                    href={item.href} prefetch={false} onNavigate={closeSurfaces}
                                    className={`relative px-3 py-1.5 text-[12px] font-semibold transition-all duration-300 rounded-full ${isActive ? 'text-white' : 'text-white hover:text-white/80'
                                        }`}
                                >
                                    <span className="relative z-10">{item.label}</span>
                                </Link>
                            );
                        })}

                        {/* "More" dropdown for overflow items */}
                        <div className="relative">
                            <button
                                type="button"
                                id={`${id}-more-trigger`}
                                aria-expanded={tabletMoreOpen}
                                aria-controls={`${id}-more`}
                                onClick={() => toggleDisclosure('more', false)}
                                className={`relative px-2.5 py-1.5 text-[12px] font-semibold transition-all duration-300 rounded-full ${tabletMoreOpen ? 'bg-white/15 text-white' : 'text-white/70 hover:text-white'}`}
                                aria-label="More navigation items"
                            >
                                <MoreHorizontal className="w-4 h-4" />
                            </button>

                            <div id={`${id}-more`} hidden={!tabletMoreOpen} className="absolute top-full right-0 mt-2 z-[100]">
                                <div className="flex flex-col min-w-[140px] p-1.5 bg-[#275085]/95 backdrop-blur-xl rounded-2xl border border-[#275085]/30 shadow-[0_8px_24px_rgba(39,80,133,0.35)]">
                                    {TOOL_ITEMS.map((item) => {
                                        const isActive = item.href === '/blog' ? pathname.startsWith('/blog') : pathname === item.href;
                                        return (
                                            <Link
                                                key={item.label}
                                                href={item.href} prefetch={false} onNavigate={closeSurfaces}
                                                className={`block w-full text-left px-3.5 py-2 text-[13px] font-semibold rounded-xl transition-all duration-200 active:scale-[0.98] ${isActive
                                                    ? 'bg-white/15 text-white'
                                                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                                                    }`}
                                            >
                                                {item.label}
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ════════════════════════════════════════════
                        DESKTOP Auth Buttons (lg+)
                       ════════════════════════════════════════════ */}
                    <div className="hidden lg:flex items-center p-1 bg-[#275085]/90 backdrop-blur-md rounded-full shadow-[0_4px_24px_rgba(39,80,133,0.3)] border border-[#275085]/30 pointer-events-auto">
                        <Link href="/login" prefetch={false} onNavigate={closeSurfaces} aria-current={isLoginPage ? 'page' : undefined} className={`px-5 py-2 text-sm font-semibold rounded-full transition-all ${isLoginPage ? authHighlight : authIdle}`}>
                            Log in
                        </Link>
                        <Link href="/signup" prefetch={false} onNavigate={closeSurfaces} aria-current={isSignupPage ? 'page' : undefined} className={`relative px-5 py-2 text-sm font-semibold rounded-full transition-all ${isLoginPage ? authIdle : authHighlight}`}>
                            <span className="relative z-10">Sign up</span>
                        </Link>
                    </div>

                    {/* ════════════════════════════════════════════
                        TABLET Auth Buttons (md–lg) — compact
                       ════════════════════════════════════════════ */}
                    <div className="hidden md:flex lg:hidden items-center p-1 bg-[#275085]/90 backdrop-blur-md rounded-full shadow-[0_4px_24px_rgba(39,80,133,0.3)] border border-[#275085]/30 pointer-events-auto">
                        <Link href="/login" prefetch={false} onNavigate={closeSurfaces} aria-current={isLoginPage ? 'page' : undefined} className={`px-3.5 py-1.5 text-[13px] font-semibold rounded-full transition-all ${isLoginPage ? authHighlight : authIdle}`}>
                            Log in
                        </Link>
                        <Link href="/signup" prefetch={false} onNavigate={closeSurfaces} aria-current={isSignupPage ? 'page' : undefined} className={`relative px-3.5 py-1.5 text-[13px] font-semibold rounded-full transition-all ${isLoginPage ? authIdle : authHighlight}`}>
                            <span className="relative z-10">Sign up</span>
                        </Link>
                    </div>

                    {/* ════════════════════════════════════════════
                        MOBILE — Hamburger button (<md)
                       ════════════════════════════════════════════ */}
                    <button
                        type="button"
                        ref={mobileToggleRef}
                        onClick={() => {
                            setDisclosure(null);
                            setMobileOpen(true);
                        }}
                        aria-label="Open navigation menu"
                        aria-expanded={mobileOpen}
                        aria-controls={`${id}-mobile-navigation`}
                        aria-haspopup="dialog"
                        className={`md:hidden ${mobileButtonClass}`}
                    >
                        <Menu aria-hidden="true" className="w-4.5 h-4.5" />
                    </button>
                </div>
            </nav>

            <dialog
                id={`${id}-mobile-navigation`}
                ref={dialogRef}
                aria-label="Navigation menu"
                aria-modal="true"
                onContextMenu={preserveLinkContextMenu}
                onCancel={(event) => {
                    event.preventDefault();
                    setMobileOpen(false);
                }}
                onKeyDown={trapTab}
                className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-transparent overflow-y-auto text-inherit md:hidden backdrop:bg-transparent"
            >
                <div className="fixed inset-0 bg-[#275085]/60 backdrop-blur-xl" aria-hidden="true" onClick={() => setMobileOpen(false)} />
                <div className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 pointer-events-none">
                    <div className="pointer-events-auto">{homeLink}</div>
                    <button
                        type="button"
                        ref={mobileCloseRef}
                        aria-label="Close navigation menu"
                        onClick={() => setMobileOpen(false)}
                        className={`pointer-events-auto ${mobileButtonClass}`}
                    >
                        <X aria-hidden="true" className="w-4.5 h-4.5" />
                    </button>
                </div>

                {/* Menu content */}
                <div className="relative z-10 mx-4 mt-20 p-2 bg-[#275085]/95 backdrop-blur-2xl rounded-[24px] border border-white/10 shadow-[0_24px_80px_rgba(39,80,133,0.5)]">
                    {/* Role switcher (landing pages only) */}
                    {isLandingPage && (
                        <div className="p-3 mb-1">
                            <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/60 mb-3 px-1">
                                I&apos;m a...
                            </p>
                            <div className="flex gap-1.5">
                                {ROLES.map((role) => (
                                    <button
                                        type="button"
                                        key={role.key}
                                        onClick={() => handleRoleSelect(role.key, role.path)}
                                        className={`flex-1 py-2.5 text-[13px] font-bold rounded-full transition-all duration-200 active:scale-95 ${activeRole === role.key
                                            ? 'bg-white/90 text-[#275085] shadow-[0_2px_8px_rgba(0,0,0,0.1)]'
                                            : 'text-white/80 hover:bg-white/10'
                                            }`}
                                    >
                                        {role.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Divider */}
                    {isLandingPage && <div className="h-px bg-white/10 mx-3" />}

                    {/* Nav links */}
                    <div className="p-2">
                        {NAV_ITEMS.map((item) => {
                            const isActive = item.href === '/blog' ? pathname.startsWith('/blog') : pathname === item.href;
                            return (
                                <Link
                                    key={item.label}
                                    href={item.href} prefetch={false} onNavigate={closeSurfaces}
                                    className={`block w-full text-left px-4 py-3 text-[15px] font-semibold rounded-2xl transition-all duration-200 active:scale-[0.98] ${isActive
                                        ? 'bg-white/15 text-white'
                                        : 'text-white/85 hover:bg-white/10 hover:text-white'
                                        }`}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </div>

                    {/* Divider */}
                    <div className="h-px bg-white/10 mx-3" />

                    {/* Auth buttons */}
                    <div className="p-3 flex gap-2">
                        <Link
                            href="/login" prefetch={false} onNavigate={closeSurfaces}
                            aria-current={isLoginPage ? 'page' : undefined}
                            className={`flex-1 text-center py-3 text-[14px] font-bold rounded-full transition-all ${isLoginPage ? authHighlight : mobileAuthIdle}`}
                        >
                            Log in
                        </Link>
                        <Link
                            href="/signup" prefetch={false} onNavigate={closeSurfaces}
                            aria-current={isSignupPage ? 'page' : undefined}
                            className={`flex-1 text-center py-3 text-[14px] font-bold rounded-full transition-all ${isLoginPage ? mobileAuthIdle : authHighlight}`}
                        >
                            Sign up
                        </Link>
                    </div>
                </div>
            </dialog>
        </>
    );
}
