// https://askubuntu.com/questions/1444962/how-do-i-install-firefox-in-wsl-when-it-requires-snap-but-snap-doesnt-work

import { readdir, readFile, rm } from 'fs/promises';
import { homedir } from 'os';
import { resolve } from 'path';

import { Browser, Builder, By, Capabilities, until } from 'selenium-webdriver';
import sharp from 'sharp';

export const makeImage = async (filePath: string, svg = false) => {
    const capabilities = new Capabilities();
    capabilities.set('browserName', Browser.FIREFOX);
    // https://developer.mozilla.org/en-US/docs/Web/WebDriver/Capabilities/firefoxOptions
    capabilities.set('moz:firefoxOptions', {
        args: ['-headless'],
        // increase localStorage size to allow super big saves
        prefs: { 'dom.storage.default_quota': 102400 },
    });

    const driver = await new Builder().withCapabilities(capabilities).build();
    await driver.get('https://railmapgen.org/rmp/');

    const waitUntilNoVisibleModal = async () => {
        await driver.wait(
            async () => {
                const containers = await driver.findElements(By.css('.chakra-modal__content-container'));
                const visibleStates = await Promise.all(
                    containers.map(container => container.isDisplayed().catch(() => false))
                );
                return visibleStates.every(isVisible => !isVisible);
            },
            120000,
            'Timed out waiting for the RMP import modal to close.'
        );
    };

    const waitUntilElementReceivesClick = async (xpath: string) => {
        await driver.wait(
            async () => {
                try {
                    const element = await driver.findElement(By.xpath(xpath));
                    return Boolean(
                        await driver.executeScript(
                            `
                    const element = arguments[0];
                    const rect = element.getBoundingClientRect();
                    const x = rect.left + rect.width / 2;
                    const y = rect.top + rect.height / 2;
                    const topElement = document.elementFromPoint(x, y);
                    return topElement === element || element.contains(topElement);
                    `,
                            element
                        )
                    );
                } catch {
                    return false;
                }
            },
            120000,
            `Timed out waiting for ${xpath} to receive clicks.`
        );
        return driver.findElement(By.xpath(xpath));
    };

    const uploadMenuButtonXPath = '//*[@id="upload_project"]';
    await driver.wait(until.elementLocated(By.xpath(uploadMenuButtonXPath)), 10000);
    await driver.findElement(By.xpath(uploadMenuButtonXPath)).sendKeys(filePath);

    const confirmButtonXPath = '//*[@id="confirm_overwrite"]';
    await driver.wait(until.elementLocated(By.xpath(confirmButtonXPath)), 10000);
    await driver.findElement(By.xpath(confirmButtonXPath)).click();

    await waitUntilNoVisibleModal();

    const downloadMenuButtonXPath = '//*[@id="menu-button-download"]';
    await (await waitUntilElementReceivesClick(downloadMenuButtonXPath)).click();

    // https://stackoverflow.com/questions/75168142/how-to-choose-an-option-from-a-non-select-dropdown-menu-in-selenium-python
    const exportImageButtonXPath =
        "//button[contains(@class, 'chakra-menu__menuitem')][starts-with(@id, 'menu-list-download-menuitem-')][3]";
    await driver.findElement(By.xpath(exportImageButtonXPath)).click();

    const downloadButtonXPath = '//*[@id="download_button"]';
    await driver.wait(until.elementLocated(By.xpath(downloadButtonXPath)), 10000);

    if (svg) {
        const dropdownXpath = '//section[.//*[@id="download_button"]]//select[option[@value="svg"]]';
        await driver.findElement(By.xpath(dropdownXpath)).click();
        const option2Xpath = '//section[.//*[@id="download_button"]]//select/option[@value="svg"]';
        await driver.findElement(By.xpath(option2Xpath)).click();
    }

    const shareInfoInput = await driver.findElement(By.id('share_info'));
    if ((await shareInfoInput.isEnabled()) && !(await shareInfoInput.isSelected())) {
        await driver.findElement(By.xpath('//input[@id="share_info"]/following-sibling::span[1]')).click();
    }
    const agreeTermsInput = await driver.findElement(By.id('agree_terms'));
    if (!(await agreeTermsInput.isSelected())) {
        await driver.findElement(By.xpath('//input[@id="agree_terms"]/following-sibling::span[1]')).click();
    }

    await driver.findElement(By.xpath(downloadButtonXPath)).click();

    let retry = 0;
    while (retry < 3) {
        retry += 1;
        await new Promise(r => setTimeout(r, svg ? 5000 : 20000));
        const files = await readdir(resolve(homedir(), 'Downloads'));
        const filename = files.find(s => s.startsWith('RMP_') && s.endsWith(svg ? '.svg' : '.png'));
        if (!filename) continue;

        await driver.quit();
        const filePath = resolve(homedir(), 'Downloads', filename);
        const file = await readFile(filePath);
        // remove the time named file, city named file will be created in issuebot
        await rm(filePath);
        return file;
    }

    throw new Error('No image generated after 60 secs.');
};
