# review-cycle

A code review cycle you can copy. Four read-only review agents (a code reviewer, a plan
checker, a QA tester and a design reviewer), a skill that builds a plan in stages and has a
fresh reviewer check each stage, a paste-in prompt that runs the whole cycle without
installing anything, a prompt for an occasional whole-codebase audit, and a template for
telling the reviewers what your project gets wrong. It works in any project, with or
without tests.

Two ways to use it:

- [`agents/`](agents/) and [`skill/`](skill/): installable Claude Code agents and skill.
- [`prompt.md`](prompt.md): a prompt you paste into Claude Code or another agent tool, no
  install. [`audit-prompt.md`](audit-prompt.md) is the separate audit prompt.

## The cycle

1. **Plan.** Write `docs/plans/YYYY-MM-DD-slug.md` with five headings: Goal, Out of scope,
   Files, Verification, Risks. Add a sixth, Chunks, when the work splits into steps that
   each leave the project working.
2. **Build in stages.** One to three chunks per stage. Each chunk's check and the tests run
   before it is committed.
3. **Check each stage.** A fresh, read-only architect reads the plan and the stage's diff,
   runs the checks itself, and answers CONTINUE or REFINE with numbered fixes. After four
   checks on one stage it answers LIMIT and the build stops to ask you.
4. **End review.** The architect reads the whole plan's diff. The design-reviewer looks at
   anything visible, the qa-tester uses any flow a person would use, and a fresh reviewer
   reads the whole diff again when the change is risky.
5. **Three repeats become a rule.** A problem that shows up in a third review is a process
   problem: it goes into your review criteria as a rule, or becomes a hook.
6. **Audit now and then.** The audit prompt sweeps the whole codebase, read-only, and
   saves a ranked report.

## Why it works

- A finding needs a concrete way it breaks (inputs or a sequence of events). No scenario,
  no finding, so reports stay short and the real problems are not skimmed past.
- Reviewers cannot edit code. They describe the fix; someone else applies it.
- Every review is saved to a file in `.claude/reviews/`. Those files are the reviewers'
  memory: they read the last few to spot repeats.
- Three repeats become a rule or a hook, so the same mistake stops coming back.
- "Not run" is never "pass". A check that crashed, timed out or could not be found is
  reported as not run, with the reason.
- Every check starts in fresh context, so the reviewer has no attachment to the work.
- Nobody takes the builder's word that tests pass. The reviewer runs them.

## What is in it

| File | What it does |
| --- | --- |
| [`agents/reviewer.md`](agents/reviewer.md) | Reads a diff and reports ranked findings, each with a break scenario and a fix. |
| [`agents/architect.md`](agents/architect.md) | Checks one stage against the plan, the chunks to come, the code and the checks. Answers CONTINUE, REFINE or LIMIT. |
| [`agents/qa-tester.md`](agents/qa-tester.md) | Uses a finished feature like a visitor would, at desktop and phone width, and reports WORKS, WORKS WITH ISSUES or BROKEN. |
| [`agents/design-reviewer.md`](agents/design-reviewer.md) | Takes its own screenshots and scores a design on six areas, then gives a ship, fix-then-ship or rework verdict. |
| [`skill/SKILL.md`](skill/SKILL.md) | The staged build loop: how to write the plan, the per-stage check, when to stop. |
| [`prompt.md`](prompt.md) | One prompt that runs the cycle with nothing installed. |
| [`audit-prompt.md`](audit-prompt.md) | One prompt for a whole-codebase audit: security, speed and bugs. |
| [`review-criteria.template.md`](review-criteria.template.md) | A template for what your project gets wrong, what is deliberate, and rules promoted from reviews. |

## What it touches

- Reads your project's files, git history and its `.claude/` folder.
- The reviewers write only their own review file in `.claude/reviews/`. The qa-tester
  writes its report and screenshots under `docs/qa/`; the other agents' screenshots go to
  a temp folder. The build
  itself commits to your repo, and never pushes.
- Sends nothing anywhere. The agents run headless browsers on your machine when a check
  needs one.

The "reviewers write only their review file" limit is an instruction in each agent file.
Claude Code does not enforce it. If you want it enforced, a PreToolUse hook can refuse any
write by these agents outside `.claude/reviews/` (and `docs/qa/` for the qa-tester).

## Install

```sh
git clone https://github.com/ZazaGdev/AI-fun.git
mkdir -p ~/.claude/agents ~/.claude/skills
cp AI-fun/review-cycle/agents/*.md ~/.claude/agents/
cp -r AI-fun/review-cycle/skill ~/.claude/skills/review-cycle
```

The skill folder must be named `review-cycle`. Start a new Claude Code session so it loads
them. In a project, copy the criteria template and fill it in:

```sh
mkdir -p .claude
cp AI-fun/review-cycle/review-criteria.template.md .claude/review-criteria.md
```

The `model:` line at the top of each agent file picks the model it runs on. Change it, or
delete the line to use your default.

## Use

To build in stages, ask for it:

```
Use the review-cycle skill to build <what you want>.
```

To review work you already did, ask for a fresh review:

```
Use the reviewer agent on my uncommitted changes.
```

Use the architect for a stage of a plan, the design-reviewer for a page or image (give it
the URL or file), and the qa-tester for a flow (give it the URL and what a visitor should be
able to do).

For an audit, paste [`audit-prompt.md`](audit-prompt.md) into Claude Code from the project
folder. The report lands in `.claude/reviews/`.

No install wanted? Paste [`prompt.md`](prompt.md) instead.
