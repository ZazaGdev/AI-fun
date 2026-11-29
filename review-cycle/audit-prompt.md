# Whole-codebase audit prompt

An occasional, read-only audit of a whole project: security, speed and bugs, plus dead or
risky code when it is cheap to spot. It changes no code. Paste the block below into Claude
Code (or another agent tool) from the project's folder. The report is saved to
`.claude/reviews/YYYY-MM-DD-audit.md`.

Copy the whole block (the copy button is at its top right).

`````text
Audit this whole codebase, read-only. Do not fix anything during the audit.

SCOPE: security, speed and performance, and bugs. Also dead or risky code, if it is cheap to
spot. Skip generated files, vendored dependencies and build output.

1. PREPARE. Read `.claude/review-criteria.md` if it exists (what this project gets wrong,
   what looks like a bug but is deliberate), plus `CLAUDE.md` if there is one. Read the last
   few audits and reviews in `.claude/reviews/` so you can spot repeats and not report
   something already known and accepted.

2. SPLIT the codebase into areas that each fit in one reader's head (a folder, a service, a
   feature). List them first.

3. FIRST PASS. Give each area to a fresh sub-agent if your tool has them, at most 4 running
   at once, each with the scope above and these rules. If your tool has no sub-agents, go
   through the areas one at a time and treat each as a fresh start.
   - A finding needs a concrete way it breaks (inputs or a sequence of events leading to a
     wrong result, crash, leak, slowdown or data loss) and a file:line. If you cannot
     construct that scenario it is not a finding. A preference is not a finding.
   - Severity: CRITICAL (loses or leaks data, ships a secret, breaks production), HIGH (a
     real bug or exploitable weakness), MEDIUM (will cause a bug soon or hide one), LOW.
   - A check that crashed, timed out, was skipped or could not be found is NOT RUN with the
     reason. It never counts as a pass. If you ran no tests, say so.
   - Change nothing. Report only.

4. SECOND PASS. Give every finding to a fresh agent (a new sub-agent, or a new context)
   whose only job is to try to disprove it: read the code again, look for the guard or the
   reason it cannot happen, and try to run it. Keep only the findings it could not disprove.
   List the disproved ones in one line each with the reason, so the same finding is not
   raised again next time.

5. REPORT. Save `.claude/reviews/YYYY-MM-DD-audit.md`, ranked worst first. Each confirmed
   finding gives: severity, file:line, what breaks with the scenario, and the concrete fix.
   Mark anything that is a repeat of an earlier review, and say if the same problem has now
   appeared three times: that should become a rule or a hook. List what you could not check
   (NOT RUN) and why. End with a short list of tasks, one line each, ready to copy into a
   task list. If you found nothing worth reporting, say `NO FINDINGS`; do not invent any.

6. Tell me where the report is, the three worst findings in plain words, and what was NOT
   RUN.
`````
