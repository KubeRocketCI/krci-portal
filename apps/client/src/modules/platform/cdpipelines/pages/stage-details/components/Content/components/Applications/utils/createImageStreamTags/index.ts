import { SelectOption } from "@/core/types/forms";
import { CodebaseImageStream, getLastTagName } from "@my-project/shared";

export const createImageStreamTags = (
  applicationImageStream: CodebaseImageStream | undefined,
  applicationVerifiedImageStream: CodebaseImageStream | undefined
) => {
  const tags = applicationImageStream?.spec?.tags ?? [];

  let base: SelectOption<string>[] = tags.map(({ name }) => ({ label: name, value: name })).reverse();

  if (tags.length) {
    const latestTagValue = getLastTagName(applicationImageStream);
    base = [{ label: `[LATEST] - ${latestTagValue}`, value: `latest::${latestTagValue}` }, ...base];
  }

  if (applicationVerifiedImageStream?.spec?.tags?.length) {
    const latestTagValue = getLastTagName(applicationVerifiedImageStream);
    base = [{ label: `[STABLE] - ${latestTagValue}`, value: `stable::${latestTagValue}` }, ...base];
  }

  return base;
};
