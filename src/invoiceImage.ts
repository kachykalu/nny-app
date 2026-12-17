// Turns an invoice into a PNG picture, laid out at full invoice width (800px)
// whatever the screen size, using fonts bundled with the app.
import { toBlob } from "html-to-image";
import anton from "@fontsource/anton/files/anton-latin-400-normal.woff2?url";
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import inter500 from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";
import inter600 from "@fontsource/inter/files/inter-latin-600-normal.woff2?url";
import inter700 from "@fontsource/inter/files/inter-latin-700-normal.woff2?url";
import type { Invoice, Settings } from "../shared/model";
import { invoicePage } from "../worker/invoicePage";

let fontCss: Promise<string> | null = null;

async function dataUrl(url: string) {
  const blob = await (await fetch(url)).blob();
  return await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

/** @font-face rules with the font files inlined, so the picture never depends on the network. */
function fonts() {
  if (!fontCss) {
    fontCss = Promise.all([
      dataUrl(anton).then((u) => `@font-face{font-family:Anton;font-weight:400;src:url(${u}) format("woff2")}`),
      ...([[400, inter400], [500, inter500], [600, inter600], [700, inter700]] as const).map(([w, f]) =>
        dataUrl(f).then((u) => `@font-face{font-family:Inter;font-weight:${w};src:url(${u}) format("woff2")}`),
      ),
    ]).then((rules) => rules.join("\n"));
    fontCss.catch(() => (fontCss = null));
  }
  return fontCss;
}

export async function invoiceImage(v: Invoice, s: Settings): Promise<Blob> {
  const css = await fonts();
  const html = invoicePage(v, s, true)
    .replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g, "")
    .replace("<style>", `<style>${css}\n`);

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:1400px;border:0;opacity:0;pointer-events:none";
  frame.srcdoc = html;
  document.body.appendChild(frame);
  try {
    await new Promise<void>((resolve) => (frame.onload = () => resolve()));
    const doc = frame.contentDocument!;
    await doc.fonts.ready;
    const node = doc.querySelector("main") as HTMLElement;
    const blob = await toBlob(node, {
      pixelRatio: 2,
      backgroundColor: "#ffffff",
      width: 800,
      height: node.scrollHeight,
      fontEmbedCSS: css,
      cacheBust: false,
    });
    if (!blob) throw new Error("empty");
    return blob;
  } catch {
    throw new Error("Couldn’t make the image. Try again, or use PDF / Print.");
  } finally {
    frame.remove();
  }
}
