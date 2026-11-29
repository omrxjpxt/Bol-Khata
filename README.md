# BolKhata

BolKhata is a voice-first Hindi and Hinglish digital khata (credit ledger) for Indian kirana shopkeepers. Designed around deterministic dual-script parsing, strict accounting validation, and zero external runtime dependencies.

## Why BolKhata

Entering udhaar in an app, or in a notebook, can interrupt the sale. BolKhata lets the shopkeeper say one sentence, including split payments and who bought, and records it. It never saves a guess: unclear names, unclear amounts, wrong arithmetic, low-confidence speech, and entries above ₹1,000 are held as drafts and need a tap to confirm. Balances are shown on screen only, never spoken.

## Features

- **Dual-Script Normalization & Hindi Number Parser:** Handles both Devanagari (e.g., Web Speech API `lang="hi-IN"` output) and Romanized Hinglish, including Devanagari digits (`०-९`), compound Hindi number phrases (`dedh sau`, `dhai sau`, `paune do sau`, `sawa do sau`, `saadhe teen sau`, `dedh hazaar`), and common spelling/spacing variations.
- **Deterministic Accounting Engine & Safety Guardrails:**
  - Enforces `paid + remaining === total` on credit sales.
  - Separates repayments from credit sales and guards against accidental negative balances.
  - Holds transactions exceeding `DEFAULT_CONFIRMATION_LIMIT` (₹1,000 by default) as drafts requiring explicit **Confirm and Save** after revalidation.
  - Never guesses ambiguous customers (e.g., duplicate `Sharma ji` accounts), missing fields, payment methods (`cash` / `upi` / `unspecified`), or broken arithmetic.
  - Holds unknown customer transactions with an explicit `"New customer, add [name]?"` Yes/No confirmation before creating a ₹0-opening-balance customer and revalidating.
  - Computes balances deterministically from `openingBalance + sum(credit_sale.remaining) - sum(repayment.paid)` so edits and reversals never drift.
- **Mobile-First Shopkeeper UI:**
  - Tap-to-talk microphone (`hi-IN`), text fallback input, and 6 one-tap demo sentence chips.
  - Subtle Web Audio confirmation chime on auto-saved entries with immediate **Undo**.
  - On-screen-only balance lookups (never uses speech synthesis / TTS).
  - Searchable customer list and per-customer ledger history with inline editing and deletion.
- **Privacy & Storage:** BolKhata itself does not record or store audio; only local ledger data (`customers` and `entries`) and text transcripts are saved in browser `localStorage` via `LocalStorageAdapter` (which also preserves a corrupt-storage backup if malformed data is encountered). When using voice input, Chrome's built-in speech recognition may send audio over the internet to the browser vendor's cloud speech service to convert speech to text.

## Quick Start (Docker)

No `.env` file or API keys are required (see `.env.example`).

```bash
# Default host port 3000 (maps 3000 -> container 3000)
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000).

To expose BolKhata on a different host port (for example `3001`, while keeping the internal container port `3000`):

```bash
HOST_PORT=3001 docker compose up --build
```

Open [http://localhost:3001](http://localhost:3001).

## Local Development

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Test & Build Commands

```bash
npm test              # Run Vitest domain & parser suite
npm run test:watch    # Run Vitest in watch mode
npm run typecheck     # Run TypeScript type check
npm run build         # Build production Next.js standalone bundle
```

Because [`next.config.ts`](next.config.ts) sets `output: "standalone"`, `npm start` (`next start`) does not serve standalone builds. To run the production build locally outside Docker, copy `.next/static` into the standalone output directory and start Node directly:

```bash
cp -r .next/static .next/standalone/.next/static
node .next/standalone/server.js
```

> **Note:** The [`Dockerfile`](Dockerfile) handles copying `.next/static` and `public` during container image assembly.

## Architecture

- [`app/page.tsx`](app/page.tsx): Next.js App Router entry page rendering `CounterMemoryApp`.
- [`app/layout.tsx`](app/layout.tsx): Root layout with BolKhata metadata, viewport theme color, and global styles.
- [`app/globals.css`](app/globals.css): Tailwind CSS v4 import and Devanagari-ready typography tokens.
- [`app/icon.svg`](app/icon.svg): Vector app icon served at `/icon.svg`.
- [`lib/ledger.ts`](lib/ledger.ts): Pure domain module (zero React/DOM dependencies) containing `DEFAULT_CONFIRMATION_LIMIT`, dual-script normalization, Hindi number parser, transaction extraction, customer matching, validation rules, deterministic balance computation, `isValidLedgerState`, and `LedgerStorage` (`MemoryStorageAdapter` & SSR-safe `LocalStorageAdapter` with corrupt-state backup recovery).
- [`lib/ledger.test.ts`](lib/ledger.test.ts): Vitest suite covering all canonical Hinglish & Devanagari sentences, Hindi number phrases, confirmation limits, unknown customer approval flows, proxy buyers, overpayment guards, edit/undo recalculations, state validation, and SSR-safe/corrupt-recovery storage.
- [`lib/format.ts`](lib/format.ts): Currency (`₹` / `en-IN`) and timestamp label formatting helpers.
- [`lib/browserAudio.ts`](lib/browserAudio.ts): Client-only Web Audio API confirmation beep synthesizer.
- [`components/CounterMemoryApp.tsx`](components/CounterMemoryApp.tsx): Client state coordinator with mount-guarded `localStorage` persistence.
- [`components/CapturePanel.tsx`](components/CapturePanel.tsx): Web Speech API (`lang="hi-IN"`) capture, text fallback input, and quick demo chips.
- [`components/ResultDraftCard.tsx`](components/ResultDraftCard.tsx): Saved entry card with Undo, on-screen balance query card, and interactive Draft card with candidate selection, new-customer approval, high-value confirmation, and inline editing.
- [`components/RecentActivityCard.tsx`](components/RecentActivityCard.tsx): Latest entry highlight and Today's entries list on the Home view.
- [`components/CustomerLedgerView.tsx`](components/CustomerLedgerView.tsx): Searchable customer list and per-customer transaction timeline with inline amount editing and deletion.
- [`next.config.ts`](next.config.ts), [`Dockerfile`](Dockerfile), [`docker-compose.yml`](docker-compose.yml), [`.dockerignore`](.dockerignore), [`.env.example`](.env.example): Standalone Next.js configuration and containerized deployment setup.

## Web Speech API Browser Support

- **Voice input (Chrome only, requires internet):** Uses Chrome's built-in Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` with `lang="hi-IN"`). It requires an internet connection and may send audio to the browser vendor's cloud speech service to convert speech to text. BolKhata itself does not record or store audio.
- **Fallback:** On unsupported browsers (such as Firefox or Safari/iOS WebViews without `SpeechRecognition`), when offline, or when microphone permission is denied, the UI clearly reports the voice state and provides full parity via the text input and clickable demo chips.

## Honest Limitations

- Prototype with sample customers and browser `localStorage`.
- Voice input depends on Chrome's built-in speech recognition (needs internet, Chrome only).
- Recognition accuracy in noisy shops is not yet measured.
- No pilot has been run yet.

## Dependencies and Costs

- Browser speech recognition via Chrome's built-in Web Speech API (free, no API key, Chrome-only, needs internet).
- No paid APIs.
- No external services are required to run the app.

## Business Model (Hypotheses to Test in a Pilot)

- Free voice entry.
- A possible paid add-on later (such as payment reminders and cloud backup), with price to be tested.
- A possible later option of licensing the voice-entry engine to existing khata or POS apps.
