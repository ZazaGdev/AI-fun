# Review instructions

This repo is public. Failure here means something private ships in it: a real local path (a
user folder, a drive path to a private project), a user name, an email address, an API key or
token, a private link, or real session log data in a fixture, README, prompt or screenshot. A
finding that can lead there is always CRITICAL, and so is a tool that sends a user's data off
their machine or deletes something they did not choose.

- A claim about behaviour needs a file and a line as evidence.
- If a bug is one case of a pattern, say so and list the other cases, so every one gets fixed.
- A 3D game needs a check that measures the longest single picture the first time each big thing is seen
  (hit, blast, catch, new object). No such check is a HIGH finding. Copy `first-hit` in `meteor/scripts/check.mjs`; the usual cure is to draw the thing once, unseen, while loading.
- Each tool comes two ways, a skill and a paste-in `prompt.md`. When a skill's scripts change,
  check the prompt carries the same code and steps (disk-cleanup's `tests/test_docs.py` checks
  parts of this for disk-cleanup; the others have no check).
- When disk-cleanup's moving code changes, re-check that nothing moves without `--yes`, that
  items only go to the Recycle Bin, and that a report cannot widen what a rule picks (the
  disk-cleanup lead checks in `docs/plans/` found each of these once).
- Tools use Python's standard library only. A new third-party import is HIGH.
- Skip `__pycache__/`, the screenshots, and the `docs/plans/` check files.
- Style and naming are LOW. Report five of those at most: a reported nit gets fixed, and the fix
  means another commit and another review.

## Looks wrong, is deliberate

- `C:\Users\you`, `C:/Users/me`, `JOHNSM~1` in docs and tests: placeholder paths, not real ones.
- Whole scripts pasted inside a `prompt.md`: the paste-in way must work with nothing installed.
- disk-cleanup scans with at most 4 worker threads: kept light on purpose so the machine stays
  usable while it runs.

## Tests

Run `python -m unittest discover -s disk-cleanup/tests` (about a minute; one real Recycle Bin
test is skipped unless `DISK_CLEANUP_REAL_RECYCLE=1`). api-bill, setup-map and review-cycle have
no unit tests: the verify skill in `.claude/skills/verify/` runs each on test data.
