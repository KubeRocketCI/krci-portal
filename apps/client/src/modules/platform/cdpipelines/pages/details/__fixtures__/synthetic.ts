// SYNTHETIC data: derived from the recording of the testbed (CDPipeline demo), not recorded from it. Only for a state
// the testbed does not hold.
import { pipelineEnvironmentsSchema } from "@my-project/shared";
import { RECORDED, environmentsOf, type Answer } from "./seed";

/** dev with `secretsTruncated`: its exposed secrets come from a list cut at `TRIAGED_RUNTIME_SCAN_LIMIT`. */
export const syntheticSecretsCut: Answer = {
  input: RECORDED.input,
  environments: pipelineEnvironmentsSchema.parse({
    state: "data",
    environments: environmentsOf(RECORDED).map((environment) =>
      environment.stage === "dev" && environment.runtime.state === "data"
        ? { ...environment, runtime: { ...environment.runtime, secretsTruncated: true } }
        : environment
    ),
  }),
};
