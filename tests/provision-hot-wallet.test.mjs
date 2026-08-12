// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  publicWalletRecord,
  writeWalletConfig,
  readWalletConfig,
  ensureHotWallet,
  formatOperatorFundMessage,
  assertNoMnemonicLeak,
  DEFAULT_MIN_UJUNO,
} from "../skills/contribute-to-juno/scripts/provision-hot-wallet.mjs";

describe("provision-hot-wallet", () => {
  it("publicWalletRecord drops mnemonic fields", () => {
    const clean = publicWalletRecord({
      keyName: "slopjuno-hot",
      address: "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
      mnemonic: "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
      keyringBackend: "test",
    });
    assert.equal(clean.keyName, "slopjuno-hot");
    assert.equal(clean.mnemonic, undefined);
    assert.match(JSON.stringify(clean), /juno1/);
    assert.doesNotMatch(JSON.stringify(clean), /abandon/);
  });

  it("formatOperatorFundMessage asks operator to fund without mnemonic", () => {
    const msg = formatOperatorFundMessage({
      address: "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
      keyName: "slopjuno-hot",
      minUjuno: DEFAULT_MIN_UJUNO,
    });
    assert.match(msg, /AWAITING_OPERATOR_FUNDING/);
    assert.match(msg, /juno1qqqq/);
    assert.doesNotMatch(msg, /mnemonic/i);
    assertNoMnemonicLeak(msg);
  });

  it("ensure creates config via junod mock and stops when underfunded", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "slopjuno-wallet-"));
    try {
      const runJunod = async (args) => {
        if (args[0] === "keys" && args[1] === "show") {
          return { code: 1, stdout: "", stderr: "not found" };
        }
        if (args[0] === "keys" && args[1] === "add") {
          return {
            code: 0,
            stdout: JSON.stringify({
              name: "slopjuno-hot",
              address: "juno1agentcreatedhotwalletaddressxxxxxxxxxxxxxxxx",
              mnemonic:
                "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
            }),
            stderr: "",
          };
        }
        return { code: 1, stdout: "", stderr: "unexpected" };
      };
      const fetchImpl = async () => ({
        ok: true,
        json: async () => ({ balances: [] }),
      });

      const result = await ensureHotWallet({
        root,
        runJunod,
        fetchImpl,
        minUjuno: DEFAULT_MIN_UJUNO,
      });

      assert.equal(result.created, true);
      assert.equal(result.funded, false);
      assert.match(result.message, /AWAITING_OPERATOR_FUNDING/);
      assert.match(result.message, /juno1agentcreated/);
      assert.doesNotMatch(result.message, /abandon/);
      assert.doesNotMatch(result.message, /"mnemonic"/i);

      const onDisk = JSON.parse(
        await readFile(path.join(root, ".slopjuno/hot-wallet.json"), "utf8"),
      );
      assert.equal(onDisk.address, result.record.address);
      assert.equal(onDisk.mnemonic, undefined);
      assert.doesNotMatch(JSON.stringify(onDisk), /abandon/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ensure reuses existing config and reports HOT_WALLET_READY when funded", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "slopjuno-wallet-"));
    try {
      await writeWalletConfig(
        {
          keyName: "slopjuno-hot",
          address: "juno1fundedhotwalletaddressyyyyyyyyyyyyyyyyyyyy",
          keyringBackend: "test",
        },
        root,
      );
      const runJunod = async () => {
        throw new Error("junod should not be called when config exists");
      };
      const fetchImpl = async () => ({
        ok: true,
        json: async () => ({
          balances: [{ denom: "ujuno", amount: String(DEFAULT_MIN_UJUNO) }],
        }),
      });

      const result = await ensureHotWallet({
        root,
        runJunod,
        fetchImpl,
        minUjuno: DEFAULT_MIN_UJUNO,
      });
      assert.equal(result.created, false);
      assert.equal(result.funded, true);
      assert.match(result.message, /HOT_WALLET_READY/);
      const again = await readWalletConfig(root);
      assert.equal(again.address, result.record.address);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
