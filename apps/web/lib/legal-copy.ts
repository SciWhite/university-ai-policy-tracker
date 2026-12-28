/**
 * Terms, privacy and ownership copy. English is the canonical text; Chinese is the only other language
 * with its own page URL (lib/content-locales.ts), so other reading languages show the English pages.
 * Statements about data must match the code: analytics-client.ts, app/api/internal/analytics,
 * clarity-client.ts and apps/mcp/src/telemetry.ts.
 */
export const LEGAL_UPDATED = "2026-12-28";

/** One paragraph, or a list whose items may start with a short label. */
export type LegalBlock = string | { items: ReadonlyArray<string | readonly [label: string, text: string]> };
export type LegalControl = "analytics" | "clarity";
export interface LegalSection {
  id?: string;
  title: string;
  blocks: readonly LegalBlock[];
  controls?: readonly LegalControl[];
}
export type LegalPageKind = "privacy" | "terms";
type LegalPages = { updated: string } & Record<LegalPageKind, readonly LegalSection[]>;

/** Foot of every university page. Translations live in messages/public-ui. */
export const universityLegalNotice = {
  title: "About this page",
  body: "This is an independent summary of AI policies published by this university. It is not an official university page. Any quoted policy text, the university’s name and any logo shown belong to the university or their respective owners and are shown to identify the institution and help readers check the source. The university’s current official text prevails.",
  removal: "Ask for a correction or removal",
  regions: "Privacy information by region"
} as const;

const en: LegalPages = {
  updated: "Last updated:",
  terms: [
    {
      title: "About this site",
      blocks: ["University AI Policy Tracker is an independent reference site created and operated by Jiaxiang Song in Canada. It is run on a non-commercial basis: access is free, and we do not sell the data or show advertising. We are not affiliated with, or endorsed by, the universities we cover."]
    },
    {
      title: "Not official and not advice",
      blocks: ["Our summaries, translations and comparisons may be incomplete or out of date, and AI tools help prepare them. The university’s official text and your course or assessment instructions prevail. Nothing here is legal or academic-integrity advice, or permission to use AI in an assessment. The date we checked a source is not the date a policy took effect."]
    },
    {
      id: "copyright",
      title: "Who owns what",
      blocks: [{
        items: [
          ["Our work.", "Copyright in our original site design, code, summaries, selection, arrangement and translations, to the extent the law protects them, belongs to Jiaxiang Song and contributors. We claim no rights in the underlying university text."],
          ["Tracker data.", "Tracker-created metadata, summaries and dataset outputs are available under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). You may reuse them, including commercially, if you credit “University AI Policy Tracker”, link to the page used and to the license, and note any changes."],
          ["Code.", "Our original code in the public repository is available under Apache-2.0."],
          ["University and third-party material.", "Policy text, documents, images, names and logos remain the property of their owners. We quote excerpts to identify and verify a policy and link to the source. Our licenses do not cover this material; check with its owner before reusing it."]
        ]
      }]
    },
    {
      id: "removal",
      title: "Copyright concerns and removal requests",
      blocks: [
        "If you believe material on this site infringes your rights, or you represent a university and want something corrected or removed, email support@eduaipolicy.org with the subject “Copyright”. Please include:",
        {
          items: [
            "the page address on our site and the material concerned;",
            "the original work, or a link to it;",
            "your name, contact details and your relationship to the rights holder;",
            "a short statement of why you believe the use is not permitted, or what should be corrected."
          ]
        },
        "Once we receive a complete, good-faith notice, we will hide the disputed material as soon as we can while we review it. If the notice is confirmed, we will permanently remove the material from the live site and our current public data releases. If it is not, we may restore the material and will tell you why. Copies already cached, downloaded or copied by search engines or others are outside our control."
      ]
    },
    {
      title: "Using the service",
      blocks: ["You may read, link to and cite the site, and use the public API and MCP service at a reasonable rate. Do not disrupt the service, try to reach unpublished material, or present our summaries as official university statements. We may limit or block traffic that harms the service. Please do not send private student records or coursework. Corrections you send may be used to update the site."]
    },
    {
      title: "Availability and responsibility",
      blocks: ["The site is provided as is. We do not promise that it is complete, accurate or always available, and we are not responsible for the external websites we link to. To the extent the law allows, we are not liable for loss arising from reliance on this site. Nothing here limits rights that cannot be limited by law."]
    },
    {
      title: "Changes and contact",
      blocks: ["We may update these terms and will change the date above. Questions: support@eduaipolicy.org."]
    }
  ],
  privacy: [
    {
      title: "At a glance",
      blocks: ["You do not need an account. We do not sell personal information or use it for advertising. We use limited analytics to see how the site is used. They are off by default in the EU, EEA, UK and Switzerland and wherever we cannot tell your country, and on by default elsewhere. You can turn them on or off below. Jiaxiang Song is responsible for how this site handles personal information: support@eduaipolicy.org."]
    },
    {
      title: "Website analytics",
      blocks: [
        "We record a random visitor and session identifier kept in your browser, pages viewed, language, types of interaction (including search categories, not the words you search for), country, device type, and how you reached the site. We also log basic request categories for the public search API. We use this to understand and improve the site.",
        "In the EU, EEA, UK (with Gibraltar, Jersey, Guernsey and the Isle of Man) and Switzerland, these analytics stay off unless you turn them on. The same applies if your country is unknown or you use Tor. Until then we create no visitor or session identifier and do not record your page views. Elsewhere they are on until you turn them off. Your own choice always takes priority over the default. To know which default applies, our server reads the country Cloudflare derives from your IP address. We do not store that check.",
        "To filter automated traffic, we store the Chrome major version and automation flags. We check your IP address in memory but do not store it in analytics."
      ],
      controls: ["analytics"]
    },
    { title: "Microsoft Clarity (only if you agree)", blocks: [], controls: ["clarity"] },
    {
      title: "Other information we handle",
      blocks: [{
        items: [
          ["MCP service.", "Daily totals by tool, university, topic, outcome, client type and response time. We do not store prompts, assignment content or user identity. ChatGPT or the app you use has its own privacy terms."],
          ["Security and delivery.", "Cloudflare and our hosting server process IP addresses and request details, including page addresses, to deliver and protect the site. When you search, the address contains your search words, so they can appear in these logs."],
          ["Email.", "If you write to us, we receive your address and message and use them to reply. Please do not send private coursework or student records."],
          ["GitHub.", "Corrections you submit through GitHub are public and covered by GitHub’s privacy statement."]
        ]
      }]
    },
    {
      title: "Browser storage and cookies",
      blocks: ["We use browser storage for your theme, language, place in a list, privacy choices, and the analytics identifiers and referral details above. Analytics identifiers are stored only while analytics are on, and the session identifier is replaced after 30 minutes without activity. The analytics switch also sets a first-party cookie, kept for 395 days, so our server respects your choice; we restore it if it expires while your browser still holds that choice. Your Clarity choice expires after 180 days. Clarity sets its own cookies only after you agree. Cloudflare may set cookies needed for security."]
    },
    {
      title: "How long we keep it",
      blocks: [{
        items: [
          ["Website analytics and MCP totals:", "13 months. Identifiers in your browser stay until you turn analytics off or clear browser storage."],
          ["Web server access logs:", "about 14 days. Other server and Cloudflare logs follow system and provider settings."],
          ["Email:", "until we delete it or you ask us to."]
        ]
      }]
    },
    {
      title: "Who processes it, and where",
      blocks: ["Cloudflare (delivery and security), Oracle Cloud (hosting), Supabase (analytics database), Zoho (email) and, if you agree, Microsoft (Clarity). These providers may process information outside your province or country, where different laws apply."]
    },
    {
      title: "Personal information in university sources",
      blocks: ["Public policy pages sometimes name staff or list work contact details. We aim to include only what is needed to understand or verify a policy. If you are named and want a detail removed, email us."]
    },
    {
      title: "Your choices and rights",
      blocks: ["You can turn analytics on or off on this page, clear your browser storage, or email us to ask for access, correction or deletion. Turning analytics off applies to this browser and also turns off Clarity. Clarity is a separate choice for people aged 18 or over, and stays off everywhere until you agree. It also stays off if your browser sends a Global Privacy Control or Do Not Track signal. Those signals do not change the website analytics setting. We may be unable to match analytics records to you, because they carry random identifiers rather than names."]
    },
    {
      id: "regions",
      title: "Information by region",
      blocks: [
        "The law that protects you usually depends on where you are and where the site operates, not on which university you are reading about.",
        {
          items: [
            ["Canada.", "You may ask what personal information we hold about you, ask us to correct or delete it, or withdraw consent. Where Canadian privacy law applies, you may also contact the Office of the Privacy Commissioner of Canada or your provincial regulator."],
            ["EU, EEA, UK and Switzerland.", "Where local data protection law applies, we use website analytics and Clarity only with your consent, rely on our legitimate interests to keep the site secure and working, and use email to reply to you. You can withdraw consent at any time with the switches on this page. You may ask for access, correction, deletion, restriction or a portable copy, object to processing, withdraw consent, and complain to your local authority."],
            ["United States.", "We do not sell personal information or share it for targeted advertising across websites. You may email us to ask for access, correction or deletion."],
            ["Other regions.", "You may send us the same requests. We will review them and follow local privacy law where it applies to this site."]
          ]
        }
      ]
    },
    {
      title: "Children",
      blocks: ["The site is meant for university students, staff and researchers. We do not knowingly collect personal information from children. If you believe we have, email us and we will delete it."]
    },
    { title: "Changes", blocks: ["We will change the date above when this page changes."] }
  ]
};

const zh: LegalPages = {
  updated: "最后更新：",
  terms: [
    {
      title: "关于本站",
      blocks: ["University AI Policy Tracker 是由 Jiaxiang Song 在加拿大创建并运营的独立参考网站。本站以非商业方式运营：免费访问，不出售数据，不投放广告。本站与所收录的大学没有隶属关系，也未获其背书。"]
    },
    {
      title: "非官方，也不是建议",
      blocks: ["本站的摘要、译文和对比可能不完整或已过时，整理过程使用了 AI 工具。一切以学校官方原文以及课程、作业和考试要求为准。本站内容不是法律或学术诚信建议，也不代表允许你在作业或考试中使用 AI。核查日期不等于政策生效日期。"]
    },
    {
      id: "copyright",
      title: "权利归属",
      blocks: [{
        items: [
          ["本站内容。", "本站原创的网站设计、代码、摘要、选编、编排和译文，在法律保护的范围内，著作权归 Jiaxiang Song 及贡献者所有。我们不对大学原文主张任何权利。"],
          ["本站数据。", "本站创建的元数据、摘要和数据集采用 CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。你可以使用，包括用于商业用途，但须注明“University AI Policy Tracker”，链接到所用页面和许可协议，并说明是否作了修改。"],
          ["代码。", "公开仓库中的本站原创代码采用 Apache-2.0。"],
          ["大学及第三方材料。", "政策原文、文件、图片、校名和校徽归各自权利人所有。我们引用片段是为了识别和核实政策，并链接到来源。本站的许可不包含这些材料，再次使用前请向权利人确认。"]
        ]
      }]
    },
    {
      id: "removal",
      title: "版权问题与删除申请",
      blocks: [
        "如果你认为本站内容侵犯了你的权利，或你代表某所大学希望更正或删除内容，请发邮件到 support@eduaipolicy.org，主题写“Copyright”，并提供：",
        {
          items: [
            "本站页面地址和涉及的内容；",
            "原作品或其链接；",
            "你的姓名、联系方式，以及你与权利人的关系；",
            "简要说明为什么认为该使用未获允许，或需要更正什么。"
          ]
        },
        "收到信息完整、出于善意的通知后，我们会尽快隐藏争议内容，再进行核实。核实属实的，从线上网站及当前公开数据中永久删除；不成立的，可能恢复，并向你说明理由。搜索引擎或他人已缓存、下载或复制的副本不在我们的控制范围内。"
      ]
    },
    {
      title: "使用本站",
      blocks: ["你可以阅读、链接和引用本站，并以合理频率使用公开 API 和 MCP 服务。请勿干扰服务、尝试获取未公开材料，或把本站摘要当作学校官方声明发布。如访问影响服务运行，我们可能限流或拦截。请勿发送学生私人记录或作业。你提供的纠错可用于更新本站。"]
    },
    {
      title: "可用性与责任",
      blocks: ["本站按现状提供，不保证完整、准确或持续可用，也不对所链接的外部网站负责。在法律允许的范围内，我们不对因依赖本站内容造成的损失负责。依法不能限制的权利不受影响。"]
    },
    {
      title: "更新与联系",
      blocks: ["条款更新时会修改上方日期。如有疑问，请联系 support@eduaipolicy.org。"]
    }
  ],
  privacy: [
    {
      title: "要点",
      blocks: ["使用本站无需注册。我们不出售个人信息，也不用于广告。我们使用有限的分析数据了解网站使用情况。在欧盟、欧洲经济区、英国和瑞士，以及无法判断国家时，默认关闭；在其他地区默认开启。你可以在下方开启或关闭。本站个人信息处理的负责人是 Jiaxiang Song：support@eduaipolicy.org。"]
    },
    {
      title: "网站分析",
      blocks: [
        "我们记录保存在浏览器中的随机访客和会话标识、浏览页面、语言、交互类别（含搜索分类，不含你输入的搜索词）、国家、设备类型和访问来源，以及公开搜索 API 的基本请求分类，用于了解和改进网站。",
        "在欧盟、欧洲经济区、英国（含直布罗陀、泽西岛、根西岛和马恩岛）和瑞士，除非你主动开启，网站分析保持关闭。无法判断国家或你使用 Tor 时也是如此。开启之前，我们不会生成访客或会话标识，也不记录你的页面浏览。在其他地区，网站分析默认开启，直到你关闭。你自己的选择始终优先于默认设置。为判断适用哪种默认设置，服务器会读取 Cloudflare 根据 IP 地址得出的国家，但不保存这次判断。",
        "为识别自动化流量，我们会保存 Chrome 主版本号和自动化标记。IP 地址只在内存中核对，不存入分析数据库。"
      ],
      controls: ["analytics"]
    },
    { title: "Microsoft Clarity（仅在你同意后）", blocks: [], controls: ["clarity"] },
    {
      title: "我们处理的其他信息",
      blocks: [{
        items: [
          ["MCP 服务。", "按日汇总的工具、学校、主题、结果、客户端类型和响应时间。不保存提示词、作业内容或用户身份。ChatGPT 或你使用的应用有各自的隐私条款。"],
          ["安全与访问。", "Cloudflare 和我们的服务器处理 IP 地址及请求信息（包括页面地址），用于提供和保护网站。搜索时，地址中含有你的搜索词，因此搜索词可能出现在这些日志里。"],
          ["邮件。", "你来信时，我们会收到你的邮箱地址和内容，用于回复。请勿发送私人作业或学生记录。"],
          ["GitHub。", "通过 GitHub 提交的纠错是公开的，适用 GitHub 隐私声明。"]
        ]
      }]
    },
    {
      title: "浏览器存储与 Cookie",
      blocks: ["浏览器存储用于记住主题、语言、列表浏览位置、隐私选择，以及上述分析标识和来源信息。分析标识只在分析开启时保存，会话标识在 30 分钟无操作后更换。使用分析开关时，本站还会设置一个保留 395 天的第一方 Cookie，以便服务器遵守你的选择；如果它已过期而浏览器仍保存着你的选择，我们会重新设置。你对 Clarity 的选择在 180 天后失效。Clarity 只在你同意后才设置自己的 Cookie。Cloudflare 可能设置安全所需的 Cookie。"]
    },
    {
      title: "保留多久",
      blocks: [{
        items: [
          ["网站分析和 MCP 汇总：", "13 个月。浏览器中的标识保留到你关闭分析或清除浏览器存储为止。"],
          ["网站服务器访问日志：", "约 14 天。其他服务器日志和 Cloudflare 日志按系统及服务商设置保留。"],
          ["邮件：", "直到我们删除或你要求删除。"]
        ]
      }]
    },
    {
      title: "谁来处理、在哪里",
      blocks: ["Cloudflare（访问与安全）、Oracle Cloud（服务器）、Supabase（分析数据库）、Zoho（邮件），以及你同意后的 Microsoft（Clarity）。这些服务商可能在你所在省份或国家以外处理信息，适用的法律可能不同。"]
    },
    {
      title: "大学来源中的个人信息",
      blocks: ["公开政策页面有时会出现教职员姓名或工作联系方式。我们力求只收录理解或核实政策所需的内容。如果其中提到你，而你希望删除，请来信。"]
    },
    {
      title: "你的选择和权利",
      blocks: ["你可以在本页开启或关闭分析、清除浏览器存储，或来信要求查阅、更正或删除。关闭分析只对当前浏览器生效，同时会停用 Clarity。Clarity 是单独的选择，仅供年满 18 岁的访客开启，在所有地区都须你同意后才启用。如果浏览器发出全球隐私控制（GPC）或 Do Not Track 信号，Clarity 也保持关闭。这些信号不影响网站分析的设置。分析记录使用随机标识而不是姓名，因此我们可能无法确认哪些记录属于你。"]
    },
    {
      id: "regions",
      title: "分地区说明",
      blocks: [
        "保护你的法律通常取决于你所在的地区和网站的运营地，而不是你正在阅读哪所大学的页面。",
        {
          items: [
            ["加拿大。", "你可以询问我们持有你的哪些个人信息，要求更正或删除，或撤回同意。在加拿大隐私法适用时，你也可以联系加拿大隐私专员公署或所在省的监管机构。"],
            ["欧盟、欧洲经济区、英国和瑞士。", "在当地数据保护法适用时，我们仅在你同意后使用网站分析和 Clarity，基于维护网站安全和正常运行的正当利益处理必要数据，并为回复你而处理邮件。你可以随时用本页的开关撤回同意。你可以要求查阅、更正、删除、限制处理或取得可携带副本，反对处理，撤回同意，并向当地监管机构投诉。"],
            ["美国。", "我们不出售个人信息，也不为跨网站定向广告共享个人信息。你可以来信要求查阅、更正或删除。"],
            ["其他地区。", "你可以提出同样的请求。我们会予以处理，并在当地隐私法适用于本站时依其办理。"]
          ]
        }
      ]
    },
    {
      title: "儿童",
      blocks: ["本站面向大学生、教职员和研究人员。我们不会有意收集儿童的个人信息。如果你认为我们误收了，请来信，我们会删除。"]
    },
    { title: "更新", blocks: ["本页修改时会更新上方日期。"] }
  ]
};

export function getLegalPage(kind: LegalPageKind, locale: string): { lang: "en" | "zh"; updated: string; sections: readonly LegalSection[] } {
  const lang = locale === "zh" ? "zh" : "en";
  const copy = lang === "zh" ? zh : en;
  return { lang, updated: copy.updated, sections: copy[kind] };
}
