import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { Modal, Pressable } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import firestore from '@react-native-firebase/firestore'

type UserDoc = {
	id: string
	name?: string
	phone?: string
	email?: string
	deviceId?: string
	wallet?: number
	status?: string
}

export default function TodayWithdrawnMoneyByAdmin() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])

	const [search, setSearch] = useState('')
	const [users, setUsers] = useState<UserDoc[]>([])
	const [activeFilter, setActiveFilter] = useState<'all'|'active'|'blocked'>('all')
	const [sortDesc, setSortDesc] = useState<boolean>(true)
	const [loading, setLoading] = useState(false)
	const [refreshing, setRefreshing] = useState(false)
	const [selectedUser, setSelectedUser] = useState<UserDoc | null>(null)
	const [amountText, setAmountText] = useState('')
	const [submitting, setSubmitting] = useState(false)
	const [feedback, setFeedback] = useState<string | null>(null)
	const [expandedUserId, setExpandedUserId] = useState<string | null>(null)
	const [bankDetails, setBankDetails] = useState<Record<string, any>>({})
	const [withdrawModalVisible, setWithdrawModalVisible] = useState(false)
	const [withdrawAmount, setWithdrawAmount] = useState('')
	const [withdrawTargetUser, setWithdrawTargetUser] = useState<UserDoc | null>(null)
	const [withdrawSubmitting, setWithdrawSubmitting] = useState(false)

	useEffect(() => {
		let mounted = true
		const fetchAll = async () => {
			setLoading(true)
			try {
				const snap = await db().collection('users').get()
				if (!mounted) return
				setUsers(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })))
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load users')
			} finally {
				setLoading(false)
			}
		}
		fetchAll()
		return () => { mounted = false }
	}, [])

	const onRefreshList = async () => {
		setRefreshing(true)
		setFeedback(null)
		try {
			const snap = await db().collection('users').get()
			setUsers(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })))
		} catch (e: any) {
			setFeedback(e?.message || 'Failed to reload users')
		} finally {
			setRefreshing(false)
		}
	}

	const onSearch = (q: string) => {
		setSearch(q)
		setFeedback(null)
		setSelectedUser(null)
	}

	const selectUser = (u: UserDoc) => {
		setSelectedUser(u)
		setAmountText('')
		setFeedback(null)
	}

	const toggleBank = async (u: UserDoc) => {
		if (expandedUserId === u.id) { setExpandedUserId(null); return }
		setExpandedUserId(u.id)
		if (!bankDetails[u.id]) {
			try {
				const snap = await db().collection('users').doc(u.id).collection('bank').get()
				if (!snap.empty) {
					const d = snap.docs[0]
					setBankDetails(prev => ({ ...prev, [u.id]: { id: d.id, ...(d.data() as any) } }))
				} else {
					setBankDetails(prev => ({ ...prev, [u.id]: null }))
				}
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load bank details')
			}
		}
	}

	const handleCopy = async (text: string) => {
		if (!text) return
		try {
			await Clipboard.setStringAsync(String(text))
			setFeedback('Copied to clipboard')
			setTimeout(() => setFeedback(null), 1500)
		} catch (e: any) {
			setFeedback('Copy failed')
			setTimeout(() => setFeedback(null), 1500)
		}
	}

	const openWithdrawModal = (u: UserDoc) => {
		setWithdrawTargetUser(u)
		setWithdrawAmount('')
		setWithdrawModalVisible(true)
	}

	const confirmWithdraw = async () => {
		if (!withdrawTargetUser) return
		const amt = Number(withdrawAmount)
		if (!amt || isNaN(amt) || amt <= 0) { setFeedback('Enter a valid positive amount'); return }
		setWithdrawSubmitting(true)
		setFeedback(null)
		const userRef = db().collection('users').doc(withdrawTargetUser.id)
		try {
			await db().runTransaction(async (tx) => {
				const snap = await tx.get(userRef)
				if (!snap.exists) throw new Error('User not found')
				const data = snap.data() as any
				const preBal = Number(data?.wallet || 0)
				if (amt > preBal) throw new Error('Insufficient balance')
				const postBal = preBal - amt
				tx.update(userRef, { wallet: postBal, updatedAt: firestore.FieldValue.serverTimestamp() })
				const wRef = userRef.collection('manualwithdrawal').doc()
				tx.set(wRef, {
					createdAt: firestore.FieldValue.serverTimestamp(),
					phone: data?.phone || null,
					amount: amt,
					preBalance: preBal,
					postBalance: postBal,
					name: data?.name || null,
					method: 'manual',
				})
			})
			// refresh locally
			const fresh = await userRef.get()
			const updated: UserDoc = { id: fresh.id, ...(fresh.data() as any) }
			setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)))
			if (selectedUser && selectedUser.id === updated.id) setSelectedUser(updated)
			setFeedback('Withdrawal successful')
			setTimeout(() => setFeedback(null), 2000)
			setWithdrawModalVisible(false)
			setWithdrawTargetUser(null)
			setExpandedUserId(null)
		} catch (e: any) {
			const msg = e?.message || 'Failed to withdraw'
			setFeedback(msg)
		} finally {
			setWithdrawSubmitting(false)
		}
	}

	const withdrawMoney = async () => {
		if (!selectedUser) return
		const amt = Number(amountText)
		if (!amt || isNaN(amt) || amt <= 0) {
			Alert.alert('Invalid amount', 'Enter a valid positive amount')
			setFeedback('Enter a valid positive amount')
			return
		}
		const userRef = db().collection('users').doc(selectedUser.id)
		setSubmitting(true)
		setFeedback(null)
		try {
			await db().runTransaction(async (tx) => {
				const snap = await tx.get(userRef)
				if (!snap.exists) throw new Error('User not found')
				const data = snap.data() as any
				const preBal = Number(data?.wallet || 0)
				if (amt > preBal) {
					throw new Error('Insufficient balance')
				}
				const postBal = preBal - amt
				tx.update(userRef, {
					wallet: postBal,
					updatedAt: firestore.FieldValue.serverTimestamp(),
				})
				const wRef = userRef.collection('manualwithdrawal').doc()
				tx.set(wRef, {
					createdAt: firestore.FieldValue.serverTimestamp(),
					phone: data?.phone || null,
					amount: amt,
					preBalance: preBal,
					postBalance: postBal,
					name: data?.name || null,
					method: 'manual',
				})
			})
			setFeedback('Withdrawal successful')
			const fresh = await userRef.get()
			const updated: UserDoc = { id: fresh.id, ...(fresh.data() as any) }
			setSelectedUser(updated)
			setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)))
			setAmountText('')
		} catch (e: any) {
			const msg = e?.message || 'Failed to withdraw'
			if (msg.includes('Insufficient')) {
				Alert.alert('Invalid amount', 'Amount exceeds current wallet balance')
			}
			setFeedback(msg)
		} finally {
			setSubmitting(false)
		}
	}

	const fmtDate = (v: any) => {
		try {
			if (!v) return '-'
			// Firestore Timestamp
			if (v?.toDate) return v.toDate().toLocaleDateString()
			return new Date(v).toLocaleDateString()
		} catch (e) { return '-' }
	}

	const getRegTime = (u: UserDoc) => {
		const t = (u as any).createdAt
		if (!t) return 0
		if (typeof t === 'object' && typeof (t as any).toDate === 'function') return (t as any).toDate().getTime()
		return new Date(t).getTime()
	}

	const visibleUsers = useMemo(() => {
		let list = users.slice()
		if (activeFilter === 'active') {
			list = list.filter(u => Number(u.wallet || 0) > 0)
		} else if (activeFilter === 'blocked') {
			list = list.filter(u => (u.status || '').toLowerCase() === 'blocked')
		}
		const q = search.trim().toLowerCase()
		if (q) {
			const qDigits = q.replace(/\D/g, '')
			list = list.filter(u => {
				const name = (u.name || '').toLowerCase()
				const phone = (u.phone || '')
				const phoneDigits = phone.replace(/\D/g, '')
				const matchName = name.includes(q)
				const matchPhone = qDigits ? phoneDigits.includes(qDigits) : false
				return matchName || matchPhone
			})
		}
		list.sort((a, b) => {
			const ta = getRegTime(a)
			const tb = getRegTime(b)
			return sortDesc ? tb - ta : ta - tb
		})
		return list
	}, [users, activeFilter, sortDesc, search])

	const renderUser = ({ item }: { item: UserDoc }) => (
		<View style={styles.card}>
			<View style={styles.cardRow}>
				<View style={styles.avatar}>
					<MaterialCommunityIcons name="account" size={22} color="#fff" />
				</View>
				<View style={styles.cardHeader}>
					<Text style={styles.userName}>{item.name || 'Unknown'}</Text>
					<Text style={styles.userMeta}>{item.phone}</Text>
				</View>
				<View style={{ alignItems: 'flex-end' }}>
					{/* Show Blocked pill if status is blocked, otherwise show Active only when wallet > 0 */}
					{((item.status || '').toLowerCase() === 'blocked') ? (
						<View style={[styles.pill, styles.pillBlocked]}> 
							<Text style={styles.pillText}>Blocked</Text>
						</View>
					) : Number(item.wallet || 0) > 0 ? (
						<View style={[styles.pill, styles.pillActive]}> 
							<Text style={styles.pillText}>Active</Text>
						</View>
					) : null}
				</View>
			</View>

			<View style={styles.infoGrid}>
				<View style={styles.infoCol}>
					<Text style={styles.infoLabel}>USER ID</Text>
					<Text style={styles.infoValueId}>{item.id}</Text>
					{/* below USER ID: left column (REGISTERED, NAME) and right column (PHONE, BALANCE) */}
					<View style={{ flexDirection: 'row', marginTop: 8 }}>
						<View style={{ flex: 1, alignItems: 'flex-start' }}>
							<Text style={styles.infoLabel}>REGISTERED</Text>
							<Text style={styles.infoValue}>{fmtDate((item as any).createdAt)}</Text>
							<Text style={[styles.infoLabel, { marginTop: 8 }]}>NAME</Text>
							<Text style={styles.infoValue}>{item.name || '-'}</Text>
						</View>
						<View style={{ flex: 1, alignItems: 'flex-end' }}>
							<Text style={styles.infoLabel}>PHONE</Text>
							<Text style={styles.infoValue}>{item.phone || '-'}</Text>
							<Text style={[styles.infoLabel, { marginTop: 8 }]}>BALANCE</Text>
							<Text style={styles.infoValue}>₹{Number(item.wallet || 0)}</Text>
						</View>
					</View>
				</View>
			</View>

			<TouchableOpacity style={styles.viewBankRow} onPress={() => toggleBank(item)}>
				<View style={{ flexDirection: 'row', alignItems: 'center' }}>
					<MaterialCommunityIcons name="bank" size={18} color="#6d28d9" />
					<Text style={styles.viewBankText}>  View Bank Details</Text>
				</View>
				<MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
			</TouchableOpacity>

			{/* Always visible action buttons below the View Bank Details row */}
			<View style={styles.bankActionsRow}>
				<TouchableOpacity style={styles.withdrawBtn} onPress={() => openWithdrawModal(item)}>
					<Text style={styles.withdrawBtnText}>Withdraw</Text>
				</TouchableOpacity>
				<TouchableOpacity style={styles.cancelBtn} onPress={() => setExpandedUserId(null)}>
					<Text style={styles.cancelBtnText}>Cancel</Text>
				</TouchableOpacity>
			</View>
			{expandedUserId === item.id && (
				<View style={styles.bankDetails}>
					{bankDetails[item.id] ? (
						<>
							{Object.entries(bankDetails[item.id]).map(([k, v]) => {
								if (k === 'id') return null
								if (/upi/i.test(k) && (v === null || v === undefined || String(v).trim() === '')) return null
								let label = k
								if (k === 'accountNo') label = 'ACCOUNT NUMBER'
								else if (k === 'holderName') label = 'ACCOUNT NAME'
								else if (k === 'ifsc') label = 'IFSC CODE'
								else if (k === 'method') label = 'METHOD'
								else if (k === 'phone') label = 'PHONE'
								else if (k === 'updatedAt') label = 'UPDATED AT'
								else if (k === 'upiId') label = 'UPI ID'
								let value = v
								if (k === 'updatedAt' && v) value = (v.toDate ? v.toDate() : new Date(v)).toLocaleString()
								return (
									<View key={k} style={styles.bankRowItem}>
										<Text style={styles.bankLabel}>{label}</Text>
										<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
											<Text style={k === 'updatedAt' ? styles.bankValueUpdated : styles.bankValue}>{String(value)}</Text>
											{String(value) ? (
												<TouchableOpacity style={styles.copyBtn} onPress={() => handleCopy(String(value))}>
													<MaterialIcons name="content-copy" size={18} color="#6d28d9" />
												</TouchableOpacity>
											) : null}
										</View>
									</View>
								)
							})}
						</>
					) : (
						<Text style={styles.empty}>No bank details</Text>
					)}
				</View>
			)}
		</View>
	)

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.header}>
				{/* Title row */}
				<View style={styles.headerLeft}>
					<View style={styles.headerIcon}>
						<MaterialCommunityIcons name="account-group" size={22} color="#6d28d9" />
					</View>
					<Text style={styles.headerTitle}>WITHDRAWN MONEY {'\n'} BY ADMIN</Text>
				</View>

				{/* Search + Sort row (full width) */}
				<View style={styles.headerRow}>
					<View style={styles.searchWrap}>
						<MaterialCommunityIcons name="magnify" size={18} color="#9CA3AF" />
						<TextInput
							value={search}
							onChangeText={onSearch}
							placeholder="Search by mobile or name"
							placeholderTextColor={colors.muted}
							style={styles.searchInput}
							keyboardType="phone-pad"
							autoCapitalize="none"
						/>
					</View>
					<TouchableOpacity style={styles.sortBtn} onPress={() => setSortDesc(true)}>
						<MaterialIcons name="sort" size={18} color="#6d28d9" />
						<Text style={styles.sortText}>Sort</Text>
					</TouchableOpacity>
				</View>
			</View>

			<View style={styles.filterRow}>
				<TouchableOpacity style={[styles.filterPill, activeFilter === 'all' ? styles.filterActive : null]} onPress={() => setActiveFilter('all')}>
					<Text style={[styles.filterText, activeFilter === 'all' ? styles.filterActiveText : null]}>All</Text>
				</TouchableOpacity>
				<TouchableOpacity style={[styles.filterPill, activeFilter === 'active' ? styles.filterActiveSmall : null]} onPress={() => setActiveFilter('active')}>
					<Text style={[styles.filterText, activeFilter === 'active' ? styles.filterActiveTextSmall : null]}>Active</Text>
				</TouchableOpacity>
				<TouchableOpacity style={[styles.filterPill, activeFilter === 'blocked' ? styles.filterActive : null]} onPress={() => setActiveFilter('blocked')}>
					<Text style={[styles.filterText, activeFilter === 'blocked' ? styles.filterActiveText : null]}>Blocked</Text>
				</TouchableOpacity>
			</View>
			{loading && !refreshing ? (
				<ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />
			) : null}
			<FlatList
				data={visibleUsers}
				keyExtractor={(u) => u.id}
				renderItem={renderUser}
				ListEmptyComponent={<Text style={styles.empty}>No users found</Text>}
				style={{ flex: 1 }}
				refreshing={refreshing}
				onRefresh={onRefreshList}
			/>

			{selectedUser && (
				<View style={styles.panel}>
					<View style={styles.cardRow}>
						<View style={styles.avatar}>
							<MaterialCommunityIcons name="account" size={22} color="#fff" />
						</View>
						<View style={styles.cardHeader}>
							<Text style={styles.userName}>{selectedUser.name || 'Unknown'}</Text>
							<Text style={styles.userMeta}>{selectedUser.phone || '-'}</Text>
						</View>
							<View>
								{((selectedUser.status || '').toLowerCase() === 'blocked') ? (
									<View style={[styles.pill, styles.pillBlocked]}> 
										<Text style={styles.pillText}>Blocked</Text>
									</View>
								) : Number(selectedUser.wallet || 0) > 0 ? (
									<View style={[styles.pill, styles.pillActive]}> 
										<Text style={styles.pillText}>Active</Text>
									</View>
								) : null}
							</View>
					</View>
					<View style={{ marginTop: 8 }}>
						<Text style={styles.panelLine}>Current Wallet: ₹{Number(selectedUser.wallet || 0)}</Text>
						<Text style={styles.panelLine}>Status: {selectedUser.status || '-'}</Text>
					</View>
					<TextInput
						value={amountText}
						onChangeText={setAmountText}
						placeholder="Enter amount to withdraw"
						placeholderTextColor={colors.muted}
						keyboardType="numeric"
						style={styles.amount}
					/>
					<TouchableOpacity disabled={submitting} style={styles.actionBtn} onPress={withdrawMoney}>
						<Text style={styles.actionBtnText}>{submitting ? 'Withdrawing…' : 'Withdraw'}</Text>
					</TouchableOpacity>
				</View>
			)}

			{!!feedback && <Text style={styles.feedback}>{feedback}</Text>}
			{/* Withdraw modal */}
			<Modal visible={withdrawModalVisible} transparent animationType="fade">
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>Withdraw from {withdrawTargetUser?.name || ''}</Text>
						<TextInput value={withdrawAmount} onChangeText={setWithdrawAmount} keyboardType="numeric" placeholder="Enter amount" style={styles.modalInput} />
						<View style={styles.modalActions}>
							<Pressable style={[styles.modalActionBtn, styles.modalActionBtnWarn]} onPress={confirmWithdraw} disabled={withdrawSubmitting}>
								{withdrawSubmitting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.modalActionText}>Withdraw</Text>}
							</Pressable>
							<Pressable style={[styles.modalActionBtn, styles.modalActionBtnPrimary]} onPress={() => setWithdrawModalVisible(false)} disabled={withdrawSubmitting}>
								<Text style={styles.modalActionText}>Cancel</Text>
							</Pressable>
						</View>
					</View>
				</View>
			</Modal>
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
		title: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 8 },
		search: {
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.card,
			color: colors.text,
			borderRadius: 8,
			paddingHorizontal: 12,
			paddingVertical: 10,
		},
		header: { paddingHorizontal: 1, paddingTop: 1, paddingBottom: 8, backgroundColor: '#fff', },
		headerLeft: { flexDirection: 'row', alignItems: 'center' },
		headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
		headerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
		headerRight: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
		headerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
		searchWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f4f6', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, flex: 1, marginRight: 8 },
		searchInput: { marginLeft: 8, flex: 1, color: colors.text, padding: 0 },
		sortBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3e8ff', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
		sortText: { color: '#6d28d9', marginLeft: 6, fontWeight: '600' },
		filterRow: { flexDirection: 'row', paddingVertical: 8, justifyContent: 'flex-start' },
		filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eee', marginRight: 8 },
		filterActive: { backgroundColor: '#6d28d9', borderColor: 'transparent', paddingVertical: 6 },
		filterText: { color: '#374151', fontWeight: '600' },
		filterActiveText: { color: '#fff' },
		filterActiveSmall: { backgroundColor: '#6d28d9', borderColor: 'transparent', paddingVertical: 4 },
		filterActiveTextSmall: { color: '#fff', fontWeight: '700' },
 		/* card style matching uploaded design */
		card: {
			backgroundColor: '#fff',
			borderRadius: 12,
			padding: 14,
			marginBottom: 12,
			shadowColor: '#000',
			shadowOpacity: 0.04,
			shadowRadius: 8,
			elevation: 2,
		},
 		cardRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
		avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
 		cardHeader: { flex: 1 },
		userName: { color: '#6d28d9', fontSize: 18, fontWeight: '500' },
		userMeta: { color: '#6b7280', fontSize: 14, marginTop: 2, fontWeight: '500' },
		pill: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
		pillActive: { backgroundColor: '#10b981' },
		pillBlocked: { backgroundColor: '#ef4444' },
		pillText: { color: '#fff', fontSize: 12, fontWeight: '600' },
		infoGrid: { flexDirection: 'row', paddingTop: 6, paddingBottom: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
		infoCol: { flex: 1, paddingVertical: 8 },
		infoLabel: { color: '#6d28d9', fontSize: 12, marginBottom: 4, fontWeight: '700' },
		infoValue: { color: '#111827', fontSize: 14, fontWeight: '700' },
		infoValueId: { color: colors.muted, fontSize: 13, marginTop: 6, fontWeight: '400' },
		viewBankRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 },
		viewBankText: { color: '#6d28d9', fontSize: 15, fontWeight: '600' },
		empty: { color: colors.muted, textAlign: 'center', marginTop: 12 },
		bankDetails: { paddingTop: 12, paddingBottom: 12, paddingHorizontal: 8 },
		bankRowItem: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#f1f1f1' },
		bankLabel: { color: '#6d28d9', fontWeight: '700', fontSize: 12 },
		bankValue: { color: '#111827', fontWeight: '600', fontSize: 16, marginTop: 6 },
		bankValueUpdated: { color: '#111827', fontWeight: '400', fontSize: 13, marginTop: 6 },
		copyBtn: { marginLeft: 8, padding: 6 },
		bankActionsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
		withdrawBtn: { backgroundColor: '#ef4444', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 },
		withdrawBtnText: { color: '#fff', fontWeight: '700' },
		cancelBtn: { backgroundColor: '#10b981', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 },
		cancelBtnText: { color: '#fff', fontWeight: '700' },
		modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
		modalCard: { width: '90%', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
		modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
		modalInput: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
		modalActions: { flexDirection: 'row', justifyContent: 'space-between' },
		modalActionBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 8 },
		modalActionBtnWarn: { backgroundColor: '#ef4444', marginRight: 8 },
		modalActionBtnPrimary: { backgroundColor: '#10b981' },
		modalActionText: { color: '#fff', fontWeight: '700' },
		panel: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
			paddingTop: 12,
		},
		panelTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 6 },
		panelLine: { color: colors.text, fontSize: 14, marginBottom: 4 },
		amount: {
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.card,
			color: colors.text,
			borderRadius: 8,
			paddingHorizontal: 12,
			paddingVertical: 10,
			marginTop: 8,
		},
		actionBtn: {
			backgroundColor: colors.accent,
			borderRadius: 8,
			paddingVertical: 12,
			alignItems: 'center',
			marginTop: 10,
		},
		actionBtnText: { color: '#ffffff', fontWeight: '700' },
		feedback: { color: colors.text, textAlign: 'center', marginTop: 10 },
	})
