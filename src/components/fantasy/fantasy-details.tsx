import rmgRuntime from '@railmapgen/rmg-runtime';
import clsx from 'clsx';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { BiImport } from 'react-icons/bi';
import {
    MdArrowBack,
    MdCheck,
    MdOutlineDelete,
    MdOutlineDownload,
    MdOutlineErrorOutline,
    MdOutlineFlag,
    MdOutlineImage,
    MdShare,
} from 'react-icons/md';
import { useNavigate, useParams } from 'react-router-dom';
import {
    Alert,
    Anchor,
    Button,
    Center,
    CopyButton,
    Group,
    Image,
    Loader,
    Modal,
    Stack,
    Text,
    Title,
} from '@mantine/core';
import { RMPage, RMPageBody } from '@railmapgen/mantine-components';
import { useRootSelector } from '../../redux';
import { downloadAs } from '../../util/utils';
import {
    FantasyWorkDetail,
    fetchFantasyWork,
    fetchSharedSaveRaw,
    getFantasyImageUrl,
    getFantasyShareUrl,
    unpublishFantasyWork,
} from './fantasy-api';
import classes from './fantasy.module.css';

const RMP_GALLERY_CHANNEL_NAME = 'RMP_GALLERY_CHANNEL';
const RMP_GALLERY_CHANNEL_EVENT = 'OPEN_TEMPLATE';
const RMP_GALLERY_CHANNEL_ACK_EVENT = 'OPEN_TEMPLATE_ACK';

export default function FantasyDetails() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { t, i18n } = useTranslation();
    const { rmtToken, userRole } = useRootSelector(state => state.app);

    const [work, setWork] = React.useState<FantasyWorkDetail | null | undefined>(undefined);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState<string | null>(null);
    const [imgFailed, setImgFailed] = React.useState(false);
    const [downloading, setDownloading] = React.useState(false);
    const [confirmOpen, setConfirmOpen] = React.useState(false);
    const [unpublishing, setUnpublishing] = React.useState(false);
    const probeCleanupRef = React.useRef<(() => void) | null>(null);

    React.useEffect(() => {
        return () => {
            probeCleanupRef.current?.();
            probeCleanupRef.current = null;
        };
    }, []);

    React.useEffect(() => {
        if (!id) {
            setWork(null);
            setLoading(false);
            return;
        }
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        setWork(undefined);
        setImgFailed(false);

        fetchFantasyWork(id, controller.signal)
            .then(result => {
                setWork(result);
            })
            .catch(err => {
                if (!controller.signal.aborted) {
                    setError(err instanceof Error ? err.message : t('fantasy.loadError'));
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [id, t]);

    const handleBack = () => {
        navigate('/?tab=fantasy');
    };

    const handleOpenInRmp = () => {
        if (!work) return;
        const shareParam = `${work.s}.org`;
        const isInRmpAppClip =
            window.parent !== window &&
            (() => {
                try {
                    return window.parent.location.pathname.startsWith('/rmp/');
                } catch {
                    return false;
                }
            })();

        if (isInRmpAppClip) {
            const channel = new BroadcastChannel(RMP_GALLERY_CHANNEL_NAME);
            channel.postMessage({ event: RMP_GALLERY_CHANNEL_EVENT, data: shareParam });
            channel.close();
            rmgRuntime.sendNotification({
                title: t('Success'),
                message: t('details.importedRmp', { name: work.name }),
                type: 'success',
                duration: 9000,
            });
            return;
        }

        probeCleanupRef.current?.();
        const channel = new BroadcastChannel(RMP_GALLERY_CHANNEL_NAME);
        const requestId = crypto.randomUUID();
        let settled = false;

        const cleanup = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            channel.close();
            if (probeCleanupRef.current === cleanup) {
                probeCleanupRef.current = null;
            }
        };

        const timer = window.setTimeout(() => {
            cleanup();
            if (rmgRuntime.isStandaloneWindow()) {
                window.open(`/rmp/?${encodeURIComponent(shareParam)}`, '_blank');
            } else {
                rmgRuntime.openApp({ appId: 'rmp', search: shareParam });
            }
        }, 300);

        probeCleanupRef.current = cleanup;
        channel.onmessage = event => {
            const payload = event.data as { event?: string; requestId?: string } | undefined;
            if (payload?.event === RMP_GALLERY_CHANNEL_ACK_EVENT && payload.requestId === requestId) {
                cleanup();
                if (!rmgRuntime.isStandaloneWindow()) {
                    rmgRuntime.openApp({ appId: 'rmp' });
                }
            }
        };
        channel.postMessage({ event: RMP_GALLERY_CHANNEL_EVENT, data: shareParam, requestId });
    };

    const handleDownload = async () => {
        if (!work) return;
        setDownloading(true);
        try {
            const rawText = await fetchSharedSaveRaw(work.s);
            const filename = `${(work.name || String(work.id)).replace(/[\\/:*?"<>|]/g, '_')}.json`;
            await downloadAs(filename, 'application/json', rawText);
        } catch (err) {
            rmgRuntime.sendNotification({
                title: t('Error'),
                message: err instanceof Error ? err.message : t('fantasy.downloadError'),
                type: 'error',
                duration: 9000,
            });
        } finally {
            setDownloading(false);
        }
    };

    const handleUnpublish = async () => {
        if (!work || !rmtToken) return;
        setUnpublishing(true);
        try {
            await unpublishFantasyWork(work.id, rmtToken);
            rmgRuntime.sendNotification({
                title: t('Success'),
                message: t('fantasy.unpublishSuccess'),
                type: 'success',
                duration: 9000,
            });
            setConfirmOpen(false);
            navigate('/?tab=fantasy');
        } catch (err) {
            rmgRuntime.sendNotification({
                title: t('Error'),
                message: err instanceof Error ? err.message : t('fantasy.unpublishError'),
                type: 'error',
                duration: 9000,
            });
        } finally {
            setUnpublishing(false);
        }
    };

    const shareUrl = work ? getFantasyShareUrl(work.id) : '';
    const reportUrl = work
        ? `https://github.com/railmapgen/rmp-gallery/issues/new?template=fantasy-report.yml&title=${encodeURIComponent(shareUrl)}`
        : '';

    return (
        <RMPage w={{ base: '100%', sm: 840 }} style={{ alignSelf: 'center' }}>
            <RMPageBody direction="column" p="md" style={{ overflowY: 'auto' }}>
                <Group mb="md">
                    <Button variant="subtle" leftSection={<MdArrowBack />} onClick={handleBack}>
                        {t('ticket.back')}
                    </Button>
                </Group>

                {loading ? (
                    <Center py="xl">
                        <Loader />
                    </Center>
                ) : error ? (
                    <Alert icon={<MdOutlineErrorOutline />} color="red" title={t('Error')}>
                        {error}
                    </Alert>
                ) : !work ? (
                    <Alert icon={<MdOutlineErrorOutline />} color="yellow" title={t('fantasy.notFoundTitle')}>
                        {t('fantasy.notFoundDesc')}
                    </Alert>
                ) : (
                    <Stack gap="md">
                        {!work.renderedHash || imgFailed ? (
                            <Stack
                                className={clsx(classes.placeholder, classes['placeholder-preview'])}
                                gap="xs"
                                align="center"
                            >
                                <MdOutlineImage size={48} />
                                <Text size="sm" c="dimmed">
                                    {t('fantasy.previewPending')}
                                </Text>
                            </Stack>
                        ) : (
                            <a href={getFantasyImageUrl(work.id, 'preview')} target="_blank" rel="noopener noreferrer">
                                <Image
                                    className={classes.preview}
                                    src={getFantasyImageUrl(work.id, 'preview')}
                                    alt={work.name}
                                    onError={() => setImgFailed(true)}
                                />
                            </a>
                        )}

                        <Title order={2}>{work.name}</Title>

                        <Group gap="md">
                            <Anchor
                                component="button"
                                type="button"
                                onClick={() => navigate(`/?tab=fantasy&author=${work.author.id}`)}
                            >
                                {work.author.name || `#${work.author.id}`}
                            </Anchor>
                            <Text size="sm" c="dimmed">
                                {new Date(work.lastUpdateAt).toLocaleDateString(i18n.resolvedLanguage)}
                            </Text>
                        </Group>

                        {work.intro && <Text style={{ whiteSpace: 'pre-wrap' }}>{work.intro}</Text>}

                        <Group gap="sm" wrap="wrap">
                            <Button leftSection={<BiImport />} onClick={handleOpenInRmp}>
                                {t('fantasy.openInRmp')}
                            </Button>
                            <Button
                                variant="default"
                                leftSection={<MdOutlineDownload />}
                                loading={downloading}
                                onClick={handleDownload}
                            >
                                {t('details.download')}
                            </Button>
                            <CopyButton value={shareUrl}>
                                {({ copied, copy }) => (
                                    <Button
                                        variant={copied ? 'filled' : 'default'}
                                        color={copied ? 'green' : undefined}
                                        leftSection={copied ? <MdCheck /> : <MdShare />}
                                        onClick={copy}
                                    >
                                        {copied ? t('Link copied.') : t('fantasy.copyShareUrl')}
                                    </Button>
                                )}
                            </CopyButton>
                            <Button
                                component="a"
                                variant="default"
                                leftSection={<MdOutlineFlag />}
                                href={reportUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {t('fantasy.report')}
                            </Button>
                            {userRole === 'ADMIN' && (
                                <Button
                                    color="red"
                                    variant="light"
                                    leftSection={<MdOutlineDelete />}
                                    onClick={() => setConfirmOpen(true)}
                                >
                                    {t('fantasy.unpublish')}
                                </Button>
                            )}
                        </Group>

                        <Modal
                            opened={confirmOpen}
                            onClose={() => setConfirmOpen(false)}
                            title={t('fantasy.unpublish')}
                        >
                            <Text mb="md">{t('fantasy.unpublishConfirm', { name: work.name })}</Text>
                            <Group justify="flex-end" gap="sm">
                                <Button variant="default" onClick={() => setConfirmOpen(false)}>
                                    {t('fantasy.cancel')}
                                </Button>
                                <Button color="red" loading={unpublishing} onClick={handleUnpublish}>
                                    {t('fantasy.unpublish')}
                                </Button>
                            </Group>
                        </Modal>
                    </Stack>
                )}
            </RMPageBody>
        </RMPage>
    );
}
