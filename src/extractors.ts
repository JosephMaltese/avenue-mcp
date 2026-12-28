import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";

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

// TODO: Implement
export function extractPowerPointText(bytes: Uint8Array): string {
    return "";
}