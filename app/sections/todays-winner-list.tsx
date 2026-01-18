import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TextInput } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import { MaterialIcons } from '@expo/vector-icons'

type BetDoc = { id: string; [k: string]: any }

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

function pickField(b: any, keys: string[]) {
	for (const k of keys) if (b && (b[k] !== undefined && b[k] !== null)) return b[k]
	return undefined
}

function formatCurrency(n: number) {
	try { return '₹' + Number(n || 0).toLocaleString() } catch { return String(n) }
}

function normalizeNumber(s: any) {
	if (!s) return ''
	try { return String(s).replace(/\D/g, '') } catch { return String(s) }
}

export default function TodaysWinnerList() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [loading, setLoading] = useState(false)
	const [winners, setWinners] = useState<any[]>([])
	const [q, setQ] = useState('')
	const [filtered, setFiltered] = useState<any[] | null>(null)
	const gameNameCache = useMemo(() => new Map<string, string>(), [])

	useEffect(() => {
		// apply client-side filtering when query changes
		const t2 = setTimeout(() => {
			const qclean = normalizeNumber(q)
			if (!qclean) { setFiltered(null); return }
			const out = winners.filter(w => {
				const mob = normalizeNumber(w.mobile)
				// match when stored mobile contains the typed number (handles +91 prefixes)
				return mob.includes(qclean)
			})
			setFiltered(out)
		}, 250)
		return () => clearTimeout(t2)
	}, [q, winners])

	useEffect(() => {
		// reset filter when winners list updates
		if (!q) setFiltered(null)
	}, [winners])


	useEffect(() => {
		let mounted = true
		const load = async () => {
			setLoading(true)
			try {
				// today's bounds local
				const start = new Date(); start.setHours(0,0,0,0)
				const startMs = start.getTime()
				const endMs = startMs + 24 * 60 * 60 * 1000

				// collectionGroup queries can require composite indexes; to avoid index errors
				// we scan users and their `userbets` subcollections for `isWinner:true`.
				const usersSnap2 = await db().collection('users').get()
				const userDocs = usersSnap2.docs.map(d => ({ id: d.id }))
				const items: any[] = []

				await Promise.all(userDocs.map(async (u:any) => {
					try {
						const betsSnap2 = await db().collection('users').doc(u.id).collection('userbets').where('isWinner','==',true).get()
						await Promise.all(betsSnap2.docs.map(async (doc:any) => {
							try {
								const b = doc.data() as BetDoc
								const d = toDate(b.createdAt)
								if (!d) return
								const dms = d.getTime()
								if (dms < startMs || dms >= endMs) return

								// fetch user info
								let userInfo: any = {}
								try { const udoc = await db().collection('users').doc(u.id).get(); if (udoc.exists) userInfo = udoc.data() } catch {}

								// resolve game name
								let gameName = b.gameName || ''
								if (!gameName && b.gameId) {
									const gid = String(b.gameId)
									if (gameNameCache.has(gid)) gameName = gameNameCache.get(gid) as string
									else {
										try { const gdoc = await db().collection('games').doc(gid).get(); if (gdoc.exists) { const nm = (gdoc.data() as any)?.name; if (nm) { gameNameCache.set(gid, nm); gameName = nm } } } catch {}
									}
								}

								const username = b.username || userInfo?.name || ''
								const mobile = b.mobile || userInfo?.phone || ''
								const winningAmount = Number(b.WinningAmmount ?? 0)
								const amount = Number(b.amount ?? 0)

								// extract pre/post balances with fallbacks
								const preBal = pickField(b, ['preBalance','prebalance','pre_balance','preBalanceAmount','preBal'])
								const postBal = pickField(b, ['postBalance','postbalance','post_balance','postBalanceAmount','postBal'])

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
								items.push({ id: `${u.id}_${doc.id}`, mobile, WinningAmmount: winningAmount, amount, createdAt: d, gameName, username, gameDisplay, preBalance: preBal, postBalance: postBal })
							} catch (e) { /* ignore per-bet error */ }
						}))
					} catch (e) { /* ignore per-user error */ }
				}))

				if (!mounted) return
				// sort by time desc
				items.sort((a,b) => b.createdAt.getTime() - a.createdAt.getTime())
				setWinners(items)
			} catch (e:any) {
				console.error('failed to load todays winners', e)
			} finally {
				if (mounted) setLoading(false)
			}
		}
		load()
		return () => { mounted = false }
	}, [gameNameCache])

	const renderRow = (it: any) => (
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
				<Text style={styles.game}>{it.gameName ?? '-'} - {it.gameDisplay}</Text>
			</View>
		</View>
	)

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.headerRow}>
				<MaterialIcons name="history" size={28} color={colors.accent} />
				<Text style={styles.title}>TODAY'S WINNER LIST</Text>
			</View>
			<View style={styles.searchContainer}>
				<MaterialIcons name="search" size={18} color={colors.muted} style={styles.searchIcon} />
				<TextInput value={q} onChangeText={setQ} placeholder="Search by mobile (without +91)" keyboardType="phone-pad" style={styles.searchInput} placeholderTextColor={colors.muted} />
			</View>
			{loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : (
				<FlatList data={filtered ?? winners} keyExtractor={(i) => i.id} renderItem={({ item }) => renderRow(item)} ListEmptyComponent={<Text style={styles.empty}>No winners found today</Text>} contentContainerStyle={{ paddingBottom: 40 }} />
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 12 },
	headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
	title: { color: colors.text, fontSize: 20, fontWeight: '700', marginLeft: 8 },
	searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 1, borderWidth: 1, borderColor: colors.border, marginBottom: 12 },
	searchIcon: { marginRight: 8 },
	searchInput: { flex: 1, color: colors.text, padding: 0, margin: 0 },
	row: { flexDirection: 'row', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
	card: { backgroundColor: colors.card, borderRadius: 10, padding: 0, marginVertical: 8, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
	cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#8228f0ff', borderTopLeftRadius: 10, borderTopRightRadius: 10 },
	headerName: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
	headerNumber: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
	cardBody: { padding: 12 },
	date: { color: colors.muted, fontSize: 12, marginBottom: 6 },
	amount: { color: colors.text, fontWeight: '700' },
	username: { color: colors.muted, marginTop: 6, fontWeight: '700' },
	meta: { color: colors.text, fontSize: 12, marginTop: 4, fontWeight: '500'},
	game: { color: colors.accent, fontWeight: '800', marginTop: 6 },
	mobile: { color: colors.text, marginTop: 6 },
	winRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
	winAmount: { color: '#27AE60', fontWeight: '800', marginLeft: 6, fontSize: 16 },
	empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
})
