import { Section } from "../section";
import { Check, KeyHints, TerminalFrame } from "../terminal-frame";

const facts = [
  {
    term: "Change it later",
    detail: (
      <>
        <code className="font-mono text-text-2">quill config --dir ~/Notes</code> moves where notes live.{" "}
        <code className="font-mono text-text-2">quill config</code> shows the folder, format and config file.
      </>
    ),
  },
  {
    term: "A notebook per project",
    detail: (
      <>
        <code className="font-mono text-text-2">NOTE_DIR=./notes quill</code> uses another folder for one run.
      </>
    ),
  },
  {
    term: "Never asks in scripts",
    detail: "Without a terminal, quill prints a two-line error that says how to set the folder instead of waiting for input.",
  },
] as const;

/** 01 / First run: the setup wizard as the CLI draws it, with what you can change afterwards. */
export function SetupSection() {
  return (
    <Section
      id="first-run"
      eyebrow="01 / First run"
      title="Two questions on the first run."
      quiet="Then quill remembers your answers."
      lead="The first time you run quill, it asks where to keep your notes and how to store them. It creates the folder if it doesn't exist."
    >
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        <TerminalFrame title="~ quill" className="lg:order-2 lg:col-span-7" scrolls bodyClassName="px-5 py-5">
          <div className="flex min-w-max flex-col gap-4 whitespace-pre">
            <p className="text-text-1">Two questions to set up quill, then your command runs.</p>
            <p>
              <Check />
              {" Notes folder  "}
              <span className="text-text-1">~/Notes</span>
            </p>
            <div className="flex flex-col gap-1">
              <p className="text-text-1">How should quill store your notes?</p>
              <p>
                <span className="text-accent">›</span> <span className="text-text-1">JSON  </span>
                <span className="text-text-3">One notes.json file you can open, back up or sync with any tool</span>
              </p>
              <p>
                {"  "}SQLite <span className="text-text-3">One notes.db file that stays fast as your notebook grows</span>
              </p>
            </div>
            <KeyHints
              keys={[
                ["↑↓", "move"],
                ["Enter", "choose"],
                ["Ctrl+C", "quit"],
              ]}
            />
          </div>
        </TerminalFrame>

        <dl className="flex flex-col lg:order-1 lg:col-span-5">
          {facts.map((fact) => (
            <div key={fact.term} className="flex flex-col gap-1.5 border-t border-line-1 py-5 last:border-b">
              <dt className="text-lg text-text-1">{fact.term}</dt>
              <dd className="text-body-m text-text-3">{fact.detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}
