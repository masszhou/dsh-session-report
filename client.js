window.__ModuleLoader__.load({
  id: 'dsh-session-report',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useRef } = React
    const ns = 'dsh-session-report'
    const labels = {
      title: ['SessionReport', 'SessionReport'],
      tab: ['Report', 'Report'],
      interfaceLanguage: ['Report language', '报告界面语言'],
      auto: ['Follow DSH', '跟随 DSH'],
      scope: [
        'Runtime Cell only. The selected model receives the prior briefing and current turn excerpts. Missing turns are filled in order. Historical updates require confirmation. Charges may apply.',
        '仅建议在 Runtime Cell 使用。模型读取上版简报和本轮摘录，按序补齐缺项。历史更新需确认，可能计费。',
      ],
      summaryModel: ['Briefing model', '简报模型'],
      upgrade: ['Update', '更新'],
      currentContent: ['Up to date', '已是最新'],
      upgradeConfirm: ['Confirm update', '确认更新'],
      dismiss: ['Cancel', '取消'],
      updateTitle: ['Update archived content', '更新历史内容'],
      keepMain: ['Keep conclusion and topic chart', '保留结论与主题图'],
      initMain: ['Create briefing from archive', '从旧摘要初始化简报'],
      renewMain: ['Refresh conclusion and topic chart', '更新结论与主题图'],
      renewLessons: ['Update lessons', '更新经验教训'],
      keepLessons: ['Keep lessons', '保留经验教训'],
      estimateCalls: ['Expected model calls', '预计模型调用'],
      resumeCount: ['Saved checkpoints', '已完成并保存'],
      updating: ['Updating archive', '正在更新历史内容'],
      updateCost: ['Of which updates', '其中历史更新'],
      updateNotice: [
        'Calls may incur charges. Unrecorded historical tokens cannot be recovered. The current report stays visible until all updates succeed.',
        '调用模型可能产生费用。旧版未记录的用量无法补回。全部成功前仍显示原简报。',
      ],
      indicator: ['Indicator', '关联特征'],
      versions: ['Content versions', '内容版本'],
      legacyVersion: ['Unknown release', '旧版版本号未知'],
      STALE_UPDATE: ['Preview expired. Refresh and review the new scope.', '更新范围已变化，请刷新后重新核对。'],
      briefTotal: ['Briefing tokens', '简报总用量'],
      briefPartial: ['Reported briefing tokens', '简报已知用量'],
      briefMissing: ['Usage unavailable', '用量未记录'],
      briefScope: [
        'Session-wide briefing calls, including retries. Input includes cache. Output includes reasoning. Excludes main chat usage.',
        '本会话简报的累计输入与输出，含缓存、推理和重试，不含主对话。切换快照不改变总数。',
      ],
      briefCoverage: ['Calls with usage', '有用量的请求'],
      unmetered: ['Older snapshots without usage', '未记录用量的旧快照'],
      lessons: ['Lessons learned', '经验教训'],
      earlierLessons: ['Earlier lessons', '更早的经验教训'],
      inputRise: ['Largest input rise', '最大输入增量'],
      inputDrop: ['Largest input drop', '最大输入降幅'],
      previousTurn: ['Previous snapshot', '上一轮'],
      nextTurn: ['Next snapshot', '下一轮'],
      latest: ['Latest', '最新'],
      earlier: ['Earlier phases', '较早阶段'],
      later: ['Later phases', '较晚阶段'],
      clearFocus: ['Clear focus', '取消聚焦'],
      asOf: ['As of turn %n', '截至第 %n 轮'],
      topics: ['Topics', '全部主题'],
      onlyCurrent: ['Filter to current phase', '只看本阶段'],
      currentStage: ['Current phase', '本阶段'],
      allTopics: ['Show all', '显示全部'],
      unchanged: ['No change', '无新进展'],
      status_done: ['Done', '已完成'],
      status_active: ['In progress', '推进中'],
      status_waiting: ['Waiting', '等待'],
      status_blocked: ['Blocked', '受阻'],
      status_paused: ['Paused', '暂停'],
      oldTurns: ['Archived turn summaries', '旧版逐轮摘要'],
      follow: ['Follow each turn’s model', '跟随每轮工作模型'],
      off: ['Off · read archive only', '关闭 · 仅读取归档'],
      pending: ['Updating briefing…', '正在更新简报…'],
      retry: ['Retry this turn', '重试本轮'],
      legacy: ['Earlier retrospectives', '旧版回顾'],
      saving: ['Saving…', '正在保存…'],
      saved: ['Saved', '已保存'],
      readOnly: ['Settings are read-only.', '设置为只读。'],
      rejected: ['Not saved. Please try again.', '未保存，请重试。'],
      monitor: ['Turns Monitor', '轮次监测'],
      stepCount: ['Steps per turn', '每轮步数'],
      first: ['Starting context', '起始上下文'],
      growth: ['Context growth', '上下文净增长'],
      perStep: ['Cache read / step', '每步缓存读取'],
      last: ['Last input', '末次输入'],
      reported: ['Steps with usage', '有用量的步骤'],
      prune: ['Pruning events', '裁剪记录'],
      compactFailed: ['Failed compactions', '压缩失败'],
      abort: ['Aborted', '已中止'],
      unfinished: ['Open', '未结束'],
      incomplete: ['Partial data', '数据不完整'],
      sinceStart: ['Compactions through this turn', '截至该轮已压缩'],
      handoff: ['Handoff check', '交接参考'],
      handoffNow: [
        'Two compactions reached. Save outcomes, outstanding work and the next action before continuing in a new session.',
        '已达到两次压缩。建议归档结论、未完成事项和下一步，交给新会话。',
      ],
      handoffFail: [
        'Compaction failed. Check the error and prepare a handoff before another long task.',
        '本轮压缩失败。先检查报错，下一段长任务前优先准备交接。',
      ],
      handoffNote: [
        'If the next task can start from a short brief, this is a point to consider handing off.',
        '如果下一项任务只需要一份简短交接说明就能开始，可以在这里交接。',
      ],
      keepSize: ['If input stays at', '假设每步输入保持在'],
      moreSteps: ['More steps', '后续步数'],
      projected: ['Projected input', '预计累计输入'],
      observedInput: ['Recorded input after this turn', '此轮之后实际累计输入'],
      replayScope: [
        'Replay uses subsequent logged steps, including steps after compaction. Only steps with ordinary input usage contribute to the sum.',
        '回看取后续已记录的步骤，可能跨越压缩。实际输入只加总有普通请求用量的步骤。',
      ],
      forecastNote: [
        'Uses the last reported input. Excludes growth, output and future compaction. Not a cost estimate.',
        '按本轮末次上报输入估算，未计后续增长、输出或压缩。此数值不代表费用。',
      ],
      monitorTip: [
        'Select a column to compare all four metrics. Each row has its own scale.',
        '选一列查看该轮的四项指标。每行单独缩放，横向比较。',
      ],
      monitorScope: [
        'Steps include attempts. Starting context and growth use the first and last reported ordinary inputs, including cache. Growth is last minus first and can be negative after pruning. One sample gives zero observed change.',
        '步数含未完成的尝试。起始上下文取首个有用量记录的普通请求输入，含缓存。净增长为末次减首次，裁剪后可为负，只有一次记录时为 0。',
      ],
      monitorCache: [
        'Cache read per step divides ordinary cache reads by steps with usage. Summary calls are excluded. A dash means unavailable. A missing cache field counts as zero only if totals reconcile. Incomplete rows cover reported steps only.',
        '每步缓存读取为普通请求缓存读取合计除以有用量的步数，排除压缩摘要。横线表示未知。缺少缓存字段时，仅在总量能对齐时按 0 计。数据不完整时只统计有记录的步骤。',
      ],
      monitorEvents: [
        'Flags show pruning, failed compactions and successful summaries within a turn. A handoff is never automatic.',
        '标记分别表示轮内的裁剪、压缩失败和成功生成摘要。交接提示不会自动结束会话。',
      ],
      allTurns: ['All turns', '全部轮次'],
      maximum: ['Highest', '最高'],
      previous: ['Previous turn', '上一轮'],
      next: ['Next turn', '下一轮'],
      overview: ['Overview', '概览'],
      failures: ['Failure events', '失败事件'],
      web: ['Network & memory', '联网与记忆'],
      agents: ['Subagents', '子 Agent'],
      reviews: ['Briefing', '简报'],
      update: ['Refresh', '刷新'],
      loading: ['Reading session…', '正在读取会话…'],
      fresh: ['Snapshot', '快照'],
      noReviews: ['No earlier retrospectives.', '暂无旧版回顾。'],
      MODEL_UNAVAILABLE: ['Model unavailable. Choose another model.', '模型不可用，请重新选择。'],
      REVIEW_UNKNOWN: [
        'Previous request interrupted. Check provider usage before retrying.',
        '上次请求中断，重试前请核对供应商用量。',
      ],
      REVIEW_FAILED: [
        'Generation did not finish. Check the provider or try another model.',
        '生成未完成，请检查供应商或换用其他模型。',
      ],
      REVIEW_EFFORT: [
        'The model rejected the reasoning level. Check the model settings or select another model.',
        '模型不接受当前推理强度，请检查模型配置或更换模型。',
      ],
      REVIEW_AUTH: [
        'Access denied. Check credentials and model permissions.',
        '访问被拒绝，请检查供应商凭据和模型权限。',
      ],
      REVIEW_RATE_LIMIT: ['Provider rate limit reached. Try again later.', '供应商限流，请稍后重试。'],
      REVIEW_TIMEOUT: [
        'Generation timed out. Check the connection or try a faster model.',
        '生成超时，请检查网络或换用响应更快的模型。',
      ],
      REVIEW_REJECTED: [
        'Provider rejected the request. Check model compatibility.',
        '供应商拒绝请求，请检查模型兼容性。',
      ],
      REVIEW_PROVIDER: [
        'Provider unavailable. Check the connection and try again later.',
        '暂时无法访问供应商，请检查网络后重试。',
      ],
      REVIEW_TRUNCATED: [
        'Summary exceeded the output limit. Try another model.',
        '摘要达到了输出上限，请换用其他模型。',
      ],
      INVALID_REVIEW: ['Invalid briefing. Retry this turn.', '简报格式无效，请重试本轮。'],
      STORAGE_FAILED: [
        'Could not read or save the local archive. Check storage permissions.',
        '无法读写本地归档，请检查存储权限。',
      ],
      UNAVAILABLE: ['Could not load data. Refresh to retry.', '无法读取数据，请刷新重试。'],
      goals: ['Goals identified', '识别的目标'],
      context: ['Context utility', '上下文效用'],
      progress: ['Recent progress', '近期进展'],
      alignment: ['Goal alignment', '目标一致性'],
      redundancy: ['Redundancy', '重复探索'],
      interference: ['Context interference', '上下文干扰'],
      transfer: ['Handoff', '交接难度'],
      knowledge: ['Knowledge gained', '知识增量'],
      mistakes: ['Possible misjudgments', '可能的误判'],
      step: ['Step', '步骤'],
      turn: ['Turn', '轮次'],
      turns: ['Turns', '轮数'],
      steps: ['Replies with or without tools', '模型消息'],
      start: ['Start', '开始'],
      span: ['Elapsed span', '会话跨度'],
      active: ['Time in turns', '轮内耗时'],
      tools: ['Tool calls', '工具调用'],
      tokens: ['Total tokens', '总 Token'],
      cumulative: ['Cumulative usage', '累计用量'],
      latestInput: ['Latest context', '最近一次输入'],
      uncached: ['Uncached input', '未缓存输入'],
      cacheWrite: ['Cache write', '缓存写入'],
      peakInput: ['Peak input', '单次输入峰值'],
      highestRead: ['Highest cache read', '缓存读取最多'],
      gain: ['Largest increase', '最大增量'],
      vsTurn: ['vs previous turn', '较上一轮'],
      vsStep: ['vs previous step', '较上一步'],
      peakNote: ['Largest reported prompt per bar, including cached input', '每柱取单次上报输入的最大值，含缓存'],
      readNote: ['Cache tokens read per bar · % of input', '每柱为该段缓存读取量，百分比为其占输入的比例'],
      missingUsage: ['Not reported', '未上报'],
      estimateGap: ['Estimate − reported input', '估算值 − 上报输入'],
      input: ['Input', '输入'],
      output: ['Output', '输出'],
      cache: ['Cache read', '缓存读取'],
      system: ['System prompt · estimated share', '系统提示词 · 估算占比'],
      mixed: ['Latest input mix · estimated tokens', '最近输入构成 · 估算 Token'],
      prompt: ['System prompt', '系统提示词'],
      schemas: ['Tool schemas', '工具定义'],
      human: ['User messages', '用户消息'],
      assistant: ['Assistant messages', '助手消息'],
      injected: ['Injected context', '注入上下文'],
      skills: ['Skill injections', '技能注入'],
      calls: ['Tool calls & results', '工具调用与返回'],
      definitions: ['Token component definitions', 'Token 成分定义'],
      promptDef: ['System messages active for the request.', '该请求生效的系统消息。'],
      schemasDef: [
        'Names, descriptions and parameter schemas in the request header.',
        '请求头中的工具名、描述与参数结构。',
      ],
      humanDef: ['Messages submitted by the user.', '用户直接发出的消息。'],
      assistantDef: [
        'Earlier assistant text included in this request, including prior steps in this turn. Tool calls are counted separately.',
        '本次请求中保留的历史助手回复正文，包括本轮前面步骤的回复。工具调用单独统计。',
      ],
      injectedDef: [
        'Developer messages, runtime context, compaction summaries and other automatic inputs.',
        '开发者消息、运行环境、压缩摘要等自动注入内容。',
      ],
      skillsDef: [
        'Skill catalog, invocations and successful skill loads.',
        '技能目录、技能指令和成功加载的技能正文。',
      ],
      callsDef: [
        'Replayed tool names, arguments and results, excluding skill content.',
        '输入中重放的工具名、参数和返回，技能正文单列。',
      ],
      request: ['Request', '请求'],
      unknown: ['No confirmed result', '未确认结果'],
      shellOutput: ['Command output', '整条命令的输出'],
      truncated: ['Truncated by tool', '工具已截断'],
      returned: ['Command returned', '命令已返回'],
      running: ['In progress', '运行中'],
      response: ['Result', '结果'],
      reason: ['Error', '核心报错'],
      sources: ['Sources', '来源'],
      command: ['Command / arguments', '命令 / 参数'],
      hideMentions: ['Hide mentions', '隐藏仅提及'],
      compactions: ['Compactions', '压缩次数'],
      delivered: ['Outputs', '产出记录'],
      commits: ['Commit receipts', '提交回执'],
      artifacts: ['Presented files', '交付文件'],
      replies: ['Standalone replies', '独立回复'],
      completed: ['Goals marked complete', '标记完成的目标'],
      trend: ['Across turns', '各轮变化'],
      total: ['Usage', '用量'],
      generator: ['Input mix', '输入构成'],
      noTurn: ['No turns recorded yet.', '尚无轮次记录。'],
      blurb: [
        'Cumulative usage includes reported input, output and compaction. Uncached input excludes cache reads and writes. Latest context and peak input use ordinary requests including cache, excluding compaction. Cache read adds reported reads within each turn or step. A dash means no report. Changes compare adjacent bars with data. Elapsed span includes idle gaps between turns.',
        '累计用量含已上报的输入、输出与压缩。未缓存输入不含缓存读写。最近一次输入和单次峰值取普通模型请求的上报输入，含缓存，不含压缩请求。缓存读取按轮或步累加已上报的读取量。横线表示未上报，仅在相邻两柱都有数据时计算变化。会话跨度含轮间空闲，轮内耗时含等待。',
      ],
      inherited: [
        'Inherited work excluded. Earlier prompts can still affect context.',
        '不计继承的工作量，旧提示词仍可能影响上下文。',
      ],
      coverage: ['Messages with usage', '有用量记录的模型消息'],
      compactionCost: ['Compaction tokens', '压缩 Token'],
      limits: [
        'Each bar uses the last recorded request of that step or turn. Shares cover seven inputs and exclude reasoning and the response to that request. Estimates use roughly four UTF-16 units per token plus framing.',
        '每根柱取该步或该轮最后一次有记录的模型请求。占比以七类输入之和为分母，不含推理和该次请求生成的回复。约每 4 个 UTF-16 单元估算 1 Token，另计封装开销。',
      ],
      deliveryNote: [
        'Only recorded evidence counts. File paths are deduplicated. Goal status is not user acceptance.',
        '只计日志中的证据。交付文件按路径去重。目标状态不等于用户验收。',
      ],
      networkNote: [
        'Tool evidence only. A shell result describes the entire command. Mentions do not establish access. Excerpts may contain sensitive data.',
        '来自工具日志。Shell 结果对应整条命令，提及链接不能证明访问。摘录可能含敏感数据。',
      ],
      repeatNote: [
        'Repeated exploratory calls with matching parameters. A repeat may be necessary. Model errors and turn failures can overlap.',
        '相同参数的重复探索不一定多余。模型错误和轮次失败可能来自同一事件。',
      ],
      failureNote: [
        'Recorded events only. Commands and errors are excerpted and may contain sensitive data.',
        '只统计已记录的失败。命令和报错为原文摘录，可能含敏感数据。',
      ],
      searches: ['Search calls', '搜索调用'],
      memory: ['Memory lookups', '记忆检索'],
      sites: ['Domains requested', '请求域名'],
      network: ['Network & memory', '联网与记忆'],
      requested: ['Requested', '请求'],
      succeeded: ['Success', '成功'],
      failed: ['Failed', '失败'],
      mentioned: ['Mention only', '仅提及'],
      repeats: ['Repeated explorations', '重复探索组'],
      tool: ['Tool errors', '工具错误'],
      shell: ['Command exits', '命令异常退出'],
      modelError: ['Model errors', '模型错误'],
      turnError: ['Failed turns', '轮次失败'],
      none: ['No matching records.', '没有匹配的记录。'],
      childNote: [
        'Delegated sessions only, shown separately. Select a row to inspect evidence. Ordinary forks are excluded.',
        '只列委派的子会话，不计入主会话。展开可看证据。排除普通分支。',
      ],
      more: ['Show more', '显示更多'],
      depth: ['Depth', '层级'],
      events: ['Events', '事件'],
      method: ['How to read these numbers', '统计口径'],
      filter: ['Filter requests, results or tools', '筛选请求、结果或工具'],
      snapshots: ['Saved locally · newest first', '本机保存 · 最新在前'],
      live: ['Running', '运行中'],
      byTurn: ['Select a bar for details', '选择柱形查看明细'],
    }
    const dicts = Object.fromEntries(
      ['en', 'zh'].map((lang, i) => [
        lang,
        Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, v[i]])),
      ]),
    )
    const css = `
    .slc{--line:var(--dsw-alias-border-l2);--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--blue:var(--dsw-alias-link, var(--dsw-alias-state-business-primary));--green:var(--dsw-alias-state-success-primary);--red:var(--dsw-alias-state-error-primary);--paper:var(--dsw-alias-bg-layer-1);--soft:var(--dsw-alias-bg-layer-2);color:var(--ink);height:100%;min-height:0;box-sizing:border-box;overflow:auto;container-type:inline-size;font-size:13px;line-height:1.55;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;scroll-padding-bottom:calc(var(--dsh-composer-height,152px) + 18px)}
    .slc{--purple:#9666d8;--teal:#079b9a}
    .slc .monitorScroll{overflow-x:auto;padding:3px 2px;scroll-padding-left:152px}
    .slc .monitorGrid{display:flex;align-items:stretch;gap:2px;--lane:68px;--label:148px}
    .slc .monitorLabels{position:sticky;left:0;z-index:2;flex:0 0 var(--label);background:var(--paper);box-shadow:1px 0 var(--line)}
    .slc .monitorLabels>div,.slc .monitorCol>span{display:flex;flex-direction:column;height:var(--lane);justify-content:center;border-bottom:1px solid var(--line)}
    .slc .monitorLabels b{font-size:18px;line-height:1.35;font-weight:600;letter-spacing:-.02em}
    .slc .monitorLabels button{width:fit-content;padding:0;border:0;background:transparent;color:var(--blue);font-size:11px}
    .slc .monitorGrid .monitorCol{padding:0;border:0;border-radius:4px;flex:1 0 18px;max-width:62px;background:transparent;overflow:visible}
    .slc .monitorGrid .monitorCol:is(:hover,[aria-pressed=true]){background:color-mix(in srgb,var(--blue) 9%,transparent);outline:1px solid var(--blue)}
    .slc .monitorCol>span{position:relative;align-items:center;background:linear-gradient(transparent 49%,var(--line) 50%,transparent 51%)}
    .slc .monitorCol i{position:absolute;width:74%;border-radius:2px;opacity:.72}
    .slc .monitorCol:is(:hover,[aria-pressed=true]) i{opacity:1}
    .slc .monitorCol>span:after{content:'';position:absolute;left:0;right:0;bottom:var(--zero);border-top:1px solid var(--line)}
    .slc .monitorCol small,.slc .monitorLabels>small{display:block;font-size:11px;line-height:23px;white-space:nowrap;letter-spacing:-.02em}
    .slc .monitorCol[aria-pressed=true] small{color:var(--blue);font-weight:650}
    .slc .monitorGrid .monitorCol.compacted{border-left:2px dashed var(--green)}
    .slc .monitorEvents{gap:6px}.slc .monitorEvents button{font-size:12px;padding:3px 7px}
    .slc .monitorStats{display:flex;gap:10px 24px;flex-wrap:wrap}.slc .monitorStats b{display:block;font-size:15px}
    .slc .checkPoint{background:color-mix(in srgb,var(--blue) 4%,var(--paper));gap:8px}
    .slc .checkPoint strong{color:var(--blue)}
    .slc .monitorTable{width:100%;border-collapse:collapse;white-space:nowrap;text-align:right}
    .slc .monitorTable td,.slc .monitorTable th{padding:6px 10px;border-bottom:1px solid var(--line)}
    .slc .monitorTable th:first-child,.slc .monitorTable td:first-child{text-align:left}
    .slc .monitorTable button{padding:2px 6px;min-width:45px}
    @container(max-width:680px){.slc .monitorGrid{--label:105px;--lane:76px}.slc .monitorLabels small{font-size:11px}.slc .monitorLabels b{font-size:16px}.slc .monitorGrid .monitorCol{flex-basis:24px}.slc .monitorScroll{scroll-padding-left:108px}}
    .slc .helpRow{position:relative}.slc .helpRow>p{margin-inline-start:auto}.slc .help{border-radius:50%;width:20px;height:20px;padding:0;cursor:help;color:var(--blue)}
    .slc .tip{position:fixed;inset:auto;margin:0;width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;color:var(--ink);box-shadow:0 6px 26px #0003;font-size:12px;line-height:1.55;font-weight:400}
    .slc .tip:popover-open{display:grid;gap:7px}
    .slc .excerpt{border-left:2px solid var(--line);padding-left:9px;margin-top:5px;white-space:pre-wrap}.slc .excerpt code{display:block}
    .slc *{box-sizing:border-box;min-width:0}.slc main{max-width:1120px;margin:auto;padding:20px 24px calc(var(--dsh-composer-height,152px) + 32px)}
    .slc h2,.slc h3,.slc p{margin:0}.slc h2{font-size:19px;letter-spacing:-.03em}.slc h3{font-size:14px;font-weight:600}.slc small,.slc p{font-size:12px;color:var(--muted)}
    .slc .flex,.slc .row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.slc .row{justify-content:space-between}.slc .stack{display:grid;gap:14px}.slc .space{margin-top:14px}
    .slc button,.slc select,.slc input{font:inherit;line-height:1.4;border-radius:8px;background:var(--paper);color:inherit;cursor:pointer;border:1px solid var(--line);padding:6px 11px;max-width:100%}.slc input{cursor:text}.slc select{max-width:100%}
    .slc button:hover,.slc summary:hover{color:var(--blue)}.slc button:disabled{opacity:.55;cursor:default}.slc :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
    .slc .cta,.slc button[aria-pressed=true]:not(.bar){background:color-mix(in srgb,var(--blue) 10%,var(--paper));border-color:color-mix(in srgb,var(--blue) 25%,var(--line));color:var(--blue);font-weight:600}
    .slc nav{display:flex;flex-wrap:wrap;gap:4px;padding-block:16px}.slc nav button,.slc .switch button{border-color:transparent;background:transparent;padding:5px 9px}.slc .switch{gap:2px;font-size:12px}
    .slc .box{border:1px solid var(--line);border-radius:13px;padding:16px;background:var(--paper)}.slc .duo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
    .slc .metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:12px}.slc .metrics b{display:block;font-size:19px;line-height:1.45;letter-spacing:-.025em;font-weight:550}
    .slc .headline{padding:16px;border-block:1px solid var(--line);background:linear-gradient(100deg,color-mix(in srgb,var(--blue) 5%,transparent),transparent)}.slc .headline b{font-size:22px}
    .slc .totals{grid-template-columns:repeat(3,minmax(0,1fr))}.slc .sessionStats{margin-top:10px;column-gap:18px}.slc .sessionStats strong{font-weight:550;margin-left:5px}
    .slc .jump{font-size:12px;padding:4px 8px;color:var(--blue);background:color-mix(in srgb,var(--blue) 5%,var(--paper));border-color:color-mix(in srgb,var(--blue) 22%,var(--line))}
    .slc .bar .missing{position:absolute;bottom:22px;color:var(--muted)}.slc .bar .maxMark{position:absolute;left:2px;top:-3px;color:var(--blue);font-size:11px}
    .slc .chart{display:flex;align-items:stretch;gap:4px;height:148px;overflow-x:auto;padding:8px 4px 4px;background:repeating-linear-gradient(0deg,var(--line) 0 1px,transparent 1px 25%);border-bottom:1px solid var(--line)}
    .slc .bar{flex:1 0 32px;max-width:88px;white-space:nowrap;padding:0 2px;display:flex;justify-content:end;align-items:center;flex-direction:column;border:none;background:transparent;border-radius:4px;position:relative}
    .slc .bar:is(:hover,[aria-pressed=true]){background:color-mix(in srgb,var(--blue) 10%,transparent);outline:1px solid var(--blue)}.slc .bar i{width:85%;display:block;flex-shrink:0}.slc .bar em{position:absolute;top:-3px;right:0;font:inherit;font-weight:700;color:var(--red);background:var(--paper);border-radius:4px}
    @container(min-width:681px){.slc .chart.dense{gap:3px}.slc .dense .bar{flex-basis:21px;padding-inline:0}.slc .dense .bar em{font-size:11px}.slc .dense .maxMark{left:0;font-size:9px}}
    .slc .mix{height:10px;border-radius:4px;overflow:hidden;display:flex;background:var(--soft)}.slc .dot{display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:3px}.slc .line{border-top:1px solid var(--line);padding:9px 0}.slc .bad{color:var(--red)}.slc .ok{color:var(--green)}
    .slc details>summary{cursor:pointer;font-weight:550}.slc .log{display:grid;grid-template-columns:155px 110px 1fr;gap:6px;align-items:baseline}.slc code,.slc pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;color:inherit}.slc pre{max-height:38vh;overflow:auto;background:var(--soft);border-radius:8px;padding:12px;margin:0}
    .slc .history{border-left:2px solid var(--line);padding-left:16px;margin-left:5px}.slc .history summary{position:relative}.slc .history summary:before{content:'';position:absolute;left:-22px;top:6px;width:10px;height:10px;border-radius:50%;background:var(--blue)}.slc .reviewrow{display:grid;grid-template-columns:155px 1fr;gap:6px}
    .slc main.briefWide{max-width:1580px}
    .slc .upgradePanel{border-color:color-mix(in srgb,var(--blue) 40%,var(--line));gap:9px}
    .slc .lessonSignal{display:block;color:var(--muted);font-size:12px;margin:4px 0 0}
    .slc .lessonSignal code{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}
    .slc .briefUsage{font-weight:550;cursor:help;border-bottom:1px dotted var(--muted)}
    .slc .lesson{display:grid;grid-template-columns:52px 1fr auto;align-items:baseline;gap:10px;padding:8px 0;border-top:1px solid var(--line)}
    .slc .lesson button{padding:2px 6px;color:var(--blue)}.slc .lesson small{white-space:nowrap;background:var(--soft);border-radius:5px;padding:3px 7px}
    .slc .lessons h3{margin-bottom:8px}.slc .lessons summary{padding:6px 0;color:var(--muted)}
    @container(max-width:680px){.slc .lesson{grid-template-columns:46px 1fr;gap:4px 8px}.slc .lesson small{grid-column:2;justify-self:start}}
    .slc .briefLead{display:flex;align-items:baseline;gap:14px;padding-block:6px 12px}
    .slc .briefLead small{white-space:nowrap;color:var(--blue);font-weight:600;background:color-mix(in srgb,var(--blue) 8%,var(--paper));border-radius:6px;padding:4px 8px}
    .slc .briefLead strong{font-size:clamp(18px,2cqw,25px);line-height:1.55;text-wrap:balance}
    .slc .briefNav{gap:4px}.slc .briefNav button,.slc .legend button{padding:5px 10px}
    .slc .board{--label:152px;--column:132px;border-radius:12px;border:1px solid var(--line);overflow:hidden}
    .slc .matrix{overflow:auto;max-height:68dvh;overscroll-behavior-x:contain;scrollbar-width:thin}
    .slc .matrix table{table-layout:fixed;border-spacing:0;border-collapse:separate;width:100%;min-width:calc(var(--label) + var(--cols) * var(--column));text-align:center;font-size:13px}
    .slc .matrix th,.slc .matrix td{position:relative;padding:0;border-bottom:1px solid var(--line);vertical-align:top;background:var(--paper)}
    .slc .matrix th{position:sticky;left:0;z-index:2;border-right:1px solid var(--line);vertical-align:middle}
    .slc .matrix thead th{left:auto;top:0;z-index:3;vertical-align:top;background:var(--soft);border-right:none}
    .slc .matrix thead th:first-child{width:var(--label);left:0;z-index:4;border-right:1px solid var(--line);vertical-align:middle}
    .slc .matrix button{display:grid;align-content:center;gap:4px;padding:12px 8px;width:100%;font-size:13px;font-weight:600;background:transparent;border:none;min-height:74px;border-radius:0;text-wrap:balance;overflow-wrap:anywhere}
    .slc .matrix th:first-child button{text-align:left;padding-left:16px}
    .slc .matrix button:hover,.slc .matrix .lit{background:color-mix(in srgb,var(--blue) 8%,var(--paper))}
    .slc .matrix .recent{background:color-mix(in srgb,var(--teal) 6%,var(--paper))}
    .slc .matrix .faint>*{opacity:.28}.slc .matrix button:focus-visible{outline-offset:-3px}
    .slc .connector{position:absolute;height:2px;top:22px;background:color-mix(in srgb,var(--muted) 32%,var(--line))}
    .slc .marker{position:absolute;left:50%;top:14px;transform:translateX(-50%);border-radius:100%;width:18px;height:18px;color:white;font:600 12px/18px sans-serif;text-align:center;box-shadow:0 0 0 3px var(--paper)}
    .slc .result{display:block;margin:39px auto 13px;padding:0 8px;max-width:25em;line-height:1.5;overflow-wrap:anywhere;text-wrap:pretty}
    .slc .legend{padding:10px 14px;font-size:12px;color:var(--muted)}
    .slc .legend .marker{display:inline-block;position:static;transform:none;width:15px;height:15px;font-size:10px;line-height:15px;margin-right:5px;vertical-align:middle}
    @container(max-width:680px){.slc .board{--label:105px;--column:124px}.slc .matrix th:first-child button{padding-left:9px}.slc .briefLead{display:grid;gap:8px;justify-items:start}.slc .matrix button,.slc .matrix table{font-size:12px}}
    @container(max-width:680px){.slc main{padding:12px 12px calc(var(--dsh-composer-height,152px) + 24px)}.slc .duo{grid-template-columns:1fr}.slc .box,.slc .headline{padding:12px}.slc .log{grid-template-columns:1fr 1fr}.slc .log>*:last-child{grid-column:1/-1}.slc .reviewrow{grid-template-columns:1fr}.slc .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.slc .headline b{font-size:18px}}
    `
    const fmt = (n) => (n == null ? '—' : n.toLocaleString())
    const signed = (n) => (n > 0 ? '+' : '') + fmt(n)
    const pct = (n, d) => (n == null || !d ? '—' : `${+((100 * n) / d).toFixed(1)}%`)
    const duration = (ms) => {
      const s = Math.floor(ms / 1000)
      return ms == null
        ? '—'
        : s >= 3600
          ? `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m`
          : s >= 60
            ? `${Math.floor(s / 60)}m ${s % 60}s`
            : `${+(ms / 1000).toFixed(1)}s`
    }
    const date = (ms) => (ms ? new Date(ms).toLocaleString() : '—')
    const sum = (f) => (f.input == null || f.output == null ? null : f.input + f.output)
    const color = (key) => `var(--${key})`
    const div = (className, ...children) => h('div', { className }, ...children)
    const note = (text) => h('p', null, text)
    const button = (text, onClick, attrs = {}) => h('button', { type: 'button', onClick, ...attrs }, text)
    const heading = (text) => h('h3', null, text)
    const metric = (title, value) => div('', h('small', null, title), h('b', null, fmt(value)))
    const row = (title, value) => div('row', title, h('strong', null, fmt(value)))
    async function request(sessionId, action, fields = {}, signal) {
      const res = await fetch('/api/dsh-session-report', {
        method: 'POST',
        credentials: 'same-origin',
        signal,
        headers: { 'content-type': 'application/json', 'x-session-report': '1' },
        body: JSON.stringify({ sessionId, action, ...fields }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error || 'UNAVAILABLE')
      return data
    }
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(ns, dicts))
      const translate = ctx.locale.bind(ns)
      const form = ctx.configForms.get(ns)
      const subscribe = (notify) => {
        const stopForm = form.subscribe(notify)
        const stopLocale = ctx.locale.subscribe(notify)
        return () => {
          stopForm()
          stopLocale()
        }
      }
      const preference = () => {
        const value = form.getSnapshot().value?.uiLanguage
        return value === 'zh' || value === 'en' ? value : 'auto'
      }
      const language = () => {
        const current = preference()
        return current === 'auto' ? (ctx.locale.getLocale().active.startsWith('zh') ? 'zh' : 'en') : current
      }
      const t = (key) => dicts[preference()]?.[key] ?? translate(key)
      const settingsSnapshot = () => form.getSnapshot()
      function LanguageSettings({ view }) {
        const state = React.useSyncExternalStore(subscribe, settingsSnapshot)
        const [feedback, setFeedback] = useState('')
        const [catalog, setCatalog] = useState([])
        const model = state.value?.summaryModel ?? 'follow'
        useEffect(() => {
          if (view === 'summary') return
          const controller = new AbortController()
          request(undefined, 'models', {}, controller.signal).then(setCatalog, () => {})
          return () => controller.abort()
        }, [view])
        const choices = { follow: translate('follow'), off: translate('off') }
        for (const { provider, model } of catalog)
          choices[JSON.stringify([provider, model])] = provider + ' / ' + model
        if (!Object.hasOwn(choices, model)) choices[model] = model
        const current = preference()
        const options = { auto: translate('auto'), zh: '简体中文', en: 'English' }
        if (view === 'summary') return options[current] + ' · ' + choices[model]
        async function save(event, key = 'uiLanguage') {
          const next = event.target.value
          setFeedback('saving')
          try {
            const accepted = await form.set(key, next)
            setFeedback(
              accepted &&
                (key === 'uiLanguage' ? preference() : form.getSnapshot().value?.summaryModel) === next
                ? 'saved'
                : 'rejected',
            )
          } catch {
            setFeedback('rejected')
          }
        }
        const status =
          state.status !== 'ready'
            ? state.status === 'loading'
              ? 'loading'
              : 'UNAVAILABLE'
            : !state.writable
              ? 'readOnly'
              : feedback
        return h(
          'div',
          { style: { display: 'grid', gap: 6, paddingBlock: 12 } },
          h(
            'label',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              },
            },
            translate('interfaceLanguage'),
            h(
              'select',
              {
                value: current,
                onChange: save,
                disabled: state.status !== 'ready' || !state.writable || feedback === 'saving',
                style: {
                  font: 'inherit',
                  color: 'var(--dsw-alias-label-primary)',
                  background: 'var(--dsw-alias-bg-layer-1)',
                  border: '1px solid var(--dsw-alias-border-l2)',
                  borderRadius: 8,
                  padding: '6px 10px',
                },
              },
              ...Object.entries(options).map(([value, label]) => h('option', { key: value, value }, label)),
            ),
          ),
          h(
            'label',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              },
            },
            translate('summaryModel'),
            h(
              'select',
              {
                value: model,
                onChange: (e) => save(e, 'summaryModel'),
                disabled: state.status !== 'ready' || !state.writable || feedback === 'saving',
                style: {
                  font: 'inherit',
                  color: 'var(--dsw-alias-label-primary)',
                  background: 'var(--dsw-alias-bg-layer-1)',
                  maxWidth: '100%',
                  padding: '6px 10px',
                  border: '1px solid var(--dsw-alias-border-l2)',
                  borderRadius: 8,
                },
              },
              ...Object.entries(choices).map(([value, label]) => h('option', { key: value, value }, label)),
            ),
          ),
          h('small', { style: { color: 'var(--dsw-alias-label-secondary)' } }, translate('scope')),
          status && h('small', { role: status === 'rejected' ? 'alert' : 'status' }, translate(status)),
        )
      }
      ctx.slots.inject('plugins.bundle.config', () =>
        ctx.slots.register({ name: 'plugins.bundle.config', key: ns, locale: ns }, LanguageSettings),
      )
      const warn = (msg) =>
        h('p', { className: 'bad', role: 'alert' }, t(Object.hasOwn(labels, msg) ? msg : 'UNAVAILABLE'))
      const dot = (key, background) =>
        h('span', { key }, h('i', { className: 'dot', style: { background } }), t(key))
      // Keep user and assistant text adjacent, retaining the original six colors.
      const inputColors = {
        human: '#257DE0',
        assistant: '#8860DC',
        calls: '#F47230',
        schemas: '#00B894',
        prompt: '#F2A600',
        skills: '#EE7FAC',
        injected: '#878787',
      }
      const mix = Object.entries(inputColors)
      function Help() {
        const id = React.useId()
        const tip = useRef(null)
        const timer = useRef(null)
        useEffect(() => () => clearTimeout(timer.current), [])
        function show(event) {
          clearTimeout(timer.current)
          const box = tip.current
          const anchor = event.currentTarget.getBoundingClientRect()
          box.showPopover()
          const { width, height } = box.getBoundingClientRect()
          box.style.left = Math.max(12, Math.min(innerWidth - width - 12, anchor.right - width)) + 'px'
          box.style.top =
            Math.max(
              12,
              anchor.bottom + height + 18 < innerHeight ? anchor.bottom + 6 : anchor.top - height - 6,
            ) + 'px'
        }
        const hide = () => {
          clearTimeout(timer.current)
          timer.current = setTimeout(() => tip.current?.hidePopover(), 140)
        }
        return h(
          React.Fragment,
          null,
          button('?', show, {
            className: 'help',
            'aria-label': t('definitions'),
            'aria-describedby': id,
            onMouseEnter: show,
            onMouseLeave: hide,
            onFocus: show,
            onBlur: hide,
            onKeyDown: (e) => {
              if (e.key === 'Escape') tip.current.hidePopover()
            },
          }),
          h(
            'div',
            {
              ref: tip,
              popover: 'auto',
              className: 'tip box',
              role: 'tooltip',
              id,
              onMouseEnter: () => clearTimeout(timer.current),
              onMouseLeave: hide,
            },
            ...mix.map(([k, c]) => h('div', { key: k }, h('strong', null, dot(k, c)), ' · ', t(k + 'Def'))),
            note(t('limits')),
          ),
        )
      }
      const section = (key, ...content) => div('box stack', heading(t(key)), ...content)
      const stats = (f, keys) => div('metrics', ...keys.map((k) => metric(t(k), f[k])))
      const turnLabel = (n) => `${t('turn')} ${n}`
      function Timeline({ f, a }) {
        const [mode, change] = useState('generator')
        const [selected, select] = useState(null)
        const scroller = useRef(null)
        const [granularity, choose] = useState(null)
        const showSteps = (view) =>
          f.timeline.length > 0 &&
          (granularity === 'step' || (granularity === null && f.turns.length <= 3 && view !== 'cache'))
        const stepView = showSteps(mode)
        const turns = stepView ? f.timeline : f.turns
        const focus = turns.find((x) => x.n === selected) ?? turns.at(-1)
        useEffect(() => {
          if (selected == null && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
        }, [turns.length, selected, stepView])
        if (!focus) return note(t('noTurn'))
        const groups =
          mode === 'generator'
            ? mix
            : mode === 'peakInput'
              ? [['peakInput', inputColors.human]]
              : [['cache', inputColors.schemas]]
        const field = mode === 'cache' ? 'cacheRead' : 'peakInput'
        const value = (x, k) => (mode === 'generator' ? x.contextMix?.[k] : x[field])
        const location = (x) => stepView ? `T${x.turn} · S${x.step}` : `T${x.n}`
        const peakLocation = (x) =>
          !stepView && mode !== 'cache' && x.peakStep != null ? `${location(x)} · S${x.peakStep}` : location(x)
        const delta = (index) => {
          const current = turns[index]
          const previous = turns[index - 1]
          if (current[field] == null || previous?.[field] == null || current.n !== previous.n + 1) return null
          return current[field] - previous[field]
        }
        let highest = null
        let rise = null
        for (let index = 0; index < turns.length; index++) {
          const amount = turns[index][field]
          if (amount != null && (highest == null || amount > turns[highest][field])) highest = index
          const increase = delta(index)
          if (increase != null && increase > 0 && (rise == null || increase > delta(rise))) rise = index
        }
        function jump(index) {
          if (mode === 'generator') change('peakInput')
          select(turns[index].n)
          const chart = scroller.current
          const bar = chart.children[index]
          const offset = bar.getBoundingClientRect().left - chart.getBoundingClientRect().left
          chart.scrollLeft += offset - (chart.clientWidth - bar.offsetWidth) / 2
          bar.focus({ preventScroll: true })
        }
        function navigate(event, index) {
          const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: turns.length - 1 }[
            event.key
          ]
          if (to == null) return
          event.preventDefault()
          if (!turns[to]) return
          select(turns[to].n)
          scroller.current.children[to].focus()
        }
        const counts = new Map()
        let i = 0
        for (const x of a.failures) {
          while (stepView && i + 1 < turns.length && turns[i + 1].start <= x.time) i++
          if (stepView && (turns[i].turn !== x.turn || x.time < turns[i].start || x.time > turns[i].end))
            continue
          const key = stepView ? turns[i].n : x.turn
          counts.set(key, (counts.get(key) ?? 0) + 1)
        }
        const peak = turns.reduce(
          (max, x) =>
            Math.max(
              max,
              groups.reduce((s, [k]) => s + (value(x, k) ?? 0), 0),
            ),
          1,
        )
        const caption = (x, index) => {
          const details = []
          if (mode === 'generator') {
            for (const [k] of groups) details.push(`${t(k)} ${fmt(value(x, k))}`)
          } else if (x[field] == null) {
            details.push(t('missingUsage'))
          } else {
            details.push(`${t(mode)} ${fmt(x[field])}`)
            if (mode === 'cache') details.push(pct(x.cacheRead, x.input), `${t('input')} ${fmt(x.input)}`)
            else if (!stepView && x.peakStep != null) details.push(`${t('step')} ${x.peakStep}`)
            const diff = delta(index)
            if (diff != null) details.push(`${t(stepView ? 'vsStep' : 'vsTurn')} ${signed(diff)}`)
          }
          return [
            stepView ? `${turnLabel(x.turn)} · ${t('step')} ${x.step}` : turnLabel(x.n),
            ...details,
            `${t('failures')} ${counts.get(x.n) ?? 0}`,
            duration(x.activeMs),
          ].join(' · ')
        }
        return div(
          'box stack',
          div(
            'row',
            f.timeline.length
              ? div(
                  'flex switch',
                  ...['turn', 'step'].map((k) =>
                    button(
                      t(k),
                      () => {
                        choose(k)
                        select(null)
                      },
                      { key: k, 'aria-pressed': k === (stepView ? 'step' : 'turn') },
                    ),
                  ),
                )
              : heading(t('trend')),
            div(
              'flex switch',
              ...['generator', 'peakInput', 'cache'].map((k) =>
                button(
                  t(k),
                  () => {
                    if (showSteps(k) !== stepView) select(null)
                    change(k)
                  },
                  { key: k, 'aria-pressed': k === mode },
                ),
              ),
            ),
          ),
          highest != null && div(
            'flex',
            button(
              `▲ ${t(mode === 'cache' ? 'highestRead' : 'peakInput')}  ${fmt(turns[highest][field])} · ${peakLocation(turns[highest])}`,
              () => jump(highest),
              { className: 'jump' },
            ),
            mode !== 'generator' && rise != null && button(
              `${t('gain')} ${signed(delta(rise))} · ${location(turns[rise - 1])} → ${location(turns[rise])}`,
              () => jump(rise),
              { className: 'jump' },
            ),
          ),
          div(
            'flex helpRow',
            ...groups.map(([k, c]) => dot(k, c)),
            div('flex', dot('failures', color('red')), mode === 'generator' && h(Help)),
            note(t(mode === 'generator' ? 'byTurn' : mode === 'cache' ? 'readNote' : 'peakNote')),
          ),
          h(
            'div',
            { className: !stepView && turns.length > 24 ? 'chart dense' : 'chart', ref: scroller },
            turns.map((x, index) =>
              button(
                [
                  counts.has(x.n) && h('em', { key: 'error' }, counts.get(x.n)),
                  mode !== 'generator' && index === highest && h('span', { key: 'max', className: 'maxMark' }, '▲'),
                  mode !== 'generator' && x[field] == null && h('span', { key: 'missing', className: 'missing' }, '—'),
                  ...groups.map(([k, c]) =>
                    h('i', {
                      key: k,
                      style: {
                        height: `${((value(x, k) ?? 0) / peak) * 77}%`,
                        minHeight: mode !== 'generator' && x[field] > 0 ? 2 : 0,
                        background: c,
                        opacity: mode === 'generator' || index === highest ? 1 : 0.65,
                      },
                    }),
                  ),
                  h('small', { key: 'n' }, x.n),
                ],
                () => select(x.n),
                {
                  key: x.n,
                  className: 'bar',
                  tabIndex: focus.n === x.n ? 0 : -1,
                  onKeyDown: (event) => navigate(event, index),
                  title: caption(x, index),
                  'aria-label': caption(x, index),
                  'aria-pressed': focus.n === x.n,
                },
              ),
            ),
          ),
          div(
            'row',
            h('strong', null, caption(focus, turns.indexOf(focus))),
            note(`${date(focus.start)} · ${t('compactions')} ${focus.compactions}`),
          ),
        )
      }
      function TurnsMonitor({ f }) {
        const [chosen, chooseTurn] = useState(null)
        const [horizon, setHorizon] = useState(30)
        const plot = useRef(null)
        const turns = f.turns.filter((x) => x.monitor)
        const current = turns.find((x) => x.n === chosen) ?? turns.at(-1)
        const index = turns.indexOf(current)
        useEffect(() => {
          if (!plot.current) return
          if (chosen == null) plot.current.scrollLeft = plot.current.scrollWidth
          else plot.current.children[index + 1]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }, [index, chosen, turns.length])
        if (!current) return note(t('noTurn'))
        const m = current.monitor
        const definitions = [
          ['stepCount', 'steps', inputColors.human],
          ['first', 'first', inputColors.assistant],
          ['growth', 'growth', inputColors.calls],
          ['perStep', 'perStep', inputColors.schemas],
        ]
        const lanes = definitions.map(([label, key, tint]) => {
          let min = 0
          let max = 0
          let best = null
          for (const x of turns) {
            const n = x.monitor[key]
            if (n == null) continue
            min = Math.min(min, n)
            max = Math.max(max, n)
            if (!best || n > best.monitor[key]) best = x
          }
          const scale = 84 / (max - min || 1)
          return { label, key, tint, best, scale, zero: 7 - min * scale }
        })
        const display = (key, n) => key === 'growth' && n != null ? signed(n) : fmt(n)
        const events = (x) => [
          x.monitor.prunes && t('prune') + ' ×' + x.monitor.prunes,
          x.monitor.failures && t('compactFailed') + ' ×' + x.monitor.failures,
          x.compactions && t('compactions') + ' ×' + x.compactions,
        ].filter(Boolean)
        function select(index) {
          const target = turns[index]
          if (!target) return
          chooseTurn(target.n)
          plot.current.children[index + 1].focus()
        }
        function onKey(e, i) {
          const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: turns.length - 1 }[e.key]
          if (target == null) return
          e.preventDefault()
          select(target)
        }
        const incomplete = (x) => x.monitor.reported !== x.monitor.steps
        function column(x, i) {
          const desc = [
            turnLabel(x.n),
            ...lanes.map(({ label, key }) => t(label) + ' ' + display(key, x.monitor[key])),
            ...events(x),
            incomplete(x) && t('incomplete'),
          ].filter(Boolean).join(' · ')
          return button(
            [
              ...lanes.map(({ key, zero, scale, tint }) => {
                const value = x.monitor[key]
                return h(
                  'span',
                  { key, style: { '--zero': zero + '%' } },
                  value == null ? h('small', null, '—') : h('i', {
                    style: {
                      background: value < 0 ? color('teal') : tint,
                      bottom: (zero + Math.min(value, 0) * scale) + '%',
                      height: (Math.abs(value) * scale) + '%',
                      minHeight: value === 0 ? 0 : 2,
                    },
                  }),
                )
              }),
              h('small', { key: 'id' }, x.n),
            ],
            () => chooseTurn(x.n),
            {
              key: x.n,
              className: 'monitorCol' + (x.compactions ? ' compacted' : ''),
              tabIndex: i === index ? 0 : -1,
              onKeyDown: (e) => onKey(e, i),
              'aria-label': desc,
              title: desc,
              'aria-pressed': i === index,
            },
          )
        }
        const compactions = current.compactionsThrough
        const guidance = compactions >= 2 ? 'handoffNow' : m.failures ? 'handoffFail' : 'handoffNote'
        // Compare the projection with subsequent steps, never with the summary request itself.
        const future = []
        for (const step of f.timeline) {
          if (step.turn <= current.n) continue
          future.push(step)
          if (future.length === horizon) break
        }
        const observed = future.filter((s) => s.ordinaryInput != null)
        const marked = turns.filter((x) => events(x).length)
        return div(
          'stack',
          div(
            'box stack',
            div(
              'row',
              div('flex', heading(t('monitor')), h('strong', null, 'T' + current.n),
                m.status !== 'ended' && h('small', null, t(m.status === 'aborted' ? 'abort' : 'unfinished')),
                incomplete(current) && h('small', { className: 'bad' }, t('incomplete'))),
              div('flex', button('←', () => select(index - 1), { disabled: index === 0, 'aria-label': t('previous') }),
                button('→', () => select(index + 1), { disabled: index === turns.length - 1, 'aria-label': t('next') }),
                button(t('latest'), () => chooseTurn(null), { disabled: chosen == null })),
            ),
            note(t('monitorTip')),
            div(
              'monitorScroll',
              h(
                'div',
                { className: 'monitorGrid', ref: plot },
                div(
                  'monitorLabels',
                  ...lanes.map(({ label, key, tint, best }) =>
                    h('div', { key },
                      h('small', null, dot(label, tint)),
                      h('b', null, display(key, m[key])),
                      best && button(t('maximum') + ' T' + best.n + ' ↗', () => select(turns.indexOf(best)), {
                        'aria-label': t(label) + ' · ' + t('maximum') + ' T' + best.n,
                      }),
                    ),
                  ),
                  h('small', null, t('turn')),
                ),
                ...turns.map(column),
              ),
            ),
            marked.length > 0 && div('flex monitorEvents', ...marked.map((x) =>
              button('T' + x.n + ' · ' + events(x).join(' · '), () => select(turns.indexOf(x)), {
                key: x.n, className: x.monitor.failures ? 'bad' : x.compactions ? 'ok' : '',
              }))),
            div('monitorStats',
              metric(t('reported'), m.reported + ' / ' + m.steps),
              metric(t('last'), m.last),
              metric(t('peakInput'), current.peakInput),
              metric(t('cache'), current.cacheRead),
              metric(t('sinceStart'), compactions),
            ),
          ),
          div(
            'box stack checkPoint',
            div('row', heading(t('handoff') + ' · T' + current.n),
              div('flex switch', h('small', null, t('moreSteps')),
                ...[10, 30, 50].map((n) => button(n, () => setHorizon(n), {
                  key: n, 'aria-pressed': n === horizon, disabled: m.last == null,
                })))),
            m.last != null
              ? div('flex', t('keepSize'), fmt(m.last) + ' × ' + horizon,
                  h('strong', null, t('projected') + ' ' + fmt(m.last * horizon) + ' Token'))
              : note(t('missingUsage')),
            m.last != null && future.length > 0 && div('flex',
              t('observedInput') + ' · T' + future[0].turn +
                (future.at(-1).turn === future[0].turn ? '' : '–T' + future.at(-1).turn),
              h('strong', null, observed.length ? fmt(observed.reduce((sum, s) => sum + s.ordinaryInput, 0)) + ' Token' : '—'),
              h('small', null, t('reported') + ' ' + observed.length + ' / ' + future.length)),
            h('div', null, t(guidance)),
            m.last != null && note(t('forecastNote')),
          ),
          h('details', { className: 'box' }, h('summary', null, t('allTurns') + ' · ' + turns.length),
            div('monitorScroll', h('table', { className: 'monitorTable' },
              h('thead', null, h('tr', null,
                ...['turn', ...lanes.map((l) => l.label), 'last', 'reported'].map((k) =>
                  h('th', { key: k, scope: 'col' }, t(k))))),
              h('tbody', null, ...turns.map((x, i) =>
                h('tr', { key: x.n },
                  h('td', null, button('T' + x.n, () => select(i), { 'aria-pressed': i === index })),
                  ...lanes.map(({ key }) => h('td', { key }, display(key, x.monitor[key]))),
                  h('td', null, fmt(x.monitor.last)),
                  h('td', null, x.monitor.reported + ' / ' + x.monitor.steps),
                )))))),
          h('details', { className: 'box' }, h('summary', null, t('method')),
            div('stack space', note(t('monitorScope')), note(t('monitorCache')), note(t('monitorEvents')), note(t('replayScope')))),
        )
      }
      function Overview({ data }) {
        const { facts: f, evidence: a } = data
        const total = f.context
        const parts = f.contextMix ?? {}
        const span = f.start ? duration(f.end - f.start) : '—'
        return div(
          'stack',
          div(
            'headline',
            div(
              'metrics totals',
              metric(t('cumulative'), sum(f)),
              metric(t('latestInput'), f.latestInput),
              metric(t('uncached'), f.uncached),
            ),
            div(
              'flex sessionStats',
              ...[
                ['turns', f.turns.length],
                ['active', duration(f.activeMs)],
                ['span', span],
                ['tools', f.tools],
                ['compactions', f.compactions],
              ].map(([k, v]) => h('span', { key: k }, h('small', null, t(k)), h('strong', null, fmt(v)))),
            ),
          ),
          h(Timeline, { f, a }),
          div(
            'duo',
            div(
              'box stack',
              div('flex helpRow', heading(t('mixed')), h(Help)),
              div(
                'mix',
                ...mix.map(([k, c]) =>
                  h('i', {
                    key: k,
                    style: { background: c, width: total ? pct(parts[k] ?? 0, total) : '0%' },
                  }),
                ),
              ),
              ...mix.map(([k, c]) => row(dot(k, c), `${fmt(parts[k])} · ${pct(parts[k], total)}`)),
              row(t('generator'), fmt(total)),
              total != null && f.latestInput != null && row(t('estimateGap'), signed(total - f.latestInput)),
            ),
            section(
              'total',
              row(t('input'), f.input),
              row(t('output'), f.output),
              row(t('cache'), `${fmt(f.cacheRead)} · ${pct(f.cacheRead, f.input)}`),
              f.cacheWrite != null && row(t('cacheWrite'), f.cacheWrite),
              row(t('uncached'), f.uncached),
              row(t('system'), `${fmt(f.system)} / ${fmt(f.context)} · ${pct(f.system, f.context)}`),
              row(t('coverage'), `${f.usageSamples} / ${f.steps}`),
            ),
          ),
          section(
            'delivered',
            div(
              'metrics',
              metric(t('replies'), f.replies),
              metric(t('commits'), f.commits),
              metric(t('artifacts'), f.artifacts),
              metric(t('completed'), f.goals ? `${f.completed} / ${f.goals}` : '—'),
            ),
            note(t('deliveryNote')),
          ),
          h(
            'details',
            { className: 'box' },
            h('summary', null, t('method')),
            div(
              'space stack',
              row(t('start'), date(f.start)),
              row(t('compactionCost'), f.compactionTokens),
              note(t('blurb')),
              note(t('limits')),
              data.inherited && note(t('inherited')),
            ),
          ),
        )
      }
      function Records({ rows, render }) {
        const [n, set] = useState(30)
        return rows.length
          ? div(
              '',
              ...rows
                .slice(0, n)
                .map((x, i) =>
                  h(
                    'div',
                    { className: 'line log', key: i },
                    h('small', null, date(x.time), h('br'), turnLabel(x.turn)),
                    h('code', null, x.tool),
                    render(x),
                  ),
                ),
              n < rows.length && button(`${t('more')} · ${rows.length - n}`, () => set(n + 50)),
            )
          : note(t('none'))
      }
      const excerpt = (label, text) =>
        text && div('excerpt', h('small', null, t(label)), h('code', null, text))
      function Failures({ a }) {
        const names = { tool: 'tool', shell: 'shell', model: 'modelError', turn: 'turnError' }
        return div(
          'stack',
          section(
            'failures',
            div(
              'metrics',
              ...Object.entries(names).map(([k, label]) =>
                metric(t(label), a.failures.filter((x) => x.kind === k).length),
              ),
            ),
            note(t('failureNote')),
            h(Records, {
              rows: a.failures,
              render: (x) =>
                div(
                  '',
                  h('strong', { className: 'bad' }, t(names[x.kind])),
                  ' · ',
                  x.detail,
                  excerpt('command', x.request),
                  excerpt('reason', x.reason),
                ),
            }),
          ),
          section(
            'repeats',
            note(t('repeatNote')),
            h(Records, { rows: a.repeats, render: (x) => `${x.count} ×` }),
          ),
        )
      }
      function Network({ a }) {
        const [filter, set] = useState('')
        const [hide, setHide] = useState(() => a.network.some((x) => x.status !== 'mentioned'))
        const actual = a.network.filter((r) => r.status !== 'mentioned' && r.site)
        const rows = a.network.filter(
          (r) =>
            (!hide || r.status !== 'mentioned') &&
            [r.site, r.path, r.request, r.tool, r.result, r.http, r.destination, ...(r.sources ?? [])]
              .join(' ')
              .toLowerCase()
              .includes(filter.trim().toLowerCase()),
        )
        return section(
          'network',
          div(
            'metrics',
            metric(t('searches'), a.searches),
            metric(t('memory'), a.memory),
            metric(t('sites'), new Set(actual.map((x) => x.site)).size),
          ),
          note(t('networkNote')),
          div(
            'row',
            h('input', {
              type: 'search',
              style: { flex: '1 1 200px' },
              placeholder: t('filter'),
              'aria-label': t('filter'),
              value: filter,
              onChange: (e) => set(e.target.value),
            }),
            h(
              'label',
              { className: 'flex' },
              h('input', { type: 'checkbox', checked: hide, onChange: (e) => setHide(e.target.checked) }),
              t('hideMentions') + ' · ' + a.network.filter((r) => r.status === 'mentioned').length,
            ),
            note(`${t('events')} ${rows.length}`),
          ),
          h(Records, {
            rows,
            render: (x) =>
              div(
                '',
                h(
                  'small',
                  { className: x.status === 'failed' ? 'bad' : x.status === 'succeeded' ? 'ok' : '' },
                  t(x.status),
                ),
                x.http && ' · HTTP ' + x.http,
                x.outcome && ' · ' + (['returned', 'running'].includes(x.outcome) ? t(x.outcome) : x.outcome),
                x.site &&
                  h(
                    'bdi',
                    null,
                    ' · ',
                    h('strong', null, x.site),
                    x.path,
                    x.destination && ' → ' + x.destination,
                  ),
                excerpt(x.kind === 'shell' ? 'command' : 'request', x.request),
                excerpt(x.kind === 'shell' ? 'shellOutput' : 'response', x.result),
                x.truncated && note(t('truncated')),
                x.sources?.length > 0 &&
                  h(
                    'details',
                    null,
                    h('summary', null, t('sources') + ' · ' + x.sources.length + ' / ' + x.count),
                    ...x.sources.map((v, i) => h('p', { key: i }, v)),
                  ),
              ),
          }),
        )
      }
      function Children({ list }) {
        return div(
          'stack',
          note(t('childNote')),
          !list.length && note(t('none')),
          ...list.map(({ id, depth, facts: f, evidence: a, unavailable }) =>
            h(
              'details',
              { key: id, className: 'box' },
              h(
                'summary',
                null,
                `${t('depth')} ${depth} · ${id}`,
                !unavailable &&
                  note(
                    `${t('tokens')} ${fmt(sum(f))} · ${t('failures')} ${a.failures.length} · ${t('network')} ${a.network.length}`,
                  ),
              ),
              unavailable
                ? warn('UNAVAILABLE')
                : div(
                    'space stack',
                    stats(f, ['input', 'output', 'tools', 'commits', 'artifacts']),
                    h(Failures, { a }),
                    h(Network, { a }),
                  ),
            ),
          ),
        )
      }
      function useData(sessionId, action, revision) {
        const [state, set] = useState({})
        useEffect(() => {
          if (!action) return
          const controller = new AbortController()
          set((prev) => ({ value: prev.value, loading: true }))
          request(sessionId, action, {}, controller.signal).then(
            (value) => {
              if (!controller.signal.aborted) set({ value })
            },
            (error) => {
              if (!controller.signal.aborted) set({ error: error.message })
            },
          )
          return () => controller.abort()
        }, [sessionId, action, revision])
        return state
      }
      function read(state, render) {
        if (state.error) return warn(state.error)
        if (state.value == null) return h('p', { role: 'status' }, t('loading'))
        return render(state.value)
      }
      function History({ items }) {
        return !items.length
          ? note(t('noReviews'))
          : div(
              'stack',
              note(t('snapshots')),
              div(
                'history stack',
                ...items
                  .slice()
                  .reverse()
                  .map((r, i) =>
                    h(
                      'details',
                      { key: r.id, open: i === 0 },
                      h('summary', null, date(r.at), ' · ', r.provider, ' / ', r.model),
                      div(
                        'space',
                        note(
                          `${t('turns')} ${fmt(r.facts.turns)} · ${t('tokens')} ${fmt(r.facts.tokens)} · ${t('goals')} ${fmt(r.goalCount)}`,
                        ),
                        ...[
                          'context',
                          'progress',
                          'alignment',
                          'redundancy',
                          'interference',
                          'transfer',
                          'knowledge',
                          'mistakes',
                        ].map((k) =>
                          div(
                            'reviewrow line',
                            h('strong', null, t(k)),
                            k === 'mistakes' ? r.mistakes : r.sections[k],
                          ),
                        ),
                      ),
                    ),
                  ),
              ),
            )
      }
      const markers = {
        done: ['green', '✓'],
        active: ['teal', '→'],
        waiting: ['blue', '◷'],
        blocked: ['red', '−'],
        paused: ['purple', 'Ⅱ'],
      }
      function TopicChart({ report, snapshot, currentOnly, toggle }) {
        const { phases, topics } = report
        const current = topics.filter(([, cells]) => cells.at(-1))
        const limited = currentOnly && current.length > 0
        const [focus, select] = useState('')
        const scroll = useRef(null)
        const [arrows, setArrows] = useState({ left: false, right: false })
        const move = (direction) => {
          const viewport = scroll.current
          viewport.scrollLeft += direction * viewport.querySelector('td').getBoundingClientRect().width
        }
        React.useLayoutEffect(() => {
          const viewport = scroll.current
          const measure = () => {
            const left = viewport.scrollLeft > 1
            const right = viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1
            setArrows((old) => (old.left === left && old.right === right ? old : { left, right }))
          }
          viewport.scrollLeft = viewport.scrollWidth
          viewport.scrollTop = 0
          select('')
          measure()
          const observer = new ResizeObserver(measure)
          observer.observe(viewport)
          viewport.addEventListener('scroll', measure)
          return () => {
            observer.disconnect()
            viewport.removeEventListener('scroll', measure)
          }
        }, [snapshot, limited])
        const pick = (key, label) =>
          button(label, () => select(focus === key ? '' : key), { 'aria-pressed': focus === key })
        const last = phases.length - 1
        const marker = (state) =>
          h(
            'span',
            { className: 'marker', 'aria-hidden': true, style: { background: color(markers[state][0]) } },
            markers[state][1],
          )
        return div(
          'board',
          h(
            'div',
            {
              ref: scroll,
              className: 'matrix',
              tabIndex: 0,
              'aria-label': t('topics'),
              onKeyDown: (e) => {
                if (e.key === 'Escape') select('')
              },
            },
            h(
              'table',
              { style: { '--cols': phases.length }, 'aria-label': t('topics') },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  h(
                    'th',
                    { scope: 'col' },
                    button(
                      h(
                        React.Fragment,
                        null,
                        (limited ? t('currentStage') : t('topics')) +
                          ' · ' +
                          (limited ? current.length : topics.length),
                        h(
                          'small',
                          null,
                          limited ? t('allTopics') : t('onlyCurrent') + ' · ' + current.length,
                          ' ⇄',
                        ),
                      ),
                      toggle,
                      { 'aria-pressed': limited, disabled: !current.length },
                    ),
                  ),
                  ...phases.map(([a, b, title], j) =>
                    h(
                      'th',
                      { key: j, scope: 'col', className: j === last ? 'recent' : '' },
                      pick(
                        'p' + j,
                        h(React.Fragment, null, h('small', null, 'T' + a + (b === a ? '' : '–' + b)), title),
                      ),
                    ),
                  ),
                ),
              ),
              h(
                'tbody',
                null,
                ...(limited ? current : topics).map(([name, cells], i) => {
                  const start = cells.findIndex(Boolean),
                    end = cells.findLastIndex(Boolean)
                  return h(
                    'tr',
                    { key: i },
                    h('th', { scope: 'row' }, pick('r' + i, name)),
                    ...cells.map((cell, j) => {
                      const hit = focus === 'r' + i || focus === 'p' + j
                      const state = cell?.[0]
                      return h(
                        'td',
                        {
                          key: j,
                          className: (j === last ? 'recent ' : '') + (focus ? (hit ? 'lit' : 'faint') : ''),
                          'aria-label': cell ? t('status_' + state) + ' · ' + cell[1] : t('unchanged'),
                        },
                        j >= start &&
                          j <= end &&
                          h('span', {
                            className: 'connector',
                            style: { left: j === start ? '50%' : 0, right: j === end ? '50%' : 0 },
                          }),
                        cell && marker(state),
                        cell &&
                          h(
                            'span',
                            {
                              className: 'result',
                              style:
                                j === end ? { color: color(markers[state][0]), fontWeight: 600 } : undefined,
                            },
                            cell[1],
                          ),
                      )
                    }),
                  )
                }),
              ),
            ),
          ),
          div(
            'row legend',
            div(
              'flex',
              ...Object.keys(markers).map((s) => h('span', { key: s }, marker(s), t('status_' + s))),
            ),
            div(
              'flex',
              focus && button(t('clearFocus'), () => select('')),
              (arrows.left || arrows.right) &&
                button('←', () => move(-1), { disabled: !arrows.left, 'aria-label': t('earlier') }),
              (arrows.left || arrows.right) &&
                button('→', () => move(1), { disabled: !arrows.right, 'aria-label': t('later') }),
            ),
          ),
        )
      }

      function BriefUsage({ usage }) {
        if (!usage || (!usage.calls && !usage.unmetered)) return null
        const { tokens, calls, reported, unmetered } = usage
        const partial = reported < calls || unmetered > 0
        const title = [
          t('briefScope'),
          t('briefCoverage') + ' ' + reported + ' / ' + calls,
          unmetered && t('unmetered') + ' ' + unmetered,
        ].filter(Boolean).join(' · ')
        return h('small', { className: 'briefUsage', title, tabIndex: 0, 'aria-label': title },
          tokens == null ? t('briefMissing') : t(partial ? 'briefPartial' : 'briefTotal') + ' ' + fmt(tokens) + ' Token')
      }

      function Lessons({ frames, choose, snapshots }) {
        const labels = {
          compressionFailures: 'compactFailed', compactions: 'compactions', prunes: 'prune',
          inputRise: 'inputRise', inputDrop: 'inputDrop', toolFailures: 'tool', commandExits: 'shell',
        }
        const entries = []
        const seen = new Set()
        for (const frame of frames) {
          for (const lesson of frame.lessons) {
            const key = lesson.text.replace(/[。.！!]$/u, '').trim().toLowerCase()
            if (seen.has(key)) continue
            seen.add(key)
            entries.unshift({ ...lesson, frame })
          }
        }
        if (!entries.length) return null
        function entry({ frame, text, metric, value, indicator }) {
          const delta = metric === 'inputRise' || metric === 'inputDrop'
          return h('div', { className: 'lesson', key: frame.id + text },
            snapshots.has(frame.id)
              ? button('T' + frame.turn, () => choose(frame.id), { title: turnLabel(frame.turn) })
              : h('span', null, 'T' + frame.turn),
            h('span', null, text, indicator && h('span', { className: 'lessonSignal' },
              t('indicator') + ' · ', h('code', null, indicator))),
            metric && h('small', null, t(labels[metric]), delta ? ' ' : ' ×', fmt(value), delta ? ' Token' : ''))
        }
        return div('lessons box',
          heading(t('lessons') + ' · ' + entries.length),
          ...entries.slice(0, 3).map(entry),
          entries.length > 3 && h('details', null,
            h('summary', null, t('earlierLessons') + ' · ' + (entries.length - 3)),
            ...entries.slice(3).map(entry)))
      }

      function Upgrade({ plan, updating, disabled, submit, frame, notice }) {
        const [preview, show] = useState(null)
        const meta = frame?.metadata
        if (!plan?.complete || !meta) return null
        const title = [
          t('versions') + ' · ' + (meta.pluginVersion ?? t('legacyVersion')),
          t('reviews') + ' v' + meta.briefingVersion + ' → v' + plan.briefingVersion,
          t('lessons') + ' v' + meta.lessonsVersion + ' → v' + plan.lessonsVersion,
          meta.lessons.generatedAt && date(meta.lessons.generatedAt) + ' · ' + meta.lessons.model,
        ].filter(Boolean).join(' · ')
        const open = !!preview && preview === plan.key && !updating
        return div('stack',
          div('flex',
            updating || plan.updating
              ? h('small', { role: 'status' }, t('updating') + ' · ' +
                  (updating ? updating.done + ' / ' + updating.total : '…'))
              : plan.total
                ? button(t('upgrade'), () => show(open ? null : plan.key), { disabled: disabled || !plan.key,
                    title, 'aria-expanded': open })
                : h('small', { className: 'ok', title }, '✓ ' + t('currentContent')),
            plan.usage.calls > 0 && h('small', null, t('updateCost') + ' ' + fmt(plan.usage.tokens) +
              ' Token · ' + t('briefCoverage') + ' ' + plan.usage.reported + ' / ' + plan.usage.calls),
            !updating && !plan.updating && plan.error && div('flex',
              plan.failedTurn && 'T' + plan.failedTurn, warn(plan.error)),
            notice && warn(notice)),
          open && div('box stack upgradePanel',
            heading(t('updateTitle')),
            div('flex',
              h('span', null, plan.briefing
                ? t(plan.initialize ? 'initMain' : 'renewMain') + ' · ' + plan.briefing : t('keepMain')),
              h('small', null, '/'),
              h('span', null, plan.lessons ? t('renewLessons') + ' · ' + plan.lessons : t('keepLessons'))),
            div('flex', h('strong', null, t('estimateCalls') + ' · ' + plan.remaining),
              plan.models.join(', '), plan.total > plan.remaining &&
                h('small', null, t('resumeCount') + ' ' + (plan.total - plan.remaining) + ' / ' + plan.total)),
            note(t('updateNotice')),
            div('flex', button(t('upgradeConfirm'), () => { show(null); submit(preview) }),
              button(t('dismiss'), () => show(null)))),
        )
      }

      function Briefing({ rows, disabled, retry, usage, plan, updating, submit, lessonFrames, notice }) {
        const [chosen, choose] = useState(null)
        const [currentOnly, limit] = useState(false)
        const ready = rows.filter((x) => x.report)
        const latest = ready.at(-1)
        const frame = ready.find((x) => x.id === chosen) ?? latest
        const index = ready.indexOf(frame)
        const active = rows.find((x) => x.pending)
        const failure = rows.find((x) => x.error && !x.pending)
        const report = React.useMemo(() => frame && JSON.parse(frame.report), [frame?.report])
        const position = (i) => choose(ready[i]?.id)
        return div(
          'stack',
          div(
            'row',
            div(
              'flex',
              heading(t('reviews')),
              h(BriefUsage, { usage }),
              frame && h('small', null, date(frame.time), ' · ', frame.provider, ' / ', frame.model),
            ),
            frame &&
              div(
                'flex briefNav',
                button('‹', () => position(index - 1), {
                  disabled: index <= 0,
                  'aria-label': t('previousTurn'),
                }),
                h(
                  'select',
                  { value: frame.id, 'aria-label': t('turn'), onChange: (e) => choose(e.target.value) },
                  ...ready.map((x) => h('option', { key: x.id, value: x.id }, turnLabel(x.turn))),
                ),
                button('›', () => position(index + 1), {
                  disabled: frame === latest,
                  'aria-label': t('nextTurn'),
                }),
                button(t('latest'), () => choose(null), { disabled: !chosen }),
              ),
          ),
          h(Upgrade, { plan, updating, disabled, submit, frame: frame ?? rows[0], notice }),
          active &&
            h(
              'small',
              { role: 'status' },
              t('pending'),
              ' · ',
              turnLabel(active.turn),
              ' / ',
              rows.at(-1).turn,
            ),
          failure &&
            div(
              'flex',
              turnLabel(failure.turn),
              warn(failure.error),
              !disabled && button(t('retry'), () => retry(failure.id)),
            ),
          !disabled && !plan?.initialize && !active && !failure && latest !== rows.at(-1) && warn('STORAGE_FAILED'),
          frame &&
            div(
              'briefLead',
              h('small', null, t('asOf').replace('%n', frame.turn)),
              h('strong', null, report.conclusion),
            ),
          frame &&
            h(TopicChart, { report, snapshot: frame.id, currentOnly, toggle: () => limit(!currentOnly) }),
          frame && h(Lessons, {
            frames: (lessonFrames ?? []).filter((x) => x.turn <= frame.turn),
            snapshots: new Set(ready.map((x) => x.id)), choose,
          }),
        )
      }
      function Summaries({ sessionId, revision }) {
        const [state, set] = useState({})
        const [attempt, retry] = useState(0)
        const retryId = useRef()
        const updateKey = useRef()
        const history = useData(sessionId, 'history', 0)
        useEffect(() => {
          const controller = new AbortController()
          const { signal } = controller
          let timer
          async function load() {
            const id = retryId.current
            const key = updateKey.current
            retryId.current = updateKey.current = undefined
            try {
              const data = key
                ? await request(sessionId, 'updateBriefing', { key }, signal)
                : await request(sessionId, 'summaries', { id }, signal)
              if (signal.aborted) return
              set(data)
              async function poll() {
                try {
                  const { records, pending, usage, updating } = await request(sessionId, 'progress', {}, signal)
                  if (signal.aborted) return
                  if (!pending.length && !updating) return load()
                  const index = new Map(records.map((x) => [x.id, x]))
                  const active = new Set(pending)
                  const rows = data.rows.map((x) => ({ ...x, ...index.get(x.id), pending: active.has(x.id) }))
                  set({ ...data, rows, usage, updating })
                  timer = setTimeout(poll, 2000)
                } catch (e) {
                  if (!signal.aborted) set((old) => ({ ...old, updating: null, notice: e.message }))
                }
              }
              if (data.updating || data.rows.some((x) => x.pending)) timer = setTimeout(poll, 1200)
              else if (data.plan?.updating) timer = setTimeout(load, 5000)
            } catch (e) {
              if (signal.aborted) return
              if (key) set((old) => ({ ...old, updating: null, notice: e.message }))
              else set({ error: e.message })
            }
          }
          load()
          return () => {
            controller.abort()
            clearTimeout(timer)
          }
        }, [sessionId, revision, attempt])
        return div(
          'stack',
          state.disabled && note(t('off')),
          state.error
            ? warn(state.error)
            : !state.rows
              ? note(t('loading'))
              : !state.rows.length
                ? note(t('noTurn'))
                : h(Briefing, {
                    rows: state.rows,
                    usage: state.usage,
                    lessonFrames: state.lessonFrames,
                    plan: state.plan,
                    notice: state.notice,
                    updating: state.updating,
                    submit: (key) => {
                      updateKey.current = key
                      set({ ...state, updating: { done: state.plan.total - state.plan.remaining, total: state.plan.total } })
                      retry((n) => n + 1)
                    },
                    disabled: state.disabled,
                    retry: (id) => {
                      retryId.current = id
                      retry((n) => n + 1)
                    },
                  }),
          state.legacy?.length > 0 &&
            h(
              'details',
              { className: 'box' },
              h('summary', null, t('oldTurns') + ' · ' + state.legacy.length),
              ...state.legacy
                .slice()
                .reverse()
                .map((x) =>
                  h(
                    'article',
                    { key: x.turn, className: 'line' },
                    h('small', null, turnLabel(x.turn), ' · ', date(x.time)),
                    div('excerpt', x.summary),
                  ),
                ),
            ),
          read(history, (items) =>
            items.length
              ? h(
                  'details',
                  { className: 'box' },
                  h('summary', null, t('legacy') + ' · ' + items.length),
                  h(History, { items }),
                )
              : null,
          ),
        )
      }
      function Page({ sessionId, useSession }) {
        const running = useSession((s) => s.running)
        const [page, go] = useState('overview')
        const [revision, refresh] = useState(0)
        const main = useData(sessionId, 'overview', `${revision}:${running}`)
        const agents = useData(sessionId, page === 'agents' ? 'children' : null, revision)
        const scroll = useRef(null)
        const locale = React.useSyncExternalStore(subscribe, language)
        const select = (k) => {
          go(k)
          if (scroll.current) scroll.current.scrollTop = 0
        }
        const count = main.value?.evidence.failures.length
        return h(
          'div',
          { className: 'slc', ref: scroll, lang: locale },
          h('style', null, css),
          h(
            'main',
            { className: page === 'reviews' ? 'briefWide' : undefined },
            div(
              'row',
              div(
                'flex',
                h('h2', null, t('title')),
                running && h('small', { className: 'ok' }, t('live')),
                main.value && note(`${t('fresh')} · ${new Date(main.value.captured).toLocaleTimeString()}`),
              ),
              div(
                'flex',
                button(t('update'), () => refresh((x) => x + 1), { disabled: main.loading }),
              ),
            ),
            h(
              'nav',
              { 'aria-label': t('title') },
              ...['overview', 'monitor', 'failures', 'web', 'agents', 'reviews'].map((k) =>
                button(t(k) + (k === 'failures' && count ? ` · ${count}` : ''), () => select(k), {
                  key: k,
                  'aria-pressed': k === page,
                }),
              ),
            ),
            page === 'reviews'
              ? h(Summaries, { key: sessionId, sessionId, revision: `${revision}:${running}` })
              : page === 'agents'
                ? read(agents, (list) => h(Children, { list }))
                : read(main, (data) => {
                    if (page === 'overview') return h(Overview, { data })
                    if (page === 'monitor') return h(TurnsMonitor, { f: data.facts })
                    if (page === 'failures') return h(Failures, { a: data.evidence })
                    return h(Network, { a: data.evidence })
                  }),
          ),
        )
      }
      ctx.slots.inject('conversation.view', () =>
        ctx.slots.register(
          {
            name: 'conversation.view',
            id: 'session-report',
            order: 50,
            locale: ns,
            label: () => t('tab'),
          },
          (props) => h(Page, { ...props, key: props.sessionId }),
        ),
      )
    }
    return { inject: ['slots', 'locale', 'configForms'], apply }
  },
})
