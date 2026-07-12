// Formatting helpers — every number in the UI passes through here (§4).

export function peso(amount: number, opts: { decimals?: boolean } = {}): string {
  const decimals = opts.decimals ?? false;
  return (
    "₱" +
    amount.toLocaleString("en-PH", {
      minimumFractionDigits: decimals ? 2 : 0,
      maximumFractionDigits: decimals ? 2 : 0,
    })
  );
}

export function num(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function pct(fraction: number, decimals = 0): string {
  return (fraction * 100).toFixed(decimals) + "%";
}

export function hours(h: number): string {
  if (h < 1) {
    const mins = Math.round(h * 60);
    return `${mins} min`;
  }
  return `${h.toFixed(1)} hrs`;
}

// Mask an account number to `•••4821` form.
export function maskAccount(accountNo: string): string {
  const last4 = accountNo.slice(-4);
  return "•••" + last4;
}

// Relative time ("14 min ago"); absolute on hover handled by the component.
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  const diffMs = now.getTime() - then;
  const future = diffMs < 0;
  const abs = Math.abs(diffMs);
  const sec = Math.round(abs / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);

  let out: string;
  if (sec < 45) out = "just now";
  else if (min < 60) out = `${min} min`;
  else if (hr < 24) out = `${hr} hr${hr === 1 ? "" : "s"}`;
  else out = `${day} day${day === 1 ? "" : "s"}`;

  if (out === "just now") return out;
  return future ? `in ${out}` : `${out} ago`;
}

export function absoluteTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-PH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
