import { defineConfig } from "winui-svelte/config";

export default defineConfig({
  manifest: {
     name: "My App" 
  },
  window: {
     title: "My App",
     width: 480,
     height: 640 
  }
});
