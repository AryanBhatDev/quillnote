import { Text } from "ink";
import { useState } from "react";
import type { Config, Format } from "../config.js";
import { QuillError } from "../errors.js";
import { Check, KeyHints, Prompt, Screen, Select, StatusLine, TextField, type Status } from "../ui/kit/index.js";

const OTHER = Symbol("another folder");

export interface WizardProps {
  /** Shows a path the way the user would type it (`~/Notes`). */
  display(path: string): string;
  /** Turns what the user picked or typed into an absolute path. */
  expand(path: string): string;
  /** The folder quill was run in, offered as a preset. */
  cwd: string;
  /** Creates the folder and checks it's writable; throws a QuillError if not. */
  prepare(dir: string): Promise<void>;
  complete(typed: string): Promise<readonly string[]>;
  onDone(config: Config): void;
}

type Step = "folder" | "path" | "format" | "done";

const FORMAT_LABEL: Record<Format, string> = { json: "JSON", sqlite: "SQLite" };

/**
 * First-run setup: where notes live (presets or a typed path with folder
 * completion), then JSON or SQLite. The folder is created and checked before
 * moving on; a folder quill can't use is an inline error on the same step.
 */
export function Wizard({ display, expand, cwd, prepare, complete, onDone }: WizardProps) {
  const [step, setStep] = useState<Step>("folder");
  const [dir, setDir] = useState("");
  const [format, setFormat] = useState<Format>("json");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const checking = status.state === "pending";

  const choose = async (picked: string) => {
    const path = expand(picked.trim());
    setStatus({ state: "pending", text: `Checking ${display(path)}` });
    try {
      await prepare(path);
    } catch (error) {
      if (!(error instanceof QuillError)) throw error;
      setStatus({ state: "error", message: error.message, hint: error.hint });
      return;
    }
    setStatus({ state: "idle" });
    setDir(path);
    setStep("format");
  };

  const folderDone = step === "format" || step === "done";
  return (
    <Screen>
      <Text>Two questions to set up quill, then your command runs.</Text>
      {folderDone ? (
        <Text>
          <Check /> Notes folder  {display(dir)}
        </Text>
      ) : step === "folder" ? (
        <Prompt label="Where should quill keep your notes?">
          <Select<string | typeof OTHER>
            active={!checking}
            choices={[
              { value: "~/Notes", label: "~/Notes" },
              { value: "~/Documents/notes", label: "~/Documents/notes" },
              { value: cwd, label: "This folder", detail: display(cwd) },
              { value: OTHER, label: "Another folder…", detail: "type a path" },
            ]}
            onSubmit={(value) => {
              if (value === OTHER) {
                setStatus({ state: "idle" });
                setStep("path");
              } else void choose(value);
            }}
          />
        </Prompt>
      ) : (
        <Prompt label="Where should quill keep your notes?" detail="Type a folder; it's created if it doesn't exist.">
          <TextField
            placeholder="~/Notes"
            active={!checking}
            complete={complete}
            onChange={() => status.state === "error" && setStatus({ state: "idle" })}
            onSubmit={(value) => {
              if (value.trim()) void choose(value);
              else setStatus({ state: "error", message: "Type a folder for your notes.", hint: "For example ~/Notes." });
            }}
          />
        </Prompt>
      )}
      {step === "format" ? (
        <Prompt label="How should quill store your notes?">
          <Select<Format>
            choices={[
              { value: "json", label: "JSON", detail: "One notes.json file you can open, back up or sync with any tool" },
              { value: "sqlite", label: "SQLite", detail: "One notes.db file that stays fast as your notebook grows" },
            ]}
            onSubmit={(value) => {
              setFormat(value);
              setStep("done");
              onDone({ dir, format: value });
            }}
          />
        </Prompt>
      ) : step === "done" ? (
        <Text>
          <Check /> Format  {FORMAT_LABEL[format]}
        </Text>
      ) : null}
      {status.state !== "idle" ? <StatusLine status={status} /> : null}
      {step === "done" ? null : (
        <KeyHints
          keys={
            step === "path"
              ? [
                  ["Tab", "complete"],
                  ["Enter", "use folder"],
                  ["Ctrl+C", "quit"],
                ]
              : [
                  ["↑↓", "move"],
                  ["Enter", "choose"],
                  ["Ctrl+C", "quit"],
                ]
          }
        />
      )}
    </Screen>
  );
}
