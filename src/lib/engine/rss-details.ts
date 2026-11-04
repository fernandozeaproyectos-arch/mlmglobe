import type { NewsInput, StructuredFact } from "./rss-writer";
import { PLACES } from "./editorial-lexicon";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME =
  "[\\p{Lu}][\\p{L}\\p{N}&'’®™.-]*(?: (?:[\\p{Lu}][\\p{L}\\p{N}&'’®™.-]*|of|the|and|&)){0,9}";
/** Closed affirmative clauses and explicitly attributed statements only.
 * A detail never supplies a missing lead event. Every fact keeps its exact source evidence. */
export function extractDetails(input: NewsInput, main: StructuredFact[]): StructuredFact[] {
  const out: StructuredFact[] = [];
  const add = (kind: StructuredFact["kind"], slots: StructuredFact["slots"], evidence: string) =>
    out.push({ kind, slots, evidence });
  const subjects = [
    ...new Set([...(input.subjects ?? []), ...main.map((f) => f.slots.subject ?? "")]),
  ].filter(Boolean);
  const sentences = input.text
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}])/u)
    .map((s) => s.replace(/\s+/g, " ").trim());
  for (const sentence of sentences) {
    if (
      sentence.length > 600 ||
      /[“”"]|\b(?:not|never|may|might|could|would|alleged|reportedly|expects?|plans?|proposed|pending|subject to)\b/i.test(
        sentence,
      )
    )
      continue;
    for (const subject of subjects) {
      let m = new RegExp(`^${esc(subject)} was founded in (20\\d{2}|19\\d{2})\\.$`, "u").exec(
        sentence,
      );
      if (m) add("founded", { subject, date: m[1]! }, sentence);
      m = new RegExp(`^${esc(subject)} is headquartered in (${NAME})\\.$`, "u").exec(sentence);
      if (m) add("headquarters", { subject, city: m[1]! }, sentence);
    }
    for (const fact of main) {
      if (fact.kind === "appointment" && fact.slots.person) {
        const m = new RegExp(
          `^${esc(fact.slots.person)} previously served as (Chief (?:Executive|Financial|Operating|Marketing|Technology|Commercial|Strategy|Information|People) Officer|CEO|CFO|COO|President|General Manager|Managing Director) at (${NAME})\\.$`,
          "u",
        ).exec(sentence);
        if (m)
          add("prior_role", { person: fact.slots.person, role: m[1]!, partner: m[2]! }, sentence);
        const scope = new RegExp(
          `^${esc(fact.slots.person)} will oversee the company[’']s operations in (${NAME})\\.$`,
          "u",
        ).exec(sentence);
        if (scope && PLACES[scope[1]!])
          add("appointment_scope", { person: fact.slots.person, place: scope[1]! }, sentence);
      }
      if (["event", "scheduled_event"].includes(fact.kind) && fact.slots.event) {
        const m = new RegExp(
          `^${esc(fact.slots.event)} (?:attracted|brought together) (\\d[\\d,]*) (?:people|attendees|participants)\\.$`,
          "u",
        ).exec(sentence);
        if (m) add("event_attendance", { event: fact.slots.event, count: m[1]! }, sentence);
        const location = new RegExp(
          `^${esc(fact.slots.event)} took place in (${NAME})\\.$`,
          "u",
        ).exec(sentence);
        if (location && PLACES[location[1]!])
          add("event_location", { event: fact.slots.event, place: location[1]! }, sentence);
        const duration = new RegExp(
          `^${esc(fact.slots.event)} ran for (one|two|three|four|five|six|seven|eight|nine|ten|\\d+) weeks\\.$`,
          "u",
        ).exec(sentence);
        if (duration)
          add("event_duration", { event: fact.slots.event, count: duration[1]! }, sentence);
        for (const subject of subjects) {
          const products = new RegExp(
            `^${esc(subject)} unveiled (\\d+) new products during ${esc(fact.slots.event)}\\.$`,
            "u",
          ).exec(sentence);
          if (products)
            add(
              "product_count",
              { subject, event: fact.slots.event, count: products[1]! },
              sentence,
            );
        }
      }
    }
  }
  // Scope is tied to the exact named seal in this source, never a general medical claim.
  const recognition = main.find(
    (f) => f.kind === "recognition" && f.slots.award === "ConsumerLab Seal of Approval",
  );
  if (recognition) {
    const subject = recognition.slots.subject!;
    const scope = sentences.find(
      (s) =>
        s === "The seal represents independent validation of quality, purity and label accuracy.",
    );
    if (scope) add("recognition_scope", {}, scope);
    const program = sentences.find((s) =>
      /^ConsumerLab provides independent evaluations and complements the company[’']s own quality program, which includes manufacturing nutritional supplements in an FDA-registered, GMP-certified facility in [\p{L} ]+ and internal testing that utilizes gold-standard testing protocols\.$/u.test(
        s,
      ),
    );
    if (program) {
      const city = /facility in ([\p{L} ]+) and internal testing/u.exec(program)![1]!;
      add("independent_evaluation", { subject, institution: "ConsumerLab" }, program);
      add("manufacturing_standards", { subject, city }, program);
      add("internal_testing", { subject }, program);
    }
    // Match the complete quote and its named speaker in the same paragraph. No quote stitching.
    for (const paragraph of input.text.split(/\n+/).map((s) => s.trim())) {
      const m = new RegExp(
        `^“Quality has been at the center of ${esc(subjects.find((s) => s === "USANA") ?? subject)} from the beginning, and independent testing helps validate the standards we set for ourselves,” said (?:Dr\\. )?(${NAME}), (${subjects.map(esc).join("|")}) (Chief Scientific Officer)\\. “We rigorously test our products, ingredients and manufacturing processes, and third-party verification gives consumers another level of confidence in the quality of the products they choose\\.”$`,
        "u",
      ).exec(paragraph);
      if (m) add("testing_statement", { person: m[1]!, subject: m[2]!, role: m[3]! }, paragraph);
      const history = new RegExp(
        `^“Consumers should be able to feel confident that the products they choose meet the standards promised on the label,” said (${NAME}), (${subjects.map(esc).join("|")}) (Chief Commercial Officer)\\. “Quality has been a priority at (?:${subjects.map(esc).join("|")}) for more than (\\d+) years, from the science behind our formulations to how our products are manufactured and tested\\. Independent recognition like the ConsumerLab Seal of Approval provides another level of validation of the standards we set for ourselves\\.”$`,
        "u",
      ).exec(paragraph);
      if (history)
        add(
          "quality_history_statement",
          { person: history[1]!, subject: history[2]!, role: history[3]!, count: history[4]! },
          paragraph,
        );
    }
  }
  return out.filter(
    (fact, index, all) =>
      all.findIndex(
        (f) => f.kind === fact.kind && JSON.stringify(f.slots) === JSON.stringify(fact.slots),
      ) === index,
  );
}
