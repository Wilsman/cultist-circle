import { App } from "@/components/app";
import { getRepoContributors } from "@/lib/github-contributors";
import { HOME_SEO, SITE_NAME, SITE_URL, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(HOME_SEO);

// Tells search engines the site's name (shown above the result title) and
// that the home page is a free web app.
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      alternateName: "Cultist Circle Calculator",
      url: `${SITE_URL}/`,
    },
    {
      "@type": "WebApplication",
      name: "Cultist Circle Calculator",
      url: `${SITE_URL}/`,
      description: HOME_SEO.description,
      applicationCategory: "GameApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      isPartOf: { "@id": `${SITE_URL}/#website` },
    },
  ],
};

export default async function Home() {
  const contributors = await getRepoContributors();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <App contributors={contributors} />
    </>
  );
}
