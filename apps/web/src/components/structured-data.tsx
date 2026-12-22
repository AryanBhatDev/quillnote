import { NPM_URL, REPO_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const application = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  description: SITE_DESCRIPTION,
  url: `${SITE_URL}/`,
  applicationCategory: "UtilitiesApplication",
  softwareRequirements: "Node.js 22.13 or newer",
  downloadUrl: NPM_URL,
  license: "https://opensource.org/license/mit",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  sameAs: [REPO_URL, NPM_URL],
};

/** Tells search engines what quillnote is. Only facts that are also true of the published package. */
export function StructuredData() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(application) }} />;
}
