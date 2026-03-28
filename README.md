**Installation**

Extract the contents of the archive to your local drive.
Open the config.js file and fill in your settings (channel name, mode, etc.).
In OBS:
Add a new Browser Source
Enable Local File
Select the index.html file from the extracted folder

Done! Your Hype-o-Meter should now be working.

  channel: "ttv_channel_name",
  // Name of your Twitch channel

  // "matches" = counts specific emotes/keywords
  // "messages" = counts every message
  hypeMode: "messages",

  // Maximum value of the hype gauge (defines when the bar is full)
  gaugeMaxValue: 200,

  // Multiplier applied to each detected hit (can increase/decrease sensitivity - 1,2,3 or 0.1,0.2,0.3 etc.)
  hitMultiplier: 1,

  // Colors of the gauge bar (used as gradient or steps)
  gaugeBarColors: ["#eaff4f", "#ffd15a", "#ff845e"],

  // Blur effect applied to the gauge bar (in pixels)
  gaugeBarBlurPx: 4,

  // Background image file for the widget
  gaugeBackgroundImage: "bg.jpg",

  // Opacity of the background image (0 = fully transparent, 1 = fully visible)
  gaugeBackgroundOpacity: 0.95,

  // List of emotes to track (used only in "matches" mode)
  emotes: ["KEKW", "PogChamp", "OMEGALUL"],

  // List of keywords to track (used only in "matches" mode)
  keywords: ["hype", "wow"],
