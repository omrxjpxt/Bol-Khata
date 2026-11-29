"use client";

import { useState } from "react";
import { formatRupees } from "@/lib/format";
import {
  DIRECTION_CONFLICT_TITLE,
  type CustomerSummary,
  type DraftInput,
  type LedgerEntry,
  type LedgerState,
  type ParsedTransactionResult,
  type PaymentMethod,
  type TransactionIntent,
  validateDraft,
} from "@/lib/ledger";

export type CaptureOutcome =
  | {
      kind: "saved";
      entry: LedgerEntry;
      customerNote: string;
      previousBalance: number;
      newBalance: number;
    }
  | {
      kind: "balance_query";
      result: ParsedTransactionResult;
      customer: CustomerSummary;
    }
  | {
      kind: "draft";
      id: string;
      result: ParsedTransactionResult;
    }
  | {
      kind: "undone";
      transcript: string;
      customerName: string;
    };

interface ResultDraftCardProps {
  outcome: CaptureOutcome | null;
  state: LedgerState;
  customers: CustomerSummary[];
  onUndoSaved: (entryId: string) => void;
  onSelectCandidate: (
    result: ParsedTransactionResult,
    customerId: string
  ) => void;
  onApproveNewCustomer: (
    draftId: string,
    result: ParsedTransactionResult
  ) => void;
  onConfirmPendingTransaction: (result: ParsedTransactionResult) => void;
  onResolveDirectionConflict: (
    result: ParsedTransactionResult,
    direction: "repayment" | "credit_sale"
  ) => void;
  onCommitEditedDraft: (
    draft: DraftInput,
    options?: {
      confirmOverpayment?: boolean;
      confirmOverLimit?: boolean;
    }
  ) => void;
  onDismiss: () => void;
}

function formatPaymentMethod(method: PaymentMethod): string {
  if (method === "upi") return "UPI";
  if (method === "cash") return "Cash";
  return "Unspecified";
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

interface InlineDraftEditorProps {
  result: ParsedTransactionResult;
  state: LedgerState;
  customers: CustomerSummary[];
  onCommit: (
    draft: DraftInput,
    options?: {
      confirmOverpayment?: boolean;
      confirmOverLimit?: boolean;
    }
  ) => void;
  onCancel: () => void;
}

function InlineDraftEditor({
  result,
  state,
  customers,
  onCommit,
  onCancel,
}: InlineDraftEditorProps) {
  const [customerId, setCustomerId] = useState<string>(
    result.customerId ?? ""
  );
  const [intent, setIntent] = useState<"credit_sale" | "repayment">(
    result.intent === "repayment" ? "repayment" : "credit_sale"
  );
  const [totalText, setTotalText] = useState<string>(
    result.total !== null
      ? String(result.total)
      : result.directionConflict && result.conflictAmount !== null
        ? String(result.conflictAmount)
        : ""
  );
  const [paidText, setPaidText] = useState<string>(
    result.paid !== null
      ? String(result.paid)
      : result.directionConflict && result.conflictAmount !== null
        ? String(result.conflictAmount)
        : "0"
  );
  const [remainingText, setRemainingText] = useState<string>(
    result.remaining !== null ? String(result.remaining) : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    result.paymentMethod
  );
  const [buyerNote, setBuyerNote] = useState<string>(result.buyerNote ?? "");

  const draft: DraftInput = {
    transcript: result.transcript,
    intent: intent as TransactionIntent,
    customerId: customerId || null,
    customerName:
      customers.find((c) => c.id === customerId)?.name ?? result.customerName,
    buyerNote: buyerNote.trim() || null,
    total: intent === "credit_sale" ? parseOptionalNumber(totalText) : null,
    paid: parseOptionalNumber(paidText),
    paymentMethod,
    remaining:
      intent === "credit_sale" ? parseOptionalNumber(remainingText) : 0,
  };

  const liveValidation = validateDraft(draft, state);

  const handleAutoBalanceRemaining = () => {
    const t = parseOptionalNumber(totalText);
    const p = parseOptionalNumber(paidText) ?? 0;
    if (t !== null && t >= p) {
      setRemainingText(String(Math.round((t - p) * 100) / 100));
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-amber-300 bg-white p-3">
      <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-stone-700">
        Edit &amp; Fix Draft Fields
      </p>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="draft-customer"
            className="mb-1 block text-xs font-semibold text-stone-700"
          >
            Customer
          </label>
          <select
            id="draft-customer"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-medium text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
          >
            <option value="">-- Select Customer --</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.note}) — {formatRupees(c.currentBalance)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="draft-intent"
            className="mb-1 block text-xs font-semibold text-stone-700"
          >
            Entry Type
          </label>
          <select
            id="draft-intent"
            value={intent}
            onChange={(e) =>
              setIntent(
                e.target.value === "repayment" ? "repayment" : "credit_sale"
              )
            }
            className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-medium text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
          >
            <option value="credit_sale">Credit Sale (Udhaar)</option>
            <option value="repayment">Repayment (Jama)</option>
          </select>
        </div>

        {intent === "credit_sale" && (
          <div>
            <label
              htmlFor="draft-total"
              className="mb-1 block text-xs font-semibold text-stone-700"
            >
              Total Bill (₹)
            </label>
            <input
              id="draft-total"
              type="number"
              min="0"
              step="1"
              value={totalText}
              onChange={(e) => setTotalText(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-semibold text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="draft-paid"
            className="mb-1 block text-xs font-semibold text-stone-700"
          >
            {intent === "credit_sale" ? "Paid Now (₹)" : "Repayment Paid (₹)"}
          </label>
          <input
            id="draft-paid"
            type="number"
            min="0"
            step="1"
            value={paidText}
            onChange={(e) => setPaidText(e.target.value)}
            className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-semibold text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
          />
        </div>

        {intent === "credit_sale" && (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="draft-remaining"
                className="text-xs font-semibold text-stone-700"
              >
                Remaining Udhaar (₹)
              </label>
              <button
                type="button"
                onClick={handleAutoBalanceRemaining}
                className="text-[11px] font-bold text-orange-700 underline hover:text-orange-900"
              >
                Set Total − Paid
              </button>
            </div>
            <input
              id="draft-remaining"
              type="number"
              min="0"
              step="1"
              value={remainingText}
              onChange={(e) => setRemainingText(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-semibold text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="draft-method"
            className="mb-1 block text-xs font-semibold text-stone-700"
          >
            Payment Method
          </label>
          <select
            id="draft-method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-medium text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
          >
            <option value="unspecified">Unspecified</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="draft-buyer-note"
            className="mb-1 block text-xs font-semibold text-stone-700"
          >
            Proxy Buyer Note (optional)
          </label>
          <input
            id="draft-buyer-note"
            type="text"
            value={buyerNote}
            onChange={(e) => setBuyerNote(e.target.value)}
            placeholder="e.g. beta, beti"
            className="min-h-[42px] w-full rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-sm font-medium text-stone-900 focus:border-orange-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Live validation summary */}
      {liveValidation.issues.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs font-medium text-red-700">
          {liveValidation.issues.map((issue) => (
            <li key={issue}>• {issue}</li>
          ))}
        </ul>
      )}

      {liveValidation.status === "valid" &&
        liveValidation.previousBalance !== null &&
        liveValidation.projectedBalance !== null && (
          <p className="mt-2.5 text-xs font-semibold text-emerald-800">
            Ready to save: {formatRupees(liveValidation.previousBalance)} →{" "}
            {formatRupees(liveValidation.projectedBalance)}
          </p>
        )}

      <div className="mt-3 flex flex-wrap gap-2">
        {liveValidation.status === "needs_confirmation" ? (
          <>
            <button
              type="button"
              onClick={() =>
                onCommit(draft, {
                  confirmOverpayment: liveValidation.canConfirmOverpayment,
                  confirmOverLimit: liveValidation.requiresLimitConfirmation,
                })
              }
              className="min-h-[42px] rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800"
            >
              Confirm and Save
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 hover:bg-stone-50"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={liveValidation.status !== "valid"}
            onClick={() => onCommit(draft)}
            className="min-h-[42px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            Save Entry
          </button>
        )}
      </div>
    </div>
  );
}

export function ResultDraftCard({
  outcome,
  state,
  customers,
  onUndoSaved,
  onSelectCandidate,
  onApproveNewCustomer,
  onConfirmPendingTransaction,
  onResolveDirectionConflict,
  onCommitEditedDraft,
  onDismiss,
}: ResultDraftCardProps) {
  const [editorOpenForDraftId, setEditorOpenForDraftId] = useState<
    string | null
  >(null);

  if (!outcome) {
    return null;
  }

  if (outcome.kind === "undone") {
    return (
      <section
        aria-label="Entry Undone"
        className="rounded-2xl border border-stone-300 bg-stone-100 p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded-full bg-stone-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              Undone
            </span>
            <p className="mt-1.5 text-sm font-semibold text-stone-900">
              Removed entry for {outcome.customerName} and restored balance.
            </p>
            <p className="mt-1 text-xs text-stone-600">
              &ldquo;{outcome.transcript}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            Dismiss
          </button>
        </div>
      </section>
    );
  }

  if (outcome.kind === "saved") {
    const { entry, customerNote, previousBalance, newBalance } = outcome;
    const isRepayment = entry.intent === "repayment";

    return (
      <section
        aria-label="Saved Ledger Entry"
        className="rounded-2xl border-2 border-emerald-600 bg-emerald-50/70 p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                Saved
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-stone-800 ring-1 ring-stone-300">
                {isRepayment ? "Repayment" : "Credit Sale"}
              </span>
              {entry.buyerNote && (
                <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-orange-900">
                  Proxy: {entry.buyerNote}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-extrabold text-stone-900">
              {entry.customerName}{" "}
              <span className="text-sm font-medium text-stone-600">
                ({customerNote})
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onUndoSaved(entry.id)}
            className="min-h-[40px] shrink-0 rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-bold text-red-700 shadow-xs transition hover:bg-red-50"
          >
            Undo
          </button>
        </div>

        <p className="mt-2 rounded-lg bg-white/90 px-3 py-1.5 text-xs font-medium text-stone-700 ring-1 ring-emerald-200">
          Transcript: &ldquo;{entry.transcript}&rdquo;
        </p>

        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          {!isRepayment && (
            <div className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
              <dt className="font-medium text-stone-500">Total</dt>
              <dd className="mt-0.5 text-sm font-extrabold text-stone-900">
                {formatRupees(entry.total ?? 0)}
              </dd>
            </div>
          )}
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
            <dt className="font-medium text-stone-500">Paid</dt>
            <dd className="mt-0.5 text-sm font-extrabold text-emerald-700">
              {formatRupees(entry.paid)}
            </dd>
          </div>
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
            <dt className="font-medium text-stone-500">Method</dt>
            <dd className="mt-0.5 text-sm font-bold text-stone-900">
              {formatPaymentMethod(entry.paymentMethod)}
            </dd>
          </div>
          {!isRepayment && (
            <div className="rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
              <dt className="font-medium text-stone-500">Udhaar Added</dt>
              <dd className="mt-0.5 text-sm font-extrabold text-red-700">
                +{formatRupees(entry.remaining)}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-3 flex items-center justify-between rounded-xl bg-stone-900 px-3.5 py-2.5 text-white">
          <span className="text-xs font-semibold text-stone-300">
            Balance Update
          </span>
          <span className="text-sm font-extrabold">
            {formatRupees(previousBalance)} → {formatRupees(newBalance)}
          </span>
        </div>
      </section>
    );
  }

  if (outcome.kind === "balance_query") {
    const { result, customer } = outcome;
    return (
      <section
        aria-label="Balance Query Result"
        className="rounded-2xl border-2 border-sky-600 bg-sky-50/70 p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="rounded-full bg-sky-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              Balance Lookup • On Screen Only
            </span>
            <h2 className="mt-2 text-lg font-extrabold text-stone-900">
              {customer.name}{" "}
              <span className="text-sm font-medium text-stone-600">
                ({customer.note})
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            Close
          </button>
        </div>

        <p className="mt-2 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-stone-700 ring-1 ring-sky-200">
          Transcript: &ldquo;{result.transcript}&rdquo;
        </p>

        <div className="mt-3 flex items-baseline justify-between rounded-xl bg-white px-4 py-3 ring-1 ring-sky-300">
          <div>
            <p className="text-xs font-semibold text-stone-600">
              Current Outstanding Balance
            </p>
            <p className="text-[11px] text-stone-500">
              Last entry: {customer.effectiveLastEntry} • No entry saved
            </p>
          </div>
          <p className="text-2xl font-black text-stone-900">
            {formatRupees(customer.currentBalance)}
          </p>
        </div>
      </section>
    );
  }

  // Draft (Not Saved): ambiguous, needs_confirmation, or invalid
  const { result } = outcome;
  const isAmbiguous = result.candidates.length > 1;
  const isUnknownCustomerDraft =
    result.canAddNewCustomer && Boolean(result.newCustomerPrompt);
  const isDirectionConflictDraft =
    result.directionConflict && result.conflictAmount !== null;
  const showDirectionConflictPrompt =
    isDirectionConflictDraft &&
    !isAmbiguous &&
    !isUnknownCustomerDraft &&
    result.status === "needs_confirmation";
  const visibleIssues = showDirectionConflictPrompt
    ? result.issues.filter((issue) => issue !== DIRECTION_CONFLICT_TITLE)
    : result.issues;
  const isEditorToggled = editorOpenForDraftId === outcome.id;
  const showInlineEditor =
    result.intent !== "balance_query" &&
    ((result.status === "invalid" && !isUnknownCustomerDraft) ||
      isEditorToggled);

  return (
    <section
      aria-label="Unsaved Draft"
      className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
            Draft (Not Saved)
          </span>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-stone-800 ring-1 ring-amber-300">
            {result.intent === "balance_query"
              ? "Balance Query"
              : result.intent === "repayment"
                ? "Repayment"
                : result.intent === "credit_sale"
                  ? "Credit Sale"
                  : "Needs Clarification"}
          </span>
          {result.buyerNote && (
            <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-orange-900">
              Proxy: {result.buyerNote}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold text-stone-600 hover:text-stone-900"
        >
          Discard
        </button>
      </div>

      <p className="mt-2 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-stone-800 ring-1 ring-amber-200">
        Transcript: &ldquo;{result.transcript}&rdquo;
      </p>

      {/* Extracted preview when amounts exist */}
      {(result.total !== null ||
        result.paid !== null ||
        result.remaining !== null ||
        isDirectionConflictDraft) && (
        <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
          {isDirectionConflictDraft &&
            result.total === null &&
            result.paid === null &&
            result.conflictAmount !== null && (
              <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-800 ring-1 ring-amber-200">
                Amount: {formatRupees(result.conflictAmount)}
                {result.paymentMethod !== "unspecified"
                  ? ` (${formatPaymentMethod(result.paymentMethod)})`
                  : ""}
              </span>
            )}
          {result.total !== null && (
            <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-800 ring-1 ring-amber-200">
              Total: {formatRupees(result.total)}
            </span>
          )}
          {result.paid !== null && (
            <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-800 ring-1 ring-amber-200">
              Paid: {formatRupees(result.paid)} ({formatPaymentMethod(result.paymentMethod)})
            </span>
          )}
          {result.remaining !== null && result.intent === "credit_sale" && (
            <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-800 ring-1 ring-amber-200">
              Remaining: {formatRupees(result.remaining)}
            </span>
          )}
        </div>
      )}

      {/* Issues explaining what needs fixing */}
      {visibleIssues.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs font-semibold text-amber-950">
          {visibleIssues.map((issue) => (
            <li key={issue}>• {issue}</li>
          ))}
        </ul>
      )}

      {/* Tappable candidate selector for ambiguous customer matches */}
      {isAmbiguous && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-bold text-stone-800">
            {result.intent === "balance_query"
              ? "Tap which customer balance to view:"
              : "Tap the correct customer to resolve:"}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {result.candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onSelectCandidate(result, candidate.id)}
                className="flex min-h-[56px] items-center justify-between rounded-xl border-2 border-amber-400 bg-white px-3.5 py-2.5 text-left transition hover:border-orange-600 hover:bg-orange-50 active:scale-[0.99]"
              >
                <div>
                  <p className="text-sm font-extrabold text-stone-900">
                    {candidate.name}
                  </p>
                  <p className="text-xs font-medium text-stone-600">
                    {candidate.note} • {candidate.lastEntry}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-black text-stone-900">
                    {formatRupees(candidate.currentBalance)}
                  </p>
                  <p className="text-[10px] font-bold uppercase text-orange-700">
                    Select
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Unknown customer creation confirmation */}
      {isUnknownCustomerDraft && result.newCustomerPrompt && (
        <div className="mt-3 rounded-xl border-2 border-orange-300 bg-white p-3">
          <p className="text-sm font-extrabold text-stone-900">
            {result.newCustomerPrompt}
          </p>
          <p className="mt-0.5 text-xs text-stone-600">
            New customer will start with ₹0 opening balance and this entry will
            be revalidated before saving.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onApproveNewCustomer(outcome.id, result)}
              className="min-h-[44px] rounded-xl bg-orange-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-orange-800"
            >
              Yes, Add Customer
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 transition hover:bg-stone-50"
            >
              No, Cancel
            </button>
          </div>
        </div>
      )}

      {/* Conflicting credit vs repayment direction prompt */}
      {showDirectionConflictPrompt && result.conflictAmount !== null && (
        <div className="mt-3 rounded-xl border-2 border-orange-300 bg-white p-3">
          <p className="text-sm font-extrabold text-stone-900">
            {DIRECTION_CONFLICT_TITLE}
          </p>
          <p className="mt-0.5 text-xs text-stone-600">
            Choose whether {result.customerName ?? "the customer"} paid{" "}
            {formatRupees(result.conflictAmount)} or took new udhaar.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onResolveDirectionConflict(result, "repayment")}
              className="min-h-[52px] rounded-xl bg-emerald-700 px-4 py-3 text-left text-sm font-bold text-white transition hover:bg-emerald-800 active:scale-[0.99]"
            >
              Payment received (reduce balance)
            </button>
            <button
              type="button"
              onClick={() => onResolveDirectionConflict(result, "credit_sale")}
              className="min-h-[52px] rounded-xl bg-orange-700 px-4 py-3 text-left text-sm font-bold text-white transition hover:bg-orange-800 active:scale-[0.99]"
            >
              New udhaar (increase balance)
            </button>
          </div>
        </div>
      )}

      {/* Explicit confirmation for above-limit, overpayment, low-confidence, or inferred-udhaar drafts */}
      {result.status === "needs_confirmation" &&
        !isDirectionConflictDraft &&
        (result.requiresLimitConfirmation ||
          result.canConfirmOverpayment ||
          result.lowConfidence ||
          result.inferredUdhaar) && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onConfirmPendingTransaction(result)}
              className="min-h-[44px] rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-800"
            >
              {result.intent === "balance_query"
                ? "Confirm and View Balance"
                : "Confirm and Save"}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-800 transition hover:bg-stone-50"
            >
              Cancel
            </button>
            {result.intent !== "balance_query" && (
              <button
                type="button"
                onClick={() =>
                  setEditorOpenForDraftId(isEditorToggled ? null : outcome.id)
                }
                className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
              >
                {showInlineEditor ? "Hide Editor" : "Edit Amount"}
              </button>
            )}
          </div>
        )}

      {/* Toggle editor when ambiguous non-query, unknown customer, or conflicting direction */}
      {(isAmbiguous || isUnknownCustomerDraft || showDirectionConflictPrompt) &&
        result.intent !== "balance_query" && (
          <div className="mt-2.5">
            <button
              type="button"
              onClick={() =>
                setEditorOpenForDraftId(isEditorToggled ? null : outcome.id)
              }
              className="text-xs font-bold text-amber-900 underline hover:text-stone-900"
            >
              {isEditorToggled
                ? "Hide field editor"
                : isUnknownCustomerDraft
                  ? "Select an existing customer instead"
                  : "Edit amounts manually"}
            </button>
          </div>
        )}

      {showInlineEditor && (
        <InlineDraftEditor
          key={outcome.id}
          result={result}
          state={state}
          customers={customers}
          onCommit={onCommitEditedDraft}
          onCancel={onDismiss}
        />
      )}
    </section>
  );
}
