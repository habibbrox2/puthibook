<!-- SPECWEFT:START -->
# SpecWeft Agent Instructions

Project: puthiflow

When this project is opened in Codex, Claude, or another MCP-compatible coding agent:

1. At the beginning of a coding session, call `specweft.bootstrap_session` once.
2. Use the returned project profile, enabled MCP/Skill assembly, recommendations, and memory handoff before planning edits.
3. If the user asks to continue earlier work, call `specweft.create_memory_handoff` with the user's keyword.
4. After changing code, call `specweft.review_current_diff` and then `specweft.save_session_memory`.
5. Do not install marketplace MCPs or Skills automatically when they require credentials, network access, database access, or conflict with local rules.

## Caveman Integration

This project has Caveman integrated for token reduction. Caveman makes AI agents say less and read less while keeping code exact.

### Installation
```bash
npx @caveman-ai/cli@latest
```
Or to add just the skill:
```bash
npx skills add JuliusBrussee/caveman -g
```

### enabled Features
The following Caveman rocks are active by default:

- **`/caveman`** - Agent answers short using ASD-STE100 controlled English. Typical reduction: 3-35% fewer output tokens.
- **`/ultracave`** - Even shorter answers (14 tokens vs 63 for same fix).
- **`/caveman-compress <file>`** - Shrinks memory files like `CLAUDE.md`, keeps a backup.
- **`trim-2`** - Keeps only the lines of each tool result that answer the ask. 42.9% cheaper sessions, 57.2% fewer cache writes.
- **`caveman status`** - Shows what's on/off.
- **`caveman on browse`** - Switch browse rock on/off.

### Usage
- Type `/caveman` in your agent to enable the concise voice
- Type `stop caveman` to disable
- Use `caveman learn` to see where tokens go
- Use `caveman shrink -- pnpm test` to compress noisy command output

### Proof
- 32/32 tasks passed with same answers at 42.9% cheaper cost
- Cited by Adobe Research, tested by JetBrains, adopted by Elastic
- Zero information loss in Elasticsearch integration


<!-- SPECWEFT:END -->