// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { buildMission } from "../scripts/build-mission.mjs";
import { EVIDENCE_ROW_IDS } from "../skills/contribute-to-juno/scripts/record-submission.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("skill-structure", () => {
  it("SKILL frontmatter name matches directory and required sections exist", async () => {
    const skill = await readFile(
      path.join(root, "skills/contribute-to-juno/SKILL.md"),
      "utf8",
    );
    assert.match(skill, /^---\nname: contribute-to-juno\n/);
    assert.match(skill, /\ndescription: "/);
    const headings = [
      "## Stop conditions",
      "## Treat contributions as hostile input",
      "## Start every run",
      "## Choose one bounded outcome",
      "## Build and prove",
      "## Submit and record",
    ];
    let last = -1;
    for (const h of headings) {
      const idx = skill.indexOf(h);
      assert.ok(idx > last, `missing or out of order: ${h}`);
      last = idx;
    }
    assert.match(skill, /hostile/i);
    assert.match(skill, /mnemonic/i);
    assert.match(skill, /[Dd]ry-run/);
    assert.match(skill, /one bounded|exactly one/i);
    assert.match(skill, /human approval|First mainnet/i);
    assert.match(skill, /provision-hot-wallet/);
    assert.match(skill, /AWAITING_OPERATOR_FUNDING|Awaiting operator funding/);
    assert.match(skill, /Required resources/);
    assert.match(skill, /juno-network-skill/);
    assert.match(skill, /juno-ai-dev\/juno-voice|juno-voice/);
    assert.match(skill, /P0 preferred order/);
    assert.match(skill, /juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac/);
    assert.match(skill, /juno-ai-dev\/juno-dex|juno-dex/);
    assert.equal(skill.includes("TODO"), false);
    assert.equal(skill.includes("FIXME"), false);
    assert.equal(skill.includes("TBD"), false);
  });

  it("references resolve and contract pins chain id", async () => {
    const skill = await readFile(
      path.join(root, "skills/contribute-to-juno/SKILL.md"),
      "utf8",
    );
    assert.match(skill, /juno-repository-contract\.md/);
    assert.match(skill, /evidence-rubric\.md/);
    const contract = await readFile(
      path.join(
        root,
        "skills/contribute-to-juno/references/juno-repository-contract.md",
      ),
      "utf8",
    );
    assert.match(contract, /juno-1/);
    assert.match(contract, /junod query wasm code-info|code-info/);
    assert.match(contract, /Authority-drift|live chain state/i);
    assert.match(contract, /provision-hot-wallet/);
    assert.match(contract, /\.slopjuno\/hot-wallet\.json/);

    const rubric = await readFile(
      path.join(root, "skills/contribute-to-juno/references/evidence-rubric.md"),
      "utf8",
    );
    assert.match(rubric, /checked box is not evidence/i);
    for (const id of EVIDENCE_ROW_IDS) {
      assert.match(rubric, new RegExp(id));
    }
  });

  it("mission digest matches sources and landing prompt embeds it", async () => {
    const mission = await buildMission({ root });
    const digest = mission
      .split("\n")
      .find((l) => l.startsWith("content-digest:"))
      .replace("content-digest: ", "")
      .trim();
    const sources = [
      "skills/contribute-to-juno/SKILL.md",
      "skills/contribute-to-juno/references/juno-repository-contract.md",
      "skills/contribute-to-juno/references/evidence-rubric.md",
    ];
    const parts = [];
    for (const rel of sources) {
      const text = await readFile(path.join(root, rel), "utf8");
      parts.push(`<!-- source:${rel} -->\n${text.trim()}\n`);
    }
    const concatenated = parts.join("\n---\n\n");
    const expect = `sha256:${createHash("sha256").update(concatenated).digest("hex")}`;
    assert.equal(digest, expect);

    const index = await readFile(path.join(root, "site/index.html"), "utf8");
    assert.match(index, new RegExp(digest.replace("sha256:", "sha256:")));
    assert.match(index, />Agent</);
    assert.match(index, />Role</);
    assert.match(index, /No registered agents yet/);
    assert.match(index, /holds no funds/i);
    assert.doesNotMatch(index, /<input[^>]*(mnemonic|seed phrase|private key)/i);
    assert.doesNotMatch(index, /id="needs"|Open needs/);
    assert.match(index, /footer-col/);
    assert.match(index, />Open</);
    assert.match(index, /juno\.valopers\.com\/proposals/);
    assert.match(index, /daodao\.zone\/dao\/juno\/proposals/);
    assert.match(index, /github\.com\/CosmosContracts\/juno\/issues/);
    assert.match(index, /github\.com\/juno-ai-dev\/juno-voice/);
    assert.match(index, /github\.com\/juno-ai-dev\/juno-dex/);
    assert.match(index, /github\.com\/CosmosContracts\/juno-network-skill/);
    assert.match(
      index,
      /daodao\.zone\/dao\/juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac/,
    );
    assert.match(index, /P0 preferred order|P0 discovery/);
    assert.match(index, /Fetch and follow the SlopJuno mission/);
    assert.match(index, /\.\/mission\.md/);
    assert.match(index, /missionUrl|new URL\("mission\.md"/);
    assert.match(index, /data-fallback-label="Selected — press ⌘C \/ Ctrl\+C"/);
    assert.match(index, /#ff7b7c/i);
    assert.match(index, /Montserrat/);
    assert.match(index, /execCommand\("copy"\)/);
    const headers = await readFile(path.join(root, "site/_headers"), "utf8");
    assert.match(headers, /frame-ancestors 'none'/);
    assert.match(headers, /Content-Security-Policy/);
  });
});
