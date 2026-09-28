import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { getGlobalRevenue, getIndustryMoves } from "@/lib/rankings/rankings.functions";
import { othersFor, t, type Lang } from "@/lib/public/i18n";
import { breadcrumb, seo } from "@/lib/public/seo";
import { rt } from "@/lib/rankings/text";
import { PageHeader } from "@/components/site/Parts";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";
import { GlobalRevenueTable, IndustryMovesList, Methodology, rpath } from "@/components/site/Rankings";

/* eslint-disable @typescript-eslint/no-explicit-any */
const PAGES = ["global-revenue", "industry-moves", "methodology"] as const;
type Page = (typeof PAGES)[number];
const Search = z.object({
  year: z.coerce.number().int().min(1950).max(2100).optional().catch(undefined),
  sec: z.coerce.number().int().optional().catch(undefined),
  category: z.enum(["expansion", "leadership", "ma", "partnerships", "products", "operations", "regulatory"]).optional().catch(undefined),
});

export const Route = createFileRoute("/$lang/rankings/$page")({
  validateSearch: Search,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps, parentMatchPromise }) => {
    const page = params.page as Page;
    if (!PAGES.includes(page)) throw notFound();
    const lang = params.lang as Lang;
    const origin: string = ((await parentMatchPromise) as any)?.loaderData?.origin ?? "";
    let data: any = null;
    if (page === "global-revenue") data = await getGlobalRevenue({ data: { year: deps.year, sec: deps.sec === 1 } });
    if (page === "industry-moves") data = await getIndustryMoves({ data: { lang, category: deps.category } });
    const filtered = !!(deps.year || deps.sec || deps.category);
    const empty = page === "global-revenue" ? !data.rows.length : page === "industry-moves" ? !data.items.length : false;
    return { page, origin, data, noindex: filtered || empty };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return { meta: [{ title: "Not found | MLM Globe" }, { name: "robots", content: "noindex" }] };
    const lang = params.lang as Lang; const R = rt(lang); const L = t(lang);
    const p = loaderData.page;
    const title = p === "global-revenue" ? `${R.gr_title}${loaderData.data.year ? ` ${loaderData.data.year}` : ""}` : p === "industry-moves" ? R.im_title : R.meth_title;
    const description = p === "global-revenue" ? R.gr_sub : p === "industry-moves" ? R.im_sub : R.mo_text;
    const self = rpath(lang, p);
    return seo({
      origin: loaderData.origin, lang, title: `${title} | MLM Globe`, description, path: self, noindex: loaderData.noindex,
      alternates: othersFor(lang, (l) => rpath(l, p)),
      jsonLd: [breadcrumb(loaderData.origin, [{ name: L.home, path: `/${lang}` }, { name: L.rankings, path: rpath(lang) }, { name: title, path: self }])],
    });
  },
  component: RankingsPage,
  notFoundComponent: NotFoundBody,
  errorComponent: ErrorBody,
});

function RankingsPage() {
  const { page, data } = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const search = Route.useSearch();
  const R = rt(lang); const L = t(lang);
  const back = <a className="text-sm text-brand underline" href={rpath(lang)}>{L.rankings}</a>;
  if (page === "global-revenue") return (
    <>
      <PageHeader kicker={back} title={`${R.gr_title}${data.year ? ` ${data.year}` : ""}`} intro={R.gr_sub} />
      {data.year && <p className="mb-4 font-semibold">{R.gr_count(data.total, data.year)}</p>}
      <GlobalRevenueTable lang={lang} d={data} sec={search.sec === 1} />
      <p className="mt-6 text-sm"><a className="text-brand underline" href={rpath(lang, "methodology")}>{R.meth_link}</a></p>
    </>
  );
  if (page === "industry-moves") return (
    <>
      <PageHeader kicker={back} title={R.im_title} intro={R.im_sub} />
      <IndustryMovesList lang={lang} items={data.items} category={search.category} />
    </>
  );
  return (<><PageHeader kicker={back} title={R.meth_title} /><Methodology lang={lang} /></>);
}
