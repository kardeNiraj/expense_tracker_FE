import React, { useState, useEffect, useRef } from 'react';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { parseVoiceExpense, type ParsedVoiceExpense } from '../../utils/voiceExpenseParser';

// Cross-browser SpeechRecognition types
interface SpeechRecognitionErrorEvent extends Event {
    error: string;
    message?: string;
}

interface SpeechRecognitionEvent extends Event {
    resultIndex: number;
    results: {
        length: number;
        item: (index: number) => {
            isFinal: boolean;
            length: number;
            item: (index: number) => { transcript: string; confidence: number };
        };
        [index: number]: {
            isFinal: boolean;
            [index: number]: { transcript: string; confidence: number };
        };
    };
}

interface ISpeechRecognition extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onerror: ((this: ISpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
    onend: ((this: ISpeechRecognition, ev: Event) => void) | null;
    onresult: ((this: ISpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
}

interface SpeechRecognitionConstructor {
    new (): ISpeechRecognition;
}

export interface VoiceExpenseButtonProps {
    people: string[];
    detectCategory: (desc: string) => string | null;
    onExpenseParsed: (parsed: ParsedVoiceExpense) => void;
    onToast: (msg: string, icon?: string) => void;
    autoStart?: boolean;
    onAutoStartConsumed?: () => void;
}

export const VoiceExpenseButton: React.FC<VoiceExpenseButtonProps> = ({
    people,
    detectCategory,
    onExpenseParsed,
    onToast,
    autoStart,
    onAutoStartConsumed,
}) => {
    const [isListening, setIsListening] = useState(false);
    const [interimText, setInterimText] = useState('');
    const [isSupported, setIsSupported] = useState(true);
    const [showFallbackModal, setShowFallbackModal] = useState(false);
    const [fallbackText, setFallbackText] = useState('');

    const recognitionRef = useRef<ISpeechRecognition | null>(null);
    const finalizedRef = useRef(false);

    useEffect(() => {
        const SpeechRec =
            (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor }).SpeechRecognition ||
            (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructor }).webkitSpeechRecognition;

        if (!SpeechRec) {
            setIsSupported(false);
            return;
        }

        try {
            const rec = new SpeechRec();
            rec.continuous = false;
            rec.interimResults = true;
            const userLang = navigator.language || 'en-IN';
            rec.lang = userLang.startsWith('en') ? userLang : 'en-IN';

            rec.onresult = (event: SpeechRecognitionEvent) => {
                let current = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const res = event.results[i];
                    if (res && res[0]) {
                        current += res[0].transcript;
                    }
                }
                setInterimText(current);
            };

            rec.onend = () => {
                setIsListening(false);
            };

            rec.onerror = (event: SpeechRecognitionErrorEvent) => {
                setIsListening(false);
                if (event.error === 'not-allowed') {
                    onToast('Microphone access denied in browser settings', 'mic_off');
                } else if (event.error === 'network') {
                    onToast('Browser speech service unreachable. You can type the phrase directly!', 'wifi_off');
                    setShowFallbackModal(true);
                } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
                    onToast(`Voice input notice: ${event.error}`, 'info');
                }
            };

            recognitionRef.current = rec;
        } catch {
            setIsSupported(false);
        }

        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.abort();
            }
        };
    }, [onToast]);

    const handleToggleListening = () => {
        if (!isSupported) {
            setShowFallbackModal(true);
            return;
        }

        if (isListening) {
            triggerHaptic('light');
            recognitionRef.current?.stop();
            setIsListening(false);
            if (interimText.trim()) {
                finalizeTranscript(interimText.trim());
            }
        } else {
            triggerHaptic('medium');
            finalizedRef.current = false;
            setInterimText('');
            try {
                recognitionRef.current?.start();
                setIsListening(true);
            } catch {
                // In case it was already active, attempt one clean restart
                try {
                    recognitionRef.current?.stop();
                    setTimeout(() => {
                        try {
                            recognitionRef.current?.start();
                            setIsListening(true);
                        } catch {
                            setIsListening(false);
                        }
                    }, 100);
                } catch {
                    setIsListening(false);
                }
            }
        }
    };

    const finalizeTranscript = (text: string) => {
        if (finalizedRef.current || !text.trim()) return;
        finalizedRef.current = true;
        const parsed = parseVoiceExpense(text.trim(), people, detectCategory);
        onExpenseParsed(parsed);
        triggerHaptic('success');
        if (parsed.amount) {
            onToast(
                `Logged: ₹${parsed.amount} for "${parsed.description}"${
                    parsed.category ? ` (${parsed.category})` : ''
                }`,
                'record_voice_over'
            );
        } else {
            onToast(`Filled: "${parsed.description}"`, 'record_voice_over');
        }
        setInterimText('');
    };

    const handleApplyFallback = (e: React.FormEvent) => {
        e.preventDefault();
        if (!fallbackText.trim()) {
            onToast('Please enter an expense phrase', 'warning');
            return;
        }
        finalizedRef.current = false;
        finalizeTranscript(fallbackText.trim());
        setFallbackText('');
        setShowFallbackModal(false);
    };

    // When voice ends and we have final text
    useEffect(() => {
        if (!isListening && interimText.trim()) {
            finalizeTranscript(interimText.trim());
        }
    }, [isListening]);

    // Handle auto-start trigger when launched via long-press quick option
    useEffect(() => {
        if (autoStart && !isListening) {
            handleToggleListening();
            onAutoStartConsumed?.();
        }
    }, [autoStart]);

    return (
        <div className="relative inline-flex items-center gap-1">
            <button
                type="button"
                onClick={handleToggleListening}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shadow-xs active:scale-95 ${
                    isListening
                        ? 'bg-error text-on-error animate-pulse shadow-md ring-4 ring-error/20'
                        : 'bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20'
                }`}
                title={isListening ? 'Tap to finish voice input' : 'Speak expense to auto-fill'}
            >
                <AppIcon
                    name={isListening ? 'graphic_eq' : 'mic'}
                    className={`text-[17px] ${isListening ? 'animate-bounce' : ''}`}
                />
                <span>{isListening ? 'Listening...' : 'Voice Log'}</span>
            </button>

            {/* Live speech preview overlay bubble */}
            {isListening && interimText && (
                <div className="absolute left-0 bottom-9 z-50 min-w-[220px] max-w-xs p-2.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xl text-xs text-on-surface font-medium animate-card-soft">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-error mb-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping" />
                        <span>Hearing:</span>
                    </div>
                    <p className="italic text-on-surface-variant line-clamp-2">
                        "{interimText}"
                    </p>
                </div>
            )}

            {/* Quick Text Smart-Fill Fallback Modal */}
            {showFallbackModal && (
                <div
                    className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
                    onClick={() => setShowFallbackModal(false)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-4 shadow-2xl space-y-3"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                                    <AppIcon name="record_voice_over" className="text-[17px]" />
                                </div>
                                <h3 className="text-sm font-bold text-on-surface font-headline">
                                    Smart Fill by Phrase
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowFallbackModal(false)}
                                className="w-7 h-7 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
                            >
                                <AppIcon name="close" className="text-[16px]" />
                            </button>
                        </div>

                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Type or paste your spoken expense phrase to auto-detect amount, category, and members:
                        </p>

                        <form onSubmit={handleApplyFallback} className="space-y-3">
                            <input
                                type="text"
                                autoFocus
                                value={fallbackText}
                                onChange={(e) => setFallbackText(e.target.value)}
                                placeholder="e.g. Paid 450 rupees for lunch with rahul"
                                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface focus:outline-none focus:border-primary"
                            />
                            <div className="flex items-center justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowFallbackModal(false)}
                                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-xs hover:bg-primary-container cursor-pointer"
                                >
                                    Auto-Fill
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
