# GrabLah Food: Melaka Rush 🛵

A Crazy-Taxi-style arcade game: you're a food-delivery rider on a kapchai motorbike in **real Melaka** (OpenStreetMap data of Bandar Melaka: Jonker Street, Stadthuys, Sungai Melaka, Taming Sari, Melaka Raya…). Balance fuel, food money (cash orders!) and delivery fees, and survive the daily bills.

Parody branding; not affiliated with Grab. Map data © OpenStreetMap contributors (ODbL).

## Play / dev
    npm install
    npm run dev          # http://localhost:5173 (use landscape / phone emulation)
    npm run build        # web build in dist/

Controls: on-screen pad (steer), GAS, BRAKE (hold = reverse), PECUT (boost), horn. Keyboard: arrows/WASD, Shift, Space, H. Optional tilt steering in the pause menu.

## Android APK (Capacitor)
    npm run build && npx cap sync android
    cd android && ./gradlew assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
Requires JDK 17+ and Android SDK (set `sdk.dir` in android/local.properties).

## Regenerate the map
`tools/build_map.py` converts an Overpass export (`tools/raw/melaka.json`) into `public/data/melaka.json`. Change the bbox/query to build another city.

## Economy
Fuel RM1.99/L · cash orders: you front the food money and get it back + fee · cashless fees are paid out at end of shift · crashes damage bike (repair bill) and food (no pay if ruined) · rent/loan/makan due daily and rising.
