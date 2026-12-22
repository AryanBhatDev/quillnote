/** A platform Quillnote is compiled for. Each one is an npm package holding only that program. */
export interface Platform {
  /** As package managers name them, and as the launcher looks for them: `darwin-arm64`, `linux-x64-musl`. */
  id: string;
  os: "darwin" | "linux";
  cpu: "arm64" | "x64";
  /** Linux only: the C library the program needs. */
  libc?: "glibc" | "musl";
}

export const PLATFORMS: readonly Platform[] = [
  { id: "darwin-arm64", os: "darwin", cpu: "arm64" },
  { id: "darwin-x64", os: "darwin", cpu: "x64" },
  { id: "linux-arm64", os: "linux", cpu: "arm64", libc: "glibc" },
  { id: "linux-x64", os: "linux", cpu: "x64", libc: "glibc" },
  { id: "linux-arm64-musl", os: "linux", cpu: "arm64", libc: "musl" },
  { id: "linux-x64-musl", os: "linux", cpu: "x64", libc: "musl" },
];

/** The npm package that holds a platform's program. bin/quill builds the same name. */
export const packageName = (platform: Platform): string => `quillnote-${platform.id}`;

export function platform(id: string): Platform {
  const found = PLATFORMS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown platform "${id}". Use one of: ${PLATFORMS.map((p) => p.id).join(", ")}.`);
  return found;
}

/** The platform this runs on. */
export function hostPlatform(): Platform {
  const musl = process.platform === "linux" && !(process.report.getReport() as unknown as { header: { glibcVersionRuntime?: string } }).header.glibcVersionRuntime;
  return platform(`${process.platform}-${process.arch}${musl ? "-musl" : ""}`);
}
