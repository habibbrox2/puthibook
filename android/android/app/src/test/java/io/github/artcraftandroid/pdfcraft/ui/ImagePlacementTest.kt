package io.github.artcraftandroid.pdfcraft.ui

import io.github.artcraftandroid.pdfcraft.ui.viewer.centeredPictureRect
import org.junit.Assert.assertArrayEquals
import org.junit.Test

class ImagePlacementTest {
    @Test
    fun centresAPictureOnTheTappedPoint() {
        val rect = centeredPictureRect(x = 300f, y = 400f, width = 120f, height = 60f, pageWidth = 600f, pageHeight = 800f)
        assertArrayEquals(floatArrayOf(240f, 370f, 360f, 430f), rect, 0.01f)
    }

    @Test
    fun keepsTheNaturalSizeNearAnEdge() {
        val rect = centeredPictureRect(x = 10f, y = 20f, width = 100f, height = 80f, pageWidth = 600f, pageHeight = 800f)
        assertArrayEquals(floatArrayOf(0f, 0f, 100f, 80f), rect, 0.01f)
    }

    @Test
    fun clampsTheOtherEdgeWithoutScaling() {
        val rect = centeredPictureRect(x = 595f, y = 795f, width = 100f, height = 80f, pageWidth = 600f, pageHeight = 800f)
        assertArrayEquals(floatArrayOf(500f, 720f, 600f, 800f), rect, 0.01f)
    }

    @Test
    fun clampsAPictureLargerThanThePage() {
        val rect = centeredPictureRect(x = 300f, y = 400f, width = 900f, height = 1200f, pageWidth = 600f, pageHeight = 800f)
        assertArrayEquals(floatArrayOf(0f, 0f, 600f, 800f), rect, 0.01f)
    }
}
