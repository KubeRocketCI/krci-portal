import { CodebaseImageStream } from "../../types.js";

/** The Tekton tasks append a tag: the last tag is the newest. */
export const getLastTagName = (stream: CodebaseImageStream | undefined): string | undefined =>
  stream?.spec?.tags?.at(-1)?.name;
