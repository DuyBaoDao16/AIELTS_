import React from 'react';

interface FormattedProseProps {
  text: string;
  className?: string;
}

function renderInlineFormatting(line: string): React.ReactNode {
  // Parse **bold**, `code`, and *italic* segments cleanly without showing raw markdown symbols
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <span
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-900 text-[0.92em]"
        >
          {tok.slice(1, -1)}
        </span>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={idx} className="italic text-slate-900">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

export const FormattedProse: React.FC<FormattedProseProps> = ({ text, className = '' }) => {
  if (!text) return null;

  const normalizedText = text.replace(/([^\n])\s+•\s+/g, '$1\n• ');
  const lines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l, idx, arr) => l.trim() !== '' || (idx > 0 && arr[idx - 1].trim() !== ''));

  return (
    <div className={`space-y-2 leading-[1.7] ${className}`}>
      {lines.map((rawLine, i) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={i} className="h-1" />;
        }

        // Bullet line: -, *, •
        const bulletMatch = trimmed.match(/^(?:[-*•]|↳)\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1">
              <span className="mt-[0.55em] w-1.5 h-1.5 rounded-full bg-current opacity-65 shrink-0" />
              <div className="flex-1">{renderInlineFormatting(bulletMatch[1])}</div>
            </div>
          );
        }

        // Numbered line: 1. ... or 2) ...
        const numMatch = trimmed.match(/^(\d+[.)])\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="font-bold text-slate-900 shrink-0 min-w-[1.35rem]">{numMatch[1]}</span>
              <div className="flex-1">{renderInlineFormatting(numMatch[2])}</div>
            </div>
          );
        }

        return <p key={i}>{renderInlineFormatting(trimmed)}</p>;
      })}
    </div>
  );
};
