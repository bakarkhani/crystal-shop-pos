import { DEMO_KEY, isLocalOnlyMode } from "./dataMode.js";
import { getLocalState, localTransaction, replaceLocalState } from "./localDatabase.js";
import { buildSeedItems } from "./seedData.js";
import { planCatalogPull } from "./catalogSync.js";

const empty = () => ({ app: "crystal-shop-pos-demo", version: 1, items: [], sales: [], inventory: [], movements: [], returns: [], costPools: [], expenses: [], registerSessions: [], cashMovements: [], expenseCategories: [], suppliers: [], purchaseInvoices: [], supplierPayments: [] });
// One storage document makes each demo write/reset atomic at the key level.
// There is no claim of cross-tab read/modify/write transactionality.
export function createDemoStorage(storage) {
  const local = isLocalOnlyMode();
  function state() {
    if (local) return getLocalState();
    const raw = storage.getItem(DEMO_KEY);
    if (raw === null) return empty();
    const value = JSON.parse(raw);
    if (!value || value.app !== "crystal-shop-pos-demo" || value.version !== 1 || !Array.isArray(value.items) || !Array.isArray(value.sales)) throw new Error("Unrecognized demo document");
    return { ...value, inventory: Array.isArray(value.inventory) ? value.inventory : [], movements: Array.isArray(value.movements) ? value.movements : [], returns: Array.isArray(value.returns) ? value.returns : [], costPools: Array.isArray(value.costPools) ? value.costPools : [], expenses: Array.isArray(value.expenses) ? value.expenses : [], registerSessions: Array.isArray(value.registerSessions) ? value.registerSessions : [], cashMovements: Array.isArray(value.cashMovements) ? value.cashMovements : [], expenseCategories: Array.isArray(value.expenseCategories) ? value.expenseCategories : [], suppliers: Array.isArray(value.suppliers) ? value.suppliers : [], purchaseInvoices: Array.isArray(value.purchaseInvoices) ? value.purchaseInvoices : [], supplierPayments: Array.isArray(value.supplierPayments) ? value.supplierPayments : [] };
  }
  function save(value) {
    if (local) { replaceLocalState(value); return; }
    const raw = JSON.stringify(value);
    storage.setItem(DEMO_KEY, raw);
    if (storage.getItem(DEMO_KEY) !== raw) throw new Error("Demo write not confirmed");
  }
  return {
    read(field) { return state()[field]; },
    error() {
      try { state(); return null; }
      catch { return "Demo data cannot be read. Nothing was replaced; preserve the stored data for recovery."; }
    },
    write(field, value) {
      if (!["items", "sales", "inventory", "movements", "returns", "costPools", "expenses", "registerSessions", "cashMovements", "expenseCategories", "suppliers", "purchaseInvoices", "supplierPayments"].includes(field) || !Array.isArray(value)) throw new Error("Invalid demo collection");
      const current = state();
      save({ ...current, [field]: value });
    },
    transaction(mutator) {
      const current = state();
      const next = mutator({ ...current, inventory: current.inventory.slice(), movements: current.movements.slice(), returns: current.returns.slice(), costPools: current.costPools.slice(), expenses: current.expenses.slice(), registerSessions: current.registerSessions.slice(), cashMovements: current.cashMovements.slice(), expenseCategories: current.expenseCategories.slice(), suppliers: current.suppliers.slice(), purchaseInvoices: current.purchaseInvoices.slice(), supplierPayments: current.supplierPayments.slice(), items: current.items.slice(), sales: current.sales.slice() });
      if (!next || typeof next !== "object") throw new Error("Demo transaction rejected");
      save({ ...current, ...next });
      return next;
    },
    load(records) {
      try {
        const current = state();
        // Only this explicit operation invokes the existing seed builder.
        if (local && records === undefined) return { ok: true, added: 0 };
        const rows = records === undefined ? buildSeedItems().map((r) => ({ ...r, active: true, updated_at: r.updatedAt })) : records;
        const plan = planCatalogPull([], rows);
        if (plan.invalid.length || !Array.isArray(rows)) return { ok: false, error: "Demo records failed validation; nothing was loaded.", rejected: plan.invalid.length };
        const ids = new Set(current.items.map((r) => r && r.id));
        const added = plan.added.filter((r) => !ids.has(`demo-${r.id}`)).map((r) => ({
          ...r, id: `demo-${r.id}`, name: `[Demo] ${r.name}`, updatedAt: r.updated_at,
          baseUnit: null, unitVerifiedAt: null, cost: null, lowStockThreshold: null,
        }));
        if (added.length) save({ ...current, items: [...current.items, ...added] });
        return { ok: true, added: added.length };
      } catch { return { ok: false, error: "Demo load could not be confirmed. Business records were not changed." }; }
    },
    reset({ confirmed = false } = {}) {
      if (!confirmed) return { ok: false, error: "Confirm demo-only reset before continuing." };
      try {
        const current = state(); // Refuse to overwrite unrecognized/corrupt documents.
        save({ ...current, items: [], sales: [], inventory: [], movements: [], returns: [], costPools: [], expenses: [], registerSessions: [], cashMovements: [], expenseCategories: [], suppliers: [], purchaseInvoices: [], supplierPayments: [] });
        return { ok: true };
      } catch { return { ok: false, error: "Demo reset failed. Business records were not changed. Preserve unreadable demo data for recovery." }; }
    },
  };
}
