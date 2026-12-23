<div align="center">
  <img src="public/pwa-192x192.png" alt="SplitNest Icon" width="84" height="84" />
  <h1>SplitNest</h1>
  <p><strong>Offline-First Group Expense Splitter, Cross-Room Personal Spend Hub &amp; UPI Settlement Manager</strong></p>
  <p>
    Split group bills accurately, scan itemized receipts on-device, log expenses by voice, track personal IOUs across rooms, and settle up in seconds with personalized UPI QR cards and WhatsApp summaries.
  </p>
</div>

---

## App Screenshots

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/01-home.png" alt="Overview Dashboard" width="210" /><br />
      <sub><strong>Overview Dashboard</strong><br />Net standing, budget &amp; IOU summary</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/02-splits.png" alt="Money Splitter" width="210" /><br />
      <sub><strong>Money Splitter</strong><br />Pairwise settlements, CSV &amp; PDF reports</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/03-add.png" alt="Smart Add Record" width="210" /><br />
      <sub><strong>Multi-Mode Add Form</strong><br />Group splits, single outlays &amp; IOUs</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/04-receipt-ocr.png" alt="Bill & Receipt OCR Splitter" width="210" /><br />
      <sub><strong>On-Device Receipt OCR</strong><br />Auto-extract items &amp; tap friends to split</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/05-collect-qr.png" alt="Collect QR Generator" width="210" /><br />
      <sub><strong>Personalized Collect QRs</strong><br />Fixed ₹ debtor QRs &amp; WhatsApp batch share</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/06-loans.png" alt="Lending and IOUs Ledger" width="210" /><br />
      <sub><strong>Lending &amp; IOUs</strong><br />Cross-room tracking &amp; partial repayments</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/07-analytics.png" alt="Spend Analytics" width="210" /><br />
      <sub><strong>Spend Analytics</strong><br />True personal share vs upfront paid</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/08-groups.png" alt="Rooms and Invites" width="210" /><br />
      <sub><strong>Rooms &amp; Invites</strong><br />Multi-room switcher &amp; lifecycle controls</sub>
    </td>
  </tr>
</table>

---

## Complete Feature List

### 1. Group Splitting & Pairwise Settlements
- **Overview Dashboard**: Live net standing (`Expect from others` vs `You owe`), today/month totals, upfront bill outlays, and interactive room budgets with safe daily pace tracking.
- **Flexible Split Modes**: Split bills equally, by exact amounts, percentages, or custom item shares — with upfront partial contribution tracking and penny-perfect distribution.
- **Pairwise Debt Netting**: Isolated `from → to` settlement balances prevent cross-creditor bleed and cancel mutual opposing debts automatically.
- **Full Split Editing**: Authorized creators can edit amounts, participants, payer (`Paid By`), category, description, and backdated date-time entries with settlement safety guards.
- **Exports & Summaries**: One-tap formatted WhatsApp debt summaries, CSV ledger exports, and direct PDF settlement reports.

### 2. Instant UPI Payments & Personalized Collect QRs
- **One-Tap UPI Deep Links**: Pre-filled `upi://pay` links with receiver UPI ID, exact due amount, and split reference note.
- **Batch Collect QR Cards**: Generate individualized PNG QR cards per debtor (exact net owed or open-amount QR) and share them directly to WhatsApp along with an auto-copied summary caption.

### 3. Smart Entry: On-Device Receipt OCR & Voice Logger
- **Receipt Item Splitter**: Capture a bill via camera (`Snap & Scan`), upload an image, or paste receipt text to extract line items locally via Tesseract.js and assign each item to specific friends.
- **Voice Expense Logger**: Speak naturally (e.g., *"Split 600 with Aarav and Riya for dinner"* or *"Lent 500 to Kabir"*) to auto-fill amount, description, mode, participants/counterparty, and category.
- **Smart Auto-Categorization**: Learns keywords automatically from previously tagged expenses & splits (synced in MongoDB and cached locally in `localStorage`) for instant offline-ready auto-tagging across typing, Voice Log, Receipt OCR, and UPI webhooks.

### 4. Cross-Room Personal Hub & Custom Categories
- **Personal Overview Across Rooms**: View your consolidated out-of-pocket and split-share spending across all active and former rooms, filter by month/room/category, inspect uncategorized outlays, and bulk-recategorize items in one step.
- **Custom Categories Manager**: Create, edit, and remove custom categories (while keeping built-in defaults protected) with 36 Material Symbols icons, 10 theme color palettes, and on-demand keyword sync (`Sync Tags`).

### 5. Lending & IOUs Tracker
- **Dedicated IOU Ledger**: Track money lent (`LENT`) and borrowed (`BORROWED`) outside shared rooms with counterparty summaries, due dates, partial repayments (`+ Repay`), one-tap settlement, and WhatsApp/push reminders.

### 6. Multi-Room Collaboration & Automation
- **Multi-Room Isolation**: Switch between rooms (`Trips`, `Flatmates`, `Events`), join via QR code or short `SN-XXXX` room codes, manage Active / Archived / Closed room states, and retain read-only history after leaving a room.
- **UPI Phone Automation**: Connect iOS Shortcuts or the included Android Automate workflow (`.flo`) via scoped webhook tokens (`/quick-expense`) to log single expenses, group splits, and IOUs directly from payment confirmations.
- **Identity, Security & Admin Console**: Email/Google/PIN auth, QR invite previews, device claim verification & approvals, and room-level admin controls.

### 7. Offline-First PWA Experience
- **Zero Black-Screen Cold Start**: Branded boot splash screen, startup skeleton loaders, and stale-connectivity notifications.
- **Resilient Local Persistence**: 7-day IndexedDB TanStack Query cache persistence combined with a write-ahead offline mutation queue that syncs automatically when back online.
- **Mobile Polish**: Installable PWA (`vite-plugin-pwa`), Web Push notifications, haptic feedback, pull-to-refresh, and spring-animated glassmorphic tab pills.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, `vite-plugin-pwa`
- **Styling & Icons**: Tailwind CSS v4, Material Symbols (`AppIcon` SVG paths)
- **State & Offline Storage**: TanStack React Query v5 + IndexedDB query persistence + write-ahead offline queue
- **On-Device Intelligence**: `tesseract.js` (Receipt OCR), `jsqr` (Room/UPI QR scanning), Web Speech API (Voice Log)
- **Backend Companion (`expense_tracker`)**: Node.js, Express, MongoDB, Web Push (VAPID)

---

## Getting Started

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Configure Environment (Optional)**:
   ```bash
   cp .env.example .env
   # Set VITE_API_BASE_URL to your backend API URL
   ```
   *You can also switch or inspect your backend connection from the app header.*

3. **Start Development Server**:
   ```bash
   npm run dev
   ```
   The app runs locally at `http://localhost:5173`.

4. **Build for Production**:
   ```bash
   npm run build
   ```

5. **Preview Production Build**:
   ```bash
   npm run preview
   ```

6. **Lint Code**:
   ```bash
   npm run lint
   ```
