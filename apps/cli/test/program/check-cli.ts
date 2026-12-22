import { checks, runCheck } from "./checks.js";

// Runs every check on the program given as the argument. packaging/ compiles this for containers.
const program = process.argv[2];
if (!program) throw new Error("Name the quill program to check.");
let failures = 0;
for (const check of checks) {
  try {
    await runCheck(check, program);
    console.log(`  ok   ${check.name}`);
  } catch (error) {
    failures++;
    console.log(`  FAIL ${check.name}\n${(error as Error).stack}`);
  }
}
process.exit(failures ? 1 : 0);
