import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";

export async function extractText(
    bytes: Uint8Array,
    contentType: string
): Promise<string> {
    const mime = contentType.split(";")[0].trim().toLowerCase();

    switch (mime) {
        case "application/pdf":
            return extractPdfText(bytes);
        case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
            return extractWordText(bytes);
        case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
            return extractPowerPointText(bytes);
        case "text/plain":
            return new TextDecoder().decode(bytes);
        default:
            throw new Error(`Unsupported file type: ${mime}`);
    }
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
    const parser = new PDFParse({ data: bytes });
    try {
        const result = await parser.getText();
        return result.text;
    } finally {
        await parser.destroy();
    }
}

export async function extractWordText(bytes: Uint8Array): Promise<string> {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return result.value;
}

export async function extractPowerPointText(bytes: Uint8Array): Promise<string> {
    const zip = await JSZip.loadAsync(bytes);

    const slides = Object.keys(zip.files)
        .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
        .sort((a, b) => {
            const slideA = Number(a.match(/slide(\d+)/)![1]);
            const slideB = Number(b.match(/slide(\d+)/)![1]);
            return slideA - slideB;
        });

    const results: string[] = [];

    for (const slide of slides) {
        const xml = await zip.file(slide)!.async("string");
        const doc = new DOMParser().parseFromString(xml, "text/xml");

        const textNodes = doc.getElementsByTagNameNS(
            "http://schemas.openxmlformats.org/drawingml/2006/main",
            "t"
        );

        const text = Array.from(textNodes)
            .map(node => node.textContent ?? "")
            .join(" ");

        results.push(text);
    }

    return results.join("\n\n");
}