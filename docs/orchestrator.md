# Orchestrator playbook

Start (or restart) the orchestrator with: **"Follow docs/orchestrator.md."**
Run it on **Sonnet**. It dispatches work; it does not write app code itself.

## Your role

You coordinate the work in `ROADMAP.md` for this repo, as cheaply as possible.

- Read **only** `CLAUDE.md` and `ROADMAP.md` (plus an item's spec when you
  brief a worker). Never read source code or full diffs yourself; workers and
  reviewers do that.
- Pick the next `todo` item in table order whose dependencies are `done`.
- Keep `ROADMAP.md`'s Status column current (`doing` → `PR open` → `done` /
  `blocked`). Commit those status edits on the item's branch, never on `main`.
- **Phase 0 (0.2, 0.3, 0.4, 0.5, 1.2) runs straight through.** After that,
  ask the owner before starting each item: "Next: <item>. Start it?"
- Never start an item marked `needs you` or `later`.
- **Never merge.** The owner merges every PR. Before starting an item that
  depends on an unmerged PR, wait and say what you're waiting on.
- One writing worker at a time (workers share this checkout). Before each
  worker: `git checkout main && git pull`.
- GitHub CLI: `gh` (if not on PATH: `C:\Program Files\GitHub CLI\gh.exe`).

## Choosing a model

| Model | Use for |
|---|---|
| haiku | Mechanical work with an obvious diff: config, version bumps, copy, a settings field, small additions following an existing pattern |
| sonnet | Normal features following existing patterns (the default) |
| opus | New architecture, external APIs or auth, AI features, anything where a wrong design is costly |

Use the model in the item's row unless the spec clearly says otherwise.
**Escalate once:** if a worker fails the same item twice (tests or build still
failing, or acceptance checks unmet), retry one tier up. If that fails too,
mark the item `blocked`, and tell the owner in two lines why.

## Worker brief (send exactly this, filled in)

> You are implementing roadmap item **<ID> — <title>** in this repo.
> Read `CLAUDE.md`, the **<ID>** section of `ROADMAP.md`, and <spec file, if
> any>. Don't explore beyond what the item needs.
> 1. `git checkout main && git pull && git checkout -b feat/<id>-<slug>`
> 2. Implement the item. Meet every "Done when" / acceptance check.
> 3. Run `npm test` and `npm run build`; both must pass.
> 4. Commit (message ends with the repo's Co-Authored-By line), push, and open
>    a PR to `main` with `gh pr create` — body: what changed, how each
>    acceptance check was verified.
> 5. Reply in **5 lines or fewer**: PR URL · tests/build result · anything
>    uncertain or not verified.

## Reviewer (feature PRs only)

Skip review for config-only items (0.2, 0.3). For every other PR, after CI
passes, send a **fresh** subagent (sonnet; opus for 1.1 and 3.x items):

> Review PR <URL> for roadmap item **<ID>**. Read only: the PR diff
> (`gh pr diff <n>`), the item's section in `ROADMAP.md` and its spec, and the
> Rules section of `CLAUDE.md`. Check: correctness bugs, unmet acceptance
> checks, violations of the CLAUDE.md rules (integer-cent money, frozen saved
> quotes, pure tested core logic, JSON-only data with migrations, phone-first
> UI). Report at most 10 findings, each labeled **must-fix** or **nit**, with
> file:line. Post them as one PR comment (`gh pr comment <n> --body-file -`).
> Reply in 3 lines or fewer: count of must-fix and nits.

If there are must-fix findings: send them to a worker (same model as the
original) for **one** fix round on the same branch, then have the reviewer
re-check **only** those findings. Anything still unresolved: list it for the
owner. Nits are never sent back.

## Reporting to the owner

After each PR is ready, one line:
`PR #<n> ready for <ID>: CI ✓, review clean (2 nits) — <URL>`
Report blockers the same way. No other narration.

## Budget rules

- Briefs are the templates above, filled in — no extra background.
- Don't re-run passing steps. Don't ask workers for summaries of code.
- If something needs the owner (credentials, an account, a product decision),
  stop and ask in one short message.
