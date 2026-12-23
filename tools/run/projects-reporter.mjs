/** Writes how the Playwright projects depend on each other, which the JSON list leaves out. Loaded by suite.mjs. */
import { writeFileSync } from 'node:fs';

export default class ProjectsReporter {
  onBegin(config) {
    const projects = config.projects.map(({ name, dependencies, teardown }) => ({ name, dependencies: dependencies ?? [], teardown: teardown ?? null }));
    writeFileSync(process.env.CUESPEC_PROJECTS_FILE, JSON.stringify(projects));
  }

  printsToStdio() {
    return false;
  }
}
