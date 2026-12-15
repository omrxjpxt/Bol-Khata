"use client";

interface CustomerAvatarProps {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
}

const TONE_PAIRS = [
  "bg-[#E5ECD8] text-[#102D24] ring-[#CAD8B7]",
  "bg-[#EFECE1] text-[#22533D] ring-[#DCD6C2]",
  "bg-[#102D24] text-[#D4EF9C] ring-[#102D24]",
  "bg-[#E8F0EC] text-[#1D5B79] ring-[#C6D9D2]",
  "bg-[#F3EAE0] text-[#7B4514] ring-[#E2CEB8]",
] as const;

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "BK";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function hashToneIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % TONE_PAIRS.length;
}

export function CustomerAvatar({ id, name, size = "md" }: CustomerAvatarProps) {
  const toneClass = TONE_PAIRS[hashToneIndex(id)];
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 rounded-lg text-[11px]"
      : size === "lg"
        ? "h-11 w-11 rounded-xl text-sm"
        : "h-9 w-9 rounded-xl text-xs";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center font-display font-bold tracking-tight ring-1 ${sizeClass} ${toneClass}`}
    >
      {getInitials(name)}
    </span>
  );
}
