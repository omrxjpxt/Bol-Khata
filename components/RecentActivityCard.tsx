"use client";

import { CustomerAvatar } from "@/components/CustomerAvatar";
import { formatRupees, formatTimeLabel } from "@/lib/format";
import type { CustomerSummary, LedgerEntry, PaymentMethod } from "@/lib/ledger";

interface RecentActivityCardProps {
  todayEntries: LedgerEntry[];
  customers: CustomerSummary[];
  onSelectCustomer: (customerId: string) => void;
  showLatestFeature?: boolean;
}

function formatPaymentMethod(method: PaymentMethod): string {
  if (method === "upi") return "UPI";
  if (method === "cash") return "Cash";
  return "Unspecified";
}

function EmptyLedgerIllustration() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 88 56"
      fill="none"
      className="mx-auto h-14 w-22"
    >
      {/* Subtle acoustic voice waves */}
      <path
        d="M32 10.5C35.5 7 39.6 5.25 44 5.25C48.4 5.25 52.5 7 56 10.5"
        stroke="#22533D"
        strokeOpacity="0.35"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M36.5 14.5C38.7 12.4 41.3 11.25 44 11.25C46.7 11.25 49.3 12.4 51.5 14.5"
        stroke="#102D24"
        strokeOpacity="0.6"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Open ledger folio */}
      <rect
        x="17"
        y="19"
        width="54"
        height="31"
        rx="5"
        fill="#E5ECD8"
        stroke="#DFE3D8"
        strokeWidth="1.2"
      />
      <path
        d="M21 22C21 20.9 21.9 20 23 20H43.5V48H23C21.9 48 21 47.1 21 46V22Z"
        fill="#FDFCF8"
      />
      <path
        d="M44.5 20H65C66.1 20 67 20.9 67 22V46C67 47.1 66.1 48 65 48H44.5V20Z"
        fill="#FDFCF8"
      />
      <line
        x1="44"
        y1="19.5"
        x2="44"
        y2="48.5"
        stroke="#22533D"
        strokeOpacity="0.28"
        strokeWidth="1.2"
      />
      {/* Left & right ledger ruled lines */}
      <line
        x1="26"
        y1="27"
        x2="38.5"
        y2="27"
        stroke="#22533D"
        strokeOpacity="0.3"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <line
        x1="26"
        y1="33"
        x2="35"
        y2="33"
        stroke="#526254"
        strokeOpacity="0.25"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="26"
        y1="39"
        x2="37"
        y2="39"
        stroke="#526254"
        strokeOpacity="0.25"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="49.5"
        y1="27"
        x2="62"
        y2="27"
        stroke="#22533D"
        strokeOpacity="0.3"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <line
        x1="49.5"
        y1="33"
        x2="58.5"
        y2="33"
        stroke="#526254"
        strokeOpacity="0.25"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Soft lime bookmark dot */}
      <circle cx="59.5" cy="40.5" r="3.2" fill="#D4EF9C" stroke="#102D24" strokeWidth="1.2" />
    </svg>
  );
}

export function RecentActivityCard({
  todayEntries,
  customers,
  onSelectCustomer,
  showLatestFeature = true,
}: RecentActivityCardProps) {
  const customerNoteById = new Map(customers.map((c) => [c.id, c.note]));

  if (todayEntries.length === 0) {
    return (
      <section
        aria-label="Today's Entries"
        className="bk-animate-in bk-animate-delay-1 rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8] p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-[#18221D]">
              Today&apos;s entries
            </h2>
            <p className="text-xs font-medium text-[#526254]">
              Daily saved transactions appear here
            </p>
          </div>
          <span className="bk-nums rounded-full bg-[#E5ECD8] px-3 py-1 text-[11px] font-bold text-[#102D24]">
            0 saved
          </span>
        </div>

        <div className="mt-3.5 flex flex-col items-center gap-3.5 rounded-xl bg-[#F5F3EB]/75 px-4 py-4 text-center sm:flex-row sm:items-center sm:px-5 sm:py-4 sm:text-left">
          <div className="shrink-0">
            <EmptyLedgerIllustration />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#18221D]">
              No transactions saved today yet
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#526254]">
              Tap the microphone or type a Hindi/Hinglish sentence above to
              record your first credit sale or repayment.
            </p>
          </div>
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
      className="bk-animate-in bk-animate-delay-1 space-y-4"
    >
      {/* Latest Saved Entry Feature Card (hidden when Saved Outcome Card is already showing it) */}
      {showLatestFeature && (
        <article
          aria-label="Latest Saved Entry"
          className="rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8] p-4 shadow-[0_2px_12px_-6px_rgba(16,45,36,0.06)] sm:p-5"
        >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-[#102D24] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.07em] text-[#D4EF9C]">
              Latest Entry
            </span>
            <span
              className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                latestIsCredit
                  ? "bg-[#FEF2F0] text-[#B42318] ring-1 ring-[#F3CEC8]"
                  : "bg-[#EDF8F3] text-[#0F6B4E] ring-1 ring-[#BCE3D3]"
              }`}
            >
              {latestIsCredit ? "Credit Sale" : "Repayment"}
            </span>
            {latest.buyerNote && (
              <span className="rounded-md bg-[#F5F3EB] px-2.5 py-0.5 text-[11px] font-semibold text-[#526254] ring-1 ring-[#DFE3D8]">
                Proxy: {latest.buyerNote}
              </span>
            )}
          </div>
          <span className="shrink-0 text-xs font-semibold text-[#526254]">
            Today • {formatTimeLabel(latest.createdAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectCustomer(latest.customerId)}
          className="group mt-3.5 flex w-full items-center justify-between gap-3 rounded-xl px-1 py-1 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/35"
        >
          <div className="flex min-w-0 items-center gap-3">
            <CustomerAvatar
              id={latest.customerId}
              name={latest.customerName}
              size="md"
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold tracking-tight text-[#18221D] transition group-hover:text-[#22533D]">
                {latest.customerName}
                {latestNote && (
                  <span className="ml-1.5 font-sans text-xs font-medium text-[#526254]">
                    ({latestNote})
                  </span>
                )}
              </h2>
              <p className="truncate font-devanagari text-xs font-medium text-[#526254]">
                &ldquo;{latest.transcript}&rdquo;
              </p>
            </div>
          </div>
          <span className="shrink-0 text-xs font-bold text-[#22533D] group-hover:underline">
            View Khata →
          </span>
        </button>

        <dl className="mt-3.5 grid grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/60 p-2.5 sm:p-3">
            <dt className="font-semibold text-[#526254]">Amount</dt>
            <dd className="bk-nums mt-0.5 font-display text-sm font-bold text-[#18221D] sm:text-base">
              {formatRupees(latestIsCredit ? (latest.total ?? 0) : latest.paid)}
            </dd>
          </div>
          <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/60 p-2.5 sm:p-3">
            <dt className="font-semibold text-[#526254]">Payment</dt>
            <dd className="bk-nums mt-0.5 font-display text-xs font-bold text-[#0F6B4E] sm:text-sm">
              {formatRupees(latest.paid)}{" "}
              <span className="font-sans text-[11px] font-semibold text-[#526254]">
                ({formatPaymentMethod(latest.paymentMethod)})
              </span>
            </dd>
          </div>
            <div className="rounded-xl border border-[#DFE3D8] bg-[#F5F3EB]/60 p-2.5 sm:p-3">
              <dt className="font-semibold text-[#526254]">Udhaar Added</dt>
              <dd
                className={`bk-nums mt-0.5 font-display text-sm font-bold sm:text-base ${
                  latestIsCredit && latest.remaining > 0
                    ? "text-[#B42318]"
                    : "text-[#526254]"
                }`}
              >
                {latestIsCredit ? `+${formatRupees(latest.remaining)}` : "₹0"}
              </dd>
            </div>
          </dl>
        </article>
      )}

      {/* Today's Chronological Ledger Sheet */}
      <div className="rounded-[20px] border border-[#DFE3D8] bg-[#FDFCF8] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 pb-3">
          <h2 className="font-display text-base font-bold tracking-tight text-[#18221D]">
            Today&apos;s entries ({todayEntries.length})
          </h2>
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#526254]">
            Newest first
          </span>
        </div>

        <div className="divide-y divide-[#DFE3D8] border-t border-[#DFE3D8]">
          {todayEntries.map((entry) => {
            const isCredit = entry.intent === "credit_sale";
            const note = customerNoteById.get(entry.customerId) ?? "";

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectCustomer(entry.customerId)}
                className="group flex min-h-[64px] w-full items-center justify-between gap-3 px-1.5 py-3 text-left transition hover:bg-[#F5F3EB]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22533D]/30"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      isCredit
                        ? "border-[#F3CEC8] bg-[#FEF2F0] text-[#B42318]"
                        : "border-[#BCE3D3] bg-[#EDF8F3] text-[#0F6B4E]"
                    }`}
                  >
                    {isCredit ? (
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="h-4 w-4"
                      >
                        <path
                          d="M4.5 11.5L11.5 4.5M11.5 4.5H6M11.5 4.5V10"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="h-4 w-4"
                      >
                        <path
                          d="M11.5 4.5L4.5 11.5M4.5 11.5H10M4.5 11.5V6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-[#18221D] group-hover:text-[#22533D]">
                        {entry.customerName}
                      </span>
                      {note && (
                        <span className="text-xs font-medium text-[#526254]">
                          ({note})
                        </span>
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          isCredit
                            ? "bg-[#FEF2F0] text-[#B42318]"
                            : "bg-[#EDF8F3] text-[#0F6B4E]"
                        }`}
                      >
                        {isCredit ? "Credit" : "Paid"}
                      </span>
                      {entry.paymentMethod !== "unspecified" && (
                        <span className="rounded bg-[#E5ECD8] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#102D24]">
                          {entry.paymentMethod}
                        </span>
                      )}
                    </div>
                    <p className="bk-nums mt-0.5 truncate text-xs font-medium text-[#526254]">
                      {isCredit
                        ? `Bill ${formatRupees(entry.total ?? 0)} • Paid ${formatRupees(entry.paid)} • Udhaar +${formatRupees(entry.remaining)}`
                        : `Repaid ${formatRupees(entry.paid)}`}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={`bk-nums font-display text-sm font-bold ${
                      isCredit ? "text-[#B42318]" : "text-[#0F6B4E]"
                    }`}
                  >
                    {isCredit
                      ? `+${formatRupees(entry.remaining)}`
                      : `-${formatRupees(entry.paid)}`}
                  </p>
                  <p className="text-[11px] font-medium text-[#526254]">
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
