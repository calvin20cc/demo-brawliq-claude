import { PolicyPageTemplate, policyMetadata } from "@/app/components/templates/PolicyPageTemplate";
import { PRIVACY_SECTIONS } from "@/app/lib/legal/policyContent";

export const metadata = policyMetadata({
  title: "Privacy Policy",
  description:
    "What personal data BrawlIQ handles, why, who else handles it, how long we keep it, and the choices you have.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <PolicyPageTemplate
      title="Privacy Policy"
      intro="How BrawlIQ handles your personal data, in plain language."
      sections={PRIVACY_SECTIONS}
    />
  );
}
