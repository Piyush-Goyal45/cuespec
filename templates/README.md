# Templates

What CueSpec puts into a project. Setup (`skills/start`) copies and fills these in for you. By hand:

| Copy | To | Then |
| --- | --- | --- |
| `e2e/` (the whole folder, hidden files too) | `<your repo>/e2e/` | copy `e2e/.env.example` to `e2e/.env` and fill in your app's address and test logins. `e2e/.gitignore` keeps that file and the run results out of Git |
| `cuespec.config.mjs` | the root of your repo | set the folders that hold your app's code, and describe your product in `tracking.background` |
| `project-AGENTS.md` | `<your repo>/AGENTS.md` | fill it in, or add it to the one you have |
| `personal-AGENTS.md` | your agent's personal instructions | optional: a working style, not part of a project |

Then, inside `e2e/`: `npm install` and `npx --no-install playwright install chromium`. Keep your clone of CueSpec next to
your project (as `../cuespec`), or set `CUESPEC_DIR` in `e2e/.env` to where it is.

Does your agent look for another file name than `AGENTS.md`? Put a file with that name next to each one, with the line
`Read and follow @AGENTS.md`.

Replace every `<…>` that stands for a fact about your project (the tables in `e2e/AGENTS.md` §1 and §12, the
folders in its §2, "Stack under test" in `e2e/docs/TEST_CODE.md` §13, and `cuespec.config.mjs`). Names like `<workflow>` or `<section>` inside a rule are part of the rule: leave them.
Keep `e2e/cuespec.cjs` as it is.
