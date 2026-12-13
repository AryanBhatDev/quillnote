// Contract test for the hero scene (spec #10, Testing Decisions, seam 3).
// Reads the exported runtime file and checks what the web app relies on:
// the artboards and their sizes, the state machine name, and the view-model
// inputs. Type and property keys come from rive-runtime's generated headers
// (include/rive/generated/*_base.hpp).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RIV = fileURLToPath(new URL("../public/cli.riv", import.meta.url));
// Property key -> field type for every core property, generated from
// rive-runtime's core_registry.hpp (propertyFieldId). Index order matches the
// field types: 0 uint/bool/id, 1 string/bytes, 2 float, 3 color.
const registry = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/rive-field-types.json", import.meta.url)), "utf8"),
) as Record<"uint" | "string" | "double" | "color", number[]>;

const TYPE = { artboard: 1, stateMachine: 53, viewModel: 435, vmBoolean: 448 } as const;
const PROP = { name: 4, width: 7, height: 8, animationName: 55, vmName: 557 } as const;

type RivObject = { type: number; props: Map<number, number | string> };

// Minimal reader for the .riv binary: "RIVE", versions, file id, a property
// table of contents (key -> field type), then objects as typeKey followed by
// key/value pairs ending in key 0.
function readRiv(bytes: Uint8Array): RivObject[] {
  let at = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const varuint = () => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const byte = bytes[at++];
      if (byte === undefined) throw new Error("The .riv file ends in the middle of a number.");
      result += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7;
    }
  };
  const fingerprint = new TextDecoder().decode(bytes.subarray(0, 4));
  if (fingerprint !== "RIVE") throw new Error(`not a .riv file (${fingerprint})`);
  at = 4;
  varuint(); // major version
  varuint(); // minor version
  varuint(); // file id

  const keys: number[] = [];
  for (let key = varuint(); key !== 0; key = varuint()) keys.push(key);
  // The file's table of contents only lists keys a runtime may not know; the
  // rest come from the runtime's own registry.
  const fieldType = new Map<number, number>();
  for (const [field, list] of [registry.uint, registry.string, registry.double, registry.color].entries()) {
    for (const key of list) fieldType.set(key, field);
  }
  let bits = 0;
  let bit = 8;
  for (const key of keys) {
    if (bit === 8) {
      bits = view.getUint32(at, true);
      at += 4;
      bit = 0;
    }
    fieldType.set(key, (bits >> bit) & 3);
    bit += 2;
  }

  const objects: RivObject[] = [];
  while (at < bytes.length) {
    const type = varuint();
    const props = new Map<number, number | string>();
    for (let key = varuint(); key !== 0; key = varuint()) {
      const field = fieldType.get(key);
      if (field === 0) {
        props.set(key, varuint());
      } else if (field === 1) {
        const length = varuint();
        props.set(key, new TextDecoder().decode(bytes.subarray(at, at + length)));
        at += length;
      } else if (field === 2) {
        props.set(key, view.getFloat32(at, true));
        at += 4;
      } else if (field === 3) {
        props.set(key, view.getUint32(at, true));
        at += 4;
      } else {
        throw new Error(`property ${key} on type ${type} has no known field type`);
      }
    }
    objects.push({ type, props });
  }
  return objects;
}

const objects = readRiv(readFileSync(RIV));

function artboards() {
  const result: { name: unknown; width: unknown; height: unknown; stateMachines: unknown[] }[] = [];
  for (const object of objects) {
    if (object.type === TYPE.artboard) {
      result.push({
        name: object.props.get(PROP.name),
        width: object.props.get(PROP.width),
        height: object.props.get(PROP.height),
        stateMachines: [],
      });
    } else if (object.type === TYPE.stateMachine) {
      result.at(-1)?.stateMachines.push(object.props.get(PROP.animationName));
    }
  }
  return result;
}

describe("hero scene (public/cli.riv)", () => {
  // The exporter decides artboard order, so the web app must pick artboards by
  // name; the test checks the set, not the order.
  it("ships the desktop and phone artboards at their designed sizes", () => {
    const shipped = artboards().map(({ name, width, height }) => ({ name, width, height }));
    expect(shipped).toHaveLength(2);
    expect(shipped).toEqual(
      expect.arrayContaining([
        { name: "Hero Desktop", width: 1600, height: 900 },
        { name: "Hero Phone", width: 900, height: 1200 },
      ]),
    );
  });

  it("drives each artboard with a state machine named Hero", () => {
    for (const artboard of artboards()) {
      expect(artboard.stateMachines, String(artboard.name)).toEqual(["Hero"]);
    }
  });

  it("exposes play, reduced and dark as boolean inputs on the Hero view model", () => {
    const inputs: Record<string, string[]> = {};
    let current: string | undefined;
    for (const object of objects) {
      if (object.type === TYPE.viewModel) {
        current = String(object.props.get(PROP.vmName));
        inputs[current] = [];
      } else if (object.type === TYPE.vmBoolean && current) {
        inputs[current]?.push(String(object.props.get(PROP.vmName)));
      }
    }
    expect(Object.keys(inputs)).toEqual(["Hero"]);
    expect(inputs.Hero?.sort()).toEqual(["dark", "play", "reduced"]);
  });
});
