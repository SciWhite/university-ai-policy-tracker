# 发布与磁盘保留规范

配合[生命周期门禁](release-lifecycle.md)和同步合同 2.1.0 执行。暂留期限按下文 2026-11-21 分界，首次时钟不变。新开发统一 V6；尚未迁移的 V4/V5 功能、政策历史、证据和 held 决策继续保留。

## 版本与发布范围

- 程序版本、学校政策修订、页面布局版本分别记录。换成 V6 不制造大学新政策，也不复制全部历史。复用共享组件与页面服务，不按学校另建常驻服务。
- 纯数据走[内容发布](content-release.md)。界面、代码、依赖或契约变化走[程序发布](program-release.md)，冻结 SHA 后由 GitHub Actions 构建一次。不能为了把分支合入 main 再构建一次已验收的应用。
- main 保存已整合源码。生产台账分别记录各实际服务的 SHA、BUILD_ID、内容与数据指针；不能因为 main 前进就宣称所有服务已更新。禁止覆盖有未提交改动的旧工作区。

## 生产文件分层

| 内容 | 保存规则 |
| --- | --- |
| 程序运行包 | 各角色当前产物、明确的上一份已验收回滚产物、最多一组临时候选。其他完整程序版本须有具体引用或进入冷归档 |
| 公开政策与历史 | 按学校/修订、manifest 和哈希管理，保留访问能力；不随每次程序发布重复复制完整历史 |
| JS/CSS 与公开图片 | 独立版本路径；保留旧 URL，核对哈希、类型、缓存头与公网。静态目录不得承载整个 .next、动态请求或私有原件 |
| 原始证据、审核包 | 私有独立证据库。保留原件、来源身份、时间、历史批准与未决项；只导出公开白名单字段 |
| operations | 运行 catalog、有效台账、事务与恢复记录需登记保护。不能按目录时间整体清理 |
| 缓存与中间材料 | 发布清单列出用途、上限、失效与清理条件。唯一源码/补丁、证据、失败记录与恢复材料不作为普通缓存 |

生产源码/构建包使用明确文件清单，仅带运行和该次构建必需的应用、依赖、公开数据及资源。完整 Git 历史、其他聊天工作区、截图、私有库存、审核草稿、旧压缩包和 unrelated 项目不得随包上传。历史数据加载依赖尚未分离的地方保留明确缺口，不能先删后补。

## 每次发布的容量门禁

服务器权威配置为 `/srv/uapt/operations/release-lifecycle/policy.json` 中的 `diskCapacity`。根分区由其他项目共享，可用空间与 UAPT 自身占用必须同时检查。项目总预算不会随每次发布自动上调。

统一入口使用服务器 root 拥有的 `/usr/local/libexec/uapt-release-lifecycle.py`。最新版 Node helper 在服务器优先调用此副本；历史 checkout 的旧控制器、一次性 cutover 或 publisher 不得替代它。

新计划提供：

- `diskBudget`：schema `uapt-release-disk-budget-v1`、精确 basisSha256、role、artifactMaxBytes 和 peakAdditionalBytesByStage。
- 七个阶段全部列出：download、unpack、dependencies、build、candidate、archive、finalization。每项表示**相对本次检查时已占空间，该阶段仍可能增加的累计峰值**；用最大项做准入。已完成部分可填 0，但不能把解压后的大小当压缩包大小，不能遗漏回滚/候选并存及同盘归档临时空间。
- `retentionReceipt`：路径与哈希，绑定同一 basis，schema `uapt-release-retention-v1`。24 小时内复查全部实际 release 根目录，每个分类为 active/candidate/rollback/held 并写具体理由；未分类、陈旧清单或 archive_pending 不能通过。

构建前及切换前读取实时可用字节、inode、UAPT 单次 du 总占用；检查主机保留量、项目总预算和每角色包体上限。构建完成后核对实际包体，不只相信估计。内存原门禁同时生效。下载和解压前先按同一预算核对主机余量；不得先占满磁盘再准备计划。异常包体增长须查明原因，不临时抬高上限。

生产 diskCapacity 是本轮安装后才生效的行为；历史无此字段的 policy 仅供恢复/合成测试兼容，不得用于新发布。更新服务器 policy、控制器或预算不是普通内容发布的隐含权限。

## 归档与删除

1. 建逐版本引用表：有效服务配置及环境、进程 cwd/fd/maps、完整 Nginx include、内容/MCP/历史指针、符号链接、定时任务、未完成事务及明确回滚依据。历史文档提到路径与运行依赖分开记录。审计不自动授权删除其他聊天或项目。
2. 冻结精确白名单与依赖。按 inode 计算净释放量；多目录硬链接不能逐目录 du 后相加。包外链接要解决或明确保留其恢复依赖，不默默跟随并打包秘密。
3. 完整可恢复归档放服务器之外；保留文件、链接、模式、必要配置及恢复依据。记录 SHA256，核对归档字节并进行隔离恢复检查。单个恢复样本不能声称所有历史版本已重新运行验收。
4. 删除前重新检查引用、白名单与源内容。任何新增引用、漂移、未完成发布事务、归档/恢复失败都保持原目录。只删除已验收白名单，保存逐目录结果及释放前后容量；随后检查页面/API/MCP和服务。
5. 每次 complete 后更新保留台账：新 active、前一回滚、候选清空、其他依赖理由、需归档项和到期复查时间。下一次发布不接受未解释的旧目录积累。禁止按名称、日期、学校或 V4/V5/V6 标签直接删除。

永久冷归档应在独立磁盘或既有对象存储。当前电脑上的保留包是临时恢复材料，必须记录大小和剩余空间；未选长期去处前不能无限转移服务器占用，也不能删除唯一已验收归档。这里不授权新开付费存储或设置按年龄自动删除证据。

## V4/V5 退出

按学校核对默认/别名/语言路由、证据、旧 Claim 深链、历史 diff 和有价值的 V5 程序内容。V6 公开验收和回滚窗口结束后，才移除无人调用的旧展示代码。旧程序目录的退出依据是实际引用与恢复验收，不需要等所有学校完成 V6。

## 2026-10-25 暂留期限与临时材料检查

服务器开启 `retentionEnforcement` 后，每个 `held` release 和发现的临时材料必须有 `heldSince`、带时区的 `reviewBefore`、具体 `nextAction` 和保留理由。当前明确授权的规则是 **24 小时提醒复查，首次暂留满 7 天才因超期阻止新发布**；不会自动删除运行文件或证据。复查提醒与处理窗口分别记录，普通发布不能重新计时。

权威 `current-retention.json` 保存首次暂留时钟。新发布收据必须沿用同一材料的首次时间和不晚于原定的期限；修改 checkedAt、重新计算文件哈希或把失败版本改叫 rollback 不能消除欠账。held 改为 active 必须有实际运行目录匹配；原暂留已经超过实际阻断期限时仍拒绝。归档并经最新引用复查删除后，该原件才从实际集合和台账退出，归档与恢复凭据继续保留。

磁盘检查同时发现 policy 明确列出的 `builds/*`、`candidates/*`、operations 源码压缩包及暂存公开内容路径。它们须逐项列在收据 `temporaryArtifacts` 中，以绝对 `path` 为键，使用同样有界的 held 字段；遗漏、新增或软链接冒充普通材料均不能绕过检查。发现规则跳过符号链接，不把运行 catalog、证据或 operations 整目录归入垃圾。旧临时目录先登记现有用途和具体处理动作，按白名单另行归档。

执行 `sudo /usr/local/libexec/uapt-release-lifecycle.py retention` 可只读核对当前台账、真实目录和暂留期限。prebuild、gate 及切流前也执行同样检查。新失败候选必须立即登记材料和期限；complete 后的台账更新必须保留全部现存 held 的原始时间，旧脚本若丢失字段会被拒绝。禁止为通过门禁清空权威台账、忽略临时材料或调高容量预算。

首次暂留时钟另存 root 拥有的 `hold-clocks.json`，由 `retentionEnforcement.clockRegister` 指定。即使普通 current-retention 清单被整份重写，也不能延长已记录的期限。prebuild/gate 在同一发布锁中登记首次见到且已验证的 hold；失败/完成后的台账补写须执行 `record-retention` 校验并登记新增 hold，再只读执行 `retention`。归档移除后的旧时钟继续保留作追溯，禁止复用旧 release 路径或重置时钟文件。

## 明确授权的单次发布豁免

用户明确授权放宽发布限制时，运维可在 `retentionEnforcement.releaseDeferral` 记录精确依据的限时豁免：schema `uapt-retention-release-deferral-v1`、basisSha256、authorization、approvedAt、expiresAt、nextAction 和逐项原始 name/path、heldSince、reviewBefore。最长24小时，只跳过列明材料的到期阻断；不延长原始时钟、不删除材料、不豁免容量、未分类材料、证据或回滚检查，也不自动适用于下一版本。到期仍需处理依赖或归档，不能自动续期。豁免及控制器变更单独备份审计；不重建已经验收的页面产物。

## 复查提醒与七天处理窗口（2026-11-21 起由十四天窗口取代，见下节）

用户本次明确授权放宽暂留使用期限。生产 `retentionEnforcement.maxHoldHours=168`、`blockAfterHours=168`：实际阻断时间为原 `reviewBefore` 与首次 `heldSince + 168 小时` 中较晚者；新登记的 reviewBefore 也不得超过首次暂留后 168 小时。已有首次时钟和复查期限原样保存，不迁移、不覆盖、不从本次调整重新计算七天。旧 24 小时复查到期保留提醒；`retention` 会列出过期提醒和实际阻断时间，提醒本身不拒绝新发布。七天后仍阻止发布，防止无限积累；需要长期依赖的材料须单独审查并迁移或归档。

本条取代本项目此前所有“暂留 24 小时一到即阻断”的常规规则，保留旧文档和收据作为历史记录。逐版本引用清单的 **24 小时新鲜度**仍需满足；每次发布重查引用和实时磁盘，不能因为七天窗口而复用过时清单。运行候选仍最长四小时；空间/inode、项目预算、未分类材料、同步合同、完整路由和 MCP 验收不放宽。本调整只安装发布检查规则，不发布待验收的网站内容或 MCP 对象。

## 2026-11-03 固定发布磁盘profile

本轮用户已授权常规资源配置调整：根文件系统保留12GiB，main角色包体上限12GiB，UAPT项目上限仍为72GiB，free inode要求保持当前policy值。生产policy调整及原配置的恢复依据由独立核验收据记录，不通过续期旧临时容量租约实现。其他角色上限、原件和held时钟不因本次调整自动改变。

包体上限与七阶段累计额外峰值分别核对。main上限12GiB不是已经占用或必将新增12GiB，也不能替代源码、依赖、构建输出、候选运行缓存、静态复制和归档暂存的真实估算。下载、依赖和构建开始前仍按同一冻结预算检查实时可用字节、inode及项目总量；候选运行期间保留实际采样，不删除运行缓存来掩盖峰值。失败构建、日志和恢复材料须准确登记，不能按新上限自动清理。构建和候选内存预算的分离规则见`docs/release-lifecycle.md`本轮固定profile。

## 2026-11-21 受控重新扫描（rescan）

内容发布不写保留收据，`record-retention` 又拒绝陈旧收据；因此新增控制器动作 `uapt-release-lifecycle.py rescan --reason "<原因>"`（可先 `--dry-run`），细节见 [release-lifecycle.md](release-lifecycle.md) 的“2026-11-21 retention rescan”。它是刷新 24 小时引用清单的唯一受控方式，取代手工改写 `checkedAt`：

- 重新读取实际 release 根目录、临时材料、实时磁盘/inode/项目总量，并只读复查 unit 文件、运行进程、完整 Nginx 与符号链接引用，结果写入收据 `lastRescan`。
- 不分类、不改期：现有 entry、临时材料和 `contentReleaseHolds` 原样保留，`heldSince`、`reviewBefore`、`nextAction` 逐字节不变；新收据先对照现有登记与 `hold-clocks.json` 校验，再备份并原子替换。
- 拒绝条件与发布门禁一致：未分类材料、无归档凭据的消失项、超过阻断期限的 hold（含内容 release hold）、缺首次时钟的 held、残留 candidate、容量不足、active 无运行进程、rollback 仍在运行、未完成事务。拒绝时不写任何文件。
- 内容 release hold 的首次时钟同样记入 `hold-clocks.json`（按 path），之后不能被重置、延期或在目录仍在时从台账删除。

上文“修改 checkedAt … 不能消除欠账”继续有效：rescan 只证明清单在 24 小时内重新核对过，过期 hold 仍阻止发布，须归档或解决依赖后才能退出台账。

## 2026-11-21 十四天处理窗口、内容 hold 强制检查与提前预警

起因：内容 hold `c-20261106-9schools-r1`（heldSince 2026-11-06）超过 168 小时阻断期限 8 天才被发现。控制器的 `retention` 和发布门禁只检查程序 release 根目录和 `hold-clocks.json`，内容 hold 只有 rescan 检查，也没有到期前的提醒；另外内容 release 目录除 active/rollback 外都没有登记。

- **期限按 hold 开始时间计算。** 生产 policy 改为 `maxHoldHours=336`、`blockAfterHours=336`（14 天），并写入 `holdLimitHistory: [{"until": <生效时间>, "maxHoldHours": 168, "blockAfterHours": 168}]`。`heldSince` 早于生效时间的 hold 继续按 7 天计算（例如 `uapt-program-987cbda4201d…` 仍在 2026-11-26 阻断）；之后开始的 hold 按 14 天。已有 `heldSince`、`reviewBefore`、`nextAction` 原样保留，不迁移、不重算。`reviewBefore` 仍为开始后约 7 天（167 小时）的复查提醒。
- **内容 hold 与程序 hold 同等检查。** `retention`、gate、以及调用 `validate_retention_receipt` 的内容发布激活都检查 `contentReleaseHolds`：超过阻断期限、缺行动或期限超界、相对首次时钟被重置或延期、目录仍在却从台账删除，均拒绝。
- **内容 release 目录全部登记。** `classify-content-releases --reason` 把既不是 active/rollback、也没有 hold 的已安装内容 release 登记为有界 hold：首次时钟取离开选择的时间（`pointer-history.jsonl`），没有记录时取目录 mtime，不早于规则生效时间 `contentHoldsSince`，不晚于当前时间；已有首次时钟原样沿用。policy 设置 `retentionEnforcement.contentReleaseRoot` 后，未登记目录阻止发布。内容 `complete` 后应立即执行一次。
- **重新被选中的 release 重新计时。** 内容 release 在 hold 开始之后又被选为 active（pointer history 可查）时，旧 hold 已经结束；它再离开选择时从离开时间开始新 hold，旧时钟作为 `previousClock` 保留追溯。新 hold 不得早于那次选中。
- **补录不能重新计时。** `record-retention` 只在 `heldSince` 不晚于磁盘证据（release/临时材料的 mtime，内容 release 的离开选择时间或 mtime）加 24 小时时，才为没有首次时钟的 hold 建立时钟；手写的“刚开始”hold 不能给旧材料重新计时。rescan 对首次见到的内容 hold 使用同一规则。
- **提前预警（只读）。** `uapt-release-lifecycle.py hold-status --write` 由 `uapt-hold-status.timer` 每天 06:00 UTC 运行，写 `/srv/uapt/operations/release-lifecycle/hold-status.json`：每个 hold 的阻断时间与剩余小时，`overdue`、`warning`（48 小时内阻断）、`reviewDue`，收据是否已超过 24 小时需要 rescan，以及未登记的内容 release。`retention` 也打印 48 小时内的预警。只报告：不改台账、不改时钟、不发送任何外部通知。代理发布前先读该文件；`warning` 项先归档或解决依赖。

本节放宽的只是新 hold 的处理时间；空间/inode、项目预算、未分类材料、24 小时引用清单新鲜度、同步合同和验收检查不变。归档与删除仍按上文白名单流程，不按年龄自动删除。修改服务器 policy 与安装控制器需要所有者对具体计划的明确同意。

## 2026-12-11 本地工作区批次产物与 Worktree 防膨胀规范

起因：2026-12-11 操作机 1 TB SSD 剩余空间降至 10 GiB（98.9%）。排查确认占用并非来自网页/PDF 抓包（单个 17 GB 批次中 `captures/` 仅约 385 MB），而是本地每次预检、构建、本地验证与重试都会展开复制全站数据且上线后未收尾，叠加长期未拆除的 `git worktree`：

- `.local/policy-v6/`（含旧 worktree `uapt-v6-source-metadata` 下 21 个 11 月批次，168 GB）与 `.local/policy-sync-events/`（110 GB）内，单次批次即占 10~17 GB：每次 `prepared-*` 预检副本约 490 MB，`finalized-local/overlay` 约 3.5~4.3 GB，`runtime/releases` 约 4.5~5.6 GB，被打回的 `rejected-*` 整套保留约 5+ GB。
- 14 个长期未拆除的 `git worktree` 各自携带 `data/`（1.3 GB）、`node_modules/` 与构建产物（单个 2.4~4.0 GB）。

自 2026-12-11 起，本地操作机执行以下常态化清理与防复发规则：

`content:correct finalize` 复用固定父版历史和分片，只写本批新对象及清单，并在父版与变更合成的树上运行校验。用同一个本地对象库构建父版与候选，按 `content:build` 的 `newBytes` 和实际可用空间变化核对新增字节与峰值。

1. **重试轮次及时清理**：进入新一轮重试（如 `r2` → `r3`）并保存好失败日志/收据后，立即清理上一轮已被取代的全站中间副本（`prepared-*`、`rejected-*`、旧 `release-candidate*`），避免单批次堆积十余份全站拷贝。
2. **发布完结即清理本地可重建产物。** 完成线上 `complete`、公网 readback 及适用的 S8b 后，保留收据、日志、manifest、结论和必要的 `captures/`。核对活跃进程及保留 manifest 的引用，按精确清单移除可重建的预览、覆盖层和重试目录。删除目录项需要写权限时，仅对清单内实际需要的目录执行 `chmod u+w <目录>`，保持共享硬链接文件的只读权限。
3. **任务合并后拆除 Worktree**：分支合并或放弃后立即执行 `git worktree remove`（确认无未提交改动），并定期运行 `pnpm store prune` 回收失去硬链接引用的存储包。
4. **冷归档去向**：离机归档包（如 `uapt-offhost-archive`）与历史全量快照在完成 SHA256 校验后迁至独立冷存储/NAS，不长期堆在本地系统盘。
5. **严格保护列表（禁止误删）**：任何本地清理都不得删除 `.local/policy-inventory/`、`.local/secrets/`、`.local/university-marks/current.json` 及其 53 个溯源目录（`university-marks-*` / `openclaw-marks-*` / `antigravity-marks-*`）、`.local/georgia-tech-v6-en-20261115/workspace/.local/policy-v6/bundles-current.json`，以及含 `RESTORE.command` 的恢复目录；正在写入或有活跃进程占用的批次目录（通过 `lsof` / mtime 核查）不得清理。
