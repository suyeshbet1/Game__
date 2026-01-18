import React, { useMemo, useState, useEffect } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MaterialIcons } from '@expo/vector-icons'
import { useThemeColors } from '../../theme/colors'
import { auth, db } from '../../firebaseConfig'

export default function AddNewGame() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [gameId, setGameId] = useState('')
	const [gameName, setGameName] = useState('')
	const [editingId, setEditingId] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)
	const [loading, setLoading] = useState(false)
	const [games, setGames] = useState<any[]>([])

	// attach realtime listener for games
	useGamesListener(setGames)

	const saveGame = async () => {
		if (loading) return
		setMessage(null)
		setLoading(true)
		try {
			// Enforce admin claim before allowing game creation
			const user = auth().currentUser
			if (!user) {
				setMessage('You must be logged in as admin to add games')
				return
			}
			const tokenResult = await user.getIdTokenResult(true)
			const isAdmin = !!tokenResult?.claims?.admin
			if (!isAdmin) {
				setMessage('Access denied: admin privilege required')
				return
			}

			const cleanId = gameId.trim()
			const cleanName = gameName.trim()
			if (!cleanId || !cleanName) {
				setMessage('Game ID and Game Name are required')
				return
			}
			const formatted = '***-**-***'

			// If editing, update the existing document id (editingId). ID field is kept immutable while editing.
			const targetId = editingId ?? cleanId
			const payload: any = {
				gameId: cleanId,
				name: cleanName,
				result: formatted,
				clear_result: true,
				updatedAt: db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date(),
			}
			// Only set createdAt when creating a new game (not when editing)
			if (!editingId) {
				payload.createdAt = db.FieldValue ? (db as any).FieldValue.serverTimestamp?.() : new Date()
			}
			await db().collection('games').doc(targetId).set(payload, { merge: true })
			setMessage(editingId ? 'Game updated successfully' : 'Game saved successfully')
			// clear editing state
			setEditingId(null)
			setGameId('')
			setGameName('')
		} catch (e: any) {
			setMessage(e?.message ?? 'Failed to save game')
		}
		setLoading(false)
	}

	const startEdit = (g: any) => {
		setGameId(String(g.gameId ?? g.id))
		setGameName(String(g.name ?? ''))
		setEditingId(String(g.id))
		setMessage('Editing game ' + String(g.id))
	}

	const cancelEdit = () => {
		setEditingId(null)
		setGameId('')
		setGameName('')
		setMessage(null)
	}

	const deleteGame = (g: any) => {
		Alert.alert('Delete game', `Delete game ${g.id}? This cannot be undone.`, [
			{ text: 'Cancel', style: 'cancel' },
			{ text: 'Delete', style: 'destructive', onPress: async () => {
				try {
					const user = auth().currentUser
					if (!user) { Alert.alert('Error', 'You must be logged in as admin'); return }
					const tokenResult = await user.getIdTokenResult(true)
					if (!tokenResult?.claims?.admin) { Alert.alert('Error', 'Admin required'); return }
					await db().collection('games').doc(String(g.id)).delete()
					setMessage('Game deleted')
				} catch (err:any) { Alert.alert('Delete failed', err?.message ?? String(err)) }
			} }
		])
	}

	return (
		<SafeAreaView style={styles.safe}>
			<View style={styles.container}>
			<View style={styles.card}>
				<Text style={styles.cardTitle}>Add New Game</Text>
				<Text style={styles.label}>Enter OID</Text>
				<TextInput
					style={[styles.input]}
					placeholder="e.g. 101"
					placeholderTextColor={colors.muted}
					value={gameId}
					onChangeText={setGameId}
					editable={true}
				/>
				<Text style={styles.label}>Enter Game Name</Text>
				<TextInput
					style={styles.input}
					placeholder="e.g. MILAN MORNING"
					placeholderTextColor={colors.muted}
					value={gameName}
					onChangeText={setGameName}
				/>
				<View style={{ flexDirection: 'row', marginTop: 12, gap: 8 }}>
					<TouchableOpacity style={styles.primaryButton} onPress={saveGame} disabled={loading}>
						<Text style={styles.primaryButtonText}>{loading ? 'Please wait…' : (editingId ? 'UPDATE' : 'ADD')}</Text>
					</TouchableOpacity>
					{editingId ? (
						<TouchableOpacity style={styles.cancelButton} onPress={cancelEdit}>
							<Text style={styles.cancelButtonText}>CANCEL</Text>
						</TouchableOpacity>
					) : null}
				</View>
				{message ? <Text style={styles.message}>{message}</Text> : null}
			</View>

			{/* Existing games list below the add form */}
			<Text style={[styles.sectionTitle, { marginTop: 18 }]}>Games List</Text>
			<ScrollView style={{ marginTop: 8 }}>
				{games.length === 0 ? (
					<Text style={styles.message}>No games found</Text>
				) : games.map(g => (
					<View key={g.id} style={styles.listCard}>
						<View style={styles.listLeft}><Text style={styles.listId}>{g.gameId ?? g.id}</Text></View>
						<View style={styles.listCenter}><Text style={styles.listName}>{g.name}</Text></View>
						<TouchableOpacity style={styles.editBtn} onPress={() => startEdit(g)} accessibilityLabel={`Edit ${g.id}`}>
							<MaterialIcons name="edit" size={20} color="#6d28d9" />
						</TouchableOpacity>
						<TouchableOpacity style={styles.deleteBtn} onPress={() => deleteGame(g)} accessibilityLabel={`Delete ${g.id}`}>
							<MaterialIcons name="delete" size={20} color="#e53e3e" />
						</TouchableOpacity>
					</View>
				))}
			</ScrollView>
			</View>
		</SafeAreaView>
	)
}

// fetch games list after component mounts and keep realtime updates
const useGamesListener = (setGames: (g:any[])=>void) => {
    useEffect(() => {
        let unsub: any = undefined
		try {
			const q = db().collection('games').orderBy('gameId')
			const numericSort = (a:any, b:any) => {
				const aVal = a.gameId ?? a.id
				const bVal = b.gameId ?? b.id
				const aNum = Number(aVal)
				const bNum = Number(bVal)
				if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum
				return String(aVal).localeCompare(String(bVal))
			}
			if (q && typeof q.onSnapshot === 'function') {
				unsub = q.onSnapshot(snap => {
					const gs = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
					gs.sort(numericSort)
					setGames(gs)
				}, () => {})
			} else {
				;(async () => {
					try {
						const snap = await db().collection('games').get()
						const gs = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
						gs.sort(numericSort)
						setGames(gs)
					} catch {}
				})()
			}
		} catch {
			;(async () => {
				try {
					const snap = await db().collection('games').get()
					const gs = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))
					gs.sort((a:any,b:any) => {
						const aVal = a.gameId ?? a.id
						const bVal = b.gameId ?? b.id
						const aNum = Number(aVal)
						const bNum = Number(bVal)
						if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum
						return String(aVal).localeCompare(String(bVal))
					})
					setGames(gs)
				} catch {}
			})()
		}
        return ()=>{ try{ if (unsub) unsub(); }catch{} }
    }, [setGames])
}



const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		safe: { flex: 1, backgroundColor: colors.background },
		container: { flex: 1, padding: 16 },
		card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, elevation: 3, marginBottom: 12 },
		cardTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 12 },
		label: { color: colors.muted, fontWeight: '700', marginBottom: 6 },
		input: {
			backgroundColor: colors.card,
			color: colors.text,
			padding: 12,
			borderRadius: 8,
			marginBottom: 8,
			borderWidth: 1,
			borderColor: colors.border,
		},
		inputDisabled: { opacity: 0.6 },
		primaryButton: { flex: 1, backgroundColor: '#6d28d9', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
		primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
		cancelButton: { marginLeft: 8, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
		cancelButtonText: { color: colors.muted, fontWeight: '700' },
		message: { color: colors.muted, marginTop: 12, textAlign: 'center' },
		sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
		listCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 8, paddingVertical: 14, paddingHorizontal: 12, marginBottom: 12 },
		listLeft: { width: 64, alignItems: 'center' },
		listId: { color: '#6d28d9', fontWeight: '800', fontSize: 18 },
		listCenter: { flex: 1, paddingHorizontal: 12 },
		listName: { color: colors.text, fontWeight: '700', fontSize: 16 },
		editBtn: { padding: 8 },
		deleteBtn: { padding: 8, marginLeft: 8 }
	})
