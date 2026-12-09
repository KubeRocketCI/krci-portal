// SYNTHETIC data: derived from the recording of the testbed (CDPipeline demo), not recorded from it. Only for a state
// the testbed does not hold.
import { pipelineEnvironmentsSchema } from "@my-project/shared";
import { RECORDED, environmentsOf, type Answer } from "./seed";

/** qa with every active finding triaged: the namespace has a scan and nothing active in it. */
export const syntheticClean: Answer = {
  input: RECORDED.input,
  environments: pipelineEnvironmentsSchema.parse({
    state: "data",
    environments: environmentsOf(RECORDED).map(({ stage, runtime }) =>
      stage === "qa" && runtime.state === "data"
        ? { stage, runtime: { state: "clean", url: runtime.url, lastUpload: runtime.lastUpload, secretsScanned: true } }
        : { stage, runtime }
    ),
  }),
};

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
