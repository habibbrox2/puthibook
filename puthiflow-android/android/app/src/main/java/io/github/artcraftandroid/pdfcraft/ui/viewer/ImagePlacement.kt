package io.github.artcraftandroid.pdfcraft.ui.viewer

/**
 * The box `[x0, y0, x1, y1]` in points of a [width] × [height] picture centred on ([x], [y]) on a
 * page of [pageWidth] × [pageHeight]. The picture keeps its size; the box moves inside the page
 * when the tapped point is near an edge. A picture larger than the page is clamped to the page.
 */
fun centeredPictureRect(
    x: Float,
    y: Float,
    width: Float,
    height: Float,
    pageWidth: Float,
    pageHeight: Float,
): FloatArray {
    val w = width.coerceIn(0f, pageWidth)
    val h = height.coerceIn(0f, pageHeight)
    val x0 = (x - w / 2f).coerceIn(0f, (pageWidth - w).coerceAtLeast(0f))
    val y0 = (y - h / 2f).coerceIn(0f, (pageHeight - h).coerceAtLeast(0f))
    return floatArrayOf(x0, y0, x0 + w, y0 + h)
}
