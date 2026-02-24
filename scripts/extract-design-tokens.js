/**
 * Design Token Extractor — Adapted from dembrandt (https://github.com/dembrandt/dembrandt)
 *
 * Usage with Playwright MCP:
 * 1. Navigate to the target page (handle login manually via browser_navigate + browser_click/type)
 * 2. Once on the authenticated page, run this script via browser_run_code or browser_evaluate
 * 3. Results are saved to scripts/output/<domain>/<timestamp>.json
 *
 * Can also be run standalone:
 *   node scripts/extract-design-tokens.js <url> [--storage-state auth.json]
 */

// ============================================================================
// COLOR CONVERSION UTILITIES (from dembrandt/lib/colors.js)
// ============================================================================

function srgbToLinear(c) {
  c = c / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function linearRgbToXyz(r, g, b) {
  return {
    x: 0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
    y: 0.2126729 * r + 0.7151522 * g + 0.0721750 * b,
    z: 0.0193339 * r + 0.1191920 * g + 0.9503041 * b,
  }
}

function xyzToLab(x, y, z) {
  const xn = 0.95047, yn = 1.0, zn = 1.08883
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : (903.3 * t + 16) / 116)
  const fx = f(x / xn), fy = f(y / yn), fz = f(z / zn)
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}

function labToLch(l, a, b) {
  const c = Math.sqrt(a * a + b * b)
  let h = Math.atan2(b, a) * (180 / Math.PI)
  if (h < 0) h += 360
  return { l, c, h }
}

function rgbToLch(r, g, b) {
  const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b)
  const xyz = linearRgbToXyz(lr, lg, lb)
  const lab = xyzToLab(xyz.x, xyz.y, xyz.z)
  return labToLch(lab.l, lab.a, lab.b)
}

function linearRgbToOklab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  }
}

function oklabToOklch(L, a, b) {
  const c = Math.sqrt(a * a + b * b)
  let h = Math.atan2(b, a) * (180 / Math.PI)
  if (h < 0) h += 360
  return { l: L, c, h }
}

function rgbToOklch(r, g, b) {
  const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b)
  const oklab = linearRgbToOklab(lr, lg, lb)
  return oklabToOklch(oklab.L, oklab.a, oklab.b)
}

function formatLch(lch, alpha) {
  const l = Math.round(lch.l * 100) / 100
  const c = Math.round(lch.c * 100) / 100
  const h = Math.round(lch.h * 100) / 100
  if (alpha !== undefined && alpha < 1) return `lch(${l}% ${c} ${h} / ${alpha})`
  return `lch(${l}% ${c} ${h})`
}

function formatOklch(oklch, alpha) {
  const l = Math.round(oklch.l * 10000) / 100
  const c = Math.round(oklch.c * 1000) / 1000
  const h = Math.round(oklch.h * 100) / 100
  if (alpha !== undefined && alpha < 1) return `oklch(${l}% ${c} ${h} / ${alpha})`
  return `oklch(${l}% ${c} ${h})`
}

function hexToRgb(hex) {
  if (!hex || !hex.startsWith('#')) return null
  hex = hex.slice(1)
  if (hex.length === 3)
    return { r: parseInt(hex[0] + hex[0], 16), g: parseInt(hex[1] + hex[1], 16), b: parseInt(hex[2] + hex[2], 16) }
  if (hex.length === 6)
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) }
  if (hex.length === 8)
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: parseInt(hex.slice(6, 8), 16) / 255 }
  return null
}

function convertColor(colorString) {
  let r, g, b, a
  const rgbaMatch = colorString.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
  if (rgbaMatch) {
    r = parseInt(rgbaMatch[1]); g = parseInt(rgbaMatch[2]); b = parseInt(rgbaMatch[3])
    a = rgbaMatch[4] ? parseFloat(rgbaMatch[4]) : undefined
  } else {
    const rgb = hexToRgb(colorString)
    if (!rgb) return null
    r = rgb.r; g = rgb.g; b = rgb.b; a = rgb.a
  }
  const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  const rgbStr = a !== undefined ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`
  const lchValues = rgbToLch(r, g, b)
  const oklchValues = rgbToOklch(r, g, b)
  return { hex: hex.toLowerCase(), rgb: rgbStr, lch: formatLch(lchValues, a), oklch: formatOklch(oklchValues, a), hasAlpha: a !== undefined && a < 1 }
}

// ============================================================================
// IN-BROWSER EXTRACTION FUNCTIONS (from dembrandt/lib/extractors.js)
// These run inside page.evaluate() — no Node.js APIs available
// ============================================================================

/** Extract logo + favicons */
const EXTRACT_LOGO = (baseUrl) => {
  const candidates = Array.from(document.querySelectorAll('img, svg')).filter((el) => {
    const className = typeof el.className === 'string' ? el.className : el.className.baseVal || ''
    const attrs = (className + ' ' + (el.id || '') + ' ' + (el.getAttribute('alt') || '')).toLowerCase()
    if (attrs.includes('logo') || attrs.includes('brand')) return true
    if (el.tagName === 'svg' || el.tagName === 'SVG') {
      const useElements = el.querySelectorAll('use')
      for (const use of useElements) {
        const href = use.getAttribute('href') || use.getAttribute('xlink:href') || ''
        if (href.toLowerCase().includes('logo') || href.toLowerCase().includes('brand')) return true
      }
    }
    const inHeader = el.closest('header, nav, [role="banner"], [class*="header"], [class*="Header"], [id*="header"]')
    if (inHeader) {
      const parentLink = el.closest('a')
      if (parentLink) {
        const href = parentLink.getAttribute('href') || ''
        const ariaLabel = (parentLink.getAttribute('aria-label') || '').toLowerCase()
        if (href === '/' || href === baseUrl || href === baseUrl + '/' || href.match(/^https?:\/\/[^/]+\/?$/) || href.match(/^https?:\/\/[^/]+\/[a-z]{2}(-[a-z]{2})?\/?$/) || ariaLabel.includes('homepage') || ariaLabel.includes('home page')) return true
      }
    }
    return false
  })

  let logoData = null
  if (candidates.length > 0) {
    const siteDomain = new URL(baseUrl).hostname.replace('www.', '').split('.')[0].toLowerCase()
    const scored = candidates.map((el) => {
      let score = 0
      const rect = el.getBoundingClientRect()
      const parentLink = el.closest('a')
      const imgSrc = el.tagName === 'IMG' ? (el.src || '') : ''
      const altText = (el.getAttribute('alt') || '').toLowerCase()
      const className = (typeof el.className === 'string' ? el.className : el.className.baseVal || '').toLowerCase()
      if (el.closest('header, nav, [role="banner"], [class*="header"], [class*="nav"], [id*="header"], [id*="nav"]')) score += 50
      if (imgSrc.toLowerCase().includes(siteDomain) || altText.includes(siteDomain) || className.includes(siteDomain)) score += 40
      if (parentLink) {
        const href = (parentLink.getAttribute('href') || '').toLowerCase()
        if (href === '/' || href === baseUrl || href === baseUrl + '/') score += 30
      }
      if (rect.top < 200) score += 10
      if (rect.left < 400) score += 10
      if (rect.top > 600) score -= 20
      const width = el.naturalWidth || el.width?.baseVal?.value || rect.width
      const height = el.naturalHeight || el.height?.baseVal?.value || rect.height
      if (width < 20 || height < 20) score -= 30
      if (width > 500 || height > 300) score -= 40
      if (altText.length > 50) score -= 30
      if (width > height && width < 300 && width > 40 && height > 15 && height < 100) score += 15
      return { el, score }
    })
    scored.sort((a, b) => b.score - a.score)
    const logo = scored[0].el
    const computed = window.getComputedStyle(logo)
    const parent = logo.parentElement
    const parentComputed = parent ? window.getComputedStyle(parent) : null
    const safeZone = {
      top: parseFloat(computed.marginTop) + (parentComputed ? parseFloat(parentComputed.paddingTop) : 0),
      right: parseFloat(computed.marginRight) + (parentComputed ? parseFloat(parentComputed.paddingRight) : 0),
      bottom: parseFloat(computed.marginBottom) + (parentComputed ? parseFloat(parentComputed.paddingBottom) : 0),
      left: parseFloat(computed.marginLeft) + (parentComputed ? parseFloat(parentComputed.paddingLeft) : 0),
    }
    if (logo.tagName === 'IMG') {
      logoData = { source: 'img', url: new URL(logo.src, baseUrl).href, width: logo.naturalWidth || logo.width, height: logo.naturalHeight || logo.height, alt: logo.alt, safeZone }
    } else {
      const pLink = logo.closest('a')
      logoData = { source: 'svg', url: pLink ? pLink.href : window.location.href, width: logo.width?.baseVal?.value, height: logo.height?.baseVal?.value, safeZone }
    }
  }

  const favicons = []
  document.querySelectorAll('link[rel*="icon"]').forEach((link) => {
    const href = link.getAttribute('href')
    if (href) favicons.push({ type: link.getAttribute('rel'), url: new URL(href, baseUrl).href, sizes: link.getAttribute('sizes') || null })
  })
  document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((link) => {
    const href = link.getAttribute('href')
    if (href) favicons.push({ type: 'apple-touch-icon', url: new URL(href, baseUrl).href, sizes: link.getAttribute('sizes') || null })
  })
  const ogImage = document.querySelector('meta[property="og:image"]')
  if (ogImage) { const c = ogImage.getAttribute('content'); if (c) favicons.push({ type: 'og:image', url: new URL(c, baseUrl).href, sizes: null }) }
  const twitterImage = document.querySelector('meta[name="twitter:image"]')
  if (twitterImage) { const c = twitterImage.getAttribute('content'); if (c) favicons.push({ type: 'twitter:image', url: new URL(c, baseUrl).href, sizes: null }) }
  if (!favicons.some((f) => f.url.endsWith('/favicon.ico'))) favicons.push({ type: 'favicon.ico', url: new URL('/favicon.ico', baseUrl).href, sizes: null })

  return { logo: logoData, favicons }
}

/** Extract color palette, semantic colors, CSS variables */
const EXTRACT_COLORS = () => {
  function normalizeColor(color) {
    const rgbaMatch = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
    if (rgbaMatch) {
      const r = parseInt(rgbaMatch[1]).toString(16).padStart(2, '0')
      const g = parseInt(rgbaMatch[2]).toString(16).padStart(2, '0')
      const b = parseInt(rgbaMatch[3]).toString(16).padStart(2, '0')
      return `#${r}${g}${b}`
    }
    return color.toLowerCase()
  }

  function isValidColorValue(value) {
    if (!value) return false
    if (value.includes('calc(') || value.includes('clamp(') || value.includes('var(')) return /#[0-9a-f]{3,6}|rgba?\(|hsla?\(/i.test(value)
    return /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|[a-z]+)/i.test(value)
  }

  const colorMap = new Map()
  const semanticColors = {}
  const cssVariables = {}
  const styles = getComputedStyle(document.documentElement)
  const domain = window.location.hostname

  for (let i = 0; i < styles.length; i++) {
    const prop = styles[i]
    if (prop.startsWith('--')) {
      if (prop.startsWith('--wp--preset')) continue
      if (prop.includes('--system-') || prop.includes('--default-')) continue
      if (prop.includes('--cc-') && !domain.includes('cookie') && !domain.includes('consent')) continue
      const nonColorUtilities = ['--tw-ring-offset-width', '--tw-ring-offset', '--tw-shadow', '--tw-blur', '--tw-brightness', '--tw-contrast', '--tw-grayscale', '--tw-hue-rotate', '--tw-invert', '--tw-saturate', '--tw-sepia', '--tw-drop-shadow', '--tw-translate-x', '--tw-translate-y', '--tw-translate-z', '--tw-rotate', '--tw-skew-x', '--tw-skew-y', '--tw-scale-x', '--tw-scale-y', '--tw-scale-z', '--tw-gradient-from-position', '--tw-gradient-via-position', '--tw-gradient-to-position', '--tw-divide-', '--tw-space-', '--bs-gutter', '--bs-border-spacing']
      if (nonColorUtilities.some((p) => prop.includes(p))) continue
      const value = styles.getPropertyValue(prop).trim()
      if (!value.match(/^(#|rgb|hsl|var\(--.*color|color\()/i)) continue
      if (value.includes('color.adjust(') || value.includes('rgba(0, 0, 0, 0)') || value.includes('rgba(0,0,0,0)') || value.includes('lighten(') || value.includes('darken(') || value.includes('saturate(')) continue
      if (isValidColorValue(value) && (prop.includes('color') || prop.includes('bg') || prop.includes('text') || prop.includes('brand'))) cssVariables[prop] = value
    }
  }

  const elements = document.querySelectorAll('*')
  const totalElements = elements.length
  const contextScores = { logo: 5, brand: 5, primary: 4, cta: 4, hero: 3, button: 3, link: 2, header: 2, nav: 1 }

  elements.forEach((el) => {
    const computed = getComputedStyle(el)
    if (computed.display === 'none' || computed.visibility === 'hidden' || computed.opacity === '0') return
    const bgColor = computed.backgroundColor
    const textColor = computed.color
    const borderColor = computed.borderColor
    const context = (el.className + ' ' + el.id + ' ' + (el.getAttribute('data-tracking-linkid') || '') + ' ' + (el.getAttribute('data-cta') || '') + ' ' + (el.getAttribute('data-component') || '') + ' ' + el.tagName).toLowerCase()
    let score = 1
    for (const [keyword, weight] of Object.entries(contextScores)) { if (context.includes(keyword)) score = Math.max(score, weight) }
    if ((context.includes('button') || context.includes('btn') || context.includes('cta')) && bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent' && bgColor !== 'rgb(255, 255, 255)' && bgColor !== 'rgb(0, 0, 0)' && bgColor !== 'rgb(239, 239, 239)') score = Math.max(score, 25)

    function extractColorsFromValue(colorValue) {
      if (!colorValue) return []
      const colorRegex = /(#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|[a-z]+)/gi
      return (colorValue.match(colorRegex) || []).filter((c) => c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)' && c !== 'rgba(0,0,0,0)' && c.length > 2)
    }

    const allColors = [...extractColorsFromValue(bgColor), ...extractColorsFromValue(textColor), ...extractColorsFromValue(borderColor)]
    allColors.forEach((color) => {
      if (color && color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {
        const normalized = normalizeColor(color)
        const existing = colorMap.get(normalized) || { original: color, count: 0, score: 0, sources: new Set() }
        existing.count++
        existing.score += score
        if (score > 1) { const source = context.split(' ')[0].substring(0, 30); if (source && !source.includes('__')) existing.sources.add(source) }
        colorMap.set(normalized, existing)
      }
    })

    if (context.includes('primary') || el.matches('[class*="primary"]')) semanticColors.primary = bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent' ? bgColor : textColor
    if (context.includes('secondary')) semanticColors.secondary = bgColor
  })

  const threshold = Math.max(3, Math.floor(totalElements * 0.01))

  function isStructuralColor(data, totalElements) {
    const usagePercent = (data.count / totalElements) * 100
    if (data.original === 'rgba(0, 0, 0, 0)' || data.original === 'transparent') return true
    if (usagePercent > 40 && data.score < data.count * 1.2) return true
    return false
  }

  function deltaE(rgb1, rgb2) {
    function hexToRgb(hex) { if (!hex.startsWith('#')) return null; const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex); return r ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) } : null }
    function rgbToXyz(r, g, b) { r /= 255; g /= 255; b /= 255; r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92; g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92; b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92; return { x: (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) * 100, y: (r * 0.2126729 + g * 0.7151522 + b * 0.0721750) * 100, z: (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) * 100 } }
    function xyzToLab(x, y, z) { x /= 95.047; y /= 100; z /= 108.883; const f = (t) => t > 0.008856 ? Math.pow(t, 1 / 3) : 7.787 * t + 16 / 116; return { L: 116 * f(y) - 16, a: 500 * (f(x) - f(y)), b: 200 * (f(y) - f(z)) } }
    const rgb1Obj = hexToRgb(rgb1), rgb2Obj = hexToRgb(rgb2)
    if (!rgb1Obj || !rgb2Obj) return 999
    const xyz1 = rgbToXyz(rgb1Obj.r, rgb1Obj.g, rgb1Obj.b), lab1 = xyzToLab(xyz1.x, xyz1.y, xyz1.z)
    const xyz2 = rgbToXyz(rgb2Obj.r, rgb2Obj.g, rgb2Obj.b), lab2 = xyzToLab(xyz2.x, xyz2.y, xyz2.z)
    return Math.sqrt((lab1.L - lab2.L) ** 2 + (lab1.a - lab2.a) ** 2 + (lab1.b - lab2.b) ** 2)
  }

  const palette = Array.from(colorMap.entries())
    .filter(([, data]) => data.count >= threshold && !isStructuralColor(data, totalElements))
    .map(([normalizedColor, data]) => ({ color: data.original, normalized: normalizedColor, count: data.count, confidence: data.score > 20 ? 'high' : data.score > 5 ? 'medium' : 'low', sources: Array.from(data.sources).slice(0, 3) }))
    .sort((a, b) => b.count - a.count)

  const perceptuallyDeduped = []
  const merged = new Set()
  palette.forEach((color, index) => {
    if (merged.has(index)) return
    const similar = [color]
    for (let i = index + 1; i < palette.length; i++) { if (merged.has(i)) continue; if (deltaE(color.normalized, palette[i].normalized) < 15) { similar.push(palette[i]); merged.add(i) } }
    perceptuallyDeduped.push(similar.sort((a, b) => b.count - a.count)[0])
  })

  const paletteNormalizedColors = new Set(perceptuallyDeduped.map((c) => c.normalized))
  const cssVarsByColor = new Map()
  Object.entries(cssVariables).forEach(([prop, value]) => {
    const normalized = normalizeColor(value)
    if (paletteNormalizedColors.has(normalized)) return
    let isDuplicate = false
    for (const pc of perceptuallyDeduped) { if (deltaE(normalized, pc.normalized) < 15) { isDuplicate = true; break } }
    if (isDuplicate) return
    if (!cssVarsByColor.has(normalized)) cssVarsByColor.set(normalized, { value, vars: [] })
    cssVarsByColor.get(normalized).vars.push(prop)
  })
  const filteredCssVariables = {}
  cssVarsByColor.forEach(({ value, vars }) => { filteredCssVariables[vars[0]] = value })

  return { semantic: semanticColors, palette: perceptuallyDeduped, cssVariables: filteredCssVariables }
}

/** Extract typography styles and font sources */
const EXTRACT_TYPOGRAPHY = () => {
  const seen = new Map()
  const sources = { googleFonts: [], adobeFonts: false, customFonts: [], variableFonts: new Set() }

  document.querySelectorAll('link[href*="fonts.googleapis.com"], link[href*="fonts.gstatic.com"]').forEach((l) => {
    const matches = l.href.match(/family=([^&:%]+)/g) || []
    matches.forEach((m) => { const name = decodeURIComponent(m.replace('family=', '').split(':')[0]).replace(/\+/g, ' '); if (!sources.googleFonts.includes(name)) sources.googleFonts.push(name); if (l.href.includes('wght') || l.href.includes('ital')) sources.variableFonts.add(name) })
  })
  if (document.querySelector('link[href*="typekit.net"], script[src*="use.typekit.net"]')) sources.adobeFonts = true

  let fontDisplay = null
  try { for (const sheet of document.styleSheets) { try { for (const rule of sheet.cssRules || []) { if (rule instanceof CSSFontFaceRule) { const display = rule.style.fontDisplay; if (display && display !== 'auto') { fontDisplay = display; break } } } } catch (e) {} if (fontDisplay) break } } catch (e) {}
  sources.fontDisplay = fontDisplay

  const els = document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,span,a,button,[role="button"],.btn,.button,.hero,[class*="title"],[class*="heading"],[class*="text"],nav a')
  els.forEach((el) => {
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden') return
    const size = parseFloat(s.fontSize), weight = parseInt(s.fontWeight) || 400
    const fontFamilies = s.fontFamily.split(',').map((f) => f.replace(/['"]/g, '').trim())
    const family = fontFamilies[0], fallbacks = fontFamilies.slice(1).filter((f) => f && f !== 'sans-serif' && f !== 'serif' && f !== 'monospace')
    const letterSpacing = s.letterSpacing, textTransform = s.textTransform, lineHeight = s.lineHeight
    const className = typeof el.className === 'string' ? el.className : el.className.baseVal || ''
    let context = 'heading-1'
    if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || className.includes('btn')) context = 'button'
    else if (el.tagName === 'A' && el.href) context = 'link'
    else if (size <= 14) context = 'caption'
    else if (el.tagName.match(/^H[1-6]$/)) context = 'heading-1'

    const key = `${family}|${size}|${weight}|${context}|${letterSpacing}|${textTransform}`
    if (seen.has(key)) return

    let lineHeightValue = null
    if (lineHeight !== 'normal') { const lhNum = parseFloat(lineHeight); lineHeightValue = lineHeight.includes('px') ? (lhNum / size).toFixed(2) : lhNum.toFixed(2) }

    seen.set(key, { context, family, fallbacks: fallbacks.length > 0 ? fallbacks.join(', ') : null, size: `${size}px (${(size / 16).toFixed(2)}rem)`, weight, lineHeight: lineHeightValue, spacing: letterSpacing !== 'normal' ? letterSpacing : null, transform: textTransform !== 'none' ? textTransform : null })
  })

  return { styles: Array.from(seen.values()).sort((a, b) => parseFloat(b.size) - parseFloat(a.size)), sources: { googleFonts: sources.googleFonts, adobeFonts: sources.adobeFonts, variableFonts: [...sources.variableFonts].length > 0 } }
}

/** Extract spacing scale */
const EXTRACT_SPACING = () => {
  const spacings = new Map()
  document.querySelectorAll('*').forEach((el) => {
    const computed = getComputedStyle(el)
    ;['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom'].forEach((prop) => { const value = parseFloat(computed[prop]); if (value > 0) spacings.set(value, (spacings.get(value) || 0) + 1) })
  })
  const values = Array.from(spacings.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([px, count]) => ({ px: px + 'px', rem: (px / 16).toFixed(2) + 'rem', count, numericValue: px })).sort((a, b) => a.numericValue - b.numericValue)
  const is4px = values.some((v) => parseFloat(v.px) % 4 === 0)
  const is8px = values.some((v) => parseFloat(v.px) % 8 === 0)
  return { scaleType: is8px ? '8px' : is4px ? '4px' : 'custom', commonValues: values }
}

/** Extract border radius patterns */
const EXTRACT_BORDER_RADIUS = () => {
  const radii = new Map()
  document.querySelectorAll('*').forEach((el) => {
    const radius = getComputedStyle(el).borderRadius
    if (radius && radius !== '0px') {
      if (!radii.has(radius)) radii.set(radius, { count: 0, elements: new Set() })
      const data = radii.get(radius)
      data.count++
      const tag = el.tagName.toLowerCase(), role = el.getAttribute('role'), classes = Array.from(el.classList)
      let context = tag
      if (role) context = role
      else if (classes.some((c) => c.includes('button') || c.includes('btn'))) context = 'button'
      else if (classes.some((c) => c.includes('card'))) context = 'card'
      else if (classes.some((c) => c.includes('input') || c.includes('field'))) context = 'input'
      else if (classes.some((c) => c.includes('badge') || c.includes('tag') || c.includes('chip'))) context = 'badge'
      data.elements.add(context)
    }
  })
  return { values: Array.from(radii.entries()).map(([value, data]) => ({ value, count: data.count, elements: Array.from(data.elements).slice(0, 5), confidence: data.count > 10 ? 'high' : data.count > 3 ? 'medium' : 'low', numericValue: parseFloat(value) || 0 })).sort((a, b) => a.numericValue - b.numericValue) }
}

/** Extract border patterns */
const EXTRACT_BORDERS = () => {
  const combinations = new Map()
  document.querySelectorAll('*').forEach((el) => {
    const computed = getComputedStyle(el)
    const borderWidth = computed.borderWidth, borderStyle = computed.borderStyle, borderColor = computed.borderColor
    if (borderWidth && borderWidth !== '0px' && borderStyle && borderStyle !== 'none' && borderColor && borderColor !== 'rgba(0, 0, 0, 0)' && borderColor !== 'transparent') {
      const colorRegex = /(#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/gi
      const normalizedColor = (borderColor.match(colorRegex) || [borderColor])[0]
      if (normalizedColor && normalizedColor !== 'rgba(0, 0, 0, 0)' && normalizedColor !== 'transparent') {
        const key = `${borderWidth}|${borderStyle}|${normalizedColor}`
        if (!combinations.has(key)) combinations.set(key, { width: borderWidth, style: borderStyle, color: normalizedColor, count: 0, elements: new Set() })
        const combo = combinations.get(key)
        combo.count++
        combo.elements.add(el.tagName.toLowerCase())
      }
    }
  })
  return { combinations: Array.from(combinations.values()).map((c) => ({ ...c, elements: Array.from(c.elements).slice(0, 5), confidence: c.count > 10 ? 'high' : c.count > 3 ? 'medium' : 'low' })).sort((a, b) => b.count - a.count) }
}

/** Extract box shadows */
const EXTRACT_SHADOWS = () => {
  const shadows = new Map()
  document.querySelectorAll('*').forEach((el) => { const shadow = getComputedStyle(el).boxShadow; if (shadow && shadow !== 'none') shadows.set(shadow, (shadows.get(shadow) || 0) + 1) })
  return Array.from(shadows.entries()).map(([shadow, count]) => ({ shadow, count, confidence: count > 5 ? 'high' : count > 2 ? 'medium' : 'low' })).sort((a, b) => b.count - a.count)
}

/** Extract button styles */
const EXTRACT_BUTTONS = () => {
  const buttons = Array.from(document.querySelectorAll('button, a[type="button"], [role="button"], [role="tab"], .btn, [class*="btn"], [class*="button"], [class*="cta"], [data-cta]'))
  const buttonStyles = []
  buttons.forEach((btn) => {
    const computed = getComputedStyle(btn)
    const rect = btn.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || computed.display === 'none' || computed.visibility === 'hidden') return
    const bg = computed.backgroundColor, borderWidth = computed.borderWidth, borderColor = computed.borderColor
    const hasBorder = borderWidth && parseFloat(borderWidth) > 0 && borderColor !== 'rgba(0, 0, 0, 0)' && borderColor !== 'transparent'
    const hasBackground = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'
    if (!hasBackground && !hasBorder) return

    const key = `${bg}|${computed.color}|${computed.borderRadius}|${computed.padding}|${hasBorder ? borderColor : 'none'}`
    if (buttonStyles.some((s) => s._key === key)) return

    const text = btn.textContent?.trim()?.substring(0, 30) || ''
    let variant = 'primary'
    const className = (typeof btn.className === 'string' ? btn.className : '').toLowerCase()
    if (className.includes('secondary') || className.includes('outline') || className.includes('ghost')) variant = 'secondary'
    else if (className.includes('tertiary') || className.includes('text') || className.includes('link')) variant = 'tertiary'
    else if (className.includes('danger') || className.includes('destructive') || className.includes('delete')) variant = 'danger'

    buttonStyles.push({ _key: key, variant, text, backgroundColor: bg, color: computed.color, padding: computed.padding, borderRadius: computed.borderRadius, border: hasBorder ? `${borderWidth} ${computed.borderStyle} ${borderColor}` : 'none', boxShadow: computed.boxShadow !== 'none' ? computed.boxShadow : null, fontSize: computed.fontSize, fontWeight: computed.fontWeight, letterSpacing: computed.letterSpacing !== 'normal' ? computed.letterSpacing : null, textTransform: computed.textTransform !== 'none' ? computed.textTransform : null, transition: computed.transition !== 'all 0s ease 0s' ? computed.transition : null, cursor: computed.cursor, dimensions: { width: Math.round(rect.width), height: Math.round(rect.height) } })
  })
  return buttonStyles.map(({ _key, ...rest }) => rest)
}

/** Extract input/form styles */
const EXTRACT_INPUTS = () => {
  const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"], input[type="number"], input:not([type]), textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]'))
  const inputStyles = []
  inputs.forEach((input) => {
    const computed = getComputedStyle(input)
    const rect = input.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || computed.display === 'none') return
    const key = `${computed.backgroundColor}|${computed.borderColor}|${computed.borderRadius}|${computed.padding}|${computed.fontSize}`
    if (inputStyles.some((s) => s._key === key)) return
    inputStyles.push({ _key: key, type: input.type || input.tagName.toLowerCase(), backgroundColor: computed.backgroundColor, color: computed.color, borderColor: computed.borderColor, borderWidth: computed.borderWidth, borderStyle: computed.borderStyle, borderRadius: computed.borderRadius, padding: computed.padding, fontSize: computed.fontSize, fontFamily: computed.fontFamily.split(',')[0].replace(/['"]/g, '').trim(), lineHeight: computed.lineHeight, placeholder: input.placeholder || null, dimensions: { width: Math.round(rect.width), height: Math.round(rect.height) } })
  })
  return inputStyles.map(({ _key, ...rest }) => rest)
}

/** Extract link styles */
const EXTRACT_LINKS = () => {
  const links = Array.from(document.querySelectorAll('a[href], [role="link"]'))
  const linkStyles = []
  links.forEach((link) => {
    const computed = getComputedStyle(link)
    if (computed.display === 'none' || computed.visibility === 'hidden') return
    const key = `${computed.color}|${computed.textDecoration}|${computed.fontWeight}`
    if (linkStyles.some((s) => s._key === key)) return
    linkStyles.push({ _key: key, color: computed.color, textDecoration: computed.textDecoration, fontWeight: computed.fontWeight, fontSize: computed.fontSize })
  })
  return linkStyles.map(({ _key, ...rest }) => rest).slice(0, 10)
}

/** Extract badge/tag/chip styles */
const EXTRACT_BADGES = () => {
  const badges = Array.from(document.querySelectorAll('[class*="badge"], [class*="tag"], [class*="chip"], [class*="label"], [class*="pill"], [class*="status"]'))
  const badgeStyles = []
  badges.forEach((badge) => {
    const computed = getComputedStyle(badge)
    const rect = badge.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || computed.display === 'none') return
    const bg = computed.backgroundColor
    if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') return
    const key = `${bg}|${computed.color}|${computed.borderRadius}|${computed.padding}`
    if (badgeStyles.some((s) => s._key === key)) return
    badgeStyles.push({ _key: key, text: badge.textContent?.trim()?.substring(0, 20) || '', backgroundColor: bg, color: computed.color, borderRadius: computed.borderRadius, padding: computed.padding, fontSize: computed.fontSize, fontWeight: computed.fontWeight, border: computed.border })
  })
  return badgeStyles.map(({ _key, ...rest }) => rest)
}

/** Detect breakpoints from CSS media queries */
const EXTRACT_BREAKPOINTS = () => {
  const breakpoints = new Set()
  try { for (const sheet of document.styleSheets) { try { for (const rule of sheet.cssRules || []) { if (rule instanceof CSSMediaRule) { const match = rule.conditionText?.match(/(\d+)px/); if (match) breakpoints.add(parseInt(match[1])) } } } catch (e) {} } } catch (e) {}
  return Array.from(breakpoints).sort((a, b) => a - b).map((bp) => ({ px: bp + 'px', em: (bp / 16).toFixed(2) + 'em' }))
}

/** Detect icon system */
const EXTRACT_ICONS = () => {
  const systems = []
  if (document.querySelector('[class*="fa-"], .fas, .far, .fab, .fal, .fad')) systems.push({ name: 'Font Awesome', version: null })
  if (document.querySelector('[class*="material-icons"], [class*="material-symbols"]')) systems.push({ name: 'Material Icons', version: null })
  if (document.querySelector('[data-lucide], .lucide')) systems.push({ name: 'Lucide', version: null })
  if (document.querySelector('[class*="heroicon"], [data-slot]')) systems.push({ name: 'Heroicons', version: null })
  if (document.querySelector('[class*="ph-"], [class*="phosphor"]')) systems.push({ name: 'Phosphor Icons', version: null })
  if (document.querySelector('[class*="tabler-icon"], .tabler-icon')) systems.push({ name: 'Tabler Icons', version: null })
  if (document.querySelector('[class*="bi-"]')) systems.push({ name: 'Bootstrap Icons', version: null })
  if (document.querySelector('[class*="icon-"], .iconfont')) systems.push({ name: 'Custom Icon Font', version: null })
  const svgIcons = document.querySelectorAll('svg[class], svg[data-icon]')
  if (svgIcons.length > 5 && systems.length === 0) systems.push({ name: 'Inline SVG Icons', count: svgIcons.length })
  return systems
}

/** Detect CSS frameworks */
const EXTRACT_FRAMEWORKS = () => {
  const frameworks = []
  const html = document.documentElement.outerHTML
  if (document.querySelector('[class*="tw-"], [class*="text-"], [class*="bg-"], [class*="flex"], [class*="grid"]') && (html.includes('tailwind') || document.querySelector('[class*="space-x-"], [class*="space-y-"]'))) frameworks.push({ name: 'Tailwind CSS', confidence: 'high' })
  if (document.querySelector('.container-fluid, .row, .col-')) frameworks.push({ name: 'Bootstrap', confidence: 'high' })
  if (document.querySelector('[class*="MuiBox"], [class*="css-"], [class*="MuiButton"]')) frameworks.push({ name: 'Material UI', confidence: 'high' })
  if (document.querySelector('[class*="chakra-"]')) frameworks.push({ name: 'Chakra UI', confidence: 'high' })
  if (document.querySelector('[class*="ant-"]')) frameworks.push({ name: 'Ant Design', confidence: 'high' })
  if (document.querySelector('[class*="next-"], #__next, #__next-build-watcher')) frameworks.push({ name: 'Next.js', confidence: 'medium' })
  if (document.querySelector('[data-reactroot], [data-reactid]') || html.includes('__NEXT_DATA__') || html.includes('_reactRootContainer')) frameworks.push({ name: 'React', confidence: 'medium' })
  if (document.querySelector('[data-v-], [data-vue]')) frameworks.push({ name: 'Vue.js', confidence: 'medium' })
  if (document.querySelector('[_nghost], [_ngcontent], [ng-version]')) frameworks.push({ name: 'Angular', confidence: 'medium' })
  return frameworks
}

// ============================================================================
// NEW EXTRACTOR 1: PAGE STRUCTURE — Layout architecture
// ============================================================================

/** Identify layout type, page regions, and structural hierarchy */
const EXTRACT_PAGE_STRUCTURE = () => {
  function getLayoutInfo(el) {
    const c = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    return {
      display: c.display,
      position: c.position,
      flexDirection: c.display.includes('flex') ? c.flexDirection : null,
      gridTemplateColumns: c.display.includes('grid') ? c.gridTemplateColumns : null,
      gridTemplateRows: c.display.includes('grid') ? c.gridTemplateRows : null,
      gap: c.gap !== 'normal' && c.gap !== '0px' ? c.gap : null,
      alignItems: c.display.includes('flex') || c.display.includes('grid') ? c.alignItems : null,
      justifyContent: c.display.includes('flex') || c.display.includes('grid') ? c.justifyContent : null,
      width: rect.width > 0 ? Math.round(rect.width) + 'px' : null,
      height: rect.height > 0 ? Math.round(rect.height) + 'px' : null,
      maxWidth: c.maxWidth !== 'none' ? c.maxWidth : null,
      padding: c.padding !== '0px' ? c.padding : null,
      overflow: c.overflow !== 'visible' ? c.overflow : null,
      zIndex: c.zIndex !== 'auto' ? c.zIndex : null,
    }
  }

  function classifyRegion(el) {
    const tag = el.tagName.toLowerCase()
    const role = el.getAttribute('role') || ''
    const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase()
    const id = (el.id || '').toLowerCase()
    const ctx = cls + ' ' + id + ' ' + role

    if (tag === 'header' || role === 'banner' || ctx.includes('header') || ctx.includes('topbar') || ctx.includes('top-bar') || ctx.includes('navbar')) return 'header'
    if (tag === 'nav' || role === 'navigation' || ctx.includes('sidebar') || ctx.includes('side-bar') || ctx.includes('sidenav') || ctx.includes('side-nav')) {
      const rect = el.getBoundingClientRect()
      if (rect.height > rect.width * 2) return 'sidebar'
      return 'nav'
    }
    if (tag === 'aside' || ctx.includes('aside') || ctx.includes('panel')) return 'aside'
    if (tag === 'main' || role === 'main' || ctx.includes('main-content') || ctx.includes('maincontent') || ctx.includes('page-content')) return 'main'
    if (tag === 'footer' || role === 'contentinfo' || ctx.includes('footer')) return 'footer'
    return null
  }

  // Find top-level layout regions
  const regions = []
  const body = document.body
  const bodyLayout = getLayoutInfo(body)

  // Walk direct children and one level deep to find layout regions
  const candidates = [...body.children]
  const checked = new Set()

  function scanForRegions(parent, depth) {
    if (depth > 3) return
    for (const el of parent.children) {
      if (checked.has(el)) continue
      checked.add(el)
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      const c = getComputedStyle(el)
      if (c.display === 'none' || c.visibility === 'hidden') continue

      const region = classifyRegion(el)
      if (region) {
        const layout = getLayoutInfo(el)
        const info = {
          region,
          tag: el.tagName.toLowerCase(),
          className: (typeof el.className === 'string' ? el.className : '').substring(0, 100),
          layout,
          bounds: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
        }

        // For sidebar/header, capture children summary
        if (region === 'sidebar' || region === 'header') {
          info.childCount = el.children.length
          info.hasSearch = !!el.querySelector('input[type="search"], input[placeholder*="search" i], [role="search"]')
          info.hasAvatar = !!el.querySelector('img[class*="avatar" i], [class*="avatar" i], img[alt*="profile" i]')
          info.hasNotifications = !!el.querySelector('[class*="notification" i], [class*="bell" i], [aria-label*="notification" i]')
          info.hasLogo = !!el.querySelector('img[class*="logo" i], svg[class*="logo" i], [class*="logo" i], [class*="brand" i]')
        }

        // For main content, identify content type
        if (region === 'main') {
          info.hasTable = !!el.querySelector('table, [role="grid"], [role="table"], [class*="table" i], [class*="datagrid" i]')
          info.hasCards = !!el.querySelector('[class*="card" i]')
          info.hasTabs = !!el.querySelector('[role="tablist"], [class*="tabs" i], [class*="tab-" i]')
          info.hasForm = !!el.querySelector('form, [role="form"]')
          info.hasFilters = !!el.querySelector('[class*="filter" i], [class*="toolbar" i]')
          info.hasPagination = !!el.querySelector('[class*="pagination" i], [aria-label*="pagination" i], nav[class*="page" i]')
        }

        regions.push(info)
      } else if (depth < 2) {
        scanForRegions(el, depth + 1)
      }
    }
  }

  scanForRegions(body, 0)

  // Detect layout type
  let layoutType = 'unknown'
  const hasSidebar = regions.some(r => r.region === 'sidebar')
  const hasHeader = regions.some(r => r.region === 'header')
  const hasMain = regions.some(r => r.region === 'main')

  if (hasSidebar && hasHeader) layoutType = 'sidebar-header-main'
  else if (hasSidebar) layoutType = 'sidebar-main'
  else if (hasHeader) layoutType = 'header-main'
  else layoutType = 'single-column'

  // Get viewport info
  const viewport = { width: window.innerWidth, height: window.innerHeight, scrollHeight: document.documentElement.scrollHeight }

  return { layoutType, viewport, bodyLayout, regions }
}

// ============================================================================
// NEW EXTRACTOR 2: COMPONENT TREE — Component catalog
// ============================================================================

/** Identify every unique component type on the page with properties */
const EXTRACT_COMPONENT_TREE = () => {
  const components = []
  const seen = new Set()

  function addComponent(type, el, extra = {}) {
    const rect = el.getBoundingClientRect()
    const c = getComputedStyle(el)
    const key = type + '|' + Math.round(rect.width) + '|' + Math.round(rect.height) + '|' + c.backgroundColor + '|' + (typeof el.className === 'string' ? el.className : '').substring(0, 50)
    if (seen.has(key)) return
    seen.add(key)
    components.push({
      type,
      tag: el.tagName.toLowerCase(),
      className: (typeof el.className === 'string' ? el.className : '').substring(0, 120),
      bounds: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      style: {
        backgroundColor: c.backgroundColor !== 'rgba(0, 0, 0, 0)' ? c.backgroundColor : null,
        borderRadius: c.borderRadius !== '0px' ? c.borderRadius : null,
        border: c.borderWidth !== '0px' ? `${c.borderWidth} ${c.borderStyle} ${c.borderColor}` : null,
        boxShadow: c.boxShadow !== 'none' ? c.boxShadow : null,
        padding: c.padding !== '0px' ? c.padding : null,
      },
      ...extra,
    })
  }

  // Data Tables
  document.querySelectorAll('table, [role="grid"], [role="table"]').forEach(el => {
    const headers = Array.from(el.querySelectorAll('th, [role="columnheader"]')).map(th => th.textContent?.trim()).filter(Boolean)
    const rowCount = el.querySelectorAll('tr, [role="row"]').length
    const hasCheckbox = !!el.querySelector('input[type="checkbox"], [role="checkbox"]')
    const hasActions = !!el.querySelector('[class*="action" i], [class*="menu" i], button:last-child')
    addComponent('data-table', el, { headers, rowCount, hasCheckbox, hasActions })
  })

  // Cards
  document.querySelectorAll('[class*="card" i]:not([class*="cardano"])').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 100 || rect.height < 50) return
    const hasImage = !!el.querySelector('img, [class*="image" i], [class*="thumbnail" i]')
    const hasTitle = !!el.querySelector('h1,h2,h3,h4,h5,h6,[class*="title" i]')
    const hasDescription = !!el.querySelector('p,[class*="description" i],[class*="subtitle" i]')
    const hasActions = !!el.querySelector('button,[role="button"],[class*="action" i]')
    const hasBadge = !!el.querySelector('[class*="badge" i],[class*="tag" i],[class*="chip" i]')
    addComponent('card', el, { hasImage, hasTitle, hasDescription, hasActions, hasBadge })
  })

  // Forms
  document.querySelectorAll('form, [role="form"]').forEach(el => {
    const fields = Array.from(el.querySelectorAll('input, select, textarea')).map(f => ({
      type: f.type || f.tagName.toLowerCase(),
      name: f.name || f.getAttribute('aria-label') || f.placeholder || '',
      required: f.required || f.getAttribute('aria-required') === 'true',
    }))
    const hasSubmit = !!el.querySelector('button[type="submit"], input[type="submit"], button:not([type])')
    addComponent('form', el, { fieldCount: fields.length, fields: fields.slice(0, 10), hasSubmit })
  })

  // Modals/Dialogs
  document.querySelectorAll('[role="dialog"], [class*="modal" i], [class*="dialog" i], dialog').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const hasClose = !!el.querySelector('[class*="close" i], [aria-label*="close" i], button:first-child')
    const hasTitle = !!el.querySelector('h1,h2,h3,h4,[class*="title" i],[class*="header" i]')
    addComponent('modal', el, { hasClose, hasTitle, isVisible: c.display !== 'none' })
  })

  // Tabs
  document.querySelectorAll('[role="tablist"], [class*="tabs" i]:not([class*="table"])').forEach(el => {
    const tabs = Array.from(el.querySelectorAll('[role="tab"], [class*="tab-item" i], [class*="tab " i], a, button')).map(t => {
      const text = t.textContent?.trim() || ''
      const isActive = t.getAttribute('aria-selected') === 'true' || t.classList.contains('active') || (typeof t.className === 'string' && (t.className.includes('active') || t.className.includes('selected')))
      return { label: text.substring(0, 40), isActive }
    }).filter(t => t.label.length > 0 && t.label.length < 50)
    addComponent('tabs', el, { tabs })
  })

  // Dropdowns/Menus
  document.querySelectorAll('[role="menu"], [role="listbox"], [class*="dropdown" i]:not([class*="dropdown-menu" i] *)').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none') return
    const items = Array.from(el.querySelectorAll('[role="menuitem"], [role="option"], li, a')).map(i => i.textContent?.trim()).filter(Boolean).slice(0, 10)
    addComponent('dropdown', el, { itemCount: items.length, items })
  })

  // Search bars
  document.querySelectorAll('[role="search"], [class*="search" i]').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 50) return
    const hasIcon = !!el.querySelector('svg, [class*="icon" i]')
    const placeholder = el.querySelector('input')?.placeholder || ''
    addComponent('search', el, { hasIcon, placeholder })
  })

  // Stat cards / Metric cards / KPI
  document.querySelectorAll('[class*="stat" i], [class*="metric" i], [class*="kpi" i]').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 50 || rect.height < 30) return
    const hasNumber = !!el.querySelector('[class*="value" i], [class*="number" i], [class*="count" i]')
    const hasLabel = !!el.querySelector('[class*="label" i], [class*="title" i], span, p')
    const hasIcon = !!el.querySelector('svg, [class*="icon" i]')
    const hasTrend = !!el.querySelector('[class*="trend" i], [class*="change" i], [class*="arrow" i]')
    addComponent('stat-card', el, { hasNumber, hasLabel, hasIcon, hasTrend })
  })

  // Charts
  document.querySelectorAll('canvas, svg[class*="chart" i], [class*="chart" i], [class*="recharts" i], [class*="highcharts" i]').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 100 || rect.height < 50) return
    const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase()
    let chartType = 'unknown'
    if (cls.includes('bar')) chartType = 'bar'
    else if (cls.includes('line')) chartType = 'line'
    else if (cls.includes('pie') || cls.includes('donut')) chartType = 'pie'
    else if (cls.includes('area')) chartType = 'area'
    else if (el.tagName === 'canvas') chartType = 'canvas-chart'
    addComponent('chart', el, { chartType })
  })

  // Avatars
  document.querySelectorAll('[class*="avatar" i]').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 16) return
    const c = getComputedStyle(el)
    const isCircle = c.borderRadius === '50%' || c.borderRadius === '9999px' || parseFloat(c.borderRadius) >= rect.width / 2
    const hasImage = !!el.querySelector('img') || el.tagName === 'IMG'
    const hasInitials = !hasImage && el.textContent?.trim()?.length <= 3
    addComponent('avatar', el, { size: Math.round(rect.width) + 'px', isCircle, hasImage, hasInitials })
  })

  // Toasts / Notifications
  document.querySelectorAll('[class*="toast" i], [class*="snackbar" i], [role="alert"], [class*="notification" i]:not(nav *)').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    addComponent('toast', el, { text: el.textContent?.trim()?.substring(0, 80) })
  })

  // Breadcrumbs
  document.querySelectorAll('[class*="breadcrumb" i], nav[aria-label*="breadcrumb" i], [aria-label*="breadcrumb" i]').forEach(el => {
    const items = Array.from(el.querySelectorAll('a, span, li')).map(i => i.textContent?.trim()).filter(Boolean)
    addComponent('breadcrumbs', el, { items })
  })

  // Pagination
  document.querySelectorAll('[class*="pagination" i], [aria-label*="pagination" i], nav[class*="page" i]').forEach(el => {
    const hasNext = !!el.querySelector('[class*="next" i], [aria-label*="next" i]')
    const hasPrev = !!el.querySelector('[class*="prev" i], [aria-label*="prev" i]')
    const pageCount = el.querySelectorAll('a, button').length
    addComponent('pagination', el, { hasNext, hasPrev, pageCount })
  })

  // Accordions
  document.querySelectorAll('[class*="accordion" i], details, [role="tree"]').forEach(el => {
    const itemCount = el.querySelectorAll('[class*="accordion-item" i], details, [role="treeitem"]').length || 1
    addComponent('accordion', el, { itemCount })
  })

  return components
}

// ============================================================================
// NEW EXTRACTOR 3: CONTENT MAP — Text, images, icons inventory
// ============================================================================

/** Extract all visible text content and images organized by type */
const EXTRACT_CONTENT_MAP = () => {
  const content = {
    pageTitle: document.title,
    metaDescription: document.querySelector('meta[name="description"]')?.content || null,
    headings: [],
    paragraphs: [],
    buttonLabels: [],
    linkLabels: [],
    inputPlaceholders: [],
    badgeTexts: [],
    statValues: [],
    images: [],
    svgIcons: [],
    emptyStates: [],
    tooltips: [],
  }

  // Headings
  document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const text = el.textContent?.trim()
    if (text && text.length > 0 && text.length < 200) {
      content.headings.push({ level: el.tagName.toLowerCase(), text, fontSize: c.fontSize, fontWeight: c.fontWeight })
    }
  })

  // Paragraphs / body text
  document.querySelectorAll('p, [class*="description" i], [class*="subtitle" i], [class*="caption" i]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const text = el.textContent?.trim()
    if (text && text.length > 10 && text.length < 500) {
      content.paragraphs.push(text)
    }
  })
  content.paragraphs = [...new Set(content.paragraphs)].slice(0, 20)

  // Button labels
  document.querySelectorAll('button, [role="button"], .btn, [class*="btn"], a[class*="button" i]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const text = el.textContent?.trim()
    const ariaLabel = el.getAttribute('aria-label')
    const label = text || ariaLabel || ''
    if (label.length > 0 && label.length < 50) content.buttonLabels.push(label)
  })
  content.buttonLabels = [...new Set(content.buttonLabels)]

  // Link labels
  document.querySelectorAll('a[href]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const text = el.textContent?.trim()
    if (text && text.length > 0 && text.length < 80 && !content.buttonLabels.includes(text)) {
      content.linkLabels.push({ text, href: el.getAttribute('href')?.substring(0, 100) })
    }
  })
  content.linkLabels = content.linkLabels.slice(0, 30)

  // Input placeholders and labels
  document.querySelectorAll('input, textarea, select').forEach(el => {
    const placeholder = el.placeholder || ''
    const label = el.getAttribute('aria-label') || ''
    const id = el.id
    const labelEl = id ? document.querySelector(`label[for="${id}"]`) : null
    const labelText = labelEl?.textContent?.trim() || ''
    if (placeholder || labelText || label) {
      content.inputPlaceholders.push({
        type: el.type || el.tagName.toLowerCase(),
        placeholder: placeholder || null,
        label: labelText || label || null,
        name: el.name || null,
      })
    }
  })

  // Badge / tag texts
  document.querySelectorAll('[class*="badge" i], [class*="tag" i], [class*="chip" i], [class*="status" i], [class*="pill" i]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none') return
    const text = el.textContent?.trim()
    if (text && text.length > 0 && text.length < 30) content.badgeTexts.push(text)
  })
  content.badgeTexts = [...new Set(content.badgeTexts)]

  // Stat / metric values
  document.querySelectorAll('[class*="stat" i], [class*="metric" i], [class*="kpi" i], [class*="count" i]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none') return
    const text = el.textContent?.trim()
    if (text && text.length < 50) content.statValues.push(text)
  })
  content.statValues = [...new Set(content.statValues)].slice(0, 20)

  // Images
  document.querySelectorAll('img').forEach(el => {
    const rect = el.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return
    const c = getComputedStyle(el)
    if (c.display === 'none') return
    content.images.push({
      src: (el.src || '').substring(0, 200),
      alt: el.alt || null,
      width: el.naturalWidth || Math.round(rect.width),
      height: el.naturalHeight || Math.round(rect.height),
      isAvatar: (typeof el.className === 'string' ? el.className : '').toLowerCase().includes('avatar') || (rect.width === rect.height && rect.width < 80),
      isLogo: (typeof el.className === 'string' ? el.className : '').toLowerCase().includes('logo'),
    })
  })
  content.images = content.images.slice(0, 30)

  // SVG icons — try to identify icon names
  document.querySelectorAll('svg[class], svg[data-icon], svg[aria-label]').forEach(el => {
    const cls = typeof el.className === 'string' ? el.className : el.className?.baseVal || ''
    const dataIcon = el.getAttribute('data-icon') || ''
    const ariaLabel = el.getAttribute('aria-label') || ''
    const useHref = el.querySelector('use')?.getAttribute('href') || el.querySelector('use')?.getAttribute('xlink:href') || ''
    const name = dataIcon || ariaLabel || useHref.replace(/^#/, '') || cls.split(' ').find(c => !c.includes('w-') && !c.includes('h-') && !c.includes('text-') && !c.includes('fill-') && c.length > 1) || ''
    if (name) content.svgIcons.push(name)
  })
  content.svgIcons = [...new Set(content.svgIcons)].slice(0, 30)

  // Empty states
  document.querySelectorAll('[class*="empty" i], [class*="no-data" i], [class*="no-results" i], [class*="placeholder" i]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    const text = el.textContent?.trim()
    if (text && text.length > 5 && text.length < 200) content.emptyStates.push(text)
  })

  // Tooltips (visible ones)
  document.querySelectorAll('[role="tooltip"], [class*="tooltip" i], [data-tooltip]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return
    const text = el.textContent?.trim() || el.getAttribute('data-tooltip') || ''
    if (text) content.tooltips.push(text)
  })

  return content
}

// ============================================================================
// NEW EXTRACTOR 4: NAVIGATION — Sidebar, header, tabs, breadcrumbs
// ============================================================================

/** Extract full navigation structure */
const EXTRACT_NAVIGATION = () => {
  const nav = { sidebar: [], header: [], breadcrumbs: [], tabs: [], footerLinks: [] }

  // Sidebar navigation
  const sidebarSelectors = 'aside nav, nav[class*="sidebar" i], nav[class*="side-nav" i], [class*="sidebar" i] nav, [role="navigation"][class*="side" i], [class*="sidebar" i] ul'
  document.querySelectorAll(sidebarSelectors).forEach(navEl => {
    const items = navEl.querySelectorAll('a, [role="menuitem"], [role="treeitem"]')
    items.forEach(el => {
      const c = getComputedStyle(el)
      if (c.display === 'none' || c.visibility === 'hidden') return
      const text = el.textContent?.trim()
      if (!text || text.length > 50 || text.length === 0) return

      // Detect icon
      const svgEl = el.querySelector('svg')
      const iconClass = svgEl ? (typeof svgEl.className === 'string' ? svgEl.className : svgEl.className?.baseVal || '') : ''
      const dataIcon = svgEl?.getAttribute('data-icon') || ''
      const iconName = dataIcon || iconClass.split(' ').find(c => c.length > 1 && !c.includes('w-') && !c.includes('h-')) || null

      // Detect active state
      const isActive = el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-selected') === 'true' ||
        (typeof el.className === 'string' && (el.className.includes('active') || el.className.includes('selected') || el.className.includes('current'))) ||
        c.fontWeight >= 600 || c.backgroundColor !== 'rgba(0, 0, 0, 0)'

      // Detect badge/count
      const badge = el.querySelector('[class*="badge" i], [class*="count" i], [class*="indicator" i]')
      const badgeText = badge?.textContent?.trim() || null

      // Detect children (expandable groups)
      const parent = el.closest('li, [role="treeitem"]')
      const hasChildren = parent ? parent.querySelectorAll('ul, [role="group"]').length > 0 : false

      nav.sidebar.push({
        label: text.replace(/\s+/g, ' ').substring(0, 40),
        href: el.getAttribute('href') || null,
        icon: iconName,
        isActive,
        badge: badgeText,
        hasChildren,
        depth: 0,
      })
    })
  })

  // Detect depth by nesting
  if (nav.sidebar.length === 0) {
    // Fallback: try to find sidebar links in any sidebar-like container
    document.querySelectorAll('[class*="sidebar" i] a, aside a').forEach(el => {
      const c = getComputedStyle(el)
      if (c.display === 'none' || c.visibility === 'hidden') return
      const text = el.textContent?.trim()
      if (!text || text.length > 50 || text.length === 0) return
      const isActive = (typeof el.className === 'string' && (el.className.includes('active') || el.className.includes('selected')))
      nav.sidebar.push({ label: text.substring(0, 40), href: el.getAttribute('href') || null, icon: null, isActive, badge: null, hasChildren: false, depth: 0 })
    })
  }

  // Header navigation items
  const headerEl = document.querySelector('header, [role="banner"], [class*="header" i]:not([class*="sidebar" i])')
  if (headerEl) {
    // Search
    const searchInput = headerEl.querySelector('input[type="search"], input[placeholder*="search" i], [role="search"] input')
    if (searchInput) nav.header.push({ type: 'search', placeholder: searchInput.placeholder || 'Search...' })

    // Notification bell
    const bell = headerEl.querySelector('[class*="notification" i], [class*="bell" i], [aria-label*="notification" i]')
    if (bell) {
      const badge = bell.querySelector('[class*="badge" i], [class*="count" i], [class*="dot" i]')
      nav.header.push({ type: 'notifications', badge: badge?.textContent?.trim() || null })
    }

    // User menu / avatar
    const avatar = headerEl.querySelector('[class*="avatar" i], [class*="user-menu" i], [class*="profile" i]')
    if (avatar) {
      const name = avatar.querySelector('[class*="name" i], span')?.textContent?.trim()
      const img = avatar.querySelector('img')
      nav.header.push({ type: 'user-menu', name: name || null, hasAvatar: !!img })
    }

    // Header nav links
    headerEl.querySelectorAll('nav a, [role="menubar"] [role="menuitem"]').forEach(el => {
      const text = el.textContent?.trim()
      if (text && text.length > 0 && text.length < 30) {
        nav.header.push({ type: 'nav-link', label: text, href: el.getAttribute('href') })
      }
    })
  }

  // Breadcrumbs
  document.querySelectorAll('[class*="breadcrumb" i], nav[aria-label*="breadcrumb" i], [aria-label*="breadcrumb" i], ol[class*="breadcrumb" i]').forEach(el => {
    const items = Array.from(el.querySelectorAll('a, span, li')).map(i => {
      const text = i.textContent?.trim()
      if (!text || text === '/' || text === '>' || text === '...') return null
      return { label: text, href: i.tagName === 'A' ? i.getAttribute('href') : null }
    }).filter(Boolean)
    if (items.length > 0) nav.breadcrumbs = items
  })

  // Tabs
  document.querySelectorAll('[role="tablist"], [class*="tabs" i]:not([class*="table"]), [class*="tab-list" i]').forEach(el => {
    Array.from(el.querySelectorAll('[role="tab"], a, button')).forEach(tab => {
      const c = getComputedStyle(tab)
      if (c.display === 'none') return
      const text = tab.textContent?.trim()
      if (!text || text.length > 50) return
      const isActive = tab.getAttribute('aria-selected') === 'true' || (typeof tab.className === 'string' && (tab.className.includes('active') || tab.className.includes('selected')))
      // Extract count from text like "Active (23)"
      const countMatch = text.match(/\((\d+)\)/)
      nav.tabs.push({ label: text.replace(/\s*\(\d+\)\s*/, '').trim(), isActive, count: countMatch ? parseInt(countMatch[1]) : null })
    })
  })

  // Footer links
  const footerEl = document.querySelector('footer, [role="contentinfo"]')
  if (footerEl) {
    footerEl.querySelectorAll('a').forEach(el => {
      const text = el.textContent?.trim()
      if (text && text.length > 0 && text.length < 40) {
        nav.footerLinks.push({ label: text, href: el.getAttribute('href') })
      }
    })
    nav.footerLinks = nav.footerLinks.slice(0, 20)
  }

  return nav
}

// ============================================================================
// NEW EXTRACTOR 5: TABLE SCHEMA — Column types, data shapes, features
// ============================================================================

/** Extract data table structure: columns, types, sample data, features */
const EXTRACT_TABLE_SCHEMA = () => {
  const tables = []

  document.querySelectorAll('table, [role="grid"], [role="table"]').forEach(tableEl => {
    const rect = tableEl.getBoundingClientRect()
    if (rect.width < 100) return

    // Column headers
    const headers = []
    const headerEls = tableEl.querySelectorAll('thead th, thead [role="columnheader"], [role="columnheader"]')
    headerEls.forEach(th => {
      const text = th.textContent?.trim() || ''
      const isSortable = !!th.querySelector('[class*="sort" i], svg, button') || th.getAttribute('aria-sort') !== null || th.style.cursor === 'pointer'
      const width = Math.round(th.getBoundingClientRect().width) + 'px'

      // Infer column type from header text and first cell content
      let inferredType = 'text'
      const lowerText = text.toLowerCase()
      if (lowerText.includes('name') || lowerText.includes('user') || lowerText.includes('employee')) inferredType = 'text+avatar'
      else if (lowerText.includes('status') || lowerText.includes('state')) inferredType = 'badge'
      else if (lowerText.includes('action') || lowerText === '' || lowerText.includes('...')) inferredType = 'actions'
      else if (lowerText.includes('date') || lowerText.includes('created') || lowerText.includes('updated') || lowerText.includes('time')) inferredType = 'date'
      else if (lowerText.includes('amount') || lowerText.includes('price') || lowerText.includes('cost') || lowerText.includes('salary') || lowerText.includes('rate')) inferredType = 'currency'
      else if (lowerText.includes('email')) inferredType = 'email'
      else if (lowerText.includes('phone')) inferredType = 'phone'
      else if (lowerText.includes('location') || lowerText.includes('country') || lowerText.includes('city')) inferredType = 'location'

      // Check if header is a checkbox
      if (th.querySelector('input[type="checkbox"], [role="checkbox"]')) inferredType = 'checkbox'

      headers.push({ text: text.substring(0, 40), type: inferredType, sortable: isSortable, width })
    })

    // Sample rows (first 3)
    const sampleRows = []
    const bodyRows = tableEl.querySelectorAll('tbody tr, [role="row"]:not(:first-child)')
    Array.from(bodyRows).slice(0, 3).forEach(row => {
      const cells = Array.from(row.querySelectorAll('td, [role="cell"], [role="gridcell"]'))
      const rowData = cells.map((cell, idx) => {
        const text = cell.textContent?.trim() || ''
        const hasBadge = !!cell.querySelector('[class*="badge" i], [class*="tag" i], [class*="chip" i], [class*="status" i]')
        const hasAvatar = !!cell.querySelector('[class*="avatar" i], img[class*="avatar" i]')
        const hasCheckbox = !!cell.querySelector('input[type="checkbox"], [role="checkbox"]')
        const hasActions = !!cell.querySelector('button, [role="button"], [class*="action" i], [class*="menu" i]')
        const hasImage = !!cell.querySelector('img:not([class*="avatar" i])')

        // Refine column type based on actual cell content
        if (hasCheckbox && headers[idx]) headers[idx].type = 'checkbox'
        if (hasBadge && headers[idx]) headers[idx].type = 'badge'
        if (hasAvatar && headers[idx]) headers[idx].type = 'text+avatar'
        if (hasActions && headers[idx]) headers[idx].type = 'actions'

        // Get badge variants
        let badgeVariant = null
        if (hasBadge) {
          const badge = cell.querySelector('[class*="badge" i], [class*="tag" i], [class*="chip" i], [class*="status" i]')
          badgeVariant = badge?.textContent?.trim() || null
        }

        // Get action items
        let actions = null
        if (hasActions) {
          actions = Array.from(cell.querySelectorAll('button, [role="button"], [role="menuitem"]')).map(b => b.textContent?.trim() || b.getAttribute('aria-label') || '').filter(Boolean).slice(0, 5)
        }

        return { text: text.substring(0, 60), hasBadge, badgeVariant, hasAvatar, hasCheckbox, hasActions, actions, hasImage }
      })
      sampleRows.push(rowData)
    })

    // Collect all badge variants from the table
    const badgeVariants = [...new Set(Array.from(tableEl.querySelectorAll('[class*="badge" i], [class*="tag" i], [class*="chip" i], [class*="status" i]')).map(b => b.textContent?.trim()).filter(Boolean))]

    // Detect table features
    const container = tableEl.closest('[class*="table" i], [class*="data" i], section, main') || tableEl.parentElement
    const features = {
      hasSearch: !!container?.querySelector('input[type="search"], input[placeholder*="search" i], [role="search"]'),
      hasFilter: !!container?.querySelector('[class*="filter" i], [class*="facet" i]'),
      hasPagination: !!container?.querySelector('[class*="pagination" i], [aria-label*="pagination" i]'),
      hasBulkSelect: !!tableEl.querySelector('thead input[type="checkbox"], thead [role="checkbox"]'),
      hasSort: headers.some(h => h.sortable),
      hasRowActions: headers.some(h => h.type === 'actions'),
      rowCount: bodyRows.length,
      isStriped: false,
      isHoverable: false,
    }

    // Check for striped/hoverable
    if (bodyRows.length >= 2) {
      const bg1 = getComputedStyle(bodyRows[0]).backgroundColor
      const bg2 = bodyRows[1] ? getComputedStyle(bodyRows[1]).backgroundColor : bg1
      features.isStriped = bg1 !== bg2
    }

    tables.push({ headers, sampleRows, badgeVariants, features })
  })

  return tables
}

// ============================================================================
// NEW EXTRACTOR 6: LAYOUT CSS — Structural CSS properties of containers
// ============================================================================

/** Extract CSS layout properties from all structural containers */
const EXTRACT_LAYOUT_CSS = () => {
  const layouts = []
  const seen = new Set()

  function isLayoutContainer(el) {
    const c = getComputedStyle(el)
    const isFlexOrGrid = c.display.includes('flex') || c.display.includes('grid')
    const hasMultipleChildren = el.children.length > 1
    const rect = el.getBoundingClientRect()
    const isLargeEnough = rect.width > 100 && rect.height > 50
    // Include flex/grid containers OR large block containers with multiple children
    return (isFlexOrGrid || (hasMultipleChildren && isLargeEnough)) && el.children.length > 0
  }

  function getTag(el) {
    const tag = el.tagName.toLowerCase()
    const role = el.getAttribute('role') || ''
    const cls = (typeof el.className === 'string' ? el.className : '').toLowerCase()
    const id = (el.id || '').toLowerCase()

    // Classify the container
    if (cls.includes('sidebar') || cls.includes('side-nav')) return 'sidebar'
    if (tag === 'header' || role === 'banner' || cls.includes('header') || cls.includes('topbar')) return 'header'
    if (tag === 'nav' || role === 'navigation') return 'nav'
    if (tag === 'main' || role === 'main' || cls.includes('main-content')) return 'main-content'
    if (cls.includes('toolbar') || cls.includes('filter-bar') || cls.includes('action-bar')) return 'toolbar'
    if (cls.includes('card-grid') || cls.includes('card-list')) return 'card-grid'
    if (cls.includes('container')) return 'container'
    if (tag === 'footer' || role === 'contentinfo') return 'footer'
    if (cls.includes('modal') || cls.includes('dialog') || role === 'dialog') return 'modal'
    return tag + (cls.substring(0, 30) ? '.' + cls.split(' ')[0].substring(0, 30) : '')
  }

  function extractLayout(el, depth) {
    if (depth > 8) return
    const c = getComputedStyle(el)
    if (c.display === 'none' || c.visibility === 'hidden') return
    if (!isLayoutContainer(el)) return

    const rect = el.getBoundingClientRect()
    if (rect.width < 20 || rect.height < 20) return

    const key = getTag(el) + '|' + c.display + '|' + Math.round(rect.width) + '|' + Math.round(rect.height)
    if (seen.has(key)) return
    seen.add(key)

    const layout = {
      element: getTag(el),
      depth,
      display: c.display,
      flexDirection: c.display.includes('flex') ? c.flexDirection : null,
      flexWrap: c.display.includes('flex') && c.flexWrap !== 'nowrap' ? c.flexWrap : null,
      gridTemplateColumns: c.display.includes('grid') ? c.gridTemplateColumns : null,
      gridTemplateRows: c.display.includes('grid') && c.gridTemplateRows !== 'none' ? c.gridTemplateRows : null,
      gap: c.gap !== 'normal' && c.gap !== '0px' ? c.gap : null,
      rowGap: c.rowGap !== 'normal' && c.rowGap !== '0px' && c.rowGap !== c.gap ? c.rowGap : null,
      columnGap: c.columnGap !== 'normal' && c.columnGap !== '0px' && c.columnGap !== c.gap ? c.columnGap : null,
      alignItems: c.alignItems !== 'normal' && c.alignItems !== 'stretch' ? c.alignItems : null,
      justifyContent: c.justifyContent !== 'normal' && c.justifyContent !== 'flex-start' ? c.justifyContent : null,
      position: c.position !== 'static' ? c.position : null,
      width: Math.round(rect.width) + 'px',
      height: Math.round(rect.height) + 'px',
      maxWidth: c.maxWidth !== 'none' ? c.maxWidth : null,
      minHeight: c.minHeight !== '0px' && c.minHeight !== 'auto' ? c.minHeight : null,
      padding: c.padding !== '0px' ? c.padding : null,
      margin: c.margin !== '0px' ? c.margin : null,
      overflow: c.overflow !== 'visible' ? c.overflow : null,
      overflowY: c.overflowY !== 'visible' && c.overflowY !== c.overflow ? c.overflowY : null,
      zIndex: c.zIndex !== 'auto' ? parseInt(c.zIndex) : null,
      childCount: el.children.length,
    }

    // Remove null values for cleaner output
    Object.keys(layout).forEach(k => { if (layout[k] === null) delete layout[k] })

    layouts.push(layout)

    // Recurse into children
    for (const child of el.children) {
      extractLayout(child, depth + 1)
    }
  }

  extractLayout(document.body, 0)
  // Cap at 50 most important containers, prioritize flex/grid
  return layouts
    .sort((a, b) => {
      const aFlex = a.display?.includes('flex') || a.display?.includes('grid') ? 1 : 0
      const bFlex = b.display?.includes('flex') || b.display?.includes('grid') ? 1 : 0
      if (bFlex !== aFlex) return bFlex - aFlex
      return a.depth - b.depth
    })
    .slice(0, 50)
}

// ============================================================================
// NEW EXTRACTOR 7: RESPONSIVE — Multi-viewport layout differences
// (This one requires page-level access, so it's an async function on page)
// ============================================================================

/** Capture layout state at a single viewport for comparison */
const EXTRACT_VIEWPORT_STATE = () => {
  const state = {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    regions: {},
  }

  // Check sidebar visibility
  const sidebar = document.querySelector('aside, nav[class*="sidebar" i], [class*="sidebar" i]')
  if (sidebar) {
    const c = getComputedStyle(sidebar)
    const rect = sidebar.getBoundingClientRect()
    state.regions.sidebar = {
      visible: c.display !== 'none' && c.visibility !== 'hidden' && rect.width > 0,
      width: Math.round(rect.width) + 'px',
      position: c.position,
      transform: c.transform !== 'none' ? c.transform : null,
    }
  }

  // Check header
  const header = document.querySelector('header, [role="banner"], [class*="header" i]:not([class*="sidebar" i])')
  if (header) {
    const c = getComputedStyle(header)
    const rect = header.getBoundingClientRect()
    state.regions.header = {
      visible: c.display !== 'none' && rect.height > 0,
      height: Math.round(rect.height) + 'px',
      position: c.position,
    }
  }

  // Check main content area
  const main = document.querySelector('main, [role="main"], [class*="main-content" i]')
  if (main) {
    const c = getComputedStyle(main)
    const rect = main.getBoundingClientRect()
    state.regions.main = {
      width: Math.round(rect.width) + 'px',
      marginLeft: c.marginLeft,
      paddingLeft: c.paddingLeft,
    }
  }

  // Check grid/card layouts for column changes
  const grids = []
  document.querySelectorAll('[class*="grid" i], [style*="grid"]').forEach(el => {
    const c = getComputedStyle(el)
    if (c.display.includes('grid')) {
      const rect = el.getBoundingClientRect()
      if (rect.width > 50) {
        grids.push({
          columns: c.gridTemplateColumns,
          width: Math.round(rect.width) + 'px',
        })
      }
    }
  })
  state.grids = grids.slice(0, 5)

  // Check what elements are hidden at this viewport
  const hiddenElements = []
  document.querySelectorAll('[class*="hidden" i], [class*="hide" i], [class*="mobile" i], [class*="desktop" i], [class*="lg:" i], [class*="md:" i], [class*="sm:" i]').forEach(el => {
    const c = getComputedStyle(el)
    const isHidden = c.display === 'none' || c.visibility === 'hidden'
    const cls = typeof el.className === 'string' ? el.className : ''
    if (isHidden && cls.length < 100) {
      hiddenElements.push(cls.substring(0, 80))
    }
  })
  state.hiddenElements = [...new Set(hiddenElements)].slice(0, 10)

  // Check for hamburger/mobile menu toggle
  const hamburger = document.querySelector('[class*="hamburger" i], [class*="menu-toggle" i], [class*="mobile-menu" i], [aria-label*="menu" i][class*="toggle" i], button[class*="sidebar" i]')
  if (hamburger) {
    const c = getComputedStyle(hamburger)
    state.hasMobileMenuToggle = c.display !== 'none' && c.visibility !== 'hidden'
  }

  return state
}

// ============================================================================
// MAIN EXTRACTION ORCHESTRATOR
// ============================================================================

/**
 * Run all extractions on the current page.
 * Produces a comprehensive "Page Clone Brief" — everything Claude needs to rebuild the page.
 */
async function extractDesignTokens(page) {
  const url = page.url()

  // Phase 1: Run all in-page extractions in parallel
  const [
    { logo, favicons },
    colors,
    typography,
    spacing,
    borderRadius,
    borders,
    shadows,
    buttons,
    inputs,
    links,
    badges,
    breakpoints,
    iconSystem,
    frameworks,
    pageStructure,
    componentTree,
    contentMap,
    navigation,
    tableSchemas,
    layoutCSS,
  ] = await Promise.all([
    page.evaluate(EXTRACT_LOGO, url),
    page.evaluate(EXTRACT_COLORS),
    page.evaluate(EXTRACT_TYPOGRAPHY),
    page.evaluate(EXTRACT_SPACING),
    page.evaluate(EXTRACT_BORDER_RADIUS),
    page.evaluate(EXTRACT_BORDERS),
    page.evaluate(EXTRACT_SHADOWS),
    page.evaluate(EXTRACT_BUTTONS),
    page.evaluate(EXTRACT_INPUTS),
    page.evaluate(EXTRACT_LINKS),
    page.evaluate(EXTRACT_BADGES),
    page.evaluate(EXTRACT_BREAKPOINTS),
    page.evaluate(EXTRACT_ICONS),
    page.evaluate(EXTRACT_FRAMEWORKS),
    page.evaluate(EXTRACT_PAGE_STRUCTURE),
    page.evaluate(EXTRACT_COMPONENT_TREE),
    page.evaluate(EXTRACT_CONTENT_MAP),
    page.evaluate(EXTRACT_NAVIGATION),
    page.evaluate(EXTRACT_TABLE_SCHEMA),
    page.evaluate(EXTRACT_LAYOUT_CSS),
  ])

  // Phase 2: Multi-viewport responsive extraction
  const originalViewport = await page.viewportSize()
  const viewports = [
    { name: 'desktop', width: 1920, height: 1080 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'mobile', width: 390, height: 844 },
  ]

  const responsive = {}
  for (const vp of viewports) {
    // Skip if we're already at this size
    if (originalViewport && originalViewport.width === vp.width) {
      responsive[vp.name] = await page.evaluate(EXTRACT_VIEWPORT_STATE)
      continue
    }
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.waitForTimeout(500) // Let responsive CSS settle
    responsive[vp.name] = await page.evaluate(EXTRACT_VIEWPORT_STATE)
  }

  // Restore original viewport
  if (originalViewport) {
    await page.setViewportSize(originalViewport)
  }

  // Phase 3: Post-process colors with LCH and OKLCH
  if (colors && colors.palette) {
    colors.palette = colors.palette.map((colorItem) => {
      const converted = convertColor(colorItem.normalized || colorItem.color)
      if (converted) return { ...colorItem, lch: converted.lch, oklch: converted.oklch }
      return colorItem
    })
  }
  if (colors && colors.cssVariables) {
    const enhanced = {}
    for (const [name, value] of Object.entries(colors.cssVariables)) {
      const converted = convertColor(value)
      enhanced[name] = converted ? { value, lch: converted.lch, oklch: converted.oklch } : { value }
    }
    colors.cssVariables = enhanced
  }

  // Assemble the Page Clone Brief
  return {
    _format: 'page-clone-brief-v1',
    url,
    extractedAt: new Date().toISOString(),

    // --- Design System (from dembrandt) ---
    designTokens: {
      colors,
      typography,
      spacing,
      borderRadius,
      borders,
      shadows,
      breakpoints,
    },

    // --- Brand ---
    brand: { logo, favicons },

    // --- Page Architecture (NEW) ---
    pageStructure,
    layoutCSS,
    responsive,

    // --- Components (original + new catalog) ---
    components: {
      buttons,
      inputs,
      links,
      badges,
      catalog: componentTree,
    },

    // --- Content (NEW) ---
    content: contentMap,

    // --- Navigation (NEW) ---
    navigation,

    // --- Data (NEW) ---
    dataSchemas: { tables: tableSchemas },

    // --- Meta ---
    meta: {
      frameworks,
      iconSystem,
    },
  }
}

// ============================================================================
// STANDALONE CLI MODE
// ============================================================================

async function main() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.log(`
Page Clone Brief Extractor
Adapted from dembrandt + 7 custom extractors for full page cloning

Usage:
  node scripts/extract-design-tokens.js <url> [options]

Options:
  --storage-state <file>   Use saved browser session (for authenticated pages)
  --output <file>          Output JSON file path (default: scripts/output/<domain>/<timestamp>.json)
  --headed                 Run with visible browser
  --screenshots            Also save screenshots at 3 viewports

Examples:
  # Public page
  node scripts/extract-design-tokens.js https://stripe.com

  # Save session first (log in manually, then close browser):
  npx playwright open --save-storage=auth.json https://employ.remote.com/

  # Use saved session for authenticated page:
  node scripts/extract-design-tokens.js https://employ.remote.com/dashboard/ --storage-state auth.json

  # With screenshots:
  node scripts/extract-design-tokens.js https://example.com --screenshots
`)
    process.exit(0)
  }

  let url = args[0]
  if (!url.startsWith('http://') && !url.startsWith('https://')) url = 'https://' + url

  const storageStateIdx = args.indexOf('--storage-state')
  const storageState = storageStateIdx !== -1 ? args[storageStateIdx + 1] : undefined

  const outputIdx = args.indexOf('--output')
  let outputFile = outputIdx !== -1 ? args[outputIdx + 1] : undefined

  const headed = args.includes('--headed')
  const takeScreenshots = args.includes('--screenshots')

  // Use @playwright/test which is already installed, falls back to playwright
  let chromium
  try {
    const pw = await import('@playwright/test')
    chromium = pw.chromium
  } catch {
    const pw = await import('playwright')
    chromium = pw.chromium
  }
  const { writeFileSync, mkdirSync } = await import('fs')
  const { join } = await import('path')

  console.log(`\n  Extracting page clone brief from: ${url}`)
  if (storageState) console.log(`  Using saved session: ${storageState}`)
  console.log()

  const browser = await chromium.launch({
    headless: !headed,
    args: ['--disable-blink-features=AutomationControlled'],
  })

  const contextOptions = {
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    locale: 'en-US',
  }
  if (storageState) contextOptions.storageState = storageState

  const context = await browser.newContext(contextOptions)

  // Stealth mode
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 })
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' })
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0 })
    window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} }
    delete navigator.__proto__.webdriver
  })

  const page = await context.newPage()

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    console.log('  Page loaded, waiting for hydration...')
    await page.waitForTimeout(5000)

    // Check if we got redirected to login
    const currentUrl = page.url()
    if (currentUrl !== url) {
      console.log(`  Redirected to: ${currentUrl}`)
      if (currentUrl.includes('login') || currentUrl.includes('sign-in') || currentUrl.includes('auth')) {
        console.error('\n  ERROR: Redirected to login page. You need --storage-state with a valid session.')
        console.error('  First, save your session:')
        console.error(`    npx playwright open --save-storage=auth.json ${new URL(url).origin}`)
        process.exit(1)
      }
    }

    // Determine output directory
    const domain = new URL(url).hostname.replace('www.', '')
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('.')[0]
    const outputDir = join(process.cwd(), 'scripts', 'output', domain)
    mkdirSync(outputDir, { recursive: true })

    // Take screenshots if requested
    if (takeScreenshots) {
      console.log('  Taking screenshots...')
      const viewports = [
        { name: 'desktop', width: 1920, height: 1080 },
        { name: 'tablet', width: 768, height: 1024 },
        { name: 'mobile', width: 390, height: 844 },
      ]
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        await page.waitForTimeout(500)
        const screenshotPath = join(outputDir, `${timestamp}-${vp.name}.png`)
        await page.screenshot({ path: screenshotPath, fullPage: true })
        console.log(`    ${vp.name}: ${screenshotPath}`)
      }
      // Restore desktop
      await page.setViewportSize({ width: 1920, height: 1080 })
      await page.waitForTimeout(500)
    }

    console.log('  Running extraction (21 parallel extractors)...\n')
    const result = await extractDesignTokens(page)

    // Save
    if (!outputFile) {
      outputFile = join(outputDir, `${timestamp}.json`)
    }

    writeFileSync(outputFile, JSON.stringify(result, null, 2))

    // Print summary
    console.log(`  Results saved to: ${outputFile}\n`)
    console.log('  --- Page Clone Brief Summary ---\n')
    console.log(`  Design Tokens:`)
    console.log(`    Colors:        ${result.designTokens.colors?.palette?.length || 0} palette + ${Object.keys(result.designTokens.colors?.cssVariables || {}).length} CSS vars`)
    console.log(`    Typography:    ${result.designTokens.typography?.styles?.length || 0} styles`)
    console.log(`    Spacing:       ${result.designTokens.spacing?.commonValues?.length || 0} values (${result.designTokens.spacing?.scaleType} grid)`)
    console.log(`    Border Radius: ${result.designTokens.borderRadius?.values?.length || 0} values`)
    console.log(`    Shadows:       ${result.designTokens.shadows?.length || 0}`)
    console.log(`    Breakpoints:   ${result.designTokens.breakpoints?.length || 0}`)
    console.log()
    console.log(`  Page Architecture:`)
    console.log(`    Layout:        ${result.pageStructure?.layoutType || 'unknown'}`)
    console.log(`    Regions:       ${result.pageStructure?.regions?.length || 0} (${result.pageStructure?.regions?.map(r => r.region).join(', ') || 'none'})`)
    console.log(`    CSS Layouts:   ${result.layoutCSS?.length || 0} flex/grid containers`)
    console.log(`    Responsive:    ${Object.keys(result.responsive || {}).length} viewports captured`)
    console.log()
    console.log(`  Components:`)
    console.log(`    Buttons:       ${result.components?.buttons?.length || 0} variants`)
    console.log(`    Inputs:        ${result.components?.inputs?.length || 0} styles`)
    console.log(`    Catalog:       ${result.components?.catalog?.length || 0} unique components`)
    const catalogTypes = [...new Set((result.components?.catalog || []).map(c => c.type))]
    if (catalogTypes.length > 0) console.log(`                   Types: ${catalogTypes.join(', ')}`)
    console.log()
    console.log(`  Content:`)
    console.log(`    Headings:      ${result.content?.headings?.length || 0}`)
    console.log(`    Buttons:       ${result.content?.buttonLabels?.length || 0} labels`)
    console.log(`    Images:        ${result.content?.images?.length || 0}`)
    console.log(`    Badge texts:   ${result.content?.badgeTexts?.length || 0} variants`)
    console.log(`    Placeholders:  ${result.content?.inputPlaceholders?.length || 0}`)
    console.log()
    console.log(`  Navigation:`)
    console.log(`    Sidebar:       ${result.navigation?.sidebar?.length || 0} items`)
    console.log(`    Header:        ${result.navigation?.header?.length || 0} items`)
    console.log(`    Breadcrumbs:   ${result.navigation?.breadcrumbs?.length || 0} items`)
    console.log(`    Tabs:          ${result.navigation?.tabs?.length || 0}`)
    console.log()
    console.log(`  Data:`)
    console.log(`    Tables:        ${result.dataSchemas?.tables?.length || 0}`)
    result.dataSchemas?.tables?.forEach((t, i) => {
      console.log(`      Table ${i + 1}:     ${t.headers?.length || 0} columns, ${t.features?.rowCount || 0} rows, features: ${Object.entries(t.features || {}).filter(([k, v]) => v === true).map(([k]) => k.replace('has', '')).join(', ') || 'none'}`)
    })
    console.log()
    console.log(`  Meta:`)
    console.log(`    Frameworks:    ${result.meta?.frameworks?.map((f) => f.name).join(', ') || 'none detected'}`)
    console.log(`    Icons:         ${result.meta?.iconSystem?.length > 0 ? result.meta.iconSystem.map(i => typeof i === 'string' ? i : i.name || JSON.stringify(i)).join(', ') : 'none detected'}`)
    console.log()
  } finally {
    await browser.close()
  }
}

// Export for use as module, run as CLI if executed directly
export {
  extractDesignTokens,
  // Original dembrandt extractors
  EXTRACT_COLORS, EXTRACT_TYPOGRAPHY, EXTRACT_SPACING, EXTRACT_BORDER_RADIUS, EXTRACT_BORDERS, EXTRACT_SHADOWS, EXTRACT_BUTTONS, EXTRACT_INPUTS, EXTRACT_LINKS, EXTRACT_BADGES, EXTRACT_BREAKPOINTS, EXTRACT_ICONS, EXTRACT_FRAMEWORKS, EXTRACT_LOGO,
  // New page clone extractors
  EXTRACT_PAGE_STRUCTURE, EXTRACT_COMPONENT_TREE, EXTRACT_CONTENT_MAP, EXTRACT_NAVIGATION, EXTRACT_TABLE_SCHEMA, EXTRACT_LAYOUT_CSS, EXTRACT_VIEWPORT_STATE,
  // Utilities
  convertColor,
}

// CLI mode
const isMainModule = process.argv[1]?.endsWith('extract-design-tokens.js')
if (isMainModule) main().catch((err) => { console.error(err); process.exit(1) })
