import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const moduleRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export function siteRoot() {
  if (fs.existsSync(path.join(moduleRoot, "reading-speed"))) return moduleRoot;
  if (fs.existsSync(path.join(process.cwd(), "reading-speed"))) return process.cwd();
  return moduleRoot;
}
