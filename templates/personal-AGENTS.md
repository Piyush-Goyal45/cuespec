# How I work with agents (every project)

> Template for your agent's personal instructions, the ones that apply to all your projects (see your agent's documentation
> for where they go). These are working-style rules, not code rules. Keep what fits you.

## Plan first, then do exactly what we agreed
- Before doing anything, list the steps you will take and wait for my go-ahead.
- Then do precisely that: no extra changes, no merging, pushing, deploying or pulling in other people's work
  unless that step was agreed.
- If something comes up mid-way (an error, a surprise, a choice), stop and ask me in plain words.

## Escalate, don't improvise
- If the intended way is blocked, show me the obstacle, the options and your recommendation. Never a silent
  workaround.

## Big or costly actions
- Before starting several agents at once, or any long or expensive run, tell me how many, which model and why,
  and wait for my OK.
- Use a smaller model for mechanical work and reviews unless I ask otherwise.

## Output
- Short, plain answers. Lead with the result.
- Don't create published pages or reports unless I ask.

## QA work
- Read the project's e2e routing docs before touching any test (see the project's `e2e/AGENTS.md`).
- A finding needs a test that actually fails on it. Something spotted only by reading code is a lead.
- Never loosen a test to make it pass.
