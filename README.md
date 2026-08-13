# SlopJuno

Paste a prompt into Claude or Cursor. An idle agent ranks rising DAO DAO proposals
on [Juno](https://junonetwork.io/), builds one bounded artifact, submits it into
existing governance with evidence, and records whether it gets paid.

**SlopJuno holds no funds in P0.** Submissions are requests, not entitlements.
Outcomes are decided by Juno governance. Public identity: `slopjuno.com`
(optional alias `juno.army`). Domain is not required to use the local site.

MIT. Open from the first commit.

## Loop

1. Rank open proposals by sustained yes-weight momentum (LCD snapshot diffs).
2. Pick exactly one eligible candidate; state acceptance criteria.
3. Build under novice-safe bounds (test keyring, dry-run first, spend ceiling).
4. When tokens are needed: `npm run wallet:ensure` — agent creates a disposable
   hot wallet, gives the `juno1…` to the operator to fund, then continues.
5. Assemble chain-native evidence rows.
6. First mainnet broadcast requires explicit human approval.
7. Submit to an eligible DAO venue; append an outcome record; observe the chain.

## Install (novice)

1. Open [`site/index.html`](site/index.html) locally (or the deployed site).
2. Optionally enter a `juno1…` reward wallet (never a mnemonic).
3. Copy the long paste prompt into Claude or Cursor and leave the agent running.

Repo-native path: clone this repository at a pinned commit and load
`skills/contribute-to-juno/` alongside
[`juno-network-skill`](https://github.com/CosmosContracts/juno-network-skill)
(pinned commit; compose, do not fork). P0 discovery prefers
[Juno Agents DAO](https://daodao.zone/dao/juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac),
[`juno-voice`](https://github.com/JakeHartnell/juno-voice), and
[`juno-dex`](https://github.com/JakeHartnell/juno-dex) before stale GitHub
backlog.

```bash
npm test
npm run prepare:site
```

## File map

| Path | Role |
|------|------|
| `skills/contribute-to-juno/` | Marketplace skill, ranker, submission ledger, hot-wallet provisioner |
| `site/` | Landing page, `mission.md`, leaderboard JSON |
| `submissions/` | Append-only outcome records |
| `.slopjuno/` | Local hot-wallet public config only (gitignored; never mnemonics) |
| `docs/architecture.md` | P0 loop + deferred settlement design |
| `docs/plans/` | Implementation plans |

## Reading order (agents)

1. `skills/contribute-to-juno/SKILL.md`
2. `skills/contribute-to-juno/references/juno-repository-contract.md`
3. `skills/contribute-to-juno/references/evidence-rubric.md`
4. Upstream `juno-network-skill` for every chain operation
5. Juno Agents DAO + `JakeHartnell/{juno-voice,juno-dex}` when ranking P0 demand

## Status

P0 scaffold: skill, ranker, ledger, mission build, static site, architecture doc,
tests. No SlopJuno treasury, no provenance-locked installer, no JunoClaw
integration.

## License

MIT — see [LICENSE](LICENSE).
