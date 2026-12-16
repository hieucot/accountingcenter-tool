# Workspace Guidelines

## Context Management (~400k Threshold)
- Slash commands like `/compact` can only be executed by the user.
- When a conversation becomes long or accumulates large tool outputs/file reads (approaching ~400k context), proactively:
  1. Pause before starting a new large phase, summarize completed work, modified files, and next steps.
  2. Recommend the user run `/compact` to free context before continuing.

## Machine-Switch Handoff
- When the user asks to prepare a handoff, wrap up for another machine, or switch devices, activate the `session-handoff` skill to generate or update `HANDOFF.md` at the repository root.
