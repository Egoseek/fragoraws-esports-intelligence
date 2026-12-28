/**
 * The tests run with Node alone. It takes the types out of the files by itself, but their imports are written for the
 * bundler, so this finds the files: "@/lib/…" is src/lib/…, and the ending .ts can be left out. Packages find their
 * own files.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const SOURCE = new URL("../src/", import.meta.url);

// No test may reach the API of the app: there, the AI costs money.
process.env.NEXT_PUBLIC_API_URL = "http://api.test/api/v1";

registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.includes("/node_modules/")) return next(name, context);
    const place = name.startsWith("@/") ? new URL(name.slice(2), SOURCE) : name.startsWith(".") ? new URL(name, context.parentURL) : undefined;
    const file = place && [`${place.href}.ts`, place.href].find((href) => /\.\w+$/.test(href) && existsSync(fileURLToPath(href)));
    const found = next(file ?? name, context);
    return found.url.endsWith(".ts") ? { ...found, format: "module-typescript" } : found;
  },
});
