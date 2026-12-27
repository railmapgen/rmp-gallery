import clsx from 'clsx';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { MdOutlineImage } from 'react-icons/md';
import { useNavigate } from 'react-router-dom';
import { Anchor, Card, Group, Image, Stack, Text, Title } from '@mantine/core';
import { FantasyWorkSummary, getFantasyImageUrl } from './fantasy-api';
import classes from './fantasy.module.css';

interface FantasyCardProps {
    work: FantasyWorkSummary;
    onFilterAuthor: (authorId: number) => void;
}

export default function FantasyCard({ work, onFilterAuthor }: FantasyCardProps) {
    const navigate = useNavigate();
    const { t, i18n } = useTranslation();
    const [imgFailed, setImgFailed] = React.useState(false);

    React.useEffect(() => {
        setImgFailed(false);
    }, [work.id, work.renderedHash]);

    const showPlaceholder = !work.renderedHash || imgFailed;
    const authorLabel = work.author.name || `#${work.author.id}`;
    const updatedLabel = new Date(work.lastUpdateAt).toLocaleDateString(i18n.resolvedLanguage);

    const handleOpenDetails = () => {
        navigate(`/fantasy/${work.id}`);
    };

    return (
        <Card className={classes.card} withBorder onClick={handleOpenDetails} data-testid={`fantasy-card-${work.id}`}>
            <Card.Section>
                {showPlaceholder ? (
                    <Stack className={clsx(classes.placeholder, classes['placeholder-square'])} gap="xs" align="center">
                        <MdOutlineImage size={36} />
                        <Text size="sm" c="dimmed">
                            {t('fantasy.previewPending')}
                        </Text>
                    </Stack>
                ) : (
                    <Image
                        className={classes.thumbnail}
                        loading="lazy"
                        src={getFantasyImageUrl(work.id, 'thumbnail')}
                        alt={work.name}
                        onError={() => setImgFailed(true)}
                    />
                )}
            </Card.Section>

            <Title order={3} size="h4" mt="md" mb="xs" className={classes['card-title']}>
                {work.name}
            </Title>

            <Group justify="space-between" gap="xs" wrap="nowrap">
                <Anchor
                    component="button"
                    type="button"
                    size="sm"
                    onClick={e => {
                        e.stopPropagation();
                        onFilterAuthor(work.author.id);
                    }}
                >
                    {authorLabel}
                </Anchor>
                <Text size="xs" c="dimmed">
                    {updatedLabel}
                </Text>
            </Group>
        </Card>
    );
}
