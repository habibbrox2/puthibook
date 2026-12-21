# PuthiBook Android launcher icon

`puthiflow-mark-512.png` is the 512×512 transparent-background raster of the
canonical repository mark (`assets/brand/puthiflow-mark.svg`) used by the
Android build.

The Gradle task copies it to `drawable-nodpi/ic_launcher_tile.png` for the
adaptive launcher icon and the in-app home header. The same image is used as the
Fastlane store icon at `fastlane/metadata/android/en-US/images/icon.png`.
