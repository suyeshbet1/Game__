import React, { useEffect, useMemo, useState, useRef } from 'react'
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, SafeAreaView, TouchableOpacity, Alert, Dimensions } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useThemeColors } from '../../../../theme/colors'
import { db } from '../../../../firebaseConfig'
import * as Clipboard from 'expo-clipboard'

export default function VpgClose() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useThemeColors()
  const styles = useMemo(() => makeStyles(colors), [colors])
  const [game, setGame] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [rowsLoading, setRowsLoading] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const [popupVisible, setPopupVisible] = useState(false)
  const tableScrollRef = useRef<ScrollView | null>(null)
  const totalsScrollRef = useRef<ScrollView | null>(null)
  const isSyncingScroll = useRef(false)
  const windowHeight = Dimensions.get('window').height
  const rowsMaxHeight = Math.max(200, windowHeight - 100)

  useEffect(() => {
    if (!id) return
    let unsub: any = undefined
    try {
      const gref = db().collection('games').doc(String(id))
      if (gref && typeof gref.onSnapshot === 'function') {
        unsub = gref.onSnapshot((doc:any) => { if (doc.exists) setGame({ id: doc.id, ...(doc.data() as any) }); setLoading(false) }, ()=>setLoading(false))
      } else {
        (async()=>{
          try { const doc = await gref.get(); if (doc && doc.exists) setGame({ id: doc.id, ...(doc.data() as any) }) }catch{}; setLoading(false)
        })()
      }
    } catch(e) { setLoading(false) }

    // aggregate close bets across users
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
    setRowsLoading(true)
    ;(async () => {
      try {
        const aggSD: Record<string, number> = {}
        const aggSP: Record<string, number> = {}
        const aggDP: Record<string, number> = {}
        const aggTP: Record<string, number> = {}

        const usersSnap = await db().collection('users').get()
        const userDocs = usersSnap.docs.map((d:any)=>({ id: d.id }))

        await Promise.all(userDocs.map(async (u:any) => {
          try {
            const betsSnap = await db().collection('users').doc(u.id).collection('userbets').where('gameId','==',String(id)).where('close','==',true).get()
            betsSnap.docs.forEach((bdoc:any)=>{
              try {
                const b = bdoc.data()
                const d = toDate(b.createdAt)
                if (!d) return
                const dms = d.getTime()
                if (dms < startMs || dms >= endMs) return
                const amt = Number(b.amount || 0)
                const push = (map: Record<string, number>, key: string, add: number) => { map[key] = (map[key]||0) + add }
                const gc = b.gamecode || b.gameCode || b.code || ''
                const handle = (type:string, num:any) => { if (!num && num!==0) return; push(type==='SD'?aggSD: type==='SP'?aggSP: type==='DP'?aggDP: aggTP, String(num), amt) }

                if (b.SDnumber) handle('SD', b.SDnumber)
                if (b.SPnumber) handle('SP', b.SPnumber)
                if (b.DPnumber) handle('DP', b.DPnumber)
                if (b.TPnumber) handle('TP', b.TPnumber)

                // dynamic fields
                if (!b.SDnumber && !b.SPnumber && !b.DPnumber && !b.TPnumber) {
                  if (gc) {
                    const k1 = `${gc}number`
                    const k2 = `${gc}Number`
                    if (b[k1]) handle(b.type||'SD', b[k1])
                    else if (b[k2]) handle(b.type||'SD', b[k2])
                    else if (b.number) handle(b.type||'SD', b.number)
                  } else if (b.number) {
                    handle(b.type||'SD', b.number)
                  }
                }
              } catch(_){ }
            })
          } catch(_){ }
        }))

        const toArr = (m: Record<string, number>) => Object.keys(m).sort().map(k=>`${k}-${m[k]}`)
        const sdArr = toArr(aggSD)
        const spArr = toArr(aggSP)
        const dpArr = toArr(aggDP)
        const tpArr = toArr(aggTP)

        // Build a panel array containing SP entries first, then DP, then TP so Panel column shows all values in sequence
        const panelArr = spArr.concat(dpArr).concat(tpArr)

        const maxLen = Math.max(sdArr.length, spArr.length, dpArr.length, tpArr.length, panelArr.length)
        const out: any[] = []
        for (let i=0;i<maxLen;i++) out.push({ key: String(i), sd: sdArr[i]??undefined, sp: spArr[i]??undefined, dp: dpArr[i]??undefined, tp: tpArr[i]??undefined, panel: panelArr[i]??undefined })
        setRows(out)
        setRowsLoading(false)
      } catch(e){ }
    })()

    return ()=>{ try{ if (unsub) unsub() }catch{} }
  }, [id])

  const todayStr = new Date().toLocaleDateString()

  const totals = useMemo(()=>{
    const parse = (s?: any) => { if (!s || typeof s !== 'string') return { num:'', sum:0 }; const parts = s.split('-'); return { num: parts[0]||'', sum: Number(parts[1]||0) } }
    let sd=0, sp=0, dp=0, tp=0
    rows.forEach(r=>{ sd += parse(r.sd as any).sum; sp += parse(r.sp as any).sum; dp += parse(r.dp as any).sum; tp += parse(r.tp as any).sum })
    return { sd, sp, dp, tp, panel: sp+dp+tp }
  }, [rows])

  const downloadReport = async () => {
    try {
      // Build HTML matching on-screen layout: header, date, total above table, and SD+Panel columns
      const header = `<div style="font-family: Arial, Helvetica, sans-serif; margin-bottom:6px;"><h2 style=\"margin:0;padding:0\">${escapeHtml(String(game?.name ?? 'Market'))} - VPG Close Report</h2></div>`
      const dateLine = `<div style="font-family: Arial, Helvetica, sans-serif; color: #666; margin-bottom:12px;">Date: ${escapeHtml(String(todayStr))}</div>`

      const tableStyle = `width:100%;border-collapse:collapse;margin-bottom:12px;`;
      const thStyle = `padding:8px;border:1px solid #e6e6e6;background:#f8fafc;text-align:center;font-weight:700;`;
      const tdStyle = `padding:8px;border:1px solid #e6e6e6;text-align:center;`;

      const rowsHtml = rows.map(r => {
        const isValid = (s?: any) => { if (!s || typeof s !== 'string') return false; const t = s.trim(); if (!t || t === '-') return false; const p = t.split('-'); return (p[0] && p[0].trim() !== '') }
        const panelStr = r.panel ? String(r.panel) : isValid(r.sp) ? String(r.sp) : isValid(r.dp) ? String(r.dp) : isValid(r.tp) ? String(r.tp) : '-'
        const sd = r.sd ?? '-'
        const cols = [sd, panelStr]
        return `<tr>${cols.map(c=>`<td style=\"${tdStyle}\">${escapeHtml(String(c))}</td>`).join('')}</tr>`
      }).join('')

      const totalsHtml = `<tr>${[totals.sd, totals.panel].map(v=>`<td style=\"${tdStyle};font-weight:700\">${escapeHtml(String(v || 0))}</td>`).join('')}</tr>`

      // show total above table (sum of SD + Panel as on-screen)
      const totalValue = Number((totals.sd || 0) + (totals.panel || 0)).toLocaleString('en-IN')
      const totalLine = `<div style=\"font-family: Arial, Helvetica, sans-serif; color:#111; font-weight:800; margin-bottom:8px;\">Total: ₹${escapeHtml(String(totalValue))}</div>`

      const html = `<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" /></head><body style=\"font-family: Arial, Helvetica, sans-serif; padding:16px; background:#f7fafc;\">${header}${dateLine}${totalLine}<div style=\"background:#fff;padding:12px;border-radius:8px;border:1px solid #e6e6e6\"><table style=\"${tableStyle}\"><thead><tr><th style=\"${thStyle}\">SD</th><th style=\"${thStyle}\">Panel</th></tr></thead><tbody>${rowsHtml}${totalsHtml}</tbody></table></div></body></html>`

      try {
        const Print = await import('expo-print')
        const { uri } = await Print.printToFileAsync({ html })
        try {
          const Sharing = await import('expo-sharing')
          if (Sharing && typeof Sharing.isAvailableAsync === 'function' && await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uri, { dialogTitle: `${game?.name || 'vpg'}-close-report.pdf` })
            return
          }
        } catch {}
        Alert.alert('Report saved', `PDF saved to ${uri}`)
      } catch (err:any) {
        Alert.alert('Error', err?.message || 'Failed to create PDF. Please install expo-print and rebuild.')
      }
    } catch (e:any) { Alert.alert('Error', e?.message || 'Failed to generate report') }
  }

  const escapeHtml = (str: string) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const overallLoading = loading || rowsLoading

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

      const parse = (s?: any) => {
        if (!s || typeof s !== 'string') return { num: '', sum: 0 }
        const parts = s.split('-')
        return { num: parts[0] || '', sum: Number(parts[1] || 0) }
      }

      const sdValues: string[] = []
      const panelValues: string[] = []

      rows.forEach(r => {
        if (isValid(r.sd as any)) sdValues.push(String(r.sd))

        const sp = parse(r.sp as any)
        const dp = parse(r.dp as any)
        const tp = parse(r.tp as any)
        const panelStr = r.panel ?? ((sp.num || dp.num || tp.num) ? `${sp.num || dp.num || tp.num}-${sp.sum + dp.sum + tp.sum}` : '-')

        if (isValid(panelStr as any)) panelValues.push(String(panelStr))
      })

      const sdLine = sdValues.length ? sdValues.join(', ') : '-'
      const panelLine = panelValues.length ? panelValues.join(', ') : '-'

      const sdTotal = totals.sd || 0
      const panelTotal = totals.panel || 0
      const grandTotal = Number(sdTotal + panelTotal)

      const lines: string[] = []
      lines.push(`${marketName} (VPG Close)`)
      lines.push(`Date ${dateLine}`)
      lines.push('')
      lines.push('SD')
      lines.push(sdLine)
      lines.push('')
      lines.push('Panel')
      lines.push(panelLine)
      lines.push('')
      lines.push('Totals')
      lines.push(`SD Total: ${sdTotal}`)
      lines.push(`Panel Total: ${panelTotal}`)
      lines.push(`Grand Total: ₹${grandTotal.toLocaleString('en-IN')}`)

      await Clipboard.setStringAsync(lines.join('\n'))
      setPopupVisible(false)
      Alert.alert('Copied', 'VPG close data copied to clipboard')
    } catch (e:any) {
      Alert.alert('Error', e?.message || 'Failed to copy data')
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      {!overallLoading && (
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
      {overallLoading ? <ActivityIndicator color={colors.accent} /> : (
        <>
          <Text style={styles.header}>{game?.name ?? 'Market'}</Text>
          <View style={styles.totalWrap}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{`₹${Number((totals.sd||0) + (totals.panel||0)).toLocaleString('en-IN')}`}</Text>
          </View>
          <Text style={styles.date}>{todayStr}</Text>

          <ScrollView
            horizontal
            ref={r => (tableScrollRef.current = r)}
            onScroll={(e) => { try{ if (!isSyncingScroll.current) { isSyncingScroll.current = true; totalsScrollRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false }); if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(()=>{ isSyncingScroll.current=false }) } else { isSyncingScroll.current = false } } }catch{} }}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingVertical: 12, paddingBottom: 100 }}
          >
            <View>
              <View style={styles.tableHeader}>
                {['SD','Panel'].map((h,i)=> (
                  <View key={h} style={[styles.cellWrap, i>0 && styles.colSeparator]}>
                    <Text style={styles.colSmall}>{h}</Text>
                  </View>
                ))}
              </View>

              <ScrollView style={{ maxHeight: rowsMaxHeight }} contentContainerStyle={{ paddingVertical: 6 }}>
                {rows.map(r=>{
                  const parse = (s?: any) => { if (!s || typeof s !== 'string') return { num:'', sum:0 }; const parts = s.split('-'); return { num: parts[0]||'', sum: Number(parts[1]||0) } }
                  const sp = parse(r.sp as any)
                  const dp = parse(r.dp as any)
                  const tp = parse(r.tp as any)
                  // prefer explicit panel field (sequence of SP then DP then TP); fall back to aggregated per-row values
                  const panelStr = r.panel ?? ((sp.num || dp.num || tp.num) ? `${sp.num||dp.num||tp.num}-${sp.sum+dp.sum+tp.sum}` : '-')

                  const cols = [r.sd ?? '-', panelStr]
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
            </View>
          </ScrollView>

          {/* Sticky totals bar */}
          <View style={styles.totalsBar} pointerEvents="box-none">
            <ScrollView
              horizontal
              ref={r=> (totalsScrollRef.current = r)}
              onScroll={(e)=>{ try{ if (!isSyncingScroll.current) { isSyncingScroll.current = true; tableScrollRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false }); if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(()=>{ isSyncingScroll.current=false }) } else { isSyncingScroll.current = false } } }catch{} }}
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'center' }}
            >
              {[ {label:'SD', value: totals.sd}, {label:'Panel', value: totals.panel} ].map((c,i)=> (
                <View key={c.label} style={[styles.totalsCell, i>0 && styles.colSeparator]}>
                  <Text style={[styles.colSmall, { fontWeight: '900' }]}>{String(c.value || 0)}</Text>
                  <Text style={{ fontSize: 10, color: colors.muted }}>{c.label}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
          {/* <SafeAreaView style={styles.downloadContainer} edges={["bottom"]}>
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
              <TouchableOpacity style={styles.downloadBtn} onPress={downloadReport}>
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
  container: { flex: 1, backgroundColor: colors.background, padding: 18 },
  menuIcon: { position: 'absolute', top: 18, right: 18, zIndex: 20, padding: 6, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  menuIconText: { fontSize: 16, fontWeight: '800', color: colors.text },
  header: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: 'center' },
  date: { fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 6 },
  tableHeader: { flexDirection: 'row', backgroundColor: colors.card, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  tableRow: { flexDirection: 'row', padding: 8, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card, marginTop: 6, borderRadius: 6 },
  cellWrap: { justifyContent: 'center', alignItems: 'center' },
  colSeparator: { borderLeftWidth: 1, borderLeftColor: colors.border },
  totalsBar: { position: 'absolute', left: 18, right: 18, bottom: 18, height: 72, flexDirection: 'row', backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', paddingHorizontal: 8 },
  totalsCell: { justifyContent: 'center', alignItems: 'center', width: 120 },
  col: { width: 120, color: colors.text, textAlign: 'center', fontWeight: '600' },
  colSmall: { width: 160, color: colors.text, textAlign: 'center', fontWeight: '600', fontSize: 12 },
  label: { color: colors.text }
  ,
  downloadBtn:{backgroundColor:'#0e9ae6ff',padding:8,borderRadius:8},
  downloadText: { color: '#fff', fontWeight: '800' },
  downloadContainer: { position: 'absolute', left: 18, right: 18, bottom: 18 + 80, paddingHorizontal: 8 }
  ,
  totalWrap: { alignItems: 'center', marginTop: 8 },
  totalLabel: { fontSize: 12, color: colors.muted },
  totalValue: { fontSize: 18, fontWeight: '900', color: colors.accent, marginTop: 4 },
  popupOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 30 },
  popupCard: { width: '70%', backgroundColor: colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border },
  popupTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 12, textAlign: 'center' },
  popupButton: { backgroundColor: colors.accent, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  popupButtonText: { color: '#fff', fontWeight: '800' },
  popupClose: { marginTop: 8, alignItems: 'center' },
  popupCloseText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
})
