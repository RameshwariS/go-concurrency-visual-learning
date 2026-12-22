import type { TokenKind } from "./highlight";

/** Code is colored by meaning, so there are only a few kinds of text. */
export const TOKEN: Record<TokenKind, string> = { plain: "", quiet: "text-mute", channel: "text-chan", comment: "text-mute italic" };
