//! Points and rectangles.

/// A position in pixels.
#[derive(Clone, Copy)]
pub(crate) struct Point {
    pub(crate) x: f64,
    pub(crate) y: f64,
}

/// A whole-pixel rectangle.
#[derive(Clone, Copy)]
pub(crate) struct Area {
    pub(crate) x: u32,
    pub(crate) y: u32,
    pub(crate) width: u32,
    pub(crate) height: u32,
}

/// The corners of a code, clockwise from its top-left as it reads.
pub(crate) type Corners = [Point; 4];
