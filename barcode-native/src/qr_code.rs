//! QR codes, through rxing's port of the zxing-cpp detector.

use rxing::common::{BitMatrix, DetectorRXingResult};
use rxing::qrcode::cpp_port::decoder::Decode;
use rxing::qrcode::cpp_port::detector::{FindFinderPatterns, GenerateFinderPatternSets, SampleQR};

use crate::geometry::{Corners, Point};
use crate::luminance::Binary;

/// A decoded QR code.
pub(crate) struct QrCode {
    pub(crate) text: String,
    pub(crate) corners: Corners,
}

fn matrix_of(image: &Binary) -> Option<BitMatrix> {
    let width = u32::try_from(image.width).ok()?;
    let height = u32::try_from(image.height).ok()?;
    let mut matrix = BitMatrix::new(width, height).ok()?;
    for (y, row) in (0..height).zip(image.bits.chunks_exact(image.width)) {
        for (x, _) in (0..width).zip(row).filter(|(_, &is_black)| is_black) {
            matrix.set(x, y);
        }
    }
    Some(matrix)
}

/// rxing's own default: finder patterns of any module size count.
const ANY_MODULE_SIZE: u32 = 0;

fn scan(matrix: &BitMatrix) -> Vec<QrCode> {
    let mut patterns = FindFinderPatterns(matrix, true, ANY_MODULE_SIZE);
    let mut used = Vec::new();
    let mut found = Vec::new();
    for set in GenerateFinderPatternSets(&mut patterns) {
        let is_used = used.contains(&set.bl) || used.contains(&set.tl) || used.contains(&set.tr);
        if is_used {
            continue;
        }

        let Ok(sampled) = SampleQR(matrix, &set) else {
            continue;
        };
        let Ok(decoded) = Decode(sampled.getBits()) else {
            continue;
        };
        if !decoded.isValid() {
            continue;
        }

        used.extend([set.bl, set.tl, set.tr]);
        let &[first, second, third, fourth] = sampled.getPoints() else {
            continue;
        };
        found.push(QrCode {
            text: decoded.content().to_string(),
            corners: [first, second, third, fourth].map(|corner| Point {
                x: f64::from(corner.x),
                y: f64::from(corner.y),
            }),
        });
    }
    found
}

/// Reads upright codes, and light-on-dark ones when there are none.
pub(crate) fn detect(image: &Binary) -> Vec<QrCode> {
    let Some(mut matrix) = matrix_of(image) else {
        return Vec::new();
    };
    let upright = scan(&matrix);
    if !upright.is_empty() {
        return upright;
    }

    matrix.flip_self();
    scan(&matrix)
}
