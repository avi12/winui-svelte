import { Application } from "#winui/microsoft/ui/xaml/Application";
import { XamlControlsResources } from "#winui/microsoft/ui/xaml/controls/XamlControlsResources";
import { XamlControlsXamlMetaDataProvider } from "#winui/microsoft/ui/xaml/xaml-type-info/XamlControlsXamlMetaDataProvider";

/**
 * `Application.create` for an app that ships its runtime: that one asks the
 * installed runtime for its resources, where these are the `resources.pri`
 * beside the executable, which WinUI reads by itself.
 */
export function createSelfContainedApplication(onLaunched: () => void) {
  Application.createWithMetadataProvider(XamlControlsXamlMetaDataProvider.create(), () => {
    Application.current.resources.mergedDictionaries?.append(XamlControlsResources.create());
    onLaunched();
  });
}
