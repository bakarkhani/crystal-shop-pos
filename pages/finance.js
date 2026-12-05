import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import SectionLinks from "../components/SectionLinks";

function FinancePage() {
  return <><Head><title>Finance | Crystal Shop</title></Head><Nav title="Finance" /><main className="container">
    <SectionLinks section="finance" />
    <div className="card"><h2>Shop finance</h2><p className="hint">Record operating expenses and reconcile shop cash. Revenue, refunds, purchase costs, COGS and profit are summarized under Reports.</p></div>
    <div className="summary-grid"><div className="card summary-tile"><h3>Expenses</h3><p className="hint">Record cash, bank or digital operating costs.</p></div><div className="card summary-tile"><h3>Cash register</h3><p className="hint">Open the register, review expected cash and reconcile the counted amount.</p></div></div>
  </main></>;
}

export default function Finance() { return <RequireAuth role="owner"><FinancePage /></RequireAuth>; }
