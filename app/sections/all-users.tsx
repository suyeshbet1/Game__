import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, TextInput, StyleSheet, FlatList, ActivityIndicator, RefreshControl, TouchableOpacity } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { db } from '../../firebaseConfig'
import { useThemeColors } from '../../theme/colors'

type UserDoc = {
		id: string
		name?: string
		phone?: string
		email?: string
		wallet?: number
		status?: string
		createdAtMs?: number
}

export default function AllUsers() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [users, setUsers] = useState<UserDoc[]>([])
	const [loading, setLoading] = useState(true)
	const [refreshing, setRefreshing] = useState(false)
	const [search, setSearch] = useState('')
	const [error, setError] = useState<string | null>(null)
	const [copiedPhone, setCopiedPhone] = useState<string | null>(null)

	const fetchUsers = useCallback(async () => {
		setError(null)
		setLoading(true)
		try {
			const snap = await db().collection('users').get()
			const list: UserDoc[] = snap.docs.map(doc => {
				const data = doc.data() as any
				const createdAt = data?.createdAt
				const createdAtMs = (() => {
					try {
						if (createdAt?.toDate) return createdAt.toDate().getTime()
						if (typeof createdAt === 'number') return createdAt
						if (typeof createdAt === 'string') {
							const parsed = Date.parse(createdAt)
							return Number.isNaN(parsed) ? undefined : parsed
						}
					} catch {}
					return undefined
				})()
				return {
					id: doc.id,
					name: data?.name,
					phone: data?.phone,
					email: data?.email,
					wallet: typeof data?.wallet === 'number' ? data.wallet : Number(data?.wallet ?? 0),
					status: data?.status,
					createdAtMs,
				}
			})
			list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0))
			setUsers(list)
		} catch (e: any) {
			setError(e?.message || 'Failed to load users')
		} finally {
			setLoading(false)
		}
	}, [])

	useEffect(() => {
		fetchUsers()
	}, [fetchUsers])

	const onRefresh = useCallback(async () => {
		setRefreshing(true)
		try {
			await fetchUsers()
		} finally {
			setRefreshing(false)
		}
	}, [fetchUsers])

	const filtered = useMemo(() => {
		const q = search.replace(/\s+/g, '')
		if (!q) return users
		return users.filter(u => (u.phone ?? '').replace(/\s+/g, '').includes(q))
	}, [users, search])

	const handleCopy = async (phone?: string) => {
		if (!phone) return
		const nav: any = typeof globalThis !== 'undefined' ? (globalThis as any).navigator : undefined
		if (nav?.clipboard?.writeText) {
			await nav.clipboard.writeText(phone)
		} else {
			// Clipboard API not available; gracefully degrade by keeping number highlighted via copied state
		}
		setCopiedPhone(phone)
		setTimeout(() => setCopiedPhone(current => (current === phone ? null : current)), 2000)
	}

	const renderItem = ({ item }: { item: UserDoc }) => {
		return (
			<View style={styles.card}>
				<View style={{ flex: 1 }}>
					<Text style={styles.name}>{item.name || 'Unknown'}</Text>
					{item.email ? <Text style={styles.meta}>{item.email}</Text> : null}
					<Text style={styles.meta}>Wallet: {Number(item.wallet ?? 0)}</Text>
					{item.status ? <Text style={styles.meta}>Status: {item.status}</Text> : null}
					{item.createdAtMs ? <Text style={styles.meta}>Joined: {new Date(item.createdAtMs).toLocaleString()}</Text> : null}
				</View>
				<View style={styles.actions}>
					<Text style={styles.phoneLabel}>{item.phone || '—'}</Text>
					<TouchableOpacity style={styles.copyBtn} onPress={() => handleCopy(item.phone)}>
						<Text style={styles.copyText}>Copy</Text>
					</TouchableOpacity>
					{copiedPhone === item.phone ? <Text style={styles.copiedNote}>Copied</Text> : null}
				</View>
			</View>
		)
	}

	return (
		<SafeAreaView style={styles.container}>
			<Text style={styles.title}>ALL USERS</Text>
			<TextInput
				value={search}
				onChangeText={setSearch}
				placeholder="Search by phone"
				placeholderTextColor={colors.muted}
				style={styles.search}
				keyboardType="phone-pad"
				autoCapitalize="none"
			/>
			{error ? <Text style={styles.error}>{error}</Text> : null}
			{loading ? (
				<ActivityIndicator style={{ marginTop: 16 }} color={colors.accent} />
			) : (
				<FlatList
					data={filtered}
					keyExtractor={item => item.id}
					renderItem={renderItem}
					contentContainerStyle={styles.listContent}
					ListEmptyComponent={<Text style={styles.empty}>No users found</Text>}
					refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
				/>
			)}
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 12 },
		title: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
		search: {
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.card,
			color: colors.text,
			borderRadius: 8,
			paddingHorizontal: 12,
			paddingVertical: 10,
			marginBottom: 12,
		},
		error: { color: colors.error, textAlign: 'center', marginBottom: 12 },
		listContent: { paddingBottom: 24 },
		card: {
			flexDirection: 'row',
			alignItems: 'flex-start',
			padding: 14,
			marginBottom: 12,
			borderRadius: 12,
			backgroundColor: colors.card,
			borderWidth: 1,
			borderColor: colors.border,
		},
		name: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
		meta: { color: colors.muted, fontSize: 13, marginTop: 2 },
		actions: { alignItems: 'flex-end', marginLeft: 12 },
		phoneLabel: { color: colors.text, fontWeight: '600', marginBottom: 6 },
		copyBtn: {
			paddingHorizontal: 12,
			paddingVertical: 8,
			backgroundColor: colors.accent,
			borderRadius: 8,
		},
		copyText: { color: '#ffffff', fontWeight: '600' },
		copiedNote: { color: colors.muted, fontSize: 12, marginTop: 6 },
		empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
	})
