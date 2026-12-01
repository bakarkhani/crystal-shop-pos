// Lets Node's built-in test runner load the app's lib/ modules, which use
// extensionless ESM imports (as Next.js allows). No dependencies needed.
import { register } from "node:module";

register(new URL("./resolve-hooks.mjs", import.meta.url));
