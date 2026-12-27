import rmgRuntime from '@railmapgen/rmg-runtime';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd } from 'react-icons/md';
import { ActionIcon, Affix, Button, Group, List, Modal, Text } from '@mantine/core';
import { OPEN_ACCOUNT_SAVES } from '../../util/constant';

export default function FantasyGuide() {
    const { t } = useTranslation();
    const [opened, setOpened] = React.useState(false);

    const handleOpenAccountSaves = () => {
        rmgRuntime.postEvent(OPEN_ACCOUNT_SAVES, undefined);
        setOpened(false);
    };

    return (
        <>
            <Affix position={{ bottom: 20, right: 20 }} zIndex={3}>
                <ActionIcon
                    aria-label={t('fantasy.publishGuide')}
                    size="xl"
                    variant="filled"
                    onClick={() => setOpened(true)}
                >
                    <MdAdd />
                </ActionIcon>
            </Affix>
            <Modal opened={opened} onClose={() => setOpened(false)} title={t('fantasy.publishGuide')}>
                <Text mb="sm">{t('fantasy.guideIntro')}</Text>
                <List type="ordered" spacing="xs" mb="md">
                    <List.Item>{t('fantasy.guideStep1')}</List.Item>
                    <List.Item>{t('fantasy.guideStep2')}</List.Item>
                    <List.Item>{t('fantasy.guideStep3')}</List.Item>
                    <List.Item>{t('fantasy.guideStep4')}</List.Item>
                </List>
                {!rmgRuntime.isStandaloneWindow() && (
                    <Group justify="flex-end">
                        <Button onClick={handleOpenAccountSaves}>{t('fantasy.openAccountSaves')}</Button>
                    </Group>
                )}
            </Modal>
        </>
    );
}
