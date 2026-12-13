Sub Init()
    m.loginGroup = m.top.findNode("loginGroup")
    m.browseGroup = m.top.findNode("browseGroup")
    m.loadingGroup = m.top.findNode("loadingGroup")
    m.loadingLabel = m.top.findNode("loadingLabel")
    m.headerStatus = m.top.findNode("headerStatus")
    m.loginError = m.top.findNode("loginError")

    m.btnUsername = m.top.findNode("btnUsername")
    m.btnPassword = m.top.findNode("btnPassword")
    m.btnSubmitLogin = m.top.findNode("btnSubmitLogin")

    m.btnTabChannels = m.top.findNode("btnTabChannels")
    m.btnTabMovies = m.top.findNode("btnTabMovies")
    m.btnTabSeries = m.top.findNode("btnTabSeries")
    m.btnLogout = m.top.findNode("btnLogout")

    m.listTitle = m.top.findNode("listTitle")
    m.contentList = m.top.findNode("contentList")
    m.detailPoster = m.top.findNode("detailPoster")
    m.detailTitle = m.top.findNode("detailTitle")
    m.detailMeta = m.top.findNode("detailMeta")
    m.detailDesc = m.top.findNode("detailDesc")
    m.btnPlaySelected = m.top.findNode("btnPlaySelected")
    m.episodesHeading = m.top.findNode("episodesHeading")
    m.episodesList = m.top.findNode("episodesList")
    m.videoPlayer = m.top.findNode("videoPlayer")

    m.btnUsername.observeField("buttonSelected", "OnEditUsername")
    m.btnPassword.observeField("buttonSelected", "OnEditPassword")
    m.btnSubmitLogin.observeField("buttonSelected", "OnSubmitLogin")

    m.btnTabChannels.observeField("buttonSelected", "OnSelectChannelsTab")
    m.btnTabMovies.observeField("buttonSelected", "OnSelectMoviesTab")
    m.btnTabSeries.observeField("buttonSelected", "OnSelectSeriesTab")
    m.btnLogout.observeField("buttonSelected", "OnLogout")
    m.btnPlaySelected.observeField("buttonSelected", "OnPlaySelected")

    m.contentList.observeField("itemFocused", "OnContentFocused")
    m.contentList.observeField("itemSelected", "OnContentSelected")
    m.episodesList.observeField("itemSelected", "OnEpisodeSelected")
    m.videoPlayer.observeField("state", "OnVideoStateChanged")

    m.username = ""
    m.password = ""
    m.token = ""
    m.catalog = invalid
    m.activeTab = "channels"
    m.currentItems = []
    m.currentEpisodes = []
    m.selectedItem = invalid
    m.pendingChannelAuth = invalid
    m.currentPlayingMeta = invalid
    m.dialogMode = ""

    reg = CreateObject("roRegistrySection", "LINKCERTO_TV")
    savedToken = reg.Read("token")
    savedUser = reg.Read("username")
    if savedToken <> "" and savedToken <> invalid
        m.token = savedToken
        m.username = savedUser
        m.headerStatus.text = "Conectado como @" + m.username
        LoadCatalog()
    else
        m.btnUsername.setFocus(true)
    end if
End Sub

Sub ShowLoading(show As Boolean, msg = "Carregando..." As String)
    m.loadingLabel.text = msg
    m.loadingGroup.visible = show
End Sub

Sub RunApiTask(action As String, payload As Object)
    task = CreateObject("roSGNode", "ApiTask")
    task.action = action
    task.payload = payload
    task.token = m.token
    task.observeField("result", "OnApiResult")
    m.activeTask = task
    task.control = "RUN"
End Sub

Sub OnApiResult(event As Object)
    res = event.getData()
    ShowLoading(false)
    if res = invalid then return

    action = res.action
    resp = res.response

    if action = "login"
        if resp.ok
            data = resp.data
            m.token = data.token
            if data.user <> invalid and data.user.username <> invalid
                m.username = data.user.username
            end if
            reg = CreateObject("roRegistrySection", "LINKCERTO_TV")
            reg.Write("token", m.token)
            reg.Write("username", m.username)
            reg.Flush()

            m.loginError.text = ""
            m.headerStatus.text = "Conectado como @" + m.username + " · Roku TV"
            LoadCatalog()
        else
            m.loginError.text = resp.error
        end if
    else if action = "catalog"
        if resp.ok
            m.catalog = resp.data
            m.loginGroup.visible = false
            m.browseGroup.visible = true
            SetCategoryTab("channels")
            m.contentList.setFocus(true)
        else
            ClearSavedSession()
            m.loginGroup.visible = true
            m.browseGroup.visible = false
            m.loginError.text = resp.error
            m.btnUsername.setFocus(true)
        end if
    else if action = "authorize"
        if resp.ok
            StartPlayback(resp.data, res.meta)
        else
            errText = resp.error
            if errText = "CANAL_SENHA_NECESSARIA" or errText = "CANAL_SENHA_INCORRETA"
                PromptAdultChannelPassword(res.meta, errText = "CANAL_SENHA_INCORRETA")
            else
                ShowAlert("Reprodução Bloqueada", errText)
            end if
        end if
    else if action = "logout"
        ClearSavedSession()
    end if
End Sub

Sub ClearSavedSession()
    m.token = ""
    m.catalog = invalid
    reg = CreateObject("roRegistrySection", "LINKCERTO_TV")
    reg.Delete("token")
    reg.Delete("username")
    reg.Flush()
    m.headerStatus.text = "Roku TV · Acesso por Usuário e Senha"
    m.browseGroup.visible = false
    m.loginGroup.visible = true
    m.btnUsername.setFocus(true)
End Sub

Sub LoadCatalog()
    ShowLoading(true, "Carregando canais, filmes e séries...")
    RunApiTask("catalog", {})
End Sub

Sub OpenInputDialog(mode As String, title As String, initialText As String, isSecure As Boolean)
    m.dialogMode = mode
    dlg = CreateObject("roSGNode", "KeyboardDialog")
    dlg.title = title
    dlg.text = initialText
    dlg.buttons = ["Confirmar", "Cancelar"]
    if isSecure and dlg.keyboard <> invalid and dlg.keyboard.textEditBox <> invalid
        dlg.keyboard.textEditBox.secureMode = true
    end if
    dlg.observeField("buttonSelected", "OnDialogButton")
    m.top.dialog = dlg
End Sub

Sub OnDialogButton(event As Object)
    dlg = m.top.dialog
    if dlg = invalid then return
    idx = event.getData()
    value = dlg.text
    m.top.dialog = invalid

    if idx = 0
        if m.dialogMode = "username"
            m.username = value.Trim()
            if m.username <> ""
                m.btnUsername.text = "Usuário: " + m.username
            else
                m.btnUsername.text = "Usuário: (clique OK para digitar)"
            end if
            m.btnPassword.setFocus(true)
        else if m.dialogMode = "password"
            m.password = value
            if m.password <> ""
                m.btnPassword.text = "Senha: ********"
            else
                m.btnPassword.text = "Senha: (clique OK para digitar)"
            end if
            m.btnSubmitLogin.setFocus(true)
        else if m.dialogMode = "adult_pin"
            if m.pendingChannelAuth <> invalid and value <> ""
                m.pendingChannelAuth.channel_password = value
                ShowLoading(true, "Validando senha do canal...")
                RunApiTask("authorize", m.pendingChannelAuth)
            end if
        end if
    else
        if m.dialogMode = "adult_pin"
            m.contentList.setFocus(true)
        end if
    end if
End Sub

Sub PromptAdultChannelPassword(meta As Object, wrongPassword As Boolean)
    m.pendingChannelAuth = meta
    title = "Canal Adulto (+18) - Digite a senha"
    if wrongPassword then title = "Senha incorreta! Digite novamente"
    OpenInputDialog("adult_pin", title, "", true)
End Sub

Sub ShowAlert(title As String, msg As String)
    dlg = CreateObject("roSGNode", "Dialog")
    dlg.title = title
    dlg.message = msg
    dlg.buttons = ["OK"]
    dlg.observeField("buttonSelected", "OnAlertClose")
    m.top.dialog = dlg
End Sub

Sub OnAlertClose()
    m.top.dialog = invalid
End Sub

Sub OnEditUsername()
    OpenInputDialog("username", "Digite seu usuário", m.username, false)
End Sub

Sub OnEditPassword()
    OpenInputDialog("password", "Digite sua senha", "", true)
End Sub

Sub OnSubmitLogin()
    if m.username = "" or m.password = ""
        m.loginError.text = "Informe o usuário e a senha criados pelo administrador."
        return
    end if
    ShowLoading(true, "Autenticando na plataforma...")
    RunApiTask("login", { username: m.username, password: m.password })
End Sub

Sub OnLogout()
    ShowLoading(true, "Encerrando sessão da Roku TV...")
    RunApiTask("logout", {})
End Sub

Sub OnSelectChannelsTab()
    SetCategoryTab("channels")
End Sub

Sub OnSelectMoviesTab()
    SetCategoryTab("movies")
End Sub

Sub OnSelectSeriesTab()
    SetCategoryTab("series")
End Sub

Sub SetCategoryTab(tabName As String)
    m.activeTab = tabName
    if m.catalog = invalid then return

    listContent = CreateObject("roSGNode", "ContentNode")
    m.currentItems = []

    if tabName = "channels"
        m.listTitle.text = "Canais ao Vivo"
        for each ch in m.catalog.channels
            label = ch.name
            if ch.is_adult = true then label = label + " [+18]"
            if ch.has_password = true then label = label + " [Senha]"
            node = listContent.createChild("ContentNode")
            node.title = label
            m.currentItems.push(ch)
        end for
    else if tabName = "movies"
        m.listTitle.text = "Filmes"
        for each mv in m.catalog.movies
            node = listContent.createChild("ContentNode")
            node.title = mv.title
            m.currentItems.push(mv)
        end for
    else
        m.listTitle.text = "Séries"
        for each ser in m.catalog.series
            node = listContent.createChild("ContentNode")
            node.title = ser.title
            m.currentItems.push(ser)
        end for
    end if

    m.contentList.content = listContent
    if m.currentItems.count() > 0
        m.contentList.jumpToItem = 0
        UpdateDetails(0)
    else
        m.detailTitle.text = "Nenhum título disponível"
        m.detailMeta.text = ""
        m.detailDesc.text = ""
        m.detailPoster.uri = ""
        m.episodesHeading.visible = false
        m.episodesList.visible = false
        m.btnPlaySelected.visible = false
    end if
End Sub

Sub OnContentFocused(event As Object)
    idx = event.getData()
    UpdateDetails(idx)
End Sub

Sub UpdateDetails(idx As Integer)
    if idx < 0 or idx >= m.currentItems.count() then return
    item = m.currentItems[idx]
    m.selectedItem = item

    if m.activeTab = "channels"
        m.detailTitle.text = item.name
        metaText = item.category
        if item.is_adult = true then metaText = metaText + " · +18"
        if item.has_password = true then metaText = metaText + " · Protegido por senha"
        m.detailMeta.text = metaText
        m.detailDesc.text = item.description
        m.detailPoster.uri = item.logo_url
        m.episodesHeading.visible = false
        m.episodesList.visible = false
        m.btnPlaySelected.visible = true
        m.btnPlaySelected.text = "Assistir Canal"
    else if m.activeTab = "movies"
        m.detailTitle.text = item.title
        m.detailMeta.text = item.genre + " · " + item.release_year.ToStr() + " · " + item.rating + " · " + item.duration_minutes.ToStr() + " min"
        m.detailDesc.text = item.description
        m.detailPoster.uri = item.poster_url
        m.episodesHeading.visible = false
        m.episodesList.visible = false
        m.btnPlaySelected.visible = true
        m.btnPlaySelected.text = "Assistir Filme"
    else
        m.detailTitle.text = item.title
        m.detailMeta.text = item.genre + " · " + item.release_year.ToStr() + " · " + item.rating
        m.detailDesc.text = item.description
        m.detailPoster.uri = item.poster_url
        m.btnPlaySelected.visible = false
        PopulateEpisodes(item)
    end if
End Sub

Sub PopulateEpisodes(seriesItem As Object)
    m.currentEpisodes = []
    epRoot = CreateObject("roSGNode", "ContentNode")
    if seriesItem.seasons <> invalid
        for each sea in seriesItem.seasons
            if sea.episodes <> invalid
                for each ep in sea.episodes
                    node = epRoot.createChild("ContentNode")
                    node.title = "T" + sea.season_number.ToStr() + " E" + ep.episode_number.ToStr() + " - " + ep.title
                    m.currentEpisodes.push({
                        episode: ep,
                        season: sea,
                        series: seriesItem
                    })
                end for
            end if
        end for
    end if

    m.episodesList.content = epRoot
    hasEps = m.currentEpisodes.count() > 0
    m.episodesHeading.visible = hasEps
    m.episodesList.visible = hasEps
End Sub

Sub OnContentSelected(event As Object)
    idx = event.getData()
    UpdateDetails(idx)
    if m.activeTab = "series"
        if m.currentEpisodes.count() > 0
            m.episodesList.setFocus(true)
        end if
    else
        OnPlaySelected()
    end if
End Sub

Sub OnEpisodeSelected(event As Object)
    idx = event.getData()
    if idx < 0 or idx >= m.currentEpisodes.count() then return
    entry = m.currentEpisodes[idx]
    ep = entry.episode
    sea = entry.season
    ser = entry.series

    payload = {
        item_type: "episode",
        item_id: ep.id,
        series_id: ser.id,
        season_id: sea.id,
        episode_number: ep.episode_number,
        title: ser.title + " - " + ep.title,
        subtitle: "T" + sea.season_number.ToStr() + " E" + ep.episode_number.ToStr(),
        poster_url: ser.poster_url
    }
    ShowLoading(true, "Autorizando episódio...")
    RunApiTask("authorize", payload)
End Sub

Sub OnPlaySelected()
    if m.selectedItem = invalid then return
    if m.activeTab = "channels"
        payload = {
            item_type: "channel",
            item_id: m.selectedItem.id,
            title: m.selectedItem.name,
            subtitle: m.selectedItem.category,
            poster_url: m.selectedItem.logo_url
        }
        if m.selectedItem.has_password = true
            PromptAdultChannelPassword(payload, false)
        else
            ShowLoading(true, "Conectando ao canal...")
            RunApiTask("authorize", payload)
        end if
    else if m.activeTab = "movies"
        payload = {
            item_type: "movie",
            item_id: m.selectedItem.id,
            title: m.selectedItem.title,
            subtitle: m.selectedItem.genre,
            poster_url: m.selectedItem.poster_url
        }
        ShowLoading(true, "Carregando filme...")
        RunApiTask("authorize", payload)
    end if
End Sub

Sub StartPlayback(authData As Object, meta As Object)
    m.currentPlayingMeta = meta
    m.currentPlayingMeta.stream_url = authData.stream_url

    vidContent = CreateObject("roSGNode", "ContentNode")
    vidContent.url = authData.stream_url
    vidContent.title = authData.title
    if Instr(1, LCase(authData.stream_url), ".mp4") > 0
        vidContent.streamFormat = "mp4"
    else
        vidContent.streamFormat = "hls"
    end if
    if authData.is_live = true then vidContent.live = true

    m.videoPlayer.content = vidContent
    m.videoPlayer.visible = true
    m.videoPlayer.control = "play"
    m.videoPlayer.setFocus(true)
End Sub

Sub StopPlayback()
    pos = Int(m.videoPlayer.position)
    dur = Int(m.videoPlayer.duration)
    m.videoPlayer.control = "stop"
    m.videoPlayer.visible = false

    if m.currentPlayingMeta <> invalid
        RunApiTask("history", {
            item_type: m.currentPlayingMeta.item_type,
            item_id: m.currentPlayingMeta.item_id,
            title: m.currentPlayingMeta.title,
            subtitle: m.currentPlayingMeta.subtitle,
            poster_url: m.currentPlayingMeta.poster_url,
            stream_url: m.currentPlayingMeta.stream_url,
            series_id: m.currentPlayingMeta.series_id,
            season_id: m.currentPlayingMeta.season_id,
            episode_number: m.currentPlayingMeta.episode_number,
            progress_seconds: pos,
            duration_seconds: dur,
            completed: (dur > 0 and pos >= dur - 15)
        })
        m.currentPlayingMeta = invalid
    end if

    if m.activeTab = "series" and m.episodesList.visible
        m.episodesList.setFocus(true)
    else
        m.contentList.setFocus(true)
    end if
End Sub

Sub OnVideoStateChanged(event As Object)
    st = event.getData()
    if st = "finished"
        StopPlayback()
    else if st = "error"
        errMsg = m.videoPlayer.errorMsg
        StopPlayback()
        if errMsg = "" or errMsg = invalid then errMsg = "Stream incompatível ou offline."
        ShowAlert("Erro na Reprodução", errMsg)
    end if
End Sub

Function OnKeyEvent(key As String, press As Boolean) As Boolean
    if not press then return false

    if m.videoPlayer.visible
        if key = "back"
            StopPlayback()
            return true
        else if key = "OK" or key = "play"
            if m.videoPlayer.state = "playing"
                m.videoPlayer.control = "pause"
            else
                m.videoPlayer.control = "play"
            end if
            return true
        else if key = "right"
            if m.currentPlayingMeta <> invalid and m.currentPlayingMeta.item_type <> "channel"
                m.videoPlayer.seek = m.videoPlayer.position + 10
            end if
            return true
        else if key = "left"
            if m.currentPlayingMeta <> invalid and m.currentPlayingMeta.item_type <> "channel"
                nextPos = m.videoPlayer.position - 10
                if nextPos < 0 then nextPos = 0
                m.videoPlayer.seek = nextPos
            end if
            return true
        end if
        return true
    end if

    if m.browseGroup.visible
        if key = "up" and (m.contentList.hasFocus() or m.btnPlaySelected.hasFocus())
            m.btnTabChannels.setFocus(true)
            return true
        else if key = "down" and (m.btnTabChannels.hasFocus() or m.btnTabMovies.hasFocus() or m.btnTabSeries.hasFocus() or m.btnLogout.hasFocus())
            m.contentList.setFocus(true)
            return true
        else if key = "right"
            if m.btnTabChannels.hasFocus()
                m.btnTabMovies.setFocus(true)
                return true
            else if m.btnTabMovies.hasFocus()
                m.btnTabSeries.setFocus(true)
                return true
            else if m.btnTabSeries.hasFocus()
                m.btnLogout.setFocus(true)
                return true
            else if m.contentList.hasFocus()
                if m.btnPlaySelected.visible
                    m.btnPlaySelected.setFocus(true)
                    return true
                else if m.episodesList.visible
                    m.episodesList.setFocus(true)
                    return true
                end if
            end if
        else if key = "left"
            if m.btnLogout.hasFocus()
                m.btnTabSeries.setFocus(true)
                return true
            else if m.btnTabSeries.hasFocus()
                m.btnTabMovies.setFocus(true)
                return true
            else if m.btnTabMovies.hasFocus()
                m.btnTabChannels.setFocus(true)
                return true
            else if m.btnPlaySelected.hasFocus() or m.episodesList.hasFocus()
                m.contentList.setFocus(true)
                return true
            end if
        else if key = "back" and m.episodesList.hasFocus()
            m.contentList.setFocus(true)
            return true
        end if
    else if m.loginGroup.visible
        if key = "down"
            if m.btnUsername.hasFocus()
                m.btnPassword.setFocus(true)
                return true
            else if m.btnPassword.hasFocus()
                m.btnSubmitLogin.setFocus(true)
                return true
            end if
        else if key = "up"
            if m.btnSubmitLogin.hasFocus()
                m.btnPassword.setFocus(true)
                return true
            else if m.btnPassword.hasFocus()
                m.btnUsername.setFocus(true)
                return true
            end if
        end if
    end if

    return false
End Function
