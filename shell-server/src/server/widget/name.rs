//! A runtime class name for a `#[implement]` object. A metadata proxy is made
//! only for an object that reports a name from the metadata; `#[interface]`
//! leaves names empty, and `#[implement]` takes the name of the first interface
//! listed, so a carrier of the name is listed first.

/// Declares `$carrier` and `$vtable`, reporting `$name`; `$id` is any unused id.
macro_rules! named {
    ($carrier:ident, $vtable:ident, $id:literal, $name:literal) => {
        #[derive(Clone)]
        #[repr(transparent)]
        pub(crate) struct $carrier(windows::core::IUnknown);

        // SAFETY: a transparent COM pointer whose vtable is `$vtable`
        unsafe impl windows::core::Interface for $carrier {
            type Vtable = $vtable;
            const IID: windows::core::GUID = windows::core::GUID::from_u128($id);
        }

        impl windows::core::RuntimeName for $carrier {
            const NAME: &'static str = $name;
        }

        /// Nothing but the `IInspectable` slots.
        #[repr(C)]
        pub(crate) struct $vtable {
            base: windows::core::IInspectable_Vtbl,
        }

        impl $vtable {
            pub(crate) const fn new<Identity: windows::core::IUnknownImpl, const OFFSET: isize>(
            ) -> Self {
                Self {
                    base: windows::core::IInspectable_Vtbl::new::<Identity, $carrier, OFFSET>(),
                }
            }

            pub(crate) fn matches(iid: &windows::core::GUID) -> bool {
                *iid == <$carrier as windows::core::Interface>::IID
            }
        }
    };
}

pub(crate) use named;
