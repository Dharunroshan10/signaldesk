export function formatMoney(cents: number): string {
  const dollars = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: dollars % 1 === 0 ? 0 : 2,
  }).format(dollars);
}

export function formatRelativeTime(iso: string | Date | null | undefined): string {
  if (!iso) return "never";
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatTimestamp(iso: string | Date | null | undefined): string {
  if (!iso) return "never";
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function statusChipClass(status: string): string {
  switch (status) {
    case "connected":
    case "active":
    case "delivered":
    case "read":
    case "sandbox_captured":
      return "chip chip-ok";
    case "past_due":
    case "failed":
    case "error":
    case "canceled":
      return "chip chip-bad";
    case "trialing":
    case "skipped_preference":
      return "chip chip-accent";
    default:
      return "chip";
  }
}
