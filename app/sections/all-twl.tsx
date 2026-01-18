import React, { useEffect, useMemo, useState, useRef } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, ActivityIndicator, RefreshControl } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import { MaterialIcons } from '@expo/vector-icons'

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

function pickField(b: any, keys: string[]) { for (const k of keys) if (b && (b[k] !== undefined && b[k] !== null)) return b[k]; return undefined }

function formatCurrency(n: number) {
	try { return '₹' + Number(n || 0).toLocaleString() } catch { return String(n) }
}

export default function AllTwl() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [q, setQ] = useState('')
	const [loading, setLoading] = useState(false)
	const [refreshing, setRefreshing] = useState(false)
	const [items, setItems] = useState<any[]>([])

	const mountedRef = useRef(true)
	useEffect(() => {
		mountedRef.current = true
		return () => { mountedRef.current = false }
	}, [])

	useEffect(() => {
		const t = setTimeout(() => {
			const qclean = (q||'').replace(/\D/g, '')
			if (qclean.length > 0) void fetchForPhone(q)
		}, 300)
		return () => { clearTimeout(t) }
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [q])

	const fetchForPhone = async (phone: string) => {
		setLoading(true)
		setItems([])
		try {
			const qclean = (phone || '').replace(/\D/g, '')
			const usersSnap = await db().collection('users').get()
			const users = usersSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
			const out: any[] = []

			await Promise.all(users.map(async (u:any) => {
				try {
					const userPhoneNorm = String(u.phone ?? '').replace(/\D/g, '')
					// fetch all winner bets for this user
					const betsSnap = await db().collection('users').doc(u.id).collection('userbets').where('isWinner','==',true).get()
					betsSnap.docs.forEach((doc:any) => {
						try {
							const b = doc.data()
							const mobileNorm = String(b.mobile ?? '').replace(/\D/g, '')
							if (qclean) {
								if (!userPhoneNorm.includes(qclean) && !mobileNorm.includes(qclean)) return
							}
							const d = toDate(b.createdAt)
							const winningAmount = Number(b.WinningAmmount ?? b.winningAmount ?? 0)
							const preBal = pickField(b, ['preBalance','prebalance','pre_balance','preBal'])
							const postBal = pickField(b, ['postBalance','postbalance','post_balance','postBal'])

							// build gameDisplay similar to todays-winner-list
							const gamecode = String(b.gamecode || b.gameCode || b.code || '').toUpperCase()
							const openClose = b.open ? 'Open' : (b.close ? 'Close' : '')
							let numberDisplay = ''
							if (gamecode === 'HS') {
								if (b.open) {
									const openDigit = pickField(b, ['HSOpenDigitnumber','HSOpenDigit','openDigit','openDigitnumber','HSOpenDigitNumber'])
									const closePana = pickField(b, ['HSClosePananumber','HSClosePana','closePana','closePananumber'])
									numberDisplay = `${openDigit ?? ''}-${closePana ?? ''}`
								} else if (b.close) {
									const closeDigit = pickField(b, ['HSCloseDigitnumber','HSCloseDigit','closeDigit','closeDigitnumber'])
									const openPana = pickField(b, ['HSOpenPananumber','HSOpenPana','openPana','openPananumber'])
									numberDisplay = `${closeDigit ?? ''}-${openPana ?? ''}`
								}
							} else if (gamecode === 'FS') {
								const openPana = pickField(b, ['FSOpenPananumber','FSOpenPana','openPana','openPananumber'])
								const closePana = pickField(b, ['FSClosePananumber','FSClosePana','closePana','closePananumber'])
								numberDisplay = `${openPana ?? ''}-${closePana ?? ''}`
							} else {
								const num = pickField(b, [`${gamecode}number`, `${gamecode}Number`, `${gamecode}${openClose}number`, 'number'])
								numberDisplay = num !== undefined && num !== null ? String(num) : ''
							}
							const gameDisplay = `${gamecode} ${openClose}`.trim() + (numberDisplay ? ` (${numberDisplay})` : '')

							out.push({ id: `${u.id}_${doc.id}`, userId: u.id, username: u.name || '', mobile: b.mobile || u.phone || '', createdAt: d, amount: Number(b.amount ?? 0), WinningAmmount: winningAmount, gameId: b.gameId, gameName: b.gameName, gameDisplay, preBalance: preBal, postBalance: postBal })
						} catch (e) { /* ignore per-bet */ }
					})
				} catch (e) { /* ignore per-user */ }
			}))

			out.sort((a,b) => { const ta = a.createdAt ? a.createdAt.getTime() : 0; const tb = b.createdAt ? b.createdAt.getTime() : 0; return tb - ta })
			if (mountedRef.current) setItems(out)
		} catch (e:any) {
			console.error('fetch all twl failed', e)
		} finally {
			setLoading(false)
		}
	}

	const onRefresh = async () => {
		setRefreshing(true)
		try { await fetchForPhone(q) } catch { }
		setRefreshing(false)
	}

	const renderRow = (it:any) => (
		<View style={styles.card} key={it.id}>
			<View style={styles.cardHeader}>
				<Text style={styles.headerName}>{it.username || '-'}</Text>
				<Text style={styles.headerNumber}>{it.mobile || '-'}</Text>
			</View>
			<View style={styles.cardBody}>
				<Text style={styles.date}>{it.createdAt ? it.createdAt.toLocaleString() : ''}</Text>
				<View style={styles.winRow}>
					<MaterialIcons name="arrow-upward" size={18} color="#27AE60" />
					<Text style={styles.winAmount}>+{formatCurrency(Number(it.WinningAmmount ?? 0))}</Text>
				</View>
				<Text style={styles.amount}>Bet Amount: {it.amount}</Text>
				{it.preBalance !== undefined ? <Text style={styles.meta}>PreBalance: {Number(it.preBalance)}</Text> : null}
				{it.postBalance !== undefined ? <Text style={styles.meta}>PostBalance: {Number(it.postBalance)}</Text> : null}
				<Text style={styles.meta}>After Win: {Number(it.postBalance ?? 0) + Number(it.WinningAmmount ?? 0)}</Text>
				<Text style={styles.game}>{it.gameName} - {it.gameDisplay}</Text>
			</View>
		</View>
	)

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.headerRow}>
				<MaterialIcons name="history" size={28} color={colors.accent} />
				<Text style={styles.title}>Transaction History</Text>
			</View>
			<View style={styles.searchContainer}>
				<MaterialIcons name="search" size={18} color={colors.muted} style={styles.searchIcon} />
				<TextInput value={q} onChangeText={setQ} placeholder="Search by mobile or name..." keyboardType="phone-pad" style={styles.searchInput} placeholderTextColor={colors.muted} />
			</View>
			{loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : (
				<FlatList
					data={items}
					keyExtractor={i=>i.id}
					renderItem={({ item }) => renderRow(item)}
					ListEmptyComponent={<Text style={styles.empty}>{q ? 'No winners found for this phone' : 'Enter phone to search'}</Text>}
					contentContainerStyle={{ paddingBottom: 40 }}
					refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
				/>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 12 },
	headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
	title: { color: colors.text, fontSize: 22, fontWeight: '800', marginLeft: 8 },
	searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: colors.border, marginBottom: 12 },
	searchIcon: { marginRight: 8 },
	searchInput: { flex: 1, color: colors.text, padding: 0, margin: 0 },
	row: { flexDirection: 'row', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
	card: { backgroundColor: colors.card, borderRadius: 10, padding: 0, marginVertical: 8, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
	cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#732af2ff', borderTopLeftRadius: 10, borderTopRightRadius: 10 },
	headerName: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
	headerNumber: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
	cardBody: { padding: 12 },
	date: { color: colors.muted, fontSize: 12, marginBottom: 6 },
	amount: { color: colors.text, fontWeight: '700' },
	username: { color: colors.muted, marginTop: 6, fontWeight: '700' },
	meta: { color: colors.text, fontSize: 12, marginTop: 4, fontWeight: '500' },
	game: { color: colors.accent, fontWeight: '800', marginTop: 6 },
	mobile: { color: colors.text, marginTop: 6 },
	winRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
	winAmount: { color: '#27AE60', fontWeight: '800', marginLeft: 6, fontSize: 16 },
	empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
})
