const fs = require('fs');
const path = require('path');

class Tools {
    constructor() {
        this.dataDir = path.join(__dirname, '..', 'data');
    }

    // 保存截图信息
    saveScreenshotInfo(filename, url, taskId) {
        const infoFile = path.join(this.dataDir, 'screenshots', 'info.json');
        let info = {};

        try {
            if (fs.existsSync(infoFile)) {
                info = JSON.parse(fs.readFileSync(infoFile, 'utf-8'));
            }
        } catch (err) {
            // 忽略错误，创建新文件
        }

        info[filename] = {
            url: url,
            taskId: taskId,
            timestamp: new Date().toISOString()
        };

        try {
            fs.writeFileSync(infoFile, JSON.stringify(info, null, 2));
        } catch (err) {
            console.error('保存截图信息失败:', err);
        }
    }

    // 清理旧截图（保留最近100个）
    cleanupOldScreenshots() {
        const screenshotsDir = path.join(this.dataDir, 'screenshots');
        const maxFiles = 100;

        try {
            if (!fs.existsSync(screenshotsDir)) {
                return;
            }

            const files = fs.readdirSync(screenshotsDir)
                .filter(file => file.endsWith('.png'))
                .map(file => ({
                    name: file,
                    time: fs.statSync(path.join(screenshotsDir, file)).mtime.getTime()
                }))
                .sort((a, b) => b.time - a.time);

            if (files.length > maxFiles) {
                const filesToDelete = files.slice(maxFiles);
                filesToDelete.forEach(file => {
                    try {
                        fs.unlinkSync(path.join(screenshotsDir, file.name));
                        console.log(`已删除旧截图: ${file.name}`);
                    } catch (err) {
                        console.error(`删除截图失败: ${file.name}`, err);
                    }
                });
            }
        } catch (err) {
            console.error('清理截图失败:', err);
        }
    }

    // 格式化时间戳
    formatTimestamp(isoString) {
        const date = new Date(isoString);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const seconds = String(date.getSeconds()).padStart(2, '0');
        return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    }

    // 生成任务ID
    generateTaskId() {
        return `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    // 延迟函数
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // 检测 Chrome 浏览器路径
    detectChromePath() {
        const possiblePaths = [
            // Windows
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
            // macOS
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            // Linux
            '/usr/bin/google-chrome',
            '/usr/bin/chromium-browser'
        ];

        for (const testPath of possiblePaths) {
            if (testPath && fs.existsSync(testPath)) {
                return testPath;
            }
        }

        return null;
    }

    // 验证 URL
    isValidUrl(string) {
        try {
            const url = new URL(string);
            return url.protocol === 'http:' || url.protocol === 'https:';
        } catch (_) {
            return false;
        }
    }

    // 确保URL有协议前缀
    ensureUrlProtocol(url) {
        if (!url) return url;

        url = url.trim();

        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            return 'https://' + url;
        }

        return url;
    }

    // 安全的 JSON 解析
    safeJsonParse(str, defaultValue = null) {
        try {
            return JSON.parse(str);
        } catch (err) {
            return defaultValue;
        }
    }

    // 截断文本
    truncateText(text, maxLength = 200) {
        if (!text) return '';
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    }

    // 获取系统信息
    getSystemInfo() {
        return {
            platform: process.platform,
            arch: process.arch,
            nodeVersion: process.version,
            cwd: process.cwd()
        };
    }
}

module.exports = { Tools };