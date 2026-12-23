/** The address of a heading on its page. */
export const anchor = (title: string) => title.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The heading of the part that explains the Go in a lesson. */
export const CODE = "The code, piece by piece";
const MISTAKE = "A common mistake: ";
/** Three kinds of sections need to look different: an explanation, something that goes wrong, and what to take away. */
export const kindOf = (title: string) => (title.startsWith(MISTAKE) ? "mistake" : title === "What to remember" ? "recap" : undefined);
/** Splits off the part of a heading that names its kind. */
export const headingOf = (title: string) => (title.startsWith(MISTAKE) ? { label: MISTAKE.trim(), rest: title.slice(MISTAKE.length) } : { rest: title });

/** The exercise at the end of every lesson. */
export const TRY = { id: "now-you-try", title: "Now you try" };
