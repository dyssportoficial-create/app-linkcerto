package com.linkcertotvhd.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.linkcertotvhd.app.network.CatalogResponse
import com.linkcertotvhd.app.network.ChannelDto
import com.linkcertotvhd.app.network.MovieDto
import com.linkcertotvhd.app.network.SeriesDto
import com.linkcertotvhd.app.network.UserDto
import com.linkcertotvhd.app.ui.theme.BorderBlue
import com.linkcertotvhd.app.ui.theme.BrandOrange
import com.linkcertotvhd.app.ui.theme.DeepNavyBg
import com.linkcertotvhd.app.ui.theme.SurfaceCard

@Composable
fun MainTvScreen(
    user: UserDto,
    catalog: CatalogResponse,
    onPlayChannel: (ChannelDto) -> Unit,
    onPlayMovie: (MovieDto) -> Unit,
    onPlaySeries: (SeriesDto) -> Unit,
    onLogout: () -> Unit
) {
    var selectedSection by remember { mutableStateOf("Início") }
    val sections = listOf("Início", "TV ao vivo", "Filmes", "Séries")

    Row(
        modifier = Modifier
            .fillMaxSize()
            .background(DeepNavyBg)
    ) {
        // Lateral Navigation Rail otimizado para Controle Remoto Android TV
        Column(
            modifier = Modifier
                .width(220.dp)
                .fillMaxHeight()
                .background(Color(0xFF081224))
                .border(1.dp, Color(0xFF122544))
                .padding(16.dp),
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(modifier = Modifier.padding(bottom = 16.dp)) {
                    Text("LINKCERTO ", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                    Text("TV HD", color = BrandOrange, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                }

                sections.forEach { sec ->
                    val active = selectedSection == sec
                    val icon = when (sec) {
                        "Início" -> Icons.Default.Home
                        "TV ao vivo" -> Icons.Default.LiveTv
                        "Filmes" -> Icons.Default.Movie
                        else -> Icons.Default.Tv
                    }
                    NavigationDrawerItem(
                        icon = { Icon(icon, contentDescription = sec, tint = if (active) BrandOrange else Color.Gray) },
                        label = { Text(sec, fontWeight = FontWeight.SemiBold) },
                        selected = active,
                        onClick = { selectedSection = sec },
                        colors = NavigationDrawerItemDefaults.colors(
                            selectedContainerColor = Color(0xFF12294D),
                            unselectedContainerColor = Color.Transparent,
                            selectedTextColor = Color.White,
                            unselectedTextColor = Color(0xFF94A3B8)
                        )
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(user.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                Text("Validade: ${user.expires_at.take(10)}", color = Color(0xFF94A3B8), fontSize = 11.sp)
                OutlinedButton(
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.Logout, contentDescription = "Sair", tint = BrandOrange, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sair", color = Color.White)
                }
            }
        }

        // Conteudo Principal
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight()
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp)
        ) {
            if (selectedSection == "Início" || selectedSection == "TV ao vivo") {
                item {
                    Text("Canais ao Vivo", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        items(catalog.channels) { channel ->
                            TvFocusableCard(
                                title = channel.name,
                                subtitle = "AO VIVO · ${channel.category}",
                                imageUrl = channel.logo_url,
                                onClick = { onPlayChannel(channel) }
                            )
                        }
                    }
                }
            }

            if (selectedSection == "Início" || selectedSection == "Filmes") {
                item {
                    Text("Filmes VOD", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        items(catalog.movies) { movie ->
                            TvFocusableCard(
                                title = movie.title,
                                subtitle = "${movie.genre} · ${movie.release_year}",
                                imageUrl = movie.poster_url,
                                onClick = { onPlayMovie(movie) }
                            )
                        }
                    }
                }
            }

            if (selectedSection == "Início" || selectedSection == "Séries") {
                item {
                    Text("Séries", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        items(catalog.series) { series ->
                            TvFocusableCard(
                                title = series.title,
                                subtitle = "${series.genre} · ${series.release_year}",
                                imageUrl = series.poster_url,
                                onClick = { onPlaySeries(series) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TvFocusableCard(
    title: String,
    subtitle: String,
    imageUrl: String?,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .width(190.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(SurfaceCard)
            .border(
                width = if (focused) 2.dp else 1.dp,
                color = if (focused) BrandOrange else BorderBlue,
                shape = RoundedCornerShape(12.dp)
            )
            .onFocusChanged { focused = it.isFocused }
            .focusable()
            .clickable(onClick = onClick)
            .padding(10.dp)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(130.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(Color(0xFF0E2242)),
            contentAlignment = Alignment.Center
        ) {
            if (!imageUrl.isNullOrBlank()) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Icon(Icons.Default.LiveTv, contentDescription = title, tint = BrandOrange, modifier = Modifier.size(36.dp))
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(title, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(subtitle, color = Color(0xFF94A3B8), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
