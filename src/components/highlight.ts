import { createHighlighter, type ThemeRegistration } from "shiki";

/** Code is colored by meaning. Go's own words are bold, built-in names are quiet, channels are brass, and the player colors the running line. */
export type TokenKind = "plain" | "word" | "quiet" | "channel" | "comment";
export type CodeToken = [text: string, kind: TokenKind];
export type CodeLines = CodeToken[][];

const KINDS: Record<string, TokenKind> = { "#000001": "quiet", "#000002": "channel", "#000003": "comment", "#000004": "word" };
const theme: ThemeRegistration = {
  name: "meaning",
  type: "dark",
  colors: { "editor.foreground": "#000000", "editor.background": "#ffffff" },
  settings: [
    { settings: { foreground: "#000000" } },
    { scope: ["keyword"], settings: { foreground: "#000004" } },
    { scope: ["storage", "support.function.builtin", "entity.name.function.support.builtin"], settings: { foreground: "#000001" } },
    { scope: ["keyword.operator"], settings: { foreground: "#000000" } },
    { scope: ["keyword.channel", "keyword.operator.channel"], settings: { foreground: "#000002" } },
    { scope: ["comment"], settings: { foreground: "#000003" } },
  ],
};

let highlighter: ReturnType<typeof createHighlighter> | undefined;

/** Runs at build time only. Shiki is never sent to the browser. */
export async function highlight(code: string, channels: string[]): Promise<CodeLines> {
  highlighter ??= createHighlighter({ langs: ["go"], themes: [theme] });
  const { tokens } = (await highlighter).codeToTokens(code, { lang: "go", theme: "meaning" });
  // `ctx.Done()` is a channel too. Timers have no name in the code.
  const words = channels.filter((c) => !c.includes("@")).map((c) => `|\\b${c.replace("()", "").replaceAll(".", "\\.")}\\b`);
  const isChannel = new RegExp(`(<-|\\bchan\\b${words.join("")})`);
  return tokens.map((line) => {
    const out: CodeLines[number] = [];
    for (const t of line) {
      const kind = KINDS[t.color?.toLowerCase() ?? ""] ?? "plain";
      const inString = /^["`]/.test(t.content.trim());
      for (const part of kind === "comment" || inString ? [t.content] : t.content.split(isChannel)) {
        if (!part) continue;
        const k = !inString && isChannel.test(part) ? "channel" : kind;
        const last = out.at(-1);
        if (last?.[1] === k) last[0] += part;
        else out.push([part, k]);
      }
    }
    return out;
  });
}
