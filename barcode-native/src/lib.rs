//! The Node-API surface of the barcode engine.

mod detect;
mod geometry;
mod input;
mod linear;
mod luminance;
mod qr_code;
mod symbology;

use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Task};
use napi_derive::napi;
use std::panic::{catch_unwind, AssertUnwindSafe};

use crate::detect::{search, Code};
use crate::geometry::Area;
use crate::input::{Edge, Formats, Frame, ImageSize, Region, MAXIMUM_EDGE};
use crate::luminance::Luminance;

pub use crate::symbology::Symbology;

/// The longest side an image may have.
#[napi]
pub const MAX_EDGE: u32 = MAXIMUM_EDGE;

/// A position in the image, in pixels.
#[napi(object)]
pub struct NativePoint {
    /// Pixels from the left.
    pub x: f64,
    /// Pixels from the top.
    pub y: f64,
}

/// A whole-pixel rectangle of the image.
#[napi(object)]
pub struct NativeArea {
    /// Pixels from the left.
    pub x: u32,
    /// Pixels from the top.
    pub y: u32,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
}

/// One decoded code.
#[napi(object)]
pub struct NativeCode {
    /// The symbology.
    pub format: Symbology,
    /// The decoded content.
    pub text: String,
    /// The upright rectangle around the code.
    pub bounds: NativeArea,
    /// Clockwise from the code's top-left as it reads.
    pub corners: Vec<NativePoint>,
}

/// What to search.
#[napi(object)]
pub struct NativeRequest {
    /// Image width in pixels.
    pub width: u32,
    /// Image height in pixels.
    pub height: u32,
    /// The part to search, inside the image.
    pub area: NativeArea,
    /// What to look for; at least one.
    pub formats: Vec<Symbology>,
}

/// The decoding work, run off the JavaScript thread.
pub struct DetectTask {
    luminance: Luminance,
    area: Area,
    image: ImageSize,
    formats: Formats,
}

impl Task for DetectTask {
    type Output = Vec<Code>;
    type JsValue = Vec<NativeCode>;

    fn compute(&mut self) -> napi::Result<Self::Output> {
        // BarcodeDetector never fails on image content, so a decoder panic reads as "nothing found"
        let found = catch_unwind(AssertUnwindSafe(|| {
            search(&self.luminance, self.formats, self.area, self.image)
        }));
        Ok(found.unwrap_or_default())
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> napi::Result<Self::JsValue> {
        Ok(output.into_iter().map(Code::into_native).collect())
    }
}

/// The symbologies the engine reads.
#[napi]
pub fn supported_formats() -> Vec<Symbology> {
    Symbology::ALL.into()
}

/// Finds and decodes the codes in RGBA pixels. The pixels are reduced to
/// luminance before this returns, so the caller may reuse its buffer at once.
///
/// Throws `InvalidArg` for a request that does not fit the pixels.
#[napi(ts_return_type = "Promise<Array<NativeCode>>")]
pub fn detect_codes(pixels: &[u8], request: NativeRequest) -> napi::Result<AsyncTask<DetectTask>> {
    let NativeRequest {
        width,
        height,
        area:
            NativeArea {
                x,
                y,
                width: area_width,
                height: area_height,
            },
        formats,
    } = request;
    let area = Area {
        x,
        y,
        width: area_width,
        height: area_height,
    };
    let size = ImageSize {
        width: Edge::try_from(width)?,
        height: Edge::try_from(height)?,
    };
    let formats = Formats::try_from(formats.as_slice())?;
    let region = Region::try_from((Frame::try_from((pixels, size))?, area))?;
    Ok(AsyncTask::new(DetectTask {
        luminance: Luminance::from(&region),
        area: region.area(),
        image: region.image(),
        formats,
    }))
}
