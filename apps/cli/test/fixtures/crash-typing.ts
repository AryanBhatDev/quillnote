// quill, with keys that end it while a note is being edited. Loaded before bin.ts, which adds its own handlers.
process.stdin.prependListener("data", (data: Buffer | string) => {
  const keys = data.toString();
  if (keys.includes("\x07")) setTimeout(() => { throw new Error("boom"); }, 0);
  if (keys.includes("\x0e")) process.stdout.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
  if (keys.includes("\x0f")) setTimeout(() => process.stdout.emit("error", Object.assign(new Error("write EIO"), { code: "EIO" })), 0);
});
await import("../../src/bin.js");
