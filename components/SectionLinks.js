import Link from "next/link";

const links = {
  inventory: [["/inventory", "Stock"], ["/manage", "Products & backup"], ["/purchases", "Purchases & receiving"]],
  sales: [["/pos", "New sale"], ["/sales", "Sales & returns"]],
  finance: [["/finance", "Finance overview"], ["/expenses", "Expenses"], ["/register", "Cash register"]],
  reports: [["/financials", "Profit & inventory reports"]],
};

export default function SectionLinks({ section }) {
  return <nav className="card" aria-label={`${section} tools`}><div className="form-grid">
    {(links[section] || []).map(([href, label]) => <Link className="btn secondary" href={href} key={href}>{label}</Link>)}
  </div></nav>;
}
