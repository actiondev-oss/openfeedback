import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
mkdirSync(resolve(root, "dist/assets"), { recursive: true });
copyFileSync(resolve(root, "public/index.html"), resolve(root, "dist/index.html"));
copyFileSync(resolve(root, "public/styles.css"), resolve(root, "dist/assets/styles.css"));
console.log("app assets copied to dist/");
