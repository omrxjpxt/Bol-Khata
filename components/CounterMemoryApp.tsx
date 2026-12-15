"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { CapturePanel } from "@/components/CapturePanel";
import { CustomerLedgerView } from "@/components/CustomerLedgerView";
import { RecentActivityCard } from "@/components/RecentActivityCard";
import {
  type CaptureOutcome,
  ResultDraftCard,
} from "@/components/ResultDraftCard";
import { playConfirmationBeep } from "@/lib/browserAudio";
import { formatRupees } from "@/lib/format";
import {
  type DraftInput,
  type LedgerEntry,
  type LedgerState,
  LocalStorageAdapter,
  type ParsedTransactionResult,
  type PaymentMethod,
  type SpeechAlternativeInput,
  commitDraft,
  computeTotalOutstanding,
  createInitialLedgerState,
  getCustomerLedgerTimeline,
  getCustomerSummaries,
  getTodayEntries,
  processSpeechRecognitionResult,
  processTranscript,
  resolveDirectionConflict,
  resolveUnknownCustomerDraft,
  undoEntry,
  updateEntryAmounts,
  validateDraft,
} from "@/lib/ledger";

export function CounterMemoryApp() {
  const storageRef = useRef<LocalStorageAdapter | null>(null);
  const processedUnknownDraftIdsRef = useRef<Set<string>>(new Set());
  const [state, setState] = useState(() => createInitialLedgerState());
  const [isHydrated, setIsHydrated] = useState(false);
  const [outcome, setOutcome] = useState<CaptureOutcome | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );
  const [resetCounter, setResetCounter] = useState(0);
  const outcomeRef = useRef<HTMLDivElement | null>(null);

  // Hydrate ledger state from localStorage safely after client mount
  useEffect(() => {
    const adapter = new LocalStorageAdapter();
    storageRef.current = adapter;
    const loaded = adapter.load();
    setState(loaded);
    setIsHydrated(true);
  }, []);

  // Persist changes only after client hydration completes
  useEffect(() => {
    if (!isHydrated || !storageRef.current) {
      return;
    }
    storageRef.current.save(state);
  }, [state, isHydrated]);

  const customers = useMemo(() => getCustomerSummaries(state), [state]);
  const totalOutstanding = useMemo(
    () => computeTotalOutstanding(state),
    [state]
  );
  const todayEntries = useMemo(() => getTodayEntries(state), [state]);
  const todayEntriesCount = todayEntries.length;
  const selectedTimeline = useMemo(
    () =>
      selectedCustomerId
        ? getCustomerLedgerTimeline(state, selectedCustomerId)
        : [],
    [state, selectedCustomerId]
  );

  const presentOutcome = (
    nextState: LedgerState,
    result: ParsedTransactionResult,
    savedEntry: LedgerEntry | null
  ) => {
    if (savedEntry) {
      const cust = nextState.customers.find(
        (c) => c.id === savedEntry.customerId
      );
      setState(nextState);
      playConfirmationBeep();
      setOutcome({
        kind: "saved",
        entry: savedEntry,
        customerNote: cust?.note ?? "",
        previousBalance: result.previousBalance ?? 0,
        newBalance: result.projectedBalance ?? 0,
      });
      return;
    }

    if (nextState !== state) {
      setState(nextState);
    }

    if (
      result.intent === "balance_query" &&
      result.status === "valid" &&
      result.customerId
    ) {
      const cust = getCustomerSummaries(nextState).find(
        (c) => c.id === result.customerId
      );
      if (cust) {
        setOutcome({
          kind: "balance_query",
          result,
          customer: cust,
        });
        return;
      }
    }

    setOutcome({
      kind: "draft",
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      result,
    });
  };

  // Ensure new drafts / balance lookups scroll into view cleanly if below the fold
  useEffect(() => {
    if (!outcome || (outcome.kind !== "draft" && outcome.kind !== "balance_query")) {
      return;
    }
    const el = outcomeRef.current;
    if (!el || typeof window === "undefined") {
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top > window.innerHeight - 140 || rect.bottom > window.innerHeight) {
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      el.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "nearest",
      });
    }
  }, [outcome]);

  const handleSubmitTranscript = (transcript: string) => {
    const { nextState, result, savedEntry } = processTranscript(
      state,
      transcript
    );
    presentOutcome(nextState, result, savedEntry);
  };

  const handleSubmitSpeechAlternatives = (
    alternatives: SpeechAlternativeInput[]
  ): string => {
    const { nextState, selectedTranscript, result, savedEntry } =
      processSpeechRecognitionResult(state, alternatives);
    presentOutcome(nextState, result, savedEntry);
    return selectedTranscript;
  };

  const handleSelectCandidate = (
    result: ParsedTransactionResult,
    customerId: string
  ) => {
    const { nextState, result: nextResult, savedEntry } = processTranscript(
      state,
      result.transcript,
      {
        selectedCustomerId: customerId,
        speechConfidence: result.lowConfidence
          ? result.speechConfidence
          : undefined,
      }
    );
    presentOutcome(nextState, nextResult, savedEntry);
  };

  const handleApproveNewCustomer = (
    draftId: string,
    result: ParsedTransactionResult
  ) => {
    const resolved = resolveUnknownCustomerDraft(state, result, {
      draftId,
      processedDraftIds: processedUnknownDraftIdsRef.current,
    });
    if (resolved.duplicateBlocked) {
      return;
    }
    presentOutcome(resolved.nextState, resolved.result, resolved.savedEntry);
  };

  const handleResolveDirectionConflict = (
    result: ParsedTransactionResult,
    direction: "repayment" | "credit_sale"
  ) => {
    const { nextState, result: nextResult, savedEntry } =
      resolveDirectionConflict(state, result, direction);
    presentOutcome(nextState, nextResult, savedEntry);
  };

  const handleConfirmPendingTransaction = (result: ParsedTransactionResult) => {
    const draft: DraftInput = {
      transcript: result.transcript,
      intent: result.intent,
      customerId: result.customerId,
      customerName: result.customerName,
      buyerNote: result.buyerNote,
      total: result.total,
      paid: result.paid,
      paymentMethod: result.paymentMethod,
      remaining: result.remaining,
      inferredUdhaar: result.inferredUdhaar,
    };

    if (result.intent === "balance_query") {
      const nextResult = validateDraft(draft, state, {
        confirmLowConfidence: true,
      });
      presentOutcome(state, nextResult, null);
      return;
    }

    const { nextState, result: nextResult, savedEntry } = commitDraft(
      state,
      draft,
      {
        confirmOverLimit: result.requiresLimitConfirmation,
        confirmOverpayment: result.canConfirmOverpayment,
        confirmLowConfidence: result.lowConfidence,
        confirmInferredUdhaar: result.inferredUdhaar,
      }
    );
    presentOutcome(nextState, nextResult, savedEntry);
  };

  const handleCommitEditedDraft = (
    draft: DraftInput,
    options?: {
      confirmOverpayment?: boolean;
      confirmOverLimit?: boolean;
    }
  ) => {
    const { nextState, result, savedEntry } = commitDraft(state, draft, options);
    presentOutcome(nextState, result, savedEntry);
  };

  const handleDeleteOrUndoEntry = (entryId: string) => {
    const target = state.entries.find((e) => e.id === entryId);
    const nextState = undoEntry(state, entryId);
    setState(nextState);

    if (outcome?.kind === "saved" && outcome.entry.id === entryId && target) {
      setOutcome({
        kind: "undone",
        transcript: target.transcript,
        customerName: target.customerName,
      });
    }
  };

  const handleUpdateEntry = (
    entryId: string,
    patch: {
      total?: number | null;
      paid?: number;
      remaining?: number;
      paymentMethod?: PaymentMethod;
      buyerNote?: string | null;
    }
  ): string | null => {
    const { nextState, error } = updateEntryAmounts(state, entryId, patch);
    if (error) {
      return error;
    }
    setState(nextState);
    if (outcome?.kind === "saved" && outcome.entry.id === entryId) {
      setOutcome(null);
    }
    return null;
  };

  const handleResetDemoData = () => {
    processedUnknownDraftIdsRef.current.clear();
    storageRef.current?.clear();
    const fresh = createInitialLedgerState();
    storageRef.current?.save(fresh);
    setState(fresh);
    setOutcome(null);
    setSelectedCustomerId(null);
    setResetCounter((count) => count + 1);
  };

  const handleReturnHome = () => {
    setSelectedCustomerId(null);
    setOutcome(null);
  };

  const lowConfidenceActive =
    outcome?.kind === "draft" && outcome.result.lowConfidence;

  return (
    <div className="bk-canvas-bg min-h-screen pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      {/* Compact Editorial Top Bar */}
      <header className="border-b border-[#DFE3D8] bg-[#F5F3EB]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-[1220px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={handleReturnHome}
              aria-label="BolKhata — Return to main ledger"
              className="rounded-xl p-0.5 text-left transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/40"
            >
              <BrandMark variant="light" size="md" />
            </button>
            <span
              aria-hidden="true"
              className="hidden h-4 w-px bg-[#DFE3D8] sm:inline-block"
            />
            <p className="hidden truncate text-xs font-medium text-[#526254] sm:block">
              Local khata • Screen-only balances
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetDemoData}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-3.5 py-2 text-xs font-bold text-[#18221D] transition hover:border-[#22533D]/35 hover:bg-[#E5ECD8]/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/35"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              className="h-3.5 w-3.5 text-[#526254]"
            >
              <path
                d="M3.25 6.5A5 5 0 0 1 12.6 4.7M12.75 9.5A5 5 0 0 1 3.4 11.3"
                strokeLinecap="round"
              />
              <path
                d="M12.75 2.5v2.4h-2.4M3.25 13.5v-2.4h2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Reset Demo</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1220px] px-4 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        {/* Expressive Editorial Ledger Overview Strip */}
        <section
          aria-label="Khata Overview"
          className="bk-animate-in overflow-hidden rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8]"
        >
          <div className="grid grid-cols-2 sm:grid-cols-12">
            {/* Primary Financial Anchor: Total Udhaar */}
            <div className="col-span-2 flex items-end justify-between gap-4 border-b border-[#DFE3D8] px-4 py-3.5 sm:col-span-6 sm:items-center sm:border-b-0 sm:px-6 sm:py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[#526254] sm:text-[11px]">
                  Total Udhaar
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                  <p
                    className={`bk-nums font-display text-3xl font-bold leading-none tracking-[-0.03em] sm:text-[36px] ${
                      totalOutstanding > 0 ? "text-[#B42318]" : "text-[#0F6B4E]"
                    }`}
                  >
                    {formatRupees(totalOutstanding)}
                  </p>
                  <span className="text-xs font-medium text-[#526254]">
                    across{" "}
                    <strong className="bk-nums font-bold text-[#18221D]">
                      {customers.length}
                    </strong>{" "}
                    {customers.length === 1 ? "account" : "accounts"}
                  </span>
                </div>
              </div>
              <span
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold sm:inline-flex ${
                  totalOutstanding > 0
                    ? "bg-[#FEF2F0] text-[#B42318]"
                    : "bg-[#EDF8F3] text-[#0F6B4E]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    totalOutstanding > 0 ? "bg-[#B42318]" : "bg-[#0F6B4E]"
                  }`}
                />
                {totalOutstanding > 0 ? "Receivable" : "Settled"}
              </span>
            </div>

            {/* Supporting Metric: Customers */}
            <div className="col-span-1 flex flex-col justify-between border-r border-[#DFE3D8] px-4 py-3 sm:col-span-3 sm:justify-center sm:border-r-0 sm:border-l sm:px-6 sm:py-4">
              <p className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.06em] text-[#526254] sm:text-[11px]">
                Customers
              </p>
              <div className="mt-1 flex items-baseline gap-1.5 sm:gap-2">
                <p className="bk-nums font-display text-2xl font-bold leading-none tracking-tight text-[#18221D] sm:text-[28px]">
                  {customers.length}
                </p>
                <span className="text-xs font-medium text-[#526254]">
                  Active
                </span>
              </div>
            </div>

            {/* Supporting Metric: Today's Entries */}
            <div className="col-span-1 flex flex-col justify-between px-4 py-3 sm:col-span-3 sm:justify-center sm:border-l sm:border-[#DFE3D8] sm:px-6 sm:py-4">
              <p className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.06em] text-[#526254] sm:text-[11px]">
                Today&apos;s Entries
              </p>
              <div className="mt-1 flex items-baseline gap-1.5 sm:gap-2">
                <p className="bk-nums font-display text-2xl font-bold leading-none tracking-tight text-[#18221D] sm:text-[28px]">
                  {todayEntriesCount}
                </p>
                <span className="text-xs font-medium text-[#526254]">
                  Saved
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Desktop Workspace (~58% Left Voice/Ledger Flow | ~42% Right Directory/Detail) */}
        <div className="mt-4 grid grid-cols-1 gap-5 sm:mt-5 lg:grid-cols-12 lg:items-start lg:gap-6">
          <div className="space-y-4 lg:col-span-7">
            <CapturePanel
              key={resetCounter}
              onSubmitTranscript={handleSubmitTranscript}
              onSubmitSpeechAlternatives={handleSubmitSpeechAlternatives}
              lowConfidenceActive={lowConfidenceActive}
            />

            <div ref={outcomeRef}>
              <ResultDraftCard
                outcome={outcome}
                state={state}
                customers={customers}
                onUndoSaved={handleDeleteOrUndoEntry}
                onSelectCandidate={handleSelectCandidate}
                onApproveNewCustomer={handleApproveNewCustomer}
                onConfirmPendingTransaction={handleConfirmPendingTransaction}
                onResolveDirectionConflict={handleResolveDirectionConflict}
                onCommitEditedDraft={handleCommitEditedDraft}
                onDismiss={() => setOutcome(null)}
              />
            </div>

            <div className={selectedCustomerId !== null ? "hidden lg:block" : "block"}>
              <RecentActivityCard
                todayEntries={todayEntries}
                customers={customers}
                onSelectCustomer={setSelectedCustomerId}
                showLatestFeature={outcome?.kind !== "saved"}
              />
            </div>
          </div>

          <div className="lg:sticky lg:top-6 lg:col-span-5">
            <CustomerLedgerView
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              selectedTimeline={selectedTimeline}
              onSelectCustomer={setSelectedCustomerId}
              onDeleteEntry={handleDeleteOrUndoEntry}
              onUpdateEntry={handleUpdateEntry}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
