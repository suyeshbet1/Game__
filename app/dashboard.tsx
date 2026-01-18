import React, { useMemo, useEffect, useState, useRef } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Animated, Dimensions, TouchableWithoutFeedback, RefreshControl } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useThemeColors } from '../theme/colors'
import { useRouter } from 'expo-router'
import { db } from '../firebaseConfig'
import { MaterialCommunityIcons, MaterialIcons, Feather } from '@expo/vector-icons'
import CustomDrawerContent from './components/CustomDrawerContent'

export default function Dashboard() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const router = useRouter()
  const navigation = useNavigation()
  const drawerWidth = Math.round(Dimensions.get('window').width * 0.75)
  const anim = useRef(new Animated.Value(-drawerWidth)).current
  const [drawerOpen, setDrawerOpen] = useState(false)

  const openDrawer = () => {
    setDrawerOpen(true)
    Animated.timing(anim, { toValue: 0, duration: 240, useNativeDriver: true }).start()
  }

  const closeDrawer = () => {
    Animated.timing(anim, { toValue: -drawerWidth, duration: 200, useNativeDriver: true }).start(() => setDrawerOpen(false))
  }

  const navBarColor = '#0b2747' // dark navy like the uploaded UI
  const pillBg = '#f3e8ff'
  const pillText = '#6d28d9'

  const [loading, setLoading] = useState(false)
  const [totalUsers, setTotalUsers] = useState<number | null>(null)
  const [zeroUsers, setZeroUsers] = useState<number | null>(null)
  const [activeUsers, setActiveUsers] = useState<number | null>(null)
  const [totalBalance, setTotalBalance] = useState<number | null>(null)

  const loadStats = async () => {
    setLoading(true)
    try {
      const snap = await db().collection('users').get()
      const docs = snap.docs.map(d => d.data() as any)
      const total = snap.size
      let zero = 0
      let active = 0
      let sum = 0
      for (const u of docs) {
        const w = Number(u.wallet ?? 0)
        if (w > 0) active++
        else zero++
        sum += w
      }
      setTotalUsers(total)
      setZeroUsers(zero)
      setActiveUsers(active)
      setTotalBalance(sum)
    } catch (e) {
      console.error('failed to load dashboard stats', e)
      setTotalUsers(null)
      setZeroUsers(null)
      setActiveUsers(null)
      setTotalBalance(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStats()
    // prefetch today's withdraw stats so pill shows value immediately
    setLoadingWithdrawStats(true)
    loadTodayWithdrawStats()
    // also prefetch withdraw debit stats (gateway + manual) so pill shows combined sum
    setLoadingWithdrawDebit(true)
    loadWithdrawDebitStats().finally(() => setLoadingWithdrawDebit(false))
    // load pending chat messages count for notification badge
    loadPendingMessagesCount()
  }, [])

  const [usersExpanded, setUsersExpanded] = useState(false)
  const [withdrawCreditOpen, setWithdrawCreditOpen] = useState(false)
  const [withdrawDebitOpen, setWithdrawDebitOpen] = useState(false)
  const [todayTotalWithdraw, setTodayTotalWithdraw] = useState<number | null>(null)
  const [todayPendingWithdraw, setTodayPendingWithdraw] = useState<number | null>(null)
  const [todayCompletedWithdraw, setTodayCompletedWithdraw] = useState<number | null>(null)
  const [todayWithdrawAmountSum, setTodayWithdrawAmountSum] = useState<number | null>(0)
  const [loadingWithdrawStats, setLoadingWithdrawStats] = useState(false)
  // Withdraw Debit panel states
  const [withdrawDebitTab, setWithdrawDebitTab] = useState<'gateway' | 'manual'>('gateway')
  const [loadingWithdrawDebit, setLoadingWithdrawDebit] = useState(false)
  const [tdGatewayCount, setTdGatewayCount] = useState<number | null>(null)
  const [tdGatewaySum, setTdGatewaySum] = useState<number | null>(null)
  const [tdManualCount, setTdManualCount] = useState<number | null>(null)
  const [tdManualSum, setTdManualSum] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [pendingMessagesCount, setPendingMessagesCount] = useState<number | null>(null)

  const computeIstBounds = (d: Date) => {
    // Compute UTC start/end that correspond to IST local day for the given date
    // Use the provided date `d` converted to IST date components so this works
    // correctly regardless of device timezone.
    const istOffset = 5.5 * 60 * 60 * 1000
    const asUtcMs = d.getTime()
    const istNow = new Date(asUtcMs + istOffset)
    const year = istNow.getUTCFullYear()
    const month = istNow.getUTCMonth()
    const day = istNow.getUTCDate()
    // midnight UTC for the IST date, then subtract IST offset to get UTC timestamp
    const midnightUtcForIstDate = Date.UTC(year, month, day, 0, 0, 0) - istOffset
    const startUtcMs = midnightUtcForIstDate
    const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000
    return { start: new Date(startUtcMs), end: new Date(endUtcMs) }
  }

  const loadTodayWithdrawStats = async () => {
    // caller should set `loadingWithdrawStats` true before invoking to avoid UI flicker
    try {
      const { start, end } = computeIstBounds(new Date())
      const usersSnap = await db().collection('users').get()
      let total = 0, pending = 0, completed = 0
      let amountSum = 0
      const parseAmount = (v: any) => {
        if (v == null) return 0
        if (typeof v === 'number') return v
        if (typeof v === 'string') {
          const cleaned = v.replace(/[^0-9.-]+/g, '')
          const n = parseFloat(cleaned)
          return Number.isFinite(n) ? n : 0
        }
        return 0
      }
      for (const udoc of usersSnap.docs) {
        try {
          const snaps = await db()
            .collection('users')
            .doc(udoc.id)
            .collection('userWithdrawal')
            .where('createdAt', '>=', start)
            .where('createdAt', '<', end)
            .get()
          for (const ddoc of snaps.docs) {
            total++
            const data = ddoc.data() as any
            const st = String(data?.status || '').toLowerCase()
            if (st === 'pending') pending++
            else if (st === 'completed') completed++
            const raw = data?.amount ?? data?.amountRequested ?? 0
            const a = parseAmount(raw)
            amountSum += a
          }
        } catch (e) {
          // ignore per-user errors
        }
      }
      setTodayTotalWithdraw(total)
      setTodayPendingWithdraw(pending)
      setTodayCompletedWithdraw(completed)
      setTodayWithdrawAmountSum(amountSum)
      console.log('Loaded today withdraw stats:', { total, pending, completed, amountSum })
    } catch (e) {
      // ignore
    } finally {
      setLoadingWithdrawStats(false)
    }
  }

  const toggleWithdrawCredit = () => {
    const opening = !withdrawCreditOpen
    setWithdrawCreditOpen(opening)
    if (opening && !loadingWithdrawStats && todayTotalWithdraw == null && todayPendingWithdraw == null && todayCompletedWithdraw == null) {
      setLoadingWithdrawStats(true)
      loadTodayWithdrawStats()
    }
  }

  const toggleWithdrawDebit = () => {
    const opening = !withdrawDebitOpen
    setWithdrawDebitOpen(opening)
    if (opening) {
      // load debit panel stats when opening (only if not already loaded)
      if (!loadingWithdrawDebit && tdGatewayCount == null && tdGatewaySum == null && tdManualCount == null && tdManualSum == null) {
        setLoadingWithdrawDebit(true)
        loadWithdrawDebitStats().finally(() => setLoadingWithdrawDebit(false))
      }
    }
  }

  const loadPendingMessagesCount = async () => {
    try {
      const usersSnap = await db().collection('users').get()
      let total = 0
      await Promise.all(usersSnap.docs.map(async (udoc:any) => {
        try {
          const q = await db().collection('users').doc(udoc.id).collection('help_admin').where('senderId', '==', udoc.id).where('seen', '==', false).get()
          total += q.size
        } catch (e) {
          // ignore per-user errors
        }
      }))
      setPendingMessagesCount(total)
    } catch (e) {
      console.error('failed to load pending messages count', e)
      setPendingMessagesCount(null)
    }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      setLoadingWithdrawStats(true)
      setLoadingWithdrawDebit(true)
      await Promise.allSettled([loadStats(), loadTodayWithdrawStats(), loadWithdrawDebitStats(), loadPendingMessagesCount()])
    } finally {
      setRefreshing(false)
      setLoadingWithdrawStats(false)
      setLoadingWithdrawDebit(false)
    }
  }

  // Load Withdraw Debit stats (three tabs) for today's IST bounds
  const loadWithdrawDebitStats = async () => {
    try {
      const { start, end } = computeIstBounds(new Date())
      const usersSnap = await db().collection('users').get()

      let gatewayCount = 0
      let gatewaySum = 0
      let manualCount = 0
      let manualSum = 0

      const parseAmount = (v: any) => {
        if (v == null) return 0
        if (typeof v === 'number') return v
        if (typeof v === 'string') {
          const cleaned = v.replace(/[^0-9.-]+/g, '')
          const n = parseFloat(cleaned)
          return Number.isFinite(n) ? n : 0
        }
        return 0
      }

      for (const udoc of usersSnap.docs) {
        try {
          // AddMoneyByGetway: count success transactions and sum amount for today
          const gSnap = await db().collection('users').doc(udoc.id).collection('AddMoneyByGetway').where('paymentstatus', '==', 'success').get()
          for (const gdoc of gSnap.docs) {
            const data = gdoc.data() as any
            let dt: Date | null = null
            if (data?.createdAt && typeof data.createdAt.toDate === 'function') dt = data.createdAt.toDate()
            else if (data?.paymentReceivedDate) {
              const parsed = new Date(String(data.paymentReceivedDate) + (data.paymentReceivedTime ? (' ' + data.paymentReceivedTime) : ''))
              if (!isNaN(parsed.getTime())) dt = parsed
            }
            if (!dt) continue
            if (dt >= start && dt < end) {
              gatewayCount++
              gatewaySum += parseAmount(data?.amount ?? data?.amt ?? 0)
            }
          }

          // manualdeposite: count and sum amount for today
          const mSnap = await db().collection('users').doc(udoc.id).collection('manualdeposite').get()
          for (const mdoc of mSnap.docs) {
            const data = mdoc.data() as any
            let dt: Date | null = null
            if (data?.createdAt && typeof data.createdAt.toDate === 'function') dt = data.createdAt.toDate()
            else if (data?.date) {
              const parsed = new Date(String(data.date) + (data?.time ? (' ' + data.time) : ''))
              if (!isNaN(parsed.getTime())) dt = parsed
            }
            if (!dt) continue
            if (dt >= start && dt < end) {
              manualCount++
              manualSum += parseAmount(data?.amount ?? data?.amt ?? 0)
            }
          }
        } catch (e) {
          // ignore per-user subcollection errors
        }
      }

      setTdGatewayCount(gatewayCount)
      setTdGatewaySum(gatewaySum)
      setTdManualCount(manualCount)
      setTdManualSum(manualSum)
      // also ensure today's completed withdraw count shown in transactions tab uses existing loaded value (loadTodayWithdrawStats sets it)
    } catch (e) {
      console.warn('loadWithdrawDebitStats error', e)
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}> 
      {/* Top app bar */}
      <View style={[styles.appBar, { backgroundColor: navBarColor }]}> 
        <TouchableOpacity style={styles.iconBtn} onPress={openDrawer}>
          <Feather name="menu" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.appBarRight}>
          <TouchableOpacity style={styles.iconWithBadge} onPress={() => router.push('/sections/chat-with-user')}>
            <MaterialCommunityIcons name="bell-outline" size={22} color="#fff" />
            {(pendingMessagesCount && pendingMessagesCount > 0) ? (
              <View style={styles.badge}><Text style={styles.badgeText}>{String(pendingMessagesCount)}</Text></View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('home')}>
            <MaterialIcons name="home" size={22} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn}>
            <MaterialIcons name="power-settings-new" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.contentScroll} contentContainerStyle={{ padding: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[pillText]} />}>
        <Text style={styles.pageTitle}>Dashboard</Text>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardHeaderTitle}>Users</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[styles.pill, { backgroundColor: pillBg, marginRight: 10 }] }>
                <Text style={[styles.pillText, { color: pillText }]}>{totalBalance != null ? `₹${totalBalance}` : '-'}</Text>
              </View>
              <TouchableOpacity onPress={() => setUsersExpanded(v => !v)} style={styles.caretBtn}>
                <MaterialIcons name={usersExpanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={22} color={pillText} />
              </TouchableOpacity>
            </View>
          </View>

          {usersExpanded ? (
            <>
              <View style={styles.statsRowTop}>
                <View style={[styles.smallCard, { marginRight: 12 }] }>
                  <View style={[styles.smallIconWrap, { borderColor: '#6d28d9' }]}>
                    <MaterialCommunityIcons name="account-group" size={28} color="#6d28d9" />
                  </View>
                  <Text style={styles.statNumber}>{totalUsers != null ? String(totalUsers) : '-'}</Text>
                  <Text style={styles.statLabel}>Total Users</Text>
                </View>

                <View style={styles.smallCard}>
                  <View style={[styles.smallIconWrap, { borderColor: '#16a34a' }]}>
                    <MaterialCommunityIcons name="account-check" size={28} color="#16a34a" />
                  </View>
                  <Text style={styles.statNumber}>{activeUsers != null ? String(activeUsers) : '-'}</Text>
                  <Text style={styles.statLabel}>Active Users</Text>
                </View>
              </View>

              <View style={{ height: 12 }} />

              <View style={styles.statsRowBottom}>
                <View style={styles.smallCardFull}>
                  <View style={[styles.smallIconWrap, { borderColor: '#ef4444' }]}>
                    <MaterialCommunityIcons name="account-cancel" size={28} color="#ef4444" />
                  </View>
                  <Text style={styles.statNumber}>{zeroUsers != null ? String(zeroUsers) : '-'}</Text>
                  <Text style={styles.statLabel}>Zero Amount</Text>
                </View>
              </View>

              <View style={styles.divider} />
            </>
          ) : null}

          <View>
            <TouchableOpacity style={styles.withdrawRow} onPress={toggleWithdrawCredit}>
              <Text style={styles.withdrawLabel}>Withdrawal Credit</Text>
              <View style={styles.withdrawRight}>
                <View style={[styles.pillSmall, { backgroundColor: pillBg }] }>
                  <Text style={[styles.pillText, { color: pillText, fontSize: 13 }]}>{todayTotalWithdraw != null ? `Req  :  ${todayTotalWithdraw}` : '...'}</Text>
                </View>
                <MaterialIcons name={withdrawCreditOpen ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={20} color="#6d28d9" />
              </View>
            </TouchableOpacity>
            {withdrawCreditOpen ? (
              <View style={styles.withdrawPanel}>
                {loadingWithdrawStats ? (
                  <Text style={styles.withdrawPanelText}>Loading...</Text>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row' }}>
                      <View style={[styles.smallCard, { marginRight: 12, flex: 1 }] }>
                        <View style={[styles.smallIconWrap, { borderColor: '#60a5fa' }]}>
                          <MaterialIcons name="account-balance" size={28} color="#60a5fa" />
                        </View>
                        <Text style={styles.statNumber}>{todayTotalWithdraw != null ? String(todayTotalWithdraw) : '-'}</Text>
                        <Text style={styles.statLabel}>Total Requests</Text>
                      </View>

                      <View style={[styles.smallCard, { flex: 1 }] }>
                        <View style={[styles.smallIconWrap, { borderColor: '#f59e0b' }]}>
                          <MaterialIcons name="schedule" size={28} color="#f59e0b" />
                        </View>
                        <Text style={styles.statNumber}>{todayPendingWithdraw != null ? String(todayPendingWithdraw) : '-'}</Text>
                        <Text style={styles.statLabel}>Pending</Text>
                      </View>
                    </View>

                    <View style={{ height: 12 }} />

                    <View style={styles.statsRowBottom}>
                      <View style={styles.smallCardFull}>
                        <View style={[styles.smallIconWrap, { borderColor: '#16a34a' }]}>
                          <MaterialIcons name="check-circle" size={28} color="#16a34a" />
                        </View>
                        <Text style={styles.statNumber}>{todayCompletedWithdraw != null ? String(todayCompletedWithdraw) : '-'}</Text>
                        <Text style={styles.statLabel}>Completed</Text>
                      </View>
                    </View>
                  </>
                )}
              </View>
            ) : null}

            <TouchableOpacity style={styles.withdrawRow} onPress={toggleWithdrawDebit}>
              <Text style={styles.withdrawLabel}>Withdraw Debit</Text>
              <View style={styles.withdrawRight}>
                <View style={[styles.pillSmall, { backgroundColor: pillBg }] }>
                  <Text style={[styles.pillText, { color: pillText, fontSize: 13 }]}> 
                    {(tdGatewaySum == null && tdManualSum == null) ? (loadingWithdrawDebit ? '...' : '-') : `₹${(tdGatewaySum ?? 0) + (tdManualSum ?? 0)}`}
                  </Text>
                </View>
                <MaterialIcons name={withdrawDebitOpen ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={20} color="#6d28d9" />
              </View>
            </TouchableOpacity>
            {withdrawDebitOpen ? (
              <View style={styles.withdrawPanel}>
                {loadingWithdrawDebit ? (
                  <Text style={styles.withdrawPanelText}>Loading...</Text>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row' }}>
                      <TouchableOpacity onPress={() => setWithdrawDebitTab('gateway')} style={[styles.smallCard, { marginRight: 12, flex: 1 }, withdrawDebitTab === 'gateway' ? { backgroundColor: '#e4e7eaff' } : null]}>
                        <View style={[styles.smallIconWrap, { borderColor: '#60a5fa', backgroundColor: withdrawDebitTab === 'gateway' ? '#fff' : '#fff' }]}>
                          <MaterialIcons name="account-balance" size={28} color={withdrawDebitTab === 'gateway' ? '#c7c3c3ff' : '#60a5fa'} />
                        </View>
                        <Text style={[styles.statNumber, withdrawDebitTab === 'gateway' ? { color: '#202020ff' } : null]}>{tdGatewaySum != null ? `₹${tdGatewaySum}` : '-'}</Text>
                        <Text style={[styles.statLabel, withdrawDebitTab === 'gateway' ? { color: '#555456ff' } : null]}>Gateway Added</Text>
                      </TouchableOpacity>

                      <TouchableOpacity onPress={() => setWithdrawDebitTab('manual')} style={[styles.smallCard, { flex: 1 }, withdrawDebitTab === 'manual' ? { backgroundColor: '#e4e7eaff' } : null]}>
                        <View style={[styles.smallIconWrap, { borderColor: '#f59e0b', backgroundColor: '#fff' }]}>
                          <MaterialIcons name="add-circle" size={28} color={withdrawDebitTab === 'manual' ? '#c7c3c3ff' : '#f59e0b'} />
                        </View>
                        <Text style={[styles.statNumber, withdrawDebitTab === 'manual' ? { color: '#202020ff' } : null]}>{tdManualSum != null ? `₹${tdManualSum}` : '-'}</Text>
                        <Text style={[styles.statLabel, withdrawDebitTab === 'manual' ? { color: '#555456ff' } : null]}>Manual Deposit</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ marginTop: 12 }}>
                      {withdrawDebitTab === 'gateway' && (
                        <View>
                          <Text style={styles.withdrawPanelText}>Gateway success count: {tdGatewayCount != null ? String(tdGatewayCount) : '-'}</Text>
                          <Text style={[styles.withdrawPanelText, { marginTop: 6 }]}>Sum of successful adds today: {tdGatewaySum != null ? `₹${tdGatewaySum}` : '-'}</Text>
                        </View>
                      )}

                      {withdrawDebitTab === 'manual' && (
                        <View>
                          <Text style={styles.withdrawPanelText}>Manual deposits count: {tdManualCount != null ? String(tdManualCount) : '-'}</Text>
                          <Text style={[styles.withdrawPanelText, { marginTop: 6 }]}>Sum of manual deposits today: {tdManualSum != null ? `₹${tdManualSum}` : '-'}</Text>
                        </View>
                      )}
                    </View>
                  </>
                )}
              </View>
            ) : null}
          </View>
          </View>
            {/* Quick Access Section */}
        <View>
          <Text style={styles.quickTitle}>Quick Access</Text>
          <View style={styles.quickGrid}>
            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/users')}>
              <View style={styles.quickIconCircle}><MaterialCommunityIcons name="account" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>User</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/wallet-transactions')}>
              <View style={styles.quickIconCircle}><MaterialIcons name="account-balance-wallet" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Wallet</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/search')}>
              <View style={styles.quickIconCircle}><MaterialIcons name="search" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Search</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/games')}>
              <View style={styles.quickIconCircle}><MaterialCommunityIcons name="gamepad-variant" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Games</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/update-result')}>
              <View style={styles.quickIconCircle}><MaterialCommunityIcons name="chart-bar" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Results</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/setting')}>
              <View style={styles.quickIconCircle}><MaterialIcons name="settings" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Setting</Text>
            </TouchableOpacity>

              <TouchableOpacity style={styles.quickCard} onPress={() => router.push('/sections/clear-data')}>
              <View style={styles.quickIconCircle}><MaterialCommunityIcons name="broom" size={26} color={pillText} /></View>
              <Text style={styles.quickLabel}>Clear Data</Text>
            </TouchableOpacity>
          </View>
        </View>
        </ScrollView>

      {/* Custom sliding drawer overlay (handled inside Dashboard) */}
      {drawerOpen ? (
        <TouchableWithoutFeedback onPress={closeDrawer}>
          <View style={styles.drawerOverlay} />
        </TouchableWithoutFeedback>
      ) : null}

      <Animated.View style={[styles.drawerPanel, { width: drawerWidth, transform: [{ translateX: anim }] }]} pointerEvents={drawerOpen ? 'auto' : 'none'}>
        <CustomDrawerContent navigation={{ closeDrawer }} />
      </Animated.View>
    </View>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1 },
  appBar: { height: 88, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { padding: 8 },
  appBarRight: { flexDirection: 'row', alignItems: 'center' },
  iconWithBadge: { marginRight: 12 },
  badge: { position: 'absolute', right: -6, top: -6, backgroundColor: '#ef4444', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '600' },

  pageContent: { padding: 16 },
  contentScroll: { flex: 1 },
  pageTitle: {paddingLeft:3, fontSize: 18, fontWeight: '600', color: '#111827', marginTop: 12, marginBottom: 18 },

  card: { backgroundColor: '#fff', borderRadius: 14, padding: 18, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 3, borderWidth: 1, borderColor: '#f1f5f9' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardHeaderTitle: {paddingLeft:7, fontSize: 16, fontWeight: '600', color: '#111827' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pillText: { fontWeight: '600' },

  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statsRowTop: { flexDirection: 'row' },
  statsRowBottom: { flexDirection: 'row' },
  smallCard: { flex: 1, backgroundColor: '#f8fafc', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  smallCardFull: { width: '50%', backgroundColor: '#f8fafc', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  caretBtn: { paddingVertical: 6, paddingHorizontal: 6 },
  smallIconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 6, borderWidth: 2, borderColor: '#f3e8ff' },
  statNumber: { fontSize: 18, fontWeight: '600', color: '#111827' },
  statLabel: { color: '#6b7280', marginTop: 6, fontSize: 12 },

  divider: { height: 1, backgroundColor: '#eef2ff', marginVertical: 12 },
  withdrawRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 6, marginTop: 8 },
  withdrawLabel: { fontSize: 15, fontWeight: '600', color: '#111827' },
  withdrawRight: { flexDirection: 'row', alignItems: 'center' },
  pillSmall: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, marginRight: 8 },
  withdrawPanel: { padding: 10, backgroundColor: '#fafafa', borderRadius: 8, marginTop: 6 },
  withdrawPanelText: { color: '#6b7280' },
  debitTabs: { flexDirection: 'row', justifyContent: 'space-between' },
  debitTab: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eef2ff', marginRight: 8, alignItems: 'center' },
  debitTabActive: { backgroundColor: '#6d28d9' },
  debitTabText: { fontSize: 13, color: '#374151', fontWeight: '600' },
  debitTabTextActive: { color: '#fff' },
  debitTabSub: { fontSize: 12, color: '#6b7280', marginTop: 6 },
  quickTitle: { paddingLeft: 3, fontSize: 18, fontWeight: '600', color: '#111827', marginTop: 28, marginBottom: 12 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  quickCard: { width: '48%', backgroundColor: '#fff', borderRadius: 12, paddingVertical: 18, alignItems: 'center', marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, elevation: 2 },
  quickIconCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  quickLabel: { fontSize: 14, fontWeight: '500', color: '#111827' },
  drawerOverlay: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)' },
  drawerPanel: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.1, elevation: 8 },
  totalsBox: { backgroundColor: '#fff', padding: 12, borderRadius: 10, marginBottom: 12, alignItems: 'center' },
  totalsLabel: { color: '#6b7280' },
  totalsValue: { color: '#6d28d9', fontWeight: '800', fontSize: 18, marginTop: 6, backgroundColor: '#f3e8ff', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8 },
  withdrawStatsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statCard: { flex: 1, backgroundColor: '#fbfdff', borderRadius: 12, padding: 12, alignItems: 'center', marginHorizontal: 6 },
  statIconWrap: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 8, borderWidth: 2 },
  statNumber: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  statLabel: { color: '#6b7280', marginTop: 6 },
})
