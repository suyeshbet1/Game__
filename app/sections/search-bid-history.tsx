import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity, Modal, Pressable } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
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

type UserWithBets = {
	id: string
	name?: string
	phone?: string
	wallet?: number
	bets: BetDoc[]
}

type BetDisplay = {
	id: string
	bet: BetDoc
	userName?: string
	userPhone?: string
	userWallet?: number
	gameName?: string
}

export default function SearchBidHistory() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])

	const [search, setSearch] = useState('')
	const [loading, setLoading] = useState(false)
	const [statusFilter, setStatusFilter] = useState<'all'|'complete'|'pending'|'winner'|'looser'>('all')
	const [showFilterModal, setShowFilterModal] = useState(false)
	const [users, setUsers] = useState<UserWithBets[]>([])
	const [bets, setBets] = useState<BetDisplay[]>([])
	const [feedback, setFeedback] = useState<string | null>(null)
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

	const fetchUsersAndBets = useCallback(async (q: string) => {
		setFeedback(null)
		setLoading(true)
		try {
			const limit = q ? 200 : 50
			const snap = await db().collection('users').get()
			let userDocs = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))

			if (q) {
				const qclean = q.replace(/\s+/g, '')
				userDocs = userDocs.filter((u: any) => ((u.phone || '') as string).replace(/\s+/g, '').includes(qclean))
			}

			const userList: UserWithBets[] = []
			const flatBets: BetDisplay[] = []

			await Promise.all(userDocs.map(async (u: any) => {
				try {
					const betsSnap = await db().collection('users').doc(u.id).collection('userbets').orderBy('createdAt', 'desc').get()
					const userBets: BetDoc[] = betsSnap.docs.map(b => ({ id: b.id, ...(b.data() as any) }))
					userList.push({ id: u.id, name: u.name, phone: u.phone, wallet: typeof u.wallet === 'number' ? u.wallet : Number(u.wallet ?? 0), bets: userBets })
					userBets.forEach((b) => {
						flatBets.push({ id: `${u.id}_${b.id}`, bet: b, userName: u.name, userPhone: u.phone, userWallet: typeof u.wallet === 'number' ? u.wallet : Number(u.wallet ?? 0), gameName: b.gameName, resultstatus: (b as any).resultstatus })
					})
				} catch (e) {
					userList.push({ id: u.id, name: u.name, phone: u.phone, wallet: typeof u.wallet === 'number' ? u.wallet : Number(u.wallet ?? 0), bets: [] })
				}
			}))

			setUsers(userList)

			// Resolve game names for any bets missing it, using a simple cache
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

			// Sort all bets by createdAt descending so newest bets appear first
			enriched.sort((a, b) => {
				const ta = toDate(a.bet.createdAt)?.getTime() ?? 0
				const tb = toDate(b.bet.createdAt)?.getTime() ?? 0
				return tb - ta
			})

			// Apply status filter client-side (do not change underlying fetch logic)
			const matchesFilter = (fd: BetDisplay) => {
				if (statusFilter === 'all') return true

				// Winner/Looser filter: prefer explicit boolean-like fields, fallback to resultstatus text
				if (statusFilter === 'winner' || statusFilter === 'looser') {
					const boolKeys = ['isWinner','iswinner','is_winner','winner','won']
					for (const k of boolKeys) {
						const v = (fd.bet as any)[k] ?? (fd as any)[k]
						if (v !== undefined && v !== null && v !== '') {
							const isW = Boolean(v)
							return statusFilter === 'winner' ? isW === true : isW === false
						}
					}

					// Fallback to text match on resultstatus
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
			setFeedback(e?.message || 'Failed to load users')
		} finally {
			setLoading(false)
		}
	}, [gameNameCache, statusFilter])

	useEffect(() => { fetchUsersAndBets('') }, [fetchUsersAndBets])

	useEffect(() => {
		const t = setTimeout(() => { fetchUsersAndBets(search) }, 300)
		return () => clearTimeout(t)
	}, [search, fetchUsersAndBets])

	const renderBet = (item: BetDisplay) => {
		const bet = item.bet

		const formatCurrency = (v: any) => {
			if (v === undefined || v === null || v === '') return ''
			const n = Number(v)
			if (isNaN(n)) return String(v)
			return `₹${n.toLocaleString('en-IN')}`
		}

		const getWinnerInfo = () => {
			const boolKeys = ['isWinner','iswinner','is_winner','winner','won']
			let isW = undefined as boolean | undefined
			for (const k of boolKeys) {
				if (bet[k] !== undefined && bet[k] !== null) { isW = Boolean(bet[k]); break }
			}
			if (isW === undefined) {
				const rs = String(bet.resultstatus ?? '').toLowerCase()
				if (rs) isW = rs === 'won' || rs === 'win' || rs === 'winner'
			}

			const amtKeys = ['winningAmount','WinningAmmount','winningAmmount','winAmount','wonAmount','wonAmmount','winning_amount']
			let amt: number | undefined = undefined
			for (const k of amtKeys) {
				if (bet[k] !== undefined && bet[k] !== null && bet[k] !== '') { const v = Number(bet[k]); if (!isNaN(v)) { amt = v; break } }
			}

			return { isWinner: Boolean(isW), winningAmount: amt }
		}

		const { isWinner, winningAmount } = getWinnerInfo()

		const statusRaw = (item as any).resultstatus ?? bet.resultstatus ?? ''
		const statusStr = String(statusRaw ?? '').trim()
		const status = statusStr ? statusStr.toLowerCase() : ''
		const statusDisplay = statusStr ? (statusStr.charAt(0).toUpperCase() + statusStr.slice(1).toLowerCase()) : ''

		const getBalance = (which: 'pre' | 'post') => {
			const keys = which === 'pre' ? ['preBalance','prebalance','pre_balance','preBalanceAmount','preBal'] : ['postBalance','postbalance','post_balance','postBalanceAmount','postBal']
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
			// Half sangam (HS): show Digit-Pana depending on open/close
			if ((gamecode || '').toUpperCase() === 'HS') {
				// close-digit fields and open-pana fields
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
				// fallback: if generic fields exist
				const sd = get([`${gamecode}SDnumber`, 'SDnumber', 'number'])
				if (sd) return sd
				return String(betNumber || '')
			}

			// Full sangam (FS): OpenPana-ClosePana
			if ((gamecode || '').toUpperCase() === 'FS') {
				const get = (k: string[]) => { for (const key of k) if (bet[key] !== undefined && bet[key] !== null) return String(bet[key]); return '' }
				const openPana = get([`${gamecode}OpenPananumber`, `${gamecode}OpenPanaNumber`, `${gamecode}OpenPana`, 'openPana', 'FSOpenPananumber', 'FSOpenPana'])
				const closePana = get([`${gamecode}ClosePananumber`, `${gamecode}ClosePanaNumber`, `${gamecode}ClosePana`, 'closePana', 'FSClosePananumber', 'FSClosePana'])
				if (openPana || closePana) return `${openPana || ''}-${closePana || ''}`
				return String(betNumber || '')
			}

			// Default: return existing number field
			return String(betNumber || '')
		}
		const valueText = fmt()

		const mobile = bet.mobile ?? item.userPhone ?? ''
		const copyMobile = async (m: string) => {
			if (!m) return
			try {
				await Clipboard.setStringAsync(String(m))
				setFeedback('Copied to clipboard')
				setTimeout(() => setFeedback(null), 1200)
			} catch { setFeedback('Copy failed'); setTimeout(() => setFeedback(null), 1200) }
		}

				return (
					<View style={[styles.betRow, styles.betRowSpacing]} key={item.id}>
						<View style={{ flex: 1 }}>
							<Text style={styles.betAmount}>BidAmount: {formatCurrency(bet.amount)}</Text>
							<View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
								{isWinner && winningAmount !== undefined ? (
									<>
										<MaterialIcons name="arrow-upward" size={18} color="#16a34a" />
										<Text style={[styles.wonAmount, { marginLeft: 8 }]}>{formatCurrency(winningAmount)}</Text>
									</>
								) : (!isWinner && bet.amount !== undefined && bet.amount !== null) ? (
									<>
										<MaterialIcons name="arrow-downward" size={18} color="#dc2626" />
										<Text style={[styles.lostAmount, { marginLeft: 8 }]}>{formatCurrency(bet.amount)}</Text>
									</>
								) : null}
							</View>
					{preBalance !== undefined ? <Text style={styles.betMeta}>PreBalance: {preBalance}</Text> : null}
					{postBalance !== undefined ? <Text style={styles.betMeta}>PostBalance: {postBalance}</Text> : null}
					<Text style={styles.betUser}>{ (item.userName ?? 'Unknown') }</Text>
					<Text style={styles.betMeta}>{formatDateTime(bet.createdAt)}</Text>
					<Text style={styles.betMeta}>GameId: {bet.gameId ?? '-'}</Text>
					<Text style={styles.betGame}>Game type: {gameType} ({valueText})</Text>
					<View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
						<Text style={styles.betMobile}>Mobile: {mobile || '-'}</Text>
						{mobile ? (
							<TouchableOpacity onPress={() => copyMobile(mobile)} style={styles.copyIcon} accessibilityLabel="Copy mobile">
								<Text style={styles.copyIconText}>📋</Text>
							</TouchableOpacity>
						) : null}
					</View>
					<Text style={styles.betGameName}>Game name: {item.gameName ?? '-'}</Text>
				</View>
				<View style={{ alignItems: 'flex-end' }}>
					{statusDisplay ? (
						<View style={[styles.statusPill, status === 'won' ? styles.statusWon : status === 'lost' ? styles.statusLost : status === 'pending' ? styles.statusPending : null]}>
							<Text style={styles.statusPillText}>{statusDisplay}</Text>
						</View>
					) : null}
				</View>
			</View>
		)
	}

	return (
		<SafeAreaView style={styles.container}>
				<View style={styles.header}>
					<View style={styles.headerLeft}>
						<View style={styles.headerIcon}>
							<MaterialCommunityIcons name="clipboard-list" size={20} color="#fff" />
						</View>
						<Text style={styles.title}>Bid History</Text>
					</View>
				</View>

				<View style={styles.searchRow}>
					<View style={[styles.search, styles.searchRowInner]}>
						<MaterialIcons name="smartphone" size={18} color={colors.muted} style={{ marginRight: 8 }} />
						<TextInput
							value={search}
							onChangeText={setSearch}
							placeholder="Search by mobile number..."
							placeholderTextColor={colors.muted}
							style={{ flex: 1, color: colors.text }}
							keyboardType="phone-pad"
							autoCapitalize="none"
						/>
							<TouchableOpacity style={styles.searchAction} accessibilityLabel="Open status filter" onPress={() => setShowFilterModal(true)}>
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

			{loading ? (
				<ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />
			) : (
				<FlatList
					data={bets}
					keyExtractor={b => b.id}
					renderItem={({ item }) => renderBet(item)}
					ListEmptyComponent={<Text style={styles.empty}>{feedback ?? 'No bets found'}</Text>}
					contentContainerStyle={{ paddingBottom: 24 }}
				/>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 16 },
	header: { marginBottom: 12 },
	headerLeft: { flexDirection: 'row', alignItems: 'center' },
	headerIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
	title: { color: colors.text, fontSize: 22, fontWeight: '800' },
	searchRow: { marginBottom: 12 },
	search: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, color: colors.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
	searchRowInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
	searchAction: { marginLeft: 8, padding: 6, borderRadius: 8, backgroundColor: 'transparent' },
	modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' },
	modalCard: { width: 280, backgroundColor: '#fff', borderRadius: 10, padding: 12, elevation: 6 },
	modalTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
	modalOption: { paddingVertical: 10 },
	modalOptionText: { fontSize: 15 },
	userCard: { marginBottom: 12, padding: 12, borderRadius: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
	userHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
	userName: { color: colors.text, fontWeight: '800' },
	userPhone: { color: colors.muted },
	empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
	betRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
	betAmount: { color: colors.text, fontWeight: '800' },
	betMeta: { color: colors.muted, fontSize: 12, marginTop: 4 },
	betGame: { color: colors.accent, fontWeight: '900', marginTop: 6 },
	betMobile: { color: colors.text, marginTop: 6 },
	betGameName: { color: colors.muted, marginTop: 4 },
	betUser: { color: colors.muted, marginTop: 6, fontWeight: '700' },
	betRowSpacing: { marginBottom: 12 },
	wallet: { color: colors.text, fontWeight: '700' },
	copyIcon: { marginLeft: 8, padding: 4 },
	copyIconText: { fontSize: 16 },
	wonAmount: { color: '#16a34a', fontWeight: '800', marginTop: 6 },
	lostAmount: { color: '#dc2626', fontWeight: '800', marginTop: 6 },
	statusPill: { paddingHorizontal: 3, paddingVertical: 3, borderRadius: 14, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center' },
	statusPillText: { color: '#111827', fontWeight: '500' },
	statusWon: { backgroundColor: '#d1fae5' },
	statusLost: { backgroundColor: '#fee2e2' },
	statusPending: { backgroundColor: '#fff7ed' },
})
