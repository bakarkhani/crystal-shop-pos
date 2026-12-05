import { authorizeRequest } from "./access.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORBIDDEN_INPUT_KEYS = new Set([
  "actor", "actor_id", "user_id", "role", "created_at", "updated_at",
  "recorded_at", "server_timestamp", "finalized_at", "opened_at", "closed_at",
]);

const COMMON_INVENTORY = ["product_variant_id", "selling_unit", "quantity", "packs", "pieces_per_pack", "balance"];
export const TRUSTED_RPC_OPERATIONS = Object.freeze({
  "manage-product": {
    rpc: "trusted_manage_product", ownerOnly: true,
    fields: ["item_id", "product_variant_id", "name", "category", "brand", "size", "pieces_per_pack", "sku", "barcode", "selling_unit", "selling_price", "active"],
    independentFlag: "POS_PRODUCT_ADMIN_ENABLED",
  },
  "opening-stock": { rpc: "trusted_opening_stock", ownerOnly: true, fields: COMMON_INVENTORY },
  "receive-stock": { rpc: "trusted_receive_stock", ownerOnly: true, fields: COMMON_INVENTORY },
  "open-pack": { rpc: "trusted_open_pack", ownerOnly: true, fields: [...COMMON_INVENTORY, "packs_opened", "pieces_per_pack"] },
  "adjust-inventory": { rpc: "trusted_adjust_inventory", ownerOnly: true, fields: COMMON_INVENTORY },
  checkout: { rpc: "trusted_checkout", ownerOnly: false, fields: ["sale_id", "total", "change", "payment_method"] },
  return: { rpc: "trusted_return", ownerOnly: true, fields: ["return_id", "sale_id", "refund_total", "refund_method"] },
  "create-supplier": { rpc: "trusted_create_supplier", ownerOnly: true, fields: ["supplier_id", "id", "name", "active"] },
  "update-supplier": { rpc: "trusted_update_supplier", ownerOnly: true, fields: ["supplier_id", "id", "name", "active"] },
  "archive-supplier": { rpc: "trusted_archive_supplier", ownerOnly: true, fields: ["supplier_id", "id", "name", "active"] },
  "create-purchase-draft": { rpc: "trusted_create_purchase_draft", ownerOnly: true, fields: ["purchase_id", "status", "total"] },
  "update-purchase-draft": { rpc: "trusted_update_purchase_draft", ownerOnly: true, fields: ["purchase_id", "status", "total"] },
  "finalize-purchase": { rpc: "trusted_finalize_purchase", ownerOnly: true, fields: ["purchase_id", "total", "amount_paid", "outstanding", "payment_status", "status"] },
  "supplier-payment": { rpc: "trusted_supplier_payment", ownerOnly: true, fields: ["purchase_id", "payment_id", "amount_paid", "outstanding", "payment_status"] },
  "create-expense-category": { rpc: "trusted_create_expense_category", ownerOnly: true, fields: ["category_id", "id", "name", "active"] },
  "archive-expense-category": { rpc: "trusted_archive_expense_category", ownerOnly: true, fields: ["category_id", "id", "name", "active"] },
  "record-expense": { rpc: "trusted_record_expense", ownerOnly: true, fields: ["expense_id", "amount", "payment_method", "session_id"] },
  "open-register": { rpc: "trusted_open_register", ownerOnly: false, fields: ["session_id", "register_reference", "opening_cash", "status"] },
  "cash-adjustment": { rpc: "trusted_cash_adjustment", ownerOnly: true, fields: ["movement_id", "session_id", "movement_type", "amount", "signed_amount"] },
  "close-register": {
    rpc: "trusted_close_register", ownerOnly: true,
    fields: ["operation_id", "session_id", "expected_cash", "counted_cash", "discrepancy", "reason", "created_at"],
    featureFlag: "POS_REGISTER_CLOSE_ENABLED",
    blockedReason: "Register closing is disabled until isolated operational acceptance is explicitly enabled.",
  },
});

function hasForbiddenInput(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(hasForbiddenInput);
  return Object.entries(value).some(([key, child]) => FORBIDDEN_INPUT_KEYS.has(key) || hasForbiddenInput(child));
}

function sanitize(value, fields) {
  if (Array.isArray(value)) return value.map((row) => sanitize(row, fields));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(fields.filter((field) => Object.prototype.hasOwnProperty.call(value, field)).map((field) => [field, value[field]]));
}

function mappedError(error) {
  const code = typeof error?.code === "string" ? error.code : "";
  if (code === "42501") return { status: 403, reason: "Permission denied." };
  if (code === "40908") return { status: 409, reason: "This product changed on another device. Refresh and review it before saving." };
  if (code === "23505") return { status: 409, reason: "Duplicate SKU/barcode or conflicting operation. Nothing was changed." };
  if (["23514", "55000"].includes(code)) return { status: 409, reason: "The operation conflicts with current business state." };
  if (["22023", "22P02"].includes(code)) return { status: 422, reason: "The request was rejected as invalid." };
  return { status: 503, reason: "The trusted transaction service is unavailable." };
}

const writesEnabledByEnvironment = () => process.env.POS_TRUSTED_WRITES_ENABLED === "true";

export function createTrustedRpcHandler({ authorize = authorizeRequest, writesEnabled = writesEnabledByEnvironment, operationEnabled = (flag) => process.env[flag] === "true" } = {}) {
  return async function trustedRpcHandler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Vary", "Authorization");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ ok: false, reason: "This endpoint accepts trusted transaction requests only." });
    }
    const operation = Array.isArray(req.query?.operation) ? "" : req.query?.operation;
    const contract = TRUSTED_RPC_OPERATIONS[operation];
    if (!contract) return res.status(404).json({ ok: false, reason: "Unknown trusted operation." });

    const access = await authorize(req, { ownerOnly: contract.ownerOnly });
    if (access.status !== 200) return res.status(access.status).json(access.body);
    if (req.headers?.["x-pos-data-mode"] === "demo") return res.status(403).json({ ok: false, reason: "Business writes are unavailable in Demo Mode." });
    const writeEnabled = contract.independentFlag
      ? operationEnabled(contract.independentFlag)
      : (typeof writesEnabled === "function" ? writesEnabled() : writesEnabled);
    if (!writeEnabled) {
      return res.status(503).json({ ok: false, reason: "Trusted database writes are disabled." });
    }
    if (contract.featureFlag && !operationEnabled(contract.featureFlag)) return res.status(503).json({ ok: false, reason: contract.blockedReason });

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "request")) {
      return res.status(422).json({ ok: false, reason: "Invalid trusted transaction envelope." });
    }
    const request = body.request;
    if (!request || typeof request !== "object" || Array.isArray(request) || !UUID.test(request.operation_id || "") || hasForbiddenInput(request)) {
      return res.status(422).json({ ok: false, reason: "Invalid trusted transaction request." });
    }

    const args = { p_request: request };
    try {
      const { data, error } = await access.client.rpc(contract.rpc, args);
      if (error) {
        const mapped = mappedError(error);
        return res.status(mapped.status).json({ ok: false, reason: mapped.reason, code: error.code || "UNAVAILABLE" });
      }
      return res.status(200).json({ ok: true, operation, result: sanitize(data, contract.fields) });
    } catch {
      return res.status(503).json({ ok: false, reason: "The trusted transaction service is unavailable." });
    }
  };
}
