import { LOG_TEXT_MAX_BYTES, MAX_LOG_LINE_LENGTH } from "../../schemas/pipelineRunLogs.js";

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

/** The part of an escape sequence that a chunk ended in. */
type EscapeState = "escape" | "csiParameter" | "csiIntermediate" | "osc" | "oscEscape";

export interface LogExcerptOptions {
  step?: string;
  lines: number;
  lineWidth?: number;
  contains?: string;
  maxBytes?: number;
}

export interface LogExcerptResult {
  text: string;
  /** Lines of the selection: the Step lines, else the Task lines. */
  totalLines: number;
  /** Lines of the selection that hold `contains`; `totalLines` with no `contains`. */
  matchedLines: number;
  returnedLines: number;
  /** Fewer lines than `matchedLines`, or a kept line that lost characters. */
  truncated: boolean;
  /** At least one line has the prefix of `step`. */
  stepFiltered: boolean;
}

/**
 * The tail of a TaskRun log as Tekton Results stores it: each line has the prefix `[step]`.
 * Fed in pieces with `push`; memory holds the kept lines, at most `maxBytes` of UTF-8, twice.
 *
 * - Step selection by line prefix; the prefix and one space after it are removed.
 *   No line with the prefix of `step`: the Task log, each line with its prefix.
 * - A carriage return starts the line again: a progress line keeps its last state.
 *   Carriage returns before a line feed end the line.
 * - Escape sequences and control characters other than tab are removed.
 * - `contains` selects the lines; then the last `lines` lines, then the newest lines within `maxBytes`.
 * - `lineWidth`: a longer line keeps its first `lineWidth` characters and ends with `…`.
 *   With no `lineWidth`, a line keeps its first `MAX_LOG_LINE_LENGTH` code units.
 */
export class LogExcerpt {
  private readonly prefix: string | undefined;
  private readonly cleanLimit: number;
  private readonly needle: string | undefined;
  private readonly stepLines: LineSelection;
  /** Dropped at the first line with the prefix of `step`. */
  private taskLines: LineSelection | undefined;
  private head = "";
  private headOpen: boolean;
  private skipSpace = false;
  private escape: EscapeState | undefined;
  private clean = "";
  private overflow = false;
  /** The last `needle.length - 1` cleaned characters of the line, lower case: a match can span two pieces. */
  private matchTail = "";
  private lineMatches = false;
  private pendingCarriageReturn = false;

  constructor(private readonly options: LogExcerptOptions) {
    this.prefix = options.step === undefined ? undefined : `[${options.step}]`;
    this.headOpen = this.prefix !== undefined;
    // Two UTF-16 code units at most for each character, and one more to show the cut.
    this.cleanLimit = options.lineWidth === undefined ? MAX_LOG_LINE_LENGTH : options.lineWidth * 2 + 1;
    this.needle = options.contains?.toLowerCase();
    const maxBytes = options.maxBytes ?? LOG_TEXT_MAX_BYTES;
    this.stepLines = new LineSelection(options.lines, maxBytes);
    this.taskLines = new LineSelection(options.lines, maxBytes);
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

  end(): LogExcerptResult {
    if (this.pendingCarriageReturn || this.head !== "" || this.clean !== "") this.endLine();
    const stepFiltered = this.stepLines.total > 0;
    const selection = stepFiltered || !this.taskLines ? this.stepLines : this.taskLines;
    return { ...selection.result(), stepFiltered };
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
    this.match(clean);
    const room = this.overflow ? 0 : Math.max(this.cleanLimit - this.clean.length, 0);
    this.clean += clean.slice(0, room);
    if (clean.length > room && !this.overflow) {
      this.overflow = true;
      if (isHighSurrogate(this.clean.charCodeAt(this.clean.length - 1))) this.clean = this.clean.slice(0, -1);
    }
  }

  /** `contains` sees the full cleaned line, also the part after the cut. */
  private match(clean: string): void {
    if (this.needle === undefined || this.lineMatches || clean === "") return;
    const searched = this.matchTail + clean.toLowerCase();
    this.lineMatches = searched.includes(this.needle);
    this.matchTail = searched.slice(Math.max(searched.length - (this.needle.length - 1), 0));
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
    this.overflow = false;
    this.matchTail = "";
    this.lineMatches = false;
  }

  private endLine(): void {
    if (this.headOpen) this.addClean(this.head, true);
    const isStepLine = this.prefix !== undefined && this.head === this.prefix;
    const { text, cut } = this.fit(this.clean);
    const matches = this.needle === undefined || this.lineMatches;

    if (isStepLine) {
      this.taskLines = undefined;
      this.stepLines.add(text, cut || this.overflow, matches);
    } else {
      this.taskLines?.add(text, cut || this.overflow, matches);
    }

    this.head = "";
    this.headOpen = this.prefix !== undefined;
    this.skipSpace = false;
    this.escape = undefined;
    this.clean = "";
    this.overflow = false;
    this.matchTail = "";
    this.lineMatches = false;
    this.pendingCarriageReturn = false;
  }

  private fit(line: string): { text: string; cut: boolean } {
    const { lineWidth } = this.options;
    if (lineWidth === undefined) return { text: line, cut: false };
    const codePoints = Array.from(line);
    return codePoints.length > lineWidth
      ? { text: `${codePoints.slice(0, lineWidth).join("")}…`, cut: true }
      : { text: line, cut: false };
  }
}

interface KeptLine {
  text: string;
  bytes: number;
  cut: boolean;
}

/** The newest matching lines within a line limit and a UTF-8 byte limit. */
class LineSelection {
  total = 0;
  private matched = 0;
  private kept: (KeptLine | undefined)[] = [];
  private first = 0;
  /** UTF-8 bytes of the kept lines, line feeds not included. */
  private bytes = 0;
  private cutLines = 0;

  constructor(
    private readonly limit: number,
    private readonly maxBytes: number
  ) {}

  add(text: string, cut: boolean, matches: boolean): void {
    this.total += 1;
    if (!matches) return;
    this.matched += 1;
    const line: KeptLine = { text, bytes: Buffer.byteLength(text, "utf8"), cut };
    this.kept.push(line);
    this.bytes += line.bytes;
    if (cut) this.cutLines += 1;
    while (this.size > this.limit || (this.size > 0 && this.bytes + this.size - 1 > this.maxBytes)) {
      this.dropOldest();
    }
  }

  result(): Omit<LogExcerptResult, "stepFiltered"> {
    const lines = this.kept.slice(this.first) as KeptLine[];
    return {
      text: lines.map(({ text }) => text).join("\n"),
      totalLines: this.total,
      matchedLines: this.matched,
      returnedLines: lines.length,
      truncated: lines.length < this.matched || this.cutLines > 0,
    };
  }

  private get size(): number {
    return this.kept.length - this.first;
  }

  private dropOldest(): void {
    const line = this.kept[this.first]!;
    this.kept[this.first] = undefined;
    this.first += 1;
    this.bytes -= line.bytes;
    if (line.cut) this.cutLines -= 1;
    if (this.first * 2 > this.kept.length) {
      this.kept = this.kept.slice(this.first);
      this.first = 0;
    }
  }
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function escapeStateOf([, csiParameters, csiIntermediates, oscEscape]: RegExpExecArray): EscapeState {
  if (csiParameters !== undefined) return csiIntermediates === "" ? "csiParameter" : "csiIntermediate";
  if (oscEscape !== undefined) return oscEscape === "" ? "osc" : "oscEscape";
  return "escape";
}
