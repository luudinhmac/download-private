// Local outline symbols for interface controls; no third-party brand imitation.
const paths: Record<string, string> = {
  library: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  download: "M12 3v12 m-5-5 5 5 5-5 M5 16v5h14v-5",
  history: "M3 12a9 9 0 1 0 2.6-6.4 M3 3v6h6 M12 7v5l3 2",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
  search: "M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15 M16 16l5 5",
  refresh: "M20 7a9 9 0 0 0-15-1 M4 17a9 9 0 0 0 15 1 M20 2v6h-6 M4 22v-6h6",
  external: "M14 3h7v7 M21 3 10 14 M10 3H3v18h18v-7",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  image: "M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5 M8 7h.01",
  video: "M4 3h16v18H4z M9 8l7 4-7 4z",
  audio:
    "M9 18V5l12-2v13 M9 6l12-2 M9 18a3 3 0 1 1-3-3h3 M21 16a3 3 0 1 1-3-3h3",
  close: "m6 6 12 12 M6 18 18 6",
  check: "m5 12 4 4L19 6",
  chevron: "m9 5 7 7-7 7",
  folder: "M3 6h7l2 2h9v12H3z",
  moon: "M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11",
  scan: "M8 3H3v5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M7 12h10",
  play: "m8 5 11 7-11 7z",
};
export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name] || paths.image || "");
  svg.append(path);
  return svg;
}
export function installIcons() {
  for (const node of document.querySelectorAll<HTMLElement>("[data-icon]")) {
    node.replaceChildren(icon(node.dataset.icon || ""));
  }
}
