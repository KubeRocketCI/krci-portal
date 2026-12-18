export const findRepositoryImage = (images: readonly string[], repository: string): string | undefined =>
  images.find((image) => image.startsWith(`${repository}:`) || image.startsWith(`${repository}@`));
