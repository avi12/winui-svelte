// The package manager sets npm_execpath to what started it: Bun's executable,
// or a script run through Node for a manager that ships as one.

const EXECUTABLE_SUFFIX = ".exe";

export function invocationOf({ execPath, nodePath, args }: {
  execPath: string;
  nodePath: string;
  args: string[];
}) {
  const isExecutable = execPath.toLowerCase().endsWith(EXECUTABLE_SUFFIX);
  if (isExecutable) {
    return {
      command: execPath,
      args
    };
  }

  return {
    command: nodePath,
    args: [execPath, ...args]
  };
}

export function packageManagerInvocation(args: string[]) {
  const execPath = process.env["npm_execpath"];
  const isRunThroughPackageManager = execPath !== undefined;
  if (!isRunThroughPackageManager) {
    return undefined;
  }

  return invocationOf({
    execPath,
    nodePath: process.execPath,
    args
  });
}
