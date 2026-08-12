# Evidence rubric

Chain-native proof for SlopJuno submissions. Rows use stable HTML markers so
surrounding prose can change without breaking parsers.

**A checked box is not evidence. A bare N/A is not evidence.** An exemption
requires a substantive reason string (`N/A - <reason>`), never a blank.

Shared row ids (must match `record-submission.mjs`):

| Row id | Marker |
|--------|--------|
| `txhash` | `<!-- evidence-row:txhash -->` |
| `wasm_checksum` | `<!-- evidence-row:wasm_checksum -->` |
| `proposal_ref` | `<!-- evidence-row:proposal_ref -->` |
| `dry_run_output` | `<!-- evidence-row:dry_run_output -->` |
| `artifact_ref` | `<!-- evidence-row:artifact_ref -->` |

## Rows

### `txhash`

- **Satisfies:** 64-char uppercase hex Cosmos tx hash that resolves on `juno-1`
  with `tx_response.code === 0` (or a documented non-zero code with explanation).
- **Does not:** explorer search URLs without a hash, placeholders, truncated hex.
- **Exemption:** only when the run never broadcast (e.g. halted at human gate) —
  then status must remain `prepared` and this row uses a reasoned N/A.

### `wasm_checksum`

- **Satisfies:** sha256 of local wasm bytes that matches on-chain `code_info`
  checksum for the cited `code_id`, or reasoned N/A when the artifact is not wasm.
- **Does not:** “build succeeded” without checksum comparison.

### `proposal_ref`

- **Satisfies:** DAO core + proposal module addresses and proposal id (or the
  candidate proposal being answered), with links only to allowlisted explorers.
- **Does not:** vague “see governance” without ids.

### `dry_run_output`

- **Satisfies:** captured dry-run / simulate output (or query proof) for the
  messages that would be / were submitted.
- **Does not:** screenshots of terminals without text; empty logs.

### `artifact_ref`

- **Satisfies:** content-addressed or commit-pinned pointer to the built artifact
  (git commit, release URL on allowlist, or IPFS CID with size bound).
- **Does not:** unpinned `main` branch links as sole proof.

## Explorer allowlist

Acceptable reference hosts:

- `https://mintscan.io/juno/`
- `https://www.mintscan.io/juno/`
- `https://ping.pub/juno/`
- `https://explorer.junonetwork.io/`

Other hosts fail closed unless the operator extends this list in-repo.
