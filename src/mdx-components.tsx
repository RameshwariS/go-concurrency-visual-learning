import type { MDXComponents } from "mdx/types";
import { Primer } from "@/components/Primer";
import { Section } from "@/components/Section";
import { Simulation } from "@/components/Simulation";
import { Code } from "@/player/Rich";

const components: MDXComponents = {
  Primer,
  Section,
  Simulation,
  code: Code,
  ul: (props) => <ul className="list-disc space-y-2 pl-5 marker:text-mute" {...props} />,
  strong: (props) => <strong className="font-semibold" {...props} />,
};

export const useMDXComponents = () => components;
