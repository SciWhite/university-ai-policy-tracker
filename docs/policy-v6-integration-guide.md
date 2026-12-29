# V6 大学页接入规范

新批次按 [V6 流程](v6-pipeline.md) 操作。下文保留本地适配、六校基准及试点记录，不能据此恢复旧路由或发布方式。生产操作按[内容发布](content-release.md)和[程序发布](program-release.md)分流。

V6 学校草稿按 [AGENTS.md](../AGENTS.md) 执行。第 26 批起默认 `review.mode=none`，回执写 `not_reviewed`，由脚本写入未复核占位值，不填写模型名。第 27 批及前 25 批仍逐校或逐指纹复核。业主指定复核时用 Gemini。引文、哈希、语言、组装与同步门禁照常执行，公开主张更正、代码和校徽仍须独立复核。

`scripts/v6-pipeline/batch.example.json` 是未复核样例。新回执必须显式写明 `review.mode`。有复核的批次填 `independent` 和实际的 `review.reviewer`，未复核批次填 `none` 并省略复核人。

## 先读这一段

### 一套模板、两档数据（R1-c，2026-11-04，本地实现）

全站统一后，目录中每所大学都走同一套 V6 模板（`apps/web/lib/policy-v6-tier.ts`）。档位只由当前内容发布决定，不再维护任何学校名单：

- **V6 完整档**：学校在当前内容发布的已发布 V6 包（`data/public-v6-pages/current.json` 的 `slugs`）中。显示全部模块；阅读语言沿用已有的 33 种语言登记。
- **V6 基础档**：其余目录学校。主题、FAQ、Claim、来源、相关大学和记录信息只取该校公开记录与分析画像（`getPolicyV6Data` 的基础档分支）；不读任何私有本地 bundle 或 evidence，不继承其他学校的 V6 审核标记。隐藏 Do/Don't 学生指引、V6 场景图和编辑性摘要；已有的公开模块（V4 场景与快速指南、补充信息、工具、学生快照、排名、置信度、完整 Claim 卡片）照常保留，基础档页面内容不得少于切换前的记录页。页首显示“本页根据公开政策记录自动整理，尚未经过逐页人工审核。”（`messages/public-ui`，33 种语言）。
- **升级条件**：只能通过内容发布把该校加入已发布 V6 包，且该包通过 `pnpm content:validate`（完整 Claim ID 集、held、引文与父版本核对、同步合同）。`candidateOnly`、`publicationApproved: false` 的本地候选（例如 2026-11-03 closeout 中的 10 所）不能直接升级，也不能借用其他学校的审核结论。
- **语言**：按[索引语言规则](index-languages.md)逐校核实英文、简体中文与学校自身语言的覆盖。其他 UI 语言跳转英文内容页并携带 `#ui=<locale>`，不单列 hreflang 或 sitemap URL。

### 来源元数据合同（2026-11-19）

V6 完整档的完整数据 = 已发布 V6 页面输入（`CompleteV6Bundle` 及其完整性、证据、工具验收记录） + 已发布 V6 记录 + **来源元数据** `data/public-v6-source-metadata.json`。来源元数据记录每个官方来源的文档类型、发布机构、批准机构、各类日期、版本和适用范围，每个值都附一段从抓取原文逐字复制的引文。页面的官方来源卡片、大学 API 和 MCP 都会读取这份数据（PR #46，2026-11-18 起对 132 所学校上线）。

- **交付要求**：每所 V6 学校引用的每个官方来源，都要有一条文档记录，或者一条 `fetch_failed` 缺口（写明原因和尝试日期）。原文读到了但没写日期或机构时，仍然是一条文档记录，只是这些字段留空，显示日期回落到我们的核查日期（`displayDate.kind: "verified"`），不推断。
- **门禁**：`pnpm validate:v6-source-metadata`（已加入 `pnpm check`）、`content:validate` 和 `v6:pack` 共用同一个覆盖检查（`v6SourceMetadataCoverage`）。`v6:pack` 的冻结输入必须带 `sourceMetadata` 引用，验收文件必须绑定 `sourceMetadataSha256`；打包结果里有 `public-v6-source-metadata.json`，回执记录覆盖统计。2026-11-18 首轮遗留的 126 个未处理来源冻结在 `scripts/content-release/v6-source-metadata-legacy-unprocessed.json`，只能减少，不能增加。
- **生成流程**（`scripts/v6-source-metadata.py`，私有运行目录放在 `.local/`）：
  1. 列出目标：已发布学校用 `pnpm validate:v6-source-metadata --targets <run>/gate-targets.json --slugs a,b`；新学校直接读它的 V6 view。然后 `python3 scripts/v6-source-metadata.py targets --run <run> --gate <run>/gate-targets.json --view <view.json>`。
  2. `fetch`：普通 HTTPS 抓取，同一主机间隔 4 秒，保存原始字节和哈希，PDF 用 pdftotext 提取。遇到验证页或空页记为 `fetch_failed`，不绕过。可以用 `--monitor-export` 复用源监控已有的抓取。
  3. `batch`，然后用便宜模型（如 Haiku）对每个批次文件各独立跑两次，提示词在 `<run>/extract/prompt.md`，输出存为 `extract/A|B/bNNN.json`。
  4. `merge`：逐字引文门禁，加两次结果比对，然后对每条记录生成复核批次。用更强的模型（Sonnet 或 Opus，高推理强度）逐条复核，输出存为 `verify/out/vNNN.json`。
  5. `finalize`：再做一次引文门禁，加上确定性规则（学年标签不算生效日期、网站页脚授权行不算发布机构、approver 写入 approvedBy），计算显示日期，写出 `candidate.json`。
  6. 可选 `sample`：另一个强模型做独立抽样审计。审计发现的问题修正后再发布。
  7. `publish --metadata <当前文件> --out <新文件> --content-id <id>`：只替换处理过的学校和 URL，其他学校原样保留。之后运行 `pnpm validate:v6-source-metadata --metadata <新文件>`，并从冻结清单里删掉已处理的条目。
- **边界**：抽取和复核都只用抓取原文，不联网补充，不用 URL 或模型自身知识推断。审核状态只写 `agent_reviewed`，不写人工或学校确认。来源元数据变化不是大学政策变化，不改 Claim、不刷新政策日期。内容切换会让元数据变化的学校页面在所有阅读语言下过期（PR #47）。

### 共享阅读模板（2026-10-26，本地实现）

当前共享 V6 模板采用已独立验收的 Harvard R3 阅读方式，覆盖 record、bundle（含历史适配器）、evidence 三条组合路径。它是共享组件的本地实现更新，**不是学校上线或政策批准**；数据 allowlist、正式快照、学校结论、held 和发布门禁不随界面改变。下列条目取代早期“作业/工具/研究/教学”、卡片等高和窄屏操作自然换行要求；历史实测记录保留原结论。

- 四问固定为作业、披露、数据、工具，直接读取对应主题的原有状态，不生成新状态词或一句话政策结论。保留六核心主题和补充主题、FAQ、Do/Don't、对比的语义和范围。
- 主题卡按内容高度双列排列，窄屏单列；列边缘与首卡顶部对齐，不强制同行底边齐平，不删除长条件换取短卡。DOM、键盘和视觉阅读顺序均为先左列再右列。
- 操作为查看证据、官方来源、44px 复制按钮，320px 中英文保持同一行、文字无溢出；不以隐藏图标通过验收。
- 原文在覆盖式阅读面板中阅读，正文不重排。状态与范围在顶部可展开；保留 `snapshot-*`、`snapshot-evidence-*`、`snapshot-scope-*`、Claim 深链，点外和 Esc 关闭，合理返回焦点。面板外框及正文内边距连续变化。
- 证据始终 SSR，原文逐字保留。同一主题内只合并 URL、逐条已绑定版本、语言、原文完全相同的展示块；未知或歧义版本不合并，不跨主题/学校/版本去重。每条关联的文字、ID、日期、定位、语言和哈希完整保留。
- 已验证 view/来源对象中每条证据自带的版本直接保留；canonical Claim 投影漏掉版本时，只按 Claim ID + URL/原文/标题/语言/定位/取回日期完整匹配原始证据。禁止使用 `topic.sources`、URL 唯一哈希或“当前版本”替缺失证据猜版本。完整来源引文与 canonical 分段 Claim 不是同一对象，不能强行覆盖已绑定版本。
- 来源版本默认折叠，展开显示完整哈希；单条及共享引文的取回/主张核查日期均在引文下方显示。多个日期分别列出，不合成日期；来源检查、取回、主张检查与政策生效日期不互相替代。
- Ctrl/Cmd+F 命中关闭面板的原文时展开对应阅读器并保留选区；同时处理原生 `beforematch`。打印和禁用 JS 必须保留完整原文与关联。真实 Safari/iOS、读屏和菜单查找仍要候选阶段人工验收；自动化不代替这些结果。
- `?layout=v6` 为共享入口；旧 Harvard `?layout=harvard-ui-lab` 只保留已有开发入口兼容，分享、对比和语言切换统一输出 `layout=v6`。非 V6 学校及 V4/V5 不接入阅读标记或新 CSS。

通用接入不得复制 Harvard 的 HLS/HMS 规则或工具表。来源数据仍使用各校通过原合同的输入；更正已公开的正文/状态/范围仍须走完整性及独立审核合同。只改共享展示不重写 frozen 包或重算内容批准 hash。


### 校徽合同的增量整合（2026-10-26）

共享阅读模板和 2026-10-25 完整性条款继续有效；校徽补齐只补以下合同，不恢复旧四问、等高卡片、插画或独立提交清单。

- 先读 [统一入口](university-marks-current.md) 与 [校徽接入合同](policy-v6-mark-integration.md)。当前入口覆盖 1099 校/2198 角色；以主工作区 `.local/university-marks/current.json` 的校验指针为准，不使用旧 211 用途增量表充当完整库。
- 按 canonical slug + QS core ID 核身份；Hero 使用 title，搜索/对比/相关大学使用 compact。核对变体实际 hash/像素、DPR、最小/最大槽位、底色和原生限制；不满足保留建筑回退，不以排名或近似校名匹配。
- 保留现有合适的已公开资源。技术候选通过、available、私有本地展示与公开用途批准分别成立；`publicationApproved:false` 和 held/reject 不随接入变化。
- 单校任务只交私有角色选择和实际页面检查；共享资产适配器/注册表/资源导出/CSS 由集成人串行处理。当前线上已有 published compact 适配，但未实现统一 manifest 的通用导入器；不得压成旧 tuple 丢失条件。
- 输入及验收记录新增角色、manifest/资源 hash、实际尺寸/DPR、背景、限制、状态、保留/回退理由及触达页面，不要求改政策文字或重绘页面。

### V6 SEO 标题统一合同（2026-10-18）

V6 metadata 使用 `lib/policy-v6-seo-title.ts` 的统一生成器；默认仅学校名称和本地语言 AI 政策主题，不加品牌。中文用「AI 政策」，七语言主题词分别定义，未登记的学校译名回退 canonical 名称，不把 UI 标题翻译当政策译文审核。

SEO 名称映射附学校官方身份页面，正文 H1、catalog/API identity、引用标题不随之缩短。已有语言别名仅用于 SEO 标题；不要修改 `getLocalizedInstitutionName` 的 canonical 展示合同。可选来源说明及正式品牌 `University AI Policy Tracker` 在 70 字符内部预算内才使用；先去可选文字再考虑明确登记的短名，不发明新的品牌或机械截断校名。未知超长校名保留全名，由发布矩阵报错并补核实映射。

`<title>`、OG、Twitter 及 JSON-LD `WebPage.name` 使用同一生成结果；`WebSite.name`、Dataset citation name、description、H1、canonical/hreflang、Claim IDs、政策/审核/快照/历史不变。共享函数仅在 V6 分支调用；实际线上全部 V6 学校×七语言检查标题预算、语言、唯一性、字段同步和正文/链接一致，加非 V6 与旧历史对照。共享代码走程序发布，通过生命周期和同步合同后上线；元数据修复不制造大学政策修订或刷新取证日期。

新增学校采用 **已审核资料 → 显式字段映射 → 脚本生成本地 view → 共享 V6 组件 → 验收**。不要让 AI 对照 Harvard 截图重新写 JSX/CSS，也不要复制一份学校专用页面。AI 的职责是核对范围、状态、关键例外、翻译和图文对应；脚本负责重复转换、哈希、证据引用及格式检查。

2026-10-25 强制补充：新增或修改的展示输入使用 `CompleteV6Bundle`，并在发布合同与实际页面入口执行 `validateV6Completeness`。九项主题须有真实双语摘要、范围及状态，行动各1–3项且绑定依据；缺资料保留具体 gap，不补造规则。实际渲染字段必须与语言映射及 FAQ/行动投影一致。省略 `studentActions` 不再绕过内容审核。状态/标题也进入 `completenessReview` 的精确 hash；结构与内容一致性通过不代表政策语义已获批准。冻结旧输入只用于未改学校及历史回查，不得通过重生成豁免表放行新内容。具体输入及逐校浏览器要求见当前两份模板。

V6 已有发布实现；早期 `policy-v6-local` 是历史开发位置。进入任何线程先核对实际 checkout、代码 SHA、文件、选定内容包和公开版本；本地旧 checkout 可能仍只有文档。不要以目录名判断能力，不重置共享脏工作树或覆盖其他线程文件。公开记录与本地候选不可互换。

这份规范描述现有行为；UCL 试点首次补出了通用的本地资料适配入口。它支持 `uapt-private-repaired-evidence-bundle-v1` 形状的修复包，**尚非任意爬虫 JSON 一键导入器**。不同格式应先做一次格式适配，不能削弱证据与审核门槛。

## 统一输入与验收入口（2026-10-16）

三种既有输入（record、bundle、evidence）保留为数据适配器；运行时由
`lib/policy-v6-page-input.ts` 选择，并经 `lib/policy-v6-input.ts` 的同一合同校验，
不再在路由中自行按顺序猜选。页面 SEO/JSON-LD 共用
`lib/university-policy-seo.ts`。Harvard 的 HMS 工具表等有依据的模块保留；
工具完整性核对包含普通工具和独立表格，不只比较卡片数量。

批次按照 [V6 流程](v6-pipeline.md) S6 使用 `pnpm v6:assemble`。单独按 manifest 打包的入口为 `pnpm v6:pack`。输入、验收文件、同步事件均绑定实际字节哈希。
见 [统一打包与来源哈希合同](v6-input-hash-seo-contract.md)。
`pnpm validate:v6-release` 已进入 `pnpm check`，对当前配对包检查全部学校、启用语言、
Claim、工具、held 与记录指纹。新增已发布 V6 学校的工具模块从当前发布指针派生，
无需再补另一份工具白名单；历史非 V6 名单及六校审核边界继续保留。

私有修复包的 Python 转换器仍是格式适配工具，不是另一个发布入口。
历史一次性脚本保留用于追溯，不能作为新包的打包/提升流程。

## 页面固定骨架

| 区域 | 固定行为 | 学校需要提供 |
| --- | --- | --- |
| 身份 Hero | 左侧校徽；正式全名（已核对缩写）作为主标题；城市、国家、检查日期在校名上方；右侧对比/分享；不另加 Reviewed 徽章 | canonical slug、校名、地理字段、真实日期；已验收校徽或建筑图标 |
| 四个快捷问题 | 作业、披露、数据、工具；无编号紧凑卡，宽屏一行四项，状态来自相应主题 | 来自本校对应主题状态，不额外创造结论 |
| 提交前快速检查 / Do / Don't | 主题后、工具前；四问下保留快捷入口；各最多三项，逐项证据默认显示原引文 | EN/ZH 行动、kind、Claim IDs；每校独立绑定，缺证据不填规则 |
| 学校特殊情境 | 可选；只有真实院系/课程/学位例外才添加 | 明确范围和证据，不复制 HLS/HMS/Engineering 文案 |
| 六个主题 | coursework、exams、disclosure、privacy_data、approved_tools、research_publication | 摘要、状态、证据、条件/例外；缺资料保留明确缺口 |
| 补充主题 | academic_integrity、teaching_guidance、security_procurement；有已核实范围时可显式扩展如 admissions；默认折叠 | 有依据才填，不把 11 个分析维变成 11 个学生主题 |
| AI 工具 | 默认一行，超出展开全部；机构一般工具优先；特殊院内工具默认折叠 | 产品原名、获取条件、费用未知项、原文和适用范围 |
| 提交清单 | 合并到提交前快速检查，保留旧锚点，不另设重复勾选模块 | 不作合规证明 |
| 已审核条款 | 分类卡片；详情浮层；完整引文和定位器保留 | 经过筛选的主张/候选规则，未审项单列 |
| 官方来源 | 卡片网格，默认一行，展开全部；卡片显示来源元数据（类型、日期、发布/批准机构） | 官方 URL、标题、来源身份、版本及健康限制；每个来源一条来源元数据记录或 `fetch_failed` 缺口 |
| 相关大学 | FAQ 上方的末尾区域；地理优先、同国/主题相关，再回退 | 使用真实 catalog 记录，通常 4 所；不代表政策一致 |
| 记录信息与 FAQ | 记录信息收起；FAQ 当前 12 项，两列/窄屏一列 | FAQ 复用主题摘要及来源，不另造答案 |

所有新增页面共享样式、浮层、校徽、搜索与复制功能。当前紧凑模板所有区块均不显示情境插画或配图入口，历史图资产保留。保留具体政策条件，删除的是重复空泛说明，不是范围/例外本身。

## 代码地图与职责

路径均相对实际 V6 checkout：

| 入口 | 职责 |
| --- | --- |
| `apps/web/lib/policy-v6-gate.ts` | 历史基准/本地试点与已发布 allowlist 分开；本地 development + 显式参数，生产由 published gate 控制 |
| `apps/web/lib/policy-v6-reading-evidence.ts` | 展示层逐条证据版本绑定，保留已验证原有版本，不改原始包或按 URL 猜版本 |
| `apps/web/lib/policy-v6.ts` | `LabSchool` / `LabTopic` 展示合同；strong snapshot / published analysis / 本地包依据分开 |
| `apps/web/lib/policy-v6-bundle.ts` | 通用本地 view 读取、哈希/身份/基本合同验证；生产拒绝读取 |
| `scripts/prepare-v6-local-bundle.py` | 显式 mapping 驱动的修复包转换；不调用模型、不联网、不选指针、不发布 |
| `apps/web/components/policy-v6-bundle-page.tsx` | 通用本地包页面组合，无 UCL 专属布局 |
| `apps/web/lib/policy-v6-local-evidence.ts`、`components/policy-v6-local-page.tsx` | Harvard/Cambridge 历史特例；不照搬它的两校名单、HMS 表或六校审核声明 |
| `components/policy-v6.tsx` | Provider、快捷入口、三个主题操作、对比、工具展开、清单、FAQ |
| `components/policy-v6-popover.tsx`、`policy-v6-reading-layout.css` | 共享阅读面板、搜索揭示、非模态点外/Escape关闭、连续尺寸与无页面重排 |
| `components/policy-v6-record-topics.tsx`、`student-policy-snapshot.tsx` | analysis/local 与有效 strong snapshot 的主题呈现；原文 SSR |
| `components/university-ai-tools.tsx` | 获取条件与官方原文 **两个独立入口、两个浮层**；无切换 Tab |
| `components/policy-v6-claim-groups.tsx`、`policy-v6-sources.tsx` | 条款分类浮层和来源网格 |
| `lib/policy-v6-art.json`、`policy-v6-illustration-pins.json`、`policy-v6-illustrated-scene.ts` | 主题图、学校专属图的版本门槛、历史六校指南文案 |
| `lib/policy-v6-university-title.ts` | 正式主标题格式；UCL 为 University College London (UCL)，MIT 保留完整名称；不修改 catalog/API 或搜索短名 |
| `components/university-mark.tsx`、`lib/university-marks.json` | 验收标识注册，大小两档、宽字标、反白背景、缺图回退；按 canonical slug，不按 QS 行号 |
| `lib/policy-v6-*-copy.ts`、`policy-reference-ui.ts`、`university-tools-ui.ts` | 共享多语言 UI 文案；学校 EN/ZH 内容放 mapping |
| `app/(default)/universities/[slug]/page.tsx` | 唯一大学页面路由组合点；保留普通页/别名/API基线 |

## 输入合同与事实边界

爬取/审核交付至少包含：学校身份、完整原公开 Claim ID 集、原对象与 held 队列、已审核更正/新增规则、原始来源与连续引文、URL＋版本哈希、定位器、工具、六主题、分析补充主题、缺口、独立验收结果。按 [证据 runbook](policy-evidence-integration-runbook.md) 和当前 registry 冻结依据，不只看目录修改时间。

本地 view 的 schema 是 `uapt-v6-local-view-v1`。它不是公开 API schema 或已批准 student snapshot。顶层 `publicationApproved:false`（独立 Agent 审核通过并记录后才置 true，不等人工审核）；sourceBundleSha256 绑定输入 bundle 字节；学校 fingerprint 同一哈希。文件外再有 SHA256 指针。保留六维顺序、主题唯一键及全部 evidence 引用。

显式 mapping 必须提供：slug/name、sourceBundleSha256、revision、checkedAt、topic 原 status → 展示 status / EN-ZH label、补充主题名单、draft topic → 真实 claimType、缺标题 source ID → 标题、工具获取文案、Hero 标题/范围/三图/Do-Don't 行动。来源标题回退是编辑标签，不是捏造文件内容。状态映射需核对含义：`assessment_specific` 不能自动变成 blocked；历史 Copilot 数据说明不能变成当前 tenant 设置已验证。

原主张 VERIFIED 才复用原文；OVERSTATED/UNDERSTATED 只采用已经验收的 suggestedClaimEn，原表述保留在冻结包。新增 draft VERIFIED 且不在 heldDraftIds 才进入本地展示。拒绝把 machine/needs_review/矛盾项统标已审核。六校旧用户确认不能自动授权新学校或新指纹，此类私有修复包逐校或逐指纹做独立 Agent 审核（本项目没有人工审核环节，见 AGENTS.md）；页面 Agent 审核、完整 QS 审计、公开 strong snapshot 和发布授权各自独立。

修复包的 topic evidenceIds 未必等于原 claim 的证据集。**用实际 evidenceIds 取原文**，不要只按 claimIds 展示旧引文，导致新增 CLIE/博士条件丢失。主题内来源分组的 ID 是 source ID，不制造新的公开 Claim ID。已审核条款则保留原公开 ID 和真实 draft ID；draft 仍未公开提升。

工具 taxonomy 未收录的产品保留本地 `proposed:<slug>`，真实产品名和证据照常展示，不冒充公共 enum、不伪装成另一个产品。公共 schema 不扩充。获取方式未知则明确未知，成本未知不能填免费。工具访问、数据批准、评估使用许可分别核对。

原文不删、不意译、不自动翻译。公共 primitive 单段上限 700 字符时，脚本按连续字符分段保留全部文字并标注 offset；主题浮层仍保留完整连续引文。日期仅将同一 UTC 时刻 `+00:00` 格式化为 `Z` 以满足原 schema，不刷新时间、不推断政策生效日期。私有路径、调试信息和审核内部控制字段不进入公开 loader 或网页正文。

## 新增学校的最短工作流

1. 核对 checkout、dirty state、当前库存指针、registry；冻结输入包/验收结果。只读验证最新版包，保留旧包与历史 held。
2. 填 [单校输入清单](templates/policy-v6-school-input.md) 与 mapping。UCL 已做一次实际样板；复制其 mapping 的结构，逐字段更换证据和学校内容。
3. 从 V6 checkout 执行下面的准备命令，输出必须是新文件。脚本只生成，不自动打开预览或批准。
4. 新学校明确获准本地试套后，在 `policyV6BundlePreviewSlugs` 加 slug；**不要改六校历史 policyV6Slugs**。更新私有 `.local/policy-v6/bundles-current.json` 的相对 path、view sha256、sourceBundleSha256。指针仅在校验通过后选择。
5. 路由/组件已经通用；新增同形包不新建 JSX/CSS。新输入格式首次需要适配；学校特殊内容通过数据或可选通用模块加入，避免 `slug === ...` 长链。
6. EN/ZH先做；全部启用语言进行路由/文案键/切换检查。其余语言保留明确英语内容回退，不把 UI 翻译当政策译文审核或 SEO 扩语种许可。
7. 按上文"来源元数据合同"为本校全部官方来源生成来源元数据，并通过 `pnpm validate:v6-source-metadata --metadata <新文件>`。
8. 按 [验收清单](templates/policy-v6-acceptance.md) 核验并登记同步事件。默认只本地；不推送、不生产构建、不切内容、不改 API/changes/MCP/pins、不通知。

```bash
# 工作目录是拥有 V6 文件的 checkout；变量为任务实际私有目录。
python3 scripts/prepare-v6-local-bundle.py \
  --bundle-root "$V6_INPUT_BUNDLE" \
  --mapping "$V6_MAPPING_JSON" \
  --output "$V6_NEW_VIEW_JSON"

pnpm --filter @uapt/web typecheck
UAPT_V6_PUBLISHED_PAGES=1 pnpm exec tsx --tsconfig apps/web/tsconfig.json --test tests/policy-v6-shared-template.test.tsx
pnpm exec tsx --tsconfig apps/web/tsconfig.json --test tests/policy-v6-bundle.test.ts
pnpm check
git diff --check
```

上述 shell 变量须由调用线程设置，不执行 model 提供的命令或历史 publisher。Python 3.9+，推荐当前 Homebrew Python；系统 Python 3.8 不支持 Path.is_relative_to。

预览 EN `/universities/<slug>?layout=v6`，ZH `/zh/universities/<slug>?layout=v6`。语言切换保留 layout/compare/view/differences；对比搜索复用 `/api/public/v1/search.json`，点击加选不跳学校页，最多四校。仅本地 `/api/local/policy-v6/compare` 不作为公开服务。

## 响应式与图像规范

- 按内容容器宽度，不按“手机/iPad”用户代理。工具最大列数 2 → 3（640px）→ 4（900px）→ 5（1180px），实际工具少则不生成空卡；默认显示当前一行，只有更多工具或 scopedTools 才显示展开按钮。
- 主题文字完整显示、不 ellipsis；图框 16:9 contain，不裁嵌字。主题采用自然高度双列，窄屏单列；不强制等高，不用伪造内容填高度。保留图片原始尺寸/比例字段。
- 主题操作只留“查看证据 / 官方来源 / 复制图标”，320px 保持同一行且可读，复制目标至少44px；阅读面板不推挤正文。
- 条款分类窄两列、容器850px三列；条款浮层内容窄一列、700px两列。清单620px两列；来源540px两列、850px三列。FAQ宽两列、窄一列。
- 新图通常不必要。已审核 Hero/Do/Don't优先复用；主题共享中性图可复用。学校特定图须绑定新 fingerprint，不沿用旧特定范围文案。后半段不配图。
- 校徽按验收 registry 读取小图/hero两档，保留完整字标；小图 lazy、Hero eager。QS表格行号不能作为校徽身份。未验收使用建筑图标。

## V4 / V5 的保留与退出

| 对象 | 建议 |
| --- | --- |
| V4 的指南布局与路由 | 保留现有页面、共享 PolicyReference 组件、回退开关与历史验收；新获准试点优先用 V6 |
| V4 视觉开发文件/skill | 当前只作为维护旧页的参考；不要让新线程默认重新做 reference-v4；暂不删除 |
| V5 内容合同 | **继续保留**：触发、回应、机构与可能结果、复核/申诉、支持、证据限制，以及期限主体/起算/例外 |
| V5 历史数据 | 保留原始证据和公开验收凭据；不能因 V6 更紧凑就删纪律内容或偷偷接回未审旧模块 |
| V6 | 统一新前端和交互；不替代证据/学生摘要审核合同，也不宣称已覆盖 V5 全功能 |

旧 V4/V5 执法页面和首页预览已经移除。现有路由仍使用 `policy-reference-preview.ts` 中的共享判断。资产、历史记录和 API 的处理见[退役清单](v4-v5-retirement-plan.md)。

删除条件：逐校默认/别名/语言路由和数据迁完；V5有价值内容保留；旧 hash/claim 深链、打印、正常页及候选/公网对照通过；发布回退窗口结束；最后才移除无调用的旧组件。现在只调整新开发入口，不删除历史标准。

## 线程成本与并行边界

首次试点的成本主要是把异构资料整理成稳定输入。之后同形包只需一份 mapping、脚本和验收，不需读取全部站点代码、全量原文或反复发截图让 AI 重建。线程只读取本指南、目标单校包索引、对应证据与必要组件；复杂事实仍须独立核对。没有实测 token 账单，不能承诺每校固定 token 或节省百分比。

多个线程各自生成新私有 view、mapping 与验收记录；共享 route/gate/registry/locale/CSS 由一个集成线程合并，避免同时覆写指针。输入转换/图文简报可并行，审核与指针选择有顺序依赖。任何失败保留明确 gap，不为通过模板把缺内容填成允许。

可直接发给下一线程的任务见 [线程提示](prompts/policy-v6-school-task.md)。

## UCL 试点实际结果（2026-10-13）

采用最新已验收 r4 修复包；6 条原公开主张按已验收更正映射、8 条 VERIFIED 新规则，共14条本地展示；19个官方来源、2个工具、6+3主题、12项FAQ。两条原纪律对象继续 held，Copilot当前设置/价格继续未知，整校审计仍PARTIAL。Studiosity用本地proposed身份展示，未改公共工具分类。

首版转换暴露了来源缺title、analysis与student同名维度状态不同、UTC `+00:00`格式、700字符primitive限制；都在显式mapping/转换层处理，未改源包。浏览器发现同URL多版本React key冲突，统一用URL+hash修复。模板代码无需按UCL重新绘制或写专用CSS，既有三图直接复用。

实测：UCL EN/ZH ×390/720/1440六状态、明暗代表截图；无横向溢出，三操作可读，证据与工具独立浮层、Claim深链和添加Harvard对比通过。19条HTTP回读覆盖六校EN/ZH对照和UCL七语言；原文分段重组/SSR保持、普通UCL页/API保持原基线。4种错误mapping拒绝，11项相关回归、pnpm check、最终web typecheck及diff检查通过。其余五语言未做完整译文/视觉审核；打印与关闭JavaScript未在本轮重验。无fresh crawl、生产构建、推送、上线或通知。

本机证据目录：V6 checkout的 `.local/policy-v6/ucl-pilot-20261013/`。当前选中的view-v3是UTC序列化/长引文适配后版本；v1/v2保留历史、不再选用。后续同形学校复用脚本和组件，新的内容映射仍需核对，不能把此试点的通过状态复制给其他学校。

## 2026-10-13 三校本地接入与爬取合同核对

Caltech、ETH Zurich、NUS 已分别接入独立 bundle preview 队列；六校历史参考队列保持原身份。实际包、映射、父 manifest、逐 ID 对账、浏览器证据及同步事件位于 V6 工作区私有 `.local/policy-v6/three-school-20261013/`。以 `bundles-current.json` 指定的不可变视图为准，不能继承其他学校的审批或 `strong` 状态。

- 异构爬取包必须先验证父 manifest，再在独立转换层映射分类；原分类、完整原件、旧快照、审计 disposition、requirements 和 held 仍在冻结父包中。转换不补造大学政策核查日期。
- 全部公开 Claim ID 在展示或明确排除表中对账。STALE、争议或 held 不进入已核实结论；记录区保留对应 ID。展示 claim 必须保留受审的适用范围。
- 逐字原文与所有连续分段可重组核对，PDF 保留物理页码、真实位置与来源 hash。未知页码不得推定；EN 原文不自动翻译为审核过的其他语言政策。
- 工具的资格、费用、模式、数据审批、教学许可分别呈现。员工/研究项目/课程/消费者模式使用显式 `scopedToolNames`，默认折叠；所有模式仍保留原文浮层。转换产品身份不扩公共 taxonomy。
- 六个学生主题与三个补充主题是展示映射，不是完整 11 维分析或 25 项爬取要求的替代物。其余分析、历史来源及操作凭据留在证据层。不得用页面接入通过声称全校审计无缺口或所有存档都已展示。
- V6 私有预览通过不代表普通页面/API/snapshot/MCP/changes/search 已采用新数据。未来政策发布仍须在同一 release 更新学校 changes/history/diff 及适用同步面；本地任务另登记同步事件并保留公网面排除理由。


## 2026-10-14 数据与证据接入补充

新任务冻结 `docs/policy-audit-requirements-v1.1.json`（1.1.0），保留 1.0.0 库存及审核。新要求覆盖从 not_checked 开始。下一次新库存通过 resolver 的 requirementsRegistry 显式选择新文件；不得原地改旧库存 requirements.json、哈希或批准结果。1.0.0 的库存诊断通过不代表已覆盖 1.1.0。

### 展示边界

保持现有页面骨架、间距、卡片和交互。不因后台修复在 Hero、快捷摘要或正文增加开发说明、审计统计、版本解释横幅或重复免责声明。摘要只保留学生做决定需要的规则、范围、条件与未知项；详细原文、定位、历史版本及适用审计结论由现有卡片详情、证据和 changes 入口展开。后台响应可含追溯元数据，不自动转成页面解释文案。

保留 V5 有价值的纪律程序内容与全部证据；所有适用的公开内容须能通过现有入口追溯。私有绝对路径、运行日志、凭据、内部提示词与未审 draft 不公开。详细信息无现有入口时先记录接入缺口，不用删内容或在首页堆文字解决。

### 数据集合与结论依据

分别登记当前 Claim IDs、独立工具对象、来源对象、held/history IDs、学生摘要版本及补充主题，逐集合对账。`approved_tools` MCP 查询核对公开工具集合、人员资格、费用、账号与证据；Claim 数量相等不能证明工具完整。工具访问不建立课程、考试或敏感数据授权；范围不足的研究规则不得投射成全校课程规则。

对每个学生结论保存对应 Claim/evidence IDs、规范强度及适用范围。主题、快捷摘要、FAQ、Do/Don't、对比及插图文案应使用同一受审依据；条款改动后核查全部投影。招生等补充主题使用现有合法 claimType 和显式映射，不扩未支持的枚举或复制学校 JSX。

候选审核时对目标学校冻结大学 JSON 与分析 JSON，执行后台结构校验：

```bash
pnpm exec tsx scripts/validate-assessment-evidence.ts <university.json> <analysis.json>
```

校验拒绝课程/考试仅有工具依据、缺失/重复/外校 basis IDs 和无依据的许可结论。它是显式调用的非写入门禁，尚未接入全部历史分析生成器或生产 runtime；不能声称当前线上已自动拦截。通过仅建立结构条件，不证明混合证据中的范围、强度或语义正确；这些仍独立审核。

### 来源与 PDF

逐来源保存原始字节、提取文本、引文的独立哈希及 hash kind/scope；批次哈希不可当成每个 URL 自身 SHA。URL + 版本哈希维持来源身份，同 URL 多历史版本不误合并。绑定校验必须拒绝跨来源引用错配，不能为让 MCP 通过而关闭 hash gate。

PDF 从同一保存原件完成文件类型检查、原始哈希、文本提取、封面及规则物理页渲染、条款和引文定位。HTTP 200 返回 HTML 不是 PDF 成功。缓存文本/截图差异本身不证明 STALE；冻结原件验证与现网字节验证分别报告，未取得现网原件继续保留 gap。

### 版本、时间与审核

区分 datasetReleaseId 全局基线、universityRevisionId 学校修订及页面/内容包版本；先检查已有字段，再决定修复，不能改历史 ID 消除表面歧义。历史 changes/JSON 按请求的冻结修订读取，不用最新包重解释旧记录。

分别保留政策发布、生效、修订、取回、实际复核、包准备/发布、切换、索引基线及响应生成时间。响应变新不刷新所有 Claim 的 lastCheckedAt。审批只绑定受审指纹；已完成 ChatGPT agent 审核的相关记录可按现有契约标 agent_reviewed，不创造 human/dual-agent 或 institution_verified。

### 验收及同步

记录 LOCAL_PREPARED、COMMITTED、PUSHED、CANDIDATE_ACCEPTED、DEPLOYED、PUBLIC_VERIFIED 的实际达到阶段及凭据，不以单个总状态掩盖未完成项。源码检查、结构通过、一致性抽查、官方语义审核、视觉验收各列覆盖范围。跨语言原文一致不是全部原文实时准确率；隐藏 DOM 标题、测试定位失败与可见 UI 缺陷分别判断。

目标 changes/history 冷启动和稳定运行都须验收；超时保留 failed，不能被其他通过项抵销。公开提升同一 release 完成学校 changes、history、索引、latest diff、recent changes、RSS；即使只改工具或 Tracker 元数据，也按实际影响登记。无政策变化不制造大学新规。候选读回与公网读回分别执行当前 2.0.0 合同。学校/Claim/工具/语言/路由数量从冻结包得出，不硬编码示例数字。

生产代码地图补充：`lib/policy-v6-published.ts` 和 `lib/v6-effective-records.ts` 分别读取公开页面包和有效记录；`data/public-v6-pages`、`data/public-v6-records` 保存修订和指针。MCP 目录消费独立工具对象；索引 provenance 是响应元数据。这些入口的具体可用性仍以实际 checkout 为准；本地新增代码不自动等于线上实现。

### 2026-10-15 MIT 行动指引单校试点

仅 MIT 试点，其他 V6 学校须等用户验收后再接入；不能把本次批准推广到其余 cohort。紧凑 Do/Don't 各三项放在四个核心问题后，逐项区分本范围要求、来源建议与本站建议。AI 使用疑虑入口的调查/可能后果/复核申诉分别显示，具体规则、时限、范围与原文放入既有浮层。当前主张与已发布程序补充维持各自对象身份，不用补充对象冒充 Claim；缺证据不填通用期限。历史补充的恢复需重新查对应官方正文，而非仅复用旧采集日期。

既有主题正文与重复说明均保留。三张既有情境插画以可展开、可打开原图的紧凑条带保留，主题配图不删，不生成新图；不回迁整套 V5 大幅漫画。新投影同时绑定当前学校指纹、记录哈希、逐项 Claim/evidence 和实际图像哈希，不能直接重算旧 illustration pin 伪称重新审核。依据变化时保留指引入口和明确的证据更新提示，不能再次把整个模块静默隐藏。恢复缺失模块是本次 UI 修复，不代表全校政策审计完成。

## 2026-10-15 已验收帝国理工布局推广为共享模板

本节取代上面历史试点关于“仅 MIT/Imperial”、保留情境插画和重复勾选清单的当前展示约定；历史政策数据、图片文件、审核 pin 和验收凭据不删除。以公开页面包 `slugs` 为 V6 范围，`v5Slugs` 不自动转换。该阶段为 13 所 V6，北大维持 V5；以后以指针实际值重新计算。

- 唯一共享实现：`policy-v6-compact-guide.tsx`、`policy-v6-record-topics.tsx` 与 `policy-v6.css`；`data-ui-experience=compact-evidence`。不得复制帝国理工的学校规则、期限或 JSX 给其他学校。历史 Imperial import 路径仅作兼容导出。
- 身份标题后只保留低调的“独立整理 · 免费开放 · 非学校官方页面”；不恢复已移除的翻译免责声明、开发解释、额外 Banner、无意义分隔线。
- 四问覆盖作业、工具、研究与教学，无序号；四问下紧凑提交检查入口。六主题宽屏等高、手机单列自然高度；中文导读与完整英文范围说明分层，原文直接从证据入口阅读。 **此条为 2026-10-15 历史实现；新接入改按顶部 2026-10-26 共享阅读模板执行。**
- 不显示任何情境插画及配图按钮，不生成新图，不删除历史资产或审核记录。
- 主题之后、工具之前显示紧凑 Do/Don't 与 AI 疑虑入口。要求/来源建议/本站建议独立标识，标签至少 12px、证据触控区域至少 44px；正文深色，红绿用于标题和边线。有条件为黄，受限为红，建议为绿，未提及为灰；颜色不改变状态或规范强度。
- 疑虑详情支持 `?guide=concerns`、关闭返回、复制链接、打印；手机全屏。各组只呈现本校已发布的适用程序；无已核实程序/期限显示证据缺口，禁止复制 MIT COD、Imperial D17 或其他学校期限。MIT 原有补充对象维持 `published_supplement` 身份和 scope/deadline 全文。
- `data/policy-v6-student-actions.json` 保留原 MIT/Imperial 已验收投影；其他学校及 MIT 中文主题导读由 `data/policy-v6-compact-projections.json` 显式映射。绑定学校 fingerprint、记录 hash、准确 Claim/evidence 与英文主题摘要；不一致时拒绝使用，不自动刷新批准。导读不建立正式 student snapshot 或新校规。
- 所有启用语言核查 SSR、原文与链接；EN/ZH 逐校手机/平板/桌面交互，明暗、打印、键盘焦点及分享代表性核查。其余语言导读按现行英文回退，不宣称政策译文完整审核。
- 每所变更学校更新其 changes 的 presentation note；保持政策修订、政策日期及 RSS 不变，不把 UI 发布说成大学改规。上述历史试点的发布边界仅用于回查。当前程序发布冻结 SHA 和 BUILD_ID。

## 2026-10-15 北大接入与校徽首页导航

北京大学在该阶段接入共享 compact-evidence V6，公开 V6 名单为 14 校；此前 13 校/V5 北大说明是历史状态，以新页面指针为准。北大 63 Claim、33 工具、48 来源和政策修订 `pku-v5-20261014-r3` 均不因此改号或刷新核查日期。新页面版本独立于政策版本。纪律申诉 10 日、校内处理 15 日及复杂案件延长、外部申诉 15 日、学位复核处理 30 日分别保留完整范围与起算条件，不合并成通用申诉期限。

所有 V6 标题校徽由 `UniversityHomepageMark` 共享组件链接大学正式首页，URL 取自 `lib/university-homepages.json` 的逐校显式映射。不能直接继承 catalog.website（现有部分值为 IT/图书馆/政策单位）。仅标题校徽添加链接，不把对比按钮内部的校徽做成嵌套链接。默认同标签页，保留 Ctrl/Cmd 点击原生行为、明确无障碍名称及可见焦点；无正式首页映射时保持普通校徽，不猜 URL。新增学校应联网核对正式根站并加入映射及浏览器 href/点击验收。政策、原文、日期和审核状态不因导航变化修改。
