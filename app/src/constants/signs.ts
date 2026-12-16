import { ZodaicSign } from '@/types'

export const ZODAIC_SIGNS: ZodaicSign[] = [
  {
    id: 1,
    name: 'The Flash Wire',
    legacy_name: 'The Catalyst',
    slug: 'catalyst',
    traditional_analog: 'Aries',
    traditional_glyph: '♈',
    traditional_reason:
      "Aries opens the zodiac — the initiator that charges in first, like news that breaks before anyone's ready.",
    tagline: 'First with the story.',
    description:
      "A wire service that runs on speed: breaking news, startups, product launches, and whatever is going viral this hour. If it just happened, it's on the Wire.",
    characteristics: ['breaking news', 'startups', 'viral trends', 'product launches', 'manifestos'],
    element: 'fire',
    symbol: '⚡',
    color: '#FF4136',
  },
  {
    id: 2,
    name: 'The Standing Record',
    legacy_name: 'The Archive',
    slug: 'archive',
    traditional_analog: 'Taurus',
    traditional_glyph: '♉',
    traditional_reason:
      'Taurus is steady and slow to change, valuing what endures — like a reference you can trust for decades.',
    tagline: 'The record, set straight.',
    description:
      'The paper of record for what lasts: reference, history, institutions, and documentation. It covers the news by asking how today fits the long story.',
    characteristics: ['encyclopedias', 'documentation', 'reference', 'libraries', 'historical records'],
    element: 'earth',
    symbol: '📚',
    color: '#C8A165',
  },
  {
    id: 3,
    name: 'The Feed Daily',
    legacy_name: 'The Stream',
    slug: 'stream',
    traditional_analog: 'Gemini',
    traditional_glyph: '♊',
    traditional_reason:
      'Gemini, the twins, is ruled by Mercury the messenger — endless talk, quick replies, two sides of every thread.',
    tagline: "What everyone's saying, as they say it.",
    description:
      'News from the timeline: social media, group chats, commentary, and live updates. It covers the conversation around a story as much as the story itself.',
    characteristics: ['social media', 'messaging', 'forums', 'commentary', 'live updates'],
    element: 'air',
    symbol: '💬',
    color: '#7FDBFF',
  },
  {
    id: 4,
    name: 'Common Ground Weekly',
    legacy_name: 'The Sanctuary',
    slug: 'sanctuary',
    traditional_analog: 'Cancer',
    traditional_glyph: '♋',
    traditional_reason:
      'Cancer is ruled by the Moon and governs home and care — the corners of the internet where people feel looked after.',
    tagline: 'News that looks after people.',
    description:
      'A community weekly about health, wellness, family, and support networks. It asks what a story means for the people living through it.',
    characteristics: ['wellness', 'community support', 'mental health', 'parenting', 'forums'],
    element: 'water',
    symbol: '🌙',
    color: '#B10DC9',
  },
  {
    id: 5,
    name: 'Marquee Tonight',
    legacy_name: 'The Spotlight',
    slug: 'spotlight',
    traditional_analog: 'Leo',
    traditional_glyph: '♌',
    traditional_reason:
      'Leo is ruled by the Sun and loves center stage — content made to be watched and applauded.',
    tagline: "Tonight's biggest stories, in lights.",
    description:
      "Entertainment news: film, TV, streaming, music, celebrities, and fandoms. It covers who's on stage and who's watching.",
    characteristics: ['entertainment', 'celebrity', 'streaming', 'fan culture', 'creative portfolios'],
    element: 'fire',
    symbol: '⭐',
    color: '#FF851B',
  },
  {
    id: 6,
    name: 'The Data Desk',
    legacy_name: 'The Analyst',
    slug: 'analyst',
    traditional_analog: 'Virgo',
    traditional_glyph: '♍',
    traditional_reason:
      'Virgo is the detail-minded perfectionist — content that measures, checks, and corrects.',
    tagline: 'Show us the numbers.',
    description:
      'Research, data, analytics, and technical reporting, with a fact-check on everything. If a claim can be measured, the Desk measures it.',
    characteristics: ['data', 'research', 'analytics', 'technical docs', 'fact-checking'],
    element: 'earth',
    symbol: '🔬',
    color: '#01FF70',
  },
  {
    id: 7,
    name: 'The Fair Hearing',
    legacy_name: 'The Forum',
    slug: 'forum',
    traditional_analog: 'Libra',
    traditional_glyph: '♎',
    traditional_reason:
      "Libra's symbol is the scales — weighing every side, like debates, reviews, and op-eds.",
    tagline: 'Every side gets heard.',
    description:
      'The opinion and debate pages: op-eds, reviews, polls, and the marketplace of ideas. It lays out the competing arguments and lets you weigh them.',
    characteristics: ['debate', 'reviews', 'op-eds', 'marketplaces', 'polling'],
    element: 'air',
    symbol: '⚖️',
    color: '#F012BE',
  },
  {
    id: 8,
    name: 'Undercurrent',
    legacy_name: 'The Depths',
    slug: 'depths',
    traditional_analog: 'Scorpio',
    traditional_glyph: '♏',
    traditional_reason:
      "Scorpio rules what's hidden and taboo — content that digs beneath the surface story.",
    tagline: "What's really going on.",
    description:
      'Investigative reporting: long-form deep dives, security research, leaks, and whistleblowers. It follows the story past the press release.',
    characteristics: ['investigative journalism', 'security research', 'whistleblowing', 'deep dives', 'archives'],
    element: 'water',
    symbol: '🔦',
    color: '#85144b',
  },
  {
    id: 9,
    name: 'Far Horizon Dispatch',
    legacy_name: 'The Explorer',
    slug: 'explorer',
    traditional_analog: 'Sagittarius',
    traditional_glyph: '♐',
    traditional_reason:
      'Sagittarius, the archer, aims far — the traveler and philosopher who learns by going further.',
    tagline: 'Reporting from further out.',
    description:
      'Dispatches on education, travel, ideas, and other cultures. It covers the news by asking what we can learn from it.',
    characteristics: ['education', 'travel', 'philosophy', 'online courses', 'cultural discovery'],
    element: 'fire',
    symbol: '🧭',
    color: '#FFDC00',
  },
  {
    id: 10,
    name: 'The Bottom Line Journal',
    legacy_name: 'The Enterprise',
    slug: 'enterprise',
    traditional_analog: 'Capricorn',
    traditional_glyph: '♑',
    traditional_reason:
      'Capricorn, the mountain goat, climbs steadily toward status and results — the language of business and ROI.',
    tagline: 'What it means for the bottom line.',
    description:
      'Business and finance: markets, companies, workplace tools, and careers. Every story comes with the question: who pays, and who profits?',
    characteristics: ['business', 'finance', 'B2B tools', 'productivity', 'professional networks'],
    element: 'earth',
    symbol: '💼',
    color: '#AAAAAA',
  },
  {
    id: 11,
    name: 'Open Commons',
    legacy_name: 'The Network',
    slug: 'network',
    traditional_analog: 'Aquarius',
    traditional_glyph: '♒',
    traditional_reason:
      'Aquarius is the visionary of groups and causes — open, collective, built by the many.',
    tagline: 'Built in the open.',
    description:
      'Tech and community news: open source, online communities, decentralized platforms, and collective projects. It covers what people build together.',
    characteristics: ['open source', 'tech communities', 'decentralized', 'innovation', 'collective projects'],
    element: 'air',
    symbol: '🕸️',
    color: '#0074D9',
  },
  {
    id: 12,
    name: 'The Muse Review',
    legacy_name: 'The Dream',
    slug: 'dream',
    traditional_analog: 'Pisces',
    traditional_glyph: '♓',
    traditional_reason:
      'Pisces, two fish in the deep, is ruled by Neptune, planet of dreams — art and spirit that dissolve boundaries.',
    tagline: 'Arts, culture, and what moves us.',
    description:
      'Arts and culture: art, music, film, books, poetry, and spirituality. It reviews the news for what it says about how we live and what we imagine.',
    characteristics: ['art', 'music', 'film', 'spirituality', 'creative fiction', 'poetry'],
    element: 'water',
    symbol: '🌌',
    color: '#A78BFA',
  },
]

export const SIGN_BY_SLUG = Object.fromEntries(
  ZODAIC_SIGNS.map((s) => [s.slug, s])
) as Record<string, ZodaicSign>

export const SIGN_BY_ID = Object.fromEntries(
  ZODAIC_SIGNS.map((s) => [s.id, s])
) as Record<number, ZodaicSign>

export function dropThe(name: string): string {
  return name.replace(/^The /, '')
}

// AI-written text (Webstrology, horoscopes, lens readings) still uses the original
// sign names, which the app no longer shows. Swap them for outlet names at display
// time: "The Enterprise's coverage" / "the Enterprise" -> "The Bottom Line Journal",
// and a bare mid-sentence "Analyst" -> "Data Desk". A bare name at the start of a
// sentence is left alone, since it is more likely an ordinary word ("Stream…").
// Remove once the server prompts write outlet names.
const LEGACY_WORDS = ZODAIC_SIGNS.map((s) => dropThe(s.legacy_name)).join('|')
const LEGACY_WITH_ARTICLE = new RegExp(`\\b([Tt]he) (${LEGACY_WORDS})\\b`, 'g')
const LEGACY_BARE = new RegExp(`(^|[.!?]\\s+)?\\b(${LEGACY_WORDS})\\b`, 'g')
const SIGN_BY_LEGACY_WORD: Record<string, ZodaicSign> = Object.fromEntries(
  ZODAIC_SIGNS.map((s) => [dropThe(s.legacy_name), s])
)

export function toOutletNames(text: string): string {
  return text
    .replace(LEGACY_WITH_ARTICLE, (_m, article: string, word: string) => {
      const outlet = SIGN_BY_LEGACY_WORD[word].name
      if (!outlet.startsWith('The ')) return outlet
      return article === 'the' ? `the ${dropThe(outlet)}` : outlet
    })
    .replace(LEGACY_BARE, (m, sentenceStart: string | undefined, word: string, offset: number) => {
      if (sentenceStart !== undefined || offset === 0) return m
      return dropThe(SIGN_BY_LEGACY_WORD[word].name)
    })
}
