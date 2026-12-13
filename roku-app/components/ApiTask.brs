Sub Init()
    m.top.functionName = "ExecuteRequest"
End Sub

Function BuildUrl(path As String) As String
    base = GetApiBaseUrl()
    if Right(base, 1) = "/" then base = Left(base, Len(base) - 1)
    return base + path
End Function

Function SafeDeviceStr(val As Dynamic, fallback As String) As String
    if val = invalid then return fallback
    t = type(val)
    if t = "String" or t = "roString"
        s = val.Trim()
        if s <> "" then return s
    end if
    return fallback
End Function

Function ExecuteHttp(method As String, path As String, bodyObj As Dynamic, token As String) As Object
    urlTransfer = CreateObject("roUrlTransfer")
    urlTransfer.SetCertificatesFile("common:/certs/ca-bundle.crt")
    urlTransfer.InitClientCertificates()
    urlTransfer.EnablePeerVerification(true)
    urlTransfer.EnableHostVerification(true)
    urlTransfer.SetUrl(BuildUrl(path))
    urlTransfer.AddHeader("Content-Type", "application/json")
    urlTransfer.AddHeader("Accept", "application/json")
    urlTransfer.AddHeader("User-Agent", "LINKCERTO-RokuOS/1.0")
    if token <> ""
        urlTransfer.AddHeader("Authorization", "Bearer " + token)
    end if

    port = CreateObject("roMessagePort")
    urlTransfer.SetMessagePort(port)
    urlTransfer.RetainBodyOnError(true)

    started = false
    if method = "POST"
        urlTransfer.SetRequest("POST")
        jsonBody = "{}"
        if bodyObj <> invalid then jsonBody = FormatJson(bodyObj)
        started = urlTransfer.AsyncPostFromString(jsonBody)
    else
        urlTransfer.SetRequest("GET")
        started = urlTransfer.AsyncGetToString()
    end if

    if not started
        return { ok: false, status: 0, error: "Falha ao iniciar conexão com o servidor." }
    end if

    msg = wait(15000, port)
    if type(msg) <> "roUrlEvent"
        urlTransfer.AsyncCancel()
        return { ok: false, status: 0, error: "Tempo limite de conexão excedido." }
    end if

    code = msg.GetResponseCode()
    raw = msg.GetString()
    parsed = invalid
    if raw <> invalid and raw <> ""
        parsed = ParseJson(raw)
    end if

    if code >= 200 and code < 300 and parsed <> invalid
        return { ok: true, status: code, data: parsed }
    end if

    errMsg = "Erro HTTP " + Str(code).Trim()
    if parsed <> invalid and parsed.DoesExist("error") and parsed.error <> invalid
        errMsg = parsed.error
    end if
    return { ok: false, status: code, error: errMsg }
End Function

Sub ExecuteRequest()
    action = m.top.action
    payload = m.top.payload
    token = m.top.token
    if payload = invalid then payload = {}

    if action = "login"
        devInfo = CreateObject("roDeviceInfo")
        clientId = SafeDeviceStr(devInfo.GetChannelClientId(), "default")
        modelName = SafeDeviceStr(devInfo.GetModelDisplayName(), "Roku OS")
        deviceId = "roku_" + clientId
        deviceName = "Roku TV " + modelName
        body = {
            username: payload.username,
            password: payload.password,
            device_id: Left(deviceId, 60),
            device_name: Left(deviceName, 75)
        }
        resp = ExecuteHttp("POST", "/api/auth/login", body, "")
        m.top.result = { action: "login", response: resp }
    else if action = "catalog"
        resp = ExecuteHttp("GET", "/api/app/catalog", invalid, token)
        m.top.result = { action: "catalog", response: resp }
    else if action = "authorize"
        resp = ExecuteHttp("POST", "/api/playback/authorize", payload, token)
        m.top.result = { action: "authorize", response: resp, meta: payload }
    else if action = "history"
        resp = ExecuteHttp("POST", "/api/app/history", payload, token)
        m.top.result = { action: "history", response: resp }
    else if action = "logout"
        resp = ExecuteHttp("POST", "/api/auth/logout", {}, token)
        m.top.result = { action: "logout", response: resp }
    end if
End Sub
