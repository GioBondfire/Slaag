// The product's stroke icons: 24 grid, round caps, drawn in currentColor. Decorative unless labelled.
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const Stroke = ({ size = 24, strokeWidth = 2.2, children, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
    {children}
  </svg>
);

export const CheckIcon = (p: IconProps) => <Stroke strokeWidth={3} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Stroke>;
export const CloseIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M6 6l12 12M18 6L6 18" /></Stroke>;
export const ArrowRightIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Stroke>;
export const ChevronRightIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M9 6l6 6-6 6" /></Stroke>;
export const PlusIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M12 5v14M5 12h14" /></Stroke>;
export const HintIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></Stroke>;
export const AlmostIcon = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M4 14c2-3 4-3 6 0s4 3 6 0 3-2 4-1" /></Stroke>;
export const InfoIcon = (p: IconProps) => <Stroke {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></Stroke>;
export const WarningIcon = (p: IconProps) => <Stroke {...p}><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4M12 17h.01" /></Stroke>;
export const ErrorIcon = (p: IconProps) => <Stroke {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></Stroke>;
export const SpinnerIcon = (p: IconProps) => <Stroke strokeWidth={3} {...p}><circle cx="12" cy="12" r="9" opacity={0.3} /><path d="M21 12a9 9 0 0 0-9-9" /></Stroke>;

/** The vonkie (credit) bolt: accent fill with the accent text colour as its edge, from the brand tokens. */
export const VonkieIcon = ({ size = 22, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...rest}>
    <path d="M13.4 2 4.6 13.4h6l-1.2 8.6 9.6-12.2h-6.2z" strokeWidth={1.6} strokeLinejoin="round"
      style={{ fill: "var(--credits-counter-icon-fill)", stroke: "var(--credits-counter-icon-edge)" }} />
  </svg>
);
