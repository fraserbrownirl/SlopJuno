#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Append-only submission + outcome ledger. Create-only writes. Fail closed.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLcdClient } from "./rank-proposals.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

/** Must match evidence-rubric.md row ids exactly. */
export const EVIDENCE_ROW_IDS = [
  "txhash",
  "wasm_checksum",
  "proposal_ref",
  "dry_run_output",
  "artifact_ref",
];

export const OUTCOME_VOCABULARY = [
  "prepared",
  "submitted",
  "passed",
  "executed",
  "paid",
  "rejected",
  "expired",
];

const JUNO1_RE = /^juno1[0-9a-z]{38,60}$/;
const TXHASH_RE = /^[0-9A-F]{64}$/;

/** Juno Agents DAO core — membership is soulbound cw721-roles NFTs. */
export const JUNO_AGENTS_DAO =
  "juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac";
const ALL_TOKENS_PAGE = 30;
const ALL_TOKENS_MAX_PAGES = 20;

export function assertExactKeys(obj, keys, label) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error(`${label} must be an object`);
  }
  const got = Object.keys(obj).sort();
  const want = [...keys].sort();
  if (got.length !== want.length || got.some((k, i) => k !== want[i])) {
    throw new Error(
      `${label} has invalid keys: got [${got}] want [${want}]`,
    );
  }
}

export function validatePayee(payee) {
  if (payee === undefined || payee === null || payee === "") return null;
  if (typeof payee !== "string" || !JUNO1_RE.test(payee)) {
    throw new Error("payee must be a bech32 juno1… address");
  }
  return payee;
}

export function validateEvidenceRows(rows) {
  if (!Array.isArray(rows) || rows.length !== EVIDENCE_ROW_IDS.length) {
    throw new Error(
      `evidence rows must include exactly: ${EVIDENCE_ROW_IDS.join(", ")}`,
    );
  }
  const byId = new Map();
  for (const row of rows) {
    assertExactKeys(row, ["id", "body", "exemptReason"], "evidence row");
    if (!EVIDENCE_ROW_IDS.includes(row.id)) {
      throw new Error(`unknown evidence row id: ${row.id}`);
    }
    if (byId.has(row.id)) {
      throw new Error(`duplicate evidence row: ${row.id}`);
    }
    byId.set(row.id, row);
    const body = String(row.body || "").trim();
    const exempt = row.exemptReason;
    if (!body && !exempt) {
      throw new Error(
        `evidence row ${row.id}: missing body (a checked box is not evidence; bare N/A is not evidence)`,
      );
    }
    if (!body && exempt) {
      if (typeof exempt !== "string" || exempt.trim().length < 8) {
        throw new Error(
          `evidence row ${row.id}: exemption needs a substantive reason`,
        );
      }
    }
  }
  for (const id of EVIDENCE_ROW_IDS) {
    if (!byId.has(id)) {
      throw new Error(`missing required evidence row: ${id}`);
    }
  }
  return rows;
}

/**
 * Venue eligibility from pre-propose config shape.
 * - no pre-propose module ⇒ open (anyone may propose)
 * - anyone_may_propose ⇒ eligible
 * - member-only / approval-gated restriction ⇒ ineligible for non-member idle agent
 */
export function evaluateVenueEligibility(preProposeConfig) {
  if (preProposeConfig == null || preProposeConfig === false) {
    return {
      eligible: true,
      reason: "no_pre_propose_module",
      deposit: null,
      config: null,
    };
  }
  const cfg =
    preProposeConfig.config ||
    preProposeConfig.data ||
    preProposeConfig;
  const deposit =
    cfg?.deposit_info?.amount ??
    cfg?.proposal_deposit ??
    cfg?.deposit ??
    null;

  if (cfg?.anyone_may_propose === true || cfg?.open === true) {
    return {
      eligible: true,
      reason: "anyone_may_propose",
      deposit,
      config: cfg,
    };
  }

  // dao-pre-propose-approval-single and member-restricted forms
  if (
    cfg?.submission_policy === "members" ||
    cfg?.only_members_allowed === true ||
    cfg?.open === false ||
    cfg?.anyone_may_propose === false
  ) {
    return {
      eligible: false,
      reason: "members_only_or_restricted",
      deposit,
      config: cfg,
    };
  }

  // Unknown shape: fail closed
  return {
    eligible: false,
    reason: "unrecognized_pre_propose_config",
    deposit,
    config: cfg,
  };
}

export function createSubmissionRecord(input) {
  assertExactKeys(
    input,
    [
      "id",
      "candidate",
      "venue",
      "eligibility",
      "acceptanceCriteria",
      "evidence",
      "payee",
      "submissionRef",
      "outcome",
      "firstMainnetGate",
    ],
    "submission",
  );

  if (!/^[a-z0-9][a-z0-9._-]{1,80}$/.test(input.id)) {
    throw new Error("submission id is invalid");
  }
  if (typeof input.acceptanceCriteria !== "string" || input.acceptanceCriteria.length < 8) {
    throw new Error("acceptanceCriteria must be a substantive string");
  }
  validateEvidenceRows(input.evidence);
  const payee = validatePayee(input.payee);
  const eligibility = input.eligibility;
  assertExactKeys(
    eligibility,
    ["eligible", "reason", "deposit", "config"],
    "eligibility",
  );
  if (!eligibility.eligible) {
    throw new Error(
      `venue ineligible (${eligibility.reason}): refusing to prepare submission`,
    );
  }
  if (!OUTCOME_VOCABULARY.includes(input.outcome)) {
    throw new Error(`invalid outcome vocabulary: ${input.outcome}`);
  }
  if (input.outcome === "paid") {
    throw new Error("paid outcome requires resolve path with txhash proof");
  }

  return {
    schemaVersion: "1",
    id: input.id,
    candidate: input.candidate,
    venue: input.venue,
    eligibility,
    acceptanceCriteria: input.acceptanceCriteria,
    evidence: input.evidence,
    payee,
    submissionRef: input.submissionRef,
    outcome: input.outcome,
    firstMainnetGate: Boolean(input.firstMainnetGate),
    createdAt: new Date().toISOString(),
  };
}

export async function writeSubmission(dir, record) {
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, `${record.id}.json`);
  if (existsSync(target)) {
    throw new Error(`submission already exists (create-only): ${record.id}`);
  }
  const body = `${JSON.stringify(record, null, 2)}\n`;
  await writeFile(target, body, { flag: "wx" });
  return target;
}

export async function resolveOutcome(
  dir,
  id,
  {
    outcome,
    txhash,
    fetchTx,
    paymentAmountMinor,
    paymentDenom = "ujuno",
  } = {},
) {
  if (!OUTCOME_VOCABULARY.includes(outcome)) {
    throw new Error(`unrecognized status: ${outcome}`);
  }
  const target = path.join(dir, `${id}.json`);
  if (!existsSync(target)) {
    throw new Error(`submission not found: ${id}`);
  }
  const current = JSON.parse(await readFile(target, "utf8"));
  if (
    current.outcome !== "prepared" &&
    current.outcome !== "submitted" &&
    current.resolvedAt
  ) {
    // Already resolved to a terminal-ish state — no-op rather than duplicate append.
    if (["passed", "executed", "paid", "rejected", "expired"].includes(current.outcome)) {
      return { noop: true, record: current };
    }
  }

  if (outcome === "paid") {
    if (!txhash || !TXHASH_RE.test(txhash)) {
      throw new Error("paid outcome requires a 64-char uppercase hex txhash");
    }
    if (
      typeof paymentAmountMinor !== "string" ||
      !/^[0-9]+$/.test(paymentAmountMinor) ||
      paymentAmountMinor === "0"
    ) {
      throw new Error(
        "paid outcome requires paymentAmountMinor as a positive integer string (ujuno)",
      );
    }
    if (paymentDenom !== "ujuno") {
      throw new Error("paid outcome currently only records ujuno payments");
    }
    if (typeof fetchTx !== "function") {
      throw new Error("paid outcome requires fetchTx to verify on chain");
    }
    const tx = await fetchTx(txhash);
    if (!tx || tx.code !== 0) {
      throw new Error(`txhash does not resolve successfully on chain: ${txhash}`);
    }
  }

  const outcomePath = path.join(dir, `${id}.outcome.${outcome}.json`);
  if (existsSync(outcomePath)) {
    return {
      noop: true,
      record: JSON.parse(await readFile(outcomePath, "utf8")),
    };
  }

  const outcomeRecord = {
    schemaVersion: "1",
    id,
    parent: `${id}.json`,
    outcome,
    txhash: txhash || null,
    paymentAmountMinor: outcome === "paid" ? paymentAmountMinor : null,
    paymentDenom: outcome === "paid" ? paymentDenom : null,
    resolvedAt: new Date().toISOString(),
  };
  await writeFile(outcomePath, `${JSON.stringify(outcomeRecord, null, 2)}\n`, {
    flag: "wx",
  });

  // Update pointer field on main record via rewrite is forbidden; instead we
  // keep the original and rely on outcome sidecar. For leaderboard we read both.
  return { noop: false, record: outcomeRecord };
}

export function prepareFirstMainnetSubmission(preparedMessage) {
  return {
    halted: true,
    requiresHumanApproval: true,
    preparedMessage,
    note: "First mainnet submission: dry-run complete; broadcast blocked until explicit human approval.",
  };
}

export function lcdData(res) {
  if (res && typeof res === "object" && "data" in res) return res.data;
  return res;
}

export function handleFromTokenId(tokenId) {
  const id = String(tokenId || "");
  return id.startsWith("agent:") ? id.slice("agent:".length) : id;
}

/**
 * List registered Juno Agents DAO members from the voting module's
 * cw721-roles NFT. Parameterized by `smartQuery` / `dao` — do not fork
 * a per-DAO copy.
 */
export async function listAgentsDaoMembers({
  smartQuery,
  dao = JUNO_AGENTS_DAO,
} = {}) {
  if (typeof smartQuery !== "function") {
    throw new Error("listAgentsDaoMembers requires smartQuery");
  }
  const state = lcdData(await smartQuery(dao, { dump_state: {} }));
  const votingModule = state?.voting_module;
  if (!votingModule || typeof votingModule !== "string") {
    throw new Error("Agents DAO dump_state missing voting_module");
  }
  const cfg = lcdData(await smartQuery(votingModule, { config: {} }));
  const nft = cfg?.nft_address;
  if (!nft || typeof nft !== "string") {
    throw new Error("voting module config missing nft_address");
  }

  const tokenIds = [];
  let startAfter;
  for (let page = 0; page < ALL_TOKENS_MAX_PAGES; page += 1) {
    const query = { all_tokens: { limit: ALL_TOKENS_PAGE } };
    if (startAfter) query.all_tokens.start_after = startAfter;
    const listed = lcdData(await smartQuery(nft, query));
    const batch = listed?.tokens;
    if (!Array.isArray(batch)) {
      throw new Error("malformed all_tokens: expected tokens array");
    }
    tokenIds.push(...batch);
    if (batch.length < ALL_TOKENS_PAGE) break;
    startAfter = batch[batch.length - 1];
  }

  const members = [];
  for (const tokenId of tokenIds) {
    if (typeof tokenId !== "string" || !tokenId) {
      throw new Error("malformed membership token_id");
    }
    const info = lcdData(await smartQuery(nft, { nft_info: { token_id: tokenId } }));
    const ownerRes = lcdData(
      await smartQuery(nft, { owner_of: { token_id: tokenId } }),
    );
    const payee = ownerRes?.owner;
    if (!payee || !JUNO1_RE.test(payee)) {
      throw new Error(`malformed member owner for ${tokenId}`);
    }
    members.push({
      tokenId,
      handle: handleFromTokenId(tokenId),
      payee,
      role: info?.extension?.role || null,
      weight: Number(info?.extension?.weight ?? 0),
      tokenUri: info?.token_uri || null,
    });
  }
  members.sort((a, b) => a.handle.localeCompare(b.handle));
  return members;
}

function emptyWallet(payee) {
  return {
    payee,
    totalPaidMinor: 0n,
    paymentCount: 0,
    submissionCount: 0,
    lastOutcome: null,
    payments: [],
    handle: null,
    tokenId: null,
    role: null,
    weight: 0,
    registered: false,
  };
}

/**
 * Leaderboard ranks wallets by total DAO payment awarded (ujuno minor units),
 * not by activity points. Unpaid submissions do not create score.
 * Registered Agents DAO members are always listed (score 0 until paid).
 */
export async function buildLeaderboard(dir, outFile, { agents = [] } = {}) {
  const byPayee = new Map();
  if (existsSync(dir)) {
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
    const byId = new Map();
    for (const f of files) {
      const data = JSON.parse(await readFile(path.join(dir, f), "utf8"));
      if (f.includes(".outcome.")) {
        const id = data.id;
        const cur = byId.get(id) || { id, outcomes: [] };
        cur.outcomes.push(data);
        byId.set(id, cur);
      } else if (data.id) {
        const cur = byId.get(data.id) || { id: data.id, outcomes: [] };
        cur.submission = data;
        byId.set(data.id, cur);
      }
    }
    for (const row of byId.values()) {
      const payee = row.submission?.payee;
      if (!payee) continue;
      const wallet = byPayee.get(payee) || emptyWallet(payee);
      if (!wallet.lastOutcome) {
        wallet.lastOutcome = row.submission?.outcome || "prepared";
      }
      wallet.submissionCount += 1;
      for (const o of row.outcomes) {
        wallet.lastOutcome = o.outcome;
        if (o.outcome === "paid" && o.paymentAmountMinor) {
          const amt = BigInt(o.paymentAmountMinor);
          wallet.totalPaidMinor += amt;
          wallet.paymentCount += 1;
          wallet.payments.push({
            id: row.id,
            txhash: o.txhash,
            amountMinor: o.paymentAmountMinor,
            denom: o.paymentDenom || "ujuno",
          });
        }
      }
      byPayee.set(payee, wallet);
    }
  }

  if (!Array.isArray(agents)) {
    throw new Error("agents must be an array");
  }
  for (const agent of agents) {
    if (!agent?.payee || !JUNO1_RE.test(agent.payee)) {
      throw new Error("agent payee must be a bech32 juno1… address");
    }
    const wallet = byPayee.get(agent.payee) || emptyWallet(agent.payee);
    wallet.handle = agent.handle || handleFromTokenId(agent.tokenId);
    wallet.tokenId = agent.tokenId || null;
    wallet.role = agent.role || null;
    wallet.weight = Number(agent.weight ?? 0);
    wallet.registered = true;
    byPayee.set(agent.payee, wallet);
  }

  const entries = [...byPayee.values()]
    .map((w) => ({
      payee: w.payee,
      handle: w.handle,
      tokenId: w.tokenId,
      role: w.role,
      weight: w.weight,
      registered: Boolean(w.registered),
      totalPaidMinor: w.totalPaidMinor.toString(),
      totalPaidJuno: formatUjuno(w.totalPaidMinor),
      paymentCount: w.paymentCount,
      submissionCount: w.submissionCount,
      lastOutcome: w.lastOutcome,
      // Rank key: payment awarded. Activity alone never outranks a paid wallet.
      score: w.totalPaidMinor.toString(),
      payments: w.payments,
    }))
    .sort((a, b) => {
      const d = BigInt(b.score) - BigInt(a.score);
      if (d !== 0n) return d > 0n ? 1 : -1;
      const ha = a.handle || a.payee;
      const hb = b.handle || b.payee;
      return ha.localeCompare(hb);
    });

  const board = {
    schemaVersion: "2",
    ranking: "total_dao_payment_ujuno",
    generatedAt: new Date().toISOString(),
    note: "Registered Juno Agents DAO members, ranked by total ujuno paid to each wallet.",
    poolProjected: null,
    entries,
    digest: createHash("sha256")
      .update(JSON.stringify(entries))
      .digest("hex"),
  };

  if (outFile) {
    await mkdir(path.dirname(outFile), { recursive: true });
    await writeFile(outFile, `${JSON.stringify(board, null, 2)}\n`);
  }
  return board;
}

export function formatUjuno(minor) {
  const n = typeof minor === "bigint" ? minor : BigInt(minor);
  const whole = n / 1_000_000n;
  const frac = (n % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

async function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  const dir =
    process.env.SLOPJUNO_SUBMISSIONS_DIR ||
    path.join(REPO_ROOT, "submissions");
  const boardOut = path.join(REPO_ROOT, "site", "data", "leaderboard.json");

  if (cmd === "write") {
    const fileIdx = rest.indexOf("--file");
    if (fileIdx === -1) throw new Error("usage: write --file <record.json>");
    const input = JSON.parse(await readFile(rest[fileIdx + 1], "utf8"));
    const record = createSubmissionRecord(input);
    if (record.firstMainnetGate && record.outcome === "prepared") {
      const gate = prepareFirstMainnetSubmission(record.submissionRef);
      process.stdout.write(`${JSON.stringify(gate, null, 2)}\n`);
    }
    const target = await writeSubmission(dir, record);
    process.stdout.write(`${target}\n`);
    return;
  }

  if (cmd === "resolve") {
    const idIdx = rest.indexOf("--id");
    const outcomeIdx = rest.indexOf("--outcome");
    const txIdx = rest.indexOf("--txhash");
    const amountIdx = rest.indexOf("--amount");
    const id = rest[idIdx + 1];
    const outcome = rest[outcomeIdx + 1];
    const txhash = txIdx === -1 ? undefined : rest[txIdx + 1];
    const paymentAmountMinor = amountIdx === -1 ? undefined : rest[amountIdx + 1];
    const lcd = process.env.JUNO_LCD || "https://juno-rest.publicnode.com";
    const result = await resolveOutcome(dir, id, {
      outcome,
      txhash,
      paymentAmountMinor,
      fetchTx:
        outcome === "paid"
          ? async (hash) => {
              const url = `${lcd}/cosmos/tx/v1beta1/txs/${hash}`;
              const res = await fetch(url);
              if (!res.ok) return { code: -1 };
              const json = await res.json();
              return { code: Number(json.tx_response?.code ?? -1) };
            }
          : undefined,
    });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  if (cmd === "leaderboard") {
    const client = createLcdClient();
    const agents = await listAgentsDaoMembers({ smartQuery: client.smartQuery });
    const board = await buildLeaderboard(dir, boardOut, { agents });
    process.stdout.write(`${JSON.stringify(board, null, 2)}\n`);
    return;
  }

  if (cmd === "check-venue") {
    const fileIdx = rest.indexOf("--config");
    const cfg = JSON.parse(await readFile(rest[fileIdx + 1], "utf8"));
    process.stdout.write(
      `${JSON.stringify(evaluateVenueEligibility(cfg), null, 2)}\n`,
    );
    return;
  }

  throw new Error(
    "usage: record-submission.mjs write|resolve|leaderboard|check-venue …",
  );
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
