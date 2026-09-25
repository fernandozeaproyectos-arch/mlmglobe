import { createFileRoute, redirect } from "@tanstack/react-router";

// The public site is bilingual; the root sends visitors to the English edition.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MLM Globe — Direct Selling News & Intelligence" },
      { name: "description", content: "Independent digital publication covering the global direct selling industry." },
      { property: "og:title", content: "MLM Globe" },
      { property: "og:description", content: "Independent digital publication covering the global direct selling industry." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/$lang", params: { lang: "en" }, statusCode: 301 });
  },
});
