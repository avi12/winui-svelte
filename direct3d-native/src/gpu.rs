//! The device and the frame drawn on it.

use std::fmt::Display;

use napi::bindgen_prelude::BigInt;
use napi::{Error, Status};
use windows::Win32::Foundation::HMODULE;
use windows::Win32::Graphics::Direct3D::{
    D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP, D3D_FEATURE_LEVEL_11_0,
};
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11RasterizerState,
    D3D11_BIND_CONSTANT_BUFFER, D3D11_BIND_VERTEX_BUFFER, D3D11_CREATE_DEVICE_BGRA_SUPPORT,
    D3D11_CULL_NONE, D3D11_FILL_SOLID, D3D11_RASTERIZER_DESC, D3D11_SDK_VERSION, D3D11_VIEWPORT,
};

use crate::panel::PanelLink;
use crate::pipeline::Pipeline;
use crate::target::Target;
use crate::upload::Upload;
use crate::DrawCall;

const CHANNELS: usize = 4;

pub(crate) fn failed(error: impl Display) -> Error {
    Error::new(Status::GenericFailure, error.to_string())
}

pub(crate) fn invalid(reason: &str) -> Error {
    Error::new(Status::InvalidArg, reason)
}

pub(crate) struct Gpu {
    pub(crate) device: ID3D11Device,
    context: ID3D11DeviceContext,
    rasterizer: ID3D11RasterizerState,
    // Declared before the target so that the panel lets go of the chain first
    panel: Option<PanelLink>,
    target: Target,
    vertices: Upload,
    uniforms: Upload,
}

fn create_device(is_software: bool) -> windows::core::Result<(ID3D11Device, ID3D11DeviceContext)> {
    let driver = if is_software {
        D3D_DRIVER_TYPE_WARP
    } else {
        D3D_DRIVER_TYPE_HARDWARE
    };
    let mut device = None;
    let mut context = None;
    // SAFETY: the out parameters are valid for the call, and no adapter or module is passed
    unsafe {
        D3D11CreateDevice(
            None,
            driver,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            Some(&[D3D_FEATURE_LEVEL_11_0]),
            D3D11_SDK_VERSION,
            Some(&raw mut device),
            None,
            Some(&raw mut context),
        )?;
    }
    device.zip(context).ok_or_else(windows::core::Error::empty)
}

// WebGPU culls nothing by default, Direct3D culls back faces
fn no_culling(device: &ID3D11Device) -> napi::Result<ID3D11RasterizerState> {
    let description = D3D11_RASTERIZER_DESC {
        FillMode: D3D11_FILL_SOLID,
        CullMode: D3D11_CULL_NONE,
        DepthClipEnable: true.into(),
        ..Default::default()
    };
    let mut state = None;
    // SAFETY: the description and the out parameter are valid for the call
    unsafe { device.CreateRasterizerState(&raw const description, Some(&raw mut state)) }
        .map_err(failed)?;
    state.ok_or_else(|| failed("no rasterizer state"))
}

impl Gpu {
    pub(crate) fn new(width: u32, height: u32, is_software: bool) -> napi::Result<Self> {
        let (device, context) = create_device(is_software)
            .or_else(|_| create_device(true))
            .map_err(failed)?;
        let target = Target::new(&device, width, height)?;
        Ok(Self {
            rasterizer: no_culling(&device)?,
            vertices: Upload::new(D3D11_BIND_VERTEX_BUFFER),
            uniforms: Upload::new(D3D11_BIND_CONSTANT_BUFFER),
            device,
            context,
            target,
            panel: None,
        })
    }

    pub(crate) fn attach(&mut self, panel: &BigInt) -> napi::Result<()> {
        self.panel = None;
        self.panel = Some(PanelLink::new(panel, &self.target.chain)?);
        Ok(())
    }

    pub(crate) fn resize(&mut self, width: u32, height: u32, scale: [f64; 2]) -> napi::Result<()> {
        // SAFETY: unbinding every view releases the references that would make the resize fail
        unsafe { self.context.ClearState() };
        self.target.resize(&self.device, width, height, scale)
    }

    pub(crate) fn begin(&self, clear: Option<&[f32]>) -> napi::Result<()> {
        let viewport = D3D11_VIEWPORT {
            Width: f32::from(self.target.width),
            Height: f32::from(self.target.height),
            MaxDepth: 1.0,
            ..Default::default()
        };
        let view = &self.target.view;
        if let Some(color) = clear {
            let color: &[f32; CHANNELS] = color
                .try_into()
                .map_err(|_| invalid("a clear value has four numbers"))?;
            // SAFETY: the view belongs to this device and the color has four numbers
            unsafe { self.context.ClearRenderTargetView(view, color) };
        }
        // SAFETY: the view, state and viewport belong to this device and outlive the calls
        unsafe {
            self.context
                .OMSetRenderTargets(Some(&[Some(view.clone())]), None);
            self.context.RSSetState(&self.rasterizer);
            self.context.RSSetViewports(Some(&[viewport]));
        }
        Ok(())
    }

    pub(crate) fn draw(&mut self, pipeline: &Pipeline, draw: &DrawCall) -> napi::Result<()> {
        let has_vertices = pipeline.stride > 0;
        if has_vertices {
            self.bind_vertices(pipeline.stride, draw)?;
        }
        if let Some(uniforms) = draw.uniforms.as_deref() {
            let buffers = [self.uniforms.write(&self.device, &self.context, uniforms)?];
            // SAFETY: the buffer is a constant buffer of this device
            unsafe {
                self.context.VSSetConstantBuffers(0, Some(&buffers));
                self.context.PSSetConstantBuffers(0, Some(&buffers));
            }
        }
        pipeline.bind(&self.context);
        // SAFETY: the pipeline and the buffers it reads are bound
        unsafe {
            self.context
                .DrawInstanced(draw.vertex_count, draw.instance_count, 0, 0);
        };
        Ok(())
    }

    fn bind_vertices(&mut self, stride: u32, draw: &DrawCall) -> napi::Result<()> {
        let vertices = draw
            .vertices
            .as_deref()
            .ok_or_else(|| invalid("the pipeline takes vertices"))?;
        let needed = u64::from(draw.vertex_count) * u64::from(stride);
        let is_too_short = u64::try_from(size_of_val(vertices)).map_err(failed)? < needed;
        if is_too_short {
            return Err(invalid("fewer vertices than vertexCount asks for"));
        }
        let buffer = self.vertices.write(&self.device, &self.context, vertices)?;
        // SAFETY: one buffer, with its stride and offset, for slot zero
        unsafe {
            self.context.IASetVertexBuffers(
                0,
                1,
                Some(&raw const buffer),
                Some(&raw const stride),
                Some(&0),
            );
        }
        Ok(())
    }

    pub(crate) fn present(&self) -> napi::Result<()> {
        self.target.present(&self.context)
    }

    pub(crate) fn read_pixels(&self) -> napi::Result<Vec<u8>> {
        self.target.read_pixels(&self.device, &self.context)
    }
}
