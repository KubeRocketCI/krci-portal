/**
 * Gives a control the pointer events back and lifts it above a link stretched over its card or row: the rest of the
 * card ignores pointer events, so a click elsewhere reaches that link. A disabled button keeps them too, so a click on
 * it does not reach the link.
 */
export const ABOVE_STRETCHED_LINK = "pointer-events-auto relative z-10 disabled:pointer-events-auto";
