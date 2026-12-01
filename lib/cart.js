// Pure checkout arithmetic for the POS. Amounts are rounded to 2 decimals so
// totals never show floating-point noise (0.1 + 0.2).

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function lineTotal(line) {
  return round2(Number(line.unitPrice) * Number(line.qty));
}

function validLine(line) {
  return (
    line &&
    Number.isSafeInteger(line.qty) &&
    line.qty >= 1 &&
    (typeof line.unitPrice === "number" || (typeof line.unitPrice === "string" && line.unitPrice.trim() !== "")) &&
    Number.isFinite(Number(line.unitPrice)) &&
    Number.isSafeInteger(Math.round(Number(line.unitPrice) * 100) * line.qty) &&
    Number(line.unitPrice) >= 0
  );
}

// receivedInput is the raw text of the "Amount received" field.
// A sale can be completed only with a non-empty cart of valid lines and a
// received amount that covers the total.
export function computeCheckout(cart, receivedInput) {
  const lines = Array.isArray(cart) ? cart : [];
  const total = round2(lines.reduce((sum, l) => sum + (validLine(l) ? lineTotal(l) : 0), 0));
  const text = String(receivedInput ?? "").trim();
  const parsed = text === "" ? null : Number(text);
  const received = parsed !== null && Number.isFinite(parsed) && parsed >= 0 && Number.isSafeInteger(Math.round(parsed * 100)) ? round2(parsed) : null;
  const change = received === null ? null : round2(received - total);

  let reason = "";
  if (lines.length === 0) reason = "Cart is empty.";
  else if (!lines.every(validLine)) reason = "A cart line has an invalid price or quantity.";
  else if (!Number.isSafeInteger(Math.round(total * 100))) reason = "Cart total is too large.";
  else if (text === "") reason = "Enter the amount received.";
  else if (received === null) reason = "Amount received is not a valid number.";
  else if (change < 0) reason = `Amount received is Rs. ${round2(-change)} short.`;

  return {
    total,
    received,
    change,
    short: change !== null && change < 0 ? round2(-change) : 0,
    canComplete: reason === "",
    reason,
  };
}
