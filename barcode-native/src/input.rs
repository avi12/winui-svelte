//! What a caller hands over, parsed once: past this module every value is valid.

use thiserror::Error;

use crate::geometry::Area;
use crate::symbology::Symbology;

/// The longest side an image may have: the largest texture Direct3D 11 makes.
pub(crate) const MAXIMUM_EDGE: u32 = 16_384;
pub(crate) const BYTES_PER_PIXEL: usize = 4;

/// Why a request was refused.
#[derive(Debug, Error)]
pub(crate) enum InputError {
    #[error("an image side must be 1 to {MAXIMUM_EDGE} pixels, not {0}")]
    Edge(u32),
    #[error("{expected} bytes of RGBA pixels are needed for this size, not {actual}")]
    PixelLength { expected: usize, actual: usize },
    #[error("the area to search must be a non-empty part of the image")]
    Region,
    #[error("the formats list is empty")]
    NoFormats,
}

impl From<InputError> for napi::Error {
    fn from(error: InputError) -> Self {
        Self::new(napi::Status::InvalidArg, error.to_string())
    }
}

/// One side of an image, 1 to [`MAXIMUM_EDGE`].
#[derive(Clone, Copy)]
pub(crate) struct Edge(u32);

impl TryFrom<u32> for Edge {
    type Error = InputError;

    fn try_from(pixels: u32) -> Result<Self, Self::Error> {
        let is_in_range = (1..=MAXIMUM_EDGE).contains(&pixels);
        is_in_range
            .then_some(Self(pixels))
            .ok_or(InputError::Edge(pixels))
    }
}

impl Edge {
    pub(crate) fn get(self) -> u32 {
        self.0
    }
}

/// The size of an image.
#[derive(Clone, Copy)]
pub(crate) struct ImageSize {
    pub(crate) width: Edge,
    pub(crate) height: Edge,
}

/// A length or position in pixels as a memory offset.
pub(crate) fn offset(pixels: u32) -> usize {
    // Infallible on the 32 and 64 bit targets Windows has
    usize::try_from(pixels).unwrap_or(usize::MAX)
}

/// RGBA pixels whose length matches their size.
pub(crate) struct Frame<'pixels> {
    pixels: &'pixels [u8],
    size: ImageSize,
}

impl<'pixels> TryFrom<(&'pixels [u8], ImageSize)> for Frame<'pixels> {
    type Error = InputError;

    fn try_from((pixels, size): (&'pixels [u8], ImageSize)) -> Result<Self, Self::Error> {
        let expected = offset(size.width.get())
            .saturating_mul(offset(size.height.get()))
            .saturating_mul(BYTES_PER_PIXEL);
        let is_length_wrong = pixels.len() != expected;
        if is_length_wrong {
            return Err(InputError::PixelLength {
                expected,
                actual: pixels.len(),
            });
        }

        Ok(Self { pixels, size })
    }
}

/// A non-empty part of a frame.
pub(crate) struct Region<'pixels> {
    frame: Frame<'pixels>,
    area: Area,
}

impl<'pixels> TryFrom<(Frame<'pixels>, Area)> for Region<'pixels> {
    type Error = InputError;

    fn try_from((frame, area): (Frame<'pixels>, Area)) -> Result<Self, Self::Error> {
        let fits = |start: u32, length: u32, edge: Edge| {
            length > 0
                && start
                    .checked_add(length)
                    .is_some_and(|end| end <= edge.get())
        };
        let is_inside = fits(area.x, area.width, frame.size.width)
            && fits(area.y, area.height, frame.size.height);
        is_inside
            .then_some(Self { frame, area })
            .ok_or(InputError::Region)
    }
}

impl Region<'_> {
    pub(crate) fn area(&self) -> Area {
        self.area
    }

    pub(crate) fn image(&self) -> ImageSize {
        self.frame.size
    }

    /// The RGBA bytes of each row of the region, top to bottom.
    pub(crate) fn rows(&self) -> impl Iterator<Item = &[[u8; BYTES_PER_PIXEL]]> {
        let row_bytes = offset(self.frame.size.width.get()) * BYTES_PER_PIXEL;
        let (left, width) = (offset(self.area.x), offset(self.area.width));
        self.frame
            .pixels
            .chunks_exact(row_bytes)
            .skip(offset(self.area.y))
            .take(offset(self.area.height))
            .map(move |row| {
                let (pixels, _) = row.as_chunks();
                pixels.get(left..left + width).unwrap_or_default()
            })
    }
}

/// The symbologies asked for; at least one.
#[derive(Clone, Copy)]
pub(crate) struct Formats(u8);

impl TryFrom<&[Symbology]> for Formats {
    type Error = InputError;

    fn try_from(formats: &[Symbology]) -> Result<Self, Self::Error> {
        let bits = formats.iter().fold(0, |bits, format| bits | format.bit());
        (bits != 0)
            .then_some(Self(bits))
            .ok_or(InputError::NoFormats)
    }
}

impl Formats {
    pub(crate) fn has(self, format: Symbology) -> bool {
        self.0 & format.bit() != 0
    }

    pub(crate) fn has_ean(self) -> bool {
        self.has(Symbology::Ean13) || self.has(Symbology::Ean8) || self.has(Symbology::UpcA)
    }

    pub(crate) fn has_linear(self) -> bool {
        self.has_ean() || self.has(Symbology::Code128)
    }
}
