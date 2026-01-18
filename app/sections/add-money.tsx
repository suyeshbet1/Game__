import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Modal, Pressable, ScrollView } from 'react-native'
import { MaterialIcons, MaterialCommunityIcons, Feather } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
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

export default function AddMoney() {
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
	const [depositModalVisible, setDepositModalVisible] = useState(false)
	const [depositAmount, setDepositAmount] = useState('')
	const [depositTargetUser, setDepositTargetUser] = useState<UserDoc | null>(null)
	const [depositSubmitting, setDepositSubmitting] = useState(false)

	// Fetch initial users (all) on mount
	useEffect(() => {
		let isMounted = true
		const fetchAll = async () => {
			setLoading(true)
			try {
				const snap = await db().collection('users').get()
				if (!isMounted) return
				const list: UserDoc[] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
				setUsers(list)
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load users')
			} finally {
				setLoading(false)
			}
		}
		fetchAll()
		return () => { isMounted = false }
	}, [])

	const onSearch = async (query: string) => {
		setSearch(query)
		setFeedback(null)
		// If query empty, reload all users from Firestore; otherwise filter on UI only
		if (!query) {
			setSelectedUser(null)
			setAmountText('')
			setLoading(true)
			try {
				const snap = await db().collection('users').get()
				const list: UserDoc[] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
				setUsers(list)
			} catch (e: any) {
				setFeedback(e?.message || 'Failed to load users')
			} finally {
				setLoading(false)
			}
		}
	}

	const onPullRefresh = async () => {
		setRefreshing(true)
		try {
			await onSearch('')
		} finally {
			setRefreshing(false)
		}
	}

	// Derived visible list based on active filter and sort
	const getRegTime = (u: UserDoc) => {
		const t = (u as any).createdAt
		if (!t) return 0
		if (typeof t === 'object' && typeof (t as any).toDate === 'function') return (t as any).toDate().getTime()
		return new Date(t).getTime()
	}

	const visibleUsers = useMemo(() => {
		let list = users.slice()
		// UI-side search filter: if typing number, match phone digits; else match name
		const q = String(search || '').trim().toLowerCase()
		if (q) {
			const digitQ = q.replace(/\D/g, '')
			list = list.filter(u => {
				const phoneDigits = String(u.phone || '').replace(/\D/g, '')
				const name = String(u.name || '').toLowerCase()
				if (digitQ) return phoneDigits.includes(digitQ)
				return name.includes(q)
			})
		}
		// Active filter: wallet > 0
		if (activeFilter === 'active') {
			list = list.filter(u => Number(u.wallet || 0) > 0)
		} else if (activeFilter === 'blocked') {
			list = list.filter(u => (u.status || '').toLowerCase() === 'blocked')
		}
		// sort by registered date
		list.sort((a, b) => {
			const ta = getRegTime(a)
			const tb = getRegTime(b)
			return sortDesc ? tb - ta : ta - tb
		})
		return list
	}, [users, activeFilter, sortDesc, search])

	const selectUser = (u: UserDoc) => {
		setSelectedUser(u)
		setAmountText('')
		setFeedback(null)
	}

	const toggleBank = async (u: UserDoc) => {
		if (expandedUserId === u.id) {
			setExpandedUserId(null)
			return
		}
		setExpandedUserId(u.id)
		// fetch bank subcollection for this user if not cached
		if (!bankDetails[u.id]) {
			try {
				const snap = await db().collection('users').doc(u.id).collection('bank').get()
				if (!snap.empty) {
					// take first doc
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

	const openDeposit = (u: UserDoc) => {
		setDepositTargetUser(u)
		setDepositAmount('')
		setDepositModalVisible(true)
	}

	const addMoneyToUser = async (u: UserDoc, amt: number) => {
		setDepositSubmitting(true)
		setFeedback(null)
		const userRef = db().collection('users').doc(u.id)
		try {
			await db().runTransaction(async (tx) => {
				const userSnap = await tx.get(userRef)
				if (!userSnap.exists) throw new Error('User not found')
				const data = userSnap.data() as any
				const preBal: number = Number(data?.wallet || 0)
				const postBal = preBal + amt
				tx.update(userRef, {
					wallet: postBal,
					updatedAt: firestore.FieldValue.serverTimestamp(),
				})
				const mdRef = userRef.collection('manualdeposite').doc()
				tx.set(mdRef, {
					createdAt: firestore.FieldValue.serverTimestamp(),
					phone: data?.phone || null,
					amount: amt,
					preBalance: preBal,
					postBalance: postBal,
					name: data?.name || null,
					method: 'manual',
				})
			})
			// Refresh user data locally
			const fresh = await userRef.get()
			const updated: UserDoc = { id: fresh.id, ...(fresh.data() as any) }
			setUsers(prev => prev.map(xx => (xx.id === updated.id ? updated : xx)))
			// if currently selected user is same, update it too
			if (selectedUser && selectedUser.id === updated.id) setSelectedUser(updated)
			setFeedback('Money added successfully')
			// clear success message after 2 seconds
			setTimeout(() => setFeedback(null), 2000)
			return true
		} catch (e: any) {
			setFeedback(e?.message || 'Failed to add money')
			return false
		} finally {
			setDepositSubmitting(false)
		}
	}

	const confirmDeposit = async () => {
		if (!depositTargetUser) return
		const amt = Number(depositAmount)
		if (!amt || isNaN(amt) || amt <= 0) {
			setFeedback('Enter a valid positive amount')
			return
		}
		// perform deposit while keeping modal open so spinner can show
		const success = await addMoneyToUser(depositTargetUser, amt)
		if (success) {
			setDepositModalVisible(false)
			setDepositAmount('')
			setDepositTargetUser(null)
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

	const addMoney = async () => {
		if (!selectedUser) return
		const amt = Number(amountText)
		if (!amt || isNaN(amt) || amt <= 0) {
			setFeedback('Enter a valid positive amount')
			return
		}
		setSubmitting(true)
		setFeedback(null)
		const userRef = db().collection('users').doc(selectedUser.id)
		try {
			await db().runTransaction(async (tx) => {
				const userSnap = await tx.get(userRef)
				if (!userSnap.exists) throw new Error('User not found')
				const data = userSnap.data() as any
				const preBal: number = Number(data?.wallet || 0)
				const postBal = preBal + amt
				// Update wallet and updatedAt
				tx.update(userRef, {
					wallet: postBal,
					updatedAt: firestore.FieldValue.serverTimestamp(),
				})
				// Create manualdeposite record
				const mdRef = userRef.collection('manualdeposite').doc()
				tx.set(mdRef, {
					createdAt: firestore.FieldValue.serverTimestamp(),
					phone: data?.phone || null,
					amount: amt,
					preBalance: preBal,
					postBalance: postBal,
					name: data?.name || null,
					method: 'manual',
				})
			})
			setFeedback('Money added successfully')
			// Refresh selected user balances in UI
			const fresh = await userRef.get()
			const updated: UserDoc = { id: fresh.id, ...(fresh.data() as any) }
			setSelectedUser(updated)
			// Also refresh list if the user is present
			setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)))
			setAmountText('')
		} catch (e: any) {
			setFeedback(e?.message || 'Failed to add money')
		} finally {
			setSubmitting(false)
		}
	}

	const renderUser = ({ item }: { item: UserDoc }) => (
		<View style={styles.card}>
			<View style={styles.cardHeader}>
				<View style={styles.avatarSmall}>
					<Feather name="user" size={16} color="#fff" />
				</View>
				<View style={styles.nameRow}>
					<Text style={styles.nameText}>{item.name || 'Unknown'}</Text>
					<View style={{ flexDirection: 'row', alignItems: 'center' }}>
						<Text style={styles.phoneText}>{item.phone || '-'}</Text>
						<TouchableOpacity style={styles.copyBtn} onPress={() => handleCopy(item.phone || '')}>
							<MaterialIcons name="content-copy" size={14} color="#6d28d9" />
						</TouchableOpacity>
					</View>
				</View>
				<View style={{ flex: 1 }} />
				{/* Show Blocked pill if status is blocked, otherwise show Active only when wallet > 0 */}
				{((item.status || '').toLowerCase() === 'blocked') ? (
					<View style={[styles.statusPill, { backgroundColor: '#ef4444' }]}> 
						<Text style={styles.statusText}>Blocked</Text>
					</View>
				) : Number(item.wallet || 0) > 0 ? (
					<View style={[styles.statusPill, { backgroundColor: '#10b981' }]}> 
						<Text style={styles.statusText}>Active</Text>
					</View>
				) : null}
			</View>

			<View style={styles.infoRow}>
				{/* Row: USER ID (full width) */}
				<View style={styles.infoRowTwo}>
					<View style={styles.infoColLeft}>
						<Text style={styles.infoLabel}>USER ID</Text>
						<Text style={styles.userIdValue}>{item.id || '-'}</Text>
					</View>
					<View style={styles.infoColRight} />
				</View>

				{/* Row: REGISTERED (left) | PHONE (right) */}
				<View style={styles.infoRowTwo}>
					<View style={styles.infoColLeft}>
						<Text style={styles.infoLabel}>REGISTERED</Text>
						<Text style={styles.infoValue}>{(item as any).createdAt ? ((item as any).createdAt.toDate ? (item as any).createdAt.toDate().toLocaleDateString() : new Date((item as any).createdAt).toLocaleDateString()) : '-'}</Text>
					</View>
					<View style={styles.infoColRight}>
						<Text style={styles.infoLabel}>PHONE</Text>
						<Text style={styles.infoValue}>{item.phone || '-'}</Text>
					</View>
				</View>

				{/* Row: NAME (left) | BALANCE (right) */}
				<View style={styles.infoRowTwo}>
					<View style={styles.infoColLeft}>
						<Text style={styles.infoLabel}>NAME</Text>
						<Text style={styles.infoValue}>{item.name || '-'}</Text>
					</View>
					<View style={styles.infoColRight}>
						<Text style={styles.infoLabel}>BALANCE</Text>
						<Text style={styles.infoValue}>₹{Number(item.wallet || 0)}</Text>
					</View>
				</View>
			</View>

			<View style={styles.divider} />

			<TouchableOpacity style={styles.bankRow} onPress={() => toggleBank(item)}>
				<MaterialCommunityIcons name="bank" size={18} color="#6d28d9" />
				<Text style={styles.bankText}>  View Bank Details</Text>
				<Text style={styles.chev}>{expandedUserId === item.id ? ' ▲' : ' ▼'}</Text>
			</TouchableOpacity>

			{/* Always visible action buttons below the View Bank Details row */}
			<View style={styles.bankActionsRow}>
				<TouchableOpacity style={styles.depositBtn} onPress={() => openDeposit(item)}>
					<Text style={styles.depositBtnText}>Deposit</Text>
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
								// Skip internal id field
								if (k === 'id') return null
								// Don't render UPI row when there's no UPI value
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
								if (k === 'updatedAt' && v) {
									value = (v.toDate ? v.toDate() : new Date(v)).toLocaleString()
								}
								return (
									<View key={k} style={styles.bankRowItem}>
										<Text style={styles.bankLabel}>{label}</Text>
										<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
											<Text style={k === 'updatedAt' ? styles.bankValueUpdated : styles.bankValue}>{String(value)}</Text>
											{String(value) ? (
												<TouchableOpacity style={styles.copyBtn} onPress={() => handleCopy(String(value))}>
													<MaterialIcons name="content-copy" size={14} color="#6d28d9" />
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
				<View style={styles.headerLeft}>
					<View style={styles.headerIcon}>
						<MaterialCommunityIcons name="account-group" size={22} color="#6d28d9" />
					</View>
					<Text style={styles.headerTitle}>Users</Text>
				</View>
				<View style={styles.headerRight}>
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
				{loading ? (
					<ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} />
				) : (
					<FlatList
						data={visibleUsers}
						keyExtractor={(u) => u.id}
						renderItem={renderUser}
						ListEmptyComponent={<Text style={styles.empty}>No users found</Text>}
						style={{ flex: 1 }}
						refreshing={refreshing}
						onRefresh={onPullRefresh}
					/>
				)}

			{selectedUser && (
				<View style={styles.panel}>
					<Text style={styles.panelTitle}>Selected User</Text>
					<Text style={styles.panelLine}>Name: {selectedUser.name || 'Unknown'}</Text>
					<Text style={styles.panelLine}>Phone: {selectedUser.phone || '-'}</Text>
					<Text style={styles.panelLine}>Current Wallet: {Number(selectedUser.wallet || 0)}</Text>
					<Text style={styles.panelLine}>Status: {selectedUser.status || '-'}</Text>
					<TextInput
						value={amountText}
						onChangeText={setAmountText}
						placeholder="Enter amount"
						placeholderTextColor={colors.muted}
						keyboardType="numeric"
						style={styles.amount}
					/>
					<TouchableOpacity disabled={submitting} style={styles.addBtn} onPress={addMoney}>
						<Text style={styles.addBtnText}>{submitting ? 'Adding…' : 'Add Money'}</Text>
					</TouchableOpacity>
				</View>
			)}

			{/* Deposit modal */}
			<Modal visible={depositModalVisible} transparent animationType="fade">
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>Deposit to {depositTargetUser?.name || ''}</Text>
						<TextInput value={depositAmount} onChangeText={setDepositAmount} keyboardType="numeric" placeholder="Enter amount" style={styles.modalInput} />
						<View style={styles.modalActions}>
							<Pressable style={[styles.modalActionBtn, styles.modalActionBtnPrimary]} onPress={confirmDeposit} disabled={depositSubmitting}>
								{depositSubmitting ? (
									<ActivityIndicator color="#ffffff" />
								) : (
									<Text style={styles.modalActionText}>Deposit</Text>
								)}
							</Pressable>
							<Pressable style={[styles.modalActionBtn, styles.modalActionBtnWarn]} onPress={() => setDepositModalVisible(false)} disabled={depositSubmitting}>
								<Text style={styles.modalActionText}>Cancel</Text>
							</Pressable>
						</View>
					</View>
				</View>
			</Modal>

			{!!feedback && <Text style={styles.feedback}>{feedback}</Text>}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: '#f8fafc' },
		header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, backgroundColor: '#fff' },
		headerLeft: { flexDirection: 'row', alignItems: 'center' },
		headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
		headerTitle: { fontSize: 22, fontWeight: '700', color: '#111827' },
		headerRight: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
		searchWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f4f6', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, flex: 1, marginRight: 8 },
		searchInput: { marginLeft: 8, flex: 1, color: colors.text, padding: 0 },
		sortBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3e8ff', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
		sortText: { color: '#6d28d9', marginLeft: 6, fontWeight: '600' },
		filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: '#fff', justifyContent: 'flex-start' },
		filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eee', marginRight: 8 },
		filterActive: { backgroundColor: '#6d28d9', borderColor: 'transparent', paddingVertical: 6 },
		filterText: { color: '#374151', fontWeight: '600' },
		filterActiveText: { color: '#fff' },
		filterActiveSmall: { backgroundColor: '#6d28d9', borderColor: 'transparent', paddingVertical: 4 },
		filterActiveTextSmall: { color: '#fff', fontWeight: '700' },
		empty: { color: colors.muted, textAlign: 'center', marginTop: 12 },
		card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginHorizontal: 16, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
		cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
		avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
		avatarSmall: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
		nameRow: { flexDirection: 'column' },
		nameText: { fontSize: 18, fontWeight: '500', color: '#111827' },
		phoneText: { fontSize: 14, color: '#6b7280', marginTop: 2, fontWeight: '500' },
		statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
		statusText: { color: '#fff', fontWeight: '700' },
		infoRow: { flexDirection: 'column', marginTop: 4 },
		infoRowTwo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
		infoColLeft: { flex: 1, alignItems: 'flex-start' },
		infoColRight: { flex: 1, alignItems: 'flex-end' },
		infoCol: { width: '100%', alignItems: 'flex-start', marginBottom: 8 },
		infoLabel: { fontSize: 12, color: '#6d28d9', fontWeight: '700' },
		infoValue: { fontSize: 14, color: '#111827', marginTop: 6, fontWeight: '700' },
		userIdValue: { fontSize: 13, color: colors.muted, marginTop: 6, fontWeight: '400' },
		divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#e6e6e6', marginTop: 12 },
		bankRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 12 },
		bankText: { color: '#6d28d9', fontWeight: '700' },
		chev: { color: '#6d28d9', marginLeft: 8 },
		bankDetails: { paddingTop: 12, paddingBottom: 12 },
		bankRowItem: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#f1f1f1' },
		bankLabel: { color: '#6d28d9', fontWeight: '700', fontSize: 12 },
			bankValue: { color: '#111827', fontWeight: '600', fontSize: 16, marginTop: 6 },
			bankValueUpdated: { color: '#111827', fontWeight: '400', fontSize: 13, marginTop: 6 },
		copyBtn: { marginLeft: 8, padding: 6 },
		bankActionsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
		depositBtn: { backgroundColor: '#08c66dff', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 },
		depositBtnText: { color: '#fff', fontWeight: '700' },
		cancelBtn: { backgroundColor: '#ef4444', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8 },
		cancelBtnText: { color: '#fff', fontWeight: '700' },
		modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
		modalCard: { width: '90%', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
		modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
		modalInput: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
		modalActions: { flexDirection: 'row', justifyContent: 'space-between' },
		modalActionBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 8 },
		modalActionBtnPrimary: { backgroundColor: '#10b981', marginRight: 8 },
		modalActionBtnWarn: { backgroundColor: '#ef4444' },
		modalActionText: { color: '#fff', fontWeight: '700' },
		panel: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
			paddingTop: 12,
			paddingHorizontal: 16,
			backgroundColor: '#fff'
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
		addBtn: {
			backgroundColor: colors.accent,
			borderRadius: 8,
			paddingVertical: 12,
			alignItems: 'center',
			marginTop: 10,
		},
		addBtnText: { color: '#ffffff', fontWeight: '700' },
		feedback: { color: colors.text, textAlign: 'center', marginTop: 10 },
	})
