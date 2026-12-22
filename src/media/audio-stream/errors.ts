// What opening an audio session or stream can fail with

/** Windows would not build the audio graph or one of its device nodes; `status` names why. */
export class AudioDeviceError extends Error {
  override readonly name: string = "AudioDeviceError";
  readonly status: string;

  constructor({ message, status }: {
    message: string;
    status: string;
  }) {
    super(`${message}: ${status}`);
    this.status = status;
  }
}

/** The Windows microphone privacy switch is off, for every app or for this one. */
export class MicrophoneAccessDeniedError extends AudioDeviceError {
  override readonly name: string = "MicrophoneAccessDeniedError";
}
