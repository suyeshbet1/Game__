import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TextInput, Platform, TouchableOpacity as RNTouchableOpacity } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import { TouchableOpacity } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

function toDate(createdAt: any): Date | undefined {
  if (!createdAt) return undefined
  try {
    if (typeof createdAt?.toDate === 'function') return createdAt.toDate()
    if (typeof createdAt?.seconds === 'number') return new Date(createdAt.seconds * 1000)
    if (typeof createdAt === 'number') return new Date(createdAt)
    const d = new Date(createdAt)
    return isNaN(d.getTime()) ? undefined : d
  } catch { return undefined }
}

const computeIstBounds = (d: Date) => {
  // Interpret the selected calendar date (year/month/day) as an IST date (UTC+5:30).
  // Compute the UTC milliseconds that correspond to IST 00:00:00 for that date,
  // then return start and end Date objects (UTC) for the 24-hour IST window.
  const istOffset = 5.5 * 60 * 60 * 1000 // 5.5 hours in ms
  const year = d.getFullYear()
  const month = d.getMonth()
  const day = d.getDate()
  // UTC time for YYYY-MM-DD 00:00:00
  const istMidnightUtcMs = Date.UTC(year, month, day, 0, 0, 0) - istOffset
  const start = new Date(istMidnightUtcMs)
  const end = new Date(istMidnightUtcMs + 24 * 60 * 60 * 1000)
  return { start, end }
}

export default function ManualWithdrawalByDate() {
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [searchQ, setSearchQ] = useState('')
  const [selectedDate, setSelectedDate] = useState<Date>(() => { const d = new Date(); d.setHours(0,0,0,0); return d })
  const [showPicker, setShowPicker] = useState(false)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [items, setItems] = useState<any[]>([])
  const mountedRef = useRef(true)

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])

  useEffect(() => { void fetchForDate(selectedDate) }, [selectedDate])

  const fetchForDate = async (d: Date, opts?: { keepExisting?: boolean; silent?: boolean }) => {
    const keepExisting = opts?.keepExisting === true
    const silent = opts?.silent === true
    if (!keepExisting) setItems([])
    if (!silent) setLoading(true)
    try {
      const { start, end } = computeIstBounds(d)
      const usersSnap = await db().collection('users').get()
      const users = usersSnap.docs.map(u => ({ id: u.id, ...(u.data() as any) }))
      const out: any[] = []

      await Promise.all(users.map(async (u:any) => {
        try {
          const snap = await db().collection('users').doc(u.id).collection('manualwithdrawal').where('createdAt','>=', start).where('createdAt','<', end).get()
          snap.docs.forEach(doc => {
            try {
              const data = doc.data() as any
              const created = toDate(data.createdAt)
              out.push({ id: `${u.id}_${doc.id}`, userId: u.id, userName: u.name || '', amount: Number(data.amount ?? 0), createdAt: created, method: data.method, name: data.name, phone: data.phone, preBalance: data.preBalance ?? data.prebalance ?? data.pre_bal, postBalance: data.postBalance ?? data.postbalance ?? data.post_bal })
            } catch(_){}
          })
        } catch(_){}
      }))

      out.sort((a,b) => { const ta = a.createdAt ? a.createdAt.getTime() : 0; const tb = b.createdAt ? b.createdAt.getTime() : 0; return tb - ta })
      if (mountedRef.current) setItems(out)
    } catch (e:any) {
      console.error('fetch manual withdrawals failed', e)
    } finally { if (mountedRef.current && !silent) setLoading(false) }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchForDate(selectedDate, { keepExisting: true, silent: true })
    setRefreshing(false)
  }

  const fmtDate = (d: Date) => d.toLocaleDateString()

  const totalWithdrawn = items.reduce((s, it) => s + (Number(it.amount || 0)), 0)

  const filteredItems = items.filter(i => {
    if (!searchQ || String(searchQ).trim()==='') return true
    const q = String(searchQ).toLowerCase().replace(/\D/g,'')
    const phone = String(i.phone || '').replace(/\D/g,'')
    const name = String(i.userName || i.name || '').toLowerCase()
    return phone.includes(q) || name.includes(String(searchQ).toLowerCase())
  })

  const copyToClipboard = async (val?: string) => {
    if (!val) return
    try { await Clipboard.setStringAsync(String(val)) } catch(e){}
  }

  const renderRow = (it:any) => (
    <View style={styles.card} key={it.id}>
      <View style={styles.cardTop}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{String((it.userName||it.name||'U').slice(0,2)).toUpperCase()}</Text></View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.name}>{it.userName || it.name || '-'}</Text>
          <Text style={styles.phone}>{it.phone || '-'}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', flexDirection: 'row', alignItems: 'center' }}>
          <MaterialIcons name="arrow-upward" size={18} color='#f70b0bff' style={{ marginRight: 6 }} />
          <Text style={styles.amountRed}>₹{Number(it.amount||0).toLocaleString()}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <View style={styles.balanceRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.smallLabel}>Pre Balance</Text>
            <Text style={styles.boldText}>₹{Number(it.preBalance||0).toLocaleString()}</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={styles.smallLabel}>Post Balance</Text>
            <Text style={styles.boldText}>₹{Number(it.postBalance||0).toLocaleString()}</Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>{it.createdAt ? (it.createdAt instanceof Date ? it.createdAt.toLocaleString() : String(it.createdAt)) : ''}</Text>
          {it.txnId ? (
            <RNTouchableOpacity style={styles.txnRow} onPress={()=>copyToClipboard(it.txnId)}>
              <Text style={styles.txnText}>{String(it.txnId)}</Text>
              <MaterialIcons name="content-copy" size={18} color={colors.muted} style={{ marginLeft: 6 }} />
            </RNTouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  )

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>MANUAL WITHDRAWALS BY DATE</Text>
      <View style={{ marginBottom: 12 }}>
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Total Withdrawn:</Text>
          <Text style={styles.totalAmount}>₹{totalWithdrawn.toLocaleString()}</Text>
        </View>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <MaterialIcons name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
            <TextInput placeholder='Search by mobile or name' placeholderTextColor={colors.muted} value={searchQ} onChangeText={setSearchQ} style={styles.searchInput} keyboardType='default' />
          </View>
          <TouchableOpacity style={styles.searchBtn} onPress={()=>{ setShowPicker(true) }}>
            <MaterialIcons name="date-range" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <TouchableOpacity onPress={() => setShowPicker(true)} style={styles.dateInput}>
            <Text style={{ color: colors.text }}>{fmtDate(selectedDate)}</Text>
          </TouchableOpacity>
        </View>
      </View>
      {showPicker && (
        <DateTimePicker value={selectedDate} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e,d)=>{ setShowPicker(Platform.OS === 'ios'); if (d) { d.setHours(0,0,0,0); setSelectedDate(new Date(d)) } }} />
      )}

      {loading && !refreshing ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : null}
      <FlatList
        data={filteredItems}
        keyExtractor={i=>i.id}
        renderItem={({ item }) => renderRow(item)}
        ListEmptyComponent={<Text style={styles.empty}>No manual withdrawals for selected date</Text>}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </SafeAreaView>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 12 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  dateInput: { backgroundColor: colors.card, color: colors.text, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  totalCard: { backgroundColor: colors.purple, padding: 12, borderRadius: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  totalLabel: { color: '#fff', fontWeight: '700' },
  totalAmount: { color: '#fff', fontWeight: '800', fontSize: 18 },
  searchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, color: colors.text },
  searchBtn: { marginLeft: 8, backgroundColor: colors.purple, padding: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.border },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800' },
  name: { color: colors.text, fontWeight: '800' },
  phone: { color: colors.muted, marginTop: 4 },
  amountRed: { color: '#e74c3c', fontWeight: '800' },
  cardBody: { marginTop: 10 },
  balanceRow: { flexDirection: 'row', marginBottom: 8 },
  smallLabel: { color: colors.muted, fontSize: 12 },
  boldText: { color: colors.text, fontWeight: '800', marginTop: 4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txnRow: { flexDirection: 'row', alignItems: 'center' },
  txnText: { color: colors.muted },
  meta: { color: colors.text, marginTop: 6,fontWeight:'400' },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 }
})
