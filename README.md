# AI-fun

Small, free tools for people who use [Claude Code](https://docs.claude.com/en/docs/claude-code)
every day. Each one looks at something already on your own machine, such as your
session logs or your setup, and shows it back to you in a form you can read at a
glance. Every project comes two ways: a Claude Code skill you install once, and a
single prompt you paste into Claude Code without installing anything. They run
locally, use only Python's standard library, and keep your data on your machine.
Each project has its own folder and its own README. The one exception is exploded-pc:
a live 3D scene with a prompt only, and it needs Node.js.

## Projects

| Project | What it is |
| --- | --- |
| [api-bill](api-bill/) | What your Claude Code sessions would cost on the API at list prices, as a cost card with the split by model, project and day. A skill and a paste-in prompt. |
| [setup-map](setup-map/) | Your whole Claude Code setup as an interactive 3D map: skills, plugins, agents, MCP servers, hooks, rules and memory, plus which projects have a setup of their own. A skill and a paste-in prompt. |
| [disk-cleanup](disk-cleanup/) | What could be cleaned up on a Windows drive or folder, grouped by kind with sizes and how safe each group is. It removes nothing unless you ask, and then only to the Recycle Bin. A skill and a paste-in prompt. |
| [review-cycle](review-cycle/) | A code review cycle you can copy: four read-only review agents, a staged build skill, a paste-in prompt, a whole-codebase audit prompt and a review-criteria template. |
| [exploded-pc](exploded-pc/) | A real PC as a live 3D scene that comes apart in the air and goes back together ([see it live](https://zazagdev.github.io/AI-fun/exploded-pc/)), and a paste-in prompt that builds the same scene of your own PC from photos or part names. |

## Adding a project

1. Make one top-level folder named after the project, in lower case with hyphens.
2. Put everything for it inside that folder, using these names where they apply:
   - `README.md`: what it does, how to install and use it, and what it reads, writes
     or sends over the network. Required.
   - `skill/`: a Claude Code skill, installed by copying it to
     `~/.claude/skills/<project>`.
   - `prompt.md`: a prompt to paste into Claude Code or another assistant.
   - anything else the project needs, such as `scripts/`.
3. Add one row to the table above.
4. Keep personal data out: no API keys, no local paths, no private links.

## Licence

MIT, see [LICENSE](LICENSE). It covers every project in this repo.
