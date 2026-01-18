import React, { useEffect, useMemo, useState, useRef } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, TouchableOpacity, Alert, FlatList } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { useThemeColors } from '../../../../theme/colors'
import { db } from '../../../../firebaseConfig'
import * as Clipboard from 'expo-clipboard'

type AggRow = {
  key: string
  sd?: number
  jd?: number
  sp?: number
  dp?: number
  tp?: number
  panel?: string
}

export default function VpgOpen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [game, setGame] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<AggRow[]>([])
  const [popupVisible, setPopupVisible] = useState(false)
  const tableScrollRef = useRef<ScrollView | null>(null)
  const totalsScrollRef = useRef<ScrollView | null>(null)
  const isSyncingScroll = useRef(false)

  useEffect(() => {
    if (!id) return
    let mounted = true
    let unsubGame: any = undefined
    try {
      const gref = db().collection('games').doc(String(id))
    try {
      if (gref && typeof gref.onSnapshot === 'function') {
        unsubGame = gref.onSnapshot((doc:any) => { if (!mounted) return; if (doc.exists) setGame({ id: doc.id, ...(doc.data() as any) }); else setGame(null) }, ()=>{})
      } else {
        // fallback to one-time fetch if realtime listener not available
        ;(async () => {
          try {
            const doc = await gref.get()
            if (!mounted) return
            if (doc && doc.exists) setGame({ id: doc.id, ...(doc.data() as any) })
            else setGame(null)
          } catch(e) {
            // ignore
          }
        })()
      }
    } catch (e) {
      // defensive: if any error, continue without realtime listener
      unsubGame = undefined
    }

    // Avoid collectionGroup to prevent Firestore failed-precondition/index errors.
    // Instead iterate users and fetch their userbets filtered by gameId/open.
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
    const startDate = new Date()
    startDate.setHours(0,0,0,0)
    const startMs = startDate.getTime()
    const endMs = startMs + 24 * 60 * 60 * 1000
    try { console.log('VPG open useEffect startMs,endMs', startMs, endMs) } catch {}
    (async () => {
      try {
        const aggSD: Record<string, number> = {}
        const aggJD: Record<string, number> = {}
        const aggSP: Record<string, number> = {}
        const aggDP: Record<string, number> = {}
        const aggTP: Record<string, number> = {}

        const usersSnap = await db().collection('users').get()
        const userDocs = usersSnap.docs.map((d:any) => ({ id: d.id }))

        await Promise.all(userDocs.map(async (u:any) => {
          try {
            const betsSnap = await db().collection('users').doc(u.id).collection('userbets').where('gameId', '==', String(id)).where('open', '==', true).get()
            betsSnap.docs.forEach((bdoc:any) => {
              try {
                const b = bdoc.data()
                const d = toDate(b.createdAt)
                if (!d) return
                const dms = d.getTime()
                if (dms < startMs || dms >= endMs) return
                const gamecode = b.gamecode || b.gameCode || b.code || ''
                const amt = Number(b.amount || 0)
                const pushToMap = (map: Record<string, number>, key: string, add: number) => { map[key] = (map[key]||0) + add }

                const handleBet = (type: string, num: string) => {
                  if (!num) return
                  if (type === 'SD') pushToMap(aggSD, num, amt)
                  else if (type === 'JD') pushToMap(aggJD, num, amt)
                  else if (type === 'SP') pushToMap(aggSP, num, amt)
                  else if (type === 'DP') pushToMap(aggDP, num, amt)
                  else if (type === 'TP') pushToMap(aggTP, num, amt)
                }

                if (b.SDnumber) handleBet('SD', String(b.SDnumber))
                if (b.JDnumber) handleBet('JD', String(b.JDnumber))
                if (b.SPnumber) handleBet('SP', String(b.SPnumber))
                if (b.DPnumber) handleBet('DP', String(b.DPnumber))
                if (b.TPnumber) handleBet('TP', String(b.TPnumber))

                if (!b.SDnumber && !b.JDnumber && !b.SPnumber && !b.DPnumber && !b.TPnumber) {
                  // dynamic fields
                  if (gamecode) {
                    const k1 = `${gamecode}number`
                    const k2 = `${gamecode}Number`
                    if (b[k1]) handleBet(b.type || 'SD', String(b[k1]))
                    else if (b[k2]) handleBet(b.type || 'SD', String(b[k2]))
                    else if (b.number) handleBet(b.type || 'SD', String(b.number))
                  } else if (b.number) {
                    handleBet(b.type || 'SD', String(b.number))
                  }
                }
              } catch (inner) {}
            })
          } catch (e) {}
        }))

        // convert maps to arrays of "num-sum" strings
        const toArr = (m: Record<string, number>) => Object.keys(m).sort().map(k => `${k}-${m[k]}`)
        const sdArr = toArr(aggSD)
        const jdArr = toArr(aggJD)
        const spArr = toArr(aggSP)
        const dpArr = toArr(aggDP)
        const tpArr = toArr(aggTP)

        // create rows aligned per column (no number column)
        // Build a panel array that lists SP entries first, then DP, then TP so Panel column shows all values in sequence
        const panelArr = spArr.concat(dpArr).concat(tpArr)
        const maxLen = Math.max(sdArr.length, jdArr.length
          , spArr.length, dpArr.length, tpArr.length, panelArr.length)
        const outRows: AggRow[] = []
        for (let i=0;i<maxLen;i++) {
          outRows.push({ key: String(i), sd: sdArr[i] ? sdArr[i] as any : undefined, jd: jdArr[i] ? jdArr[i] as any : undefined, sp: spArr[i] ? spArr[i] as any : undefined, dp: dpArr[i] ? dpArr[i] as any : undefined, tp: tpArr[i] ? tpArr[i] as any : undefined, panel: panelArr[i] ? panelArr[i] as any : undefined })
        }

        if (mounted) {
          setRows(outRows)
          setLoading(false)
        }
      } catch (e:any) {
        console.error('VPG open async error', e)
        if (mounted) { setLoading(false); Alert.alert('Error', e?.message || 'Failed to load bets') }
      }
    })()
    return ()=>{ mounted=false; try{ if (typeof unsubGame === 'function') unsubGame() }catch{} }
    } catch (e:any) {
      console.error('VPG open useEffect sync error', e)
      try { if (mounted) { setLoading(false); Alert.alert('Error', String(e)) } } catch {}
      return ()=>{ try{ if (typeof unsubGame === 'function') unsubGame() }catch{} }
    }
  }, [id])

  const todayStr = new Date().toLocaleDateString()

  const totals = useMemo(() => {
    const parse = (s?: any) => { if (!s || typeof s !== 'string') return { num: '', sum: 0 }; const parts = s.split('-'); return { num: parts[0]||'', sum: Number(parts[1]||0) } }
    let sd = 0, jd = 0, sp = 0, dp = 0, tp = 0
    try {
      rows.forEach(r => {
        sd += parse(r.sd as any).sum
        jd += parse(r.jd as any).sum
        sp += parse(r.sp as any).sum
        dp += parse(r.dp as any).sum
        tp += parse(r.tp as any).sum
      })
    } catch (err) {
      console.error('VPG open totals parse error', err)
    }
    const panel = sp + dp + tp
    return { sd, jd, sp, dp, tp, panel }
  }, [rows])

  const downloadCsv = async () => {
    try {
      // CSV will include both display columns (quoted 'number-sum') and numeric sum columns per type
      const quote = (s: string) => `"${s.replace(/"/g, '""')}"`
      const headerParts = ['SD','SD_SUM','JD','JD_SUM','SP','SP_SUM','DP','DP_SUM','TP','TP_SUM','PANEL_SUM']
      const lines = [headerParts.map(h => quote(h)).join(',')]
      rows.forEach(r=>{
        const parse = (s?: any) => { if (!s || typeof s !== 'string') return { num: '', sum: 0 }; const parts = s.split('-'); return { num: parts[0]||'', sum: Number(parts[1]||0) } }
        const sd = parse(r.sd as any)
        const jd = parse(r.jd as any)
        const sp = parse(r.sp as any)
        const dp = parse(r.dp as any)
        const tp = parse(r.tp as any)
        const panelSum = sp.sum + dp.sum + tp.sum
        const sdDisplay = r.sd ? String(r.sd) : '-'
        const jdDisplay = r.jd ? String(r.jd) : '-'
        const spDisplay = r.sp ? String(r.sp) : '-'
        const dpDisplay = r.dp ? String(r.dp) : '-'
        const tpDisplay = r.tp ? String(r.tp) : '-'
        // Panel display should prefer explicit panel field, else mirror SP then DP then TP (do not aggregate sums)
        const isValid = (s?: any) => { if (!s || typeof s !== 'string') return false; const t = s.trim(); if (!t || t === '-') return false; const p = t.split('-'); return (p[0] && p[0].trim() !== '') }
        const panelDisplay = r.panel ? String(r.panel) : isValid(r.sp) ? String(r.sp) : isValid(r.dp) ? String(r.dp) : isValid(r.tp) ? String(r.tp) : '-'

        const parts: string[] = [
          quote(sdDisplay), String(sd.sum || 0),
          quote(jdDisplay), String(jd.sum || 0),
          quote(spDisplay), String(sp.sum || 0),
          quote(dpDisplay), String(dp.sum || 0),
          quote(tpDisplay), String(tp.sum || 0),
          String(panelSum || 0)
        ]

        lines.push(parts.join(','))
      })
      const csv = lines.join('\n')

      // try to save file using expo-file-system/legacy and optionally expo-sharing
      let saved = false
      try {
        const FileSystem = await import('expo-file-system/legacy')
        const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory || ''
        const path = `${dir}vpg_open_${id || 'market'}.csv`
        await FileSystem.writeAsStringAsync(path, csv, { encoding: FileSystem.EncodingType.UTF8 })

        try {
          const Sharing = await import('expo-sharing')
          if (Sharing && typeof Sharing.isAvailableAsync === 'function' && await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(path)
            saved = true
          } else {
            // Sharing not available, but file written
            saved = true
            Alert.alert('Saved', `CSV saved to ${path}`)
          }
        } catch (inner) {
          // expo-sharing import failed — file is still written
          saved = true
          Alert.alert('Saved', `CSV saved to ${path}`)
        }
      } catch (e) {
        // ignore file API errors and fallback to clipboard
      }

      if (!saved) {
        await Clipboard.setStringAsync(csv)
        Alert.alert('CSV copied', 'CSV content copied to clipboard (no file API available)')
      }
    } catch (e:any) {
      Alert.alert('Error', e?.message || 'Failed to create CSV')
    }
  }

  const downloadReport = async () => {
    try {
      // build HTML that mirrors on-screen layout: SD | JD | Panel
      const header = `<div style="font-family: Arial, Helvetica, sans-serif; margin-bottom:6px;"><h2 style=\"margin:0;padding:0\">${escapeHtml(String(game?.name ?? 'Market'))} - VPG Open Report</h2></div>`
      const dateLine = `<div style="font-family: Arial, Helvetica, sans-serif; color: #666; margin-bottom:12px;">Date: ${escapeHtml(String(todayStr))}</div>`

      const tableStyle = `width:100%;border-collapse:collapse;margin-bottom:12px;`;
      const thStyle = `padding:8px;border:1px solid #e6e6e6;background:#f8fafc;text-align:center;font-weight:700;`;
      const tdStyle = `padding:8px;border:1px solid #e6e6e6;text-align:center;`;

      const rowsHtml = rows.map(r => {
        const isValid = (s?: any) => { if (!s || typeof s !== 'string') return false; const t = s.trim(); if (!t || t === '-') return false; const p = t.split('-'); return (p[0] && p[0].trim() !== '') }
        const panelStr = r.panel ? String(r.panel) : isValid(r.sp) ? String(r.sp) : isValid(r.dp) ? String(r.dp) : isValid(r.tp) ? String(r.tp) : '-'
        const sd = r.sd ?? '-'
        const jd = r.jd ?? '-'
        const cols = [sd, jd, panelStr]
        return `<tr>${cols.map(c=>`<td style=\"${tdStyle}\">${escapeHtml(String(c))}</td>`).join('')}</tr>`
      }).join('')

      const totalsHtml = `<tr>${[totals.sd, totals.jd, totals.panel].map(v=>`<td style=\"${tdStyle};font-weight:700\">${escapeHtml(String(v || 0))}</td>`).join('')}</tr>`

      // show the total above the table (sum of SD + JD + Panel as on-screen)
      const totalValue = Number((totals.sd || 0) + (totals.jd || 0) + (totals.panel || 0)).toLocaleString('en-IN')
      const totalLine = `<div style=\"font-family: Arial, Helvetica, sans-serif; color:#111; font-weight:800; margin-bottom:8px;\">Total: ₹${escapeHtml(String(totalValue))}</div>`

      const html = `<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" /></head><body style=\"font-family: Arial, Helvetica, sans-serif; padding:16px; background:#f7fafc;\">${header}${dateLine}${totalLine}<div style=\"background:#fff;padding:12px;border-radius:8px;border:1px solid #e6e6e6\"><table style=\"${tableStyle}\"><thead><tr><th style=\"${thStyle}\">SD</th><th style=\"${thStyle}\">JD</th><th style=\"${thStyle}\">Panel</th></tr></thead><tbody>${rowsHtml}${totalsHtml}</tbody></table></div></body></html>`

      // try dynamic import of expo-print to create PDF from HTML
      try {
        const Print = await import('expo-print')
        const { uri } = await Print.printToFileAsync({ html })
        try {
          const Sharing = await import('expo-sharing')
          if (Sharing && typeof Sharing.isAvailableAsync === 'function' && await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uri, { dialogTitle: `${game?.name || 'vpg'}-report.pdf` })
            return
          }
        } catch (sErr) {
          // sharing not available, continue to alert path
        }
        Alert.alert('Report saved', `PDF saved to ${uri}`)
        return
      } catch (err) {
        // expo-print not available — fallback to CSV download or clipboard
      }

      // fallback: reuse CSV export
      await downloadCsv()
    } catch (e:any) {
      Alert.alert('Error', e?.message || 'Failed to create report')
    }
  }

  // small helper to escape HTML interpolation
  const escapeHtml = (str: string) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const copyReportText = async () => {
    try {
      const marketName = String(game?.name ?? 'Market')
      const dateLine = String(todayStr)

      const isValid = (s?: any) => {
        if (!s || typeof s !== 'string') return false
        const t = s.trim()
        if (!t || t === '-') return false
        const p = t.split('-')
        return !!(p[0] && p[0].trim() !== '')
      }

      const sdValues: string[] = []
      const jdValues: string[] = []
      const panelValues: string[] = []

      rows.forEach(r => {
        if (isValid(r.sd as any)) sdValues.push(String(r.sd))
        if (isValid(r.jd as any)) jdValues.push(String(r.jd))
        const panelStr = r.panel
          ? String(r.panel)
          : isValid(r.sp) ? String(r.sp) : isValid(r.dp) ? String(r.dp) : isValid(r.tp) ? String(r.tp) : ''
        if (panelStr) panelValues.push(panelStr)
      })

      const sdLine = sdValues.length ? sdValues.join(',\n ') : '-'
      const jdLine = jdValues.length ? jdValues.join(',\n ') : '-'
      const panelLine = panelValues.length ? panelValues.join(',\n ') : '-'


      const grandTotal = Number((totals.sd || 0) + (totals.jd || 0) + (totals.panel || 0))

      const textLines: string[] = []
      textLines.push(marketName)
      textLines.push(`Date ${dateLine} (VPG Open)`)
      textLines.push('')
      textLines.push('SD')
      textLines.push(sdLine)
      textLines.push('')
      textLines.push('JD')
      textLines.push(jdLine)
      textLines.push('')
      textLines.push('Panel')
      textLines.push(panelLine)
      textLines.push('')
      textLines.push('Totals')
      textLines.push(`SD Total: ${totals.sd || 0}`)
      textLines.push(`JD Total: ${totals.jd || 0}`)
      textLines.push(`Panel Total: ${totals.panel || 0}`)
      textLines.push(`Grand Total: ₹${grandTotal.toLocaleString('en-IN')}`)

      const text = textLines.join('\n')

      await Clipboard.setStringAsync(text)
      setPopupVisible(false)
      Alert.alert('Copied', 'VPG data copied to clipboard')
    } catch (e:any) {
      Alert.alert('Error', e?.message || 'Failed to copy data')
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      {!loading && (
        <>
          <TouchableOpacity style={styles.menuIcon} onPress={() => setPopupVisible(true)}>
            <Text style={styles.menuIconText}>☰</Text>
          </TouchableOpacity>
          {popupVisible && (
            <View style={styles.popupOverlay}>
              <View style={styles.popupCard}>
                <Text style={styles.popupTitle}>Options</Text>
                <TouchableOpacity style={styles.popupButton} onPress={async () => { setPopupVisible(false); await downloadReport() }}>
                  <Text style={styles.popupButtonText}>Download PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.popupButton} onPress={copyReportText}>
                  <Text style={styles.popupButtonText}>Copy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.popupClose} onPress={() => setPopupVisible(false)}>
                  <Text style={styles.popupCloseText}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </>
      )}
      {loading ? <ActivityIndicator color={colors.accent} /> : (
        <>
            <ScrollView
              horizontal
              ref={r => (tableScrollRef.current = r)}
              onScroll={(e) => { try{ if (!isSyncingScroll.current) { isSyncingScroll.current = true; totalsScrollRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false }); if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(()=>{ isSyncingScroll.current = false }) } else { isSyncingScroll.current = false } } }catch{} }}
              scrollEventThrottle={16}
              contentContainerStyle={{ paddingVertical: 12, paddingBottom: 24 }}
            >
              <FlatList
                data={rows}
                keyExtractor={(item) => item.key}
                style={{ maxHeight: 630 }}
                contentContainerStyle={{ paddingVertical: 6 }}
                ListHeaderComponent={() => (
                  <>
                    <Text style={styles.header}>{game?.name ?? 'Market'}</Text>
                    <View style={styles.totalWrap}>
                      <Text style={styles.totalLabel}>Total</Text>
                      <Text style={styles.totalValue}>{`₹${Number((totals.sd||0) + (totals.jd||0) + (totals.panel||0)).toLocaleString('en-IN')}`}</Text>
                    </View>
                    <Text style={styles.date}>{todayStr}</Text>
                    <View>
                      <View style={styles.tableHeader}>
                        {['SD','JD','Panel'].map((h,i)=> (
                          <View key={h} style={[styles.cellWrap, i>0 && styles.colSeparator]}>
                            <Text style={styles.colSmall}>{h}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </>
                )}
                renderItem={({ item: r }) => {
                  try {
                    const isValid = (s?: any) => { if (!s || typeof s !== 'string') return false; const t = s.trim(); if (!t || t === '-') return false; const p = t.split('-'); return (p[0] && p[0].trim() !== '') }
                    const panelStr = r.panel ? r.panel : isValid(r.sp) ? r.sp : isValid(r.dp) ? r.dp : isValid(r.tp) ? r.tp : '-'
                    const cols = [r.sd ?? '-', r.jd ?? '-', panelStr]
                    return (
                      <View key={r.key} style={styles.tableRow}>
                        {cols.map((c, i) => (
                          <View key={String(i)} style={[styles.cellWrap, i>0 && styles.colSeparator]}>
                            <Text style={styles.colSmall}>{c}</Text>
                          </View>
                        ))}
                      </View>
                    )
                  } catch (err) {
                    console.error('VPG open render row error', err, r)
                    return null
                  }
                }}
                ListFooterComponent={() => <View style={{ height: 96 }} />}
              />
            </ScrollView>

          {/* Sticky totals bar at bottom synchronized with table scroll */}
          <View style={styles.totalsBar} pointerEvents="box-none">
            <ScrollView
              horizontal
              ref={r => (totalsScrollRef.current = r)}
              onScroll={(e) => { try{ if (!isSyncingScroll.current) { isSyncingScroll.current = true; tableScrollRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false }); if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(()=>{ isSyncingScroll.current = false }) } else { isSyncingScroll.current = false } } }catch{} }}
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'center', paddingVertical: 8 }}
            >
              {[
                {label: 'SD', value: totals.sd},
                {label: 'JD', value: totals.jd},
                {label: 'Panel', value: totals.panel},
                {label: 'SP', value: totals.sp},
                {label: 'DP', value: totals.dp},
                {label: 'TP', value: totals.tp},
              ].map((c,i)=> (
                <View key={c.label} style={[styles.totalsCell, i>0 && styles.colSeparator]}>
                  <Text style={[styles.col, { fontWeight: '900' }]}>{String(c.value || 0)}</Text>
                  <Text style={{ fontSize: 10, color: colors.muted }}>{c.label}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
          {/* Download buttons placed below totals bar in safe area */}
          {/* <SafeAreaView style={styles.downloadContainer} edges={['bottom']}>
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
              <TouchableOpacity style={[styles.downloadBtn, { marginRight: 12 }]} onPress={downloadReport}>
                <Text style={styles.downloadText}>Download PDF</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView> */}
        </>
      )}
    </SafeAreaView>
  )
}

const makeStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingHorizontal:15,paddingVertical:1 },
  menuIcon: { position: 'absolute', top: 28, right: 18, zIndex: 20, padding: 6, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  menuIconText: { fontSize: 16, fontWeight: '800', color: colors.text },
  header: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: 'center' },
  date: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 6 },
  totalWrap: { alignItems: 'center', marginTop: 8 },
  totalLabel: { fontSize: 12, color: colors.muted },
  totalValue: { fontSize: 18, fontWeight: '900', color: colors.accent, marginTop: 4 },
  tableHeader: { flexDirection: 'row', backgroundColor: colors.card, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  tableRow: { flexDirection: 'row', padding: 8, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card, marginTop: 6, borderRadius: 6 },
  cellWrap: { justifyContent: 'center', alignItems: 'center' },
  colSeparator: { borderLeftWidth: 1, borderLeftColor: colors.border },
  totalsBar: { position: 'absolute', left: 18, right: 18, bottom: 25, height: 72, flexDirection: 'row', backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', paddingHorizontal: 8 },
  totalsCell: { justifyContent: 'center', alignItems: 'center', width: 120 },
  col: { width: 120, color: colors.text, textAlign: 'center', fontWeight: '600' },
  colSmall: { width: 100, color: colors.text, textAlign: 'center', fontWeight: '600', fontSize: 12 },
  colNumber: { width: 100 },
  downloadBtn: { backgroundColor: colors.accent, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, alignItems: 'center' },
  downloadText: { color: '#fff', fontWeight: '800' },
  downloadContainer: { position: 'absolute', left: 18, right: 18, bottom: 18 + 50, paddingHorizontal: 8 },
  label: { color: colors.text },
  popupOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 30 },
  popupCard: { width: '70%', backgroundColor: colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border },
  popupTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 12, textAlign: 'center' },
  popupButton: { backgroundColor: colors.accent, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  popupButtonText: { color: '#fff', fontWeight: '800' },
  popupClose: { marginTop: 8, alignItems: 'center' },
  popupCloseText: { color: colors.muted, fontSize: 13, fontWeight: '600' }
})
