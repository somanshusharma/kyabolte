/**
 * "What People Think" summaries.
 *
 * The MVP uses a deterministic template: it can only restate the stored
 * numbers, so it cannot invent reasons or declare a side correct. To use an
 * LLM later, implement SummaryProvider and swap `summaryProvider` below. The
 * caching in services/polls.ts already limits calls to meaningful changes.
 */
export interface SummaryInput {
  question: string;
  options: { label: string; pct: number }[];
  total: number;
  minVotes: number;
}

export interface SummaryProvider {
  generate(input: SummaryInput): Promise<string>;
}

const quote = (label: string) => `"${label.replace(/[.!]+$/, '')}"`;
const votes = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'vote' : 'votes'}`;

export function templateSummary({ options, total, minVotes }: SummaryInput): string {
  if (total < minVotes) {
    return `Results are still developing, with ${votes(total)} so far. Check back as more people take part.`;
  }
  const sorted = [...options].sort((a, b) => b.pct - a.pct);
  const [a, b] = sorted;
  const basis = ` Based on ${votes(total)} from participating users.`;

  if (a.pct - b.pct < 3) {
    const rest = 100 - a.pct - b.pct;
    return (
      `Participating users are closely split: ${a.pct}% chose ${quote(a.label)} and ${b.pct}% chose ${quote(b.label)}.` +
      (rest > 0 ? ` The remaining ${rest}% chose another option.` : '') +
      basis
    );
  }
  if (a.pct >= 75) {
    return `A large majority of participating users (${a.pct}%) chose ${quote(a.label)}, while ${b.pct}% chose ${quote(b.label)}.${basis}`;
  }
  if (a.pct > 50) {
    const link = b.pct >= 20 ? 'although a significant share' : 'while a smaller share';
    return `Most participating users (${a.pct}%) chose ${quote(a.label)}, ${link} (${b.pct}%) chose ${quote(b.label)}.${basis}`;
  }
  return `No option has a majority among participating users. ${quote(a.label)} leads with ${a.pct}%, followed by ${quote(b.label)} at ${b.pct}%.${basis}`;
}

export const templateProvider: SummaryProvider = {
  generate: async (input) => templateSummary(input),
};

export const summaryProvider: SummaryProvider = templateProvider;
