/* eslint-disable no-control-regex -- these patterns remove the control characters of log text */
/**
 * CSI and OSC escape sequences, then the C0 and C1 controls other than tab.
 * A sequence with no final byte or terminator ends before the next escape character or at the line end:
 * a log in one chunk and the same log in many chunks give the same text.
 */
const ESCAPE_SEQUENCE = /\u001b\[[0-?]*[ -/]*[@-~]?|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-_]/g;
const CONTROL_CHARACTER = /[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/g;
const INCOMPLETE_ESCAPE_AT_END = /\u001b(?:\[([0-?]*)([ -/]*)|\][^\u0007\u001b]*(\u001b?))?$/;
const OSC_END = /[\u0007\u001b]/g;
/* eslint-enable no-control-regex */
const LINE_BREAK = /[\r\n]/g;

/** Kept characters of one line with no `lineWidth`. */
const MAX_LINE_LENGTH = 64 * 1024;

/** The part of an escape sequence that a chunk ended in. */
type EscapeState = "escape" | "csiParameter" | "csiIntermediate" | "osc" | "oscEscape";

export interface LogExcerptOptions {
  step?: string;
  lines: number;
  lineWidth?: number;
}

/**
 * The tail of a TaskRun log as Tekton Results stores it: each line has the prefix `[step]`.
 * Fed in pieces with `push`; memory holds at most `lines` lines of `lineWidth` characters, twice.
 *
 * - Step selection by line prefix; the prefix and one space after it are removed.
 *   No line with the prefix of `step`: the Task log, each line with its prefix.
 * - A carriage return starts the line again: a progress line keeps its last state.
 *   Carriage returns before a line feed end the line.
 * - Escape sequences and control characters are removed.
 * - `lineWidth`: a longer line keeps its first `lineWidth` characters and ends with `…`.
 */
export class LogExcerpt {
  private readonly prefix: string | undefined;
  private readonly cleanLimit: number;
  private readonly stepLines: string[] = [];
  private readonly taskLines: string[] = [];
  private head = "";
  private headOpen: boolean;
  private skipSpace = false;
  private escape: EscapeState | undefined;
  private clean = "";
  private pendingCarriageReturn = false;

  constructor(private readonly options: LogExcerptOptions) {
    this.prefix = options.step === undefined ? undefined : `[${options.step}]`;
    this.headOpen = this.prefix !== undefined;
    // Two UTF-16 code units at most for each character, and one more to show the cut.
    this.cleanLimit = options.lineWidth === undefined ? MAX_LINE_LENGTH : options.lineWidth * 2 + 1;
  }

  push(chunk: string): void {
    let at = 0;
    LINE_BREAK.lastIndex = 0;
    for (let match = LINE_BREAK.exec(chunk); match; match = LINE_BREAK.exec(chunk)) {
      this.text(chunk.slice(at, match.index));
      at = match.index + 1;
      if (match[0] === "\r") {
        this.pendingCarriageReturn = true;
      } else {
        this.endLine();
      }
    }
    this.text(chunk.slice(at));
  }

  end(): string {
    if (this.pendingCarriageReturn || this.head !== "" || this.clean !== "") this.endLine();
    return (this.stepLines.length > 0 ? this.stepLines : this.taskLines).join("\n");
  }

  private text(raw: string): void {
    if (raw === "") return;
    if (this.pendingCarriageReturn) {
      this.pendingCarriageReturn = false;
      this.restartLine();
    }
    let text = raw;
    if (this.headOpen) {
      const prefix = this.prefix!;
      const taken = prefix.length - this.head.length;
      this.head += text.slice(0, taken);
      text = text.slice(taken);
      if (this.head.length < prefix.length) return;
      this.headOpen = false;
      if (this.head === prefix) {
        this.skipSpace = true;
      } else {
        text = this.head + text;
      }
    }
    if (this.skipSpace && text !== "") {
      this.skipSpace = false;
      if (text.startsWith(" ")) text = text.slice(1);
    }
    if (this.clean.length >= this.cleanLimit) return;
    this.addClean(text, false);
  }

  private addClean(raw: string, lineEnd: boolean): void {
    let text = this.skipEscape(raw);
    if (!lineEnd) {
      const incomplete = INCOMPLETE_ESCAPE_AT_END.exec(text);
      if (incomplete) {
        this.escape = escapeStateOf(incomplete);
        text = text.slice(0, incomplete.index);
      }
    }
    const clean = text.replace(ESCAPE_SEQUENCE, "").replace(CONTROL_CHARACTER, "");
    this.clean += clean.slice(0, Math.max(this.cleanLimit - this.clean.length, 0));
  }

  private skipEscape(text: string): string {
    let at = 0;
    while (this.escape !== undefined && at < text.length) {
      const character = text[at];
      switch (this.escape) {
        case "escape":
          this.escape = character === "[" ? "csiParameter" : character === "]" ? "osc" : undefined;
          if (character >= "@" && character <= "_") at += 1;
          break;
        case "csiParameter":
          if (character >= "0" && character <= "?") at += 1;
          else this.escape = "csiIntermediate";
          break;
        case "csiIntermediate":
          if (character >= " " && character <= "/") {
            at += 1;
          } else {
            this.escape = undefined;
            if (character >= "@" && character <= "~") at += 1;
          }
          break;
        case "osc": {
          OSC_END.lastIndex = at;
          const end = OSC_END.exec(text);
          if (!end) {
            at = text.length;
          } else {
            at = end.index + 1;
            this.escape = end[0] === "\u0007" ? undefined : "oscEscape";
          }
          break;
        }
        case "oscEscape":
          if (character === "\\") {
            this.escape = undefined;
            at += 1;
          } else {
            this.escape = "escape";
          }
          break;
      }
    }
    return text.slice(at);
  }

  private restartLine(): void {
    this.headOpen = this.headOpen && this.head === "";
    this.skipSpace = false;
    this.escape = undefined;
    this.clean = "";
  }

  private endLine(): void {
    if (this.headOpen) this.addClean(this.head, true);
    const isStepLine = this.prefix !== undefined && this.head === this.prefix;
    const line = this.fit(this.clean);

    keepLast(this.taskLines, line, this.options.lines);
    if (isStepLine) keepLast(this.stepLines, line, this.options.lines);

    this.head = "";
    this.headOpen = this.prefix !== undefined;
    this.skipSpace = false;
    this.escape = undefined;
    this.clean = "";
    this.pendingCarriageReturn = false;
  }

  private fit(line: string): string {
    const { lineWidth } = this.options;
    if (lineWidth === undefined) return line;
    const codePoints = Array.from(line);
    return codePoints.length > lineWidth ? `${codePoints.slice(0, lineWidth).join("")}…` : line;
  }
}

function escapeStateOf([, csiParameters, csiIntermediates, oscEscape]: RegExpExecArray): EscapeState {
  if (csiParameters !== undefined) return csiIntermediates === "" ? "csiParameter" : "csiIntermediate";
  if (oscEscape !== undefined) return oscEscape === "" ? "osc" : "oscEscape";
  return "escape";
}

function keepLast(lines: string[], line: string, limit: number): void {
  lines.push(line);
  if (lines.length > limit) lines.shift();
}
