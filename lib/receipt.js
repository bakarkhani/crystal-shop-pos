import { formatRs } from "./salesHistory";

export function receiptModel(sale, { shopName = "Crystal Shop", address = "", contact = "" } = {}) {
  const lines = Array.isArray(sale?.lines) ? sale.lines : [];
  return {
    shopName,
    address,
    contact,
    demo: sale?.demo === true,
    reference: sale?.id || "Unavailable",
    dateISO: sale?.dateISO || null,
    cashier: sale?.actor || sale?.cashierLabel || "Unavailable",
    lines: lines.map((line) => ({ name: line.name || "Unknown item", variant: [line.brand, line.size, line.packType].filter(Boolean).join(" · "), unit: line.sellingUnit || "unit", qty: line.qty ?? "?", originalUnitPrice: line.regularUnitPrice ?? line.unitPrice ?? null, discount: line.lineDiscount !== undefined || line.billDiscount !== undefined ? (Number(line.lineDiscount || 0) + Number(line.billDiscount || 0)) : null, total: line.lineTotal ?? null })),
    subtotal: sale?.grossTotal ?? sale?.subtotal ?? null,
    discount: sale?.totalDiscount ?? null,
    total: sale?.total ?? null,
    received: sale?.amountReceived ?? null,
    change: sale?.change ?? null,
    paymentMethod: sale?.paymentMethod || "cash",
  };
}

export function receiptText(sale, options) {
  const model = receiptModel(sale, options);
  const rows = [model.shopName, model.demo ? "DEMO RECEIPT - NOT A REAL SALE" : "", model.address, model.contact, `Receipt: ${model.reference}`, model.dateISO ? new Date(model.dateISO).toLocaleString() : "Date unavailable", `Cashier: ${model.cashier}`, "------------------------------"];
  model.lines.forEach((line) => rows.push(`${line.name}${line.variant ? ` (${line.variant})` : ""} x${line.qty} ${line.unit}  ${formatRs(line.total)}`));
  rows.push("------------------------------", `Subtotal: ${formatRs(model.subtotal)}`, `Discount: ${formatRs(model.discount)}`, `Total: ${formatRs(model.total)}`, `Paid: ${formatRs(model.received)}`, `Change: ${formatRs(model.change)}`, `Method: ${model.paymentMethod}`);
  return rows.filter(Boolean).join("\n");
}

export function receiptHtml(sale, options) {
  const model = receiptModel(sale, options);
  const esc = (value) => String(value ?? "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lines = model.lines.map((line) => `<tr><td>${esc(line.name)}<small>${esc(line.variant)} · ${esc(line.unit)}</small></td><td>${esc(line.qty)}</td><td>${esc(formatRs(line.total))}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${esc(model.reference)}</title><style>@page{size:auto;margin:4mm}body{font:12px/1.35 Arial,sans-serif;max-width:72mm;margin:auto}h1{font-size:16px;text-align:center;margin:0 0 4px}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse;margin-top:8px}td{padding:2px 0;vertical-align:top}td:nth-child(2),td:nth-child(3){text-align:right}small{display:block;color:#555}.rule{border-top:1px dashed #555;margin:6px 0}.total{font-weight:bold;font-size:14px}</style></head><body><h1>${esc(model.shopName)}</h1>${model.demo ? "<p><strong>DEMO RECEIPT</strong></p>" : ""}<p>${esc(model.address)}</p><p>${esc(model.contact)}</p><p>${esc(model.reference)}<br>${esc(model.dateISO ? new Date(model.dateISO).toLocaleString() : "Date unavailable")}</p><div class="rule"></div><table><tbody>${lines}</tbody></table><div class="rule"></div><p>Subtotal: ${esc(formatRs(model.subtotal))}</p><p>Discount: ${esc(formatRs(model.discount))}</p><p class="total">Total: ${esc(formatRs(model.total))}</p><p>Paid: ${esc(formatRs(model.received))} · Change: ${esc(formatRs(model.change))}</p><p>Method: ${esc(model.paymentMethod)}</p></body></html>`;
}
