//! Luminance and its two binarizations.

use crate::input::{offset, Region, BYTES_PER_PIXEL};

const RED_WEIGHT: u16 = 77;
const GREEN_WEIGHT: u16 = 150;
const BLUE_WEIGHT: u16 = 29;
const LEVELS: usize = 256;
const ADAPTIVE_DIVISOR: usize = 8;
const MINIMUM_ADAPTIVE_RADIUS: usize = 6;
const ADAPTIVE_PERCENT: u64 = 92;
const PERCENT: u64 = 100;

/// A black and white image, row by row; `true` is black.
pub(crate) struct Binary {
    pub(crate) width: usize,
    pub(crate) height: usize,
    pub(crate) bits: Vec<bool>,
}

/// The luminance of a part of an image, one byte per pixel.
pub(crate) struct Luminance {
    width: usize,
    height: usize,
    values: Vec<u8>,
}

fn luma_of([red, green, blue, _]: [u8; BYTES_PER_PIXEL]) -> u8 {
    let sum = u16::from(red) * RED_WEIGHT
        + u16::from(green) * GREEN_WEIGHT
        + u16::from(blue) * BLUE_WEIGHT;
    let [high, _] = sum.to_be_bytes();
    high
}

impl From<&Region<'_>> for Luminance {
    fn from(region: &Region<'_>) -> Self {
        let area = region.area();
        let (width, height) = (offset(area.width), offset(area.height));
        let mut values = Vec::with_capacity(width * height);
        for row in region.rows() {
            values.extend(row.iter().copied().map(luma_of));
        }
        Self {
            width,
            height,
            values,
        }
    }
}

impl Luminance {
    fn binary(&self, bits: Vec<bool>) -> Binary {
        Binary {
            width: self.width,
            height: self.height,
            bits,
        }
    }

    fn otsu_threshold(&self) -> u8 {
        let mut histogram = [0_u32; LEVELS];
        for &value in &self.values {
            if let Some(count) = histogram.get_mut(usize::from(value)) {
                *count += 1;
            }
        }
        let levels = || (0..=u8::MAX).zip(histogram.iter().map(|&count| f64::from(count)));
        let total_count: f64 = levels().map(|(_, count)| count).sum();
        let total_sum: f64 = levels()
            .map(|(level, count)| f64::from(level) * count)
            .sum();
        let (mut count_below, mut sum_below) = (0.0, 0.0);
        let (mut best_variance, mut best_level) = (-1.0, u8::MAX / 2);
        for (level, count) in levels() {
            count_below += count;
            sum_below += f64::from(level) * count;
            let count_above = total_count - count_below;
            let is_one_sided = count_below <= 0.0 || count_above <= 0.0;
            if is_one_sided {
                continue;
            }

            let difference = sum_below / count_below - (total_sum - sum_below) / count_above;
            let variance = count_below * count_above * difference * difference;
            let is_better = variance > best_variance;
            if is_better {
                best_variance = variance;
                best_level = level;
            }
        }
        best_level
    }

    /// Black at or below one global threshold (Otsu's): clean, evenly lit images.
    pub(crate) fn binarize_global(&self) -> Binary {
        let threshold = self.otsu_threshold();
        self.binary(
            self.values
                .iter()
                .map(|&value| value <= threshold)
                .collect(),
        )
    }

    // Wrapping sums: a window's sum fits in 32 bits even where the running total does not
    fn integral(&self) -> Vec<u32> {
        let columns = self.width + 1;
        let mut integral = vec![0_u32; columns];
        integral.reserve(columns * self.height);
        for row in self.values.chunks_exact(self.width) {
            let above = integral.len() - columns;
            integral.push(0);
            let mut row_sum = 0_u32;
            for (i_x, &value) in row.iter().enumerate() {
                row_sum = row_sum.wrapping_add(u32::from(value));
                let upper = integral.get(above + i_x + 1).copied().unwrap_or_default();
                integral.push(upper.wrapping_add(row_sum));
            }
        }
        integral
    }

    /// Black below the mean of the surrounding window: uneven lighting and gradients.
    pub(crate) fn binarize_adaptive(&self) -> Binary {
        let (width, height) = (self.width, self.height);
        let shorter = width.min(height);
        let radius =
            ((shorter + ADAPTIVE_DIVISOR / 2) / ADAPTIVE_DIVISOR).max(MINIMUM_ADAPTIVE_RADIUS);
        let columns = width + 1;
        let integral = self.integral();
        let mut bits = Vec::with_capacity(self.values.len());
        for (i_y, row) in self.values.chunks_exact(width).enumerate() {
            let top = i_y.saturating_sub(radius);
            let bottom = (i_y + radius + 1).min(height);
            let total_at = |line: usize, x: usize| {
                integral
                    .get(line * columns + x)
                    .copied()
                    .unwrap_or_default()
            };
            for (i_x, &value) in row.iter().enumerate() {
                let left = i_x.saturating_sub(radius);
                let right = (i_x + radius + 1).min(width);
                let sum = total_at(bottom, right)
                    .wrapping_sub(total_at(top, right))
                    .wrapping_sub(total_at(bottom, left))
                    .wrapping_add(total_at(top, left));
                let count = u64::try_from((right - left) * (bottom - top)).unwrap_or(u64::MAX);
                let scaled = u64::from(value)
                    .saturating_mul(count)
                    .saturating_mul(PERCENT);
                bits.push(scaled < u64::from(sum) * ADAPTIVE_PERCENT);
            }
        }
        self.binary(bits)
    }
}
