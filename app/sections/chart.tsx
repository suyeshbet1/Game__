import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Modal, TextInput, Alert } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MaterialIcons } from '@expo/vector-icons'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'

type Game = { id: string; name?: string; result?: string; openTime?: string; closeTime?: string; chartLink?: string }

export default function Chart() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const [games, setGames] = useState<Game[]>([])
	const [loading, setLoading] = useState(true)
	const [modalVisible, setModalVisible] = useState(false)
	const [selected, setSelected] = useState<Game | null>(null)
	const [linkInput, setLinkInput] = useState('')
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		const unsub = db().collection('games').onSnapshot(
			(snap) => {
				const data: Game[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
				// numeric-aware ascending sort by gameId, fallback to id
				const numericSort = (a: any, b: any) => {
					const aVal = a.gameId ?? a.id
					const bVal = b.gameId ?? b.id
					const aNum = Number(aVal)
					const bNum = Number(bVal)
					if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum
					return String(aVal).localeCompare(String(bVal))
				}
				data.sort(numericSort)
				setGames(data)
				setLoading(false)
			},
			() => setLoading(false)
		)
		return () => unsub()
	}, [])

	const openEditor = (g: Game) => {
		setSelected(g)
		setLinkInput(g.chartLink ?? '')
		setModalVisible(true)
	}

	const saveLink = async () => {
		if (!selected) return
		setSaving(true)
		try {
			await db().collection('games').doc(selected.id).set({ chartLink: linkInput || null }, { merge: true })
			// update local state
			setGames((prev) => prev.map(p => p.id === selected.id ? { ...p, chartLink: linkInput } : p))
			setModalVisible(false)
		} catch (e) {
			Alert.alert('Error', 'Failed to save link')
		} finally {
			setSaving(false)
		}
	}

	return (
		<SafeAreaView style={styles.safe}>
			<View style={styles.container}>
				<Text style={styles.title}>CHART</Text>
				{loading ? (
					<ActivityIndicator color={colors.accent} />
				) : (
					<FlatList
						data={games}
						keyExtractor={(item) => item.id}
						ItemSeparatorComponent={() => <View style={styles.separator} />}
						renderItem={({ item }) => (
						<TouchableOpacity style={styles.row} activeOpacity={0.9} onPress={() => openEditor(item)}>
							<View style={styles.leftAccent} />
							<View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
								<View style={styles.idBadge}><Text style={styles.idText}>{String(item.gameId ?? item.id).slice(0,3)}</Text></View>
								<View style={styles.cardContent}>
									<Text style={styles.name}>{item.name ?? item.id}</Text>
									<Text style={styles.result}>{item.result ?? '***  **  ***'}</Text>
									<View style={styles.timeRow}>
										<Text style={styles.timeBadgeValue}>{item.openTime ?? '--:--'}</Text>
										<View style={{ width: 8 }} />
										<Text style={styles.timeBadgeValue}>{item.closeTime ?? '--:--'}</Text>
									</View>
									{/* {item.chartLink ? <Text style={{ color: '#6b7280', marginTop: 6 }}>Link: {item.chartLink}</Text> : null} */}
								</View>
								<TouchableOpacity style={styles.playBtn} onPress={() => openEditor(item)}>
									<Text style={styles.playText}>Edit</Text>
									<MaterialIcons name="keyboard-arrow-right" size={16} color="#fff" style={{ marginLeft: 6 }} />
								</TouchableOpacity>
							</View>
						</TouchableOpacity>
						)}
					/>
				)}

				<Modal visible={modalVisible} animationType="slide" transparent>
					<View style={styles.modalWrap}>
						<View style={styles.modalCard}>
							<Text style={styles.modalTitle}>Edit Chart Link</Text>
							<TextInput value={linkInput} onChangeText={setLinkInput} placeholder="Paste chart link here" placeholderTextColor={colors.muted} style={styles.input} />
							<View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12 }}>
								<TouchableOpacity style={[styles.modalBtn, { backgroundColor: colors.card }]} onPress={() => setModalVisible(false)}>
									<Text style={{ color: colors.text }}>Cancel</Text>
								</TouchableOpacity>
								<TouchableOpacity style={[styles.modalBtn, { backgroundColor: colors.purple, marginLeft: 8 }]} onPress={saveLink} disabled={saving}>
									{saving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff' }}>Save</Text>}
								</TouchableOpacity>
							</View>
						</View>
					</View>
				</Modal>
			</View>
		</SafeAreaView>
	)
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) =>
	StyleSheet.create({
		safe: { flex: 1, backgroundColor: colors.background },
		container: { flex: 1, padding: 12 },
		title: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 14, textAlign: 'center' },
		row: {
			flexDirection: 'row',
			alignItems: 'center',
			backgroundColor: '#efe6fb',
			borderRadius: 12,
			paddingVertical: 5,
			paddingHorizontal: 6,
			marginBottom: 10,
			alignSelf: 'center',
			width: '95%',
			maxWidth: 720,
			shadowColor: '#000',
			shadowOffset: { width: 0, height: 4 },
			shadowOpacity: 0.03,
			shadowRadius: 6,
			elevation: 1,
			overflow: 'hidden'
		},
		leftAccent: { width: 10, backgroundColor: '#0b0b0b', borderTopLeftRadius: 12, borderBottomLeftRadius: 12, marginRight: 10, height: '100%' },
		idBadge: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#6d28d9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
		idText: { color: '#fff', fontWeight: '800', fontSize: 14 },
		cardContent: { flex: 1, alignItems: 'flex-start' },
		timeRow: { flexDirection: 'row', marginTop: 6 },
		timeBadgeValue: { color: '#6b7280', fontSize: 13, fontWeight: '700' },
		name: { color: '#0f172a', fontSize: 16, fontWeight: '900', textTransform: 'uppercase' },
		result: { color: '#6d28d9', marginTop: 4, fontSize: 15, fontWeight: '900' },
		playBtn: {
			marginLeft: 12,
			backgroundColor: '#111827',
			paddingVertical: 4,
			paddingHorizontal: 12,
			minWidth: 64,
			height: 34,
			borderRadius: 18,
			alignItems: 'center',
			justifyContent: 'center',
			flexDirection: 'row',
			shadowColor: '#000',
			shadowOffset: { width: 0, height: 2 },
			shadowOpacity: 0.08,
			shadowRadius: 3,
			elevation: 1,
		},
		playText: { color: '#fff', fontWeight: '800', letterSpacing: 0.2, fontSize: 14 },
		separator: { height: 8 },
		modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
		modalCard: { backgroundColor: colors.card, padding: 16, borderRadius: 10 },
		modalTitle: { color: colors.text, fontWeight: '800', marginBottom: 8 },
		input: { backgroundColor: '#fff', padding: 10, borderRadius: 8, color: '#111', borderWidth: 1, borderColor: '#e5e7eb' },
		modalBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8 },
	})
