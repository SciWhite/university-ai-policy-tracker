# eduaipolicy.org P0 改造、只读分析通道与停点方案报告（2027-01-01）

- **执行模型与档位**：`gemini-4-neon`（`effort=high`）
- **工作分支**：`SciWhite/p0-eduaipolicy`（基线 `0aac1e3a` = `origin/main`）
- **红线遵守**：仅限本地工作区修改与验证；未部署线上、未改生产 Supabase/Cloudflare/GSC、未 `git push`、未合入 `main`、未关闭 PR #71、未打印任何密钥/Token/密码。

---

## 1. 本机 Agent 免登录只读访问业务/分析数据库

### 1.1 现有合规只读通道核查

| 通道 | 覆盖数据 | 本机凭据位置（主检出，gitignored） | 权限边界与状态 |
|---|---|---|---|
| **站内私有分析接口** `GET https://eduaipolicy.org/api/internal/analytics/dashboard` | 站内 Supabase `analytics_events` 聚合（访客/PV/会话/跳出/来源/国家/语言/着陆页/漏斗/近 30 条样本）、Bot 家族、疑似自动化信号、Search API 延迟与零结果、以及 GSC/Bing 汇总 | `.local/secrets/analytics-20261214`（Basic Auth 用户 `uapt`，≥32 字符；PR #73 后生产缺密码返回 404） | **只读 GET**，服务端经 Supabase `SECURITY DEFINER` 只读 RPC（`uapt_list_analytics_events_window` / `uapt_private_analytics_rollup`）查库。**已实测 HTTP 200 可用** |
| **Google Search Console** | 展示、点击、CTR、排名（`webmasters.readonly`） | `.env.agents.local` + `.local/secrets/gsc-eduaipolicy-service-account.json` | 仓库已有只读脚本 `scripts/gsc-query.mjs` |
| **Bing Webmaster / Clarity Export API** | Bing 抓取/查询/页面统计；Clarity 滚动 72h 快照（限 10 次/天） | `.env.agents.local`（`BING_WEBMASTER_API_KEY`、`CLARITY_API_TOKEN`） | 只读 API，**已实测 HTTP 200** |

**安全红线核实**：
- 生产 Supabase `public.analytics_events` 已启用 RLS 并对 `anon`/`authenticated` `REVOKE ALL`（`packages/db/supabase/20260711_analytics_events_rls_lockdown.sql`）。
- 生产服务器使用的 `SUPABASE_ANALYTICS_SECRET` 同时鉴权写事件 RPC（`uapt_record_analytics_event`）与读 RPC，因此**严禁下发给本机 Agent**。

### 1.2 仓库内落地工具与文档
- 新增本机只读查询脚本：**`scripts/analytics-query.mjs`**（仿照 `scripts/gsc-query.mjs`，自动支持主检出与 git worktree，仅发 `GET`，绝不打印密钥/Authorization 头；支持 `--from`/`--to`/`--days`/`--grain`/`--source`/`--country`/`--device`/`--locale`/`--no-compare`/`--section summary|direct|sources|pages|bots|api|gsc|bing|clarity|all`）。
- 新增说明文档：**`docs/local-agent-analytics-readonly.md`**（已加入 `docs/README.md` 索引），并附单测 `tests/analytics-query.test.ts`。

### 1.3 近 7 天 / 30 天 Direct 96% 来源构成实证（已核实）

通过 `scripts/analytics-query.mjs` 实测生产数据（America/Toronto 日界，口径 `2026-11-06-v4`）：

| 窗口 | 剔除已知 Bot + 疑似自动化后“人类”总量 | Direct 占比 | Search 占比 | AI 占比 | 已知 Bot PV | 疑似自动化 PV / 会话 |
|---|---|---|---|---|---|---|
| **近 7 天**（2026-12-25～12-31） | 956–963 PV / 882–889 访客 | **96.4% PV（922–929） / 97.3% 访客** | 2.6%（25 PV） | 0.9%（9 PV） | 1,159 | 133–140 PV / 120–127 会话 |
| **近 30 天**（2026-12-02～12-31） | 5,635 PV / 5,142 访客 | **93.4% PV（5,263） / 96.2% 访客（4,947）** | 5.6%（316 PV） | 0.9%（49 PV） | 7,062 | 2,114 PV / 2,085 会话 |

**Direct 内部构成关键证据（强指向现代 Chrome 无头/自动化流量逃逸进 Direct）**：
1. **极高跳出率 + 极低交互**：Direct 7d 跳出率 **87.0%**（30d **91.3%**）；7d 869 个 Direct 会话中 `search_submit = 0`、结果点击 `1`、打开官方来源/记录仅 `4`（0.46%）、复制引用 `0`。
2. **设备几乎全桌面**：Direct 7d 桌面端 **97.6%**（30d **98.6%**），移动端仅 1.4%–2.4%。
3. **地域与着陆页异常**：7d Direct 中中国大陆占 **67.7%**（629 PV，73.4% 为 `zh`），美国占 13.3%；Top 着陆页为 `/zh/changes`（7.9%）、`/`（3.8%）、`/zh/universities`（2.4%）、`/changes`（1.6%）、`/zh/changes/manchester`（1.2%）等大量低价值变更页。
4. **逃逸原因定位**：`recent` 样本中大量单页无来源 `page_view` 携带 **`ua_chrome_major: 151–159`**（高版本 Chrome UA）、`webdriver: null`、且 IP 不在当前唯一登记的 `116.179.0.0/16`（`baidu-116.179`）网段，因此绕过了 `apps/web/lib/analytics-traffic.ts` 的 `old_chrome + profile` / `webdriver` / `ip_range` 过滤规则。

---

## 2. 薄 `changes` 页索引瘦身

### 2.1 判定规则（确定性、运行时内容驱动）
- **薄页 / 仅维护页（→ `noindex, follow` 且移出 `sitemaps/changes.xml`，页面保留 HTTP 200 正常访问）**：
  - 修订单校页 `/changes/<revision>/<slug>`：事件类别全部属于 `{page_update, record_maintenance, source_update}`（无任何条款新增/修正/文本变更/暂缓/历史条款 diff），或无实质事件的纯 V6 展示补充修订页，或已确认空 diff。
  - 单校历史页 `/changes/<slug>`：该校全部记录事件均为仅维护/页面更新（或旧版记录无实质变更）。
  - 版本总览页 `/changes/<releaseId>`：该版本既无实质条款变更事件、亦无含实质变更的旧版 diff 记录（含纯 V6 页面展示补充发布说明页）。
- **保留索引页（→ 维持可索引并保留在 `sitemaps/changes.xml`）**：包含任意 `tracker_addition`、`tracker_correction`、`tracker_text_change`、`held` 或 `historical_unclassified`（含条款 diff 文本）的页面。

### 2.2 逐 URL 清单与瘦身统计（基于线上全量 2,920 条 `sitemaps/changes.xml`）
- 完整逐 URL 清单：**`docs/audits/seo-p0-20270101/changes-url-manifest.csv`**（2,920 行，含 `url,route_type,decision,reason,categories`）。

| 页面类型 | 移出 sitemap + `noindex, follow` | 保留索引与 sitemap | 小计 |
|---|---:|---:|---:|
| 单校修订页 `/changes/<revision>/<slug>` | **945** | 1,074 | 2,019 |
| 单校历史页 `/changes/<slug>` | **240** | 501 | 741 |
| 版本总览/说明页 `/changes/<releaseId>` | **73** | 85 | 158 |
| 多语种实质事件页 `/zh/changes/...` | 0 | 2 | 2 |
| **合计** | **1,258（43.1%）** | **1,662（56.9%）** | **2,920** |

预计全站 sitemap 总 URL 数将由 **4,855** 缩减至 **~3,597**（总索引面净减 **25.9%**），同时不丢弃任何含真实政策/条款变更的页面。

### 2.3 代码改动位置
- `apps/web/lib/change-index-policy.ts`：新增 `MAINTENANCE_ONLY_CHANGE_CATEGORIES`、`isMaintenanceOnlyChangeCategories`、`isMaintenanceOnlyChangeItems`、`isMaintenanceOnlyChangeHistory`、`THIN_CHANGE_ROBOTS`。
- `apps/web/lib/change-history-view.ts`、`apps/web/app/(default)/changes/[releaseId]/page.tsx`、`apps/web/app/(default)/changes/[releaseId]/[slug]/page.tsx`：对薄/仅维护页注入 `robots: { index: false, follow: true }`，保留 HTTP 200 与 canonical/description。
- `apps/web/lib/sitemap-sections.ts`：`buildChangesSection()` 同步过滤仅维护页与无实质变更版本页。

---

## 3. 15 所高需求院校 Google 收录恢复试点（配 15 所对照组）

### 3.1 选校原则与队列对照（基于 2026 Q4 Bing 真实搜索曝光）
严格遵守 `docs/policy-v6-integration-guide.md:63` 标题合同（**未改动 `buildPolicyV6SeoTitle`**，不截断校名、不编造品牌、不改 H1/canonical/hreflang），基于各校已审核 V6 条款编写每校独有的中英文 `metaDescription`（EN ≤165 字符，ZH ≤105 字符并注明官方来源，同步写入 OG/Twitter/JSON-LD `WebPage` 与 `Dataset`）与页面顶部 SSR 可见首段结论（`.policy-v6-pilot-lead`）。

- **试点改造校（15 所，修改 `metaDescription` + SSR 首段结论）**：
  1. `dublin-city-university`（Bing 258 imp / 3 clk）
  2. `university-of-glasgow`（207 imp / 7 clk）
  3. `kcl`（103 imp / 3 clk）
  4. `university-of-exeter`（100 imp / 2 clk）
  5. `ucl`（71 imp / 1 clk）
  6. `the-hong-kong-polytechnic-university`（61 imp / 5 clk）
  7. `university-of-liverpool`（69 imp / 0 clk）
  8. `university-of-waterloo`（53 imp / 1 clk）
  9. `university-of-birmingham`（49 imp / 3 clk）
  10. `keele-university`（47 imp / 7 clk）
  11. `cardiff-university`（43 imp / 5 clk）
  12. `university-of-guelph`（38 imp / 2 clk）
  13. `university-of-leeds`（37 imp / 5 clk）
  14. `mcgill-university`（37 imp / 1 clk）
  15. `the-university-of-warwick`（36 imp / 2 clk）

- **留作对照的未改校（15 所，保持原模板逐字节不变）**：
  `imperial-college-london`（75）、`toronto-metropolitan-university-formerly-ryerson-university`（73）、`edinburgh`（69）、`university-of-oxford`（64）、`university-of-bristol`（58）、`university-of-sydney`（58）、`university-of-victoria-uvic`（47）、`manchester`（46）、`national-university-of-singapore`（37）、`university-of-nottingham`（36）、`de-la-salle-university`（35）、`university-of-johannesburg`（34）、`cuhk`（33）、`university-of-auckland`（33）、`the-university-of-sheffield`（32）。

### 3.2 修改前后对比示例

| 院校 | 修改前 Meta Description（618 校同模板，190+ 字符） | 修改后 Meta Description（独有已审核要点，≤160 字符） | 修改后新增 SSR 首段结论（摘录） |
|---|---|---|---|
| **DCU** | `Explore Dublin City University's AI policy record, reviewed claims and official sources. Course, assessment and unit conditions remain distinct; tool access does not grant assessment permission.` | `DCU AI policy: assessments may allow AI when authorised; taught assignments need an integrity declaration; no sensitive data in free AI. Official sources.` | 概括授权考核、授课型诚信声明、考场电子设备禁令、免费 AI 禁输敏感数据及 DCU 账号工具边界。 |
| **Glasgow** | 同模板仅换校名 | `University of Glasgow 2026–27 AI policy: unsupervised coursework allows GenAI with acknowledgement unless restricted; supervised exams need express permission.` | 概括 2026–27 非监考作业未限制时可配合披露使用、监考考试须明示许可、数据限制与 Microsoft Copilot Chat。 |
| **KCL** | 同模板仅换校名 | `King's College London AI policy: four assessment levels set per brief, mandatory coursework AI declaration, no personal data in AI, KCL Copilot access.` | 概括四级考核框架、作业强制 AI 声明、个人/敏感数据禁止输入及企业版 Copilot 边界。 |
| **UCL** | 同模板仅换校名 | `UCL AI policy: 3 assessment categories (excluded, limited assistance, integral), mandatory functional GenAI acknowledgement, Copilot and Studiosity access.` | 概括三类考核分级、功能性使用必填要素、Copilot/Studiosity 背书与 Academic Manual Section 9 口头核查。 |
| **PolyU** | 同模板仅换校名 | `HK PolyU AI policy: GenAI permitted for take-home continuous assessment if work remains your own; PolyU GenAI and Copilot Chat available; exam rules separate.` | 概括课后持续评估允许合规使用但须本人原创、现有条款不涵盖监考考试及 PolyU GenAI / Copilot Chat。 |

### 3.3 代码改动位置
- `apps/web/lib/v6-index-recovery-pilot.ts`：15 所试点校数据（含真实 Claim IDs 溯源）+ 15 所对照组清单 + fail-closed 辅助函数。
- `apps/web/lib/university-policy-seo.ts`：非 `generalRules` 且含已审核条款时接入试点独有 `metaDescription`（标题函数未动）。
- `apps/web/components/policy-v6.tsx` & `apps/web/components/policy-v6.css`：在共享组件 `PolicyV6Intro` 内渲染 `.policy-v6-pilot-lead`（无单校 JSX/CSS）。

---

## 4. Clarity 掉到 0 会话根因排查与本地修复

### 4.1 实证根因（三层叠加）
1. **内部面板 `/internal/analytics` 显示 Clarity 不可用 / 0**：生产主机未注入 `CLARITY_API_TOKEN`（实测 `GET /api/internal/analytics/dashboard` 返回 `clarity.available: false, error: "Clarity Data Export API token is not configured."`）。
2. **Clarity 官方 Export API 近 72h（2026-12-29～2027-01-01）返回 0 会话的主因（口径 + 有效基数极低，非 PR #80 破坏代码）**：
   - 实测真实无头浏览器打开 `https://eduaipolicy.org/universities/imperial-college-london`：Clarity 同意横幅正常弹出，点击 `I am 18+ · Allow Clarity` 后正常写入 `uapt.clarity.consent.v1`、推送 `clarity("consentv2", {ad_Storage:"denied", analytics_Storage:"granted"})`、并加载 `https://www.clarity.ms/tag/ye6c4h9822`（HTTP 200）。
   - **PR #80（2026-12-28，欧洲默认关闭站内分析）未破坏 Clarity 埋点**：`clarity-preference.ts` 仅检查 `analyticsOptedOut()`（即用户主动 opt-out），不受欧盟默认关闭影响。但 PR #80 令站内分析对 UK/IE/DE/FR/NL 的记录在 12-29～01-01 归零（12-15～12-21 为 31 PV → 12-29～01-01 为 0 PV）。
   - 同期（12-29～01-01）站内全站 Search + AI 总 PV 仅 **9 次**（圣诞前 12-15～12-21 为 94 次，叠加年底假期与 Bing 曝光下滑至 101），而 97.8% Direct 流量多为自动化或落入非合格页面（`/zh/changes`、`/` 等）。Clarity 仅在“已发布 V6 院校页 + 无 query/query-referrer + 非 DNT/GPC + 访客主动点击同意横幅”时才开始录制，在 72h 仅个位数人类访问 V6 院校页的基数下，0 同意会话属于统计口径/极低有效样本导致的自然归零。
3. **发现并修复 1 个真实前端代码覆盖缺陷**：
   - `apps/web/lib/clarity-client.ts:14` 此前硬编码仅剥离旧 7 语种前缀（`en|zh|fr|pl|es|nl|ms`），导致其余 26 个阅读语种的原生院校页（如 `/de/universities/...`、`/ja/universities/...`、`/ko/universities/...`、`/zh-Hant/universities/...`）**永远无法通过 `isClarityPageEligible` 检查**。
   - **本地已修复**：改为复用 `stripReadingLocalePrefix` 完整覆盖 33 个阅读语种（所有隐私红线——consent-gated、no query、no query-referrer、V6 cohort only——原样保留），并在 `tests/clarity-consent.test.ts` 增加回归测试。

*附注（别处发现、本次未动手）*：Playwright 实测线上 `https://eduaipolicy.org/universities/imperial-college-london` 时控制台出现 1 条 `Minified React error #418`（hydration text mismatch），不影响 Clarity 横幅与 SDK 注入，建议后续单列排查。

---

## 5. PR #71 核对结论（未关闭 PR）

- **代码修复部分（已完全被当前 `HEAD` 覆盖）**：
  - `codex/v6-repair-through-source08-20261211`（`bf218bba`）已在 `HEAD` 中。
  - 基础档侧栏 `#submission-checklist` 导航修复已在 `HEAD` 的 `apps/web/components/policy-reference-layout.tsx:40`（`sections?.checklist !== false`，PR #83 进一步完善）中生效。
- **27 条已复核标签部分（尚未在线上生效：0 / 27！）**：
  - 逐条比对 PR #71 `docs/audits/v6-label-repair-20261211/proposals.json` 与线上内容包 `c-20261231-v6-230-scope-fixes`（`v6-batch53-20261230`，与当前线上 `c-20261231-v6-10-new` 对这 6 校完全一致）：
    - `carnegie-mellon-university`：0/9 生效（线上仍为 `Conditions apply` / `Scope remains unclear` / `Requirements apply` 等旧泛化标签）
    - `university-of-amsterdam`：0/7 生效（线上仍为旧泛化标签；另 2 条 held）
    - `the-hong-kong-polytechnic-university`：0/3 生效（线上仍为旧泛化标签；另 6 条 held）
    - `university-of-bristol`：0/8 生效（线上仍为 `Subject to the stated conditions` / `Restrictions apply` / `Specific rule not established in this record`；另 1 条 held）
    - `new-york-university`（9 条 drafted/held）与 `universite-paris-saclay`（held）同样未变。
  - 此外，审计目录 `docs/audits/v6-label-repair-20261211/` 仅存在于 PR #71 分支上，`main` 中不存在。
- **核对结论**：**不能直接关闭 PR #71**（否则会丢失 27 条已独立复核的标签提案及取证档案）。建议先将 `docs/audits/v6-label-repair-20261211/` 迁入 `main` 或安排一次内容发布把这 27 条标签应用到当前内容树，完成后再安全关闭 PR #71。

---

## 6. 待主人批准的线上停点方案（只出方案，未执行）

### 停点 A：Cloudflare `http://` 与 `www.` → `https://eduaipolicy.org` 301 精确配置

**只读核查现状**：
- `GET /settings/always_use_https` 当前为 **`off`**（`http://eduaipolicy.org/` 与 `https://www.eduaipolicy.org/` 均直接返回 HTTP 200）。
- `CLOUDFLARE_EDGE_CONFIG_TOKEN` 查 `http_ratelimit` 与 `http_request_firewall_custom` 均 HTTP 200，但查 `http_request_dynamic_redirect` 返回 **HTTP 403**（该 Token 暂无 Single Redirect 权限）。
- 顺带核实：既有速率限制规则 `214fd55f976641bea0bd3a5acfe2d47c` 的表达式为 `(http.request.uri.path contains "/universities/" or http.request.uri.path contains "/changes/") and not cf.client.bot`（**已通过 `not cf.client.bot` 豁免 Googlebot/Bingbot 等已验证搜索引擎爬虫**）。

**推荐精确配置（Cloudflare Dashboard → `eduaipolicy.org` → Rules → Redirect Rules → Single Redirects；或给 Token 补 `Zone · Single Redirect · Edit` 后经 API 下发）**：
- **不要直接盲开全局 `Always Use HTTPS`**（全局开关会对 `http://` 的 API/MCP 非 GET 请求也做 301，可能导致客户端把 POST 降级为 GET）。改用一条精确 Single Redirect Rule：
  - **Rule name**: `UAPT: canonical https://eduaipolicy.org 301 (exclude non-GET API/MCP)`
  - **When incoming requests match (Custom filter expression)**:
    ```text
    (ssl eq false or http.host eq "www.eduaipolicy.org")
    and not (
      (starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/mcp"))
      and not (http.request.method in {"GET" "HEAD"})
    )
    ```
  - **Then → Type**: `Dynamic`
  - **Expression**:
    ```text
    concat("https://eduaipolicy.org", http.request.uri.path)
    ```
  - **Status code**: `301`
  - **Preserve query string**: **Enabled（勾选）**
- **回滚方式**：禁用或删除该单条 Redirect Rule，立即恢复现状。
- **上线后只读验收命令**：
  ```bash
  curl -sI "http://eduaipolicy.org/universities/ucl" | grep -iE "^(http/|location:)"
  curl -sI "https://www.eduaipolicy.org/zh/universities/the-hong-kong-polytechnic-university?foo=1" | grep -iE "^(http/|location:)"
  curl -sI -X OPTIONS "https://www.eduaipolicy.org/api/public/v1/universities/ucl.json" | head -n 5
  ```
  预期：前两条返回 `301` 且 `Location` 精确指向 `https://eduaipolicy.org/...`（保留 query）；第 3 条 API 非 GET 不触发 301。

### 停点 B：GSC 控制台人工补查 & `hermes-agent-prod` nginx 只读日志补证清单

1. **GSC 控制台人工核查（API 不暴露以下视图，需主人登录 `sc-domain:eduaipolicy.org` 查看）**：
   - `Security & Manual Actions → Manual actions`：确认 2026-08-16 断崖是否存在人工处置记录。
   - `Settings → Crawl stats`：查看近 90 天按状态码（200/301/404/429/5xx）与按目的（Refresh vs Discovery）分布，以及平均响应时间。
   - `Indexing → Pages`：查看“Crawled - currently not indexed（已抓取未收录）”与“Alternate page with proper canonical tag”趋势及最新样本。
2. **`hermes-agent-prod` nginx 只读日志核查（获准 SSH 只读后执行，绝不修改配置）**：
   ```bash
   # 近 7 天按状态码统计（重点看 429 / 504 / 5xx）
   awk '{print $9}' /var/log/nginx/uapt-access.log | sort | uniq -c | sort -rn | head -n 15

   # Googlebot / Bingbot / AI 爬虫（OAI-SearchBot / GPTBot / ChatGPT-User / ClaudeBot / PerplexityBot）命中与状态码
   grep -iE 'Googlebot|Bingbot|OAI-SearchBot|GPTBot|ChatGPT-User|ClaudeBot|PerplexityBot' /var/log/nginx/uapt-access.log \
     | awk '{match($0, /(Googlebot|Bingbot|OAI-SearchBot|GPTBot|ChatGPT-User|ClaudeBot|PerplexityBot)/, m); print m[1], $9}' \
     | sort | uniq -c | sort -rn

   # 429 命中路径与 UA 抽样
   awk '$9 == 429 {print $7, $12, $13, $14}' /var/log/nginx/uapt-access.log | head -n 30
   ```

### 停点 C：生产环境补配 `CLARITY_API_TOKEN`（修复内部面板显示）
- 在 `hermes-agent-prod` 的 web 服务环境文件中注入只读 `CLARITY_API_TOKEN`（与 `.env.agents.local` 同源）并在下一次程序切换/重启时生效，使 `/internal/analytics` 恢复 Clarity 72h 卡片读取（含 3h 磁盘缓存，遵守 10 次/天配额）。

### 停点 D（可选）：生产 Supabase 行级只读角色 `uapt_agent_ro`
- 若未来除 `scripts/analytics-query.mjs` 聚合接口外，还需对 `public.analytics_events` 做任意行级 SQL 聚类分析，按 `docs/local-agent-analytics-readonly.md` §3 新建 `uapt_agent_ro`（仅 `SELECT`、禁止 `private.*`、强制 `default_transaction_read_only = on` 与 `statement_timeout = '10s'`），连接串仅存主检出 `.local/secrets/`。

### 停点 E：本次 P0 代码改动合入与程序发布
- 经独立复核并获主人批准后：推送分支 `SciWhite/p0-eduaipolicy` → 合入 `main` → 走 `docs/program-release.md` 标准程序发布与整区 Cloudflare 缓存清理 → 在 GSC 对 15 所试点校逐一发起 `URL Inspection → Request Indexing`，并与 15 所对照组同步追踪（最后抓取日期越过发布日 → 收录状态 → 非品牌曝光，同时守住 Bing 与 AI 引用）。

---

## 7. 本地校验与构建证据

| 检查项 | 结果 | 备注 |
|---|---|---|
| `pnpm db:generate && pnpm -r typecheck` | **通过（7/7 子包）** | 0 错误 |
| `pnpm -r lint` | **通过（7/7 子包）** | 0 错误 |
| `UAPT_PROGRAM_BUILD=1 pnpm --filter @uapt/web build` | **通过（`status: "BUILT"`）** | Next.js 16.4.5 Turbopack 编译 13.5s，67/67 静态页 |
| `pnpm validate:v6-release` | **通过** | 132 校 × 7 语种、2,128 条款、505 工具、34 held |
| `pnpm validate:public-contract` / `validate:i18n` / `validate:v6-source-metadata` / `validate:entity-aliases` / `audit:public-data` | **全部通过** | 0 问题 |
| `tests/analytics-query.test.ts` | **4/4 通过** | 覆盖参数解析、URL 构建、主检出/worktree 凭据解析、无密钥泄漏 |
| `tests/clarity-consent.test.ts` | **3/3 通过** | 含新增 33 语种原生路径回归测试 |
| `tests/v6-index-recovery-pilot.test.tsx` | **3/3 通过** | 15 试点 + 15 对照互斥、字数/官方来源/唯一性预算、标题合同未改、SSR 首段结论 |
| `tests/changes-thin-index-slimming.test.ts` | **4/4 通过** | 仅维护页 `noindex, follow` 且移出 `changes` sitemap，实质变更页保持可索引 |
| `tests/v6-contract-seo.test.ts`（10/10）、`tests/policy-v6-seo-title.test.ts`（4/4）、`tests/seo-changes-pages-metadata.test.ts`（4/4）、`tests/changes-v6-revision-route.test.tsx`（5/5）、`tests/seo-self-canonical-sections.test.ts`（2/2）、`tests/seo-university-hreflang-indexable.test.ts`（2/2）、`tests/v6-changes-module.test.tsx`（7/7） | **全部通过** | 无回归 |
| `node scripts/analytics-query.mjs --days 7 --no-compare --section summary/direct` | **通过（HTTP 200）** | 经主检出 `.local/secrets` 只读拉取，无密钥打印 |
| `git diff --check` | **通过** | 无空白/冲突标记错误 |
| 既有基线说明（未改动代码） | `tests/index-measurement-repair.test.ts` 6/7 通过（第 1 条 `localizeSurfaceMetadata` 断言为基线既有失败，本次 `isConfirmedEmptyDiff` 全部通过） | 未越界改动 `localizeSurfaceMetadata` |

