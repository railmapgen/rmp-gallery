export type RenderErrorCode = 'OOM' | 'TIMEOUT' | 'EXPORT' | 'UNKNOWN';

const FONT_FAMILY_ATTR_REGEX = /(\bfont-family=)(["'])([^"']*)\2/;
const FONT_WEIGHT_ATTR_REGEX = /(\bfont-weight=)(["'])([^"']*)\2/;
const ORPHAN_OBJECT_KEY_REGEX = /^fantasy\/([0-9]+)\/(thumbnail|preview)\.webp$/;

/**
 * Rewrite PostScript font-family names emitted by RMP into names resolvable by resvg.
 */
export const rewritePostscriptFonts = (svg: string): string => {
    return svg.replace(/<text\b([^>]*)>/g, (fullMatch, attrs: string) => {
        const familyMatch = attrs.match(FONT_FAMILY_ATTR_REGEX);
        if (!familyMatch) {
            return fullMatch;
        }
        const familyValue = familyMatch[3];
        if (familyValue.includes('GenYoMinTW-SB')) {
            const updatedAttrs = attrs.replace(FONT_FAMILY_ATTR_REGEX, `$1$2源樣明體$2`);
            return `<text${updatedAttrs}>`;
        }
        if (familyValue.includes('MyriadPro-Semibold')) {
            let updatedAttrs = attrs.replace(FONT_FAMILY_ATTR_REGEX, `$1$2Vegur$2`);
            if (FONT_WEIGHT_ATTR_REGEX.test(updatedAttrs)) {
                updatedAttrs = updatedAttrs.replace(FONT_WEIGHT_ATTR_REGEX, `$1$2700$2`);
            } else {
                const selfClosing = updatedAttrs.endsWith('/');
                if (selfClosing) {
                    updatedAttrs = `${updatedAttrs.slice(0, -1)} font-weight="700" /`;
                } else {
                    updatedAttrs = `${updatedAttrs} font-weight="700"`;
                }
            }
            return `<text${updatedAttrs}>`;
        }
        return fullMatch;
    });
};

export const findOrphanSaveIds = (objectKeys: string[], publicSaveIds: Set<number>): number[] => {
    const orphans = new Set<number>();
    for (const key of objectKeys) {
        const match = key.match(ORPHAN_OBJECT_KEY_REGEX);
        if (!match) continue;
        const saveId = Number(match[1]);
        if (!Number.isSafeInteger(saveId) || publicSaveIds.has(saveId)) continue;
        orphans.add(saveId);
    }
    return Array.from(orphans).sort((a, b) => a - b);
};

export const classifyRenderError = (err: unknown): RenderErrorCode => {
    const message = err instanceof Error ? `${err.name} ${err.message}` : String(err);
    const lower = message.toLowerCase();

    if (
        lower.includes('out of memory') ||
        lower.includes('oom') ||
        lower.includes('enomem') ||
        lower.includes('allocation failed') ||
        lower.includes('pixel limit') ||
        lower.includes('exceeds max')
    ) {
        return 'OOM';
    }
    if (lower.includes('timed out') || lower.includes('timeout') || lower.includes('etimedout')) {
        return 'TIMEOUT';
    }
    if (
        lower.includes('selenium') ||
        lower.includes('webdriver') ||
        lower.includes('geckodriver') ||
        lower.includes('rmp_export') ||
        lower.includes('rmt auth expired') ||
        lower.includes('no image generated') ||
        lower.includes('export')
    ) {
        return 'EXPORT';
    }
    return 'UNKNOWN';
};
