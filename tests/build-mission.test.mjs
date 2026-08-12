// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildMission } from "../scripts/build-mission.mjs";

describe("build-mission", () => {
  it("fails when a source is missing", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "mission-miss-"));
    try {
      await mkdir(path.join(dir, "skills/contribute-to-juno/references"), {
        recursive: true,
      });
      await writeFile(path.join(dir, "skills/contribute-to-juno/SKILL.md"), "x");
      await assert.rejects(() => buildMission({ root: dir }), /missing mission source/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("identical inputs are byte-identical", async () => {
    const a = await buildMission();
    const b = await buildMission();
    assert.equal(a, b);
  });
});
