import { isDemoMode } from "./dataMode";
// Browser download helpers (backups, CSV). Never include sessions or keys.

export function downloadText(filename, text, type = "text/plain") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = isDemoMode() ? `DEMO-${filename}` : filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJSON(filename, value) {
  downloadText(filename, JSON.stringify(value, null, 2), "application/json");
}

export function stamp() {
  return new Date().toISOString().replace(/[:]/g, "-").slice(0, 19);
}
