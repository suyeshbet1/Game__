import React, { useEffect, useMemo, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, RefreshControl, TextInput, Modal } from 'react-native'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import { MaterialIcons } from '@expo/vector-icons'
import { useCallback } from 'react'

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

export default function TodayWithdrawnByRequest() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [filterModalVisible, setFilterModalVisible] = useState(false)
	const [paymentOpen, setPaymentOpen] = useState<Record<string, boolean>>({})
	const [bankDetailsMap, setBankDetailsMap] = useState<Record<string, any>>({})
	const [loadingBankMap, setLoadingBankMap] = useState<Record<string, boolean>>({})
	const [showFilters, setShowFilters] = useState(false)

	const [loading, setLoading] = useState(true)
	const [requests, setRequests] = useState<Array<{ id: string; data: ReqDoc; docRef?: any }>>([])
	const [filter, setFilter] = useState<'all'|'pending'|'completed'|'rejected'>('all')
	const [modalSelectedFilter, setModalSelectedFilter] = useState<'all'|'pending'|'completed'|'rejected'>(filter)
	const [processingId, setProcessingId] = useState<string | null>(null)
	const [refreshing, setRefreshing] = useState(false)
	const [searchPhone, setSearchPhone] = useState<string>('')

	useEffect(()=>{
		let mounted = true
		const q = db().collectionGroup('userWithdrawal')
		const unsub = q.onSnapshot(async (snap:any)=>{
			if (!mounted) return
			const itemsRaw: Array<{ id:string; data: ReqDoc; docRef?: any }> = []
			snap.docs.forEach((d:any)=> itemsRaw.push({ id: d.id, data: d.data() as ReqDoc, docRef: d.ref }))
			const isToday = (v:any) => {
				if (!v) return false
				try {
					if (typeof v === 'number') v = new Date(v)
					else if (v && typeof v.toDate === 'function') v = v.toDate()
					else v = new Date(String(v))
					const now = new Date()
					return v.getFullYear()===now.getFullYear() && v.getMonth()===now.getMonth() && v.getDate()===now.getDate()
				} catch(e) { return false }
			}
			// Enrich each item with holder and user info
			const enriched = await Promise.all(itemsRaw.map(async (it)=>{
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
					} catch(e) {}
				}
				return out
			}))
			const getTime = (v:any)=>{ if(!v) return 0; if(typeof v==='number') return v; if(v && typeof v.toDate==='function') return v.toDate().getTime(); const parsed = Date.parse(String(v)); return isNaN(parsed)?0:parsed }
			const todays = enriched.filter(it => isToday(it.data.createdAt) || isToday(it.data.DateofReq))
			todays.sort((a,b)=> getTime(b.data.createdAt)-getTime(a.data.createdAt))
			setRequests(todays)
			setLoading(false)
		}, err=>{ setLoading(false); Alert.alert('Error', err?.message || 'Failed to load') })
		return ()=>{ mounted=false; unsub() }
	},[])

	const filtered = requests.filter(r=> {
		if (filter!=='all' && (r.data.status ?? 'pending')!==filter) return false
		if (searchPhone && searchPhone.trim().length>0) {
			const qclean = String(searchPhone).replace(/\D/g, '')
			const phone = String((r as any).userMobile || (r as any).holderPhone || '').replace(/\D/g, '')
			return phone.includes(qclean)
		}
		return true
	})
	const totalToday = requests.reduce((s,r)=> s + Number(r.data.withdrawalammount || 0), 0)

	// totals by status for today's requests
	const totalPending = requests.reduce((s,r)=> s + ((r.data.status ?? 'pending') === 'pending' ? Number(r.data.withdrawalammount || 0) : 0), 0)
	const totalCompleted = requests.reduce((s,r)=> s + ((r.data.status ?? 'pending') === 'completed' ? Number(r.data.withdrawalammount || 0) : 0), 0)
	const totalRejected = requests.reduce((s,r)=> s + ((r.data.status ?? 'pending') === 'rejected' ? Number(r.data.withdrawalammount || 0) : 0), 0)
	const selectedTotal = filter === 'all' ? totalToday : filter === 'pending' ? totalPending : filter === 'completed' ? totalCompleted : totalRejected
	const selectedLabel = filter === 'all' ? 'TOTAL TODAY' : `${filter.toUpperCase()} TOTAL`

	const serverTs = () => {
		try { const fv = (db as any).FieldValue; if (fv && typeof fv.serverTimestamp==='function') return fv.serverTimestamp() } catch(e){}
		return new Date()
	}

	const confirmApprove = (r:{id:string;data:ReqDoc;docRef?:any})=>{
		Alert.alert('Approve','Approve this withdrawal request?',[{text:'Cancel',style:'cancel'},{text:'Approve',onPress:()=>doApprove(r)}])
	}

	const confirmReject = (r:{id:string;data:ReqDoc;docRef?:any})=>{
		Alert.alert('Reject','Reject and refund?',[{text:'Cancel',style:'cancel'},{text:'Reject',style:'destructive',onPress:()=>doReject(r)}])
	}

	const doApprove = async (r:{id:string;data:ReqDoc;docRef?:any})=>{
		if (!r.data.requestedByUid) return Alert.alert('Invalid','Missing user id')
		setProcessingId(r.id)
		try {
			const ref = r.docRef ?? db().collection('users').doc(r.data.requestedByUid).collection('userWithdrawal').doc(r.id)
			await ref.set({ status: 'completed', updatedAt: serverTs() }, { merge: true })
			// Update local UI immediately so status reflects without waiting for snapshot
			setRequests(prev => prev.map(it => it.id === r.id ? { ...it, data: { ...(it.data as any), status: 'completed', updatedAt: serverTs() } } : it))
			Alert.alert('Done','Approved')
		} catch(e:any){ Alert.alert('Error', e?.message || 'Failed') }
		finally { setProcessingId(null) }
	}

	const doReject = async (r:{id:string;data:ReqDoc;docRef?:any})=>{
		if (!r.data.requestedByUid) return Alert.alert('Invalid','Missing user id')
		const uid = r.data.requestedByUid
		const amt = Number(r.data.withdrawalammount || 0)
		setProcessingId(r.id)
		try {
			await db().runTransaction(async (tx:any)=>{
				const userRef = db().collection('users').doc(uid)
				const userSnap = await tx.get(userRef)
				if (!userSnap.exists) throw new Error('User not found')
				const userData:any = userSnap.data()||{}
				const walletRaw = userData.wallet
				const wallet = typeof walletRaw==='number' ? walletRaw : Number(walletRaw || 0)
				tx.update(userRef, { wallet: wallet + amt, updatedAt: serverTs() })
				const reqRef = r.docRef ?? userRef.collection('userWithdrawal').doc(r.id)
				const reqSnap = await tx.get(reqRef)
				if (!reqSnap.exists) tx.set(reqRef, { status: 'rejected', updatedAt: serverTs() }, { merge: true })
				else tx.update(reqRef, { status: 'rejected', updatedAt: serverTs() })
			})
			// Update local UI immediately so status reflects without waiting for snapshot
			setRequests(prev => prev.map(it => it.id === r.id ? { ...it, data: { ...(it.data as any), status: 'rejected', updatedAt: serverTs() } } : it))
			Alert.alert('Done','Rejected and refunded')
		} catch(e:any){ Alert.alert('Error', e?.message || 'Failed') }
		finally { setProcessingId(null) }
	}

	const onRefresh = () => {
		setRefreshing(true)
		setTimeout(()=> setRefreshing(false), 800)
	}

	const fetchBankDetails = useCallback(async (r:{id:string;data:ReqDoc;docRef?:any})=>{
		const id = r.id
		const uid = r.data.requestedByUid
		if (!uid) return Alert.alert('Missing','User id not found')
		// toggle if already loaded
		if (paymentOpen[id]) return setPaymentOpen(p=>({ ...p, [id]: false }))
		if (bankDetailsMap[id]) return setPaymentOpen(p=>({ ...p, [id]: true }))
		setLoadingBankMap(m=>({ ...m, [id]: true }))
		try {
			const snap = await db().collection('users').doc(uid).collection('bank').get()
			let data = null
			if (snap && snap.docs && snap.docs.length>0) data = snap.docs[0].data()
			setBankDetailsMap(m=>({ ...m, [id]: data }))
			setPaymentOpen(p=>({ ...p, [id]: true }))
		} catch(e:any){ Alert.alert('Error','Failed to load bank details') }
		finally { setLoadingBankMap(m=>({ ...m, [id]: false })) }
	}, [bankDetailsMap, paymentOpen])

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.headerRow}
			>
				<View style={styles.headerLeft}>
					<View style={styles.pageTitleRow}>
						<MaterialIcons name="account-balance" size={26} color={colors.purple} />
						<Text style={styles.titleLarge}>Today Withdrawal {'\n'} Request</Text>
					</View>
				</View>
				<View style={{ alignItems: 'flex-end' }}>
					<Text style={styles.amountBig}>{selectedTotal.toFixed(2)}</Text>
					<Text style={styles.countLabel}>TOTAL</Text>
				</View>
			</View>

			<View style={styles.searchRowAlt}>
				<View style={styles.searchContainer}>
					<MaterialIcons name="search" size={18} color={colors.muted} style={styles.searchIcon} />
					<TextInput placeholder='Search by name or mobile' placeholderTextColor={colors.muted} value={searchPhone} onChangeText={setSearchPhone} style={styles.searchInputAlt} keyboardType='phone-pad' />
				</View>
				<TouchableOpacity style={[styles.filterIconBtn, filter==='all' ? styles.filterChipActive : {}]} onPress={()=>{ setModalSelectedFilter(filter); setFilterModalVisible(true) }}>
					<MaterialIcons name="filter-list" size={20} color={filter==='all' ? '#fff' : colors.purple} />
					<Text style={[styles.filterChipText, filter==='all' ? { color: '#fff' } : { color: colors.purple }]}>{filter==='all' ? 'All' : filter.charAt(0).toUpperCase()+filter.slice(1)}</Text>
				</TouchableOpacity>
				{searchPhone.length>0 && (
					<TouchableOpacity onPress={()=>setSearchPhone('')} style={styles.clearBtn}><Text style={{color: colors.text}}>Clear</Text></TouchableOpacity>
				)}
			</View>

			<Modal visible={filterModalVisible} transparent animationType='fade' onRequestClose={()=>setFilterModalVisible(false)}>
				<View style={styles.modalBackdrop}>
					<View style={styles.modalContent}>
						<Text style={styles.modalTitle}>Filter Requests</Text>
						{(['all','pending','completed','rejected'] as const).map(f=> (
							<TouchableOpacity key={f} style={[styles.modalItem, modalSelectedFilter===f && styles.modalItemActive]} onPress={()=>{ setModalSelectedFilter(f) }}>
								<Text style={[modalSelectedFilter===f ? styles.modalItemActiveText : {} , { fontWeight: modalSelectedFilter===f ? '700' : '600' }]}>{f.toUpperCase()}</Text>
							</TouchableOpacity>
						))}
						<View style={styles.modalActions}>
							<TouchableOpacity style={[styles.modalBtn, styles.modalBtnPrimary]} onPress={()=>{ setFilter(modalSelectedFilter); setFilterModalVisible(false) }}>
								<Text style={styles.modalBtnText}>Apply</Text>
							</TouchableOpacity>
							<TouchableOpacity style={[styles.modalBtn, styles.modalBtnClear]} onPress={()=>{ setModalSelectedFilter('all') }}>
								<Text style={styles.modalBtnClearText}>Clear</Text>
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</Modal>

			{loading ? <ActivityIndicator color={colors.accent} /> : (
				<ScrollView contentContainerStyle={{ paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} />}>
					{filtered.length===0 && <Text style={styles.empty}>No requests for today</Text>}
					{filtered.map(r=> (
						<View key={r.id} style={styles.card}>
							<View style={styles.cardTopAlt}>
								<View style={styles.avatarAlt}><Text style={styles.avatarTextAlt}>{(r.data.requestedByUid ?? 'U').slice(0,2).toUpperCase()}</Text></View>
								<View style={{ flex:1, marginLeft: 12, minWidth: 0 }}>
									<Text style={styles.nameLarge}>{(r as any).userName || (r as any).holderName || '-'}</Text>
									<Text style={styles.mobileSmall}>{(r as any).userMobile || (r as any).holderPhone || '-'}</Text>
								</View>
								<View style={styles.statusWrap}><Text style={[styles.statusText, r.data.status==='completed'?{backgroundColor:'#2ecc71'}: r.data.status==='rejected'?{backgroundColor:'#e74c3c'}:{backgroundColor: '#f1c40f'}]}>{(r.data.status ?? 'pending').toUpperCase()}</Text></View>
							</View>
							<View style={styles.cardBody}>
								<Text style={styles.row}><Text style={styles.label}>Date:</Text> {r.data.DateofReq ?? '-' } {r.data.TimeofReq ? `• ${r.data.TimeofReq}` : ''}</Text>
								<Text style={styles.row}><Text style={styles.label}>Amount:</Text> ₹{Number(r.data.withdrawalammount||0).toFixed(0)}</Text>
								<Text style={styles.row}><Text style={styles.label}>Account:</Text> {r.data.accountNo ?? '-'}</Text>
								{(r as any).upiId ? <Text style={styles.row}><Text style={styles.label}>UPI:</Text> {(r as any).upiId}</Text> : null}
								<View style={{ marginTop: 8 }}>
									<TouchableOpacity style={styles.showPaymentBtn} onPress={()=>fetchBankDetails(r)}>
										{loadingBankMap[r.id] ? <ActivityIndicator color={colors.accent} /> : <Text style={styles.showPaymentText}>{paymentOpen[r.id] ? 'Hide Payment Details' : 'Show Payment Details'}</Text>}
									</TouchableOpacity>
									{paymentOpen[r.id] && (
										(bankDetailsMap[r.id] ? (
											<View style={styles.paymentDetails}>
												<Text style={styles.paymentTitle}>Bank Information</Text>
												<Text style={styles.paymentRow}><Text style={styles.paymentLabel}>Account:</Text> {String((bankDetailsMap[r.id]?.accountNo) ?? (bankDetailsMap[r.id]?.account) ?? '-')}</Text>
												<Text style={styles.paymentRow}><Text style={styles.paymentLabel}>Holder:</Text> {String(bankDetailsMap[r.id]?.holderName ?? '-')}</Text>
												<Text style={styles.paymentRow}><Text style={styles.paymentLabel}>IFSC:</Text> {String(bankDetailsMap[r.id]?.ifsc ?? '-')}</Text>
												<Text style={styles.paymentRow}><Text style={styles.paymentLabel}>Method:</Text> {String(bankDetailsMap[r.id]?.method ?? '-')}</Text>
												<Text style={styles.paymentRow}><Text style={styles.paymentLabel}>Phone:</Text> {String(bankDetailsMap[r.id]?.phone ?? '-')}</Text>
												{(() => {
													const bank = bankDetailsMap[r.id]
													const upiVal = bank ? (bank?.upiId || bank?.upi || bank?.vpa) : ((r as any).upiId || (r as any).upi)
													if (!upiVal || String(upiVal).trim().length===0) return null
													return <Text style={styles.paymentRow}><Text style={styles.paymentLabel}>UPI ID:</Text> {String(upiVal)}</Text>
												})()}
											</View>
										) : <Text style={styles.smallText}>No payment details found</Text>)
									)}
								</View>
							</View>
							{(r.data.status ?? 'pending') === 'pending' && (
								<View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
									<TouchableOpacity style={styles.approveBtn} onPress={()=>confirmApprove(r)} disabled={!!processingId}>
										{processingId===r.id ? <ActivityIndicator color="#fff"/> : <Text style={styles.approveText}>Approve</Text>}
									</TouchableOpacity>
									<TouchableOpacity style={styles.rejectBtn} onPress={()=>confirmReject(r)} disabled={!!processingId}>
										{processingId===r.id ? <ActivityIndicator color="#fff"/> : <Text style={styles.rejectText}>Reject</Text>}
									</TouchableOpacity>
								</View>
							)}
							{processingId===r.id && (
								<View style={styles.processingOverlay} pointerEvents='none'>
									<ActivityIndicator size='large' color={colors.purple} />
								</View>
							)}
						</View>
					))}
				</ScrollView>
			)}
		</SafeAreaView>
	)
}

 

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: colors.background, padding: 12 },
	pageTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
	titleLarge: { color: colors.text, fontSize: 22, fontWeight: '800' },
	headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
	headerLeft: { flex: 1, minWidth: 0 },
	amountBig: { color: colors.text, fontSize: 18, fontWeight: '800' },
	countLabel: { color: colors.muted, fontSize: 11, textAlign: 'right' },
	searchRowAlt: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
	searchContainer: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: colors.border },
	searchIcon: { marginRight: 8 },
	searchInputAlt: { flex: 1, color: colors.text, padding: 0, margin: 0 },
	filterIconBtn: { marginLeft: 8, padding: 8, borderRadius: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
	filterChipActive: { backgroundColor: colors.purple, borderColor: colors.purple },
	filterChipText: { marginLeft: 6, fontWeight: '700' },
	filtersRow: { flexDirection: 'row', gap: 6, marginBottom: 12, justifyContent: 'center' },
	filterBtn: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 16, minWidth: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
	clearBtn: { marginLeft: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
	copyBtn: { backgroundColor: '#1f6feb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
	empty: { color: colors.muted, textAlign: 'center', marginTop: 12 },
	card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10, overflow: 'hidden', alignSelf: 'stretch', position: 'relative' },
	cardTopAlt: { flexDirection: 'row', alignItems: 'center' },
	avatarAlt: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center' },
	avatarTextAlt: { color: '#fff', fontWeight: '800' },
	nameLarge: { color: colors.text, fontWeight: '800', fontSize: 16 },
	mobileSmall: { color: colors.muted, marginTop: 4 },
	cardBody: { marginTop: 8 },
	row: { color: colors.text, marginBottom: 6, flexWrap: 'wrap' },
	label: { color: colors.muted, fontWeight: '700' },
	statusWrap: { marginLeft: 8 },
	statusText: { color: '#fff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, overflow: 'hidden', fontWeight: '700', fontSize: 11 },
	approveBtn: { backgroundColor: '#2ecc71', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
	rejectBtn: { backgroundColor: '#e74c3c', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
	approveText: { color: '#fff', fontWeight: '700' },
	rejectText: { color: '#fff', fontWeight: '700' },
	modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
	modalContent: { width: '80%', backgroundColor: colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: colors.border },
	modalTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginBottom: 8 },
	modalItem: { paddingVertical: 10, paddingHorizontal: 8, borderRadius: 8, marginBottom: 8, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
	modalItemActive: { backgroundColor: colors.purple, borderColor: colors.purple },
	modalItemActiveText: { color: '#fff' },
	modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
	modalBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
	modalBtnPrimary: { backgroundColor: colors.purple },
	modalBtnClear: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
	modalBtnText: { color: '#fff', fontWeight: '700' },
	modalBtnClearText: { color: colors.purple, fontWeight: '700' },
	modalClose: { marginTop: 8, alignSelf: 'flex-end' },
	showPaymentBtn: { backgroundColor: 'rgba(123,60,255,0.08)', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 6 },
	showPaymentText: { color: colors.purple, fontWeight: '800' },
	processingOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center', zIndex: 20 },
	paymentDetails: { marginTop: 12, padding: 12, backgroundColor: colors.background, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
	paymentTitle: { color: colors.text, fontWeight: '800', marginBottom: 8 },
	paymentRow: { color: colors.text, marginBottom: 6 },
	paymentLabel: { color: colors.muted, fontWeight: '700' },
	smallText: { color: colors.muted, fontSize: 13 },
})
