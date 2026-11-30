import React, { useState, useMemo, useRef, useEffect } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import {
    parseReceiptText,
    calculateReceiptShares,
    type ReceiptLineItem,
} from '../../utils/receiptParser';

export interface AppliedReceiptSplit {
    totalAmount: number;
    description: string;
    customShares: Record<string, number>;
    participants: string[];
}

export interface ReceiptSplitterModalProps {
    isOpen: boolean;
    onClose: () => void;
    people: string[];
    activePerson: string;
    onApplySplit: (data: AppliedReceiptSplit) => void;
    onToast: (msg: string, icon?: string) => void;
}

export const ReceiptSplitterModal: React.FC<ReceiptSplitterModalProps> = ({
    isOpen,
    onClose,
    people,
    activePerson,
    onApplySplit,
    onToast,
}) => {
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [rawText, setRawText] = useState('');
    const [showTextInput, setShowTextInput] = useState(false);
    const [items, setItems] = useState<ReceiptLineItem[]>([]);

    // Live Camera Viewfinder State
    const [isCameraActive, setIsCameraActive] = useState(false);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);

    // Quick add manual item
    const [newItemName, setNewItemName] = useState('');
    const [newItemPrice, setNewItemPrice] = useState('');

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const cameraInputRef = useRef<HTMLInputElement | null>(null);

    // Calculate per-person shares
    const { totalBill, perPersonShares, unclaimedTotal } = useMemo(
        () => calculateReceiptShares(items, people),
        [items, people]
    );

    const startLiveCamera = async () => {
        triggerHaptic('light');
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            cameraInputRef.current?.click();
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                },
            });
            streamRef.current = stream;
            setIsCameraActive(true);
        } catch {
            // Permission denied or camera unavailable — fallback to native camera input
            cameraInputRef.current?.click();
        }
    };

    const stopLiveCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        setIsCameraActive(false);
    };

    const capturePhotoFromStream = () => {
        triggerHaptic('medium');
        if (!videoRef.current) return;
        const video = videoRef.current;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
            setImagePreview(dataUrl);
            onToast('Receipt photo captured!', 'photo_camera');
        }
        stopLiveCamera();
    };

    useEffect(() => {
        if (isCameraActive && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [isCameraActive]);

    useEffect(() => {
        if (!isOpen) {
            stopLiveCamera();
        }
    }, [isOpen]);

    useEffect(() => {
        return () => {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach((t) => t.stop());
            }
        };
    }, []);

    const handleClose = () => {
        stopLiveCamera();
        onClose();
    };

    if (!isOpen) return null;

    const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        triggerHaptic('light');
        const reader = new FileReader();
        reader.onload = (ev) => {
            setImagePreview(ev.target?.result as string);
            onToast('Receipt photo attached! Add or paste items below.', 'photo_camera');
        };
        reader.readAsDataURL(file);
    };

    const handleParseText = () => {
        triggerHaptic('medium');
        if (!rawText.trim()) {
            onToast('Please enter or paste receipt text', 'warning');
            return;
        }

        const parsed = parseReceiptText(rawText, [activePerson]);
        if (parsed.length === 0) {
            onToast('Could not find item lines with prices. Try adding items manually.', 'warning');
            return;
        }

        setItems((prev) => [...prev, ...parsed]);
        setShowTextInput(false);
        setRawText('');
        onToast(`Extracted ${parsed.length} items from receipt!`, 'check_circle');
    };

    const handleAddItemManual = (e: React.FormEvent) => {
        e.preventDefault();
        const price = parseFloat(newItemPrice);
        if (!newItemName.trim() || isNaN(price) || price <= 0) {
            onToast('Enter a valid item name and price', 'warning');
            return;
        }

        triggerHaptic('light');
        const item: ReceiptLineItem = {
            id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: newItemName.trim(),
            price,
            qty: 1,
            claimedBy: [activePerson],
        };

        setItems((prev) => [...prev, item]);
        setNewItemName('');
        setNewItemPrice('');
    };

    const handleDeleteItem = (id: string) => {
        triggerHaptic('light');
        setItems((prev) => prev.filter((it) => it.id !== id));
    };

    const handleToggleClaimant = (itemId: string, person: string) => {
        triggerHaptic('selection');
        setItems((prev) =>
            prev.map((item) => {
                if (item.id !== itemId) return item;
                const exists = item.claimedBy.includes(person);
                const nextClaimed = exists
                    ? item.claimedBy.filter((p) => p !== person)
                    : [...item.claimedBy, person];
                return { ...item, claimedBy: nextClaimed };
            })
        );
    };

    const handleClaimAll = (itemId: string) => {
        triggerHaptic('selection');
        setItems((prev) =>
            prev.map((item) => {
                if (item.id !== itemId) return item;
                const isAllClaimed = item.claimedBy.length === people.length;
                return { ...item, claimedBy: isAllClaimed ? [activePerson] : [...people] };
            })
        );
    };

    const handleSplitUnclaimedEqually = () => {
        triggerHaptic('light');
        setItems((prev) =>
            prev.map((item) =>
                item.claimedBy.length === 0 ? { ...item, claimedBy: [...people] } : item
            )
        );
        onToast('Unclaimed items split equally among all members', 'check_circle');
    };

    const handleApply = () => {
        if (items.length === 0) {
            onToast('Please add at least one line item', 'warning');
            return;
        }

        if (totalBill <= 0) {
            onToast('Total bill must be greater than 0', 'warning');
            return;
        }

        if (unclaimedTotal > 0) {
            onToast(
                `Please claim remaining ₹${unclaimedTotal.toLocaleString('en-IN')} or tap "Split equally"`,
                'warning'
            );
            return;
        }

        // Gather participating members with share > 0
        const activeParticipants = people.filter((p) => (perPersonShares[p] || 0) > 0);
        if (activeParticipants.length === 0) {
            onToast('Please claim items for at least one member', 'warning');
            return;
        }

        triggerHaptic('success');

        // Build item description summary
        const topItems = items.slice(0, 3).map((it) => it.name).join(', ');
        const extraCount = items.length - 3;
        const description = extraCount > 0
            ? `Receipt: ${topItems} & ${extraCount} more`
            : `Receipt: ${topItems || 'Bill'}`;

        onApplySplit({
            totalAmount: totalBill,
            description,
            customShares: perPersonShares,
            participants: activeParticipants,
        });

        onToast(`Receipt split of ₹${totalBill} applied to group split!`, 'check_circle');
        onClose();
    };

    return (
        <div
            className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
            onClick={handleClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl border border-outline-variant/30 max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-card-enter"
            >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/20 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <AppIcon name="receipt_long" className="text-[18px]" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-on-surface font-headline leading-tight">
                                Bill &amp; Receipt Item Splitter
                            </h3>
                            <p className="text-[11px] text-on-surface-variant">
                                Snap a photo &amp; assign dishes to members
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer text-on-surface-variant transition-colors"
                        aria-label="Close modal"
                    >
                        <AppIcon name="close" className="text-[18px]" />
                    </button>
                </div>

                {/* Live Camera Viewfinder Overlay */}
                {isCameraActive && (
                    <div className="relative w-full h-72 bg-black flex flex-col items-center justify-between p-3 shrink-0">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="relative z-10 w-full flex items-center justify-between px-2">
                            <span className="text-[11px] font-bold text-white bg-black/60 px-2.5 py-1 rounded-full backdrop-blur-xs">
                                Align receipt in frame
                            </span>
                            <button
                                type="button"
                                onClick={stopLiveCamera}
                                className="w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer hover:bg-black/80"
                            >
                                <AppIcon name="close" className="text-[15px]" />
                            </button>
                        </div>

                        {/* Shutter Button */}
                        <div className="relative z-10 flex items-center justify-center pb-2">
                            <button
                                type="button"
                                onClick={capturePhotoFromStream}
                                className="w-14 h-14 rounded-full border-4 border-white bg-primary text-white flex items-center justify-center shadow-lg active:scale-90 transition-transform cursor-pointer"
                                title="Capture receipt photo"
                            >
                                <AppIcon name="camera" className="text-[22px]" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Modal Scrollable Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3.5 overscroll-contain">
                    {/* Capture / Upload Bar */}
                    <div className="grid grid-cols-2 gap-2">
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleImageSelect}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={startLiveCamera}
                            className="h-10 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                        >
                            <AppIcon name="photo_camera" className="text-[18px] text-primary" />
                            <span>Snap Photo</span>
                        </button>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageSelect}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="h-10 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                        >
                            <AppIcon name="image" className="text-[18px] text-secondary" />
                            <span>Upload Gallery</span>
                        </button>
                    </div>

                    {/* Receipt Image Thumbnail (if attached) */}
                    {imagePreview && (
                        <div className="relative rounded-2xl overflow-hidden border border-outline-variant/30 max-h-44 bg-surface-container-low flex items-center justify-center">
                            <img
                                src={imagePreview}
                                alt="Receipt preview"
                                className="object-contain max-h-44 w-full"
                            />
                            <button
                                type="button"
                                onClick={() => setImagePreview(null)}
                                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer hover:bg-black/80 transition-colors"
                                title="Remove photo"
                            >
                                <AppIcon name="close" className="text-[15px]" />
                            </button>
                        </div>
                    )}

                    {/* Text / OCR Paste Toggle */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <button
                                type="button"
                                onClick={() => setShowTextInput((prev) => !prev)}
                                className="text-xs font-semibold text-primary flex items-center gap-1 cursor-pointer hover:underline"
                            >
                                <AppIcon name={showTextInput ? 'expand_less' : 'text_snippet'} className="text-[16px]" />
                                <span>{showTextInput ? 'Hide OCR text box' : 'Paste / Extract receipt text'}</span>
                            </button>
                            {items.length > 0 && (
                                <span className="text-[11px] font-mono font-bold text-on-surface-variant">
                                    {items.length} {items.length === 1 ? 'item' : 'items'}
                                </span>
                            )}
                        </div>

                        {showTextInput && (
                            <div className="space-y-2 p-3 rounded-2xl bg-surface-container-low border border-outline-variant/30 animate-in fade-in duration-150">
                                <textarea
                                    value={rawText}
                                    onChange={(e) => setRawText(e.target.value)}
                                    placeholder="Paste receipt lines from Google Lens or Apple Live Text...&#10;e.g.&#10;Paneer Butter Masala 450&#10;3 Butter Naan 180&#10;Cold Drink 60"
                                    rows={3}
                                    className="w-full p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono focus:outline-none focus:border-primary text-on-surface"
                                />
                                <button
                                    type="button"
                                    onClick={handleParseText}
                                    className="w-full h-9 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:bg-primary-container transition-colors active:scale-[0.99]"
                                >
                                    Auto-Extract Line Items
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Manual Add Line Item Form */}
                    <form onSubmit={handleAddItemManual} className="flex items-center gap-2">
                        <input
                            type="text"
                            value={newItemName}
                            onChange={(e) => setNewItemName(e.target.value)}
                            placeholder="Add dish (e.g. Pizza)"
                            className="flex-1 h-9 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                        />
                        <div className="relative w-24 shrink-0">
                            <span className="absolute left-2.5 top-2 text-xs font-mono font-bold text-on-surface-variant">₹</span>
                            <input
                                type="number"
                                min="0"
                                step="1"
                                value={newItemPrice}
                                onChange={(e) => setNewItemPrice(e.target.value)}
                                placeholder="350"
                                className="w-full h-9 pl-6 pr-2 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-mono font-bold focus:outline-none focus:border-primary text-on-surface"
                            />
                        </div>
                        <button
                            type="submit"
                            className="h-9 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold shrink-0 cursor-pointer active:scale-95 transition-transform"
                        >
                            + Add
                        </button>
                    </form>

                    {/* List of Line Items with Claimant Chips */}
                    <div className="space-y-2.5">
                        {items.length === 0 ? (
                            <div className="p-6 rounded-2xl bg-surface-container-low text-center text-xs text-on-surface-variant border border-dashed border-outline-variant/40 space-y-1">
                                <p className="font-semibold text-on-surface">No line items added yet.</p>
                                <p className="text-[11px]">
                                    Snap a check, paste OCR text, or type dishes above.
                                </p>
                            </div>
                        ) : (
                            items.map((item, idx) => {
                                const claimantsCount = item.claimedBy.length;
                                const perPersonPrice = claimantsCount > 0
                                    ? Math.round((item.price / claimantsCount) * 100) / 100
                                    : item.price;
                                const isAllClaimed = item.claimedBy.length === people.length;

                                return (
                                    <div
                                        key={item.id}
                                        className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-2.5 shadow-2xs"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="w-5 h-5 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                                                    {idx + 1}
                                                </span>
                                                <h4 className="font-bold text-xs text-on-surface leading-snug">
                                                    {item.name}
                                                </h4>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="font-mono font-bold text-xs text-primary">
                                                    ₹{item.price}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteItem(item.id)}
                                                    className="w-6 h-6 rounded-full hover:bg-error/10 text-error flex items-center justify-center cursor-pointer transition-colors"
                                                    title="Delete item"
                                                >
                                                    <AppIcon name="delete" className="text-[14px]" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Claimant Selector Chips */}
                                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                            <button
                                                type="button"
                                                onClick={() => handleClaimAll(item.id)}
                                                className={`h-7 px-2.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                                    isAllClaimed
                                                        ? 'bg-secondary text-on-secondary border-secondary'
                                                        : 'bg-surface-container-lowest hover:bg-surface-container border-outline-variant/30 text-on-surface-variant'
                                                }`}
                                            >
                                                Split All
                                            </button>
                                            {people.map((person) => {
                                                const isClaimed = item.claimedBy.includes(person);
                                                return (
                                                    <button
                                                        key={person}
                                                        type="button"
                                                        onClick={() => handleToggleClaimant(item.id, person)}
                                                        className={`h-7 px-2 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                                                            isClaimed
                                                                ? 'bg-primary text-on-primary border-primary shadow-2xs'
                                                                : 'bg-surface-container-lowest hover:bg-surface-container border-outline-variant/30 text-on-surface-variant'
                                                        }`}
                                                    >
                                                        <span
                                                            className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 ${
                                                                isClaimed
                                                                    ? 'bg-on-primary/20 text-on-primary'
                                                                    : 'bg-surface-container-high text-on-surface'
                                                            }`}
                                                        >
                                                            {person.charAt(0).toUpperCase()}
                                                        </span>
                                                        <span className="truncate max-w-[80px]">{person}</span>
                                                        {isClaimed && (
                                                            <AppIcon name="check" className="text-[12px]" />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {/* Cost attribution footer for this item */}
                                        <div className="text-[10px] font-mono text-on-surface-variant flex items-center justify-between pt-1.5 border-t border-outline-variant/15">
                                            <span>
                                                {claimantsCount === 0 ? (
                                                    <span className="text-amber-600 font-semibold">
                                                        ⚠️ Unclaimed (tap members above)
                                                    </span>
                                                ) : (
                                                    <span>
                                                        Claimed by {claimantsCount} {claimantsCount === 1 ? 'member' : 'members'}
                                                    </span>
                                                )}
                                            </span>
                                            {claimantsCount > 0 && (
                                                <span className="font-bold text-on-surface">
                                                    ₹{perPersonPrice} / person
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Modal Sticky Bottom Summary & Apply Bar */}
                <div className="p-3.5 sm:p-4 bg-surface-container-lowest border-t border-outline-variant/20 space-y-2.5 shrink-0 pb-safe">
                    <div className="flex items-center justify-between">
                        <div>
                            <span className="text-[10px] font-bold text-on-surface-variant font-mono uppercase tracking-wider block">
                                Calculated Total
                            </span>
                            <span className="text-lg font-mono font-bold text-on-surface">
                                ₹{totalBill.toLocaleString('en-IN')}
                            </span>
                        </div>
                        {unclaimedTotal > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-full">
                                    ₹{unclaimedTotal.toLocaleString('en-IN')} unclaimed
                                </span>
                                <button
                                    type="button"
                                    onClick={handleSplitUnclaimedEqually}
                                    className="text-[10px] font-bold text-primary hover:underline bg-primary/10 px-2 py-0.5 rounded-full cursor-pointer transition-colors"
                                    title="Assign all unclaimed items equally to all members"
                                >
                                    Split equally
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Per-Person Allocation Pills */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                        {people.map((person) => {
                            const share = perPersonShares[person] || 0;
                            return (
                                <div
                                    key={person}
                                    className={`px-2.5 py-1 rounded-xl border text-[10px] font-mono shrink-0 flex items-center gap-1.5 ${
                                        share > 0
                                            ? 'bg-primary/10 border-primary/25 text-primary font-bold'
                                            : 'bg-surface-container-low border-outline-variant/20 text-on-surface-variant opacity-60'
                                    }`}
                                >
                                    <span>{person}:</span>
                                    <span>₹{share.toLocaleString('en-IN')}</span>
                                </div>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={handleApply}
                        disabled={items.length === 0}
                        className="w-full h-11 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-[0.99] transition-transform shadow-xs"
                    >
                        <AppIcon name="call_split" className="text-[17px]" />
                        <span>Apply to Group Split (₹{totalBill.toLocaleString('en-IN')})</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
