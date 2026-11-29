"use client";

import { useState } from "react";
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

  return (
    <form
      onSubmit={handleSave}
      className="mt-2.5 rounded-xl border border-stone-300 bg-stone-50 p-3"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {entry.intent === "credit_sale" && (
          <div>
            <label className="mb-1 block text-[11px] font-bold text-stone-700">
              Total (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={totalText}
              onChange={(e) => setTotalText(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-[11px] font-bold text-stone-700">
            Paid (₹)
          </label>
          <input
            type="number"
            min="0"
            step="1"
            value={paidText}
            onChange={(e) => setPaidText(e.target.value)}
            className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900"
          />
        </div>
        {entry.intent === "credit_sale" && (
          <div>
            <label className="mb-1 block text-[11px] font-bold text-stone-700">
              Remaining (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={remainingText}
              onChange={(e) => setRemainingText(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-[11px] font-bold text-stone-700">
            Method
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2 text-sm font-medium text-stone-900"
          >
            <option value="unspecified">Unspecified</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold text-stone-700">
            Buyer Note
          </label>
          <input
            type="text"
            value={buyerNote}
            onChange={(e) => setBuyerNote(e.target.value)}
            placeholder="Optional"
            className="min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-medium text-stone-900"
          />
        </div>
      </div>

      {error && (
        <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>
      )}

      <div className="mt-2.5 flex gap-2">
        <button
          type="submit"
          className="min-h-[38px] rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
        >
          Save Changes
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[38px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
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
        className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
          <div>
            <button
              type="button"
              onClick={() => {
                setEditingEntryId(null);
                onSelectCustomer(null);
              }}
              className="mb-1.5 inline-flex items-center gap-1 text-xs font-bold text-orange-700 hover:text-orange-900"
            >
              ← All Customers
            </button>
            <h2 className="text-xl font-black text-stone-900">
              {selectedCustomer.name}
            </h2>
            <p className="text-xs font-medium text-stone-600">
              {selectedCustomer.note} • Last entry:{" "}
              {selectedCustomer.effectiveLastEntry}
            </p>
          </div>

          <div className="text-right">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              Current Balance
            </p>
            <p
              className={`text-2xl font-black ${
                selectedCustomer.currentBalance > 0
                  ? "text-red-700"
                  : "text-emerald-700"
              }`}
            >
              {formatRupees(selectedCustomer.currentBalance)}
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {reversedTimeline.length === 0 ? (
            <p className="rounded-xl bg-stone-50 px-3.5 py-4 text-center text-xs font-medium text-stone-600">
              No new entries recorded yet for {selectedCustomer.name}.
            </p>
          ) : (
            reversedTimeline.map(({ entry, previousBalance, newBalance }) => {
              const isCredit = entry.intent === "credit_sale";
              const isEditing = editingEntryId === entry.id;

              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                          isCredit
                            ? "bg-red-100 text-red-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isCredit ? "Credit Sale" : "Repayment"}
                      </span>
                      {entry.paymentMethod !== "unspecified" && (
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold uppercase text-stone-700 ring-1 ring-stone-300">
                          {entry.paymentMethod}
                        </span>
                      )}
                      {entry.buyerNote && (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-900">
                          {entry.buyerNote}
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-stone-500">
                        {formatTimeLabel(entry.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEntryId(isEditing ? null : entry.id)
                        }
                        className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100"
                      >
                        {isEditing ? "Close" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) setEditingEntryId(null);
                          onDeleteEntry(entry.id);
                        }}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        Undo / Delete
                      </button>
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs font-medium text-stone-700">
                    &ldquo;{entry.transcript}&rdquo;
                  </p>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    {isCredit ? (
                      <span className="font-semibold text-stone-800">
                        Total {formatRupees(entry.total ?? 0)} • Paid{" "}
                        {formatRupees(entry.paid)} • Udhaar{" "}
                        <strong className="text-red-700">
                          +{formatRupees(entry.remaining)}
                        </strong>
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-800">
                        Repaid <strong>-{formatRupees(entry.paid)}</strong>
                      </span>
                    )}
                    <span className="font-bold text-stone-900">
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
          <div className="flex items-center justify-between rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-stone-600">
              Opening Balance ({selectedCustomer.lastEntry})
            </span>
            <span className="font-extrabold text-stone-900">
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
      className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-extrabold text-stone-900">
            Customers ({customers.length})
          </h2>
          <p className="text-xs text-stone-600">
            Tap any customer to inspect, edit, or undo ledger entries
          </p>
        </div>

        <div className="sm:w-60">
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <input
            id="customer-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or note…"
            className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-medium text-stone-900 placeholder:text-stone-500 focus:border-orange-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-3 divide-y divide-stone-200 rounded-xl border border-stone-200">
        {filteredCustomers.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs font-medium text-stone-500">
            No customers match &ldquo;{searchQuery}&rdquo;.
          </p>
        ) : (
          filteredCustomers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              onClick={() => onSelectCustomer(customer.id)}
              className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition hover:bg-orange-50/60 active:bg-orange-100/60"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-extrabold text-stone-900">
                    {customer.name}
                  </span>
                  {customer.transactionCount > 0 && (
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                      {customer.transactionCount}{" "}
                      {customer.transactionCount === 1 ? "entry" : "entries"}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs font-medium text-stone-600">
                  {customer.note} • {customer.effectiveLastEntry}
                </p>
              </div>

              <div className="shrink-0 text-right">
                <p
                  className={`text-base font-black ${
                    customer.currentBalance > 0
                      ? "text-red-700"
                      : "text-emerald-700"
                  }`}
                >
                  {formatRupees(customer.currentBalance)}
                </p>
                <p className="text-[11px] font-bold text-orange-700">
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
