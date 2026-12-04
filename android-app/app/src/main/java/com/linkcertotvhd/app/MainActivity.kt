package com.linkcertotvhd.app

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.*
import com.linkcertotvhd.app.network.*
import com.linkcertotvhd.app.player.Media3PlayerActivity
import com.linkcertotvhd.app.ui.screens.LoginScreen
import com.linkcertotvhd.app.ui.screens.MainTvScreen
import com.linkcertotvhd.app.ui.theme.LinkCertoTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val deviceId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID) ?: "android-tv"
        val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

        setContent {
            LinkCertoTheme {
                val scope = rememberCoroutineScope()
                var token by remember { mutableStateOf<String?>(null) }
                var user by remember { mutableStateOf<UserDto?>(null) }
                var catalog by remember { mutableStateOf<CatalogResponse?>(null) }
                var loading by remember { mutableStateOf(false) }
                var loginError by remember { mutableStateOf<String?>(null) }

                fun launchPlayback(itemType: String, itemId: Int) {
                    val activeToken = token ?: return
                    scope.launch {
                        runCatching {
                            val resp = ApiClient.service.authorizePlayback(
                                "Bearer $activeToken",
                                PlaybackAuthRequest(itemType, itemId)
                            )
                            if (resp.isSuccessful && resp.body() != null) {
                                val body = resp.body()!!
                                val intent = Intent(this@MainActivity, Media3PlayerActivity::class.java).apply {
                                    putExtra("token", activeToken)
                                    putExtra("itemType", itemType)
                                    putExtra("itemId", itemId)
                                    putExtra("streamUrl", body.streamUrl)
                                }
                                startActivity(intent)
                            } else {
                                Toast.makeText(
                                    this@MainActivity,
                                    "Acesso bloqueado ou expirado pelo servidor.",
                                    Toast.LENGTH_LONG
                                ).show()
                                token = null
                                user = null
                            }
                        }
                    }
                }

                if (token == null || user == null || catalog == null) {
                    LoginScreen(
                        isLoading = loading,
                        errorMessage = loginError,
                        onLogin = { username, password ->
                            loading = true
                            loginError = null
                            scope.launch {
                                try {
                                    val loginResp = ApiClient.service.login(
                                        LoginRequest(username, password, deviceId, deviceName)
                                    )
                                    if (!loginResp.isSuccessful || loginResp.body() == null) {
                                        loginError = "Credenciais inválidas, conta expirada ou limite de telas atingido."
                                        loading = false
                                        return@launch
                                    }
                                    val body = loginResp.body()!!
                                    val catResp = ApiClient.service.getCatalog("Bearer ${body.token}")
                                    if (catResp.isSuccessful && catResp.body() != null) {
                                        token = body.token
                                        user = body.user
                                        catalog = catResp.body()
                                    } else {
                                        loginError = "Falha ao carregar catálogo do servidor."
                                    }
                                } catch (e: Exception) {
                                    loginError = "Erro de conexão com o servidor LINKCERTO."
                                } finally {
                                    loading = false
                                }
                            }
                        }
                    )
                } else {
                    MainTvScreen(
                        user = user!!,
                        catalog = catalog!!,
                        onPlayChannel = { ch -> launchPlayback("channel", ch.id) },
                        onPlayMovie = { mv -> launchPlayback("movie", mv.id) },
                        onPlaySeries = { ser ->
                            val firstEp = ser.seasons?.firstOrNull()?.episodes?.firstOrNull()
                            if (firstEp != null) {
                                launchPlayback("episode", firstEp.id)
                            }
                        },
                        onLogout = {
                            token = null
                            user = null
                            catalog = null
                        }
                    )
                }
            }
        }
    }
}
