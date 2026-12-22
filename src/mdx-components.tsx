import type { MDXComponents } from "mdx/types";
import { Section } from "@/components/Section";
import { Simulation } from "@/components/Simulation";

const components: MDXComponents = {
  Section,
  Simulation,
  ul: (props) => <ul className="border-t border-line text-[19px] leading-normal font-medium" {...props} />,
  li: (props) => <li className="border-b border-line py-3.5" {...props} />,
  strong: (props) => <strong className="font-semibold" {...props} />,
};

export const useMDXComponents = () => components;
