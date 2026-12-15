import { textLines } from "./espelho";

/** Browser-only: reads the text of a PDF with pdf.js (loaded on demand so it never reaches the server render). */
export async function pdfText(file: File): Promise<string> {
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    lines.push(...textLines(content.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: Number(it.transform[4]), y: Number(it.transform[5]) }] : []))));
  }
  return lines.join("\n");
}
