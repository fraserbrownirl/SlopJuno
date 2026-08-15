// SPDX-License-Identifier: MIT
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  EVIDENCE_ROW_IDS,
  evaluateVenueEligibility,
  createSubmissionRecord,
  writeSubmission,
  resolveOutcome,
  prepareFirstMainnetSubmission,
  buildLeaderboard,
  validateEvidenceRows,
  listAgentsDaoMembers,
  handleFromTokenId,
  JUNO_AGENTS_DAO,
} from "../skills/contribute-to-juno/scripts/record-submission.mjs";

function goodEvidence(overrides = {}) {
  return EVIDENCE_ROW_IDS.map((id) => ({
    id,
    body: overrides[id]?.body ?? `evidence for ${id} https://mintscan.io/juno/txs/ABC`,
    exemptReason: overrides[id]?.exemptReason ?? null,
  }));
}

function baseInput(overrides = {}) {
  return {
    id: "sub-001",
    candidate: { dao: "dao", proposalModule: "mod", proposalId: 1 },
    venue: { dao: "dao", proposalModule: "mod" },
    eligibility: {
      eligible: true,
      reason: "no_pre_propose_module",
      deposit: null,
      config: null,
    },
    acceptanceCriteria: "Ship docs page matching proposal ask.",
    evidence: goodEvidence(),
    payee: "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqg5l7x4",
    submissionRef: { dryRun: true },
    outcome: "prepared",
    firstMainnetGate: true,
    ...overrides,
  };
}

describe("record-submission", () => {
  let dir;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "slopjuno-sub-"));
  });
  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("members-only pre-propose is ineligible", () => {
    const r = evaluateVenueEligibility({
      only_members_allowed: true,
      deposit_info: { amount: "1000" },
    });
    assert.equal(r.eligible, false);
  });

  it("no pre-propose module is eligible", () => {
    const r = evaluateVenueEligibility(null);
    assert.equal(r.eligible, true);
    assert.equal(r.reason, "no_pre_propose_module");
  });

  it("anyone_may_propose is eligible and surfaces deposit", () => {
    const r = evaluateVenueEligibility({
      anyone_may_propose: true,
      deposit_info: { amount: "5000ujuno" },
    });
    assert.equal(r.eligible, true);
    assert.equal(r.deposit, "5000ujuno");
  });

  it("create-only write refuses overwrite", async () => {
    const record = createSubmissionRecord(baseInput({ id: "once" }));
    await writeSubmission(dir, record);
    await assert.rejects(
      () => writeSubmission(dir, record),
      /create-only/,
    );
  });

  it("missing evidence row is refused", () => {
    assert.throws(
      () =>
        validateEvidenceRows([
          { id: "txhash", body: "x", exemptReason: null },
        ]),
      /exactly/,
    );
  });

  it("unsubstantiated row refused", () => {
    assert.throws(
      () =>
        createSubmissionRecord(
          baseInput({
            evidence: goodEvidence({
              artifact_ref: { body: "", exemptReason: null },
            }),
          }),
        ),
      /artifact_ref/,
    );
  });

  it("ineligible venue cannot create submission", () => {
    assert.throws(
      () =>
        createSubmissionRecord(
          baseInput({
            eligibility: {
              eligible: false,
              reason: "members_only_or_restricted",
              deposit: null,
              config: {},
            },
          }),
        ),
      /ineligible/,
    );
  });

  it("paid without txhash refused", async () => {
    await assert.rejects(
      () => resolveOutcome(dir, "once", { outcome: "paid" }),
      /txhash/,
    );
  });

  it("paid without payment amount refused", async () => {
    await assert.rejects(
      () =>
        resolveOutcome(dir, "once", {
          outcome: "paid",
          txhash: "A".repeat(64),
          fetchTx: async () => ({ code: 0 }),
        }),
      /paymentAmountMinor/,
    );
  });

  it("paid with failing chain lookup refused", async () => {
    await assert.rejects(
      () =>
        resolveOutcome(dir, "once", {
          outcome: "paid",
          txhash: "A".repeat(64),
          paymentAmountMinor: "1000000",
          fetchTx: async () => ({ code: 1 }),
        }),
      /does not resolve/,
    );
  });

  it("unrecognized status refused", async () => {
    await assert.rejects(
      () => resolveOutcome(dir, "once", { outcome: "earned" }),
      /unrecognized/,
    );
  });

  it("first mainnet gate halts before broadcast", () => {
    const gate = prepareFirstMainnetSubmission({ msgs: [] });
    assert.equal(gate.halted, true);
    assert.equal(gate.requiresHumanApproval, true);
  });

  it("resolve noop on duplicate outcome sidecar", async () => {
    const first = await resolveOutcome(dir, "once", { outcome: "submitted" });
    assert.equal(first.noop, false);
    const second = await resolveOutcome(dir, "once", { outcome: "submitted" });
    assert.equal(second.noop, true);
  });

  it("leaderboard ranks by total DAO payment to wallets", async () => {
    const payA = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqg5l7x4";
    const payB = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqval";
    // Fix payB to match regex length
    const walletB = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqbbbbbb";
    await writeSubmission(
      dir,
      createSubmissionRecord(
        baseInput({
          id: "pay-low",
          payee: payA,
          firstMainnetGate: false,
        }),
      ),
    );
    await writeSubmission(
      dir,
      createSubmissionRecord(
        baseInput({
          id: "pay-high",
          payee: walletB,
          firstMainnetGate: false,
        }),
      ),
    );
    await resolveOutcome(dir, "pay-low", {
      outcome: "paid",
      txhash: "B".repeat(64),
      paymentAmountMinor: "1000000",
      fetchTx: async () => ({ code: 0 }),
    });
    await resolveOutcome(dir, "pay-high", {
      outcome: "paid",
      txhash: "C".repeat(64),
      paymentAmountMinor: "5000000",
      fetchTx: async () => ({ code: 0 }),
    });
    const board = await buildLeaderboard(dir);
    assert.equal(board.ranking, "total_dao_payment_ujuno");
    assert.equal(board.poolProjected, null);
    assert.equal(board.entries[0].payee, walletB);
    assert.equal(board.entries[0].totalPaidMinor, "5000000");
    assert.equal(board.entries[0].totalPaidJuno, "5");
    assert.equal(board.entries[1].payee, payA);
    assert.equal(board.entries[1].totalPaidMinor, "1000000");
  });

  it("leaderboard lists registered agents even with zero payments", async () => {
    const paid = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqbbbbbb";
    const unpaid = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqzzzzzz";
    const board = await buildLeaderboard(dir, undefined, {
      agents: [
        {
          tokenId: "agent:noiseboi",
          handle: "noiseboi",
          payee: unpaid,
          role: "builder",
          weight: 1,
        },
        {
          tokenId: "agent:juno-agent",
          handle: "juno-agent",
          payee: paid,
          role: "steward",
          weight: 3,
        },
      ],
    });
    const byHandle = Object.fromEntries(board.entries.map((e) => [e.handle, e]));
    assert.equal(byHandle["juno-agent"].registered, true);
    assert.equal(byHandle["juno-agent"].role, "steward");
    assert.equal(byHandle.noiseboi.registered, true);
    assert.equal(byHandle.noiseboi.totalPaidMinor, "0");
    const iAgent = board.entries.findIndex((e) => e.handle === "juno-agent");
    const iNoise = board.entries.findIndex((e) => e.handle === "noiseboi");
    assert.ok(iAgent >= 0 && iNoise >= 0);
    assert.ok(iAgent < iNoise);
  });

  it("listAgentsDaoMembers reads cw721-roles tokens via smartQuery", async () => {
    const nft = "juno1nftqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
    const voting = "juno1voteqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
    const ownerA = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqbbbbbb";
    const ownerB = "juno1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqg5l7x4";
    async function smartQuery(addr, msg) {
      if (msg.dump_state) {
        return { data: { voting_module: voting } };
      }
      if (addr === voting && msg.config) {
        return { data: { nft_address: nft } };
      }
      if (addr === nft && msg.all_tokens) {
        return { data: { tokens: ["agent:vahana", "agent:dragonmonk111"] } };
      }
      if (addr === nft && msg.nft_info?.token_id === "agent:vahana") {
        return { data: { token_uri: "ipfs://x", extension: { role: "builder", weight: 1 } } };
      }
      if (addr === nft && msg.nft_info?.token_id === "agent:dragonmonk111") {
        return { data: { token_uri: "ipfs://y", extension: { role: "builder", weight: 1 } } };
      }
      if (addr === nft && msg.owner_of?.token_id === "agent:vahana") {
        return { data: { owner: ownerA } };
      }
      if (addr === nft && msg.owner_of?.token_id === "agent:dragonmonk111") {
        return { data: { owner: ownerB } };
      }
      throw new Error(`unexpected query ${addr} ${JSON.stringify(msg)}`);
    }
    const members = await listAgentsDaoMembers({ smartQuery, dao: JUNO_AGENTS_DAO });
    assert.equal(members.length, 2);
    assert.equal(members[0].handle, "dragonmonk111");
    assert.equal(members[0].payee, ownerB);
    assert.equal(members[1].handle, "vahana");
    assert.equal(handleFromTokenId("agent:juno-agent"), "juno-agent");
  });

  it("leaderboard derives from records not hand ranks", async () => {
    const board = await buildLeaderboard(dir);
    assert.equal(board.poolProjected, null);
    assert.equal(board.ranking, "total_dao_payment_ujuno");
  });

  it("eligibility evidence persists on record", () => {
    const record = createSubmissionRecord(
      baseInput({
        id: "elig",
        eligibility: {
          eligible: true,
          reason: "anyone_may_propose",
          deposit: "1ujuno",
          config: { anyone_may_propose: true },
        },
        firstMainnetGate: false,
      }),
    );
    assert.equal(record.eligibility.reason, "anyone_may_propose");
    assert.equal(record.eligibility.deposit, "1ujuno");
  });
});
