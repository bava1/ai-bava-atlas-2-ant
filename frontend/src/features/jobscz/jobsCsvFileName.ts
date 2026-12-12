const prefix = "WebGrabber-JobsCZ-";
const extension = ".csv";
const maxLabelBytes = 255 - prefix.length - extension.length;
const encoder = new TextEncoder();

export function createJobsCsvFileName(queryNames: readonly string[]): string {
  const names = queryNames.map((name) => name.normalize("NFC")
    .replace(/[\s<>:"/\\|?*\u0000-\u001f-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
  ).filter(Boolean);

  // Keep whole category names where possible and count any omitted ones.
  for (let count = names.length; count > 0; count--) {
    const omitted = names.length - count;
    const label = names.slice(0, count).join("-") + (omitted ? "+" + omitted : "");
    if (encoder.encode(label).length <= maxLabelBytes) {
      return prefix + label + extension;
    }
  }

  // A single keyword can exceed the budget. Keep complete Unicode characters.
  let label = "";
  let bytes = 0;
  for (const character of names[0] ?? "") {
    bytes += encoder.encode(character).length;
    if (bytes > maxLabelBytes) break;
    label += character;
  }
  return prefix + (label.replace(/[.-]+$/, "") || "_") + extension;
}
