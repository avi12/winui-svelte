//! EAN, UPC-A and Code 128, horizontal or vertical, in either direction.

mod line;
mod symbol;

use rayon::prelude::*;

use crate::geometry::{Corners, Point};
use crate::input::Formats;
use crate::luminance::Binary;
use crate::symbology::Symbology;

use self::line::{read_line, read_span, Axis, Hit};
use self::symbol::Symbol;

// Lines between the first pass's samples: below the height of the shortest code worth reading
const COARSE_STEP: usize = 3;

/// A linear code found and read.
pub(crate) struct LinearCode {
    pub(crate) format: Symbology,
    pub(crate) text: String,
    pub(crate) corners: Corners,
}

fn coarse_hits(image: &Binary, formats: Formats, axis: Axis) -> Vec<Hit> {
    (0..axis.line_count(image))
        .into_par_iter()
        .step_by(COARSE_STEP)
        .map_init(Vec::new, |buffer, index| {
            read_line(image, axis, index, formats, buffer)
        })
        .flatten_iter()
        .collect()
}

fn corners_of(symbol: &Symbol) -> Option<Corners> {
    let low = f64::from(u32::try_from(symbol.first_line).ok()?);
    let high = f64::from(u32::try_from(symbol.last_line).ok()?) + 1.0;
    let (from, to) = symbol.extent();
    let point = |x: f64, y: f64| Point { x, y };
    Some(match (symbol.axis, symbol.is_reversed) {
        (Axis::Column, true) => [
            point(low, to),
            point(low, from),
            point(high, from),
            point(high, to),
        ],
        (Axis::Column, false) => [
            point(high, from),
            point(high, to),
            point(low, to),
            point(low, from),
        ],
        (Axis::Row, true) => [
            point(to, high),
            point(from, high),
            point(from, low),
            point(to, low),
        ],
        (Axis::Row, false) => [
            point(from, low),
            point(to, low),
            point(to, high),
            point(from, high),
        ],
    })
}

fn along(image: &Binary, formats: Formats, axis: Axis) -> Vec<LinearCode> {
    let mut symbols: Vec<Symbol> = Vec::new();
    let mut buffer = Vec::new();
    for hit in coarse_hits(image, formats, axis) {
        if symbols.iter().any(|symbol| symbol.covers(&hit)) {
            continue;
        }

        let symbol = Symbol::grow(&hit, axis.line_count(image), |index| {
            read_span(image, &hit, index, formats, &mut buffer)
        });
        symbols.push(symbol);
    }
    symbols
        .into_iter()
        .filter(Symbol::is_tall_enough)
        .filter_map(|symbol| {
            let corners = corners_of(&symbol)?;
            Some(LinearCode {
                format: symbol.format,
                text: symbol.text,
                corners,
            })
        })
        .collect()
}

/// Every linear code in the image.
pub(crate) fn detect(image: &Binary, formats: Formats) -> Vec<LinearCode> {
    let (mut rows, columns) = rayon::join(
        || along(image, formats, Axis::Row),
        || along(image, formats, Axis::Column),
    );
    rows.extend(columns);
    rows
}
