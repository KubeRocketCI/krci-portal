import { Fragment } from "react";

/**
 * A path or a reference with a break opportunity after each "/": `break-words` gives the browser none there, so a narrow
 * cell breaks at a hyphen or inside a word. `<wbr>` adds no character, so a copied path stays as it is.
 */
export function PathText({ text }: { text: string }) {
  return text.split(/(?<=\/)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
