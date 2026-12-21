"use client";

import { useState } from "react";
import { CopyButton } from "../copy-button";
import { Check, Cross } from "../terminal-frame";
import { Scroller } from "./scroller";

const LABEL: Record<string, string> = { bash: "Commands", console: "Commands and output", json: "JSON" };

/**
 * A code block. `bash` is commands to type; `console` is commands after a `$`
 * with their output, and copying takes the commands alone.
 */
export function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [error, setError] = useState<string | null>(null);
  const lines = code.split("\n");
  const commands =
    lang === "bash" ? code : lines.filter((line) => line.startsWith("$ ")).map((line) => line.slice(2)).join("\n");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start rounded-lg bg-bg-1 shadow-elev-1">
        <Scroller label={LABEL[lang] ?? "Example"} className="flex-1 rounded-lg">
          <pre className="w-max min-w-full px-4 py-3 font-mono text-mono-sm text-text-2">
            <code className="font-mono">
              {lines.map((line, i) => (
                <span key={i}>
                  <Line line={line} lang={lang} />
                  {i < lines.length - 1 ? "\n" : ""}
                </span>
              ))}
            </code>
          </pre>
        </Scroller>
        {commands ? (
          <span className="shrink-0 p-2">
            <CopyButton text={commands} label={commands.includes("\n") ? "Copy the commands" : "Copy the command"} onError={setError} />
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Line({ line, lang }: { line: string; lang: string }) {
  if (lang === "console") {
    if (line.startsWith("$ ")) {
      return (
        <>
          <span className="text-text-3 select-none">$ </span>
          <span className="text-text-1">{line.slice(2)}</span>
        </>
      );
    }
    const outcome = /^ {2}([✓✗])(.*)$/.exec(line);
    if (outcome) {
      return (
        <>
          {"  "}
          {outcome[1] === "✓" ? <Check /> : <Cross />}
          {outcome[2]}
        </>
      );
    }
    return line;
  }
  if (lang === "bash") {
    const at = line.search(/(^|\s)#\s/);
    if (at < 0) return <span className="text-text-1">{line}</span>;
    return (
      <>
        <span className="text-text-1">{line.slice(0, at)}</span>
        <span className="text-text-3">{line.slice(at)}</span>
      </>
    );
  }
  return line;
}
