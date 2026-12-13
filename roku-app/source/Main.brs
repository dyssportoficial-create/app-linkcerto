Sub Main(args As Dynamic)
    screen = CreateObject("roSGScreen")
    m.port = CreateObject("roMessagePort")
    screen.setMessagePort(m.port)

    scene = screen.CreateScene("MainScene")
    screen.show()

    ' Required by Roku OS certification telemetry
    scene.signalBeacon("AppLaunchComplete")

    inputObj = CreateObject("roInput")
    inputObj.SetMessagePort(m.port)

    while true
        msg = wait(0, m.port)
        msgType = type(msg)
        if msgType = "roSGScreenEvent"
            if msg.isScreenClosed() then return
        else if msgType = "roInputEvent"
            if msg.IsInput()
                info = msg.GetInfo()
                if info <> invalid
                    scene.setField("deepLinkArgs", info)
                end if
            end if
        end if
    end while
End Sub
