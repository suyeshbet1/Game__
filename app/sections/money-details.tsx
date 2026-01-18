import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Platform, ScrollView, RefreshControl } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import DateTimePicker from '@react-native-community/datetimepicker'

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

const pad2 = (n: number) => n < 10 ? `0${n}` : String(n)
// Format a Date to YYYY-MM-DD using IST (UTC+5:30) calendar date
const fmtDateInput = (d: Date) => {
	const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
	const utc = d.getTime()
	const ist = new Date(utc + IST_OFFSET_MS)
	return `${ist.getFullYear()}-${pad2(ist.getMonth() + 1)}-${pad2(ist.getDate())}`
}

export default function MoneyDetails() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	// store selected Date object (represents the chosen day in IST)
	const [selectedDate, setSelectedDate] = useState<Date>(() => {
		// compute current date in IST
		const now = new Date()
		const utc = now.getTime() + now.getTimezoneOffset() * 60000
		const ist = new Date(utc + 330 * 60000)
		// zero time
		ist.setHours(0,0,0,0)
		return ist
	})
	const [dateStr, setDateStr] = useState(() => fmtDateInput(selectedDate) )
	const [showPicker, setShowPicker] = useState(false)
	const [loading, setLoading] = useState(false)
	const [refreshing, setRefreshing] = useState(false)
	const [totalPlayed, setTotalPlayed] = useState<number | null>(null)
	const [totalWinning, setTotalWinning] = useState<number | null>(null)

	const loadForDate = async (ds: string, dateObj?: Date) => {
		setLoading(true)
		try {
			// compute IST day bounds in UTC milliseconds
			// parse ds (YYYY-MM-DD)
			const parts = ds.split('-')
			const year = Number(parts[0] || (dateObj ? dateObj.getFullYear() : NaN))
			const month = Number(parts[1] ? parts[1] - 1 : (dateObj ? dateObj.getMonth() : NaN))
			const day = Number(parts[2] || (dateObj ? dateObj.getDate() : NaN))
			const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
			// start of day in IST corresponds to UTC = Date.UTC(year,month,day) - IST_OFFSET_MS
			const startMs = Date.UTC(year, month, day) - IST_OFFSET_MS
			const endMs = startMs + 24*60*60*1000

			// iterate users and their bets, summing amounts
			const usersSnap = await db().collection('users').get()
			const users = usersSnap.docs.map(d => d.id)
			let sumPlayed = 0
			let sumWinning = 0

			await Promise.all(users.map(async (uid) => {
				try {
					const betsSnap = await db().collection('users').doc(uid).collection('userbets').get()
					await Promise.all(betsSnap.docs.map(async (bdoc:any) => {
						try {
							const b = bdoc.data()
							const created = toDate(b.createdAt)
							if (!created) return
							const t = created.getTime()
							// compare UTC ms against IST-day UTC bounds
							if (t < startMs || t >= endMs) return
							const amt = Number(b.amount ?? 0)
							const win = Number(b.WinningAmmount ?? 0)
							sumPlayed += amt
							sumWinning += win
						} catch (e) { /* ignore per-bet */ }
					}))
				} catch (e) { /* ignore per-user */ }
			}))

			setTotalPlayed(sumPlayed)
			setTotalWinning(sumWinning)
		} catch (e) {
			console.error('failed to load money details', e)
			setTotalPlayed(null)
			setTotalWinning(null)
		} finally {
			setLoading(false)
		}
	}

	useEffect(() => { loadForDate(dateStr, selectedDate) }, [])

	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try {
			await loadForDate(dateStr, selectedDate)
		} finally {
			setRefreshing(false)
		}
	}, [dateStr, selectedDate])

	const fmtCurrency = (v: number | null) => {
		if (v == null) return '-'
		try {
			return '₹' + Number(v).toLocaleString('en-IN')
		} catch { return String(v) }
	}

	return (
		<SafeAreaView style={styles.container}>
			<ScrollView contentContainerStyle={{ padding: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} /> }>
				<View style={styles.headerRow}>
					<MaterialCommunityIcons name="cash" size={28} color="#6d28d9" />
					<Text style={styles.title}>MONEY DETAILS</Text>
				</View>
				<View style={styles.row}> 
					<TouchableOpacity style={styles.dateButton} onPress={() => setShowPicker(true)}>
						<MaterialCommunityIcons name="calendar" size={18} color="#6d28d9" style={{ marginRight: 8 }} />
						<Text style={styles.dateText}>{dateStr}</Text>
					</TouchableOpacity>
				</View>

				{showPicker && (
					<DateTimePicker
						value={selectedDate}
						mode="date"
						display={Platform.OS === 'ios' ? 'spinner' : 'calendar'}
						onChange={(e, d) => {
							setShowPicker(false)
							if (d) {
								const utc = d.getTime() + d.getTimezoneOffset() * 60000
								const istMid = new Date(utc + 330 * 60000)
								istMid.setHours(0,0,0,0)
								setSelectedDate(istMid)
								const s = fmtDateInput(istMid)
								setDateStr(s)
								loadForDate(s, istMid)
							}
						}}
					/>
				)}

				{loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : (
					<>
						<View style={styles.bigGrid}>
							<View style={[styles.bigCard, styles.bigCardPurple]}>
								<View style={styles.bigCardHeader}>
									<MaterialCommunityIcons name="currency-inr" size={20} color="#fff" />
									<Text style={styles.bigCardTitle}> Total Played</Text>
								</View>
								<Text style={styles.bigCardAmount}>{fmtCurrency(totalPlayed)}</Text>
								<Text style={styles.bigCardDesc}>Amount played today</Text>
							</View>
							<View style={[styles.bigCard, styles.bigCardGreen]}>
								<View style={styles.bigCardHeader}>
									<MaterialCommunityIcons name="trophy" size={20} color="#fff" />
									<Text style={styles.bigCardTitle}> Total Winning</Text>
								</View>
								<Text style={styles.bigCardAmount}>{fmtCurrency(totalWinning)}</Text>
								<Text style={styles.bigCardDesc}>Amount won today</Text>
							</View>
						</View>
					</>
				)}
			</ScrollView>
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background },
	title: { color: colors.text, fontSize: 20, fontWeight: '700', marginLeft: 8 },
	headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
	row: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12 },
	dateButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f4f6', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
	dateText: { color: colors.text },
	button: { marginLeft: 8, backgroundColor: colors.accent, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8 },
	buttonText: { color: '#fff', fontWeight: '700' },
	card: { backgroundColor: colors.card, padding: 18, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
	statLabel: { color: colors.muted, fontSize: 13, marginTop: 8 },
	statValue: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 4 },
	/* Big colored cards */
	bigGrid: { width: '100%' },
	bigCard: { borderRadius: 12, padding: 18, marginBottom: 14, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, elevation: 3 },
	bigCardPurple: { backgroundColor: '#6d28d9' },
	bigCardGreen: { backgroundColor: '#26B816' },
	bigCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
	bigCardTitle: { color: '#fff', fontWeight: '700', fontSize: 18, marginLeft: 8 },
	bigCardAmount: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 6 },
	bigCardDesc: { color: 'rgba(255,255,255,0.9)', marginTop: 8 },
})
