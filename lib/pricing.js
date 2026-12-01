// Pure, local pricing rules for negotiated checkout previews.
// This module never changes a product's regular price and is not a substitute
// for the future trusted server sale operation.

export function roundMoney(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : null;
}

function cents(value) {
  const n = roundMoney(value);
  return n === null || !Number.isSafeInteger(Math.round(n * 100)) ? null : Math.round(n * 100);
}

function nonnegativeMoney(value) {
  const c = cents(value);
  return c === null || c < 0 ? null : c;
}

export function normalizePricing(raw = {}) {
  const money = (field) => {
    const value = nonnegativeMoney(raw[field]);
    return value === null ? null : value / 100;
  };
  const percent = raw.authorizedDiscountPercent;
  const p = percent === null || percent === undefined || percent === "" ? null : Number(percent);
  return {
    regularPackPrice: money("regularPackPrice"),
    minimumPackPrice: money("minimumPackPrice"),
    regularLoosePrice: money("regularLoosePrice"),
    minimumLoosePrice: money("minimumLoosePrice"),
    authorizedDiscountPercent: p !== null && Number.isFinite(p) && p >= 0 && p <= 100 ? roundMoney(p) : null,
    authorizedDiscountAmount: money("authorizedDiscountAmount"),
  };
}

function discountCents(type, value, grossCents) {
  if (type === undefined || type === null || type === "none" || value === "" || value === null || value === undefined) return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  if (type === "percent") {
    if (n > 100) return null;
    return Math.round((grossCents * n) / 100);
  }
  if (type === "fixed") return nonnegativeMoney(n);
  return null;
}

function minimumForLine(line) {
  const explicit = nonnegativeMoney(line.minimumUnitPrice);
  return explicit === null ? null : explicit;
}

/**
 * Calculates one line without mutating the input. `unitPrice` remains the
 * regular/original price; `negotiatedUnitPrice` is transaction-only.
 */
export function priceLine(line, { actorRole = "staff", ownerApproved = false } = {}) {
  if (!line || !Number.isSafeInteger(line.qty) || line.qty < 1) return { ok: false, reason: "invalid_quantity" };
  const originalUnit = nonnegativeMoney(line.unitPrice);
  if (originalUnit === null) return { ok: false, reason: "invalid_regular_price" };
  const gross = originalUnit * line.qty;
  if (!Number.isSafeInteger(gross)) return { ok: false, reason: "amount_too_large" };

  let finalUnit = originalUnit;
  let discount = 0;
  const type = line.discountType || (line.negotiatedUnitPrice !== undefined ? "negotiated" : "none");
  if (type === "negotiated") {
    const proposed = nonnegativeMoney(line.negotiatedUnitPrice);
    if (proposed === null || proposed > originalUnit) return { ok: false, reason: "invalid_negotiated_price" };
    finalUnit = proposed;
    discount = (originalUnit - finalUnit) * line.qty;
  } else {
    const requested = discountCents(type, line.discountValue, gross);
    if (requested === null || requested > gross) return { ok: false, reason: "invalid_discount" };
    discount = requested;
    finalUnit = (gross - discount) / line.qty;
  }

  const minimum = minimumForLine(line);
  const belowMinimum = minimum !== null && finalUnit < minimum;
  const hasDiscount = discount > 0;
  // An explicit minimum selling price is itself an owner-configured cashier
  // limit. Without a minimum or discount limit, a staff discount needs owner
  // approval; the trusted operation must still verify the real policy.
  const limited = minimum !== null || line.authorizedDiscountPercent !== undefined || line.authorizedDiscountAmount !== undefined;
  const maxPercent = line.authorizedDiscountPercent === undefined ? null : Number(line.authorizedDiscountPercent);
  const maxAmount = line.authorizedDiscountAmount === undefined ? null : nonnegativeMoney(line.authorizedDiscountAmount);
  const exceedsLimit = (maxPercent !== null && (!Number.isFinite(maxPercent) || discount > Math.round((gross * maxPercent) / 100))) || (maxAmount !== null && (maxAmount === null || discount > maxAmount));
  const belowCost = line.unitCost !== undefined && nonnegativeMoney(line.unitCost) !== null && finalUnit < nonnegativeMoney(line.unitCost);
  const needsOwner = hasDiscount && (belowMinimum || exceedsLimit || belowCost || (!limited && actorRole !== "owner"));
  if (needsOwner && actorRole === "staff" && !ownerApproved) return { ok: false, reason: belowMinimum ? "below_minimum_requires_owner" : belowCost ? "below_cost_requires_owner" : "discount_requires_owner" };

  return {
    ok: true,
    itemId: line.itemId,
    qty: line.qty,
    originalUnitPrice: originalUnit / 100,
    negotiatedUnitPrice: finalUnit / 100,
    originalSubtotal: gross / 100,
    discountAmount: discount / 100,
    discountPercent: gross === 0 ? 0 : roundMoney((discount * 100) / gross),
    finalLineTotal: (gross - discount) / 100,
    belowMinimum,
    belowCost,
    needsOwner,
  };
}

function allocateCents(total, lines) {
  const gross = lines.reduce((sum, line) => sum + line.originalSubtotalCents, 0);
  if (total === 0 || gross === 0) return lines.map(() => 0);
  const raw = lines.map((line, index) => ({ index, base: Math.floor((total * line.originalSubtotalCents) / gross), remainder: (total * line.originalSubtotalCents) % gross }));
  let remaining = total - raw.reduce((sum, x) => sum + x.base, 0);
  raw.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; i < remaining; i++) raw[i % raw.length].base += 1;
  raw.sort((a, b) => a.index - b.index);
  return raw.map((x) => x.base);
}

/** Calculate line discounts plus one deterministic bill-level allocation. */
export function calculateDiscountedCheckout(cart, { billDiscountType = "none", billDiscountValue = 0, actorRole = "staff", ownerApproved = false } = {}) {
  const source = Array.isArray(cart) ? cart : [];
  const priced = source.map((line) => priceLine(line, { actorRole, ownerApproved }));
  if (priced.some((line) => !line.ok)) return { ok: false, reason: priced.find((line) => !line.ok).reason, lines: priced };
  const originalSubtotalCents = priced.map((line) => ({ ...line, originalSubtotalCents: Math.round(line.originalSubtotal * 100) }));
  const afterLineDiscount = originalSubtotalCents.reduce((sum, line) => sum + Math.round(line.finalLineTotal * 100), 0);
  const billDiscount = discountCents(billDiscountType, billDiscountValue, afterLineDiscount);
  if (billDiscount === null || billDiscount > afterLineDiscount) return { ok: false, reason: "invalid_bill_discount", lines: priced };
  const allocations = allocateCents(billDiscount, originalSubtotalCents);
  const lines = priced.map((line, index) => ({
    ...line,
    billDiscountAmount: allocations[index] / 100,
    finalLineTotal: roundMoney(line.finalLineTotal - allocations[index] / 100),
    discountAmount: roundMoney(line.discountAmount + allocations[index] / 100),
  }));
  const grossTotal = roundMoney(priced.reduce((sum, line) => sum + line.originalSubtotal, 0));
  const discountTotal = roundMoney(lines.reduce((sum, line) => sum + line.discountAmount, 0));
  return { ok: true, lines, grossTotal, discountTotal, total: roundMoney(grossTotal - discountTotal) };
}
