import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, SafeAreaView, TouchableOpacity, Alert, Modal } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useThemeColors } from '../../../../theme/colors'
import { db } from '../../../../firebaseConfig'

function pick(b: any, keys: string[]) {
  for (const k of keys) if (b && (b[k] !== undefined && b[k] !== null)) return b[k]
  return undefined
}

export default function SangamClose() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const [actionsVisible, setActionsVisible] = useState(false)

  const downloadReport = async () => {
    try {
      const htmlRows = rows.map(r=>`<tr><td style="padding:6px;border:1px solid #ddd">-</td><td style="padding:6px;border:1px solid #ddd">${r.hs||'-'}</td><td style="padding:6px;border:1px solid #ddd">${r.hsSum||0}</td></tr>`).join('')
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Sangam Close Report</title></head><body><h2>Sangam Close</h2><table style="border-collapse:collapse;width:100%"><thead><tr><th style="padding:6px;border:1px solid #ddd">FS</th><th style="padding:6px;border:1px solid #ddd">HS</th><th style="padding:6px;border:1px solid #ddd">HS Amount</th></tr></thead><tbody>${htmlRows}</tbody></table><p>Total HS Amount: ${totals.hs}</p></body></html>`

      const { printToFileAsync } = await import('expo-print')
      const { shareAsync } = await import('expo-sharing')
      const { uri } = await printToFileAsync({ html })
      await shareAsync(uri)
    } catch (e:any) {
      console.error(e)
      Alert.alert('PDF export failed', 'Install expo-print and expo-sharing or run a dev client. Run: expo install expo-print expo-sharing')
    }
  }

  useEffect(() => {
    if (!id) return
    let mounted = true
    const toDate = (createdAt: any): Date | null => {
      if (!createdAt) return null
      try {
        if (typeof createdAt?.toDate === 'function') return createdAt.toDate()
        if (typeof createdAt?.seconds === 'number') return new Date(createdAt.seconds * 1000)
        if (typeof createdAt === 'number') return new Date(createdAt)
        const d = new Date(createdAt)
        return isNaN(d.getTime()) ? null : d
      } catch { return null }
    }
    const start = new Date(); start.setHours(0,0,0,0)
    const startMs = start.getTime()
    const endMs = startMs + 24*60*60*1000

    ;(async () => {
      try {
        const hsMap: Record<string, number> = {}
        // FS column blank in close view

        const usersSnap = await db().collection('users').get()
        const users = usersSnap.docs.map((d:any)=>({ id: d.id }))
        await Promise.all(users.map(async (u:any)=>{
          try {
            const snap = await db().collection('users').doc(u.id).collection('userbets').where('gameId','==',String(id)).where('close','==',true).get()
            snap.docs.forEach((d:any)=>{
              try {
                const b = d.data()
                const date = toDate(b.createdAt)
                if (!date) return
                const ms = date.getTime()
                if (ms < startMs || ms >= endMs) return
                const amt = Number(b.amount||0)
                const gamecode = (b.gamecode || b.gameCode || b.code || '').toString().toUpperCase()
                if (gamecode !== 'HS') return
                // For close page, HS should be (HSCloseDigit - HSOpenPana)
                const hsCloseDigit = pick(b, [`${gamecode}CloseDigitnumber`, `${gamecode}CloseDigitNumber`, `${gamecode}CloseDigit`, 'HSCloseDigit', 'HSCloseDigitNumber', 'closeDigit', 'closeDigitnumber'])
                const hsOpenPana = pick(b, [`${gamecode}OpenPananumber`, `${gamecode}OpenPanaNumber`, `${gamecode}OpenPana`, 'HSOpenPananumber', 'HSOpenPana', 'openPana', 'openPananumber'])
                const key = `${hsCloseDigit||''}-${hsOpenPana||''}`
                hsMap[key] = (hsMap[key]||0) + amt
              } catch(_){}
            })
          } catch(_){}
        }))

        const hsArr = Object.keys(hsMap).sort().map(k=>({ key:k, sum: hsMap[k] }))
        const out: any[] = hsArr.map((h, i)=> ({ key: String(i), hs: h.key, hsSum: h.sum }))
        if (mounted) setRows(out)
      } catch(e){ console.error(e) }
      if (mounted) setLoading(false)
    })()

    return ()=>{ mounted=false }
  }, [id])

  const totals = useMemo(()=>{
    let hs=0
    rows.forEach(r=>{ hs += Number(r.hsSum||0) })
    return { hs }
  }, [rows])

  const handleCopy = async () => {
    try {
      const lines: string[] = []
      lines.push('Game name: Sangam Close')
      lines.push('')
      lines.push('Full Sangam')
      // Close view has no FS column; leave blank or show '-' if present
      rows.forEach(r=>{ if (r.fs) lines.push(`${r.fs}: ${r.fsSum}`) })
      lines.push('')
      lines.push('Half Sangam')
      rows.forEach(r=>{ if (r.hs) lines.push(`${r.hs}: ${r.hsSum}`) })
      lines.push('')
      lines.push(`FS Total: 0`)
      lines.push(`HS Total: ${totals.hs}`)

      const Clipboard = await import('expo-clipboard')
      await Clipboard.setStringAsync(lines.join('\n'))
      Alert.alert('Copied', 'Report copied to clipboard')
    } catch (e:any) {
      console.error(e)
      Alert.alert('Copy failed', 'Install expo-clipboard or run a dev client. Run: expo install expo-clipboard')
    }
  }

  return (
    <View style={styles.container}>
      {loading ? <ActivityIndicator color={colors.accent} /> : (
        <>
          <View style={styles.headerRow}>
            <Text style={styles.header}>Sangam Close</Text>
            <TouchableOpacity style={styles.iconButton} onPress={() => setActionsVisible(true)}>
              <Text style={styles.iconText}>:</Text>
            </TouchableOpacity>
          </View>
          <ScrollView nestedScrollEnabled contentContainerStyle={{ paddingBottom: 180 }}>
            <View style={styles.tableHeader}>
              {['FS','HS (closeDigit-openPana)'].map((h,i)=> (
                <View key={h} style={[styles.cellWrap, i>0 && styles.colSeparator]}>
                  <Text style={styles.colSmall}>{h}</Text>
                </View>
              ))}
            </View>
            <ScrollView nestedScrollEnabled style={{ maxHeight: 520 }}>
              {rows.map(r=> {
                const cols = ['-', r.hs ? `${r.hs}:${r.hsSum}` : '-']
                return (
                  <View key={r.key} style={styles.tableRow}>
                    {cols.map((c,i)=> (
                      <View key={String(i)} style={[styles.cellWrap, i>0 && styles.colSeparator]}>
                        <Text style={styles.colSmall}>{c}</Text>
                      </View>
                    ))}
                  </View>
                )
              })}
            </ScrollView>
          </ScrollView>

          <SafeAreaView style={styles.bottomArea}>
            <View style={styles.totals}>
              <Text style={styles.totalText}>HS Total: {totals.hs}</Text>
            </View>
            <View style={styles.downloadContainer}>
              {/* <TouchableOpacity style={styles.downloadBtn} onPress={downloadReport}>
                <Text style={styles.downloadText}>Download PDF</Text>
              </TouchableOpacity> */}
            </View>
          </SafeAreaView>
        </>
      )}

      <Modal
        visible={actionsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setActionsVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Actions</Text>
            <TouchableOpacity
              style={styles.modalButton}
              onPress={() => {
                setActionsVisible(false)
                downloadReport()
              }}
            >
              <Text style={styles.modalButtonText}>Download PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalButton}
              onPress={async () => {
                await handleCopy()
                setActionsVisible(false)
              }}
            >
              <Text style={styles.modalButtonText}>Copy</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalButton, { backgroundColor: colors.card }]}
              onPress={() => setActionsVisible(false)}
            >
              <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const makeStyles = (colors: any) => StyleSheet.create({
  container: { flex:1, backgroundColor: colors.background, padding: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  header: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: 'center' },
  tableHeader: { flexDirection: 'row', backgroundColor: colors.card, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  colSmall: { width: 160, color: colors.text, textAlign: 'center', fontWeight: '600', fontSize: 12 },
  tableRow: { flexDirection: 'row', padding: 8, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card, marginTop: 6, borderRadius: 6 },
  cellWrap: { justifyContent: 'center', alignItems: 'center' },
  colSeparator: { borderLeftWidth: 1, borderLeftColor: colors.border },
  totals: { backgroundColor: colors.card, padding: 10, borderRadius: 8, borderWidth:1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  totalText: { color: colors.text, fontWeight: '900' },
  bottomArea: { position: 'absolute', left: 18, right: 18, bottom: 18 },
  downloadContainer: { marginTop: 22, alignItems: 'center' },
  downloadBtn: { backgroundColor: colors.accent, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  downloadText: { color: colors.onAccent || '#fff', fontWeight: '800' }
  ,iconButton: { paddingHorizontal: 8, paddingVertical: 4 },
  iconText: { fontSize: 20,fontWeight:'800' },
  modalOverlay: { flex:1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '80%', backgroundColor: colors.card, borderRadius: 10, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 12, textAlign: 'center' },
  modalButton: { backgroundColor: colors.accent, paddingVertical: 10, borderRadius: 8, marginTop: 8, alignItems: 'center' },
  modalButtonText: { color: colors.onAccent || '#fff', fontWeight: '800' }
})
