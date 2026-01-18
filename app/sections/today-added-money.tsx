import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, TouchableOpacity, FlatList, ActivityIndicator, StyleSheet, Platform, TextInput } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useThemeColors } from '../../theme/colors'
import { MaterialIcons } from '@expo/vector-icons'
import { db } from '../../firebaseConfig'
import firestore from '@react-native-firebase/firestore'

type DepositRow = {
	id: string
	uid: string
	amount?: number
	createdAt?: any
	method?: string
	name?: string
	phone?: string
	preBalance?: number
	postBalance?: number
}

export default function TodayAddedMoney() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [searchQ, setSearchQ] = useState('')

	const [date, setDate] = useState<Date>(new Date())
	const [showPicker, setShowPicker] = useState(false)
	const [loading, setLoading] = useState(false)
	const [refreshing, setRefreshing] = useState(false)
	const [rows, setRows] = useState<DepositRow[]>([])
	const mountedRef = useRef(true)

	useEffect(() => {
		mountedRef.current = true
		fetchForDate(date)
		return () => { mountedRef.current = false }
	}, [date])



	const computeIstBounds = (d: Date) => {
		// Compute UTC instants that correspond to IST midnight for the given date.
		// Use Date.UTC to avoid depending on device local timezone.
		const istOffset = 5.5 * 60 * 60 * 1000
		const year = d.getFullYear()
		const month = d.getMonth()
		const day = d.getDate()
		const midnightUtcMs = Date.UTC(year, month, day, 0, 0, 0)
		const startUtcMs = midnightUtcMs - istOffset
		const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000
		return { start: new Date(startUtcMs), end: new Date(endUtcMs) }
	}

	const fetchForDate = async (d: Date, opts?: { keepExisting?: boolean; silent?: boolean }) => {
		const keepExisting = opts?.keepExisting === true
		const silent = opts?.silent === true
		if (!keepExisting) setRows([])
		if (!silent) setLoading(true)
		try {
			const { start, end } = computeIstBounds(d)

			// Get all users, then query each user's manualdeposite subcollection
			const usersSnap = await db().collection('users').get()
			const res: DepositRow[] = []

			for (const udoc of usersSnap.docs) {
				if (!mountedRef.current) break
				const uid = udoc.id
				const userData = udoc.data() as any
				try {
					const snaps = await db()
						.collection('users')
						.doc(uid)
						.collection('manualdeposite')
						.where('createdAt', '>=', start)
						.where('createdAt', '<', end)
						.get()
					for (const ddoc of snaps.docs) {
						const data = ddoc.data() as any
						res.push({
							id: ddoc.id,
							uid,
							amount: Number(data?.amount || 0),
							createdAt: data?.createdAt || null,
							method: data?.method || null,
							name: data?.name || userData?.name || null,
							phone: data?.phone || userData?.phone || null,
							preBalance: data?.preBalance ?? data?.prebalance ?? null,
							postBalance: data?.postBalance ?? data?.postbalance ?? null,
						})
					}
				} catch (e) {
					// ignore per-user errors but continue
				}
			}

			if (!mountedRef.current) return
			// sort newest first by createdAt
			res.sort((a, b) => {
				const ta = (a.createdAt && (a.createdAt.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt).getTime())) || 0
				const tb = (b.createdAt && (b.createdAt.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt).getTime())) || 0
				return tb - ta
			})
			setRows(res)
		} catch (e: any) {
			// swallow; minimal UI feedback
		} finally {
			if (mountedRef.current && !silent) setLoading(false)
		}
	}

	const onRefresh = async () => {
		setRefreshing(true)
		await fetchForDate(date, { keepExisting: true, silent: true })
		setRefreshing(false)
	}

 	const totalAmount = rows.reduce((s, r) => s + (Number(r.amount || 0)), 0)

	const filteredRows = rows.filter(r => {
		if (!searchQ || String(searchQ).trim()==='') return true
		const q = String(searchQ).toLowerCase().replace(/\D/g,'')
		const phone = String(r.phone || '').replace(/\D/g,'')
		const name = String(r.name || '').toLowerCase()
		return phone.includes(q) || name.includes(String(searchQ).toLowerCase())
	})


 	const renderItem = ({ item }: { item: DepositRow }) => {
 		const d = item.createdAt && item.createdAt.toDate ? item.createdAt.toDate() : item.createdAt ? new Date(item.createdAt) : null
 		return (
 			<View style={styles.card}>
 				<View style={styles.cardTop}>
 					<View style={styles.avatar}><Text style={styles.avatarText}>{String((item.name||item.phone||'U').slice(0,2)).toUpperCase()}</Text></View>
 					<View style={{ flex: 1, marginLeft: 12 }}>
 						<Text style={styles.name}>{item.name || item.phone || 'Unknown'}</Text>
 						<Text style={styles.phone}>{item.phone || '-'}</Text>
 					</View>
 					<View style={{ alignItems: 'flex-end', flexDirection: 'row', alignItems: 'center' }}>
 						<MaterialIcons name="arrow-upward" size={18} color={'#16a34a'} style={{ marginRight: 6 }} />
 						<Text style={styles.amountGreen}>₹{Number(item.amount || 0).toLocaleString()}</Text>
 					</View>
 				</View>
 				<View style={styles.cardBody}>
 					<View style={styles.balanceRow}>
 						<View style={{ flex: 1 }}>
 							<Text style={styles.smallLabel}>Pre Balance</Text>
 							<Text style={styles.boldText}>₹{item.preBalance ?? '-'}</Text>
 						</View>
 						<View style={{ flex: 1, alignItems: 'flex-end' }}>
 							<Text style={styles.smallLabel}>Post Balance</Text>
 							<Text style={styles.boldText}>₹{item.postBalance ?? '-'}</Text>
 						</View>
 					</View>
 					<Text style={styles.meta}>{d ? d.toLocaleString() : '-'}</Text>
 				</View>
 			</View>
 		)
 	}

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.headerRow}>
				<View style={{ flexDirection: 'row', alignItems: 'center' }}>
					<View style={[styles.headerIcon, { backgroundColor: colors.purple }]}> 
						<MaterialIcons name="account-balance" size={18} color="#fff" />
					</View>
					<Text style={styles.title}>Today Added Money</Text>
				</View>
				<TouchableOpacity onPress={() => setShowPicker(true)} style={styles.dateBtn}>
					<Text style={styles.dateBtnText}>{date.toLocaleDateString()}</Text>
				</TouchableOpacity>
			</View>

			{showPicker && (
				<DateTimePicker
					value={date}
					mode="date"
					display={Platform.OS === 'ios' ? 'spinner' : 'default'}
					onChange={(e, d) => { setShowPicker(Platform.OS === 'ios'); if (d) { d.setHours(0,0,0,0); setDate(new Date(d)); } }}
				/>
			)}

			<View style={styles.totalsCard}>
				<View>
					<Text style={styles.totalLabel}>Total Added</Text>
					<Text style={styles.totalValue}>₹ {totalAmount.toLocaleString()}</Text>
				</View>
			</View>

			<View style={styles.searchRow}>
				<TextInput
					placeholder="Search by mobile or name"
					placeholderTextColor={colors.muted}
					style={styles.searchInput}
					value={searchQ}
					onChangeText={setSearchQ}
				/>
				<TouchableOpacity style={styles.searchBtn} onPress={() => setShowPicker(true)}>
					<MaterialIcons name="calendar-today" size={20} color="#fff" />
				</TouchableOpacity>
			</View>

			{loading && !refreshing ? (
				<ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} />
			) : null}
			<FlatList
				data={filteredRows}
				keyExtractor={(r) => r.id}
				renderItem={renderItem}
				ListEmptyComponent={<Text style={styles.empty}>No deposits for selected date</Text>}
				style={{ flex: 1 }}
				refreshing={refreshing}
				onRefresh={onRefresh}
			/>
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background, padding: 12 },
		title: { color: colors.text, fontSize: 18, fontWeight: '700', marginLeft: 8 },
		headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
		headerIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
		dateBtn: { backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
		dateBtnText: { color: colors.text },
		totalsCard: { backgroundColor: colors.purple, padding: 14, borderRadius: 10, marginBottom: 12 },
		totalLabel: { color: '#e9e7ff', fontSize: 13, marginBottom: 6 },
		totalValue: { color: '#fff', fontWeight: '800', fontSize: 18 },
		searchRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
		searchInput: { flex: 1, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, color: colors.text },
		searchBtn: { marginLeft: 8, backgroundColor: colors.purple, padding: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
		card: { backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.border, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
		cardTop: { flexDirection: 'row', alignItems: 'center' },
		avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
		avatarText: { color: colors.text, fontWeight: '700' },
		name: { color: colors.text, fontWeight: '600' },
		phone: { color: colors.muted, marginTop: 2 },
		amountGreen: { color: '#16a34a', fontWeight: '800', fontSize: 15 },
		cardBody: { marginTop: 10 },
		balanceRow: { flexDirection: 'row', marginBottom: 8 },
		smallLabel: { color: colors.muted, fontSize: 12 },
		boldText: { color: colors.text, fontWeight: '700' },
		meta: { color: colors.muted, fontSize: 12 },
		empty: { color: colors.muted, textAlign: 'center', marginTop: 20 },
	})
