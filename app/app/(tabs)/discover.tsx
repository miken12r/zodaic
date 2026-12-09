import { useState, useCallback, useRef } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, FlatList, Alert } from 'react-native'
import SignDetailModal from '@/components/SignDetailModal'
import UserProfileSheet from '@/components/UserProfileSheet'
import ShareCard from '@/components/ShareCard'
import { createShare, fetchTopUrlsForSign, fetchContentItem, fetchUsers, followUser, unfollowUser, fetchUserShares, getShareRoute, ResolvedShare } from '@/lib/api'
import { ContentItem } from '@/types'
import { SIGN_BY_ID } from '@/constants/signs'
import { supabase } from '@/lib/supabase'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'

export default function DiscoverScreen() {
  const { signId, contentId } = useLocalSearchParams<{ signId?: string; contentId?: string }>()
  const router = useRouter()

  function openArticle(item: ContentItem) {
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
      },
    })
  }

  function handleReadArticle() {
    if (result) openArticle(result)
  }
  const filteredSignId = signId ? parseInt(signId) : null
  const filteredSign = filteredSignId ? SIGN_BY_ID[filteredSignId] : null

  const [sharing, setSharing] = useState(false)
  const [result, setResult] = useState<ContentItem | null>(null)
  const [shared, setShared] = useState(false)
  const [filteredUrls, setFilteredUrls] = useState<ContentItem[]>([])
  const [filteredLoading, setFilteredLoading] = useState(false)
  const [selectedSignId, setSelectedSignId] = useState<number | null>(null)
  const [people, setPeople] = useState<{ id: string; username: string; display_name: string | null; primary_zodaic_sign_id: number | null; isFollowing: boolean }[]>([])
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'classify' | 'people'>('people')
  const [peopleSearch, setPeopleSearch] = useState('')
  const [myShares, setMyShares] = useState<ResolvedShare[]>([])
  const [mySharesLoading, setMySharesLoading] = useState(false)
  const [mySharesError, setMySharesError] = useState<string | null>(null)
  const [peopleError, setPeopleError] = useState<string | null>(null)
  const scrollRef = useRef<ScrollView>(null)

  // Load errors are shown with a Retry rather than left as empty lists: a failed
  // getUser() or query used to look exactly like "no people" / "no shares" (2026-11-12).
  const loadNetworking = useCallback(async () => {
    setPeopleError(null)
    setMySharesError(null)
    setMySharesLoading(true)
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      console.warn('[Networking] getUser failed', userError)
      const message = "Couldn't confirm you're signed in."
      setPeopleError(message)
      setMySharesError(message)
      setMySharesLoading(false)
      return
    }
    setCurrentUserId(user.id)
    fetchUsers(user.id).then(setPeople).catch((e) => {
      console.warn('[Networking] people failed to load', e)
      setPeopleError("Couldn't load people.")
    })
    fetchUserShares(user.id).then(setMyShares).catch((e) => {
      console.warn('[Networking] my feed failed to load', e)
      setMySharesError("Couldn't load your feed.")
    }).finally(() => setMySharesLoading(false))
  }, [])

  useFocusEffect(useCallback(() => {
    loadNetworking()
    if (signId || contentId) setActiveTab('classify')
    if (contentId) {
      fetchContentItem(contentId).then((item) => {
        if (item) {
          setResult(item)
          setShared(false)
          scrollRef.current?.scrollTo({ y: 0, animated: false })
        }
      })
    }
    if (filteredSignId) {
      setFilteredLoading(true)
      fetchTopUrlsForSign(filteredSignId).then((data) => {
        setFilteredUrls(Array.isArray(data) ? data as ContentItem[] : [])
        setFilteredLoading(false)
      }).catch(() => {
        setFilteredUrls([])
        setFilteredLoading(false)
      })
    } else {
      setFilteredUrls([])
    }
  }, [filteredSignId, signId, contentId, loadNetworking]))

  function renderLoadError(message: string) {
    return (
      <View style={styles.loadError}>
        <Text style={styles.loadErrorText}>{message}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={loadNetworking}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    )
  }

  async function handleShare() {
    if (!result) return
    setSharing(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not logged in')
      await createShare(user.id, 'sign_reading', result.id, `${result.title}, filed under ${sign?.name}.`)
      setShared(true)
    } catch {
      Alert.alert('Error', 'Could not share this reading.')
    } finally {
      setSharing(false)
    }
  }

  async function handleFollowToggle(person: typeof people[0]) {
    if (!currentUserId) return
    setTogglingId(person.id)
    try {
      if (person.isFollowing) {
        await unfollowUser(currentUserId, person.id)
      } else {
        await followUser(currentUserId, person.id)
      }
      setPeople((prev) => prev.map((p) => p.id === person.id ? { ...p, isFollowing: !p.isFollowing } : p))
    } finally {
      setTogglingId(null)
    }
  }

  const sign = result ? SIGN_BY_ID[result.zodaic_sign_id] : null

  const filteredPeople = peopleSearch.trim()
    ? people.filter((p) => {
        const q = peopleSearch.toLowerCase()
        return (p.display_name ?? '').toLowerCase().includes(q) || p.username.toLowerCase().includes(q)
      })
    : people

  return (
    <>
    <SignDetailModal signId={selectedSignId} onClose={() => setSelectedSignId(null)} />
    <View style={styles.screen}>
      <View style={styles.fixedHeader}>
        <Text style={styles.title}>Networking</Text>

        {/* Segment control */}
        <View style={styles.segmentControl}>
          <TouchableOpacity
            style={[styles.segment, activeTab === 'people' && styles.segmentActive]}
            onPress={() => setActiveTab('people')}
          >
            <Text style={[styles.segmentText, activeTab === 'people' && styles.segmentTextActive]}>People</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segment, activeTab === 'classify' && styles.segmentActive]}
            onPress={() => setActiveTab('classify')}
          >
            <Text style={[styles.segmentText, activeTab === 'classify' && styles.segmentTextActive]}>My Feed</Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === 'classify' && (
      <ScrollView ref={scrollRef} style={styles.container} contentContainerStyle={styles.content}>
      {!result && !filteredSign && (
        <View style={styles.mySharesSection}>
          <Text style={styles.mySharesTitle}>My Feed</Text>
          {mySharesLoading ? (
            <ActivityIndicator color="#9b59b6" style={{ marginTop: 16 }} />
          ) : mySharesError ? (
            renderLoadError(mySharesError)
          ) : myShares.length === 0 ? (
            <Text style={styles.subtitle}>You haven't shared anything yet — share an article or a Hot Take to see it here.</Text>
          ) : (
            myShares.map((item) => (
              <ShareCard
                key={item.id}
                share={item}
                showAuthor={false}
                onPress={() => {
                  const route = getShareRoute(item)
                  if (route) router.push(route as any)
                }}
                onPressSign={(signId) => setSelectedSignId(signId)}
              />
            ))
          )}
        </View>
      )}

      {result && sign && (
        <View style={[styles.resultCard, { borderColor: sign.color }]}>
          <Text style={styles.resultTitle}>{result.title}</Text>
          <Text style={styles.resultUrl} numberOfLines={1}>{result.url}</Text>

          <View style={styles.divider} />

          <TouchableOpacity onPress={() => setSelectedSignId(sign.id)}>
            <Text style={styles.signSymbol}>{sign.symbol}</Text>
            <Text style={[styles.signName, { color: sign.color }]}>{sign.name} ›</Text>
          </TouchableOpacity>
          <Text style={styles.signAnalog}>Digital {sign.traditional_analog}</Text>
          <Text style={styles.signTagline}>{sign.tagline}</Text>

          <View style={styles.divider} />

          {result.description && (
            <Text style={styles.description}>{result.description}</Text>
          )}

          <View style={styles.confidence}>
            <Text style={styles.confidenceLabel}>Classification confidence</Text>
            <Text style={[styles.confidenceValue, { color: sign.color }]}>
              {Math.round(result.classification_confidence * 100)}%
            </Text>
          </View>

          <View style={styles.traits}>
            {(result.characteristics ?? []).map((c) => (
              <View key={c} style={styles.trait}>
                <Text style={styles.traitText}>{c}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity style={styles.readButton} onPress={handleReadArticle}>
            <Text style={styles.readButtonText}>Read Article →</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.shareButton, shared && styles.shareButtonDone]}
            onPress={handleShare}
            disabled={sharing || shared}
          >
            <Text style={styles.shareButtonText}>
              {shared ? 'Shared to Feed ✓' : sharing ? 'Sharing...' : 'Share to Feed'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {filteredSign && (
        <View style={styles.filteredSection}>
          <View style={styles.filteredHeader}>
            <Text style={[styles.filteredTitle, { color: filteredSign.color }]}>
              {filteredSign.symbol} {filteredSign.name} · Top Sites
            </Text>
            <TouchableOpacity onPress={() => { setResult(null); router.setParams({ signId: '' }) }}>
              <Text style={styles.clearFilter}>✕ Clear</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.filteredSubtitle}>Classified at 70%+ confidence</Text>
          {filteredLoading ? (
            <ActivityIndicator color="#9b59b6" style={{ marginTop: 16 }} />
          ) : filteredUrls.length === 0 ? (
            <Text style={styles.filteredEmpty}>No high-confidence sites found for this sign yet. Classify more URLs!</Text>
          ) : (
            filteredUrls.map((item) => (
              // Opens the article directly, like stories everywhere else; this used to
              // set a result tile above the list that nothing could dismiss.
              <TouchableOpacity key={item.id} style={styles.filteredItem} onPress={() => openArticle(item)}>
                <View style={styles.filteredItemText}>
                  <Text style={styles.filteredItemTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.filteredItemUrl} numberOfLines={1}>{item.url}</Text>
                </View>
                <Text style={[styles.filteredConfidence, { color: filteredSign.color }]}>
                  {Math.round(item.classification_confidence * 100)}%
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>
      )}

      </ScrollView>
      )}

      {activeTab === 'people' && (
        <>
          <View style={styles.fixedSubHeader}>
            <View style={styles.searchRow}>
              <TextInput
                style={styles.searchInput}
                placeholder="Search people..."
                placeholderTextColor="#555"
                value={peopleSearch}
                onChangeText={setPeopleSearch}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {peopleSearch.length > 0 && (
                <TouchableOpacity style={styles.searchClear} onPress={() => setPeopleSearch('')}>
                  <Text style={styles.searchClearText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          <FlatList
            style={styles.container}
            contentContainerStyle={styles.peopleList}
            data={filteredPeople}
            keyExtractor={(person) => person.id}
            ListEmptyComponent={
              peopleError ? renderLoadError(peopleError) : (
                <Text style={styles.peopleEmpty}>
                  {peopleSearch ? 'No users match your search.' : 'No other users yet — invite someone!'}
                </Text>
              )
            }
            renderItem={({ item: person }) => {
              const sign = person.primary_zodaic_sign_id ? SIGN_BY_ID[person.primary_zodaic_sign_id] : null
              return (
                <View style={styles.personRow}>
                  <TouchableOpacity style={styles.personInfo} onPress={() => setSelectedUserId(person.id)}>
                    <Text style={styles.personAvatar}>{sign?.symbol ?? '☽'}</Text>
                    <View>
                      <Text style={styles.personName}>{person.display_name ?? person.username}</Text>
                      {sign && <Text style={[styles.personSign, { color: sign.color }]}>{sign.name}</Text>}
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.followButton, person.isFollowing && styles.followingButton]}
                    onPress={() => handleFollowToggle(person)}
                    disabled={togglingId === person.id}
                  >
                    <Text style={[styles.followButtonText, person.isFollowing && styles.followingButtonText]}>
                      {togglingId === person.id ? '...' : person.isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )
            }}
          />
        </>
      )}
    </View>

    {currentUserId && (
      <UserProfileSheet
        userId={selectedUserId}
        currentUserId={currentUserId}
        onClose={() => setSelectedUserId(null)}
      />
    )}
    </>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0d1a' },
  fixedHeader: { paddingHorizontal: 24, paddingTop: 60, backgroundColor: '#0d0d1a' },
  fixedSubHeader: { paddingHorizontal: 24, paddingTop: 16, backgroundColor: '#0d0d1a' },
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  content: { padding: 24, paddingTop: 12 },
  peopleList: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 32 },
  title: { fontSize: 28, fontWeight: '800', color: '#fff', marginBottom: 16 },
  segmentControl: { flexDirection: 'row', backgroundColor: '#1a1a2e', borderRadius: 12, padding: 4, marginBottom: 8 },
  segment: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  segmentActive: { backgroundColor: '#9b59b6' },
  segmentText: { color: '#555', fontSize: 14, fontWeight: '700' },
  segmentTextActive: { color: '#fff' },
  subtitle: { color: '#888', fontSize: 15, marginBottom: 24, fontStyle: 'italic' },
  mySharesSection: { flex: 1 },
  mySharesTitle: { color: '#888', fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  resultCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    marginBottom: 24,
  },
  resultTitle: { color: '#fff', fontSize: 18, fontWeight: '700', marginBottom: 4 },
  resultUrl: { color: '#666', fontSize: 12, marginBottom: 16 },
  divider: { height: 1, backgroundColor: '#2a2a3e', marginVertical: 16 },
  signSymbol: { fontSize: 40, textAlign: 'center', marginBottom: 8 },
  signName: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  signAnalog: { color: '#888', fontSize: 13, textAlign: 'center', marginBottom: 6 },
  signTagline: { color: '#ccc', fontSize: 14, fontStyle: 'italic', textAlign: 'center' },
  description: { color: '#bbb', fontSize: 14, lineHeight: 22, marginBottom: 16 },
  confidence: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  confidenceLabel: { color: '#666', fontSize: 13 },
  confidenceValue: { fontSize: 16, fontWeight: '700' },
  traits: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  trait: { backgroundColor: '#2a1a3e', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 },
  traitText: { color: '#9b59b6', fontSize: 12 },
  readButton: { borderWidth: 1, borderColor: '#9b59b6', borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 8 },
  readButtonText: { color: '#9b59b6', fontWeight: '700', fontSize: 15 },
  shareButton: { backgroundColor: '#9b59b6', borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 8 },
  shareButtonDone: { backgroundColor: '#2a1a3e' },
  shareButtonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  filteredSection: { marginBottom: 24 },
  filteredHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  filteredTitle: { fontSize: 16, fontWeight: '800' },
  clearFilter: { color: '#555', fontSize: 13 },
  filteredSubtitle: { color: '#555', fontSize: 12, marginBottom: 12 },
  filteredEmpty: { color: '#555', fontSize: 14, fontStyle: 'italic', textAlign: 'center', paddingVertical: 16 },
  filteredItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a1a2e', borderRadius: 12, padding: 12, marginBottom: 8 },
  filteredItemText: { flex: 1 },
  filteredItemTitle: { color: '#ddd', fontSize: 14, fontWeight: '600' },
  filteredItemUrl: { color: '#555', fontSize: 11, marginTop: 2 },
  filteredConfidence: { fontSize: 13, fontWeight: '800', marginLeft: 8 },
  loadError: { alignItems: 'center', paddingVertical: 32, gap: 12 },
  loadErrorText: { color: '#888', fontSize: 14, textAlign: 'center' },
  retryButton: { borderWidth: 1, borderColor: '#9b59b6', borderRadius: 20, paddingHorizontal: 20, paddingVertical: 8 },
  retryButtonText: { color: '#9b59b6', fontSize: 14, fontWeight: '700' },
  peopleEmpty: { color: '#555', fontSize: 14, fontStyle: 'italic', textAlign: 'center', paddingVertical: 32 },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a1a2e', borderRadius: 12, borderWidth: 1, borderColor: '#2a2a3e', marginBottom: 16 },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, padding: 14 },
  searchClear: { paddingHorizontal: 14 },
  searchClearText: { color: '#555', fontSize: 16 },
  personRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a1a2e', borderRadius: 12, padding: 12, marginBottom: 8, gap: 10 },
  personInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  personAvatar: { fontSize: 28 },
  personName: { color: '#ddd', fontSize: 14, fontWeight: '600' },
  personSign: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  followButton: { backgroundColor: '#9b59b6', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 6 },
  followingButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#9b59b6' },
  followButtonText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  followingButtonText: { color: '#9b59b6' },
})
