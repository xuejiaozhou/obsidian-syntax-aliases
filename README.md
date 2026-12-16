# Markdown Syntax Aliases · 中文语法别名

为 Obsidian 设计的本地插件。参考 [Md-SyntaxAliases](https://github.com/sysescool/Md-SyntaxAliases) 的交互方式独立实现。只处理当前编辑器新键入的符号，不扫描改写已有笔记，不联网。安装包同时包含可读源码和测试。

## 安装

1. 解压后，把整个 obsidian-syntax-aliases 文件夹放进笔记库的 .obsidian/plugins/ 目录。在 macOS 访达按 Cmd + Shift + . 可显示隐藏目录。
2. 确认文件层级为 .obsidian/plugins/obsidian-syntax-aliases/manifest.json，旁边有 main.js 和 styles.css。无需安装 Node.js。
3. 重新加载 Obsidian，进入「设置 → 第三方插件」启用 Markdown Syntax Aliases。首次使用请在空白笔记手打下表中的示例，粘贴不会触发。
4. 如果已开启 Easy Typing，先暂时停用它测试。需要同时使用时，仅让一个插件负责行首引用、反引号、公式和括号配对等重叠规则。可在本插件中清空某行别名。两个插件的执行顺序与输入法有关，尚未做联合实机验证。

## 手打示例

| 输入 | 结果 |
|---|---|
| 》引用 | >引用 |
| ＃＃ 标题 | ## 标题 |
| 1。 条目 | 1. 条目 |
| － 【 】 任务 | - [ ] 任务 |
| 【文档】（地址） | [文档](地址) |
| ！【图】（地址） | ![图](地址) |
| 【【 | 自动生成双链，光标在中间 |
| ！【【 | 生成嵌入，光标在中间 |
| 》 【！note】 | > [!note] |
| 行首 ·代码· | 行内代码 |
| 行首 ￥x￥ | $x$ |
| 《三体》、价格￥100、卡尔·马克思、【备注】 | 保留原文 |

另支持行首列表、全角星号和下划线、表格竖线、成对波浪线、全角等号高亮和脚注。行首符号转换不自动补空格，请按 Markdown 语法手打空格。中文方括号后紧接中文圆括号会被视作链接。部分符号（如全角星号）在代码外直接转换。

## 设置与撤销

- 设置页可调整延迟（默认 100 毫秒），开关双链或公式，修改每个符号对应的别名。在符号表内滚动查看全部规则，左列可编辑，右列显示替换结果。多个单字符用逗号分隔，重复时靠前的规则优先。恢复默认符号会覆盖自定义映射。
- Cmd/Ctrl + Z 可撤销刚发生的转换。继续输入后，可在命令面板运行「撤销上次符号转换」，只恢复当前编辑器最近一次仍未被改写的转换。可自行绑定快捷键。
- 临时停用可运行「切换语法别名」。关闭插件不会回滚已保存的笔记。

## 支持边界

仅在 Markdown 编辑模式使用。跳过粘贴、拖放、自动补全、多光标、普通多字符提交、文首 YAML 和常见代码区域。自动配对的括号作为一次输入处理。以半角 Markdown 分隔符为基础判断上下文，嵌套链接、跨行公式、复杂代码围栏和第三方输入法特殊事件可能无法准确识别。暂不实现 Joplin 专有扩展开关、目录和上标省略号。无全库替换功能。

## 开发

Node.js 22.13+ 或 24+。npm ci 后执行 npm test。node build.js 将 rules.js 和 plugin.js 合并为 main.js。测试使用真实 CodeMirror 6、jsdom 和模拟 Obsidian 插件接口。运行时由 Obsidian 提供依赖。发布时需要 main.js、styles.css 和 manifest.json。

### macOS 开发测试

先打开 second-brain 笔记库，在访达中双击「开发测试.command」。脚本使用本机 Node.js，首次运行在 ~/second-brain/.obsidian/plugins 中创建插件目录软链接并安装 [Hot Reload 0.3.1](https://github.com/pjeby/hot-reload/releases/tag/0.3.1)。使用已校验的本地缓存，缺失时从 GitHub 下载并核对 SHA-256。不会替换已有的同名安装。脚本通过 Obsidian CLI 尝试启用这两个插件。若提示未启用，重新加载应用，在第三方插件中开启 Markdown Syntax Aliases 和 Hot Reload。

- 保持终端窗口开启。修改 rules.js 或 plugin.js 后，保存会自动生成 main.js，styles.css 的改动也会同步到开发目录，Hot Reload 负责重载。语法错误会保留上一次构建。修改 manifest.json 后建议重载应用。
- 通过 Ctrl+C 停止监听，软链接和插件会保留。下次双击脚本或在仓库运行 npm run dev。单独运行 npm run dev 只负责构建和监听，不修改任何笔记库配置。
- 软链接指向 .dev/obsidian-syntax-aliases/，只包含运行文件、热重载标记与本地设置。不要直接编辑 main.js。不要清理 .dev/ 中的 data.json，清理被忽略文件前先备份设置。
- 其他库可执行 node dev.js --vault "/实际的笔记库路径"。退出开发模式时先在 Obsidian 中停用插件，确认插件目录是软链接后只移除此链接。保留或单独停用 Hot Reload。
