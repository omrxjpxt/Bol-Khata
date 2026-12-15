import React from "react";

interface BrandMarkProps {
  variant?: "light" | "dark";
  size?: "sm" | "md";
}

/**
 * Custom BolKhata SVG mark combining a vertical ledger spine with acoustic voice bars,
 * paired with the signature lowercase "bolkhata." wordmark.
 */
export function BrandMark({
  variant = "light",
  size = "md",
}: BrandMarkProps) {
  const iconDimensions = size === "sm" ? "h-8 w-8" : "h-9 w-9 sm:h-10 sm:w-10";
  const wordmarkSize =
    size === "sm" ? "text-[19px]" : "text-[21px] sm:text-[23px]";
  const wordmarkColor =
    variant === "dark" ? "text-[#FDFCF8]" : "text-[#102D24]";
  const dotColor = variant === "dark" ? "text-[#D4EF9C]" : "text-[#22533D]";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        fill="none"
        className={`${iconDimensions} shrink-0`}
      >
        <rect width="40" height="40" rx="10" fill="#102D24" />
        <rect
          x="0.75"
          y="0.75"
          width="38.5"
          height="38.5"
          rx="9.25"
          stroke="#D4EF9C"
          strokeOpacity="0.24"
          strokeWidth="1.5"
        />
        <rect x="8.75" y="10" width="3.2" height="20" rx="1.6" fill="#F5F3EB" />
        <path
          d="M13.8 11.4C13.8 10.63 14.43 10 15.2 10H16.8V30H15.2C14.43 30 13.8 29.37 13.8 28.6V11.4Z"
          fill="#F5F3EB"
          fillOpacity="0.28"
        />
        <rect x="19.5" y="16.8" width="2.9" height="10" rx="1.45" fill="#D4EF9C" />
        <rect x="24.5" y="11.8" width="2.9" height="16.4" rx="1.45" fill="#D4EF9C" />
        <rect x="29.5" y="15" width="2.9" height="11.2" rx="1.45" fill="#95C96F" />
      </svg>

      <span
        aria-label="BolKhata"
        className={`font-display ${wordmarkSize} font-bold leading-none tracking-[-0.035em] ${wordmarkColor}`}
      >
        bolkhata
        <span className={dotColor} aria-hidden="true">
          .
        </span>
      </span>
    </div>
  );
}
