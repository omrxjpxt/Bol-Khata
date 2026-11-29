export function formatRupees(amount: number): string {
  const absFormatted = Math.abs(amount).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

export function formatTimeLabel(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}
