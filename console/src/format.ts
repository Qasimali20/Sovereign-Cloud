const whole = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });
const two = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const three = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const four = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Rupees, with precision that suits the amount: Rs 139,149 · Rs 18.37 · Rs 0.1111. */
export function rupees(value: number): string {
  if (Math.abs(value) >= 1000) return `Rs ${whole.format(value)}`;
  if (Math.abs(value) >= 1) return `Rs ${two.format(value)}`;
  return `Rs ${four.format(value)}`;
}

export function rupeesWhole(value: number): string {
  return `Rs ${whole.format(value)}`;
}

export function hours(value: number): string {
  return three.format(value);
}

export function count(value: number): string {
  return whole.format(value);
}

export function contextLabel(tokens: number): string {
  return tokens >= 1000 ? `${Math.round(tokens / 1000)}K` : String(tokens);
}

export function dateTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function billingPeriod(start: number, end: number): string {
  const s = new Date(start * 1000);
  const e = new Date(end * 1000);
  const month = e.toLocaleString("en-GB", { month: "long", year: "numeric" });
  return `${s.getDate()}–${e.getDate()} ${month}`;
}

export function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
