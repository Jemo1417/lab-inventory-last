import fs from "node:fs";
import path from "node:path";
import { compile, optimize } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

const rootDir = process.cwd();
const technolabsDir = path.join(rootDir, "public", "technolabs");
const outFile = path.join(technolabsDir, "technolabs.css");

const scanner = new Scanner({
  sources: [{ base: technolabsDir, pattern: "**/*.{html,js}", negated: false }],
});

const candidates = scanner.scan();

const sourceCss = [
  '@import "tailwindcss";',
  "@custom-variant dark (&:where(.dark, .dark *));",
  "@theme {",
  '  --font-sans: "Cairo", system-ui, -apple-system, sans-serif;',
  "}",
].join("\n");

const compiler = await compile(sourceCss, {
  base: rootDir,
  onDependency() {},
});

const rawCss = compiler.build(candidates);
const optimized = optimize(rawCss, { file: "technolabs.css", minify: true });
fs.writeFileSync(outFile, optimized.code, "utf8");
console.log(
  `Built ${path.relative(rootDir, outFile)}: ${candidates.length} candidates -> ${(optimized.code.length / 1024).toFixed(1)} KB`
);
