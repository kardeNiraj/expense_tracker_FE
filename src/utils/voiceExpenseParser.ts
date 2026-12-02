export interface ParsedVoiceExpense {
    amount: number | null;
    description: string;
    category: string | null;
    participants: string[];
    isSplit: boolean;
    isLend?: boolean;
    lendDirection?: 'LENT' | 'BORROWED';
    counterparty?: string | null;
    rawTranscript: string;
}

/**
 * Normalizes text and extracts expense or lending details from a voice transcript.
 */
export function parseVoiceExpense(
    transcript: string,
    peopleList: string[] = [],
    detectCategoryFn?: (desc: string) => string | null
): ParsedVoiceExpense {
    const raw = transcript.trim();
    if (!raw) {
        return {
            amount: null,
            description: '',
            category: null,
            participants: [],
            isSplit: false,
            isLend: false,
            rawTranscript: raw,
        };
    }

    let working = raw;

    // 1. Detect Split vs Lend / Borrow intent
    const isLentPhrase = /\b(lent|lend|loaned)\b/i.test(working);
    const isBorrowedPhrase = /\b(borrowed|borrow)\b/i.test(working);
    const isLend = isLentPhrase || isBorrowedPhrase;
    const lendDirection: 'LENT' | 'BORROWED' | undefined = isBorrowedPhrase
        ? 'BORROWED'
        : isLentPhrase
          ? 'LENT'
          : undefined;
    const isExplicitSplit = !isLend && /\b(split|divided?|share|shared)\b/i.test(working);

    // 2. Extract Participants (e.g. "with rahul and priya", "between amit, sumit")
    const matchedParticipants: string[] = [];
    for (const person of peopleList) {
        if (!person) continue;
        const nameLower = person.toLowerCase().trim();
        const regex = new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`, 'i');
        if (regex.test(working)) {
            matchedParticipants.push(person);
        }
    }

    // Extract lending counterparty even if not in room members (e.g. "Lent 500 to Rohan for cab")
    let lendCounterparty: string | null = null;
    if (isLend) {
        if (matchedParticipants.length > 0) {
            lendCounterparty = matchedParticipants[0];
        } else {
            const prep = lendDirection === 'BORROWED' ? 'from' : 'to';
            const personMatch = working.match(
                new RegExp(
                    `\\b${prep}\\s+([A-Za-z][A-Za-z0-9._-]*(?:\\s+[A-Za-z][A-Za-z0-9._-]*)?)(?=\\s+(?:for|on|because|regarding|worth|\\d|rs\\.?|rupees?|₹|inr|$|[.,?!]))`,
                    'i'
                )
            );
            if (personMatch && personMatch[1]) {
                const candidate = personMatch[1].trim();
                lendCounterparty = candidate.charAt(0).toUpperCase() + candidate.slice(1);
                working = working.replace(personMatch[0], ' ');
            }
        }
    }

    // 3. Extract Amount (supporting comma-grouped Indian/international numerals like 1,250.50)
    let extractedAmount: number | null = null;

    const amountPatterns = [
        /(?:(?:paid|spent|lent|lend|loaned|borrowed|borrow|cost|bill|amount|total)\s*(?:of)?\s*)?(?:₹|rs\.?|rupees|inr)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
        /(?:paid|spent|lent|lend|loaned|borrowed|borrow|cost|for|worth)\s+(?:rs\.?|₹|inr)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees?|inr|bucks|\/-)?/i,
        /([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|rupees?|inr|bucks|\/-)/i,
        /\b([0-9,]+(?:\.[0-9]{1,2})?)\b/,
    ];

    for (const pattern of amountPatterns) {
        const match = working.match(pattern);
        if (match && match[1]) {
            const num = parseFloat(match[1].replace(/,/g, ''));
            if (!isNaN(num) && num > 0) {
                extractedAmount = num;
                working = working.replace(match[0], ' ');
                break;
            }
        }
    }

    // 4. Clean up Description / Note (preserving original casing like "D-Mart")
    for (const person of matchedParticipants) {
        const escaped = person.trim().replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&');
        working = working.replace(
            new RegExp(`(?:with|and|to|from|,|between)?\\s*\\b${escaped}\\b`, 'gi'),
            ' '
        );
    }

    working = working
        .replace(/^\s*(?:i|we|just)\b/gi, ' ')
        .replace(
            /\b(paid|spent|give|gave|bought|buy|purchased|add|added|record|recorded|log|logged|ordered|order|split|share|shared|divided|lent|lend|loaned|borrowed|borrow)\b/gi,
            ' '
        )
        .replace(/\b(rupees|rupee|rs\.?|inr|bucks)\b/gi, ' ')
        .replace(/\/-/g, ' ')
        .replace(/\b(worth of|worth|for)\b/gi, ' ')
        .replace(/\b(a|an|the|my|our)\b/gi, ' ')
        .replace(/^\s*(?:from|at|on|in|to)\b\s*/gi, '')
        .replace(/\s*(?:from|at|on|in|to)\s*[.?!,]*$/gi, '')
        .replace(/[.?!,]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    let finalDescription = working;
    if (!finalDescription) {
        finalDescription = isLend ? '' : raw.replace(/[.?!]+$/, '');
    } else {
        finalDescription = finalDescription.charAt(0).toUpperCase() + finalDescription.slice(1);
    }

    // 5. Detect Category
    let resolvedCategory: string | null = null;
    if (!isLend && detectCategoryFn) {
        resolvedCategory = detectCategoryFn(finalDescription) || detectCategoryFn(raw);
    }

    return {
        amount: extractedAmount,
        description: finalDescription,
        category: resolvedCategory,
        participants: matchedParticipants,
        isSplit: !isLend && (isExplicitSplit || matchedParticipants.length > 0),
        isLend,
        lendDirection,
        counterparty: lendCounterparty,
        rawTranscript: raw,
    };
}
