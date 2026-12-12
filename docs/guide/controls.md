# Controls and forms

## Controls

Every concrete WinUI 3 control, and every value object a property can take, is
a component in `winui-svelte/components`
A component has the properties of its
WinUI class and of every class it inherits from, as camelCase props (`isOn`,
`horizontalAlignment`), its events as `on...` props named like the DOM's, in
lowercase (`ontoggled`, `onselectionchanged`), and `bind:`
on a property that has a matching change event

[The table of every component](https://github.com/avi12/winui-svelte/blob/main/API.md#controls-winui-sveltecomponents) lists what each class adds, which props bind, whether it takes children, and links to its WinUI docs

A property that holds a control or a value object is a snippet prop, so markup
fills it the way XAML does
A brush, geometry, transform, transition,
animation, layout, command, keyboard accelerator, backdrop, icon or image
source, shadow or projection is a component, and the snippet it is written in
names the property:

```svelte
<Border>
  {#snippet background()}
    <LinearGradientBrush>
      <GradientStop color="#00e5ff" offset={0} />
      <GradientStop color="#06182b" offset={1} />
    </LinearGradientBrush>
  {/snippet}
</Border>
```

[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#writing-values-and-content-winui-sveltecomponents) has how each kind of value is written (enums, thickness, brushes, times, dates, points, images, attached properties and `ref`), the transitions an element plays, items, pages, `WebView2`, Win2D and the raw elements


## Forms

`winui-svelte/forms` submits a group of controls the way an HTML form does
(opt-in; an app that does not import it does not bundle it)

```svelte
<script lang="ts">
  import { TextBox, NumberBox, Button } from "winui-svelte/components";
  import { Form, FormField, textField, numberField, formButton } from "winui-svelte/forms";
  import { z } from "zod";

  const schema = z.object({ email: z.email(), age: z.number().min(18) });
</script>

<Form {schema} onsubmit={({ data }) => save(data)}>
  <FormField field="email" label="E-mail">
    <TextBox {@attach textField({ name: "email", required: true, type: "email" })} />
  </FormField>
  <FormField field="age" label="Age">
    <NumberBox {@attach numberField({ name: "age", required: true, min: 18 })} />
  </FormField>
  <Button {@attach formButton()}>Sign up</Button>
</Form>
```

Each control joins by an attachment named for its kind (`textField`, `numberField`, `selectField` and the rest), with HTML's constraint validation and a zod `schema`
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#forms-winui-svelteforms) has the attachments, `FormHandle` and how a form behaves; `examples/form` is the working example (`test/controls/forms.test.ts` fills it in
through UI Automation and reads back the errors and the submitted data); the
gallery's Form submission page shows it


## Media

<details>
<summary>Image sources, the <code>media</code> helpers and the media player</summary>

`Image`, `ImageBrush`, `ImageIcon`, `PathIcon`, `MediaPlayerElement` and
`MediaTransportControls` keep WinUI's names, properties and events
An image `source` is a URI, a file path, the bytes of a file, an
`SvgImageSource`, or a snippet holding `<BitmapImage>` or `<SvgImageSource>`,
as XAML writes `<Image.Source>`
`winui-svelte/media` is opt-in and adds `bitmapImageOf` and `svgImageSourceOf`
(decode options, SVG markup, `data:` URIs, bytes), and `createMediaPlayer`, a
real `MediaPlayer` with no window for audio, with its position, duration and
state as runes
SVG is an `SvgImageSource` in an `Image`, `ImageBrush` or `ImageIcon` (static
SVG: no scripts, no animation, limited CSS), or a path string in `PathIcon`;
`BitmapIcon` with `showAsMonochrome` takes its colour from `foreground`
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#media-winui-sveltemedia) has the formats WinUI decodes and the
details, and `examples/media-elements` the example

</details>


## Windows devices

Windows' own device APIs, kept under their Windows names and made reactive: a
`DeviceWatcher` that fills an `{#each}`, the mouse and keyboard Windows
sees, Bluetooth LE scanning and GATT, printers with their state, the battery,
the network, displays, audio endpoints, gamepads and sensors
Each area is an opt-in import (`winui-svelte/devices/enumeration`, `/power`, `/printers` and the rest), and works from `node.exe` with no package
identity

Every list is a keyed collection, every value a getter that re-runs when
Windows says it changed, and every watcher stops with its component
What does not work unpackaged (`MouseDevice`, the print dialog of
`PrintManager`, geolocation), the failure modes and an example for each area
are in
[`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#windows-devices-winui-sveltedevices)
