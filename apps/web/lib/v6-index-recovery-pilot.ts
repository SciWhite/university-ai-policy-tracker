import type { SupportedLocale } from "./i18n";

/**
 * P0 V6 Google Index Recovery Pilot (2027-01-01).
 *
 * Scope: 15 published V6 universities with verified Bing search demand receive
 * school-specific, evidence-grounded meta descriptions and concise SSR lead
 * summaries, while 15 comparable high-demand V6 universities remain untouched
 * as a matched control cohort.
 *
 * Guardrails:
 * - V6 SEO title contract (`lib/policy-v6-seo-title.ts`, `docs/policy-v6-integration-guide.md`)
 *   is never modified here.
 * - Every statement below is grounded strictly in the university's existing
 *   agent-reviewed V6 claims/topics; no rules are invented and tool access is
 *   never framed as assessment permission.
 * - Fail-closed: never activates on general-rules notice pages or records
 *   without reviewed claims.
 * - Client-safe: zero Node built-ins so both server SEO helpers and shared V6
 *   components can import it directly.
 */

export const V6_INDEX_RECOVERY_PILOT_VERSION = "2027-01-01-v6-p0";

export const V6_INDEX_RECOVERY_PILOT_SLUGS = [
  "dublin-city-university",
  "university-of-glasgow",
  "kcl",
  "university-of-exeter",
  "ucl",
  "the-hong-kong-polytechnic-university",
  "university-of-liverpool",
  "university-of-waterloo",
  "university-of-birmingham",
  "keele-university",
  "cardiff-university",
  "university-of-guelph",
  "university-of-leeds",
  "mcgill-university",
  "the-university-of-warwick",
] as const;

export type V6IndexRecoveryPilotSlug = (typeof V6_INDEX_RECOVERY_PILOT_SLUGS)[number];

/** Matched unedited V6 control schools with comparable Bing demand (Q4 2026). */
export const V6_INDEX_RECOVERY_CONTROL_SLUGS = [
  "imperial-college-london",
  "toronto-metropolitan-university-formerly-ryerson-university",
  "edinburgh",
  "university-of-oxford",
  "university-of-bristol",
  "university-of-sydney",
  "university-of-victoria-uvic",
  "manchester",
  "national-university-of-singapore",
  "university-of-nottingham",
  "de-la-salle-university",
  "university-of-johannesburg",
  "cuhk",
  "university-of-auckland",
  "the-university-of-sheffield",
] as const;

export interface V6IndexRecoveryPilotEntry {
  /** Concise meta & JSON-LD description (EN <= 165 chars; ZH <= 105 chars, cites 官方来源). */
  metaDescription: { en: string; zh: string };
  /** Visible SSR lead paragraph rendered above the four quick-question cards. */
  leadSummary: { en: string; zh: string };
  /** Representative reviewed claim IDs from the school's published V6 record. */
  evidenceClaimIds: readonly string[];
}

export const V6_INDEX_RECOVERY_PILOT_ENTRIES: Record<
  V6IndexRecoveryPilotSlug,
  V6IndexRecoveryPilotEntry
> = {
  "dublin-city-university": {
    metaDescription: {
      en: "DCU AI policy: assessments may allow AI when authorised; taught assignments need an integrity declaration; no sensitive data in free AI. Official sources.",
      zh: "都柏林城市大学（DCU）AI 政策：课程作业须经授权，授课型作业须附学术诚信声明，禁止向免费 AI 输入敏感或个人数据（附官方来源）。",
    },
    leadSummary: {
      en: "Dublin City University lets staff design assessments that allow AI, while unauthorised AI submissions are academic misconduct. Taught assignments require an academic integrity declaration, electronic devices are barred in exam halls (phones off under the desk), and sensitive or personal data must not enter free AI tools; DCU-account access includes Gemini, NotebookLM, Copilot and Zoom AI Companion.",
      zh: "都柏林城市大学（DCU）允许教师在考核中设计可合规使用 AI 的任务，未经授权提交 AI 生成内容构成学术不端。授课型课程作业须附学术诚信声明，考场禁止使用电子设备，个人、研究或敏感数据不得输入免费 AI；校方账号提供 Gemini、NotebookLM、Copilot 与 Zoom AI Companion，但工具权限不等于考核许可。",
    },
    evidenceClaimIds: [
      "cl-dublin-city-university-google-gemini-841",
      "cl-dublin-city-university-google-notebooklm-842",
      "cl-dublin-city-university-microsoft-copilot-843",
      "cl-dublin-city-university-zoom-ai-companion-844",
    ],
  },
  "university-of-glasgow": {
    metaDescription: {
      en: "University of Glasgow 2026–27 AI policy: unsupervised coursework allows GenAI with acknowledgement unless restricted; supervised exams need express permission.",
      zh: "格拉斯哥大学 2026–27 学年 AI 政策：非监考作业未禁止时可配合披露使用，监考考试须明示许可，校方批准工具为 Microsoft Copilot Chat（附官方来源）。",
    },
    leadSummary: {
      en: "Under University of Glasgow 2026–27 guidance, GenAI is permitted in unsupervised coursework when the brief is silent, provided students acknowledge its use, keep the work substantially their own and verify accuracy. Supervised exams allow GenAI only when expressly permitted; confidential or sensitive data should not enter AI tools, and Microsoft Copilot Chat is approved via the University Microsoft 365 account.",
      zh: "格拉斯哥大学 2026–27 学年指引允许在考核说明未限制的非监考作业中使用生成式 AI，但须如实披露、确保作品主体由本人完成并核实准确性；监考考试仅在明示允许时可用。机密或敏感信息不得输入 AI 工具，校方通过 Microsoft 365 账号提供获批的 Copilot Chat。",
    },
    evidenceClaimIds: [
      "cl-university-of-glasgow-microsoft-copilot-339",
      "claim-uog-reg32-ai-produced-content",
      "claim-uog-copilot-approved-university-data",
      "claim-uog-reg32-ai-generated-answers",
    ],
  },
  kcl: {
    metaDescription: {
      en: "King's College London AI policy: four assessment levels set per brief, mandatory coursework AI declaration, no personal data in AI, KCL Copilot access.",
      zh: "伦敦国王学院（KCL）AI 政策：按四级考核框架由作业说明定界，作业须附 AI 使用声明，禁止输入个人或敏感数据，提供企业版 Copilot（附官方来源）。",
    },
    leadSummary: {
      en: "King's College London does not ban AI; each assessment brief sets the permitted level across four suggested levels (Minimal, Limited/selective, Open, or prohibited/bespoke) and coursework requires an AI acknowledgement statement alongside references. Personal or sensitive data should not enter any AI platform; KCL provides Microsoft Copilot with commercial data protection, which does not authorise exam use.",
      zh: "伦敦国王学院（KCL）未全面禁止 AI，而是由各项考核说明按四级建议框架界定可用范围，课程作业须在参考文献旁附 AI 使用声明。即使校方提供带商业数据保护的企业版 Microsoft Copilot，也不得输入个人或敏感数据，且工具开放不构成考试使用许可。",
    },
    evidenceClaimIds: [
      "cl-kings-college-london-microsoft-copilot-198",
      "CL-001",
      "CL-002",
      "CL-003",
    ],
  },
  "university-of-exeter": {
    metaDescription: {
      en: "University of Exeter AI policy: four-tier assessment framework; AI-minimal bars AI translation beyond short phrases; prompts required in assisted tasks.",
      zh: "埃克塞特大学 AI 政策：实行四级考核分类，AI-minimal 仅限拼写语法检查且禁长段机翻，AI 辅助/融合任务须附提示词与记录（附官方来源）。",
    },
    leadSummary: {
      en: "University of Exeter sets AI permissions per task through a four-tier assessment classification: AI-minimal permits ordinary spelling and grammar checks only and bars AI translation beyond a word or short phrase into English. AI-assisted and AI-integrated submissions must record direct and indirect use and include GenAI prompts (and output links where possible), and data must match the approved classification of the university-account tool.",
      zh: "埃克塞特大学通过四级考核分类在作业说明中逐项限定 AI 使用：AI-minimal 仅允许常规拼写与语法检查，明确禁止超短语范围的英文 AI 翻译；AI 辅助及融合类作业须记录直接与间接使用并附上提示词。使用校方账号工具时须确保输入数据符合相应信息分级。",
    },
    evidenceClaimIds: [
      "claim-exeter-001",
      "cl-university-of-exeter-microsoft-copilot-522",
      "claim-exeter-002",
      "claim-exeter-006",
    ],
  },
  ucl: {
    metaDescription: {
      en: "UCL AI policy: 3 assessment categories (excluded, limited assistance, integral), mandatory functional GenAI acknowledgement, Copilot and Studiosity access.",
      zh: "伦敦大学学院（UCL）AI 政策：按三类考核分级，功能性使用须注明工具、版本与贡献，背书 Copilot 与 Studiosity，涉嫌不端可启动口头核查（附官方来源）。",
    },
    leadSummary: {
      en: "UCL structures assessment guidance around three categories: Category 1 excludes GenAI (typical of in-person exams and vivas), Category 2 allows limited critical assistance while the student remains the author, and Category 3 makes GenAI integral. Functional GenAI use requires acknowledgement naming tool/version, publisher, URL and contribution; UCL endorses Copilot and Studiosity, while suspected authorship breaches face an Investigatory Viva under Academic Manual Section 9.",
      zh: "伦敦大学学院（UCL）以三类指引界定考核中的生成式 AI：类别 1 禁用（常见于线下考试与口试），类别 2 允许有限批判性辅助且学生仍为作者，类别 3 将 AI 纳入考核核心。功能性使用须注明工具名称与版本、发布方、链接及贡献；校方背书 Copilot 与 Studiosity，但工具权限不替代考核规定，涉嫌代写可依学术手册第 9 节启动口头调查。",
    },
    evidenceClaimIds: ["cl-ucl-microsoft-copilot-54", "cc-ucl-25889d0c0278f271"],
  },
  "the-hong-kong-polytechnic-university": {
    metaDescription: {
      en: "HK PolyU AI policy: GenAI permitted for take-home continuous assessment if work remains your own; PolyU GenAI and Copilot Chat available; exam rules separate.",
      zh: "香港理工大学（PolyU）AI 政策：课后持续评估允许合规使用生成式 AI 但须提交本人原创作业，提供 PolyU GenAI 与 Copilot Chat（附官方来源）。",
    },
    leadSummary: {
      en: "The Hong Kong Polytechnic University permits GenAI use in take-home continuous assessment while holding students accountable for submitting their own work rather than copies of AI-generated material. Recorded guidance does not establish AI permission for invigilated exams; PolyU provides its GenAI service and M365 Copilot Chat for staff and students, with assessment conditions remaining separate.",
      zh: "香港理工大学（PolyU）允许在课后持续评估中使用生成式 AI，但学生须自行负责并确保提交内容并非复制或改写自他人或 AI 生成材料。现有已审核条款不构成监考考试许可；校方提供 PolyU GenAI 与 M365 Copilot Chat，具体披露与数据细则请核对课程及工具条款。",
    },
    evidenceClaimIds: ["cl-the-hong-kong-polytechnic-university-institutional-ai-service-273", "polyu-claim-1"],
  },
  "university-of-liverpool": {
    metaDescription: {
      en: "University of Liverpool AI policy: 4 Canvas assessment tiers (Tier 2 default; Tier 1 for invigilated exams), UK GDPR limits, nebulaONE and Copilot endorsed.",
      zh: "利物浦大学 AI 政策：Canvas 实行四级考核（未标注默认二级、监考默认一级禁用），须遵守 UK GDPR，校方背书 nebulaONE 与 Copilot（附官方来源）。",
    },
    leadSummary: {
      en: "University of Liverpool assigns every assessment one of four Canvas AI tiers (Tier 1 no AI through Tier 4 AI integral); where unstated, coursework defaults to Tier 2 and invigilated exams default to Tier 1 (no GenAI, including grammar checkers, outside an approved support plan). AI use must be declared per tier and comply with UK GDPR without entering restricted data into consumer tools; nebulaONE and Copilot are endorsed, but access does not permit assessment use.",
      zh: "利物浦大学在 Canvas 中为每项考核标明四级 AI 规则（一级禁用至四级融合）；未标注时课程作业默认二级，监考考试默认一级禁用（含语法检查器，获批支持计划除外）。使用须按级声明并符合 UK GDPR，不得将受限数据输入消费级工具；校方背书 nebulaONE 与 Copilot，但开放访问不等于考核许可。",
    },
    evidenceClaimIds: [
      "cl-university-of-liverpool-microsoft-copilot-518",
      "cl-university-of-liverpool-microsoft-copilot-for-m365-519",
      "claim-liverpool-education-unacceptable-uses",
      "claim-liverpool-data-protection-genai",
    ],
  },
  "university-of-waterloo": {
    metaDescription: {
      en: "University of Waterloo AI policy: instructors set assignment and exam permissions; Policy 71 governs unauthorised aids; UW Copilot approved to Restricted data.",
      zh: "滑铁卢大学 AI 政策：由任课教师规定作业与考试许可及引用要求，违规依 Policy 71 查处，UW 账号 Copilot 获批用于受限级及以下数据（附官方来源）。",
    },
    leadSummary: {
      en: "At the University of Waterloo, instructors specify whether AI is allowed in assignments, tests or exams and how it must be cited; unauthorised aids in exams or breaching instructor rules trigger a Policy 71 academic misconduct investigation. Confidential or Restricted university data requires an approved tool (UW-account Microsoft Copilot Basic is approved up to Restricted data), while Highly Restricted data needs explicit approval.",
      zh: "滑铁卢大学由任课教师明确作业、测验及考试中是否允许使用 AI 与引用方式；未经许可使用辅助工具或违反课程规定将依 Policy 71 开展学术不端调查。机密或受限级学校数据须使用获批工具（UW 账号 Microsoft Copilot Basic 获批至受限级数据），高度受限数据须另行明示批准。",
    },
    evidenceClaimIds: [
      "cl-university-of-waterloo-microsoft-copilot-460",
      "cl-waterloo-avpa-student-data-protection-20260919",
      "claim-waterloo-ist-ai-tool-data-approval",
      "claim-waterloo-ai-instructor-rules",
    ],
  },
  "university-of-birmingham": {
    metaDescription: {
      en: "University of Birmingham AI policy: prohibited unless task brief allows (Types A–C); declare AI use or non-use; AI detectors banned; Birmingham AI (bAI) access.",
      zh: "伯明翰大学 AI 政策：考核默认禁止除非说明明示允许（A–C 类），须声明是否使用，禁用 AI 检测器，校方提供 Birmingham AI（bAI）（附官方来源）。",
    },
    leadSummary: {
      en: "University of Birmingham advises students to assume generative AI is prohibited in assessed work and exams unless the brief expressly allows it under Types A, B or C, and requires taught students to declare AI use or non-use with any requested evidence. A retained record prohibits AI-detection tools and uploading student work to them; Birmingham AI (bAI) is provided internally, while personal or sensitive research data requires justification and a DPIA where applicable.",
      zh: "伯明翰大学要求学生在考核与考试中默认禁止使用生成式 AI，除非作业说明按 A、B、C 类明示允许，且授课型学生须声明使用或未使用情况。现有记录禁止使用 AI 检测工具或向其上传学生作业；校方内部提供 Birmingham AI（bAI），科研敏感数据须先完成合规评估与数据最小化。",
    },
    evidenceClaimIds: ["cl-university-of-birmingham-microsoft-copilot-334", "claim-bham-assessment-default", "claim-bham-ai-detection"],
  },
  "keele-university": {
    metaDescription: {
      en: "Keele University AI policy: assessment briefs set permitted GenAI use; disclosure and citation required; misuse treated as plagiarism; Keele Copilot available.",
      zh: "基尔大学（Keele）AI 政策：逐项由作业说明限定可用范围，须披露并规范引用，违规按抄袭类别处理，校方提供 Microsoft Copilot（附官方来源）。",
    },
    leadSummary: {
      en: "Keele University specifies permitted GenAI use in each assessment brief (prohibition exceptions require School Education Committee approval); default spelling/grammar allowance excludes exams and class tests unless stated otherwise. Students must disclose and cite AI use, copyright-protected content must not be uploaded, suspected misuse follows the plagiarism category rather than contract cheating, and Microsoft Copilot is available via Keele IT accounts.",
      zh: "基尔大学（Keele）在各项考核说明中列明允许的生成式 AI 用途（设为禁用须经学院教学委员会批准），内置拼写语法辅助默认不适用于考试和随堂测验。学生须披露并规范引用 AI 使用，禁止上传受版权保护内容，涉嫌滥用归入抄袭类别处理；校方 IT 账号提供 Microsoft Copilot。",
    },
    evidenceClaimIds: ["cl-keele-university-microsoft-copilot-1041", "claim-keele-assessment-ai-disclosure-clarity"],
  },
  "cardiff-university": {
    metaDescription: {
      en: "Cardiff University AI policy: check module guidance before assessed work (library guide grants no blanket rule); Copilot, Gemini and NotebookLM available via SSO.",
      zh: "卡迪夫大学 AI 政策：考核前须核对课程与模块指引（图书馆指引不构成通用许可），校方账号提供 Copilot、Gemini 与 NotebookLM（附官方来源）。",
    },
    leadSummary: {
      en: "Cardiff University directs students to check module or course guidance before using AI in assessed work, as library guidance does not grant general assessment permission and reviewed sources establish no universal exam or disclosure rule. Staff should not upload identifiable student submissions to external GenAI tools; Cardiff provides Copilot, Gemini and NotebookLM through university accounts separately from assessment permission.",
      zh: "卡迪夫大学要求学生在考核作业中使用 AI 前先核对具体课程与模块指引，图书馆指引不构成全校通用考核许可，现有公开来源亦未确立统一考试或披露格式。教职工不得将可识别学生作业上传至外部生成式 AI；校方账号提供 Copilot、Gemini 与 NotebookLM，与考核许可分开管理。",
    },
    evidenceClaimIds: ["claim-cardiff-library-check-guidance-before-ai-assessed-work", "claim-cardiff-regulations-genai-approaches"],
  },
  "university-of-guelph": {
    metaDescription: {
      en: "University of Guelph AI policy: instructors decide course AI rules; permitted use must be referenced; AI detectors not approved for allegations; SSO Copilot.",
      zh: "圭尔夫大学 AI 政策：由任课教师决定课程 AI 规则并须规范引用，不批准以 AI 检测器支持不端指控，禁止向公共 AI 输入可识别学生作业（附官方来源）。",
    },
    leadSummary: {
      en: "At the University of Guelph, instructors determine whether and how GenAI is incorporated into a course, and students must check the syllabus and appropriately reference permitted use. Submitting AI-completed work without permission may constitute academic misconduct, while AI detection tools are not approved to support allegations; identifiable student work must not enter public or personal AI tools, distinct from university-SSO Copilot.",
      zh: "圭尔夫大学由任课教师决定课程是否及如何纳入生成式 AI，学生须先核对教学大纲并在获准使用时规范引用。未经许可提交 AI 完成内容可能构成学术不端，但校方不批准以 AI 检测工具作为不端指控依据；可识别学生作业不得输入公共或个人付费 AI，校方 SSO 版 Copilot 仅具企业保护边界而非课程许可。",
    },
    evidenceClaimIds: [
      "cl-university-of-guelph-fall2026-ai-guidelines-20260924",
      "claim-uog-unauthorized-ai-academic-misconduct",
      "cl-university-of-guelph-microsoft-copilot-914",
      "claim-uog-ai-use-instructor-determined",
    ],
  },
  "university-of-leeds": {
    metaDescription: {
      en: "University of Leeds AI policy: GenAI normally allowed for taught coursework within brief limits with acknowledgement; avoid sensitive/copyright uploads; Copilot.",
      zh: "利兹大学 AI 政策：授课型作业通常允许在说明限度内使用 AI 并须致谢引用，研究生论文须在声明中披露，图书馆建议使用校方 Copilot（附官方来源）。",
    },
    leadSummary: {
      en: "University of Leeds normally permits GenAI assistance when preparing assessed coursework on taught programmes (including taught research-degree modules), subject to assessment brief restrictions and the requirement that submissions reflect the student's own learning. Students must acknowledge assistance (and PGR theses require a declaration), Leeds Library advises against uploading copyrighted or sensitive data, and Microsoft Copilot with University credentials is recommended.",
      zh: "利兹大学通常允许授课型项目（含研究型学位的授课模块）学生在准备考核作业时借助生成式 AI，但须遵守具体作业限制并确保提交成果体现本人学习与能力。作业须注明协助并引用来源，研究型学位论文须在声明中披露；图书馆建议避免上传版权或敏感个人数据，并推荐使用校方凭据登录 Microsoft Copilot。",
    },
    evidenceClaimIds: [
      "cl-university-of-leeds-microsoft-copilot-347",
      "claim-leeds-data-never-input-ai",
      "claim-leeds-genai-learning-not-falsifying",
      "claim-leeds-taught-assessment-traffic-light",
    ],
  },
  "mcgill-university": {
    metaDescription: {
      en: "McGill University AI policy: no blanket ban or permission; Code Art. 25(b) bars unauthorised AI in assessments; detectors alone cannot prove misconduct; Copilot.",
      zh: "麦吉尔大学 AI 政策：无统一许可或禁令，依条例第 25(b) 条禁止未经授权用于考核，不以 AI 检测结果单独定案，须用校方安全版 Copilot（附官方来源）。",
    },
    leadSummary: {
      en: "McGill University has no default campus-wide AI ban or permission: under Article 25(b) of the Code, using generative AI in an assessment or exam without instructor authorisation or against course instructions is an offence. AI-detection output alone cannot substantiate an allegation; users must strip PII and never enter sensitive, PHI or PCI data (even in McGill's secure Copilot, while public Copilot is barred for McGill purposes).",
      zh: "麦吉尔大学不设全校默认许可或全面禁令：依学生行为条例第 25(b) 条，未经教师授权或违反课程说明在作业或考试中使用生成式 AI 构成违纪，但 AI 检测器输出不得单独作为定案依据。使用 AI 须先去除个人身份信息且严禁输入敏感、医疗或支付卡数据，校务用途不得使用公开版 Copilot。",
    },
    evidenceClaimIds: [
      "mcgill-claim-approved-tools",
      "mcgill-claim-privacy",
      "cl-mcgill-university-microsoft-copilot-184",
      "mcgill-claim-academic-integrity",
    ],
  },
  "the-university-of-warwick": {
    metaDescription: {
      en: "University of Warwick AI policy: follow assessment brief limits; declare at submission whether, why, where and how AI was used; prior approval for protected data.",
      zh: "华威大学 AI 政策：以考核说明与课程手册为准，提交时须声明是否使用 AI 及原因方式，受保护数据须事前获批，建议使用校方 Copilot Chat（附官方来源）。",
    },
    leadSummary: {
      en: "University of Warwick directs students to follow each assessment brief and course handbook, which may restrict or prohibit AI regardless of tool availability, and requires a submission declaration stating whether AI was used and, if so, why, where and how. Protected data must not be entered without prior IDG or Research Ethics approval; student guidance recommends Warwick-account Copilot Chat, which does not replace that approval.",
      zh: "华威大学要求学生严格遵循具体考核说明与课程手册，提交作业时须明确声明是否使用 AI，若使用须说明原因、位置及方式。受保护数据未经事前信息治理（IDG）或科研伦理批准不得输入 AI；学生指引推荐使用华威账号登录 Copilot Chat，但该推荐不替代数据审批或考核许可。",
    },
    evidenceClaimIds: [
      "cl-university-of-warwick-microsoft-copilot-333",
      "claim-warwick-009",
      "claim-warwick-002",
      "claim-warwick-008",
    ],
  },
};

export function isV6IndexRecoveryPilotSlug(slug: string): slug is V6IndexRecoveryPilotSlug {
  return Object.prototype.hasOwnProperty.call(V6_INDEX_RECOVERY_PILOT_ENTRIES, slug);
}

export function getV6IndexRecoveryPilotEntry(slug: string): V6IndexRecoveryPilotEntry | undefined {
  return isV6IndexRecoveryPilotSlug(slug) ? V6_INDEX_RECOVERY_PILOT_ENTRIES[slug] : undefined;
}

/**
 * Returns the unique pilot meta/JSON-LD description for a V6 university page,
 * or undefined for non-pilot schools, general-rules pages, or unverified records.
 */
export function getV6IndexRecoveryMetaDescription(
  slug: string,
  locale: SupportedLocale,
  options: { generalRules?: boolean; claimCount: number }
): string | undefined {
  if (options.generalRules || options.claimCount < 1) return undefined;
  const entry = getV6IndexRecoveryPilotEntry(slug);
  if (!entry) return undefined;
  return locale === "zh" ? entry.metaDescription.zh : entry.metaDescription.en;
}

/**
 * Returns the concise SSR lead summary paragraph for a V6 pilot school page,
 * or undefined for non-pilot / control schools or general-rules pages.
 */
export function getV6IndexRecoveryLead(
  slug: string,
  locale: SupportedLocale,
  options: { generalRules?: boolean; hasTopics: boolean }
): { text: string; lang: "en" | "zh" } | undefined {
  if (options.generalRules || !options.hasTopics) return undefined;
  const entry = getV6IndexRecoveryPilotEntry(slug);
  if (!entry) return undefined;
  if (locale === "zh") return { text: entry.leadSummary.zh, lang: "zh" };
  return { text: entry.leadSummary.en, lang: "en" };
}
