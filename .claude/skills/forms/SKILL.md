---
name: forms
description: "Data-entry forms and wizards: fields, validation, save, reset and submit errors. Load to build or change a form, a dialog with inputs or a multi-step wizard. Filters above a list: data-tables."
---

# Forms

Exemplars:

- Form: `apps/client/src/modules/platform/configuration/modules/jira/components/CreateJiraForm/`
- Reset after Save: `apps/client/src/modules/platform/configuration/modules/gitservers/components/EditGitServerForm/providers/form/provider.tsx`
- Wizard: `apps/client/src/modules/platform/cdpipelines/pages/create/components/CreateCDPipelineWizard/`

## Validation

- Set the schema as the form-level change validator. Cross-field rules live in it: a field validator does not run again when another field changes.
- Submit receives the raw values, not the schema output. Trim and convert in the submit handler: a `.transform()` in the form schema has no effect.
- A check against loaded data (unique name) is a field validator. Re-run it in an effect when the data arrives, for a touched field only: the call marks the field touched.

## Save and errors

- Keep Save enabled on an invalid form: submit marks the fields touched and shows their errors. Many forms disable Save on `canSubmit`, which hides the reason. Do not copy that.
- A trigger of a K8s CRUD hook returns before the request ends. Disable Save on `isPending` of the hook call that fires the trigger. A second call of the hook, in the button component, never reports pending.
- A form that stays open after Save resets to the saved value, after a success only. The submit handler rethrows its error, or the reset also runs after a failure.
- Show a submit error in an alert above the fields, with the text of `getK8sErrorMessage`: the raw message of a failed K8s request holds JSON.

## State and listeners

- In render, read form state with `useStore`: `form.state` does not re-render.
- A listener that sets another field passes both `dontUpdateMeta` and `dontValidate`. With only one of them, the other field counts as touched and shows an error before any input.

## Wizard

- One form serves all steps. The store with the step position outlives the page: reset it on mount.
- A new field also goes into `CREATE_FORM_PARTS`. Continue does not check a field that is missing there, and its error then blocks Create with no message.
- A new step goes into the step list of the store, `CREATE_FORM_PARTS`, the guide steps with their help text, and the step switch. The id of the success step is a literal in several places: renumber each one.

Done: Continue on a step with an empty required field shows the error, and Back keeps the values.
