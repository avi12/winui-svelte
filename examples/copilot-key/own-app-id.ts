import { bindDll, withMemory } from "winui-svelte/win32";

const LENGTH_BYTES = 4;
// APPLICATION_USER_MODEL_ID_MAX_LENGTH, with the terminator, in 2-byte characters.
const CHARACTERS = 130;
const CHARACTER_BYTES = 2;

/** The application user model id Windows gave this packaged process; empty outside a package. */
export function ownAppId() {
  const { currentId } = bindDll({
    dll: "kernel32.dll",
    functions: {
      currentId: ["GetCurrentApplicationUserModelId", ["pointer", "pointer"], "i32"]
    }
  });
  return withMemory({
    size: LENGTH_BYTES,
    alignment: LENGTH_BYTES,
    use: length => withMemory({
      size: CHARACTERS * CHARACTER_BYTES,
      alignment: CHARACTER_BYTES,
      use(text) {
        length.writeU32(0, CHARACTERS);
        const isPackaged = currentId(length, text) === 0;
        const characters = isPackaged ? length.readU32(0) - 1 : 0;
        return text.readBytes(0, characters * CHARACTER_BYTES).toString("utf16le");
      }
    })
  });
}
