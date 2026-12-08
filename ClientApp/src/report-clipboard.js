export function copySocialReportImage(data, { clipboard = navigator.clipboard, Item = globalThis.ClipboardItem,
  render = snapshot => import("./social-report.js").then(module => module.createSocialReport(snapshot)) } = {}) {
  if (!clipboard?.write || !Item) throw new Error("El navegador no permite copiar im\u00e1genes. Abre el sitio por HTTPS y revisa el permiso del portapapeles.");
  // Register the PNG promise during the click, before fonts, logo or canvas await.
  const image = Promise.resolve().then(() => render(data));
  image.catch(() => {});
  return clipboard.write([new Item({ "image/png": image })]);
}
