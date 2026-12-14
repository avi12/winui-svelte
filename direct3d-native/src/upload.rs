//! A dynamic buffer that is written once per draw and grows when it has to.

use std::ptr;

use windows::Win32::Graphics::Direct3D11::{
    ID3D11Buffer, ID3D11Device, ID3D11DeviceContext, D3D11_BIND_FLAG, D3D11_BUFFER_DESC,
    D3D11_CPU_ACCESS_WRITE, D3D11_MAPPED_SUBRESOURCE, D3D11_MAP_WRITE_DISCARD, D3D11_USAGE_DYNAMIC,
};

use crate::gpu::{failed, invalid};

// A constant buffer's size is a multiple of this
const ALIGNMENT: usize = 16;

pub(crate) struct Upload {
    bind: D3D11_BIND_FLAG,
    buffer: Option<ID3D11Buffer>,
    capacity: usize,
}

impl Upload {
    pub(crate) fn new(bind: D3D11_BIND_FLAG) -> Self {
        Self {
            bind,
            buffer: None,
            capacity: 0,
        }
    }

    pub(crate) fn write(
        &mut self,
        device: &ID3D11Device,
        context: &ID3D11DeviceContext,
        values: &[f32],
    ) -> napi::Result<Option<ID3D11Buffer>> {
        let length = size_of_val(values);
        let is_empty = length == 0;
        if is_empty {
            return Err(invalid("an empty array has nothing to upload"));
        }
        let is_larger = length > self.capacity;
        if is_larger {
            let capacity = length.next_multiple_of(ALIGNMENT);
            self.buffer = Some(self.create(device, capacity)?);
            self.capacity = capacity;
        }
        let buffer = self.buffer.as_ref().ok_or_else(|| failed("no buffer"))?;
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        // SAFETY: the mapped memory holds `capacity` bytes, which is at least `length`
        unsafe {
            context
                .Map(buffer, 0, D3D11_MAP_WRITE_DISCARD, 0, Some(&raw mut mapped))
                .map_err(failed)?;
            ptr::copy_nonoverlapping(values.as_ptr(), mapped.pData.cast::<f32>(), values.len());
            context.Unmap(buffer, 0);
        }
        Ok(Some(buffer.clone()))
    }

    fn create(&self, device: &ID3D11Device, capacity: usize) -> napi::Result<ID3D11Buffer> {
        let description = D3D11_BUFFER_DESC {
            ByteWidth: u32::try_from(capacity).map_err(failed)?,
            Usage: D3D11_USAGE_DYNAMIC,
            BindFlags: u32::try_from(self.bind.0).map_err(failed)?,
            CPUAccessFlags: u32::try_from(D3D11_CPU_ACCESS_WRITE.0).map_err(failed)?,
            ..Default::default()
        };
        let mut buffer = None;
        // SAFETY: the description and the out parameter are valid for the call
        unsafe { device.CreateBuffer(&raw const description, None, Some(&raw mut buffer)) }
            .map_err(failed)?;
        buffer.ok_or_else(|| failed("no buffer"))
    }
}
