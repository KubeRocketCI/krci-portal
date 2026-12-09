/** `noun` takes a plain `s` in the plural. */
export const pluralNoun = (count: number, noun: string) => `${noun}${count === 1 ? "" : "s"}`;

/** "1 scan", "3 scans": the count and its noun, which takes a plain `s` in the plural. */
export const plural = (count: number, noun: string) => `${count} ${pluralNoun(count, noun)}`;
