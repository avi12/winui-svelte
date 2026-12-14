//! The search: global threshold first, adaptive only when that finds nothing.

use crate::geometry::{Area, Corners, Point};
use crate::input::{Formats, ImageSize};
use crate::luminance::{Binary, Luminance};
use crate::symbology::Symbology;
use crate::{linear, qr_code, NativeArea, NativeCode, NativePoint};

/// A decoded code in the whole image's pixels.
pub struct Code {
    format: Symbology,
    text: String,
    bounds: Area,
    corners: Corners,
}

impl Code {
    pub(crate) fn into_native(self) -> NativeCode {
        let Area {
            x,
            y,
            width,
            height,
        } = self.bounds;
        NativeCode {
            format: self.format,
            text: self.text,
            bounds: NativeArea {
                x,
                y,
                width,
                height,
            },
            corners: self
                .corners
                .map(|Point { x, y }| NativePoint { x, y })
                .into(),
        }
    }

    fn is_duplicate_of(&self, other: &Self) -> bool {
        let centre = |Area {
                          x,
                          y,
                          width,
                          height,
                      }: Area| {
            (
                f64::from(x) + f64::from(width) / 2.0,
                f64::from(y) + f64::from(height) / 2.0,
            )
        };
        let (from, to) = (centre(self.bounds), centre(other.bounds));
        let distance = (from.0 - to.0).hypot(from.1 - to.1);
        let reach = f64::from(self.bounds.width.max(self.bounds.height));
        self.format == other.format && self.text == other.text && distance <= reach
    }
}

// Whole pixels from a coordinate, clamped to 0..=limit without a float-to-integer cast
fn whole(value: f64, limit: u32) -> u32 {
    let mut low = 0;
    let mut high = limit;
    loop {
        let is_converged = low >= high;
        if is_converged {
            break;
        }
        let middle = low + (high - low).div_ceil(2);
        let is_within = f64::from(middle) <= value;
        if is_within {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    low
}

fn bounds_of(corners: &Corners, image: ImageSize) -> Area {
    let (width, height) = (image.width.get(), image.height.get());
    let (mut left, mut top) = (f64::MAX, f64::MAX);
    let (mut right, mut bottom) = (f64::MIN, f64::MIN);
    for corner in corners {
        left = left.min(corner.x);
        top = top.min(corner.y);
        right = right.max(corner.x);
        bottom = bottom.max(corner.y);
    }
    let x = whole(left.floor(), width);
    let y = whole(top.floor(), height);
    Area {
        x,
        y,
        width: whole(right.ceil(), width).saturating_sub(x),
        height: whole(bottom.ceil(), height).saturating_sub(y),
    }
}

fn search_binary(image: &Binary, formats: Formats) -> Vec<(Symbology, String, Corners)> {
    let (codes, lines) = rayon::join(
        || {
            if formats.has(Symbology::QrCode) {
                qr_code::detect(image)
            } else {
                Vec::new()
            }
        },
        || {
            if formats.has_linear() {
                linear::detect(image, formats)
            } else {
                Vec::new()
            }
        },
    );
    codes
        .into_iter()
        .map(|code| (Symbology::QrCode, code.text, code.corners))
        .chain(
            lines
                .into_iter()
                .map(|code| (code.format, code.text, code.corners)),
        )
        .collect()
}

fn place(found: Vec<(Symbology, String, Corners)>, area: Area, image: ImageSize) -> Vec<Code> {
    let mut codes: Vec<Code> = Vec::new();
    for (format, text, corners) in found {
        let corners = corners.map(|corner| Point {
            x: corner.x + f64::from(area.x),
            y: corner.y + f64::from(area.y),
        });
        let code = Code {
            format,
            text,
            bounds: bounds_of(&corners, image),
            corners,
        };
        if !codes.iter().any(|other| other.is_duplicate_of(&code)) {
            codes.push(code);
        }
    }
    codes
}

/// Searches the luminance of `area`, in an image of size `image`.
pub(crate) fn search(
    luminance: &Luminance,
    formats: Formats,
    area: Area,
    image: ImageSize,
) -> Vec<Code> {
    let binarizers = [Luminance::binarize_global, Luminance::binarize_adaptive];
    binarizers
        .into_iter()
        .map(|binarize| place(search_binary(&binarize(luminance), formats), area, image))
        .find(|codes| !codes.is_empty())
        .unwrap_or_default()
}
