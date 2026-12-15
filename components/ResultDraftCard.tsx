"use client";

import { useState } from "react";
import { CustomerAvatar } from "@/components/CustomerAvatar";
import { DraftInlineEditor } from "@/components/DraftInlineEditor";
import { formatRupees } from "@/lib/format";
import {
  DIRECTION_CONFLICT_TITLE,
  type CustomerSummary,
  type DraftInput,
  type LedgerEntry,
  type LedgerState,
  type ParsedTransactionResult,
  type PaymentMethod,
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
        className="bk-card-in rounded-2xl border border-[#DFE3D8] border-l-4 border-l-[#526254] bg-[#FDFCF8] p-4 shadow-xs sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-md bg-[#E5ECD8] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#18221D]">
              Undone
            </span>
            <p className="mt-2 text-sm font-bold text-[#18221D]">
              Removed entry for {outcome.customerName} and restored balance.
            </p>
            <p className="mt-1 font-devanagari text-xs font-medium text-[#526254]">
              &ldquo;{outcome.transcript}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] shrink-0 rounded-lg px-2.5 text-xs font-bold text-[#526254] transition hover:bg-[#E5ECD8]/60 hover:text-[#18221D]"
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
        className="bk-card-in rounded-2xl border border-[#BCE3D3] border-l-4 border-l-[#0F6B4E] bg-[#FDFCF8] p-4 shadow-[0_8px_24px_-16px_rgba(15,107,78,0.3)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#0F6B4E] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-white">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-3 w-3"
                >
                  <path
                    d="M3.5 8.2L6.5 11.2L12.5 5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Saved
              </span>
              <span className="rounded-md bg-[#EDF8F3] px-2.5 py-0.5 text-[11px] font-bold text-[#0F6B4E] ring-1 ring-[#BCE3D3]">
                {isRepayment ? "Repayment" : "Credit Sale"}
              </span>
              {entry.buyerNote && (
                <span className="rounded-md bg-[#F5F3EB] px-2.5 py-0.5 text-[11px] font-semibold text-[#526254] ring-1 ring-[#DFE3D8]">
                  Proxy: {entry.buyerNote}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-2.5">
              <CustomerAvatar
                id={entry.customerId}
                name={entry.customerName}
                size="sm"
              />
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-[#18221D]">
                  {entry.customerName}
                </h2>
                {customerNote && (
                  <p className="text-xs font-medium text-[#526254]">
                    {customerNote}
                  </p>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onUndoSaved(entry.id)}
            className="min-h-[44px] shrink-0 rounded-xl border border-[#F3CEC8] bg-[#FEF2F0] px-4 py-2 text-xs font-bold text-[#B42318] transition hover:border-[#B42318]/40 hover:bg-[#FDE5E1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B42318]/30"
          >
            Undo
          </button>
        </div>

        <p className="mt-3 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/75 px-3 py-2 font-devanagari text-xs font-medium text-[#18221D]">
          <span className="font-bold text-[#526254]">Transcript: </span>
          &ldquo;{entry.transcript}&rdquo;
        </p>

        <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          {!isRepayment && (
            <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/50 px-3 py-2.5">
              <dt className="font-semibold text-[#526254]">Total</dt>
              <dd className="bk-nums mt-0.5 font-display text-base font-bold text-[#18221D]">
                {formatRupees(entry.total ?? 0)}
              </dd>
            </div>
          )}
          <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/50 px-3 py-2.5">
            <dt className="font-semibold text-[#526254]">Paid</dt>
            <dd className="bk-nums mt-0.5 font-display text-base font-bold text-[#0F6B4E]">
              {formatRupees(entry.paid)}
            </dd>
          </div>
          <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/50 px-3 py-2.5">
            <dt className="font-semibold text-[#526254]">Method</dt>
            <dd className="mt-0.5 font-display text-sm font-bold text-[#18221D]">
              {formatPaymentMethod(entry.paymentMethod)}
            </dd>
          </div>
          {!isRepayment && (
            <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/50 px-3 py-2.5">
              <dt className="font-semibold text-[#526254]">Udhaar Added</dt>
              <dd className="bk-nums mt-0.5 font-display text-base font-bold text-[#B42318]">
                +{formatRupees(entry.remaining)}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-3 flex items-center justify-between rounded-xl bg-[#102D24] px-4 py-3 text-[#FDFCF8]">
          <span className="text-xs font-semibold text-[#B8CCB9]">
            Balance Update
          </span>
          <span className="bk-nums font-display text-sm font-bold tracking-tight text-[#D4EF9C] sm:text-base">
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
        className="bk-card-in rounded-2xl border border-[#BFD8E6] border-l-4 border-l-[#1D5B79] bg-[#FDFCF8] p-4 shadow-[0_8px_24px_-16px_rgba(29,91,121,0.28)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#1D5B79] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-white">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className="h-3 w-3"
              >
                <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8Z" />
                <circle cx="8" cy="8" r="1.75" />
              </svg>
              Balance Lookup • On Screen Only
            </span>
            <div className="mt-2.5 flex items-center gap-2.5">
              <CustomerAvatar
                id={customer.id}
                name={customer.name}
                size="sm"
              />
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-[#18221D]">
                  {customer.name}
                </h2>
                <p className="text-xs font-medium text-[#526254]">
                  {customer.note}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] shrink-0 rounded-lg px-2.5 text-xs font-bold text-[#526254] transition hover:bg-[#F1F7FA] hover:text-[#18221D]"
          >
            Close
          </button>
        </div>

        <p className="mt-3 rounded-xl border border-[#BFD8E6]/70 bg-[#F1F7FA]/75 px-3 py-2 font-devanagari text-xs font-medium text-[#18221D]">
          <span className="font-bold text-[#1D5B79]">Transcript: </span>
          &ldquo;{result.transcript}&rdquo;
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFD8E6] bg-[#F1F7FA] px-4 py-3.5">
          <div>
            <p className="text-xs font-bold text-[#18221D]">
              Current Outstanding Balance
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-[#1D5B79]">
              Last entry: {customer.effectiveLastEntry} • No entry saved
            </p>
          </div>
          <p className="bk-nums font-display text-2xl font-bold tracking-tight text-[#102D24] sm:text-3xl">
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

  const hasStructuredAmounts =
    result.total !== null ||
    result.paid !== null ||
    result.remaining !== null ||
    isDirectionConflictDraft;

  return (
    <section
      aria-label="Unsaved Draft"
      className="bk-card-in rounded-2xl border border-[#E6C27A] border-l-4 border-l-[#9A5B08] bg-[#FDFCF8] p-4 shadow-[0_10px_28px_-18px_rgba(154,91,8,0.32)] sm:p-5"
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#9A5B08] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-white">
            Draft (Not Saved)
          </span>
          <span className="rounded-md bg-[#FFF9EC] px-2.5 py-0.5 text-[11px] font-bold text-[#7A4405] ring-1 ring-[#E6C27A]">
            {result.intent === "balance_query"
              ? "Balance Query"
              : result.intent === "repayment"
                ? "Repayment"
                : result.intent === "credit_sale"
                  ? "Credit Sale"
                  : "Needs Clarification"}
          </span>
          {result.buyerNote && (
            <span className="rounded-md bg-[#F5F3EB] px-2.5 py-0.5 text-[11px] font-semibold text-[#526254] ring-1 ring-[#DFE3D8]">
              Proxy: {result.buyerNote}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[38px] shrink-0 rounded-lg px-2.5 text-xs font-bold text-[#526254] transition hover:bg-[#FFF9EC] hover:text-[#18221D]"
        >
          Discard
        </button>
      </div>

      {/* Spoken / Typed Transcript Quote */}
      <p className="mt-3 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/80 px-3.5 py-2 font-devanagari text-xs font-medium text-[#18221D]">
        <span className="font-bold text-[#526254]">Transcript: </span>
        &ldquo;{result.transcript}&rdquo;
      </p>

      {/* Interpreted Amount Breakdown */}
      {hasStructuredAmounts && (
        <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {isDirectionConflictDraft &&
            result.total === null &&
            result.paid === null &&
            result.conflictAmount !== null && (
              <div className="rounded-xl border border-[#E6C27A]/70 bg-[#FFF9EC] px-3 py-2.5 sm:col-span-3">
                <dt className="text-[11px] font-semibold text-[#7A4405]">
                  Interpreted Amount
                  {result.paymentMethod !== "unspecified"
                    ? ` (${formatPaymentMethod(result.paymentMethod)})`
                    : ""}
                </dt>
                <dd className="bk-nums mt-0.5 font-display text-xl font-bold text-[#18221D]">
                  {formatRupees(result.conflictAmount)}
                </dd>
              </div>
            )}
          {result.total !== null && (
            <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/55 px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-[#526254]">
                Total amount
              </dt>
              <dd className="bk-nums mt-0.5 font-display text-lg font-bold text-[#18221D]">
                {formatRupees(result.total)}
              </dd>
            </div>
          )}
          {result.paid !== null && (
            <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/55 px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-[#526254]">
                Paid ({formatPaymentMethod(result.paymentMethod)})
              </dt>
              <dd className="bk-nums mt-0.5 font-display text-lg font-bold text-[#0F6B4E]">
                {formatRupees(result.paid)}
              </dd>
            </div>
          )}
          {result.remaining !== null && result.intent === "credit_sale" && (
            <div className="rounded-xl border border-[#E6C27A]/80 bg-[#FFF9EC] px-3 py-2.5">
              <dt className="text-[11px] font-semibold text-[#7A4405]">
                Remaining udhaar
              </dt>
              <dd className="bk-nums mt-0.5 font-display text-lg font-bold text-[#B42318]">
                {formatRupees(result.remaining)}
              </dd>
            </div>
          )}
        </dl>
      )}

      {/* Validation & Gate Notices */}
      {visibleIssues.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl border border-[#E6C27A] bg-[#FFF9EC] px-3.5 py-2.5 text-xs font-semibold text-[#7A4405]">
          {visibleIssues.map((issue) => (
            <li key={issue}>• {issue}</li>
          ))}
        </ul>
      )}

      {/* Customer Disambiguation Gate */}
      {isAmbiguous && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.06em] text-[#526254]">
            {result.intent === "balance_query"
              ? "Select customer account to view balance"
              : "Select the matching customer account"}
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {result.candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onSelectCandidate(result, candidate.id)}
                className="group flex min-h-[64px] items-center justify-between gap-3 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/65 px-3.5 py-3 text-left transition hover:border-[#22533D] hover:bg-[#E5ECD8]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/35 active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <CustomerAvatar
                    id={candidate.id}
                    name={candidate.name}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#18221D]">
                      {candidate.name}
                    </p>
                    <p className="truncate text-xs font-medium text-[#526254]">
                      {candidate.note} • {candidate.lastEntry}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="bk-nums font-display text-sm font-bold text-[#18221D]">
                    {formatRupees(candidate.currentBalance)}
                  </p>
                  <p className="text-[11px] font-bold text-[#22533D] group-hover:underline">
                    Select →
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Unknown Customer Creation Gate */}
      {isUnknownCustomerDraft && result.newCustomerPrompt && (
        <div className="mt-4 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/70 p-3.5">
          <p className="font-display text-sm font-bold text-[#18221D]">
            {result.newCustomerPrompt}
          </p>
          <p className="mt-1 text-xs text-[#526254]">
            New customer will start with ₹0 opening balance and this entry will
            be revalidated before saving.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onApproveNewCustomer(outcome.id, result)}
              className="min-h-[44px] rounded-xl bg-[#102D24] px-4 py-2 text-xs font-bold text-[#D4EF9C] transition hover:bg-[#22533D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102D24]/40"
            >
              Yes, Add Customer
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-4 py-2 text-xs font-bold text-[#18221D] transition hover:bg-[#E5ECD8]/50"
            >
              No, Cancel
            </button>
          </div>
        </div>
      )}

      {/* Conflicting Credit vs Repayment Direction Prompt */}
      {showDirectionConflictPrompt && result.conflictAmount !== null && (
        <div className="mt-4 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/70 p-3.5">
          <p className="font-display text-sm font-bold text-[#18221D]">
            {DIRECTION_CONFLICT_TITLE}
          </p>
          <p className="mt-1 text-xs text-[#526254]">
            Choose whether {result.customerName ?? "the customer"} paid{" "}
            <span className="bk-nums font-bold text-[#18221D]">
              {formatRupees(result.conflictAmount)}
            </span>{" "}
            or took new udhaar.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onResolveDirectionConflict(result, "repayment")}
              className="min-h-[52px] rounded-xl bg-[#0F6B4E] px-4 py-3 text-left text-xs font-bold text-white transition hover:bg-[#0B573F] active:scale-[0.99] sm:text-sm"
            >
              Payment received (reduce balance)
            </button>
            <button
              type="button"
              onClick={() => onResolveDirectionConflict(result, "credit_sale")}
              className="min-h-[52px] rounded-xl bg-[#B42318] px-4 py-3 text-left text-xs font-bold text-white transition hover:bg-[#961D14] active:scale-[0.99] sm:text-sm"
            >
              New udhaar (increase balance)
            </button>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Controls (Above Limit, Overpayment, Low Confidence, Inferred Udhaar) */}
      {result.status === "needs_confirmation" &&
        !isDirectionConflictDraft &&
        (result.requiresLimitConfirmation ||
          result.canConfirmOverpayment ||
          result.lowConfidence ||
          result.inferredUdhaar) && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onConfirmPendingTransaction(result)}
              className="min-h-[44px] rounded-xl bg-[#102D24] px-4 py-2 text-xs font-bold text-[#D4EF9C] transition hover:bg-[#22533D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102D24]/40"
            >
              {result.intent === "balance_query"
                ? "Confirm and View Balance"
                : "Confirm and Save"}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-4 py-2 text-xs font-bold text-[#18221D] transition hover:bg-[#F5F3EB]"
            >
              Cancel
            </button>
            {result.intent !== "balance_query" && (
              <button
                type="button"
                onClick={() =>
                  setEditorOpenForDraftId(isEditorToggled ? null : outcome.id)
                }
                className="min-h-[44px] rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/70 px-3.5 py-2 text-xs font-bold text-[#18221D] transition hover:bg-[#E5ECD8]/60"
              >
                {showInlineEditor ? "Hide Editor" : "Edit Amount"}
              </button>
            )}
          </div>
        )}

      {/* Toggle Inline Editor on Ambiguous / Unknown / Conflict Drafts */}
      {(isAmbiguous || isUnknownCustomerDraft || showDirectionConflictPrompt) &&
        result.intent !== "balance_query" && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() =>
                setEditorOpenForDraftId(isEditorToggled ? null : outcome.id)
              }
              className="min-h-[36px] text-xs font-bold text-[#22533D] underline underline-offset-2 transition hover:text-[#102D24]"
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
        <DraftInlineEditor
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
