package com.linkcertotvhd.app.network

import com.linkcertotvhd.app.BuildConfig
import okhttp3.OkHttpClient
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import java.util.concurrent.TimeUnit

data class LoginRequest(
    val username: String,
    val password: String,
    val deviceId: String,
    val deviceName: String
)

data class UserDto(
    val id: Int,
    val name: String,
    val username: String,
    val expires_at: String,
    val status: String,
    val device_limit: Int
)

data class LoginResponse(
    val token: String,
    val user: UserDto,
    val deviceId: String
)

data class ChannelDto(
    val id: Int,
    val name: String,
    val logo_url: String?,
    val stream_url: String,
    val category: String,
    val description: String?
)

data class MovieDto(
    val id: Int,
    val title: String,
    val poster_url: String?,
    val banner_url: String?,
    val description: String?,
    val genre: String,
    val release_year: Int,
    val rating: String,
    val duration_minutes: Int,
    val stream_url: String,
    val featured: Boolean
)

data class EpisodeDto(
    val id: Int,
    val series_id: Int,
    val season_id: Int,
    val episode_number: Int,
    val title: String,
    val description: String?,
    val duration_minutes: Int,
    val stream_url: String
)

data class SeasonDto(
    val id: Int,
    val series_id: Int,
    val season_number: Int,
    val title: String,
    val episodes: List<EpisodeDto>
)

data class SeriesDto(
    val id: Int,
    val title: String,
    val poster_url: String?,
    val banner_url: String?,
    val description: String?,
    val genre: String,
    val release_year: Int,
    val rating: String,
    val seasons: List<SeasonDto>?
)

data class CatalogResponse(
    val channels: List<ChannelDto>,
    val movies: List<MovieDto>,
    val series: List<SeriesDto>
)

data class PlaybackAuthRequest(
    val itemType: String,
    val itemId: Int
)

data class PlaybackAuthResponse(
    val authorized: Boolean,
    val streamUrl: String,
    val title: String,
    val subtitle: String
)

data class HistoryRequest(
    val itemType: String,
    val itemId: Int,
    val progressSeconds: Int,
    val durationSeconds: Int,
    val completed: Boolean
)

interface LinkCertoApi {
    @POST("api/auth/login")
    suspend fun login(@Body request: LoginRequest): Response<LoginResponse>

    @GET("api/app/catalog")
    suspend fun getCatalog(@Header("Authorization") bearerToken: String): Response<CatalogResponse>

    @POST("api/playback/authorize")
    suspend fun authorizePlayback(
        @Header("Authorization") bearerToken: String,
        @Body request: PlaybackAuthRequest
    ): Response<PlaybackAuthResponse>

    @POST("api/app/history")
    suspend fun saveHistory(
        @Header("Authorization") bearerToken: String,
        @Body request: HistoryRequest
    ): Response<Unit>
}

object ApiClient {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    val service: LinkCertoApi by lazy {
        Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL)
            .client(httpClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(LinkCertoApi::class.java)
    }
}
