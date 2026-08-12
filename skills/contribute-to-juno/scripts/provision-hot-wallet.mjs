#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Disposable hot-wallet provisioner for contribute-to-juno.
 *
 * Creates a `test` keyring key via `junod` when missing, writes only
 * {keyName, address, ...} to disk (never a mnemonic), and tells the operator
 * which juno1… to fund. Mnemonic bytes from `junod keys add` stay inside this
 * process and are discarded — do not re-print them to the agent.
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

export const DEFAULT_KEY_NAME = "slopjuno-hot";
export const DEFAULT_KEYRING_BACKEND = "test";
/** Suggested welcome float: 5 JUNO in ujuno. */
export const DEFAULT_MIN_UJUNO = 5_000_000;
export const DEFAULT_LCD =
  process.env.JUNO_LCD || "https://juno-rest.publicnode.com";
export const DEFAULT_CHAIN_ID = process.env.JUNO_CHAIN_ID || "juno-1";

export function walletDir(root = REPO_ROOT) {
  return path.join(root, ".slopjuno");
}

export function walletConfigPath(root = REPO_ROOT) {
  return path.join(walletDir(root), "hot-wallet.json");
}

/**
 * Strip any mnemonic-shaped fields before persistence or agent-facing output.
 */
export function publicWalletRecord(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("wallet record required");
  }
  const address = String(raw.address || "").trim();
  const keyName = String(raw.keyName || raw.name || "").trim();
  if (!/^juno1[0-9a-z]{38,60}$/.test(address)) {
    throw new Error(`invalid juno address: ${address || "(empty)"}`);
  }
  if (!keyName) {
    throw new Error("keyName required");
  }
  return {
    keyName,
    address,
    keyringBackend: String(raw.keyringBackend || DEFAULT_KEYRING_BACKEND),
    chainId: String(raw.chainId || DEFAULT_CHAIN_ID),
    createdAt: raw.createdAt || new Date().toISOString(),
    note: "Disposable hot wallet. Not secure custody. Fund only a small welcome float.",
  };
}

export function assertNoMnemonicLeak(text) {
  const s = String(text || "");
  if (/\b(mnemonic|seed phrase)\b/i.test(s) && /\b([a-z]+\s+){11,}[a-z]+\b/i.test(s)) {
    throw new Error("refusing to emit mnemonic-shaped content to agent stdout");
  }
  if (/"mnemonic"\s*:/i.test(s)) {
    throw new Error("refusing to emit mnemonic JSON field to agent stdout");
  }
}

export function formatOperatorFundMessage({
  address,
  keyName,
  minUjuno = DEFAULT_MIN_UJUNO,
  chainId = DEFAULT_CHAIN_ID,
}) {
  const minJuno = (Number(minUjuno) / 1_000_000).toFixed(2);
  return [
    "AWAITING_OPERATOR_FUNDING",
    `Send at least ${minJuno} JUNO (${minUjuno} ujuno) on ${chainId} to:`,
    address,
    `Key name (agent signs with): ${keyName}`,
    "This is a disposable hot wallet for gas/deposits — not long-term custody.",
    "After funding, re-run: node skills/contribute-to-juno/scripts/provision-hot-wallet.mjs status",
  ].join("\n");
}

export async function readWalletConfig(root = REPO_ROOT) {
  const p = walletConfigPath(root);
  try {
    await access(p);
  } catch {
    return null;
  }
  const raw = JSON.parse(await readFile(p, "utf8"));
  return publicWalletRecord(raw);
}

export async function writeWalletConfig(record, root = REPO_ROOT) {
  const clean = publicWalletRecord(record);
  const dir = walletDir(root);
  await mkdir(dir, { recursive: true });
  const p = walletConfigPath(root);
  await writeFile(p, `${JSON.stringify(clean, null, 2)}\n`, { mode: 0o600 });
  return clean;
}

function runCommand(command, args, { env = process.env } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      env,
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
    child.on("error", (err) => {
      resolve({ code: 127, stdout, stderr: String(err.message || err) });
    });
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

export async function defaultRunJunod(args, opts = {}) {
  return runCommand("junod", args, opts);
}

function parseKeyJson(stdout) {
  const text = String(stdout || "").trim();
  // junod may wrap JSON with warnings; find the object
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) {
    throw new Error(`junod did not return JSON key info: ${text.slice(0, 200)}`);
  }
  const obj = JSON.parse(text.slice(start, end + 1));
  const address = obj.address || obj.value?.address;
  const name = obj.name || obj.value?.name;
  if (!address || !name) {
    throw new Error("junod JSON missing name/address");
  }
  // Deliberately ignore obj.mnemonic — never return it.
  return { name: String(name), address: String(address) };
}

export async function showOrCreateKey({
  keyName = DEFAULT_KEY_NAME,
  keyringBackend = DEFAULT_KEYRING_BACKEND,
  runJunod = defaultRunJunod,
} = {}) {
  const show = await runJunod([
    "keys",
    "show",
    keyName,
    "--keyring-backend",
    keyringBackend,
    "--output",
    "json",
  ]);
  if (show.code === 0) {
    return { ...parseKeyJson(show.stdout), created: false };
  }

  const add = await runJunod([
    "keys",
    "add",
    keyName,
    "--keyring-backend",
    keyringBackend,
    "--output",
    "json",
  ]);
  if (add.code !== 0) {
    throw new Error(
      `junod keys add failed (is junod installed?): ${add.stderr || add.stdout}`,
    );
  }
  // Mnemonic may be in add.stdout — parse address only; do not forward stdout.
  return { ...parseKeyJson(add.stdout), created: true };
}

export async function queryBankBalanceUjuno(
  address,
  { lcd = DEFAULT_LCD, fetchImpl = fetch } = {},
) {
  const url = `${lcd.replace(/\/$/, "")}/cosmos/bank/v1beta1/balances/${address}`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error(`LCD balance query failed: HTTP ${res.status}`);
  }
  const body = await res.json();
  const balances = body.balances || [];
  const row = balances.find((b) => b.denom === "ujuno");
  return BigInt(row?.amount || "0");
}

/**
 * Ensure a hot wallet config exists. Creates the keyring key when missing.
 * Returns { record, created, funded, balanceUjuno, message }.
 */
export async function ensureHotWallet({
  root = REPO_ROOT,
  keyName = process.env.JUNO_KEY_NAME || DEFAULT_KEY_NAME,
  keyringBackend =
    process.env.JUNO_KEYRING_BACKEND || DEFAULT_KEYRING_BACKEND,
  minUjuno = Number(process.env.JUNO_MIN_UJUNO || DEFAULT_MIN_UJUNO),
  lcd = DEFAULT_LCD,
  runJunod = defaultRunJunod,
  fetchImpl = fetch,
  checkBalance = true,
} = {}) {
  let record = await readWalletConfig(root);
  let created = false;

  if (!record) {
    const key = await showOrCreateKey({ keyName, keyringBackend, runJunod });
    created = key.created;
    record = await writeWalletConfig(
      {
        keyName: key.name,
        address: key.address,
        keyringBackend,
        chainId: DEFAULT_CHAIN_ID,
      },
      root,
    );
  }

  let balanceUjuno = 0n;
  let funded = false;
  if (checkBalance) {
    balanceUjuno = await queryBankBalanceUjuno(record.address, {
      lcd,
      fetchImpl,
    });
    funded = balanceUjuno >= BigInt(minUjuno);
  }

  const message = funded
    ? [
        "HOT_WALLET_READY",
        `keyName=${record.keyName}`,
        `address=${record.address}`,
        `balance_ujuno=${balanceUjuno.toString()}`,
        `min_ujuno=${minUjuno}`,
      ].join("\n")
    : formatOperatorFundMessage({
        address: record.address,
        keyName: record.keyName,
        minUjuno,
        chainId: record.chainId,
      });

  assertNoMnemonicLeak(message);

  return {
    record,
    created,
    funded,
    balanceUjuno,
    minUjuno,
    message,
  };
}

function usage() {
  return `Usage:
  node provision-hot-wallet.mjs ensure [--min-ujuno N]
  node provision-hot-wallet.mjs status
  node provision-hot-wallet.mjs await-funds [--min-ujuno N] [--timeout-sec N]

Creates a disposable test-keyring hot wallet when missing, prints only the
public juno1 address for the operator to fund, and never writes a mnemonic.
`;
}

async function main(argv = process.argv.slice(2)) {
  const cmd = argv[0] || "ensure";
  const minIdx = argv.indexOf("--min-ujuno");
  const minUjuno =
    minIdx >= 0 ? Number(argv[minIdx + 1]) : DEFAULT_MIN_UJUNO;
  const timeoutIdx = argv.indexOf("--timeout-sec");
  const timeoutSec =
    timeoutIdx >= 0 ? Number(argv[timeoutIdx + 1]) : 0;

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    process.stdout.write(usage());
    return 0;
  }

  if (cmd === "ensure" || cmd === "status") {
    const result = await ensureHotWallet({
      minUjuno,
      checkBalance: true,
    });
    process.stdout.write(`${result.message}\n`);
    return result.funded ? 0 : 2;
  }

  if (cmd === "await-funds") {
    const started = Date.now();
    for (;;) {
      const result = await ensureHotWallet({
        minUjuno,
        checkBalance: true,
      });
      process.stdout.write(`${result.message}\n`);
      if (result.funded) return 0;
      if (timeoutSec > 0 && Date.now() - started >= timeoutSec * 1000) {
        process.stderr.write("timeout waiting for operator funding\n");
        return 3;
      }
      if (timeoutSec <= 0) return 2;
      await new Promise((r) => setTimeout(r, 15_000));
    }
  }

  process.stderr.write(usage());
  return 1;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message || error);
      process.exit(1);
    },
  );
}
