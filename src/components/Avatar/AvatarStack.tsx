import React, { useEffect, useState } from 'react';
import { Avatar } from './index';
import { triggerHaptic } from '../../utils/haptics';

export interface AvatarStackProps {
    participants: string[];
    maxVisible?: number;
    autoCollapseMs?: number;
    size?: 'sm' | 'md';
    className?: string;
}

const DEFAULT_MAX_VISIBLE = 5;
const DEFAULT_AUTO_COLLAPSE_MS = 5000;

/**
 * Interactive overlapping avatar stack for participant lists.
 * Shows only circular avatars (with a +N overflow badge when truncated),
 * smoothly expanding the name of whichever avatar is tapped and collapsing
 * automatically when another avatar is tapped or after `autoCollapseMs`.
 */
export const AvatarStack: React.FC<AvatarStackProps> = ({
    participants,
    maxVisible = DEFAULT_MAX_VISIBLE,
    autoCollapseMs = DEFAULT_AUTO_COLLAPSE_MS,
    size = 'sm',
    className = '',
}) => {
    const [activeName, setActiveName] = useState<string | null>(null);
    const [showAllOverflow, setShowAllOverflow] = useState(false);

    useEffect(() => {
        if (!activeName) return;
        const timer = window.setTimeout(() => {
            setActiveName(null);
        }, autoCollapseMs);
        return () => window.clearTimeout(timer);
    }, [activeName, autoCollapseMs]);

    const cleanParticipants = Array.from(
        new Set((participants || []).map((p) => String(p || '').trim()).filter(Boolean))
    );

    if (cleanParticipants.length === 0) return null;

    const hasOverflow = !showAllOverflow && cleanParticipants.length > maxVisible;
    const visibleList = hasOverflow
        ? cleanParticipants.slice(0, maxVisible)
        : cleanParticipants;
    const overflowCount = cleanParticipants.length - visibleList.length;

    const badgeDimensions = size === 'md' ? 'w-9 h-9 text-[11px]' : 'w-7 h-7 text-[10px]';

    const handleAvatarTap = (e: React.MouseEvent, person: string) => {
        e.stopPropagation();
        triggerHaptic('selection');
        setActiveName((prev) => (prev === person ? null : person));
    };

    const handleOverflowTap = (e: React.MouseEvent) => {
        e.stopPropagation();
        triggerHaptic('light');
        setShowAllOverflow(true);
    };

    return (
        <div
            className={`flex items-center flex-wrap gap-y-1.5 ${className}`.trim()}
            role="group"
            aria-label={`Participants (${cleanParticipants.length})`}
        >
            {visibleList.map((person, idx) => {
                const isActive = activeName === person;
                const overlapClass =
                    idx === 0 ? '' : isActive ? 'ml-1.5' : '-ml-2';

                return (
                    <button
                        key={person}
                        type="button"
                        onClick={(e) => handleAvatarTap(e, person)}
                        aria-pressed={isActive}
                        aria-label={person}
                        title={person}
                        className={`group relative inline-flex items-center rounded-full cursor-pointer select-none transition-[transform,colors,padding,margin,border-color,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-hidden ${overlapClass} ${
                            isActive
                                ? 'z-20 mr-1.5 bg-surface-card-subtle border border-primary/40 ring-2 ring-primary/20 pr-2.5 pl-0.5 py-0.5 gap-1.5 shadow-xs'
                                : 'z-10 hover:z-20 border border-transparent hover:-translate-y-0.5 active:scale-95'
                        }`}
                    >
                        <Avatar
                            name={person}
                            size={size}
                            className={`transition-shadow duration-300 ${
                                isActive
                                    ? 'ring-1 ring-primary/30'
                                    : 'ring-2 ring-surface-card'
                            }`}
                        />
                        <span
                            className={`text-xs font-semibold text-on-surface whitespace-nowrap overflow-hidden transition-[max-width,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                isActive
                                    ? 'max-w-[140px] opacity-100 translate-x-0'
                                    : 'max-w-0 opacity-0 -translate-x-1'
                            }`}
                        >
                            {person}
                        </span>
                    </button>
                );
            })}

            {hasOverflow && overflowCount > 0 && (
                <button
                    type="button"
                    onClick={handleOverflowTap}
                    title={`Show ${overflowCount} more ${overflowCount === 1 ? 'participant' : 'participants'}`}
                    aria-label={`Show ${overflowCount} more participants`}
                    className={`relative z-10 -ml-2 rounded-full bg-surface-card-subtle hover:bg-surface-container text-on-surface-variant hover:text-primary border border-border-strong ring-2 ring-surface-card font-mono font-semibold flex items-center justify-center cursor-pointer transition-[transform,colors] duration-200 hover:z-20 active:scale-95 shrink-0 ${badgeDimensions}`}
                >
                    +{overflowCount}
                </button>
            )}
        </div>
    );
};

export default AvatarStack;
