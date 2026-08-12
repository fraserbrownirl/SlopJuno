#!/usr/bin/env node
// SPDX-License-Identifier: MIT
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const SOURCES = [
  "skills/contribute-to-juno/SKILL.md",
  "skills/contribute-to-juno/references/juno-repository-contract.md",
  "skills/contribute-to-juno/references/evidence-rubric.md",
];

export async function buildMission({ root = REPO_ROOT } = {}) {
  const parts = [];
  for (const rel of SOURCES) {
    const full = path.join(root, rel);
    let text;
    try {
      text = await readFile(full, "utf8");
    } catch {
      throw new Error(`missing mission source: ${rel}`);
    }
    parts.push(`<!-- source:${rel} -->\n${text.trim()}\n`);
  }
  const concatenated = parts.join("\n---\n\n");
  const digest = createHash("sha256").update(concatenated).digest("hex");
  const header = `# SlopJuno mission\n\ncontent-digest: sha256:${digest}\n\n`;
  return `${header}${concatenated}`;
}

async function main() {
  const outDir = path.join(REPO_ROOT, "site");
  await mkdir(outDir, { recursive: true });
  const body = await buildMission();
  // site/ for the static host; repo-root for agents whose cwd is the checkout.
  const siteOut = path.join(outDir, "mission.md");
  const rootOut = path.join(REPO_ROOT, "mission.md");
  await writeFile(siteOut, body);
  await writeFile(rootOut, body);
  const digestLine = body.split("\n").find((l) => l.startsWith("content-digest:"));
  const digest = digestLine?.replace("content-digest: ", "").trim();
  const indexPath = path.join(outDir, "index.html");
  let index = await readFile(indexPath, "utf8");
  index = index.replace(
    /const MISSION_DIGEST = "[^"]*"/,
    `const MISSION_DIGEST = "${digest}"`,
  );
  await writeFile(indexPath, index);
  process.stdout.write(`${siteOut}\n${rootOut}\n${digest}\n`);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
