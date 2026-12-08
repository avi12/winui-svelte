// The app's end of the shell server's pipe: one per class id and user, one
// request line in, one reply line out. The COM server (shell-server/) is the
// only intended caller; the pipe's default security lets only this user,
// administrators and the system write to it.

import { currentUserSid } from "#src/app/instance/instance-pipe.js";
import { reportUiError } from "#src/runtime/ui-errors.js";
import net from "node:net";
import type { Server, Socket } from "node:net";

const PIPE_PREFIX = "\\\\.\\pipe\\winui-svelte-shell-";
const CLASS_ID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u;
const MAXIMUM_REQUEST_BYTES = 1_048_576;
const IDLE_MILLISECONDS = 5000;

/** Answers a request's tab-separated fields with the reply line. */
export type LinkAnswer = (fields: readonly string[]) => string | Promise<string>;

interface Served {
  readonly server: Server;
  answer: LinkAnswer;
}

// What is being served, by pipe name: serving a class again swaps its handler
// and keeps the pipe, which is how a hot swap replaces a handler.
const servedByPipe = new Map<string, Served>();

/** The pipe of a class for one user; the COM server builds the same name. */
export function shellPipeName({ classId, sid }: {
  classId: string;
  sid: string;
}) {
  const id = classId.toLowerCase();
  const isClassId = CLASS_ID_PATTERN.test(id);
  if (!isClassId) {
    throw new Error(`not a class id: ${classId}`);
  }

  return `${PIPE_PREFIX}${id}-${sid}`;
}

async function reply({ socket, served, line }: {
  socket: Socket;
  served: Served;
  line: string;
}) {
  try {
    socket.end(`${await served.answer(line.split("\t"))}\n`);
  } catch (error) {
    socket.destroy();
    reportUiError({
      error,
      origin: "shell command"
    });
  }
}

function accept({ socket, pipeName }: {
  socket: Socket;
  pipeName: string;
}) {
  let received = "";
  socket.setEncoding("utf8");
  socket.setTimeout(IDLE_MILLISECONDS, () => socket.destroy());
  socket.on("error", () => socket.destroy());
  function onData(chunk: string) {
    received += chunk;
    const iNewline = received.indexOf("\n");
    const served = servedByPipe.get(pipeName);
    const isRefused = served === undefined || socket.bytesRead > MAXIMUM_REQUEST_BYTES;
    if (isRefused) {
      socket.destroy();
      return;
    }

    const isComplete = iNewline >= 0;
    if (isComplete) {
      socket.off("data", onData);
      // The handler may take longer than a request may take to arrive
      socket.setTimeout(0);
      void reply({
        socket,
        served,
        line: received.slice(0, iNewline)
      });
    }
  }

  socket.on("data", onData);
}

/**
 * Serves a class's pipe, or swaps the handler of the one being served.
 *
 * @returns A handle whose `close` stops serving, unless a later call took over.
 */
export function serveClass({ classId, answer }: {
  classId: string;
  answer: LinkAnswer;
}) {
  const pipeName = shellPipeName({
    classId,
    sid: currentUserSid()
  });
  let served = servedByPipe.get(pipeName);
  if (served === undefined) {
    const server = net.createServer(socket => accept({
      socket,
      pipeName
    }));
    server.on("error", error => {
      servedByPipe.delete(pipeName);
      reportUiError({
        error,
        origin: "shell command"
      });
    });
    server.listen(pipeName);
    served = {
      server,
      answer
    };
    servedByPipe.set(pipeName, served);
  }

  served.answer = answer;
  const { server } = served;
  return {
    close() {
      const current = servedByPipe.get(pipeName);
      const isOwn = current?.server === server && current.answer === answer;
      if (isOwn) {
        servedByPipe.delete(pipeName);
        server.close();
      }
    }
  };
}
