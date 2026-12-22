/** Text with `code` in backticks. */
export function Rich({ children }: { children: string }) {
  return children.split("`").map((part, i) => (i % 2 ? <Code key={i}>{part}</Code> : part));
}

/** Code inside a sentence. Short pieces stay on one line, because `ch <- n` is hard to read in two halves. */
export function Code({ children }: { children?: React.ReactNode }) {
  return <code className={typeof children === "string" && children.length <= 20 ? "whitespace-nowrap" : undefined}>{children}</code>;
}
