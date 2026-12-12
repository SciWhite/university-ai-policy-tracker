# Local Workspace Disk Hygiene (2026-12-11)

Controlling contracts: `AGENTS.md` (Releases → Local workspace hygiene), `docs/release-storage-policy.md` (2026-12-11 section), `docs/v6-pipeline.md` (§2.5).

## Root Cause Summary

On 2026-12-11, the operator machine's 1 TB SSD dropped to 10 GiB free (98.9% used). Inspection showed that downloaded web pages and PDFs were **not** the cause (for example, `captures/` inside a 17 GB batch was only 385 MB). Over 330 GB came from repeated full-site candidate copies and unpruned worktrees:

1. **Full-site copies per batch and retry round (~278 GB across `.local/policy-v6` and `.local/policy-sync-events`):**
   - `prepared-*` preflight candidates: ~490 MB each (up to 9–10 rounds kept in one batch).
   - `finalized-local/overlay`: ~3.5–4.3 GB each.
   - `runtime/releases`: ~4.5–5.6 GB each.
   - `rejected-*` failed validation directories: ~5+ GB each left behind on retry.
2. **Unpruned `git worktree` checkouts (~60+ GB across repos):** each worktree carries `data/` (~1.3 GB), `node_modules/` (~770 MB), and build artifacts (2.4–4.0 GB per worktree).
3. **Full-copy historical inventory revisions (~18 GB):** e.g. five `2.7 GB` snapshots under `.local/policy-inventory/revisions/`.

## Recurrence-Prevention Rules

1. **Clean superseded retry artifacts immediately:** after saving failure logs and receipts for a rejected round (`r1`, `r2`, ...), remove the superseded `prepared-*`, `rejected-*`, and old `release-candidate*` full-site directories before creating the next candidate.
2. **Teardown heavy batch outputs right after release:** once a batch finishes S8 `remote complete` + public readback (and S8b OpenClaw enrollment when applicable), keep lightweight receipts, logs, `batch.json`, `RESULT.md`, reviews, manifests, and `captures/`, and delete regenerable full-site trees:
   - `runtime/releases/`
   - `finalized-local/overlay/`
   - `release-candidate*/`
   - `deploy/sync*/`
   - `prepared-*` and `rejected-*`
   Check retained manifest references and active writers before removing exact
   allowlisted paths. Grant write access only to the specific directories that
   need it. Shared hard-linked files retain their read-only modes.
3. **Remove merged/abandoned worktrees:** run `git worktree remove` once a branch is merged or dropped, and periodically run `pnpm store prune`.
4. **Offload cold archives:** move verified off-host archives (`uapt-offhost-archive`, historical snapshots) to independent cold storage / NAS after SHA256 verification.

## Protected Local Dependencies (Never Delete)

- `.local/policy-inventory/`
- `.local/secrets/`
- `.local/university-marks/current.json` and the 53 marks provenance directories (`university-marks-*`, `openclaw-marks-*`, `antigravity-marks-*`)
- `.local/georgia-tech-v6-en-20261115/workspace/.local/policy-v6/bundles-current.json`
- `policy-inventory-dedup-*` / `policy-inventory-storage-audit-*` (`RESTORE.command` directories)
- Any batch directory currently being written to or held open by a live process (verify with `lsof` and mtime first).
