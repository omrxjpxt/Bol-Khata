"use client";

import { formatRupees, formatTimeLabel } from "@/lib/format";
import type { CustomerSummary, LedgerEntry, PaymentMethod } from "@/lib/ledger";

interface RecentActivityCardProps {
  todayEntries: LedgerEntry[];
  customers: CustomerSummary[];
  onSelectCustomer: (customerId: string) => void;
}

function formatPaymentMethod(method: PaymentMethod): string {
  if (method === "upi") return "UPI";
  if (method === "cash") return "Cash";
  return "Unspecified";
}

export function RecentActivityCard({
  todayEntries,
  customers,
  onSelectCustomer,
}: RecentActivityCardProps) {
  const customerNoteById = new Map(customers.map((c) => [c.id, c.note]));

  if (todayEntries.length === 0) {
    return (
      <section
        aria-label="Today's Entries"
        className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-stone-900">
            Today&apos;s entries
          </h2>
          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-600">
            0 saved
          </span>
        </div>
        <div className="mt-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-center">
          <p className="text-sm font-bold text-stone-800">
            No transactions saved today yet
          </p>
          <p className="mt-1 text-xs text-stone-600">
            Tap the microphone or type an entry above to record your first
            transaction.
          </p>
        </div>
      </section>
    );
  }

  const latest = todayEntries[0];
  const latestIsCredit = latest.intent === "credit_sale";
  const latestNote = customerNoteById.get(latest.customerId) ?? "";

  return (
    <section
      aria-label="Recent Activity"
      className="space-y-4"
    >
      {/* Latest Saved Entry Card */}
      <article
        aria-label="Latest Saved Entry"
        className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              Latest Entry
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                latestIsCredit
                  ? "bg-red-100 text-red-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {latestIsCredit ? "Credit Sale" : "Repayment"}
            </span>
            {latest.buyerNote && (
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-900">
                {latest.buyerNote}
              </span>
            )}
          </div>
          <span className="shrink-0 text-xs font-semibold text-stone-500">
            Today • {formatTimeLabel(latest.createdAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectCustomer(latest.customerId)}
          className="mt-2.5 flex w-full items-center justify-between gap-2 text-left group"
        >
          <div>
            <h2 className="text-lg font-black text-stone-900 group-hover:text-orange-700">
              {latest.customerName}
              {latestNote && (
                <span className="ml-1.5 text-xs font-semibold text-stone-500">
                  ({latestNote})
                </span>
              )}
            </h2>
            <p className="text-xs font-medium text-stone-600">
              &ldquo;{latest.transcript}&rdquo;
            </p>
          </div>
          <span className="shrink-0 text-xs font-bold text-orange-700 group-hover:underline">
            View Khata →
          </span>
        </button>

        <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
            <dt className="font-medium text-stone-500">Amount</dt>
            <dd className="mt-0.5 text-sm font-black text-stone-900">
              {formatRupees(latestIsCredit ? (latest.total ?? 0) : latest.paid)}
            </dd>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
            <dt className="font-medium text-stone-500">Payment Split</dt>
            <dd className="mt-0.5 text-xs font-bold text-emerald-800">
              {formatRupees(latest.paid)} ({formatPaymentMethod(latest.paymentMethod)})
            </dd>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
            <dt className="font-medium text-stone-500">Remaining Udhaar</dt>
            <dd
              className={`mt-0.5 text-sm font-black ${
                latestIsCredit && latest.remaining > 0
                  ? "text-red-700"
                  : "text-stone-700"
              }`}
            >
              {latestIsCredit ? `+${formatRupees(latest.remaining)}` : "₹0"}
            </dd>
          </div>
        </dl>
      </article>

      {/* Today's entries list (newest first) */}
      <div className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-stone-900">
            Today&apos;s entries ({todayEntries.length})
          </h2>
          <span className="text-[11px] font-semibold text-stone-500">
            Newest first
          </span>
        </div>

        <div className="mt-3 divide-y divide-stone-200 rounded-xl border border-stone-200">
          {todayEntries.map((entry) => {
            const isCredit = entry.intent === "credit_sale";
            const note = customerNoteById.get(entry.customerId) ?? "";

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectCustomer(entry.customerId)}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition hover:bg-orange-50/60 active:bg-orange-100/60"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-stone-900">
                      {entry.customerName}
                    </span>
                    {note && (
                      <span className="text-[11px] font-medium text-stone-500">
                        ({note})
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isCredit
                          ? "bg-red-100 text-red-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {isCredit ? "Credit" : "Paid"}
                    </span>
                    {entry.paymentMethod !== "unspecified" && (
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-700">
                        {entry.paymentMethod}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs font-medium text-stone-600">
                    {isCredit
                      ? `Bill ${formatRupees(entry.total ?? 0)} • Paid ${formatRupees(entry.paid)} • Udhaar +${formatRupees(entry.remaining)}`
                      : `Repaid ${formatRupees(entry.paid)}`}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-black ${
                      isCredit ? "text-red-700" : "text-emerald-700"
                    }`}
                  >
                    {isCredit
                      ? `+${formatRupees(entry.remaining)}`
                      : `-${formatRupees(entry.paid)}`}
                  </p>
                  <p className="text-[11px] font-medium text-stone-500">
                    {formatTimeLabel(entry.createdAt)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
