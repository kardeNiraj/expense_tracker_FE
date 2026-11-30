export interface ReceiptLineItem {
    id: string;
    name: string;
    price: number;
    qty: number;
    claimedBy: string[];
}

const IGNORE_PATTERNS = [
    /^(tax\s*invoice|bill|invoice|receipt|table|order|token|date|time|gstin|fssai|phone|tel|email|address)/i,
    /^(subtotal|sub\s*total|gross|discount|round\s*off|grand\s*total|total|cgst|sgst|vat|service\s*charge)/i,
    /^(cash|card|upi|change|balance|paid|thank\s*you|visit\s*again|customer|waiter|server|steward)/i,
];

/**
 * Intelligent client-side parser that converts raw receipt text or OCR scans into line items.
 */
export function parseReceiptText(
    text: string,
    defaultClaimants: string[] = []
): ReceiptLineItem[] {
    if (!text || !text.trim()) return [];

    const lines = text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 2);

    const items: ReceiptLineItem[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Skip ignorable header/footer lines
        if (IGNORE_PATTERNS.some((pat) => pat.test(line))) {
            continue;
        }

        // Match price at end of line (e.g., "Paneer Tikka 350.00" or "2 Coke ₹80")
        // Handles: 450, 450.00, ₹450, Rs. 450
        const priceMatch = line.match(/(?:₹|rs\.?)?\s*([0-9]+(?:\.[0-9]{1,2})?)\s*$/i);
        if (!priceMatch || !priceMatch[1]) {
            continue;
        }

        const price = parseFloat(priceMatch[1]);
        if (isNaN(price) || price <= 0 || price > 500000) {
            continue;
        }

        let itemPart = line.slice(0, priceMatch.index).trim();
        // Remove trailing dots, dashes, or separators
        itemPart = itemPart.replace(/[.\-_: ]+$/, '').trim();
        if (!itemPart || itemPart.length < 2) {
            continue;
        }

        // Extract leading or trailing quantity if present (e.g., "2 Pizza" or "Pizza x2")
        let qty = 1;
        const leadingQtyMatch = itemPart.match(/^([0-9]{1,2})\s*[xX]?\s+(.+)$/);
        const trailingQtyMatch = itemPart.match(/^(.+?)\s*[xX]\s*([0-9]{1,2})$/);

        let cleanName = itemPart;
        if (leadingQtyMatch && leadingQtyMatch[1] && leadingQtyMatch[2]) {
            qty = parseInt(leadingQtyMatch[1], 10) || 1;
            cleanName = leadingQtyMatch[2].trim();
        } else if (trailingQtyMatch && trailingQtyMatch[1] && trailingQtyMatch[2]) {
            qty = parseInt(trailingQtyMatch[2], 10) || 1;
            cleanName = trailingQtyMatch[1].trim();
        }

        // Skip lines that became pure numbers or too short
        if (!cleanName || /^[0-9]+$/.test(cleanName)) {
            continue;
        }

        items.push({
            id: `item_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
            price,
            qty,
            claimedBy: [...defaultClaimants],
        });
    }

    return items;
}

/**
 * Calculates the exact penny-perfect share for each claimant across all line items.
 * Distributes fractional paisa remainders to claimants so the sum of shares precisely equals the total bill.
 */
export function calculateReceiptShares(
    items: ReceiptLineItem[],
    people: string[]
): {
    totalBill: number;
    perPersonShares: Record<string, number>;
    unclaimedTotal: number;
} {
    const rawShares: Record<string, number> = {};
    for (const p of people) {
        rawShares[p] = 0;
    }

    let totalBill = 0;
    let unclaimedTotal = 0;

    for (const item of items) {
        totalBill += item.price;
        if (!item.claimedBy || item.claimedBy.length === 0) {
            unclaimedTotal += item.price;
            continue;
        }

        const sharePerClaimant = item.price / item.claimedBy.length;
        for (const person of item.claimedBy) {
            rawShares[person] = (rawShares[person] || 0) + sharePerClaimant;
        }
    }

    const roundedBill = Math.round(totalBill * 100) / 100;
    const roundedUnclaimed = Math.round(unclaimedTotal * 100) / 100;
    const targetClaimedTotal = Math.round((roundedBill - roundedUnclaimed) * 100) / 100;

    const perPersonShares: Record<string, number> = {};
    for (const p of people) {
        perPersonShares[p] = 0;
    }

    const participantsWithShare = people.filter((p) => (rawShares[p] || 0) > 0);
    let distributedSum = 0;

    participantsWithShare.forEach((person, idx) => {
        if (idx === participantsWithShare.length - 1) {
            // Last claimant absorbs fractional cent remainder so sum strictly equals targetClaimedTotal
            perPersonShares[person] = Math.max(0, Math.round((targetClaimedTotal - distributedSum) * 100) / 100);
        } else {
            const rounded = Math.round((rawShares[person] || 0) * 100) / 100;
            perPersonShares[person] = rounded;
            distributedSum += rounded;
        }
    });

    return {
        totalBill: roundedBill,
        perPersonShares,
        unclaimedTotal: roundedUnclaimed,
    };
}
