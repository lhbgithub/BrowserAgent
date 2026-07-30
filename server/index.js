const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const CONFIG_FILE = path.join(__dirname, '..', 'data', 'config.json');
const TASKS_FILE = path.join(__dirname, '..', 'data', 'tasks.json');

// 确保数据目录存在
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// 中间件
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// 读取配置
function readConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
            return JSON.parse(data);
        }
    } catch (err) {
        console.error('读取配置失败:', err);
    }
    return {
        apiKey: '',
        chromePath: '',
        model: 'deepseek-chat'
    };
}

// 保存配置
function saveConfig(config) {
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
        return true;
    } catch (err) {
        console.error('保存配置失败:', err);
        return false;
    }
}

// 读取任务历史
function readTasks() {
    try {
        if (fs.existsSync(TASKS_FILE)) {
            const data = fs.readFileSync(TASKS_FILE, 'utf-8');
            return JSON.parse(data);
        }
    } catch (err) {
        console.error('读取任务历史失败:', err);
    }
    return [];
}

// 保存任务
function saveTask(task) {
    try {
        const tasks = readTasks();
        tasks.unshift(task);
        // 只保留最近100个任务
        if (tasks.length > 100) {
            tasks = tasks.slice(0, 100);
        }
        fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
        return true;
    } catch (err) {
        console.error('保存任务失败:', err);
        return false;
    }
}

// API路由
app.get('/api/config', (req, res) => {
    const config = readConfig();
    res.json(config);
});

app.post('/api/config', (req, res) => {
    const config = req.body;
    if (saveConfig(config)) {
        res.json({ success: true, message: '配置已保存' });
    } else {
        res.status(500).json({ success: false, message: '保存配置失败' });
    }
});

app.get('/api/tasks', (req, res) => {
    const tasks = readTasks();
    res.json(tasks);
});

app.post('/api/tasks', (req, res) => {
    try {
        const { task, result } = req.body || {};
        const tasks = readTasks();
        tasks.unshift({
            id: Date.now(),
            task: task || '',
            result: result || '',
            timestamp: new Date().toISOString()
        });
        // 只保留最近50条
        const trimmed = tasks.slice(0, 50);
        fs.writeFileSync(TASKS_FILE, JSON.stringify(trimmed, null, 2));
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 获取截图列表
app.get('/api/screenshots', (req, res) => {
    const screenshotsDir = path.join(__dirname, '..', 'data', 'screenshots');
    try {
        if (!fs.existsSync(screenshotsDir)) {
            res.json([]);
            return;
        }
        const files = fs.readdirSync(screenshotsDir)
            .filter(f => f.endsWith('.png'))
            .map(f => {
                const stat = fs.statSync(path.join(screenshotsDir, f));
                return {
                    filename: f,
                    size: stat.size,
                    created: stat.mtime.toISOString(),
                    url: `/api/screenshots/${encodeURIComponent(f)}`
                };
            })
            .sort((a, b) => new Date(b.created) - new Date(a.created))
            .slice(0, 20); // 只返回最近20张
        res.json(files);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 获取单张截图
app.get('/api/screenshots/:filename', (req, res) => {
    const filename = req.params.filename;
    const screenshotsDir = path.join(__dirname, '..', 'data', 'screenshots');
    const filepath = path.join(screenshotsDir, filename);

    // 安全检查：防止路径遍历
    if (!filepath.startsWith(screenshotsDir)) {
        res.status(403).send('Forbidden');
        return;
    }

    if (!fs.existsSync(filepath)) {
        res.status(404).send('Not found');
        return;
    }

    res.sendFile(filepath);
});

// WebSocket连接管理
const clients = new Set();

wss.on('connection', (ws) => {
    console.log('新的WebSocket连接');
    clients.add(ws);

    ws.on('close', () => {
        clients.delete(ws);
    });

    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);
            await handleMessage(ws, data);
        } catch (err) {
            console.error('处理消息失败:', err);
            ws.send(JSON.stringify({ type: 'error', message: err.message }));
        }
    });
});

// 处理消息
async function handleMessage(ws, data) {
    const config = readConfig();

    switch (data.type) {
        case 'start-task':
            await startTask(ws, data.task, config);
            break;
        case 'stop-task':
            // TODO: 实现停止任务
            ws.send(JSON.stringify({ type: 'task-stopped' }));
            break;
        default:
            ws.send(JSON.stringify({ type: 'error', message: '未知消息类型' }));
    }
}

// 启动任务
async function startTask(ws, taskDescription, config) {
    const { BrowserController } = require('./browser');
    const { Agent } = require('./agent');

    let browser = null;
    let agent = null;

    try {
        // 通知开始
        ws.send(JSON.stringify({
            type: 'task-started',
            task: taskDescription
        }));

        // 初始化浏览器（新开窗口）
        browser = new BrowserController(config.chromePath);
        await browser.launch();

        agent = new Agent(
            config.apiKey,
            browser,
            {
                log: (log) => {
                    ws.send(JSON.stringify({ type: 'log', message: log }));
                },
                thinking: (data) => {
                    ws.send(JSON.stringify({ type: 'thinking', text: data.text }));
                },
                'tool-call': (data) => {
                    ws.send(JSON.stringify({ type: 'tool-call', ...data }));
                },
                'tool-result': (data) => {
                    ws.send(JSON.stringify({ type: 'tool-result', ...data }));
                }
            }
        );

        // 执行任务
        const result = await agent.execute(taskDescription);

        // 保存任务
        const taskRecord = {
            id: Date.now(),
            task: taskDescription,
            result: result,
            timestamp: new Date().toISOString()
        };
        saveTask(taskRecord);

        // 通知完成
        ws.send(JSON.stringify({
            type: 'task-completed',
            result: result
        }));

    } catch (err) {
        console.error('任务执行失败:', err);
        ws.send(JSON.stringify({
            type: 'error',
            message: err.message
        }));
    } finally {
        if (browser) {
            await browser.close();
        }
    }
}

// 广播消息给所有客户端
function broadcast(message) {
    const msg = JSON.stringify(message);
    clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(msg);
        }
    });
}

// 获取端口
const PORT = process.argv[2] || 3456;

// 启动服务器
server.listen(PORT, () => {
    console.log(`服务器已启动: http://localhost:${PORT}`);
    if (process.send) {
        process.send('server-started');
    }
});

// 优雅关闭
process.on('SIGTERM', () => {
    console.log('正在关闭服务器...');
    server.close(() => {
        console.log('服务器已关闭');
        process.exit(0);
    });
});

module.exports = { app, broadcast };