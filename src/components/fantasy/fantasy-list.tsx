import React from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose, MdOutlineErrorOutline } from 'react-icons/md';
import { useSearchParams } from 'react-router-dom';
import {
    ActionIcon,
    Alert,
    Badge,
    Center,
    Group,
    Loader,
    NativeSelect,
    Pagination,
    SimpleGrid,
    Text,
    TextInput,
    Title,
} from '@mantine/core';
import { RMSection, RMSectionHeader } from '@railmapgen/mantine-components';
import { FantasyPage, FantasySort, fetchFantasyWorks } from './fantasy-api';
import FantasyCard from './fantasy-card';
import FantasyGuide from './fantasy-guide';

const PAGE_SIZE = 20;

const parsePage = (raw: string | null): number => {
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
};

const parseSort = (raw: string | null): FantasySort => {
    return raw === 'name' ? 'name' : 'updated';
};

export default function FantasyList() {
    const { t } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();

    const page = parsePage(searchParams.get('page'));
    const sort = parseSort(searchParams.get('sort'));
    const q = searchParams.get('q') ?? '';
    const author = searchParams.get('author') ?? '';

    const [searchInput, setSearchInput] = React.useState(q);
    const [data, setData] = React.useState<FantasyPage | null>(null);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState<string | null>(null);

    React.useEffect(() => {
        setSearchInput(q);
    }, [q]);

    const updateParams = React.useCallback(
        (updates: { page?: number; sort?: FantasySort; q?: string; author?: string }) => {
            setSearchParams(prev => {
                const next = new URLSearchParams(prev);
                next.set('tab', 'fantasy');

                if (updates.page !== undefined) {
                    if (updates.page <= 1) {
                        next.delete('page');
                    } else {
                        next.set('page', String(updates.page));
                    }
                }
                if (updates.sort !== undefined) {
                    if (updates.sort === 'updated') {
                        next.delete('sort');
                    } else {
                        next.set('sort', updates.sort);
                    }
                }
                if (updates.q !== undefined) {
                    const trimmed = updates.q.trim();
                    if (!trimmed) {
                        next.delete('q');
                    } else {
                        next.set('q', trimmed);
                    }
                }
                if (updates.author !== undefined) {
                    if (!updates.author) {
                        next.delete('author');
                    } else {
                        next.set('author', updates.author);
                    }
                }
                return next;
            });
        },
        [setSearchParams]
    );

    React.useEffect(() => {
        if (searchInput.trim() === q.trim()) {
            return;
        }
        const timer = window.setTimeout(() => {
            updateParams({ q: searchInput, page: 1 });
        }, 300);
        return () => window.clearTimeout(timer);
    }, [searchInput, q, updateParams]);

    React.useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);

        fetchFantasyWorks(
            {
                page,
                pageSize: PAGE_SIZE,
                sort,
                q: q || undefined,
                author: author || undefined,
            },
            controller.signal
        )
            .then(result => {
                setData(result);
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
    }, [page, sort, q, author, t]);

    const activeAuthorName = React.useMemo(() => {
        if (!author) return '';
        const matched = data?.works.find(work => String(work.author.id) === author);
        return matched?.author.name || `#${author}`;
    }, [author, data]);

    const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

    return (
        <RMSection>
            <RMSectionHeader>
                <Title order={2} size="h3">
                    {t('gallery.all')}
                </Title>
                <Group ml="auto">
                    <TextInput
                        label={t('gallery.filterName')}
                        value={searchInput}
                        onChange={({ currentTarget: { value } }) => setSearchInput(value)}
                    />
                    <NativeSelect
                        label={t('gallery.sortBy.label')}
                        value={sort}
                        onChange={({ currentTarget: { value } }) =>
                            updateParams({ sort: value as FantasySort, page: 1 })
                        }
                        data={[
                            { value: 'updated', label: t('gallery.sortBy.updateTime') },
                            { value: 'name', label: t('gallery.sortBy.alphabetical') },
                        ]}
                    />
                </Group>
            </RMSectionHeader>

            {author && (
                <Group mb="sm">
                    <Badge
                        variant="light"
                        rightSection={
                            <ActionIcon
                                size="xs"
                                variant="transparent"
                                aria-label={t('fantasy.clearAuthorFilter')}
                                onClick={() => updateParams({ author: '', page: 1 })}
                            >
                                <MdClose size={12} />
                            </ActionIcon>
                        }
                    >
                        {t('fantasy.filteredByAuthor', { author: activeAuthorName })}
                    </Badge>
                </Group>
            )}

            {loading ? (
                <Center py="xl">
                    <Loader />
                </Center>
            ) : error ? (
                <Alert icon={<MdOutlineErrorOutline />} color="red" title={t('Error')}>
                    {error}
                </Alert>
            ) : !data || data.works.length === 0 ? (
                <Center py="xl">
                    <Text c="dimmed">{t('fantasy.empty')}</Text>
                </Center>
            ) : (
                <>
                    <SimpleGrid cols={{ base: 1, xs: 1, sm: 2, md: 3, lg: 4, xl: 5 }}>
                        {data.works.map(work => (
                            <FantasyCard
                                key={work.id}
                                work={work}
                                onFilterAuthor={authorId => updateParams({ author: String(authorId), page: 1 })}
                            />
                        ))}
                    </SimpleGrid>
                    {data.total > data.pageSize && (
                        <Center mt="lg">
                            <Pagination
                                total={totalPages}
                                value={page}
                                onChange={nextPage => updateParams({ page: nextPage })}
                            />
                        </Center>
                    )}
                </>
            )}

            <FantasyGuide />
        </RMSection>
    );
}
