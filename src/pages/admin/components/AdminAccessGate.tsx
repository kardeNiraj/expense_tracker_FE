import React, { useId, useState } from 'react';
import { useExpense } from '../../../context';
import { AppIcon } from '../../../components';

export const AdminAccessGate: React.FC = () => {
    const {
        isAuthenticated,
        user,
        groups,
        unlockProfileSwitch,
        unlockRoomAdmin,
        setActiveTab,
        showToast,
    } = useExpense();
    const [passcode, setPasscode] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isUnlockingRooms, setIsUnlockingRooms] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);
    const inputId = useId();

    const managedRooms = groups.filter(
        (g) => g.isOwner || g.isRoomAdmin || (user?.userId && g.createdByUserId === user.userId)
    );

    const handleRoomAdminUnlock = async () => {
        setIsUnlockingRooms(true);
        setErrorText(null);
        try {
            const res = await unlockRoomAdmin();
            if (res.ok) {
                showToast(
                    `Room Admin unlocked (${res.roomCount ?? managedRooms.length} ${(res.roomCount ?? managedRooms.length) === 1 ? 'room' : 'rooms'})`,
                    'admin_panel_settings'
                );
            } else {
                setErrorText(res.message || 'Could not unlock Room Admin console.');
            }
        } finally {
            setIsUnlockingRooms(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        setErrorText(null);
        try {
            const ok = await unlockProfileSwitch(passcode);
            if (ok) {
                setPasscode('');
                showToast('Admin Console unlocked', 'admin_panel_settings');
            } else {
                setErrorText('Invalid room or platform admin passcode. Access denied.');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-[80vh] w-full flex flex-col items-center justify-center py-8 px-1">
            <div className="w-full bg-surface-card border border-border-subtle rounded-3xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-5">
                <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <AppIcon name="admin_panel_settings" className="text-[26px]" />
                    </div>
                    <div>
                        <span className="label-pill text-primary uppercase block">
                            Scoped Access Control
                        </span>
                        <h1 className="headline-md text-on-surface">
                            Admin Console
                        </h1>
                    </div>
                </div>

                <p className="text-xs text-on-surface-variant leading-relaxed">
                    Manage only the rooms you own or administer—device approvals, member locks, roles, and permanent room cleanup. Other rooms stay strictly isolated.
                </p>

                {/* 1-Tap Account Unlock for Signed-In Room Owners & Admins */}
                {isAuthenticated && managedRooms.length > 0 ? (
                    <div className="p-3.5 rounded-2xl bg-primary/8 border border-primary/25 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-on-surface">
                                Unlock as Room Admin
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-mono font-bold">
                                {managedRooms.length} {managedRooms.length === 1 ? 'room' : 'rooms'}
                            </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant">
                            Signed in as <strong className="text-on-surface">{user?.name}</strong>. Open the console scoped strictly to rooms under you.
                        </p>
                        <button
                            type="button"
                            disabled={isUnlockingRooms || isSubmitting}
                            onClick={() => void handleRoomAdminUnlock()}
                            className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-dark cursor-pointer transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
                        >
                            <AppIcon name="shield_person" className="text-[17px]" />
                            <span>
                                {isUnlockingRooms ? 'Unlocking...' : 'Unlock My Rooms Console'}
                            </span>
                        </button>
                    </div>
                ) : (
                    <div className="p-3 rounded-2xl bg-surface-card-subtle border border-border-subtle text-[11px] text-on-surface-variant leading-relaxed">
                        Create a room in <strong className="text-on-surface">Rooms</strong> (or ask a room owner to make you <strong className="text-on-surface">Admin</strong>) to become a Trip Admin, or enter a room&apos;s Admin Passcode below.
                    </div>
                )}

                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-on-surface-variant">
                    <span className="flex-1 h-px bg-border-subtle" />
                    <span>Or unlock with passcode</span>
                    <span className="flex-1 h-px bg-border-subtle" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label
                            htmlFor={inputId}
                            className="text-xs font-semibold text-on-surface-variant block mb-1.5"
                        >
                            Room or Platform Admin Passcode
                        </label>
                        <input
                            id={inputId}
                            type="password"
                            value={passcode}
                            onChange={(e) => {
                                setPasscode(e.target.value);
                                setErrorText(null);
                            }}
                            placeholder="e.g. ADM-XXXXXX or platform passcode"
                            className={`w-full h-11 px-3.5 rounded-xl bg-surface-card-subtle text-sm font-mono text-on-surface border focus:outline-none transition-colors ${
                                errorText
                                    ? 'border-negative focus:border-negative'
                                    : 'border-border-strong focus:border-primary'
                            }`}
                            required
                        />
                        {errorText && (
                            <span className="text-[11px] text-negative mt-1 block font-medium">
                                {errorText}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => setActiveTab('dashboard')}
                            className="h-11 px-4 rounded-xl bg-surface-card-subtle text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                        >
                            Back to App
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting || isUnlockingRooms}
                            className="flex-1 h-11 rounded-xl bg-secondary text-on-secondary text-xs font-bold hover:bg-secondary/90 cursor-pointer transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
                        >
                            <AppIcon name="lock_open" className="text-[16px]" />
                            <span>{isSubmitting ? 'Verifying...' : 'Verify Passcode'}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AdminAccessGate;

