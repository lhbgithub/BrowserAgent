# BrowserAgent - 浏览器AI助手

基于 DeepSeek AI 的浏览器自动化工具，通过自然语言控制浏览器完成复杂任务。

## 功能特性

- 自然语言控制浏览器
- 基于 DeepSeek AI 的智能决策
- 实时日志显示
- 任务历史记录
- 桌面应用打包

## 技术栈

- 前端: HTML + CSS + JavaScript
- 后端: Node.js + Express
- 浏览器控制: Playwright
- AI: DeepSeek API
- 打包: Electron + electron-builder

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置 API Key

首次运行时，在设置页面填写 DeepSeek API Key。

获取 API Key: https://platform.deepseek.com

### 3. 运行应用

开发模式:
```bash
npm start
```

### 4. 打包应用

生成 Windows 安装包:
```bash
npm run build
```

安装包将生成在 `dist/` 目录下。

## 使用说明

1. 打开应用后，默认显示任务面板
2. 在输入框中输入自然语言任务，例如:
   - "打开百度搜索'AI新闻'"
   - "去淘宝搜索'机械键盘'，查看价格区间"
   - "帮我登录某个网站并截图"
3. 点击"开始执行"
4. 实时查看操作日志
5. 任务完成后可在历史面板查看记录

## 项目结构

```
browser-agent/
├── package.json              # 项目配置
├── main.js                   # Electron 主进程
├── server/
│   ├── index.js              # Express 服务
│   ├── browser.js            # 浏览器控制模块
│   ├── agent.js              # AI Agent
│   └── tools.js              # 工具函数
├── public/
│   ├── index.html            # 主页面
│   └── app.js                # 前端逻辑
└── data/                     # 数据存储目录
    ├── config.json           # 配置文件
    ├── tasks.json            # 任务历史
    └── screenshots/          # 截图存储
```

## 注意事项

1. 需要有效的 DeepSeek API Key
2. 首次使用建议先执行简单任务测试
3. 浏览器操作可能受到目标网站的防爬机制影响
4. 复杂任务可能需要多步骤完成

## 常见问题

**Q: 无法启动浏览器?**
A: 检查是否安装了 Playwright 浏览器，或配置自定义 Chrome 路径。

**Q: API 调用失败?**
A: 检查 API Key 是否正确，网络是否正常。

**Q: 任务执行卡住?**
A: 点击停止按钮，或重启应用。

## 许可证

MIT License