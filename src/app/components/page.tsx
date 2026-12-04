import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { createComponentProvider } from "@/lib/component-data";
import { ComponentDemo } from "./ComponentDemos";

/**
 * Component Explorer — rendered from the data provider, not hardcoded
 * sections. The provider is the catalogue: each entry carries its
 * description, props, usage example, and accessibility contract; this
 * page renders the docs and drops in the live demo per component.
 */
export default async function ComponentsPage() {
  const provider = createComponentProvider();
  const { items: components, total } = await provider.list();

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Component Explorer</h1>
        <p className="text-lg text-ink-muted">
          {total} components, live, with props and accessibility rules.
          Components read semantic tokens only — no hardcoded values.
          The catalogue comes from the typed data provider
          (<code>src/lib/component-data.ts</code>), so adding a component
          is adding data, not a new page section.
        </p>
      </header>

      {components.map((component) => (
        <section
          key={component.id}
          aria-labelledby={`${component.id}-heading`}
          className="flex flex-col gap-4"
        >
          <h2 id={`${component.id}-heading`} className="flex items-center gap-3 text-xl font-semibold">
            {component.name}
            <Badge tone="brand">{component.category}</Badge>
          </h2>
          <p className="text-ink-muted">{component.description}</p>
          <ComponentDemo id={component.id} />

          <Card>
            <h3 className="font-semibold">Props</h3>
            <div
              className="mt-3 overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={`${component.name} props table`}
            >
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">{component.name} props</caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-4 font-semibold">Prop</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Type</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Default</th>
                    <th scope="col" className="py-2 font-semibold">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {component.props.map((prop) => (
                    <tr key={prop.name} className="border-b border-line align-top last:border-b-0">
                      <td className="py-2 pr-4 font-mono text-sm">{prop.name}</td>
                      <td className="py-2 pr-4 font-mono text-sm text-ink-muted">{prop.type}</td>
                      <td className="py-2 pr-4 font-mono text-sm text-ink-muted">{prop.defaultValue}</td>
                      <td className="py-2 text-ink-muted">{prop.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className="mt-5 font-semibold">Usage</h3>
            <pre
              className="mt-2 overflow-x-auto rounded-md bg-surface-raised p-4 font-mono text-sm"
              tabIndex={0}
              role="region"
              aria-label={`${component.name} usage example`}
            >
              {component.example}
            </pre>
            <h3 className="mt-5 font-semibold">Accessibility contract</h3>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm text-ink-muted">
              {component.a11y.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}
