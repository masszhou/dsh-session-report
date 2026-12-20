# SessionReport · 会话报告

A DSH conversation tab for one session, not a leaderboard. Local observations, tool evidence and optional model judgments are kept separate. There is no overall grade.

在已有消息的会话顶部打开 **Report**，查看当前会话。切换轮次或步骤，选择一根柱形查看当时的生成构成、用量或工具调用。红色数字表示时间区间内记录到的失败事件，并非错误率。左右键移动选择，Home / End 跳到首尾。快照在打开和会话运行状态变化时更新；长任务中可点“刷新”。

插件界面默认跟随 DSH。在 **插件 → 会话报告 → 报告界面语言** 选择「跟随 DSH」「简体中文」或「English」。选择自动保存，同一 DSH 配置下的会话和浏览器共享设置，不再读取旧版浏览器偏好。回顾生成语言独立选择，切换界面不会重新发送请求或改写历史。

## 五个视图

- **概览**：整个会话的用量、跨度、轮内耗时、压缩、产出及构成。短会话优先按步骤显示。选择柱形只更改该柱的说明，不会改变会话汇总。
- **失败事件**：区分工具错误、命令异常退出、模型错误、轮次失败。显示时间、轮次、工具和错误类别，不复制完整错误输出。另列重复探索。
- **联网与记忆**：查看可识别的搜索、记忆读取、HTTP(S) 域名和脱敏路径。按域名或路径筛选。没有后台抓包或主动探测网站。
- **子 Agent**：按委派关系单列子会话的消耗、失败和网络记录。普通分支和继承的执行记录不计入子会话。无法读取的子会话单独提示。
- **历次回顾**：选择 DSH 中的供应商、模型和回顾语言，点击“预览发送内容”。检查摘录后再点击“确认发送”。生成期间可以在插件分区间切换。每次回顾用新的快照，不喂入之前的评论，不回写聊天。按保存时间倒序展示。

## 读数边界

| 指标 | 统计口径 |
| --- | --- |
| Token 消耗 | 累加有完整用量的模型消息和压缩摘要。DSH 将未缓存输入、缓存读、缓存写分开记录。总量是三项输入加输出，不另加推理。查看用量覆盖数，缺报不代表没有消耗。不是货币账单。 |
| 生成构成 | 回答、工具参数、推理分别除以三者可观测总和。回答含过程说明，工具参数不含工具返回。优先采用上报推理量，否则估算可见的推理块长度。文本约每 4 个 UTF-16 单元折算 1 Token 并计封装开销；不同语言误差不同。缺少推理时不展示合并产出比例。比例不是有效产出率。 |
| 系统提示词 | 最近一次模型消息之前，按日志中的消息替换重建输入。系统消息估算量 / 全部输入估算量（含工具定义）。图像只含元数据。不是历史各请求累加。 |
| 时间 | 从首轮开始至末轮结束为跨度；各轮起止累计为轮内耗时，含工具和轮内等待，不含轮间空闲。不是 CPU 时间。独立手动压缩可能不落入任何一轮。 |
| 产出 | 独立回复是有可见文本、无工具调用、未中断的模型消息。交付文件按 `deliverables/presented` 的路径去重。提交依赖成对的前台 Git 命令和成功回执，按哈希去重，可能漏掉静默或后台提交。不扫描工作区。正式目标采用 DSH 的完成标记；用户是否满意须另行评估。 |
| 失败、重复 | 一次底层故障可能同时导致模型和轮次失败。用户取消不算失败。参数相同的受支持读取、搜索、抓取、记忆及简单探查命令出现至少两次即成一组，次数含首次，展示首次位置。重复不等于浪费。 |
| 联网与记忆 | 搜索、记忆检索按识别到的调用计数，含失败。网址来源包括已知工具、结果元数据和命令字面量。区分工具成功、失败、仅请求及仅提及。去掉凭据、查询、片段，对动态路径做保守遮盖。重定向可能有两条记录。动态脚本、间接访问、中间跳转及非标准 MCP 名称可能漏报。不是完整安全审计。 |

## 数据与模型

事实视图按需通过 DSH 的 owner 专用接口读取会话日志。插件不复制原始日志，不注册可代替用户确认外发的 Agent 工具。模型目录来自已配置的 DSH 供应商。预览草稿保留在内存，十分钟内只能使用一次，最多保留 32 份。

回顾消息包含数字摘要、开头及近期的部分用户发言和近期助手可见文本，每条最多 320 个字符。不会直接附上原始思维链、工具输出、系统提示词、子会话正文或历史评论。常见凭据会被过滤，但**脱敏不能保证覆盖所有私人信息**。预览如有敏感内容，请取消。确认后会将预览发送给所选模型，可能产生供应商费用。

回顾会按所选模型支持的推理强度准备独立请求。优先使用已配置的有效推理档位；缺少有效档位时，从模型声明的 low、medium、high 中依次选择。没有这些档位时沿用适配器默认值。生成限时 120 秒，插件不自动重试。失败时只展示错误类别，不显示可能包含私密数据的原始供应商报错。

回顾涵盖上下文效用、近期进展、目标一致性、重复探索、历史干扰、交接和新增知识，单列目标数和可能的误判。提示词要求每项一句、无依据时说明证据不足。长会话只抽样，并不代表模型逐条读过完整历史。模型回顾是主观判断，与事实分开展示。

为兼容旧版历史，保留原本机持久化位置：`$DSH_PROFILE_DIR/data/dsh-session-lifecycle/reviews/<会话 ID 的 SHA-256>/`。无配置目录时使用 `DSH_HOME` 或 `~/.dsh` 作为根目录。每份结果独立写入，含生成时间、模型、统计快照和评论，不保存预览原文。未加密，独立于聊天记录，不随会话删除自动清除。

## Installation and verification

For updates, add `git+https://github.com/masszhou/dsh-plugin-index.git` in **Plugins → Discover** and install **Session report** (`dsh-session-report`). Refresh the index for new versions. The release points to an exact commit on `main`; installing a local link instead is for development only. When switching from the former local plugin, remove the old link first. Keep its review data directory intact. No build, separate server or Context plugin is needed. DSH installs the schema dependency. Open **Report** in a non-empty conversation. Use the view overflow menu when space is limited. Choose **Plugins → Session report → Report language** to set the interface language across this profile. The tab always reads **Report**.

Version 0.1.4 adds DSH Web 0.3.0-rc.4 support alongside the existing 0.2.3-alpha.2 range. Use Node 24 for development. Run `npm ci --ignore-scripts`, then `node --check client.js && node --check index.js && node --test` for syntax and offline tests. Tests use synthetic sessions and model responses without contacting a provider. For manual verification, compare a long task with a short session, inspect a known failed command and a URL with a query, then check the preview and cancel. Only run a real review with an approved provider and inspected content.
