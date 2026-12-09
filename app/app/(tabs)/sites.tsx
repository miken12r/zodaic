import { useState, useCallback, useEffect, useRef } from 'react'
import { View, Text, FlatList, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Modal, TextInput, Alert, KeyboardAvoidingView, Platform, Dimensions, Keyboard } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '@/lib/supabase'
import { fetchSites, followSite, unfollowSite, classifyContent, saveArticleToFeed, askPersona, AskError, AskResult, Site } from '@/lib/api'
import { SIGN_BY_ID, ZODAIC_SIGNS, dropThe } from '@/constants/signs'
import { PERSONA_BY_SIGN_ID, personaCredit } from '@/constants/personas'
import SignDetailModal from '@/components/SignDetailModal'
import VoicePicker from '@/components/VoicePicker'

const SCREEN_HEIGHT = Dimensions.get('window').height

export default function SitesScreen() {
  const insets = useSafeAreaInsets()
  const [userId, setUserId] = useState<string | null>(null)
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(true)
  const [filterSignId, setFilterSignId] = useState<number | null>(null)
  const [showFollowing, setShowFollowing] = useState(false)
  const [selectedSignId, setSelectedSignId] = useState<number | null>(null)
  const [classifyModalVisible, setClassifyModalVisible] = useState(false)
  const [classifyUrl, setClassifyUrl] = useState('')
  const [classifyLoading, setClassifyLoading] = useState(false)
  // "Ask a voice" mode (default) vs. "Paste a link" mode in the + modal.
  const [addMode, setAddMode] = useState<'ask' | 'link'>('ask')
  const [askSignId, setAskSignId] = useState(1)
  const [userSignId, setUserSignId] = useState<number | null>(null)
  const [askQuestion, setAskQuestion] = useState('')
  const [askLoading, setAskLoading] = useState(false)
  const [askResult, setAskResult] = useState<AskResult | null>(null)
  const [openingUrl, setOpeningUrl] = useState<string | null>(null)
  const router = useRouter()
  // Set by Webstrology's Seek/Avoid boxes to open Ask a voice prefilled.
  const { askSignId: askSignParam, askQuery: askQueryParam } = useLocalSearchParams<{ askSignId?: string; askQuery?: string }>()
  // Keeps the profile load from replacing a voice Webstrology picked.
  const askPrefilled = useRef(false)

  useEffect(() => {
    const signId = Number(askSignParam)
    if (!SIGN_BY_ID[signId]) return
    askPrefilled.current = true
    setAddMode('ask')
    setAskSignId(signId)
    setAskQuestion(askQueryParam ?? '')
    setAskResult(null)
    setClassifyModalVisible(true)
    router.setParams({ askSignId: '', askQuery: '' })
  }, [askSignParam, askQueryParam, router])

  useFocusEffect(useCallback(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return
      setUserId(user.id)
      supabase.from('profiles').select('primary_zodaic_sign_id').eq('id', user.id).single()
        .then(({ data: p }) => {
          if (!p?.primary_zodaic_sign_id) return
          setUserSignId(p.primary_zodaic_sign_id)
          if (!askPrefilled.current) setAskSignId(p.primary_zodaic_sign_id)
        })
      const data = await fetchSites(user.id, filterSignId ?? undefined)
      setSites(data)
      setLoading(false)
    })
  }, [filterSignId]))

  async function handleFollow(site: Site) {
    if (!userId) return
    const next = !site.is_following
    setSites((prev) => prev.map((s) => s.id === site.id ? { ...s, is_following: next } : s))
    try {
      if (next) await followSite(userId, site.id)
      else await unfollowSite(userId, site.id)
    } catch {
      setSites((prev) => prev.map((s) => s.id === site.id ? { ...s, is_following: !next } : s))
    }
  }

  function handleSitePress(site: Site) {
    router.push({
      pathname: '/article',
      params: { url: site.url, signId: String(site.zodaic_sign_id), title: site.name },
    })
  }

  // A classified URL opens straight into the article screen — the same view as
  // the News feed, with the {Sign} View / Hot Take sheets and Share to Feed /
  // Share Link. `voice` (from Ask) opens that persona's Hot Take right away.
  // Articles found through Ask a voice or Paste a link are saved to the user's
  // feed automatically; a failed save is logged but doesn't block opening.
  async function openClassified(target: string, voice?: number) {
    const item = await classifyContent(target)
    let saved = false
    if (userId) {
      try {
        await saveArticleToFeed(userId, item.id, `${item.title}, filed under ${SIGN_BY_ID[item.zodaic_sign_id]?.name}.`)
        saved = true
      } catch (e) {
        console.warn('[Sites] auto-save to feed failed', e)
      }
    }
    setClassifyModalVisible(false)
    router.push({
      pathname: '/article',
      params: {
        url: item.url,
        contentId: item.id,
        signId: String(item.zodaic_sign_id),
        title: item.title ?? '',
        description: item.description ?? '',
        confidence: String(item.classification_confidence),
        characteristics: JSON.stringify(item.characteristics ?? []),
        ...(voice ? { voice: String(voice) } : {}),
        ...(saved ? { shared: '1' } : {}),
      },
    })
  }

  async function handleClassify() {
    const target = classifyUrl.trim()
    if (!target || classifyLoading) return
    Keyboard.dismiss()
    setClassifyLoading(true)
    try {
      await openClassified(target)
    } catch {
      Alert.alert('Error', 'Could not classify this URL. Please try another.')
    } finally {
      setClassifyLoading(false)
    }
  }

  async function handleAsk() {
    const question = askQuestion.trim()
    if (question.length < 3 || askLoading) return
    Keyboard.dismiss()
    setAskLoading(true)
    setAskResult(null)
    try {
      setAskResult(await askPersona(question, askSignId))
    } catch (e) {
      Alert.alert('Ask a voice', e instanceof AskError ? e.message : 'Could not search right now. Try again.')
    } finally {
      setAskLoading(false)
    }
  }

  async function handlePickArticle(url: string) {
    if (openingUrl) return
    setOpeningUrl(url)
    try {
      await openClassified(url, askSignId)
    } catch {
      Alert.alert('Error', 'Could not open this article. Try another one.')
    } finally {
      setOpeningUrl(null)
    }
  }

  function handleOpenClassify() {
    askPrefilled.current = false
    setClassifyUrl('')
    setAskQuestion('')
    setAskResult(null)
    setClassifyModalVisible(true)
  }

  const askSign = SIGN_BY_ID[askSignId]
  const askPersonaInfo = PERSONA_BY_SIGN_ID[askSignId]
  const askName = askPersonaInfo?.displayName ?? dropThe(askSign.name)

  const displayed = showFollowing ? sites.filter((s) => s.is_following) : sites

  const renderFixedHeader = () => (
    <>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Sites</Text>
        <TouchableOpacity style={styles.addButton} onPress={handleOpenClassify}>
          <Text style={styles.addButtonText}>+</Text>
        </TouchableOpacity>
      </View>

      {/* Sign filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.signScroll} contentContainerStyle={styles.signScrollContent}>
        <TouchableOpacity
          style={[styles.signPill, !filterSignId && styles.signPillActive]}
          onPress={() => setFilterSignId(null)}
        >
          <Text style={[styles.signPillText, !filterSignId && styles.signPillTextActive]}>All</Text>
        </TouchableOpacity>
        {ZODAIC_SIGNS.map((sign) => (
          <TouchableOpacity
            key={sign.id}
            style={[styles.signPill, filterSignId === sign.id && { backgroundColor: sign.color + '33', borderColor: sign.color }]}
            onPress={() => setFilterSignId(filterSignId === sign.id ? null : sign.id)}
          >
            <Text style={styles.signPillEmoji}>{sign.symbol}</Text>
            <Text style={[styles.signPillText, filterSignId === sign.id && { color: sign.color }]}>
              {sign.name.replace('The ', '')}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Following toggle */}
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleButton, !showFollowing && styles.toggleButtonActive]}
          onPress={() => setShowFollowing(false)}
        >
          <Text style={[styles.toggleText, !showFollowing && styles.toggleTextActive]}>All Sites</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleButton, showFollowing && styles.toggleButtonActive]}
          onPress={() => setShowFollowing(true)}
        >
          <Text style={[styles.toggleText, showFollowing && styles.toggleTextActive]}>Following</Text>
        </TouchableOpacity>
      </View>
    </>
  )

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#9b59b6" size="large" />
      </View>
    )
  }

  return (
    <>
      <View style={styles.screen}>
        <View style={styles.fixedHeader}>{renderFixedHeader()}</View>
        <FlatList
        style={styles.container}
        contentContainerStyle={styles.list}
        data={displayed}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {showFollowing ? 'You haven\'t followed any sites yet.' : 'No sites found.'}
            </Text>
          </View>
        }
        renderItem={({ item: site }) => {
          const sign = SIGN_BY_ID[site.zodaic_sign_id]
          return (
            <TouchableOpacity style={styles.card} onPress={() => handleSitePress(site)} activeOpacity={0.8}>
              <View style={styles.cardHeader}>
                <TouchableOpacity style={styles.signBadge} onPress={() => setSelectedSignId(site.zodaic_sign_id)}>
                  <Text style={[styles.signBadgeText, { color: sign?.color }]}>{sign?.symbol} {sign?.name} ›</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.followButton, site.is_following && styles.followButtonActive]}
                  onPress={() => handleFollow(site)}
                >
                  <Text style={[styles.followButtonText, site.is_following && styles.followButtonTextActive]}>
                    {site.is_following ? 'Following' : 'Follow'}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.siteName}>{site.name}</Text>
              <Text style={styles.siteUrl} numberOfLines={1}>{site.url.replace(/^https?:\/\/(www\.)?/, '')}</Text>
              {site.description ? <Text style={styles.siteDesc} numberOfLines={2}>{site.description}</Text> : null}
            </TouchableOpacity>
          )
        }}
        />
      </View>

      <Modal visible={classifyModalVisible} transparent animationType="slide" onRequestClose={() => setClassifyModalVisible(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setClassifyModalVisible(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}}>
            <View style={[styles.modalSheet, { maxHeight: SCREEN_HEIGHT - insets.top - 40 }]}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>{addMode === 'ask' ? 'Ask a Voice' : 'Classify a Link'}</Text>
                <TouchableOpacity onPress={() => setClassifyModalVisible(false)}>
                  <Text style={styles.closeButtonText}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={styles.modalScrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={styles.toggleRow}>
                  <TouchableOpacity style={[styles.toggleButton, addMode === 'ask' && styles.toggleButtonActive]} onPress={() => setAddMode('ask')}>
                    <Text style={[styles.toggleText, addMode === 'ask' && styles.toggleTextActive]}>Ask a voice</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.toggleButton, addMode === 'link' && styles.toggleButtonActive]} onPress={() => setAddMode('link')}>
                    <Text style={[styles.toggleText, addMode === 'link' && styles.toggleTextActive]}>Paste a link</Text>
                  </TouchableOpacity>
                </View>

                {addMode === 'ask' ? (
                  <>
                    <Text style={styles.subtitle}>Pick a voice and a news topic. They'll find recent stories and weigh in.</Text>
                    <VoicePicker
                      selectedId={askSignId}
                      onSelect={(id) => { setAskSignId(id); setAskResult(null) }}
                      userSignId={userSignId}
                    />
                    <Text style={styles.askCredit}>{askPersonaInfo?.fullName ?? askName} · {personaCredit(askSign)}</Text>
                    <View style={styles.inputRow}>
                      <TextInput
                        style={styles.input}
                        placeholder={`Ask ${askName} about…`}
                        placeholderTextColor="#555"
                        value={askQuestion}
                        onChangeText={setAskQuestion}
                        maxLength={200}
                        returnKeyType="search"
                        onSubmitEditing={handleAsk}
                      />
                      <TouchableOpacity style={[styles.button, { backgroundColor: askSign.color }]} onPress={handleAsk} disabled={askLoading}>
                        <Text style={styles.buttonText}>↗</Text>
                      </TouchableOpacity>
                    </View>

                    {askLoading && (
                      <View style={styles.loadingCard}>
                        <ActivityIndicator color={askSign.color} size="large" />
                        <Text style={[styles.loadingText, { color: askSign.color }]}>{askName} is looking into it…</Text>
                      </View>
                    )}

                    {askResult && askResult.tone === 'declined' && (
                      <View style={styles.askNotice}>
                        <Text style={styles.askNoticeTitle}>{askName} won't weigh in on this one.</Text>
                        {askResult.reason ? <Text style={styles.askNoticeText}>{askResult.reason}</Text> : null}
                      </View>
                    )}

                    {askResult && askResult.tone !== 'declined' && (
                      <>
                        {askResult.tone === 'sensitive' && (
                          <View style={styles.askNotice}>
                            <Text style={styles.askNoticeTitle}>Sensitive topic — {askName} will keep it respectful.</Text>
                          </View>
                        )}
                        {askResult.articles.length === 0 ? (
                          <Text style={styles.askEmpty}>No recent articles found. Try different words.</Text>
                        ) : (
                          <Text style={styles.askPickLabel}>Pick a story for {askName}</Text>
                        )}
                        {askResult.articles.map((a) => (
                          <TouchableOpacity
                            key={a.url}
                            style={[styles.askResult, { borderColor: askSign.color + '55' }]}
                            onPress={() => handlePickArticle(a.url)}
                            disabled={!!openingUrl}
                          >
                            <Text style={styles.askResultTitle} numberOfLines={3}>{a.title}</Text>
                            <View style={styles.askResultMetaRow}>
                              <Text style={styles.askResultMeta} numberOfLines={1}>
                                {a.source}{a.published && a.published !== 'unknown' ? ` · ${a.published}` : ''}
                              </Text>
                              {openingUrl === a.url && <ActivityIndicator size="small" color={askSign.color} />}
                            </View>
                          </TouchableOpacity>
                        ))}
                        <Text style={styles.askRemaining}>{askResult.remaining} questions left today</Text>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <Text style={styles.subtitle}>Paste any link to see which outlet it belongs to.</Text>
                    <View style={styles.inputRow}>
                      <TextInput
                        style={styles.input}
                        placeholder="https://..."
                        placeholderTextColor="#555"
                        value={classifyUrl}
                        onChangeText={setClassifyUrl}
                        autoCapitalize="none"
                        keyboardType="url"
                        returnKeyType="go"
                        onSubmitEditing={handleClassify}
                      />
                      <TouchableOpacity style={styles.button} onPress={handleClassify} disabled={classifyLoading}>
                        <Text style={styles.buttonText}>↗</Text>
                      </TouchableOpacity>
                    </View>

                    {classifyLoading && (
                      <View style={styles.loadingCard}>
                        <ActivityIndicator color="#9b59b6" size="large" />
                        <Text style={styles.loadingText}>Checking the wires...</Text>
                      </View>
                    )}
                  </>
                )}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      <SignDetailModal signId={selectedSignId} onClose={() => setSelectedSignId(null)} />
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0d1a' },
  fixedHeader: { paddingHorizontal: 16, paddingTop: 60, backgroundColor: '#0d0d1a' },
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: '#0d0d1a', justifyContent: 'center', alignItems: 'center' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 28, fontWeight: '800', color: '#fff' },
  addButton: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#9b59b6', justifyContent: 'center', alignItems: 'center',
  },
  addButtonText: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: -2 },
  signScroll: { marginHorizontal: -16, marginBottom: 12 },
  signScrollContent: { paddingHorizontal: 16, gap: 8 },
  signPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
    borderWidth: 1, borderColor: '#2a2a3e', backgroundColor: '#1a1a2e',
  },
  signPillActive: { backgroundColor: '#2a1a3e', borderColor: '#9b59b6' },
  signPillEmoji: { fontSize: 13 },
  signPillText: { color: '#888', fontSize: 12, fontWeight: '600' },
  signPillTextActive: { color: '#9b59b6' },
  toggleRow: { flexDirection: 'row', backgroundColor: '#1a1a2e', borderRadius: 12, padding: 4, marginBottom: 16 },
  toggleButton: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  toggleButtonActive: { backgroundColor: '#9b59b6' },
  toggleText: { color: '#555', fontSize: 13, fontWeight: '700' },
  toggleTextActive: { color: '#fff' },
  card: {
    backgroundColor: '#1a1a2e', borderRadius: 16, padding: 16, marginBottom: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  signBadge: {},
  signBadgeText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  followButton: {
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5,
    borderWidth: 1, borderColor: '#9b59b6',
  },
  followButtonActive: { backgroundColor: '#9b59b6' },
  followButtonText: { color: '#9b59b6', fontSize: 12, fontWeight: '700' },
  followButtonTextActive: { color: '#fff' },
  siteName: { color: '#fff', fontSize: 17, fontWeight: '800', marginBottom: 2 },
  siteUrl: { color: '#555', fontSize: 12, marginBottom: 6 },
  siteDesc: { color: '#888', fontSize: 13, lineHeight: 19 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#555', fontSize: 14, textAlign: 'center' },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#1a1a2e', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 24, paddingBottom: 40, overflow: 'hidden',
  },
  modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  closeButtonText: { color: '#555', fontSize: 18, fontWeight: '700', padding: 4 },
  modalScrollContent: { paddingBottom: 8 },
  subtitle: { color: '#888', fontSize: 15, marginBottom: 20 },
  inputRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  input: {
    flex: 1,
    backgroundColor: '#0d0d1a',
    color: '#fff',
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#2a2a3e',
  },
  button: {
    backgroundColor: '#9b59b6',
    borderRadius: 12,
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  loadingCard: { alignItems: 'center', padding: 40, gap: 16 },
  loadingText: { color: '#9b59b6', fontSize: 15 },
  askCredit: { color: '#888', fontSize: 12, marginTop: 8, marginBottom: 12 },
  askNotice: { backgroundColor: '#2a1a3e', borderRadius: 12, padding: 12, marginBottom: 12 },
  askNoticeTitle: { color: '#ddd', fontSize: 14, fontWeight: '700' },
  askNoticeText: { color: '#aaa', fontSize: 13, marginTop: 4, lineHeight: 19 },
  askEmpty: { color: '#888', fontSize: 14, textAlign: 'center', paddingVertical: 20 },
  askPickLabel: { color: '#888', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  askResult: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  askResultTitle: { color: '#fff', fontSize: 15, fontWeight: '600', lineHeight: 21 },
  askResultMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 8 },
  askResultMeta: { color: '#888', fontSize: 12, flexShrink: 1 },
  askRemaining: { color: '#555', fontSize: 12, textAlign: 'center', marginTop: 8 },
})
