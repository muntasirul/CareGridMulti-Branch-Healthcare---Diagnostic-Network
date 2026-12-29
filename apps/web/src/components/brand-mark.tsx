import React from 'react';

/**
 * Restrained triple-crest institutional emblem inspired by classic US academic medical centers
 * (symbolizing Clinical Care, Verified Diagnostics, and Patient Continuity — no cliché icons).
 */
export function CareGridLogo({
  inverted = false,
  subtitle,
}: {
  inverted?: boolean;
  subtitle?: string;
}) {
  const stroke = inverted ? '#FFFFFF' : '#012D61';
  const accent = inverted ? '#8CC5FF' : '#0057B8';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M6 6.5H15V15.5C15 19.6 12.2 22.8 10.5 24C8.8 22.8 6 19.6 6 15.5V6.5Z"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M17 6.5H26V15.5C26 19.6 23.2 22.8 21.5 24C19.8 22.8 17 19.6 17 15.5V6.5Z"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M11.5 11H20.5V19.5C20.5 23.5 17.8 26.5 16 27.8C14.2 26.5 11.5 23.5 11.5 19.5V11Z"
          fill={inverted ? '#012D61' : '#FFFFFF'}
          stroke={accent}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
      </svg>

      <div className="leading-none">
        <span
          className={`font-serif text-[17px] font-semibold tracking-[0.04em] uppercase block ${
            inverted ? 'text-white' : 'text-clinical-800'
          }`}
        >
          CareGrid
        </span>
        {subtitle && (
          <span
            className={`text-[10.5px] font-sans tracking-wide block mt-0.5 ${
              inverted ? 'text-blue-200/90' : 'text-ink-muted'
            }`}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
