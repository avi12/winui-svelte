//! Exports COM's two entry points as `PRIVATE`: they are looked up by name at
//! run time and do not belong in an import library (LNK4104).

fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    for (name, symbol) in [
        ("DllGetClassObject", "winui_svelte_get_class_object"),
        ("DllCanUnloadNow", "winui_svelte_can_unload_now"),
    ] {
        println!("cargo::rustc-cdylib-link-arg=/EXPORT:{name}={symbol},PRIVATE");
    }
}
