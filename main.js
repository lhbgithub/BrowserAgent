const { app, BrowserWindow, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { fork } = require('child_process');

// 设置环境变量（避免沙箱限制）
const projectRoot = __dirname;
process.env.ELECTRON_CACHE = path.join(projectRoot, '.electron-cache');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(projectRoot, '.playwright-browsers');

// 将 Electron 用户数据目录重定向到项目本地
const userDataPath = path.join(projectRoot, '.electron-user-data');
app.setPath('userData', userDataPath);
app.setPath('appData', userDataPath);

// 禁用可能导致问题的功能
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-software-rasterizer');

let mainWindow = null;
let serverProcess = null;
let tray = null;

const PORT = 3456;

// 启动后端服务
function startServer() {
    return new Promise((resolve, reject) => {
        const serverPath = path.join(__dirname, 'server', 'index.js');
        serverProcess = fork(serverPath, [PORT], {
            cwd: __dirname,
            env: {
                ...process.env,
                ELECTRON_RUN_AS_NODE: '1',
                ELECTRON_CACHE: process.env.ELECTRON_CACHE,
                PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH
            }
        });

        serverProcess.on('message', (message) => {
            if (message === 'server-started') {
                console.log('服务器已启动');
                resolve();
            }
        });

        serverProcess.on('error', (err) => {
            console.error('服务器启动失败:', err);
            reject(err);
        });

        // 设置超时
        setTimeout(() => {
            resolve();
        }, 2000);
    });
}

// 创建主窗口
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true
        },
        title: 'BrowserAgent - 浏览器AI助手',
        show: false
    });

    // 加载应用界面
    mainWindow.loadURL(`http://localhost:${PORT}`);

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    mainWindow.on('close', (event) => {
        if (!app.isQuitting) {
            event.preventDefault();
            mainWindow.hide();
        }
        return false;
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// 创建系统托盘
function createTray() {
    const iconPath = path.join(__dirname, 'public', 'icon.png');
    const icon = nativeImage.createFromPath(iconPath);

    tray = new Tray(icon.resize({ width: 16, height: 16 }));

    const contextMenu = Menu.buildFromTemplate([
        {
            label: '显示主窗口',
            click: () => {
                if (mainWindow) {
                    mainWindow.show();
                    mainWindow.focus();
                }
            }
        },
        {
            label: '退出',
            click: () => {
                app.isQuitting = true;
                app.quit();
            }
        }
    ]);

    tray.setToolTip('BrowserAgent - 浏览器AI助手');
    tray.setContextMenu(contextMenu);

    tray.on('double-click', () => {
        if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
        }
    });
}

// 应用启动
app.on('ready', async () => {
    try {
        console.log('正在启动服务器...');
        await startServer();

        console.log('创建窗口...');
        createWindow();
        createTray();

        console.log('应用已启动，访问 http://localhost:' + PORT);
    } catch (err) {
        console.error('应用启动失败:', err);
        app.quit();
    }
});

// 应用退出时清理
app.on('before-quit', () => {
    app.isQuitting = true;

    if (serverProcess) {
        console.log('正在关闭服务器...');
        serverProcess.kill();
    }
});

// 所有窗口关闭时
app.on('window-all-closed', () => {
    // 在 macOS 上，除非用户明确退出，否则应用保持活动状态
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (mainWindow === null) {
        createWindow();
    }
});