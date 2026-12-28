import type { ReactNode } from "react";
import type { LegalBlock, LegalControl, LegalSection } from "@/lib/legal-copy";

function linked(text: string): ReactNode[] {
  return text.split(/(support@eduaipolicy\.org|https:\/\/[^\s)）]+)/).map((part, index) =>
    index % 2 ? <a key={index} href={part.includes("@") ? `mailto:${part}` : part}>{part}</a> : part);
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") return <p>{linked(block)}</p>;
  return <ul>{block.items.map(item => typeof item === "string"
    ? <li key={item}>{linked(item)}</li>
    : <li key={item[0]}><strong>{item[0]}</strong> {linked(item[1])}</li>)}</ul>;
}

export function LegalSections({ sections, controls }: {
  sections: readonly LegalSection[];
  controls: Readonly<Record<LegalControl, ReactNode>>;
}) {
  return sections.map((section, index) => (
    <section key={section.title} id={section.id}>
      <h2>{index + 1}. {section.title}</h2>
      {section.blocks.map((block, i) => <Block key={i} block={block} />)}
      {section.controls?.map(control => <div key={control}>{controls[control]}</div>)}
    </section>
  ));
}
