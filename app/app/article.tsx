import { useState, useEffect, useRef } from 'react'
import { View, Text, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, Dimensions, ActionSheetIOS, Share, Platform } from 'react-native'
import { ScrollView as GHScrollView } from 'react-native-gesture-handler'
import { WebView } from 'react-native-webview'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SIGN_BY_ID, dropThe, toOutletNames } from '@/constants/signs'
import { PERSONA_BY_SIGN_ID, personaCredit } from '@/constants/personas'
import { createShare, generateLens, extractArticle } from '@/lib/api'
import { getOrGenerateSignTake } from '@/lib/signTakes'
import { supabase } from '@/lib/supabase'
import SignDetailModal from '@/components/SignDetailModal'
import VoicePicker from '@/components/VoicePicker'
import { loadFeedSettings, saveFeedSettings } from '@/components/FeedSettings'
import { useSignTakeSharing } from '@/hooks/useSignTakeSharing'

type ReaderContent = {
  title: string
  byline: string
  site_name: string
  blocks: ReaderBlock[]
}

type ReaderBlock =
  | { type: 'h1' | 'h2' | 'h3' | 'p' | 'blockquote'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'divider' }

const AD_IMAGE_PATTERNS = ['doubleclick', 'googlesyndication', 'adserver', 'tracking', 'pixel', 'beacon', 'analytics', '1x1', 'spacer', 'ad.', '/ads/']

const SCREEN_HEIGHT = Dimensions.get('window').height

function isAdImage(src: string): boolean {
  const lower = src.toLowerCase()
  return AD_IMAGE_PATTERNS.some((p) => lower.includes(p))
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
}

function innerText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
}

function parseReaderContent(article: { title: string; byline: string; site_name: string; content: string }): ReaderContent {
  const html = article.content
  const positioned: { pos: number; block: ReaderBlock }[] = []

  // Extract images in document order
  const imgPattern = /<img[^>]+>/gi
  let imgMatch
  while ((imgMatch = imgPattern.exec(html)) !== null) {
    const srcMatch = /src=["']([^"']+)["']/.exec(imgMatch[0])
    const altMatch = /alt=["']([^"']*)["']/.exec(imgMatch[0])
    if (srcMatch && !isAdImage(srcMatch[1])) {
      positioned.push({ pos: imgMatch.index, block: { type: 'image', src: srcMatch[1], alt: altMatch?.[1] ?? '' } })
    }
  }

  // Extract text blocks in document order
  const tagPattern = /<(h[1-6]|p|blockquote|li)[^>]*>([\s\S]*?)<\/\1>/gi
  let match
  while ((match = tagPattern.exec(html)) !== null) {
    const tag = match[1].toLowerCase()
    const text = innerText(match[2])
    if (!text) continue
    let block: ReaderBlock
    if (tag === 'h1') block = { type: 'h1', text }
    else if (tag === 'h2' || tag === 'h3') block = { type: 'h2', text }
    else if (tag === 'h4' || tag === 'h5' || tag === 'h6') block = { type: 'h3', text }
    else if (tag === 'blockquote') block = { type: 'blockquote', text }
    else block = { type: 'p', text }
    positioned.push({ pos: match.index, block })
  }

  positioned.sort((a, b) => a.pos - b.pos)

  return {
    title: article.title,
    byline: article.byline,
    site_name: article.site_name,
    blocks: positioned.map((p) => p.block),
  }
}

export default function ArticleScreen() {
  const { url, contentId, signId, title, description, confidence, characteristics, takeId, takeHeadline, takeBlurb, voice, shared: sharedParam } = useLocalSearchParams<{
    url: string
    contentId: string
    signId: string
    title: string
    description: string
    confidence: string
    characteristics: string
    takeId: string
    takeHeadline: string
    takeBlurb: string
    // Persona to open the Hot Take sheet with on arrival (from Sites' Ask a columnist).
    voice: string
    // '1' when Sites already saved this article to the user's feed.
    shared: string
  }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [webLoading, setWebLoading] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [shared, setShared] = useState(sharedParam === '1')
  const [signModalVisible, setSignModalVisible] = useState(false)
  const [lensVisible, setLensVisible] = useState(false)
  const [lensText, setLensText] = useState<{ intro: string; bullets: string[] } | null>(null)
  const [lensLoading, setLensLoading] = useState(false)
  const lensRef = useRef<boolean>(false)
  const [readerMode, setReaderMode] = useState(false)
  const [readerContent, setReaderContent] = useState<ReaderContent | null>(null)
  const [readerLoading, setReaderLoading] = useState(false)
  const [take, setTake] = useState<{ id: string; headline: string; blurb: string } | null>(
    takeId && takeHeadline && takeBlurb ? { id: takeId as string, headline: takeHeadline as string, blurb: takeBlurb as string } : null
  )
  const [takeSheetVisible, setTakeSheetVisible] = useState(false)
  // "Ask another columnist": any of the 12 personas can take on this article, not just
  // the article's own sign. Takes are stored per (article, sign), so other voices'
  // takes are fetched/generated on demand and cached here for this screen.
  const [voiceSignId, setVoiceSignId] = useState<number | null>(null)
  const [otherVoiceTakes, setOtherVoiceTakes] = useState<Record<number, { id: string; headline: string; blurb: string }>>({})
  const latestVoiceRequest = useRef<number | null>(null)
  const pendingVoices = useRef(new Set<number>())
  const [userSignId, setUserSignId] = useState<number | null>(null)
  const { presentShareOptions, captureView } = useSignTakeSharing()

  // Load sticky reader mode preference on mount
  useEffect(() => {
    loadFeedSettings().then((s) => { if (s.readerMode) activateReaderMode() })
    // Mount-only: applies the saved preference once, not on every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sign = signId ? SIGN_BY_ID[parseInt(signId)] : null
  const persona = signId ? PERSONA_BY_SIGN_ID[parseInt(signId)] : undefined
  const confidencePct = confidence ? Math.round(parseFloat(confidence) * 100) : null

  // The take sheet shows whichever voice is selected; it opens on the article's own sign.
  const shownSignId = voiceSignId ?? sign?.id ?? null
  const shownSign = shownSignId ? SIGN_BY_ID[shownSignId] : null
  const shownPersona = shownSignId ? PERSONA_BY_SIGN_ID[shownSignId] : undefined
  const shownTake = shownSignId === sign?.id ? take : shownSignId ? otherVoiceTakes[shownSignId] ?? null : null

  function openTakeSheet() {
    setVoiceSignId(null)
    setTakeSheetVisible(true)
  }

  // The user's own sign, so the voice picker can mark it and list it early.
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      supabase.from('profiles').select('primary_zodaic_sign_id').eq('id', user.id).single()
        .then(({ data }) => setUserSignId(data?.primary_zodaic_sign_id ?? null))
    })
  }, [])

  // Arriving from "Ask a columnist": open the Hot Take sheet on the asked persona.
  useEffect(() => {
    const id = voice ? parseInt(voice as string) : NaN
    if (!contentId || !Number.isInteger(id)) return
    selectVoice(id)
    setTakeSheetVisible(true)
    // Keyed on contentId: runs once per article, like the take/lens loaders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentId])

  async function selectVoice(id: number) {
    setVoiceSignId(id)
    if (id === sign?.id || otherVoiceTakes[id] || !contentId || pendingVoices.current.has(id)) return
    latestVoiceRequest.current = id
    pendingVoices.current.add(id)
    try {
      const r = await getOrGenerateSignTake({ content_id: contentId as string, zodaic_sign_id: id })
      setOtherVoiceTakes((prev) => ({ ...prev, [id]: { id: r.id, headline: r.headline, blurb: r.blurb } }))
    } catch {
      Alert.alert('Error', `Couldn't get ${PERSONA_BY_SIGN_ID[id]?.displayName ?? 'that columnist'}'s take. Try again.`)
      // Fall back to the article's own voice, unless the user already moved on.
      if (latestVoiceRequest.current === id) setVoiceSignId(null)
    } finally {
      pendingVoices.current.delete(id)
    }
  }

  // Start fetching the lens in the background as soon as the screen mounts
  useEffect(() => {
    if (!contentId || !url || !signId) return
    let cancelled = false
    async function prefetch() {
      try {
        const parsed = characteristics ? JSON.parse(characteristics as string) : []
        const text = await generateLens({
          content_id: contentId as string,
          url: url as string,
          zodaic_sign_id: parseInt(signId as string),
          title: title as string | undefined,
          characteristics: parsed,
        })
        if (!cancelled) {
          lensRef.current = true
          setLensText(outletLens(text))
        }
      } catch {
        // silent — user can retry by tapping the button
      }
    }
    prefetch()
    return () => { cancelled = true }
    // Keyed on contentId: the other route params are fixed for a given article.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentId])

  // Fetch/generate a sign take for this article if it wasn't already handed to us via
  // nav params (Takes and take-shares already know it; every other entry point doesn't).
  useEffect(() => {
    if (!contentId || !signId || (takeId && takeHeadline && takeBlurb)) return
    getOrGenerateSignTake({ content_id: contentId as string, zodaic_sign_id: parseInt(signId as string) })
      .then((r) => setTake({ id: r.id, headline: r.headline, blurb: r.blurb }))
      .catch(() => {})
    // Keyed on contentId: the other route params are fixed for a given article.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentId])

  async function handleLensOpen() {
    setLensVisible(true)
    if (lensRef.current) return
    setLensLoading(true)
    try {
      const parsed = characteristics ? JSON.parse(characteristics as string) : []
      const result = await generateLens({
        content_id: contentId as string,
        url: url as string,
        zodaic_sign_id: parseInt(signId as string),
        title: title as string | undefined,
        characteristics: parsed,
      })
      lensRef.current = true
      setLensText(outletLens(result))
    } catch {
      Alert.alert('Error', 'Could not generate lens. Try again.')
      setLensVisible(false)
    } finally {
      setLensLoading(false)
    }
  }

  async function activateReaderMode() {
    if (readerContent) { setReaderMode(true); return }
    setReaderLoading(true)
    try {
      const article = await extractArticle(url as string)
      setReaderContent(parseReaderContent(article))
      setReaderMode(true)
    } catch {
      Alert.alert('Reader Mode', 'Could not extract this article. It may require a subscription or block automated access.')
    } finally {
      setReaderLoading(false)
    }
  }

  async function toggleReaderMode() {
    const settings = await loadFeedSettings()
    if (readerMode) {
      setReaderMode(false)
      await saveFeedSettings({ ...settings, readerMode: false })
    } else {
      await saveFeedSettings({ ...settings, readerMode: true })
      await activateReaderMode()
    }
  }

  async function handleShare() {
    if (!contentId || shared) return
    setSharing(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not logged in')
      await createShare(user.id, 'sign_reading', contentId, `${title}, filed under ${sign?.name}.`)
      setShared(true)
    } catch {
      Alert.alert('Error', 'Could not share this article.')
    } finally {
      setSharing(false)
    }
  }

  async function handleShareLink() {
    try {
      // iOS shares `url` and `message` as separate items, and most targets
      // (Messages, Notes, Mail) paste both — so the link must not also be in the
      // message there, or it appears twice. Android ignores `url`, so it needs the
      // link in the message text.
      await Share.share(
        Platform.OS === 'ios'
          ? { url: url as string, message: (title as string) || undefined }
          : { message: title ? `${title}\n${url}` : (url as string) }
      )
    } catch {}
  }

  function handleSharePress() {
    ActionSheetIOS.showActionSheetWithOptions(
      { options: ['Share to Feed', 'Share Link', 'Cancel'], cancelButtonIndex: 2 },
      (index) => {
        if (index === 0) handleShare()
        else if (index === 1) handleShareLink()
      }
    )
  }

  return (
    <>
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Sign header bar */}
      <View style={[styles.header, sign ? { borderBottomColor: sign.color } : {}]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>

        {sign && (
          <TouchableOpacity style={styles.signInfo} onPress={() => setSignModalVisible(true)}>
            <Text style={styles.signSymbol}>{sign.symbol}</Text>
            <View>
              <Text style={[styles.signName, { color: sign.color }]}>{sign.name} ›</Text>
              {confidencePct && (
                <Text style={styles.signConfidence}>{confidencePct}% match</Text>
              )}
            </View>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.readerButton, readerMode && styles.readerButtonActive]}
          onPress={toggleReaderMode}
          disabled={readerLoading}
          accessibilityRole="button"
          accessibilityLabel={readerMode ? 'Turn off reader mode' : 'Turn on reader mode'}
        >
          {/* Open book = reader mode (Edge/Chrome convention). "Aa" read as text size;
              in Safari it opens a page-options menu rather than toggling Reader. */}
          <Text style={readerLoading ? [styles.readerButtonText, readerMode && styles.readerButtonTextActive] : styles.readerButtonIcon}>
            {readerLoading ? '…' : '📖'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.shareButton, shared && styles.shareButtonDone]}
          onPress={handleSharePress}
          disabled={sharing || !contentId}
        >
          <Text style={styles.shareButtonText}>
            {shared ? '✓' : sharing ? '...' : '↑'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Article title + lens/take buttons */}
      {title ? (
        <View style={styles.titleBar}>
          <Text style={styles.titleText} numberOfLines={2}>{title}</Text>
          <View style={styles.titleBarButtons}>
            {sign && contentId && (
              <TouchableOpacity style={[styles.lensButton, { borderColor: sign.color }]} onPress={handleLensOpen}>
                <Text style={styles.lensButtonSymbol}>{sign.symbol}</Text>
                <Text style={[styles.lensButtonText, { color: sign.color }]}>Editor's Note</Text>
              </TouchableOpacity>
            )}
            {take && sign && (
              <TouchableOpacity style={[styles.lensButton, { borderColor: sign.color }]} onPress={openTakeSheet}>
                <Text style={styles.lensButtonSymbol}>{persona?.avatar ?? sign.symbol}</Text>
                <Text style={[styles.lensButtonText, { color: sign.color }]}>{persona?.displayName ?? dropThe(sign.name)}'s Hot Take</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : null}

      {/* WebView / Reader Mode */}
      {url ? (
        readerMode && readerContent ? (
          <ScrollView style={styles.readerScroll} contentContainerStyle={styles.readerContent}>
            {readerContent.site_name ? <Text style={styles.readerSite}>{readerContent.site_name}</Text> : null}
            <Text style={styles.readerTitle}>{readerContent.title}</Text>
            {readerContent.byline ? <Text style={styles.readerByline}>{readerContent.byline}</Text> : null}
            {readerContent.blocks.map((block, i) => {
              if (block.type === 'divider') return <View key={i} style={styles.readerDivider} />
              if (block.type === 'image') return (
                <Image
                  key={i}
                  source={{ uri: block.src }}
                  style={styles.readerImage}
                  resizeMode="cover"
                  accessibilityLabel={block.alt}
                />
              )
              if (block.type === 'h1') return <Text key={i} style={styles.readerH1}>{block.text}</Text>
              if (block.type === 'h2') return <Text key={i} style={styles.readerH2}>{block.text}</Text>
              if (block.type === 'h3') return <Text key={i} style={styles.readerH3}>{block.text}</Text>
              if (block.type === 'blockquote') return <View key={i} style={[styles.readerBlockquote, { borderLeftColor: sign?.color ?? '#9b59b6' }]}><Text style={styles.readerBlockquoteText}>{block.text}</Text></View>
              return <Text key={i} style={styles.readerParagraph}>{block.text}</Text>
            })}
          </ScrollView>
        ) : (
          <>
            {webLoading && (
              <View style={styles.webLoading}>
                <ActivityIndicator color="#9b59b6" size="large" />
              </View>
            )}
            <WebView
              source={{ uri: url }}
              style={styles.webview}
              onLoadStart={() => setWebLoading(true)}
              onLoadEnd={() => setWebLoading(false)}
            />
          </>
        )
      ) : (
        <View style={styles.noUrl}>
          <Text style={styles.noUrlText}>No URL available for this article.</Text>
        </View>
      )}
    </View>

      {lensVisible && (
        <View style={StyleSheet.absoluteFillObject}>
        <TouchableOpacity style={styles.lensBackdrop} activeOpacity={1} onPress={() => setLensVisible(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}}>
            <View style={[styles.lensSheet, { maxHeight: SCREEN_HEIGHT - insets.top - 40 }, sign ? { borderTopColor: sign.color } : {}]}>
              <View style={styles.lensSheetHeader}>
                <Text style={styles.lensSheetSymbol}>{sign?.symbol}</Text>
                <Text style={[styles.lensSheetTitle, { color: sign?.color ?? '#9b59b6' }]}>
                  {sign ? `${sign.name} · Editor's Note` : ''}
                </Text>
              </View>
              {lensLoading || !lensText ? (
                <View style={styles.lensSpinner}>
                  <ActivityIndicator color={sign?.color ?? '#9b59b6'} />
                  <Text style={styles.lensSpinnerText}>Generating your lens reading…</Text>
                </View>
              ) : (
                <GHScrollView
                  style={[styles.lensScroll, { maxHeight: SCREEN_HEIGHT - insets.top - 300 }]}
                  showsVerticalScrollIndicator
                >
                  {description ? <Text style={styles.lensArticleSummary}>{description}</Text> : null}
                  <Text style={styles.lensIntro}>{lensText.intro}</Text>
                  <View style={styles.lensBullets}>
                    {lensText.bullets.map((b, i) => (
                      <View key={i} style={styles.lensBulletRow}>
                        <Text style={[styles.lensBulletDot, { color: sign?.color ?? '#9b59b6' }]}>•</Text>
                        <Text style={styles.lensBulletText}>{b}</Text>
                      </View>
                    ))}
                  </View>
                </GHScrollView>
              )}
              <TouchableOpacity
                style={[styles.lensDoneButton, { backgroundColor: sign?.color ?? '#9b59b6' }, !lensText && styles.lensDoneButtonDisabled]}
                disabled={!lensText}
                onPress={() => lensText && presentShareOptions(
                  {
                    headline: sign ? `${sign.name} · Editor's Note` : "Editor's Note",
                    summary: description || undefined,
                    body: lensText.intro + '\n\n' + lensText.bullets.map((b) => `• ${b}`).join('\n'),
                    url: url as string,
                  },
                  sign ?? undefined,
                  persona
                )}
              >
                <Text style={styles.lensDoneText}>Share</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.takeSheetCloseButton}
                onPress={() => setLensVisible(false)}
              >
                <Text style={styles.takeSheetCloseText}>Done</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
        </View>
      )}

      {takeSheetVisible && (take || voiceSignId) && (
        <View style={StyleSheet.absoluteFillObject}>
        <TouchableOpacity style={styles.lensBackdrop} activeOpacity={1} onPress={() => setTakeSheetVisible(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}}>
            <View style={[styles.lensSheet, { maxHeight: SCREEN_HEIGHT - insets.top - 40 }, shownSign ? { borderTopColor: shownSign.color } : {}]}>
              <View style={styles.lensSheetHeader}>
                <Text style={styles.lensSheetSymbol}>{shownPersona?.avatar ?? shownSign?.symbol}</Text>
                <View style={styles.takeSheetTitleBlock}>
                  <Text style={[styles.lensSheetTitle, { color: shownSign?.color ?? '#9b59b6' }]}>
                    {shownPersona?.fullName ?? (shownSign ? dropThe(shownSign.name) : '')}
                  </Text>
                  {shownPersona && shownSign ? <Text style={styles.takeSheetCredit}>{personaCredit(shownSign)}</Text> : null}
                </View>
              </View>
              {!shownTake ? (
                <View style={styles.lensSpinner}>
                  <ActivityIndicator color={shownSign?.color ?? '#9b59b6'} />
                  <Text style={styles.lensSpinnerText}>{shownPersona?.displayName ?? 'This columnist'} is reading the article…</Text>
                </View>
              ) : (
                <GHScrollView
                  style={[styles.lensScroll, { maxHeight: SCREEN_HEIGHT - insets.top - 380 }]}
                  showsVerticalScrollIndicator
                >
                  <Text style={styles.lensIntro}>{shownTake.headline}</Text>
                  <Text style={styles.takeSheetBlurb}>{shownTake.blurb}</Text>
                </GHScrollView>
              )}

              <Text style={styles.voicePickerLabel}>Ask another columnist</Text>
              <VoicePicker
                selectedId={shownSignId}
                onSelect={selectVoice}
                userSignId={userSignId}
                leadingIds={sign ? [sign.id] : []}
                ScrollComponent={GHScrollView}
              />

              <TouchableOpacity
                style={[styles.lensDoneButton, { backgroundColor: shownSign?.color ?? '#9b59b6' }, !shownTake && styles.lensDoneButtonDisabled]}
                disabled={!shownTake}
                onPress={() => shownTake && presentShareOptions(
                  { id: shownTake.id, headline: shownTake.headline, body: shownTake.blurb, url: url as string },
                  shownSign ?? undefined,
                  shownPersona
                )}
              >
                <Text style={styles.lensDoneText}>Share</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.takeSheetCloseButton}
                onPress={() => setTakeSheetVisible(false)}
              >
                <Text style={styles.takeSheetCloseText}>Done</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
        </View>
      )}
      <SignDetailModal inline signId={signModalVisible ? sign?.id ?? null : null} onClose={() => setSignModalVisible(false)} />
      {captureView}
    </>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 2, borderBottomColor: '#9b59b6',
    backgroundColor: '#0d0d1a',
  },
  backButton: { paddingRight: 12 },
  backText: { color: '#9b59b6', fontSize: 15, fontWeight: '600' },
  signInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  signSymbol: { fontSize: 24 },
  signName: { fontSize: 13, fontWeight: '800' },
  signConfidence: { color: '#555', fontSize: 11 },
  readerButton: {
    borderRadius: 20, width: 36, height: 36,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: '#2a2a3e', marginRight: 4,
  },
  readerButtonText: { color: '#555', fontSize: 13, fontWeight: '800' },
  readerButtonTextActive: { color: '#fff' },
  // Same purple as the Share button whatever the sign, so "on" always looks the same.
  readerButtonActive: { backgroundColor: '#9b59b6', borderColor: '#9b59b6' },
  readerButtonIcon: { fontSize: 17 },
  shareButton: {
    backgroundColor: '#9b59b6', borderRadius: 20,
    width: 36, height: 36, justifyContent: 'center', alignItems: 'center',
  },
  shareButtonDone: { backgroundColor: '#2ecc71' },
  shareButtonText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  titleBar: { backgroundColor: '#1a1a2e', paddingHorizontal: 16, paddingVertical: 10 },
  titleText: { color: '#ddd', fontSize: 13, lineHeight: 19 },
  titleBarButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  webview: { flex: 1 },
  webLoading: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0d0d1a', zIndex: 10 },
  noUrl: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  noUrlText: { color: '#555', fontSize: 15 },
  readerScroll: { flex: 1, backgroundColor: '#0d0d1a' },
  readerContent: { padding: 20, paddingBottom: 60 },
  readerSite: { color: '#555', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 },
  readerTitle: { color: '#fff', fontSize: 24, fontWeight: '800', lineHeight: 32, marginBottom: 10 },
  readerByline: { color: '#666', fontSize: 13, marginBottom: 20, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: '#1a1a2e' },
  readerH1: { color: '#fff', fontSize: 22, fontWeight: '800', lineHeight: 30, marginTop: 24, marginBottom: 10 },
  readerH2: { color: '#fff', fontSize: 19, fontWeight: '700', lineHeight: 26, marginTop: 20, marginBottom: 8 },
  readerH3: { color: '#eee', fontSize: 16, fontWeight: '700', lineHeight: 24, marginTop: 16, marginBottom: 6 },
  readerParagraph: { color: '#ccc', fontSize: 17, lineHeight: 28, marginBottom: 16 },
  readerBlockquote: { borderLeftWidth: 3, paddingLeft: 14, marginVertical: 16 },
  readerBlockquoteText: { color: '#aaa', fontSize: 16, lineHeight: 26, fontStyle: 'italic' },
  readerImage: { width: '100%', height: 220, borderRadius: 10, marginVertical: 16, backgroundColor: '#1a1a2e' },
  readerDivider: { height: 1, backgroundColor: '#1a1a2e', marginVertical: 20 },
  lensButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 7, paddingHorizontal: 12,
    borderRadius: 20, borderWidth: 1, alignSelf: 'flex-start',
  },
  lensButtonSymbol: { fontSize: 14 },
  lensButtonText: { fontSize: 12, fontWeight: '700' },
  takeSheetBlurb: { color: '#bbb', fontSize: 14, lineHeight: 21, marginTop: 4 },
  takeSheetCloseButton: { alignItems: 'center', marginTop: 12, paddingVertical: 6 },
  takeSheetCloseText: { color: '#888', fontWeight: '600', fontSize: 13 },
  lensBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  lensSheet: {
    backgroundColor: '#1a1a2e', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 24, paddingBottom: 48, borderTopWidth: 3,
    overflow: 'hidden',
  },
  lensSheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  lensSheetSymbol: { fontSize: 28 },
  lensSheetTitle: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  takeSheetTitleBlock: { flexShrink: 1 },
  takeSheetCredit: { color: '#888', fontSize: 12, marginTop: 2 },
  voicePickerLabel: { color: '#888', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  lensSpinner: { alignItems: 'center', paddingVertical: 32, gap: 12 },
  lensSpinnerText: { color: '#555', fontSize: 13 },
  lensScroll: { flexGrow: 0, flexShrink: 1 },
  lensArticleSummary: {
    color: '#999', fontSize: 13, lineHeight: 20, fontStyle: 'italic',
    marginBottom: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  lensIntro: { color: '#ddd', fontSize: 15, lineHeight: 24, marginBottom: 16 },
  lensBullets: { gap: 12 },
  lensBulletRow: { flexDirection: 'row', gap: 10 },
  lensBulletDot: { fontSize: 16, lineHeight: 24, fontWeight: '800' },
  lensBulletText: { flex: 1, color: '#bbb', fontSize: 14, lineHeight: 22 },
  lensDoneButton: { borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 24 },
  lensDoneButtonDisabled: { opacity: 0.5 },
  lensDoneText: { color: '#fff', fontWeight: '700', fontSize: 15 },
})

// Lens readings are written with the original sign names; show outlet names.
function outletLens(lens: { intro: string; bullets: string[] }): { intro: string; bullets: string[] } {
  return { intro: toOutletNames(lens.intro), bullets: lens.bullets.map(toOutletNames) }
}
