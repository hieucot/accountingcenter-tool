# Workspace Guidelines

## Context Management (~400k Threshold)
- Slash commands like `/compact` can only be executed by the user.
- When a conversation becomes long or accumulates large tool outputs/file reads (approaching ~400k context), proactively:
  1. Pause before starting a new large phase, summarize completed work, modified files, and next steps.
  2. Recommend the user run `/compact` to free context before continuing.

## Machine-Switch Handoff
- When the user asks to prepare a handoff, wrap up for another machine, or switch devices, activate the `session-handoff` skill to generate or update `HANDOFF.md` at the repository root.

## Multi-Conversation & Workspace Safety
- Different conversations share the same local workspace directory. Before starting edits on shared files (e.g., `src/components/ui/*`, `src/registry/tools.ts`, `package.json`) or running git operations, remind the user not to edit the same files concurrently in another conversation.

## Tool Versioning & GitHub Release Checklist
- Follow SemVer (`MAJOR.MINOR.PATCH`) for each tool in `accountingcenter-portal/src/registry/tools.ts` (`PATCH`: bugfix/minor UI tweak; `MINOR`: new features/UX upgrade backward-compatible with saved cases; `MAJOR`: breaking data/case schema changes).
- Before committing and pushing tool updates to GitHub, always remind the user and verify:
  1. Bump the tool `version` (and `status` if changed) in `accountingcenter-portal/src/registry/tools.ts`.
  2. Run `npm run typecheck`, `npx vitest run`, and `npm run build` in `accountingcenter-portal/`.
  3. Check `git status` / `git diff` to ensure no sensitive client data or temp files are staged.
