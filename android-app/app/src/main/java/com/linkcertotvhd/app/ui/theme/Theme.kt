package com.linkcertotvhd.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val DeepNavyBg = Color(0xFF060D1A)
val SurfaceCard = Color(0xFF0B172C)
val BorderBlue = Color(0xFF183159)
val BrandOrange = Color(0xFFF97316)
val BrandBlue = Color(0xFF1E4B8F)

private val LinkCertoColorScheme = darkColorScheme(
    primary = BrandOrange,
    secondary = BrandBlue,
    background = DeepNavyBg,
    surface = SurfaceCard,
    onPrimary = Color.White,
    onBackground = Color(0xFFF1F5F9),
    onSurface = Color(0xFFF1F5F9)
)

@Composable
fun LinkCertoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LinkCertoColorScheme,
        content = content
    )
}
