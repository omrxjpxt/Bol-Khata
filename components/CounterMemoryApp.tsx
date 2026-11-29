"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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

  return (
    <div className="min-h-screen pb-10">
      {/* Top Bar & Summary Strip */}
      <header className="border-b border-stone-300 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 text-sm font-black text-white shadow-xs">
                BK
              </div>
              <div>
                <h1 className="text-lg font-black leading-tight tracking-tight text-stone-900">
                  BolKhata
                </h1>
                <p className="text-[11px] font-semibold text-stone-600">
                  Local khata • Screen-only balances
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetDemoData}
              className="rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
            >
              Reset Demo
            </button>
          </div>

          {/* 3 Compact Summary Stats */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-stone-200 bg-orange-50/70 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-600">
                Total Udhaar
              </p>
              <p className="mt-0.5 text-base font-black text-red-700 sm:text-lg">
                {formatRupees(totalOutstanding)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-600">
                Customers
              </p>
              <p className="mt-0.5 text-base font-black text-stone-900 sm:text-lg">
                {customers.length}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-600">
                Today&apos;s Entries
              </p>
              <p className="mt-0.5 text-base font-black text-stone-900 sm:text-lg">
                {todayEntriesCount}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <CapturePanel
          key={resetCounter}
          onSubmitTranscript={handleSubmitTranscript}
          onSubmitSpeechAlternatives={handleSubmitSpeechAlternatives}
        />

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

        {selectedCustomerId === null && (
          <RecentActivityCard
            todayEntries={todayEntries}
            customers={customers}
            onSelectCustomer={setSelectedCustomerId}
          />
        )}

        <CustomerLedgerView
          customers={customers}
          selectedCustomerId={selectedCustomerId}
          selectedTimeline={selectedTimeline}
          onSelectCustomer={setSelectedCustomerId}
          onDeleteEntry={handleDeleteOrUndoEntry}
          onUpdateEntry={handleUpdateEntry}
        />
      </main>
    </div>
  );
}
