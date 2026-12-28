export const organizationIdentity = {
  "@id": "https://eduaipolicy.org/#organization",
  "@type": "Organization",
  name: "University AI Policy Tracker",
  url: "https://eduaipolicy.org",
  foundingDate: "2026-05",
  email: "support@eduaipolicy.org",
  founder: { "@type": "Person", name: "Jiaxiang Song", sameAs: "https://www.linkedin.com/in/jiaxiang-s-021155378/" },
  sameAs: ["https://github.com/SciWhite/university-ai-policy-tracker", "https://www.linkedin.com/in/jiaxiang-s-021155378/"],
  description: "An independent reference site for university AI policies, created and operated by Jiaxiang Song in Canada."
} as const;
