// Writes frontend/openapi.json from the FastAPI app (no database needed).
// Uses the backend virtualenv when present, else $PYTHON, else `python`.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const venv = process.platform === "win32"
  ? path.join(root, "backend", ".venv", "Scripts", "python.exe")
  : path.join(root, "backend", ".venv", "bin", "python");
const python = existsSync(venv) ? venv : process.env.PYTHON || "python";

execFileSync(python, [path.join(root, "scripts", "export_openapi.py")], { stdio: "inherit" });
