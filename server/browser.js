const path = require('path');
const fs = require('fs');
const os = require('os');

// 设置 Playwright 浏览器路径到本地目录（避免沙箱限制）
const localBrowsersPath = path.join(__dirname, '..', '.playwright-browsers');
if (fs.existsSync(localBrowsersPath)) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowsersPath;
}

const { chromium } = require('playwright');

class BrowserController {
    constructor(chromePath = '') {
        this.browser = null;
        this.context = null;
        this.page = null;
        this.chromePath = chromePath;
        this.screenshotsDir = path.join(__dirname, '..', 'data', 'screenshots');

        // 确保截图目录存在
        if (!fs.existsSync(this.screenshotsDir)) {
            fs.mkdirSync(this.screenshotsDir, { recursive: true });
        }
    }

    // 自动检测本地 Chrome 路径
    detectLocalChrome() {
        const possiblePaths = [
            // 用户指定的路径
            this.chromePath,
            // Windows 默认 Chrome 路径
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
            // Edge 作为备选
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
            path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
        ];

        for (const p of possiblePaths) {
            if (p && fs.existsSync(p)) {
                console.log(`[Browser] 检测到本地浏览器: ${p}`);
                return p;
            }
        }
        return null;
    }

    // 启动浏览器
    async launch() {
        let executablePath = this.chromePath;

        // 如果没有指定路径或指定路径不存在，自动检测
        if (!executablePath || !fs.existsSync(executablePath)) {
            executablePath = this.detectLocalChrome();
        }

        const options = {
            headless: false, // 显示浏览器窗口
            args: [
                '--start-maximized',
                '--disable-gpu',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage'
            ]
        };

        if (executablePath) {
            options.executablePath = executablePath;
            console.log(`[Browser] 使用浏览器: ${executablePath}`);
        } else {
            console.log('[Browser] 未检测到本地 Chrome/Edge，将使用 Playwright 内置 Chromium');
        }

        try {
            this.browser = await chromium.launch(options);
            console.log('[Browser] 浏览器进程已启动');

            this.context = await this.browser.newContext({
                viewport: { width: 1280, height: 720 },
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            });
            this.page = await this.context.newPage();
            console.log('[Browser] 页面已创建');

            return true;
        } catch (err) {
            console.error('启动浏览器失败:', err);
            throw new Error(`启动浏览器失败: ${err.message}`);
        }
    }

    // 打开页面
    async openPage(url) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: 30000
            });
            return true;
        } catch (err) {
            console.error('打开页面失败:', err);
            throw new Error(`打开页面失败: ${err.message}`);
        }
    }

    // 点击元素
    async click(selector) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.waitForSelector(selector, { timeout: 10000 });
            await this.page.click(selector);
            await this.page.waitForTimeout(500); // 等待点击响应
            return true;
        } catch (err) {
            console.error('点击元素失败:', err);
            throw new Error(`点击元素失败: ${err.message}`);
        }
    }

    // 填写输入框
    async fill(selector, text) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.waitForSelector(selector, { timeout: 10000 });
            await this.page.fill(selector, text);
            await this.page.waitForTimeout(300);
            return true;
        } catch (err) {
            console.error('填写输入框失败:', err);
            throw new Error(`填写输入框失败: ${err.message}`);
        }
    }

    // 按键
    async press(key) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.keyboard.press(key);
            await this.page.waitForTimeout(300);
            return true;
        } catch (err) {
            console.error('按键失败:', err);
            throw new Error(`按键失败: ${err.message}`);
        }
    }

    // 等待元素
    async waitForSelector(selector, timeout = 10000) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.waitForSelector(selector, { timeout });
            return true;
        } catch (err) {
            console.error('等待元素失败:', err);
            throw new Error(`等待元素失败: ${err.message}`);
        }
    }

    // 等待导航
    async waitForNavigation(timeout = 30000) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            await this.page.waitForNavigation({ timeout });
            return true;
        } catch (err) {
            console.error('等待导航失败:', err);
            throw new Error(`等待导航失败: ${err.message}`);
        }
    }

    // 截图
    async screenshot() {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            const filename = `screenshot_${Date.now()}.png`;
            const filepath = path.join(this.screenshotsDir, filename);
            await this.page.screenshot({
                path: filepath,
                fullPage: false
            });

            return {
                path: filepath,
                filename: filename
            };
        } catch (err) {
            console.error('截图失败:', err);
            throw new Error(`截图失败: ${err.message}`);
        }
    }

    // 获取页面文本内容
    async getPageContent() {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            const content = await this.page.evaluate(() => {
                return document.body.innerText;
            });
            return content;
        } catch (err) {
            console.error('获取页面内容失败:', err);
            throw new Error(`获取页面内容失败: ${err.message}`);
        }
    }

    // 获取页面HTML
    async getPageHTML() {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            const html = await this.page.content();
            return html;
        } catch (err) {
            console.error('获取页面HTML失败:', err);
            throw new Error(`获取页面HTML失败: ${err.message}`);
        }
    }

    // 获取当前URL
    async getCurrentUrl() {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            return this.page.url();
        } catch (err) {
            console.error('获取当前URL失败:', err);
            throw new Error(`获取当前URL失败: ${err.message}`);
        }
    }

    // 获取页面标题
    async getTitle() {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            return await this.page.title();
        } catch (err) {
            console.error('获取页面标题失败:', err);
            throw new Error(`获取页面标题失败: ${err.message}`);
        }
    }

    // 执行JavaScript
    async evaluate(script) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            return await this.page.evaluate(script);
        } catch (err) {
            console.error('执行JavaScript失败:', err);
            throw new Error(`执行JavaScript失败: ${err.message}`);
        }
    }

    // 滚动页面
    async scroll(direction = 'down', distance = 300) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            const scrollAmount = direction === 'down' ? distance : -distance;
            await this.page.evaluate((amount) => {
                window.scrollBy(0, amount);
            }, scrollAmount);
            await this.page.waitForTimeout(500);
            return true;
        } catch (err) {
            console.error('滚动页面失败:', err);
            throw new Error(`滚动页面失败: ${err.message}`);
        }
    }

    // 等待指定时间
    async wait(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // 查找元素
    async $(selector) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            return await this.page.$(selector);
        } catch (err) {
            console.error('查找元素失败:', err);
            throw new Error(`查找元素失败: ${err.message}`);
        }
    }

    // 查找所有元素
    async $$(selector) {
        if (!this.page) {
            throw new Error('浏览器未启动');
        }

        try {
            return await this.page.$$(selector);
        } catch (err) {
            console.error('查找元素失败:', err);
            throw new Error(`查找元素失败: ${err.message}`);
        }
    }

    // 关闭浏览器
    async close() {
        try {
            if (this.browser) {
                await this.browser.close();
            }
            this.browser = null;
            this.context = null;
            this.page = null;
            return true;
        } catch (err) {
            console.error('关闭浏览器失败:', err);
            throw new Error(`关闭浏览器失败: ${err.message}`);
        }
    }
}

module.exports = { BrowserController };