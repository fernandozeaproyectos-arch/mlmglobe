import { createFileRoute, redirect } from "@tanstack/react-router";

// No public pages in this block: the root sends visitors to the back office.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MLM Globe" },
      { name: "description", content: "MLM Globe back office." },
      { property: "og:title", content: "MLM Globe" },
      { property: "og:description", content: "MLM Globe back office." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/admin" });
  },
});
