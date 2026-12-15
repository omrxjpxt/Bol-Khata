"use client";

import { useState } from "react";
import { formatRupees } from "@/lib/format";
import {
  type CustomerSummary,
  type DraftInput,
  type LedgerState,
  type ParsedTransactionResult,
  type PaymentMethod,
  type TransactionIntent,
  validateDraft,
} from "@/lib/ledger";

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

interface DraftInlineEditorProps {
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

export function DraftInlineEditor({
  result,
  state,
  customers,
  onCommit,
  onCancel,
}: DraftInlineEditorProps) {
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

  const fieldClasses =
    "min-h-[44px] w-full rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/70 px-3 text-sm font-semibold text-[#18221D] transition focus:border-[#22533D] focus:bg-[#FDFCF8] focus:outline-none focus:ring-2 focus:ring-[#22533D]/20";

  return (
    <div className="mt-4 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/65 p-3.5 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#526254]">
          Edit &amp; Fix Draft Fields
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="draft-customer"
            className="mb-1 block text-xs font-semibold text-[#18221D]"
          >
            Customer
          </label>
          <select
            id="draft-customer"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className={fieldClasses}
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
            className="mb-1 block text-xs font-semibold text-[#18221D]"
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
            className={fieldClasses}
          >
            <option value="credit_sale">Credit Sale (Udhaar)</option>
            <option value="repayment">Repayment (Jama)</option>
          </select>
        </div>

        {intent === "credit_sale" && (
          <div>
            <label
              htmlFor="draft-total"
              className="mb-1 block text-xs font-semibold text-[#18221D]"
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
              className={`${fieldClasses} bk-nums`}
            />
          </div>
        )}

        <div>
          <label
            htmlFor="draft-paid"
            className="mb-1 block text-xs font-semibold text-[#18221D]"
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
            className={`${fieldClasses} bk-nums`}
          />
        </div>

        {intent === "credit_sale" && (
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="draft-remaining"
                className="text-xs font-semibold text-[#18221D]"
              >
                Remaining Udhaar (₹)
              </label>
              <button
                type="button"
                onClick={handleAutoBalanceRemaining}
                className="text-[11px] font-bold text-[#22533D] underline underline-offset-2 hover:text-[#102D24]"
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
              className={`${fieldClasses} bk-nums`}
            />
          </div>
        )}

        <div>
          <label
            htmlFor="draft-method"
            className="mb-1 block text-xs font-semibold text-[#18221D]"
          >
            Payment Method
          </label>
          <select
            id="draft-method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className={fieldClasses}
          >
            <option value="unspecified">Unspecified</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="draft-buyer-note"
            className="mb-1 block text-xs font-semibold text-[#18221D]"
          >
            Proxy Buyer Note (optional)
          </label>
          <input
            id="draft-buyer-note"
            type="text"
            value={buyerNote}
            onChange={(e) => setBuyerNote(e.target.value)}
            placeholder="e.g. beta, beti"
            className={fieldClasses}
          />
        </div>
      </div>

      {liveValidation.issues.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl border border-[#F3CEC8] bg-[#FEF2F0] px-3 py-2 text-xs font-semibold text-[#B42318]">
          {liveValidation.issues.map((issue) => (
            <li key={issue}>• {issue}</li>
          ))}
        </ul>
      )}

      {liveValidation.status === "valid" &&
        liveValidation.previousBalance !== null &&
        liveValidation.projectedBalance !== null && (
          <p className="mt-3 rounded-xl border border-[#BCE3D3] bg-[#EDF8F3] px-3 py-2 text-xs font-semibold text-[#0F6B4E]">
            Ready to save:{" "}
            <span className="bk-nums font-bold">
              {formatRupees(liveValidation.previousBalance)} →{" "}
              {formatRupees(liveValidation.projectedBalance)}
            </span>
          </p>
        )}

      <div className="mt-3.5 flex flex-wrap gap-2">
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
              className="min-h-[44px] rounded-xl bg-[#9A5B08] px-4 py-2 text-xs font-bold text-[#FDFCF8] transition hover:bg-[#7F4905] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A5B08]/40"
            >
              Confirm and Save
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-4 py-2 text-xs font-bold text-[#18221D] transition hover:bg-[#E5ECD8]/50"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={liveValidation.status !== "valid"}
            onClick={() => onCommit(draft)}
            className="min-h-[44px] rounded-xl bg-[#102D24] px-4 py-2 text-xs font-bold text-[#FDFCF8] transition hover:bg-[#22533D] disabled:cursor-not-allowed disabled:bg-[#DFE3D8] disabled:text-[#526254]"
          >
            Save Entry
          </button>
        )}
      </div>
    </div>
  );
}
