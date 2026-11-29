/**
 * Pure domain logic for BolKhata (Hindi/Hinglish Kirana Digital Khata).
 * Zero React/DOM dependencies; safe for SSR and unit testing.
 */

export const DEFAULT_CONFIRMATION_LIMIT = 1000;
export const LOW_CONFIDENCE_THRESHOLD = 0.6;
export const LOW_CONFIDENCE_MESSAGE =
  "Not sure I heard that right. Please check.";
export const INFERRED_UDHAAR_MESSAGE = "Assuming udhaar. Tap to confirm.";
export const DIRECTION_CONFLICT_TITLE = "Payment received or new udhaar?";

export type TransactionIntent =
  | "credit_sale"
  | "repayment"
  | "balance_query"
  | "unknown";

export type PaymentMethod = "cash" | "upi" | "unspecified";

export type EntryStatus =
  | "valid"
  | "ambiguous"
  | "needs_confirmation"
  | "invalid";

export interface Customer {
  id: string;
  name: string;
  note: string;
  openingBalance: number;
  lastEntry: string;
}

export interface CustomerMatchCandidate {
  id: string;
  name: string;
  note: string;
  currentBalance: number;
  lastEntry: string;
}

export interface CustomerSummary extends Customer {
  currentBalance: number;
  effectiveLastEntry: string;
  transactionCount: number;
}

export interface LedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  intent: "credit_sale" | "repayment";
  buyerNote: string | null;
  total: number | null;
  paid: number;
  paymentMethod: PaymentMethod;
  remaining: number;
  transcript: string;
  createdAt: string;
  overpaymentConfirmed?: boolean;
  limitConfirmed?: boolean;
}

export interface LedgerState {
  version: number;
  customers: Customer[];
  entries: LedgerEntry[];
}

export interface ParsedTransactionResult {
  transcript: string;
  normalized: string;
  intent: TransactionIntent;
  customerName: string | null;
  customerId: string | null;
  candidates: CustomerMatchCandidate[];
  buyerNote: string | null;
  total: number | null;
  paid: number | null;
  paymentMethod: PaymentMethod;
  remaining: number | null;
  status: EntryStatus;
  issues: string[];
  canConfirmOverpayment: boolean;
  requiresLimitConfirmation: boolean;
  confirmationLimit: number;
  inferredUdhaar: boolean;
  directionConflict: boolean;
  conflictAmount: number | null;
  speechConfidence: number | null;
  lowConfidence: boolean;
  canAddNewCustomer: boolean;
  newCustomerPrompt: string | null;
  shouldAutoSave: boolean;
  previousBalance: number | null;
  projectedBalance: number | null;
}

export interface ValidationOptions {
  selectedCustomerId?: string;
  confirmOverpayment?: boolean;
  confirmOverLimit?: boolean;
  confirmLowConfidence?: boolean;
  confirmInferredUdhaar?: boolean;
  confirmationLimit?: number;
  speechConfidence?: number | null;
}

export interface SpeechAlternativeInput {
  transcript: string;
  confidence?: number | null;
}

export interface DraftInput {
  transcript: string;
  intent: TransactionIntent;
  customerId: string | null;
  customerName?: string | null;
  buyerNote?: string | null;
  total: number | null;
  paid: number | null;
  paymentMethod: PaymentMethod;
  remaining: number | null;
  inferredUdhaar?: boolean;
  directionConflict?: boolean;
  conflictAmount?: number | null;
}

export interface CustomerTimelineItem {
  entry: LedgerEntry;
  previousBalance: number;
  newBalance: number;
}

export interface LedgerStorage {
  load(): LedgerState;
  save(state: LedgerState): void;
  clear(): void;
}

export const LEDGER_STORAGE_KEY = "counter-memory-ledger-v1";

export const SEEDED_CUSTOMERS: readonly Customer[] = [
  {
    id: "cust-sharma-1",
    name: "Sharma ji",
    note: "Gali No. 2",
    openingBalance: 450,
    lastEntry: "2 days ago",
  },
  {
    id: "cust-sharma-2",
    name: "Sharma ji",
    note: "Main Road",
    openingBalance: 1200,
    lastEntry: "5 days ago",
  },
  {
    id: "cust-gupta-1",
    name: "Gupta ji",
    note: "Corner Shop",
    openingBalance: 800,
    lastEntry: "1 day ago",
  },
  {
    id: "cust-verma-1",
    name: "Verma ji",
    note: "Block B",
    openingBalance: 300,
    lastEntry: "3 days ago",
  },
  {
    id: "cust-ramesh-1",
    name: "Ramesh",
    note: "Auto Stand",
    openingBalance: 150,
    lastEntry: "4 days ago",
  },
] as const;

export function createInitialLedgerState(): LedgerState {
  return {
    version: 1,
    customers: SEEDED_CUSTOMERS.map((customer) => ({ ...customer })),
    entries: [],
  };
}

function cloneLedgerState(state: LedgerState): LedgerState {
  return {
    version: state.version,
    customers: state.customers.map((customer) => ({ ...customer })),
    entries: state.entries.map((entry) => ({ ...entry })),
  };
}

export class MemoryStorageAdapter implements LedgerStorage {
  private state: LedgerState;

  constructor(initialState?: LedgerState) {
    this.state = initialState
      ? cloneLedgerState(initialState)
      : createInitialLedgerState();
  }

  load(): LedgerState {
    return cloneLedgerState(this.state);
  }

  save(state: LedgerState): void {
    this.state = cloneLedgerState(state);
  }

  clear(): void {
    this.state = createInitialLedgerState();
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidDateString(value: unknown): value is string {
  if (!isNonEmptyString(value)) {
    return false;
  }
  const trimmed = value.trim();
  // Reject numeric-only strings (e.g. "12345", "2026") that Date.parse accepts in V8.
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    return false;
  }
  return Number.isFinite(Date.parse(trimmed));
}

function isValidCustomerRecord(value: unknown): value is Customer {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    typeof value.note === "string" &&
    typeof value.lastEntry === "string" &&
    isFiniteNumber(value.openingBalance)
  );
}

function isValidPaymentMethod(value: unknown): value is PaymentMethod {
  return value === "cash" || value === "upi" || value === "unspecified";
}

function isValidLedgerEntryRecord(
  value: unknown,
  customerIds: ReadonlySet<string>
): value is LedgerEntry {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.customerId) ||
    !customerIds.has(value.customerId) ||
    !isNonEmptyString(value.customerName) ||
    !isValidPaymentMethod(value.paymentMethod) ||
    (value.buyerNote !== null && typeof value.buyerNote !== "string") ||
    typeof value.transcript !== "string" ||
    !isValidDateString(value.createdAt) ||
    (value.overpaymentConfirmed !== undefined &&
      typeof value.overpaymentConfirmed !== "boolean") ||
    (value.limitConfirmed !== undefined &&
      typeof value.limitConfirmed !== "boolean")
  ) {
    return false;
  }

  if (value.intent === "credit_sale") {
    if (
      !isFiniteNumber(value.total) ||
      !isFiniteNumber(value.paid) ||
      !isFiniteNumber(value.remaining) ||
      value.total < 0 ||
      value.paid < 0 ||
      value.remaining < 0
    ) {
      return false;
    }
    return Math.abs(value.paid + value.remaining - value.total) < 1e-6;
  }

  if (value.intent === "repayment") {
    return (
      value.total === null &&
      isFiniteNumber(value.paid) &&
      value.paid > 0 &&
      value.remaining === 0
    );
  }

  return false;
}

/**
 * Validates persisted ledger state shape, customer/entry invariants, and arithmetic integrity.
 */
export function isValidLedgerState(value: unknown): value is LedgerState {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (
    !isFiniteNumber(value.version) ||
    value.version < 1 ||
    !Array.isArray(value.customers) ||
    value.customers.length === 0 ||
    !Array.isArray(value.entries)
  ) {
    return false;
  }

  const customerIds = new Set<string>();
  for (const customer of value.customers) {
    if (!isValidCustomerRecord(customer) || customerIds.has(customer.id)) {
      return false;
    }
    customerIds.add(customer.id);
  }

  const entryIds = new Set<string>();
  for (const entry of value.entries) {
    if (
      !isValidLedgerEntryRecord(entry, customerIds) ||
      entryIds.has(entry.id)
    ) {
      return false;
    }
    entryIds.add(entry.id);
  }

  return true;
}

/**
 * SSR-safe localStorage adapter.
 * Guards against server rendering (`window` undefined) and storage exceptions.
 */
export class LocalStorageAdapter implements LedgerStorage {
  private readonly storageKey: string;

  constructor(storageKey: string = LEDGER_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  private getStorage(): Storage | null {
    if (typeof window === "undefined") {
      return null;
    }
    try {
      return window.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private preserveCorruptBackup(storage: Storage, raw: string): void {
    try {
      const baseKey = `${this.storageKey}-corrupt-backup`;
      if (storage.getItem(baseKey) === null) {
        storage.setItem(baseKey, raw);
        return;
      }
      const timestamp = Date.now();
      let backupKey = `${baseKey}-${timestamp}`;
      let suffix = 1;
      while (storage.getItem(backupKey) !== null) {
        backupKey = `${baseKey}-${timestamp}-${suffix}`;
        suffix += 1;
      }
      storage.setItem(backupKey, raw);
    } catch {
      // Ignore quota / storage errors so recovery still returns a clean state.
    }
  }

  load(): LedgerState {
    const storage = this.getStorage();
    if (!storage) {
      return createInitialLedgerState();
    }

    try {
      const raw = storage.getItem(this.storageKey);
      if (!raw) {
        const initial = createInitialLedgerState();
        this.save(initial);
        return initial;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        this.preserveCorruptBackup(storage, raw);
        const initial = createInitialLedgerState();
        this.save(initial);
        return initial;
      }

      if (!isValidLedgerState(parsed)) {
        this.preserveCorruptBackup(storage, raw);
        const initial = createInitialLedgerState();
        this.save(initial);
        return initial;
      }

      return cloneLedgerState(parsed);
    } catch {
      return createInitialLedgerState();
    }
  }

  save(state: LedgerState): void {
    const storage = this.getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.setItem(this.storageKey, JSON.stringify(state));
    } catch {
      // Ignore quota / private browsing errors gracefully.
    }
  }

  clear(): void {
    const storage = this.getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.removeItem(this.storageKey);
    } catch {
      // Ignore storage access errors gracefully.
    }
  }
}

// ============================================================================
// Dual-Script Normalization (Devanagari + Romanized Hinglish)
// ============================================================================

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const RAW_DEVANAGARI_TOKEN_MAP: Record<string, string> = {
  // Names & honorific
  "शर्मा": "sharma",
  "गुप्ता": "gupta",
  "वर्मा": "verma",
  "रमेश": "ramesh",
  "जी": "ji",
  "शर्माजी": "sharma ji",
  "गुप्ताजी": "gupta ji",
  "वर्माजी": "verma ji",
  "रमेशजी": "ramesh ji",

  // Ledger keywords
  "उधार": "udhaar",
  "उधर": "udhar",
  "उधारी": "udhari",
  "बाकी": "baaki",
  "बाक़ी": "baaki",
  "दिया": "diya",
  "दिए": "diye",
  "दिये": "diye",
  "दी": "diya",
  "दे": "de",
  "दीजिए": "dijiye",
  "दीजिये": "dijiye",
  "देना": "dena",
  "कर": "kar",
  "करे": "kare",
  "करें": "karen",
  "किए": "kiye",
  "किये": "kiye",
  "कीये": "kiye",
  "चुका": "chuka",
  "चुकाया": "chukaya",
  "चुकता": "chukta",
  "चुकाए": "chukaye",
  "चुकाये": "chukaye",
  "काट": "kaat",
  "काटो": "kato",
  "वापस": "wapas",
  "वापिस": "wapas",
  "लौटा": "lauta",
  "लौटाए": "lautaye",
  "लौटाये": "lautaye",
  "लौटाया": "lautaya",
  "भर": "bhar",
  "जमा": "jama",
  "हुआ": "hua",
  "हुए": "hua",
  "हुई": "hua",
  "यूपीआई": "upi",
  "यूपीआइ": "upi",
  "पेटीएम": "upi",
  "फोनपे": "upi",
  "जीपे": "upi",
  "नकद": "cash",
  "नक़द": "cash",
  "नगद": "cash",
  "कैश": "cash",
  "बेटा": "beta",
  "बेटी": "beti",
  "लड़का": "ladka",
  "लड़की": "ladki",
  "पत्नी": "patni",
  "बीवी": "biwi",
  "भाई": "bhai",
  "भतीजा": "bhatija",
  "नौकर": "naukar",
  "कितना": "kitna",
  "कितने": "kitne",
  "कितनी": "kitni",
  "लिखो": "likho",
  "लिख": "likh",
  "लिखना": "likhna",
  "लिखदो": "likh do",
  "लिखदेना": "likh dena",
  "लिखलो": "likh lo",
  "लो": "lo",
  "ले": "le",
  "गया": "gaya",
  "गए": "gaye",
  "गई": "gayi",
  "लिया": "liya",
  "लिए": "liye",
  "मिले": "mile",
  "मिला": "mila",
  "हिसाब": "hisaab",
  "बैलेंस": "balance",
  "बताओ": "batao",
  "तेल": "tel",
  "सामान": "samaan",
  "समान": "samaan",
  "चीनी": "cheeni",
  "आटा": "aata",
  "दूध": "doodh",
  "रुपये": "rupaye",
  "रुपए": "rupaye",
  "रुपया": "rupaye",
  "रुपय": "rupaye",
  "रूपये": "rupaye",
  "रूपए": "rupaye",

  // Postpositions / connectors
  "का": "ka",
  "की": "ki",
  "के": "ke",
  "को": "ko",
  "ने": "ne",
  "से": "se",
  "में": "mein",
  "है": "hai",
  "हैं": "hain",
  "दो": "do",
  "उन्होंने": "unhone",
  "उन्होने": "unhone",
  "जिसमें": "jisme",
  "जिसमे": "jisme",
  "उसमें": "usme",
  "उसमे": "usme",
  "इसमें": "isme",
  "इसमे": "isme",

  // Hindi number words
  "डेढ़": "dedh",
  "डेढ": "dedh",
  "ढाई": "dhai",
  "पौने": "paune",
  "पौना": "pauna",
  "सवा": "sawa",
  "साढ़े": "saadhe",
  "साढे": "saadhe",
  "सौ": "sau",
  "हज़ार": "hazaar",
  "हजार": "hazaar",
  "एक": "ek",
  "तीन": "teen",
  "चार": "chaar",
  "पांच": "paanch",
  "पाँच": "paanch",
  "छह": "chhah",
  "छः": "chhah",
  "छे": "chhah",
  "सात": "saat",
  "आठ": "aath",
  "नौ": "nau",
  "दस": "das",
  "पंद्रह": "pandrah",
  "पन्द्रह": "pandrah",
  "बीस": "bees",
  "पच्चीस": "pachchis",
  "तीस": "tees",
  "चालीस": "chaalis",
  "पचास": "pachas",
  "साठ": "saath",
  "सत्तर": "sattar",
  "अस्सी": "assi",
  "नब्बे": "nabbe",
};

const DEVANAGARI_TOKEN_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(RAW_DEVANAGARI_TOKEN_MAP).map(([key, value]) => [
    key.normalize("NFC"),
    value,
  ])
);

const MULTI_WORD_PHRASE_MAP: Array<[RegExp, string]> = [
  [/यू\s+पी\s+आई/g, "upi"],
  [/यूपी\s+आई/g, "upi"],
  [/गूगल\s+पे/g, "upi"],
  [/फोन\s+पे/g, "upi"],
  [/पेटी\s+एम/g, "upi"],
  [
    /(डेढ़|ढाई|पौने|सवा|साढ़े|साढे|एक|दो|तीन|चार|पांच|पाँच|छह|छः|छे|सात|आठ|नौ)\s+सो(?=[\s,।.;:()]|$)/g,
    "$1 सौ",
  ],
  [
    /(^|[\s,।.;:()])सो(?=\s+(?:रुपये|रुपए|रुपया|रुपय|रूपये|रूपए|का|की|के|जमा|उधार|उधर|उधारी|चुका|चुकता|काट|काटो|वापस|वापिस|लौटा|भर|दिया|दिए|दिये|लिखो|लिख|लिखना|लिखदो|लिखदेना|लिखलो))/g,
    "$1सौ",
  ],
  [/\bgoogle\s+pay\b/gi, "upi"],
  [/\bphone\s+pe\b/gi, "upi"],
  [/\bg\s+pay\b/gi, "upi"],
  [/\bpay\s+tm\b/gi, "upi"],
];

const CURRENCY_NOISE_TOKENS = new Set([
  "rupaye",
  "rupees",
  "rupee",
  "rupay",
  "rupaya",
  "rs",
]);

function normalizeDevanagariUnicode(text: string): string {
  return text.normalize("NFC");
}

const ATTACHED_TOKEN_SPLITS: Record<string, string[]> = {
  sharmaji: ["sharma", "ji"],
  guptaji: ["gupta", "ji"],
  vermaji: ["verma", "ji"],
  rameshji: ["ramesh", "ji"],
  likhdo: ["likh", "do"],
  likhdena: ["likh", "dena"],
  likhlo: ["likh", "lo"],
  kaatdo: ["kaat", "do"],
  kaatde: ["kaat", "de"],
};

function splitAttachedCompoundToken(token: string): string[] {
  return ATTACHED_TOKEN_SPLITS[token] ?? [token];
}

const CONTEXT_GATED_UDHAAR_ALIASES = new Set(["udhar", "udhari"]);
const UDHAAR_CONTEXT_WINDOW = 5;

function getUdhaarTriggerIndices(tokens: string[]): number[] {
  const triggers: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "likho" || tok === "likhna" || tok === "baaki") {
      triggers.push(i);
      continue;
    }
    if (
      tok === "likh" &&
      i + 1 < tokens.length &&
      (tokens[i + 1] === "do" ||
        tokens[i + 1] === "dena" ||
        tokens[i + 1] === "lo")
    ) {
      triggers.push(i, i + 1);
    }
  }
  return triggers;
}

/**
 * Promotes ambiguous aliases ("udhar", "udhari") to "udhaar" only when a
 * ledger context trigger ("likho", "likh do", "likhna", "likh dena", "likh lo", "baaki")
 * appears within ±5 tokens.
 */
function resolveContextualUdhaarTokens(tokens: string[]): string[] {
  if (!tokens.some((t) => CONTEXT_GATED_UDHAAR_ALIASES.has(t))) {
    return tokens;
  }
  const triggers = getUdhaarTriggerIndices(tokens);
  if (triggers.length === 0) {
    return tokens;
  }
  return tokens.map((tok, idx) => {
    if (!CONTEXT_GATED_UDHAAR_ALIASES.has(tok)) {
      return tok;
    }
    const nearTrigger = triggers.some(
      (triggerIdx) => Math.abs(idx - triggerIdx) <= UDHAAR_CONTEXT_WINDOW
    );
    return nearTrigger ? "udhaar" : tok;
  });
}

/**
 * Normalizes both Devanagari and Romanized Hinglish strings into canonical lowercase tokens.
 */
export function normalizeText(input: string): string {
  if (!input) {
    return "";
  }

  let text = normalizeDevanagariUnicode(input);

  // Convert Devanagari digits to ASCII digits
  text = text.replace(/[०-९]/g, (digit) => DEVANAGARI_DIGITS[digit] ?? digit);

  // Remove Indian thousand separators inside numbers (e.g. 1,500 -> 1500, 1,00,000 -> 100000)
  text = text.replace(/(\d),(?=\d{2,3}(?:,\d{3})*\b)/g, "$1");

  // Clean currency symbols, Chrome hi-IN leading hyphens before numbers, and punctuation
  text = text
    .replace(/₹/g, " ")
    .replace(/\/-/g, " ")
    .replace(/(^|[\s,।.;:()])[-–—−]+(?=\d|[०-९])/g, "$1")
    .replace(/[.,!?;:।|"'`()[\]{}]/g, (ch, offset, whole) => {
      // Preserve decimal dot inside digits like 12.50
      if (
        ch === "." &&
        offset > 0 &&
        offset + 1 < whole.length &&
        /\d/.test(whole[offset - 1]) &&
        /\d/.test(whole[offset + 1])
      ) {
        return ".";
      }
      return " ";
    });

  for (const [pattern, replacement] of MULTI_WORD_PHRASE_MAP) {
    text = text.replace(pattern, ` ${replacement} `);
  }

  // Separate joined digits and letters (e.g. "200upi" -> "200 upi", "200rupaye" -> "200 rupaye", "200रुपये" -> "200 रुपये")
  text = text
    .replace(/(\d)([a-zA-Z\u0900-\u097F])/g, "$1 $2")
    .replace(/([a-zA-Z\u0900-\u097F])(\d)/g, "$1 $2");

  const rawTokens = text
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const normalizedTokens: string[] = [];
  for (const raw of rawTokens) {
    const mapped = DEVANAGARI_TOKEN_MAP[raw];
    if (mapped) {
      for (const token of mapped.split(" ")) {
        if (!CURRENCY_NOISE_TOKENS.has(token)) {
          normalizedTokens.push(token);
        }
      }
      continue;
    }

    // Handle Hinglish variations for canonical tokens
    const canonical = normalizeHinglishToken(raw);
    if (CURRENCY_NOISE_TOKENS.has(canonical)) {
      continue;
    }
    normalizedTokens.push(...splitAttachedCompoundToken(canonical));
  }

  return resolveContextualUdhaarTokens(normalizedTokens).join(" ");
}

const HINGLISH_TOKEN_MAP: Record<string, string> = {
  hue: "hua",
  huye: "hua",
  hui: "hua",
  baki: "baaki",
  baqi: "baaki",
  naqad: "cash",
  nakad: "cash",
  nagad: "cash",
  phonepe: "upi",
  paytm: "upi",
  gpay: "upi",
  rs: "rupaye",
  rupees: "rupaye",
  rupee: "rupaye",
  rupay: "rupaye",
  rupaya: "rupaye",
  rupaye: "rupaye",
  jismein: "jisme",
  usmein: "usme",
  ismein: "isme",
  unhonne: "unhone",
  karein: "karen",
  kie: "kiye",
  kaato: "kato",
  vapas: "wapas",
  wapis: "wapas",
  chukaaye: "chukaye",
};

function normalizeHinglishToken(token: string): string {
  return HINGLISH_TOKEN_MAP[token] ?? token;
}

// ============================================================================
// Hindi Number Parser (Hinglish + Devanagari)
// ============================================================================

const UNIT_VALUES: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  tin: 3,
  chaar: 4,
  char: 4,
  paanch: 5,
  panch: 5,
  paach: 5,
  chhah: 6,
  chhe: 6,
  che: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
};

const TENS_VALUES: Record<string, number> = {
  das: 10,
  pandrah: 15,
  pandra: 15,
  bees: 20,
  bis: 20,
  pachchis: 25,
  pachis: 25,
  tees: 30,
  tis: 30,
  paintees: 35,
  paintis: 35,
  chaalis: 40,
  chalis: 40,
  paintaalis: 45,
  paintalis: 45,
  pachas: 50,
  pachaas: 50,
  saath: 60,
  sath: 60,
  sattar: 70,
  pachhattar: 75,
  assi: 80,
  nabbe: 90,
};

const FRAC_STANDALONE_SCALE_PREFIXES: Record<string, number> = {
  dedh: 1.5,
  derh: 1.5,
  dhai: 2.5,
  dhaai: 2.5,
};

const FRAC_MODIFIERS: Record<string, number> = {
  sawa: 0.25,
  sava: 0.25,
  paune: -0.25,
  pone: -0.25,
  pauna: -0.25,
  saadhe: 0.5,
  sadhe: 0.5,
  saade: 0.5,
  sade: 0.5,
};

const SCALE_TOKENS: Record<string, number> = {
  sau: 100,
  sao: 100,
  hazaar: 1000,
  hazar: 1000,
};

const ALL_NUMBER_MODIFIER_OR_SCALE_TOKENS = new Set<string>([
  ...Object.keys(FRAC_STANDALONE_SCALE_PREFIXES),
  ...Object.keys(FRAC_MODIFIERS),
  ...Object.keys(SCALE_TOKENS),
]);

const COMPOUND_SPACING_SPLITS: Array<[RegExp, string[]]> = [
  [/^(dedh|derh)(sau|sao|hazaar|hazar)$/, []],
  [/^(dhai|dhaai)(sau|sao|hazaar|hazar)$/, []],
  [/^(sawa|sava|paune|pone|pauna|saadhe|sadhe|saade|sade)(sau|sao|hazaar|hazar)$/, []],
  [/^(ek|do|teen|tin|chaar|char|paanch|panch|paach|chhah|chhe|che|saat|sat|aath|ath|nau)(sau|sao|hazaar|hazar)$/, []],
];

function expandCompoundNumberTokens(tokens: string[]): string[] {
  const expanded: string[] = [];
  for (const token of tokens) {
    let matched = false;
    for (const [pattern] of COMPOUND_SPACING_SPLITS) {
      const m = token.match(pattern);
      if (m) {
        expanded.push(m[1], m[2]);
        matched = true;
        break;
      }
    }
    if (!matched) {
      expanded.push(token);
    }
  }
  return expanded;
}

function getNumericLiteral(token: string): number | null {
  if (!/^\d+(?:\.\d+)?$/.test(token)) {
    return null;
  }
  const value = Number(token);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function getIntegerUnitOrSmallDigit(token: string): number | null {
  if (token in UNIT_VALUES) {
    return UNIT_VALUES[token];
  }
  if (/^\d+$/.test(token)) {
    const val = Number(token);
    if (val >= 1 && val <= 99) {
      return val;
    }
  }
  return null;
}

function getSimpleNumberValue(token: string): number | null {
  if (token in UNIT_VALUES) {
    return UNIT_VALUES[token];
  }
  if (token in TENS_VALUES) {
    return TENS_VALUES[token];
  }
  return null;
}

interface NumberMatch {
  value: number;
  length: number;
  malformed?: boolean;
  isStandaloneSmallWord?: boolean;
}

/**
 * Matches a Hindi or numeric number expression starting at `start` within normalized tokens.
 */
function matchNumberAt(tokens: string[], start: number): NumberMatch | null {
  if (start >= tokens.length) {
    return null;
  }

  const t0 = tokens[start];
  const t1 = tokens[start + 1];
  const t2 = tokens[start + 2];

  // 1. Fractional standalone prefixes: dedh/dhai + sau/hazaar
  if (t0 in FRAC_STANDALONE_SCALE_PREFIXES) {
    if (t1 && t1 in SCALE_TOKENS) {
      const nextAfter = tokens[start + 2];
      if (nextAfter && ALL_NUMBER_MODIFIER_OR_SCALE_TOKENS.has(nextAfter)) {
        return { value: 0, length: 3, malformed: true };
      }
      return {
        value: FRAC_STANDALONE_SCALE_PREFIXES[t0] * SCALE_TOKENS[t1],
        length: 2,
      };
    }
    return { value: 0, length: 1, malformed: true };
  }

  // 2. Fractional modifiers: sawa/paune/saadhe + [unit] + sau/hazaar
  if (t0 in FRAC_MODIFIERS) {
    const delta = FRAC_MODIFIERS[t0];

    // e.g., "sawa sau" = 125, "paune sau" = 75, "sawa hazaar" = 1250
    if (t1 && t1 in SCALE_TOKENS && (t0.startsWith("sawa") || t0.startsWith("sava") || t0.startsWith("paun") || t0 === "pone")) {
      const nextAfter = tokens[start + 2];
      if (nextAfter && ALL_NUMBER_MODIFIER_OR_SCALE_TOKENS.has(nextAfter)) {
        return { value: 0, length: 3, malformed: true };
      }
      return {
        value: (1 + delta) * SCALE_TOKENS[t1],
        length: 2,
      };
    }

    // e.g., "paune do sau" = 175, "sawa do sau" = 225, "saadhe teen sau" = 350
    const unit = t1 ? getIntegerUnitOrSmallDigit(t1) : null;
    if (unit !== null && t2 && t2 in SCALE_TOKENS) {
      const base = unit + delta;
      if (base <= 0) {
        return { value: 0, length: 3, malformed: true };
      }
      const nextAfter = tokens[start + 3];
      if (nextAfter && ALL_NUMBER_MODIFIER_OR_SCALE_TOKENS.has(nextAfter)) {
        return { value: 0, length: 4, malformed: true };
      }
      return {
        value: base * SCALE_TOKENS[t2],
        length: 3,
      };
    }

    return { value: 0, length: 1, malformed: true };
  }

  // 3. Multi-word integer + scale compounds:
  //    e.g., "ek hazaar", "do hazaar paanch sau", "ek sau pachas", "2 sau"
  let cursor = start;
  let total = 0;
  let matchedCompound = false;

  // Check thousands group: (<unit|smallDigit> hazaar) or bare "hazaar"
  const thousandPrefix = getIntegerUnitOrSmallDigit(tokens[cursor]);
  if (thousandPrefix !== null && tokens[cursor + 1] && SCALE_TOKENS[tokens[cursor + 1]] === 1000) {
    total += thousandPrefix * 1000;
    cursor += 2;
    matchedCompound = true;
  } else if (SCALE_TOKENS[tokens[cursor]] === 1000) {
    total += 1000;
    cursor += 1;
    matchedCompound = true;
  }

  // Check hundreds group: (<unit|smallDigit> sau) or bare "sau"
  if (cursor < tokens.length) {
    const hundredPrefix = getIntegerUnitOrSmallDigit(tokens[cursor]);
    if (
      hundredPrefix !== null &&
      hundredPrefix <= 9 &&
      tokens[cursor + 1] &&
      SCALE_TOKENS[tokens[cursor + 1]] === 100
    ) {
      total += hundredPrefix * 100;
      cursor += 2;
      matchedCompound = true;
    } else if (SCALE_TOKENS[tokens[cursor]] === 100) {
      total += 100;
      cursor += 1;
      matchedCompound = true;
    }
  }

  if (matchedCompound) {
    // Reject trailing scale/fractional words like "ek sau hazaar"
    if (cursor < tokens.length && ALL_NUMBER_MODIFIER_OR_SCALE_TOKENS.has(tokens[cursor])) {
      return { value: 0, length: cursor - start + 1, malformed: true };
    }
    // Optional trailing tens/unit (e.g. "ek sau pachas" = 150, "ek hazaar pachas" = 1050)
    if (cursor < tokens.length) {
      const rem = getSimpleNumberValue(tokens[cursor]);
      if (rem !== null && !(tokens[cursor + 1] && tokens[cursor + 1] in SCALE_TOKENS)) {
        total += rem;
        cursor += 1;
      }
    }
    return {
      value: total,
      length: cursor - start,
    };
  }

  // 4. Standalone numeric literal (e.g., "380", "200", "1500")
  const numericLiteral = getNumericLiteral(t0);
  if (numericLiteral !== null) {
    return {
      value: numericLiteral,
      length: 1,
    };
  }

  // 5. Standalone Hindi tens (e.g., "pachas", "bees")
  if (t0 in TENS_VALUES) {
    return {
      value: TENS_VALUES[t0],
      length: 1,
    };
  }

  // 6. Standalone Hindi single digit word (e.g., "ek", "do", "paanch")
  if (t0 in UNIT_VALUES) {
    return {
      value: UNIT_VALUES[t0],
      length: 1,
      isStandaloneSmallWord: true,
    };
  }

  return null;
}

/**
 * Parses a standalone digit or spoken Hindi/Devanagari number phrase.
 * Returns null for unsupported or malformed expressions instead of guessing.
 */
export function parseHindiNumber(input: string): number | null {
  // Reject explicit negative amounts before normalizeText strips speech hyphens
  if (/^[-–—−]/.test(input.trim())) {
    return null;
  }

  const normalized = normalizeText(input);
  if (!normalized) {
    return null;
  }

  const tokens = expandCompoundNumberTokens(normalized.split(" ").filter(Boolean));
  if (tokens.length === 0) {
    return null;
  }

  const match = matchNumberAt(tokens, 0);
  if (!match || match.malformed || match.length !== tokens.length) {
    return null;
  }

  return match.value;
}

// ============================================================================
// Balance Engine
// ============================================================================

/**
 * Deterministic customer balance:
 * openingBalance + sum(credit_sale.remaining) - sum(repayment.paid)
 */
export function computeCustomerBalance(
  customer: Customer,
  entries: readonly LedgerEntry[]
): number {
  let balance = customer.openingBalance;
  for (const entry of entries) {
    if (entry.customerId !== customer.id) {
      continue;
    }
    if (entry.intent === "credit_sale") {
      balance += entry.remaining;
    } else if (entry.intent === "repayment") {
      balance -= entry.paid;
    }
  }
  return balance;
}

export function computeTotalOutstanding(state: LedgerState): number {
  return state.customers.reduce(
    (sum, customer) => sum + computeCustomerBalance(customer, state.entries),
    0
  );
}

export function getTodayEntries(
  state: LedgerState,
  now: Date = new Date()
): LedgerEntry[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();

  const today = state.entries.filter((entry) => {
    const d = new Date(entry.createdAt);
    if (Number.isNaN(d.getTime())) {
      return false;
    }
    return (
      d.getFullYear() === year &&
      d.getMonth() === month &&
      d.getDate() === date
    );
  });

  // Return newest first, preserving reverse insertion order on timestamp ties
  return today
    .map((entry, idx) => ({ entry, idx, ts: new Date(entry.createdAt).getTime() }))
    .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
    .map((item) => item.entry);
}

export function getTodayEntriesCount(
  state: LedgerState,
  now: Date = new Date()
): number {
  return getTodayEntries(state, now).length;
}

export function formatEntryTimestampLabel(
  isoDate: string,
  now: Date = new Date()
): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    return "Today";
  }

  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (sameDay) {
    return "Today";
  }

  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  return diffDays === 1 ? "1 day ago" : `${diffDays} days ago`;
}

export function getCustomerSummaries(
  state: LedgerState,
  now: Date = new Date()
): CustomerSummary[] {
  return state.customers.map((customer) => {
    const customerEntries = state.entries.filter(
      (entry) => entry.customerId === customer.id
    );
    const latestEntry = customerEntries.reduce<LedgerEntry | null>(
      (latest, entry) => {
        if (!latest) {
          return entry;
        }
        return entry.createdAt >= latest.createdAt ? entry : latest;
      },
      null
    );

    return {
      ...customer,
      currentBalance: computeCustomerBalance(customer, state.entries),
      effectiveLastEntry: latestEntry
        ? formatEntryTimestampLabel(latestEntry.createdAt, now)
        : customer.lastEntry,
      transactionCount: customerEntries.length,
    };
  });
}

export function getCustomerLedgerTimeline(
  state: LedgerState,
  customerId: string
): CustomerTimelineItem[] {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) {
    return [];
  }

  const customerEntries = state.entries.filter(
    (entry) => entry.customerId === customerId
  );

  let running = customer.openingBalance;
  const items: CustomerTimelineItem[] = [];

  for (const entry of customerEntries) {
    const previousBalance = running;
    const newBalance =
      entry.intent === "credit_sale"
        ? previousBalance + entry.remaining
        : previousBalance - entry.paid;
    items.push({
      entry,
      previousBalance,
      newBalance,
    });
    running = newBalance;
  }

  return items;
}

// ============================================================================
// Customer Matching
// ============================================================================

export function normalizeCustomerNameKey(name: string): string {
  const normalized = normalizeText(name);
  if (!normalized) {
    return "";
  }
  const tokens = normalized.split(" ").filter((t) => t !== "ji");
  return tokens.join(" ").trim();
}

export function matchCustomers(
  customerQuery: string | null,
  state: LedgerState,
  now: Date = new Date()
): {
  matchedCustomer: CustomerSummary | null;
  candidates: CustomerMatchCandidate[];
} {
  if (!customerQuery || !customerQuery.trim()) {
    return { matchedCustomer: null, candidates: [] };
  }

  const queryKey = normalizeCustomerNameKey(customerQuery);
  if (!queryKey) {
    return { matchedCustomer: null, candidates: [] };
  }

  const summaries = getCustomerSummaries(state, now);
  const matches = summaries.filter(
    (customer) => normalizeCustomerNameKey(customer.name) === queryKey
  );

  if (matches.length === 1) {
    return {
      matchedCustomer: matches[0],
      candidates: [],
    };
  }

  if (matches.length > 1) {
    return {
      matchedCustomer: null,
      candidates: matches.map((c) => ({
        id: c.id,
        name: c.name,
        note: c.note,
        currentBalance: c.currentBalance,
        lastEntry: c.effectiveLastEntry,
      })),
    };
  }

  return { matchedCustomer: null, candidates: [] };
}

// ============================================================================
// Extraction & Validation
// ============================================================================

const PROXY_BUYER_TOKENS = new Set([
  "beta",
  "beti",
  "ladka",
  "ladki",
  "biwi",
  "patni",
  "bhai",
  "bhatija",
  "naukar",
  "papa",
  "pitaji",
  "mummy",
  "maa",
  "driver",
]);

const NON_CUSTOMER_PREFIX_TOKENS = new Set([
  "aaj",
  "abhi",
  "kal",
  "tel",
  "samaan",
  "cheeni",
  "aata",
  "doodh",
  "udhaar",
  "udhar",
  "udhari",
  "baaki",
  "hua",
  "diya",
  "diye",
  "de",
  "dijiye",
  "dena",
  "kar",
  "kare",
  "karen",
  "kiye",
  "chuka",
  "chukaya",
  "chukta",
  "chukaye",
  "kaat",
  "kato",
  "lauta",
  "lautaye",
  "lautaya",
  "bhar",
  "jisme",
  "usme",
  "isme",
  "unhone",
  "likho",
  "likhna",
  "likh",
  "lo",
  "kitna",
  "kitne",
  "kitni",
  "upi",
  "cash",
  "rupaye",
  "le",
  "gaya",
  "gayi",
  "gaye",
  "liya",
  "liye",
  "jama",
  "wapas",
  "dedh",
  "dhai",
  "paune",
  "sawa",
  "saadhe",
  "sadhe",
  "sau",
  "hazaar",
  "hazar",
  "ek",
  "do",
  "teen",
  "chaar",
  "paanch",
  "pachas",
  "pachaas",
  ...PROXY_BUYER_TOKENS,
]);

const AMOUNT_CONTEXT_TOKENS = new Set([
  "rupaye",
  "ka",
  "ki",
  "ke",
  "udhaar",
  "hua",
  "baaki",
  "diya",
  "diye",
  "de",
  "kare",
  "karen",
  "kiye",
  "chuka",
  "chukaya",
  "chukta",
  "chukaye",
  "kaat",
  "kato",
  "jama",
  "wapas",
  "lauta",
  "lautaye",
  "lautaya",
  "bhar",
  "mile",
  "mila",
  "upi",
  "cash",
  "likho",
  "likhna",
]);

const REPAYMENT_ACTION_CUES = new Set([
  "diya",
  "diye",
  "kare",
  "karen",
  "kiye",
  "chuka",
  "chukaya",
  "chukta",
  "chukaye",
  "kaat",
  "kato",
  "jama",
  "wapas",
  "lauta",
  "lautaye",
  "lautaya",
  "mile",
  "mila",
]);

const QUERY_CUES = new Set(["kitna", "kitne", "kitni", "balance", "hisaab"]);

interface ExtractedNumberToken {
  value: number;
  startIndex: number;
  endIndex: number; // exclusive
}

const BLOCKED_DO_PREDECESSORS = new Set([
  "likh",
  "kaat",
  "rakh",
  "kar",
  "de",
  "bhar",
  "lauta",
]);

function extractNumbersFromTokens(tokens: string[]): {
  numbers: ExtractedNumberToken[];
  hasMalformedNumber: boolean;
} {
  const numbers: ExtractedNumberToken[] = [];
  let hasMalformedNumber = false;
  let i = 0;

  while (i < tokens.length) {
    const match = matchNumberAt(tokens, i);
    if (!match) {
      i += 1;
      continue;
    }

    if (match.malformed) {
      hasMalformedNumber = true;
      i += match.length;
      continue;
    }

    // Avoid treating standalone article "ek" or verb "do" ("likh do", "kaat do") as money unless in amount context
    if (match.isStandaloneSmallWord) {
      const next = tokens[i + match.length];
      const prev = i > 0 ? tokens[i - 1] : undefined;
      const isImperativeDo =
        tokens[i] === "do" &&
        prev !== undefined &&
        BLOCKED_DO_PREDECESSORS.has(prev);
      const inAmountContext =
        !isImperativeDo &&
        ((next !== undefined && AMOUNT_CONTEXT_TOKENS.has(next)) ||
          (prev !== undefined &&
            (prev === "ne" || prev === "ko" || prev === "se")));
      if (!inAmountContext) {
        i += match.length;
        continue;
      }
    }

    numbers.push({
      value: match.value,
      startIndex: i,
      endIndex: i + match.length,
    });
    i += match.length;
  }

  return { numbers, hasMalformedNumber };
}

function formatCurrency(amount: number): string {
  const abs = Math.abs(amount).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₹${abs}` : `₹${abs}`;
}

function generateUniqueCustomerId(
  name: string,
  existingCustomers: readonly Customer[]
): string {
  const slug =
    normalizeCustomerNameKey(name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "customer";
  const existingIds = new Set(existingCustomers.map((c) => c.id));
  let idx = 1;
  while (existingIds.has(`cust-${slug}-${idx}`)) {
    idx += 1;
  }
  return `cust-${slug}-${idx}`;
}

/**
 * Adds a new customer with a unique deterministic-safe ID and ₹0 opening balance.
 * Does not create any financial transaction.
 * Idempotent by normalized name so duplicate clicks cannot create duplicate customers.
 */
export function addCustomerToLedger(
  state: LedgerState,
  name: string,
  options?: { note?: string }
): {
  nextState: LedgerState;
  customer: Customer;
  created: boolean;
} {
  const trimmedName = name.trim();
  const key = normalizeCustomerNameKey(trimmedName);

  const existing = state.customers.find(
    (c) => normalizeCustomerNameKey(c.name) === key
  );
  if (existing) {
    return {
      nextState: state,
      customer: existing,
      created: false,
    };
  }

  const customer: Customer = {
    id: generateUniqueCustomerId(trimmedName, state.customers),
    name: trimmedName,
    note: options?.note ?? "Added customer",
    openingBalance: 0,
    lastEntry: "New customer",
  };

  return {
    nextState: {
      ...state,
      customers: [...state.customers, customer],
    },
    customer,
    created: true,
  };
}

const CUSTOMER_BOUNDARY_POSTPOSITIONS = new Set([
  "ka",
  "ki",
  "ke",
  "ko",
  "ne",
  "se",
]);

const CUSTOMER_BOUNDARY_LEDGER_KEYWORDS = new Set([
  "udhaar",
  "hua",
  "baaki",
  "diya",
  "diye",
  "kare",
  "karen",
  "kiye",
  "chuka",
  "chukaya",
  "chukta",
  "chukaye",
  "kaat",
  "kato",
  "jama",
  "wapas",
  "lauta",
  "lautaye",
  "lautaya",
  "bhar",
  "kitna",
  "kitne",
  "kitni",
  "balance",
  "hisaab",
  "likho",
  "likhna",
  "likh",
]);

function extractCustomerQuery(
  tokens: string[],
  state: LedgerState
): string | null {
  // 1. Check all known customer canonical name keys against token sequence (longest first)
  const uniqueCustomerNames = new Map<string, string>();
  for (const c of state.customers) {
    const key = normalizeCustomerNameKey(c.name);
    if (key && !uniqueCustomerNames.has(key)) {
      uniqueCustomerNames.set(key, c.name);
    }
  }

  const sortedKeys = Array.from(uniqueCustomerNames.entries()).sort(
    (a, b) => b[0].split(" ").length - a[0].split(" ").length
  );

  for (const [key, displayName] of sortedKeys) {
    const keyTokens = key.split(" ");
    for (let i = 0; i <= tokens.length - keyTokens.length; i += 1) {
      let matches = true;
      for (let j = 0; j < keyTokens.length; j += 1) {
        if (tokens[i + j] !== keyTokens[j]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return displayName;
      }
    }
  }

  // 2. If no known customer matched, detect an unknown customer name before postposition, number, or ledger keyword
  const boundaryIdx = tokens.findIndex(
    (t, idx) =>
      CUSTOMER_BOUNDARY_POSTPOSITIONS.has(t) ||
      CUSTOMER_BOUNDARY_LEDGER_KEYWORDS.has(t) ||
      matchNumberAt(tokens, idx) !== null
  );
  if (boundaryIdx > 0 && boundaryIdx <= 3) {
    const prefix = tokens.slice(0, boundaryIdx);
    const hasNumber = prefix.some((t) => /^\d/.test(t));
    const hasBlockedWord = prefix.some((t) =>
      NON_CUSTOMER_PREFIX_TOKENS.has(t)
    );
    if (!hasNumber && !hasBlockedWord) {
      const cleanNameTokens = prefix.filter((t) => t !== "ji");
      if (cleanNameTokens.length > 0) {
        const formatted = prefix
          .map((t) =>
            t === "ji" ? "ji" : t.charAt(0).toUpperCase() + t.slice(1)
          )
          .join(" ");
        return formatted;
      }
    }
  }

  return null;
}

function extractBuyerNote(tokens: string[]): string | null {
  for (const token of tokens) {
    if (PROXY_BUYER_TOKENS.has(token)) {
      return token;
    }
  }
  return null;
}

function detectPaymentMethod(tokens: string[]): {
  method: PaymentMethod;
  conflicting: boolean;
} {
  const hasUpi = tokens.includes("upi");
  const hasCash = tokens.includes("cash");
  if (hasUpi && hasCash) {
    return { method: "unspecified", conflicting: true };
  }
  if (hasUpi) {
    return { method: "upi", conflicting: false };
  }
  if (hasCash) {
    return { method: "cash", conflicting: false };
  }
  return { method: "unspecified", conflicting: false };
}

function hasLikhoActionPhrase(tokens: string[]): boolean {
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "likho" || tok === "likhna") {
      return true;
    }
    if (
      tok === "likh" &&
      i + 1 < tokens.length &&
      (tokens[i + 1] === "do" ||
        tokens[i + 1] === "dena" ||
        tokens[i + 1] === "lo")
    ) {
      return true;
    }
  }
  return false;
}

function containsSplitClause(tokens: string[]): boolean {
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (
      (tokens[i] === "jisme" ||
        tokens[i] === "usme" ||
        tokens[i] === "isme") &&
      tokens[i + 1] === "se"
    ) {
      return true;
    }
  }
  return false;
}

const STRONG_REPAYMENT_SINGLE_TOKENS = new Set([
  "chuka",
  "chukaya",
  "chukta",
  "chukaye",
  "kaat",
  "kato",
  "jama",
  "wapas",
  "lautaye",
  "lautaya",
]);

const WEAK_REPAYMENT_TOKENS = new Set([
  "diya",
  "diye",
  "kare",
  "karen",
  "kiye",
  "mile",
  "mila",
]);

function detectRepaymentSignals(tokens: string[]): {
  hasStrongRepayment: boolean;
  hasWeakRepayment: boolean;
  hasAnyRepayment: boolean;
} {
  let hasStrongRepayment = false;
  let hasWeakRepayment = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    if (STRONG_REPAYMENT_SINGLE_TOKENS.has(tok)) {
      hasStrongRepayment = true;
    }

    if (
      (tok === "chuka" && (next === "diya" || next === "diye")) ||
      (tok === "kaat" && (next === "do" || next === "dijiye" || next === "de")) ||
      (tok === "lauta" && (next === "diya" || next === "diye" || next === "kar")) ||
      (tok === "bhar" && (next === "diya" || next === "diye")) ||
      ((tok === "jama" || tok === "wapas") && next === "kar")
    ) {
      hasStrongRepayment = true;
    }

    if (WEAK_REPAYMENT_TOKENS.has(tok)) {
      hasWeakRepayment = true;
    }
  }

  return {
    hasStrongRepayment,
    hasWeakRepayment,
    hasAnyRepayment: hasStrongRepayment || hasWeakRepayment,
  };
}

function classifyIntent(
  tokens: string[],
  numbers: ExtractedNumberToken[]
): {
  intent: TransactionIntent;
  inferredUdhaar: boolean;
  directionConflict: boolean;
} {
  const tokenSet = new Set(tokens);

  const hasQuery = tokens.some((t) => QUERY_CUES.has(t));
  const hasLikho =
    tokenSet.has("likho") || tokenSet.has("likh") || tokenSet.has("likhna");
  const hasLikhoAction = hasLikhoActionPhrase(tokens);
  const { hasStrongRepayment, hasAnyRepayment } =
    detectRepaymentSignals(tokens);
  const hasStrictRepaymentVerb =
    hasStrongRepayment ||
    tokenSet.has("jama") ||
    tokenSet.has("wapas") ||
    tokenSet.has("chukaya");

  // Balance query: e.g. "Sharma ji ka kitna baaki hai"
  if (hasQuery && !hasLikho && numbers.length === 0) {
    return {
      intent: "balance_query",
      inferredUdhaar: false,
      directionConflict: false,
    };
  }
  if (hasQuery && !hasLikho && !hasAnyRepayment && !tokenSet.has("hua")) {
    return {
      intent: "balance_query",
      inferredUdhaar: false,
      directionConflict: false,
    };
  }

  // Credit / bill structure markers
  const hasHua = tokenSet.has("hua");
  const hasLeGaya =
    tokenSet.has("gaya") ||
    tokenSet.has("gaye") ||
    tokenSet.has("gayi") ||
    tokenSet.has("liya") ||
    tokenSet.has("liye");
  const hasUdhaar = tokenSet.has("udhaar");
  const hasBaaki = tokenSet.has("baaki");
  const hasBaakiWithAmount = hasBaaki && numbers.length > 0;
  const hasSplitSale = containsSplitClause(tokens) && numbers.length >= 2;
  const uniqueAmountCount = new Set(numbers.map((n) => n.value)).size;
  const isExplicitSplitCreditSale =
    hasHua ||
    hasSplitSale ||
    (!hasStrongRepayment && hasBaaki && numbers.length >= 2 && uniqueAmountCount >= 2);

  // Explicit split credit sales (e.g. "380 hua, 200 UPI diya, 180 baaki likho")
  if (isExplicitSplitCreditSale) {
    return {
      intent: "credit_sale",
      inferredUdhaar: false,
      directionConflict: false,
    };
  }

  // Direction conflict: both credit signals ("likho", "ko", "le gaya") and repayment
  // signals exist without explicit split-bill context
  const hasKo = tokenSet.has("ko");
  const hasNe = tokenSet.has("ne");
  const hasConflictingCreditCue =
    hasKo ||
    hasLeGaya ||
    (hasLikhoAction && (hasUdhaar || !hasNe));

  if (hasAnyRepayment && hasConflictingCreditCue && !hasQuery) {
    return {
      intent: "unknown",
      inferredUdhaar: false,
      directionConflict: true,
    };
  }

  // Repayment markers outrank standalone "udhaar" (e.g. "udhaar chuka diya", "kaat do", "ne 500 diye")
  if ((hasAnyRepayment || hasStrictRepaymentVerb) && !hasQuery) {
    return {
      intent: "repayment",
      inferredUdhaar: false,
      directionConflict: false,
    };
  }

  // Uncontested credit-sale markers
  if (hasLeGaya || hasUdhaar || hasBaakiWithAmount) {
    return {
      intent: "credit_sale",
      inferredUdhaar: false,
      directionConflict: false,
    };
  }

  // Inferred udhaar rule: likho/likh do/likhna/likh dena + single amount without explicit cues
  if (
    hasLikhoAction &&
    numbers.length === 1 &&
    !hasQuery &&
    !hasUdhaar &&
    !hasHua &&
    !hasBaaki &&
    !hasLeGaya &&
    !hasAnyRepayment
  ) {
    return {
      intent: "credit_sale",
      inferredUdhaar: true,
      directionConflict: false,
    };
  }

  return {
    intent: "unknown",
    inferredUdhaar: false,
    directionConflict: false,
  };
}

type NumberRole = "total" | "paid" | "remaining" | "udhaar" | "untagged";

const TOTAL_TRAILING_TOKENS = new Set([
  "hua",
  "gaya",
  "gayi",
  "gaye",
  "liya",
  "liye",
]);

function assignNumberRole(
  tokens: string[],
  num: ExtractedNumberToken,
  prevEnd: number,
  nextStart: number
): NumberRole {
  const after = tokens.slice(num.endIndex, nextStart);
  const before = tokens.slice(prevEnd, num.startIndex);
  const hasSplitBefore = containsSplitClause(before);

  // Scan following clause left-to-right so earliest role keyword wins
  for (let i = 0; i < after.length; i += 1) {
    const tok = after[i];
    if (TOTAL_TRAILING_TOKENS.has(tok)) {
      return "total";
    }
    if (
      (tok === "jisme" || tok === "usme" || tok === "isme") &&
      after[i + 1] === "se"
    ) {
      return "total";
    }
    if (REPAYMENT_ACTION_CUES.has(tok)) {
      return "paid";
    }
    if (tok === "baaki") {
      const hasMethodBeforeBaaki = after
        .slice(0, i)
        .some((t) => t === "upi" || t === "cash");
      if (hasMethodBeforeBaaki && !before.includes("baaki")) {
        return "paid";
      }
      return "remaining";
    }
    if (tok === "udhaar") {
      if (before.includes("baaki")) {
        return "remaining";
      }
      return "udhaar";
    }
  }

  // Fallback to preceding context if no post-keyword exists
  if (hasSplitBefore) {
    return "paid";
  }
  if (before.includes("baaki")) {
    return "remaining";
  }
  if (before.includes("udhaar")) {
    return "udhaar";
  }
  if (before.some((t) => REPAYMENT_ACTION_CUES.has(t))) {
    return "paid";
  }

  return "untagged";
}

function buildResultForDraft(
  draft: DraftInput,
  normalized: string,
  state: LedgerState,
  extraIssues: string[],
  options?: ValidationOptions
): ParsedTransactionResult {
  const now = new Date();
  const confirmationLimit =
    options?.confirmationLimit ?? DEFAULT_CONFIRMATION_LIMIT;
  const speechConfidence =
    typeof options?.speechConfidence === "number" &&
    Number.isFinite(options.speechConfidence)
      ? options.speechConfidence
      : null;
  const lowConfidence =
    !options?.confirmLowConfidence && isLowSpeechConfidence(speechConfidence);
  const inferredUdhaar =
    draft.intent === "credit_sale" &&
    !options?.confirmInferredUdhaar &&
    Boolean(draft.inferredUdhaar);
  const directionConflict = Boolean(draft.directionConflict);
  const conflictAmount =
    directionConflict &&
    typeof draft.conflictAmount === "number" &&
    Number.isFinite(draft.conflictAmount) &&
    draft.conflictAmount > 0
      ? draft.conflictAmount
      : null;
  const issues = [...extraIssues];

  if (lowConfidence) {
    issues.push(LOW_CONFIDENCE_MESSAGE);
  }
  if (inferredUdhaar) {
    issues.push(INFERRED_UDHAAR_MESSAGE);
  }

  // Resolve customer
  let customerSummary: CustomerSummary | null = null;
  let candidates: CustomerMatchCandidate[] = [];
  let resolvedName: string | null = draft.customerName ?? null;
  let resolvedId: string | null = draft.customerId;
  let customerMissingOrUnknown = false;
  let canAddNewCustomer = false;

  if (draft.customerId) {
    const found = getCustomerSummaries(state, now).find(
      (c) => c.id === draft.customerId
    );
    if (found) {
      customerSummary = found;
      resolvedName = found.name;
      resolvedId = found.id;
    } else {
      resolvedId = null;
      customerMissingOrUnknown = true;
      issues.push("Selected customer does not exist in ledger.");
    }
  } else if (draft.customerName) {
    const match = matchCustomers(draft.customerName, state, now);
    if (match.matchedCustomer) {
      customerSummary = match.matchedCustomer;
      resolvedId = match.matchedCustomer.id;
      resolvedName = match.matchedCustomer.name;
    } else if (match.candidates.length > 1) {
      candidates = match.candidates;
      resolvedId = null;
      issues.push(
        `Multiple customers match "${draft.customerName}". Select the intended account.`
      );
    } else {
      resolvedId = null;
      customerMissingOrUnknown = true;
      canAddNewCustomer = draft.intent !== "balance_query";
      issues.push(`Customer "${draft.customerName}" was not found in khata.`);
    }
  } else {
    customerMissingOrUnknown = true;
    issues.push("Customer name is missing.");
  }

  // Check intent and amounts
  let total = draft.total;
  let paid = draft.paid;
  let remaining = draft.remaining;
  let canConfirmOverpayment = false;
  let requiresLimitConfirmation = false;
  let hasAmountOrIntentError = extraIssues.length > 0;

  if (directionConflict) {
    total = null;
    paid = null;
    remaining = null;
    if (conflictAmount === null) {
      hasAmountOrIntentError = true;
      if (!issues.some((msg) => msg.toLowerCase().includes("amount"))) {
        issues.push("Amount is missing or unclear; please clarify.");
      }
    } else {
      issues.push(DIRECTION_CONFLICT_TITLE);
    }
  } else if (draft.intent === "unknown") {
    hasAmountOrIntentError = true;
    issues.push(
      "Could not determine transaction type (credit sale, repayment, or balance query)."
    );
  } else if (draft.intent === "credit_sale") {
    if (total === null || Number.isNaN(total) || total <= 0) {
      hasAmountOrIntentError = true;
      issues.push("Purchase total must be a positive amount.");
    }
    if (paid === null || Number.isNaN(paid) || paid < 0) {
      hasAmountOrIntentError = true;
      issues.push("Paid amount is missing or invalid.");
    }
    if (remaining === null || Number.isNaN(remaining) || remaining < 0) {
      hasAmountOrIntentError = true;
      issues.push("Remaining udhaar amount is missing or invalid.");
    }
    if (
      total !== null &&
      paid !== null &&
      remaining !== null &&
      total > 0 &&
      paid >= 0 &&
      remaining >= 0
    ) {
      // Round to 2 decimals to avoid floating point noise
      const sum = Math.round((paid + remaining) * 100) / 100;
      const expectedTotal = Math.round(total * 100) / 100;
      if (sum !== expectedTotal) {
        hasAmountOrIntentError = true;
        issues.push(
          `Arithmetic mismatch: paid (${formatCurrency(paid)}) + remaining (${formatCurrency(remaining)}) = ${formatCurrency(sum)}, expected ${formatCurrency(expectedTotal)}.`
        );
      }
    }

    if (
      total !== null &&
      Number.isFinite(total) &&
      total > confirmationLimit &&
      !options?.confirmOverLimit
    ) {
      requiresLimitConfirmation = true;
      issues.push(
        `Manual confirmation required because the amount (${formatCurrency(total)}) exceeds ${formatCurrency(confirmationLimit)}.`
      );
    }
  } else if (draft.intent === "repayment") {
    total = null;
    remaining = 0;
    if (paid === null || Number.isNaN(paid) || paid <= 0) {
      hasAmountOrIntentError = true;
      issues.push("Repayment amount must be a positive number.");
    } else {
      if (paid > confirmationLimit && !options?.confirmOverLimit) {
        requiresLimitConfirmation = true;
        issues.push(
          `Manual confirmation required because the amount (${formatCurrency(paid)}) exceeds ${formatCurrency(confirmationLimit)}.`
        );
      }
      if (
        customerSummary &&
        paid > customerSummary.currentBalance &&
        !options?.confirmOverpayment
      ) {
        canConfirmOverpayment = true;
        issues.push(
          `Repayment of ${formatCurrency(paid)} exceeds ${customerSummary.name}'s current balance of ${formatCurrency(customerSummary.currentBalance)} (would result in ${formatCurrency(customerSummary.currentBalance - paid)}). Confirm to save.`
        );
      }
    }
  } else if (draft.intent === "balance_query") {
    total = null;
    paid = null;
    remaining = null;
  }

  // Determine status cleanly
  let status: EntryStatus;
  const isAmbiguous = candidates.length > 1;
  const hasBlockingError = customerMissingOrUnknown || hasAmountOrIntentError;

  if (isAmbiguous && !hasAmountOrIntentError) {
    status = "ambiguous";
  } else if (hasBlockingError) {
    status = "invalid";
  } else if (
    requiresLimitConfirmation ||
    canConfirmOverpayment ||
    lowConfidence ||
    inferredUdhaar ||
    directionConflict
  ) {
    status = "needs_confirmation";
  } else if (
    customerSummary &&
    !lowConfidence &&
    !requiresLimitConfirmation &&
    !canConfirmOverpayment &&
    !inferredUdhaar &&
    !directionConflict
  ) {
    status = "valid";
  } else {
    status = "invalid";
  }

  const previousBalance = customerSummary
    ? customerSummary.currentBalance
    : null;

  let projectedBalance: number | null = previousBalance;
  if (previousBalance !== null && status !== "invalid") {
    if (draft.intent === "credit_sale" && remaining !== null) {
      projectedBalance = previousBalance + remaining;
    } else if (draft.intent === "repayment" && paid !== null) {
      projectedBalance = previousBalance - paid;
    }
  }

  const shouldAutoSave =
    status === "valid" && draft.intent !== "balance_query";

  return {
    transcript: draft.transcript,
    normalized,
    intent: draft.intent,
    customerName: resolvedName,
    customerId: resolvedId,
    candidates,
    buyerNote: draft.buyerNote ?? null,
    total,
    paid,
    paymentMethod: draft.paymentMethod,
    remaining,
    status,
    issues,
    canConfirmOverpayment,
    requiresLimitConfirmation,
    confirmationLimit,
    inferredUdhaar,
    directionConflict,
    conflictAmount,
    speechConfidence,
    lowConfidence,
    canAddNewCustomer,
    newCustomerPrompt:
      canAddNewCustomer && resolvedName
        ? `New customer, add ${resolvedName}?`
        : null,
    shouldAutoSave,
    previousBalance,
    projectedBalance,
  };
}

/**
 * Parses and validates a spoken or typed Hindi/Hinglish ledger sentence.
 */
export function parseAndValidateTranscript(
  transcript: string,
  state: LedgerState,
  options?: ValidationOptions
): ParsedTransactionResult {
  const normalized = normalizeText(transcript);
  const tokens = expandCompoundNumberTokens(
    normalized.split(" ").filter(Boolean)
  );

  const extraIssues: string[] = [];

  if (tokens.length === 0) {
    return buildResultForDraft(
      {
        transcript,
        intent: "unknown",
        customerId: options?.selectedCustomerId ?? null,
        customerName: null,
        buyerNote: null,
        total: null,
        paid: null,
        paymentMethod: "unspecified",
        remaining: null,
      },
      normalized,
      state,
      ["Please speak or enter a ledger entry."],
      options
    );
  }

  const { numbers, hasMalformedNumber } = extractNumbersFromTokens(tokens);
  if (hasMalformedNumber) {
    extraIssues.push("Contains an incomplete or unsupported Hindi number phrase.");
  }

  const customerQuery = extractCustomerQuery(tokens, state);
  const buyerNote = extractBuyerNote(tokens);
  const { intent, inferredUdhaar, directionConflict } = classifyIntent(
    tokens,
    numbers
  );
  const paymentDetection = detectPaymentMethod(tokens);

  if (paymentDetection.conflicting) {
    extraIssues.push(
      "Conflicting payment methods mentioned (both cash and UPI)."
    );
  }

  let total: number | null = null;
  let paid: number | null = null;
  let remaining: number | null = null;
  let conflictAmount: number | null = null;

  if (intent === "credit_sale") {
    const tagged = numbers.map((num, idx) => ({
      num,
      role: assignNumberRole(
        tokens,
        num,
        idx === 0 ? 0 : numbers[idx - 1].endIndex,
        idx + 1 < numbers.length ? numbers[idx + 1].startIndex : tokens.length
      ),
    }));

    const totals = tagged.filter((t) => t.role === "total").map((t) => t.num.value);
    const paids = tagged.filter((t) => t.role === "paid").map((t) => t.num.value);
    const remainings = tagged
      .filter((t) => t.role === "remaining")
      .map((t) => t.num.value);
    const udhaars = tagged
      .filter((t) => t.role === "udhaar")
      .map((t) => t.num.value);

    if (totals.length > 1) {
      extraIssues.push("Multiple purchase totals found; please clarify.");
    }
    if (paids.length > 1) {
      extraIssues.push("Multiple paid amounts found; please clarify.");
    }
    if (remainings.length > 1) {
      extraIssues.push("Multiple remaining amounts found; please clarify.");
    }

    if (totals.length === 1) {
      total = totals[0];
    }
    if (paids.length === 1) {
      paid = paids[0];
    }
    if (remainings.length === 1) {
      remaining = remainings[0];
    }

    // Handle "udhaar" tagged amounts cleanly:
    // - Standalone "200 ka udhaar likho" -> total = 200, paid = 0, remaining = 200
    // - Combined with total or paid -> acts as remaining if remaining not already set
    if (udhaars.length === 1) {
      const udhaarVal = udhaars[0];
      if (total === null && paid === null && remaining === null) {
        total = udhaarVal;
        paid = 0;
        remaining = udhaarVal;
      } else if (total !== null && remaining === null) {
        remaining = udhaarVal;
      } else if (total === null && paid !== null && remaining === null) {
        remaining = udhaarVal;
      } else {
        extraIssues.push("Conflicting udhaar amounts found; please clarify.");
      }
    } else if (udhaars.length > 1) {
      extraIssues.push("Multiple udhaar amounts found; please clarify.");
    }

    // Handle single untagged number in a credit_sale sentence (e.g., "Verma ji 200 udhaar" handled above;
    // what about "Verma ji ka beta tel le gaya 200"?)
    if (
      total === null &&
      paid === null &&
      remaining === null &&
      numbers.length === 1 &&
      tagged[0].role === "untagged"
    ) {
      total = numbers[0].value;
      paid = 0;
      remaining = numbers[0].value;
    }

    // Derive missing piece ONLY when unambiguous:
    // 1. Total only (no paid, no remaining) -> paid = 0, remaining = total
    if (total !== null && paid === null && remaining === null) {
      paid = 0;
      remaining = total;
    }
    // 2. Total + Paid (no remaining) -> remaining = total - paid (when paid <= total)
    if (total !== null && paid !== null && remaining === null) {
      if (paid <= total) {
        remaining = Math.round((total - paid) * 100) / 100;
      } else {
        extraIssues.push(
          `Paid amount (₹${paid}) exceeds purchase total (₹${total}).`
        );
      }
    }
    // 3. Total + Remaining (no paid): only infer paid = 0 if remaining === total;
    //    otherwise require clarification so paid amount isn't guessed.
    if (total !== null && paid === null && remaining !== null) {
      if (remaining === total) {
        paid = 0;
      } else {
        extraIssues.push(
          `Paid amount is missing (total ₹${total}, remaining ₹${remaining}).`
        );
      }
    }
  } else if (directionConflict) {
    if (numbers.length === 1) {
      conflictAmount = numbers[0].value;
    } else if (numbers.length > 1) {
      const uniqueValues = Array.from(new Set(numbers.map((n) => n.value)));
      if (uniqueValues.length === 1) {
        conflictAmount = uniqueValues[0];
      } else {
        extraIssues.push("Multiple amounts found; please clarify.");
      }
    }
  } else if (intent === "repayment") {
    if (numbers.length === 1) {
      paid = numbers[0].value;
    } else if (numbers.length > 1) {
      const uniqueValues = Array.from(new Set(numbers.map((n) => n.value)));
      if (uniqueValues.length === 1) {
        paid = uniqueValues[0];
      } else {
        extraIssues.push("Multiple amounts found in repayment; please clarify.");
      }
    }
  }

  return buildResultForDraft(
    {
      transcript,
      intent,
      customerId: options?.selectedCustomerId ?? null,
      customerName: customerQuery,
      buyerNote,
      total,
      paid,
      paymentMethod:
        intent === "repayment" ||
        directionConflict ||
        (paid !== null && paid > 0)
          ? paymentDetection.method
          : "unspecified",
      remaining,
      inferredUdhaar,
      directionConflict,
      conflictAmount,
    },
    normalized,
    state,
    extraIssues,
    options
  );
}

/**
 * Validates an inline-edited or candidate-selected draft against all accounting rules.
 */
export function validateDraft(
  draft: DraftInput,
  state: LedgerState,
  options?: ValidationOptions
): ParsedTransactionResult {
  return buildResultForDraft(
    draft,
    normalizeText(draft.transcript),
    state,
    [],
    options
  );
}

function defaultIdFactory(): string {
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createAndAppendEntry(
  state: LedgerState,
  result: ParsedTransactionResult,
  options?: {
    confirmOverpayment?: boolean;
    confirmOverLimit?: boolean;
    now?: Date;
    idFactory?: () => string;
  }
): {
  nextState: LedgerState;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
} {
  if (!result.shouldAutoSave || !result.customerId || !result.customerName) {
    return { nextState: state, result, savedEntry: null };
  }

  if (result.intent !== "credit_sale" && result.intent !== "repayment") {
    return { nextState: state, result, savedEntry: null };
  }

  const now = options?.now ?? new Date();
  const idFactory = options?.idFactory ?? defaultIdFactory;

  const entry: LedgerEntry = {
    id: idFactory(),
    customerId: result.customerId,
    customerName: result.customerName,
    intent: result.intent,
    buyerNote: result.buyerNote,
    total: result.intent === "credit_sale" ? result.total : null,
    paid: result.paid ?? 0,
    paymentMethod: result.paymentMethod,
    remaining: result.intent === "credit_sale" ? (result.remaining ?? 0) : 0,
    transcript: result.transcript,
    createdAt: now.toISOString(),
    ...(options?.confirmOverpayment ? { overpaymentConfirmed: true } : {}),
    ...(options?.confirmOverLimit ? { limitConfirmed: true } : {}),
  };

  return {
    nextState: {
      ...state,
      entries: [...state.entries, entry],
    },
    result,
    savedEntry: entry,
  };
}

export interface ProcessOptions extends ValidationOptions {
  now?: Date;
  idFactory?: () => string;
}

/**
 * Returns true only when speech recognition provided a positive finite confidence below 0.6.
 * Treats 0, undefined, null, and NaN as unavailable (common in Chrome Web Speech API).
 */
export function isLowSpeechConfidence(confidence?: number | null): boolean {
  return (
    typeof confidence === "number" &&
    Number.isFinite(confidence) &&
    confidence > 0 &&
    confidence < LOW_CONFIDENCE_THRESHOLD
  );
}

function isActionableSpeechParse(result: ParsedTransactionResult): boolean {
  if (
    result.status === "valid" ||
    result.status === "ambiguous" ||
    result.status === "needs_confirmation"
  ) {
    return true;
  }

  // Also treat a cleanly parsed unknown-customer transaction (new-customer prompt)
  // as understood when there are no amount, intent, or malformed-number errors.
  if (
    result.canAddNewCustomer &&
    (result.intent !== "unknown" || result.directionConflict)
  ) {
    const customerNotFoundPrefix = 'Customer "';
    const hasOnlyAllowedIssues = result.issues.every(
      (msg) =>
        msg.startsWith(customerNotFoundPrefix) ||
        msg.startsWith("Manual confirmation required") ||
        msg === LOW_CONFIDENCE_MESSAGE ||
        msg === INFERRED_UDHAAR_MESSAGE ||
        msg === DIRECTION_CONFLICT_TITLE
    );
    return hasOnlyAllowedIssues;
  }

  return false;
}

/**
 * Pure selector that evaluates Web Speech API alternatives (up to 3) in original ranking order
 * with zero side effects. Picks the first actionable alternative, or falls back to index 0.
 */
export function selectSpeechAlternative(
  state: LedgerState,
  alternatives: readonly SpeechAlternativeInput[],
  options?: ValidationOptions
): {
  selectedTranscript: string;
  selectedConfidence: number | null;
  selectedIndex: number;
  result: ParsedTransactionResult;
} {
  const nonEmpty = alternatives
    .map((alt, index) => ({
      transcript: alt.transcript.trim(),
      confidence: alt.confidence ?? null,
      index,
    }))
    .filter((alt) => alt.transcript.length > 0);

  if (nonEmpty.length === 0) {
    const emptyResult = parseAndValidateTranscript("", state, options);
    return {
      selectedTranscript: "",
      selectedConfidence: null,
      selectedIndex: 0,
      result: emptyResult,
    };
  }

  const baseOptions: ValidationOptions = {
    ...options,
    speechConfidence: undefined,
    confirmLowConfidence: true,
  };

  let chosen = nonEmpty[0];
  for (const candidate of nonEmpty) {
    const parsed = parseAndValidateTranscript(
      candidate.transcript,
      state,
      baseOptions
    );
    if (isActionableSpeechParse(parsed)) {
      chosen = candidate;
      break;
    }
  }

  const finalResult = parseAndValidateTranscript(chosen.transcript, state, {
    ...options,
    speechConfidence: chosen.confidence,
    confirmLowConfidence: options?.confirmLowConfidence,
  });

  return {
    selectedTranscript: chosen.transcript,
    selectedConfidence:
      typeof chosen.confidence === "number" && Number.isFinite(chosen.confidence)
        ? chosen.confidence
        : null,
    selectedIndex: chosen.index,
    result: finalResult,
  };
}

/**
 * Evaluates speech recognition alternatives purely and passes only the single selected
 * alternative into the transaction commit workflow. Never creates duplicate entries.
 */
export function processSpeechRecognitionResult(
  state: LedgerState,
  alternatives: readonly SpeechAlternativeInput[],
  options?: ProcessOptions
): {
  nextState: LedgerState;
  selectedTranscript: string;
  selectedConfidence: number | null;
  selectedIndex: number;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
} {
  const selection = selectSpeechAlternative(state, alternatives, options);
  const committed = createAndAppendEntry(state, selection.result, options);
  return {
    nextState: committed.nextState,
    selectedTranscript: selection.selectedTranscript,
    selectedConfidence: selection.selectedConfidence,
    selectedIndex: selection.selectedIndex,
    result: committed.result,
    savedEntry: committed.savedEntry,
  };
}

/**
 * Processes a transcript and persists a LedgerEntry ONLY when valid & non-query.
 */
export function processTranscript(
  state: LedgerState,
  transcript: string,
  options?: ProcessOptions
): {
  nextState: LedgerState;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
} {
  const result = parseAndValidateTranscript(transcript, state, options);
  return createAndAppendEntry(state, result, options);
}

/**
 * Validates and commits a draft (after candidate selection or inline edit).
 */
export function commitDraft(
  state: LedgerState,
  draft: DraftInput,
  options?: ProcessOptions
): {
  nextState: LedgerState;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
} {
  const result = validateDraft(draft, state, options);
  return createAndAppendEntry(state, result, options);
}

/**
 * Resolves a direction-conflicted draft as either a repayment (reduce balance)
 * or a new credit sale (increase balance), enforcing limit, overpayment, and
 * speech-confidence guardrails before saving.
 */
export function resolveDirectionConflict(
  state: LedgerState,
  pendingResult: ParsedTransactionResult,
  direction: "repayment" | "credit_sale",
  options?: ProcessOptions
): {
  nextState: LedgerState;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
} {
  if (
    !pendingResult.directionConflict ||
    pendingResult.conflictAmount === null ||
    !Number.isFinite(pendingResult.conflictAmount) ||
    pendingResult.conflictAmount <= 0
  ) {
    return { nextState: state, result: pendingResult, savedEntry: null };
  }

  const amount = pendingResult.conflictAmount;
  const draft: DraftInput =
    direction === "repayment"
      ? {
          transcript: pendingResult.transcript,
          intent: "repayment",
          customerId: pendingResult.customerId,
          customerName: pendingResult.customerName,
          buyerNote: pendingResult.buyerNote,
          total: null,
          paid: amount,
          paymentMethod: pendingResult.paymentMethod,
          remaining: 0,
          directionConflict: false,
          conflictAmount: null,
        }
      : {
          transcript: pendingResult.transcript,
          intent: "credit_sale",
          customerId: pendingResult.customerId,
          customerName: pendingResult.customerName,
          buyerNote: pendingResult.buyerNote,
          total: amount,
          paid: 0,
          paymentMethod: pendingResult.paymentMethod,
          remaining: amount,
          directionConflict: false,
          conflictAmount: null,
        };

  return commitDraft(state, draft, {
    ...options,
    speechConfidence:
      options?.speechConfidence !== undefined
        ? options.speechConfidence
        : pendingResult.speechConfidence,
  });
}

/**
 * Approves adding an unknown customer from a draft, creates them with ₹0 opening balance,
 * and revalidates the pending draft against the newly created customer.
 * Guards against duplicate customer/transaction creation from repeated button clicks.
 */
export function resolveUnknownCustomerDraft(
  state: LedgerState,
  pendingResult: ParsedTransactionResult,
  options?: ProcessOptions & {
    draftId?: string;
    processedDraftIds?: Set<string>;
  }
): {
  nextState: LedgerState;
  customer: Customer | null;
  customerCreated: boolean;
  result: ParsedTransactionResult;
  savedEntry: LedgerEntry | null;
  duplicateBlocked: boolean;
} {
  if (options?.draftId && options.processedDraftIds?.has(options.draftId)) {
    return {
      nextState: state,
      customer: null,
      customerCreated: false,
      result: pendingResult,
      savedEntry: null,
      duplicateBlocked: true,
    };
  }

  if (
    !pendingResult.canAddNewCustomer ||
    !pendingResult.customerName ||
    pendingResult.intent === "balance_query"
  ) {
    return {
      nextState: state,
      customer: null,
      customerCreated: false,
      result: pendingResult,
      savedEntry: null,
      duplicateBlocked: false,
    };
  }

  const { nextState: stateWithCustomer, customer, created } =
    addCustomerToLedger(state, pendingResult.customerName);

  // If the customer already existed despite pendingResult expecting a new customer,
  // treat as duplicate confirmation click and avoid double-posting.
  if (!created) {
    if (options?.draftId) {
      options.processedDraftIds?.add(options.draftId);
    }
    return {
      nextState: state,
      customer,
      customerCreated: false,
      result: pendingResult,
      savedEntry: null,
      duplicateBlocked: true,
    };
  }

  if (options?.draftId) {
    options.processedDraftIds?.add(options.draftId);
  }

  // Revalidate original draft against the newly created customer (respecting confirmation limit)
  const revalidated = commitDraft(
    stateWithCustomer,
    {
      transcript: pendingResult.transcript,
      intent: pendingResult.intent,
      customerId: customer.id,
      customerName: customer.name,
      buyerNote: pendingResult.buyerNote,
      total: pendingResult.total,
      paid: pendingResult.paid,
      paymentMethod: pendingResult.paymentMethod,
      remaining: pendingResult.remaining,
      inferredUdhaar: pendingResult.inferredUdhaar,
      directionConflict: pendingResult.directionConflict,
      conflictAmount: pendingResult.conflictAmount,
    },
    {
      ...options,
      speechConfidence:
        options?.speechConfidence !== undefined
          ? options.speechConfidence
          : pendingResult.speechConfidence,
    }
  );

  return {
    nextState: revalidated.nextState,
    customer,
    customerCreated: true,
    result: revalidated.result,
    savedEntry: revalidated.savedEntry,
    duplicateBlocked: false,
  };
}

/**
 * Removes an entry by ID; balances are recalculated deterministically from openingBalance.
 */
export function undoEntry(state: LedgerState, entryId: string): LedgerState {
  const filtered = state.entries.filter((entry) => entry.id !== entryId);
  if (filtered.length === state.entries.length) {
    return state;
  }
  return {
    ...state,
    entries: filtered,
  };
}

/**
 * Updates an entry's amounts inline while enforcing accounting consistency.
 */
export function updateEntryAmounts(
  state: LedgerState,
  entryId: string,
  patch: {
    total?: number | null;
    paid?: number;
    remaining?: number;
    paymentMethod?: PaymentMethod;
    buyerNote?: string | null;
  }
): { nextState: LedgerState; error: string | null } {
  const targetIndex = state.entries.findIndex((entry) => entry.id === entryId);
  if (targetIndex === -1) {
    return { nextState: state, error: "Entry not found." };
  }

  const existing = state.entries[targetIndex];
  const nextTotal =
    existing.intent === "credit_sale"
      ? patch.total !== undefined
        ? patch.total
        : existing.total
      : null;
  const nextPaid = patch.paid !== undefined ? patch.paid : existing.paid;
  const nextRemaining =
    existing.intent === "credit_sale"
      ? patch.remaining !== undefined
        ? patch.remaining
        : existing.remaining
      : 0;
  const nextPaymentMethod = patch.paymentMethod ?? existing.paymentMethod;
  const nextBuyerNote =
    patch.buyerNote !== undefined ? patch.buyerNote : existing.buyerNote;

  if (existing.intent === "credit_sale") {
    if (nextTotal === null || !Number.isFinite(nextTotal) || nextTotal <= 0) {
      return {
        nextState: state,
        error: "Purchase total must be a positive number.",
      };
    }
    if (!Number.isFinite(nextPaid) || nextPaid < 0) {
      return {
        nextState: state,
        error: "Paid amount cannot be negative.",
      };
    }
    if (!Number.isFinite(nextRemaining) || nextRemaining < 0) {
      return {
        nextState: state,
        error: "Remaining amount cannot be negative.",
      };
    }
    const sum = Math.round((nextPaid + nextRemaining) * 100) / 100;
    const expectedTotal = Math.round(nextTotal * 100) / 100;
    if (sum !== expectedTotal) {
      return {
        nextState: state,
        error: `Paid (₹${nextPaid}) + Remaining (₹${nextRemaining}) must equal Total (₹${nextTotal}).`,
      };
    }
  } else {
    if (!Number.isFinite(nextPaid) || nextPaid <= 0) {
      return {
        nextState: state,
        error: "Repayment amount must be positive.",
      };
    }
  }

  const updatedEntry: LedgerEntry = {
    ...existing,
    total: nextTotal,
    paid: nextPaid,
    remaining: nextRemaining,
    paymentMethod: nextPaymentMethod,
    buyerNote: nextBuyerNote,
  };

  const nextEntries = [...state.entries];
  nextEntries[targetIndex] = updatedEntry;

  return {
    nextState: {
      ...state,
      entries: nextEntries,
    },
    error: null,
  };
}
