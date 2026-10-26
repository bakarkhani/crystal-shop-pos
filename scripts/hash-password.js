// Usage: node scripts/hash-password.js "your-new-password"
// Prints a SHA-256 hash to put in NEXT_PUBLIC_ADMIN_PASS_HASH.
const crypto = require("crypto");

const pw = process.argv[2];
if (!pw) {
  console.log("Usage: node scripts/hash-password.js \"your-new-password\"");
  process.exit(1);
}
const hash = crypto.createHash("sha256").update(pw, "utf8").digest("hex");
console.log("\nSHA-256 hash for NEXT_PUBLIC_ADMIN_PASS_HASH:\n");
console.log(hash);
console.log("\nSet this (and NEXT_PUBLIC_ADMIN_USER) in your .env.local / Vercel env vars.\n");
