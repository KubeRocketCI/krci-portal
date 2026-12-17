import { z, ZodError } from "../../../../../../zod.js";
import { JiraServerDraft, jiraServerDraftSchema, k8sJiraServerConfig } from "../../../../groups/KRCI/index.js";

const createJiraServerDraftSchema = z.object({
  url: z.string(),
});

export const createJiraServerDraft = (input: z.infer<typeof createJiraServerDraftSchema>): JiraServerDraft => {
  const parsedInput = createJiraServerDraftSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new ZodError(parsedInput.error.issues);
  }

  const draft: JiraServerDraft = {
    apiVersion: `${k8sJiraServerConfig.group}/${k8sJiraServerConfig.version}`,
    kind: k8sJiraServerConfig.kind,
    metadata: {
      name: "epam-jira",
    },
    spec: {
      apiUrl: input.url,
      rootUrl: input.url,
      credentialName: "ci-jira",
    },
  };

  const parsedDraft = jiraServerDraftSchema.safeParse(draft);

  if (!parsedDraft.success) {
    throw new ZodError(parsedDraft.error.issues);
  }

  return parsedDraft.data;
};
