package com.linkcertotvhd.app.player

import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.ui.PlayerView
import com.linkcertotvhd.app.network.ApiClient
import com.linkcertotvhd.app.network.HistoryRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@OptIn(UnstableApi::class)
class Media3PlayerActivity : ComponentActivity() {
    private var player: ExoPlayer? = null
    private lateinit var playerView: PlayerView

    private var bearerToken: String = ""
    private var itemType: String = "movie"
    private var itemId: Int = 0
    private var streamUrl: String = ""
    private var resumeSeconds: Long = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        bearerToken = intent.getStringExtra("token") ?: ""
        itemType = intent.getStringExtra("itemType") ?: "movie"
        itemId = intent.getIntExtra("itemId", 0)
        streamUrl = intent.getStringExtra("streamUrl") ?: ""
        resumeSeconds = intent.getLongExtra("resumeSeconds", 0L)

        playerView = PlayerView(this).apply {
            useController = true
            setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
        }
        setContentView(playerView)
        initializeExoPlayer()
    }

    private fun initializeExoPlayer() {
        val dataSourceFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("VLC/3.0.0-git LibVLC/3.0.0-git")
            .setAllowCrossProtocolRedirects(true)

        val exo = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .build()
        player = exo
        playerView.player = exo

        val mediaItem = MediaItem.fromUri(streamUrl)
        if (streamUrl.contains(".m3u8", ignoreCase = true)) {
            val hlsSource = HlsMediaSource.Factory(dataSourceFactory).createMediaSource(mediaItem)
            exo.setMediaSource(hlsSource)
        } else {
            exo.setMediaItem(mediaItem)
        }

        if (itemType != "channel" && resumeSeconds > 5) {
            exo.seekTo(resumeSeconds * 1000L)
        }

        exo.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                Toast.makeText(
                    this@Media3PlayerActivity,
                    "Falha na conexão com o stream. Tentando reconectar...",
                    Toast.LENGTH_SHORT
                ).show()
                exo.prepare()
                exo.play()
            }
        })

        exo.prepare()
        exo.playWhenReady = true
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val exo = player ?: return super.onKeyDown(keyCode, event)
        return when (keyCode) {
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                if (itemType != "channel") exo.seekTo(exo.currentPosition + 10_000L)
                true
            }
            KeyEvent.KEYCODE_DPAD_LEFT -> {
                if (itemType != "channel") exo.seekTo((exo.currentPosition - 10_000L).coerceAtLeast(0L))
                true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_DPAD_CENTER -> {
                if (exo.isPlaying) exo.pause() else exo.play()
                true
            }
            else -> super.onKeyDown(keyCode, event)
        }
    }

    private fun saveCurrentProgress() {
        val exo = player ?: return
        if (bearerToken.isBlank() || itemId <= 0) return
        val pos = (exo.currentPosition / 1000L).toInt()
        val dur = (exo.duration / 1000L).coerceAtLeast(0L).toInt()
        val completed = dur > 0 && pos >= dur - 15

        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                ApiClient.service.saveHistory(
                    "Bearer $bearerToken",
                    HistoryRequest(itemType, itemId, pos, dur, completed)
                )
            }
        }
    }

    override fun onStop() {
        super.onStop()
        saveCurrentProgress()
        player?.release()
        player = null
    }
}
