import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity, Platform, Button, Modal, Pressable } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import * as Clipboard from 'expo-clipboard'

type BetDoc = {
  id: string
  amount?: number
  createdAt?: any
  gameId?: string
  gameName?: string
  gamecode?: string
  mobile?: string
  open?: boolean
  close?: boolean
  resultstatus?: string
  userId?: string
  username?: string
  [key: string]: any
}

type BetDisplay = {
  id: string
  bet: BetDoc
  userName?: string
  userPhone?: string
  userWallet?: number
  gameName?: string
}

export default function TodaysBetHistory() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])

  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'all'|'complete'|'pending'|'winner'|'looser'>('all')
  const [showFilterModal, setShowFilterModal] = useState(false)
  const [bets, setBets] = useState<BetDisplay[]>([])
  const [feedback, setFeedback] = useState<string | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date()
    // normalize to local midnight
    d.setHours(0, 0, 0, 0)
    return d
  })

  const gameNameCache = useMemo(() => new Map<string, string>(), [])

  const toDate = (createdAt: any): Date | undefined => {
    if (!createdAt) return undefined
    try {
      if (typeof createdAt?.toDate === 'function') return createdAt.toDate()
      if (typeof createdAt?.seconds === 'number') return new Date(createdAt.seconds * 1000)
      if (typeof createdAt === 'number') return new Date(createdAt)
      const d = new Date(createdAt)
      return isNaN(d.getTime()) ? undefined : d
    } catch {
      return undefined
    }
  }

  const formatDateTime = (createdAt: any) => {
    const d = toDate(createdAt)
    if (!d) return ''
    return d.toLocaleString()
  }

  const formatDateOnly = (createdAt: any) => {
    const d = toDate(createdAt)
    if (!d) return ''
    return d.toLocaleDateString()
  }

  const formatTimeOnly = (createdAt: any) => {
    const d = toDate(createdAt)
    if (!d) return ''
    return d.toLocaleTimeString()
  }

  const formatCurrency = (v: any) => {
    if (v === undefined || v === null || v === '') return ''
    const n = Number(v)
    if (isNaN(n)) return String(v)
    return `₹${n.toLocaleString('en-IN')}`
  }

  // compute IST day bounds (UTC ms) for a given local selectedDate
  const computeIstBounds = (d: Date) => {
    // Treat the provided date's Y/M/D as the IST date to query.
    // Compute UTC ms for IST midnight of that IST date.
    // IST = UTC + 5:30
    const istOffset = 5.5 * 60 * 60 * 1000
    const year = d.getFullYear()
    const month = d.getMonth()
    const day = d.getDate()
    const midnightUtcMs = Date.UTC(year, month, day, 0, 0, 0)
    const startUtcMs = midnightUtcMs - istOffset
    const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000
    return { start: new Date(startUtcMs), end: new Date(endUtcMs) }
  }

  const fmtDateInput = (d: Date) => {
    return d.toLocaleDateString()
  }

  const fetchBetsForDate = useCallback(async (q: string, d: Date) => {
    setFeedback(null)
    setLoading(true)
    try {
      const { start, end } = computeIstBounds(d)
      const limit = q ? 200 : 200
      const snap = await db().collection('users').get()
      const userDocs = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))

      const flatBets: BetDisplay[] = []

      const qclean = (q || '').replace(/\D/g, '')

      await Promise.all(userDocs.map(async (u: any) => {
        try {
          const betsSnap = await db().collection('users').doc(u.id).collection('userbets')
            .where('createdAt', '>=', start).where('createdAt', '<', end).orderBy('createdAt', 'desc').get()

          const userBets: BetDoc[] = betsSnap.docs.map(b => ({ id: b.id, ...(b.data() as any) }))

          userBets.forEach((b) => {
            if (qclean) {
              const userPhoneNorm = String(u.phone ?? '').replace(/\D/g, '')
              const betMobileNorm = String(b.mobile ?? '').replace(/\D/g, '')
              if (!userPhoneNorm.includes(qclean) && !betMobileNorm.includes(qclean)) return
            }
            flatBets.push({ id: `${u.id}_${b.id}`, bet: b, userName: u.name, userPhone: u.phone, userWallet: typeof u.wallet === 'number' ? u.wallet : Number(u.wallet ?? 0), gameName: b.gameName })
          })
        } catch (e) {
          // ignore per-user failures
        }
      }))

      // Resolve missing game names
      const missingGameIds = new Set<string>()
      flatBets.forEach(fd => {
        const gid = fd.bet.gameId
        if (gid && !fd.gameName && !gameNameCache.has(gid)) missingGameIds.add(gid)
      })

      if (missingGameIds.size > 0) {
        await Promise.all(Array.from(missingGameIds).map(async (gid) => {
          try {
            const gdoc = await db().collection('games').doc(String(gid)).get()
            const gname = gdoc.exists ? (gdoc.data() as any)?.name : undefined
            if (gname) gameNameCache.set(gid, gname)
          } catch {
            // ignore
          }
        }))
      }

      const enriched = flatBets.map(fd => ({ ...fd, gameName: fd.gameName ?? (fd.bet.gameId ? gameNameCache.get(fd.bet.gameId) : undefined) }))

      // Sort newest first by createdAt
      enriched.sort((a, b) => {
        const ta = toDate(a.bet.createdAt)?.getTime() ?? 0
        const tb = toDate(b.bet.createdAt)?.getTime() ?? 0
        return tb - ta
      })

      // Client-side status/winner filtering
      const matchesFilter = (fd: BetDisplay) => {
        if (statusFilter === 'all') return true

        if (statusFilter === 'winner' || statusFilter === 'looser') {
          const boolKeys = ['isWinner','iswinner','is_winner','winner','won']
          for (const k of boolKeys) {
            const v = (fd.bet as any)[k] ?? (fd as any)[k]
            if (v !== undefined && v !== null && v !== '') {
              const isW = Boolean(v)
              return statusFilter === 'winner' ? isW === true : isW === false
            }
          }
          const raw = (fd as any).resultstatus ?? fd.bet.resultstatus ?? ''
          const s = String(raw ?? '').toLowerCase()
          if (!s) return false
          if (statusFilter === 'winner') return s.includes('won') || s.includes('win') || s.includes('paid') || s.includes('success')
          if (statusFilter === 'looser') return s.includes('lost') || s.includes('lose') || s.includes('failed') || s.includes('loss')
          return false
        }

        const raw = (fd as any).resultstatus ?? fd.bet.resultstatus ?? ''
        const s = String(raw ?? '').toLowerCase()
        if (!s) return false
        if (statusFilter === 'pending') return s.includes('pending')
        if (statusFilter === 'complete') return s.includes('complete') || s.includes('won') || s.includes('win') || s.includes('paid') || s.includes('success')
        return true
      }

      const filtered = enriched.filter(matchesFilter)
      setBets(filtered)
    } catch (e: any) {
      setFeedback(e?.message || 'Failed to load bets')
    } finally {
      setLoading(false)
    }
  }, [gameNameCache, statusFilter])

  useEffect(() => { fetchBetsForDate('', selectedDate) }, [fetchBetsForDate, selectedDate])

  useEffect(() => {
    const t = setTimeout(() => { fetchBetsForDate(search, selectedDate) }, 300)
    return () => clearTimeout(t)
  }, [search, fetchBetsForDate, selectedDate])

  const renderBet = (item: BetDisplay) => {
    const bet = item.bet
    const getWinnerInfo = () => {
      const boolKeys = ['isWinner','iswinner','is_winner','winner','won']
      let isW = undefined as boolean | undefined
      for (const k of boolKeys) {
        if ((bet as any)[k] !== undefined && (bet as any)[k] !== null) { isW = Boolean((bet as any)[k]); break }
      }
      if (isW === undefined) {
        const rs = String(bet.resultstatus ?? '').toLowerCase()
        if (rs) isW = rs === 'won' || rs === 'win' || rs === 'winner'
      }

      const amtKeys = ['winningAmount','WinningAmmount','winningAmmount','winAmount','wonAmount','wonAmmount','winning_amount']
      let amt: number | undefined = undefined
      for (const k of amtKeys) {
        if ((bet as any)[k] !== undefined && (bet as any)[k] !== null && (bet as any)[k] !== '') { const v = Number((bet as any)[k]); if (!isNaN(v)) { amt = v; break } }
      }

      return { isWinner: Boolean(isW), winningAmount: amt }
    }

    const { isWinner, winningAmount } = getWinnerInfo()
    const statusRaw = (item as any).resultstatus ?? bet.resultstatus ?? ''
    const statusStr = String(statusRaw ?? '').trim()
    const status = statusStr ? statusStr.toLowerCase() : ''
    const statusDisplay = statusStr ? (statusStr.charAt(0).toUpperCase() + statusStr.slice(1).toLowerCase()) : ''
    const getBalance = (which: 'pre' | 'post') => {
      const keys = which === 'pre'
        ? ['preBalance','prebalance','pre_balance','preBalanceAmount','preBal']
        : ['postBalance','postbalance','post_balance','postBalanceAmount','postBal']
      for (const k of keys) if (bet[k] !== undefined && bet[k] !== null) return Number(bet[k])
      return undefined
    }

    const preBalance = getBalance('pre')
    const postBalance = getBalance('post')
    const gamecode = bet.gamecode || ''
    const numberField1 = `${gamecode}number`
    const numberField2 = `${gamecode}Number`
    const betNumber = bet[numberField1] ?? bet[numberField2] ?? bet.number ?? ''
    const openClose = bet.open ? 'Open' : bet.close ? 'Close' : ''
    const gameType = `${gamecode} ${openClose}`.trim()

    const fmt = () => {
      if ((gamecode || '').toUpperCase() === 'HS') {
        const get = (k: string[]) => { for (const key of k) if (bet[key] !== undefined && bet[key] !== null) return String(bet[key]); return '' }
        if (bet.open) {
          const openDigit = get([`${gamecode}OpenDigitnumber`, `${gamecode}OpenDigitNumber`, `${gamecode}OpenDigit`, 'openDigit', 'openDigitnumber'])
          const closePana = get([`${gamecode}ClosePananumber`, `${gamecode}ClosePanaNumber`, `${gamecode}ClosePana`, 'closePana', 'closePananumber'])
          if (openDigit && closePana) return `${openDigit}-${closePana}`
        }
        if (bet.close) {
          const closeDigit = get([`${gamecode}CloseDigitnumber`, `${gamecode}CloseDigitNumber`, `${gamecode}CloseDigit`, 'closeDigit', 'closeDigitnumber'])
          const openPana = get([`${gamecode}OpenPananumber`, `${gamecode}OpenPanaNumber`, `${gamecode}OpenPana`, 'openPana', 'openPananumber'])
          if (closeDigit && openPana) return `${closeDigit}-${openPana}`
        }
        const sd = get([`${gamecode}SDnumber`, 'SDnumber', 'number'])
        if (sd) return sd
        return String(betNumber || '')
      }

      if ((gamecode || '').toUpperCase() === 'FS') {
        const get = (k: string[]) => { for (const key of k) if (bet[key] !== undefined && bet[key] !== null) return String(bet[key]); return '' }
        const openPana = get([`${gamecode}OpenPananumber`, `${gamecode}OpenPanaNumber`, `${gamecode}OpenPana`, 'openPana', 'FSOpenPananumber', 'FSOpenPana'])
        const closePana = get([`${gamecode}ClosePananumber`, `${gamecode}ClosePanaNumber`, `${gamecode}ClosePana`, 'closePana', 'FSClosePananumber', 'FSClosePana'])
        if (openPana || closePana) return `${openPana || ''}-${closePana || ''}`
        return String(betNumber || '')
      }

      return String(betNumber || '')
    }
    const valueText = fmt()

    return (
      <View style={[styles.betRow, styles.betRowSpacing]} key={item.id}>
        <View style={{ flex: 1 }}>
          <Text style={styles.betAmount}>BidAmount: {Number(bet.amount ?? 0)}</Text>
              {isWinner && winningAmount !== undefined ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                  <MaterialIcons name="arrow-upward" size={20} color="#16a34a" style={{ marginRight: 8 }} />
                  <Text style={styles.wonAmount}>{formatCurrency(winningAmount)}</Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                  <MaterialIcons name="arrow-downward" size={20} color="#ef4444" style={{ marginRight: 8 }} />
                  <Text style={styles.lostAmount}>{formatCurrency(bet.amount ?? 0)}</Text>
                </View>
              )}
          {preBalance !== undefined ? <Text style={styles.betMeta}>PreBalance: {preBalance}</Text> : null}
          {postBalance !== undefined ? <Text style={styles.betMeta}>PostBalance: {postBalance}</Text> : null}
          <Text style={styles.betUser}>{ (item.userName ?? 'Unknown') }</Text>
          <Text style={styles.betDate}>{formatDateOnly(bet.createdAt)}</Text>
          <Text style={styles.betTime}>{formatTimeOnly(bet.createdAt)}</Text>
          <Text style={styles.betGameId}>GameId: {bet.gameId ?? '-'}</Text>
          <Text style={styles.betGame}>Game type: {gameType} ({valueText})</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
            <Text style={styles.betMobile}>Mobile: {bet.mobile ?? item.userPhone ?? '-'}</Text>
            {(bet.mobile ?? item.userPhone) ? (
              <TouchableOpacity onPress={async () => { try { await Clipboard.setStringAsync(String(bet.mobile ?? item.userPhone)); setFeedback('Copied to clipboard'); setTimeout(()=>setFeedback(null),1200) } catch { setFeedback('Copy failed'); setTimeout(()=>setFeedback(null),1200) } }} style={styles.copyIcon} accessibilityLabel="Copy mobile">
                <Text style={styles.copyIconText}>📋</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={styles.betGameName}>Game name: {item.gameName ?? '-'}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {statusDisplay ? (
            <View style={[styles.statusPill, status === 'won' ? styles.statusWon : status === 'lost' || status === 'lost' ? styles.statusLost : status === 'pending' ? styles.statusPending : null]}>
              <Text style={styles.statusPillText}>{statusDisplay}</Text>
            </View>
          ) : null}
          {/* <Text style={styles.wallet}>Wallet: {Number(item.userWallet ?? 0)}</Text> */}
        </View>
      </View>
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="format-list-bulleted" size={20} color="#fff" />
          </View>
          <Text style={styles.title}>TODAYS BET HISTORY</Text>
        </View>
      </View>

      <View style={styles.searchRow}>
        <View style={[styles.search, styles.searchRowInner]}>
          <MaterialIcons name="smartphone" size={18} color={colors.muted} style={{ marginRight: 8 }} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by phone (user or bet)"
            placeholderTextColor={colors.muted}
            style={{ flex: 1, color: colors.text }}
            keyboardType="phone-pad"
            autoCapitalize="none"
          />
            <TouchableOpacity onPress={() => setShowPicker(true)} style={styles.searchAction} accessibilityLabel="Open date picker">
              <MaterialCommunityIcons name="calendar-range" size={18} color="#6d28d9" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowFilterModal(true)} style={[styles.searchAction, { marginLeft: 6 }]} accessibilityLabel="Open status filter">
              <MaterialCommunityIcons name="filter-variant" size={18} color="#6d28d9" />
            </TouchableOpacity>
        </View>
      </View>

        {/* Status Filter Modal */}
        <Modal visible={showFilterModal} transparent animationType="fade" onRequestClose={() => setShowFilterModal(false)}>
          <Pressable style={styles.modalOverlay} onPress={() => setShowFilterModal(false)}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Filter by status</Text>
              <Pressable style={styles.modalOption} onPress={() => { setStatusFilter('all'); setShowFilterModal(false) }}>
                <Text style={styles.modalOptionText}>All</Text>
              </Pressable>
              <Pressable style={styles.modalOption} onPress={() => { setStatusFilter('complete'); setShowFilterModal(false) }}>
                <Text style={styles.modalOptionText}>Complete</Text>
              </Pressable>
              <Pressable style={styles.modalOption} onPress={() => { setStatusFilter('pending'); setShowFilterModal(false) }}>
                <Text style={styles.modalOptionText}>Pending</Text>
              </Pressable>
              <Pressable style={styles.modalOption} onPress={() => { setStatusFilter('winner'); setShowFilterModal(false) }}>
                <Text style={styles.modalOptionText}>Winner</Text>
              </Pressable>
              <Pressable style={styles.modalOption} onPress={() => { setStatusFilter('looser'); setShowFilterModal(false) }}>
                <Text style={styles.modalOptionText}>Looser</Text>
              </Pressable>
            </View>
          </Pressable>
        </Modal>

      {showPicker && (
        <DateTimePicker
          value={selectedDate}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(e, d) => {
            setShowPicker(Platform.OS === 'ios')
            if (d) {
              d.setHours(0,0,0,0)
              setSelectedDate(new Date(d))
            }
          }}
        />
      )}

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />
      ) : (
        <FlatList
          data={bets}
          keyExtractor={b => b.id}
          renderItem={({ item }) => renderBet(item)}
          ListEmptyComponent={<Text style={styles.empty}>{feedback ?? 'No bets found for selected date'}</Text>}
          contentContainerStyle={{ paddingBottom: 24 }}
        />
      )}
    </SafeAreaView>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  search: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  datePickerButton: { padding: 10, borderRadius: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  datePickerText: { color: colors.text },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' },
  modalCard: { width: 280, backgroundColor: '#fff', borderRadius: 10, padding: 12, elevation: 6 },
  modalTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  modalOption: { paddingVertical: 10 },
  modalOptionText: { fontSize: 15 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 14, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  statusPillText: { color: '#111827', fontWeight: '600' },
  statusWon: { backgroundColor: '#d1fae5' },
  statusLost: { backgroundColor: '#fee2e2' },
  statusPending: { backgroundColor: '#fff7ed' },
  wonAmount: { color: '#16a34a', fontWeight: '800' },
  lostAmount: { color: '#ef4444', fontWeight: '800' },
  header: { marginBottom: 12 },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  headerIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  searchRow: { marginBottom: 12 },
  searchRowInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  searchAction: { marginLeft: 8, padding: 6, borderRadius: 8, backgroundColor: 'transparent' },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
  betRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  betAmount: { color: colors.text, fontWeight: '800' },
  betMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  betGame: { color: colors.accent, fontWeight: '900', marginTop: 6 },
  betMobile: { color: colors.text, marginTop: 6 },
  betDate: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 6 },
  betTime: { color: colors.muted, fontSize: 14, marginTop: 2 },
  betGameId: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: 6 },
  betGameName: { color: colors.muted, marginTop: 4 },
  betUser: { color: colors.muted, marginTop: 6, fontWeight: '700' },
  betRowSpacing: { marginBottom: 12 },
  wallet: { color: colors.text, fontWeight: '700' },
  copyIcon: { marginLeft: 8, padding: 4 },
  copyIconText: { fontSize: 16 },
})
