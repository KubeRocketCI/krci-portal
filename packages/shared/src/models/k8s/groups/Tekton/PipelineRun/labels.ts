export const pipelineRunLabels = {
  parentPipelineRun: "app.edp.epam.com/parentPipelineRun",
  codebaseBranch: "app.edp.epam.com/codebasebranch",
  codebase: "app.edp.epam.com/codebase",
  pipelineType: "app.edp.epam.com/pipelinetype",
  pipeline: "tekton.dev/pipeline",
  cdPipeline: "app.edp.epam.com/cdpipeline",
  stage: "app.edp.epam.com/stage",
  cdStage: "app.edp.epam.com/cdstage",
  changeNumber: "app.edp.epam.com/git-change-number",
  rerunOf: "dashboard.tekton.dev/rerunOf",
  /** Set by `edp-codebase-operator` on the Deploy run of a CDStageDeploy; the value is its name. */
  cdStageDeploy: "app.edp.epam.com/cdstagedeploy",
} as const;
