//! The symbologies the engine reads.

use napi_derive::napi;

const EAN_8_BIT: u8 = 4;
const UPC_A_BIT: u8 = 8;
const CODE_128_BIT: u8 = 16;

/// One symbology, named as the Shape Detection API names it.
#[napi(string_enum)]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Symbology {
    /// QR code, model 2.
    #[napi(value = "qr_code")]
    QrCode,
    /// EAN-13.
    #[napi(value = "ean_13")]
    Ean13,
    /// EAN-8.
    #[napi(value = "ean_8")]
    Ean8,
    /// UPC-A.
    #[napi(value = "upc_a")]
    UpcA,
    /// Code 128.
    #[napi(value = "code_128")]
    Code128,
}

impl Symbology {
    pub(crate) const ALL: [Self; 5] = [
        Self::QrCode,
        Self::Ean13,
        Self::Ean8,
        Self::UpcA,
        Self::Code128,
    ];

    pub(crate) fn bit(self) -> u8 {
        match self {
            Self::QrCode => 1,
            Self::Ean13 => 2,
            Self::Ean8 => EAN_8_BIT,
            Self::UpcA => UPC_A_BIT,
            Self::Code128 => CODE_128_BIT,
        }
    }
}
