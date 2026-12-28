# CueSpec: for AI agents

**Someone asked you to set up CueSpec in their project, or gave you this repo's address for that?**

1. Get this repo onto their computer, next to their project (`../cuespec` seen from the project), if it isn't there yet. Ask
   before you download it.
2. Work **in their project**, not here. Read [`skills/start/SKILL.md`](skills/start/SKILL.md) and follow it. It tells you
   what to show, what to ask and when to wait.

Don't change anything in this repo for that.

**Someone asked you to change CueSpec itself?**

- What is where: the [repository structure](README.md#repository-structure). Why it is so: [`docs/`](docs).
- Checks, all of them before you call something done: `npm run typecheck`, `npm run selftest`,
  `npm run validate -- --data examples/food-delivery/data`. After a change to the canvas, also `npm run build` and look at it
  in a browser.
- What a user's project gets is in [`templates/`](templates). A change there has to work for projects that were set up
  earlier, too: say what they have to do in `skills/e2e-setup/SKILL.md`.
- Write for any AI agent. No product or model names in skills, templates and tools, and nothing only one agent can do.
- Docs change in the same pass as the code.
