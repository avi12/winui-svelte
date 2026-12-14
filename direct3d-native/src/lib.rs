//! `Direct3D` 11 for a `WinUI` `SwapChainPanel`: a surface that compiles HLSL pipelines and draws.

mod gpu;
mod panel;
mod pipeline;
mod target;
mod upload;

use napi::bindgen_prelude::{BigInt, Buffer, Float32Array};
use napi_derive::napi;

use crate::gpu::{failed, invalid, Gpu};
use crate::pipeline::{Pipeline, PipelineOptions};

/// One draw call of a frame.
#[napi(object)]
pub struct DrawCall {
    /// What `createPipeline` returned.
    pub pipeline: u32,
    /// Vertices per instance.
    pub vertex_count: u32,
    /// How many instances to draw.
    pub instance_count: u32,
    /// Interleaved vertex attributes, for a pipeline that declares any.
    pub vertices: Option<Float32Array>,
    /// The constant buffer at register `b0`.
    pub uniforms: Option<Float32Array>,
}

/// A device, its swap chain and the pipelines made on it.
#[napi]
pub struct Surface {
    state: Option<State>,
}

struct State {
    gpu: Gpu,
    pipelines: Vec<Pipeline>,
}

#[napi]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Node-API hands arguments over by value"
)]
impl Surface {
    /// Makes a device (WARP when `is_software`, or when there is no hardware one) and a swap chain.
    #[napi(constructor)]
    pub fn new(width: u32, height: u32, is_software: bool) -> napi::Result<Self> {
        let gpu = Gpu::new(width, height, is_software)?;
        Ok(Self {
            state: Some(State {
                gpu,
                pipelines: Vec::new(),
            }),
        })
    }

    /// Shows the swap chain in the panel whose COM pointer this is.
    #[napi]
    pub fn attach(&mut self, panel: BigInt) -> napi::Result<()> {
        self.state()?.gpu.attach(&panel)
    }

    /// Resizes the buffers, in physical pixels, and undoes the panel's composition scale.
    #[napi]
    pub fn resize(
        &mut self,
        width: u32,
        height: u32,
        scale_x: f64,
        scale_y: f64,
    ) -> napi::Result<()> {
        self.state()?.gpu.resize(width, height, [scale_x, scale_y])
    }

    /// Compiles the HLSL and returns the pipeline's number.
    #[napi]
    pub fn create_pipeline(&mut self, options: PipelineOptions) -> napi::Result<u32> {
        let state = self.state()?;
        let pipeline = Pipeline::new(&state.gpu.device, &options)?;
        let id = u32::try_from(state.pipelines.len()).map_err(failed)?;
        state.pipelines.push(pipeline);
        Ok(id)
    }

    /// Clears (when `clear` holds RGBA), runs the draws and presents the frame.
    #[napi]
    pub fn render(
        &mut self,
        clear: Option<Float32Array>,
        draws: Vec<DrawCall>,
    ) -> napi::Result<()> {
        let State { gpu, pipelines } = self.state()?;
        gpu.begin(clear.as_deref())?;
        for draw in &draws {
            let pipeline = usize::try_from(draw.pipeline)
                .ok()
                .and_then(|index| pipelines.get(index))
                .ok_or_else(|| invalid("no such pipeline"))?;
            gpu.draw(pipeline, draw)?;
        }
        gpu.present()
    }

    /// The last frame as RGBA bytes, row by row from the top.
    #[napi]
    pub fn read_pixels(&mut self) -> napi::Result<Buffer> {
        self.state()?.gpu.read_pixels().map(Buffer::from)
    }

    /// Takes the swap chain out of its panel and releases the device.
    #[napi]
    pub fn destroy(&mut self) {
        self.state = None;
    }

    fn state(&mut self) -> napi::Result<&mut State> {
        self.state
            .as_mut()
            .ok_or_else(|| invalid("the context was destroyed"))
    }
}
