import { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import {
    classifyRenderError,
    encodePreviewWebp,
    encodeThumbnailWebp,
    findOrphanSaveIds,
    rewritePostscriptFonts,
} from './fantasy-worker-utils.ts';
import type { RenderErrorCode } from './fantasy-worker-utils.ts';
import { makeImage } from './images.ts';

interface WorkerWork {
    id: number;
    name: string;
    author: { id: number; name: string };
    s: string;
    hash: string;
    lastUpdateAt: string;
    renderedHash: string | null;
    renderError: RenderErrorCode | null;
}

interface GalleryWorksPage {
    total: number;
    page: number;
    pageSize: number;
    works: WorkerWork[];
}

class HttpError extends Error {
    status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
    }
}

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FONT_TIERS = [
    '01-primary',
    '02-noto-sans-scripts',
    '03-noto-other-regular',
    '04-emoji',
    '05-rmp-and-styles',
    '06-last-resort',
];

const requireEnv = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
};

const getPositiveIntEnv = (name: string, fallback: number): number => {
    const raw = process.env[name];
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid positive number for ${name}: ${raw}`);
    }
    return Math.floor(parsed);
};

const config = {
    rmtServer: (process.env.RMT_SERVER ?? 'https://railmapgen.org/v1').replace(/\/+$/, ''),
    workerEmail: process.env.WORKER_EMAIL ?? '',
    workerPassword: process.env.WORKER_PASSWORD ?? '',
    s3Endpoint: process.env.S3_ENDPOINT ?? '',
    s3Bucket: process.env.S3_BUCKET ?? '',
    s3AccessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    cfZoneId: process.env.CF_ZONE_ID ?? '',
    cfApiToken: process.env.CF_API_TOKEN ?? '',
    resvgBin: process.env.RESVG_BIN ?? resolve(SCRIPT_DIR, 'resvg'),
    fontsDir: process.env.FONTS_DIR ?? resolve(SCRIPT_DIR, 'fonts'),
    assetBase: (process.env.ASSET_BASE ?? 'https://gallery.railmapgen.org').replace(/\/+$/, ''),
    pollIntervalSec: getPositiveIntEnv('POLL_INTERVAL', 300),
    quietMinutes: getPositiveIntEnv('QUIET_MINUTES', 10),
    renderTimeoutSec: getPositiveIntEnv('RENDER_TIMEOUT', 300),
    canaryFile: process.env.CANARY_FILE ?? resolve(SCRIPT_DIR, 'canary', 'wenxi.json'),
};

let cachedToken: string | null = null;

const createS3Client = () =>
    new S3Client({
        endpoint: requireEnv('S3_ENDPOINT'),
        region: 'auto',
        credentials: {
            accessKeyId: requireEnv('S3_ACCESS_KEY_ID'),
            secretAccessKey: requireEnv('S3_SECRET_ACCESS_KEY'),
        },
    });

const login = async (): Promise<string> => {
    const email = requireEnv('WORKER_EMAIL');
    const password = requireEnv('WORKER_PASSWORD');
    const res = await fetch(`${config.rmtServer}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
        throw new HttpError(res.status, `Worker login failed: ${res.status} ${res.statusText}`);
    }
    const body = (await res.json()) as { tokens?: { access?: { token?: string } } };
    const token = body.tokens?.access?.token;
    if (!token) {
        throw new Error('Worker login response missing access token.');
    }
    cachedToken = token;
    return token;
};

const getAuthToken = async (): Promise<string> => {
    return cachedToken ?? (await login());
};

const adminPatchWork = async (
    saveId: number,
    payload: { renderedHash?: string | null; renderError?: RenderErrorCode | null },
    options?: { ignoreNotFound?: boolean }
): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
        const token = await getAuthToken();
        const res = await fetch(`${config.rmtServer}/gallery/admin/works/${saveId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
        });
        if (res.status === 401 && attempt === 0) {
            await login();
            continue;
        }
        if (res.status === 404 && options?.ignoreNotFound) {
            return;
        }
        if (!res.ok) {
            throw new HttpError(res.status, `PATCH work ${saveId} failed: ${res.status} ${res.statusText}`);
        }
        return;
    }
};

const fetchAllPublicWorks = async (): Promise<WorkerWork[]> => {
    const works: WorkerWork[] = [];
    const pageSize = 100;
    let page = 1;
    let total = Infinity;

    while (works.length < total) {
        const url = `${config.rmtServer}/gallery/works?sort=updated&page=${page}&pageSize=${pageSize}`;
        const res = await fetch(url);
        if (!res.ok) {
            throw new HttpError(res.status, `GET gallery works page ${page} failed: ${res.status} ${res.statusText}`);
        }
        const body = (await res.json()) as GalleryWorksPage;
        total = body.total;
        works.push(...body.works);
        if (body.works.length === 0) {
            break;
        }
        page += 1;
    }

    return works;
};

const purgeCloudflareUrls = async (urls: string[]): Promise<void> => {
    if (!config.cfZoneId || !config.cfApiToken || urls.length === 0) {
        return;
    }
    for (let i = 0; i < urls.length; i += 30) {
        const batch = urls.slice(i, i + 30);
        try {
            const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${config.cfZoneId}/purge_cache`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.cfApiToken}`,
                },
                body: JSON.stringify({ files: batch }),
            });
            if (!res.ok) {
                console.warn(`Cloudflare purge failed (${res.status} ${res.statusText}) for batch starting at ${i}`);
            }
        } catch (err) {
            console.warn('Cloudflare purge error:', err);
        }
    }
};

const runResvg = async (svgPath: string, pngPath: string, timeoutMs: number): Promise<void> => {
    const args = ['--skip-system-fonts'];
    for (const tier of FONT_TIERS) {
        args.push('--use-fonts-dir', resolve(config.fontsDir, tier));
    }
    args.push(
        '--font-family',
        'Noto Sans CJK SC',
        '--sans-serif-family',
        'Noto Sans CJK SC',
        '--serif-family',
        'Noto Serif CJK SC',
        '--monospace-family',
        'Noto Sans Mono CJK SC',
        '--background',
        'white',
        '-z',
        '2',
        svgPath,
        pngPath
    );

    await new Promise<void>((resolvePromise, rejectPromise) => {
        const child = spawn(config.resvgBin, args, {
            detached: true,
            stdio: ['ignore', 'ignore', 'pipe'],
        });
        let stderr = '';
        let timedOut = false;

        child.stderr?.on('data', chunk => {
            stderr += chunk.toString();
        });

        const timer = setTimeout(() => {
            timedOut = true;
            if (child.pid !== undefined) {
                try {
                    process.kill(-child.pid, 'SIGKILL');
                } catch {
                    // Process group already exited.
                }
            }
        }, timeoutMs);

        child.on('error', err => {
            clearTimeout(timer);
            rejectPromise(err);
        });

        child.on('close', (code, signal) => {
            clearTimeout(timer);
            if (timedOut) {
                rejectPromise(new Error(`resvg timed out after ${timeoutMs}ms`));
                return;
            }
            if (code !== 0) {
                rejectPromise(new Error(`resvg failed (code=${code}, signal=${signal}): ${stderr.trim()}`));
                return;
            }
            resolvePromise();
        });
    });
};

const renderSaveFileToWebp = async (
    saveFilePath: string,
    rmtToken: string,
    timeoutMs: number
): Promise<{ thumbnail: Buffer; preview: Buffer }> => {
    const workDir = await mkdtemp(resolve(tmpdir(), 'rmp-fantasy-render-'));
    const deadline = Date.now() + timeoutMs;
    try {
        const downloadDir = resolve(workDir, 'downloads');
        const svgPath = resolve(workDir, 'map.svg');
        const pngPath = resolve(workDir, 'map.png');

        const svgBuffer = await makeImage(saveFilePath, true, {
            downloadDir,
            timeoutMs,
            rmtToken,
        });
        const rewrittenSvg = rewritePostscriptFonts(svgBuffer.toString('utf-8'));
        await writeFile(svgPath, rewrittenSvg, 'utf-8');

        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
            throw new Error(`Render timed out after ${timeoutMs}ms`);
        }
        await runResvg(svgPath, pngPath, remainingMs);
        const pngBuffer = await readFile(pngPath);
        const [thumbnail, preview] = await Promise.all([encodeThumbnailWebp(pngBuffer), encodePreviewWebp(pngBuffer)]);
        return { thumbnail, preview };
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }
};

const runCanaryCheck = async (rmtToken: string): Promise<void> => {
    console.log(`Running canary check with ${config.canaryFile}...`);
    await renderSaveFileToWebp(config.canaryFile, rmtToken, config.renderTimeoutSec * 1000);
    console.log('Canary check passed.');
};

const isTransientNetworkOrServerError = (err: unknown): boolean => {
    if (err instanceof HttpError) {
        return err.status >= 500 || err.status === 429;
    }
    if (err instanceof TypeError) {
        return true;
    }
    if (err && typeof err === 'object' && 'code' in err) {
        const code = String((err as { code?: unknown }).code);
        return ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN'].includes(code);
    }
    return false;
};

const processWork = async (s3: S3Client, work: WorkerWork): Promise<void> => {
    const shareRes = await fetch(`${config.rmtServer}/share/${encodeURIComponent(work.s)}`);
    if (shareRes.status === 404) {
        console.log(`Skipping work ${work.id}: share ${work.s} returned 404.`);
        return;
    }
    if (!shareRes.ok) {
        throw new HttpError(shareRes.status, `GET share ${work.s} failed: ${shareRes.status} ${shareRes.statusText}`);
    }
    const rawText = await shareRes.text();
    const computedHash = createHash('sha256').update(rawText).digest('hex');
    if (computedHash !== work.hash) {
        console.log(`Skipping work ${work.id}: hash mismatch (share=${computedHash}, expected=${work.hash}).`);
        return;
    }

    const rmtToken = await getAuthToken();
    const tempDir = await mkdtemp(resolve(tmpdir(), `rmp-fantasy-${work.id}-`));
    let thumbnail: Buffer;
    let preview: Buffer;
    try {
        const savePath = resolve(tempDir, `${work.id}.json`);
        await writeFile(savePath, rawText, 'utf-8');
        const rendered = await renderSaveFileToWebp(savePath, rmtToken, config.renderTimeoutSec * 1000);
        thumbnail = rendered.thumbnail;
        preview = rendered.preview;
    } finally {
        await rm(tempDir, { recursive: true, force: true });
    }

    const bucket = requireEnv('S3_BUCKET');
    const thumbKey = `fantasy/${work.id}/thumbnail.webp`;
    const previewKey = `fantasy/${work.id}/preview.webp`;

    await s3.send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: thumbKey,
            Body: thumbnail,
            ContentType: 'image/webp',
            CacheControl: 'public, max-age=60',
        })
    );
    await s3.send(
        new PutObjectCommand({
            Bucket: bucket,
            Key: previewKey,
            Body: preview,
            ContentType: 'image/webp',
            CacheControl: 'public, max-age=60',
        })
    );

    await adminPatchWork(work.id, { renderedHash: computedHash, renderError: null });
    await purgeCloudflareUrls([`${config.assetBase}/${thumbKey}`, `${config.assetBase}/${previewKey}`]);
    console.log(`Rendered work ${work.id} (${work.name}).`);
};

const runPollRound = async (s3: S3Client): Promise<void> => {
    let works: WorkerWork[];
    try {
        works = await fetchAllPublicWorks();
    } catch (err) {
        console.error('Aborting poll round because listing public works failed:', err);
        return;
    }

    const quietMs = config.quietMinutes * 60_000;
    const now = Date.now();
    const pending = works
        .filter(
            work =>
                work.renderError === null &&
                work.renderedHash !== work.hash &&
                now - Date.parse(work.lastUpdateAt) >= quietMs
        )
        .sort((a, b) => {
            if ((a.renderedHash === null) !== (b.renderedHash === null)) {
                return a.renderedHash === null ? -1 : 1;
            }
            return Date.parse(a.lastUpdateAt) - Date.parse(b.lastUpdateAt);
        });

    console.log(`Poll round: ${works.length} public works, ${pending.length} pending render.`);

    for (const work of pending) {
        try {
            await processWork(s3, work);
        } catch (err) {
            if (isTransientNetworkOrServerError(err)) {
                console.warn(`Transient error rendering work ${work.id}; will retry next poll:`, err);
                continue;
            }

            console.error(`Render error for work ${work.id}; re-checking canary:`, err);
            try {
                const token = await getAuthToken();
                await runCanaryCheck(token);
            } catch (canaryErr) {
                console.error('Canary failed after render error; exiting worker without writing renderError:', canaryErr);
                process.exit(1);
            }

            const code = classifyRenderError(err);
            try {
                await adminPatchWork(work.id, { renderError: code });
                console.warn(`Marked work ${work.id} with renderError=${code}.`);
            } catch (patchErr) {
                console.error(`Failed to mark renderError for work ${work.id}:`, patchErr);
            }
        }
    }
};

const runGc = async (execute: boolean): Promise<void> => {
    const s3 = createS3Client();
    const bucket = requireEnv('S3_BUCKET');
    await login();

    const publicWorks = await fetchAllPublicWorks();
    const publicIds = new Set(publicWorks.map(work => work.id));

    const objectKeys: string[] = [];
    let continuationToken: string | undefined;
    do {
        const res = await s3.send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: 'fantasy/',
                ContinuationToken: continuationToken,
            })
        );
        for (const obj of res.Contents ?? []) {
            if (obj.Key) {
                objectKeys.push(obj.Key);
            }
        }
        continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);

    const orphanIds = findOrphanSaveIds(objectKeys, publicIds);
    console.log(
        `GC scan complete: ${objectKeys.length} objects, ${publicIds.size} public works, ${orphanIds.length} orphan save IDs.`
    );
    if (orphanIds.length === 0) {
        return;
    }
    console.log('Orphan save IDs:', orphanIds.join(', '));
    if (!execute) {
        console.log('Dry run only. Pass --yes to delete these orphan objects.');
        return;
    }

    const purgeUrls: string[] = [];
    for (const saveId of orphanIds) {
        const thumbKey = `fantasy/${saveId}/thumbnail.webp`;
        const previewKey = `fantasy/${saveId}/preview.webp`;
        // Clear renderedHash before deleting objects so the DB never points to deleted previews.
        await adminPatchWork(saveId, { renderedHash: null }, { ignoreNotFound: true });
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: thumbKey }));
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: previewKey }));
        purgeUrls.push(`${config.assetBase}/${thumbKey}`, `${config.assetBase}/${previewKey}`);
        console.log(`Deleted orphan objects for save ${saveId}.`);
    }

    await purgeCloudflareUrls(purgeUrls);
};

const runClearError = async (rawSaveId: string): Promise<void> => {
    const saveId = Number(rawSaveId);
    if (!Number.isInteger(saveId) || saveId <= 0) {
        throw new Error(`Invalid saveId for --clear-error: ${rawSaveId}`);
    }
    await login();
    await adminPatchWork(saveId, { renderError: null });
    console.log(`Cleared renderError for save ${saveId}.`);
};

const main = async () => {
    const args = process.argv.slice(2);
    const clearErrorIdx = args.indexOf('--clear-error');
    if (clearErrorIdx !== -1) {
        const rawSaveId = args[clearErrorIdx + 1];
        if (!rawSaveId) {
            throw new Error('Missing <saveId> argument for --clear-error.');
        }
        await runClearError(rawSaveId);
        return;
    }

    if (args.includes('--gc')) {
        await runGc(args.includes('--yes'));
        return;
    }

    const once = args.includes('--once');
    const s3 = createS3Client();
    const token = await login();
    await runCanaryCheck(token);

    if (once) {
        await runPollRound(s3);
        return;
    }

    while (true) {
        await runPollRound(s3);
        await new Promise(r => setTimeout(r, config.pollIntervalSec * 1000));
    }
};

await main();
