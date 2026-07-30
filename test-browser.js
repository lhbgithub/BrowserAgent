const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

function detectLocalChrome() {
    const paths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    ];
    for (const p of paths) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}

(async () => {
    const executablePath = detectLocalChrome();
    console.log('检测到的浏览器:', executablePath || '未检测到，使用 Playwright 内置 Chromium');

    const options = {
        headless: false,
        args: ['--start-maximized', '--disable-gpu', '--no-sandbox']
    };
    if (executablePath) options.executablePath = executablePath;

    console.log('正在启动浏览器...');
    try {
        const browser = await chromium.launch(options);
        console.log('✓ 浏览器进程已启动');

        const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await context.newPage();
        console.log('✓ 新页面已创建');

        await page.goto('https://www.baidu.com', { waitUntil: 'domcontentloaded' });
        console.log('✓ 已导航到百度:', await page.title());
        console.log('如果你能看到浏览器窗口，说明配置正确。');

        await new Promise(resolve => setTimeout(resolve, 5000));
        await browser.close();
    } catch (err) {
        console.error('✗ 测试失败:', err.message);
        process.exit(1);
    }
})();
