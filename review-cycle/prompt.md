# Review cycle prompt

Runs the review cycle in any agent tool, with nothing installed. Paste the block below,
change the task line, and the agent writes a short plan, builds it in stages, and after
each stage gets a review from a fresh context: a sub-agent if your tool has them,
otherwise a ready prompt for you to paste into a new session. Reviews are saved to
`.claude/reviews/` in your project.

Copy the whole block (the copy button is at its top right).

`````text
Run a staged build with a fresh review after every stage.

TASK: <describe what you want built here>

1. PLAN. Before writing code, write `docs/plans/YYYY-MM-DD-slug.md` with these headings:
   Goal (what is true afterwards), Out of scope (what not to touch), Files (expected
   changes), Verification (runnable commands and what a pass looks like), Risks. If the work
   splits into steps that each leave the project working, add a Chunks heading: numbered
   chunks, each with "After:" (what is true when done) and "Check:" (the command or look
   that proves it). Keep chunks few and big. Group them into stages of one to three. Do not
   redesign the plan while building: if it is wrong, stop and tell me which part.

2. BUILD one stage at a time. Build only that stage's chunks, run each chunk's check and the
   project's tests yourself, and commit each chunk. Do not push.

3. REVIEW after every stage, in FRESH context: it must not see your reasoning. If your tool
   has sub-agents, start one with the plan path, the stage's chunks and the commit range, and
   the reviewer rules below. If it does not, stop and give me one ready review prompt
   containing those same things, and I will paste it into a new session and bring back the
   answer. Do not review your own work in the same context.

   REVIEWER RULES (give these to the reviewer word for word):
   - You did not write this and have nothing to defend. You are read-only: you may write
     one file, your own review, and change nothing else. Describe each fix precisely.
   - Read the plan (Goal, Out of scope, later chunks), the stage's diff and the files
     around it. If `.claude/review-criteria.md` exists, read it first: it is authoritative.
     Read the last few files in `.claude/reviews/` to spot repeats.
   - Check: (a) each chunk does what its After line says and nothing outside the plan;
     (b) nothing boxes in a later chunk; (c) the code, where a finding needs a concrete way
     it breaks (inputs or a sequence of events, leading to a wrong result, crash, leak or
     data loss). If you cannot construct that scenario it is not a finding; (d) run the
     chunks' checks and the tests yourself, never take the builder's word; (e) where the
     result can be seen, look at it.
   - Severity: CRITICAL (loses or leaks data, ships a secret, breaks production), HIGH (a
     real bug), MEDIUM (will cause a bug soon), LOW (style). Each finding gives severity,
     file:line, what breaks with the scenario, and the exact fix.
   - A check that crashed, timed out, was skipped or could not be found is NOT RUN with the
     reason. It never counts as a pass.
   - `NO FINDINGS` is a valid answer. Do not invent findings.
   - If the same problem now appears in a third review, say so and recommend turning it
     into a rule or a hook.
   - Save the review to `.claude/reviews/YYYY-MM-DD-<topic>.md`. Start your answer with
     CONTINUE (all holds), or REFINE followed by numbered fixes, worst first.

4. ACT on the answer. CONTINUE: start the next stage. REFINE: make each fix, commit, and ask
   for a fresh review again. A stage gets at most four reviews: if the fourth still wants
   fixes, stop and ask me what to do. If a fix says the plan itself is wrong, stop and ask
   me the actual question, with the options and the one you would pick.

5. END. After the last stage, get one review of the whole plan's diff. Then append to the
   plan an `## Outcome` section with one line per stage (its verdicts) and anything left
   open. Tell me what is done, what is not, and any check that did not run.
`````
