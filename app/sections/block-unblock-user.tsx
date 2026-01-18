import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList, ActivityIndicator, Alert, Modal, Pressable } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

type UserDoc = { id: string; name?: string; phone?: string; wallet?: number; status?: string; createdAt?: any }

export default function BlockUnblockUser() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [search, setSearch] = useState('')
	const [activeFilter, setActiveFilter] = useState<'all'|'blocked'>('all')
	const [users, setUsers] = useState<UserDoc[]>([])
	const [loading, setLoading] = useState(true)
	const [feedback, setFeedback] = useState<string | null>(null)
	const [blockModalVisible, setBlockModalVisible] = useState(false)
	const [blockTargetUser, setBlockTargetUser] = useState<UserDoc | null>(null)
	const [blockConfirmStage, setBlockConfirmStage] = useState<'confirm'|'message'>('confirm')
	const [blockMessage, setBlockMessage] = useState('')

	useEffect(() => {
		let mounted = true
		const fetchAll = async () => {
			setLoading(true)
			try {
				const snap = await db().collection('users').get()
				if (!mounted) return
				const list: UserDoc[] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
				// sort by createdAt desc (latest first)
				list.sort((a,b) => {
					const ta = a.createdAt && typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0)
					const tb = b.createdAt && typeof b.createdAt.toDate === 'function' ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0)
					return tb - ta
				})
				setUsers(list)
			} catch (e:any) {
				setFeedback(e?.message || 'Failed to load users')
			} finally {
				setLoading(false)
			}
		}
		fetchAll()
		return () => { mounted = false }
	}, [])

	const onSearch = async (q: string) => {
		setSearch(q)
		setFeedback(null)
		const query = q.trim()
		if (!query) {
			// reload all
			setLoading(true)
			try {
				const snap = await db().collection('users').get()
				const list: UserDoc[] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
				list.sort((a,b) => {
					const ta = a.createdAt && typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0)
					const tb = b.createdAt && typeof b.createdAt.toDate === 'function' ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0)
					return tb - ta
				})
				setUsers(list)
			} catch (e:any) {
				setFeedback(e?.message || 'Failed to load users')
			} finally { setLoading(false) }
			return
		}

		// if numeric-ish, perform client-side "contains" filtering for phones
		const onlyDigits = query.replace(/\D/g, '')
		try {
			setLoading(true)
			let list: UserDoc[] = []
			if (onlyDigits.length >= 1) {
				// fetch all users and filter locally for phones containing the digits
				const snap = await db().collection('users').get()
				list = snap.docs.map((d:any) => ({ id: d.id, ...(d.data() as any) }))
				const lowerQuery = onlyDigits
				list = list.filter(u => {
					const p = (u.phone || '').toString()
					if (!p) return false
					// normalize: check raw digits presence in phone string
					const pDigits = p.replace(/\D/g, '')
					if (pDigits.includes(lowerQuery)) return true
					// also check formatted variants
					if (p.includes(lowerQuery)) return true
					if (p.includes('+91' + lowerQuery)) return true
					if (p.includes('91' + lowerQuery)) return true
					return false
				})
			} else {
				// fallback: try exact phone, then name via Firestore
				let snap: any = await db().collection('users').where('phone', '==', query).get()
				if (!snap || snap.empty) snap = await db().collection('users').where('name', '==', query).get()
				list = (snap && snap.docs) ? snap.docs.map((d:any) => ({ id: d.id, ...(d.data() as any) })) : []
			}

			// sort by createdAt desc
			list.sort((a,b) => {
				const ta = a.createdAt && typeof a.createdAt.toDate === 'function' ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0)
				const tb = b.createdAt && typeof b.createdAt.toDate === 'function' ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0)
				return tb - ta
			})
			setUsers(list)
		} catch (e:any) {
			setFeedback(e?.message || 'Search failed')
		} finally { setLoading(false) }
	}

	const toggleBlock = async (u: UserDoc) => {
		const willBlock = ((u.status || '').toLowerCase() !== 'blocked')
		if (!willBlock) {
			// Unblock flow - simple confirm
			Alert.alert('Unblock user', `Are you sure you want to unblock ${u.name || u.phone || u.id}?`, [
				{ text: 'Cancel', style: 'cancel' },
				{ text: 'Unblock', style: 'default', onPress: async () => {
					try {
						await db().collection('users').doc(u.id).update({ isBlock: false, Blockmessage: '', status: '' })
						setUsers(prev => prev.map(p => p.id === u.id ? ({ ...p, isBlock: false, Blockmessage: '', status: '' }) : p))
						setFeedback('User unblocked')
						setTimeout(() => setFeedback(null), 1800)
					} catch (e:any) {
						setFeedback(e?.message || 'Operation failed')
						setTimeout(() => setFeedback(null), 1800)
					}
				} }
			])
			return
		}

		// Show block confirmation modal with details first
		setBlockTargetUser(u)
		setBlockConfirmStage('confirm')
		setBlockMessage('')
		setBlockModalVisible(true)
	}

	const performBlock = async () => {
		if (!blockTargetUser) return
		const u = blockTargetUser
		try {
			await db().collection('users').doc(u.id).update({ isBlock: true, Blockmessage: blockMessage || null, status: 'blocked' })
			setUsers(prev => prev.map(p => p.id === u.id ? ({ ...p, isBlock: true, Blockmessage: blockMessage || null, status: 'blocked' }) : p))
			setFeedback('User blocked')
			setTimeout(() => setFeedback(null), 1800)
		} catch (e:any) {
			setFeedback(e?.message || 'Block failed')
			setTimeout(() => setFeedback(null), 1800)
		} finally {
			setBlockModalVisible(false)
			setBlockTargetUser(null)
			setBlockMessage('')
		}
	}

	const renderItem = ({ item }: { item: UserDoc }) => (
		<View style={styles.card}>
			<View style={styles.cardHeader}>
				<View style={styles.avatarSmall}><MaterialIcons name="person" size={18} color="#fff" /></View>
				<View style={{ flex: 1 }}>
					<Text style={styles.nameText}>{item.name || 'Unknown'}</Text>
					<Text style={styles.phoneText}>{item.phone || '-'}</Text>
                    <Text style={styles.phoneText}>{"₹"} {item.wallet || '-'}</Text>
				</View>
				{((item.status || '').toLowerCase() === 'blocked') ? (
					<View style={[styles.statusPill, { backgroundColor: '#ef4444' }]}><Text style={styles.statusText}>Blocked</Text></View>
				) : Number(item.wallet || 0) > 0 ? (
					<View style={[styles.statusPill, { backgroundColor: '#10b981' }]}><Text style={styles.statusText}>Active</Text></View>
				) : null}
			</View>
			<View style={styles.divider} />
			<View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
				<TouchableOpacity style={styles.blockBtn} onPress={() => toggleBlock(item)}>
					<Text style={styles.blockBtnText}>{((item.status || '').toLowerCase() === 'blocked') ? 'Unblock' : 'Block'}</Text>
				</TouchableOpacity>
			</View>
		</View>
	)

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.header}>
				<View style={styles.headerLeft}><View style={styles.headerIcon}><MaterialCommunityIcons name="account-group" size={22} color="#6d28d9" /></View><Text style={styles.headerTitle}>Block / Unblock Users</Text></View>
				<View style={styles.searchWrap}>
					<MaterialCommunityIcons name="magnify" size={18} color="#9CA3AF" />
					<TextInput placeholder="Search by mobile or name" placeholderTextColor={colors.muted} style={styles.searchInput} value={search} onChangeText={onSearch} keyboardType="phone-pad" />
				</View>
			</View>
			{loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 12 }} /> : (
				<>
					<View style={styles.filterRow}>
						<TouchableOpacity style={[styles.filterPill, activeFilter === 'all' ? styles.filterActive : null]} onPress={() => setActiveFilter('all')}>
							<Text style={[styles.filterText, activeFilter === 'all' ? styles.filterActiveText : null]}>All</Text>
						</TouchableOpacity>
						<TouchableOpacity style={[styles.filterPill, activeFilter === 'blocked' ? styles.filterActive : null]} onPress={() => setActiveFilter('blocked')}>
							<Text style={[styles.filterText, activeFilter === 'blocked' ? styles.filterActiveText : null]}>Blocked</Text>
						</TouchableOpacity>
					</View>
					<FlatList data={users.filter(u => (activeFilter === 'all') ? true : ((u.isBlock || (u.status||'').toLowerCase() === 'blocked')) )} keyExtractor={u => u.id} renderItem={renderItem} ListEmptyComponent={<Text style={styles.empty}>No users found</Text>} style={{ flex: 1 }} />
				</>
			)}

			{/* Block confirmation / message modal */}
			<Modal visible={blockModalVisible} transparent animationType="fade">
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						{blockConfirmStage === 'confirm' ? (
							<>
								<Text style={styles.modalTitle}>Confirm block</Text>
								<Text style={styles.modalText}>You want to block</Text>
								<Text style={styles.modalTextBold}>{blockTargetUser?.name || blockTargetUser?.id}</Text>
								<Text style={styles.modalText}>{blockTargetUser?.phone || '-'}</Text>
								<Text style={styles.modalText}>Wallet: ₹{Number(blockTargetUser?.wallet || 0)}</Text>
								<View style={{ height: 12 }} />
								<View style={styles.modalActions}>
									<Pressable style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => { setBlockModalVisible(false); setBlockTargetUser(null) }}>
										<Text style={styles.modalBtnText}>Cancel</Text>
									</Pressable>
									<Pressable style={[styles.modalBtnPrimary]} onPress={() => setBlockConfirmStage('message')}>
										<Text style={styles.modalBtnText}>Yes</Text>
									</Pressable>
								</View>
							</>
						) : (
							<>
								<Text style={styles.modalTitle}>Enter block message</Text>
								<TextInput placeholder="Reason for block" placeholderTextColor={colors.muted} value={blockMessage} onChangeText={setBlockMessage} style={styles.modalInput} multiline />
								<View style={styles.modalActions}>
									<Pressable style={[styles.modalBtn]} onPress={() => { setBlockModalVisible(false); setBlockTargetUser(null); setBlockMessage('') }}>
										<Text style={styles.modalBtnText}>Cancel</Text>
									</Pressable>
									<Pressable style={[styles.modalBtnPrimary, { opacity: blockMessage.trim() ? 1 : 0.6 }]} onPress={performBlock} disabled={!blockMessage.trim()}>
										<Text style={styles.modalBtnText}>Block</Text>
									</Pressable>
								</View>
							</>
						)}
					</View>
				</View>
			</Modal>
			{!!feedback && <Text style={styles.feedback}>{feedback}</Text>}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
	container: { flex: 1, backgroundColor: '#f8fafc' },
	header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, backgroundColor: '#fff' },
	headerLeft: { flexDirection: 'row', alignItems: 'center' },
	headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f3e8ff', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
	headerTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
	searchWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f4f6', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginTop: 10, marginHorizontal: 16 },
	searchInput: { marginLeft: 8, flex: 1, color: colors.text, padding: 0 },
	empty: { color: colors.muted, textAlign: 'center', marginTop: 12 },
	filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: '#fff', justifyContent: 'flex-start' },
	filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eee', marginRight: 8 },
	filterActive: { backgroundColor: '#6d28d9', borderColor: 'transparent', paddingVertical: 6 },
	filterText: { color: '#374151', fontWeight: '600' },
	filterActiveText: { color: '#fff' },
	card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginHorizontal: 16, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
	cardHeader: { flexDirection: 'row', alignItems: 'center' },
	avatarSmall: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
	nameText: { fontSize: 16, fontWeight: '700', color: '#111827' },
	phoneText: { fontSize: 14, color: '#6b7280', marginTop: 4 },
	statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
	statusText: { color: '#fff', fontWeight: '700' },
	divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#e6e6e6', marginTop: 12 },
	blockBtn: { backgroundColor: '#6d28d9', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
	blockBtnText: { color: '#fff', fontWeight: '800' },
	feedback: { color: colors.text, textAlign: 'center', marginTop: 10 },
	modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
	modalCard: { width: '90%', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
	modalTitle: { fontSize: 18, fontWeight: '800', color: '#111827', marginBottom: 8 },
	modalText: { color: '#374151', marginBottom: 4 },
	modalTextBold: { color: '#111827', fontWeight: '800', marginBottom: 6 },
	modalInput: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 80, textAlignVertical: 'top', color: colors.text },
	modalActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
	modalBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8, backgroundColor: '#e5e7eb', marginRight: 8 },
	modalBtnPrimary: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8, backgroundColor: '#6d28d9' },
	modalBtnText: { color: '#fff', fontWeight: '700' },
})
