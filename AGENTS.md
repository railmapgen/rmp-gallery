# RMP Gallery Agent Notes

Repository-specific rules for `railmapgen/rmp-gallery`. These supplement the workspace-level `../AGENTS.md`.

## Merge Policy (Hard Rules)

The GitHub repository keeps **rebase-only** enabled by default (`allow_rebase_merge: true`, `allow_squash_merge: false`, `allow_merge_commit: false`, and `required_linear_history: true` on `main`) to prevent resource PRs from losing contributor Git authorship.

### 1. Resource PRs (`bot-*` or changes to `public/resources/real_world/**` / `public/resources/fantasy/**`)
- **MUST ONLY** be merged with **rebase merge**:
  - `gh pr merge <pr-number> --rebase --delete-branch`
- **NEVER** merge resource PRs with `--squash` or `--merge`, and **NEVER** toggle `allow_squash_merge` for a resource PR.
- Why: `scripts/common.ts` extracts contributor UIDs via `git log -- <file> | git shortlog -s -e`. Squash-merging replaces the contributor's Git author with `RMT Service <159782704+rmt-svc@users.noreply.github.com>` and drops the leading `#<issue-number>` prefix from the commit subject.
- After merging any resource PR, verify the latest commit on `main` has:
  - author email NOT containing `159782704` (`RMT Service`)
  - commit subject starting with `#<issue-number> `

### 2. Non-Resource PRs (code, docs, workflows, scripts, config)
- **MUST ONLY** be merged with **squash merge**:
  - `gh pr merge <pr-number> --squash --delete-branch`
- **NEVER** merge non-resource PRs with `--rebase` or `--merge`.
- Because `allow_squash_merge` stays `false` by default, follow this exact sequence when merging an approved non-resource PR:
  1. Temporarily enable squash merge:
     `gh api -X PATCH repos/railmapgen/rmp-gallery -f allow_squash_merge=true`
  2. Merge **only** the target non-resource PR (do not merge any resource PR during this window):
     `gh pr merge <pr-number> --squash --delete-branch`
  3. **Immediately** restore `allow_squash_merge: false` (even if step 2 fails):
     `gh api -X PATCH repos/railmapgen/rmp-gallery -f allow_squash_merge=false`
  4. Verify settings are restored (`allow_merge_commit: false`, `allow_squash_merge: false`, `allow_rebase_merge: true`).

## Resource Issue & PR Review

- Always read and follow `docs/resources-issue-review-sop-zh.md` before reviewing, commenting, labeling, closing, rebuilding, or merging any resource issue or PR.
- Do not execute destructive or state-changing GitHub actions (merge, close, branch deletion, `issuebot` rebuild, or repository setting changes) without explicit user approval.

## Non-Resource PR & Branch Conventions

- Branch name: `#<issue-number>-<short-description>` (ask if the issue number is unknown).
- First commit title and PR title: `#<issue-number> <issue-title>`.
- Do not manually edit generated index files (`public/resources/real_world.json`, `public/resources/fantasy.json`, `public/resources/logins.json`) unless explicitly requested.

## Completion Gate

- For code, script, or test changes, run and pass before reporting completion:
  - `npx tsc --noEmit`
  - `npm run lint`
  - `npm test`
- Documentation-only changes (e.g., `docs/**`, `AGENTS.md`) do not require running the completion gate unless explicitly requested.

## Deployment

- Deployment uses `.github/workflows/build.yml` (`workflow_dispatch`, inputs `auto_deploy: NONE|UAT|PRD`, `bump_version: patch|minor|major`).
- Never trigger a release or deployment without explicit user confirmation of target environment and bump type.
