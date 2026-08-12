// SPDX-License-Identifier: MIT
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  matchDemandSignals,
  computeMomentum,
  rankCandidates,
  filterProposal,
  buildReport,
  toOpenNeedsFeed,
  selectChainGovNeeds,
  normalizeChainGovProposal,
  createLcdClient,
  collectAllowlistSnapshot,
  normalizeProposalSnapshotRow,
} from "../skills/contribute-to-juno/scripts/rank-proposals.mjs";

describe("rank-proposals", () => {
  it("single snapshot yields no momentum ranks", () => {
    const { insufficientHistory, deltas } = computeMomentum(null, {
      proposals: [
        {
          dao: "dao1",
          proposalModule: "mod1",
          proposalId: 1,
          yesWeight: "100",
          totalPower: "1000",
          status: "open",
          title: "Build a thing",
          description: "please build",
        },
      ],
    });
    assert.equal(insufficientHistory, true);
    assert.equal(deltas.size, 0);
    const ranked = rankCandidates(new Map());
    assert.equal(ranked.length, 0);
  });

  it("rising yes-weight ranks above flat weight", () => {
    const prev = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 1,
          yesWeight: "10",
          totalPower: "1000",
          status: "open",
          title: "A",
          description: "",
        },
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 2,
          yesWeight: "50",
          totalPower: "1000",
          status: "open",
          title: "B",
          description: "",
        },
      ],
    };
    const next = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 1,
          yesWeight: "80",
          totalPower: "1000",
          status: "open",
          title: "A",
          description: "",
        },
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 2,
          yesWeight: "50",
          totalPower: "1000",
          status: "open",
          title: "B",
          description: "",
        },
      ],
    };
    const { deltas } = computeMomentum(prev, next);
    const ranked = rankCandidates(deltas);
    assert.equal(ranked[0].proposalId, 1);
    assert.equal(ranked.length, 1);
  });

  it("demand-signal match quotes matched text", () => {
    const matches = matchDemandSignals("Please build a faucet", "agent bounty wanted");
    assert.ok(matches.some((m) => /build/i.test(m.matchedText)));
    assert.ok(matches.length >= 1);
  });

  it("proposal with no demand match ranks on momentum alone", () => {
    const prev = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 3,
          yesWeight: "1",
          totalPower: "100",
          status: "open",
          title: "Routine parameter tweak",
          description: "numbers",
        },
      ],
    };
    const next = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 3,
          yesWeight: "40",
          totalPower: "100",
          status: "open",
          title: "Routine parameter tweak",
          description: "numbers",
        },
      ],
    };
    const { deltas } = computeMomentum(prev, next);
    const ranked = rankCandidates(deltas);
    assert.equal(ranked.length, 1);
    assert.equal(ranked[0].demandSignals.length, 0);
  });

  it("excludes terminal statuses regardless of momentum", () => {
    assert.equal(filterProposal({ status: "passed", title: "x", msgs: [] }).ok, false);
    assert.equal(filterProposal({ status: "rejected", msgs: [] }).ok, false);
    assert.equal(filterProposal({ status: "executed", msgs: [] }).ok, false);
    assert.equal(filterProposal({ status: "expired", msgs: [] }).ok, false);
  });

  it("excludes executable messages outside mandate", () => {
    const r = filterProposal({
      status: "open",
      title: "Send funds",
      msgs: [{ bank: { send: {} } }],
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, "executable_messages_out_of_mandate");
  });

  it("empty candidate report is explicit empty not error", () => {
    const report = buildReport([], {
      generatedAt: "t",
      incomplete: false,
      insufficientHistory: true,
    });
    assert.equal(report.candidateCount, 0);
    assert.match(report.advisory, /Advisory/);
  });

  it("identical inputs produce identical digests", () => {
    const prev = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 1,
          yesWeight: "1",
          totalPower: "10",
          status: "open",
          title: "Build docs",
          description: "",
        },
      ],
    };
    const next = {
      proposals: [
        {
          dao: "d",
          proposalModule: "m",
          proposalId: 1,
          yesWeight: "5",
          totalPower: "10",
          status: "open",
          title: "Build docs",
          description: "",
        },
      ],
    };
    const a = buildReport(rankCandidates(computeMomentum(prev, next).deltas), {
      generatedAt: "fixed",
      incomplete: false,
      insufficientHistory: false,
    });
    const b = buildReport(rankCandidates(computeMomentum(prev, next).deltas), {
      generatedAt: "fixed",
      incomplete: false,
      insufficientHistory: false,
    });
    assert.equal(a.digest, b.digest);
  });

  it("allowlist path does not call code-id enumeration", async () => {
    let enumerated = false;
    const client = {
      async listContractsByCodeId() {
        enumerated = true;
        return [];
      },
      async proposalModules() {
        return ["mod"];
      },
      async listProposals() {
        return [
          {
            id: 1,
            status: "open",
            title: "Build",
            description: "",
            votes: { yes: "1" },
            msgs: [],
          },
        ];
      },
    };
    await collectAllowlistSnapshot(client, [
      { dao: "daoA", proposalModules: ["mod"] },
    ]);
    assert.equal(enumerated, false);
  });

  it("discovery stages normalize proposals", () => {
    const row = normalizeProposalSnapshotRow("dao", "mod", {
      id: 7,
      status: "open",
      title: "Hi",
      description: "there",
      votes: { yes: "3" },
      total_power: "9",
    });
    assert.equal(row.proposalId, 7);
    assert.equal(row.yesWeight, "3");
  });

  it("malformed proposal id fails closed with context", () => {
    assert.throws(
      () => normalizeProposalSnapshotRow("dao", "mod", { status: "open" }),
      /missing id/,
    );
  });

  it("LCD client rejects oversized responses before parse", async () => {
    const big = Buffer.alloc(100);
    const client = createLcdClient({
      lcd: "https://example.test",
      maxBytes: 10,
      minIntervalMs: 0,
      fetchImpl: async () =>
        new Response(big, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    });
    await assert.rejects(() => client.getJson("/x"), /size bound/);
  });

  it("request pacing respects min interval across calls", async () => {
    let now = 0;
    const client = createLcdClient({
      lcd: "https://example.test",
      minIntervalMs: 50,
      clock: () => now,
      fetchImpl: async () => {
        now += 1;
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    const t0 = Date.now();
    await client.getJson("/a");
    now = 10;
    await client.getJson("/b");
    const elapsed = Date.now() - t0;
    assert.ok(elapsed >= 40);
    assert.equal(client.requestCount, 2);
  });

  it("incomplete sweep metadata refuses comprehensive ranking presentation", () => {
    const report = buildReport([], {
      generatedAt: "t",
      incomplete: true,
      insufficientHistory: false,
    });
    assert.equal(report.incomplete, true);
    assert.equal(report.candidateCount, 0);
  });

  it("open-needs feed stays empty when ranker has no candidates", () => {
    const report = buildReport([], {
      generatedAt: "t",
      incomplete: false,
      insufficientHistory: false,
    });
    const feed = toOpenNeedsFeed(report);
    assert.equal(feed.schemaVersion, "2");
    assert.equal(feed.candidateCount, 0);
    assert.deepEqual(feed.needs, []);
  });

  it("open-needs feed maps ranked candidates for the homepage", () => {
    const report = buildReport(
      [
        {
          key: "dao:mod:1",
          dao: "juno1dao",
          proposalModule: "juno1mod",
          proposalId: 1,
          title: "Build a faucet",
          yesWeightDelta: "42",
          score: 12.5,
          demandMatchedText: ["build"],
        },
      ],
      {
        generatedAt: "t",
        incomplete: false,
        insufficientHistory: false,
      },
    );
    const feed = toOpenNeedsFeed(report);
    assert.equal(feed.candidateCount, 1);
    assert.equal(feed.needs[0].title, "Build a faucet");
    assert.deepEqual(feed.needs[0].demandSignals, ["build"]);
    assert.equal(feed.needs[0].yesWeightDelta, "42");
  });

  it("chain-gov selector prefers open votes then agent-relevant passed mandates", () => {
    const selected = selectChainGovNeeds([
      {
        id: "377",
        status: "PROPOSAL_STATUS_PASSED",
        title: "Upgrade Juno Mainnet to v30.0.0",
        summary: "Software upgrade",
        final_tally_result: { yes_count: "1" },
      },
      {
        id: "375",
        status: "PROPOSAL_STATUS_PASSED",
        title: "Authorize Juno Agents DAO for x/drip distributions",
        summary: "Agent drip mandate",
        final_tally_result: { yes_count: "2" },
      },
      {
        id: "373",
        status: "PROPOSAL_STATUS_PASSED",
        title: "JunoClaw — Verifiable AI Agents",
        summary: "TEE agents",
        final_tally_result: { yes_count: "3" },
      },
    ]);
    assert.equal(selected.mode, "recent_mandates");
    assert.ok(selected.needs.length >= 2);
    assert.equal(selected.needs[0].proposalId, 375);
    assert.match(selected.needs[0].url, /juno\.valopers\.com\/proposals\/375/);
  });

  it("chain-gov open voting outranks passed mandates", () => {
    const selected = selectChainGovNeeds([
      {
        id: "400",
        status: "PROPOSAL_STATUS_VOTING_PERIOD",
        title: "Something open",
        summary: "live vote",
        final_tally_result: { yes_count: "9" },
      },
      {
        id: "375",
        status: "PROPOSAL_STATUS_PASSED",
        title: "Authorize Juno Agents DAO for x/drip distributions",
        summary: "Agent drip mandate",
        final_tally_result: { yes_count: "2" },
      },
    ]);
    assert.equal(selected.mode, "open");
    assert.equal(selected.needs.length, 1);
    assert.equal(selected.needs[0].status, "voting");
  });

  it("normalizeChainGovProposal fails closed without id", () => {
    assert.throws(() => normalizeChainGovProposal({ title: "x" }), /missing id/);
  });

  it("security-sensitive titles are excluded", () => {
    const r = filterProposal({
      status: "open",
      title: "Emergency security patch",
      msgs: [],
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, "security_sensitive");
  });

  it("listProposals prefers newest via proposal_count start_after", async () => {
    const queries = [];
    const client = createLcdClient({
      lcd: "https://example.test",
      minIntervalMs: 0,
      fetchImpl: async (url) => {
        const path = decodeURIComponent(url.split("/smart/")[1] || "");
        const q = JSON.parse(Buffer.from(path, "base64").toString("utf8"));
        queries.push(q);
        if (q.proposal_count) {
          return new Response(JSON.stringify({ data: { proposal_count: 50 } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            data: {
              proposals: [
                {
                  id: 45,
                  proposal: {
                    title: "Build faucet",
                    description: "please build",
                    status: "open",
                    votes: { yes: "10" },
                    total_power: "100",
                    msgs: [],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });
    const list = await client.listProposals("juno1mod", { limit: 10 });
    assert.equal(list[0].id, 45);
    assert.deepEqual(queries[0], { proposal_count: {} });
    assert.equal(queries[1].list_proposals.start_after, 40);
  });
});
