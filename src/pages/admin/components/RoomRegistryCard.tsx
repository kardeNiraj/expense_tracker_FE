import React, { useId, useMemo, useState } from 'react';
import type { AdminRoomSummary } from '../../../api/types';
import { AppIcon } from '../../../components';
import { formatCurrency } from '../../../utils/formatters';

interface RoomRegistryCardProps {
    rooms: AdminRoomSummary[];
    selectedGroupId: string;
    onSelectRoom: (groupId: string) => void;
    onDeleteRoom?: (room: AdminRoomSummary) => void;
}

type RoomStatusFilter = 'all' | 'ACTIVE' | 'ARCHIVED' | 'CLOSED';

export const RoomRegistryCard: React.FC<RoomRegistryCardProps> = ({
    rooms,
    selectedGroupId,
    onSelectRoom,
    onDeleteRoom,
}) => {
    const [statusFilter, setStatusFilter] = useState<RoomStatusFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const searchId = useId();

    const filteredRooms = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return rooms.filter((r) => {
            if (statusFilter !== 'all' && r.status !== statusFilter) return false;
            if (!q) return true;
            return (
                r.name.toLowerCase().includes(q) ||
                (r.subtitle || '').toLowerCase().includes(q) ||
                r.createdByName.toLowerCase().includes(q) ||
                r.groupId.toLowerCase().includes(q)
            );
        });
    }, [rooms, statusFilter, searchQuery]);

    const filterChips: { id: RoomStatusFilter; label: string }[] = [
        { id: 'all', label: `All (${rooms.length})` },
        { id: 'ACTIVE', label: 'Active' },
        { id: 'ARCHIVED', label: 'Archived' },
        { id: 'CLOSED', label: 'Closed' },
    ];

    return (
        <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-baseline gap-2 min-w-0">
                    <h2 className="font-headline font-bold text-sm text-on-surface">
                        Rooms
                    </h2>
                    <span className="text-[11px] font-mono text-on-surface-variant">
                        {filteredRooms.length} of {rooms.length}
                    </span>
                </div>
                {selectedGroupId !== 'ALL' && (
                    <button
                        type="button"
                        onClick={() => onSelectRoom('ALL')}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                        Reset scope
                    </button>
                )}
            </div>

            {/* Search Input */}
            <div className="relative">
                <AppIcon
                    name="search"
                    className="text-[17px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                    id={searchId}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search room, owner, or ID..."
                    aria-label="Search rooms by name, owner, or group ID"
                    className="w-full h-9.5 pl-9 pr-3 rounded-xl bg-surface-card border border-border-subtle text-xs text-on-surface focus:border-primary focus:outline-none"
                />
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {filterChips.map((chip) => {
                    const active = statusFilter === chip.id;
                    return (
                        <button
                            key={chip.id}
                            type="button"
                            onClick={() => setStatusFilter(chip.id)}
                            className={`h-7 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors border ${
                                active
                                    ? 'bg-primary text-on-primary border-primary font-bold'
                                    : 'bg-surface-card text-on-surface-variant hover:text-on-surface border-border-subtle'
                            }`}
                        >
                            {chip.label}
                        </button>
                    );
                })}
            </div>

            {/* Room List */}
            {filteredRooms.length === 0 ? (
                <div className="p-6 rounded-2xl bg-surface-card border border-border-subtle text-center text-xs text-on-surface-variant">
                    No rooms match the active filter.
                </div>
            ) : (
                <div className="space-y-2">
                    {filteredRooms.map((room) => {
                        const isSelected = selectedGroupId === room.groupId;
                        const statusBadge =
                            room.status === 'ACTIVE'
                                ? 'bg-status-settled-bg text-status-settled-text'
                                : room.status === 'ARCHIVED'
                                ? 'bg-status-pending-bg text-status-pending-text'
                                : 'bg-surface-card-subtle text-on-surface-variant';

                        return (
                            <div
                                key={room.groupId}
                                className={`rounded-2xl border p-3.5 space-y-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-colors ${
                                    isSelected
                                        ? 'bg-primary/5 border-primary/45'
                                        : 'bg-surface-card border-border-subtle hover:border-border-strong'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        <span className="w-9 h-9 rounded-xl bg-surface-card-subtle border border-border-subtle flex items-center justify-center text-primary shrink-0">
                                            <AppIcon name={room.icon || 'groups'} className="text-[19px]" />
                                        </span>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <h3 className="font-semibold text-[14px] text-on-surface truncate">
                                                    {room.name}
                                                </h3>
                                                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold uppercase shrink-0 ${statusBadge}`}>
                                                    {room.status}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                                                {room.createdByName}
                                                {room.createdAt ? ` · ${room.createdAt.slice(0, 10)}` : ''}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => onSelectRoom(isSelected ? 'ALL' : room.groupId)}
                                            className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                                                isSelected
                                                    ? 'bg-primary/15 text-primary border border-primary/30'
                                                    : 'bg-surface-card-subtle hover:bg-surface-container text-on-surface border border-border-subtle'
                                            }`}
                                        >
                                            {isSelected ? 'Scoped' : 'Inspect'}
                                        </button>

                                        {room.canDelete && onDeleteRoom && (
                                            <button
                                                type="button"
                                                onClick={() => onDeleteRoom(room)}
                                                className="w-8 h-8 rounded-lg bg-surface-card-subtle hover:bg-error-container text-on-surface-variant hover:text-negative border border-border-subtle flex items-center justify-center cursor-pointer transition-colors shrink-0"
                                                title={`Permanently delete room "${room.name}"`}
                                                aria-label={`Permanently delete room ${room.name}`}
                                            >
                                                <AppIcon name="delete_forever" className="text-[17px]" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Compact Single-Row Metrics Strip */}
                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle text-[11px] font-mono tabular-nums text-on-surface-variant">
                                    <span>
                                        Members <strong className="text-on-surface">{room.claimedMemberCount}/{room.memberCount}</strong>
                                    </span>
                                    <span>
                                        Spend <strong className="text-on-surface">{formatCurrency(room.totalSpend)}</strong>
                                    </span>
                                    <span>
                                        Due{' '}
                                        <strong className={room.pendingSettlementsAmount > 0 ? 'text-status-pending-text' : 'text-on-surface'}>
                                            {formatCurrency(room.pendingSettlementsAmount)}
                                        </strong>
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default RoomRegistryCard;

