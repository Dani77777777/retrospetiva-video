; O link retrospetiva-video:// abre a app a partir do site do clube (Gestão → Ferramentas).
; No Windows o electron-builder não o regista (no Mac sim: ver "protocols" no electron-builder.yml).
; O comando não leva o "%1" de propósito: o link só abre a app e nada do que venha nele lhe chega.
; Mudar o nome do link obriga a mudá-lo também no site (lib/retrospetiva-app/download.ts).

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\retrospetiva-video" "" "URL:Retrospetiva em Vídeo"
  WriteRegStr SHELL_CONTEXT "Software\Classes\retrospetiva-video" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\retrospetiva-video\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\retrospetiva-video\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
!macroend

!macro customUnInstall
  DeleteRegKey SHELL_CONTEXT "Software\Classes\retrospetiva-video"
!macroend
