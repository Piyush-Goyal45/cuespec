# Progress — <task name>

Read this first when resuming. Update it after every meaningful step.

## Done
- <what ran> — <result> — <where the evidence is>

## Next, in order
1. <step>

## Waiting on the human
- <decision needed, with the options and a recommendation>

## Restart the environment
```bash
# exact commands: services, server, web app, phone checks (no passwords: those live in e2e/.env)
node e2e/cuespec.cjs canvas        # the flows, http://localhost:7790
node e2e/cuespec.cjs run           # the tests: shows the plan first
```
