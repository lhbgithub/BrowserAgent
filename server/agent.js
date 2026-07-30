const OpenAI = require('openai');
const { v4: uuidv4 } = require('uuid');

class Agent {
    constructor(apiKey, browser, callbacks = {}) {
        this.apiKey = apiKey;
        this.browser = browser;
        this.callbacks = callbacks;
        this.maxSteps = 50;
        this.conversationHistory = [];
        this.actionHistory = [];

        this.client = new OpenAI({
            apiKey: this.apiKey,
            baseURL: 'https://api.deepseek.com/v1'
        });
    }

    emit(type, data) {
        if (this.callbacks[type]) {
            this.callbacks[type](data);
        }
    }

    log(message) {
        console.log(`[Agent] ${message}`);
        this.emit('log', message);
    }

    async execute(taskDescription) {
        this.log(`开始执行任务: ${taskDescription}`);
        this.actionHistory = [];

        this.conversationHistory = [
            {
                role: 'system',
                content: this.getSystemPrompt()
            },
            {
                role: 'user',
                content: `用户任务: ${taskDescription}\n\n请分析这个任务，并决定第一步操作。你必须先执行一个具体操作（如 navigate 打开浏览器），然后根据结果再决定下一步。绝对不能在没有执行任何操作的情况下就标记为完成。`
            }
        ];

        let stepCount = 0;
        let result = '';

        while (stepCount < this.maxSteps) {
            stepCount++;

            try {
                const decision = await this.makeDecision();

                // 发送 thinking
                if (decision.thought) {
                    this.emit('thinking', { text: decision.thought });
                }

                // 发送 tool-call
                const callId = `call_${stepCount}`;
                const callStartTime = Date.now();
                this.emit('tool-call', {
                    id: callId,
                    tool: decision.action,
                    args: decision,
                    thinking: decision.thought || ''
                });

                // 验证：complete 操作必须在至少执行过一个有效操作之后
                if (decision.action === 'complete') {
                    if (this.actionHistory.length === 0) {
                        this.log('警告: AI 试图在未执行任何操作时标记完成，拒绝该决策');
                        this.emit('tool-result', {
                            callId,
                            result: '拒绝: 尚未执行任何操作',
                            duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                        });
                        this.conversationHistory.push({
                            role: 'user',
                            content: '你还没有执行任何浏览器操作！请先执行具体操作（如 navigate 打开网页），然后再决定是否完成。'
                        });
                        continue;
                    }

                    const lastAction = this.actionHistory[this.actionHistory.length - 1];
                    if (lastAction.status === 'failed') {
                        this.log('警告: 最近操作失败，拒绝完成决策');
                        this.emit('tool-result', {
                            callId,
                            result: '拒绝: 最近操作失败',
                            duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                        });
                        this.conversationHistory.push({
                            role: 'user',
                            content: `上一步操作失败了: ${lastAction.error}\n\n任务尚未完成，请继续尝试其他方法。`
                        });
                        continue;
                    }

                    this.log('任务完成');
                    result = decision.result || '任务已成功完成';
                    this.emit('tool-result', {
                        callId,
                        result: result,
                        duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                    });
                    break;
                }

                if (decision.action === 'error') {
                    this.log(`遇到错误: ${decision.message}`);
                    this.emit('tool-result', {
                        callId,
                        result: `错误: ${decision.message}`,
                        duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                    });
                    result = `任务执行失败: ${decision.message}`;
                    break;
                }

                if (decision.action === 'think') {
                    this.log(`思考: ${decision.thought || ''}`);
                    this.emit('tool-result', {
                        callId,
                        result: '思考中...',
                        duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                    });
                    this.conversationHistory.push({
                        role: 'assistant',
                        content: JSON.stringify(decision)
                    });
                    this.conversationHistory.push({
                        role: 'user',
                        content: '思考完毕，请执行一个具体操作（navigate/click/fill/press 等）来推进任务。'
                    });
                    continue;
                }

                // 执行操作
                const executionResult = await this.executeAction(decision);
                const isSuccess = !executionResult.startsWith('操作失败') && !executionResult.startsWith('错误');

                this.actionHistory.push({
                    action: decision.action,
                    params: decision,
                    status: isSuccess ? 'success' : 'failed',
                    result: executionResult,
                    error: isSuccess ? null : executionResult
                });

                this.log(`${decision.action} ${isSuccess ? '成功' : '失败'}: ${executionResult}`);

                // 发送 tool-result
                this.emit('tool-result', {
                    callId,
                    result: executionResult,
                    duration: ((Date.now() - callStartTime) / 1000).toFixed(1) + 's'
                });

                // 反馈给 AI
                this.conversationHistory.push({
                    role: 'assistant',
                    content: JSON.stringify(decision)
                });

                this.conversationHistory.push({
                    role: 'user',
                    content: `操作结果: ${executionResult}\n\n当前已执行 ${this.actionHistory.length} 个操作。请根据结果决定下一步。如果任务已完成，请回复 {"action": "complete", "result": "任务完成结果"}。如果需要继续，请回复下一步操作。`
                });

                if (isSuccess) {
                    await this.browser.wait(500);
                }

            } catch (err) {
                this.log(`步骤执行失败: ${err.message}`);
                this.emit('tool-result', {
                    callId: `call_${stepCount}`,
                    result: `操作失败: ${err.message}`,
                    duration: '0s'
                });
                this.actionHistory.push({
                    action: 'unknown',
                    status: 'failed',
                    error: err.message
                });
                this.conversationHistory.push({
                    role: 'user',
                    content: `上一步操作失败: ${err.message}\n\n请分析错误并决定下一步操作。`
                });
            }
        }

        if (stepCount >= this.maxSteps) {
            this.log('达到最大步骤数，任务终止');
            result = '任务执行达到最大步骤限制';
        }

        return result;
    }

    async makeDecision() {
        try {
            const response = await this.client.chat.completions.create({
                model: 'deepseek-chat',
                messages: this.conversationHistory,
                temperature: 0.7,
                max_tokens: 2000
            });

            const content = response.choices[0].message.content;

            try {
                const decision = this.parseDecision(content);
                this.log(`AI 决策: ${decision.action}`);
                return decision;
            } catch (parseError) {
                const jsonMatch = content.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                    try {
                        const decision = JSON.parse(jsonMatch[0]);
                        this.log(`AI 决策（提取）: ${decision.action}`);
                        return decision;
                    } catch (e) {}
                }
                this.log(`AI 响应（非 JSON）: ${content}`);
                return {
                    action: 'think',
                    thought: content
                };
            }

        } catch (err) {
            this.log(`AI 决策失败: ${err.message}`);
            throw new Error(`AI 决策失败: ${err.message}`);
        }
    }

    parseDecision(content) {
        const decision = JSON.parse(content);
        if (!decision.action) {
            throw new Error('缺少 action 字段');
        }
        return decision;
    }

    async executeAction(decision) {
        const { action, ...params } = decision;

        try {
            switch (action) {
                case 'navigate':
                    return await this.actionNavigate(params.url);
                case 'click':
                    return await this.actionClick(params.selector);
                case 'fill':
                    return await this.actionFill(params.selector, params.text);
                case 'press':
                    return await this.actionPress(params.key);
                case 'scroll':
                    return await this.actionScroll(params.direction, params.distance);
                case 'wait':
                    return await this.actionWait(params.duration);
                case 'read':
                    return await this.actionRead();
                case 'think':
                    return `思考中: ${params.thought || '正在分析...'}`;
                case 'complete':
                    return '任务完成';
                case 'error':
                    return `错误: ${params.message}`;
                default:
                    return `未知操作: ${action}`;
            }
        } catch (err) {
            return `操作失败: ${err.message}`;
        }
    }

    async actionNavigate(url) {
        if (!url) return '错误: 缺少 URL 参数';
        await this.browser.openPage(url);
        const title = await this.browser.getTitle();
        return `成功导航到 ${url}，页面标题: ${title}`;
    }

    async actionClick(selector) {
        if (!selector) return '错误: 缺少选择器参数';
        await this.browser.click(selector);
        await this.browser.wait(1000);
        return `成功点击元素: ${selector}`;
    }

    async actionFill(selector, text) {
        if (!selector || !text) return '错误: 缺少选择器或文本参数';
        await this.browser.fill(selector, text);
        return `成功填充文本到 ${selector}`;
    }

    async actionPress(key) {
        if (!key) return '错误: 缺少按键参数';
        await this.browser.press(key);
        return `成功按键: ${key}`;
    }

    async actionScroll(direction = 'down', distance = 300) {
        await this.browser.scroll(direction, distance);
        return `成功滚动页面 ${direction} ${distance}px`;
    }

    async actionWait(duration = 1000) {
        await this.browser.wait(duration);
        return `等待 ${duration}ms 完成`;
    }

    async actionRead() {
        const content = await this.browser.getPageContent();
        const url = await this.browser.getCurrentUrl();
        const title = await this.browser.getTitle();
        const truncatedContent = content.length > 500
            ? content.substring(0, 500) + '...(内容已截断)'
            : content;
        return `页面: ${title}\nURL: ${url}\n内容: ${truncatedContent}`;
    }

    getSystemPrompt() {
        return `你是一个浏览器自动化助手，负责控制浏览器完成用户的任务。

## 可用操作（必须以 JSON 格式回复）

1. 导航到网页:
{"action": "navigate", "url": "https://example.com"}

2. 点击元素:
{"action": "click", "selector": "CSS选择器"}

3. 填充文本:
{"action": "fill", "selector": "CSS选择器", "text": "要填充的文本"}

4. 按键:
{"action": "press", "key": "Enter"}

5. 滚动页面:
{"action": "scroll", "direction": "down", "distance": 300}

6. 等待:
{"action": "wait", "duration": 1000}

7. 读取页面内容:
{"action": "read"}

8. 完成任务:
{"action": "complete", "result": "任务完成结果"}

## 严格规则

1. 你必须**先执行操作，再报告结果**。绝对不能在没有执行任何操作的情况下就标记完成。
2. 对于"打开百度"这类任务，第一步必须是 navigate 到百度，然后才能 complete。
3. 每次只执行一个操作，根据操作结果再决定下一步。
4. 使用合理的 CSS 选择器（如 input[name='q'], .search-btn, #submit, textarea）。
5. 如果操作失败，换一种方法重试，不要立即放弃。
6. 适当等待页面加载（使用 wait 操作）。
7. 只有当你确认任务已完成时，才能使用 complete 操作。
8. 不要返回 think 操作，直接执行具体操作。

请始终以 JSON 格式回复，不要添加其他文字。`;
    }
}

module.exports = { Agent };
