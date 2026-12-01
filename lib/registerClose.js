const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY = /^\d+(?:\.\d{1,2})?$/;
export const REGISTER_CLOSE_ATTEMPT_KEY = "crystal_operational_register_close_attempt";
export const REGISTER_SESSION_DETAIL_KEY = "crystal_operational_register_session_detail";

export function createRegisterCloseAttempt({ operationId, sessionId, countedCash, reason = "" }) {
  const countedText = String(countedCash ?? "").trim();
  const cleanReason = String(reason || "").trim();
  if (!UUID.test(operationId || "") || !UUID.test(sessionId || "") || !MONEY.test(countedText)) {
    throw new Error("Enter a valid non-negative counted cash amount with no more than two decimal places.");
  }
  const counted = Number(countedText);
  if (!Number.isFinite(counted) || counted > 9999999999999999 || cleanReason.length > 500) {
    throw new Error("The register-close values are outside the supported range.");
  }
  return Object.freeze({
    operation_id: operationId,
    session_id: sessionId,
    counted_cash: counted,
    ...(cleanReason ? { reason: cleanReason } : {}),
  });
}

export function saveRegisterCloseAttempt(storage, request) {
  storage?.setItem(REGISTER_CLOSE_ATTEMPT_KEY, JSON.stringify(request));
}

export function loadRegisterCloseAttempt(storage, sessionId) {
  try {
    const value = JSON.parse(storage?.getItem(REGISTER_CLOSE_ATTEMPT_KEY) || "null");
    return value && value.session_id === sessionId
      ? createRegisterCloseAttempt({ operationId: value.operation_id, sessionId: value.session_id, countedCash: value.counted_cash, reason: value.reason })
      : null;
  } catch { return null; }
}

export function clearRegisterCloseAttempt(storage) {
  try { storage?.removeItem(REGISTER_CLOSE_ATTEMPT_KEY); } catch { /* storage is recovery-only */ }
}

export function parseRegisterCloseResult(value, request) {
  const expected = Number(value?.expected_cash);
  const counted = Number(value?.counted_cash);
  const discrepancy = Number(value?.discrepancy);
  if (!value || value.operation_id !== request.operation_id || value.session_id !== request.session_id
      || ![expected, counted, discrepancy].every(Number.isFinite)
      || Math.round((counted - expected) * 100) !== Math.round(discrepancy * 100)) {
    throw new Error("The trusted service returned an invalid reconciliation result.");
  }
  return {
    operationId: value.operation_id,
    sessionId: value.session_id,
    expectedCash: expected,
    countedCash: counted,
    discrepancy,
    reason: value.reason || "",
    createdAt: value.created_at || null,
  };
}
