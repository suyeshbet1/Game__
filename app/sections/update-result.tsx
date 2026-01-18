import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { MaterialIcons } from '@expo/vector-icons'
import { useThemeColors } from '../../theme/colors'
import { db } from '../../firebaseConfig'
import { useRouter } from 'expo-router'

type Game = { id: string;gameId: string; name?: string; result?: string; openTime?: string; closeTime?: string }

export default function UpdateResult() {
	const colors = useThemeColors()
	const styles = useMemo(() => makeStyles(colors), [colors])
	const router = useRouter()
	const [games, setGames] = useState<Game[]>([])
	const [loading, setLoading] = useState(true)

	useEffect(() => {
		const q = db().collection('games').orderBy('gameId')
		const numericSort = (a: Game, b: Game) => {
			const aVal = (a as any).gameId ?? a.id
			const bVal = (b as any).gameId ?? b.id
			const aNum = Number(aVal)
			const bNum = Number(bVal)
			if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum
			return String(aVal).localeCompare(String(bVal))
		}
		const unsub = q.onSnapshot(
			(snap) => {
				const data: Game[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
				data.sort(numericSort)
				setGames(data)
				setLoading(false)
			},
			() => setLoading(false)
		)
		return () => unsub()
	}, [])

	return (
		<SafeAreaView style={styles.safe}>
			<View style={styles.container}>
				<Text style={styles.title}>UPDATE RESULT</Text>
				{loading ? (
					<ActivityIndicator color={colors.accent} />
				) : (
					<FlatList
						data={games}
						keyExtractor={(item) => item.id}
						ItemSeparatorComponent={() => <View style={styles.separator} />}
						renderItem={({ item }) => (
							<TouchableOpacity style={styles.row} activeOpacity={0.9} onPress={() => router.push(`/sections/update-result/${encodeURIComponent(item.id)}`)}>
								<View style={styles.leftAccent} />
								<View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
									<View style={styles.idBadge}><Text style={styles.idText}>{String(item.gameId ?? '').slice(0,3)}</Text></View>
									<View style={styles.cardContent}>
										<Text style={styles.name}>{item.name ?? item.id}</Text>
										<Text style={styles.result}>{item.result ?? '***  **  ***'}</Text>
										<View style={styles.timeRow}>
											<Text style={styles.timeBadgeValue}>{item.openTime ?? '--:--'}</Text>
											<View style={{ width: 8 }} />
											<Text style={styles.timeBadgeValue}>{item.closeTime ?? '--:--'}</Text>
										</View>
									</View>
									<TouchableOpacity style={styles.playBtn} onPress={() => router.push(`/sections/update-result/${encodeURIComponent(item.id)}`)}>
										<Text style={styles.playText}>Play</Text>
										<MaterialIcons name="keyboard-arrow-right" size={16} color="#fff" style={{ marginLeft: 6 }} />
									</TouchableOpacity>
								</View>
							</TouchableOpacity>
						)}
					/>
				)}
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
	})
