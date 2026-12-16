import { PolicyPageTemplate, policyMetadata } from "@/app/components/templates/PolicyPageTemplate";
import { TERMS_SECTIONS } from "@/app/lib/legal/policyContent";

export const metadata = policyMetadata({
  title: "Terms of Service",
  description:
    "The rules for using BrawlIQ: predictions are informational and not betting advice, acceptable use, and your account.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <PolicyPageTemplate
      title="Terms of Service"
      intro="The rules for using BrawlIQ."
      sections={TERMS_SECTIONS}
    />
  );
}
