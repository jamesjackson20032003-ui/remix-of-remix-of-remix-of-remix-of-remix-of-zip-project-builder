// Run with: bun scripts/export-html.ts (browser export, not the server build).
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const origin = "https://id-preview--4c6d9661-5c3a-4028-a1de-5bf6a35977ae.lovable.app";
const atlantic = `data:image/jpeg;base64,${Buffer.from(await Bun.file(resolve(root, "public/maps/atlantic.jpg")).arrayBuffer()).toString("base64")}`;
const compiled = await compile(await Bun.file(resolve(root, "src/styles.css")).text(), {
  base: resolve(root, "src"), onDependency: () => {},
});
const scanner = new Scanner({ sources: [{ base: resolve(root, "src"), pattern: "**/*.{ts,tsx}", negated: false }] });
const css = compiled.build(scanner.scan());
const result = await Bun.build({
  entrypoints: [resolve(root, "src/standalone.tsx")], target: "browser",
  format: "iife", splitting: false, minify: true,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [{ name: "standalone-assets", setup(build) {
    build.onLoad({ filter: /\/scenarios\.ts$/ }, async ({ path }) => ({
      contents: (await Bun.file(path).text()).replace('"/maps/atlantic.jpg"', JSON.stringify(atlantic)), loader: "ts",
    }));
    build.onLoad({ filter: /openfrontFlags\.data\.ts$/ }, async ({ path }) => ({
      contents: (await Bun.file(path).text()).replace('"/__l5e/assets-v1/"', JSON.stringify(new URL("/__l5e/assets-v1/", origin).href)), loader: "ts",
    }));
    build.onLoad({ filter: /\.asset\.json$/ }, async ({ path }) => {
      const asset = await Bun.file(path).json();
      return { contents: JSON.stringify({ ...asset, url: new URL(asset.url, origin).href }), loader: "json" };
    });
  } }],
});
if (!result.success) throw new Error(result.logs.map(String).join("\n"));
const javascript = (await result.outputs[0].text()).replace(/<\/script/gi, "<\\/script");
const fontResponse = await fetch("https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;500;600;700&display=swap");
if (!fontResponse.ok) throw new Error(`Font stylesheet: ${fontResponse.status}`);
let fontCss = await fontResponse.text();
for (const url of new Set([...fontCss.matchAll(/url\((https:[^)]+)\)/g)].map((match) => match[1]))) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Font download: ${response.status}`);
  const type = response.headers.get("content-type") ?? "font/woff2";
  fontCss = fontCss.replaceAll(url, `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`);
}
const html = `<!doctype html>
<html lang="en" class="dark"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Landgrab — Historical conquest game</title>
<meta name="description" content="Command shifting front lines across Atlantic and historical war scenarios.">
<meta property="og:title" content="Landgrab — Historical conquest game">
<meta property="og:description" content="Command shifting front lines across Atlantic and historical war scenarios.">
<meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
<!-- Same Game and styles as the preview. Game code, local maps and fonts are embedded.
     Historical snapshots and optional soundtracks still require internet.
     Regenerate with: bun scripts/export-html.ts -->
<style>${fontCss}\n${css}</style></head>
<body><div id="root"></div><script>${javascript}</script></body></html>`;
await Bun.write(resolve(root, "public/landgrab.html"), html);
console.log(`Created public/landgrab.html (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB)`);