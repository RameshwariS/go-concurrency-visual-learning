import { useEffect, useRef } from "react";

/** A see-through text field over the colored lines. The browser keeps doing selection, undo and spell-out for screen readers. */
export function Editor({ text, onChange, wrong }: { text: string; onChange: (text: string) => void; wrong: boolean }) {
  /** Set after Escape, so the next Tab leaves the field instead of indenting. */
  const leaving = useRef(false);
  // This is the only way to insert text that the browser's own undo knows about.
  const insert = (what: string) => document.execCommand("insertText", false, what);
  const ref = useRef<HTMLTextAreaElement>(null);

  // A closing brace on an empty line moves back to the level of its opening one.
  // Phone keyboards don't report which key was pressed, so this looks at the text that is about to arrive.
  useEffect(() => {
    const field = ref.current!;
    let busy = false;
    const listen = (e: InputEvent) => {
      const { selectionStart: from, selectionEnd: to, value } = field;
      if (busy || e.data !== "}" || from !== to) return;
      if (!/^\t+$/.test(value.slice(value.lastIndexOf("\n", from - 1) + 1, from))) return;
      e.preventDefault();
      busy = true;
      field.setSelectionRange(from - 1, from);
      document.execCommand("insertText", false, "}");
      busy = false;
    };
    field.addEventListener("beforeinput", listen);
    return () => field.removeEventListener("beforeinput", listen);
  }, []);

  return (
    <textarea
      ref={ref}
      className="code-field" value={text} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off"
      aria-label="Go code" aria-describedby="editor-help" aria-invalid={wrong}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => { leaving.current = false; }}
      // The field is as tall as its text, so it must never scroll on its own.
      onScroll={(e) => { e.currentTarget.scrollTop = 0; e.currentTarget.scrollLeft = 0; }}
      onKeyDown={(e) => {
        const field = e.currentTarget;
        const { selectionStart: from, selectionEnd: to } = field;
        if (e.key === "Escape") { leaving.current = true; return; }
        if (e.key === "Tab" && !leaving.current) {
          e.preventDefault();
          const start = text.lastIndexOf("\n", from - 1) + 1;
          const several = text.slice(from, to).includes("\n");
          if (!e.shiftKey && !several) { insert("\t"); return; }
          const block = text.slice(start, to);
          const moved = block.replace(/^/gm, "\t");
          const next = e.shiftKey ? block.replace(/^\t/gm, "") : moved;
          if (next === block) return;
          field.setSelectionRange(start, to);
          if (next) insert(next); else document.execCommand("delete");
          field.setSelectionRange(several ? start : Math.max(start, from - 1), several ? start + next.length : Math.max(start, to - 1));
          return;
        }
        if (e.key !== "Shift") leaving.current = false;
        if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          // Keep the indentation, and go one level deeper after an opening brace.
          const line = text.slice(text.lastIndexOf("\n", from - 1) + 1, from);
          insert(`\n${/^\t*/.exec(line)![0]}${/[{(]\s*(\/\/.*)?$|\b(case .*|default):\s*$/.test(line) ? "\t" : ""}`);
        }
      }}
    />
  );
}
