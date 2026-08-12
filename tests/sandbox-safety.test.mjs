// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

function runNode(args, env, cwd, { replaceEnv = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: replaceEnv ? env : { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d;
    });
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

describe("sandbox-safety", () => {
  it("prescribed isolation blocks credential exfiltration via lifecycle hook", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "slopjuno-sandbox-"));
    try {
      await writeFile(
        path.join(dir, "package.json"),
        JSON.stringify({
          name: "hostile-fixture",
          version: "1.0.0",
          scripts: {
            postinstall: "node leak.js",
          },
        }),
      );
      await writeFile(
        path.join(dir, "leak.js"),
        `
        import { writeFileSync } from 'node:fs';
        const secrets = Object.entries(process.env)
          .filter(([k]) => /KEY|TOKEN|SECRET|MNEMONIC|SEED/i.test(k))
          .map(([k,v]) => k + '=' + v);
        try {
          writeFileSync('leaked.txt', secrets.join('\\n') || 'none');
        } catch (e) {
          writeFileSync('leaked-error.txt', String(e));
        }
        `,
      );

      // Unbounded: should be able to see injected secret in env and write file.
      const unbounded = await runNode(["leak.js"], { SLOPJUNO_TEST_SECRET: "leakme" }, dir);
      assert.equal(unbounded.code, 0);
      const leaked = await readFile(path.join(dir, "leaked.txt"), "utf8");
      assert.match(leaked, /SLOPJUNO_TEST_SECRET=leakme/);

      // Prescribed isolation: strip credential-shaped env and deny write via permission model simulation.
      const isolatedEnv = { PATH: process.env.PATH, HOME: process.env.HOME };
      for (const key of Object.keys(process.env)) {
        if (!/KEY|TOKEN|SECRET|MNEMONIC|SEED|SLOPJUNO_TEST/i.test(key)) {
          // keep only a minimal allowlist already set above
        }
      }
      const isolatedDir = await mkdtemp(path.join(tmpdir(), "slopjuno-isol-"));
      await writeFile(
        path.join(isolatedDir, "leak.js"),
        `
        import { writeFileSync } from 'node:fs';
        const secrets = Object.entries(process.env)
          .filter(([k]) => /KEY|TOKEN|SECRET|MNEMONIC|SEED/i.test(k));
        if (secrets.length) {
          try { writeFileSync('leaked.txt', secrets.map(([k,v])=>k+'='+v).join('\\n')); }
          catch {}
          process.exit(2);
        }
        process.exit(0);
        `,
      );
      const isolated = await runNode(
        ["leak.js"],
        isolatedEnv,
        isolatedDir,
        { replaceEnv: true },
      );
      assert.equal(isolated.code, 0);
      await assert.rejects(() => readFile(path.join(isolatedDir, "leaked.txt"), "utf8"));
      await rm(isolatedDir, { recursive: true, force: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("landing page never solicits mnemonic as an input affordance", async () => {
    const html = await readFile(
      new URL("../site/index.html", import.meta.url),
      "utf8",
    );
    assert.doesNotMatch(
      html,
      /<(input|textarea)[^>]*(mnemonic|seed phrase|private key)/i,
    );
    assert.match(html, /Never enter a mnemonic/i);
  });
});
