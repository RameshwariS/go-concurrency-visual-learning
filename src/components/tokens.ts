import type { TokenKind } from "./highlight";

/** Code is colored by meaning. Go's own words are bold, and only channels have a color. */
export const TOKEN: Record<TokenKind, string> = { plain: "", word: "font-bold", quiet: "text-mute", channel: "text-chan", comment: "text-mute italic" };
