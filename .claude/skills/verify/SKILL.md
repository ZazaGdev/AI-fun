---
name: verify
description: Use before committing a change to AI-fun, or when asked to verify, check or try a change: runs each changed tool (api-bill, setup-map, disk-cleanup, review-cycle) in a fresh clone against a fake home folder with test data, tries one thing that should fail, checks nothing private is in the tracked files, and shows the output.
---

# Verify a change by running AI-fun

Run the change the way someone would use it. Reading the code is not verifying it. Every step
runs in Git Bash with no window, and against a fake home folder in the scratchpad: never the
real `~/.claude`, never a real drive for disk-cleanup, and never `clean --yes` outside the
scratchpad.

## Set up (works from a fresh clone; no install, the tools use Python's standard library)

```
S="<scratchpad>/ai-fun-verify"          # the session scratchpad, forward slashes
rm -rf "$S" && mkdir -p "$S"
git clone -q . "$S/repo"                # committed work only; copy changed files in to test uncommitted work
python "$S/repo/.claude/skills/verify/make_test_data.py" "$S"
```

That makes `$S/home` (a fake home with one session log of 3 replies and one skill),
`$S/empty-home`, and `$S/disk` (a small project folder to scan).

Run every tool with the fake home: `USERPROFILE="$S/home" HOME="$S/home" python ...`.

## For every change

Run the steps for each tool the change touches, plus step 5 always.

1. **api-bill**: `USERPROFILE="$S/home" HOME="$S/home" python "$S/repo/api-bill/skill/scripts/apibill.py" 24h`
   prints a cost above $0.00 for 3 replies, no "Unpriced" line, and a card path under `$S/home/api-bill/` (it fetches the
   public pricing page; offline it says STALE). Should fail: the same with `$S/empty-home` exits
   with "No Claude Code usage found".
2. **setup-map**: `USERPROFILE="$S/home" HOME="$S/home" python "$S/repo/setup-map/skill/scripts/setup_map.py" --out "$S/map.html"`
   prints the page path and counts including `1 skills`. Should fail: add a first argument
   `"$S/nope"` and it exits with "Not a folder". For a look change, screenshot `$S/map.html`
   with headless Playwright at 1280 and 390 px wide into the scratchpad.
3. **disk-cleanup**: `python -m unittest discover -s "$S/repo/disk-cleanup/tests"` ends in `OK`
   (one real Recycle Bin test skipped). Then
   `python "$S/repo/disk-cleanup/skill/scripts/disk_cleanup.py" scan "$S/disk" --out "$S/reports"`
   first prints "Scanning" with the `$S/disk` folder and ends "Nothing was removed". It finds
   nothing there: the scratchpad is under AppData, which disk-cleanup never touches, so what
   it finds is checked by the tests, which build a made-up PC. Should fail: `scan "$S/nope"`
   exits 2 with "Not a folder", and `clean "$S/reports/<scan-*.json>" --groups 1` exits 2
   with "Unknown group" and moves nothing.
4. **review-cycle**: no code. Every file in `$S/repo/review-cycle/agents/` and
   `$S/repo/review-cycle/skill/SKILL.md` opens with `---`, has `name:` and `description:`,
   and closes the frontmatter: `head -8` each and look.
5. **Nothing private** (always): from the repo, these print nothing.
   ```
   git grep -n -I -E "Users[\\\\/]+$USERNAME([\\\\/\"' ]|$)" -- . ':!*.png'
   git grep -n -I -i -F -e "$(git config user.email)" -e "$(basename "$(dirname "$PWD")")" -- . ':!*.png'
   ```
   They look for the real user folder (case-sensitive, so a short user name does not match
   placeholders such as `c:\Users\x`), the git email and the folder this repo lives in. Also
   read any new screenshot or fixture for real names, paths or session content.
6. Show the evidence: each command's last lines, and any screenshot path in full.

## Stop

Nothing keeps running. Remove the test data: `rm -rf "$S"`.

## Known slow or flaky parts

- api-bill needs the network for live prices; offline it reuses saved prices and says STALE,
  which still counts as a pass for a change that is not about prices.
- The disk-cleanup suite takes about a minute.
