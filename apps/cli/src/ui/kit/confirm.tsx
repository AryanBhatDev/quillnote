import { useKeys } from "./keys.js";
import { Prompt } from "./screen.js";
import { Select } from "./select.js";

export interface ConfirmProps {
  /** States the action: `Delete "Groceries"?` */
  question: string;
  /** States the consequence: `It can't be undone.` */
  detail: string;
  /** The verb that confirms: `Delete note`. */
  verb: string;
  onSubmit(confirmed: boolean): void;
}

/** A yes/no question whose choice is the verb. Cancel is focused first; y and n answer directly, Esc cancels. */
export function Confirm({ question, detail, verb, onSubmit }: ConfirmProps) {
  useKeys((input, key) => {
    if (input === "y" || input === "Y") onSubmit(true);
    else if (input === "n" || input === "N" || key.escape) onSubmit(false);
  });
  return (
    <Prompt label={question} detail={detail}>
      <Select
        choices={[
          { value: true, label: verb },
          { value: false, label: "Cancel" },
        ]}
        initial={1}
        onSubmit={onSubmit}
      />
    </Prompt>
  );
}
