// What the window thread of the custom controls test sends its parent.
declare global {
  var reportToTest: ((message: object) => void) | undefined;
}

export {};
