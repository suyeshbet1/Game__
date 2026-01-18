import React, { useEffect, useMemo, useState, useRef } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, TextInput, Modal, RefreshControl } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db, auth } from '../../firebaseConfig'

type ReqDoc = {
	DateofReq?: string
	TimeofReq?: string
	accountNo?: string
	ifsc?: string
	postbalance?: number
	prebalance?: number
	requestedByUid?: string
	status?: string
	withdrawalammount?: number
	createdAt?: any
	updatedAt?: any
}

export default function WithdrawalRequest() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])

	const [loading, setLoading] = useState(true)
	const [requests, setRequests] = useState<Array<{ id: string; data: ReqDoc; docRef?: any }>>([])
	const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all')
	const [filterModalVisible, setFilterModalVisible] = useState(false)
	const [processingId, setProcessingId] = useState<string | null>(null)
	const [searchPhone, setSearchPhone] = useState<string>('')
	const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
	const [refreshing, setRefreshing] = useState(false)
	const mountedRef = useRef(true)

	useEffect(() => {
		mountedRef.current = true
		// Avoid requiring a composite index by not ordering server-side on collectionGroup.
		const q = db().collectionGroup('userWithdrawal')
		const unsub = q.onSnapshot(async (snap: any) => {
			if (!mountedRef.current) return
			const itemsRaw: Array<{ id: string; data: ReqDoc; docRef?: any }> = []
			snap.docs.forEach((d: any) => itemsRaw.push({ id: d.id, data: d.data() as ReqDoc, docRef: d.ref }))
			// Enrich with user info (name, mobile) and holder fields from the doc
			const enriched = await Promise.all(itemsRaw.map(async (it) => {
				const out: any = { ...it }
				// holder fields commonly used
				out.holderName = (it.data as any).holderName || (it.data as any).holder || ''
				out.holderPhone = (it.data as any).holderPhone || (it.data as any).holderNumber || (it.data as any).holder_mobile || ''
				out.upiId = (it.data as any).upiId || (it.data as any).upi || ''
				// bank phone: some docs use `phone` for bank contact — treat as bankPhone
				out.bankPhone = (it.data as any).phone || (it.data as any).bankPhone || ''
				const uid = (it.data as any).requestedByUid
				if (uid) {
					try {
						const userSnap = await db().collection('users').doc(uid).get()
						if (userSnap && userSnap.exists) {
							const ud: any = userSnap.data() || {}
							out.userName = ud.name || ud.displayName || ud.fullName || ''
							out.userMobile = ud.mobile || ud.phone || ud.phoneNumber || ''
						}
					} catch (e) {
						// ignore individual user fetch errors
					}
				}
				return out
			}))
			// Sort client-side by createdAt (descending)
			const getTime = (v: any) => {
				if (!v) return 0
				if (typeof v === 'number') return v
				if (v && typeof v.toDate === 'function') return v.toDate().getTime()
				const parsed = Date.parse(String(v))
				return isNaN(parsed) ? 0 : parsed
			}
			enriched.sort((a: any, b: any) => getTime(b.data.createdAt) - getTime(a.data.createdAt))
			setRequests(enriched)
			setLoading(false)
		},
		(err: any) => {
			setLoading(false)
			Alert.alert('Error', err?.message || 'Failed to load requests')
		})
		return () => { mountedRef.current = false; unsub() }
	}, [])

	// One-time fetch used by pull-to-refresh to re-query and update UI without clearing search
	const fetchRequests = async () => {
		setRefreshing(true)
		try {
			const snap = await db().collectionGroup('userWithdrawal').get()
			const itemsRaw: Array<{ id: string; data: ReqDoc; docRef?: any }> = []
			snap.docs.forEach((d: any) => itemsRaw.push({ id: d.id, data: d.data() as ReqDoc, docRef: d.ref }))
			const enriched = await Promise.all(itemsRaw.map(async (it) => {
				const out: any = { ...it }
				out.holderName = (it.data as any).holderName || (it.data as any).holder || ''
				out.holderPhone = (it.data as any).holderPhone || (it.data as any).holderNumber || (it.data as any).holder_mobile || ''
				out.upiId = (it.data as any).upiId || (it.data as any).upi || ''
				out.bankPhone = (it.data as any).phone || (it.data as any).bankPhone || ''
				const uid = (it.data as any).requestedByUid
				if (uid) {
					try {
						const userSnap = await db().collection('users').doc(uid).get()
						if (userSnap && userSnap.exists) {
							const ud: any = userSnap.data() || {}
							out.userName = ud.name || ud.displayName || ud.fullName || ''
							out.userMobile = ud.mobile || ud.phone || ud.phoneNumber || ''
						}
					} catch (e) { }
				}
				return out
			}))
			const getTime = (v: any) => {
				if (!v) return 0
				if (typeof v === 'number') return v
				if (v && typeof v.toDate === 'function') return v.toDate().getTime()
				const parsed = Date.parse(String(v))
				return isNaN(parsed) ? 0 : parsed
			}
			enriched.sort((a: any, b: any) => getTime(b.data.createdAt) - getTime(a.data.createdAt))
			if (mountedRef.current) setRequests(enriched)
		} catch (e) {
			// ignore
		} finally {
			setRefreshing(false)
		}
	}

	const filtered = requests.filter((r: any) => {
		if (filter !== 'all' && (r.data.status ?? 'pending') !== filter) return false
		if (searchPhone && searchPhone.trim().length>0) {
			const phone = String((r as any).userMobile || '').toLowerCase()
			return phone.includes(searchPhone.trim().toLowerCase())
		}
		return true
	})

	const openFilterModal = () => setFilterModalVisible(true)
	const closeFilterModal = () => setFilterModalVisible(false)
	const applyFilter = (f: 'all'|'pending'|'completed'|'rejected') => { setFilter(f); closeFilterModal() }

	const formatDateTime = (v: any) => {
		try {
			if (!v) return '-'
			if (typeof v === 'object' && typeof v.toDate === 'function') return v.toDate().toLocaleString()
			const parsed = Date.parse(String(v))
			if (!isNaN(parsed)) return new Date(parsed).toLocaleString()
			return String(v)
		} catch (e) { return '-' }
	}

	const capitalize = (s: any) => {
		try {
			if (!s) return ''
			const str = String(s)
			return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase()
		} catch (e) { return String(s) }
	}

	const confirmApprove = (r: { id: string; data: ReqDoc; docRef?: any }) => {
		Alert.alert('Approve', 'Approve this withdrawal request?', [
			{ text: 'Cancel', style: 'cancel' },
			{ text: 'Approve', onPress: () => doApprove(r) }
		])
	}

	const confirmReject = (r: { id: string; data: ReqDoc; docRef?: any }) => {
		Alert.alert('Reject', 'Reject this withdrawal request and refund amount to user?', [
			{ text: 'Cancel', style: 'cancel' },
			{ text: 'Reject', style: 'destructive', onPress: () => doReject(r) }
		])
	}

	const serverTs = () => {
		try {
			const fv = (db as any).FieldValue
			if (fv && typeof fv.serverTimestamp === 'function') return fv.serverTimestamp()
		} catch (e) {}
		return new Date()
	}

	const doApprove = async (r: { id: string; data: ReqDoc; docRef?: any }) => {
		if (!r.data.requestedByUid) return Alert.alert('Invalid', 'Request missing user id')
		setProcessingId(r.id)
		try {
			const userWithdrawalRef = r.docRef ?? db().collection('users').doc(r.data.requestedByUid).collection('userWithdrawal').doc(r.id)
			// Use set with merge to avoid errors if the doc path differs unexpectedly.
			await userWithdrawalRef.set({ status: 'completed', updatedAt: serverTs() }, { merge: true })
			// Optimistically update local UI so status flips immediately
			setRequests(prev => prev.map(it => it.id === r.id ? { ...it, data: { ...(it.data as any), status: 'completed', updatedAt: serverTs() } } : it))
			Alert.alert('Done', 'Request approved')
		} catch (e: any) {
			Alert.alert('Error', e?.message || 'Failed to approve')
		} finally { setProcessingId(null) }
	}

	const doReject = async (r: { id: string; data: ReqDoc; docRef?: any }) => {
		if (!r.data.requestedByUid) return Alert.alert('Invalid', 'Request missing user id')
		const uid = r.data.requestedByUid
		const amt = Number(r.data.withdrawalammount || 0)
		setProcessingId(r.id)
		try {
			await db().runTransaction(async (tx: any) => {
				const userRef = db().collection('users').doc(uid)
				const userSnap = await tx.get(userRef)
				if (!userSnap.exists) throw new Error('User not found')
				const userData: any = userSnap.data() || {}
				const walletRaw = userData.wallet
				const wallet = typeof walletRaw === 'number' ? walletRaw : Number(walletRaw || 0)
				const newWallet = wallet + amt
				tx.update(userRef, { wallet: newWallet, updatedAt: serverTs() })

				const userWithdrawalRef = r.docRef ?? userRef.collection('userWithdrawal').doc(r.id)
				const reqSnap = await tx.get(userWithdrawalRef)
				if (!reqSnap.exists) {
					// If request doc does not exist at expected path, try to set status via set (create with merge)
					tx.set(userWithdrawalRef, { status: 'rejected', updatedAt: serverTs() }, { merge: true })
				} else {
					tx.update(userWithdrawalRef, { status: 'rejected', updatedAt: serverTs() })
				}
			})
			// Optimistically update local UI so status flips immediately
			setRequests(prev => prev.map(it => it.id === r.id ? { ...it, data: { ...(it.data as any), status: 'rejected', updatedAt: serverTs() } } : it))
			Alert.alert('Done', 'Request rejected and amount refunded')
		} catch (e: any) {
			Alert.alert('Error', e?.message || 'Failed to reject')
		} finally { setProcessingId(null) }
	}

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.headerRow}>
				<View style={styles.titleRow}>
					<MaterialCommunityIcons name="cash" size={35} color="#6d28d9" />
					<Text style={styles.title}>  WITHDRAWAL{'\n'}  REQUESTS</Text>
				</View>
				<View style={styles.countsRow}>
					<View style={styles.countItem}><Text style={styles.countNumber}>{requests.filter(x=> (x.data.status??'pending')==='pending').length}</Text><Text style={styles.countLabel}>PENDING</Text></View>
					{/* <View style={styles.countItem}><Text style={styles.countNumber}>{requests.filter(x=> (x.data.status??'pending')==='completed').length}</Text><Text style={styles.countLabel}>COMPLETED</Text></View> */}
					{/* <View style={styles.countItem}><Text style={styles.countNumber}>{requests.filter(x=> (x.data.status??'pending')==='rejected').length}</Text><Text style={styles.countLabel}>REJECTED</Text></View> */}
				</View>
			</View>
			<View style={styles.searchRow}
			>
				<TextInput placeholder='Search by name or mobile' placeholderTextColor={colors.muted} value={searchPhone} onChangeText={setSearchPhone} style={styles.searchInput} keyboardType='phone-pad' />
				<TouchableOpacity style={styles.allPill} onPress={openFilterModal}>
					<MaterialCommunityIcons name="filter" size={16} color="#6d28d9" />
					<Text style={styles.allPillText}>{filter.toUpperCase()}</Text>
				</TouchableOpacity>
			</View>
			{/* Filter modal for selecting status filter */}
			<Modal visible={filterModalVisible} transparent animationType='fade' onRequestClose={closeFilterModal}>
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>Filter Requests</Text>
						{(['all','pending','completed','rejected'] as const).map((f)=> (
							<TouchableOpacity key={f} style={[styles.modalOption, filter===f && styles.modalOptionActive]} onPress={()=>applyFilter(f)}>
								<Text style={[styles.modalOptionText, filter===f && styles.modalOptionTextActive]}>{f.toUpperCase()}</Text>
							</TouchableOpacity>
						))}
						<TouchableOpacity style={styles.modalClose} onPress={closeFilterModal}><Text style={styles.modalCloseText}>Close</Text></TouchableOpacity>
					</View>
				</View>
			</Modal>
			{/* keep counts below header, separate filter pill is on the search row now */}

			{loading ? <ActivityIndicator color={colors.accent} /> : (
				<ScrollView contentContainerStyle={{ paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={fetchRequests} />}>
					{filtered.length === 0 && <Text style={styles.empty}>No requests</Text>}
					{filtered.map(r => (
							<View key={r.id} style={styles.card}>
								{/* Top: avatar, name, phone, status */}
								<View style={styles.cardTopAltSmall}>
									<View style={styles.avatarSmall}><MaterialCommunityIcons name="account" size={20} color="#fff" /></View>
									<View style={{ flex: 1, marginLeft: 10, minWidth: 0 }}>
										<Text style={styles.nameTitleSmall}>{(r as any).userName || 'Unknown'}</Text>
										<Text style={styles.nameSubSmall}>{(r as any).userMobile || '-'}</Text>
									</View>
									<View style={styles.statusWrap}><Text style={[styles.statusText, r.data.status==='completed' ? { backgroundColor: '#29B510' } : r.data.status==='rejected' ? { backgroundColor: '#ef4444' } : { backgroundColor: '#f59e0b' }]}>{capitalize(r.data.status ?? 'pending')}</Text></View>
								</View>
								{/* date above amount */}
								<View style={styles.dateRow}>
									<View style={{ flexDirection: 'row', alignItems: 'center' }}>
										<MaterialCommunityIcons name="calendar" size={16} color="#6d28d9" />
										<Text style={[styles.row, { marginLeft: 8 }]}><Text style={styles.label}>Date:</Text> {r.data.DateofReq ?? '-' } {r.data.TimeofReq ? `, ${r.data.TimeofReq}` : ''}</Text>
									</View>
								</View>
								<View style={styles.amountRow}>
									<View>
										<Text style={[styles.row]}><Text style={styles.label}>Amount</Text></Text>
										<Text style={[styles.amountValueSmall]}>₹{Number(r.data.withdrawalammount ?? 0)}</Text>
									</View>
								</View>
							{/* show payment details button */}
							<TouchableOpacity style={styles.showDetailsBtn} onPress={() => setExpandedIds(prev=>({ ...prev, [r.id]: !prev[r.id] }))}>
								<Text style={styles.showDetailsText}>{expandedIds[r.id] ? 'Hide Payment Details' : 'Show Payment Details'}</Text>
								<MaterialIcons name={expandedIds[r.id] ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={18} color="#6d28d9" />
							</TouchableOpacity>
							{/* expanded bank info */}
							{expandedIds[r.id] && (
								<>
									<View style={styles.bankSection}>
										<Text style={styles.bankHeading}>Bank Information</Text>
										{r.data.accountNo ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="bank" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  Account:</Text><Text style={styles.bankValue}>{String(r.data.accountNo)}</Text><TouchableOpacity style={styles.copyBtnSmall} onPress={async ()=>{ await Clipboard.setStringAsync(String(r.data.accountNo)); Alert.alert('Copied','Account copied') }}><MaterialIcons name="content-copy" size={18} color="#6d28d9" /></TouchableOpacity></View>
										) : null}
										{r.data.ifsc ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="barcode" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  IFSC:</Text><Text style={styles.bankValue}>{String(r.data.ifsc)}</Text><TouchableOpacity style={styles.copyBtnSmall} onPress={async ()=>{ await Clipboard.setStringAsync(String(r.data.ifsc)); Alert.alert('Copied','IFSC copied') }}><MaterialIcons name="content-copy" size={18} color="#6d28d9" /></TouchableOpacity></View>
										) : null}
										{(r as any).holderName ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="account" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  Holder:</Text><Text style={styles.bankValue}>{String((r as any).holderName)}</Text><TouchableOpacity style={styles.copyBtnSmall} onPress={async ()=>{ await Clipboard.setStringAsync(String((r as any).holderName)); Alert.alert('Copied','Holder copied') }}><MaterialIcons name="content-copy" size={18} color="#6d28d9" /></TouchableOpacity></View>
										) : null}
										{r.data.method ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="swap-horizontal" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  Method:</Text><Text style={styles.bankValue}>{String(r.data.method)}</Text></View>
										) : null}
										{(r as any).bankPhone ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="phone" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  Phone:</Text><Text style={styles.bankValue}>{String((r as any).bankPhone)}</Text><TouchableOpacity style={styles.copyBtnSmall} onPress={async ()=>{ await Clipboard.setStringAsync(String((r as any).bankPhone)); Alert.alert('Copied','Phone copied') }}><MaterialIcons name="content-copy" size={18} color="#6d28d9" /></TouchableOpacity></View>
										) : null}
										{(r as any).upiId ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="credit-card" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  UPI ID:</Text><Text style={styles.bankValue}>{String((r as any).upiId)}</Text><TouchableOpacity style={styles.copyBtnSmall} onPress={async ()=>{ await Clipboard.setStringAsync(String((r as any).upiId)); Alert.alert('Copied','UPI copied') }}><MaterialIcons name="content-copy" size={18} color="#6d28d9" /></TouchableOpacity></View>
										) : null}
										{r.data.updatedAt ? (
											<View style={styles.bankRow}><MaterialCommunityIcons name="calendar" size={20} color="#6d28d9" /><Text style={styles.bankLabel}>  Updated At:</Text><Text style={styles.bankValue}>{formatDateTime(r.data.updatedAt)}</Text></View>
										) : null}
									</View>
									{/* Approve / Reject large buttons */}
									<View style={styles.actionsRowLarge}>
										{(r.data.status ?? 'pending') === 'pending' && (
											<>
												<TouchableOpacity disabled={!!processingId} style={[styles.approveLarge, !!processingId && { opacity: 0.6 }]} onPress={() => confirmApprove(r)}>
													{processingId === r.id ? <ActivityIndicator color="#fff" /> : <Text style={styles.approveTextLarge}>Approve</Text>}
												</TouchableOpacity>
												<TouchableOpacity disabled={!!processingId} style={[styles.rejectLarge, !!processingId && { opacity: 0.6 }]} onPress={() => confirmReject(r)}>
													{processingId === r.id ? <ActivityIndicator color="#fff" /> : <Text style={styles.rejectTextLarge}>Decline</Text>}
												</TouchableOpacity>
											</>
										)}
									</View>
								</>
							)}
						</View>
					))}
				</ScrollView>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
 	container: { flex: 1, backgroundColor: colors.background, padding: 16 },
 	title: { color: colors.text, fontSize: 20, fontWeight: '700' },
 	headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
 	countsRow: { flexDirection: 'row', gap: 8 },
 	countItem: { alignItems: 'center', marginLeft: 8 },
 	countNumber: { color: colors.text, fontWeight: '800', fontSize: 14, textAlign: 'center' },
 	countLabel: { color: colors.muted, fontSize: 10, marginTop: 2 },
	titleRow: { flexDirection: 'row', alignItems: 'center' },
	filtersRow: { flexDirection: 'row', gap: 3, marginBottom: 12, justifyContent: 'center' },
	searchRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
	searchInput: { flex: 1, backgroundColor: '#f3f4f6', paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10, color: colors.text, borderWidth: 0 },
	clearBtn: { marginLeft: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
	allPill: { marginLeft: 8, backgroundColor: '#f3e8ff', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, flexDirection: 'row', alignItems: 'center' },
	allPillText: { color: '#6d28d9', marginLeft: 8, fontWeight: '700' },
	copyBtn: { backgroundColor: '#1f6feb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
 	filterBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 16, minWidth: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
 	empty: { color: colors.muted, textAlign: 'center', marginTop: 12 },
	card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 0, padding: 16, paddingBottom: 20, marginBottom: 18, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, elevation: 2, overflow: 'hidden', alignSelf: 'center', width: '98%' },
	cardTop: { flexDirection: 'row', alignItems: 'center' },
	cardTopAlt: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
	cardTopAltSmall: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
	avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center' },
	avatarSmall: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center' },
	avatarText: { color: '#fff', fontWeight: '700' },
	cardBody: { marginTop: 8 },
	row: { color: '#111827', marginBottom: 4, flexWrap: 'wrap' },
	smallText: { color: colors.muted, fontSize: 12, flexWrap: 'wrap' },
	label: { color: '#6d28d9', fontWeight: '700' },
	nameTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
	nameTitleSmall: { fontSize: 16, fontWeight: '700', color: '#111827' },
	nameSub: { fontSize: 14, color: '#6b7280', marginTop: 4 },
	nameSubSmall: { fontSize: 13, color: '#6b7280', marginTop: 2 },
	dateRow: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: 6 },
	amountRow: { paddingVertical: 6 },
	amountValueSmall: { color: '#111827', fontSize: 16, fontWeight: '700' },
	showDetailsBtn: { marginTop: 6, backgroundColor: '#f3e8ff', paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
	showDetailsText: { color: '#6d28d9', fontWeight: '700', marginRight: 8, fontSize: 13 },
	bankSection: { paddingTop: 12, paddingBottom: 8 },
	bankHeading: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 8 },
	bankRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
	bankLabel: { color: '#6d28d9', fontWeight: '700', marginLeft: 8 },
	bankValue: { color: '#111827', fontWeight: '600', marginLeft: 8 },
	copyBtnSmall: { marginLeft: 8, padding: 6 },
	actionsRowLarge: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, gap: 12 },
	approveLarge: { flex: 1, backgroundColor: '#2ecc71', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
	rejectLarge: { flex: 1, backgroundColor: '#e74c3c', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
	approveTextLarge: { color: '#fff', fontWeight: '700' },
	rejectTextLarge: { color: '#fff', fontWeight: '700' },
 	statusWrap: { marginLeft: 8 },
 	statusText: { color: '#fff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, overflow: 'hidden', fontWeight: '700', fontSize: 11 },
 	approveBtn: { backgroundColor: '#2ecc71', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
 	rejectBtn: { backgroundColor: '#e74c3c', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
 	approveText: { color: '#fff', fontWeight: '700' },
 	rejectText: { color: '#fff', fontWeight: '700' },
	/* Modal styles */
	modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
	modalCard: { backgroundColor: '#fff', padding: 16, borderRadius: 12, width: '80%' },
	modalTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
	modalOption: { paddingVertical: 10, alignItems: 'center', borderRadius: 8, marginVertical: 4 },
	modalOptionActive: { backgroundColor: '#6d28d9' },
	modalOptionText: { fontSize: 14, color: '#111827' },
	modalOptionTextActive: { color: '#fff' },
	modalClose: { marginTop: 8, alignItems: 'center' },
	modalCloseText: { color: '#6d28d9', fontWeight: '700' },
})

