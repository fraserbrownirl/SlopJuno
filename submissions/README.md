# Submissions ledger

Append-only, git-tracked records of what was submitted to Juno governance and
what the chain did afterward.

- One JSON file per submission id (`<id>.json`), create-only (never overwritten).
- Outcome sidecars: `<id>.outcome.<status>.json`.
- Vocabulary: `prepared`, `submitted`, `passed`, `executed`, `paid`, `rejected`,
  `expired`. Never “earned.”
- Optional payee `juno1…` is identity / payout hint — SlopJuno holds no P0 funds.
- Leaderboard ranks wallets by **total ujuno awarded in `paid` outcomes**
  (`--amount` minor units on resolve), not by activity.

```bash
node skills/contribute-to-juno/scripts/record-submission.mjs write --file record.json
node skills/contribute-to-juno/scripts/record-submission.mjs resolve --id <id> --outcome submitted
node skills/contribute-to-juno/scripts/record-submission.mjs resolve --id <id> --outcome paid --txhash <HASH> --amount 1000000
node skills/contribute-to-juno/scripts/record-submission.mjs leaderboard
```
