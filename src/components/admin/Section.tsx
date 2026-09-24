import { NotAuthorized, Empty } from "./states";
import { sectionFor, type SectionKey } from "@/lib/admin-access";

/** Placeholder body for a section. Rendered only after the route guard allowed it. */
export function SectionPlaceholder({ section, authorized }: { section: SectionKey; authorized: boolean }) {
  const s = sectionFor(section);
  return (
    <section aria-labelledby="section-title">
      <h1 id="section-title" className="mb-2 text-2xl font-semibold">{s.label}</h1>
      {authorized ? (
        <>
          <p className="mb-4 text-muted-foreground">{s.note}</p>
          <Empty>This section is a placeholder. No records are loaded yet.</Empty>
        </>
      ) : (
        <NotAuthorized />
      )}
    </section>
  );
}
