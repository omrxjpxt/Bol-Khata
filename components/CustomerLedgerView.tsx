"use client";

import { useState } from "react";
import { CustomerAvatar } from "@/components/CustomerAvatar";
import { formatRupees, formatTimeLabel } from "@/lib/format";
import {
  type CustomerSummary,
  type CustomerTimelineItem,
  type LedgerEntry,
  type PaymentMethod,
} from "@/lib/ledger";

interface CustomerLedgerViewProps {
  customers: CustomerSummary[];
  selectedCustomerId: string | null;
  selectedTimeline: CustomerTimelineItem[];
  onSelectCustomer: (customerId: string | null) => void;
  onDeleteEntry: (entryId: string) => void;
  onUpdateEntry: (
    entryId: string,
    patch: {
      total?: number | null;
      paid?: number;
      remaining?: number;
      paymentMethod?: PaymentMethod;
      buyerNote?: string | null;
    }
  ) => string | null;
}

interface EntryEditorProps {
  entry: LedgerEntry;
  onSave: (patch: {
    total?: number | null;
    paid?: number;
    remaining?: number;
    paymentMethod?: PaymentMethod;
    buyerNote?: string | null;
  }) => string | null;
  onCancel: () => void;
}

function EntryInlineEditor({ entry, onSave, onCancel }: EntryEditorProps) {
  const [totalText, setTotalText] = useState(
    entry.total !== null ? String(entry.total) : ""
  );
  const [paidText, setPaidText] = useState(String(entry.paid));
  const [remainingText, setRemainingText] = useState(String(entry.remaining));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    entry.paymentMethod
  );
  const [buyerNote, setBuyerNote] = useState(entry.buyerNote ?? "");
  const [error, setError] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const paid = Number(paidText);
    const total =
      entry.intent === "credit_sale" ? Number(totalText) : null;
    const remaining =
      entry.intent === "credit_sale" ? Number(remainingText) : 0;

    const err = onSave({
      total,
      paid,
      remaining,
      paymentMethod,
      buyerNote: buyerNote.trim() || null,
    });
    if (err) {
      setError(err);
    }
  };

  const inputClass =
    "min-h-[44px] w-full rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-3 text-sm font-semibold text-[#18221D] focus:border-[#22533D] focus:outline-none focus:ring-2 focus:ring-[#22533D]/20";

  return (
    <form
      onSubmit={handleSave}
      className="mt-3 rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/85 p-3.5"
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {entry.intent === "credit_sale" && (
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#526254]">
              Total (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={totalText}
              onChange={(e) => setTotalText(e.target.value)}
              className={`${inputClass} bk-nums`}
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-[11px] font-bold text-[#526254]">
            Paid (₹)
          </label>
          <input
            type="number"
            min="0"
            step="1"
            value={paidText}
            onChange={(e) => setPaidText(e.target.value)}
            className={`${inputClass} bk-nums`}
          />
        </div>
        {entry.intent === "credit_sale" && (
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#526254]">
              Remaining (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={remainingText}
              onChange={(e) => setRemainingText(e.target.value)}
              className={`${inputClass} bk-nums`}
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-[11px] font-bold text-[#526254]">
            Method
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className={inputClass}
          >
            <option value="unspecified">Unspecified</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-bold text-[#526254]">
            Buyer Note
          </label>
          <input
            type="text"
            value={buyerNote}
            onChange={(e) => setBuyerNote(e.target.value)}
            placeholder="Optional (e.g. beta, beti)"
            className={inputClass}
          />
        </div>
      </div>

      {error && (
        <p className="mt-2.5 rounded-lg border border-[#F3CEC8] bg-[#FEF2F0] px-3 py-1.5 text-xs font-semibold text-[#B42318]">
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          className="min-h-[44px] rounded-xl bg-[#102D24] px-4 py-2 text-xs font-bold text-[#D4EF9C] transition hover:bg-[#22533D]"
        >
          Save Changes
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] rounded-xl border border-[#DFE3D8] bg-[#FDFCF8] px-4 py-2 text-xs font-bold text-[#18221D] transition hover:bg-[#E5ECD8]/50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CustomerLedgerView({
  customers,
  selectedCustomerId,
  selectedTimeline,
  onSelectCustomer,
  onDeleteEntry,
  onUpdateEntry,
}: CustomerLedgerViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  const selectedCustomer = selectedCustomerId
    ? customers.find((c) => c.id === selectedCustomerId) ?? null
    : null;

  const filteredCustomers = customers.filter((customer) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return true;
    }
    return (
      customer.name.toLowerCase().includes(q) ||
      customer.note.toLowerCase().includes(q)
    );
  });

  if (selectedCustomer) {
    const reversedTimeline = [...selectedTimeline].reverse();

    return (
      <section
        aria-label="Customer Ledger Detail"
        className="bk-card-in rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8] p-4 shadow-[0_2px_12px_-6px_rgba(16,45,36,0.06)] sm:p-5"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#DFE3D8] pb-3">
          <button
            type="button"
            onClick={() => {
              setEditingEntryId(null);
              onSelectCustomer(null);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-[#102D24] transition hover:bg-[#E5ECD8]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/35"
          >
            ← All Customers
          </button>
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#526254]">
            Account Khata
          </span>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DFE3D8] pb-4">
          <div className="flex items-center gap-3">
            <CustomerAvatar
              id={selectedCustomer.id}
              name={selectedCustomer.name}
              size="lg"
            />
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#18221D]">
                {selectedCustomer.name}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#526254]">
                <span className="font-semibold text-[#22533D]">
                  {selectedCustomer.note}
                </span>{" "}
                • Last entry: {selectedCustomer.effectiveLastEntry}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#526254]">
              Current Balance
            </p>
            <p
              className={`bk-nums mt-0.5 font-display text-2xl font-bold tracking-tight sm:text-[28px] ${
                selectedCustomer.currentBalance > 0
                  ? "text-[#B42318]"
                  : "text-[#0F6B4E]"
              }`}
            >
              {formatRupees(selectedCustomer.currentBalance)}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {reversedTimeline.length === 0 ? (
            <p className="rounded-xl bg-[#F5F3EB]/80 px-4 py-6 text-center text-xs font-medium text-[#526254]">
              No new entries recorded yet for {selectedCustomer.name}.
            </p>
          ) : (
            reversedTimeline.map(({ entry, previousBalance, newBalance }) => {
              const isCredit = entry.intent === "credit_sale";
              const isEditing = editingEntryId === entry.id;

              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/45 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                          isCredit
                            ? "bg-[#FEF2F0] text-[#B42318] ring-1 ring-[#F3CEC8]"
                            : "bg-[#EDF8F3] text-[#0F6B4E] ring-1 ring-[#BCE3D3]"
                        }`}
                      >
                        {isCredit ? "Credit Sale" : "Repayment"}
                      </span>
                      {entry.paymentMethod !== "unspecified" && (
                        <span className="rounded-md bg-[#E5ECD8] px-2 py-0.5 text-[11px] font-bold uppercase text-[#102D24]">
                          {entry.paymentMethod}
                        </span>
                      )}
                      {entry.buyerNote && (
                        <span className="rounded-md bg-[#FDFCF8] px-2 py-0.5 text-[11px] font-semibold text-[#526254] ring-1 ring-[#DFE3D8]">
                          {entry.buyerNote}
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-[#526254]">
                        {formatTimeLabel(entry.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEntryId(isEditing ? null : entry.id)
                        }
                        className="min-h-[38px] rounded-lg border border-[#DFE3D8] bg-[#FDFCF8] px-3 py-1 text-xs font-bold text-[#18221D] transition hover:bg-[#E5ECD8]/60"
                      >
                        {isEditing ? "Close" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) setEditingEntryId(null);
                          onDeleteEntry(entry.id);
                        }}
                        className="min-h-[38px] rounded-lg border border-[#F3CEC8] bg-[#FEF2F0] px-3 py-1 text-xs font-bold text-[#B42318] transition hover:bg-[#FDE5E1]"
                      >
                        Undo / Delete
                      </button>
                    </div>
                  </div>

                  <p className="mt-2 font-devanagari text-xs font-medium text-[#18221D]">
                    &ldquo;{entry.transcript}&rdquo;
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    {isCredit ? (
                      <span className="bk-nums font-medium text-[#526254]">
                        Total{" "}
                        <strong className="text-[#18221D]">
                          {formatRupees(entry.total ?? 0)}
                        </strong>{" "}
                        • Paid{" "}
                        <strong className="text-[#0F6B4E]">
                          {formatRupees(entry.paid)}
                        </strong>{" "}
                        • Udhaar{" "}
                        <strong className="text-[#B42318]">
                          +{formatRupees(entry.remaining)}
                        </strong>
                      </span>
                    ) : (
                      <span className="bk-nums font-semibold text-[#0F6B4E]">
                        Repaid <strong>-{formatRupees(entry.paid)}</strong>
                      </span>
                    )}
                    <span className="bk-nums font-display font-bold text-[#102D24]">
                      {formatRupees(previousBalance)} →{" "}
                      {formatRupees(newBalance)}
                    </span>
                  </div>

                  {isEditing && (
                    <EntryInlineEditor
                      key={entry.id}
                      entry={entry}
                      onSave={(patch) => {
                        const err = onUpdateEntry(entry.id, patch);
                        if (!err) {
                          setEditingEntryId(null);
                        }
                        return err;
                      }}
                      onCancel={() => setEditingEntryId(null)}
                    />
                  )}
                </article>
              );
            })
          )}

          {/* Opening balance anchor */}
          <div className="flex items-center justify-between rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/75 px-3.5 py-3 text-xs">
            <span className="font-semibold text-[#526254]">
              Opening Balance ({selectedCustomer.lastEntry})
            </span>
            <span className="bk-nums font-display font-bold text-[#18221D]">
              {formatRupees(selectedCustomer.openingBalance)}
            </span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Customer Khata List"
      className="bk-animate-in bk-animate-delay-2 rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8] p-4 shadow-[0_2px_12px_-6px_rgba(16,45,36,0.06)] sm:p-5"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-[#18221D]">
              Customers ({customers.length})
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#526254]">
              Select an account to inspect, edit, or undo entries
            </p>
          </div>
        </div>

        <div className="relative">
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#526254]"
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" strokeLinecap="round" />
          </svg>
          <input
            id="customer-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or note…"
            className="min-h-[44px] w-full rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/75 py-2 pr-3.5 pl-10 text-sm font-medium text-[#18221D] placeholder:text-[#526254] transition focus:border-[#22533D] focus:bg-[#FDFCF8] focus:outline-none focus:ring-2 focus:ring-[#22533D]/20"
          />
        </div>
      </div>

      <div className="mt-4 divide-y divide-[#DFE3D8] border-t border-[#DFE3D8]">
        {filteredCustomers.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs font-medium text-[#526254]">
            No customers match &ldquo;{searchQuery}&rdquo;.
          </p>
        ) : (
          filteredCustomers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              onClick={() => onSelectCustomer(customer.id)}
              className="group flex min-h-[68px] w-full items-center justify-between gap-3 px-2 py-3 text-left transition hover:bg-[#F5F3EB]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/35 active:bg-[#E5ECD8]/55"
            >
              <div className="flex min-w-0 items-center gap-3">
                <CustomerAvatar
                  id={customer.id}
                  name={customer.name}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-[#18221D] transition group-hover:text-[#22533D]">
                      {customer.name}
                    </span>
                    {customer.transactionCount > 0 && (
                      <span className="bk-nums rounded-md bg-[#E5ECD8] px-1.5 py-0.5 text-[10px] font-bold text-[#102D24]">
                        {customer.transactionCount}{" "}
                        {customer.transactionCount === 1 ? "entry" : "entries"}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs font-medium text-[#526254]">
                    <span className="font-semibold text-[#22533D]">
                      {customer.note}
                    </span>{" "}
                    • {customer.effectiveLastEntry}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p
                  className={`bk-nums font-display text-base font-bold tracking-tight ${
                    customer.currentBalance > 0
                      ? "text-[#B42318]"
                      : "text-[#0F6B4E]"
                  }`}
                >
                  {formatRupees(customer.currentBalance)}
                </p>
                <p className="text-[11px] font-bold text-[#22533D] transition group-hover:translate-x-0.5">
                  View Khata →
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </section>
  );
}
