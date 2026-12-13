# RunScape

## Description
A collection of routes used by a local group of runners in Etobicoke, Ontario, Canada.  

RunScape is the mobile-first successor to the original Running Routes web app, styled after the [RunScape mobile app design in Figma](https://vimeo.com/1074721034).

## Features
- App-style layout with a bottom tab bar, slide-out menu, and splash screen
- Routes under and over 10K, with search and filters
- Route details with embedded maps (created using onthegomap.com) and written turn-by-turn directions
- Save favourite routes and keep time with a simple run timer (stored on your device)
- Current weather, a 3-day forecast, and an hourly forecast for Etobicoke from Open-Meteo
- Download any community route as a GPX file to follow on a Garmin or Apple Watch
- Can be added to your phone's home screen

## Editing routes
Route information lives in `routes.js`. Each route has a name, distance, embedded map URL, and optional description, surfaces, notes, features, directions, and GPX file.

To add a new route, paste its entry into `routes.js`, open its map on onthegomap.com, click "Export as GPX", then run:

```
python3 tools/directions.py ROUTE_ID path/to/route.gpx
```

This writes the turn-by-turn directions into `routes.js` and copies the GPX file to `assets/gpx/` so runners can download it. Add `--dry-run` to preview the directions without saving anything.

## Deployed Application
[https://raposamillar.github.io/runscape](https://raposamillar.github.io/runscape/)

## Contributing
This application is not open source. Contributions, such as suggestions for improvement, are welcome and may be sent directly by email to: lisa.raposamillar@gmail.com. However, forking, modifying, or creating derivative works of this application is not permitted under the current license.

## License
© 2024–2026 Lisa Raposa Millar. All rights reserved.

The source code, design, logo, and content of this application may not be copied, modified, distributed, or used to create derivative works without written permission. Map data is © OpenStreetMap contributors. See the [LICENSE](./LICENSE) file for details and third-party notices.