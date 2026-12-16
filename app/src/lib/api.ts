import { supabase } from './supabase'
import { ContentItem, Horoscope, UserSignAffinity, Share } from '@/types'
import { SignTake } from './signTakes'

// Extract clean article content via Readability (Reader Mode)
export async function extractArticle(url: string): Promise<{
  title: string
  byline: string
  site_name: string
  content: string
  excerpt: string
}> {
  const { data, error } = await supabase.functions.invoke('extract-article', { body: { url } })
  if (error) throw error
  return data
}

// Generate a ZodAIc lens reading for an article
export async function generateLens(params: {
  content_id: string
  url: string
  zodaic_sign_id: number
  title?: string
  description?: string
  characteristics?: string[]
}): Promise<{ intro: string; bullets: string[] }> {
  const { data, error } = await supabase.functions.invoke('generate-lens', { body: params })
  if (error) throw error
  return (data as { lens_text: { intro: string; bullets: string[] } }).lens_text
}

// Classify a URL into a ZodAIc sign via Supabase Edge Function
export async function classifyContent(url: string): Promise<ContentItem> {
  const { data, error } = await supabase.functions.invoke('classify-content', {
    body: { url },
  })
  if (error) throw error
  return data as ContentItem
}

// "Ask <persona> about <topic>": finds recent news articles for the question.
// tone is 'sensitive' for tragedies (voices stay respectful) or 'declined'.
export type AskTone = 'normal' | 'sensitive' | 'declined'
export interface AskArticle { title: string; url: string; source: string; published: string }
export interface AskResult { tone: AskTone; reason: string; articles: AskArticle[]; remaining: number }

export class AskError extends Error {
  constructor(public code: 'daily_limit' | 'busy' | 'failed', message: string) { super(message) }
}

export async function askPersona(question: string, zodaicSignId: number): Promise<AskResult> {
  const { data, error } = await supabase.functions.invoke('ask-persona', {
    body: { question, zodaic_sign_id: zodaicSignId },
  })
  if (error) {
    // Non-2xx responses carry a JSON body with an error code (e.g. daily_limit).
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    if (body?.error === 'daily_limit') throw new AskError('daily_limit', `You've reached today's limit of ${body.limit} questions. Try again tomorrow.`)
    if (body?.error === 'busy') throw new AskError('busy', 'The voices are swamped today. Try again tomorrow.')
    throw new AskError('failed', body?.error ?? 'Could not search right now. Try again.')
  }
  return data as AskResult
}

// Generate a horoscope for a sign via Supabase Edge Function
export async function generateHoroscope(
  zodaicSignId: number,
  period: 'weekly' | 'monthly'
): Promise<Horoscope> {
  const { data, error } = await supabase.functions.invoke('generate-horoscope', {
    body: { zodaic_sign_id: zodaicSignId, period },
  })
  if (error) throw error
  return data as Horoscope
}

// Fetch the current horoscope for a sign
export async function fetchHoroscope(
  zodaicSignId: number,
  period: 'weekly' | 'monthly' = 'weekly'
): Promise<Horoscope | null> {
  const today = new Date().toISOString().split('T')[0]
  const { data, error } = await supabase
    .from('horoscopes')
    .select('*, zodaic_sign:zodaic_signs(*)')
    .eq('zodaic_sign_id', zodaicSignId)
    .eq('period', period)
    .lte('period_start', today)
    .gte('period_end', today)
    .order('period_start', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) return null
  return data as Horoscope
}

// Fetch user's affinity scores for all signs
export async function fetchUserAffinities(userId: string): Promise<UserSignAffinity[]> {
  const { data, error } = await supabase
    .from('user_sign_affinities')
    .select('*, zodaic_sign:zodaic_signs(*)')
    .eq('user_id', userId)
    .order('affinity_score', { ascending: false })

  if (error) throw error
  return data as UserSignAffinity[]
}

// Fetch social feed (shares from followed users)
export async function fetchFeed(userId: string): Promise<Share[]> {
  // First get the list of followed user IDs
  const { data: follows } = await supabase
    .from('follows')
    .select('following_id')
    .eq('follower_id', userId)

  if (!follows || follows.length === 0) return []

  const followingIds = follows.map((f) => f.following_id)

  const { data, error } = await supabase
    .from('shares')
    .select('*')
    .in('user_id', followingIds)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) throw error
  if (!data || data.length === 0) return []

  const userIds = [...new Set(data.map((s) => s.user_id))]
  const { data: profiles } = await supabase
    .from('public_profiles')
    .select('id, username, display_name, primary_zodaic_sign_id')
    .in('id', userIds)

  const profileMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]))
  return data.map((s) => ({ ...s, profile: profileMap[s.user_id] ?? null })) as Share[]
}

export interface PortAilsCompatibility {
  sign_id: number
  score: number
  label: string
  reasoning: string
  example: { title: string; url: string } | null
}

// The voice and news search a Seek/Avoid line points to; null on readings from
// before 2026-11-17 or when the model gave nothing usable.
export interface ReadingTopic {
  sign_id: number
  query: string
}

export interface PortAilsResult {
  compatibility: PortAilsCompatibility[]
  best_advice: string
  avoid_advice: string
  best_topic: ReadingTopic | null
  avoid_topic: ReadingTopic | null
  reading_date: string
  generated_at: string
}

// Webstrology readings are generated server-side once a day per sign (5am
// Mountain, by the generate-webstrology-daily cron) and stored in
// webstrology_readings. A reading older than this means the job didn't run, so
// the app asks generate-portails for today's instead.
const READING_STALE_MS = 24 * 60 * 60 * 1000

// generated_at of the newest reading this app session has seen, per sign. News
// compares it with the reading its cached feed was ranked by, so a fresh
// Webstrology reading re-ranks News on its next visit.
const latestReadingStamp: Record<number, string> = {}

// The home outlet most recently saved on this device (undefined = none saved this
// session). News caches its feed per outlet; Profile notes a change here so News
// reloads on its next visit instead of showing the old outlet from cache.
let savedHomeOutlet: number | null | undefined

export function noteHomeOutletSaved(signId: number | null) {
  savedHomeOutlet = signId
}

export function getSavedHomeOutlet(): number | null | undefined {
  return savedHomeOutlet
}

export function getLatestReadingStamp(zodaicSignId: number): string | null {
  return latestReadingStamp[zodaicSignId] ?? null
}

function noteReading(reading: PortAilsResult | null) {
  if (!reading) return reading
  const signId = (reading as PortAilsResult & { zodaic_sign_id?: number }).zodaic_sign_id
  if (signId && (!latestReadingStamp[signId] || reading.generated_at > latestReadingStamp[signId])) {
    latestReadingStamp[signId] = reading.generated_at
  }
  return reading
}

// Today's Webstrology reading for a sign. With generate: false (News), a missing or
// stale reading returns whatever is stored rather than waiting on generation.
export async function fetchWebstrologyReading(
  zodaicSignId: number,
  { generate = true }: { generate?: boolean } = {}
): Promise<PortAilsResult | null> {
  const { data, error } = await supabase
    .from('webstrology_readings')
    .select('zodaic_sign_id, reading_date, compatibility, best_advice, avoid_advice, best_topic, avoid_topic, generated_at')
    .eq('zodaic_sign_id', zodaicSignId)
    .order('reading_date', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error

  const stored = data as PortAilsResult | null
  const fresh = stored && Date.now() - new Date(stored.generated_at).getTime() < READING_STALE_MS
  if (fresh || !generate) return noteReading(stored)

  const { data: generated, error: genError } = await supabase.functions.invoke('generate-portails', {
    body: { zodaic_sign_id: zodaicSignId },
  })
  if (genError) {
    if (stored) return noteReading(stored)
    throw genError
  }
  return noteReading(generated as PortAilsResult)
}

const ELEMENT_MAP: Record<number, string> = {
  1: 'fire', 2: 'earth', 3: 'air', 4: 'water',
  5: 'fire', 6: 'earth', 7: 'air', 8: 'water',
  9: 'fire', 10: 'earth', 11: 'air', 12: 'water',
}
const COMPATIBLE: Record<string, string[]> = {
  fire: ['fire', 'air'], earth: ['earth', 'water'],
  air: ['air', 'fire'], water: ['water', 'earth'],
}

function elementalScore(userSignId: number, itemSignId: number): number {
  const userEl = ELEMENT_MAP[userSignId]
  const itemEl = ELEMENT_MAP[itemSignId]
  if (!userEl || !itemEl) return 50
  if (userEl === itemEl) return 85
  if (COMPATIBLE[userEl]?.includes(itemEl)) return 70
  return 35
}

// The user's own sign is shown everywhere (filters, Webstrology) but ranked at a
// fixed "Good" level rather than boosted to the top: ZodAIc is about seeing other
// perspectives, and ranking your own sign first would turn the feed into an echo
// chamber. Webstrology readings only score the other 11 signs.
export const OWN_SIGN_SCORE = 70

export type FeedItem =
  | { type: 'news'; item: ContentItem; score: number }
  | {
      type: 'share'
      share: ResolvedShare & { profile?: { id: string; username: string; display_name: string | null; primary_zodaic_sign_id?: number | null } | null }
      score: number
    }

const FEED_MIN_ITEMS = 10
const FEED_WINDOWS_MS = [
  24 * 60 * 60 * 1000,
  72 * 60 * 60 * 1000,
  7 * 24 * 60 * 60 * 1000,
]

async function fetchNewsWithFallback(): Promise<ContentItem[]> {
  for (const windowMs of FEED_WINDOWS_MS) {
    const since = new Date(Date.now() - windowMs).toISOString()
    const { data } = await supabase
      .from('content_items')
      .select('*')
      .eq('source', 'news')
      .gte('classified_at', since)
      .order('classified_at', { ascending: false })
      .limit(50)
    if ((data ?? []).length >= FEED_MIN_ITEMS) return data as ContentItem[]
  }
  // Last resort: most recent 50 items regardless of age
  const { data } = await supabase
    .from('content_items')
    .select('*')
    .eq('source', 'news')
    .order('classified_at', { ascending: false })
    .limit(50)
  return (data ?? []) as ContentItem[]
}

export type ResolvedShare = Share & { content_item?: ContentItem; sign_take?: Pick<SignTake, 'headline' | 'blurb' | 'persona_version'> }

// Resolve a batch of `shares` rows into their content: 'sign_take' shares store a
// sign_takes.id in content_id, not a content_items.id like every other content_type —
// resolve those separately, then join content_items via the take's own content_item_id
// so callers that filter/score on content_item.zodaic_sign_id keep working either way.
async function attachShareContent(shares: Share[]): Promise<ResolvedShare[]> {
  if (shares.length === 0) return []

  const signTakeShares = shares.filter((s) => s.content_type === 'sign_take')
  const otherShares = shares.filter((s) => s.content_type !== 'sign_take')

  const signTakeMap: Record<string, SignTake> = {}
  if (signTakeShares.length > 0) {
    const { data: signTakes } = await supabase
      .from('sign_takes')
      .select('id, headline, blurb, persona_version, zodaic_sign_id, content_item_id')
      .in('id', signTakeShares.map((s) => s.content_id))
    for (const t of signTakes ?? []) signTakeMap[t.id] = t as SignTake
  }

  const contentIds = [
    ...otherShares.map((s) => s.content_id),
    ...Object.values(signTakeMap).map((t) => t.content_item_id),
  ]
  const { data: contentItems } = await supabase
    .from('content_items')
    .select('*')
    .in('id', contentIds)

  const contentMap = Object.fromEntries((contentItems ?? []).map((c) => [c.id, c]))
  return shares.map((s) => {
    const take = signTakeMap[s.content_id]
    return {
      ...s,
      content_item: take ? contentMap[take.content_item_id] : contentMap[s.content_id],
      sign_take: take ? { headline: take.headline, blurb: take.blurb, persona_version: take.persona_version } : undefined,
    }
  })
}

// A user's shared history for their profile sheet — no time-window filter, unlike
// fetchHomeFeed's live feed, since this is meant to show everything they've shared.
export async function fetchUserShares(userId: string, limit = 30): Promise<ResolvedShare[]> {
  const { data: shares, error } = await supabase
    .from('shares')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  if (!shares || shares.length === 0) return []
  return attachShareContent(shares)
}

// Where tapping a share should navigate — always straight to the article (its content_item
// is already fully resolved by attachShareContent, so there's no need to detour through
// Networking's classify segment). A 'sign_take' share also carries its take along so it's
// shown immediately instead of re-fetched.
export function getShareRoute(share: ResolvedShare): { pathname: string; params: Record<string, string> } | null {
  if (!share.content_item) return null
  return {
    pathname: '/article',
    params: {
      url: share.content_item.url,
      contentId: share.content_item.id,
      signId: String(share.content_item.zodaic_sign_id),
      title: share.content_item.title ?? '',
      description: share.content_item.description ?? '',
      confidence: String(share.content_item.classification_confidence ?? 0),
      characteristics: JSON.stringify(share.content_item.characteristics ?? []),
      ...(share.content_type === 'sign_take' && share.sign_take
        ? { takeId: share.content_id, takeHeadline: share.sign_take.headline, takeBlurb: share.sign_take.blurb }
        : {}),
    },
  }
}

export async function fetchHomeFeed(
  userId: string,
  primarySignId: number,
  compatibilityScores?: Record<number, number>
): Promise<FeedItem[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const [newsItems, { data: followRows }] = await Promise.all([
    fetchNewsWithFallback(),
    supabase.from('follows').select('following_id').eq('follower_id', userId),
  ])

  const followingIds = (followRows ?? []).map((f) => f.following_id)
  let shareItems: (ResolvedShare & { profile?: { id: string; username: string; display_name: string | null; primary_zodaic_sign_id?: number | null } | null })[] = []

  if (followingIds.length > 0) {
    const { data: shares } = await supabase
      .from('shares')
      .select('*')
      .in('user_id', followingIds)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(20)

    if (shares && shares.length > 0) {
      const resolved = await attachShareContent(shares)

      const profileIds = [...new Set(shares.map((s) => s.user_id))]
      const { data: profiles } = await supabase
        .from('public_profiles')
        .select('id, username, display_name, primary_zodaic_sign_id')
        .in('id', profileIds)

      const profileMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]))
      shareItems = resolved.map((s) => ({ ...s, profile: profileMap[s.user_id] ?? null }))
    }
  }

  const getScore = (signId: number) =>
    signId === primarySignId
      ? OWN_SIGN_SCORE
      : compatibilityScores?.[signId] ?? elementalScore(primarySignId, signId)

  const newsFeed: FeedItem[] = newsItems.map((item) => ({
    type: 'news',
    item: item as ContentItem,
    score: getScore(item.zodaic_sign_id),
  }))

  const shareFeed: FeedItem[] = shareItems.map((share) => ({
    type: 'share',
    share,
    score: share.content_item ? getScore(share.content_item.zodaic_sign_id) + 10 : 50,
  }))

  return [...newsFeed, ...shareFeed].sort((a, b) => b.score - a.score)
}

// Fetch recent news for new users with no sign set (no compatibility scoring)
export async function fetchTrendingFeed(limit = 40): Promise<FeedItem[]> {
  const { data } = await supabase
    .from('content_items')
    .select('*')
    .eq('source', 'news')
    .order('classified_at', { ascending: false })
    .limit(limit)

  return (data ?? []).map((item) => ({ type: 'news', item: item as ContentItem, score: 50 }))
}

// Fetch a single content item by ID
export async function fetchContentItem(id: string): Promise<ContentItem | null> {
  const { data, error } = await supabase
    .from('content_items')
    .select('*')
    .eq('id', id)
    .single()
  if (error) return null
  return data as ContentItem
}

// Fetch top URLs for a sign with high confidence
export async function fetchTopUrlsForSign(signId: number, minConfidence = 0.70, limit = 10) {
  const { data, error } = await supabase
    .from('content_items')
    .select('id, url, title, description, classification_confidence, zodaic_sign_id')
    .eq('zodaic_sign_id', signId)
    .gte('classification_confidence', minConfidence)
    .order('classification_confidence', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

// Fetch follower/following counts for a user
export async function fetchFollowCounts(userId: string): Promise<{ followers: number; following: number }> {
  const [{ count: followers }, { count: following }] = await Promise.all([
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', userId),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId),
  ])
  return { followers: followers ?? 0, following: following ?? 0 }
}

// Other users' profiles are read from public_profiles (public fields of completed
// profiles only — birth dates stay private); only a user's own row is read from
// profiles directly.

// Fetch a single user's profile with follow status relative to currentUserId
export async function fetchUserProfile(
  targetUserId: string,
  currentUserId: string
): Promise<{ id: string; username: string; display_name: string | null; primary_zodaic_sign_id: number | null; isFollowing: boolean; followers: number; following: number } | null> {
  const [{ data: profile }, { data: follows }, followCounts] = await Promise.all([
    supabase.from('public_profiles').select('id, username, display_name, primary_zodaic_sign_id').eq('id', targetUserId).maybeSingle(),
    supabase.from('follows').select('following_id').eq('follower_id', currentUserId).eq('following_id', targetUserId),
    fetchFollowCounts(targetUserId),
  ])
  if (!profile) return null
  return { ...profile, isFollowing: (follows ?? []).length > 0, ...followCounts }
}

// Fetch all users except current user, with follow status
export async function fetchUsers(currentUserId: string): Promise<{ id: string; username: string; display_name: string | null; primary_zodaic_sign_id: number | null; isFollowing: boolean }[]> {
  const [{ data: profiles, error: profilesError }, { data: follows, error: followsError }] = await Promise.all([
    supabase.from('public_profiles').select('id, username, display_name, primary_zodaic_sign_id').neq('id', currentUserId),
    supabase.from('follows').select('following_id').eq('follower_id', currentUserId),
  ])
  if (profilesError) throw profilesError
  if (followsError) throw followsError

  const followingSet = new Set((follows ?? []).map((f) => f.following_id))
  return (profiles ?? []).map((p) => ({ ...p, isFollowing: followingSet.has(p.id) }))
}

// Follow a user
export async function followUser(followerId: string, followingId: string): Promise<void> {
  const { error } = await supabase.from('follows').insert({ follower_id: followerId, following_id: followingId })
  if (error) throw error
}

// Unfollow a user
export async function unfollowUser(followerId: string, followingId: string): Promise<void> {
  const { error } = await supabase.from('follows').delete().eq('follower_id', followerId).eq('following_id', followingId)
  if (error) throw error
}

// ── Sites ──────────────────────────────────────────────────────────────────

export type Site = {
  id: string
  name: string
  url: string
  description: string
  zodaic_sign_id: number
  is_curated: boolean
  is_following?: boolean
}

export async function fetchSites(userId: string, signId?: number): Promise<Site[]> {
  let query = supabase.from('sites').select('*').order('name')
  if (signId) query = query.eq('zodaic_sign_id', signId)
  const { data: sites, error } = await query
  if (error) throw error

  const { data: follows } = await supabase
    .from('user_site_follows')
    .select('site_id')
    .eq('user_id', userId)

  const followedSet = new Set((follows ?? []).map((f) => f.site_id))
  return (sites ?? []).map((s) => ({ ...s, is_following: followedSet.has(s.id) }))
}

export async function fetchFollowedSites(userId: string): Promise<Site[]> {
  const { data: follows, error } = await supabase
    .from('user_site_follows')
    .select('site:sites(*)')
    .eq('user_id', userId)
  if (error) throw error
  return (follows ?? []).map((f: any) => ({ ...f.site, is_following: true }))
}

export async function followSite(userId: string, siteId: string): Promise<void> {
  const { error } = await supabase.from('user_site_follows').insert({ user_id: userId, site_id: siteId })
  if (error) throw error
}

export async function unfollowSite(userId: string, siteId: string): Promise<void> {
  const { error } = await supabase.from('user_site_follows').delete().eq('user_id', userId).eq('site_id', siteId)
  if (error) throw error
}

// Share a horoscope or content affinity
export async function createShare(
  userId: string,
  contentType: Share['content_type'],
  contentId: string,
  message?: string
): Promise<Share> {
  const { data, error } = await supabase
    .from('shares')
    .insert({ user_id: userId, content_type: contentType, content_id: contentId, message })
    .select()
    .single()

  if (error) throw error
  return data as Share
}

// Saves a classified article to the user's feed (as Share to Feed does), unless
// they've already shared it, so classifying the same link twice doesn't post it
// twice. Used by Sites' Ask a columnist and Paste a link, which save automatically.
export async function saveArticleToFeed(userId: string, contentId: string, message: string): Promise<void> {
  const { data: existing, error } = await supabase
    .from('shares')
    .select('id')
    .eq('user_id', userId)
    .eq('content_type', 'sign_reading')
    .eq('content_id', contentId)
    .limit(1)
  if (error) throw error
  if (existing && existing.length > 0) return
  await createShare(userId, 'sign_reading', contentId, message)
}

// Permanently delete the current user's account. Server-side deletion cascades through
// every table referencing profiles/auth.users; signs out locally only after that succeeds.
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account')
  if (error) throw error
  await supabase.auth.signOut()
}
