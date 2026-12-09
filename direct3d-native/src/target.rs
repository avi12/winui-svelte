//! The swap chain, and the texture a frame is drawn into so that it can be read back.

use std::{mem, slice};

use windows::core::Interface;
use windows::Win32::Graphics::Direct3D11::{
    ID3D11Device, ID3D11DeviceContext, ID3D11RenderTargetView, ID3D11Texture2D,
    D3D11_BIND_RENDER_TARGET, D3D11_CPU_ACCESS_READ, D3D11_MAPPED_SUBRESOURCE, D3D11_MAP_READ,
    D3D11_TEXTURE2D_DESC, D3D11_USAGE_DEFAULT, D3D11_USAGE_STAGING,
};
use windows::Win32::Graphics::Dxgi::Common::{
    DXGI_ALPHA_MODE_PREMULTIPLIED, DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_FORMAT_UNKNOWN,
    DXGI_SAMPLE_DESC,
};
use windows::Win32::Graphics::Dxgi::{
    IDXGIDevice, IDXGIFactory2, IDXGISwapChain1, IDXGISwapChain2, DXGI_MATRIX_3X2_F, DXGI_PRESENT,
    DXGI_SCALING_STRETCH, DXGI_SWAP_CHAIN_DESC1, DXGI_SWAP_CHAIN_FLAG,
    DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL, DXGI_USAGE_RENDER_TARGET_OUTPUT,
};

use crate::gpu::{failed, invalid};

const BUFFERS: u32 = 2;
const BYTES_PER_PIXEL: usize = 4;
// The largest texture of feature level 11
const MAXIMUM_EDGE: u16 = 16_384;

pub(crate) struct Target {
    pub(crate) chain: IDXGISwapChain1,
    pub(crate) view: ID3D11RenderTargetView,
    pub(crate) width: u16,
    pub(crate) height: u16,
    texture: ID3D11Texture2D,
}

fn edge(value: u32) -> napi::Result<u16> {
    u16::try_from(value)
        .ok()
        .filter(|size| (1..=MAXIMUM_EDGE).contains(size))
        .ok_or_else(|| invalid("a width and height are from 1 to 16384 pixels"))
}

// The swap chain is in physical pixels, and the panel scales it by the composition scale
fn inverse(scale: f64) -> napi::Result<f32> {
    let inverted = scale.recip();
    if !(inverted.is_finite() && inverted > 0.0) {
        return Err(invalid("a scale is a positive number"));
    }
    // Rust has no checked f64 to f32 conversion, and the text of a number round-trips
    inverted.to_string().parse().map_err(failed)
}

fn description(width: u16, height: u16) -> D3D11_TEXTURE2D_DESC {
    D3D11_TEXTURE2D_DESC {
        Width: width.into(),
        Height: height.into(),
        MipLevels: 1,
        ArraySize: 1,
        Format: DXGI_FORMAT_B8G8R8A8_UNORM,
        SampleDesc: DXGI_SAMPLE_DESC {
            Count: 1,
            Quality: 0,
        },
        Usage: D3D11_USAGE_DEFAULT,
        ..Default::default()
    }
}

fn texture(
    device: &ID3D11Device,
    description: &D3D11_TEXTURE2D_DESC,
) -> napi::Result<ID3D11Texture2D> {
    let mut texture = None;
    // SAFETY: the description and the out parameter are valid for the call
    unsafe { device.CreateTexture2D(description, None, Some(&raw mut texture)) }.map_err(failed)?;
    texture.ok_or_else(|| failed("no texture"))
}

fn drawable(
    device: &ID3D11Device,
    width: u16,
    height: u16,
) -> napi::Result<(ID3D11Texture2D, ID3D11RenderTargetView)> {
    let bind = u32::try_from(D3D11_BIND_RENDER_TARGET.0).map_err(failed)?;
    let drawn = texture(
        device,
        &D3D11_TEXTURE2D_DESC {
            BindFlags: bind,
            ..description(width, height)
        },
    )?;
    let mut view = None;
    // SAFETY: the texture was made for rendering and the out parameter is valid
    unsafe { device.CreateRenderTargetView(&drawn, None, Some(&raw mut view)) }.map_err(failed)?;
    Ok((drawn, view.ok_or_else(|| failed("no render target view"))?))
}

fn swap_chain(device: &ID3D11Device, width: u16, height: u16) -> napi::Result<IDXGISwapChain1> {
    let description = DXGI_SWAP_CHAIN_DESC1 {
        Width: width.into(),
        Height: height.into(),
        Format: DXGI_FORMAT_B8G8R8A8_UNORM,
        SampleDesc: DXGI_SAMPLE_DESC {
            Count: 1,
            Quality: 0,
        },
        BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
        BufferCount: BUFFERS,
        Scaling: DXGI_SCALING_STRETCH,
        SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
        AlphaMode: DXGI_ALPHA_MODE_PREMULTIPLIED,
        ..Default::default()
    };
    let dxgi = device.cast::<IDXGIDevice>().map_err(failed)?;
    // SAFETY: the device, adapter and description are valid for the calls
    unsafe {
        dxgi.GetAdapter()
            .and_then(|adapter| adapter.GetParent::<IDXGIFactory2>())
            .and_then(|factory| {
                factory.CreateSwapChainForComposition(device, &raw const description, None)
            })
    }
    .map_err(failed)
}

impl Target {
    pub(crate) fn new(device: &ID3D11Device, width: u32, height: u32) -> napi::Result<Self> {
        let (width, height) = (edge(width)?, edge(height)?);
        let (texture, view) = drawable(device, width, height)?;
        let chain = swap_chain(device, width, height)?;
        Ok(Self {
            chain,
            view,
            width,
            height,
            texture,
        })
    }

    pub(crate) fn resize(
        &mut self,
        device: &ID3D11Device,
        width: u32,
        height: u32,
        [scale_x, scale_y]: [f64; 2],
    ) -> napi::Result<()> {
        let (width, height) = (edge(width)?, edge(height)?);
        let chain = self.chain.cast::<IDXGISwapChain2>().map_err(failed)?;
        let matrix = DXGI_MATRIX_3X2_F {
            _11: inverse(scale_x)?,
            _22: inverse(scale_y)?,
            ..Default::default()
        };
        // SAFETY: nothing refers to the chain's buffers, and the matrix outlives the call
        unsafe {
            self.chain
                .ResizeBuffers(
                    BUFFERS,
                    width.into(),
                    height.into(),
                    DXGI_FORMAT_UNKNOWN,
                    DXGI_SWAP_CHAIN_FLAG(0),
                )
                .and_then(|()| chain.SetMatrixTransform(&raw const matrix))
        }
        .map_err(failed)?;
        (self.texture, self.view) = drawable(device, width, height)?;
        (self.width, self.height) = (width, height);
        Ok(())
    }

    pub(crate) fn present(&self, context: &ID3D11DeviceContext) -> napi::Result<()> {
        // SAFETY: the back buffer has the size and format of the drawn texture
        unsafe {
            let back = self.chain.GetBuffer::<ID3D11Texture2D>(0).map_err(failed)?;
            context.CopyResource(&back, &self.texture);
            self.chain.Present(0, DXGI_PRESENT(0)).ok().map_err(failed)
        }
    }

    pub(crate) fn read_pixels(
        &self,
        device: &ID3D11Device,
        context: &ID3D11DeviceContext,
    ) -> napi::Result<Vec<u8>> {
        let access = u32::try_from(D3D11_CPU_ACCESS_READ.0).map_err(failed)?;
        let staging = texture(
            device,
            &D3D11_TEXTURE2D_DESC {
                Usage: D3D11_USAGE_STAGING,
                CPUAccessFlags: access,
                ..description(self.width, self.height)
            },
        )?;
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        // SAFETY: both textures belong to this device and match; the staging one is readable
        unsafe {
            context.CopyResource(&staging, &self.texture);
            context
                .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&raw mut mapped))
                .map_err(failed)?;
        }
        let pitch = usize::try_from(mapped.RowPitch).map_err(failed)?;
        let row = usize::from(self.width) * BYTES_PER_PIXEL;
        // SAFETY: a mapped texture holds `RowPitch` bytes for each of its rows until unmapped
        let bytes = unsafe {
            slice::from_raw_parts(mapped.pData.cast::<u8>(), pitch * usize::from(self.height))
        };
        let mut pixels: Vec<u8> = bytes
            .chunks_exact(pitch)
            .flat_map(|line| line.iter().take(row))
            .copied()
            .collect();
        // SAFETY: the texture is mapped, and `bytes` is not used past this point
        unsafe { context.Unmap(&staging, 0) };
        for pixel in pixels.as_chunks_mut::<BYTES_PER_PIXEL>().0 {
            let [blue, _, red, _] = pixel;
            mem::swap(blue, red);
        }
        Ok(pixels)
    }
}
