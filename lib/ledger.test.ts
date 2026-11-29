import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIRMATION_LIMIT,
  DIRECTION_CONFLICT_TITLE,
  INFERRED_UDHAAR_MESSAGE,
  LOW_CONFIDENCE_MESSAGE,
  type LedgerEntry,
  type LedgerState,
  LocalStorageAdapter,
  MemoryStorageAdapter,
  SEEDED_CUSTOMERS,
  addCustomerToLedger,
  commitDraft,
  computeCustomerBalance,
  computeTotalOutstanding,
  createInitialLedgerState,
  getCustomerLedgerTimeline,
  getCustomerSummaries,
  getTodayEntries,
  isValidLedgerState,
  normalizeText,
  parseAndValidateTranscript,
  parseHindiNumber,
  processSpeechRecognitionResult,
  processTranscript,
  resolveDirectionConflict,
  resolveUnknownCustomerDraft,
  selectSpeechAlternative,
  undoEntry,
  updateEntryAmounts,
  validateDraft,
} from "./ledger";

describe("Dual-Script Normalization", () => {
  it("normalizes Devanagari digits, names, and ledger keywords", () => {
    const devanagari =
      "शर्मा जी का बेटा तेल ले गया, ३८० हुआ, २०० यूपीआई दिया, १८० बाकी लिखो";
    const hinglish =
      "Sharma ji ka beta tel le gaya, 380 hua, 200 UPI diya, 180 baaki likho";

    expect(normalizeText(devanagari)).toBe(
      "sharma ji ka beta tel le gaya 380 hua 200 upi diya 180 baaki likho"
    );
    expect(normalizeText(hinglish)).toBe(
      "sharma ji ka beta tel le gaya 380 hua 200 upi diya 180 baaki likho"
    );
  });

  it("normalizes cash, beti, and kitna tokens across scripts", () => {
    expect(normalizeText("गुप्ता जी की बेटी ५०० नकद दी")).toBe(
      "gupta ji ki beti 500 cash diya"
    );
    expect(normalizeText("रमेश जी ने कैश दिए")).toBe(
      "ramesh ji ne cash diye"
    );
    expect(normalizeText("शर्मा जी का कितना बाकी है?")).toBe(
      "sharma ji ka kitna baaki hai"
    );
  });
});

describe("Hindi Number Parser (Hinglish + Devanagari)", () => {
  const cases: Array<[string, number]> = [
    ["dedh sau", 150],
    ["डेढ़ सौ", 150],
    ["dhai sau", 250],
    ["ढाई सौ", 250],
    ["paune do sau", 175],
    ["पौने दो सौ", 175],
    ["sawa do sau", 225],
    ["सवा दो सौ", 225],
    ["saadhe teen sau", 350],
    ["साढ़े तीन सौ", 350],
    ["ek sau", 100],
    ["एक सौ", 100],
    ["do sau", 200],
    ["दो सौ", 200],
    ["teen sau", 300],
    ["तीन सौ", 300],
    ["paanch sau", 500],
    ["पांच सौ", 500],
    ["पाँच सौ", 500],
    ["pachas", 50],
    ["पचास", 50],
    ["hazaar", 1000],
    ["हज़ार", 1000],
    ["हजार", 1000],
    ["dedh hazaar", 1500],
    ["डेढ़ हज़ार", 1500],
    ["डेढ़ हजार", 1500],
    ["380", 380],
    ["३८०", 380],
    ["₹1,200", 1200],
  ];

  it.each(cases)("parses %s as %i", (expr, expected) => {
    expect(parseHindiNumber(expr)).toBe(expected);
  });

  it("supports minor spelling and spacing variations", () => {
    expect(parseHindiNumber("pachaas")).toBe(50);
    expect(parseHindiNumber("hazar")).toBe(1000);
    expect(parseHindiNumber("sadhe teen sau")).toBe(350);
    expect(parseHindiNumber("saade teen sau")).toBe(350);
    expect(parseHindiNumber("sava do sau")).toBe(225);
    expect(parseHindiNumber("dedhsau")).toBe(150);
    expect(parseHindiNumber("dhaisau")).toBe(250);
    expect(parseHindiNumber("dedh   hazar")).toBe(1500);
    expect(parseHindiNumber("ek hazaar paanch sau")).toBe(1500);
  });

  it("does not guess unsupported or malformed number expressions", () => {
    expect(parseHindiNumber("")).toBeNull();
    expect(parseHindiNumber("bahut saara")).toBeNull();
    expect(parseHindiNumber("dedh")).toBeNull();
    expect(parseHindiNumber("saadhe")).toBeNull();
    expect(parseHindiNumber("paune")).toBeNull();
    expect(parseHindiNumber("sawa")).toBeNull();
    expect(parseHindiNumber("dhai sau hazaar")).toBeNull();
    expect(parseHindiNumber("saadhe teen")).toBeNull();
    expect(parseHindiNumber("-200")).toBeNull();
  });
});

describe("Seeded Customers & Core 6 Test Sentences", () => {
  it("seeds the exact 5 kirana customers", () => {
    const state = createInitialLedgerState();
    expect(state.customers).toEqual(SEEDED_CUSTOMERS);
    expect(computeTotalOutstanding(state)).toBe(450 + 1200 + 800 + 300 + 150);
  });

  it("Case 1 (Hinglish): Sharma ji proxy buyer partial UPI credit sale is held as ambiguous draft", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Sharma ji ka beta tel le gaya, 380 hua, 200 UPI diya, 180 baaki likho"
    );

    expect(result.intent).toBe("credit_sale");
    expect(result.total).toBe(380);
    expect(result.paid).toBe(200);
    expect(result.paymentMethod).toBe("upi");
    expect(result.remaining).toBe(180);
    expect(result.buyerNote).toBe("beta");
    expect(result.status).toBe("ambiguous");
    expect(result.customerId).toBeNull();
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates.map((c) => c.id)).toEqual([
      "cust-sharma-1",
      "cust-sharma-2",
    ]);
    expect(savedEntry).toBeNull();
    expect(nextState.entries).toHaveLength(0);
  });

  it("Case 1 (Devanagari): handles Web Speech hi-IN Devanagari output identically", () => {
    const state = createInitialLedgerState();
    const { result, savedEntry } = processTranscript(
      state,
      "शर्मा जी का बेटा तेल ले गया, 380 हुआ, 200 यूपीआई दिया, 180 बाकी लिखो"
    );

    expect(result.intent).toBe("credit_sale");
    expect(result.total).toBe(380);
    expect(result.paid).toBe(200);
    expect(result.paymentMethod).toBe("upi");
    expect(result.remaining).toBe(180);
    expect(result.buyerNote).toBe("beta");
    expect(result.status).toBe("ambiguous");
    expect(result.candidates).toHaveLength(2);
    expect(savedEntry).toBeNull();
  });

  it("Case 1 resolution: selecting a Sharma ji candidate commits and updates that customer only", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Sharma ji ka beta tel le gaya, 380 hua, 200 UPI diya, 180 baaki likho",
      { selectedCustomerId: "cust-sharma-1" }
    );

    expect(result.status).toBe("valid");
    expect(savedEntry).not.toBeNull();
    expect(savedEntry?.customerId).toBe("cust-sharma-1");
    expect(savedEntry?.buyerNote).toBe("beta");

    const sharma1 = nextState.customers.find((c) => c.id === "cust-sharma-1")!;
    const sharma2 = nextState.customers.find((c) => c.id === "cust-sharma-2")!;
    expect(computeCustomerBalance(sharma1, nextState.entries)).toBe(450 + 180);
    expect(computeCustomerBalance(sharma2, nextState.entries)).toBe(1200);
  });

  it("Case 2: Gupta ji ko 200 ka udhaar likho", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Gupta ji ko 200 ka udhaar likho"
    );

    expect(result.intent).toBe("credit_sale");
    expect(result.customerId).toBe("cust-gupta-1");
    expect(result.total).toBe(200);
    expect(result.paid).toBe(0);
    expect(result.remaining).toBe(200);
    expect(result.paymentMethod).toBe("unspecified");
    expect(result.status).toBe("valid");
    expect(result.previousBalance).toBe(800);
    expect(result.projectedBalance).toBe(1000);
    expect(savedEntry).not.toBeNull();

    const gupta = nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, nextState.entries)).toBe(1000);
  });

  it("Case 3 (Hinglish & Devanagari): Verma ji ka dedh sau udhaar likho", () => {
    const state1 = createInitialLedgerState();
    const res1 = processTranscript(
      state1,
      "Verma ji ka dedh sau udhaar likho"
    );

    expect(res1.result.intent).toBe("credit_sale");
    expect(res1.result.customerId).toBe("cust-verma-1");
    expect(res1.result.total).toBe(150);
    expect(res1.result.paid).toBe(0);
    expect(res1.result.remaining).toBe(150);
    expect(res1.result.status).toBe("valid");
    expect(res1.result.projectedBalance).toBe(450);
    expect(res1.savedEntry).not.toBeNull();

    const state2 = createInitialLedgerState();
    const res2 = processTranscript(
      state2,
      "वर्मा जी का डेढ़ सौ उधार लिखो"
    );

    expect(res2.result.intent).toBe("credit_sale");
    expect(res2.result.customerId).toBe("cust-verma-1");
    expect(res2.result.total).toBe(150);
    expect(res2.result.remaining).toBe(150);
    expect(res2.result.status).toBe("valid");
    expect(res2.result.projectedBalance).toBe(450);
  });

  it("Case 4: Gupta ji ne 500 diye (repayment)", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Gupta ji ne 500 diye"
    );

    expect(result.intent).toBe("repayment");
    expect(result.customerId).toBe("cust-gupta-1");
    expect(result.paid).toBe(500);
    expect(result.paymentMethod).toBe("unspecified");
    expect(result.status).toBe("valid");
    expect(result.previousBalance).toBe(800);
    expect(result.projectedBalance).toBe(300);
    expect(savedEntry).not.toBeNull();

    const gupta = nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, nextState.entries)).toBe(300);
  });

  it("Case 5 (Hinglish & Devanagari): Sharma ji ka kitna baaki hai creates zero transactions", () => {
    const state = createInitialLedgerState();

    const r1 = processTranscript(state, "Sharma ji ka kitna baaki hai");
    expect(r1.result.intent).toBe("balance_query");
    expect(r1.result.status).toBe("ambiguous");
    expect(r1.result.candidates).toHaveLength(2);
    expect(r1.savedEntry).toBeNull();
    expect(r1.nextState.entries).toHaveLength(0);

    const r2 = processTranscript(state, "शर्मा जी का कितना बाकी है");
    expect(r2.result.intent).toBe("balance_query");
    expect(r2.result.status).toBe("ambiguous");
    expect(r2.result.candidates).toHaveLength(2);
    expect(r2.savedEntry).toBeNull();
    expect(r2.nextState.entries).toHaveLength(0);

    // Even when unambiguous, balance_query never creates a transaction
    const r3 = processTranscript(state, "Gupta ji ka kitna baaki hai");
    expect(r3.result.intent).toBe("balance_query");
    expect(r3.result.status).toBe("valid");
    expect(r3.result.projectedBalance).toBe(800);
    expect(r3.result.shouldAutoSave).toBe(false);
    expect(r3.savedEntry).toBeNull();
    expect(r3.nextState.entries).toHaveLength(0);
  });

  it("Case 6: 380 hua 200 diya 100 baaki is rejected as invalid draft", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "380 hua 200 diya 100 baaki"
    );

    expect(result.status).toBe("invalid");
    expect(result.customerId).toBeNull();
    expect(result.issues.some((i) => i.toLowerCase().includes("customer"))).toBe(
      true
    );
    expect(
      result.issues.some((i) => i.toLowerCase().includes("arithmetic"))
    ).toBe(true);
    expect(savedEntry).toBeNull();
    expect(nextState.entries).toHaveLength(0);
  });
});

describe("Proxy Buyers, Overpayment Guard, Editing, and Undo", () => {
  it("accepts proxy buyer on an unambiguous customer without blocking", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Verma ji ka beta 100 ka udhaar likho"
    );

    expect(result.status).toBe("valid");
    expect(result.customerId).toBe("cust-verma-1");
    expect(result.buyerNote).toBe("beta");
    expect(result.total).toBe(100);
    expect(result.remaining).toBe(100);
    expect(savedEntry?.buyerNote).toBe("beta");

    const verma = nextState.customers.find((c) => c.id === "cust-verma-1")!;
    expect(computeCustomerBalance(verma, nextState.entries)).toBe(400);
  });

  it("normalizes optional 'ji' on Ramesh and handles 'likh do' without treating 'do' as 2", () => {
    const state = createInitialLedgerState();
    const { nextState, result } = processTranscript(
      state,
      "Ramesh ji ko 200 ka udhaar likh do"
    );

    expect(result.status).toBe("valid");
    expect(result.customerId).toBe("cust-ramesh-1");
    expect(result.total).toBe(200);
    expect(result.remaining).toBe(200);

    const ramesh = nextState.customers.find((c) => c.id === "cust-ramesh-1")!;
    expect(computeCustomerBalance(ramesh, nextState.entries)).toBe(350);
  });

  it("holds repayment exceeding current balance as a draft requiring confirmation", () => {
    const state = createInitialLedgerState();
    // Ramesh opening balance is 150
    const first = processTranscript(state, "Ramesh ne 500 diye");
    expect(first.result.intent).toBe("repayment");
    expect(first.result.status).toBe("needs_confirmation");
    expect(first.result.canConfirmOverpayment).toBe(true);
    expect(first.savedEntry).toBeNull();
    expect(first.nextState.entries).toHaveLength(0);

    // Explicit confirmation allows saving
    const confirmed = processTranscript(state, "Ramesh ne 500 diye", {
      confirmOverpayment: true,
    });
    expect(confirmed.result.status).toBe("valid");
    expect(confirmed.savedEntry).not.toBeNull();

    const ramesh = confirmed.nextState.customers.find(
      (c) => c.id === "cust-ramesh-1"
    )!;
    expect(computeCustomerBalance(ramesh, confirmed.nextState.entries)).toBe(
      -350
    );
  });

  it("recalculates balances accurately after editing and undoing transactions", () => {
    let state = createInitialLedgerState();

    // 1. Verma ji +150 (300 -> 450)
    const tx1 = processTranscript(state, "Verma ji ka dedh sau udhaar likho", {
      idFactory: () => "tx-1",
      now: new Date("2026-11-29T10:00:00Z"),
    });
    state = tx1.nextState;

    // 2. Verma ji -100 cash (450 -> 350)
    const tx2 = processTranscript(state, "Verma ji ne 100 cash diye", {
      idFactory: () => "tx-2",
      now: new Date("2026-11-29T11:00:00Z"),
    });
    state = tx2.nextState;

    const verma = state.customers.find((c) => c.id === "cust-verma-1")!;
    expect(computeCustomerBalance(verma, state.entries)).toBe(350);

    // Edit tx-1 from 150 -> total 250, paid 50, remaining 200 (300 + 200 - 100 = 400)
    const invalidEdit = updateEntryAmounts(state, "tx-1", {
      total: 250,
      paid: 50,
      remaining: 100, // 50 + 100 != 250
    });
    expect(invalidEdit.error).not.toBeNull();
    expect(invalidEdit.nextState).toBe(state);

    const validEdit = updateEntryAmounts(state, "tx-1", {
      total: 250,
      paid: 50,
      remaining: 200,
    });
    expect(validEdit.error).toBeNull();
    state = validEdit.nextState;
    expect(computeCustomerBalance(verma, state.entries)).toBe(400);

    const timeline = getCustomerLedgerTimeline(state, "cust-verma-1");
    expect(timeline).toHaveLength(2);
    expect(timeline[0].previousBalance).toBe(300);
    expect(timeline[0].newBalance).toBe(500);
    expect(timeline[1].previousBalance).toBe(500);
    expect(timeline[1].newBalance).toBe(400);

    // Undo tx-2 -> back to 500
    state = undoEntry(state, "tx-2");
    expect(computeCustomerBalance(verma, state.entries)).toBe(500);

    // Undo tx-1 -> back to opening 300
    state = undoEntry(state, "tx-1");
    expect(computeCustomerBalance(verma, state.entries)).toBe(300);
  });

  it("commits manually corrected draft via commitDraft", () => {
    const state = createInitialLedgerState();
    const bad = parseAndValidateTranscript("380 hua 200 diya 100 baaki", state);
    expect(bad.status).toBe("invalid");

    const committed = commitDraft(state, {
      transcript: bad.transcript,
      intent: "credit_sale",
      customerId: "cust-gupta-1",
      total: 380,
      paid: 200,
      paymentMethod: "upi",
      remaining: 180,
    });

    expect(committed.result.status).toBe("valid");
    expect(committed.savedEntry).not.toBeNull();
    expect(
      getCustomerSummaries(committed.nextState).find(
        (c) => c.id === "cust-gupta-1"
      )?.currentBalance
    ).toBe(980);
  });

  it("rejects unknown customers, unclear intent, and incomplete number phrases without guessing", () => {
    const state = createInitialLedgerState();

    const unknownCust = processTranscript(
      state,
      "Tiwari ji ko 200 ka udhaar likho"
    );
    expect(unknownCust.result.status).toBe("invalid");
    expect(unknownCust.result.customerName).toBe("Tiwari ji");
    expect(unknownCust.savedEntry).toBeNull();

    const unclearIntent = processTranscript(state, "Gupta ji 200");
    expect(unclearIntent.result.intent).toBe("unknown");
    expect(unclearIntent.result.status).toBe("invalid");
    expect(unclearIntent.savedEntry).toBeNull();

    const badNumber = processTranscript(
      state,
      "Gupta ji ko saadhe udhaar likho"
    );
    expect(badNumber.result.status).toBe("invalid");
    expect(badNumber.savedEntry).toBeNull();
  });

  it("handles Devanagari repayment with UPI payment method", () => {
    const state = createInitialLedgerState();
    const res = processTranscript(state, "गुप्ता जी ने ५०० रुपये यूपीआई दिए");
    expect(res.result.intent).toBe("repayment");
    expect(res.result.customerId).toBe("cust-gupta-1");
    expect(res.result.paid).toBe(500);
    expect(res.result.paymentMethod).toBe("upi");
    expect(res.result.status).toBe("valid");
    expect(res.result.projectedBalance).toBe(300);
  });
});

describe("Storage Adapters & SSR Safety", () => {
  it("MemoryStorageAdapter loads seeded state and persists updates", () => {
    const storage = new MemoryStorageAdapter();
    const initial = storage.load();
    expect(initial.customers).toHaveLength(5);

    const { nextState } = processTranscript(
      initial,
      "Gupta ji ko 200 ka udhaar likho"
    );
    storage.save(nextState);
    expect(storage.load().entries).toHaveLength(1);

    storage.clear();
    expect(storage.load().entries).toHaveLength(0);
  });

  it("LocalStorageAdapter is SSR-safe when window is undefined", () => {
    const adapter = new LocalStorageAdapter();
    expect(() => adapter.load()).not.toThrow();
    expect(adapter.load().customers).toHaveLength(5);
    expect(() => adapter.save(createInitialLedgerState())).not.toThrow();
    expect(() => adapter.clear()).not.toThrow();
  });

  it("LocalStorageAdapter seeds once and preserves entries across reloads", () => {
    const store = new Map<string, string>();
    const mockWindow = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, val);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    };
    const originalWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    try {
      const adapter = new LocalStorageAdapter("test-key");
      const seeded = adapter.load();
      expect(seeded.customers).toHaveLength(5);
      expect(seeded.entries).toHaveLength(0);

      const { nextState } = processTranscript(
        seeded,
        "Gupta ji ko 200 ka udhaar likho"
      );
      adapter.save(nextState);

      const reloaded = adapter.load();
      expect(reloaded.entries).toHaveLength(1);
      expect(
        computeCustomerBalance(
          reloaded.customers.find((c) => c.id === "cust-gupta-1")!,
          reloaded.entries
        )
      ).toBe(1000);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", {
          value: originalWindow,
          configurable: true,
          writable: true,
        });
      }
    }
  });
});

describe("Confirmation Limit Guardrails (DEFAULT_CONFIRMATION_LIMIT)", () => {
  it("exports DEFAULT_CONFIRMATION_LIMIT as 1000", () => {
    expect(DEFAULT_CONFIRMATION_LIMIT).toBe(1000);
  });

  it("auto-saves a ₹999 credit sale when otherwise unambiguous", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Gupta ji ko 999 ka udhaar likho"
    );

    expect(result.status).toBe("valid");
    expect(result.requiresLimitConfirmation).toBe(false);
    expect(savedEntry).not.toBeNull();
    expect(nextState.entries).toHaveLength(1);
    const gupta = nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, nextState.entries)).toBe(800 + 999);
  });

  it("auto-saves a ₹1,000 credit sale (exact threshold)", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Gupta ji ko 1000 ka udhaar likho"
    );

    expect(result.status).toBe("valid");
    expect(result.requiresLimitConfirmation).toBe(false);
    expect(savedEntry).not.toBeNull();
    expect(nextState.entries).toHaveLength(1);
    const gupta = nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, nextState.entries)).toBe(1800);
  });

  it("holds a ₹1,001 credit sale as a draft and does not change the ledger", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Gupta ji ko 1001 ka udhaar likho"
    );

    expect(result.intent).toBe("credit_sale");
    expect(result.total).toBe(1001);
    expect(result.status).toBe("needs_confirmation");
    expect(result.requiresLimitConfirmation).toBe(true);
    expect(
      result.issues.some((i) => i.includes("exceeds ₹1,000"))
    ).toBe(true);
    expect(savedEntry).toBeNull();
    expect(nextState.entries).toHaveLength(0);
    expect(computeTotalOutstanding(nextState)).toBe(
      computeTotalOutstanding(state)
    );
  });

  it("holds a ₹1,500 repayment as a draft and does not change the balance", () => {
    // Increase Gupta ji balance first so 1500 is within balance (800 + 900 = 1700)
    const seeded = processTranscript(
      createInitialLedgerState(),
      "Gupta ji ko 900 ka udhaar likho"
    ).nextState;

    const { nextState, result, savedEntry } = processTranscript(
      seeded,
      "Gupta ji ne 1500 diye"
    );

    expect(result.intent).toBe("repayment");
    expect(result.paid).toBe(1500);
    expect(result.status).toBe("needs_confirmation");
    expect(result.requiresLimitConfirmation).toBe(true);
    expect(result.canConfirmOverpayment).toBe(false);
    expect(savedEntry).toBeNull();
    expect(nextState.entries).toHaveLength(1);
    const gupta = nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, nextState.entries)).toBe(1700);
  });

  it("saves an above-limit transaction once on explicit confirmation and revalidates arithmetic", () => {
    const state = createInitialLedgerState();
    const draftRes = processTranscript(
      state,
      "Gupta ji ko 1500 ka udhaar likho"
    );
    expect(draftRes.savedEntry).toBeNull();
    expect(draftRes.result.requiresLimitConfirmation).toBe(true);

    // Invalid arithmetic must still fail even if confirmOverLimit is true
    const badConfirm = commitDraft(
      state,
      {
        transcript: draftRes.result.transcript,
        intent: "credit_sale",
        customerId: "cust-gupta-1",
        total: 1500,
        paid: 200,
        paymentMethod: "cash",
        remaining: 1000, // 200 + 1000 != 1500
      },
      { confirmOverLimit: true }
    );
    expect(badConfirm.savedEntry).toBeNull();
    expect(badConfirm.result.status).toBe("invalid");

    // Valid confirmation commits once
    const confirmed = commitDraft(
      state,
      {
        transcript: draftRes.result.transcript,
        intent: "credit_sale",
        customerId: "cust-gupta-1",
        total: draftRes.result.total,
        paid: draftRes.result.paid,
        paymentMethod: draftRes.result.paymentMethod,
        remaining: draftRes.result.remaining,
      },
      { confirmOverLimit: true }
    );
    expect(confirmed.result.status).toBe("valid");
    expect(confirmed.savedEntry).not.toBeNull();
    expect(confirmed.savedEntry?.limitConfirmed).toBe(true);
    expect(confirmed.nextState.entries).toHaveLength(1);
    const gupta = confirmed.nextState.customers.find(
      (c) => c.id === "cust-gupta-1"
    )!;
    expect(computeCustomerBalance(gupta, confirmed.nextState.entries)).toBe(
      2300
    );
  });

  it("leaves all balances unchanged when an above-limit transaction is cancelled", () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(
      state,
      "Verma ji ka dedh hazaar udhaar likho"
    );

    expect(pending.result.total).toBe(1500);
    expect(pending.result.status).toBe("needs_confirmation");
    expect(pending.savedEntry).toBeNull();
    // Cancelling discards the draft without calling commitDraft -> state remains identical
    expect(pending.nextState).toBe(state);
    expect(computeTotalOutstanding(pending.nextState)).toBe(
      450 + 1200 + 800 + 300 + 150
    );
  });

  it("reevaluates the confirmation limit when an above-limit draft is edited down to ₹900", () => {
    const state = createInitialLedgerState();
    const aboveLimit = parseAndValidateTranscript(
      "Gupta ji ko 1500 ka udhaar likho",
      state
    );
    expect(aboveLimit.status).toBe("needs_confirmation");
    expect(aboveLimit.requiresLimitConfirmation).toBe(true);

    const edited = validateDraft(
      {
        transcript: aboveLimit.transcript,
        intent: "credit_sale",
        customerId: aboveLimit.customerId,
        total: 900,
        paid: 0,
        paymentMethod: "unspecified",
        remaining: 900,
      },
      state
    );

    expect(edited.requiresLimitConfirmation).toBe(false);
    expect(edited.status).toBe("valid");
    expect(edited.shouldAutoSave).toBe(true);

    const committed = commitDraft(state, {
      transcript: aboveLimit.transcript,
      intent: "credit_sale",
      customerId: aboveLimit.customerId,
      total: 900,
      paid: 0,
      paymentMethod: "unspecified",
      remaining: 900,
    });
    expect(committed.savedEntry).not.toBeNull();
    expect(committed.nextState.entries).toHaveLength(1);
  });
});

describe("Unknown Customer Confirmation Flow", () => {
  it('produces an unsaved draft with exact prompt "New customer, add [name]?" for an unknown customer', () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Tiwari ji ko 200 ka udhaar likho"
    );

    expect(savedEntry).toBeNull();
    expect(nextState.customers).toHaveLength(5);
    expect(nextState.entries).toHaveLength(0);
    expect(result.customerId).toBeNull();
    expect(result.customerName).toBe("Tiwari ji");
    expect(result.canAddNewCustomer).toBe(true);
    expect(result.newCustomerPrompt).toBe("New customer, add Tiwari ji?");
  });

  it("creates no customer and no transaction when No is selected (draft discarded)", () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(state, "Suresh 200 udhaar likho");

    expect(pending.result.canAddNewCustomer).toBe(true);
    expect(pending.result.newCustomerPrompt).toBe("New customer, add Suresh?");
    expect(pending.nextState.customers).toHaveLength(5);
    expect(pending.nextState.entries).toHaveLength(0);
    expect(computeTotalOutstanding(pending.nextState)).toBe(2900);
  });

  it("creates exactly one customer with ₹0 opening balance and no transaction on addCustomerToLedger", () => {
    const state = createInitialLedgerState();
    const { nextState, customer, created } = addCustomerToLedger(
      state,
      "Tiwari ji"
    );

    expect(created).toBe(true);
    expect(customer.name).toBe("Tiwari ji");
    expect(customer.openingBalance).toBe(0);
    expect(customer.id).toBe("cust-tiwari-1");
    expect(nextState.customers).toHaveLength(6);
    expect(nextState.entries).toHaveLength(0);
    expect(computeCustomerBalance(customer, nextState.entries)).toBe(0);
  });

  it("saves a valid pending ₹200 credit transaction only after confirming customer creation", () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(
      state,
      "Tiwari ji ko 200 ka udhaar likho"
    );
    expect(pending.savedEntry).toBeNull();
    expect(state.customers).toHaveLength(5);

    const resolved = resolveUnknownCustomerDraft(state, pending.result);
    expect(resolved.customerCreated).toBe(true);
    expect(resolved.customer?.openingBalance).toBe(0);
    expect(resolved.nextState.customers).toHaveLength(6);
    expect(resolved.savedEntry).not.toBeNull();
    expect(resolved.savedEntry?.customerId).toBe(resolved.customer?.id);
    expect(resolved.savedEntry?.remaining).toBe(200);
    expect(
      computeCustomerBalance(resolved.customer!, resolved.nextState.entries)
    ).toBe(200);
  });

  it("requires both customer creation approval and transaction confirmation for an above-limit new customer entry", () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(
      state,
      "Tiwari ji ko 1500 ka udhaar likho"
    );
    expect(pending.result.canAddNewCustomer).toBe(true);
    expect(pending.result.newCustomerPrompt).toBe(
      "New customer, add Tiwari ji?"
    );
    expect(pending.savedEntry).toBeNull();

    // Step 1: User clicks "Yes, Add Customer" -> creates ₹0 customer, holds ₹1,500 entry pending
    const afterYes = resolveUnknownCustomerDraft(state, pending.result);
    expect(afterYes.customerCreated).toBe(true);
    expect(afterYes.nextState.customers).toHaveLength(6);
    expect(afterYes.savedEntry).toBeNull();
    expect(afterYes.nextState.entries).toHaveLength(0);
    expect(afterYes.result.status).toBe("needs_confirmation");
    expect(afterYes.result.requiresLimitConfirmation).toBe(true);
    expect(afterYes.result.customerId).toBe("cust-tiwari-1");

    // Step 2: User clicks "Confirm and Save" -> revalidates and commits transaction
    const afterConfirm = commitDraft(
      afterYes.nextState,
      {
        transcript: afterYes.result.transcript,
        intent: afterYes.result.intent,
        customerId: afterYes.result.customerId,
        customerName: afterYes.result.customerName,
        buyerNote: afterYes.result.buyerNote,
        total: afterYes.result.total,
        paid: afterYes.result.paid,
        paymentMethod: afterYes.result.paymentMethod,
        remaining: afterYes.result.remaining,
      },
      { confirmOverLimit: true }
    );
    expect(afterConfirm.savedEntry).not.toBeNull();
    expect(afterConfirm.nextState.entries).toHaveLength(1);
    expect(
      computeCustomerBalance(afterYes.customer!, afterConfirm.nextState.entries)
    ).toBe(1500);
  });

  it("prevents duplicate customers or transactions on repeated Yes clicks", () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(
      state,
      "Tiwari ji ko 200 ka udhaar likho"
    );
    const processedDraftIds = new Set<string>();

    const first = resolveUnknownCustomerDraft(state, pending.result, {
      draftId: "draft-1",
      processedDraftIds,
    });
    expect(first.customerCreated).toBe(true);
    expect(first.savedEntry).not.toBeNull();
    expect(first.duplicateBlocked).toBe(false);

    // Simulate double-click on Yes button (both with same draftId and without draftId against updated state)
    const secondWithSameId = resolveUnknownCustomerDraft(
      first.nextState,
      pending.result,
      {
        draftId: "draft-1",
        processedDraftIds,
      }
    );
    expect(secondWithSameId.duplicateBlocked).toBe(true);
    expect(secondWithSameId.customerCreated).toBe(false);
    expect(secondWithSameId.savedEntry).toBeNull();
    expect(secondWithSameId.nextState.customers).toHaveLength(6);
    expect(secondWithSameId.nextState.entries).toHaveLength(1);

    const secondWithoutDraftId = resolveUnknownCustomerDraft(
      first.nextState,
      pending.result
    );
    expect(secondWithoutDraftId.duplicateBlocked).toBe(true);
    expect(secondWithoutDraftId.customerCreated).toBe(false);
    expect(secondWithoutDraftId.savedEntry).toBeNull();
    expect(secondWithoutDraftId.nextState.customers).toHaveLength(6);
    expect(secondWithoutDraftId.nextState.entries).toHaveLength(1);
  });

  it("never creates customers automatically on unknown balance queries", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Tiwari ji ka kitna baaki hai"
    );

    expect(result.intent).toBe("balance_query");
    expect(result.canAddNewCustomer).toBe(false);
    expect(result.status).toBe("invalid");
    expect(savedEntry).toBeNull();
    expect(nextState.customers).toHaveLength(5);
    expect(nextState.entries).toHaveLength(0);
  });

  it("retains the ambiguity-selection flow when duplicate existing customers match", () => {
    const state = createInitialLedgerState();
    const { nextState, result, savedEntry } = processTranscript(
      state,
      "Sharma ji ko 200 ka udhaar likho"
    );

    expect(result.status).toBe("ambiguous");
    expect(result.candidates).toHaveLength(2);
    expect(result.canAddNewCustomer).toBe(false);
    expect(result.newCustomerPrompt).toBeNull();
    expect(savedEntry).toBeNull();
    expect(nextState.customers).toHaveLength(5);
  });
});

describe("Speech Currency, Payment Method & Devanagari Normalization Aliases", () => {
  const currencyInputs = [
    "₹200",
    "Rs 200",
    "Rs. 200",
    "RS.200",
    "200 rupees",
    "200 RUPEES",
    "200 रुपये",
    "200 रुपए",
    "200 रुपया",
    "200rupaye",
    "200रुपये",
  ];

  it.each(currencyInputs)(
    "normalizes currency expression %s to 200 without breaking parsing",
    (expr) => {
      expect(normalizeText(expr)).toBe("200");
      expect(parseHindiNumber(expr)).toBe(200);
    }
  );

  it("removes commas inside formatted numbers and preserves unrelated words", () => {
    expect(normalizeText("₹1,500")).toBe("1500");
    expect(parseHindiNumber("1,500")).toBe(1500);
    expect(
      normalizeText("Gupta ji ko 200rupaye ka tel udhaar likho")
    ).toBe("gupta ji ko 200 ka tel udhaar likho");
  });

  const upiAliases = [
    "यूपीआई",
    "यूपी आई",
    "upi",
    "phonepe",
    "PhonePe",
    "paytm",
    "Paytm",
    "gpay",
    "GPay",
    "google pay",
    "पेटीएम",
    "फोनपे",
    "गूगल पे",
  ];

  it.each(upiAliases)("normalizes UPI alias %s to upi", (alias) => {
    expect(normalizeText(alias)).toBe("upi");
    const res = processTranscript(
      createInitialLedgerState(),
      `Gupta ji ne 500 ${alias} diye`
    );
    expect(res.result.intent).toBe("repayment");
    expect(res.result.paymentMethod).toBe("upi");
    expect(res.result.paid).toBe(500);
  });

  const cashAliases = ["naqad", "Naqad", "cash", "CASH", "नकद", "कैश"];

  it.each(cashAliases)("normalizes Cash alias %s to cash", (alias) => {
    expect(normalizeText(alias)).toBe("cash");
    const res = processTranscript(
      createInitialLedgerState(),
      `Gupta ji ne 500 ${alias} diye`
    );
    expect(res.result.intent).toBe("repayment");
    expect(res.result.paymentMethod).toBe("cash");
    expect(res.result.paid).toBe(500);
  });

  it('normalizes Devanagari "दिये" and attached currency words inside full transactions', () => {
    const state = createInitialLedgerState();

    const diyeRes = processTranscript(state, "गुप्ता जी ने ५०० दिये");
    expect(diyeRes.result.intent).toBe("repayment");
    expect(diyeRes.result.paid).toBe(500);
    expect(diyeRes.result.status).toBe("valid");

    const attachedRes = processTranscript(
      state,
      "Gupta ji ko 200rupaye udhaar likho"
    );
    expect(attachedRes.result.intent).toBe("credit_sale");
    expect(attachedRes.result.total).toBe(200);
    expect(attachedRes.result.remaining).toBe(200);
    expect(attachedRes.result.status).toBe("valid");
    expect(attachedRes.savedEntry?.transcript).toBe(
      "Gupta ji ko 200rupaye udhaar likho"
    );

    const hindiAttached = processTranscript(
      state,
      "गुप्ता जी को 200रुपये उधार लिखो"
    );
    expect(hindiAttached.result.total).toBe(200);
    expect(hindiAttached.result.status).toBe("valid");
  });
});

describe("Speech Recognition 3-Alternative Ranking & Confidence Protection", () => {
  it("selects the first alternative when the first alternative validates", () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0.92 },
      { transcript: "Verma ji ko 300 ka udhaar likho", confidence: 0.85 },
      { transcript: "Ramesh ko 100 ka udhaar likho", confidence: 0.8 },
    ]);

    expect(res.selectedIndex).toBe(0);
    expect(res.selectedTranscript).toBe("Gupta ji ko 200 ka udhaar likho");
    expect(res.savedEntry?.customerId).toBe("cust-gupta-1");
    expect(res.savedEntry?.remaining).toBe(200);
    expect(res.nextState.entries).toHaveLength(1);
  });

  it("selects the second alternative when the first is invalid and the second is valid", () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji kuch udhaar likho", confidence: 0.9 },
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0.88 },
      { transcript: "Gupta ji ko 300 ka udhaar likho", confidence: 0.7 },
    ]);

    expect(res.selectedIndex).toBe(1);
    expect(res.selectedTranscript).toBe("Gupta ji ko 200 ka udhaar likho");
    expect(res.savedEntry?.customerId).toBe("cust-gupta-1");
    expect(res.savedEntry?.remaining).toBe(200);
    expect(res.nextState.entries).toHaveLength(1);
  });

  it("retains the top alternative as an unsaved draft when no alternatives validate", () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "380 hua 200 diya 100 baaki", confidence: 0.91 },
      { transcript: "kuch samajh nahi aaya", confidence: 0.82 },
      { transcript: "random words", confidence: 0.65 },
    ]);

    expect(res.selectedIndex).toBe(0);
    expect(res.selectedTranscript).toBe("380 hua 200 diya 100 baaki");
    expect(res.result.status).toBe("invalid");
    expect(res.savedEntry).toBeNull();
    expect(res.nextState.entries).toHaveLength(0);
  });

  it("does not skip a clean ambiguous-customer, new-customer, or >₹1,000 choice #1", () => {
    const state = createInitialLedgerState();

    // 1. Clean ambiguous Sharma ji on alt #1
    const ambig = selectSpeechAlternative(state, [
      { transcript: "Sharma ji ko 200 ka udhaar likho", confidence: 0.9 },
      { transcript: "Verma ji ko 200 ka udhaar likho", confidence: 0.85 },
    ]);
    expect(ambig.selectedIndex).toBe(0);
    expect(ambig.result.status).toBe("ambiguous");

    // 2. Clean new-customer prompt on alt #1
    const newCust = selectSpeechAlternative(state, [
      { transcript: "Tiwari ji ko 200 ka udhaar likho", confidence: 0.9 },
      { transcript: "Verma ji ko 200 ka udhaar likho", confidence: 0.85 },
    ]);
    expect(newCust.selectedIndex).toBe(0);
    expect(newCust.result.canAddNewCustomer).toBe(true);
    expect(newCust.result.newCustomerPrompt).toBe("New customer, add Tiwari ji?");

    // 3. Clean >₹1,000 confirmation hold on alt #1
    const highVal = selectSpeechAlternative(state, [
      { transcript: "Gupta ji ko 1500 ka udhaar likho", confidence: 0.9 },
      { transcript: "Gupta ji ko 500 ka udhaar likho", confidence: 0.85 },
    ]);
    expect(highVal.selectedIndex).toBe(0);
    expect(highVal.result.status).toBe("needs_confirmation");
    expect(highVal.result.requiresLimitConfirmation).toBe(true);
  });

  it('holds confidence 0.59 as an unsaved draft with exact message "Not sure I heard that right. Please check."', () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0.59 },
    ]);

    expect(res.result.lowConfidence).toBe(true);
    expect(res.result.status).toBe("needs_confirmation");
    expect(res.result.shouldAutoSave).toBe(false);
    expect(res.result.issues).toContain(LOW_CONFIDENCE_MESSAGE);
    expect(LOW_CONFIDENCE_MESSAGE).toBe(
      "Not sure I heard that right. Please check."
    );
    expect(res.savedEntry).toBeNull();
    expect(res.nextState.entries).toHaveLength(0);
    expect(computeTotalOutstanding(res.nextState)).toBe(
      computeTotalOutstanding(state)
    );
  });

  it("does not trigger the confidence safeguard when confidence is exactly 0.60", () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0.6 },
    ]);

    expect(res.result.lowConfidence).toBe(false);
    expect(res.result.status).toBe("valid");
    expect(res.result.issues).not.toContain(LOW_CONFIDENCE_MESSAGE);
    expect(res.savedEntry).not.toBeNull();
    expect(res.nextState.entries).toHaveLength(1);
  });

  it("treats confidence = 0 and missing/undefined confidence as unavailable (ignores threshold)", () => {
    const state = createInitialLedgerState();

    const zeroConf = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0 },
    ]);
    expect(zeroConf.result.lowConfidence).toBe(false);
    expect(zeroConf.result.status).toBe("valid");
    expect(zeroConf.savedEntry).not.toBeNull();

    const missingConf = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho" },
    ]);
    expect(missingConf.result.lowConfidence).toBe(false);
    expect(missingConf.result.status).toBe("valid");
    expect(missingConf.savedEntry).not.toBeNull();
  });

  it("preserves low-confidence valid alternative as draft without modifying the ledger or overriding safety checks", () => {
    const state = createInitialLedgerState();

    // Valid parse with low confidence -> held, zero balance change
    const lowConfValid = processSpeechRecognitionResult(state, [
      { transcript: "Verma ji ka dedh sau udhaar likho", confidence: 0.42 },
    ]);
    expect(lowConfValid.savedEntry).toBeNull();
    expect(lowConfValid.nextState).toBe(state);
    expect(lowConfValid.result.issues).toContain(LOW_CONFIDENCE_MESSAGE);

    // Ambiguous Sharma ji with low confidence -> stays ambiguous, not overridden
    const lowConfAmbig = processSpeechRecognitionResult(state, [
      { transcript: "Sharma ji ko 200 ka udhaar likho", confidence: 0.42 },
    ]);
    expect(lowConfAmbig.savedEntry).toBeNull();
    expect(lowConfAmbig.result.status).toBe("ambiguous");
    expect(lowConfAmbig.result.candidates).toHaveLength(2);
    expect(lowConfAmbig.result.issues).toContain(LOW_CONFIDENCE_MESSAGE);
  });

  it("never creates duplicate transactions when multiple alternatives are valid", () => {
    const state = createInitialLedgerState();
    const res = processSpeechRecognitionResult(state, [
      { transcript: "Gupta ji ko 200 ka udhaar likho", confidence: 0.95 },
      { transcript: "Gupta ji ko 200 ka udhaar", confidence: 0.9 },
      { transcript: "Gupta ji 200 udhaar likho", confidence: 0.85 },
    ]);

    expect(res.savedEntry).not.toBeNull();
    expect(res.nextState.entries).toHaveLength(1);
    const gupta = res.nextState.customers.find((c) => c.id === "cust-gupta-1")!;
    expect(computeCustomerBalance(gupta, res.nextState.entries)).toBe(1000);
  });
});

describe("Today's Entries Dashboard & Clean Seeded Reset", () => {
  it("returns saved transactions from the current local calendar day newest first and excludes undone or older entries", () => {
    const todayMorning = new Date(2026, 10, 29, 9, 15, 0);
    const todayAfternoon = new Date(2026, 10, 29, 15, 10, 0);
    const yesterday = new Date(2026, 10, 28, 20, 0, 0);
    const now = new Date(2026, 10, 29, 16, 0, 0);

    let state = createInitialLedgerState();
    state = processTranscript(state, "Gupta ji ko 200 ka udhaar likho", {
      idFactory: () => "old-tx",
      now: yesterday,
    }).nextState;
    state = processTranscript(state, "Verma ji ka dedh sau udhaar likho", {
      idFactory: () => "tx-morning",
      now: todayMorning,
    }).nextState;
    state = processTranscript(state, "Gupta ji ne 500 diye", {
      idFactory: () => "tx-afternoon",
      now: todayAfternoon,
    }).nextState;

    const todayList = getTodayEntries(state, now);
    expect(todayList.map((e) => e.id)).toEqual(["tx-afternoon", "tx-morning"]);

    const afterUndo = undoEntry(state, "tx-afternoon");
    expect(getTodayEntries(afterUndo, now).map((e) => e.id)).toEqual([
      "tx-morning",
    ]);
  });

  it("restores exact original 5 seeded customers and ₹2,900 total on createInitialLedgerState", () => {
    const fresh = createInitialLedgerState();
    expect(fresh.customers).toHaveLength(5);
    expect(fresh.customers).toEqual(SEEDED_CUSTOMERS);
    expect(fresh.entries).toHaveLength(0);
    expect(computeTotalOutstanding(fresh)).toBe(2900);
  });
});

function makeValidCreditEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: "entry-valid-1",
    customerId: "cust-gupta-1",
    customerName: "Gupta ji",
    intent: "credit_sale",
    buyerNote: null,
    total: 380,
    paid: 200,
    paymentMethod: "upi",
    remaining: 180,
    transcript: "Gupta ji 380 hua 200 upi diya 180 baaki",
    createdAt: "2026-11-29T10:15:00.000Z",
    ...overrides,
  };
}

function makeValidRepaymentEntry(
  overrides: Partial<LedgerEntry> = {}
): LedgerEntry {
  return {
    id: "entry-repay-1",
    customerId: "cust-gupta-1",
    customerName: "Gupta ji",
    intent: "repayment",
    buyerNote: null,
    total: null,
    paid: 500,
    paymentMethod: "cash",
    remaining: 0,
    transcript: "Gupta ji ne 500 cash diye",
    createdAt: "2026-11-29T11:00:00.000Z",
    ...overrides,
  };
}

function withMockWindowStorage(
  mockStorage: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  },
  fn: () => void
): void {
  const originalWindow = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  try {
    fn();
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  }
}

describe("Persisted Ledger State Validation & Corrupt Storage Recovery", () => {
  it("accepts valid initial state and valid credit_sale and repayment entries", () => {
    const initial = createInitialLedgerState();
    expect(isValidLedgerState(initial)).toBe(true);

    const populated: LedgerState = {
      version: 1,
      customers: [...initial.customers],
      entries: [
        makeValidCreditEntry({
          buyerNote: "beta",
          total: 30.3,
          paid: 10.1,
          remaining: 20.2,
          limitConfirmed: false,
        }),
        makeValidRepaymentEntry({
          paymentMethod: "unspecified",
          overpaymentConfirmed: true,
        }),
      ],
    };
    expect(isValidLedgerState(populated)).toBe(true);
  });

  it("rejects invalid top-level shape, version, or empty customers array", () => {
    const base = createInitialLedgerState();
    expect(isValidLedgerState(null)).toBe(false);
    expect(isValidLedgerState("invalid")).toBe(false);
    expect(isValidLedgerState([])).toBe(false);
    expect(isValidLedgerState({ ...base, version: 0 })).toBe(false);
    expect(isValidLedgerState({ ...base, version: -1 })).toBe(false);
    expect(isValidLedgerState({ ...base, version: Number.NaN })).toBe(false);
    expect(isValidLedgerState({ ...base, version: Infinity })).toBe(false);
    expect(isValidLedgerState({ ...base, version: "1" })).toBe(false);
    expect(isValidLedgerState({ ...base, customers: [] })).toBe(false);
    expect(isValidLedgerState({ ...base, entries: null })).toBe(false);
  });

  it("rejects malformed customer records and duplicate customer IDs", () => {
    const base = createInitialLedgerState();
    const validCustomer = base.customers[0];

    expect(
      isValidLedgerState({ ...base, customers: [null] })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, id: "" }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, id: "   " }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, name: "" }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, note: null }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, lastEntry: 123 }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, openingBalance: Number.NaN }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, openingBalance: Infinity }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [{ ...validCustomer, openingBalance: -Infinity }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        customers: [validCustomer, { ...validCustomer, name: "Duplicate" }],
      })
    ).toBe(false);
  });

  it("rejects malformed ledger entries, duplicate entry IDs, and missing customer references", () => {
    const base = createInitialLedgerState();
    const validEntry = makeValidCreditEntry();

    expect(isValidLedgerState({ ...base, entries: [null] })).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ id: "   " })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [validEntry, { ...validEntry }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ customerId: "cust-does-not-exist" })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ customerName: "" })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [{ ...validEntry, intent: "balance_query" }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [{ ...validEntry, paymentMethod: "card" }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [{ ...validEntry, buyerNote: 123 }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [{ ...validEntry, buyerNote: undefined }],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [{ ...validEntry, transcript: null }],
      })
    ).toBe(false);
  });

  it("rejects invalid numeric balances (NaN, Infinity, negative numbers, and arithmetic mismatches)", () => {
    const base = createInitialLedgerState();

    // Credit sale numeric invariants
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ total: Number.NaN })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ paid: Infinity })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ remaining: -Infinity })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ total: null })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ total: 100, paid: -10, remaining: 110 })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidCreditEntry({ total: 380, paid: 200, remaining: 100 })],
      })
    ).toBe(false);

    // Repayment numeric invariants: total === null && paid > 0 && remaining === 0
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ total: 500 })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ paid: 0 })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ paid: -200 })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ paid: Number.NaN })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ paid: Infinity })],
      })
    ).toBe(false);
    expect(
      isValidLedgerState({
        ...base,
        entries: [makeValidRepaymentEntry({ remaining: 50 })],
      })
    ).toBe(false);
  });

  it("rejects invalid or numeric-only entry createdAt date strings", () => {
    const base = createInitialLedgerState();
    const invalidDates: unknown[] = [
      "",
      "   ",
      "not-a-date",
      "2026-13-45",
      "2026",
      "123456",
      "0",
      "-1",
      "1700000000000",
      "12.34",
      1700000000000,
      null,
    ];

    for (const badDate of invalidDates) {
      expect(
        isValidLedgerState({
          ...base,
          entries: [{ ...makeValidCreditEntry(), createdAt: badDate }],
        })
      ).toBe(false);
    }
  });

  it("LocalStorageAdapter recovers from corrupted JSON while preserving raw backup", () => {
    const store = new Map<string, string>();
    const rawCorrupt = "{corrupt-json-payload";
    store.set("test-corrupt-json", rawCorrupt);

    withMockWindowStorage(
      {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => {
          store.set(key, value);
        },
        removeItem: (key) => {
          store.delete(key);
        },
      },
      () => {
        const adapter = new LocalStorageAdapter("test-corrupt-json");
        const loaded = adapter.load();

        expect(loaded.customers).toEqual(SEEDED_CUSTOMERS);
        expect(loaded.entries).toEqual([]);
        expect(store.get("test-corrupt-json-corrupt-backup")).toBe(rawCorrupt);

        const persisted = JSON.parse(store.get("test-corrupt-json") ?? "{}");
        expect(isValidLedgerState(persisted)).toBe(true);
      }
    );
  });

  it("LocalStorageAdapter recovers from structurally invalid stored state and keeps timestamped backups without overwriting existing backup", () => {
    const store = new Map<string, string>();
    const firstInvalid = JSON.stringify({
      version: 1,
      customers: [],
      entries: [],
    });
    const secondInvalid = JSON.stringify({
      ...createInitialLedgerState(),
      entries: [
        makeValidCreditEntry({
          customerId: "missing-customer",
          total: 380,
          paid: 200,
          remaining: 100,
        }),
      ],
    });

    store.set("test-invalid-state", firstInvalid);

    withMockWindowStorage(
      {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => {
          store.set(key, value);
        },
        removeItem: (key) => {
          store.delete(key);
        },
      },
      () => {
        const adapter = new LocalStorageAdapter("test-invalid-state");

        const firstRecovered = adapter.load();
        expect(firstRecovered.customers).toHaveLength(5);
        expect(firstRecovered.entries).toHaveLength(0);
        expect(store.get("test-invalid-state-corrupt-backup")).toBe(
          firstInvalid
        );

        // Simulate a second corrupt payload while first backup already exists
        store.set("test-invalid-state", secondInvalid);
        const secondRecovered = adapter.load();
        expect(secondRecovered.customers).toHaveLength(5);
        expect(secondRecovered.entries).toHaveLength(0);

        expect(store.get("test-invalid-state-corrupt-backup")).toBe(
          firstInvalid
        );
        const timestampedKeys = [...store.keys()].filter((key) =>
          key.startsWith("test-invalid-state-corrupt-backup-")
        );
        expect(timestampedKeys).toHaveLength(1);
        expect(store.get(timestampedKeys[0])).toBe(secondInvalid);
      }
    );
  });

  it("LocalStorageAdapter recovers cleanly even when backup setItem throws quota errors", () => {
    const store = new Map<string, string>();
    store.set("test-quota-key", "{bad-json");

    withMockWindowStorage(
      {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => {
          if (key.includes("-corrupt-backup")) {
            throw new Error("QuotaExceededError");
          }
          store.set(key, value);
        },
        removeItem: (key) => {
          store.delete(key);
        },
      },
      () => {
        const adapter = new LocalStorageAdapter("test-quota-key");
        const recovered = adapter.load();

        expect(recovered.customers).toEqual(SEEDED_CUSTOMERS);
        expect(recovered.entries).toEqual([]);
        expect(store.has("test-quota-key-corrupt-backup")).toBe(false);
        expect(isValidLedgerState(JSON.parse(store.get("test-quota-key")!))).toBe(
          true
        );
      }
    );
  });
});

describe("Chrome hi-IN Speech Variants & Inferred Udhaar Guardrails", () => {
  it('Transcript A: holds "वर्मा जी को डेढ़ सौ लिखो" as inferred-udhaar draft and saves only on confirmInferredUdhaar', () => {
    const state = createInitialLedgerState();
    const pending = processTranscript(state, "वर्मा जी को डेढ़ सौ लिखो");

    expect(pending.result.intent).toBe("credit_sale");
    expect(pending.result.customerId).toBe("cust-verma-1");
    expect(pending.result.total).toBe(150);
    expect(pending.result.paid).toBe(0);
    expect(pending.result.remaining).toBe(150);
    expect(pending.result.paymentMethod).toBe("unspecified");
    expect(pending.result.inferredUdhaar).toBe(true);
    expect(pending.result.status).toBe("needs_confirmation");
    expect(pending.result.shouldAutoSave).toBe(false);
    expect(pending.result.issues).toContain(INFERRED_UDHAAR_MESSAGE);
    expect(INFERRED_UDHAAR_MESSAGE).toBe("Assuming udhaar. Tap to confirm.");
    expect(pending.savedEntry).toBeNull();
    expect(pending.nextState.entries).toHaveLength(0);

    // Revalidating draft without confirmInferredUdhaar keeps it held
    const unconfirmedDraft = commitDraft(state, {
      transcript: pending.result.transcript,
      intent: pending.result.intent,
      customerId: pending.result.customerId,
      customerName: pending.result.customerName,
      buyerNote: pending.result.buyerNote,
      total: pending.result.total,
      paid: pending.result.paid,
      paymentMethod: pending.result.paymentMethod,
      remaining: pending.result.remaining,
      inferredUdhaar: pending.result.inferredUdhaar,
    });
    expect(unconfirmedDraft.savedEntry).toBeNull();
    expect(unconfirmedDraft.result.status).toBe("needs_confirmation");

    // Confirming with confirmInferredUdhaar: true commits once and updates balance
    const confirmed = commitDraft(
      state,
      {
        transcript: pending.result.transcript,
        intent: pending.result.intent,
        customerId: pending.result.customerId,
        customerName: pending.result.customerName,
        buyerNote: pending.result.buyerNote,
        total: pending.result.total,
        paid: pending.result.paid,
        paymentMethod: pending.result.paymentMethod,
        remaining: pending.result.remaining,
        inferredUdhaar: pending.result.inferredUdhaar,
      },
      { confirmInferredUdhaar: true }
    );
    expect(confirmed.result.status).toBe("valid");
    expect(confirmed.result.inferredUdhaar).toBe(false);
    expect(confirmed.savedEntry).not.toBeNull();
    expect(confirmed.nextState.entries).toHaveLength(1);
    const verma = confirmed.nextState.customers.find(
      (c) => c.id === "cust-verma-1"
    )!;
    expect(computeCustomerBalance(verma, confirmed.nextState.entries)).toBe(
      450
    );
  });

  it('Transcript B: parses "शर्मा जी के डेढ़ सौ रुपए हुए जिसमें से -80 उन्होंने यूपीआई करें बाकी के उधर लिखो" with auto-calculated remaining', () => {
    const state = createInitialLedgerState();
    const transcriptB =
      "शर्मा जी के डेढ़ सौ रुपए हुए जिसमें से -80 उन्होंने यूपीआई करें बाकी के उधर लिखो";
    const pending = processTranscript(state, transcriptB);

    expect(pending.result.intent).toBe("credit_sale");
    expect(pending.result.customerName).toBe("Sharma ji");
    expect(pending.result.customerId).toBeNull();
    expect(pending.result.candidates).toHaveLength(2);
    expect(pending.result.total).toBe(150);
    expect(pending.result.paid).toBe(80);
    expect(pending.result.paymentMethod).toBe("upi");
    expect(pending.result.remaining).toBe(70);
    expect(pending.result.inferredUdhaar).toBe(false);
    expect(pending.result.status).toBe("ambiguous");
    expect(pending.savedEntry).toBeNull();

    const resolved = processTranscript(state, transcriptB, {
      selectedCustomerId: "cust-sharma-1",
    });
    expect(resolved.result.status).toBe("valid");
    expect(resolved.savedEntry?.remaining).toBe(70);
    const sharma1 = resolved.nextState.customers.find(
      (c) => c.id === "cust-sharma-1"
    )!;
    const sharma2 = resolved.nextState.customers.find(
      (c) => c.id === "cust-sharma-2"
    )!;
    expect(computeCustomerBalance(sharma1, resolved.nextState.entries)).toBe(
      520
    );
    expect(computeCustomerBalance(sharma2, resolved.nextState.entries)).toBe(
      1200
    );
  });

  it("strips hyphen/minus before digits in normalizeText while keeping parseHindiNumber('-200') null", () => {
    expect(normalizeText("-80")).toBe("80");
    expect(normalizeText("−80")).toBe("80");
    expect(normalizeText("जिसमें से -80 उन्होंने यूपीआई करें")).toBe(
      "jisme se 80 unhone upi karen"
    );
    expect(parseHindiNumber("-200")).toBeNull();
    expect(parseHindiNumber("−200")).toBeNull();

    const state = createInitialLedgerState();
    const res = processTranscript(state, "गुप्ता जी ने -80 यूपीआई करें");
    expect(res.result.intent).toBe("repayment");
    expect(res.result.paid).toBe(80);
    expect(res.result.paymentMethod).toBe("upi");
    expect(res.result.status).toBe("valid");
  });

  it("supports kar diye, kiye, kar diya, kare, karen paid verb variants and ignores prefix connectors as customers", () => {
    const state = createInitialLedgerState();
    const repaymentVariants = [
      "Gupta ji ne 200 upi kar diye",
      "Gupta ji ne 200 upi kiye",
      "Gupta ji ne 200 upi kar diya",
      "Gupta ji ne 200 upi kare",
      "Gupta ji ne 200 upi karen",
      "गुप्ता जी ने 200 यूपीआई कर दिए",
      "गुप्ता जी ने 200 यूपीआई कर दिये",
      "गुप्ता जी ने 200 यूपीआई किए",
      "गुप्ता जी ने 200 यूपीआई किये",
      "गुप्ता जी ने 200 यूपीआई कीये",
      "गुप्ता जी ने 200 यूपीआई कर दिया",
      "गुप्ता जी ने 200 यूपीआई करे",
      "गुप्ता जी ने 200 यूपीआई करें",
      "गुप्ता जी ने 200 यूपीआई दी",
    ];

    for (const transcript of repaymentVariants) {
      const res = processTranscript(state, transcript);
      expect(res.result.intent).toBe("repayment");
      expect(res.result.customerId).toBe("cust-gupta-1");
      expect(res.result.paid).toBe(200);
      expect(res.result.paymentMethod).toBe("upi");
      expect(res.result.status).toBe("valid");
    }

    // Non-customer prefix connectors must never trigger an unknown customer prompt
    const prefixFragments = [
      "जिसमें से 80 यूपीआई करें",
      "उसमें से 80 यूपीआई किए",
      "इसमें से 80 यूपीआई करे",
      "उन्होंने 80 यूपीआई कर दिए",
      "कर दिए 80",
      "लिख देना 200",
    ];
    for (const fragment of prefixFragments) {
      const parsed = parseAndValidateTranscript(fragment, state);
      expect(parsed.customerName).toBeNull();
      expect(parsed.canAddNewCustomer).toBe(false);
    }
  });

  it("context-gates उधर/उधारी/udhar/udhari aliases so standalone 'उधर रख दो' is not treated as udhaar", () => {
    const state = createInitialLedgerState();

    const standalone = processTranscript(state, "उधर रख दो");
    expect(standalone.result.intent).toBe("unknown");
    expect(standalone.result.status).toBe("invalid");
    expect(standalone.result.customerName).toBeNull();
    expect(standalone.savedEntry).toBeNull();

    const withCustomerAndAmountNoTrigger = processTranscript(
      state,
      "रमेश को 200 उधर रख दो"
    );
    expect(withCustomerAndAmountNoTrigger.result.intent).toBe("unknown");
    expect(withCustomerAndAmountNoTrigger.result.status).toBe("invalid");
    expect(withCustomerAndAmountNoTrigger.savedEntry).toBeNull();

    const hinglishNoTrigger = processTranscript(
      state,
      "Gupta ji ko 200 udhari rakh do"
    );
    expect(hinglishNoTrigger.result.intent).toBe("unknown");
    expect(hinglishNoTrigger.result.status).toBe("invalid");

    // Near likho / likh do / likhna / likh dena / baaki triggers udhaar behavior
    const nearTriggers = [
      "Gupta ji ko 200 ka udhar likho",
      "Gupta ji ko 200 ka udhari likh do",
      "Gupta ji ko 200 ka udhar likhna",
      "Gupta ji ko 200 ka udhar likh dena",
      "गुप्ता जी को 200 उधारी लिख दो",
    ];
    for (const transcript of nearTriggers) {
      const res = processTranscript(state, transcript);
      expect(res.result.intent).toBe("credit_sale");
      expect(res.result.total).toBe(200);
      expect(res.result.paid).toBe(0);
      expect(res.result.remaining).toBe(200);
      expect(res.result.inferredUdhaar).toBe(false);
      expect(res.result.status).toBe("valid");
    }
  });

  it("handles usme se / isme se / jisme se split patterns and auto-computes remaining = total - paid", () => {
    const state = createInitialLedgerState();

    const usmeRes = processTranscript(
      state,
      "Gupta ji ke 500 hue, usme se 200 cash kar diye, baaki udhaar likho"
    );
    expect(usmeRes.result.intent).toBe("credit_sale");
    expect(usmeRes.result.total).toBe(500);
    expect(usmeRes.result.paid).toBe(200);
    expect(usmeRes.result.remaining).toBe(300);
    expect(usmeRes.result.paymentMethod).toBe("cash");
    expect(usmeRes.result.status).toBe("valid");
    expect(usmeRes.savedEntry).not.toBeNull();

    const ismeRes = processTranscript(
      state,
      "Verma ji ke 400 hue, isme se 150 paytm kiye, baaki udhari likh dena"
    );
    expect(ismeRes.result.intent).toBe("credit_sale");
    expect(ismeRes.result.total).toBe(400);
    expect(ismeRes.result.paid).toBe(150);
    expect(ismeRes.result.remaining).toBe(250);
    expect(ismeRes.result.paymentMethod).toBe("upi");
    expect(ismeRes.result.status).toBe("valid");
  });

  it("handles likh do, likhna, likh dena variants for inferred udhaar and skips inference when explicit cues exist", () => {
    const state = createInitialLedgerState();
    const likhoVariants = [
      "Verma ji ko dedh sau likh do",
      "Verma ji ko dedh sau likhna",
      "Verma ji ko dedh sau likh dena",
      "वर्मा जी को डेढ़ सौ लिख दो",
      "वर्मा जी को डेढ़ सौ लिखदो",
      "वर्मा जी को डेढ़ सौ लिखना",
      "वर्मा जी को डेढ़ सौ लिख देना",
      "वर्मा जी को डेढ़ सौ लिखदेना",
    ];

    for (const transcript of likhoVariants) {
      const res = processTranscript(state, transcript);
      expect(res.result.intent).toBe("credit_sale");
      expect(res.result.customerId).toBe("cust-verma-1");
      expect(res.result.total).toBe(150);
      expect(res.result.paid).toBe(0);
      expect(res.result.remaining).toBe(150);
      expect(res.result.inferredUdhaar).toBe(true);
      expect(res.result.status).toBe("needs_confirmation");
      expect(res.result.shouldAutoSave).toBe(false);
      expect(res.result.issues).toContain(INFERRED_UDHAAR_MESSAGE);
      expect(res.savedEntry).toBeNull();
    }

    // Balance-query word + likho + amount must NOT infer udhaar
    const queryWithAmount = processTranscript(
      state,
      "Verma ji ka 150 hisaab likho"
    );
    expect(queryWithAmount.result.inferredUdhaar).toBe(false);
    expect(queryWithAmount.result.intent).toBe("unknown");
    expect(queryWithAmount.result.status).toBe("invalid");

    // Repayment verb + likho must classify as repayment, not inferred udhaar
    const repayWithLikho = processTranscript(
      state,
      "Verma ji ne 150 upi karen likho"
    );
    expect(repayWithLikho.result.intent).toBe("repayment");
    expect(repayWithLikho.result.inferredUdhaar).toBe(false);
    expect(repayWithLikho.result.status).toBe("valid");
  });

  it("preserves ambiguous, unknown-customer, > ₹1,000 limit, low-confidence, and arithmetic safety rules", () => {
    const state = createInitialLedgerState();

    // 1. Ambiguous customer with inferred udhaar stays ambiguous
    const ambig = processTranscript(state, "शर्मा जी को डेढ़ सौ लिखो");
    expect(ambig.result.status).toBe("ambiguous");
    expect(ambig.result.inferredUdhaar).toBe(true);
    expect(ambig.result.candidates).toHaveLength(2);
    expect(ambig.savedEntry).toBeNull();

    const ambigSelected = processTranscript(state, "शर्मा जी को डेढ़ सौ लिखो", {
      selectedCustomerId: "cust-sharma-1",
    });
    expect(ambigSelected.result.status).toBe("needs_confirmation");
    expect(ambigSelected.result.inferredUdhaar).toBe(true);
    expect(ambigSelected.savedEntry).toBeNull();

    // 2. Unknown customer with inferred udhaar prompts customer creation first, then confirmation
    const unknown = processTranscript(state, "तिवारी जी को डेढ़ सौ लिखो");
    expect(unknown.result.status).toBe("invalid");
    expect(unknown.result.canAddNewCustomer).toBe(true);
    expect(unknown.result.newCustomerPrompt).toBe(
      "New customer, add तिवारी ji?"
    );
    expect(unknown.result.inferredUdhaar).toBe(true);
    expect(unknown.savedEntry).toBeNull();

    const afterCustomer = resolveUnknownCustomerDraft(state, unknown.result);
    expect(afterCustomer.customerCreated).toBe(true);
    expect(afterCustomer.savedEntry).toBeNull();
    expect(afterCustomer.result.status).toBe("needs_confirmation");
    expect(afterCustomer.result.inferredUdhaar).toBe(true);

    // 3-alternative selector does not skip clean unknown-customer + inferred-udhaar choice #1
    const unknownSelection = selectSpeechAlternative(state, [
      { transcript: "Tiwari ji ko dedh sau likho", confidence: 0.9 },
      { transcript: "Verma ji ka dedh sau udhaar likho", confidence: 0.85 },
    ]);
    expect(unknownSelection.selectedIndex).toBe(0);
    expect(unknownSelection.result.canAddNewCustomer).toBe(true);
    expect(unknownSelection.result.inferredUdhaar).toBe(true);

    // 3. > ₹1,000 limit + inferred udhaar requires BOTH confirmations
    const overLimit = processTranscript(state, "वर्मा जी को 1500 लिखो");
    expect(overLimit.result.status).toBe("needs_confirmation");
    expect(overLimit.result.requiresLimitConfirmation).toBe(true);
    expect(overLimit.result.inferredUdhaar).toBe(true);
    expect(overLimit.savedEntry).toBeNull();

    const onlyInferred = commitDraft(
      state,
      {
        transcript: overLimit.result.transcript,
        intent: overLimit.result.intent,
        customerId: overLimit.result.customerId,
        customerName: overLimit.result.customerName,
        total: overLimit.result.total,
        paid: overLimit.result.paid,
        paymentMethod: overLimit.result.paymentMethod,
        remaining: overLimit.result.remaining,
        inferredUdhaar: true,
      },
      { confirmInferredUdhaar: true }
    );
    expect(onlyInferred.savedEntry).toBeNull();
    expect(onlyInferred.result.status).toBe("needs_confirmation");
    expect(onlyInferred.result.requiresLimitConfirmation).toBe(true);

    const bothConfirmed = commitDraft(
      state,
      {
        transcript: overLimit.result.transcript,
        intent: overLimit.result.intent,
        customerId: overLimit.result.customerId,
        customerName: overLimit.result.customerName,
        total: overLimit.result.total,
        paid: overLimit.result.paid,
        paymentMethod: overLimit.result.paymentMethod,
        remaining: overLimit.result.remaining,
        inferredUdhaar: true,
      },
      { confirmInferredUdhaar: true, confirmOverLimit: true }
    );
    expect(bothConfirmed.savedEntry).not.toBeNull();
    expect(bothConfirmed.savedEntry?.limitConfirmed).toBe(true);

    // 4. Low confidence + inferred udhaar requires BOTH confirmations
    const lowConf = processSpeechRecognitionResult(state, [
      { transcript: "वर्मा जी को डेढ़ सौ लिखो", confidence: 0.45 },
    ]);
    expect(lowConf.result.status).toBe("needs_confirmation");
    expect(lowConf.result.lowConfidence).toBe(true);
    expect(lowConf.result.inferredUdhaar).toBe(true);
    expect(lowConf.result.issues).toContain(LOW_CONFIDENCE_MESSAGE);
    expect(lowConf.result.issues).toContain(INFERRED_UDHAAR_MESSAGE);
    expect(lowConf.savedEntry).toBeNull();

    const lowConfOnlyInferred = commitDraft(
      state,
      {
        transcript: lowConf.result.transcript,
        intent: lowConf.result.intent,
        customerId: lowConf.result.customerId,
        customerName: lowConf.result.customerName,
        total: lowConf.result.total,
        paid: lowConf.result.paid,
        paymentMethod: lowConf.result.paymentMethod,
        remaining: lowConf.result.remaining,
        inferredUdhaar: true,
      },
      {
        confirmInferredUdhaar: true,
        speechConfidence: lowConf.result.speechConfidence,
      }
    );
    expect(lowConfOnlyInferred.savedEntry).toBeNull();
    expect(lowConfOnlyInferred.result.status).toBe("needs_confirmation");
    expect(lowConfOnlyInferred.result.lowConfidence).toBe(true);

    // 5. Arithmetic mismatch in split pattern & confirmed draft still rejected
    const badSplit = processTranscript(
      state,
      "Gupta ji ke 300 hua, jisme se 100 upi kare, 150 baaki likho"
    );
    expect(badSplit.result.status).toBe("invalid");
    expect(
      badSplit.result.issues.some((i) => i.toLowerCase().includes("arithmetic"))
    ).toBe(true);
    expect(badSplit.savedEntry).toBeNull();

    const badPaidExceeds = processTranscript(
      state,
      "Gupta ji ke 150 hua, jisme se 200 upi kare, baaki udhaar likho"
    );
    expect(badPaidExceeds.result.status).toBe("invalid");
    expect(badPaidExceeds.savedEntry).toBeNull();

    const badEdited = commitDraft(
      state,
      {
        transcript: "वर्मा जी को डेढ़ सौ लिखो",
        intent: "credit_sale",
        customerId: "cust-verma-1",
        total: 150,
        paid: 50,
        paymentMethod: "unspecified",
        remaining: 50,
        inferredUdhaar: true,
      },
      { confirmInferredUdhaar: true }
    );
    expect(badEdited.result.status).toBe("invalid");
    expect(badEdited.savedEntry).toBeNull();
  });
});

describe("Money-Direction Repayment & Conflict Guardrails", () => {
  it('fixes bug transcript "वर्मा जी ने 100 रुपए का उधार चुका दिया सो रुपए काट दो" as ₹100 repayment (300 → 200)', () => {
    const state = createInitialLedgerState();
    const res = processTranscript(
      state,
      "वर्मा जी ने 100 रुपए का उधार चुका दिया सो रुपए काट दो"
    );

    expect(res.result.intent).toBe("repayment");
    expect(res.result.customerId).toBe("cust-verma-1");
    expect(res.result.customerName).toBe("Verma ji");
    expect(res.result.total).toBeNull();
    expect(res.result.paid).toBe(100);
    expect(res.result.remaining).toBe(0);
    expect(res.result.directionConflict).toBe(false);
    expect(res.result.status).toBe("valid");
    expect(res.result.shouldAutoSave).toBe(true);
    expect(res.result.previousBalance).toBe(300);
    expect(res.result.projectedBalance).toBe(200);
    expect(res.savedEntry).not.toBeNull();
    expect(res.savedEntry?.intent).toBe("repayment");
    expect(res.savedEntry?.paid).toBe(100);

    const verma = res.nextState.customers.find(
      (c) => c.id === "cust-verma-1"
    )!;
    expect(computeCustomerBalance(verma, res.nextState.entries)).toBe(200);
    expect(computeTotalOutstanding(res.nextState)).toBe(2800);
  });

  it("auto-saves clear named repayment variants across Devanagari and Hinglish", () => {
    const vermaVariants = [
      "वर्मा जी ने 100 रुपए जमा कर दिए",
      "Verma ji ne 100 ka udhaar chuka diya",
      "Verma ji ka 100 kaat do",
      "वर्मा जी ने 100 चुका दिया",
      "वर्मा जी ने 100 चुका दिये",
      "वर्मा जी ने 100 चुका दिए",
      "वर्मा जी ने 100 चुकाया",
      "वर्मा जी ने 100 चुकता कर दिया",
      "वर्मा जी ने 100 चुकाए",
      "Verma ji ne 100 chuka diye",
      "Verma ji ne 100 chukaya",
      "वर्मा जी का 100 काट दो",
      "वर्मा जी का 100 काटो",
      "वर्मा जी का 100 काट दीजिए",
      "वर्मा जी का 100 काट दे",
      "Verma ji ka 100 kato",
      "Verma ji ka 100 kaat de",
      "वर्मा जी ने 100 जमा",
      "Verma ji ne 100 jama",
      "Verma ji ne 100 jama kar diye",
      "वर्मा जी ने 100 वापस कर दिया",
      "वर्मा जी ने 100 वापस कर दिए",
      "वर्मा जी ने 100 लौटा दिया",
      "वर्मा जी ने 100 लौटाए",
      "Verma ji ne 100 wapas kar diya",
      "वर्मा जी ने 100 भर दिया",
      "Verma ji ne 100 bhar diya",
      "वर्मा जी ने सो रुपए जमा कर दिए",
    ];

    for (const transcript of vermaVariants) {
      const state = createInitialLedgerState();
      const res = processTranscript(state, transcript);
      expect(res.result.intent, transcript).toBe("repayment");
      expect(res.result.customerId, transcript).toBe("cust-verma-1");
      expect(res.result.paid, transcript).toBe(100);
      expect(res.result.status, transcript).toBe("valid");
      expect(res.result.previousBalance, transcript).toBe(300);
      expect(res.result.projectedBalance, transcript).toBe(200);
      expect(res.savedEntry, transcript).not.toBeNull();
    }

    const guptaState = createInitialLedgerState();
    const guptaRes = processTranscript(
      guptaState,
      "Gupta ji ne 200 wapas kar diye"
    );
    expect(guptaRes.result.intent).toBe("repayment");
    expect(guptaRes.result.customerId).toBe("cust-gupta-1");
    expect(guptaRes.result.paid).toBe(200);
    expect(guptaRes.result.previousBalance).toBe(800);
    expect(guptaRes.result.projectedBalance).toBe(600);
    expect(guptaRes.savedEntry).not.toBeNull();
  });

  it("ensures repayment words outrank udhaar without triggering credit_sale", () => {
    const sentences = [
      "वर्मा जी ने 100 का उधार वापस कर दिया",
      "Verma ji ne 100 udhaar jama kar diye",
      "Verma ji ka 100 udhaar kaat do",
      "Verma ji ne 100 udhaar bhar diya",
      "Verma ji ne 100 udhaar lauta diya",
    ];

    for (const transcript of sentences) {
      const state = createInitialLedgerState();
      const res = processTranscript(state, transcript);
      expect(res.result.intent, transcript).toBe("repayment");
      expect(res.result.paid, transcript).toBe(100);
      expect(res.result.status, transcript).toBe("valid");
      expect(res.result.projectedBalance, transcript).toBe(200);
      expect(res.savedEntry, transcript).not.toBeNull();
    }
  });

  it('holds conflicting credit + repayment sentences as "Payment received or new udhaar?" draft and resolves cleanly', () => {
    const conflictingTranscripts = [
      "Verma ji ko 100 chuka diya",
      "Verma ji ko 100 jama kar diye",
      "Verma ji ko 100 diya",
      "Verma ji 100 le gaya wapas kar diya",
      "Verma ji 100 jama likho",
      "Verma ji ne 100 udhaar likho chuka diya",
      "वर्मा जी को 100 रुपए काट दो",
    ];

    expect(DIRECTION_CONFLICT_TITLE).toBe("Payment received or new udhaar?");

    for (const transcript of conflictingTranscripts) {
      const state = createInitialLedgerState();
      const pending = processTranscript(state, transcript);
      expect(pending.result.directionConflict, transcript).toBe(true);
      expect(pending.result.conflictAmount, transcript).toBe(100);
      expect(pending.result.status, transcript).toBe("needs_confirmation");
      expect(pending.result.shouldAutoSave, transcript).toBe(false);
      expect(pending.result.issues, transcript).toContain(
        DIRECTION_CONFLICT_TITLE
      );
      expect(pending.savedEntry, transcript).toBeNull();
      expect(pending.nextState.entries, transcript).toHaveLength(0);
    }

    // Choosing "Payment received (reduce balance)" saves repayment (300 -> 200)
    const state = createInitialLedgerState();
    const pending = processTranscript(state, "Verma ji ko 100 chuka diya");
    const asRepayment = resolveDirectionConflict(
      state,
      pending.result,
      "repayment"
    );
    expect(asRepayment.result.status).toBe("valid");
    expect(asRepayment.result.intent).toBe("repayment");
    expect(asRepayment.result.previousBalance).toBe(300);
    expect(asRepayment.result.projectedBalance).toBe(200);
    expect(asRepayment.savedEntry?.paid).toBe(100);

    // Choosing "New udhaar (increase balance)" saves credit sale (300 -> 400)
    const asCredit = resolveDirectionConflict(
      state,
      pending.result,
      "credit_sale"
    );
    expect(asCredit.result.status).toBe("valid");
    expect(asCredit.result.intent).toBe("credit_sale");
    expect(asCredit.result.previousBalance).toBe(300);
    expect(asCredit.result.projectedBalance).toBe(400);
    expect(asCredit.savedEntry?.remaining).toBe(100);
  });

  it("preserves overpayment, confirmation limit, ambiguous customer, low-confidence, and distinct-number checks", () => {
    const state = createInitialLedgerState();

    // 1. Overpayment guard on clear repayment exceeding Verma ji balance (300)
    const overpay = processTranscript(state, "Verma ji ne 500 chuka diya");
    expect(overpay.result.intent).toBe("repayment");
    expect(overpay.result.status).toBe("needs_confirmation");
    expect(overpay.result.canConfirmOverpayment).toBe(true);
    expect(overpay.savedEntry).toBeNull();

    // 2. Resolving direction conflict as repayment still enforces overpayment guard
    const overpayConflict = processTranscript(state, "Verma ji ko 500 diya");
    expect(overpayConflict.result.directionConflict).toBe(true);
    const resolvedOverpay = resolveDirectionConflict(
      state,
      overpayConflict.result,
      "repayment"
    );
    expect(resolvedOverpay.result.status).toBe("needs_confirmation");
    expect(resolvedOverpay.result.canConfirmOverpayment).toBe(true);
    expect(resolvedOverpay.savedEntry).toBeNull();

    // 3. Confirmation limit (> ₹1,000) holds large repayment as draft
    const overLimit = processTranscript(state, "Gupta ji ne 1200 jama kar diye");
    expect(overLimit.result.intent).toBe("repayment");
    expect(overLimit.result.status).toBe("needs_confirmation");
    expect(overLimit.result.requiresLimitConfirmation).toBe(true);
    expect(overLimit.savedEntry).toBeNull();

    // 4. Low confidence (< 0.6) holds clear repayment as draft
    const lowConf = processTranscript(state, "Verma ji ne 100 जमा कर दिए", {
      speechConfidence: 0.45,
    });
    expect(lowConf.result.intent).toBe("repayment");
    expect(lowConf.result.status).toBe("needs_confirmation");
    expect(lowConf.result.lowConfidence).toBe(true);
    expect(lowConf.savedEntry).toBeNull();

    // 5. Ambiguous customer on repayment & conflict asks which customer first
    const ambigRepay = processTranscript(state, "Sharma ji ne 100 chuka diya");
    expect(ambigRepay.result.status).toBe("ambiguous");
    expect(ambigRepay.result.candidates).toHaveLength(2);
    expect(ambigRepay.savedEntry).toBeNull();

    const ambigConflict = processTranscript(state, "Sharma ji ko 100 chuka diya");
    expect(ambigConflict.result.status).toBe("ambiguous");
    expect(ambigConflict.result.directionConflict).toBe(true);
    const ambigSelected = processTranscript(
      state,
      "Sharma ji ko 100 chuka diya",
      { selectedCustomerId: "cust-sharma-1" }
    );
    expect(ambigSelected.result.status).toBe("needs_confirmation");
    expect(ambigSelected.result.directionConflict).toBe(true);

    // 6. Two DIFFERENT amounts in a repayment still require clarification
    const differentAmounts = processTranscript(
      state,
      "Verma ji ne 100 aur 200 jama kar diye"
    );
    expect(differentAmounts.result.status).toBe("invalid");
    expect(differentAmounts.savedEntry).toBeNull();
  });

  it("treats लिख लो / लिखलो / likh lo / likhlo like likho and promotes nearby उधर/udhar", () => {
    const state = createInitialLedgerState();

    const guptaRes = processTranscript(state, "गुप्ता जी को 200 का उधर लिख लो");
    expect(guptaRes.result.intent).toBe("credit_sale");
    expect(guptaRes.result.customerId).toBe("cust-gupta-1");
    expect(guptaRes.result.total).toBe(200);
    expect(guptaRes.result.paid).toBe(0);
    expect(guptaRes.result.remaining).toBe(200);
    expect(guptaRes.result.inferredUdhaar).toBe(false);
    expect(guptaRes.result.status).toBe("valid");
    expect(guptaRes.result.previousBalance).toBe(800);
    expect(guptaRes.result.projectedBalance).toBe(1000);
    expect(guptaRes.savedEntry).not.toBeNull();

    const vermaRes = processTranscript(state, "Verma ji ka 150 udhar likh lo");
    expect(vermaRes.result.intent).toBe("credit_sale");
    expect(vermaRes.result.customerId).toBe("cust-verma-1");
    expect(vermaRes.result.total).toBe(150);
    expect(vermaRes.result.paid).toBe(0);
    expect(vermaRes.result.remaining).toBe(150);
    expect(vermaRes.result.inferredUdhaar).toBe(false);
    expect(vermaRes.result.status).toBe("valid");
    expect(vermaRes.result.previousBalance).toBe(300);
    expect(vermaRes.result.projectedBalance).toBe(450);
    expect(vermaRes.savedEntry).not.toBeNull();

    // Attached compounds and inferred-udhaar hold match likho behavior
    const attached = processTranscript(state, "गुप्ता जी को 200 का उधर लिखलो");
    expect(attached.result.intent).toBe("credit_sale");
    expect(attached.result.status).toBe("valid");
    expect(attached.result.remaining).toBe(200);

    const inferred = processTranscript(state, "Verma ji ko dedh sau likhlo");
    expect(inferred.result.intent).toBe("credit_sale");
    expect(inferred.result.total).toBe(150);
    expect(inferred.result.inferredUdhaar).toBe(true);
    expect(inferred.result.status).toBe("needs_confirmation");
    expect(inferred.savedEntry).toBeNull();
  });
});
