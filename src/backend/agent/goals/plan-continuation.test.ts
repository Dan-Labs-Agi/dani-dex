import { describe, expect, it } from "vitest";
import { promisesWork } from "./plan-continuation";

/**
 * The shape that produced "Thinking 10 steps" and then a paragraph: the answer promises the work, lists the
 * steps, and the turn ends with no tool call. The detectors used to read only the last sentence and to give up
 * on any answer over 400 characters, so every one of these read as a finished turn.
 */
describe("promisesWork", () => {
  it("sees a promise in a plan that lists its steps after it", () => {
    expect(
      promisesWork(
        "I will load the working-with-teammate-agents skill, then set up the team. Here is the plan I am going to run:\n\n" +
          "1. Read the skill and the current agent roster so the team matches what already exists.\n" +
          "2. Create four core agents: research, build, review, and ship, each with its own working directory.\n" +
          "3. Give each one the same task list so they can work in parallel without stepping on each other.\n" +
          "4. Collect their results, merge the branches, run the checks, and push when everything is green.\n" +
          "5. Report back with what shipped and what is still open.",
      ),
    ).toBe(true);
  });

  it("sees a promise in a plan that ends with a question to the person", () => {
    expect(
      promisesWork(
        "I will set up the team now. Plan: read the skill, create four core agents, give each the brief, run them " +
          "in parallel, merge, check, push.\n\nEverything above is ready to go. Want me to start?",
      ),
    ).toBe(true);
  });

  it("does not read a bare list with no promise verb as work", () => {
    expect(
      promisesWork(
        "The team is set up as follows.\n\n1. Research agent: reads the brief and the roster, writes findings.\n" +
          "2. Build agent: takes the findings and writes the change in its own worktree.\n" +
          "3. Review agent: reads the diff, runs the checks, and reports.\n" +
          "4. Ship agent: merges the branches and pushes when the checks are green.",
      ),
    ).toBe(false);
  });

  it("does not read a promise out of an answer that only reports", () => {
    expect(promisesWork("The build is green and the change is on the branch.")).toBe(false);
  });

  it("still ignores an answer that says it will wait", () => {
    expect(promisesWork("I will wait for your reply.")).toBe(false);
  });
});
