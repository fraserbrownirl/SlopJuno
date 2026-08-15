#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Rank open DAO DAO proposals by sustained yes-weight momentum (LCD snapshot diffs).
 * Advisory heuristic only — not authority. Fail closed on malformed / incomplete data.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

export const DEFAULT_LCD = "https://juno-rest.publicnode.com";
/** DaoDaoCore code ids on juno-1 across dao-dao-ui versions (newest last). */
export const DEFAULT_DAO_CODE_IDS = [2454, 3826, 4047, 4505, 4578, 4862];
/** DaoProposalSingle code ids — used when probing modules directly. */
export const DEFAULT_PROPOSAL_SINGLE_CODE_IDS = [
  2462, 3831, 4054, 4512, 4585, 4869,
];
export const DEFAULT_DAO_CODE_ID = 4862; // DaoDaoCore v2.7.0 on juno-1 (upstream pin)
export const MAX_RESPONSE_BYTES = 2_000_000;
export const REQUEST_TIMEOUT_MS = 20_000;
export const DEFAULT_MIN_INTERVAL_MS = 200;
export const DEFAULT_PAGE_LIMIT = 30;

/** Published demand-signal patterns (title/description heuristics). */
export const DEMAND_PATTERNS = [
  /\bbuild\b/i,
  /\bbounty\b/i,
  /\bagent[- ]?bounty\b/i,
  /\bimplement\b/i,
  /\bwanted\b/i,
  /\bgrant\b/i,
  /\brfp\b/i,
  /\bneed(s|ed)?\s+(a\s+)?(build|implementation|fix|tool)\b/i,
];

/** Extra signals for native x/gov mandates relevant to SlopJuno agents. */
export const AGENT_RELEVANT_PATTERNS = [
  /\bagent/i,
  /\bjunoclaw\b/i,
  /\bjuno[-\s]?claw\b/i,
  /\bbn254\b/i,
  /\bgroth16\b/i,
  /\bdrip\b/i,
  /\bprecompile\b/i,
  /\bbounty\b/i,
  /\bgrant\b/i,
  /\brfp\b/i,
  /\bagent[- ]?bounty\b/i,
];

export const VALOPERS_PROPOSALS_URL = "https://juno.valopers.com/proposals";

export function valopersProposalUrl(id) {
  return `${VALOPERS_PROPOSALS_URL}/${id}`;
}

const TERMINAL_STATUSES = new Set([
  "passed",
  "rejected",
  "closed",
  "execution_failed",
  "executed",
  "expired",
]);

const SECURITY_PATTERNS = [
  /\bsecurity\b/i,
  /\bexploit\b/i,
  /\bemergency\b/i,
  /\bhack\b/i,
  /\bvulnerability\b/i,
];

export function matchDemandSignals(title = "", description = "") {
  const text = `${title}\n${description}`;
  const matches = [];
  for (const pattern of DEMAND_PATTERNS) {
    const m = text.match(pattern);
    if (m) {
      matches.push({ pattern: String(pattern), matchedText: m[0] });
    }
  }
  return matches;
}

export function matchAgentRelevant(title = "", description = "") {
  const text = `${title}\n${description}`;
  const matches = [];
  for (const pattern of AGENT_RELEVANT_PATTERNS) {
    const m = text.match(pattern);
    if (m) {
      matches.push({ pattern: String(pattern), matchedText: m[0] });
    }
  }
  return matches;
}

export function normalizeChainGovStatus(status) {
  const s = String(status || "").toUpperCase();
  if (s.includes("VOTING")) return "voting";
  if (s.includes("DEPOSIT")) return "deposit";
  if (s.includes("PASSED")) return "passed";
  if (s.includes("REJECTED")) return "rejected";
  if (s.includes("FAILED")) return "failed";
  return String(status || "unknown").toLowerCase();
}

export function normalizeChainGovProposal(proposal) {
  const id = proposal?.id ?? proposal?.proposal_id;
  if (id === undefined || id === null || id === "") {
    throw new Error("malformed chain gov proposal: missing id");
  }
  const title = proposal.title || "";
  const summary = proposal.summary || proposal.description || "";
  const status = normalizeChainGovStatus(proposal.status);
  const demand = matchAgentRelevant(title, summary);
  const yesWeight = String(
    proposal.final_tally_result?.yes_count ??
      proposal.final_tally_result?.yes ??
      "0",
  );
  return {
    key: `x/gov:${id}`,
    venue: "x/gov",
    dao: "juno",
    proposalModule: "cosmos.gov.v1",
    proposalId: Number(id),
    title,
    summary,
    status,
    yesWeight,
    yesWeightDelta: "0",
    quorumProgress: 0,
    demandSignals: demand,
    demandMatchedText: demand.map((d) => d.matchedText),
    score: Number(id) + demand.length * 0.01,
    url: valopersProposalUrl(id),
    votingEndTime: proposal.voting_end_time || null,
  };
}

/**
 * Prefer live voting/deposit. If none, surface recent passed agent-relevant
 * mandates (not invented work — already chain-passed signal).
 */
export function selectChainGovNeeds(proposals, { maxPassed = 8 } = {}) {
  const open = [];
  const passedRelevant = [];
  for (const [index, proposal] of (proposals || []).entries()) {
    let row;
    try {
      row = normalizeChainGovProposal(proposal);
    } catch (error) {
      throw new Error(
        `malformed chain gov proposal at index ${index}: ${error.message}`,
      );
    }
    if (row.status === "voting" || row.status === "deposit") {
      open.push(row);
    } else if (row.status === "passed" && row.demandMatchedText.length > 0) {
      passedRelevant.push(row);
    }
  }
  open.sort((a, b) => b.proposalId - a.proposalId);
  passedRelevant.sort((a, b) => b.proposalId - a.proposalId);
  if (open.length > 0) {
    return {
      mode: "open",
      needs: open,
      note: null,
    };
  }
  return {
    mode: "recent_mandates",
    needs: passedRelevant.slice(0, maxPassed),
    note:
      "No active/pending x/gov proposals on juno.valopers.com/proposals. Showing recent passed agent-relevant mandates — not open votes.",
  };
}

export function parseYesWeight(proposal) {
  const votes = proposal?.votes ?? proposal?.proposal?.votes ?? {};
  const yes =
    votes.yes ??
    votes.Yes ??
    votes.yes_weight ??
    proposal?.tally?.yes ??
    "0";
  return BigInt(String(yes).split(".")[0] || "0");
}

export function proposalStatus(proposal) {
  const status =
    proposal?.status ??
    proposal?.proposal?.status ??
    proposal?.proposal_status ??
    "";
  return String(status).toLowerCase();
}

export function proposalTitle(proposal) {
  return (
    proposal?.title ??
    proposal?.proposal?.title ??
    proposal?.msg?.title ??
    ""
  );
}

export function proposalDescription(proposal) {
  return (
    proposal?.description ??
    proposal?.proposal?.description ??
    proposal?.msg?.description ??
    ""
  );
}

export function proposalId(proposal) {
  const id = proposal?.id ?? proposal?.proposal_id ?? proposal?.proposal?.id;
  if (id === undefined || id === null) {
    throw new Error("malformed proposal record: missing id");
  }
  return Number(id);
}

export function extractMessages(proposal) {
  const msgs =
    proposal?.msgs ??
    proposal?.proposal?.msgs ??
    proposal?.msg?.msgs ??
    [];
  return Array.isArray(msgs) ? msgs : [];
}

/**
 * Fail-closed eligibility. Returns { ok, reason }.
 */
export function filterProposal(proposal, { allowExecutable = false } = {}) {
  const status = proposalStatus(proposal);
  if (TERMINAL_STATUSES.has(status)) {
    return { ok: false, reason: `terminal_status:${status}` };
  }
  const title = proposalTitle(proposal);
  const description = proposalDescription(proposal);
  for (const pattern of SECURITY_PATTERNS) {
    if (pattern.test(title) || pattern.test(description)) {
      return { ok: false, reason: "security_sensitive" };
    }
  }
  const msgs = extractMessages(proposal);
  // Text-only signalling proposals are preferred build targets; executable
  // governance msgs are out of an idle builder's mandate unless allowlisted.
  if (!allowExecutable && msgs.length > 0) {
    return { ok: false, reason: "executable_messages_out_of_mandate" };
  }
  return { ok: true, reason: null };
}

/**
 * Momentum requires at least two snapshots. Single snapshot ⇒ no momentum ranks.
 */
export function computeMomentum(prevSnap, nextSnap) {
  if (!prevSnap || !nextSnap) {
    return { insufficientHistory: true, deltas: new Map() };
  }
  const deltas = new Map();
  const prevMap = new Map(
    (prevSnap.proposals || []).map((p) => [snapshotKey(p), p]),
  );
  for (const p of nextSnap.proposals || []) {
    const key = snapshotKey(p);
    const prev = prevMap.get(key);
    const yes = BigInt(p.yesWeight);
    const prevYes = prev ? BigInt(prev.yesWeight) : null;
    const delta = prevYes === null ? null : yes - prevYes;
    deltas.set(key, {
      yesWeight: yes.toString(),
      yesWeightDelta: delta === null ? null : delta.toString(),
      totalPower: p.totalPower,
      status: p.status,
      title: p.title,
      description: p.description,
      dao: p.dao,
      proposalModule: p.proposalModule,
      proposalId: p.proposalId,
    });
  }
  return { insufficientHistory: false, deltas };
}

export function snapshotKey(p) {
  return `${p.dao}:${p.proposalModule}:${p.proposalId}`;
}

export function rankCandidates(deltas, { now = Date.now() } = {}) {
  const ranked = [];
  for (const [key, row] of deltas) {
    if (row.yesWeightDelta === null) continue;
    const delta = BigInt(row.yesWeightDelta);
    if (delta <= 0n) continue;
    const synthetic = {
      id: row.proposalId,
      status: row.status,
      title: row.title,
      description: row.description,
      votes: { yes: row.yesWeight },
      msgs: [],
    };
    const filt = filterProposal(synthetic);
    if (!filt.ok) continue;
    const demand = matchDemandSignals(row.title, row.description);
    const total = BigInt(row.totalPower || "0");
    const yes = BigInt(row.yesWeight);
    const quorumProgress =
      total === 0n ? 0 : Number((yes * 10_000n) / total) / 10_000;
    ranked.push({
      key,
      dao: row.dao,
      proposalModule: row.proposalModule,
      proposalId: row.proposalId,
      title: row.title,
      yesWeightDelta: row.yesWeightDelta,
      yesWeight: row.yesWeight,
      quorumProgress,
      demandSignals: demand,
      demandMatchedText: demand.map((d) => d.matchedText),
      score:
        Number(delta) * (1 + demand.length * 0.25) * (0.5 + quorumProgress),
    });
  }
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.yesWeightDelta !== a.yesWeightDelta) {
      return BigInt(b.yesWeightDelta) > BigInt(a.yesWeightDelta) ? 1 : -1;
    }
    return a.key.localeCompare(b.key);
  });
  return ranked;
}

export function createLcdClient({
  lcd = DEFAULT_LCD,
  fetchImpl = globalThis.fetch,
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  maxBytes = MAX_RESPONSE_BYTES,
  timeoutMs = REQUEST_TIMEOUT_MS,
  clock = () => Date.now(),
} = {}) {
  let lastAt = 0;
  let requestCount = 0;

  async function pace() {
    const now = clock();
    const wait = minIntervalMs - (now - lastAt);
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    lastAt = clock();
  }

  async function getJson(urlPath) {
    await pace();
    requestCount += 1;
    const url = `${lcd.replace(/\/$/, "")}${urlPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "slopjuno/0.1" },
      });
    } catch (error) {
      clearTimeout(timer);
      throw new Error(`LCD request failed: ${url}: ${error.message}`);
    }
    clearTimeout(timer);
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) {
      throw new Error(
        `LCD response exceeds size bound (${buf.length} > ${maxBytes}): ${url}`,
      );
    }
    if (!response.ok) {
      throw new Error(`LCD HTTP ${response.status}: ${url}`);
    }
    let data;
    try {
      data = JSON.parse(buf.toString("utf8"));
    } catch {
      throw new Error(`LCD response is not JSON: ${url}`);
    }
    return data;
  }

  async function smartQuery(contract, queryObj) {
    const q = Buffer.from(JSON.stringify(queryObj)).toString("base64");
    const pathUrl = `/cosmwasm/wasm/v1/contract/${encodeURIComponent(contract)}/smart/${q}`;
    return getJson(pathUrl);
  }

  async function listContractsByCodeId(codeId, { maxPages = 20 } = {}) {
    const out = [];
    let key = null;
    for (let page = 0; page < maxPages; page += 1) {
      let url = `/cosmwasm/wasm/v1/code/${codeId}/contracts?pagination.limit=100`;
      if (key) url += `&pagination.key=${encodeURIComponent(key)}`;
      const data = await getJson(url);
      const contracts = data.contracts || data.Contracts || [];
      if (!Array.isArray(contracts)) {
        throw new Error(
          `malformed contracts list for code ${codeId}: expected array`,
        );
      }
      out.push(...contracts);
      key = data.pagination?.next_key || null;
      if (!key) break;
    }
    return out;
  }

  async function proposalModules(dao) {
    const data = await smartQuery(dao, { proposal_modules: {} });
    const modules =
      data.data?.proposal_modules ||
      data.proposal_modules ||
      data.data ||
      [];
    if (!Array.isArray(modules)) {
      throw new Error(`malformed proposal_modules for dao ${dao}`);
    }
    return modules.map((m) =>
      typeof m === "string" ? m : m.address || m.addr,
    );
  }

  async function proposalCount(module) {
    const data = await smartQuery(module, { proposal_count: {} });
    const raw =
      data.data?.proposal_count ??
      data.proposal_count ??
      data.data?.count ??
      data.count ??
      data.data;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`malformed proposal_count for module ${module}`);
    }
    return n;
  }

  /**
   * Prefer newest proposals: use proposal_count + start_after so idle agents
   * do not only see ancient executed props from the start of the list.
   */
  async function listProposals(
    module,
    { limit = DEFAULT_PAGE_LIMIT, newestFirst = true } = {},
  ) {
    const query = { list_proposals: { limit } };
    if (newestFirst) {
      try {
        const count = await proposalCount(module);
        if (count > limit) {
          query.list_proposals.start_after = count - limit;
        }
      } catch {
        // Fall back to oldest-first if proposal_count is unsupported.
      }
    }
    const data = await smartQuery(module, query);
    const proposals =
      data.data?.proposals || data.proposals || data.data || [];
    if (!Array.isArray(proposals)) {
      throw new Error(`malformed list_proposals for module ${module}`);
    }
    return proposals.map((entry, index) => {
      try {
        if (entry && typeof entry === "object" && "proposal" in entry) {
          return {
            ...entry.proposal,
            id: entry.id ?? entry.proposal?.id,
            dao_module: module,
            total_power:
              entry.proposal?.total_power ?? entry.total_power,
          };
        }
        return { ...entry, dao_module: module };
      } catch (error) {
        throw new Error(
          `malformed proposal record at ${module} index ${index}: ${error.message}`,
        );
      }
    });
  }

  async function listChainGovProposals({
    limit = 50,
    reverse = true,
  } = {}) {
    const params = new URLSearchParams({
      "pagination.limit": String(limit),
      "pagination.reverse": reverse ? "true" : "false",
    });
    const data = await getJson(`/cosmos/gov/v1/proposals?${params}`);
    const proposals = data.proposals || [];
    if (!Array.isArray(proposals)) {
      throw new Error("malformed cosmos.gov.v1 proposals list");
    }
    return proposals;
  }

  return {
    getJson,
    smartQuery,
    listContractsByCodeId,
    proposalModules,
    proposalCount,
    listProposals,
    listChainGovProposals,
    get requestCount() {
      return requestCount;
    },
  };
}

export function normalizeProposalSnapshotRow(dao, proposalModule, proposal) {
  const id = proposalId(proposal);
  return {
    dao,
    proposalModule,
    proposalId: id,
    status: proposalStatus(proposal),
    title: proposalTitle(proposal),
    description: proposalDescription(proposal),
    yesWeight: parseYesWeight(proposal).toString(),
    totalPower: String(
      proposal?.total_power ??
        proposal?.proposal?.total_power ??
        proposal?.votes?.total_power ??
        "0",
    ),
  };
}

export async function collectAllowlistSnapshot(client, allowlist, options = {}) {
  const proposals = [];
  let incomplete = false;
  const errors = [];
  for (const entry of allowlist) {
    const dao = entry.dao;
    const modules = entry.proposalModules || (await client.proposalModules(dao));
    for (const proposalModule of modules) {
      try {
        const list = await client.listProposals(proposalModule, {
          limit: options.limit ?? DEFAULT_PAGE_LIMIT,
        });
        for (const [index, proposal] of list.entries()) {
          try {
            proposals.push(
              normalizeProposalSnapshotRow(dao, proposalModule, proposal),
            );
          } catch (error) {
            throw new Error(
              `endpoint list_proposals module=${proposalModule} record=${index}: ${error.message}`,
            );
          }
        }
      } catch (error) {
        incomplete = true;
        errors.push(String(error.message || error));
      }
    }
  }
  return {
    observedAt: options.now ?? new Date().toISOString(),
    mode: "allowlist",
    incomplete,
    errors,
    proposals,
  };
}

export async function loadAllowlist(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }
  const raw = JSON.parse(await readFile(filePath, "utf8"));
  if (!Array.isArray(raw)) {
    throw new Error("allowlist must be a JSON array");
  }
  return raw;
}

export async function saveSnapshot(dir, snapshot) {
  await mkdir(dir, { recursive: true });
  const name = `${snapshot.observedAt.replace(/[:.]/g, "-")}.json`;
  const target = path.join(dir, name);
  await writeFile(target, `${JSON.stringify(snapshot, null, 2)}\n`, {
    flag: "wx",
  });
  return target;
}

export async function loadRecentSnapshots(dir, n = 2) {
  if (!existsSync(dir)) return [];
  const files = (await readdir(dir))
    .filter((f) => f.endsWith(".json"))
    .sort();
  const selected = files.slice(-n);
  const out = [];
  for (const f of selected) {
    out.push(JSON.parse(await readFile(path.join(dir, f), "utf8")));
  }
  return out;
}

export function buildReport(ranked, meta) {
  const advisory =
    "Advisory heuristic only — not authority. Re-check live chain state before acting.";
  return {
    advisory,
    source: meta.source || "dao-dao-momentum",
    mode: meta.mode || null,
    generatedAt: meta.generatedAt,
    incomplete: meta.incomplete,
    insufficientHistory: meta.insufficientHistory,
    note: meta.note || null,
    candidateCount: ranked.length,
    candidates: ranked,
    digest: createHash("sha256")
      .update(
        JSON.stringify({
          ranked,
          incomplete: meta.incomplete,
          source: meta.source || null,
          mode: meta.mode || null,
        }),
      )
      .digest("hex"),
  };
}

/**
 * Homepage feed derived from a ranker report. Empty when incomplete, thin
 * history, or no rising open proposals — never invents unpaid work.
 */
export function toOpenNeedsFeed(report) {
  const needs = (report.candidates || []).map((c) => ({
    key: c.key,
    venue: c.venue || "dao-dao",
    dao: c.dao,
    proposalModule: c.proposalModule,
    proposalId: c.proposalId,
    title: c.title,
    summary: c.summary || "",
    status: c.status || "open",
    score: c.score,
    yesWeightDelta: String(c.yesWeightDelta ?? "0"),
    demandSignals: c.demandMatchedText || [],
    url: c.url || null,
  }));
  return {
    schemaVersion: "2",
    source: report.source || "rank-proposals",
    mode: report.mode || null,
    advisory: report.advisory,
    generatedAt: report.generatedAt,
    incomplete: Boolean(report.incomplete),
    insufficientHistory: Boolean(report.insufficientHistory),
    note: report.note || null,
    candidateCount: needs.length,
    needs,
    digest: createHash("sha256")
      .update(JSON.stringify({ needs, incomplete: report.incomplete, mode: report.mode }))
      .digest("hex"),
  };
}

export async function writeOpenNeedsFeed(outFile, report) {
  const feed = toOpenNeedsFeed(report);
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, `${JSON.stringify(feed, null, 2)}\n`);
  return feed;
}

export function formatHumanReport(report) {
  const lines = [
    report.advisory,
    `generatedAt: ${report.generatedAt}`,
    `incomplete: ${report.incomplete}`,
    `insufficientHistory: ${report.insufficientHistory}`,
    `candidates: ${report.candidateCount}`,
    "",
  ];
  if (report.candidateCount === 0) {
    lines.push("Empty candidate set — sleep; do not invent unpaid work.");
  }
  for (const c of report.candidates) {
    lines.push(
      `- ${c.key} delta=+${c.yesWeightDelta} score=${c.score.toFixed(4)} demand=[${c.demandMatchedText.join(", ")}] ${c.title}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

async function main(argv = process.argv.slice(2)) {
  const args = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const body = a.slice(2);
    const eq = body.indexOf("=");
    if (eq >= 0) {
      args.set(body.slice(0, eq), body.slice(eq + 1));
      continue;
    }
    const val =
      argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
    args.set(body, val);
  }

  const lcd = args.get("lcd") || process.env.JUNO_LCD || DEFAULT_LCD;
  const allowlistPath =
    args.get("allowlist") ||
    path.join(REPO_ROOT, "data", "allowlist.json");
  const snapshotDir =
    args.get("snapshot-dir") || path.join(REPO_ROOT, "data", "snapshots");
  const format = args.get("format") || "json";
  const enumerate = args.get("enumerate") === "true";
  const skipPoll = args.get("from-snapshots") === "true";
  const source = args.get("source") || "dao-dao";
  const siteOut =
    args.get("site-out") ||
    (args.get("publish-site") === "true"
      ? path.join(REPO_ROOT, "site", "data", "open-needs.json")
      : null);

  async function emit(report) {
    if (siteOut) {
      await writeOpenNeedsFeed(siteOut, report);
    }
    if (format === "text") {
      process.stdout.write(formatHumanReport(report));
    } else {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    }
  }

  if (source === "chain-gov") {
    const client = createLcdClient({ lcd });
    const proposals = await client.listChainGovProposals({ limit: 50 });
    const selected = selectChainGovNeeds(proposals);
    const report = buildReport(selected.needs, {
      generatedAt: new Date().toISOString(),
      incomplete: false,
      insufficientHistory: false,
      source: "chain-gov",
      mode: selected.mode,
      note: selected.note,
    });
    await emit(report);
    return;
  }

  let snapshots;
  let incomplete = false;

  if (skipPoll) {
    snapshots = await loadRecentSnapshots(snapshotDir, 2);
  } else {
    const client = createLcdClient({ lcd });
    let allowlist = await loadAllowlist(allowlistPath);
    if (enumerate) {
      const contracts = await client.listContractsByCodeId(DEFAULT_DAO_CODE_ID);
      allowlist = [];
      for (const dao of contracts.slice(0, 50)) {
        try {
          const modules = await client.proposalModules(dao);
          allowlist.push({ dao, proposalModules: modules });
        } catch {
          incomplete = true;
        }
      }
      await mkdir(path.dirname(allowlistPath), { recursive: true });
      await writeFile(
        allowlistPath,
        `${JSON.stringify(allowlist, null, 2)}\n`,
      );
    }
    if (allowlist.length === 0) {
      await emit(
        buildReport([], {
          generatedAt: new Date().toISOString(),
          incomplete: false,
          insufficientHistory: true,
        }),
      );
      return;
    }
    const snap = await collectAllowlistSnapshot(client, allowlist);
    incomplete = incomplete || snap.incomplete;
    await saveSnapshot(snapshotDir, snap);
    snapshots = await loadRecentSnapshots(snapshotDir, 2);
  }

  if (snapshots.length < 2) {
    await emit(
      buildReport([], {
        generatedAt: new Date().toISOString(),
        incomplete,
        insufficientHistory: true,
      }),
    );
    return;
  }

  const prev = snapshots[snapshots.length - 2];
  const next = snapshots[snapshots.length - 1];
  if (prev.incomplete || next.incomplete || incomplete) {
    const report = buildReport([], {
      generatedAt: new Date().toISOString(),
      incomplete: true,
      insufficientHistory: false,
    });
    report.note =
      "Sweep incomplete — refusing to present a comprehensive ranked set.";
    await emit(report);
    return;
  }

  const { insufficientHistory, deltas } = computeMomentum(prev, next);
  const ranked = insufficientHistory ? [] : rankCandidates(deltas);
  const report = buildReport(ranked, {
    generatedAt: new Date().toISOString(),
    incomplete: false,
    insufficientHistory,
  });

  await emit(report);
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
