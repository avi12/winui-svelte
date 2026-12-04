/** The symbologies the engine reads, named as the Shape Detection API names them. */
export const Symbology = {
  QR_CODE: "qr_code",
  EAN_13: "ean_13",
  EAN_8: "ean_8",
  UPC_A: "upc_a",
  CODE_128: "code_128"
} as const;

/** One of the `Symbology` values. */
export type Symbology = typeof Symbology[keyof typeof Symbology];
