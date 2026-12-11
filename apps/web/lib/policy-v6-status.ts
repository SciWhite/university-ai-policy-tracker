/** Color reflects the existing status; it never changes the policy or its scope. */
export function policyV6StatusTone(
  status: string,
  universitySlug?: string,
): "allowed" | "caution" | "prohibited" | "neutral" {
  void universitySlug;
  if (status === "recommended" || status === "allowed") return "allowed";
  if (status === "blocked") return "prohibited";
  if (
    ["conditionally_allowed", "restricted", "required", "unclear"].includes(
      status,
    )
  )
    return "caution";
  return "neutral";
}
