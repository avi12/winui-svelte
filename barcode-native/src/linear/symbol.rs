//! One code, grown from a single line's reading across the lines that agree.

use crate::symbology::Symbology;

use crate::linear::line::{Axis, Hit};

// Lines a symbol may fail to read in a row (noise, a scratch) before it counts as ended
const MAXIMUM_LINE_GAP: usize = 4;
const MINIMUM_LINES: u32 = 2;
// Lines a symbol must read on, per pixel of module: a bar is as tall as it is wide at the least
const LINES_PER_MODULE_PIXEL: f64 = 1.5;
// One line in this many may be thrown off by noise at an edge, and is left out of the extent
const OUTLIER_FRACTION: usize = 10;

/// A code and the lines it was read on.
pub(super) struct Symbol {
    pub(super) format: Symbology,
    pub(super) text: String,
    pub(super) axis: Axis,
    pub(super) is_reversed: bool,
    from: f64,
    to: f64,
    starts: Vec<f64>,
    ends: Vec<f64>,
    pub(super) first_line: usize,
    pub(super) last_line: usize,
    lines: u32,
    module_sum: f64,
}

impl Symbol {
    fn is_same(&self, hit: &Hit) -> bool {
        let is_same_code = self.format == hit.format && self.text == hit.text;
        let is_same_way = self.is_reversed == hit.is_reversed;
        let is_overlapping = hit.from < self.to && hit.to > self.from;
        is_same_code && is_same_way && is_overlapping
    }

    pub(super) fn covers(&self, hit: &Hit) -> bool {
        let first = self.first_line.saturating_sub(MAXIMUM_LINE_GAP);
        self.is_same(hit) && (first..=self.last_line + MAXIMUM_LINE_GAP).contains(&hit.line)
    }

    fn add(&mut self, hit: &Hit) {
        self.from = self.from.min(hit.from);
        self.to = self.to.max(hit.to);
        self.starts.push(hit.from);
        self.ends.push(hit.to);
        self.first_line = self.first_line.min(hit.line);
        self.last_line = self.last_line.max(hit.line);
        self.lines += 1;
        self.module_sum += hit.module_width;
    }

    // Walks `indices` until too many lines in a row do not carry the code
    fn extend(
        &mut self,
        indices: impl Iterator<Item = usize>,
        read: &mut impl FnMut(usize) -> Option<Hit>,
    ) {
        let mut misses = 0;
        for index in indices {
            if let Some(hit) = read(index).filter(|hit| self.is_same(hit)) {
                self.add(&hit);
                misses = 0;
                continue;
            }

            misses += 1;
            let has_gap_ended = misses > MAXIMUM_LINE_GAP;
            if has_gap_ended {
                return;
            }
        }
    }

    /// Reads the neighbouring lines both ways until the code stops appearing.
    pub(super) fn grow(
        seed: &Hit,
        line_count: usize,
        mut read: impl FnMut(usize) -> Option<Hit>,
    ) -> Self {
        let mut symbol = Self {
            format: seed.format,
            text: seed.text.clone(),
            axis: seed.axis,
            is_reversed: seed.is_reversed,
            from: seed.from,
            to: seed.to,
            starts: vec![seed.from],
            ends: vec![seed.to],
            first_line: seed.line,
            last_line: seed.line,
            lines: 1,
            module_sum: seed.module_width,
        };
        symbol.extend((0..seed.line).rev(), &mut read);
        symbol.extend(seed.line + 1..line_count, &mut read);
        symbol
    }

    /// Where the code starts and ends along its lines.
    pub(super) fn extent(&self) -> (f64, f64) {
        let ranked = |values: &[f64], is_highest: bool| {
            let mut sorted = values.to_vec();
            sorted.sort_by(f64::total_cmp);
            if is_highest {
                sorted.reverse();
            }
            sorted.get(sorted.len() / OUTLIER_FRACTION).copied()
        };
        let from = ranked(&self.starts, false).unwrap_or(self.from);
        let to = ranked(&self.ends, true).unwrap_or(self.to);
        (from, to)
    }

    pub(super) fn is_tall_enough(&self) -> bool {
        let module_width = self.module_sum / f64::from(self.lines);
        self.lines >= MINIMUM_LINES
            && f64::from(self.lines) >= LINES_PER_MODULE_PIXEL * module_width
    }
}
