export interface ReceiptLineItem {
    id: string;
    name: string;
    price: number;
    qty: number;
    claimedBy: string[];
}

const IGNORE_PATTERNS = [
    /^(tax\s*invoice|bill|invoice|receipt|table|order|token|date|time|gstin|fssai|phone|tel|email|address|pin\s*code|state\s*code|hsn|sac)/i,
    /^(subtotal|sub\s*total|gross|discount|round\s*off|rounding|grand\s*total|net\s*total|bill\s*total|total\s*amount|total|cgst|sgst|igst|vat|service\s*charge|packing)/i,
    /^(cash|card|upi|change|balance|paid|thank\s*you|visit\s*again|customer|waiter|server|steward|pos|tid|mid|qty|rate|amt|amount|sr\.?\s*no|description)/i,
];

/**
 * Normalizes noisy OCR artifacts and extracts priced line items from receipt text.
 */
export function parseReceiptText(
    text: string,
    defaultClaimants: string[] = []
): ReceiptLineItem[] {
    if (!text || !text.trim()) return [];

    const lines = text
        .replace(/\r/g, '\n')
        .split('\n')
        .map((l) => l.trim().replace(/\s{2,}/g, ' '))
        .filter((l) => l.length > 2);

    const items: ReceiptLineItem[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Skip ignorable header/footer lines or pure dates/times/phones
        if (IGNORE_PATTERNS.some((pat) => pat.test(line))) {
            continue;
        }
        if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(line)) {
            continue;
        }

        // Match price at end of line: handles 450, 450.00, 1,250.00, ₹450, Rs. 450, INR 450, trailing * or /-, or OCR O->0 typo near decimals
        const cleanedLine = line.replace(/[|]/g, ' ').replace(/\s*[*#]+\s*$/, '').trim();
        const priceMatch = cleanedLine.match(
            /(?:₹|rs\.?|inr)?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:\/-)?\s*$/i
        );
        if (!priceMatch || !priceMatch[1]) {
            continue;
        }

        const numericStr = priceMatch[1].replace(/,/g, '');
        const price = parseFloat(numericStr);
        if (isNaN(price) || price <= 0 || price > 500000) {
            continue;
        }

        let itemPart = cleanedLine.slice(0, priceMatch.index).trim();
        // Strip tabular trailing rate/qty column if OCR extracted: "<Name> <Qty> <UnitRate>" before final amount
        itemPart = itemPart.replace(/\s+\d{1,2}\s+[0-9,]+(?:\.[0-9]{1,2})?\s*$/, '').trim();
        // Remove trailing dots, dashes, colons, or currency prefixes left over
        itemPart = itemPart.replace(/[.\-_:₹]+$/, '').trim();
        // Remove leading item serial index (e.g. "1. Paneer Tikka" or "01) Maggi")
        itemPart = itemPart.replace(/^\d{1,2}[.)]\s+/, '').trim();

        if (!itemPart || itemPart.length < 2) {
            continue;
        }

        // Extract leading or trailing quantity if present (e.g., "2 Pizza" or "Pizza x2")
        let qty = 1;
        const leadingQtyMatch = itemPart.match(/^([0-9]{1,2})\s*[xX*]?\s+(.+)$/);
        const trailingQtyMatch = itemPart.match(/^(.+?)\s*[xX*]\s*([0-9]{1,2})$/);

        let cleanName = itemPart;
        if (leadingQtyMatch && leadingQtyMatch[1] && leadingQtyMatch[2]) {
            const parsedQty = parseInt(leadingQtyMatch[1], 10);
            if (parsedQty > 0 && parsedQty <= 50) {
                qty = parsedQty;
                cleanName = leadingQtyMatch[2].trim();
            }
        } else if (trailingQtyMatch && trailingQtyMatch[1] && trailingQtyMatch[2]) {
            const parsedQty = parseInt(trailingQtyMatch[2], 10);
            if (parsedQty > 0 && parsedQty <= 50) {
                qty = parsedQty;
                cleanName = trailingQtyMatch[1].trim();
            }
        }

        // Skip lines that became pure numbers/symbols or too short
        if (!cleanName || cleanName.length < 2 || /^[0-9.\-_/,\s]+$/.test(cleanName)) {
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
 * Enhances a receipt image (grayscale + contrast stretch + optimal scale) for much sharper OCR accuracy.
 */
export async function preprocessReceiptImage(dataUrl: string): Promise<string> {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const maxDim = 1800;
                const minWidth = 1000;
                let width = img.naturalWidth || img.width || 1200;
                let height = img.naturalHeight || img.height || 1600;

                if (width < minWidth && width > 0) {
                    const upscale = Math.min(2.2, minWidth / width);
                    width = Math.round(width * upscale);
                    height = Math.round(height * upscale);
                } else if (Math.max(width, height) > maxDim) {
                    const ratio = maxDim / Math.max(width, height);
                    width = Math.round(width * ratio);
                    height = Math.round(height * ratio);
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(dataUrl);
                    return;
                }

                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                const imgData = ctx.getImageData(0, 0, width, height);
                const data = imgData.data;

                // Convert to high-contrast grayscale so thermal faint ink pops out for Tesseract
                for (let i = 0; i < data.length; i += 4) {
                    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                    // Contrast factor 1.55 centered at 128
                    const contrasted = Math.min(255, Math.max(0, (lum - 128) * 1.55 + 134));
                    data[i] = contrasted;
                    data[i + 1] = contrasted;
                    data[i + 2] = contrasted;
                }

                ctx.putImageData(imgData, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            } catch {
                resolve(dataUrl);
            }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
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
