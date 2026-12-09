/** The processor architectures the package builds and runs on, as `process.arch` spells them. */
export const PackageArchitecture = {
  X64: "x64",
  ARM64: "arm64"
} as const;

/** One of the values of `PackageArchitecture`. */
export type PackageArchitecture = (typeof PackageArchitecture)[keyof typeof PackageArchitecture];
