// `import text from "./notes.txt" with { type: "text" }` for the files that are usually read as text. TypeScript goes by
// a file's extension and not by the attribute, so an app that imports another kind declares it the same way.
declare module "*.csv" {
  const text: string;
  export default text;
}

declare module "*.glsl" {
  const text: string;
  export default text;
}

declare module "*.hlsl" {
  const text: string;
  export default text;
}

declare module "*.html" {
  const text: string;
  export default text;
}

declare module "*.md" {
  const text: string;
  export default text;
}

declare module "*.sql" {
  const text: string;
  export default text;
}

declare module "*.svg" {
  const text: string;
  export default text;
}

declare module "*.txt" {
  const text: string;
  export default text;
}

declare module "*.xaml" {
  const text: string;
  export default text;
}

declare module "*.xml" {
  const text: string;
  export default text;
}
