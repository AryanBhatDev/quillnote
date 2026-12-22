import { plugin } from "bun";

/** Preloaded into quill: ends it with code 99 as soon as it loads Ink, OpenTUI or React. */
plugin({
  name: "refuse interfaces",
  setup(build) {
    build.onLoad({ filter: /\/node_modules\/(ink|react|@opentui\/[^/]+)\// }, ({ path }) => {
      console.error(`loaded ${path}`);
      process.exit(99);
    });
  },
});
