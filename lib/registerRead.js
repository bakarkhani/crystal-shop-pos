const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isMoney = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));

export function parseCurrentRegister(value) {
  if (!isRecord(value) || !Object.hasOwn(value, "session") || !Object.hasOwn(value, "expected_cash")
      || !Array.isArray(value.movements) || !Object.hasOwn(value, "reconciliation")) {
    throw new Error("Invalid current register response.");
  }

  let session = null;
  if (value.session !== null) {
    const row = value.session;
    if (!isRecord(row) || !UUID.test(row.id || "") || typeof row.register_reference !== "string"
        || !isMoney(row.opening_cash) || !isDate(row.opened_at)
        || !(row.opened_by_name === null || typeof row.opened_by_name === "string")
        || !["open", "closed"].includes(row.status)
        || !Object.hasOwn(row, "actual_closing_cash") || !Object.hasOwn(row, "expected_closing_cash")
        || !Object.hasOwn(row, "discrepancy") || !Object.hasOwn(row, "closed_at")) {
      throw new Error("Invalid current register session.");
    }
    session = {
      id: row.id,
      registerReference: row.register_reference,
      openingCash: row.opening_cash,
      openingAt: row.opened_at,
      openedByName: row.opened_by_name,
      status: row.status,
      actualClosingCash: row.actual_closing_cash,
      expectedClosingCash: row.expected_closing_cash,
      discrepancy: row.discrepancy,
      closedAt: row.closed_at,
    };
  }

  if (value.expected_cash !== null && !isMoney(value.expected_cash)) {
    throw new Error("Invalid expected cash.");
  }
  if (session?.status === "open" && !isMoney(value.expected_cash)) {
    throw new Error("Expected cash is missing for the open register.");
  }

  const movements = value.movements.map((row) => {
    if (!isRecord(row) || !UUID.test(row.id || "") || typeof row.movement_type !== "string"
        || typeof row.signed_amount !== "number" || !Number.isFinite(row.signed_amount) || !isDate(row.created_at)) {
      throw new Error("Invalid register movement.");
    }
    return { id: row.id, type: row.movement_type, signedAmount: row.signed_amount, recordedAt: row.created_at };
  });

  let reconciliation = null;
  if (value.reconciliation !== null) {
    const row = value.reconciliation;
    if (!isRecord(row) || !isMoney(row.expected_cash) || !isMoney(row.counted_cash)
        || typeof row.discrepancy !== "number" || !Number.isFinite(row.discrepancy)
        || Math.round((row.counted_cash - row.expected_cash) * 100) !== Math.round(row.discrepancy * 100)
        || !(row.reason === null || typeof row.reason === "string") || !isDate(row.created_at)) {
      throw new Error("Invalid register reconciliation.");
    }
    reconciliation = {
      expectedCash: row.expected_cash,
      countedCash: row.counted_cash,
      discrepancy: row.discrepancy,
      reason: row.reason || "",
      createdAt: row.created_at,
    };
  }

  return { session, expectedCash: value.expected_cash, movements, reconciliation };
}
