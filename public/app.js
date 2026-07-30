class App {
    constructor() {
        this.ws = null;
        this.isRunning = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.currentResponseEl = null; // 当前正在流式输出的 AI 消息
        this.toolCallCount = 0; // 当前任务的工具调用数
        this.toolCalls = []; // 当前任务的工具调用列表
        this.taskStartTime = 0;

        this.init();
    }

    init() {
        this.bindElements();
        this.bindEvents();
        this.connectWebSocket();
        this.loadConfig();
    }

    bindElements() {
        // 视图切换
        this.views = {
            chat: document.getElementById('chatView'),
            settings: document.getElementById('settingsView'),
            history: document.getElementById('historyView')
        };
        this.topbarTabs = document.querySelectorAll('.topbar-tab');
        this.sidebarItems = document.querySelectorAll('.sidebar-item[data-view]');

        // 聊天
        this.chatContent = document.getElementById('chatContent');
        this.chatEmpty = document.getElementById('chatEmpty');
        this.chatArea = document.getElementById('chatArea');

        // 输入
        this.taskInput = document.getElementById('taskInput');
        this.sendBtn = document.getElementById('sendBtn');
        this.stopBtn = document.getElementById('stopBtn');
        this.clearBtn = document.getElementById('clearBtn');

        // 状态
        this.statusDot = document.getElementById('statusDot');
        this.statusText = document.getElementById('statusText');

        // 设置
        this.apiKeyInput = document.getElementById('apiKey');
        this.chromePathInput = document.getElementById('chromePath');
        this.modelSelect = document.getElementById('model');
        this.saveConfigBtn = document.getElementById('saveConfigBtn');

        // 历史
        this.historyList = document.getElementById('historyList');

        // 按钮
        this.newChatBtn = document.getElementById('newChatBtn');
        this.clearAllBtn = document.getElementById('clearAllBtn');
    }

    bindEvents() {
        // 视图切换
        this.topbarTabs.forEach(tab => {
            tab.addEventListener('click', () => this.switchView(tab.dataset.view));
        });
        this.sidebarItems.forEach(item => {
            item.addEventListener('click', () => this.switchView(item.dataset.view));
        });

        // 发送
        this.sendBtn.addEventListener('click', () => this.startTask());
        this.stopBtn.addEventListener('click', () => this.stopTask());
        this.clearBtn.addEventListener('click', () => this.clearChat());
        this.newChatBtn.addEventListener('click', () => this.clearChat());
        this.clearAllBtn.addEventListener('click', () => {
            if (confirm('确定要清空所有对话吗？')) this.clearChat();
        });

        // 输入快捷键：Enter 发送，Shift+Enter 换行
        this.taskInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.startTask();
            }
        });

        // 自动调整输入框高度
        this.taskInput.addEventListener('input', () => {
            this.taskInput.style.height = 'auto';
            this.taskInput.style.height = Math.min(this.taskInput.scrollHeight, 200) + 'px';
        });

        // 保存配置
        this.saveConfigBtn.addEventListener('click', () => this.saveConfig());
    }

    switchView(viewName) {
        Object.entries(this.views).forEach(([name, el]) => {
            el.classList.toggle('hidden', name !== viewName);
        });
        this.topbarTabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.view === viewName);
        });
        if (viewName === 'settings') this.loadConfig();
        if (viewName === 'history') this.loadHistory();
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            console.log('WebSocket已连接');
            this.reconnectAttempts = 0;
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleMessage(data);
            } catch (err) {
                console.error('解析消息失败:', err);
            }
        };

        this.ws.onclose = () => {
            console.log('WebSocket已断开');
            this.scheduleReconnect();
        };
    }

    scheduleReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            setTimeout(() => this.connectWebSocket(), 3000);
        }
    }

    handleMessage(data) {
        switch (data.type) {
            case 'task-started':
                this.onTaskStarted(data);
                break;
            case 'thinking':
                this.onThinking(data.text);
                break;
            case 'tool-call':
                this.onToolCall(data);
                break;
            case 'tool-result':
                this.onToolResult(data);
                break;
            case 'log':
                this.onLog(data.message);
                break;
            case 'task-completed':
                this.onTaskCompleted(data);
                break;
            case 'task-stopped':
                this.onTaskStopped();
                break;
            case 'error':
                this.onError(data.message);
                break;
            default:
                console.log('未知消息:', data);
        }
    }

    async startTask() {
        const task = this.taskInput.value.trim();
        if (!task) return;

        const config = await this.getConfig();
        if (!config.apiKey) {
            this.addSystemMessage('⚠️ 请先在设置页面配置 API Key');
            this.switchView('settings');
            return;
        }

        if (this.isRunning) return;

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.addUserMessage(task);
            this.taskInput.value = '';
            this.taskInput.style.height = 'auto';

            this.ws.send(JSON.stringify({
                type: 'start-task',
                task: task
            }));
        } else {
            this.addSystemMessage('⚠️ 连接已断开，请刷新页面');
        }
    }

    stopTask() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'stop-task' }));
        }
    }

    onTaskStarted(data) {
        this.isRunning = true;
        this.updateUI();
        this.toolCallCount = 0;
        this.toolCalls = [];
        this.taskStartTime = Date.now();

        // 创建 AI 消息容器
        this.currentResponseEl = this.createAssistantMessage();
        this.appendToMessage(this.currentResponseEl, '🤔 正在思考...');

        // 创建 Process details 区域
        this.processDetailsEl = document.createElement('div');
        this.processDetailsEl.className = 'process-details';
        this.processDetailsEl.innerHTML = `
            <div class="process-details-header">
                <span class="process-details-arrow">▶</span>
                <span class="process-details-summary">Process details</span>
                <span class="process-details-count">0 tool calls</span>
            </div>
            <div class="process-details-body"></div>
        `;
        this.processDetailsEl.querySelector('.process-details-header').addEventListener('click', () => {
            this.processDetailsEl.classList.toggle('open');
        });
        this.currentResponseEl.querySelector('.message-content').appendChild(this.processDetailsEl);

        this.scrollToBottom();
    }

    onThinking(text) {
        if (!this.currentResponseEl) return;
        // 如果当前还在显示"正在思考"，替换为思考内容
        const existingText = this.currentResponseEl.querySelector('.message-text');
        if (existingText && existingText.textContent.includes('正在思考')) {
            existingText.remove();
        }
        // 追加思考块
        const thinkingBlock = document.createElement('div');
        thinkingBlock.className = 'thinking-block';
        thinkingBlock.innerHTML = `<div class="thinking-label">💭 Thinking</div>${this.escapeHtml(text)}`;
        this.currentResponseEl.querySelector('.message-content').insertBefore(
            thinkingBlock,
            this.currentResponseEl.querySelector('.message-content').firstChild
        );
        this.scrollToBottom();
    }

    onToolCall(data) {
        if (!this.processDetailsEl) return;

        this.toolCallCount++;
        const elapsed = ((Date.now() - this.taskStartTime) / 1000).toFixed(1);

        const toolCall = {
            id: data.id || `call_${this.toolCallCount}`,
            name: data.tool || data.action || 'unknown',
            args: data.args || data.params || {},
            thinking: data.thinking || '',
            result: null,
            startTime: Date.now(),
            duration: null
        };
        this.toolCalls.push(toolCall);

        // 更新计数
        this.processDetailsEl.querySelector('.process-details-count').textContent =
            `${this.toolCallCount} tool call${this.toolCallCount > 1 ? 's' : ''}`;

        // 添加工具调用行
        const body = this.processDetailsEl.querySelector('.process-details-body');
        const callEl = document.createElement('div');
        callEl.className = 'tool-call';
        callEl.dataset.callId = toolCall.id;

        const icon = this.getToolIcon(toolCall.name);
        const shortName = this.shortenToolName(toolCall.name);

        callEl.innerHTML = `
            <div class="tool-call-header">
                <span class="tool-call-arrow">▶</span>
                <span class="tool-call-name"><span class="tool-icon">${icon}</span>${this.escapeHtml(shortName)}</span>
                <span class="tool-call-time">${elapsed}s</span>
            </div>
            <div class="tool-call-body">
                ${toolCall.thinking ? `<div class="section-label">💭 Thinking</div><div class="thinking-text">${this.escapeHtml(toolCall.thinking)}</div>` : ''}
                <div class="section-label">📎 Arguments</div><pre>${this.escapeHtml(JSON.stringify(toolCall.args, null, 2))}</pre>
            </div>
        `;

        callEl.querySelector('.tool-call-header').addEventListener('click', () => {
            callEl.classList.toggle('open');
        });

        body.appendChild(callEl);
        this.processDetailsEl.classList.add('open'); // 自动展开

        this.scrollToBottom();
    }

    onToolResult(data) {
        if (!data.callId) return;
        const callEl = this.processDetailsEl?.querySelector(`[data-call-id="${data.callId}"]`);
        if (!callEl) return;

        const call = this.toolCalls.find(c => c.id === data.callId);
        if (call) {
            call.result = data.result;
            call.duration = data.duration;
        }

        // 更新耗时
        if (data.duration) {
            const timeEl = callEl.querySelector('.tool-call-time');
            if (timeEl) {
                timeEl.textContent = `${data.duration}s`;
            }
        }

        // 追加结果到 body
        const body = callEl.querySelector('.tool-call-body');
        if (body && data.result !== undefined) {
            const resultSection = document.createElement('div');
            resultSection.innerHTML = `<div class="section-label">📋 Result</div><pre>${this.escapeHtml(typeof data.result === 'string' ? data.result : JSON.stringify(data.result, null, 2))}</pre>`;
            body.appendChild(resultSection);
        }
    }

    onLog(message) {
        // 日志作为 thinking 追加到 AI 消息中
        if (this.currentResponseEl) {
            // 简单的日志显示
            const content = this.currentResponseEl.querySelector('.message-content');
            const logLine = document.createElement('div');
            logLine.className = 'thinking-block';
            logLine.innerHTML = this.escapeHtml(message);
            content.insertBefore(logLine, this.processDetailsEl);
            this.scrollToBottom();
        }
    }

    async onTaskCompleted(data) {
        this.isRunning = false;
        this.updateUI();

        // 移除 "正在思考" 占位
        if (this.currentResponseEl) {
            const textEl = this.currentResponseEl.querySelector('.message-text');
            if (textEl && textEl.textContent.includes('正在思考')) {
                textEl.remove();
            }

            // 添加最终结果
            if (data.result) {
                this.appendToMessage(this.currentResponseEl, `✅ ${data.result}`);
            }

            // 更新最后一个工具调用的结果
            if (this.toolCalls.length > 0 && this.processDetailsEl) {
                const lastCall = this.toolCalls[this.toolCalls.length - 1];
                const lastEl = this.processDetailsEl.querySelector(`[data-call-id="${lastCall.id}"] .tool-call-time`);
                if (lastCall.duration && lastEl) {
                    lastEl.textContent = `${lastCall.duration}s`;
                }
            }
        }

        this.currentResponseEl = null;
        this.processDetailsEl = null;

        // 保存历史
        try {
            await fetch('/api/tasks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    task: this.lastUserMessage || '',
                    result: data.result || ''
                })
            });
        } catch (e) {}
    }

    onTaskStopped() {
        this.isRunning = false;
        this.updateUI();
        if (this.currentResponseEl) {
            this.appendToMessage(this.currentResponseEl, '⏹ 任务已停止');
        }
        this.currentResponseEl = null;
        this.processDetailsEl = null;
    }

    onError(message) {
        this.isRunning = false;
        this.updateUI();
        if (this.currentResponseEl) {
            this.appendToMessage(this.currentResponseEl, `❌ 错误: ${message}`);
        } else {
            this.addSystemMessage(`❌ 错误: ${message}`);
        }
        this.currentResponseEl = null;
        this.processDetailsEl = null;
    }

    updateUI() {
        this.sendBtn.disabled = this.isRunning;
        this.stopBtn.classList.toggle('hidden', !this.isRunning);
        this.sendBtn.classList.toggle('hidden', this.isRunning);
        this.taskInput.disabled = this.isRunning;

        if (this.isRunning) {
            this.statusDot.classList.add('running');
            this.statusText.textContent = '执行中...';
        } else {
            this.statusDot.classList.remove('running');
            this.statusText.textContent = '就绪';
        }
    }

    // === 消息操作 ===

    addUserMessage(text) {
        this.lastUserMessage = text;
        if (this.chatEmpty) this.chatEmpty.remove();

        const msg = document.createElement('div');
        msg.className = 'message user';
        msg.innerHTML = `<div class="message-content"><div class="message-text"></div></div>`;
        msg.querySelector('.message-text').textContent = text;
        this.chatContent.appendChild(msg);
        this.scrollToBottom();
    }

    createAssistantMessage() {
        const msg = document.createElement('div');
        msg.className = 'message assistant';
        msg.innerHTML = `<div class="message-content"></div>`;
        this.chatContent.appendChild(msg);
        this.scrollToBottom();
        return msg;
    }

    appendToMessage(messageEl, text) {
        const content = messageEl.querySelector('.message-content');
        let textEl = content.querySelector('.message-text');
        if (!textEl) {
            textEl = document.createElement('div');
            textEl.className = 'message-text';
            content.insertBefore(textEl, content.firstChild);
        }
        textEl.textContent = text;
    }

    addSystemMessage(text) {
        if (this.chatEmpty) this.chatEmpty.remove();
        const msg = document.createElement('div');
        msg.className = 'message';
        msg.style.display = 'flex';
        msg.style.justifyContent = 'center';
        msg.innerHTML = `<div style="background:#e0e7ff;color:#4338ca;padding:8px 16px;border-radius:8px;font-size:0.85rem;">${this.escapeHtml(text)}</div>`;
        this.chatContent.appendChild(msg);
        this.scrollToBottom();
    }

    clearChat() {
        this.chatContent.innerHTML = `
            <div class="chat-empty" id="chatEmpty">
                <div class="chat-empty-icon">🌐</div>
                <h2>你想让浏览器做什么？</h2>
                <p>输入指令，AI 将控制浏览器帮你完成任务</p>
            </div>
        `;
        this.chatEmpty = document.getElementById('chatEmpty');
        this.currentResponseEl = null;
        this.processDetailsEl = null;
        this.toolCalls = [];
        this.toolCallCount = 0;
    }

    scrollToBottom() {
        this.chatArea.scrollTop = this.chatArea.scrollHeight;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    getToolIcon(name) {
        const n = name.toLowerCase();
        if (n.includes('navigate') || n.includes('goto') || n.includes('open')) return '🔗 ';
        if (n.includes('click') || n.includes('press')) return '🖱️ ';
        if (n.includes('fill') || n.includes('type') || n.includes('input')) return '⌨️ ';
        if (n.includes('screenshot') || n.includes('snapshot')) return '📸 ';
        if (n.includes('scroll')) return '📜 ';
        if (n.includes('wait')) return '⏳ ';
        if (n.includes('back') || n.includes('forward')) return '⬅️ ';
        if (n.includes('new') && n.includes('tab')) return '🪟 ';
        if (n.includes('close')) return '✖️ ';
        if (n.includes('get') && n.includes('content')) return '📖 ';
        return '🔧 ';
    }

    shortenToolName(name) {
        const n = name.toLowerCase();
        if (n.includes('navigate')) return 'browser_navigate';
        if (n.includes('click')) return 'browser_click';
        if (n.includes('fill')) return 'browser_fill';
        if (n.includes('screenshot') || n.includes('snapshot')) return 'browser_snapshot';
        if (n.includes('scroll')) return 'browser_scroll';
        if (n.includes('wait')) return 'browser_wait_for';
        if (n.includes('goto')) return 'browser_goto';
        return name;
    }

    // === 配置 ===

    async loadConfig() {
        try {
            const res = await fetch('/api/config');
            const config = await res.json();
            this.apiKeyInput.value = config.apiKey || '';
            this.chromePathInput.value = config.chromePath || '';
            this.modelSelect.value = config.model || 'deepseek-chat';
        } catch (e) {}
    }

    async getConfig() {
        try {
            const res = await fetch('/api/config');
            return await res.json();
        } catch (e) { return {}; }
    }

    async saveConfig() {
        const config = {
            apiKey: this.apiKeyInput.value.trim(),
            chromePath: this.chromePathInput.value.trim(),
            model: this.modelSelect.value
        };
        try {
            const res = await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(config)
            });
            const result = await res.json();
            if (result.success) {
                this.addSystemMessage('✅ 配置已保存');
            }
        } catch (e) {
            this.addSystemMessage('❌ 保存失败');
        }
    }

    async loadHistory() {
        try {
            const res = await fetch('/api/tasks');
            const tasks = await res.json();
            if (!tasks || tasks.length === 0) {
                this.historyList.innerHTML = '<p style="color:#999;text-align:center;padding:40px;">暂无历史记录</p>';
                return;
            }
            this.historyList.innerHTML = tasks.map(t => `
                <div class="history-item">
                    <div class="history-task">${this.escapeHtml(t.task)}</div>
                    <div class="history-time">${new Date(t.timestamp).toLocaleString('zh-CN')}</div>
                    ${t.result ? `<div class="history-result">${this.escapeHtml(t.result)}</div>` : ''}
                </div>
            `).join('');
        } catch (e) {
            this.historyList.innerHTML = '<p style="color:#999;text-align:center;padding:40px;">加载失败</p>';
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});
