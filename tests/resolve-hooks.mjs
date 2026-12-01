// Resolve "./store" → "./store.js" for relative imports without an extension.
export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\.[cm]?js$|\.json$/.test(specifier)) {
    try {
      return await nextResolve(`${specifier}.js`, context);
    } catch {
      /* fall through to the default resolution */
    }
  }
  return nextResolve(specifier, context);
}
