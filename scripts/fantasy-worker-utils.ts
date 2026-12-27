import sharp from 'sharp';
import { makeThumbnail } from './make-thumbnail.ts';

export { classifyRenderError, findOrphanSaveIds, rewritePostscriptFonts } from './fantasy-worker-helpers.ts';
export type { RenderErrorCode } from './fantasy-worker-helpers.ts';

const MAX_WEBP_DIMENSION = 16383;
const DEFAULT_MAX_PREVIEW_BYTES = 10 * 1024 * 1024;

export const encodeThumbnailWebp = async (pngBuffer: Buffer): Promise<Buffer> => {
    const thumbnailPng = await makeThumbnail(pngBuffer);
    return await sharp(thumbnailPng).webp({ quality: 85 }).toBuffer();
};

export const encodePreviewWebp = async (
    pngBuffer: Buffer,
    maxBytes = DEFAULT_MAX_PREVIEW_BYTES
): Promise<Buffer> => {
    const base = sharp(pngBuffer, { limitInputPixels: false });
    const metadata = await base.metadata();
    const originalWidth = metadata.width;
    const originalHeight = metadata.height;
    if (!originalWidth || !originalHeight) {
        throw new Error('Unable to read preview PNG dimensions.');
    }

    let width = originalWidth;
    let height = originalHeight;
    if (width > MAX_WEBP_DIMENSION || height > MAX_WEBP_DIMENSION) {
        const scale = Math.min(MAX_WEBP_DIMENSION / width, MAX_WEBP_DIMENSION / height);
        width = Math.max(1, Math.floor(width * scale));
        height = Math.max(1, Math.floor(height * scale));
    }

    const renderAt = async (w: number, h: number, quality: number): Promise<Buffer> => {
        const pipeline = sharp(pngBuffer, { limitInputPixels: false });
        if (w !== originalWidth || h !== originalHeight) {
            pipeline.resize(w, h, { fit: 'inside', withoutEnlargement: true });
        }
        return await pipeline.webp({ quality }).toBuffer();
    };

    const q90 = await renderAt(width, height, 90);
    if (q90.byteLength <= maxBytes) {
        return q90;
    }

    let buffer = await renderAt(width, height, 75);
    while (buffer.byteLength > maxBytes && (width > 1 || height > 1)) {
        const nextWidth = Math.max(1, Math.floor(width * 0.75));
        const nextHeight = Math.max(1, Math.floor(height * 0.75));
        if (nextWidth === width && nextHeight === height) {
            break;
        }
        width = nextWidth;
        height = nextHeight;
        buffer = await renderAt(width, height, 75);
    }

    if (buffer.byteLength > maxBytes) {
        throw new Error(`Preview WebP exceeds ${maxBytes} bytes even after downscaling.`);
    }
    return buffer;
};
