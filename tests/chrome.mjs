// Starts a throwaway headless Chrome with the extension loaded and talks to it over the DevTools pipe. No dependencies.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export async function until(check, what, ms = 10000) {
    for (const end = Date.now() + ms; ;) {
        const value = await Promise.resolve().then(check).catch(() => null);
        if (value) return value;
        if (Date.now() > end) throw new Error('Timed out waiting for ' + what);
        await sleep(30);
    }
}

export async function launch(extension) {
    const profile = mkdtempSync(path.join(tmpdir(), 'pdf-builder-test-'));
    const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
        '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    const waiting = new Map();
    let id = 0, buffer = Buffer.alloc(0);
    chrome.stdio[4].on('data', (data) => {
        buffer = Buffer.concat([buffer, data]);
        for (let i; (i = buffer.indexOf(0)) >= 0; buffer = buffer.subarray(i + 1)) {
            const message = JSON.parse(buffer.subarray(0, i).toString()), call = waiting.get(message.id);
            waiting.delete(message.id);
            if (call) message.error ? call.reject(new Error(`${call.method}: ${message.error.message}`)) : call.resolve(message.result);
        }
    });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { waiting.set(++id, { resolve, reject, method }); chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
    const attach = async (targetId) => {
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        return {
            targetId,
            run: async (expression) => {
                const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
                if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
                return r.result.value;
            }
        };
    };
    const { id: extensionId } = await send('Extensions.loadUnpacked', { path: extension });
    return {
        send,
        async openPage(url) {
            const { targetId } = await send('Target.createTarget', { url });
            const page = await attach(targetId);
            await until(() => page.run(`location.href !== 'about:blank' && document.readyState === 'complete'`), url);
            return page;
        },
        /** Clicks the toolbar icon on that page and returns the popup. */
        async openPopup(page) {
            const { targetInfos: tabs } = await send('Target.getTargets', { filter: [{ type: 'tab' }] });
            const url = await page.run('location.href');
            await send('Extensions.triggerAction', { id: extensionId, targetId: tabs.find(t => t.url === url).targetId });
            const target = await until(async () => (await send('Target.getTargets')).targetInfos.find(t => t.url.includes(extensionId) && t.url.includes('popup.html')), 'the popup');
            const popup = await attach(target.targetId);
            await until(() => popup.run(`document.readyState === 'complete' && (document.querySelector('[data-count=math]').textContent !== '' || document.getElementById('status').textContent !== '')`), 'the popup to read the page');
            return popup;
        },
        closeTarget: (t) => send('Target.closeTarget', { targetId: t.targetId }).catch(() => {}),
        async close() {
            await send('Browser.close').catch(() => {});
            await Promise.race([new Promise(r => chrome.once('exit', r)), sleep(3000)]);
            rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
    };
}
