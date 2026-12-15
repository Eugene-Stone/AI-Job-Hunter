; Кастомные шаги удаления установщика Windows (electron-builder NSIS).
; При обновлении приложения (${isUpdated}) данные пользователя и браузер не трогаем.

!macro customUnInstall
  ; Ярлык дополнительного браузера создаётся приложением отдельно от ярлыка приложения.
  Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\AI Vacancy Hunter Browser.lnk"

  ${ifNot} ${isUpdated}
    ${ifNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONQUESTION "Удалить также загруженный браузер AI Vacancy Hunter Browser (Camoufox, ~2,7 ГБ)?" IDNO skipCamoufoxCache
      RMDir /r "$LOCALAPPDATA\camoufox"
      skipCamoufoxCache:

      MessageBox MB_YESNO|MB_ICONQUESTION "Удалить также данные приложения AI Vacancy Hunter (профиль, база данных, cookies, настройки)?" IDNO skipUserData
      RMDir /r "$APPDATA\${APP_FILENAME}"
      !ifdef APP_PRODUCT_FILENAME
        RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
      !endif
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif
      skipUserData:
    ${endIf}
  ${endIf}
!macroend
