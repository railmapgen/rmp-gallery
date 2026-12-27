// https://askubuntu.com/questions/1444962/how-do-i-install-firefox-in-wsl-when-it-requires-snap-but-snap-doesnt-work

import { mkdir, readdir, readFile, rm } from 'fs/promises';
import { homedir } from 'os';
import { resolve } from 'path';

import { Browser, Builder, By, Capabilities, until } from 'selenium-webdriver';

export interface MakeImageOptions {
    downloadDir?: string;
    timeoutMs?: number;
    rmtToken?: string;
}

const DEFAULT_TIMEOUT_MS = 300_000;
const AUTH_WAIT_TIMEOUT_MS = 30_000;

export const makeImage = async (filePath: string, svg = false, options?: MakeImageOptions): Promise<Buffer> => {
    const downloadDir = options?.downloadDir ?? resolve(homedir(), 'Downloads');
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    await mkdir(downloadDir, { recursive: true });

    const capabilities = new Capabilities();
    capabilities.set('browserName', Browser.FIREFOX);
    // https://developer.mozilla.org/en-US/docs/Web/WebDriver/Capabilities/firefoxOptions
    capabilities.set('moz:firefoxOptions', {
        args: ['-headless'],
        prefs: {
            'browser.download.folderList': 2,
            'browser.download.dir': downloadDir,
            'browser.download.useDownloadDir': true,
            'browser.helperApps.neverAsk.saveToDisk': 'image/svg+xml,image/png,application/octet-stream',
            // increase localStorage size to allow super big saves
            'dom.storage.default_quota': 102400,
        },
    });

    const driver = await new Builder().withCapabilities(capabilities).build();
    try {
        await driver.get('https://railmapgen.org/rmp/');

        if (options?.rmtToken) {
            await driver.executeScript(
                "localStorage.setItem('rmg-home__account', JSON.stringify({ token: arguments[0] }));",
                options.rmtToken
            );
            await driver.navigate().refresh();

            await driver.wait(
                async () => {
                    const raw = await driver.executeScript<string | null>(
                        "return localStorage.getItem('rmp__loginState');"
                    );
                    if (!raw) return false;
                    let parsed: { state?: string; activeSubscriptions?: Record<string, boolean> };
                    try {
                        parsed = JSON.parse(raw);
                    } catch {
                        return false;
                    }
                    if (parsed.state === 'expired') {
                        throw new Error('RMT auth expired while verifying RMP_EXPORT subscription.');
                    }
                    return parsed.activeSubscriptions?.RMP_EXPORT === true;
                },
                AUTH_WAIT_TIMEOUT_MS,
                'Timed out waiting for active RMP_EXPORT subscription.'
            );
        }

        const waitUntilNoVisibleModal = async () => {
            await driver.wait(
                async () => {
                    const containers = await driver.findElements(By.css('.chakra-modal__content-container'));
                    const visibleStates = await Promise.all(
                        containers.map(container => container.isDisplayed().catch(() => false))
                    );
                    return visibleStates.every(isVisible => !isVisible);
                },
                120_000,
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
                120_000,
                `Timed out waiting for ${xpath} to receive clicks.`
            );
            return driver.findElement(By.xpath(xpath));
        };

        const selectOptionValue = async (selectXPath: string, value: string) => {
            await driver.wait(until.elementLocated(By.xpath(selectXPath)), 30_000);
            const selectEl = await driver.findElement(By.xpath(selectXPath));
            await driver.executeScript(
                `
                const select = arguments[0];
                const value = arguments[1];
                const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
                setter.call(select, value);
                select.dispatchEvent(new Event('change', { bubbles: true }));
                `,
                selectEl,
                value
            );
        };

        const uploadMenuButtonXPath = '//*[@id="upload_project"]';
        await driver.wait(until.elementLocated(By.xpath(uploadMenuButtonXPath)), 10_000);
        await driver.findElement(By.xpath(uploadMenuButtonXPath)).sendKeys(filePath);

        const confirmButtonXPath = '//*[@id="confirm_overwrite"]';
        await driver.wait(until.elementLocated(By.xpath(confirmButtonXPath)), 10_000);
        await driver.findElement(By.xpath(confirmButtonXPath)).click();

        await waitUntilNoVisibleModal();

        const downloadMenuButtonXPath = '//*[@id="menu-button-download"]';
        await (await waitUntilElementReceivesClick(downloadMenuButtonXPath)).click();

        const exportImageItemXPath = '//*[@id="download_image"]';
        await (await waitUntilElementReceivesClick(exportImageItemXPath)).click();

        if (svg) {
            await selectOptionValue(
                "//section[contains(@class,'chakra-modal__content')]//select[option[@value='svg']]",
                'svg'
            );
            await selectOptionValue(
                "//section[contains(@class,'chakra-modal__content')]//select[option[@value='none']]",
                'none'
            );
        }

        const shareInfoInputXPath = "//input[@id='share_info']";
        await driver.wait(until.elementLocated(By.xpath(shareInfoInputXPath)), 30_000);
        const shareInfoInput = await driver.findElement(By.xpath(shareInfoInputXPath));
        if (await shareInfoInput.isEnabled()) {
            await driver
                .findElement(
                    By.xpath("//input[@id='share_info']/following-sibling::span[contains(@class,'chakra-checkbox__control')]")
                )
                .click();
        }

        // Click the checkbox control span directly so the terms link inside the label is never opened.
        await driver
            .findElement(
                By.xpath("//input[@id='agree_terms']/following-sibling::span[contains(@class,'chakra-checkbox__control')]")
            )
            .click();

        const downloadButtonXPath = '//*[@id="download_button"]';
        await driver.findElement(By.xpath(downloadButtonXPath)).click();

        const expectedExt = svg ? '.svg' : '.png';
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const files = await readdir(downloadDir);
            const hasPartFile = files.some(name => name.endsWith('.part'));
            const filename = files.find(name => name.startsWith('RMP_') && name.endsWith(expectedExt));
            if (filename && !hasPartFile) {
                const downloadedPath = resolve(downloadDir, filename);
                const buffer = await readFile(downloadedPath);
                await rm(downloadedPath);
                return buffer;
            }
            await new Promise(r => setTimeout(r, 1000));
        }

        throw new Error(`No image generated after ${Math.round(timeoutMs / 1000)} secs.`);
    } finally {
        await driver.quit().catch(() => {});
    }
};
