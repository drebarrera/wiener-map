// Draw the graph onto a canvas and download it as a PNG (with the title above it)
export function saveSvgImage(svg, title, filename, left = 44) {
  const w = svg.clientWidth, h = svg.clientHeight, top = 34
  const copy = svg.cloneNode(true)
  copy.querySelectorAll('[data-tip]').forEach(n => n.remove())
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', w); copy.setAttribute('height', h + top)
  copy.setAttribute('viewBox', `0 ${-top} ${w} ${h + top}`)
  copy.insertAdjacentHTML('afterbegin', `<rect x="0" y="${-top}" width="${w}" height="${h + top}" fill="#fff"/><text x="${left}" y="-12" font-size="15" font-weight="700" fill="#1e293b"></text>`)
  copy.querySelector('text').textContent = title
  const img = new Image()
  img.onload = () => {
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = w * scale; canvas.height = (h + top) * scale
    const ctx = canvas.getContext('2d')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0, w, h + top)
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = filename
    link.click()
  }
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
}

