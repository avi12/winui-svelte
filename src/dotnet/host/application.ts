import type { ElementPointers } from "#src/dotnet/loading/libraries.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { replaceApplicationCreator } from "#src/window/application/application-seam.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Application } from "#winui/microsoft/ui/xaml/Application";
import { XamlControlsResources } from "#winui/microsoft/ui/xaml/controls/XamlControlsResources";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { ResourceManager } from "#winui/microsoft/windows/application-model/resources/ResourceManager";
import {
  DynWinRtDelegate,
  DynWinRtType,
  DynWinRtValue,
  getWinappsdkResourcePriPath,
  hasPackageIdentity,
  WinGuid
} from "@microsoft/dynwinrt";
import { DynComRawOwnedComPointer, DynComRawPointer } from "@microsoft/dynwinrt/com/unsafe/raw";

const IID_INSPECTABLE = "af86e2e0-b12d-4c6a-9c5a-d7aa65101e90";
const IID_METADATA_PROVIDER = "a96251f0-2214-5d53-8746-ce99a2593cd7";
// The delegate `createXamlApplication` calls from `Application.OnLaunched`.
const IID_LAUNCHED_CALLBACK = "f81c4e72-7a18-4a30-9126-6f62b6bdac83";

function adoptPointer({ address, iid }: {
  readonly address: string;
  readonly iid: string;
}) {
  const pointer = DynComRawPointer.fromAddress(BigInt(address));
  return DynComRawOwnedComPointer.assumeTransferred(pointer, WinGuid.parse(iid)).intoManaged();
}

/** The pointers of real controls. */
export const elementPointers: ElementPointers<FrameworkElement> = {
  adopt(address) {
    return projectAs(
             adoptPointer({
      address,
      iid: IID_INSPECTABLE
    }), FrameworkElement
           );
  },
  lend(element, use) {
    const view = projectAs(element, FrameworkElement);
    try {
      const value = read(view, "_obj");
      if (!(value instanceof DynWinRtValue)) {
        throw new TypeError("The bindings no longer keep a projection's value in _obj");
      }

      use(DynComRawPointer.fromManagedBorrowed(value).address.toString());
    } finally {
      releaseProjected(view);
    }
  }
};

/**
 * What `Application.create` does, with `provider` in place of WinUI's own
 * metadata provider, and `resourcePriPath` as the resources when given.
 */
function createXamlApplication({ provider, onLaunched, resourcePriPath }: {
  readonly provider: DynWinRtValue;
  readonly onLaunched: () => void;
  readonly resourcePriPath: string | undefined;
}) {
  const state = { hasResources: false };
  const launched = DynWinRtDelegate.create(WinGuid.parse(IID_LAUNCHED_CALLBACK), [DynWinRtType.object()], () => {
    if (!state.hasResources) {
      Application.current.resources.mergedDictionaries?.append(XamlControlsResources.create());
      state.hasResources = true;
    }

    onLaunched();
  });
  DynWinRtValue.createXamlApplication(provider, launched.toValue());
  const isDefaultResolution = resourcePriPath === undefined && hasPackageIdentity();
  if (isDefaultResolution) {
    return;
  }

  const resourceManager = ResourceManager.createInstance(resourcePriPath ?? getWinappsdkResourcePriPath());
  Application.current.onResourceManagerRequested((_sender, args) => {
    args.customResourceManager = resourceManager;
  });
}

/**
 * Has `runWindow` make an Application over the host's metadata provider.
 * Returns false when the Application already exists.
 */
export function installDotnetApplication({ createProviderAddress, resourcePriPath }: {
  readonly createProviderAddress: () => string;
  readonly resourcePriPath: string | undefined;
}) {
  return replaceApplicationCreator(onLaunched => {
    createXamlApplication({
      provider: adoptPointer({
        address: createProviderAddress(),
        iid: IID_METADATA_PROVIDER
      }),
      onLaunched,
      resourcePriPath
    });
  });
}
