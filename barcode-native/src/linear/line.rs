//! Reads one row or column: finds where a symbol may start, then lets rxing decode that span.

use rxing::common::BitArray;
use rxing::oned::{Code128Reader, EAN13Reader, EAN8Reader, OneDReader};
use rxing::{DecodeHints, RXingResult};

use crate::input::Formats;
use crate::luminance::Binary;
use crate::symbology::Symbology;

// White added on both sides of a span, so a code cropped to its bars still has a quiet zone
const PADDING: usize = 24;
// A quiet zone before a start pattern, and the white that ends a symbol, in modules
const QUIET_MODULES: f64 = 3.0;
const END_MODULES: f64 = 6.0;
const START_RUNS: usize = 6;
const GUARD_RUNS: usize = 3;
const TOLERANCE: f64 = 0.7;
const CODE_128_STARTS: [[f64; START_RUNS]; 3] = [
    [2.0, 1.0, 1.0, 4.0, 1.0, 2.0],
    [2.0, 1.0, 1.0, 2.0, 1.0, 4.0],
    [2.0, 1.0, 1.0, 2.0, 3.0, 2.0],
];
const CODE_128_START_MODULES: f64 = 11.0;
// rxing reports the centres of the first and last guard; these are the modules from there to the edge
const EAN_13_CENTRE_MODULES: f64 = 93.5;
const EAN_8_CENTRE_MODULES: f64 = 65.5;
const EAN_END_MODULES: f64 = 1.5;
const CODE_128_END_MODULES: f64 = 7.5;
const CODE_128_LEAD_MODULES: f64 = 5.5;
// A first guard this far past where the span puts it means noise opened the span
const STRAY_MODULES: f64 = 2.0;
// rxing's GS1 mode marks a leading FNC1 with this identifier, which is not part of the content
const GS1_IDENTIFIER: &str = "]C1";
const GROUP_SEPARATOR: char = '';
const CODE_128_FNC_1: u8 = 102;

/// Which way the scan lines go.
#[derive(Clone, Copy)]
pub(super) enum Axis {
    Row,
    Column,
}

impl Axis {
    pub(super) fn line_count(self, image: &Binary) -> usize {
        match self {
            Self::Row => image.height,
            Self::Column => image.width,
        }
    }

    fn copy_line(self, image: &Binary, index: usize, line: &mut Vec<bool>) {
        line.clear();
        match self {
            Self::Row => {
                let start = index * image.width;
                line.extend_from_slice(
                    image
                        .bits
                        .get(start..start + image.width)
                        .unwrap_or_default(),
                );
            }
            Self::Column => {
                line.extend(image.bits.iter().skip(index).step_by(image.width));
            }
        }
    }
}

/// A symbol read on one line; `from` and `to` are pixels along that line.
pub(super) struct Hit {
    pub(super) format: Symbology,
    pub(super) text: String,
    pub(super) axis: Axis,
    pub(super) line: usize,
    pub(super) is_reversed: bool,
    pub(super) from: f64,
    pub(super) to: f64,
    pub(super) module_width: f64,
    // Where it starts in reading direction, to look again on the neighbouring lines
    start: usize,
    end: usize,
}

#[derive(Clone, Copy)]
struct Run {
    start: usize,
    width: usize,
    is_black: bool,
}

#[derive(Clone, Copy)]
enum Kind {
    Ean,
    Code128,
}

fn float(value: usize) -> f64 {
    u32::try_from(value).map_or(f64::MAX, f64::from)
}

fn runs_of(line: &[bool]) -> Vec<Run> {
    let mut start = 0;
    line.chunk_by(|left, right| left == right)
        .map(|chunk| {
            let run = Run {
                start,
                width: chunk.len(),
                is_black: chunk.first() == Some(&true),
            };
            start += chunk.len();
            run
        })
        .collect()
}

// The module width, when the runs from `runs[0]` look like a start of this kind
fn module_at(runs: &[Run], kind: Kind) -> Option<f64> {
    let total = |count: usize| {
        let widths = runs.get(..count)?.iter().map(|run| run.width);
        Some(float(widths.sum()))
    };
    match kind {
        Kind::Ean => {
            let module = total(GUARD_RUNS)? / float(GUARD_RUNS);
            let is_even = runs
                .iter()
                .take(GUARD_RUNS)
                .all(|run| (float(run.width) - module).abs() <= TOLERANCE * module);
            is_even.then_some(module)
        }
        Kind::Code128 => {
            let module = total(START_RUNS)? / CODE_128_START_MODULES;
            let is_start = CODE_128_STARTS.iter().any(|pattern| {
                runs.iter().zip(pattern).all(|(run, &modules)| {
                    (float(run.width) - modules * module).abs() <= TOLERANCE * module
                })
            });
            is_start.then_some(module)
        }
    }
}

// The pixels from a possible start to the first wide white run, when `runs[first]` may start a symbol
fn span_at(runs: &[Run], first: usize, kind: Kind) -> Option<(usize, usize, f64)> {
    let start = runs.get(first).filter(|run| run.is_black)?;
    let module = module_at(runs.get(first..)?, kind)?;
    let before = first.checked_sub(1).and_then(|index| runs.get(index));
    // White running off the line counts as quiet: a crop through the quiet zone
    let is_quiet =
        first <= 1 || before.is_none_or(|run| float(run.width) >= QUIET_MODULES * module);
    if !is_quiet {
        return None;
    }

    let end = runs
        .iter()
        .skip(first)
        .find(|run| !run.is_black && float(run.width) >= END_MODULES * module)
        .map(|run| run.start)
        .or_else(|| runs.last().map(|run| run.start + run.width))?;
    Some((start.start, end, module))
}

fn padded(line: &[bool]) -> BitArray {
    let mut row = BitArray::with_size(line.len() + 2 * PADDING);
    for (index, _) in line.iter().enumerate().filter(|(_, &is_black)| is_black) {
        row.set(index + PADDING);
    }
    row
}

// The centres of the first and last guard, in pixels of the span
fn guard_centres(result: &RXingResult) -> Option<(f64, f64)> {
    let [first, last, ..] = result.getPoints() else {
        return None;
    };
    let offset = float(PADDING);
    Some((f64::from(first.x) - offset, f64::from(last.x) - offset))
}

struct Decoded {
    format: Symbology,
    text: String,
    lead: f64,
    length: f64,
    module_width: f64,
}

fn ean_of(result: &RXingResult, format: Symbology, centre_modules: f64) -> Option<Decoded> {
    let (first, last) = guard_centres(result)?;
    let module_width = (last - first) / (centre_modules - EAN_END_MODULES);
    let length = last + EAN_END_MODULES * module_width;
    Some(Decoded {
        format,
        text: result.getText().to_owned(),
        lead: first - EAN_END_MODULES * module_width,
        length,
        module_width,
    })
}

// A UPC-A is an EAN-13 with a leading 0, reported as whichever the caller asked for
fn typed_ean_13(mut decoded: Decoded, formats: Formats) -> Option<Decoded> {
    let is_upc = formats.has(Symbology::UpcA) && decoded.text.starts_with('0');
    if is_upc {
        decoded.text.remove(0);
        decoded.format = Symbology::UpcA;
        return Some(decoded);
    }

    formats.has(Symbology::Ean13).then_some(decoded)
}

fn decode_ean(row: &BitArray, formats: Formats) -> Option<Decoded> {
    let hints = DecodeHints::default();
    let wants_13 = formats.has(Symbology::Ean13) || formats.has(Symbology::UpcA);
    if wants_13 {
        if let Ok(result) = EAN13Reader.decode_row(0, row, &hints) {
            let decoded = ean_of(&result, Symbology::Ean13, EAN_13_CENTRE_MODULES)?;
            return typed_ean_13(decoded, formats);
        }
    }

    if !formats.has(Symbology::Ean8) {
        return None;
    }

    let result = EAN8Reader.decode_row(0, row, &hints).ok()?;
    ean_of(&result, Symbology::Ean8, EAN_8_CENTRE_MODULES)
}

// rxing drops a FNC1 inside the content unless in GS1 mode, which in turn leaves a stray separator
// behind when the check symbol has FNC1's value: so GS1 mode only for a FNC1 past the first position
fn content_of(result: &RXingResult, row: &BitArray) -> Option<String> {
    let symbols = result.getRawBytes();
    let data = symbols.get(2..symbols.len().checked_sub(2)?)?;
    if !data.contains(&CODE_128_FNC_1) {
        return Some(result.getText().to_owned());
    }

    let hints = DecodeHints {
        AssumeGs1: Some(true),
        ..DecodeHints::default()
    };
    let marked = Code128Reader.decode_row(0, row, &hints).ok()?;
    let content = marked.getText();
    let content = content.strip_prefix(GS1_IDENTIFIER).unwrap_or(content);
    let is_check_fnc_1 = symbols.iter().rev().nth(1) == Some(&CODE_128_FNC_1);
    let content = content
        .strip_suffix(GROUP_SEPARATOR)
        .filter(|_| is_check_fnc_1)
        .unwrap_or(content);
    Some(content.to_owned())
}

fn decode_code_128(row: &BitArray, module_width: f64) -> Option<Decoded> {
    let result = Code128Reader
        .decode_row(0, row, &DecodeHints::default())
        .ok()?;
    let (first, last) = guard_centres(&result)?;
    Some(Decoded {
        format: Symbology::Code128,
        text: content_of(&result, row)?,
        lead: first - CODE_128_LEAD_MODULES * module_width,
        length: last + CODE_128_END_MODULES * module_width,
        module_width,
    })
}

struct Line<'a> {
    bits: &'a [bool],
    axis: Axis,
    index: usize,
    is_reversed: bool,
}

impl Line<'_> {
    fn decode(&self, runs: &[Run], first: usize, kind: Kind, formats: Formats) -> Option<Hit> {
        let (start, end, module) = span_at(runs, first, kind)?;
        let row = padded(self.bits.get(start..end)?);
        let decoded = match kind {
            Kind::Ean => decode_ean(&row, formats)?,
            Kind::Code128 => decode_code_128(&row, module)?,
        };
        let origin = float(start);
        let is_stray = decoded.lead > STRAY_MODULES * decoded.module_width;
        let near = origin + if is_stray { decoded.lead.round() } else { 0.0 };
        let far = (origin + decoded.length.round()).min(float(end));
        let length = float(self.bits.len());
        let (from, to) = if self.is_reversed {
            (length - far, length - near)
        } else {
            (near, far)
        };
        Some(Hit {
            format: decoded.format,
            text: decoded.text,
            axis: self.axis,
            line: self.index,
            is_reversed: self.is_reversed,
            from,
            to,
            module_width: decoded.module_width,
            start,
            end,
        })
    }

    fn scan(&self, formats: Formats, hits: &mut Vec<Hit>) {
        let runs = runs_of(self.bits);
        let mut covered = 0;
        for (i_first, run) in runs.iter().enumerate() {
            let is_skipped = !run.is_black || run.start < covered;
            if is_skipped {
                continue;
            }

            let read = |kind| self.decode(&runs, i_first, kind, formats);
            let ean = formats.has_ean().then(|| read(Kind::Ean)).flatten();
            let hit = ean.or_else(|| {
                formats
                    .has(Symbology::Code128)
                    .then(|| read(Kind::Code128))
                    .flatten()
            });
            let Some(hit) = hit else {
                continue;
            };
            covered = hit.end;
            hits.push(hit);
        }
    }
}

/// Every symbol on line `index`, read forwards and backwards.
pub(super) fn read_line(
    image: &Binary,
    axis: Axis,
    index: usize,
    formats: Formats,
    buffer: &mut Vec<bool>,
) -> Vec<Hit> {
    axis.copy_line(image, index, buffer);
    let mut hits = Vec::new();
    for is_reversed in [false, true] {
        Line {
            bits: buffer,
            axis,
            index,
            is_reversed,
        }
        .scan(formats, &mut hits);
        buffer.reverse();
    }
    hits
}

/// Reads line `index` again, only where a seed was found.
pub(super) fn read_span(
    image: &Binary,
    seed: &Hit,
    index: usize,
    formats: Formats,
    buffer: &mut Vec<bool>,
) -> Option<Hit> {
    seed.axis.copy_line(image, index, buffer);
    if seed.is_reversed {
        buffer.reverse();
    }
    let line = Line {
        bits: buffer,
        axis: seed.axis,
        index,
        is_reversed: seed.is_reversed,
    };
    let is_code_128 = seed.format == Symbology::Code128;
    let kind = if is_code_128 {
        Kind::Code128
    } else {
        Kind::Ean
    };
    let runs = runs_of(line.bits);
    // A ragged or slightly tilted edge moves the start by a few modules from line to line
    let reach = seed.module_width * QUIET_MODULES;
    let near = float(seed.start);
    runs.iter()
        .enumerate()
        .filter(|(_, run)| (float(run.start) - near).abs() <= reach)
        .find_map(|(first, _)| line.decode(&runs, first, kind, formats))
}
