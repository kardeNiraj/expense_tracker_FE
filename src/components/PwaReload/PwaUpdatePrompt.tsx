import React, { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { triggerHaptic } from '../../utils/haptics';
import { AppIcon } from '../Icon/AppIcon';

export const PwaUpdatePrompt: React.FC = () => {
    const {
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        onRegistered(r) {
            if (r) {
                // Check for updates every 10 minutes
                setInterval(() => {
                    r.update().catch(() => {});
                }, 10 * 60 * 1000);
            }
        },
        onRegisterError(error) {
            console.error('SW registration error:', error);
        },
    });

    // Check for updates whenever user returns to the app from background
    useEffect(() => {
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && 'serviceWorker' in navigator) {
                navigator.serviceWorker.ready.then((reg) => {
                    reg.update().catch(() => {});
                }).catch(() => {});
            }
        };

        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    }, []);

    const [isReloading, setIsReloading] = useState(false);

    if (!needRefresh) return null;

    const handleReload = () => {
        triggerHaptic('success');
        setIsReloading(true);
        updateServiceWorker(true);
    };

    return (
        <div className="fixed top-3 inset-x-0 z-70 flex justify-center px-4 animate-in slide-in-from-top duration-300 pointer-events-auto">
            <div className="bg-primary text-on-primary px-4 py-3 rounded-2xl shadow-lg flex items-center gap-3 border border-primary-dark max-w-sm w-full justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                        <AppIcon name="refresh" className="text-[18px] text-white" />
                    </div>
                    <div className="min-w-0 text-left">
                        <div className="font-semibold text-xs truncate">SplitNest UI update ready</div>
                        <div className="text-[11px] text-on-primary/80 truncate">Tap Reload to apply the refreshed layout</div>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        disabled={isReloading}
                        onClick={handleReload}
                        className="h-8 px-3 rounded-xl bg-white text-primary text-xs font-bold hover:bg-neutral-100 transition-colors shadow-xs cursor-pointer active:scale-95 flex items-center gap-1.5 disabled:opacity-80"
                    >
                        {isReloading && <AppIcon name="refresh" className="text-[14px] animate-spin text-primary" />}
                        <span>{isReloading ? 'Updating...' : 'Reload'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setNeedRefresh(false)}
                        className="w-8 h-8 rounded-xl text-on-primary hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
                        title="Dismiss"
                    >
                        <AppIcon name="close" className="text-[16px]" />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PwaUpdatePrompt;

