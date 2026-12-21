import datetime as dt
import json
import os
import sys

if len(sys.argv) != 2:
    sys.exit("Usage: python make_test_data.py <empty scratch folder>, such as \"$S\" from the verify skill")
S = sys.argv[1]


def write(rel, text):
    path = os.path.join(S, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


t = dt.datetime.now(dt.timezone.utc)
write("home/.claude/projects/C--demo-app/s1.jsonl", "".join(
    json.dumps({"timestamp": (t - dt.timedelta(hours=i)).isoformat(), "requestId": f"r{i}",
                "message": {"id": f"m{i}", "model": "claude-sonnet-5-5",
                            "usage": {"input_tokens": 1000, "output_tokens": 500,
                                      "cache_read_input_tokens": 20000}}}) + "\n"
    for i in range(3)))
write("home/.claude/skills/demo-skill/SKILL.md", "---\nname: demo-skill\ndescription: test skill\n---\nbody\n")
os.makedirs(os.path.join(S, "empty-home"), exist_ok=True)
write("disk/proj/package.json", "{}\n")
write("disk/proj/__pycache__/a.pyc", "x")
write("disk/proj/node_modules/x/i.js", "x")
print(f"Test data in {S}")
