# Operations Knowledge Index

## Purpose

Concise retrieval notes for recurring operational incidents, local workspace hygiene, and maintenance lessons that point back to controlling docs under `docs/` and `AGENTS.md`.

## Current Files

- `data_structure.md` - index and boundaries for operational notes.
- `local-workspace-disk-hygiene.md` - 2026-12-11 local SSD exhaustion root cause (~330 GB from full-site candidate trees and unpruned worktrees, not PDF captures) and mandatory post-batch/retry cleanup rules.

## Use For

- avoiding known local storage, build, and release traps before starting a batch or cleanup;
- locating the authoritative contract in `docs/release-storage-policy.md` and `docs/v6-pipeline.md`.

## Do Not Use For

- overriding host-side controller rules (`/usr/local/libexec/uapt-release-lifecycle.py`);
- authorizing server-side deletions without an allowlist and hash-verified archive.
