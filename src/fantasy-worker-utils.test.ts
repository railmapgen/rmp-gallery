import { describe, expect, it } from 'vitest';
import { classifyRenderError, findOrphanSaveIds, rewritePostscriptFonts } from '../scripts/fantasy-worker-helpers';

describe('fantasy-worker-helpers', () => {
    it('rewrites PostScript font names on text elements', () => {
        const input = [
            '<svg>',
            '<text font-family="GenYoMinTW-SB, HiraMinProN-W6, Vegur-Bold, Helvetica, serif">站名</text>',
            '<text font-family="MyriadPro-Semibold, Vegur-Bold, Helvetica, sans-serif">Station</text>',
            '<text font-family="MyriadPro-Semibold, sans-serif" font-weight="400">Bolded</text>',
            '<rect font-family="MyriadPro-Semibold" />',
            '</svg>',
        ].join('');

        const output = rewritePostscriptFonts(input);
        expect(output).toContain('<text font-family="源樣明體">站名</text>');
        expect(output).toContain('<text font-family="Vegur" font-weight="700">Station</text>');
        expect(output).toContain('<text font-family="Vegur" font-weight="700">Bolded</text>');
        expect(output).toContain('<rect font-family="MyriadPro-Semibold" />');
    });

    it('finds sorted unique orphan saveIds from object keys', () => {
        const keys = [
            'fantasy/12/thumbnail.webp',
            'fantasy/12/preview.webp',
            'fantasy/5/thumbnail.webp',
            'fantasy/2/preview.webp',
            'fantasy/not-a-number/thumbnail.webp',
            'other/99/preview.webp',
        ];
        expect(findOrphanSaveIds(keys, new Set([5]))).toEqual([2, 12]);
    });

    it('classifies render errors', () => {
        expect(classifyRenderError(new Error('JavaScript heap out of memory'))).toBe('OOM');
        expect(classifyRenderError(new Error('resvg timed out after 300000ms'))).toBe('TIMEOUT');
        expect(classifyRenderError(new Error('No image generated after 300 secs.'))).toBe('EXPORT');
        expect(classifyRenderError(new Error('RMT auth expired while verifying RMP_EXPORT subscription.'))).toBe(
            'EXPORT'
        );
        expect(classifyRenderError(new Error('Unexpected parse error'))).toBe('UNKNOWN');
    });
});
