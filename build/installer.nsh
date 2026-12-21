; PuthiBook NSIS include (used by electron-builder nsis.include)
; Keeps Explorer shell-integration cleanup aligned with src/shell-integration.js.

!macro customInstall
  ; Shell integration is registered by the app at runtime (HKCU, no elevation).
  ; Nothing to clean up at install time; legacy brands are removed by the
  ; app on first packaged launch and by customUnInstall below.
!macroend

!macro customUnInstall
  ; Remove Explorer verbs from both brands: new PuthiBook keys (normal
  ; uninstall) and legacy PuthiFlow keys (migration/rollback leftovers).
  DeleteRegKey HKCU "Software\Classes\*\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\PuthiBook.Integration"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiBook.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiBook.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiBook.Open"
  DeleteRegKey HKCU "Software\Classes\*\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\PuthiFlow.Integration"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PuthiFlow.Open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiFlow.Combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiFlow.Convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PuthiFlow.Open"
!macroend
