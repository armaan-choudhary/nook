import type { ExchangeSummary } from "@/contracts/api";

export function formatBudget(budgetMinor: number, currency: string): string {
  const amount = budgetMinor / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

export function toJoinInviteUrl(shareUrl: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const hashIndex = shareUrl.indexOf("#token=");
  if (hashIndex !== -1) {
    const rawToken =
      shareUrl.slice(hashIndex + "#token=".length).split("&")[0] ?? "";
    return `${origin}/exchange/join#token=${encodeURIComponent(
      decodeURIComponent(rawToken)
    )}`;
  }
  const cleanPath = shareUrl.split(/[?#]/)[0] ?? "";
  const segments = cleanPath.split("/").filter(Boolean);
  const token = segments[segments.length - 1] ?? "";
  return `${origin}/exchange/join#token=${encodeURIComponent(token)}`;
}

export function getExchangePhaseLabel(
  phase: ExchangeSummary["phase"],
  needsReview = false
): string {
  if (phase === "paused") return "Paused";
  if (needsReview) return "Action needed";
  switch (phase) {
    case "open":
      return "Recruiting";
    case "drawn":
      return "Matched";
    case "revealed":
      return "Revealed";
    case "ended":
    default:
      return "Ended";
  }
}
