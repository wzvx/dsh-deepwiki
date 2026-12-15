const ports = [20001, 2343, 23607, 3580, 40001, 4224, 4709, 49440, 49664, 49665, 49666, 49667, 49668, 49669, 49670, 49672, 49673, 49698, 49700, 50010, 50018, 5040, 5799, 59110, 59111, 63393, 63395, 64294, 8765, 9882, 9883, 1688, 18787, 19514]
const hits = []
await Promise.all(ports.map(async (p) => {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/deepwiki/api/repos`, { signal: AbortSignal.timeout(1500) })
    const txt = await r.text()
    hits.push([p, r.status, txt.slice(0, 60)])
  } catch {}
}))
console.log(hits.length ? JSON.stringify(hits) : 'NO HITS')
