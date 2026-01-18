import React, { useEffect, useState } from 'react'
import {
    View,
    Text,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    FlatList,
    ActivityIndicator,
    ScrollView,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import firestore from '@react-native-firebase/firestore'
import { useThemeColors } from '../../theme/colors'
import * as Clipboard from 'expo-clipboard'

type Txn = {
    id: string
    amount?: number
    client_txn_id?: string
    createdAt?: any
    customer_email?: string
    customer_mobile?: string
    customer_name?: string
    paymentstatus?: string
    paymentReceivedDate?: string
    paymentReceivedTime?: string
    preBalance?: number
    postBalance?: number
    upi_txn_id?: string
}

function istTodayBounds() {
    const now = new Date()
    const utc = now.getTime() + now.getTimezoneOffset() * 60000
    const ist = new Date(utc + 330 * 60000)
    const start = new Date(ist)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setHours(23, 59, 59, 999)
    // convert back to local Date objects (these are in IST-equivalent wallclock)
    return { start, end }
}

export default function TodaysTransactions() {
    const colors = useThemeColors()
    const [loading, setLoading] = useState(false)
    const [transactions, setTransactions] = useState<Txn[]>([])
    const [allTransactions, setAllTransactions] = useState<Txn[]>([])
    const [filter, setFilter] = useState<'all' | 'pending' | 'success' | 'failure'>('all')
    const [searchText, setSearchText] = useState('')
    const bounds = istTodayBounds()
    const [startDate, setStartDate] = useState<Date | null>(bounds.start)
    const [endDate, setEndDate] = useState<Date | null>(bounds.end)

    // fetch once on mount and when filter changes; do NOT refetch while typing
    useEffect(() => { fetchTransactions() }, [filter])

    async function handleCopy(text: string) { try { await Clipboard.setStringAsync(String(text)) } catch (e) { } }

    function formatDateForDisplay(d?: Date | null) {
        if (!d) return ''
        return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })
    }
    function formatDateTimeForDisplay(d?: Date | null) {
        if (!d) return ''
        return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
    }

    async function fetchTransactions() {
        setLoading(true)
        try {
            const usersSnap = await firestore().collection('users').get()
            const start = startDate ? new Date(startDate) : null
            const end = endDate ? new Date(endDate) : null
            if (start) start.setHours(0, 0, 0, 0)
            if (end) end.setHours(23, 59, 59, 999)

            const promises = usersSnap.docs.map(async uDoc => {
                let subq: any = firestore().collection('users').doc(uDoc.id).collection('AddMoneyByGetway')
                if (filter !== 'all') subq = subq.where('paymentstatus', '==', filter)
                const sSnap = await subq.get()
                return sSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
            })

            const nested = await Promise.all(promises)
            const items: Txn[] = nested.flat()

            const inRange = items.filter(it => {
                let dt: Date | null = null
                if (it.createdAt && typeof it.createdAt.toDate === 'function') dt = it.createdAt.toDate()
                else if (it.paymentReceivedDate) {
                    const timePart = it.paymentReceivedTime ? (' ' + it.paymentReceivedTime) : ''
                    const parsed = new Date(it.paymentReceivedDate + (timePart || ''))
                    if (!isNaN(parsed.getTime())) dt = parsed
                }
                if (!dt) return false
                if (start && dt < start) return false
                if (end && dt > end) return false
                return true
            })

            const filtered = inRange.filter(it => {
                if (!searchText) return true
                const s = searchText.toLowerCase()
                return (
                    String(it.client_txn_id || '').toLowerCase().includes(s) ||
                    String(it.customer_mobile || '').toLowerCase().includes(s) ||
                    String(it.customer_name || '').toLowerCase().includes(s) ||
                    String(it.upi_txn_id || '').toLowerCase().includes(s)
                )
            })

            filtered.sort((a, b) => {
                const da = a.createdAt && typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate().getTime() : (a.paymentReceivedDate ? new Date(a.paymentReceivedDate).getTime() : 0)
                const db = b.createdAt && typeof b.createdAt.toDate === 'function' ? b.createdAt.toDate().getTime() : (b.paymentReceivedDate ? new Date(b.paymentReceivedDate).getTime() : 0)
                return db - da
            })

            // cache full result and apply any existing frontend searchText
            setAllTransactions(filtered)
            if (searchText) {
                // if user typed while we fetched, apply local filter
                const s = searchText.toLowerCase()
                const local = filtered.filter(it => String(it.customer_mobile || '').toLowerCase().includes(s))
                setTransactions(local)
            } else {
                setTransactions(filtered)
            }
        } catch (e) {
            console.warn('fetch todays error', e)
        } finally { setLoading(false) }
    }

    function applyLocalFilter(text: string) {
        // if we have no cached data yet, don't modify visible results (avoid false flashes)
        if (allTransactions.length === 0) return
        if (!text) {
            setTransactions(allTransactions)
            return
        }
        const s = text.toLowerCase()
        const filteredLocal = allTransactions.filter(it => String(it.customer_mobile || '').toLowerCase().includes(s))
        setTransactions(filteredLocal)
    }

    function handleSearchChange(val: string) {
        setSearchText(val)
        applyLocalFilter(val)
    }

    // date pickers removed — page is fixed to today's IST bounds

    function renderItem({ item }: { item: Txn }) {
        const created = item.createdAt && typeof item.createdAt.toDate === 'function' ? item.createdAt.toDate() : null
        const paidDate = item.paymentReceivedDate ? item.paymentReceivedDate : null
        const statusColor = item.paymentstatus === 'success' ? '#10b981' : item.paymentstatus === 'pending' ? colors.purple : colors.error
        return (
            <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.card, borderLeftWidth: 6, borderLeftColor: statusColor }]}> 
                <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: colors.text }]}>{item.customer_name || 'Unknown'}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                        <Text style={[styles.small, { color: colors.muted, flex: 1 }]}>{item.customer_mobile || item.customer_email}</Text>
                        <TouchableOpacity onPress={() => handleCopy(item.customer_mobile || item.customer_email)} style={{ padding: 6 }}>
                            <Ionicons name="copy-outline" size={16} color={colors.muted} />
                        </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                        <Ionicons name="barcode-outline" size={18} color={colors.muted} style={{ marginRight: 8 }} />
                        <Text style={[styles.small, { color: colors.muted, fontWeight: '600', flex: 1 }]}>{item.client_txn_id || item.upi_txn_id || '-'}</Text>
                        <TouchableOpacity onPress={() => handleCopy(item.client_txn_id || item.upi_txn_id)} style={{ padding: 6 }}>
                            <Ionicons name="copy-outline" size={16} color={colors.muted} />
                        </TouchableOpacity>
                    </View>

                    <View style={{ marginTop: 8 }}>
                        {item.paymentstatus === 'pending' && (
                            <View style={styles.detailRow}>
                                <Ionicons name="time-outline" size={16} color={colors.purple} style={{ marginRight: 6 }} />
                                <Text style={[styles.detailText, { color: colors.muted, textAlign: 'left' }]}>Created: {created ? formatDateTimeForDisplay(created) : '-'}</Text>
                            </View>
                        )}
                        {item.paymentstatus === 'success' && (
                            <>
                                {item.paymentReceivedDate ? (
                                    <View style={styles.detailRow}>
                                        <Ionicons name="calendar-outline" size={18} color={colors.accent} style={{ marginRight: 8 }} />
                                        <Text style={[styles.detailText, { color: colors.muted }]}>Date: {item.paymentReceivedDate}</Text>
                                    </View>
                                ) : (created && (
                                    <View style={styles.detailRow}>
                                        <Ionicons name="calendar-outline" size={18} color={colors.accent} style={{ marginRight: 8 }} />
                                        <Text style={[styles.detailText, { color: colors.muted }]}>Paid: {formatDateTimeForDisplay(created)}</Text>
                                    </View>
                                ))}

                                {item.paymentReceivedTime ? (
                                    <View style={styles.detailRow}>
                                        <Ionicons name="time-outline" size={18} color={colors.purple} style={{ marginRight: 8 }} />
                                        <Text style={[styles.detailText, { color: colors.muted }]}>Time: {item.paymentReceivedTime}</Text>
                                    </View>
                                ) : null}

                                <View style={[styles.detailRow, { alignItems: 'center' }]}> 
                                    <Text style={[styles.detailText, { color: colors.muted, marginRight: 6 }]}>Balance:</Text>
                                    <Text style={[styles.detailText, { color: colors.text, fontWeight: '600', marginRight: 6 }]}>{item.preBalance ?? '-'}</Text>
                                    <Ionicons name="arrow-forward" size={24} color={'#10b970ff'} style={{ marginRight: 6 }} />
                                    <Text style={[styles.detailText, { color: colors.text, fontWeight: '600' }]}>{item.postBalance ?? '-'}</Text>
                                </View>

                                {item.upi_txn_id && (
                                    <View style={styles.detailRow}>
                                        <Ionicons name="card-outline" size={16} color={colors.muted} style={{ marginRight: 6 }} />
                                        <Text style={[styles.detailText, { color: colors.muted }]}>upi_txn_id : {item.upi_txn_id}</Text>
                                    </View>
                                )}
                            </>
                        )}
                    </View>
                </View>
                <View style={{ alignItems: 'flex-end', width: 110 }}>
                    <Text style={[styles.amount, { color: item.paymentstatus === 'success' ? '#10b981' : item.paymentstatus === 'pending' ? colors.purple : colors.error }]}>₹{item.amount ?? ''}</Text>
                    <Text style={[styles.small, { color: colors.muted, marginTop: 6, textAlign: 'right' }]}>{created ? formatDateTimeForDisplay(created) : (paidDate ? `${item.paymentReceivedDate}` : '')}</Text>
                    <View style={[styles.badge, { backgroundColor: item.paymentstatus === 'success' ? '#10b981' : item.paymentstatus === 'pending' ? colors.purple : colors.error }]}> 
                        <Text style={{ color: '#fff', fontSize: 12 }}>{String(item.paymentstatus || '').toUpperCase()}</Text>
                    </View>
                </View>
            </View>
        )
    }

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}> 
            <View style={[styles.headerRow, { marginHorizontal: 12 }]}> 
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <MaterialCommunityIcons name="wallet" size={26} color={colors.purple} />
                    <Text style={[styles.title, { color: colors.text, marginLeft: 8 }]}>TODAY'S TRANSACTIONS</Text>
                </View>
            </View>

            <View style={{ padding: 12 }}>
                <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}> 
                    <Ionicons name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
                    <TextInput placeholder="Search by mobile..." placeholderTextColor={colors.muted} value={searchText} onChangeText={handleSearchChange} style={{ flex: 1, color: colors.text, fontSize: 14, height: 36 }} keyboardType="phone-pad" />
                    <TouchableOpacity onPress={() => { handleSearchChange(''); setFilter('all'); const b = istTodayBounds(); setStartDate(b.start); setEndDate(b.end); }} style={{ padding: 6 }}>
                        {loading ? (
                            <ActivityIndicator size={16} color={colors.purple} />
                        ) : searchText ? (
                            <Ionicons name="close-circle" size={18} color={colors.purple} />
                        ) : (
                            <Ionicons name="reload" size={18} color={colors.purple} />
                        )}
                    </TouchableOpacity>
                </View>

                {/* Date selectors removed — showing today's transactions only (IST) */}

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 8 }}>
                    {(['all', 'pending', 'success', 'failure'] as const).map(f => (
                        <TouchableOpacity key={f} onPress={() => setFilter(f as any)} style={[styles.filterBtn, { backgroundColor: filter === f ? colors.purple : colors.card, borderColor: colors.border }]}> 
                            <Ionicons name={f === 'pending' ? 'time-outline' : f === 'success' ? 'checkmark-done-outline' : f === 'failure' ? 'close-circle-outline' : 'list-outline'} size={12} color={filter === f ? '#fff' : colors.muted} style={{ marginRight: 6 }} />
                            <Text style={{ color: filter === f ? '#fff' : colors.text, textTransform: 'capitalize', fontSize: 13 }}>{f}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View>

            {/* no date picker — bounds fixed to today's IST */}

            <View style={{ flex: 1, paddingHorizontal: 12 }}>
                {loading ? (
                    <ActivityIndicator size={25} color={colors.purple} style={{ marginTop: 12 }} />
                ) : (
                    <FlatList data={transactions} keyExtractor={i => i.id} renderItem={renderItem} contentContainerStyle={{ paddingBottom: 40 }} />
                )}
            </View>
        </SafeAreaView>
    )
}

const styles = StyleSheet.create({
    container: { flex: 1, padding: 12 },
    headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    title: { fontSize: 18, fontWeight: '700' },
    searchBox: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, height: 46 },
    dateRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
    dateButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f4f6', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, flex: 1, marginRight: 6 },
    filterBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, marginRight: 8, flexDirection: 'row', alignItems: 'center' },
    row: { flexDirection: 'row', padding: 12, borderRadius: 10, marginBottom: 10, borderWidth: 1, alignItems: 'center', minHeight: 88, shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
    name: { fontSize: 16, fontWeight: '700', lineHeight: 20 },
    small: { fontSize: 13, marginTop: 4, lineHeight: 18 },
    amount: { fontSize: 18, fontWeight: '700' },
    badge: { marginTop: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, alignSelf: 'flex-end' },
    detailRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    detailText: { fontSize: 13 },
})
