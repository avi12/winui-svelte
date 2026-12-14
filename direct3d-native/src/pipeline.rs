//! The shaders and fixed state of one kind of draw.

use std::ffi::{c_void, CStr, CString};
use std::slice;

use napi_derive::napi;
use windows::core::{s, PCSTR};
use windows::Win32::Graphics::Direct3D::Fxc::D3DCompile;
use windows::Win32::Graphics::Direct3D::{
    ID3DBlob, D3D_PRIMITIVE_TOPOLOGY, D3D_PRIMITIVE_TOPOLOGY_LINELIST,
    D3D_PRIMITIVE_TOPOLOGY_LINESTRIP, D3D_PRIMITIVE_TOPOLOGY_POINTLIST,
    D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST, D3D_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP,
};
use windows::Win32::Graphics::Direct3D11::{
    ID3D11BlendState, ID3D11Device, ID3D11DeviceContext, ID3D11InputLayout, ID3D11PixelShader,
    ID3D11VertexShader, D3D11_BLEND_DESC, D3D11_BLEND_INV_SRC_ALPHA, D3D11_BLEND_ONE,
    D3D11_BLEND_OP_ADD, D3D11_COLOR_WRITE_ENABLE_ALL, D3D11_INPUT_ELEMENT_DESC,
    D3D11_INPUT_PER_VERTEX_DATA, D3D11_RENDER_TARGET_BLEND_DESC,
};
use windows::Win32::Graphics::Dxgi::Common::{
    DXGI_FORMAT, DXGI_FORMAT_R32G32B32A32_FLOAT, DXGI_FORMAT_R32G32B32_FLOAT,
    DXGI_FORMAT_R32G32_FLOAT, DXGI_FORMAT_R32_FLOAT,
};

use crate::gpu::{failed, invalid};

const BYTES_PER_NUMBER: u32 = 4;

/// How vertices make shapes, with WebGPU's names.
#[napi(string_enum = "kebab-case")]
pub enum Topology {
    /// Every vertex is a point.
    PointList,
    /// Every two vertices are a line.
    LineList,
    /// A line through all the vertices.
    LineStrip,
    /// Every three vertices are a triangle.
    TriangleList,
    /// Each vertex after the second makes a triangle.
    TriangleStrip,
}

/// What a pipeline is made from.
#[napi(object)]
pub struct PipelineOptions {
    /// HLSL holding both entry points.
    pub code: String,
    /// The vertex shader's function.
    pub vertex_entry_point: String,
    /// The pixel shader's function.
    pub fragment_entry_point: String,
    /// How vertices make shapes.
    pub topology: Topology,
    /// How many numbers each vertex attribute has, in `ATTRIB0`, `ATTRIB1` order.
    pub attributes: Vec<u32>,
    /// Whether premultiplied colors are blended over what is already drawn.
    #[napi(js_name = "blend")]
    pub is_blend: bool,
}

pub(crate) struct Pipeline {
    pub(crate) stride: u32,
    topology: D3D_PRIMITIVE_TOPOLOGY,
    vertex: ID3D11VertexShader,
    fragment: ID3D11PixelShader,
    layout: Option<ID3D11InputLayout>,
    blend: Option<ID3D11BlendState>,
}

fn bytes_of(blob: &ID3DBlob) -> &[u8] {
    // SAFETY: a blob owns `GetBufferSize` bytes at `GetBufferPointer` for as long as it lives
    unsafe {
        slice::from_raw_parts(
            blob.GetBufferPointer().cast_const().cast(),
            blob.GetBufferSize(),
        )
    }
}

fn compile(code: &str, entry_point: &str, profile: PCSTR) -> napi::Result<ID3DBlob> {
    let entry = CString::new(entry_point).map_err(|_| invalid("an entry point is a name"))?;
    let mut blob = None;
    let mut errors = None;
    // SAFETY: the source and the names outlive the call, and the out parameters are valid
    let result = unsafe {
        D3DCompile(
            code.as_ptr().cast::<c_void>(),
            code.len(),
            PCSTR::null(),
            None,
            None,
            PCSTR(entry.as_ptr().cast()),
            profile,
            0,
            0,
            &raw mut blob,
            Some(&raw mut errors),
        )
    };
    if let Err(error) = result {
        let message = errors
            .as_ref()
            .and_then(|text| CStr::from_bytes_until_nul(bytes_of(text)).ok());
        return Err(match message {
            Some(text) => failed(text.to_string_lossy()),
            None => failed(error),
        });
    }
    blob.ok_or_else(|| failed("no shader"))
}

// Indexed by how many numbers an attribute has, less one
const FLOAT_FORMATS: &[DXGI_FORMAT] = &[
    DXGI_FORMAT_R32_FLOAT,
    DXGI_FORMAT_R32G32_FLOAT,
    DXGI_FORMAT_R32G32B32_FLOAT,
    DXGI_FORMAT_R32G32B32A32_FLOAT,
];

fn format_of(numbers: u32) -> napi::Result<DXGI_FORMAT> {
    let index = numbers
        .checked_sub(1)
        .and_then(|zero_based| usize::try_from(zero_based).ok());
    index
        .and_then(|found| FLOAT_FORMATS.get(found))
        .copied()
        .ok_or_else(|| invalid("a vertex attribute has one to four numbers"))
}

fn input_layout(
    device: &ID3D11Device,
    attributes: &[u32],
    shader: &[u8],
) -> napi::Result<(u32, Option<ID3D11InputLayout>)> {
    let mut stride = 0;
    let mut elements = Vec::with_capacity(attributes.len());
    for (location, &numbers) in (0..).zip(attributes) {
        elements.push(D3D11_INPUT_ELEMENT_DESC {
            SemanticName: s!("ATTRIB"),
            SemanticIndex: location,
            Format: format_of(numbers)?,
            AlignedByteOffset: stride,
            InputSlotClass: D3D11_INPUT_PER_VERTEX_DATA,
            ..Default::default()
        });
        stride += numbers * BYTES_PER_NUMBER;
    }
    if elements.is_empty() {
        return Ok((stride, None));
    }
    let mut layout = None;
    // SAFETY: the elements, the shader's bytes and the out parameter are valid for the call
    unsafe { device.CreateInputLayout(&elements, shader, Some(&raw mut layout)) }
        .map_err(failed)?;
    Ok((stride, layout))
}

fn premultiplied_blend(device: &ID3D11Device) -> napi::Result<Option<ID3D11BlendState>> {
    let target = D3D11_RENDER_TARGET_BLEND_DESC {
        BlendEnable: true.into(),
        SrcBlend: D3D11_BLEND_ONE,
        DestBlend: D3D11_BLEND_INV_SRC_ALPHA,
        BlendOp: D3D11_BLEND_OP_ADD,
        SrcBlendAlpha: D3D11_BLEND_ONE,
        DestBlendAlpha: D3D11_BLEND_INV_SRC_ALPHA,
        BlendOpAlpha: D3D11_BLEND_OP_ADD,
        RenderTargetWriteMask: u8::try_from(D3D11_COLOR_WRITE_ENABLE_ALL.0).map_err(failed)?,
    };
    let mut description = D3D11_BLEND_DESC::default();
    if let Some(first) = description.RenderTarget.first_mut() {
        *first = target;
    }
    let mut state = None;
    // SAFETY: the description and the out parameter are valid for the call
    unsafe { device.CreateBlendState(&raw const description, Some(&raw mut state)) }
        .map_err(failed)?;
    Ok(state)
}

fn shaders(
    device: &ID3D11Device,
    vertex_code: &[u8],
    fragment_code: &[u8],
) -> napi::Result<(ID3D11VertexShader, ID3D11PixelShader)> {
    let mut vertex = None;
    let mut fragment = None;
    // SAFETY: both are compiled shaders of the stage they are made into
    unsafe {
        device
            .CreateVertexShader(vertex_code, None, Some(&raw mut vertex))
            .and_then(|()| device.CreatePixelShader(fragment_code, None, Some(&raw mut fragment)))
    }
    .map_err(failed)?;
    vertex.zip(fragment).ok_or_else(|| failed("no shader"))
}

impl Pipeline {
    pub(crate) fn new(device: &ID3D11Device, options: &PipelineOptions) -> napi::Result<Self> {
        let vertex_code = compile(&options.code, &options.vertex_entry_point, s!("vs_5_0"))?;
        let fragment_code = compile(&options.code, &options.fragment_entry_point, s!("ps_5_0"))?;
        let (vertex, fragment) = shaders(device, bytes_of(&vertex_code), bytes_of(&fragment_code))?;
        let (stride, layout) = input_layout(device, &options.attributes, bytes_of(&vertex_code))?;
        let topology = match options.topology {
            Topology::PointList => D3D_PRIMITIVE_TOPOLOGY_POINTLIST,
            Topology::LineList => D3D_PRIMITIVE_TOPOLOGY_LINELIST,
            Topology::LineStrip => D3D_PRIMITIVE_TOPOLOGY_LINESTRIP,
            Topology::TriangleList => D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST,
            Topology::TriangleStrip => D3D_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP,
        };
        let blend = if options.is_blend {
            premultiplied_blend(device)?
        } else {
            None
        };
        Ok(Self {
            stride,
            topology,
            vertex,
            fragment,
            layout,
            blend,
        })
    }

    pub(crate) fn bind(&self, context: &ID3D11DeviceContext) {
        // SAFETY: every object belongs to the device of this context
        unsafe {
            context.IASetPrimitiveTopology(self.topology);
            context.IASetInputLayout(self.layout.as_ref());
            context.VSSetShader(&self.vertex, None);
            context.PSSetShader(&self.fragment, None);
            context.OMSetBlendState(self.blend.as_ref(), None, u32::MAX);
        }
    }
}
